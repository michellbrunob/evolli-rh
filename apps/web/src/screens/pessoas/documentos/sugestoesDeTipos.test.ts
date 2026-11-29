import { describe, expect, it } from "vitest";
import { SUGESTOES_DE_TIPOS, sugestoesPara } from "./sugestoesDeTipos";

/** T217 (R1-06) — sugestões ao digitar o nome do tipo próprio. */
describe("sugestoesPara (T217, R1-06)", () => {
  it("busca no nome sem diferenciar maiúsculas nem acentos", () => {
    expect(sugestoesPara("cartao", []).map((s) => s.nome)).toEqual([
      "Cartão do SUS",
    ]);
    expect(sugestoesPara("VACINA", []).map((s) => s.nome)).toEqual([
      "Carteira de vacinação",
    ]);
  });

  it("com menos de 2 letras não sugere nada", () => {
    expect(sugestoesPara("", [])).toEqual([]);
    expect(sugestoesPara("c", [])).toEqual([]);
  });

  it("não sugere o que já é tipo ativo da empresa; o arquivado volta a aparecer", () => {
    expect(
      sugestoesPara("sus", [{ nome: "cartão do sus", arquivado: false }]),
    ).toEqual([]);
    expect(
      sugestoesPara("sus", [{ nome: "Cartão do SUS", arquivado: true }]).map(
        (s) => s.nome,
      ),
    ).toEqual(["Cartão do SUS"]);
  });

  it("limita a quantidade e mantém a ordem do catálogo", () => {
    const todas = sugestoesPara("de", [], 3);
    expect(todas).toHaveLength(3);
    const ordem = SUGESTOES_DE_TIPOS.map((s) => s.nome);
    expect(todas.map((s) => ordem.indexOf(s.nome))).toEqual(
      [...todas.map((s) => ordem.indexOf(s.nome))].sort((a, b) => a - b),
    );
  });

  it("o catálogo traz texto e arquivo, e frente e verso só em arquivo", () => {
    expect(SUGESTOES_DE_TIPOS.some((s) => s.resposta === "texto")).toBe(true);
    for (const s of SUGESTOES_DE_TIPOS) {
      if (s.frenteVerso) expect(s.resposta).toBe("arquivo");
      expect([...s.orientacao].length).toBeLessThanOrEqual(200);
      expect([...s.nome].length).toBeLessThanOrEqual(120);
    }
  });
});
