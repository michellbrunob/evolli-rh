/**
 * T215 — Dados profissionais do "Editar colaborador": o corpo do `PUT` do
 * contrato, a validação antes de enviar e as recusas do servidor na voz da
 * tela. Dados sintéticos.
 */
import { describe, expect, it } from "vitest";
import {
  type ValoresProfissionais,
  dtoDoContrato,
  errosDaRecusaDoContrato,
  profissionaisDe,
  validarProfissionais,
} from "./dadosProfissionais";

const VALORES: ValoresProfissionais = {
  nivel: "pleno",
  gestorDiretoId: "",
  jornadaSemanalHoras: "44",
  escala: "5x2",
  matricula: "MAT-0042",
  salarioBruto: "5.000,00",
  conselhoProfissional: "",
  registroProfissional: "",
  dependentesIrrf: "",
  pensaoAlimenticiaPercentual: "",
  auxilioMobilidade: "",
  auxilioEducacao: "",
  auxilioAlimentacao: "",
  auxilioHomeOffice: "",
};

describe("T247 (AJ-13) — auxílios não tributáveis no contrato", () => {
  it("o corpo leva os quatro: digitado em reais com ponto, vazio como null", () => {
    const dto = dtoDoContrato({
      ...VALORES,
      auxilioMobilidade: "350,00",
      auxilioAlimentacao: "1.200,50",
      auxilioHomeOffice: "0,00",
    });
    expect(dto).toMatchObject({
      auxilioMobilidade: "350.00",
      auxilioEducacao: null,
      auxilioAlimentacao: "1200.50",
      auxilioHomeOffice: "0.00",
    });
  });

  it("valor que não é reais: mensagem no campo", () => {
    expect(
      validarProfissionais({ ...VALORES, auxilioEducacao: "12,345" }),
    ).toMatchObject({
      auxilioEducacao: "Informe um valor em reais, como 350,00.",
    });
    expect(
      validarProfissionais({ ...VALORES, auxilioEducacao: "" }),
    ).not.toHaveProperty("auxilioEducacao");
  });

  it("o gravado volta na máscara da tela", () => {
    const valores = profissionaisDe({
      colaboradorId: "c-1",
      empresaId: "e-1",
      vinculo: {
        id: "v-1",
        matricula: null,
        tipo: "clt",
        situacao: "ativo",
        dataAdmissao: "2026-01-05",
        dataDesligamento: null,
      },
      contrato: {
        nivel: null,
        gestorDiretoId: null,
        jornadaSemanalHoras: null,
        escala: null,
        salarioBruto: "5000.00",
        conselhoProfissional: null,
        registroProfissional: null,
        dependentesIrrf: null,
        pensaoAlimenticiaPercentual: null,
        auxilioMobilidade: null,
        auxilioEducacao: null,
        auxilioAlimentacao: "1200.50",
        auxilioHomeOffice: null,
      },
      atualizadoEm: "2026-12-11T10:00:00.000Z",
    });
    expect(valores.auxilioAlimentacao).toBe("1.200,50");
    expect(valores.auxilioMobilidade).toBe("");
  });
});

describe("T215 — corpo do contrato", () => {
  it("não leva o salário: ele muda pela aba Salários, com data", () => {
    const dto = dtoDoContrato({ ...VALORES, salarioBruto: "9.999,00" });
    expect("salarioBruto" in dto).toBe(false);
    expect(dto).toMatchObject({ nivel: "pleno", matricula: "MAT-0042" });
  });

  it("matrícula vai em maiúsculas, sem espaços nas pontas", () => {
    expect(dtoDoContrato({ ...VALORES, matricula: " mat-7 " }).matricula).toBe(
      "MAT-7",
    );
  });
});

describe("T215 — matrícula com a regra da API", () => {
  it.each(["AB", "MAT-0042", "0042", "A_B-9", "A".repeat(32), "mat-7"])(
    "%s é aceita",
    (matricula) => {
      expect(validarProfissionais({ ...VALORES, matricula }).matricula).toBe(
        undefined,
      );
    },
  );

  it.each(["A", "A".repeat(33), "MAT 42", "MAT.42", "JOSÉ", "MAT/1"])(
    "%s é recusada com mensagem no campo",
    (matricula) => {
      expect(validarProfissionais({ ...VALORES, matricula }).matricula).toBe(
        "Use de 2 a 32 caracteres: letras sem acento, números, hífen ou sublinhado.",
      );
    },
  );

  it("vazia é aceita (apaga a matrícula)", () => {
    expect(
      validarProfissionais({ ...VALORES, matricula: "  " }).matricula,
    ).toBe(undefined);
  });
});

describe("T215 — recusas do servidor no campo", () => {
  it.each([
    [
      "nao_se_aplica",
      "O salário mudou na aba Salários depois que esta página abriu. Recarregue para ver o valor atual.",
    ],
    [
      "obrigatorio",
      "O salário não pode ficar vazio. Para mudar, registre uma alteração na aba Salários.",
    ],
    ["invalido", "Confira o salário na aba Salários."],
  ])("salário %s: %s", (motivo, texto) => {
    expect(
      errosDaRecusaDoContrato([{ campo: "salarioBruto", motivo }]).salarioBruto,
    ).toBe(texto);
  });

  it("matrícula em uso e gestor indisponível continuam com mensagem", () => {
    expect(
      errosDaRecusaDoContrato([
        { campo: "matricula", motivo: "em_uso" },
        { campo: "gestorDiretoId", motivo: "indisponivel" },
      ]),
    ).toEqual({
      matricula: "Esta matrícula já é usada por outra pessoa da empresa.",
      gestorDiretoId: "Escolha outra pessoa como gestor direto.",
    });
  });
});
