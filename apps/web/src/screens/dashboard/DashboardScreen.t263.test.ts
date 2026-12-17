/**
 * T263 — Quadro de colaboradores: Entradas, Saídas e Saldo não esticam com a
 * tela. O bloco para em 29,5rem (472 px) e, em card estreito, em 58%.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  "src/screens/dashboard/DashboardScreen.css",
  "utf8",
).replace(/\r\n/g, "\n");

const regras = [
  ...css.matchAll(/(?:^|\n)\s*\.dashboard__quadro-topo \{([^}]*)\}/g),
].map((m) => m[1] ?? "");

describe("T263 — topo do Quadro de colaboradores (CSS)", () => {
  it("no celular, uma coluna só, na largura toda", () => {
    expect(regras[0]).toMatch(/grid-template-columns: minmax\(0, 1fr\);/);
  });

  it("a partir de 56rem, os totais têm largura máxima e ficam à direita", () => {
    expect(regras).toHaveLength(2);
    expect(regras[1]).toMatch(
      /grid-template-columns: minmax\(0, 1fr\) min\(58%, 29\.5rem\);/,
    );
    expect(css).toMatch(
      /@media \(min-width: 56rem\) \{\s*\.dashboard__quadro-topo \{/,
    );
  });
});
