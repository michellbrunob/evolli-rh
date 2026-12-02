import { describe, expect, it } from "vitest";
import { iniciais, primeiroNome } from "./contextoDoPortal";

describe("iniciais do avatar", () => {
  it("primeira e última palavra", () => {
    expect(iniciais("Ana Maria Souza")).toBe("AS");
    expect(iniciais("ana")).toBe("A");
  });

  it("ignora pontuação e parênteses", () => {
    expect(iniciais("Empresa Sintética (Matriz)")).toBe("EM");
    expect(iniciais("E (Filial) Ltda.")).toBe("EL");
    expect(iniciais("(Teste) - Comércio & Cia.")).toBe("TC");
    expect(iniciais("José D'Ávila")).toBe("JD");
    // Número não vira inicial.
    expect(iniciais("Teste T209 Alfa Aprendiz 03")).toBe("TA");
  });

  it("sem letra: interrogação", () => {
    expect(iniciais("")).toBe("?");
    expect(iniciais(" ( ) - ")).toBe("?");
  });

  it("primeiro nome", () => {
    expect(primeiroNome("  Ana Maria ")).toBe("Ana");
  });
});
