import { describe, expect, it } from "vitest";
import type { MesDoAno } from "../../api/folhaClient";
import {
  andamento,
  barrasDoAno,
  comparacaoComAMedia,
  folhaAtual,
  numerosDoAno,
  textoDoFechamento,
  textoDoPagamento,
  variacao,
} from "./regrasDoAno";

const mes = (
  competencia: string,
  situacao: MesDoAno["situacao"] = null,
  liquido = 0,
  datas: Partial<MesDoAno> = {},
): MesDoAno => ({
  competencia,
  folhaId: situacao ? `f-${competencia}` : null,
  situacao,
  pessoas: situacao ? 2 : 0,
  totais: situacao
    ? { proventos: liquido, descontos: 0, informativos: 0, liquido }
    : null,
  dataFechamento: null,
  dataPagamento: null,
  pagamentoForaDoPrazo: false,
  baseFolhaId: null,
  ...datas,
});

describe("T258 — regras da lista do ano", () => {
  it("folha atual: a do mês, a aberta mais recente ou o mês para criar", () => {
    const ano = [
      mes("2026-01", "aberta"),
      mes("2026-02", "em_conferencia"),
      mes("2026-03", "fechada"),
      mes("2026-12"),
    ];
    expect(folhaAtual(ano, "2026-03")?.competencia).toBe("2026-03");
    expect(folhaAtual(ano, "2026-12")?.competencia).toBe("2026-02");
    expect(
      folhaAtual([mes("2026-11", "fechada"), mes("2026-12")], "2026-12")
        ?.competencia,
    ).toBe("2026-12");
    // Outro ano, tudo fechado: a última criada.
    expect(
      folhaAtual([mes("2025-12", "fechada")], "2026-12")?.competencia,
    ).toBe("2025-12");
  });

  it("andamento e textos de prazo", () => {
    const m = mes("2026-12", "aberta", 100, {
      dataFechamento: "2026-12-25",
      dataPagamento: "2027-01-05",
    });
    expect(andamento(m, "2026-12-01")).toBe(0);
    expect(andamento(m, "2027-01-10")).toBe(1);
    expect(andamento({ ...m, situacao: "fechada" }, "2026-12-01")).toBe(1);
    expect(textoDoFechamento(m, "2026-12-15")).toBe("fecha em 25/12/2026");
    expect(textoDoFechamento(m, "2026-12-25")).toBe("fecha hoje");
    expect(textoDoFechamento(m, "2026-12-26")).toBe(
      "o prazo para fechar era 25/12/2026",
    );
    expect(textoDoPagamento(m, "2026-12-15")).toBe("Pagamento em 21 dias");
    expect(textoDoPagamento(m, "2027-01-04")).toBe("Pagamento amanhã");
    expect(textoDoPagamento(m, "2027-01-05")).toBe("Pagamento hoje");
    expect(textoDoPagamento(m, "2027-01-06")).toBe(
      "Pagamento era em 05/01/2027",
    );
    expect(textoDoPagamento(mes("2026-12", "aberta"), "2026-12-15")).toBe(
      "Sem data de pagamento",
    );
  });

  it("números, barras e comparação com a média", () => {
    const n = numerosDoAno([
      mes("2026-01", "fechada", 1000),
      mes("2026-02", "fechada", 2000),
      mes("2026-03", "aberta", 3000),
      mes("2026-04"),
    ]);
    expect(n.fechado).toBe(3000);
    expect(n.media).toBe(1500);
    expect(barrasDoAno(n.criadas).map((b) => b.altura)).toEqual([33, 67, 100]);
    expect(comparacaoComAMedia(3000, 1500)).toEqual({ atual: 89, media: 45 });
    expect(comparacaoComAMedia(3000, null)).toBeNull();
    expect(variacao(110, 100)).toBe(10);
    expect(variacao(100, 0)).toBeNull();
    expect(variacao(-5, 100)).toBeNull();
  });
});
