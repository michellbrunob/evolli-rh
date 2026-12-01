import {
  cnpjFormatado,
  decimal,
  diaPorExtenso,
  fraseDeEntradasESaidas,
  inteiro,
  moeda,
  percentual,
  plural,
  slug,
  valorOuTraco,
} from "./textos-do-relatorio";
import { instanteDoRelatorio } from "./relatorio-anual.service";

/** T223 — números, plural e frases por regra (D1). */
describe("T223 — textos do relatório", () => {
  it("números no formato brasileiro", () => {
    expect(inteiro(1621)).toBe("1.621");
    expect(decimal(16.666)).toBe("16,7");
    expect(decimal(-0.01)).toBe("0,0");
    expect(percentual(10.573)).toBe("10,6%");
    expect(moeda(8855.5)).toBe("R$ 8.856");
  });

  it("plural certo", () => {
    expect(plural(1, "pessoa", "pessoas")).toBe("1 pessoa");
    expect(plural(0, "pessoa", "pessoas")).toBe("0 pessoas");
    expect(plural(1200, "dia", "dias")).toBe("1.200 dias");
  });

  it("entradas e saídas: frase sem '1 pessoas' e sem zero solto", () => {
    expect(fraseDeEntradasESaidas(0, 0)).toBe(
      "Ninguém entrou nem saiu no período.",
    );
    expect(fraseDeEntradasESaidas(1, 0)).toBe(
      "Entrou 1 pessoa e ninguém saiu.",
    );
    expect(fraseDeEntradasESaidas(3, 1)).toBe("Entraram 3 pessoas e saiu 1.");
    expect(fraseDeEntradasESaidas(0, 2)).toBe("Ninguém entrou e saíram 2.");
  });

  it("'—' quando não há valor", () => {
    expect(valorOuTraco({ valor: null, motivo: "x" }, String)).toBe("—");
    expect(valorOuTraco({ valor: 0, motivo: null }, String)).toBe("0");
  });

  it("datas, CNPJ e nome do arquivo", () => {
    expect(diaPorExtenso("2026-12-01")).toBe("1º de dezembro");
    expect(diaPorExtenso("2026-03-15")).toBe("15 de março");
    expect(cnpjFormatado("11222333000181")).toBe("11.222.333/0001-81");
    expect(cnpjFormatado(null)).toBeNull();
    expect(slug("  Ação & Cia. Ltda ")).toBe("acao-cia-ltda");
    expect(slug("***")).toBe("empresa");
    expect(instanteDoRelatorio(new Date("2026-12-01T14:16:00Z"))).toBe(
      "01/12/2026 às 11:16",
    );
  });
});
