/**
 * T247 (AJ-22) — o CSS dos blocos novos do Dashboard: toda classe usada em
 * `IndicadoresDoAno.tsx` tem regra, e as barras e colunas não dependem só
 * da cor (o número fica escrito ao lado).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  "src/screens/dashboard/DashboardScreen.css",
  "utf8",
).replace(/\r\n/g, "\n");
const tsx = readFileSync("src/screens/dashboard/IndicadoresDoAno.tsx", "utf8");

describe("T247 (AJ-22) — CSS dos indicadores do ano", () => {
  it("toda classe dashboard__ dos blocos novos tem regra no CSS", () => {
    const classes = new Set(
      [...tsx.matchAll(/dashboard__[a-z0-9-]+/g)]
        .map((m) => m[0])
        .filter((c) => !c.endsWith("-")),
    );
    const faltam = [...classes].filter(
      (c) => !new RegExp(`\\.${c}(?![a-z0-9-])`).test(css),
    );
    expect(faltam).toEqual([]);
  });

  it("barra horizontal: rótulo, trilho e número em três colunas", () => {
    expect(css).toMatch(
      /\.dashboard__barra-h \{[^}]*grid-template-columns: minmax\(0, 9rem\) minmax\(0, 1fr\) max-content;/,
    );
  });

  it("botões de dimensão quadrados, com o estado em aria-pressed", () => {
    expect(css).toMatch(
      /\.dashboard__dimensao \{[^}]*border-radius: var\(--radius-botao\);/,
    );
    expect(css).toMatch(/\.dashboard__dimensao\[aria-pressed="true"\] \{/);
  });

  it("bloco largo ocupa a linha inteira da grade", () => {
    expect(css).toMatch(
      /\.dashboard__bloco--largo \{[^}]*grid-column: 1 \/ -1;/,
    );
  });
});
