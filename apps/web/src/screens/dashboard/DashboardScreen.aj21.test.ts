/**
 * T247 (AJ-21) — o Dashboard com as proporções medidas na referência a
 * 1600 px: abas a 20 px do topo, seções a 20 px, faixa de destaque mais
 * enxuta, indicadores de 104 px e títulos dos blocos de 17 px.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  "src/screens/dashboard/DashboardScreen.css",
  "utf8",
).replace(/\r\n/g, "\n");
const bloco = css.slice(css.indexOf("T247 (AJ-21)"));
const regra = (seletor: string) => {
  const escapado = seletor.replace(/[.*+?^${}()|[\]\\>:]/g, "\\$&");
  return (
    new RegExp(`(?:^|\\n)\\s*${escapado} \\{([^}]*)\\}`).exec(bloco)?.[1] ?? ""
  );
};

describe("T247 (AJ-21) — Dashboard nas proporções da referência (CSS)", () => {
  it("o bloco vem por último e vale a partir de 641 px", () => {
    expect(css.indexOf("T247 (AJ-21)")).toBeGreaterThan(0);
    expect(bloco).toMatch(/@media \(min-width: 641px\) \{/);
  });

  it("topo: 20 px até as abas, sem a linha vazia do cabeçalho", () => {
    expect(regra(".app-shell__main:has(> .dashboard)")).toMatch(
      /padding-top: 1\.25rem;/,
    );
    expect(regra(".dashboard__cabecalho")).toMatch(/display: contents;/);
  });

  it("20 px entre as seções; abas 28 px uma da outra", () => {
    expect(regra(".dashboard,\n  .dashboard__painel")).toMatch(
      /gap: 1\.25rem;/,
    );
    expect(regra(".dashboard__abas")).toMatch(/gap: 1\.75rem;/);
    expect(regra(".dashboard__aba")).toMatch(/padding: 0;/);
  });

  it("faixa de destaque: 24 × 28 px, cantos de 18 px e frase de 22 px", () => {
    expect(regra(".dashboard__resumo")).toMatch(
      /gap: 1rem;[^}]*padding: 1\.5rem 1\.75rem;[^}]*border-radius: 18px;/,
    );
    expect(regra(".dashboard__frase")).toMatch(/font-size: 1\.375rem;/);
  });

  it("indicadores: 10 px de vão, 14 × 16 px, cantos de 14 px e número de 26 px", () => {
    expect(regra(".dashboard__indicadores")).toMatch(/gap: 0\.625rem;/);
    expect(regra(".dashboard__indicador")).toMatch(
      /min-height: 6\.5rem;[^}]*padding: 0\.875rem 1rem;[^}]*border-radius: 14px;/,
    );
    expect(regra(".dashboard__indicador-rotulo")).toMatch(
      /font-size: 0\.75rem;[^}]*font-weight: 500;/,
    );
    expect(regra(".dashboard__indicador-valor")).toMatch(
      /font-size: 1\.625rem;[^}]*font-weight: 600;/,
    );
  });

  it("o botão de informação não alarga a linha do título; minigráfico de 22 px", () => {
    expect(regra(".dashboard__indicador .dashboard__info-botao")).toMatch(
      /margin-block: -3px;/,
    );
    expect(regra(".dashboard__indicador .dashboard__minilinha")).toMatch(
      /height: 22px;/,
    );
  });

  it("blocos: 22 × 24 px, cantos de 18 px e título de 17 px", () => {
    expect(regra(".dashboard__bloco")).toMatch(
      /padding: 1\.375rem 1\.5rem 1\.5rem;[^}]*border-radius: 18px;/,
    );
    expect(regra(".dashboard__subtitulo")).toMatch(/font-size: 1\.0625rem;/);
  });

  it("quadro: número principal de 40 px; totais em colunas com divisória, sem cartão", () => {
    expect(regra(".dashboard__destaque-valor")).toMatch(
      /font-size: 2\.5rem;[^}]*font-weight: 600;/,
    );
    expect(regra(".dashboard__totais")).toMatch(/gap: 0;/);
    expect(regra(".dashboard__total")).toMatch(
      /padding: 0\.25rem 0\.75rem;[^}]*border: 0;[^}]*background: none;/,
    );
    expect(regra(".dashboard__total + .dashboard__total")).toMatch(
      /border-left: 1px solid var\(--hairline\);/,
    );
    expect(regra(".dashboard__total")).toMatch(
      /display: flex;[^}]*flex-wrap: wrap;/,
    );
    expect(regra(".dashboard__total-valor")).toMatch(
      /flex-basis: 100%;[^}]*font-size: 1\.375rem;[^}]*font-weight: 600;/,
    );
  });
});
