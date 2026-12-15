import { describe, expect, it } from "vitest";
import {
  formatarCentavos,
  formatarPercentual,
  formatarReaisDoCampo,
  lerReais,
} from "./moeda";
import { completarReais, mascararReais } from "./moeda";
import { formatarDecimal, formatarInteiro, formatarReais } from "./moeda";
import {
  formatarCompetenciaAbreviada,
  formatarCompetenciaPorExtenso,
} from "./data";

describe("T215 — dinheiro e competência", () => {
  it("centavos → R$ com milhar e centavos", () => {
    expect(formatarCentavos(0)).toBe("R$ 0,00");
    expect(formatarCentavos(57000)).toBe("R$ 570,00");
    expect(formatarCentavos(123456789)).toBe("R$ 1.234.567,89");
    expect(formatarCentavos(-48000)).toBe("− R$ 480,00");
    expect(formatarReaisDoCampo(1621)).toBe("1.621,00");
    expect(formatarReaisDoCampo(null)).toBe("");
  });

  it("lê o campo de reais", () => {
    expect(lerReais("1.234,56")).toBe(1234.56);
    expect(lerReais("30")).toBe(30);
    expect(lerReais("R$ 30,5")).toBe(30.5);
    expect(lerReais("12.50")).toBe(12.5);
    expect(lerReais("")).toBeNull();
    expect(lerReais("abc")).toBeNull();
    expect(lerReais("1,234")).toBeNull();
  });

  it("percentual com vírgula", () => {
    expect(formatarPercentual(20)).toBe("20");
    expect(formatarPercentual(12.5)).toBe("12,5");
  });

  it("competência por extenso e abreviada", () => {
    expect(formatarCompetenciaPorExtenso("2026-11")).toBe("novembro de 2026");
    expect(formatarCompetenciaPorExtenso("2026-03", "barra")).toBe(
      "março/2026",
    );
    expect(formatarCompetenciaAbreviada("2026-11")).toBe("nov/2026");
    expect(formatarCompetenciaPorExtenso("2026-13")).toBe("—");
    expect(formatarCompetenciaAbreviada("2026-11-01")).toBe("—");
  });
});

describe("T215 — digitação de valores em reais (como em Benefícios)", () => {
  it("o que se digita é reais: separa o milhar enquanto digita", () => {
    expect(mascararReais("3520")).toBe("3.520");
    expect(mascararReais("1621")).toBe("1.621");
    expect(mascararReais("950")).toBe("950");
    expect(mascararReais("1234567")).toBe("1.234.567");
    expect(mascararReais("")).toBe("");
  });

  it("a vírgula abre os centavos (até 2); pontos digitados são ignorados", () => {
    expect(mascararReais("3520,5")).toBe("3.520,5");
    expect(mascararReais("3.520,507")).toBe("3.520,50");
    expect(mascararReais(",5")).toBe("0,5");
    expect(mascararReais("3520,")).toBe("3.520,");
    expect(mascararReais("1,2,3")).toBe("1,23");
    expect(mascararReais("R$ 00012")).toBe("12");
  });

  it("ao sair do campo, completa os centavos", () => {
    expect(completarReais("3.520")).toBe("3.520,00");
    expect(completarReais("3.520,5")).toBe("3.520,50");
    expect(completarReais("0,5")).toBe("0,50");
    expect(completarReais("")).toBe("");
    expect(completarReais("3.520,")).toBe("3.520,00");
  });
});

describe("T229 — reais e inteiros", () => {
  it("formatarReais leva ao formato R$ com centavos", () => {
    expect(formatarReais(3000)).toBe("R$ 3.000,00");
    expect(formatarReais(1234.5)).toBe("R$ 1.234,50");
  });
  it("formatarInteiro separa milhar com ponto", () => {
    expect(formatarInteiro(5000)).toBe("5.000");
    expect(formatarInteiro(999)).toBe("999");
    expect(formatarInteiro(1234567)).toBe("1.234.567");
  });
});

describe("T247 (AJ-24) — formatarDecimal", () => {
  it("casas fixas, vírgula decimal e ponto de milhar", () => {
    expect(formatarDecimal(4.25, 1)).toBe("4,3");
    expect(formatarDecimal(0, 1)).toBe("0,0");
    expect(formatarDecimal(1234.5, 1)).toBe("1.234,5");
    expect(formatarDecimal(12, 0)).toBe("12");
    expect(formatarDecimal(-0.8, 1)).toBe("−0,8");
    expect(formatarDecimal(-0.01, 1)).toBe("0,0");
  });
});
