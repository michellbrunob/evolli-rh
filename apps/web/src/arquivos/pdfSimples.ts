/**
 * T215 — um gerador de PDF pequeno, sem dependência: páginas A4, texto em
 * Helvetica (normal e negrito, codificação WinAnsi: acentos do português),
 * retângulos e linhas. Basta para documentos de tabela, como a escala
 * exportada. Coordenadas em pontos, a partir do canto de CIMA à esquerda.
 */

export type Cor = readonly [number, number, number];

export interface EstiloDoTexto {
  readonly tamanho?: number;
  readonly negrito?: boolean;
  readonly cor?: Cor;
}

export const A4 = { largura: 595.28, altura: 841.89 } as const;

/** T223 — comandos do caminho: mover, linha, curva (Bézier) e fechar. */
export type ComandoDoCaminho =
  | readonly ["m", number, number]
  | readonly ["l", number, number]
  | readonly ["c", number, number, number, number, number, number]
  | readonly ["h"];

/** Larguras da Helvetica (1/1000 em), caracteres 32 a 126. */
const LARGURAS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584,
  584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278,
  278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222,
  500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500,
  500, 334, 260, 334, 584,
];

/**
 * T223 — uma fonte TrueType embutida (a do sistema), no lugar da Helvetica:
 * o texto vai como ids de glifo (hex) e a fonte escreve os próprios objetos
 * (subconjunto, larguras e o mapa Unicode) quando o arquivo é gerado.
 */
export interface FonteEmbutida {
  /** A fonte tem o caractere (sem cair no glifo de reserva). */
  temCaractere(c: string): boolean;
  /** O texto em ids de glifo (hex, 4 dígitos cada); registra os usados. */
  codificar(texto: string): string;
  /** Largura do texto em pontos. */
  largura(texto: string, tamanho: number): number;
  /** Escreve os objetos da fonte e devolve o número do objeto Type0. */
  escrever(adicionar: (conteudo: string) => number): number;
}

export interface FontesDoDocumento {
  readonly normal: FonteEmbutida;
  readonly negrito: FonteEmbutida;
}

/**
 * As fontes cujas larguras valem para `larguraDoTexto` (e quem a usa: corte,
 * quebra de linha e alinhamento) enquanto `comFontes` roda. A montagem do
 * documento é síncrona; fora dela, valem as larguras da Helvetica.
 */
let fontesAtivas: FontesDoDocumento | null = null;

/** Roda `montar` medindo o texto com as fontes embutidas. */
export function comFontes<T>(fontes: FontesDoDocumento, montar: () => T): T {
  const anterior = fontesAtivas;
  fontesAtivas = fontes;
  try {
    return montar();
  } finally {
    fontesAtivas = anterior;
  }
}

/** Caracteres fora do Latin-1 que a WinAnsi tem (0x80 a 0x9F). */
const WIN_ANSI: Readonly<Record<string, number>> = {
  "€": 0x80,
  "‚": 0x82,
  "„": 0x84,
  "…": 0x85,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
};

/** O texto em bytes WinAnsi (o que não existe vira "?"). */
export function bytesWinAnsi(texto: string): number[] {
  return [...texto].map((c) => {
    const especial = WIN_ANSI[c];
    if (especial !== undefined) return especial;
    const n = c.codePointAt(0)!;
    return n < 256 && (n < 0x80 || n > 0x9f) ? n : 0x3f;
  });
}

/** Largura do texto em pontos (aproximada para acentos e símbolos). */
export function larguraDoTexto(
  texto: string,
  tamanho: number,
  negrito = false,
): number {
  if (fontesAtivas) {
    return (negrito ? fontesAtivas.negrito : fontesAtivas.normal).largura(
      texto,
      tamanho,
    );
  }
  let total = 0;
  for (const c of texto.normalize("NFD").replace(/[̀-ͯ]/g, "")) {
    const n = c.codePointAt(0)!;
    total += n >= 32 && n <= 126 ? LARGURAS[n - 32]! : 556;
  }
  return (total * tamanho * (negrito ? 1.06 : 1)) / 1000;
}

/** Corta o texto (com "…") para caber na largura. */
export function cortarTexto(
  texto: string,
  largura: number,
  tamanho: number,
  negrito = false,
): string {
  if (larguraDoTexto(texto, tamanho, negrito) <= largura) return texto;
  let fim = texto.length;
  while (
    fim > 0 &&
    larguraDoTexto(`${texto.slice(0, fim)}…`, tamanho, negrito) > largura
  ) {
    fim -= 1;
  }
  return fim === 0 ? "" : `${texto.slice(0, fim).trimEnd()}…`;
}

function numero(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function corPdf(c: Cor): string {
  return c.map((x) => numero(x / 255)).join(" ");
}

function literal(texto: string): string {
  return bytesWinAnsi(texto)
    .map((b) => {
      if (b === 0x28 || b === 0x29 || b === 0x5c)
        return `\\${String.fromCharCode(b)}`;
      if (b < 32 || b > 126) return `\\${b.toString(8).padStart(3, "0")}`;
      return String.fromCharCode(b);
    })
    .join("");
}

export class PaginaPdf {
  readonly operacoes: string[] = [];

  constructor(
    readonly largura: number,
    readonly altura: number,
    /** T223 — as fontes embutidas do documento, quando houver. */
    readonly fontes: FontesDoDocumento | null = null,
  ) {}

  /** Texto com a linha de base em `y` (a partir do topo). */
  texto(x: number, y: number, texto: string, estilo: EstiloDoTexto = {}): void {
    const tamanho = estilo.tamanho ?? 10;
    const fonte = estilo.negrito ? "F2" : "F1";
    const embutida = this.fontes
      ? estilo.negrito
        ? this.fontes.negrito
        : this.fontes.normal
      : null;
    const conteudo = embutida
      ? `<${embutida.codificar(texto)}>`
      : `(${literal(texto)})`;
    this.operacoes.push(
      `BT /${fonte} ${numero(tamanho)} Tf ${corPdf(estilo.cor ?? [0, 0, 0])} rg ${numero(x)} ${numero(this.altura - y)} Td ${conteudo} Tj ET`,
    );
  }

  /** Texto alinhado à direita de `x`. */
  textoADireita(
    x: number,
    y: number,
    texto: string,
    estilo: EstiloDoTexto = {},
  ): void {
    this.texto(
      x - larguraDoTexto(texto, estilo.tamanho ?? 10, estilo.negrito),
      y,
      texto,
      estilo,
    );
  }

  retangulo(
    x: number,
    y: number,
    largura: number,
    altura: number,
    estilo: {
      readonly preenchimento?: Cor;
      readonly contorno?: Cor;
      readonly espessura?: number;
    },
  ): void {
    const base = `${numero(x)} ${numero(this.altura - y - altura)} ${numero(largura)} ${numero(altura)} re`;
    const partes: string[] = [];
    if (estilo.preenchimento) partes.push(`${corPdf(estilo.preenchimento)} rg`);
    if (estilo.contorno) {
      partes.push(
        `${corPdf(estilo.contorno)} RG ${numero(estilo.espessura ?? 0.5)} w`,
      );
    }
    const pintura =
      estilo.preenchimento && estilo.contorno
        ? "B"
        : estilo.preenchimento
          ? "f"
          : "S";
    this.operacoes.push(`${partes.join(" ")} ${base} ${pintura}`);
  }

  linha(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    cor: Cor,
    espessura = 0.5,
  ): void {
    this.operacoes.push(
      `${corPdf(cor)} RG ${numero(espessura)} w ${numero(x1)} ${numero(this.altura - y1)} m ${numero(x2)} ${numero(this.altura - y2)} l S`,
    );
  }

  /**
   * T223 — um caminho livre (polígono, curva de Bézier), com as coordenadas a
   * partir do topo. Preenchido, contornado ou os dois.
   */
  caminho(
    comandos: readonly ComandoDoCaminho[],
    estilo: {
      readonly preenchimento?: Cor;
      readonly contorno?: Cor;
      readonly espessura?: number;
      /** Regra par-ímpar no preenchimento (furos, como no SVG `evenodd`). */
      readonly parEImpar?: boolean;
    },
  ): void {
    if (comandos.length === 0) return;
    const y = (v: number) => numero(this.altura - v);
    const partes = comandos.map((c) => {
      switch (c[0]) {
        case "m":
          return `${numero(c[1])} ${y(c[2])} m`;
        case "l":
          return `${numero(c[1])} ${y(c[2])} l`;
        case "c":
          return `${numero(c[1])} ${y(c[2])} ${numero(c[3])} ${y(c[4])} ${numero(c[5])} ${y(c[6])} c`;
        default:
          return "h";
      }
    });
    const cores: string[] = [];
    if (estilo.preenchimento) cores.push(`${corPdf(estilo.preenchimento)} rg`);
    if (estilo.contorno) {
      cores.push(
        `${corPdf(estilo.contorno)} RG ${numero(estilo.espessura ?? 0.5)} w`,
      );
    }
    const pintura =
      estilo.preenchimento && estilo.contorno
        ? "B"
        : estilo.preenchimento
          ? "f"
          : "S";
    const regra = estilo.parEImpar && pintura !== "S" ? "*" : "";
    this.operacoes.push(
      `${cores.join(" ")} ${partes.join(" ")} ${pintura}${regra}`,
    );
  }

  /**
   * T223 — o atributo `d` de um caminho SVG (comandos M, L, H, V, C, Z e as
   * formas relativas), desenhado em vetor: `x`/`y` é o canto de cima à
   * esquerda e `escala` converte as unidades do SVG em pontos. Mantém a
   * nitidez em qualquer zoom (a marca do Evolli nos relatórios).
   */
  caminhoSvg(
    d: string,
    x: number,
    y: number,
    escala: number,
    estilo: {
      readonly preenchimento?: Cor;
      readonly contorno?: Cor;
      readonly espessura?: number;
      readonly parEImpar?: boolean;
    },
  ): void {
    const tokens =
      d.match(/[MmLlHhVvCcZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
    const comandos: ComandoDoCaminho[] = [];
    const px = (v: number) => x + v * escala;
    const py = (v: number) => y + v * escala;
    let cx = 0;
    let cy = 0;
    let inicioX = 0;
    let inicioY = 0;
    let atual = "";
    let i = 0;
    const n = () => Number(tokens[i++]);
    while (i < tokens.length) {
      const t = tokens[i]!;
      if (/[A-Za-z]/.test(t)) {
        atual = t;
        i += 1;
        if (atual === "Z" || atual === "z") {
          comandos.push(["h"]);
          cx = inicioX;
          cy = inicioY;
          continue;
        }
      }
      const rel = atual === atual.toLowerCase();
      switch (atual.toUpperCase()) {
        case "M": {
          const a = n();
          const b = n();
          cx = rel ? cx + a : a;
          cy = rel ? cy + b : b;
          inicioX = cx;
          inicioY = cy;
          comandos.push(["m", px(cx), py(cy)]);
          // Pares seguidos ao M são linhas (regra do SVG).
          atual = rel ? "l" : "L";
          break;
        }
        case "L": {
          const a = n();
          const b = n();
          cx = rel ? cx + a : a;
          cy = rel ? cy + b : b;
          comandos.push(["l", px(cx), py(cy)]);
          break;
        }
        case "H": {
          const a = n();
          cx = rel ? cx + a : a;
          comandos.push(["l", px(cx), py(cy)]);
          break;
        }
        case "V": {
          const b = n();
          cy = rel ? cy + b : b;
          comandos.push(["l", px(cx), py(cy)]);
          break;
        }
        case "C": {
          const v = [n(), n(), n(), n(), n(), n()];
          const [x1, y1, x2, y2, x3, y3] = rel
            ? [
                cx + v[0]!,
                cy + v[1]!,
                cx + v[2]!,
                cy + v[3]!,
                cx + v[4]!,
                cy + v[5]!,
              ]
            : v;
          comandos.push([
            "c",
            px(x1!),
            py(y1!),
            px(x2!),
            py(y2!),
            px(x3!),
            py(y3!),
          ]);
          cx = x3!;
          cy = y3!;
          break;
        }
        default:
          // Comando sem suporte: para, sem desenhar algo errado.
          return;
      }
    }
    this.caminho(comandos, estilo);
  }

  /** Um círculo cheio (marcador de cor). */
  ponto(x: number, y: number, raio: number, cor: Cor): void {
    const k = raio * 0.5523;
    const cy = this.altura - y;
    this.operacoes.push(
      `${corPdf(cor)} rg ${numero(x + raio)} ${numero(cy)} m ` +
        `${numero(x + raio)} ${numero(cy + k)} ${numero(x + k)} ${numero(cy + raio)} ${numero(x)} ${numero(cy + raio)} c ` +
        `${numero(x - k)} ${numero(cy + raio)} ${numero(x - raio)} ${numero(cy + k)} ${numero(x - raio)} ${numero(cy)} c ` +
        `${numero(x - raio)} ${numero(cy - k)} ${numero(x - k)} ${numero(cy - raio)} ${numero(x)} ${numero(cy - raio)} c ` +
        `${numero(x + k)} ${numero(cy - raio)} ${numero(x + raio)} ${numero(cy - k)} ${numero(x + raio)} ${numero(cy)} c f`,
    );
  }
}

export class DocumentoPdf {
  readonly paginas: PaginaPdf[] = [];

  constructor(
    readonly titulo = "",
    /** T223 — fontes TrueType embutidas (sem elas, a Helvetica). */
    readonly fontes: FontesDoDocumento | null = null,
  ) {}

  novaPagina(paisagem = false): PaginaPdf {
    const p = paisagem
      ? new PaginaPdf(A4.altura, A4.largura, this.fontes)
      : new PaginaPdf(A4.largura, A4.altura, this.fontes);
    this.paginas.push(p);
    return p;
  }

  /** O arquivo PDF (1.4), só com caracteres ASCII. */
  bytes(): Uint8Array {
    const objetos: string[] = [];
    const adicionar = (conteudo: string): number => {
      objetos.push(conteudo);
      return objetos.length;
    };
    const catalogo = adicionar("");
    const raizDasPaginas = adicionar("");
    const f1 = this.fontes
      ? this.fontes.normal.escrever(adicionar)
      : adicionar(
          "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        );
    const f2 = this.fontes
      ? this.fontes.negrito.escrever(adicionar)
      : adicionar(
          "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
        );
    const filhas: number[] = [];
    for (const p of this.paginas) {
      const fluxo = p.operacoes.join("\n");
      const conteudo = adicionar(
        `<< /Length ${fluxo.length} >>\nstream\n${fluxo}\nendstream`,
      );
      filhas.push(
        adicionar(
          `<< /Type /Page /Parent ${raizDasPaginas} 0 R /MediaBox [0 0 ${numero(p.largura)} ${numero(p.altura)}] ` +
            `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${conteudo} 0 R >>`,
        ),
      );
    }
    objetos[catalogo - 1] = `<< /Type /Catalog /Pages ${raizDasPaginas} 0 R >>`;
    objetos[raizDasPaginas - 1] =
      `<< /Type /Pages /Kids [${filhas.map((n) => `${n} 0 R`).join(" ")}] /Count ${filhas.length} >>`;
    const info = adicionar(
      `<< /Title (${literal(this.titulo)}) /Producer (Evolli) >>`,
    );

    let saida = "%PDF-1.4\n";
    const posicoes: number[] = [];
    objetos.forEach((o, i) => {
      posicoes.push(saida.length);
      saida += `${i + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = saida.length;
    saida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
    saida += posicoes
      .map((p) => `${String(p).padStart(10, "0")} 00000 n \n`)
      .join("");
    saida += `trailer\n<< /Size ${objetos.length + 1} /Root ${catalogo} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new TextEncoder().encode(saida);
  }
}
