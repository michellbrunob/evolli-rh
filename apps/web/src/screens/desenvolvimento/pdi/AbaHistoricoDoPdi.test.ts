/**
 * T218 (P1-15) — o verbo próprio de cada evento da linha do tempo.
 */
import { describe, expect, it } from "vitest";
import { verboDoEvento } from "./AbaHistoricoDoPdi";

describe("verboDoEvento", () => {
  it("mudanças de estado do PDI com o verbo do que foi feito", () => {
    const e = (de: string, para: string) =>
      verboDoEvento({ tipo: "estado_alterado", de, para });
    expect(e("rascunho", "em_andamento")).toBe("ativou o PDI");
    expect(e("em_andamento", "pausado")).toBe("pausou o PDI");
    expect(e("pausado", "em_andamento")).toBe("retomou o PDI");
    expect(e("em_andamento", "concluido")).toBe("concluiu o PDI");
    expect(e("pausado", "cancelado")).toBe("cancelou o PDI");
  });

  it("entregável: concluiu, reabriu e os demais", () => {
    const e = (de: string, para: string) =>
      verboDoEvento({ tipo: "entregavel_estado", de, para });
    expect(e("pendente", "concluido")).toBe("concluiu o entregável");
    expect(e("para_conferir", "concluido")).toBe("concluiu o entregável");
    expect(e("concluido", "pendente")).toBe("reabriu o entregável");
    expect(e("pendente", "para_conferir")).toBe("marcou como entregue");
  });

  it("os outros tipos seguem a tabela; tipo novo não quebra", () => {
    expect(verboDoEvento({ tipo: "pdi_criado" })).toBe("criou o PDI");
    expect(verboDoEvento({ tipo: "ajuste_pedido" })).toBe("pediu ajuste em");
    expect(verboDoEvento({ tipo: "algo_novo" })).toBe("atualizou o PDI");
  });
});
