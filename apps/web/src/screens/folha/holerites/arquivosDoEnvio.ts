/**
 * T258 (entrega 7, P-47) — os arquivos do envio, conferidos no navegador:
 * PDF ou .zip com PDFs, até 500 por vez, 50 MB por PDF e 300 MB por .zip.
 * Repetido não entra duas vezes; PDF com senha pede a senha (que não fica
 * guardada em lugar nenhum).
 */
import {
  type EntradaDoZip,
  inflar,
  lerDiretorio,
} from "../../pessoas/importacao/planilhaXlsx";
import {
  type PdfAberto,
  PdfComSenha,
  SemLeitorDePdf,
  abrirPdf,
} from "./pdfNoNavegador";

const MB = 1024 * 1024;
export const LIMITE_DO_PDF = 50 * MB;
export const LIMITE_DO_ZIP = 300 * MB;
export const MAXIMO_DE_ARQUIVOS = 500;
/** Teto do que sai de um .zip: protege a aba de um arquivo-bomba. */
const LIMITE_ABERTO = 1024 * MB;

export type SituacaoDoArquivo =
  | "verificando"
  | "pronto"
  | "repetido"
  | "senha"
  | "senha_incorreta"
  | "nao_pdf"
  | "office"
  | "grande"
  | "ilegivel"
  | "zip_quebrado"
  | "zip_vazio"
  | "zip_com_senha"
  | "sem_leitor";

export interface ArquivoDoEnvio {
  readonly id: string;
  readonly nome: string;
  readonly tamanho: number;
  readonly situacao: SituacaoDoArquivo;
  readonly bytes: Uint8Array | null;
  readonly pdf: PdfAberto | null;
  /** SHA-256 resumido (24 hexadecimais): reconhece o mesmo arquivo. */
  readonly impressao: string | null;
  /** Repetido neste envio: o nome do primeiro. */
  readonly igualA: string | null;
  /** Já enviado antes (data do envio): avisa, não impede. */
  readonly jaEnviadoEm: string | null;
}

/** Os que entram na separação. */
export const prontos = (l: readonly ArquivoDoEnvio[]) =>
  l.filter((a) => a.situacao === "pronto");
/** Os que pedem atenção (o repetido é só aviso). */
export const comProblema = (l: readonly ArquivoDoEnvio[]) =>
  l.filter((a) => !["pronto", "repetido", "verificando"].includes(a.situacao));

export async function impressaoDe(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", bytes as BufferSource),
  );
  return [...hash.subarray(0, 12)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const comeca = (b: Uint8Array, ...assinatura: number[]) =>
  assinatura.every((v, i) => b[i] === v);
const ehZip = (b: Uint8Array) => comeca(b, 0x50, 0x4b);
const ehOffice = (nome: string, b: Uint8Array) =>
  comeca(b, 0xd0, 0xcf, 0x11, 0xe0) ||
  /\.(docx?|xlsx?|xlsm|pptx?|odt|ods|csv|rtf)$/i.test(nome);
const ehPdf = (b: Uint8Array) => {
  const inicio = b.subarray(0, 1024);
  for (let i = 0; i + 4 < inicio.length; i += 1)
    if (
      inicio[i] === 0x25 &&
      inicio[i + 1] === 0x50 &&
      inicio[i + 2] === 0x44 &&
      inicio[i + 3] === 0x46
    )
      return true;
  return false;
};

const novo = (
  nome: string,
  tamanho: number,
  situacao: SituacaoDoArquivo,
  bytes: Uint8Array | null = null,
): ArquivoDoEnvio => ({
  id: crypto.randomUUID(),
  nome,
  tamanho,
  situacao,
  bytes,
  pdf: null,
  impressao: null,
  igualA: null,
  jaEnviadoEm: null,
});

const ordemNatural = new Intl.Collator("pt-BR", { numeric: true });

/** O nome sem a pasta; `null` para pasta, oculto e sobra do macOS. */
function nomeNoZip(caminho: string): string | null {
  const partes = caminho.split("/");
  const nome = partes.at(-1)!;
  if (!nome || partes.some((p) => p === "__MACOSX" || p.startsWith(".")))
    return null;
  return nome;
}

async function doZip(
  nome: string,
  bytes: Uint8Array,
): Promise<ArquivoDoEnvio[]> {
  let entradas: { nome: string; e: EntradaDoZip }[];
  try {
    entradas = [...lerDiretorio(bytes, 5000).values()]
      .flatMap((e) => {
        const n = nomeNoZip(e.nome);
        return n ? [{ nome: n, e }] : [];
      })
      .sort((a, b) => ordemNatural.compare(a.nome, b.nome));
  } catch {
    return [novo(nome, bytes.length, "zip_quebrado")];
  }
  if (entradas.length === 0) return [novo(nome, bytes.length, "zip_vazio")];
  if (entradas.some(({ e }) => e.cifrada))
    return [novo(nome, bytes.length, "zip_com_senha")];
  const saida: ArquivoDoEnvio[] = [];
  let aberto = 0;
  for (const { nome: n, e } of entradas) {
    if (e.tamanho > LIMITE_DO_PDF) {
      saida.push(novo(n, e.tamanho, "grande"));
      continue;
    }
    const bruto = bytes.subarray(
      e.inicioDosDados,
      e.inicioDosDados + e.tamanhoComprimido,
    );
    try {
      if (aberto >= LIMITE_ABERTO) throw new Error("limite");
      const dados =
        e.metodo === 0
          ? bruto.slice()
          : e.metodo === 8
            ? await inflar(bruto, LIMITE_DO_PDF)
            : null;
      if (!dados) throw new Error("método");
      aberto += dados.length;
      saida.push(porConteudo(n, dados));
    } catch {
      saida.push(novo(n, e.tamanho, "zip_quebrado"));
    }
  }
  return saida;
}

function porConteudo(nome: string, bytes: Uint8Array): ArquivoDoEnvio {
  if (ehPdf(bytes)) return novo(nome, bytes.length, "verificando", bytes);
  return novo(nome, bytes.length, ehOffice(nome, bytes) ? "office" : "nao_pdf");
}

/** O que a pessoa escolheu, com os .zip já abertos. */
export async function receberArquivos(
  escolhidos: readonly File[],
): Promise<ArquivoDoEnvio[]> {
  const saida: ArquivoDoEnvio[] = [];
  for (const f of escolhidos) {
    const zip = /\.zip$/i.test(f.name);
    if (f.size > (zip ? LIMITE_DO_ZIP : LIMITE_DO_PDF)) {
      saida.push(novo(f.name, f.size, "grande"));
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await f.arrayBuffer());
    } catch {
      saida.push(novo(f.name, f.size, "ilegivel"));
      continue;
    }
    if (zip)
      saida.push(
        ...(ehZip(bytes)
          ? await doZip(f.name, bytes)
          : [novo(f.name, f.size, "zip_quebrado")]),
      );
    else saida.push(porConteudo(f.name, bytes));
  }
  return saida;
}

/**
 * Abre o PDF e vê se ele já está no envio ou se já foi enviado antes.
 * `jaNoEnvio`: a impressão de cada arquivo pronto → o nome.
 */
export async function verificarArquivo(
  arquivo: ArquivoDoEnvio,
  jaNoEnvio: ReadonlyMap<string, string>,
  enviados: ReadonlyMap<string, string>,
  senha?: string,
): Promise<ArquivoDoEnvio> {
  const bytes = arquivo.bytes;
  if (!bytes) return arquivo;
  const impressao = arquivo.impressao ?? (await impressaoDe(bytes));
  const igualA = jaNoEnvio.get(impressao) ?? null;
  if (igualA !== null)
    // Guarda o conteúdo: se o primeiro sair do envio, este entra no lugar.
    return { ...arquivo, impressao, igualA, situacao: "repetido" };
  try {
    const pdf = await abrirPdf(bytes, senha);
    return {
      ...arquivo,
      impressao,
      pdf,
      situacao: "pronto",
      // Daqui em diante vale `pdf.bytes` (sem a senha).
      bytes: null,
      jaEnviadoEm: enviados.get(impressao) ?? null,
    };
  } catch (erro) {
    const situacao: SituacaoDoArquivo =
      erro instanceof PdfComSenha
        ? erro.incorreta
          ? "senha_incorreta"
          : "senha"
        : erro instanceof SemLeitorDePdf
          ? "sem_leitor"
          : "ilegivel";
    return {
      ...arquivo,
      impressao,
      situacao,
      bytes: situacao === "ilegivel" ? null : bytes,
    };
  }
}
