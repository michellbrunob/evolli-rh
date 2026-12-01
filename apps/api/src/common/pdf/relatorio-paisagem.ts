/**
 * T223 — primitivas vetoriais para relatórios em A4 deitado, sobre o gerador
 * simples (`pdf-simples.ts`): cartões arredondados, barras, linha com área,
 * barras horizontais, grade de calendário, pontos, barra de progresso e uma
 * rosca desenhada por arcos de Bézier. Tudo é texto e vetor (pesquisável,
 * nítido em qualquer zoom); nenhuma imagem.
 *
 * Coordenadas em pontos, a partir do canto de CIMA à esquerda. A fonte é a
 * do documento: a Parkinsans embutida no relatório do ano (ou a Helvetica).
 */
import {
  cortarTexto,
  larguraDoTexto,
  type ComandoDoCaminho,
  type Cor,
  type EstiloDoTexto,
  type PaginaPdf,
} from "./pdf-simples";
import { quebrarLinhas } from "./relatorio-pdf";

/** A paleta do relatório (a do próprio Evolli, em azul). */
export const CORES = {
  // Tokens do design system (docs/DESIGN-SYSTEM-EVOLLI.md, tokens.css).
  tinta: [29, 29, 31], // --color-ink
  suave: [71, 84, 103], // --color-ink-muted
  apagado: [102, 112, 133],
  linha: [232, 232, 237], // --divider-soft
  fundo: [245, 245, 247], // --surface-neutral
  branco: [255, 255, 255],
  cartao: [252, 253, 255], // superfície do cartão, levemente azulada
  azul: [0, 102, 204], // --color-action
  azulEscuro: [0, 79, 158], // --color-action-hover
  azulProfundo: [0, 52, 112],
  azulMedio: [74, 140, 214],
  azulClaro: [191, 216, 242],
  azulSuave: [233, 242, 251], // --status-info-surface
  azulNevoa: [243, 248, 253],
  verde: [31, 107, 59], // --status-success-ink
  verdeSuave: [234, 246, 238], // --status-success-surface
  ambar: [138, 90, 0], // --status-warning-ink
  ambarSuave: [251, 243, 226], // --status-warning-surface
  vermelho: [161, 39, 47], // --status-danger-ink
  vermelhoSuave: [251, 235, 236], // --status-danger-surface
  cinzaSuave: [236, 238, 242],
} as const satisfies Record<string, Cor>;

export interface Caixa {
  readonly x: number;
  readonly y: number;
  readonly largura: number;
  readonly altura: number;
}

interface EstiloDaForma {
  readonly preenchimento?: Cor;
  readonly contorno?: Cor;
  readonly espessura?: number;
}

/** Constante da circunferência por Bézier (um quarto de círculo). */
const K = 0.5523;

/** Retângulo com cantos arredondados (o raio é limitado à metade do lado). */
export function retanguloArredondado(
  p: PaginaPdf,
  x: number,
  y: number,
  largura: number,
  altura: number,
  raio: number,
  estilo: EstiloDaForma,
): void {
  if (largura <= 0 || altura <= 0) return;
  const r = Math.max(0, Math.min(raio, largura / 2, altura / 2));
  const k = r * K;
  const d = x + largura;
  const b = y + altura;
  const c: ComandoDoCaminho[] = [
    ["m", x + r, y],
    ["l", d - r, y],
    ["c", d - r + k, y, d, y + r - k, d, y + r],
    ["l", d, b - r],
    ["c", d, b - r + k, d - r + k, b, d - r, b],
    ["l", x + r, b],
    ["c", x + r - k, b, x, b - r + k, x, b - r],
    ["l", x, y + r],
    ["c", x, y + r - k, x + r - k, y, x + r, y],
    ["h"],
  ];
  p.caminho(c, estilo);
}

/** O cartão branco com borda fina, base de cada bloco. */
export function cartao(
  p: PaginaPdf,
  caixa: Caixa,
  fundo: Cor = CORES.cartao,
): void {
  retanguloArredondado(p, caixa.x, caixa.y, caixa.largura, caixa.altura, 12, {
    preenchimento: fundo,
    contorno: CORES.linha,
    espessura: 0.6,
  });
}

/** Mistura de duas cores (0 = a primeira, 1 = a segunda). */
export function misturar(a: Cor, b: Cor, t: number): Cor {
  return [0, 1, 2].map((k) =>
    Math.round(a[k]! + (b[k]! - a[k]!) * t),
  ) as unknown as Cor;
}

/**
 * Fundo da página: um degradê vertical muito leve (faixas finas, vetor) e,
 * opcional, um brilho suave no canto (círculos concêntricos).
 */
export function fundoDaPagina(
  p: PaginaPdf,
  de: Cor,
  ate: Cor,
  brilho?: {
    readonly x: number;
    readonly y: number;
    readonly raio: number;
    readonly cor: Cor;
  },
): void {
  const faixas = 40;
  const h = p.altura / faixas;
  for (let k = 0; k < faixas; k += 1) {
    p.retangulo(0, k * h, p.largura, h + 0.6, {
      preenchimento: misturar(de, ate, k / (faixas - 1)),
    });
  }
  if (brilho) {
    const passos = 18;
    for (let k = 0; k < passos; k += 1) {
      const t = k / (passos - 1);
      const r = brilho.raio * (1 - t * 0.9);
      p.ponto(brilho.x, brilho.y, r, misturar(de, brilho.cor, t));
    }
  }
}

/**
 * Texto com quebra de linha na largura. Devolve o `y` da linha seguinte
 * (a base da próxima). Com `maxLinhas`, a última linha que cabe leva "…".
 */
export function textoQuebrado(
  p: PaginaPdf,
  x: number,
  y: number,
  largura: number,
  texto: string,
  estilo: EstiloDoTexto & { readonly entrelinha?: number },
  maxLinhas = Infinity,
): number {
  const tamanho = estilo.tamanho ?? 10;
  const entrelinha = estilo.entrelinha ?? tamanho * 1.35;
  let linhas = quebrarLinhas(texto, largura, tamanho, estilo.negrito);
  if (linhas.length > maxLinhas) {
    const resto = linhas.slice(maxLinhas - 1).join(" ");
    linhas = [
      ...linhas.slice(0, maxLinhas - 1),
      cortarTexto(resto, largura, tamanho, estilo.negrito),
    ];
  }
  let atual = y;
  for (const l of linhas) {
    p.texto(x, atual, l, estilo);
    atual += entrelinha;
  }
  return atual;
}

/** Uma pílula com texto (selo de estado). Devolve a largura desenhada. */
export function selo(
  p: PaginaPdf,
  x: number,
  y: number,
  texto: string,
  cores: { readonly fundo: Cor; readonly texto: Cor },
  tamanho = 7.5,
): number {
  const largura = larguraDoTexto(texto, tamanho, true) + 14;
  const altura = tamanho + 8;
  retanguloArredondado(p, x, y, largura, altura, altura / 2, {
    preenchimento: cores.fundo,
  });
  p.texto(x + 7, y + altura / 2 + tamanho * 0.36, texto, {
    tamanho,
    negrito: true,
    cor: cores.texto,
  });
  return largura;
}

/** Barra de progresso; `null` = sem dado (trilho tracejado, sem cheio). */
export function barraDeProgresso(
  p: PaginaPdf,
  x: number,
  y: number,
  largura: number,
  fracao: number | null,
  cor: Cor,
  altura = 4,
): void {
  if (fracao === null) {
    for (let i = 0; i < largura; i += 6) {
      p.linha(
        x + i,
        y + altura / 2,
        x + Math.min(i + 3, largura),
        y + altura / 2,
        CORES.linha,
        1,
      );
    }
    return;
  }
  retanguloArredondado(p, x, y, largura, altura, altura / 2, {
    preenchimento: CORES.cinzaSuave,
  });
  const cheio = Math.max(0, Math.min(1, fracao)) * largura;
  if (cheio > 0) {
    retanguloArredondado(p, x, y, Math.max(cheio, altura), altura, altura / 2, {
      preenchimento: cor,
    });
  }
}

/** Escala "bonita" do eixo: o máximo arredondado para cima. */
export function topoDoEixo(maximo: number): number {
  if (maximo <= 0) return 1;
  if (maximo <= 5) return Math.ceil(maximo);
  const ordem = 10 ** Math.floor(Math.log10(maximo));
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * ordem >= maximo) return m * ordem;
  }
  return 10 * ordem;
}

export interface BarraDaSerie {
  readonly rotulo: string;
  /** `null` = sem dado: um traço no lugar da barra, nunca uma barra de zero. */
  readonly valor: number | null;
  readonly destaque?: boolean;
}

/**
 * Barras verticais com rótulo embaixo e o valor em cima. O eixo vai de zero
 * ao topo "bonito" do maior valor.
 */
export function barras(
  p: PaginaPdf,
  caixa: Caixa,
  serie: readonly BarraDaSerie[],
  opcoes: {
    readonly cor: Cor;
    readonly corDestaque?: Cor;
    readonly formatar?: (n: number) => string;
    readonly mostrarValores?: boolean;
    readonly topo?: number;
  },
): void {
  if (serie.length === 0) return;
  const formatar = opcoes.formatar ?? ((n: number) => String(n));
  const base = caixa.y + caixa.altura - 14;
  const alturaUtil = caixa.altura - 30;
  const maximo = Math.max(0, ...serie.map((s) => s.valor ?? 0));
  const topo = opcoes.topo ?? topoDoEixo(maximo);
  const passo = caixa.largura / serie.length;
  const larguraDaBarra = Math.min(28, passo * 0.56);
  p.linha(caixa.x, base, caixa.x + caixa.largura, base, CORES.linha, 0.8);
  serie.forEach((s, i) => {
    const centro = caixa.x + passo * i + passo / 2;
    const rotulo = cortarTexto(s.rotulo, passo - 2, 7);
    p.texto(centro - larguraDoTexto(rotulo, 7) / 2, base + 10, rotulo, {
      tamanho: 7,
      cor: CORES.apagado,
    });
    if (s.valor === null) {
      p.texto(centro - larguraDoTexto("—", 9) / 2, base - 6, "—", {
        tamanho: 9,
        cor: CORES.apagado,
      });
      return;
    }
    const h = topo > 0 ? (s.valor / topo) * alturaUtil : 0;
    if (h > 0) {
      retanguloArredondado(
        p,
        centro - larguraDaBarra / 2,
        base - h,
        larguraDaBarra,
        h,
        Math.min(3, h / 2),
        {
          preenchimento: s.destaque
            ? (opcoes.corDestaque ?? CORES.azulEscuro)
            : opcoes.cor,
        },
      );
    }
    if (opcoes.mostrarValores !== false) {
      const t = formatar(s.valor);
      p.texto(centro - larguraDoTexto(t, 7.5, true) / 2, base - h - 4, t, {
        tamanho: 7.5,
        negrito: true,
        cor: CORES.tinta,
      });
    }
  });
}

/**
 * Linha com a área embaixo (série mensal). Os rótulos opcionais vão sob cada
 * ponto. Com um ponto só, desenha o marcador.
 */
export function linhaComArea(
  p: PaginaPdf,
  caixa: Caixa,
  valores: readonly number[],
  opcoes: {
    readonly cor: Cor;
    readonly area?: Cor;
    readonly rotulos?: readonly string[];
    readonly minimo?: number;
    readonly maximo?: number;
    readonly marcarUltimo?: boolean;
    /** Escreve o valor do primeiro e do último ponto. */
    readonly rotularPontas?: boolean;
  },
): void {
  if (valores.length === 0) return;
  const base = caixa.y + caixa.altura - (opcoes.rotulos ? 14 : 0);
  const alturaUtil = caixa.altura - (opcoes.rotulos ? 24 : 10);
  const minimo = opcoes.minimo ?? 0;
  const maximo = opcoes.maximo ?? topoDoEixo(Math.max(minimo + 1, ...valores));
  const faixa = Math.max(1e-9, maximo - minimo);
  const passo =
    valores.length > 1 ? caixa.largura / (valores.length - 1) : caixa.largura;
  const px = (i: number) =>
    valores.length > 1 ? caixa.x + passo * i : caixa.x + caixa.largura / 2;
  const py = (v: number) => base - ((v - minimo) / faixa) * alturaUtil;
  p.linha(caixa.x, base, caixa.x + caixa.largura, base, CORES.linha, 0.8);
  if (opcoes.area && valores.length > 1) {
    const c: ComandoDoCaminho[] = [["m", px(0), base]];
    valores.forEach((v, i) => c.push(["l", px(i), py(v)]));
    c.push(["l", px(valores.length - 1), base], ["h"]);
    p.caminho(c, { preenchimento: opcoes.area });
  }
  if (valores.length > 1) {
    const c: ComandoDoCaminho[] = [["m", px(0), py(valores[0]!)]];
    valores.slice(1).forEach((v, i) => c.push(["l", px(i + 1), py(v)]));
    p.caminho(c, { contorno: opcoes.cor, espessura: 1.6 });
  }
  valores.forEach((v, i) => {
    const ultimo = i === valores.length - 1;
    if (valores.length === 1 || (ultimo && opcoes.marcarUltimo !== false)) {
      p.ponto(px(i), py(v), 3, opcoes.cor);
      p.ponto(px(i), py(v), 1.4, CORES.branco);
    }
  });
  if (opcoes.rotularPontas) {
    const ultimo = valores.length - 1;
    [0, ultimo].forEach((i, k) => {
      if (k === 1 && ultimo === 0) return;
      const t = String(valores[i]);
      const x = k === 0 ? px(i) : px(i) - larguraDoTexto(t, 7.5, true);
      p.texto(x, py(valores[i]!) - 7, t, {
        tamanho: 7.5,
        negrito: true,
        cor: CORES.tinta,
      });
    });
  }
  opcoes.rotulos?.forEach((r, i) => {
    const t = cortarTexto(r, Math.max(14, passo - 2), 7);
    p.texto(px(i) - larguraDoTexto(t, 7) / 2, base + 10, t, {
      tamanho: 7,
      cor: CORES.apagado,
    });
  });
}

export interface ItemHorizontal {
  readonly rotulo: string;
  /** `null` = sem número a mostrar (sigilo ou sem dado): trilho vazio. */
  readonly valor: number | null;
  /** O texto à direita ("4 pessoas · 57%"). */
  readonly texto: string;
  readonly cor?: Cor;
}

/** Barras horizontais: rótulo à esquerda, trilho, texto à direita. */
export function barrasHorizontais(
  p: PaginaPdf,
  caixa: Caixa,
  itens: readonly ItemHorizontal[],
  opcoes: {
    readonly cor: Cor;
    readonly larguraDoRotulo?: number;
    readonly larguraDoTexto?: number;
    readonly maximo?: number;
    readonly linha?: number;
  },
): void {
  if (itens.length === 0) return;
  const lr = opcoes.larguraDoRotulo ?? caixa.largura * 0.34;
  const lt = opcoes.larguraDoTexto ?? 78;
  const trilho = Math.max(20, caixa.largura - lr - lt - 12);
  const linha = opcoes.linha ?? Math.min(22, caixa.altura / itens.length);
  const maximo =
    opcoes.maximo ?? Math.max(1, ...itens.map((i) => i.valor ?? 0));
  itens.forEach((item, i) => {
    const y = caixa.y + linha * i;
    const meio = y + linha / 2;
    p.texto(caixa.x, meio + 3, cortarTexto(item.rotulo, lr - 6, 8.5), {
      tamanho: 8.5,
      cor: CORES.tinta,
    });
    const xt = caixa.x + lr;
    barraDeProgresso(
      p,
      xt,
      meio - 3,
      trilho,
      item.valor === null ? null : item.valor / maximo,
      item.cor ?? opcoes.cor,
      6,
    );
    p.textoADireita(caixa.x + caixa.largura, meio + 3, item.texto, {
      tamanho: 8,
      negrito: true,
      cor: item.valor === null ? CORES.apagado : CORES.tinta,
    });
  });
}

/** Um ponto por pessoa (matriz), cada grupo na sua cor. */
export function pontos(
  p: PaginaPdf,
  x: number,
  y: number,
  grupos: readonly { readonly quantidade: number; readonly cor: Cor }[],
  opcoes: {
    readonly raio?: number;
    readonly espaco?: number;
    readonly porLinha?: number;
    readonly maximo?: number;
  } = {},
): { readonly desenhados: number; readonly sobra: number } {
  const raio = opcoes.raio ?? 4;
  const espaco = opcoes.espaco ?? 11;
  const porLinha = opcoes.porLinha ?? 20;
  const maximo = opcoes.maximo ?? 200;
  let n = 0;
  let sobra = 0;
  for (const g of grupos) {
    for (let i = 0; i < g.quantidade; i += 1) {
      if (n >= maximo) {
        sobra += 1;
        continue;
      }
      const cx = x + raio + (n % porLinha) * espaco;
      const cy = y + raio + Math.floor(n / porLinha) * espaco;
      p.ponto(cx, cy, raio, g.cor);
      n += 1;
    }
  }
  return { desenhados: n, sobra };
}

/** O ponto do círculo no ângulo `a` (radianos, a partir do topo, horário). */
function pontoNoCirculo(
  cx: number,
  cy: number,
  r: number,
  a: number,
): [number, number] {
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}

/**
 * Arco de `a0` a `a1` (horário se `a1 > a0`) em curvas de Bézier de até um
 * quarto de volta. O primeiro ponto entra como "l" (continua o caminho).
 */
function arco(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
): ComandoDoCaminho[] {
  const c: ComandoDoCaminho[] = [];
  const total = a1 - a0;
  const partes = Math.max(1, Math.ceil(Math.abs(total) / (Math.PI / 2) - 1e-9));
  const passo = total / partes;
  const k = (4 / 3) * Math.tan(passo / 4);
  const [x0, y0] = pontoNoCirculo(cx, cy, r, a0);
  c.push(["l", x0, y0]);
  for (let i = 0; i < partes; i += 1) {
    const a = a0 + passo * i;
    const b = a + passo;
    const [xa, ya] = pontoNoCirculo(cx, cy, r, a);
    const [xb, yb] = pontoNoCirculo(cx, cy, r, b);
    c.push([
      "c",
      xa + k * r * Math.cos(a),
      ya + k * r * Math.sin(a),
      xb - k * r * Math.cos(b),
      yb - k * r * Math.sin(b),
      xb,
      yb,
    ]);
  }
  return c;
}

/**
 * Rosca: o anel de fundo e uma fatia por valor positivo, cada uma um setor
 * fechado (arco de fora, arco de dentro ao contrário). Sem nenhum valor,
 * só o anel vazio — nenhuma fatia inventada.
 */
export function rosca(
  p: PaginaPdf,
  cx: number,
  cy: number,
  raioExterno: number,
  raioInterno: number,
  fatias: readonly { readonly valor: number; readonly cor: Cor }[],
  vazio: Cor = CORES.cinzaSuave,
): void {
  const setor = (a0: number, a1: number, cor: Cor) => {
    const fora = arco(cx, cy, raioExterno, a0, a1);
    const dentro = arco(cx, cy, raioInterno, a1, a0);
    const [x0, y0] = pontoNoCirculo(cx, cy, raioExterno, a0);
    p.caminho([["m", x0, y0], ...fora.slice(1), ...dentro, ["h"]], {
      preenchimento: cor,
    });
  };
  const total = fatias.reduce((s, f) => s + Math.max(0, f.valor), 0);
  if (total <= 0) {
    setor(0, 2 * Math.PI - 1e-6, vazio);
    return;
  }
  let a = 0;
  for (const f of fatias) {
    if (f.valor <= 0) continue;
    const b = a + (f.valor / total) * 2 * Math.PI;
    setor(a, Math.min(b, 2 * Math.PI - 1e-6), f.cor);
    a = b;
  }
}

const DIAS_DA_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex"] as const;
const MESES_CURTOS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

/**
 * Grade de calendário do ano (segunda a sexta, uma coluna por semana): a cor
 * de cada dia vem da intensidade (0 = nenhuma, até 4). Dias depois de `ate`
 * ficam em branco (ainda não aconteceram).
 */
export function gradeDeCalendario(
  p: PaginaPdf,
  x: number,
  y: number,
  ano: number,
  intensidade: (dia: string) => number,
  opcoes: {
    readonly ate: string;
    readonly celula?: number;
    readonly cores?: readonly Cor[];
  },
): { readonly largura: number; readonly altura: number } {
  const celula = opcoes.celula ?? 7.4;
  const vao = 1.6;
  const cores = opcoes.cores ?? [
    CORES.cinzaSuave,
    CORES.azulClaro,
    CORES.azulMedio,
    CORES.azul,
    CORES.azulEscuro,
  ];
  const inicio = Date.UTC(ano, 0, 1);
  // A coluna da semana do 1º de janeiro (segunda = 0).
  const dsInicio = (new Date(inicio).getUTCDay() + 6) % 7;
  const rotulo = 18;
  DIAS_DA_SEMANA.forEach((d, i) => {
    if (i % 2 === 0) {
      p.texto(x, y + 12 + i * (celula + vao) + celula - 1, d, {
        tamanho: 6,
        cor: CORES.apagado,
      });
    }
  });
  let maiorColuna = 0;
  for (let t = inicio; new Date(t).getUTCFullYear() === ano; t += 86_400_000) {
    const data = new Date(t);
    const ds = (data.getUTCDay() + 6) % 7;
    if (ds > 4) continue;
    const dia = data.toISOString().slice(0, 10);
    const offset = Math.floor((t - inicio) / 86_400_000) + dsInicio;
    const coluna = Math.floor(offset / 7);
    maiorColuna = Math.max(maiorColuna, coluna);
    const cx = x + rotulo + coluna * (celula + vao);
    const cy = y + 12 + ds * (celula + vao);
    if (data.getUTCDate() <= 7 && ds === 0) {
      p.texto(cx, y + 6, MESES_CURTOS[data.getUTCMonth()]!, {
        tamanho: 6,
        cor: CORES.apagado,
      });
    }
    if (dia > opcoes.ate) {
      p.retangulo(cx, cy, celula, celula, {
        contorno: CORES.linha,
        espessura: 0.4,
      });
      continue;
    }
    const n = Math.max(0, Math.min(cores.length - 1, intensidade(dia)));
    p.retangulo(cx, cy, celula, celula, { preenchimento: cores[n]! });
  }
  return {
    largura: rotulo + (maiorColuna + 1) * (celula + vao),
    altura: 12 + 5 * (celula + vao),
  };
}

/** Legenda: bolinha de cor e texto; devolve o `x` depois dela. */
export function legenda(
  p: PaginaPdf,
  x: number,
  y: number,
  cor: Cor,
  texto: string,
  tamanho = 7.5,
): number {
  p.ponto(x + 3, y - tamanho * 0.32, 3, cor);
  p.texto(x + 9, y, texto, { tamanho, cor: CORES.suave });
  return x + 9 + larguraDoTexto(texto, tamanho) + 12;
}
