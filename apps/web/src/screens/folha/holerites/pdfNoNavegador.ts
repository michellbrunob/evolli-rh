/**
 * T258 (entrega 7, P-47 e P-48) — o PDF no navegador: abrir (com senha),
 * extrair o texto, desenhar a página e montar o PDF de cada pessoa.
 *
 * Cada PDF separado leva só o que é da pessoa:
 *  - as imagens e formulários que a página não usa saem dos recursos (há
 *    geradores que dividem uma lista só entre todas as páginas);
 *  - links e anexos da página não são copiados;
 *  - a página com várias pessoas é recortada como IMAGEM: cortar só a área
 *    visível deixaria o texto dos outros escondido no arquivo.
 *
 * As bibliotecas (pdf.js e pdf-lib) só carregam aqui, sob demanda.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PDFDict, PDFDocument, PDFPage } from "pdf-lib";
import type {
  HoleriteLido,
  PaginaDoPdf,
  ParteDoHolerite,
  Recorte,
} from "./leituraDoPdf";

type Pdfjs = typeof import("pdfjs-dist");

let carregado: Promise<Pdfjs> | null = null;

/** O pdf.js com o trabalhador dele; nos testes, a versão para o Node. */
export function usarPdfjs(outro: Promise<Pdfjs>): void {
  carregado = outro;
}

async function pdfjs(): Promise<Pdfjs> {
  carregado ??= (async () => {
    const [lib, trabalhador] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    lib.GlobalWorkerOptions.workerSrc = trabalhador.default;
    return lib;
  })();
  try {
    return await carregado;
  } catch (erro) {
    carregado = null; // a rede falhou: a próxima tentativa baixa de novo
    throw erro;
  }
}

export class PdfComSenha extends Error {
  constructor(readonly incorreta: boolean) {
    super("PDF com senha.");
    this.name = "PdfComSenha";
  }
}
export class PdfIlegivel extends Error {
  constructor() {
    super("PDF ilegível.");
    this.name = "PdfIlegivel";
  }
}
/** O leitor não carregou (sem rede): não é problema do arquivo. */
export class SemLeitorDePdf extends Error {
  constructor() {
    super("Leitor de PDF indisponível.");
    this.name = "SemLeitorDePdf";
  }
}

export interface PdfAberto {
  readonly paginas: number;
  /** Sem senha: o que se separa depois (a senha não fica em lugar nenhum). */
  readonly bytes: Uint8Array;
  readonly doc: PDFDocumentProxy;
  fechar(): void;
}

/** Abre e confere; `senha` só para os protegidos. */
export async function abrirPdf(
  bytes: Uint8Array,
  senha?: string,
): Promise<PdfAberto> {
  let lib: Pdfjs;
  try {
    lib = await pdfjs();
  } catch {
    throw new SemLeitorDePdf();
  }
  const abrir = (dados: Uint8Array, password?: string) =>
    lib.getDocument({
      // O pdf.js toma posse do que recebe: vai uma cópia.
      data: dados.slice(),
      ...(password !== undefined ? { password } : {}),
      verbosity: 0,
    }).promise;
  try {
    let doc = await abrir(bytes, senha);
    let limpo = bytes;
    const dados = (await doc.getMetadata()).info as {
      EncryptFilterName?: string | null;
    };
    if (dados.EncryptFilterName) {
      limpo = await semSenha(doc);
      void doc.destroy();
      doc = await abrir(limpo);
    }
    const aberto = doc;
    return {
      paginas: aberto.numPages,
      bytes: limpo,
      doc: aberto,
      fechar: () => void aberto.destroy(),
    };
  } catch (erro) {
    if ((erro as Error).name === "PasswordException")
      throw new PdfComSenha((erro as { code?: number }).code === 2);
    if (erro instanceof PdfComSenha) throw erro;
    throw new PdfIlegivel();
  }
}

/**
 * As mesmas páginas, sem proteção. O pdf.js repete a senha ao extrair de um
 * arquivo só; com uma página em branco junto, ele grava sem. Ela sai depois.
 */
async function semSenha(doc: PDFDocumentProxy): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const branco = await PDFDocument.create();
  branco.addPage([10, 10]);
  const juntos = await doc.extractPages([
    { document: null },
    { document: await branco.save() },
  ]);
  if (!juntos) throw new PdfIlegivel();
  const final = await PDFDocument.load(new Uint8Array(juntos), {
    updateMetadata: false,
  });
  final.removePage(final.getPageCount() - 1);
  return final.save();
}

/** O texto de cada página, com a posição a partir do topo. */
export async function lerPaginas(
  pdf: PdfAberto,
  aoAvancar?: (pagina: number) => void,
  parar?: () => boolean,
): Promise<PaginaDoPdf[]> {
  const lib = await pdfjs();
  const paginas: PaginaDoPdf[] = [];
  for (let n = 1; n <= pdf.paginas; n += 1) {
    if (parar?.()) break;
    const pagina = await pdf.doc.getPage(n);
    const visao = pagina.getViewport({ scale: 1 });
    const { items } = await pagina.getTextContent();
    const itens = items.flatMap((i) => {
      if (!("str" in i) || i.str === "") return [];
      const t = lib.Util.transform(visao.transform, i.transform) as number[];
      const altura = Math.hypot(t[2]!, t[3]!) || i.height;
      return [
        {
          texto: i.str,
          x: t[4]!,
          y: t[5]!,
          largura: i.width,
          altura,
        },
      ];
    });
    const letras = itens.reduce((s, i) => s + i.texto.trim().length, 0);
    let temImagem = false;
    if (letras < 15) {
      const ops = await pagina.getOperatorList();
      const imagens: number[] = [
        lib.OPS.paintImageXObject,
        lib.OPS.paintInlineImageXObject,
        lib.OPS.paintImageMaskXObject,
      ];
      temImagem = ops.fnArray.some((f) => imagens.includes(f));
    }
    paginas.push({
      numero: n,
      largura: visao.width,
      altura: visao.height,
      itens,
      temImagem,
    });
    pagina.cleanup();
    aoAvancar?.(n);
  }
  return paginas;
}

/** Desenha a página na tela, na largura pedida. */
export async function desenharPagina(
  pdf: PdfAberto,
  numero: number,
  tela: HTMLCanvasElement,
  largura: number,
): Promise<void> {
  const pagina = await pdf.doc.getPage(numero);
  const base = pagina.getViewport({ scale: 1 });
  const densidade = Math.min(window.devicePixelRatio || 1, 2);
  const visao = pagina.getViewport({
    scale: (largura / base.width) * densidade,
  });
  tela.width = Math.round(visao.width);
  tela.height = Math.round(visao.height);
  await pagina.render({ canvas: tela, viewport: visao }).promise;
}

// ---------------------------------------------------------------- montar

/** 200 pontos por polegada: lê bem na tela e impresso. */
const ESCALA_DO_RECORTE = 200 / 72;

async function recorteComoImagem(
  pdf: PdfAberto,
  numero: number,
  r: Recorte,
): Promise<Uint8Array> {
  const pagina = await pdf.doc.getPage(numero);
  const visao = pagina.getViewport({
    scale: ESCALA_DO_RECORTE,
    offsetX: -r.x0 * ESCALA_DO_RECORTE,
    offsetY: -r.y0 * ESCALA_DO_RECORTE,
  });
  const tela = document.createElement("canvas");
  tela.width = Math.round((r.x1 - r.x0) * ESCALA_DO_RECORTE);
  tela.height = Math.round((r.y1 - r.y0) * ESCALA_DO_RECORTE);
  await pagina.render({ canvas: tela, viewport: visao }).promise;
  const blob = await new Promise<Blob | null>((ok) =>
    tela.toBlob(ok, "image/png"),
  );
  tela.width = 0;
  if (!blob) throw new PdfIlegivel();
  return new Uint8Array(await blob.arrayBuffer());
}

/** Guarda o documento de origem já aberto pelo pdf-lib, por arquivo. */
export class MontadorDeHolerites {
  private readonly origens = new Map<number, PDFDocument>();

  constructor(private readonly arquivos: readonly PdfAberto[]) {}

  async montar(h: Pick<HoleriteLido, "partes">): Promise<Uint8Array> {
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    doc.setProducer("Evolli");
    doc.setCreator("Evolli");
    for (const parte of h.partes) await this.incluir(doc, parte);
    return doc.save();
  }

  private async incluir(doc: PDFDocument, parte: ParteDoHolerite) {
    const pdf = this.arquivos[parte.arquivo]!;
    if (parte.recorte) {
      const r = parte.recorte;
      const imagem = await doc.embedPng(
        await recorteComoImagem(pdf, parte.pagina, r),
      );
      const pagina = doc.addPage([r.x1 - r.x0, r.y1 - r.y0]);
      pagina.drawImage(imagem, {
        x: 0,
        y: 0,
        width: r.x1 - r.x0,
        height: r.y1 - r.y0,
      });
      return;
    }
    const origem = await this.origem(parte.arquivo);
    const pagina = origem.getPage(parte.pagina - 1);
    await soOQueAPaginaUsa(pagina);
    const [copia] = await doc.copyPages(origem, [parte.pagina - 1]);
    doc.addPage(copia);
  }

  private async origem(n: number): Promise<PDFDocument> {
    const ja = this.origens.get(n);
    if (ja) return ja;
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.load(this.arquivos[n]!.bytes, {
      updateMetadata: false,
    });
    this.origens.set(n, doc);
    return doc;
  }
}

/**
 * Antes de copiar: tira da página links e anexos (podem levar a outras
 * páginas, e a cópia traria o conteúdo delas) e os recursos que ela não usa.
 */
async function soOQueAPaginaUsa(pagina: PDFPage): Promise<void> {
  const L = await import("pdf-lib");
  const no = pagina.node;
  for (const chave of ["B", "AA", "PieceInfo", "Metadata", "StructParents"])
    no.delete(L.PDFName.of(chave));
  const notas = no.Annots();
  if (notas) {
    const campos = [];
    for (let i = 0; i < notas.size(); i += 1) {
      const nota = notas.lookupMaybe(i, L.PDFDict);
      const tipo = nota?.lookupMaybe(L.PDFName.of("Subtype"), L.PDFName);
      // Campo de formulário mostra valor: fica, sem os caminhos de volta.
      if (!nota || tipo !== L.PDFName.of("Widget")) continue;
      for (const chave of ["P", "Parent", "A", "AA"])
        nota.delete(L.PDFName.of(chave));
      campos.push(notas.get(i));
    }
    if (campos.length > 0)
      no.set(L.PDFName.of("Annots"), pagina.doc.context.obj(campos));
    else no.delete(L.PDFName.of("Annots"));
  }
  const usados = nomesDesenhados(pagina, L);
  const recursos = no.Resources();
  if (!usados || !recursos) return;
  const desenhos = recursos.lookupMaybe(L.PDFName.of("XObject"), L.PDFDict);
  if (!desenhos) return;
  const so: PDFDict = pagina.doc.context.obj({});
  for (const [nome, valor] of desenhos.entries())
    if (usados.has(nome.decodeText())) so.set(nome, valor);
  // Cópia própria: a lista original pode ser de todas as páginas.
  const proprios = recursos.clone(pagina.doc.context);
  proprios.set(L.PDFName.of("XObject"), so);
  no.set(L.PDFName.of("Resources"), proprios);
}

/** Os nomes em `/Nome Do`; `null` se o conteúdo não abre (fica tudo). */
function nomesDesenhados(
  pagina: PDFPage,
  L: typeof import("pdf-lib"),
): Set<string> | null {
  const conteudo = pagina.node.Contents();
  if (!conteudo) return new Set();
  const partes =
    conteudo instanceof L.PDFArray
      ? Array.from({ length: conteudo.size() }, (_, i) => conteudo.lookup(i))
      : [conteudo];
  const nomes = new Set<string>();
  try {
    for (const p of partes) {
      let texto: string;
      if (p instanceof L.PDFRawStream)
        texto = L.arrayAsString(L.decodePDFRawStream(p).decode());
      else if (p instanceof L.PDFContentStream) texto = p.getContentsString();
      else return null;
      for (const m of texto.matchAll(/\/([^\s/[\]()<>{}%]+)\s+Do\b/g))
        nomes.add(L.PDFName.of(m[1]!).decodeText());
    }
  } catch {
    return null;
  }
  return nomes;
}

/** Vários PDFs num só, na ordem (juntar uma página a um holerite). */
export async function juntarPdfs(
  lista: readonly Uint8Array[],
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setProducer("Evolli");
  doc.setCreator("Evolli");
  for (const bytes of lista) {
    const origem = await PDFDocument.load(bytes, { updateMetadata: false });
    for (const p of await doc.copyPages(origem, origem.getPageIndices()))
      doc.addPage(p);
  }
  return doc.save();
}
