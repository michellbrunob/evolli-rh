import {
  faltasDaSenha,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PasswordPolicyService,
  SenhaFracaException,
  exigirSenhaValida,
} from "./password-policy.service";

// T243 — uma só regra para todas as contas (painel e Portal): pelo menos 12
// caracteres, com letra e número, nunca uma senha comum; máximo 256.
describe("PasswordPolicyService", () => {
  const service = new PasswordPolicyService();

  it("os limites são 12 e 256", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(12);
    expect(PASSWORD_MAX_LENGTH).toBe(256);
  });

  it("aceita 12 caracteres com letra e número", () => {
    expect(faltasDaSenha("Sintetica12a")).toEqual([]);
    expect(service.isValid("Sintetica12a")).toBe(true);
    expect(service.isValid("uma frase longa com 2 palavras")).toBe(true);
  });

  it("recusa 11 caracteres, mesmo com letra e número", () => {
    expect(faltasDaSenha("Sintetica1a")).toEqual(["too_short"]);
    expect(service.validate("Sintetica1a")).toEqual([{ code: "too_short" }]);
  });

  it("recusa 12 caracteres sem número", () => {
    expect(faltasDaSenha("Sinteticaabc")).toEqual(["missing_number"]);
  });

  it("recusa 12 caracteres sem letra", () => {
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
    expect(faltasDaSenha("açãoéumaçã12")).toEqual([]);
    // 11 code points com emoji (fora do BMP): ainda curta.
    expect(faltasDaSenha("🔒 senha 12a")).toEqual(["too_short"]);
    expect(faltasDaSenha("🔒 senha 12ab")).toEqual([]);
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
    expect(service.isValid("CorrectHorseBatteryStaple1")).toBe(true);
  });

  it("senha comum curta aparece com as outras faltas", () => {
    expect(faltasDaSenha("password1")).toEqual([
      "too_short",
      "common_password",
    ]);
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
