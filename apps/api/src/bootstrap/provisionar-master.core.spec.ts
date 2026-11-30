import {
  emailNominal,
  lerArgumentos,
  RecusaDoProvisionamento,
  senhaAleatoria,
} from "./provisionar-master.core";

describe("T221 — provisionar:master (regras puras)", () => {
  it("lê e-mail, nome e --confirmar", () => {
    expect(
      lerArgumentos([
        "--",
        "--email",
        "Ana.Souza@Example.com",
        "--nome",
        "Ana",
        "--confirmar",
      ]),
    ).toEqual({ email: "ana.souza@example.com", nome: "Ana", confirmar: true });
    expect(() => lerArgumentos([])).toThrow(RecusaDoProvisionamento);
    expect(() => lerArgumentos(["--senha", "x"])).toThrow(
      RecusaDoProvisionamento,
    );
  });

  it("só aceita conta nominal", () => {
    expect(emailNominal("ana.souza@example.com")).toBe(true);
    for (const e of [
      "admin@example.com",
      "root@example.com",
      "suporte@example.com",
      "admin.ti@example.com",
      "x",
    ]) {
      expect(emailNominal(e)).toBe(false);
    }
  });

  it("a senha é aleatória e forte", () => {
    const a = senhaAleatoria();
    expect(a.length).toBeGreaterThanOrEqual(32);
    expect(a).not.toBe(senhaAleatoria());
  });
});
