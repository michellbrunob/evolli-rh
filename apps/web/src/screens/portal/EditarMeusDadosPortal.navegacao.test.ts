/**
 * P-17 — na navegação da edição, só a seção ativa (scroll-spy) e o item sob o
 * mouse têm fundo: nenhuma outra regra pinta o item.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("fundo dos itens da navegação de Editar meus dados", () => {
  it("só :hover e [aria-current] dão fundo ao item", () => {
    const css = readFileSync(
      "src/screens/portal/EditarMeusDadosPortal.css",
      "utf8",
    );
    const regras = [
      ...css.matchAll(/([^{}]*\.editar-dados__nav-item[^{}]*)\{([^}]*)\}/g),
    ];
    const comFundo = regras
      .filter(([, , corpo]) =>
        /background(-color)?\s*:\s*(?!none\b)[^;\s]/.test(corpo!),
      )
      .map(([, seletor]) => seletor!.trim().replace(/\s+/g, " "));
    for (const seletor of comFundo) {
      expect(seletor).toMatch(/:hover|\[aria-current="true"\]/);
    }
  });
});
