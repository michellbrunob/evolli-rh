/**
 * T231 — D-40: gerador próprio de QR Code (sem dependência nova), feito a
 * partir da norma ISO/IEC 18004: modo byte (UTF-8), correção de erro nível
 * M (cerca de 15% do símbolo pode se perder), versões 1 a 15 (até 412
 * bytes) e a máscara de menor penalidade. Devolve a matriz de módulos; o
 * desenho (SVG na tela, PNG para baixar, retângulos no PDF) fica com quem
 * usa.
 */

/** A matriz: `true` é módulo escuro. Linha a linha, de cima para baixo. */
export type MatrizQr = readonly (readonly boolean[])[];

/** Nível M: [códigos de correção por bloco, blocos do grupo 1, dados por bloco do grupo 1, blocos do grupo 2, dados por bloco do grupo 2]. */
const BLOCOS_M: readonly (readonly [number, number, number, number, number])[] =
  [
    [0, 0, 0, 0, 0],
    [10, 1, 16, 0, 0],
    [16, 1, 28, 0, 0],
    [26, 1, 44, 0, 0],
    [18, 2, 32, 0, 0],
    [24, 2, 43, 0, 0],
    [16, 4, 27, 0, 0],
    [18, 4, 31, 0, 0],
    [22, 2, 38, 2, 39],
    [22, 3, 36, 2, 37],
    [26, 4, 43, 1, 44],
    [30, 1, 50, 4, 51],
    [22, 6, 36, 2, 37],
    [22, 8, 37, 1, 38],
    [24, 4, 40, 5, 41],
    [24, 5, 41, 5, 42],
  ];

/** Centros dos padrões de alinhamento, por versão. */
const ALINHAMENTO: readonly (readonly number[])[] = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
];

export const VERSAO_MAXIMA = 15;

// --------------------------------------------------------- GF(256)

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255]!;
})();

function multiplicar(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a]! + LOG[b]!]!;
}

/** Os `n` códigos de correção (Reed-Solomon) dos dados. */
export function codigosDeCorrecao(
  dados: readonly number[],
  n: number,
): number[] {
  // Gerador: (x - α^0)(x - α^1)…(x - α^(n-1)), do maior grau ao menor.
  let gerador = [1];
  for (let i = 0; i < n; i += 1) {
    const proximo = new Array<number>(gerador.length + 1).fill(0);
    for (let j = 0; j < gerador.length; j += 1) {
      proximo[j] = proximo[j]! ^ gerador[j]!;
      proximo[j + 1] = proximo[j + 1]! ^ multiplicar(gerador[j]!, EXP[i]!);
    }
    gerador = proximo;
  }
  const resto = new Array<number>(n).fill(0);
  for (const d of dados) {
    const fator = d ^ resto[0]!;
    resto.shift();
    resto.push(0);
    for (let j = 0; j < n; j += 1) {
      resto[j] = resto[j]! ^ multiplicar(gerador[j + 1]!, fator);
    }
  }
  return resto;
}

// --------------------------------------------------------- dados

function capacidadeDeDados(versao: number): number {
  const [, b1, d1, b2, d2] = BLOCOS_M[versao]!;
  return b1 * d1 + b2 * d2;
}

/** Os bytes cabem nesta versão (modo byte, nível M)? */
function cabe(versao: number, bytes: number): boolean {
  const bitsDoTamanho = versao < 10 ? 8 : 16;
  return 4 + bitsDoTamanho + bytes * 8 <= capacidadeDeDados(versao) * 8;
}

/** A menor versão que comporta o texto, ou `null` se passar da 15. */
export function versaoParaOTexto(texto: string): number | null {
  const n = new TextEncoder().encode(texto).length;
  for (let v = 1; v <= VERSAO_MAXIMA; v += 1) if (cabe(v, n)) return v;
  return null;
}

/** Os códigos de dados (modo, tamanho, bytes, término e preenchimento). */
export function codigosDeDados(texto: string, versao: number): number[] {
  const bytes = new TextEncoder().encode(texto);
  const bits: number[] = [];
  const por = (valor: number, tamanho: number) => {
    for (let i = tamanho - 1; i >= 0; i -= 1) bits.push((valor >>> i) & 1);
  };
  por(0b0100, 4);
  por(bytes.length, versao < 10 ? 8 : 16);
  for (const b of bytes) por(b, 8);
  const total = capacidadeDeDados(versao) * 8;
  por(0, Math.min(4, total - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const codigos: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    codigos.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  }
  for (let alterna = true; codigos.length < total / 8; alterna = !alterna) {
    codigos.push(alterna ? 0xec : 0x11);
  }
  return codigos;
}

/** Dados em blocos, cada um com a sua correção, intercalados. */
function intercalar(dados: readonly number[], versao: number): number[] {
  const [ec, b1, d1, b2, d2] = BLOCOS_M[versao]!;
  const blocos: number[][] = [];
  let i = 0;
  for (let b = 0; b < b1 + b2; b += 1) {
    const tamanho = b < b1 ? d1 : d2;
    blocos.push(dados.slice(i, i + tamanho));
    i += tamanho;
  }
  const correcoes = blocos.map((b) => codigosDeCorrecao(b, ec));
  const saida: number[] = [];
  const maior = Math.max(d1, d2);
  for (let k = 0; k < maior; k += 1) {
    for (const b of blocos) if (k < b.length) saida.push(b[k]!);
  }
  for (let k = 0; k < ec; k += 1) {
    for (const c of correcoes) saida.push(c[k]!);
  }
  return saida;
}

// --------------------------------------------------------- formato

/** Os 15 bits do formato (nível M) para a máscara. */
export function bitsDoFormato(mascara: number): number {
  const dados = (0b00 << 3) | mascara;
  let resto = dados;
  for (let i = 0; i < 10; i += 1)
    resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
  return ((dados << 10) | resto) ^ 0x5412;
}

/** Os 18 bits da versão (só da 7 em diante). */
export function bitsDaVersao(versao: number): number {
  let resto = versao;
  for (let i = 0; i < 12; i += 1)
    resto = (resto << 1) ^ ((resto >>> 11) * 0x1f25);
  return (versao << 12) | resto;
}

const MASCARAS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// --------------------------------------------------------- matriz

class Simbolo {
  readonly tamanho: number;
  readonly modulos: boolean[][];
  readonly funcao: boolean[][];

  constructor(readonly versao: number) {
    this.tamanho = versao * 4 + 17;
    this.modulos = Array.from({ length: this.tamanho }, () =>
      new Array<boolean>(this.tamanho).fill(false),
    );
    this.funcao = Array.from({ length: this.tamanho }, () =>
      new Array<boolean>(this.tamanho).fill(false),
    );
  }

  /** `x` é a coluna; `y`, a linha. */
  fixo(x: number, y: number, escuro: boolean): void {
    this.modulos[y]![x] = escuro;
    this.funcao[y]![x] = true;
  }

  desenharPadroes(): void {
    const t = this.tamanho;
    for (let i = 0; i < t; i += 1) {
      this.fixo(6, i, i % 2 === 0);
      this.fixo(i, 6, i % 2 === 0);
    }
    this.localizador(3, 3);
    this.localizador(t - 4, 3);
    this.localizador(3, t - 4);
    const centros = ALINHAMENTO[this.versao]!;
    const n = centros.length;
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        // Os cantos dos localizadores ficam sem alinhamento.
        if (
          (i === 0 && j === 0) ||
          (i === 0 && j === n - 1) ||
          (i === n - 1 && j === 0)
        )
          continue;
        this.alinhamento(centros[i]!, centros[j]!);
      }
    }
    this.formato(0);
    this.versaoDoSimbolo();
  }

  private localizador(cx: number, cy: number): void {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= this.tamanho || y >= this.tamanho) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        this.fixo(x, y, d !== 2 && d !== 4);
      }
    }
  }

  private alinhamento(cx: number, cy: number): void {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        this.fixo(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }

  formato(mascara: number): void {
    const bits = bitsDoFormato(mascara);
    const bit = (i: number) => ((bits >>> i) & 1) === 1;
    const t = this.tamanho;
    for (let i = 0; i <= 5; i += 1) this.fixo(8, i, bit(i));
    this.fixo(8, 7, bit(6));
    this.fixo(8, 8, bit(7));
    this.fixo(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) this.fixo(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) this.fixo(t - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) this.fixo(8, t - 15 + i, bit(i));
    this.fixo(8, t - 8, true);
  }

  private versaoDoSimbolo(): void {
    if (this.versao < 7) return;
    const bits = bitsDaVersao(this.versao);
    for (let i = 0; i < 18; i += 1) {
      const escuro = ((bits >>> i) & 1) === 1;
      const a = this.tamanho - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.fixo(a, b, escuro);
      this.fixo(b, a, escuro);
    }
  }

  colocarDados(codigos: readonly number[]): void {
    const t = this.tamanho;
    let i = 0;
    const totalDeBits = codigos.length * 8;
    for (let direita = t - 1; direita >= 1; direita -= 2) {
      if (direita === 6) direita = 5;
      for (let vert = 0; vert < t; vert += 1) {
        for (let j = 0; j < 2; j += 1) {
          const x = direita - j;
          const subindo = ((direita + 1) & 2) === 0;
          const y = subindo ? t - 1 - vert : vert;
          if (this.funcao[y]![x]) continue;
          if (i < totalDeBits) {
            this.modulos[y]![x] =
              ((codigos[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1;
            i += 1;
          }
        }
      }
    }
  }

  aplicarMascara(mascara: number): void {
    const f = MASCARAS[mascara]!;
    for (let y = 0; y < this.tamanho; y += 1) {
      for (let x = 0; x < this.tamanho; x += 1) {
        if (!this.funcao[y]![x] && f(x, y)) {
          this.modulos[y]![x] = !this.modulos[y]![x];
        }
      }
    }
  }
}

/** A penalidade da norma (quanto menor, mais fácil de ler). */
export function penalidade(m: MatrizQr): number {
  const t = m.length;
  let total = 0;
  const linhaOuColuna = (ler: (i: number) => boolean) => {
    let corrida = 1;
    for (let i = 1; i < t; i += 1) {
      if (ler(i) === ler(i - 1)) corrida += 1;
      else {
        if (corrida >= 5) total += corrida - 2;
        corrida = 1;
      }
    }
    if (corrida >= 5) total += corrida - 2;
    // 1:1:3:1:1 com quatro claros de um lado.
    for (let i = 0; i + 10 < t; i += 1) {
      const s = Array.from({ length: 11 }, (_, k) => (ler(i + k) ? 1 : 0)).join(
        "",
      );
      if (s === "10111010000" || s === "00001011101") total += 40;
    }
  };
  for (let y = 0; y < t; y += 1) linhaOuColuna((x) => m[y]![x]!);
  for (let x = 0; x < t; x += 1) linhaOuColuna((y) => m[y]![x]!);
  for (let y = 0; y + 1 < t; y += 1) {
    for (let x = 0; x + 1 < t; x += 1) {
      const c = m[y]![x];
      if (c === m[y]![x + 1] && c === m[y + 1]![x] && c === m[y + 1]![x + 1])
        total += 3;
    }
  }
  const escuros = m.reduce((a, l) => a + l.filter(Boolean).length, 0);
  const porcento = (escuros * 100) / (t * t);
  total += Math.floor(Math.abs(porcento - 50) / 5) * 10;
  return total;
}

/**
 * O QR Code do texto (modo byte, nível M). Lança erro se o texto passar da
 * capacidade da versão 15 (412 bytes).
 */
export function gerarQrCode(texto: string, mascaraFixa?: number): MatrizQr {
  const versao = versaoParaOTexto(texto);
  if (versao === null) throw new Error("Texto longo demais para o QR Code.");
  const codigos = intercalar(codigosDeDados(texto, versao), versao);
  let melhor: MatrizQr | null = null;
  let menor = Infinity;
  const mascaras =
    mascaraFixa === undefined ? [0, 1, 2, 3, 4, 5, 6, 7] : [mascaraFixa];
  for (const mascara of mascaras) {
    const s = new Simbolo(versao);
    s.desenharPadroes();
    s.colocarDados(codigos);
    s.aplicarMascara(mascara);
    s.formato(mascara);
    const pena = penalidade(s.modulos);
    if (pena < menor) {
      menor = pena;
      melhor = s.modulos;
    }
  }
  return melhor!;
}

/**
 * Os módulos escuros em faixas horizontais (`x`, `y`, largura), para
 * desenhar com poucos retângulos (SVG e PDF).
 */
export function faixasEscuras(
  m: MatrizQr,
): { x: number; y: number; largura: number }[] {
  const faixas: { x: number; y: number; largura: number }[] = [];
  m.forEach((linha, y) => {
    let inicio = -1;
    for (let x = 0; x <= linha.length; x += 1) {
      const escuro = x < linha.length && linha[x];
      if (escuro && inicio < 0) inicio = x;
      if (!escuro && inicio >= 0) {
        faixas.push({ x: inicio, y, largura: x - inicio });
        inicio = -1;
      }
    }
  });
  return faixas;
}

/** O caminho SVG dos módulos escuros, com a margem (zona quieta) de 4. */
export function caminhoSvgDoQr(m: MatrizQr, margem = 4): string {
  return faixasEscuras(m)
    .map(
      (f) => `M${f.x + margem} ${f.y + margem}h${f.largura}v1h-${f.largura}z`,
    )
    .join("");
}
