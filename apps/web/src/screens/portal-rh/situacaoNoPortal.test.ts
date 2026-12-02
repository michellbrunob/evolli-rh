import { describe, expect, it } from "vitest";
import { iniciaisDe } from "./situacaoNoPortal";

describe("iniciais na lista do RH do Portal", () => {
  it("só palavras com letra: número fica fora", () => {
    expect(iniciaisDe("Teste T209 Alfa Aprendiz 03")).toBe("TA");
    expect(iniciaisDe("Ana Maria Souza")).toBe("AS");
    expect(iniciaisDe("Bia")).toBe("B");
  });

  it("sem letra: interrogação", () => {
    expect(iniciaisDe("")).toBe("?");
    expect(iniciaisDe("03 - 04")).toBe("?");
  });
});
