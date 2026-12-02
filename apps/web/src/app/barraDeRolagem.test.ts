/**
 * Travar a rolagem (janela aberta) não pode fazer a página saltar: o espaço
 * da barra fica reservado no `html`, e a compensação das janelas Radix
 * (react-remove-scroll-bar) fica zerada para não deslocar em dobro.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = () => readFileSync("src/app/tokens.css", "utf8");

/** O corpo do primeiro bloco cujo seletor é exatamente `seletor`. */
function bloco(texto: string, seletor: string): string {
  const inicio = texto.search(
    new RegExp(
      `(^|\\n)${seletor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`,
    ),
  );
  if (inicio < 0) return "";
  const abre = texto.indexOf("{", inicio);
  return texto.slice(abre + 1, texto.indexOf("}", abre));
}

describe("barra de rolagem ao travar a página", () => {
  it("o html reserva o espaço da barra", () => {
    expect(bloco(css(), "html")).toMatch(/scrollbar-gutter:\s*stable\s*;/);
    expect(bloco(css(), "html")).toMatch(
      /background:\s*var\(--surface-neutral\)\s*;/,
    );
  });

  it("as janelas Radix não compensam a barra no body", () => {
    const regra = bloco(css(), "html body[data-scroll-locked]");
    expect(regra).toMatch(/margin-right:\s*0\s*!important\s*;/);
    expect(regra).toMatch(/padding-right:\s*0\s*!important\s*;/);
    expect(regra).toMatch(/--removed-body-scroll-bar-size:\s*0(px)?\s*;/);
  });
});
