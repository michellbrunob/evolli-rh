import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DocumentoPdf } from "./pdf-simples";
import {
  MARCA_HORIZONTAL,
  MARCA_SIMBOLO,
  desenharMarca,
  type DesenhoDaMarca,
} from "./marca-evolli";

/** T223 — a marca do Evolli em vetor nos PDFs. */
const BRAND = join(
  __dirname,
  "..",
  "..",
  "..",
  "..",
  "web",
  "src",
  "assets",
  "brand",
);

function doSvg(arquivo: string) {
  const t = readFileSync(join(BRAND, arquivo), "utf8");
  const caminhos = [...t.matchAll(/<path([^>]*)\/>/g)].map((m) => ({
    d: /\sd="([^"]+)"/.exec(m[1]!)![1]!,
    parEImpar: m[1]!.includes("evenodd"),
  }));
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(t)!;
  return { largura: Number(vb[1]), altura: Number(vb[2]), caminhos };
}

describe("T223 — marca do Evolli nos PDFs", () => {
  it.each<[string, DesenhoDaMarca]>([
    ["evolli-horizontal.svg", MARCA_HORIZONTAL],
    ["evolli-symbol.svg", MARCA_SIMBOLO],
  ])("os caminhos são os do SVG oficial (%s)", (arquivo, marca) => {
    expect(marca).toEqual(doSvg(arquivo));
  });

  it("desenha em vetor (curvas), na proporção, azul ou branco", () => {
    const p = new DocumentoPdf("t").novaPagina(true);
    const w = desenharMarca(p, MARCA_HORIZONTAL, 10, 10, 29);
    expect(w).toBeCloseTo((560 / 116) * 29, 5);
    const t = p.operacoes.join("\n");
    expect(p.operacoes).toHaveLength(MARCA_HORIZONTAL.caminhos.length);
    expect((t.match(/ c(?=\s)/g) ?? []).length).toBeGreaterThan(50);
    // #0066CC e a regra par-ímpar dos caminhos com furo.
    expect(t).toContain("0 0.40 0.80 rg");
    expect(t).toMatch(/ f\*$/m);
    const b = new DocumentoPdf("t").novaPagina(true);
    desenharMarca(b, MARCA_SIMBOLO, 0, 0, 10, "branco");
    expect(b.operacoes[0]).toContain("1 1 1 rg");
  });

  it("caminhoSvg: comandos relativos e H/V viram linhas no lugar certo", () => {
    const p = new DocumentoPdf("t").novaPagina(true);
    p.caminhoSvg("m10 10 h5 v5 l-5 0 z", 0, 0, 2, { preenchimento: [0, 0, 0] });
    const y = (v: number) => (p.altura - v).toFixed(2);
    expect(p.operacoes[0]).toBe(
      `0 0 0 rg 20 ${y(20)} m 30 ${y(20)} l 30 ${y(30)} l 20 ${y(30)} l h f`,
    );
  });
});
