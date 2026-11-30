import { describe, expect, it } from "vitest";
import {
  acoesDaSelecao,
  podeReceberLembrete,
  textoDoLembrete,
} from "./regrasDeDesenvolvimento";

describe("T221 — R-10: lembrete do PDI", () => {
  it("só PDI em andamento e não arquivado", () => {
    expect(podeReceberLembrete({ estado: "em_andamento" })).toBe(true);
    expect(
      podeReceberLembrete({ estado: "em_andamento", arquivado: true }),
    ).toBe(false);
    for (const estado of ["rascunho", "pausado", "concluido", "cancelado"]) {
      expect(podeReceberLembrete({ estado })).toBe(false);
    }
    expect(
      acoesDaSelecao([{ estado: "em_andamento" }, { estado: "pausado" }])
        .lembraveis,
    ).toHaveLength(1);
  });

  it("o aviso conta com plural correto", () => {
    expect(
      textoDoLembrete({
        pdis: 1,
        falhas: 0,
        enfileirados: 1,
        semEmail: 0,
        bloqueados: 0,
      }),
    ).toBe("1 lembrete na fila de e-mail.");
    expect(
      textoDoLembrete({
        pdis: 3,
        falhas: 1,
        enfileirados: 4,
        semEmail: 2,
        bloqueados: 1,
      }),
    ).toBe(
      "4 lembretes na fila de e-mail · 2 pessoas sem e-mail no cadastro · 1 bloqueado pelo modo de teste · 1 PDI não pôde receber lembrete.",
    );
    expect(
      textoDoLembrete({
        pdis: 0,
        falhas: 2,
        enfileirados: 0,
        semEmail: 0,
        bloqueados: 0,
      }),
    ).toBe("Nenhum lembrete foi enviado. Atualize a lista e tente de novo.");
  });
});
