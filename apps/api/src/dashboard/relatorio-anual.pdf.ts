import {
  PARKINSANS_REGULAR,
  PARKINSANS_SEMINEGRITO,
} from "../common/pdf/fontes/parkinsans";
import {
  fonteEmbutida,
  lerFonte,
  type DadosDaFonte,
} from "../common/pdf/fonte-truetype";
import {
  DocumentoPdf,
  comFontes,
  type FontesDoDocumento,
  cortarTexto,
  larguraDoTexto,
  type Cor,
  type EstiloDoTexto,
  type PaginaPdf,
} from "../common/pdf/pdf-simples";
import {
  MARCA_HORIZONTAL,
  MARCA_SIMBOLO,
  desenharMarca,
} from "../common/pdf/marca-evolli";
import {
  CORES,
  fundoDaPagina,
  misturar,
  barraDeProgresso,
  barras,
  barrasHorizontais,
  cartao,
  gradeDeCalendario,
  legenda,
  linhaComArea,
  pontos,
  retanguloArredondado,
  rosca,
  selo,
  textoQuebrado,
  type Caixa,
  type ItemHorizontal,
} from "../common/pdf/relatorio-paisagem";
import {
  MINIMO_DO_GRUPO,
  type Distribuicao,
  type Indicador,
  type IndicadoresDoAno,
  type ResumoDaPesquisa,
  type Selo,
} from "./indicadores-do-ano";
import {
  TRACO,
  cnpjFormatado,
  dataCurta,
  decimal,
  fraseDeEntradasESaidas,
  fraseDoTamanho,
  inteiro,
  maiorFaixaDeIdade,
  mesCurto,
  moeda,
  motivoOu,
  nomeDoArquivo,
  nomeDoMes,
  percentual,
  periodoCurto,
  plural,
  textoDoPeriodo,
  tituloDaRetencao,
  tituloDasAusencias,
  tituloDasFerias,
  tituloDoQuadro,
  tituloDoTurnover,
  valorOuTraco,
} from "./textos-do-relatorio";

/**
 * T223 — o relatório do ano em PDF (R-08, R-09, D6): A4 deitado, vetorial,
 * texto pesquisável, montado só a partir de `IndicadoresDoAno` — o mesmo
 * objeto em todas as páginas, então o mesmo número é sempre idêntico
 * (R-12). Nenhum nome de pessoa entra: só contagens, já com o sigilo dos
 * grupos pequenos (R-11, R-13).
 *
 * Estrutura: capa, sumário, destaques, e para cada capítulo uma abertura e
 * as páginas dele; "como calculamos" e a contracapa. A paginação é feita a
 * seco (sem gerar os bytes) para a prévia saber o número real de páginas.
 */

const L = 841.89;
const A = 595.28;
const M = 36;
const TOPO = 62;
const COLUNA = 204;
const DIREITA = M + COLUNA + 20;
const LARGURA_DIREITA = L - M - DIREITA;
const BASE = A - 48;

export interface MetaDoRelatorio {
  readonly empresa: { readonly nome: string; readonly cnpj: string | null };
  /** "01/12/2026 às 11:16". */
  readonly geradoEm: string;
  readonly autor: string;
}

export interface CapituloDoRelatorio {
  readonly numero: string;
  readonly titulo: string;
  readonly descricao: string;
  readonly selo: Selo;
  readonly paginaInicial: number;
  readonly paginaFinal: number;
}

export interface RelatorioMontado {
  readonly documento: DocumentoPdf;
  readonly paginas: number;
  readonly capitulos: readonly CapituloDoRelatorio[];
  readonly nome: string;
}

const T = (
  tamanho: number,
  cor: Cor = CORES.tinta,
  negrito = false,
): EstiloDoTexto => ({
  tamanho,
  cor,
  negrito,
});

export function textoDoSelo(s: Selo): string {
  switch (s.tipo) {
    case "completo":
      return "Completo";
    case "parcial":
      return "Dados parciais";
    case "aguardando":
      return "Aguardando fonte";
    default:
      return s.aFazer === 1
        ? "1 pesquisa a fazer"
        : `${s.aFazer} pesquisas a fazer`;
  }
}

function coresDoSelo(s: Selo): { fundo: Cor; texto: Cor } {
  switch (s.tipo) {
    case "completo":
      return { fundo: CORES.verdeSuave, texto: CORES.verde };
    case "parcial":
      return { fundo: CORES.ambarSuave, texto: CORES.ambar };
    case "aguardando":
      return { fundo: CORES.cinzaSuave, texto: CORES.suave };
    default:
      return { fundo: CORES.vermelhoSuave, texto: CORES.vermelho };
  }
}

function centralizado(
  p: PaginaPdf,
  cx: number,
  y: number,
  texto: string,
  estilo: EstiloDoTexto,
): void {
  p.texto(
    cx - larguraDoTexto(texto, estilo.tamanho ?? 10, estilo.negrito) / 2,
    y,
    texto,
    estilo,
  );
}

/** Título e subtítulo do cartão; devolve o `y` onde o conteúdo começa. */
function cabecalhoDoCartao(
  p: PaginaPdf,
  c: Caixa,
  titulo: string,
  subtitulo?: string,
): number {
  p.texto(c.x + 14, c.y + 22, titulo, T(10, CORES.tinta, true));
  if (subtitulo) {
    p.texto(
      c.x + 14,
      c.y + 35,
      cortarTexto(subtitulo, c.largura - 28, 7.5),
      T(7.5, CORES.apagado),
    );
  }
  return c.y + (subtitulo ? 50 : 38);
}

/** Um número grande com a legenda ao lado. */
function numeroGrande(
  p: PaginaPdf,
  x: number,
  y: number,
  valor: string,
  rotulo: string,
  tamanho = 22,
  cor: Cor = CORES.tinta,
): number {
  p.texto(x, y, valor, T(tamanho, valor === TRACO ? CORES.apagado : cor, true));
  const w = larguraDoTexto(valor, tamanho, true);
  p.texto(x + w + 6, y, rotulo, T(8, CORES.suave));
  return x + w + 6 + larguraDoTexto(rotulo, 8);
}

/** Caixa cinza com uma mensagem centralizada (bloco sem dado). */
function blocoSemDado(
  p: PaginaPdf,
  c: Caixa,
  titulo: string,
  texto: string,
): void {
  retanguloArredondado(p, c.x, c.y, c.largura, c.altura, 6, {
    preenchimento: CORES.fundo,
  });
  const cx = c.x + c.largura / 2;
  const meio = c.y + c.altura / 2;
  centralizado(p, cx, meio - 4, titulo, T(9, CORES.tinta, true));
  const linhas = textoQuebradoCentro(texto, c.largura - 60);
  linhas.forEach((l, i) =>
    centralizado(p, cx, meio + 10 + i * 11, l, T(7.5, CORES.suave)),
  );
}

function textoQuebradoCentro(texto: string, largura: number): string[] {
  const palavras = texto.split(/\s+/);
  const linhas: string[] = [];
  let atual = "";
  for (const w of palavras) {
    const t = atual ? `${atual} ${w}` : w;
    if (larguraDoTexto(t, 7.5) <= largura) atual = t;
    else {
      if (atual) linhas.push(atual);
      atual = w;
    }
  }
  if (atual) linhas.push(atual);
  return linhas.slice(0, 4);
}

/** Um indicador pequeno: rótulo, número (ou "—") e nota/motivo. */
function miniIndicador(
  p: PaginaPdf,
  x: number,
  y: number,
  largura: number,
  rotulo: string,
  i: Indicador,
  formatar: (n: number) => string,
  nota: string,
): void {
  const v = valorOuTraco(i, formatar);
  p.texto(x, y, v, T(15, v === TRACO ? CORES.apagado : CORES.tinta, true));
  p.texto(x, y + 13, cortarTexto(rotulo, largura, 7.5), T(7.5, CORES.suave));
  p.texto(
    x,
    y + 24,
    cortarTexto(motivoOu(i, nota), largura, 7),
    T(7, i.valor === null ? CORES.ambar : CORES.apagado),
  );
}

function itensDaDistribuicao(d: Distribuicao, maximo = 6): ItemHorizontal[] {
  const itens: ItemHorizontal[] = d.itens.slice(0, maximo).map((i) => ({
    rotulo: i.rotulo,
    valor: i.pessoas,
    texto: `${plural(i.pessoas, "pessoa", "pessoas")} · ${i.percentual}%`,
  }));
  const resto = d.itens.slice(maximo);
  if (resto.length > 0) {
    const n = resto.reduce((s, i) => s + i.pessoas, 0);
    itens.push({
      rotulo:
        resto.length === 1 ? "Outro grupo" : `Outros ${resto.length} grupos`,
      valor: n,
      texto: `${plural(n, "pessoa", "pessoas")} · ${resto.reduce((s, i) => s + i.percentual, 0)}%`,
      cor: CORES.azulMedio,
    });
  }
  if (d.agrupados) {
    itens.push({
      rotulo: d.agrupados.rotulo,
      valor: d.agrupados.pessoas,
      texto: `${plural(d.agrupados.pessoas, "pessoa", "pessoas")} · ${d.agrupados.percentual}%`,
      cor: CORES.azulClaro,
    });
  }
  if (d.semDado) {
    itens.push({
      rotulo: d.semDado.rotulo,
      valor: d.semDado.pessoas,
      texto: `${plural(d.semDado.pessoas, "pessoa", "pessoas")} · ${d.semDado.percentual}%`,
      cor: CORES.linha,
    });
  }
  return itens;
}

/** Distribuição em barras horizontais (ou a mensagem, sem ninguém). */
function cartaoDeDistribuicao(
  p: PaginaPdf,
  c: Caixa,
  titulo: string,
  subtitulo: string,
  d: Distribuicao,
  vazio: string,
  maximo = 6,
): void {
  cartao(p, c);
  const y = cabecalhoDoCartao(p, c, titulo, subtitulo);
  if (d.total === 0) {
    blocoSemDado(
      p,
      {
        x: c.x + 14,
        y,
        largura: c.largura - 28,
        altura: c.altura - (y - c.y) - 14,
      },
      "Sem pessoas ativas",
      vazio,
    );
    return;
  }
  const itens = itensDaDistribuicao(d, maximo);
  barrasHorizontais(
    p,
    {
      x: c.x + 14,
      y,
      largura: c.largura - 28,
      altura: c.altura - (y - c.y) - 22,
    },
    itens,
    {
      cor: CORES.azul,
      maximo: d.total,
      larguraDoRotulo: (c.largura - 28) * 0.4,
      larguraDoTexto: 86,
      linha: Math.min(
        20,
        (c.altura - (y - c.y) - 22) / Math.max(1, itens.length),
      ),
    },
  );
  if (d.agrupados) {
    p.texto(
      c.x + 14,
      c.y + c.altura - 10,
      cortarTexto(
        `Grupos pequenos: menos de ${MINIMO_DO_GRUPO} pessoas cada, mostrados juntos.`,
        c.largura - 28,
        7,
      ),
      T(7, CORES.apagado),
    );
  }
}

/** A coluna da esquerda das páginas de capítulo. */
function colunaEsquerda(
  p: PaginaPdf,
  e: {
    readonly etiqueta: string;
    readonly selo?: Selo;
    readonly titulo: string;
    readonly texto: string;
    readonly numeros?: readonly {
      readonly valor: string;
      readonly rotulo: string;
    }[];
    readonly completar?: readonly {
      readonly titulo: string;
      readonly texto: string;
    }[];
  },
): void {
  let x = M;
  x +=
    selo(p, x, TOPO, e.etiqueta, {
      fundo: CORES.azulSuave,
      texto: CORES.azul,
    }) + 6;
  if (e.selo && e.selo.tipo !== "completo") {
    selo(p, x, TOPO, textoDoSelo(e.selo), coresDoSelo(e.selo));
  }
  let y = textoQuebrado(
    p,
    M,
    TOPO + 42,
    COLUNA,
    e.titulo,
    { tamanho: 19, negrito: true, entrelinha: 22, cor: CORES.tinta },
    4,
  );
  y = textoQuebrado(
    p,
    M,
    y + 4,
    COLUNA,
    e.texto,
    { tamanho: 8.5, cor: CORES.suave, entrelinha: 12.5 },
    7,
  );
  for (const n of e.numeros ?? []) {
    y += 10;
    p.linha(M, y, M + COLUNA, y, CORES.linha, 0.6);
    y += 26;
    p.texto(
      M,
      y,
      n.valor,
      T(20, n.valor === TRACO ? CORES.apagado : CORES.azul, true),
    );
    y = textoQuebrado(
      p,
      M,
      y + 13,
      COLUNA,
      n.rotulo,
      { tamanho: 7.5, cor: CORES.suave, entrelinha: 10 },
      2,
    );
  }
  if (e.completar && e.completar.length > 0) {
    y += 12;
    p.texto(
      M,
      y,
      "PARA COMPLETAR NO PRÓXIMO RELATÓRIO",
      T(6.5, CORES.apagado, true),
    );
    y += 6;
    e.completar.slice(0, 3).forEach((c, i) => {
      y += 10;
      p.linha(M, y, M + COLUNA, y, CORES.linha, 0.5);
      y += 14;
      p.ponto(M + 5, y - 3, 5, CORES.azulSuave);
      centralizado(p, M + 5, y - 0.5, String(i + 1), T(6, CORES.azul, true));
      y = textoQuebrado(
        p,
        M + 16,
        y,
        COLUNA - 16,
        c.titulo,
        { tamanho: 8, negrito: true, entrelinha: 10 },
        2,
      );
      y = textoQuebrado(
        p,
        M + 16,
        y,
        COLUNA - 16,
        c.texto,
        { tamanho: 7, cor: CORES.apagado, entrelinha: 9 },
        2,
      );
    });
  }
}

function itensParaCompletar(
  i: IndicadoresDoAno,
): { titulo: string; texto: string }[] {
  return i.completar.slice(0, 3).map((c) => ({
    titulo: `Preencha ${c.rotulo.toLowerCase()}`,
    texto: `${plural(c.faltam, "pessoa ativa está", "pessoas ativas estão")} sem este campo no cadastro.`,
  }));
}

/** Grade de cartões: `colunas` × `linhas` dentro da caixa. */
function grade(c: Caixa, colunas: number, linhas: number, vao = 12): Caixa[][] {
  const w = (c.largura - vao * (colunas - 1)) / colunas;
  const h = (c.altura - vao * (linhas - 1)) / linhas;
  return Array.from({ length: linhas }, (_, l) =>
    Array.from({ length: colunas }, (_, k) => ({
      x: c.x + k * (w + vao),
      y: c.y + l * (h + vao),
      largura: w,
      altura: h,
    })),
  );
}

const AREA_DIREITA: Caixa = {
  x: DIREITA,
  y: TOPO - 6,
  largura: LARGURA_DIREITA,
  altura: BASE - TOPO - 2,
};

// ---------------------------------------------------------------------------

interface MarcaDaPagina {
  readonly pagina: PaginaPdf;
  readonly capitulo: string | null;
  readonly decorar: boolean;
}

class Montagem {
  readonly doc: DocumentoPdf;
  readonly marcas: MarcaDaPagina[] = [];
  /** Onde a capa escreve o total de páginas (sabido só no fim). */
  paginasNaCapa: { p: PaginaPdf; x: number; y: number } | null = null;

  constructor(
    readonly i: IndicadoresDoAno,
    readonly meta: MetaDoRelatorio,
    fontes: FontesDoDocumento,
  ) {
    this.doc = new DocumentoPdf(`Relatório do time ${i.periodo.ano}`, fontes);
  }

  nova(
    capitulo: string | null,
    fundo: Cor = CORES.fundo,
    decorar = true,
  ): PaginaPdf {
    const p = this.doc.novaPagina(true);
    if (fundo === CORES.fundo) {
      // Tom muito leve da marca no alto, até o neutro embaixo.
      fundoDaPagina(p, CORES.azulNevoa, CORES.fundo);
    } else {
      p.retangulo(0, 0, L, A, { preenchimento: fundo });
    }
    this.marcas.push({ pagina: p, capitulo, decorar });
    return p;
  }

  numero(p: PaginaPdf): number {
    return this.marcas.findIndex((m) => m.pagina === p) + 1;
  }

  /** Cabeçalho e rodapé (R-09), depois de saber o total de páginas. */
  decorar(): void {
    const total = this.marcas.length;
    const rodape = `Confidencial · uso interno da empresa · Gerado em ${this.meta.geradoEm} por ${this.meta.autor}`;
    this.marcas.forEach((m, k) => {
      const p = m.pagina;
      const n = k + 1;
      if (m.decorar) {
        // A marca do Evolli (símbolo) em toda página de conteúdo.
        const w = desenharMarca(p, MARCA_SIMBOLO, M, 21, 11);
        const titulo = `Relatório do time · ${this.i.periodo.ano}`;
        p.texto(M + w + 6, 30, titulo, T(8, CORES.azul, true));
        const xe = M + w + 6 + larguraDoTexto(titulo, 8, true) + 8;
        const empresa = cortarTexto(this.meta.empresa.nome, 260, 8);
        p.texto(xe, 30, `|  ${empresa}`, T(8, CORES.apagado));
        if (m.capitulo)
          p.textoADireita(L - M, 30, m.capitulo, T(8, CORES.tinta, true));
        p.linha(M, A - 36, L - M, A - 36, CORES.linha, 1);
        p.linha(
          M,
          A - 36,
          M + ((L - 2 * M) * n) / total,
          A - 36,
          CORES.azulMedio,
          1,
        );
      }
      const cor = CORES.apagado;
      p.texto(M, A - 22, cortarTexto(rodape, L - 2 * M - 60, 7), T(7, cor));
      const num = `${String(n).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
      p.textoADireita(
        L - M,
        A - 22,
        num,
        T(7.5, m.decorar ? CORES.tinta : CORES.branco, true),
      );
    });
  }
}

// ---------------------------------------------------------------------------
// Páginas

function capa(m: Montagem): void {
  const { i, meta } = m;
  const p = m.nova(null, CORES.branco, false);
  const painel = 520;
  p.retangulo(painel, 0, L - painel, A, { preenchimento: CORES.azulEscuro });
  // A marca do Evolli, horizontal, em destaque.
  desenharMarca(p, MARCA_HORIZONTAL, M + 12, 48, 30);
  p.texto(
    M + 12,
    120,
    "PEOPLE ANALYTICS · RELATÓRIO DO ANO",
    T(7.5, CORES.azul, true),
  );
  p.texto(M + 12, 170, "Relatório do time", T(34, CORES.tinta, true));
  p.texto(M + 12, 210, String(i.periodo.ano), T(34, CORES.azul, true));
  p.texto(M + 12, 236, textoDoPeriodo(i.periodo), T(12, CORES.tinta));
  textoQuebrado(
    p,
    M + 12,
    262,
    420,
    "Pessoas, movimentação, remuneração, férias, ausências e pesquisas do ano, com o que cada número quer dizer e o que falta para completar.",
    { tamanho: 9, cor: CORES.suave, entrelinha: 13 },
  );
  // Linha de informações.
  const y = 440;
  p.linha(M + 12, y, painel - 30, y, CORES.linha, 0.8);
  const colunas = [
    {
      t: "EMPRESA",
      v: meta.empresa.nome,
      n: [
        plural(i.quadro.ativosNoFim, "pessoa ativa", "pessoas ativas"),
        cnpjFormatado(meta.empresa.cnpj) ?? "CNPJ não cadastrado",
      ],
    },
    {
      t: "PERÍODO",
      v: `1º/jan a ${dataCurta(i.periodo.fim)}`,
      n: [i.periodo.ateHoje ? "ano atual, até hoje" : "ano encerrado"],
    },
    { t: "GERADO EM", v: meta.geradoEm, n: [`por ${meta.autor}`] },
    { t: "CONTEÚDO", v: "__PAGINAS__", n: ["5 capítulos"] },
  ];
  const w = (painel - 30 - (M + 12)) / colunas.length;
  colunas.forEach((c, k) => {
    const x = M + 12 + k * w;
    p.texto(x, y + 18, c.t, T(6.5, CORES.apagado, true));
    if (c.v === "__PAGINAS__") m.paginasNaCapa = { p, x, y: y + 32 };
    else
      p.texto(
        x,
        y + 32,
        cortarTexto(c.v, w - 10, 8.5, true),
        T(8.5, CORES.tinta, true),
      );
    c.n.forEach((l, j) =>
      p.texto(
        x,
        y + 44 + j * 10,
        cortarTexto(l, w - 10, 7),
        T(7, CORES.apagado),
      ),
    );
  });
  // Painel: quem é o time.
  const px = painel + 34;
  p.texto(px, 150, "QUEM É O TIME", T(7.5, CORES.azulClaro, true));
  p.texto(px, 210, inteiro(i.quadro.ativosNoFim), T(60, CORES.branco, true));
  p.texto(
    px,
    232,
    i.quadro.ativosNoFim === 1 ? "pessoa ativa" : "pessoas ativas",
    T(11, CORES.branco),
  );
  const sexo = i.retrato.sexo;
  const grupos = [
    ...sexo.itens.map((s) => ({
      quantidade: s.pessoas,
      cor: s.rotulo === "Mulheres" ? CORES.branco : CORES.azulClaro,
    })),
    ...(sexo.agrupados
      ? [{ quantidade: sexo.agrupados.pessoas, cor: CORES.azulMedio }]
      : []),
    ...(sexo.semDado
      ? [{ quantidade: sexo.semDado.pessoas, cor: [60, 90, 140] as Cor }]
      : []),
  ];
  const r = pontos(p, px, 256, grupos, {
    raio: 4,
    espaco: 11,
    porLinha: 22,
    maximo: 110,
  });
  let ly = 256 + Math.ceil(Math.max(1, r.desenhados) / 22) * 11 + 22;
  if (r.sobra > 0) {
    p.texto(px, ly - 6, `e mais ${inteiro(r.sobra)}`, T(7, CORES.azulClaro));
    ly += 8;
  }
  const partes = [
    ...sexo.itens.map((s) => ({ v: `${s.percentual}%`, r: s.rotulo })),
    ...(sexo.agrupados
      ? [{ v: `${sexo.agrupados.percentual}%`, r: "Grupos pequenos" }]
      : []),
    ...(sexo.semDado
      ? [{ v: `${sexo.semDado.percentual}%`, r: "Não informado" }]
      : []),
  ];
  partes.slice(0, 4).forEach((s, k) => {
    p.texto(px + k * 66, ly + 12, s.v, T(13, CORES.branco, true));
    p.texto(
      px + k * 66,
      ly + 24,
      cortarTexto(s.r, 62, 6.5),
      T(6.5, CORES.azulClaro),
    );
  });
  p.texto(
    px,
    A - 50,
    "Cada ponto é uma pessoa ativa no fim do período.",
    T(7, CORES.azulClaro),
  );
}

function destaques(m: Montagem, rotulos: Record<string, string>): void {
  const { i } = m;
  const p = m.nova("Destaques do ano");
  const topo: Caixa = { x: M, y: TOPO - 6, largura: L - 2 * M, altura: 118 };
  cartao(p, topo);
  selo(p, M + 18, TOPO + 10, `Em resumo · ${i.periodo.ano}`, {
    fundo: CORES.azulSuave,
    texto: CORES.azul,
  });
  textoQuebrado(
    p,
    M + 18,
    TOPO + 54,
    L - 2 * M - 60,
    fraseDoTamanho(i),
    { tamanho: 20, negrito: true, entrelinha: 24 },
    2,
  );
  p.texto(
    M + 18,
    TOPO + 100,
    fraseDeEntradasESaidas(i.quadro.entradas, i.quadro.saidas),
    T(9, CORES.suave),
  );
  const cards = grade(
    { x: M, y: TOPO + 124, largura: L - 2 * M, altura: BASE - TOPO - 126 },
    4,
    2,
  );
  const q = i.quadro;
  const lista: {
    cap: string;
    rotulo: string;
    ind: Indicador;
    fmt: (n: number) => string;
    nota: string;
  }[] = [
    {
      cap: rotulos.c1!,
      rotulo: "Pessoas ativas",
      ind: { valor: q.ativosNoFim, motivo: null },
      fmt: inteiro,
      nota: `eram ${inteiro(q.ativosNoInicio)} em 1º de janeiro`,
    },
    {
      cap: rotulos.c3!,
      rotulo: "Turnover no ano",
      ind: i.movimentacao.turnoverAnual,
      fmt: (n) => percentual(n),
      nota: `${plural(q.saidas, "saída", "saídas")} ÷ ${decimal(q.mediaDeAtivos.valor ?? 0)} pessoas em média`,
    },
    {
      cap: rotulos.c3!,
      rotulo: "Admissões",
      ind: { valor: q.entradas, motivo: null },
      fmt: inteiro,
      nota: periodoCurto(i.periodo),
    },
    {
      cap: rotulos.c3!,
      rotulo: "Passaram dos 90 dias",
      ind: i.movimentacao.retencao90,
      fmt: (n) => percentual(n, 0),
      nota: "de quem entrou no período",
    },
    {
      cap: rotulos.c4!,
      rotulo: "Salário mediano",
      ind: i.remuneracao.mediana,
      fmt: moeda,
      nota: "do cadastro; o custo depende da folha",
    },
    {
      cap: rotulos.c4!,
      rotulo: "Benefícios ativos",
      ind: { valor: i.remuneracao.beneficios.length, motivo: null },
      fmt: inteiro,
      nota: "no fim do período",
    },
    {
      cap: rotulos.c5!,
      rotulo: "eNPS",
      ind: i.pesquisas.enps.resultado,
      fmt: (n) => decimal(n, 0),
      nota: "da pesquisa de eNPS do ano",
    },
    {
      cap: rotulos.c5!,
      rotulo: "Absenteísmo no ano",
      ind: i.ausencias.absenteismo,
      fmt: (n) => percentual(n),
      nota: `${plural(i.ausencias.diasPerdidos, "dia útil perdido", "dias úteis perdidos")}`,
    },
  ];
  lista.forEach((k, n) => {
    const c = cards[Math.floor(n / 4)]![n % 4]!;
    cartao(p, c);
    p.texto(c.x + 14, c.y + 20, k.cap, T(6.5, CORES.azul, true));
    p.texto(c.x + 14, c.y + 34, k.rotulo, T(8.5, CORES.suave));
    const v = valorOuTraco(k.ind, k.fmt);
    p.texto(
      c.x + 14,
      c.y + 66,
      v,
      T(22, v === TRACO ? CORES.apagado : CORES.tinta, true),
    );
    p.linha(
      c.x + 14,
      c.y + c.altura - 30,
      c.x + c.largura - 14,
      c.y + c.altura - 30,
      CORES.linha,
      0.6,
    );
    p.texto(
      c.x + 14,
      c.y + c.altura - 16,
      cortarTexto(motivoOu(k.ind, k.nota), c.largura - 28, 7),
      T(7, k.ind.valor === null ? CORES.ambar : CORES.apagado),
    );
  });
}

interface SecaoDaAbertura {
  readonly titulo: string;
  readonly pagina: PaginaPdf;
}

function abertura(
  m: Montagem,
  p: PaginaPdf,
  c: {
    numero: string;
    titulo: string;
    descricao: string;
    secoes: readonly SecaoDaAbertura[];
    resumo: string;
    selo: Selo;
    kpis: readonly {
      rotulo: string;
      ind: Indicador;
      fmt: (n: number) => string;
      nota: string;
    }[];
  },
): void {
  // Um brilho suave da marca no canto (vetor, sem imagem).
  for (let k = 0; k < 18; k += 1) {
    const f = k / 17;
    p.ponto(
      L - 70,
      70,
      300 * (1 - f * 0.92),
      misturar(CORES.azulNevoa, CORES.azulSuave, f),
    );
  }
  p.texto(M, TOPO + 12, `CAPÍTULO ${c.numero}`, T(8, CORES.azul, true));
  p.texto(M, TOPO + 100, c.numero, T(84, CORES.azul, true));
  p.texto(M, TOPO + 150, c.titulo, T(36, CORES.tinta, true));
  textoQuebrado(p, M, TOPO + 176, 400, c.descricao, {
    tamanho: 10,
    cor: CORES.suave,
    entrelinha: 14,
  });
  if (c.selo.tipo !== "completo")
    selo(p, M, TOPO + 214, textoDoSelo(c.selo), coresDoSelo(c.selo));
  const x = 540;
  p.texto(x, TOPO + 12, "Neste capítulo", T(7.5, CORES.apagado, true));
  c.secoes.forEach((s, k) => {
    const y = TOPO + 36 + k * 28;
    p.texto(x, y, s.titulo, T(9.5, CORES.tinta, true));
    p.textoADireita(
      L - M,
      y,
      String(m.numero(s.pagina)).padStart(2, "0"),
      T(8, CORES.apagado),
    );
    p.linha(x, y + 10, L - M, y + 10, CORES.linha, 0.6);
  });
  // Resumo do capítulo.
  const caixa: Caixa = { x: M, y: 382, largura: L - 2 * M, altura: BASE - 382 };
  // O resumo do capítulo num cartão de fundo levemente azulado.
  cartao(p, caixa, misturar(CORES.azulSuave, CORES.branco, 0.45));
  selo(p, M + 16, 396, `Resumo · ${m.i.periodo.ano}`, {
    fundo: CORES.azulSuave,
    texto: CORES.azul,
  });
  textoQuebrado(
    p,
    M + 16,
    432,
    caixa.largura - 32,
    c.resumo,
    { tamanho: 12, entrelinha: 15 },
    2,
  );
  const kp = grade(
    { x: M + 16, y: 462, largura: caixa.largura - 32, altura: BASE - 462 - 14 },
    4,
    1,
    10,
  )[0]!;
  c.kpis.slice(0, 4).forEach((k, n) => {
    const cx = kp[n]!;
    retanguloArredondado(p, cx.x, cx.y, cx.largura, cx.altura, 6, {
      preenchimento: CORES.fundo,
    });
    miniIndicador(
      p,
      cx.x + 10,
      cx.y + 22,
      cx.largura - 20,
      k.rotulo,
      k.ind,
      k.fmt,
      k.nota,
    );
  });
}

// --- Capítulo 01 -------------------------------------------------------------

function visaoGeralQuadro(
  m: Montagem,
  p: PaginaPdf,
  rotulo: string,
  s: Selo,
): void {
  const { i } = m;
  const q = i.quadro;
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo: tituloDoQuadro(i),
    texto: `${fraseDeEntradasESaidas(q.entradas, q.saidas)} O quadro foi de ${plural(q.ativosNoInicio, "pessoa", "pessoas")} em 1º de janeiro para ${plural(q.ativosNoFim, "pessoa ativa", "pessoas ativas")}.`,
    completar: itensParaCompletar(i),
  });
  const c: Caixa = {
    x: DIREITA,
    y: TOPO - 6,
    largura: LARGURA_DIREITA,
    altura: 330,
  };
  cartao(p, c);
  let y = cabecalhoDoCartao(
    p,
    c,
    "Quadro de colaboradores",
    "Pessoas ativas no fim de cada mês e quem entrou e saiu",
  );
  const x2 = numeroGrande(
    p,
    c.x + 14,
    y + 14,
    inteiro(q.ativosNoFim),
    q.ativosNoFim === 1 ? "pessoa ativa" : "pessoas ativas",
  );
  const cres = valorOuTraco(
    q.crescimento,
    (n) => `${n > 0 ? "+" : ""}${percentual(n)}`,
  );
  selo(p, Math.min(x2 + 12, c.x + 260), y + 3, `${cres} no ano`, {
    fundo: CORES.azulSuave,
    texto: CORES.azul,
  });
  const lx = c.x + c.largura - 220;
  p.texto(
    lx,
    y,
    periodoCurto(i.periodo).toUpperCase(),
    T(6.5, CORES.apagado, true),
  );
  [
    ["Entraram", inteiro(q.entradas), CORES.azul],
    ["Saíram", inteiro(q.saidas), CORES.ambar],
    ["Saldo", `${q.saldo > 0 ? "+" : ""}${inteiro(q.saldo)}`, CORES.tinta],
  ].forEach(([r, v, cor], k) => {
    p.texto(lx + k * 74, y + 14, r as string, T(7, CORES.suave));
    p.texto(lx + k * 74, y + 30, v as string, T(14, cor as Cor, true));
  });
  y += 40;
  const meses = q.porMes.map((x) => mesCurto(x.mes));
  p.texto(
    c.x + 14,
    y,
    "PESSOAS ATIVAS NO FIM DE CADA MÊS",
    T(6.5, CORES.apagado, true),
  );
  linhaComArea(
    p,
    { x: c.x + 28, y: y + 8, largura: c.largura - 56, altura: 92 },
    q.porMes.map((x) => x.ativosNoFim),
    { cor: CORES.azul, area: CORES.azulSuave, rotularPontas: true },
  );
  y += 112;
  p.texto(
    c.x + 14,
    y,
    "ENTRADAS E SAÍDAS POR MÊS",
    T(6.5, CORES.apagado, true),
  );
  const larg = (c.largura - 56) / Math.max(1, q.porMes.length);
  const topo = Math.max(
    1,
    ...q.porMes.map((x) => Math.max(x.entradas, x.saidas)),
  );
  const base = y + 76;
  p.linha(c.x + 28, base, c.x + c.largura - 28, base, CORES.linha, 0.8);
  q.porMes.forEach((x, k) => {
    const cx = c.x + 28 + larg * k + larg / 2;
    const w = Math.min(10, larg / 3);
    [
      [x.entradas, CORES.azul, -w - 1],
      [x.saidas, CORES.ambar, 1],
    ].forEach(([v, cor, dx]) => {
      const h = ((v as number) / topo) * 54;
      if (h > 0)
        p.retangulo(cx + (dx as number), base - h, w, h, {
          preenchimento: cor as Cor,
        });
      if ((v as number) > 0) {
        p.texto(
          cx + (dx as number) + w / 2 - larguraDoTexto(String(v), 6.5) / 2,
          base - h - 3,
          String(v),
          T(6.5, CORES.tinta, true),
        );
      }
    });
    centralizado(p, cx, base + 10, meses[k]!, T(7, CORES.apagado));
  });
  const lgx = legenda(p, c.x + c.largura - 140, y, CORES.azul, "Entradas", 7);
  legenda(p, lgx, y, CORES.ambar, "Saídas", 7);
  // Movimentações internas.
  const c2: Caixa = {
    x: DIREITA,
    y: c.y + c.altura + 12,
    largura: LARGURA_DIREITA,
    altura: BASE - (c.y + c.altura + 12),
  };
  cartao(p, c2);
  const y2 = cabecalhoDoCartao(
    p,
    c2,
    "Movimentações dentro do time",
    "Efetivadas no período, pela data de vigência",
  );
  const mv = i.movimentacao;
  [
    [
      inteiro(mv.transferencias),
      mv.transferencias === 1 ? "transferência" : "transferências",
    ],
    [
      inteiro(mv.mudancasDeCargo),
      mv.mudancasDeCargo === 1 ? "mudança de cargo" : "mudanças de cargo",
    ],
    [inteiro(mv.promocoes), mv.promocoes === 1 ? "promoção" : "promoções"],
  ].forEach(([v, r], k) =>
    numeroGrande(p, c2.x + 14 + k * 180, y2 + 26, v!, r!, 20),
  );
}

function visaoGeralTime(
  m: Montagem,
  p: PaginaPdf,
  rotulo: string,
  s: Selo,
): void {
  const { i } = m;
  const r = i.retrato;
  const mulheres = r.sexo.itens.find((x) => x.rotulo === "Mulheres");
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo: plural(i.quadro.ativosNoFim, "pessoa ativa", "pessoas ativas"),
    texto: [
      mulheres
        ? `${mulheres.percentual}% do time são mulheres.`
        : "A divisão por gênero não aparece com menos de 3 pessoas por grupo.",
      r.idadeMedia.valor !== null
        ? `A idade média é ${decimal(r.idadeMedia.valor, 0)} anos.`
        : "Faltam datas de nascimento para a idade média.",
      i.tempoDeCasa.mediaAnos.valor !== null
        ? `O tempo médio de casa é ${decimal(i.tempoDeCasa.mediaAnos.valor)} anos.`
        : "",
    ]
      .filter(Boolean)
      .join(" "),
    numeros: [
      {
        valor: valorOuTraco(r.idadeMedia, (n) => `${decimal(n, 0)} anos`),
        rotulo: motivoOu(
          r.idadeMedia,
          `idade média, com ${plural(r.comNascimento, "pessoa", "pessoas")} com data de nascimento`,
        ),
      },
      {
        valor: valorOuTraco(
          i.tempoDeCasa.mediaAnos,
          (n) => `${decimal(n)} anos`,
        ),
        rotulo: motivoOu(i.tempoDeCasa.mediaAnos, "de casa, em média"),
      },
    ],
  });
  const [[a, b], [c, d]] = grade(AREA_DIREITA, 2, 2) as [
    [Caixa, Caixa],
    [Caixa, Caixa],
  ];
  cartaoDeDistribuicao(
    p,
    a,
    "Distribuição por departamento",
    "Pessoas ativas no fim do período, pela lotação",
    i.distribuicoes.departamento,
    "Ninguém ativo para distribuir.",
    5,
  );
  // Tipo de vínculo em rosca.
  cartao(p, b);
  const yb = cabecalhoDoCartao(
    p,
    b,
    "Tipo de vínculo",
    "CLT, estágio, PJ e os demais",
  );
  const tv = i.distribuicoes.tipoVinculo;
  const cores = [
    CORES.azul,
    CORES.azulEscuro,
    CORES.azulMedio,
    CORES.ambar,
    CORES.verde,
    CORES.azulClaro,
  ];
  const partes = [
    ...tv.itens.map((x) => ({
      rotulo: x.rotulo,
      pessoas: x.pessoas,
      percentual: x.percentual,
    })),
    ...(tv.agrupados ? [tv.agrupados] : []),
  ];
  rosca(
    p,
    b.x + 70,
    yb + 62,
    48,
    31,
    partes.map((x, k) => ({ valor: x.pessoas, cor: cores[k % cores.length]! })),
  );
  centralizado(
    p,
    b.x + 70,
    yb + 66,
    inteiro(tv.total),
    T(14, CORES.tinta, true),
  );
  partes.slice(0, 6).forEach((x, k) => {
    const ly = yb + 18 + k * 17;
    legenda(
      p,
      b.x + 138,
      ly,
      cores[k % cores.length]!,
      cortarTexto(x.rotulo, 120, 7.5),
    );
    p.textoADireita(
      b.x + b.largura - 14,
      ly,
      `${plural(x.pessoas, "pessoa", "pessoas")} · ${x.percentual}%`,
      T(7.5, CORES.tinta, true),
    );
  });
  if (tv.total === 0)
    centralizado(
      p,
      b.x + b.largura / 2,
      b.y + b.altura - 14,
      "Sem pessoas ativas no fim do período.",
      T(7.5, CORES.apagado),
    );
  // Retrato: pontos por gênero.
  cartao(p, c);
  const yc = cabecalhoDoCartao(
    p,
    c,
    "Quem é o time",
    "Cada ponto é uma pessoa ativa, pela cor do gênero informado",
  );
  const sx = r.sexo;
  const cs = [CORES.azul, CORES.azulEscuro, CORES.azulMedio];
  const grupos = [
    ...sx.itens.map((x, k) => ({
      q: x.pessoas,
      cor: cs[k % cs.length]!,
      rotulo: x.rotulo,
      pct: x.percentual,
    })),
    ...(sx.agrupados
      ? [
          {
            q: sx.agrupados.pessoas,
            cor: CORES.azulClaro,
            rotulo: "Grupos pequenos",
            pct: sx.agrupados.percentual,
          },
        ]
      : []),
    ...(sx.semDado
      ? [
          {
            q: sx.semDado.pessoas,
            cor: CORES.linha,
            rotulo: "Não informado",
            pct: sx.semDado.percentual,
          },
        ]
      : []),
  ];
  const porLinha = Math.floor((c.largura - 28) / 9.5);
  const desenho = pontos(
    p,
    c.x + 14,
    yc - 4,
    grupos.map((g) => ({ quantidade: g.q, cor: g.cor })),
    { raio: 3.5, espaco: 9.5, porLinha, maximo: porLinha * 4 },
  );
  let ly = yc + Math.ceil(Math.max(1, desenho.desenhados) / porLinha) * 9.5 + 8;
  if (desenho.sobra > 0) {
    p.texto(
      c.x + 14,
      ly,
      `e mais ${plural(desenho.sobra, "pessoa", "pessoas")}`,
      T(7, CORES.apagado),
    );
    ly += 10;
  }
  const metade = (c.largura - 28) / 2;
  grupos.slice(0, 4).forEach((g, k) => {
    const lx = c.x + 14 + (k % 2) * metade;
    const yy = ly + 6 + Math.floor(k / 2) * 14;
    legenda(p, lx, yy, g.cor, cortarTexto(g.rotulo, 70, 7.5));
    p.textoADireita(
      lx + metade - 10,
      yy,
      `${g.pct}% · ${inteiro(g.q)}`,
      T(7.5, CORES.tinta, true),
    );
  });
  miniIndicador(
    p,
    c.x + 14,
    c.y + c.altura - 40,
    metade - 8,
    "Idade média",
    r.idadeMedia,
    (n) => `${decimal(n, 0)} anos`,
    `com ${plural(r.comNascimento, "data", "datas")} de nascimento`,
  );
  miniIndicador(
    p,
    c.x + 14 + metade,
    c.y + c.altura - 40,
    metade - 8,
    "Com ensino superior",
    r.comEnsinoSuperior,
    (n) => percentual(n, 0),
    "entre quem informou",
  );
  // Tempo de casa.
  cartao(p, d);
  const yd = cabecalhoDoCartao(
    p,
    d,
    "Tempo de casa",
    "Há quanto tempo as pessoas ativas estão na empresa",
  );
  const tc = i.tempoDeCasa;
  barras(
    p,
    {
      x: d.x + 14,
      y: yd,
      largura: d.largura - 28,
      altura: d.altura - (yd - d.y) - 58,
    },
    tc.faixas.map((f) => ({
      rotulo: f.rotulo,
      valor: f.pessoas > 0 && f.pessoas < MINIMO_DO_GRUPO ? null : f.pessoas,
    })),
    { cor: CORES.azul },
  );
  const terco = (d.largura - 28) / 3;
  miniIndicador(
    p,
    d.x + 14,
    d.y + d.altura - 40,
    terco - 8,
    "Média",
    tc.mediaAnos,
    (n) => `${decimal(n)} anos`,
    "de casa",
  );
  miniIndicador(
    p,
    d.x + 14 + terco,
    d.y + d.altura - 40,
    terco - 8,
    "Mediana",
    tc.medianaAnos,
    (n) => `${decimal(n)} anos`,
    "metade está há menos",
  );
  miniIndicador(
    p,
    d.x + 14 + 2 * terco,
    d.y + d.altura - 40,
    terco - 8,
    "2 anos ou mais",
    tc.maisDeDoisAnos,
    (n) => percentual(n, 0),
    "das pessoas ativas",
  );
}

// --- Capítulo 02 -------------------------------------------------------------

function pessoasIdade(
  m: Montagem,
  p: PaginaPdf,
  rotulo: string,
  s: Selo,
): void {
  const { i } = m;
  const r = i.retrato;
  const faixa = maiorFaixaDeIdade(i);
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo: faixa
      ? `A maior faixa de idade é ${faixa}`
      : "Ainda sem faixa de idade com 3 pessoas",
    texto: `A pirâmide usa ${plural(r.comNascimento, "pessoa", "pessoas")} com data de nascimento. Células com 1 ou 2 pessoas ficam escondidas.`,
    numeros: [
      {
        valor: valorOuTraco(r.comEnsinoSuperior, (n) => percentual(n, 0)),
        rotulo: motivoOu(
          r.comEnsinoSuperior,
          "com ensino superior completo ou mais",
        ),
      },
    ],
    completar: itensParaCompletar(i).filter((c) =>
      /nascimento|gênero|escolaridade/i.test(c.titulo),
    ),
  });
  const topo: Caixa = {
    x: DIREITA,
    y: TOPO - 6,
    largura: LARGURA_DIREITA,
    altura: 230,
  };
  cartao(p, topo);
  const y = cabecalhoDoCartao(
    p,
    topo,
    "Idade e gênero",
    "Pessoas em cada faixa de idade, mulheres à esquerda e homens à direita",
  );
  const meio = topo.x + topo.largura / 2;
  const maxPir = Math.max(
    1,
    ...r.piramide.map((f) => Math.max(f.feminino ?? 0, f.masculino ?? 0)),
  );
  const larg = topo.largura / 2 - 90;
  legenda(p, meio - 120, y + 2, CORES.azul, "Mulheres");
  legenda(p, meio + 40, y + 2, CORES.azulEscuro, "Homens");
  [...r.piramide].reverse().forEach((f, k) => {
    const ly = y + 16 + k * 26;
    centralizado(p, meio, ly + 10, f.rotulo, T(7.5, CORES.suave));
    const desenhar = (v: number | null, lado: -1 | 1, cor: Cor) => {
      const x0 = meio + lado * 36;
      if (v === null) {
        const t = "menos de 3";
        p.texto(
          lado < 0 ? x0 - larguraDoTexto(t, 7) : x0,
          ly + 10,
          t,
          T(7, CORES.apagado),
        );
        return;
      }
      const w = (v / maxPir) * larg;
      if (w > 0)
        p.retangulo(lado < 0 ? x0 - w : x0, ly + 2, w, 12, {
          preenchimento: cor,
        });
      const t = String(v);
      p.texto(
        lado < 0 ? x0 - w - 4 - larguraDoTexto(t, 7.5, true) : x0 + w + 4,
        ly + 11,
        t,
        T(7.5, CORES.tinta, true),
      );
    };
    desenhar(f.feminino, -1, CORES.azul);
    desenhar(f.masculino, 1, CORES.azulEscuro);
  });
  if (r.piramideOutros > 0) {
    p.texto(
      topo.x + 14,
      topo.y + topo.altura - 10,
      `${plural(r.piramideOutros, "pessoa", "pessoas")} com outra opção ou sem gênero informado ficam fora da pirâmide.`,
      T(7, CORES.apagado),
    );
  }
  const [[g, e]] = grade(
    {
      x: DIREITA,
      y: topo.y + topo.altura + 12,
      largura: LARGURA_DIREITA,
      altura: BASE - (topo.y + topo.altura + 12),
    },
    2,
    1,
  ) as [[Caixa, Caixa]];
  cartaoDeDistribuicao(
    p,
    g,
    "Gerações",
    "X: 1965-80 · Millennials: 1981-96 · Z: 1997-2012",
    r.geracoes,
    "Sem pessoas ativas.",
  );
  cartaoDeDistribuicao(
    p,
    e,
    "Escolaridade",
    "Maior grau de instrução informado",
    r.escolaridade,
    "Sem pessoas ativas.",
    4,
  );
}

function pessoasCadastro(
  m: Montagem,
  p: PaginaPdf,
  rotulo: string,
  s: Selo,
): void {
  const { i } = m;
  const g = i.gestao;
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo: `${valorOuTraco(i.cadastro.percentual, (n) => percentual(n, 0))} do cadastro está preenchido`,
    texto: `O cadastro tem ${plural(i.cadastro.vazios, "campo vazio", "campos vazios")} entre os ${plural(i.cadastro.campos.length, "campo conferido", "campos conferidos")} das pessoas ativas.`,
    numeros: [
      {
        valor: valorOuTraco(g.mediaPorGestor, (n) => decimal(n)),
        rotulo: motivoOu(g.mediaPorGestor, "pessoas por gestor, em média"),
      },
    ],
    completar: itensParaCompletar(i),
  });
  const [[a, b], [c, d]] = grade(AREA_DIREITA, 2, 2) as [
    [Caixa, Caixa],
    [Caixa, Caixa],
  ];
  cartao(p, a);
  const ya = cabecalhoDoCartao(
    p,
    a,
    "Pessoas por gestor",
    "Pelo gestor direto do cadastro",
  );
  [
    [
      inteiro(g.gestores),
      g.gestores === 1 ? "gestor com time" : "gestores com time",
    ],
    [valorOuTraco(g.maiorTime, inteiro), "no maior time"],
    [inteiro(g.semGestor), "sem gestor direto"],
  ].forEach(([v, r], k) =>
    numeroGrande(p, a.x + 14, ya + 22 + k * 30, v!, r!, 18),
  );
  miniIndicador(
    p,
    a.x + 14,
    a.y + a.altura - 44,
    a.largura - 28,
    "Mulheres na gestão",
    g.mulheresNaGestao,
    (n) => percentual(n, 0),
    "dos gestores com gênero informado",
  );
  cartao(p, b);
  const yb = cabecalhoDoCartao(
    p,
    b,
    "Mulheres em cada nível",
    "Só níveis com 3 pessoas ou mais",
  );
  if (g.mulheresPorNivel.length === 0) {
    blocoSemDado(
      p,
      {
        x: b.x + 14,
        y: yb,
        largura: b.largura - 28,
        altura: b.altura - (yb - b.y) - 14,
      },
      "Nenhum nível com 3 pessoas ou mais",
      "Preencha o nível no contrato das pessoas. Níveis pequenos ficam escondidos para não expor ninguém.",
    );
  } else {
    barrasHorizontais(
      p,
      {
        x: b.x + 14,
        y: yb,
        largura: b.largura - 28,
        altura: b.altura - (yb - b.y) - 20,
      },
      g.mulheresPorNivel.slice(0, 6).map((n) => ({
        rotulo: n.rotulo,
        valor: n.mulheres.valor,
        texto: `${valorOuTraco(n.mulheres, (x) => percentual(x, 0))} de ${inteiro(n.pessoas)}`,
      })),
      { cor: CORES.azul, maximo: 100 },
    );
    if (g.niveisAgrupados > 0)
      p.texto(
        b.x + 14,
        b.y + b.altura - 10,
        `${plural(g.niveisAgrupados, "nível pequeno escondido", "níveis pequenos escondidos")}.`,
        T(7, CORES.apagado),
      );
  }
  cartaoDeDistribuicao(
    p,
    c,
    "Onde trabalham",
    "Pessoas ativas por unidade",
    i.distribuicoes.unidade,
    "Sem pessoas ativas.",
    4,
  );
  cartao(p, d);
  const yd = cabecalhoDoCartao(
    p,
    d,
    "Qualidade do cadastro",
    "Campos vazios deixam pessoas de fora das análises",
  );
  const campos = [...i.cadastro.campos].sort(
    (x, y) =>
      x.preenchidos / Math.max(1, x.total) -
      y.preenchidos / Math.max(1, y.total),
  );
  const linha = (d.altura - (yd - d.y) - 8) / campos.length;
  campos.forEach((cp, k) => {
    const ly = yd + k * linha;
    p.texto(d.x + 14, ly + 8, cp.rotulo, T(7.5, CORES.tinta));
    p.textoADireita(
      d.x + d.largura - 14,
      ly + 8,
      `${inteiro(cp.preenchidos)} / ${inteiro(cp.total)}`,
      T(7.5, CORES.tinta, true),
    );
    barraDeProgresso(
      p,
      d.x + 110,
      ly + 4,
      d.largura - 180,
      cp.total > 0 ? cp.preenchidos / cp.total : null,
      CORES.azul,
      4,
    );
  });
}

// --- Capítulo 03 -------------------------------------------------------------

function movimentacaoTurnover(
  m: Montagem,
  p: PaginaPdf,
  rotulo: string,
  s: Selo,
): void {
  const { i } = m;
  const mv = i.movimentacao;
  const q = i.quadro;
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo: tituloDoTurnover(i),
    texto: `${plural(q.saidas, "desligamento", "desligamentos")} de 1º de janeiro a ${dataCurta(i.periodo.fim)}, sobre ${valorOuTraco(q.mediaDeAtivos, (n) => decimal(n))} pessoas ativas em média.`,
    numeros: [
      {
        valor: valorOuTraco(mv.turnoverAnual, (n) => percentual(n)),
        rotulo: motivoOu(mv.turnoverAnual, "de turnover no ano"),
      },
      {
        valor: inteiro(q.entradas),
        rotulo:
          q.entradas === 1
            ? "pessoa entrou no período"
            : "pessoas entraram no período",
      },
    ],
  });
  const c: Caixa = {
    x: DIREITA,
    y: TOPO - 6,
    largura: LARGURA_DIREITA,
    altura: 230,
  };
  cartao(p, c);
  const y = cabecalhoDoCartao(
    p,
    c,
    "Turnover mês a mês",
    "Desligamentos do mês ÷ média de pessoas ativas no mês",
  );
  barras(
    p,
    {
      x: c.x + 14,
      y: y + 4,
      largura: c.largura - 28,
      altura: c.altura - (y - c.y) - 22,
    },
    q.porMes.map((x) => ({ rotulo: mesCurto(x.mes), valor: x.turnover.valor })),
    { cor: CORES.ambar, formatar: (n) => (n === 0 ? "0" : percentual(n)) },
  );
  if (q.porMes.some((x) => x.turnover.valor === null)) {
    p.texto(
      c.x + 14,
      c.y + c.altura - 8,
      '"—": mês sem pessoas ativas (sem base para o turnover).',
      T(7, CORES.apagado),
    );
  }
  const [[a, b]] = grade(
    {
      x: DIREITA,
      y: c.y + c.altura + 12,
      largura: LARGURA_DIREITA,
      altura: BASE - (c.y + c.altura + 12),
    },
    2,
    1,
  ) as [[Caixa, Caixa]];
  cartao(p, a);
  const ya = cabecalhoDoCartao(
    p,
    a,
    "Turnover por departamento",
    "No período, pela lotação atual ou da saída",
  );
  const pd = mv.porDepartamento;
  const linhas = [
    ...pd.itens,
    ...(pd.agrupados ? [pd.agrupados] : []),
    ...(pd.semDepartamento ? [pd.semDepartamento] : []),
  ];
  if (linhas.length === 0) {
    blocoSemDado(
      p,
      {
        x: a.x + 14,
        y: ya,
        largura: a.largura - 28,
        altura: a.altura - (ya - a.y) - 14,
      },
      "Sem pessoas no período",
      "Nenhum vínculo ativo no ano.",
    );
  } else {
    barrasHorizontais(
      p,
      {
        x: a.x + 14,
        y: ya,
        largura: a.largura - 28,
        altura: a.altura - (ya - a.y) - 22,
      },
      linhas.slice(0, 7).map((l) => ({
        rotulo: l.rotulo,
        valor: l.turnover.valor,
        texto: `${valorOuTraco(l.turnover, (n) => percentual(n))} · ${plural(l.saidas, "saída", "saídas")}`,
      })),
      {
        cor: CORES.ambar,
        larguraDoTexto: 96,
        larguraDoRotulo: (a.largura - 28) * 0.36,
        maximo: Math.max(1, ...linhas.map((l) => l.turnover.valor ?? 0)),
      },
    );
    p.texto(
      a.x + 14,
      a.y + a.altura - 10,
      "Grupos com menos de 3 pessoas ficam juntos e sem a taxa.",
      T(7, CORES.apagado),
    );
  }
  cartao(p, b);
  const yb = cabecalhoDoCartao(
    p,
    b,
    "Quando as pessoas saem",
    "Tempo de casa no dia do desligamento",
  );
  barras(
    p,
    {
      x: b.x + 14,
      y: yb,
      largura: b.largura - 28,
      altura: b.altura - (yb - b.y) - 58,
    },
    mv.saidasPorTempoDeCasa.map((f) => ({
      rotulo: f.rotulo,
      valor: f.pessoas,
    })),
    { cor: CORES.ambar },
  );
  miniIndicador(
    p,
    b.x + 14,
    b.y + b.altura - 40,
    b.largura - 28,
    "Saíram antes de 90 dias",
    mv.saidasAntesDe90Dias,
    (n) => percentual(n, 0),
    "das saídas do período",
  );
}

function movimentacaoRetencao(
  m: Montagem,
  p: PaginaPdf,
  rotulo: string,
  s: Selo,
): void {
  const { i } = m;
  const mv = i.movimentacao;
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo: tituloDaRetencao(i),
    texto:
      "A retenção mostra quem entrou em cada trimestre e continua no time no fim do período. O funil de recrutamento fica no Dashboard, na aba Movimentação.",
    numeros: [
      {
        valor: valorOuTraco(mv.retencao90, (n) => percentual(n, 0)),
        rotulo: motivoOu(
          mv.retencao90,
          "de quem completou 90 dias de casa continuou",
        ),
      },
    ],
    completar: [
      {
        titulo: "Recrutamento ainda sem fonte",
        texto:
          "Funil e tempo até contratar aparecem quando houver vagas no Evolli.",
      },
    ],
  });
  const c: Caixa = {
    x: DIREITA,
    y: TOPO - 6,
    largura: LARGURA_DIREITA,
    altura: 250,
  };
  cartao(p, c);
  const y = cabecalhoDoCartao(
    p,
    c,
    "Quem entrou e ficou",
    "Por trimestre de admissão: quem continua no time no fim do período",
  );
  const larg = (c.largura - 28) / 4;
  mv.retencao.forEach((t, k) => {
    const x = c.x + 14 + k * larg;
    retanguloArredondado(p, x, y + 4, larg - 10, 150, 6, {
      preenchimento: CORES.fundo,
    });
    p.texto(
      x + 12,
      y + 24,
      `${t.trimestre}º trimestre`,
      T(8.5, CORES.tinta, true),
    );
    const v = valorOuTraco(t.taxa, (n) => percentual(n, 0));
    p.texto(
      x + 12,
      y + 62,
      v,
      T(24, v === TRACO ? CORES.apagado : CORES.azul, true),
    );
    p.texto(
      x + 12,
      y + 78,
      cortarTexto(motivoOu(t.taxa, "continuam no time"), larg - 34, 7),
      T(7, t.taxa.valor === null ? CORES.ambar : CORES.suave),
    );
    barraDeProgresso(
      p,
      x + 12,
      y + 92,
      larg - 34,
      t.taxa.valor === null ? null : t.taxa.valor / 100,
      CORES.azul,
      5,
    );
    p.texto(
      x + 12,
      y + 118,
      plural(t.admitidos, "admitido", "admitidos"),
      T(8, CORES.tinta),
    );
    p.texto(
      x + 12,
      y + 132,
      t.ficaram === 1 ? "1 ficou" : `${inteiro(t.ficaram)} ficaram`,
      T(8, CORES.suave),
    );
  });
  p.texto(
    c.x + 14,
    c.y + c.altura - 12,
    '"—": trimestre sem admissão ou que ainda não começou (nunca zero por falta de dado).',
    T(7, CORES.apagado),
  );
  const c2: Caixa = {
    x: DIREITA,
    y: c.y + c.altura + 12,
    largura: LARGURA_DIREITA,
    altura: BASE - (c.y + c.altura + 12),
  };
  cartao(p, c2);
  const y2 = cabecalhoDoCartao(
    p,
    c2,
    "Funil de recrutamento e tempo até contratar",
    "Candidatos por etapa e dias entre abrir e fechar a vaga",
  );
  blocoSemDado(
    p,
    {
      x: c2.x + 14,
      y: y2,
      largura: c2.largura - 28,
      altura: c2.altura - (y2 - c2.y) - 14,
    },
    "Ainda sem fonte no Evolli",
    "O Evolli ainda não tem o módulo de recrutamento. Quando houver vagas cadastradas, o funil e o tempo até contratar entram neste relatório.",
  );
}

// --- Capítulo 04 -------------------------------------------------------------

function remuneracao(m: Montagem, p: PaginaPdf, rotulo: string, s: Selo): void {
  const { i } = m;
  const r = i.remuneracao;
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo:
      r.mediana.valor !== null
        ? `O salário mediano do cadastro é ${moeda(r.mediana.valor)}`
        : "Este capítulo depende dos salários do cadastro",
    texto:
      "Os números vêm do salário cadastrado de cada pessoa ativa. O custo total de pessoas (encargos, horas extras e benefícios pagos) depende da folha de pagamento, que é feita fora do Evolli.",
    numeros: [
      {
        valor: inteiro(r.comSalario),
        rotulo:
          r.comSalario === 1
            ? "pessoa com salário no cadastro"
            : "pessoas com salário no cadastro",
      },
      {
        valor: inteiro(r.promocoes),
        rotulo:
          r.promocoes === 1 ? "promoção no período" : "promoções no período",
      },
    ],
    completar:
      r.semSalario > 0
        ? [
            {
              titulo: "Preencha o salário",
              texto: `${plural(r.semSalario, "pessoa ativa está", "pessoas ativas estão")} sem salário no cadastro.`,
            },
          ]
        : [],
  });
  const destaque: Caixa = {
    x: DIREITA,
    y: TOPO - 6,
    largura: LARGURA_DIREITA,
    altura: 120,
  };
  retanguloArredondado(
    p,
    destaque.x,
    destaque.y,
    destaque.largura,
    destaque.altura,
    10,
    { preenchimento: CORES.azulEscuro },
  );
  p.texto(
    destaque.x + 20,
    destaque.y + 24,
    "SALÁRIO MEDIANO DO CADASTRO",
    T(7, CORES.azulClaro, true),
  );
  p.texto(
    destaque.x + 20,
    destaque.y + 70,
    valorOuTraco(r.mediana, moeda),
    T(36, CORES.branco, true),
  );
  textoQuebrado(
    p,
    destaque.x + 300,
    destaque.y + 50,
    destaque.largura - 320,
    r.mediana.valor !== null
      ? "Metade das pessoas ativas ganha menos que isso e metade ganha mais."
      : (r.mediana.motivo ?? ""),
    { tamanho: 9, cor: CORES.branco, entrelinha: 12 },
    3,
  );
  p.texto(
    destaque.x + 20,
    destaque.y + destaque.altura - 16,
    "Sem encargos e sem benefícios: o custo depende da folha fechada.",
    T(7, CORES.azulClaro),
  );
  const [[a, b]] = grade(
    {
      x: DIREITA,
      y: destaque.y + destaque.altura + 12,
      largura: LARGURA_DIREITA,
      altura: BASE - (destaque.y + destaque.altura + 12),
    },
    2,
    1,
  ) as [[Caixa, Caixa]];
  cartaoDeDistribuicao(
    p,
    a,
    "Faixas salariais",
    "Pessoas ativas por faixa do salário cadastrado",
    r.faixas,
    "Sem pessoas ativas.",
  );
  cartao(p, b);
  const yb = cabecalhoDoCartao(
    p,
    b,
    "Benefícios ativos",
    "Pessoas em cada benefício no fim do período",
  );
  if (r.beneficios.length === 0) {
    blocoSemDado(
      p,
      {
        x: b.x + 14,
        y: yb,
        largura: b.largura - 28,
        altura: b.altura - (yb - b.y) - 14,
      },
      "Nenhum benefício ativo",
      "Cadastre os benefícios no módulo Benefícios para vê-los aqui.",
    );
  } else {
    const linha = Math.min(
      22,
      (b.altura - (yb - b.y) - 20) / Math.min(10, r.beneficios.length),
    );
    r.beneficios.slice(0, 10).forEach((x, k) => {
      const ly = yb + k * linha + 10;
      p.texto(
        b.x + 14,
        ly,
        cortarTexto(x.nome, b.largura - 140, 8.5),
        T(8.5, CORES.tinta),
      );
      p.textoADireita(
        b.x + b.largura - 14,
        ly,
        x.pessoas === null
          ? "menos de 3"
          : plural(x.pessoas, "pessoa", "pessoas"),
        T(8, x.pessoas === null ? CORES.apagado : CORES.tinta, true),
      );
      p.linha(b.x + 14, ly + 6, b.x + b.largura - 14, ly + 6, CORES.linha, 0.4);
    });
    if (r.beneficios.length > 10)
      p.texto(
        b.x + 14,
        b.y + b.altura - 10,
        `e mais ${plural(r.beneficios.length - 10, "benefício", "benefícios")}.`,
        T(7, CORES.apagado),
      );
  }
}

// --- Capítulo 05 -------------------------------------------------------------

function climaFerias(m: Montagem, p: PaginaPdf, rotulo: string, s: Selo): void {
  const { i } = m;
  const f = i.ferias;
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo: tituloDasFerias(i),
    texto: `Situação no dia ${dataCurta(i.periodo.fim)} das ${plural(f.elegiveis, "pessoa", "pessoas")} com férias calculadas (CLT e estágio). Férias vencidas são pagas em dobro.`,
    numeros: [
      { valor: inteiro(f.vencidas), rotulo: "com férias vencidas" },
      {
        valor: inteiro(f.aVencer),
        rotulo: "com o prazo de gozo nos próximos 60 dias",
      },
    ],
  });
  const c: Caixa = {
    x: DIREITA,
    y: TOPO - 6,
    largura: LARGURA_DIREITA,
    altura: 210,
  };
  cartao(p, c);
  const y = cabecalhoDoCartao(
    p,
    c,
    "Férias",
    `Situação das ${plural(f.elegiveis, "pessoa", "pessoas")} com férias calculadas`,
  );
  numeroGrande(
    p,
    c.x + 14,
    y + 18,
    inteiro(f.vencidas),
    f.vencidas === 1
      ? "pessoa com férias vencidas"
      : "pessoas com férias vencidas",
  );
  const partes: [string, number, Cor][] = [
    ["Vencidas", f.vencidas, CORES.vermelho],
    ["Em férias", f.emFerias, CORES.azul],
    ["Vencem em até 60 dias", f.aVencer, CORES.ambar],
    ["No 1º ano (sem direito ainda)", f.primeiroAno, CORES.azulClaro],
    ["Em dia", f.emDia, CORES.verde],
  ];
  const bx = c.x + 14;
  const bw = c.largura - 28;
  let acc = 0;
  retanguloArredondado(p, bx, y + 34, bw, 10, 5, {
    preenchimento: CORES.cinzaSuave,
  });
  for (const [, n, cor] of partes) {
    if (f.elegiveis === 0 || n === 0) continue;
    const w = (n / f.elegiveis) * bw;
    p.retangulo(bx + acc, y + 34, w, 10, { preenchimento: cor });
    acc += w;
  }
  partes.forEach(([r, n, cor], k) => {
    const lx = bx + (k % 2) * (bw / 2);
    const ly = y + 66 + Math.floor(k / 2) * 18;
    legenda(p, lx, ly, cor, r);
    p.textoADireita(lx + bw / 2 - 20, ly, inteiro(n), T(8, CORES.tinta, true));
  });
  p.texto(
    c.x + 14,
    c.y + c.altura - 10,
    `${plural(f.outrosTipos, "pessoa com outro tipo de contrato não entra", "pessoas com outro tipo de contrato não entram")} (PJ, aprendiz e outros).`,
    T(7, CORES.apagado),
  );
  const c2: Caixa = {
    x: DIREITA,
    y: c.y + c.altura + 12,
    largura: LARGURA_DIREITA,
    altura: BASE - (c.y + c.altura + 12),
  };
  cartao(p, c2);
  const y2 = cabecalhoDoCartao(
    p,
    c2,
    "Saídas programadas",
    "Pessoas que começam férias aprovadas em cada mês",
  );
  if (f.saidasProgramadas === null) {
    blocoSemDado(
      p,
      {
        x: c2.x + 14,
        y: y2,
        largura: c2.largura - 28,
        altura: c2.altura - (y2 - c2.y) - 14,
      },
      "Ano encerrado",
      "As saídas programadas olham os próximos 6 meses e só aparecem no relatório do ano atual.",
    );
  } else {
    barras(
      p,
      {
        x: c2.x + 14,
        y: y2,
        largura: c2.largura - 28,
        altura: c2.altura - (y2 - c2.y) - 14,
      },
      f.saidasProgramadas.map((x) => ({
        rotulo: `${mesCurto(Number(x.mes.slice(5, 7)) - 1)}/${x.mes.slice(2, 4)}`,
        valor: x.pessoas,
      })),
      { cor: CORES.azul },
    );
  }
}

const ROTULO_DA_AUSENCIA: Record<string, string> = {
  licenca_medica: "Licença médica",
  falta_justificada: "Falta justificada",
  falta_sem_justificativa: "Falta sem justificativa",
  afastamento: "Afastamento",
};

function climaAusencias(
  m: Montagem,
  p: PaginaPdf,
  rotulo: string,
  s: Selo,
): void {
  const { i } = m;
  const a = i.ausencias;
  const medica = a.porTipo.find((t) => t.tipo === "licenca_medica")!.dias;
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo: tituloDasAusencias(i),
    texto: `${plural(a.diasPerdidos, "dia útil perdido", "dias úteis perdidos")} desde 1º de janeiro, em faltas, licenças médicas e afastamentos aprovados. Férias, folgas e home office não contam.`,
    numeros: [
      {
        valor:
          a.diasPerdidos > 0
            ? percentual((medica / a.diasPerdidos) * 100, 0)
            : TRACO,
        rotulo:
          a.diasPerdidos > 0
            ? "dos dias perdidos foram licenças médicas"
            : "nenhum dia perdido no período",
      },
      {
        valor: valorOuTraco(a.absenteismoDoUltimoMes, (n) => percentual(n)),
        rotulo: motivoOu(
          a.absenteismoDoUltimoMes,
          `de absenteísmo em ${nomeDoMes(i.periodo.meses - 1)}`,
        ),
      },
    ],
  });
  const c = AREA_DIREITA;
  cartao(p, c);
  const y = cabecalhoDoCartao(
    p,
    c,
    "Ausências",
    "Dias úteis perdidos ÷ (pessoas ativas × dias úteis)",
  );
  numeroGrande(
    p,
    c.x + 14,
    y + 18,
    valorOuTraco(a.absenteismo, (n) => percentual(n)),
    "de absenteísmo no período",
    24,
  );
  let lx = c.x + c.largura - 380;
  a.porTipo.forEach((t, k) => {
    const cor = [CORES.azul, CORES.azulEscuro, CORES.ambar, CORES.azulMedio][
      k
    ]!;
    legenda(p, lx, y + 4, cor, ROTULO_DA_AUSENCIA[t.tipo]!, 7);
    p.texto(
      lx + 9,
      y + 18,
      plural(t.dias, "dia", "dias"),
      T(8, CORES.tinta, true),
    );
    lx += 96;
  });
  p.texto(
    c.x + 14,
    y + 40,
    "DIA A DIA (DIAS ÚTEIS)",
    T(6.5, CORES.apagado, true),
  );
  const maxDia = Math.max(1, ...a.mapa.values());
  gradeDeCalendario(
    p,
    c.x + 14,
    y + 50,
    i.periodo.ano,
    (d) => {
      const n = a.mapa.get(d) ?? 0;
      return n === 0 ? 0 : Math.max(1, Math.ceil((n / maxDia) * 4));
    },
    { ate: i.periodo.fim, celula: 7.6 },
  );
  let gx = c.x + 130;
  p.texto(gx, y + 40, "Menos", T(6.5, CORES.apagado));
  gx += 24;
  [
    CORES.cinzaSuave,
    CORES.azulClaro,
    CORES.azulMedio,
    CORES.azul,
    CORES.azulEscuro,
  ].forEach((cor) => {
    p.retangulo(gx, y + 34, 7, 7, { preenchimento: cor });
    gx += 9;
  });
  p.texto(gx + 2, y + 40, "Mais pessoas fora", T(6.5, CORES.apagado));
  const yb = y + 130;
  p.texto(c.x + 14, yb, "DIAS PERDIDOS MÊS A MÊS", T(6.5, CORES.apagado, true));
  barras(
    p,
    {
      x: c.x + 14,
      y: yb + 6,
      largura: c.largura - 28,
      altura: c.altura - (yb - c.y) - 34,
    },
    a.porMes.map((n, k) => ({
      rotulo: mesCurto(k),
      valor: n,
      destaque: a.mesDePico === k,
    })),
    { cor: CORES.azulMedio, corDestaque: CORES.azulEscuro },
  );
  p.texto(
    c.x + 14,
    c.y + c.altura - 10,
    a.mesDePico !== null
      ? `${nomeDoMes(a.mesDePico).charAt(0).toUpperCase()}${nomeDoMes(a.mesDePico).slice(1)} foi o mês com mais dias perdidos.`
      : "Nenhum dia perdido no período.",
    T(7, CORES.apagado),
  );
}

const SOBRE_A_PESQUISA: Record<
  string,
  {
    titulo: string;
    mede: string;
    resultado: string;
    formatar: (n: number) => string;
  }
> = {
  clima: {
    titulo: "Clima",
    mede: "Como as pessoas veem liderança, respeito, orgulho e convivência no trabalho.",
    resultado: "média geral (0 a 10)",
    formatar: (n) => decimal(n),
  },
  enps: {
    titulo: "eNPS",
    mede: "Quanto as pessoas recomendariam a empresa como lugar para trabalhar (de −100 a 100).",
    resultado: "eNPS",
    formatar: (n) => decimal(n, 0),
  },
  nr1: {
    titulo: "NR-1 · Riscos psicossociais",
    mede: "Os fatores de risco psicossocial do trabalho, para o gerenciamento de riscos (PGR).",
    resultado: "média geral (0 a 10)",
    formatar: (n) => decimal(n),
  },
  saude_financeira: {
    titulo: "Saúde financeira",
    mede: "Como as pessoas lidam com o dinheiro e o quanto isso pesa no dia a dia.",
    resultado: "média geral (0 a 10)",
    formatar: (n) => decimal(n),
  },
};

function cartaoDePesquisa(p: PaginaPdf, c: Caixa, r: ResumoDaPesquisa): void {
  const sobre = SOBRE_A_PESQUISA[r.familia]!;
  cartao(p, c);
  const y = cabecalhoDoCartao(p, c, sobre.titulo, sobre.mede);
  const estado =
    r.estado === "aplicada"
      ? { t: "Aplicada no ano", f: CORES.verdeSuave, c: CORES.verde }
      : r.estado === "sem_respostas_suficientes"
        ? { t: "Menos de 3 respostas", f: CORES.ambarSuave, c: CORES.ambar }
        : { t: "Pesquisa a fazer", f: CORES.vermelhoSuave, c: CORES.vermelho };
  selo(
    p,
    c.x + c.largura - 14 - larguraDoTexto(estado.t, 7.5, true) - 14,
    c.y + 10,
    estado.t,
    { fundo: estado.f, texto: estado.c },
  );
  if (r.estado === "nao_aplicada") {
    blocoSemDado(
      p,
      {
        x: c.x + 14,
        y,
        largura: c.largura - 28,
        altura: c.altura - (y - c.y) - 14,
      },
      "Nenhuma pesquisa no ano",
      "Crie a pesquisa em Pesquisas. Uma por ano já mostra a tendência; grupos com menos de 3 respostas não aparecem.",
    );
    return;
  }
  numeroGrande(
    p,
    c.x + 14,
    y + 26,
    valorOuTraco(r.resultado, sobre.formatar),
    r.resultado.valor === null ? (r.resultado.motivo ?? "") : sobre.resultado,
    26,
  );
  miniIndicador(
    p,
    c.x + 14,
    c.y + c.altura - 44,
    150,
    "Adesão",
    r.adesao,
    (n) => percentual(n, 0),
    "da pesquisa usada",
  );
  p.texto(
    c.x + c.largura / 2,
    c.y + c.altura - 44,
    plural(r.pesquisas, "pesquisa", "pesquisas"),
    T(15, CORES.tinta, true),
  );
  p.texto(
    c.x + c.largura / 2,
    c.y + c.altura - 31,
    `com ${plural(r.respostas, "resposta", "respostas")} no ano`,
    T(7.5, CORES.suave),
  );
}

function climaPesquisas(
  m: Montagem,
  p: PaginaPdf,
  rotulo: string,
  s: Selo,
): void {
  const { i } = m;
  const pq = i.pesquisas;
  colunaEsquerda(p, {
    etiqueta: rotulo,
    selo: s,
    titulo:
      pq.aFazer === 0
        ? "As pesquisas do ano"
        : `${plural(pq.aFazer, "pesquisa", "pesquisas")} a fazer`,
    texto:
      "Clima, eNPS e NR-1 mostram como as pessoas veem a empresa e os riscos do trabalho. Resultados só aparecem com 3 respostas ou mais, para ninguém ser identificado.",
    completar: [pq.clima, pq.enps, pq.nr1]
      .filter((x) => x.estado === "nao_aplicada")
      .map((x) => ({
        titulo: `Aplique a pesquisa de ${SOBRE_A_PESQUISA[x.familia]!.titulo}`,
        texto: "Em Pesquisas, escolha o modelo e envie ao time.",
      })),
  });
  const [[a, b], [c, d]] = grade(AREA_DIREITA, 2, 2) as [
    [Caixa, Caixa],
    [Caixa, Caixa],
  ];
  cartaoDePesquisa(p, a, pq.clima);
  cartaoDePesquisa(p, b, pq.enps);
  cartaoDePesquisa(p, c, pq.nr1);
  cartaoDePesquisa(p, d, pq.saudeFinanceira);
}

// --- Fechamento --------------------------------------------------------------

function comoCalculamos(m: Montagem, p: PaginaPdf): void {
  const { i, meta } = m;
  const q = i.quadro;
  colunaEsquerda(p, {
    etiqueta: "Sobre os dados",
    titulo: "Como os números são calculados",
    texto: `Todos os números vêm do cadastro da empresa no Evolli, como estava em ${meta.geradoEm}. O relatório usa o mesmo período do Dashboard no filtro do ano.`,
    numeros: [
      {
        valor: `${MINIMO_DO_GRUPO} pessoas`,
        rotulo:
          "é o mínimo para um grupo aparecer, para ninguém ser identificado",
      },
      {
        valor: i.periodo.ateHoje ? "Ano atual" : "Ano encerrado",
        rotulo: i.periodo.ateHoje
          ? "de 1º de janeiro até hoje em todos os indicadores"
          : "de 1º de janeiro a 31 de dezembro",
      },
    ],
  });
  const cards = grade(
    { x: DIREITA, y: TOPO - 6, largura: LARGURA_DIREITA, altura: 330 },
    2,
    3,
  );
  const formulas: { t: string; f: string; ex: string }[] = [
    {
      t: "Turnover",
      f: "Desligamentos no período ÷ média mensal de pessoas ativas",
      ex:
        i.movimentacao.turnoverAnual.valor === null
          ? `sem base: ${i.movimentacao.turnoverAnual.motivo}`
          : `${inteiro(q.saidas)} ÷ ${decimal(q.mediaDeAtivos.valor ?? 0)} = ${percentual(i.movimentacao.turnoverAnual.valor)}`,
    },
    {
      t: "Absenteísmo",
      f: "Dias úteis perdidos ÷ (pessoas ativas × dias úteis)",
      ex:
        i.ausencias.absenteismo.valor === null
          ? `sem base: ${i.ausencias.absenteismo.motivo}`
          : `${inteiro(i.ausencias.diasPerdidos)} ÷ ${inteiro(i.ausencias.diasPossiveis)} = ${percentual(i.ausencias.absenteismo.valor)}`,
    },
    {
      t: "Pessoas ativas",
      f: "Admitidas até o dia e sem desligamento efetivado até ele",
      ex: `${inteiro(q.ativosNoInicio)} + ${inteiro(q.entradas)} − ${inteiro(q.saidas)} = ${inteiro(q.ativosNoFim)}`,
    },
    {
      t: "Retenção",
      f: "Quem entrou no trimestre e continua no time no fim do período",
      ex: 'trimestre sem admissão aparece como "—"',
    },
    {
      t: "Salário mediano",
      f: "O salário do meio, entre os salários cadastrados das pessoas ativas",
      ex:
        valorOuTraco(i.remuneracao.mediana, moeda) === TRACO
          ? `sem base: ${i.remuneracao.mediana.motivo}`
          : `com ${plural(i.remuneracao.comSalario, "salário", "salários")}`,
    },
    {
      t: "eNPS",
      f: "% de promotores (9 e 10) − % de detratores (0 a 6)",
      ex:
        i.pesquisas.enps.resultado.valor === null
          ? `sem base: ${i.pesquisas.enps.resultado.motivo}`
          : `eNPS do ano: ${decimal(i.pesquisas.enps.resultado.valor, 0)}`,
    },
  ];
  formulas.forEach((f, n) => {
    const c = cards[Math.floor(n / 2)]![n % 2]!;
    cartao(p, c);
    p.texto(c.x + 14, c.y + 20, f.t, T(10, CORES.tinta, true));
    textoQuebrado(
      p,
      c.x + 14,
      c.y + 34,
      c.largura - 28,
      f.f,
      { tamanho: 7.5, cor: CORES.suave, entrelinha: 10 },
      2,
    );
    retanguloArredondado(
      p,
      c.x + 14,
      c.y + c.altura - 30,
      c.largura - 28,
      18,
      4,
      { preenchimento: CORES.azulSuave },
    );
    p.texto(
      c.x + 20,
      c.y + c.altura - 18,
      cortarTexto(f.ex, c.largura - 40, 7.5),
      T(7.5, CORES.azul, true),
    );
  });
  const c: Caixa = {
    x: DIREITA,
    y: TOPO + 336,
    largura: LARGURA_DIREITA,
    altura: BASE - TOPO - 336,
  };
  cartao(p, c);
  p.texto(c.x + 14, c.y + 20, "De onde vêm os dados", T(9, CORES.tinta, true));
  textoQuebrado(
    p,
    c.x + 14,
    c.y + 34,
    c.largura / 2 - 24,
    "Cadastro de colaboradores, contratos e salários, movimentações efetivadas, benefícios, férias e ausências aprovadas, e as pesquisas do ano.",
    { tamanho: 7.5, cor: CORES.suave, entrelinha: 10 },
    5,
  );
  p.texto(
    c.x + c.largura / 2 + 6,
    c.y + 20,
    "O que fica de fora",
    T(9, CORES.tinta, true),
  );
  textoQuebrado(
    p,
    c.x + c.largura / 2 + 6,
    c.y + 34,
    c.largura / 2 - 20,
    "Folha de pagamento e encargos (feitos fora do Evolli) e recrutamento. Quem não tem um campo preenchido fica fora da análise daquele campo, e isso é dito na página.",
    { tamanho: 7.5, cor: CORES.suave, entrelinha: 10 },
    5,
  );
}

function contracapa(m: Montagem): void {
  const { meta } = m;
  const p = m.nova(null, CORES.branco, false);
  const painel = 560;
  p.retangulo(painel, 0, L - painel, A, { preenchimento: CORES.azulEscuro });
  // A marca do Evolli em branco sobre o painel escuro.
  desenharMarca(p, MARCA_HORIZONTAL, painel + 34, 170, 32, "branco");
  p.texto(painel + 34, 250, "Os números do time,", T(18, CORES.branco, true));
  p.texto(painel + 34, 274, "sempre à mão.", T(18, CORES.branco, true));
  textoQuebrado(
    p,
    painel + 34,
    304,
    L - painel - 70,
    "Abra o Dashboard do Evolli para ver os dados de hoje e exportar de novo.",
    { tamanho: 9, cor: CORES.azulClaro, entrelinha: 13 },
  );
  const x = M + 12;
  const limite = painel - 40;
  desenharMarca(p, MARCA_SIMBOLO, x, 84, 18);
  p.texto(x, 130, "SOBRE ESTE RELATÓRIO", T(7.5, CORES.azul, true));
  p.texto(x, 166, "Antes de compartilhar", T(26, CORES.tinta, true));
  const itens = [
    [
      "De onde vêm os números",
      `Do cadastro da empresa no Evolli (colaboradores, contratos, movimentações, benefícios, férias, ausências e pesquisas), como estava em ${meta.geradoEm}.`,
    ],
    [
      "Como manter atualizado",
      "Os números mudam quando o cadastro muda. Para os dados de hoje, abra o Dashboard e gere o relatório de novo.",
    ],
    [
      "Confidencialidade",
      "O relatório tem dados do time. Compartilhe só com quem precisa. Grupos com menos de 3 pessoas não aparecem, e nenhum nome de pessoa entra no arquivo.",
    ],
  ];
  let y = 200;
  itens.forEach(([t, d], k) => {
    p.linha(x, y, limite, y, CORES.linha, 0.8);
    p.texto(x, y + 26, String(k + 1).padStart(2, "0"), T(8, CORES.azul, true));
    p.texto(x + 30, y + 26, t!, T(11, CORES.tinta, true));
    y =
      textoQuebrado(p, x + 30, y + 44, limite - x - 30, d!, {
        tamanho: 8.5,
        cor: CORES.suave,
        entrelinha: 12,
      }) + 10;
  });
  p.linha(x, y, limite, y, CORES.linha, 0.8);
}

function sumario(
  m: Montagem,
  p: PaginaPdf,
  caps: readonly CapituloDoRelatorio[],
  paginaComo: number,
): void {
  p.texto(M, TOPO + 12, "SUMÁRIO", T(7.5, CORES.azul, true));
  p.texto(M, TOPO + 52, "O que tem neste", T(28, CORES.tinta, true));
  p.texto(M, TOPO + 84, "relatório", T(28, CORES.tinta, true));
  textoQuebrado(
    p,
    M,
    TOPO + 112,
    250,
    "Cinco capítulos, na ordem das abas do Dashboard. Cada um abre com um resumo e segue com os gráficos e o que eles querem dizer.",
    { tamanho: 9, cor: CORES.suave, entrelinha: 13 },
  );
  let y = TOPO + 190;
  for (const [n, t, d] of [
    ["03", "Destaques do ano", "Os números que mais importam, numa página"],
    [
      String(paginaComo).padStart(2, "0"),
      "Como calculamos",
      "Fórmulas, fontes e o que fica de fora",
    ],
  ] as const) {
    p.linha(M, y, M + 250, y, CORES.linha, 0.6);
    p.texto(M, y + 18, n, T(8, CORES.azul, true));
    p.texto(M + 24, y + 18, t, T(9, CORES.tinta, true));
    p.texto(M + 24, y + 30, d, T(7.5, CORES.apagado));
    y += 42;
  }
  const x = 330;
  const h = (BASE - TOPO) / caps.length - 8;
  caps.forEach((c, k) => {
    const cy = TOPO - 6 + k * (h + 8);
    cartao(p, { x, y: cy, largura: L - M - x, altura: h });
    p.texto(x + 18, cy + h / 2 + 12, c.numero, T(30, CORES.azul, true));
    p.texto(x + 80, cy + h / 2 - 4, c.titulo, T(13, CORES.tinta, true));
    selo(
      p,
      x + 88 + larguraDoTexto(c.titulo, 13, true),
      cy + h / 2 - 15,
      textoDoSelo(c.selo),
      coresDoSelo(c.selo),
      7,
    );
    textoQuebrado(
      p,
      x + 80,
      cy + h / 2 + 12,
      L - M - x - 180,
      c.descricao,
      { tamanho: 8, cor: CORES.suave, entrelinha: 10 },
      2,
    );
    const pags =
      c.paginaInicial === c.paginaFinal
        ? `pág. ${String(c.paginaInicial).padStart(2, "0")}`
        : `págs. ${String(c.paginaInicial).padStart(2, "0")}–${String(c.paginaFinal).padStart(2, "0")}`;
    p.textoADireita(L - M - 18, cy + h / 2 + 3, pags, T(8, CORES.tinta, true));
  });
}

// ---------------------------------------------------------------------------

/**
 * Monta o relatório inteiro. Os bytes só saem com `documento.bytes()`: a
 * prévia usa só `paginas` e `capitulos` (paginação a seco).
 */
export function montarRelatorioAnual(
  i: IndicadoresDoAno,
  meta: MetaDoRelatorio,
): RelatorioMontado {
  // T223 — a fonte do sistema (Parkinsans), embutida; as larguras de toda a
  // montagem (quebra, corte e alinhamento) vêm dela.
  const fontes = fontesDoRelatorio();
  return comFontes(fontes, () => montar(i, meta, fontes));
}

let dadosDasFontes: { normal: DadosDaFonte; negrito: DadosDaFonte } | null =
  null;

/** Uma fonte por documento (cada uma registra os glifos que usou). */
function fontesDoRelatorio(): FontesDoDocumento {
  dadosDasFontes ??= {
    normal: lerFonte(PARKINSANS_REGULAR),
    negrito: lerFonte(PARKINSANS_SEMINEGRITO),
  };
  return {
    normal: fonteEmbutida(dadosDasFontes.normal),
    negrito: fonteEmbutida(dadosDasFontes.negrito),
  };
}

function montar(
  i: IndicadoresDoAno,
  meta: MetaDoRelatorio,
  fontes: FontesDoDocumento,
): RelatorioMontado {
  const m = new Montagem(i, meta, fontes);
  capa(m);
  const pSumario = m.nova("Sumário");
  const rotulos = {
    c1: "01 · Visão geral",
    c2: "02 · Pessoas",
    c3: "03 · Movimentação",
    c4: "04 · Remuneração",
    c5: "05 · Clima e saúde",
  };
  destaques(m, rotulos);
  const capitulos: CapituloDoRelatorio[] = [];
  const capitulo = (
    numero: string,
    titulo: string,
    descricao: string,
    selo: Selo,
    paginas: readonly { titulo: string; desenhar: (p: PaginaPdf) => void }[],
    resumo: () => {
      resumo: string;
      kpis: {
        rotulo: string;
        ind: Indicador;
        fmt: (n: number) => string;
        nota: string;
      }[];
    },
  ) => {
    const rotulo = `${numero} · ${titulo}`;
    const pAbertura = m.nova(rotulo);
    const secoes = paginas.map((s) => {
      const p = m.nova(rotulo);
      s.desenhar(p);
      return { titulo: s.titulo, pagina: p };
    });
    abertura(m, pAbertura, {
      numero,
      titulo,
      descricao,
      secoes,
      selo,
      ...resumo(),
    });
    capitulos.push({
      numero,
      titulo,
      descricao,
      selo,
      paginaInicial: m.numero(pAbertura),
      paginaFinal: m.numero(secoes[secoes.length - 1]!.pagina),
    });
  };
  const q = i.quadro;
  const valor = (n: number): Indicador => ({ valor: n, motivo: null });

  capitulo(
    "01",
    "Visão geral",
    "Quantas pessoas o time tem, quem entrou e saiu, como elas se dividem e há quanto tempo estão na empresa.",
    i.selos.visaoGeral,
    [
      {
        titulo: "Quadro de colaboradores",
        desenhar: (p) => visaoGeralQuadro(m, p, rotulos.c1, i.selos.visaoGeral),
      },
      {
        titulo: "Distribuição, retrato e tempo de casa",
        desenhar: (p) => visaoGeralTime(m, p, rotulos.c1, i.selos.visaoGeral),
      },
    ],
    () => ({
      resumo: `${fraseDoTamanho(i)} ${fraseDeEntradasESaidas(q.entradas, q.saidas)}`,
      kpis: [
        {
          rotulo: "Pessoas ativas",
          ind: valor(q.ativosNoFim),
          fmt: inteiro,
          nota: `eram ${inteiro(q.ativosNoInicio)} em 1º/jan`,
        },
        {
          rotulo: "Turnover no ano",
          ind: i.movimentacao.turnoverAnual,
          fmt: (n) => percentual(n),
          nota: plural(q.saidas, "saída", "saídas"),
        },
        {
          rotulo: "Absenteísmo",
          ind: i.ausencias.absenteismo,
          fmt: (n) => percentual(n),
          nota: "no período",
        },
        {
          rotulo: "Salário mediano",
          ind: i.remuneracao.mediana,
          fmt: moeda,
          nota: "do cadastro",
        },
      ],
    }),
  );
  capitulo(
    "02",
    "Pessoas",
    "Quem forma o time: idade, gênero, gerações, escolaridade, gestão, onde trabalham e se o cadastro está completo.",
    i.selos.pessoas,
    [
      {
        titulo: "Idade, gerações e escolaridade",
        desenhar: (p) => pessoasIdade(m, p, rotulos.c2, i.selos.pessoas),
      },
      {
        titulo: "Gestão, locais e qualidade do cadastro",
        desenhar: (p) => pessoasCadastro(m, p, rotulos.c2, i.selos.pessoas),
      },
    ],
    () => ({
      resumo: [
        i.retrato.idadeMedia.valor !== null
          ? `O time tem idade média de ${decimal(i.retrato.idadeMedia.valor, 0)} anos.`
          : "Faltam datas de nascimento para a idade média.",
        i.cadastro.percentual.valor !== null
          ? `${percentual(i.cadastro.percentual.valor, 0)} do cadastro está preenchido.`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
      kpis: [
        {
          rotulo: "Idade média",
          ind: i.retrato.idadeMedia,
          fmt: (n) => `${decimal(n, 0)} anos`,
          nota: "das pessoas ativas",
        },
        {
          rotulo: "Tempo de casa",
          ind: i.tempoDeCasa.mediaAnos,
          fmt: (n) => `${decimal(n)} anos`,
          nota: "em média",
        },
        {
          rotulo: "Mulheres na gestão",
          ind: i.gestao.mulheresNaGestao,
          fmt: (n) => percentual(n, 0),
          nota: "dos gestores",
        },
        {
          rotulo: "Cadastro completo",
          ind: i.cadastro.percentual,
          fmt: (n) => percentual(n, 0),
          nota: plural(i.cadastro.vazios, "campo vazio", "campos vazios"),
        },
      ],
    }),
  );
  capitulo(
    "03",
    "Movimentação",
    "Quem entrou, quem saiu, quando as pessoas saem e quem fica depois de entrar.",
    i.selos.movimentacao,
    [
      {
        titulo: "Turnover mês a mês e por departamento",
        desenhar: (p) =>
          movimentacaoTurnover(m, p, rotulos.c3, i.selos.movimentacao),
      },
      {
        titulo: "Retenção e recrutamento",
        desenhar: (p) =>
          movimentacaoRetencao(m, p, rotulos.c3, i.selos.movimentacao),
      },
    ],
    () => ({
      resumo: `${fraseDeEntradasESaidas(q.entradas, q.saidas)} O turnover ficou em ${valorOuTraco(i.movimentacao.turnoverAnual, (n) => percentual(n))}.`,
      kpis: [
        {
          rotulo: "Admissões",
          ind: valor(q.entradas),
          fmt: inteiro,
          nota: "no período",
        },
        {
          rotulo: "Desligamentos",
          ind: valor(q.saidas),
          fmt: inteiro,
          nota: "no período",
        },
        {
          rotulo: "Turnover no ano",
          ind: i.movimentacao.turnoverAnual,
          fmt: (n) => percentual(n),
          nota: "saídas ÷ média de ativos",
        },
        {
          rotulo: "Passaram dos 90 dias",
          ind: i.movimentacao.retencao90,
          fmt: (n) => percentual(n, 0),
          nota: "de quem entrou",
        },
      ],
    }),
  );
  capitulo(
    "04",
    "Remuneração",
    "Salário mediano e faixas do cadastro, benefícios ativos e promoções do ano. O custo total depende da folha.",
    i.selos.remuneracao,
    [
      {
        titulo: "Salários, benefícios e promoções",
        desenhar: (p) => remuneracao(m, p, rotulos.c4, i.selos.remuneracao),
      },
    ],
    () => ({
      resumo:
        i.remuneracao.mediana.valor !== null
          ? `O salário mediano do cadastro é ${moeda(i.remuneracao.mediana.valor)}, com ${plural(i.remuneracao.beneficios.length, "benefício ativo", "benefícios ativos")}.`
          : `Ainda sem salários suficientes no cadastro; ${plural(i.remuneracao.beneficios.length, "benefício ativo", "benefícios ativos")}.`,
      kpis: [
        {
          rotulo: "Salário mediano",
          ind: i.remuneracao.mediana,
          fmt: moeda,
          nota: "do cadastro",
        },
        {
          rotulo: "Com salário",
          ind: valor(i.remuneracao.comSalario),
          fmt: inteiro,
          nota: "pessoas ativas",
        },
        {
          rotulo: "Benefícios ativos",
          ind: valor(i.remuneracao.beneficios.length),
          fmt: inteiro,
          nota: "no fim do período",
        },
        {
          rotulo: "Promoções",
          ind: valor(i.remuneracao.promocoes),
          fmt: inteiro,
          nota: "no período",
        },
      ],
    }),
  );
  capitulo(
    "05",
    "Clima e saúde",
    "Férias vencidas e a vencer, ausências do ano e o que as pesquisas de clima, eNPS e NR-1 mostram.",
    i.selos.climaESaude,
    [
      {
        titulo: "Férias",
        desenhar: (p) => climaFerias(m, p, rotulos.c5, i.selos.climaESaude),
      },
      {
        titulo: "Ausências",
        desenhar: (p) => climaAusencias(m, p, rotulos.c5, i.selos.climaESaude),
      },
      {
        titulo: "Clima, eNPS e NR-1",
        desenhar: (p) => climaPesquisas(m, p, rotulos.c5, i.selos.climaESaude),
      },
    ],
    () => ({
      resumo: `${tituloDasAusencias(i)}. ${tituloDasFerias(i)}.`,
      kpis: [
        {
          rotulo: "Absenteísmo",
          ind: i.ausencias.absenteismo,
          fmt: (n) => percentual(n),
          nota: "no período",
        },
        {
          rotulo: "Férias vencidas",
          ind: valor(i.ferias.vencidas),
          fmt: inteiro,
          nota: "pessoas",
        },
        {
          rotulo: "eNPS",
          ind: i.pesquisas.enps.resultado,
          fmt: (n) => decimal(n, 0),
          nota: "do ano",
        },
        {
          rotulo: "Clima",
          ind: i.pesquisas.clima.resultado,
          fmt: (n) => decimal(n),
          nota: "média geral",
        },
      ],
    }),
  );
  const pComo = m.nova("Sobre os dados");
  comoCalculamos(m, pComo);
  contracapa(m);
  sumario(m, pSumario, capitulos, m.numero(pComo));
  // A capa diz o número de páginas, sabido só agora.
  if (m.paginasNaCapa) {
    const { p, x, y } = m.paginasNaCapa;
    p.texto(
      x,
      y,
      plural(m.doc.paginas.length, "página", "páginas"),
      T(8.5, CORES.tinta, true),
    );
  }
  m.decorar();
  return {
    documento: m.doc,
    paginas: m.doc.paginas.length,
    capitulos,
    nome: nomeDoArquivo(meta.empresa.nome, i.periodo),
  };
}
