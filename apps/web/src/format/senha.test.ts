import { describe, expect, it } from "vitest";
import {
  AJUDA_DA_SENHA,
  faltasDaSenha,
  faltasDoCorpo,
  forcaDaSenha,
  mensagemDasFaltas,
  regrasDaSenha,
  SENHA_MAXIMO,
  SENHA_MINIMO,
} from "./senha";

// T243 — a regra única de senha, a mesma em todas as telas.
describe("regra única de senha", () => {
  it("12 a 256 caracteres, com letra e número", () => {
    expect(SENHA_MINIMO).toBe(12);
    expect(SENHA_MAXIMO).toBe(256);
    expect(AJUDA_DA_SENHA).toBe(
      "Use pelo menos 12 caracteres, com letra e número. Evite senhas comuns.",
    );
  });

  it("o que falta, conferido na tela (a lista de senhas comuns é do servidor)", () => {
    expect(faltasDaSenha("Sintetica12a")).toEqual([]);
    expect(faltasDaSenha("Sintetica1a")).toEqual(["too_short"]);
    expect(faltasDaSenha("Sinteticaabc")).toEqual(["missing_number"]);
    expect(faltasDaSenha("123456789012")).toEqual(["missing_letter"]);
    expect(faltasDaSenha("curta")).toEqual(["too_short", "missing_number"]);
    expect(faltasDaSenha("açãoéumaçã12")).toEqual([]);
    expect(faltasDaSenha(`a1${"x".repeat(255)}`)).toEqual(["too_long"]);
  });

  it("as regras ao vivo", () => {
    expect(regrasDaSenha("", "")).toEqual({
      tamanho: false,
      letraENumero: false,
      iguais: false,
    });
    expect(regrasDaSenha("Sintetica1a", "Sintetica1a")).toEqual({
      tamanho: false,
      letraENumero: true,
      iguais: true,
    });
    expect(regrasDaSenha("Sintetica12a", "Sintetica12a")).toEqual({
      tamanho: true,
      letraENumero: true,
      iguais: true,
    });
    expect(regrasDaSenha("Sinteticaabc", "x").letraENumero).toBe(false);
  });

  it("diz exatamente o que faltou", () => {
    expect(mensagemDasFaltas(["too_short"])).toBe(
      "A senha precisa ter pelo menos 12 caracteres.",
    );
    expect(mensagemDasFaltas(["missing_number"])).toBe(
      "A senha precisa ter um número.",
    );
    expect(mensagemDasFaltas(["missing_letter"])).toBe(
      "A senha precisa ter uma letra.",
    );
    expect(
      mensagemDasFaltas(["too_short", "missing_letter", "missing_number"]),
    ).toBe(
      "A senha precisa ter pelo menos 12 caracteres, uma letra e um número.",
    );
    expect(mensagemDasFaltas(["too_short", "missing_number"])).toBe(
      "A senha precisa ter pelo menos 12 caracteres e um número.",
    );
    expect(mensagemDasFaltas(["too_long"])).toBe(
      "A senha pode ter no máximo 256 caracteres.",
    );
    expect(mensagemDasFaltas(["common_password"])).toBe(
      "Essa senha é comum demais. Escolha outra.",
    );
    expect(mensagemDasFaltas(["too_short", "common_password"])).toBe(
      "A senha precisa ter pelo menos 12 caracteres. Essa senha é comum demais. Escolha outra.",
    );
    expect(mensagemDasFaltas(["same_as_current"])).toBe(
      "A senha nova precisa ser diferente da atual.",
    );
    // Sem detalhe do servidor: a regra inteira.
    expect(mensagemDasFaltas([])).toBe(AJUDA_DA_SENHA);
  });

  it("lê do corpo da recusa só os códigos conhecidos", () => {
    expect(
      faltasDoCorpo({ codigo: "senha_fraca", faltas: ["too_short", "x", 3] }),
    ).toEqual(["too_short"]);
    expect(faltasDoCorpo({ codigo: "senha_fraca" })).toEqual([]);
    expect(faltasDoCorpo(null)).toEqual([]);
    expect(faltasDoCorpo("texto")).toEqual([]);
  });

  it("força: só orienta, e sem letra e número não passa de fraca", () => {
    expect(forcaDaSenha("")).toBe(0);
    expect(forcaDaSenha("abc")).toBe(1);
    expect(forcaDaSenha("Sinteticaabcdefgh")).toBe(1);
    expect(forcaDaSenha("sintetica12a")).toBe(1);
    expect(forcaDaSenha("Sintetica12a")).toBe(2);
    expect(forcaDaSenha("Sintetica12a-bem-longa")).toBe(4);
  });
});
