import {
  faltasDaSenha,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PasswordPolicyService,
  SenhaFracaException,
  exigirSenhaValida,
} from "./password-policy.service";

// T243 — uma só regra para todas as contas (painel e Portal), com o mínimo
// revisto pela T246: pelo menos 8 caracteres, com letra e número, nunca uma
// senha comum; máximo 256.
describe("PasswordPolicyService", () => {
  const service = new PasswordPolicyService();

  it("os limites são 8 e 256 (T246)", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
    expect(PASSWORD_MAX_LENGTH).toBe(256);
  });

  it("aceita 8 caracteres com letra e número (T246)", () => {
    expect(faltasDaSenha("Sinte12a")).toEqual([]);
    expect(service.isValid("Sinte12a")).toBe(true);
    expect(service.isValid("Sintetica12a")).toBe(true);
    expect(service.isValid("uma frase longa com 2 palavras")).toBe(true);
  });

  it("recusa 7 caracteres, mesmo com letra e número (T246)", () => {
    expect(faltasDaSenha("Sinte1a")).toEqual(["too_short"]);
    expect(service.validate("Sinte1a")).toEqual([{ code: "too_short" }]);
  });

  it("recusa 8 caracteres sem número", () => {
    expect(faltasDaSenha("Sinteabc")).toEqual(["missing_number"]);
    expect(faltasDaSenha("Sinteticaabc")).toEqual(["missing_number"]);
  });

  it("recusa 8 caracteres sem letra", () => {
    expect(faltasDaSenha("13572468")).toEqual(["missing_letter"]);
    expect(faltasDaSenha("123456789012")).toEqual(["missing_letter"]);
    expect(faltasDaSenha("1234-5678-90!")).toEqual(["missing_letter"]);
  });

  it("diz tudo o que faltou de uma vez", () => {
    expect(faltasDaSenha("")).toEqual([
      "too_short",
      "missing_letter",
      "missing_number",
    ]);
    expect(faltasDaSenha("curta")).toEqual(["too_short", "missing_number"]);
  });

  it("qualquer letra Unicode vale como letra; o tamanho conta code points", () => {
    expect(faltasDaSenha("açãoé12a")).toEqual([]);
    // 7 code points com emoji (fora do BMP): ainda curta.
    expect(faltasDaSenha("🔒 sen 1")).toEqual(["too_short"]);
    expect(faltasDaSenha("🔒 senh 1")).toEqual([]);
  });

  it("aceita até 256 e recusa acima", () => {
    const no256 = `a1${"x".repeat(254)}`;
    expect(Array.from(no256)).toHaveLength(256);
    expect(faltasDaSenha(no256)).toEqual([]);
    expect(faltasDaSenha(`${no256}x`)).toEqual(["too_long"]);
  });

  it("recusa senha comum que cumpre o resto, sem diferenciar maiúsculas", () => {
    expect(faltasDaSenha("password1234")).toEqual(["common_password"]);
    expect(faltasDaSenha("Senha1234567")).toEqual(["common_password"]);
    expect(faltasDaSenha("QWERTY123456")).toEqual(["common_password"]);
    // T246 — as comuns de 8 a 11 caracteres que a regra sozinha deixaria passar.
    expect(faltasDaSenha("senha123")).toEqual(["common_password"]);
    expect(faltasDaSenha("Abc12345")).toEqual(["common_password"]);
    expect(faltasDaSenha("password1")).toEqual(["common_password"]);
    expect(faltasDaSenha("qwerty123")).toEqual(["common_password"]);
    expect(service.isValid("CorrectHorseBatteryStaple1")).toBe(true);
  });

  it("senha comum curta aparece com as outras faltas", () => {
    expect(faltasDaSenha("abc123")).toEqual(["too_short", "common_password"]);
  });
});

describe("exigirSenhaValida", () => {
  it("não lança com a senha válida", () => {
    expect(() => exigirSenhaValida("Sintetica12a")).not.toThrow();
  });

  it("lança 422 senha_fraca com a lista do que faltou, sem o valor", () => {
    let erro: unknown;
    try {
      exigirSenhaValida("Sinteticaabc");
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(SenhaFracaException);
    const e = erro as SenhaFracaException;
    expect(e.getStatus()).toBe(422);
    expect(e.codigo).toBe("senha_fraca");
    expect(e.faltas).toEqual(["missing_number"]);
    expect(JSON.stringify(e.getResponse())).not.toContain("Sinteticaabc");
  });

  it("na troca, recusa a senha igual à atual", () => {
    expect(() =>
      exigirSenhaValida("Sintetica12a", { atual: "Sintetica12a" }),
    ).toThrow(SenhaFracaException);
    try {
      exigirSenhaValida("Sintetica12a", { atual: "Sintetica12a" });
    } catch (e) {
      expect((e as SenhaFracaException).faltas).toEqual(["same_as_current"]);
    }
    expect(() =>
      exigirSenhaValida("Sintetica12a", { atual: "Outra2027abcd" }),
    ).not.toThrow();
  });
});
