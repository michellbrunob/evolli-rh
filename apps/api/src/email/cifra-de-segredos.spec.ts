import { randomBytes } from "node:crypto";
import { CifraDeSegredos, VARIAVEL_DA_CHAVE } from "./cifra-de-segredos";

describe("T221 — cifra dos segredos (AES-256-GCM)", () => {
  const chave = randomBytes(32).toString("base64");
  const cifra = new CifraDeSegredos({ [VARIAVEL_DA_CHAVE]: chave });

  it("cifra e decifra; o gravado não contém o segredo", () => {
    const gravado = cifra.cifrar("senha-sintetica-123");
    expect(gravado.startsWith("v1.")).toBe(true);
    expect(gravado).not.toContain("senha-sintetica-123");
    expect(cifra.decifrar(gravado)).toBe("senha-sintetica-123");
  });

  it("cada cifragem usa um IV novo", () => {
    expect(cifra.cifrar("x")).not.toBe(cifra.cifrar("x"));
  });

  it("valor adulterado ou de outra chave não decifra", () => {
    const gravado = cifra.cifrar("segredo");
    const partes = gravado.split(".");
    const adulterado = [
      ...partes.slice(0, 3),
      Buffer.from("outro").toString("base64"),
    ].join(".");
    expect(cifra.decifrar(adulterado)).toBeNull();
    const outra = new CifraDeSegredos({
      [VARIAVEL_DA_CHAVE]: randomBytes(32).toString("base64"),
    });
    expect(outra.decifrar(gravado)).toBeNull();
    expect(cifra.decifrar("lixo")).toBeNull();
  });

  it("sem chave (ou chave inválida) não cifra nem decifra", () => {
    for (const valor of [
      undefined,
      "",
      "curta",
      randomBytes(16).toString("base64"),
    ]) {
      const sem = new CifraDeSegredos({ [VARIAVEL_DA_CHAVE]: valor });
      expect(sem.disponivel()).toBe(false);
      expect(() => sem.cifrar("x")).toThrow(VARIAVEL_DA_CHAVE);
      expect(sem.decifrar(cifra.cifrar("x"))).toBeNull();
    }
    expect(cifra.disponivel()).toBe(true);
  });

  it("a mensagem de erro nunca traz o segredo", () => {
    const sem = new CifraDeSegredos({});
    try {
      sem.cifrar("segredo-que-nao-pode-aparecer");
    } catch (e) {
      expect((e as Error).message).not.toContain("segredo-que-nao-pode");
    }
  });
});
