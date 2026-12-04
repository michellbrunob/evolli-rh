import { formariaCiclo, subordinadosDe } from "./gestor-direto";

/**
 * T230 — a regra do ciclo do gestor direto: subindo pela cadeia de gestores a
 * partir do gestor escolhido, chegar à própria pessoa fecha um ciclo.
 */
describe("gestor direto — ciclo (T230)", () => {
  // ana → (sem gestor); bia → ana; caio → bia; duda → caio; eva → (sem gestor)
  const mapa = new Map<string, string | null>([
    ["ana", null],
    ["bia", "ana"],
    ["caio", "bia"],
    ["duda", "caio"],
    ["eva", null],
  ]);

  it("a própria pessoa como gestora fecha ciclo", () => {
    expect(formariaCiclo(mapa, "bia", "bia")).toBe(true);
  });

  it("subordinado direto como gestor fecha ciclo", () => {
    expect(formariaCiclo(mapa, "bia", "caio")).toBe(true);
  });

  it("subordinado indireto (qualquer profundidade) fecha ciclo", () => {
    expect(formariaCiclo(mapa, "ana", "duda")).toBe(true);
  });

  it("gestor de outro ramo ou acima não fecha ciclo", () => {
    expect(formariaCiclo(mapa, "duda", "ana")).toBe(false);
    expect(formariaCiclo(mapa, "caio", "eva")).toBe(false);
    expect(formariaCiclo(mapa, "eva", "duda")).toBe(false);
  });

  it("gestor fora do mapa não fecha ciclo", () => {
    expect(formariaCiclo(mapa, "ana", "zeca")).toBe(false);
  });

  it("um ciclo já gravado não trava a busca", () => {
    const comLaco = new Map<string, string | null>([
      ["x", "y"],
      ["y", "x"],
      ["z", null],
    ]);
    expect(formariaCiclo(comLaco, "z", "x")).toBe(false);
    expect(formariaCiclo(comLaco, "x", "y")).toBe(true);
  });

  it("subordinados diretos e indiretos", () => {
    expect([...subordinadosDe(mapa, "ana")].sort()).toEqual([
      "bia",
      "caio",
      "duda",
    ]);
    expect([...subordinadosDe(mapa, "caio")]).toEqual(["duda"]);
    expect(subordinadosDe(mapa, "eva").size).toBe(0);
  });
});
