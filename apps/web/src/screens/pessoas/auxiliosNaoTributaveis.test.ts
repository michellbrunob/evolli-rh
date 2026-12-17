import { describe, expect, it } from "vitest";
import {
  AUXILIOS_NAO_TRIBUTAVEIS,
  ajudaDoAuxilio,
  salarioFinal,
  somaDosAuxilios,
} from "./auxiliosNaoTributaveis";

const vazios = {
  auxilioMobilidade: "",
  auxilioEducacao: "",
  auxilioAlimentacao: "",
  auxilioHomeOffice: "",
};

describe("T247 (AJ-13) — auxílios não tributáveis", () => {
  it("os quatro auxílios, na ordem, com o código do holerite", () => {
    expect(
      AUXILIOS_NAO_TRIBUTAVEIS.map((a) => [a.rotulo, a.codigoNoHolerite]),
    ).toEqual([
      ["Auxílio mobilidade", "48"],
      ["Auxílio educação", "207"],
      ["Auxílio alimentação", "9382"],
      ["Auxílio home office", "208"],
    ]);
    expect(ajudaDoAuxilio("48")).toBe("Código 48 no holerite.");
  });

  it("soma em centavos; vazio e inválido valem zero", () => {
    expect(somaDosAuxilios(vazios)).toBe(0);
    expect(
      somaDosAuxilios({
        ...vazios,
        auxilioMobilidade: "350,00",
        auxilioAlimentacao: "1.200,50",
        auxilioHomeOffice: "0,10",
        auxilioEducacao: "abc",
      }),
    ).toBe(1550.6);
  });

  it("salário final = líquido + auxílios (os auxílios não sofrem INSS nem IRRF)", () => {
    expect(salarioFinal(null, { ...vazios, auxilioEducacao: "100,00" })).toBe(
      null,
    );
    expect(salarioFinal(2500.1, vazios)).toBe(2500.1);
    expect(
      salarioFinal(2500.1, {
        ...vazios,
        auxilioEducacao: "100,00",
        auxilioHomeOffice: "0,20",
      }),
    ).toBe(2600.3);
  });
});

describe("T247 (AJ-13) — soma dos auxílios gravados", () => {
  it("lê o valor da API; nenhum gravado é null", async () => {
    const { somaDosAuxiliosGravados } =
      await import("./auxiliosNaoTributaveis");
    const nenhum = {
      auxilioMobilidade: null,
      auxilioEducacao: null,
      auxilioAlimentacao: null,
      auxilioHomeOffice: null,
    };
    expect(somaDosAuxiliosGravados(nenhum)).toBeNull();
    expect(
      somaDosAuxiliosGravados({
        ...nenhum,
        auxilioMobilidade: "350.00",
        auxilioAlimentacao: "1200.50",
        auxilioHomeOffice: "0.10",
      }),
    ).toBe(1550.6);
    expect(
      somaDosAuxiliosGravados({ ...nenhum, auxilioEducacao: "0.00" }),
    ).toBe(0);
  });
});
