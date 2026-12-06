import { describe, expect, it } from "vitest";
import {
  bitsDaVersao,
  bitsDoFormato,
  caminhoSvgDoQr,
  codigosDeCorrecao,
  codigosDeDados,
  faixasEscuras,
  gerarQrCode,
  versaoParaOTexto,
  type MatrizQr,
} from "./qrCode";

// ------------------------------------------------------------------
// Leitor independente (só para o teste): lê o formato, tira a máscara,
// percorre a matriz na ordem da norma, separa os blocos, confere a
// correção pelas síndromes e decodifica o modo byte.

const EXP: number[] = [];
const LOG: number[] = new Array(256).fill(0);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
    x &= 0xff;
  }
}
const mult = (a: number, b: number) =>
  a === 0 || b === 0 ? 0 : EXP[(LOG[a]! + LOG[b]!) % 255]!;

/** Síndromes nulas: o bloco (dados + correção) é palavra válida. */
function sindromesNulas(bloco: readonly number[], ec: number): boolean {
  for (let i = 0; i < ec; i += 1) {
    let s = 0;
    for (const c of bloco) s = mult(s, EXP[i]!) ^ c;
    if (s !== 0) return false;
  }
  return true;
}

const BLOCOS: Record<number, [number, number, number, number, number]> = {
  1: [10, 1, 16, 0, 0],
  2: [16, 1, 28, 0, 0],
  3: [26, 1, 44, 0, 0],
  4: [18, 2, 32, 0, 0],
  5: [24, 2, 43, 0, 0],
  6: [16, 4, 27, 0, 0],
  7: [18, 4, 31, 0, 0],
  8: [22, 2, 38, 2, 39],
  9: [22, 3, 36, 2, 37],
  10: [26, 4, 43, 1, 44],
};
const CENTROS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

function ehFuncao(versao: number, t: number, x: number, y: number): boolean {
  if ((x < 9 && y < 9) || (x >= t - 8 && y < 9) || (x < 9 && y >= t - 8))
    return true;
  if (x === 6 || y === 6) return true;
  if (
    versao >= 7 &&
    ((x >= t - 11 && x < t - 8 && y < 6) || (y >= t - 11 && y < t - 8 && x < 6))
  )
    return true;
  const c = CENTROS[versao]!;
  for (let i = 0; i < c.length; i += 1) {
    for (let j = 0; j < c.length; j += 1) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === c.length - 1) ||
        (i === c.length - 1 && j === 0)
      )
        continue;
      if (Math.abs(x - c[i]!) <= 2 && Math.abs(y - c[j]!) <= 2) return true;
    }
  }
  return false;
}

function ler(m: MatrizQr): string {
  const t = m.length;
  const versao = (t - 17) / 4;
  // Formato: a primeira cópia, em volta do localizador de cima à esquerda.
  let fmt = 0;
  const pos: [number, number][] = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];
  pos.forEach(([x, y], i) => {
    if (m[y]![x]) fmt |= 1 << i;
  });
  const mascara = [0, 1, 2, 3, 4, 5, 6, 7].find(
    (k) => bitsDoFormato(k) === fmt,
  );
  if (mascara === undefined) throw new Error("formato ilegível");
  const f = [
    (x: number, y: number) => (x + y) % 2 === 0,
    (_x: number, y: number) => y % 2 === 0,
    (x: number) => x % 3 === 0,
    (x: number, y: number) => (x + y) % 3 === 0,
    (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ][mascara]!;
  const bits: number[] = [];
  let subindo = true;
  for (let col = t - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let k = 0; k < t; k += 1) {
      const y = subindo ? t - 1 - k : k;
      for (const x of [col, col - 1]) {
        if (ehFuncao(versao, t, x, y)) continue;
        bits.push((m[y]![x] ? 1 : 0) ^ (f(x, y) ? 1 : 0));
      }
    }
    subindo = !subindo;
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  }
  const [ec, b1, d1, b2, d2] = BLOCOS[versao]!;
  const nBlocos = b1 + b2;
  const tamanhos = Array.from({ length: nBlocos }, (_, b) =>
    b < b1 ? d1 : d2,
  );
  const blocos: number[][] = tamanhos.map(() => []);
  let p = 0;
  for (let k = 0; k < Math.max(d1, d2); k += 1) {
    for (let b = 0; b < nBlocos; b += 1)
      if (k < tamanhos[b]!) blocos[b]!.push(bytes[p++]!);
  }
  for (let k = 0; k < ec; k += 1)
    for (let b = 0; b < nBlocos; b += 1) blocos[b]!.push(bytes[p++]!);
  for (const b of blocos) {
    if (!sindromesNulas(b, ec)) throw new Error("correção inválida");
  }
  const dados = blocos.flatMap((b, i) => b.slice(0, tamanhos[i]!));
  const fluxo = dados.flatMap((b) =>
    Array.from({ length: 8 }, (_, i) => (b >>> (7 - i)) & 1),
  );
  const num = (de: number, n: number) =>
    fluxo.slice(de, de + n).reduce((a, b) => (a << 1) | b, 0);
  if (num(0, 4) !== 0b0100) throw new Error("modo inesperado");
  const nb = versao < 10 ? 8 : 16;
  const n = num(4, nb);
  const saida = Array.from({ length: n }, (_, i) => num(4 + nb + i * 8, 8));
  return new TextDecoder().decode(new Uint8Array(saida));
}

// ------------------------------------------------------------------

describe("QR Code próprio (D-40)", () => {
  it("Reed-Solomon: o exemplo clássico da norma (versão 1-M)", () => {
    const dados = [
      32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17,
    ];
    expect(codigosDeCorrecao(dados, 10)).toEqual([
      196, 35, 39, 119, 235, 215, 231, 226, 93, 23,
    ]);
  });

  it("formato do nível M e versão 7 batem com as tabelas da norma", () => {
    expect(bitsDoFormato(0).toString(2).padStart(15, "0")).toBe(
      "101010000010010",
    );
    expect(bitsDoFormato(5).toString(2).padStart(15, "0")).toBe(
      "100000011001110",
    );
    expect(bitsDaVersao(7).toString(2).padStart(18, "0")).toBe(
      "000111110010010100",
    );
  });

  it("escolhe a menor versão que cabe; acima da 15, recusa", () => {
    expect(versaoParaOTexto("a".repeat(14))).toBe(1);
    expect(versaoParaOTexto("a".repeat(15))).toBe(2);
    expect(versaoParaOTexto("a".repeat(412))).toBe(15);
    expect(versaoParaOTexto("a".repeat(413))).toBeNull();
    expect(() => gerarQrCode("a".repeat(413))).toThrow();
  });

  it("preenche com 0xEC e 0x11 até a capacidade", () => {
    const c = codigosDeDados("A", 1);
    expect(c).toHaveLength(16);
    expect(c.slice(0, 3)).toEqual([0x40, 0x14, 0x10]);
    expect(c.slice(3, 7)).toEqual([0xec, 0x11, 0xec, 0x11]);
  });

  it.each([
    ["curto", "https://ex.test/v"],
    [
      "link de vaga",
      "https://rh.example.test/#/vaga/empresa/abc123/analista-de-rh",
    ],
    ["com acento", "https://rh.example.test/#/vaga/" + "ç".repeat(30) + "/x"],
    ["longo", "https://rh.example.test/#/" + "x".repeat(140)],
    ["versão 10", "https://rh.example.test/#/" + "y".repeat(170)],
  ])("%s: o leitor independente devolve o mesmo texto", (_n, texto) => {
    const m = gerarQrCode(texto);
    expect(m.length).toBe(versaoParaOTexto(texto)! * 4 + 17);
    expect(ler(m)).toBe(texto);
  });

  it("toda máscara gera um símbolo legível", () => {
    for (let k = 0; k < 8; k += 1) {
      expect(ler(gerarQrCode("Evolli · vaga", k))).toBe("Evolli · vaga");
    }
  });

  it("localizadores nos três cantos", () => {
    const m = gerarQrCode("abc");
    const t = m.length;
    for (const [x0, y0] of [
      [0, 0],
      [t - 7, 0],
      [0, t - 7],
    ] as const) {
      expect(m[y0]!.slice(x0, x0 + 7).every(Boolean)).toBe(true);
      expect(m[y0 + 3]![x0 + 3]).toBe(true);
      expect(m[y0 + 1]![x0 + 1]).toBe(false);
    }
  });

  it("faixas e caminho SVG cobrem só os módulos escuros", () => {
    const m = gerarQrCode("abc");
    const escuros = m.reduce((a, l) => a + l.filter(Boolean).length, 0);
    expect(faixasEscuras(m).reduce((a, f) => a + f.largura, 0)).toBe(escuros);
    expect(caminhoSvgDoQr(m).startsWith("M4 4h7v1h-7z")).toBe(true);
  });
});
