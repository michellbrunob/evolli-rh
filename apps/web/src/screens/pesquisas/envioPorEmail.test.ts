import { describe, expect, it } from "vitest";
import { textoDoEnvioPorEmail } from "./textosDasPesquisas";

describe("T221 — R-09: resumo do envio por e-mail", () => {
  it("plural correto e só o que aconteceu", () => {
    expect(
      textoDoEnvioPorEmail("convite", {
        enfileirados: 1,
        semEmail: 0,
        bloqueados: 0,
      }),
    ).toBe("1 convite na fila de e-mail.");
    expect(
      textoDoEnvioPorEmail("lembrete", {
        enfileirados: 3,
        semEmail: 1,
        bloqueados: 2,
      }),
    ).toBe(
      "3 lembretes na fila de e-mail · 1 pessoa sem e-mail no cadastro · 2 bloqueados pelo modo de teste.",
    );
    expect(
      textoDoEnvioPorEmail("convite", {
        enfileirados: 0,
        semEmail: 2,
        bloqueados: 0,
      }),
    ).toBe("Nenhum convite na fila · 2 pessoas sem e-mail no cadastro.");
  });
});
