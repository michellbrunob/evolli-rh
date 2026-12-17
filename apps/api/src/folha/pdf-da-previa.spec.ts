import type { PreviaDaPessoaApi } from "./folha.service";
import { mesPorExtenso, pdfDaPrevia, reais, textoNoPdf } from "./pdf-da-previa";

describe("T258 (entrega 5) — PDF da prévia", () => {
  it("formata mês e dinheiro; o menos vira hífen (WinAnsi)", () => {
    expect(mesPorExtenso("2026-03")).toBe("março de 2026");
    expect(reais(123456789)).toBe("R$ 1.234.567,89");
    expect(reais(-5)).toBe("-R$ 0,05");
    expect(textoNoPdf("A − B")).toBe("A - B");
  });

  it("gera com memória, comparação e observação", () => {
    const coluna = (id: string, grupo: string, formato = "moeda") => ({
      id,
      codigo: id,
      nome: id,
      grupo,
      formato,
    });
    const previa = {
      competencia: "2026-06",
      situacao: "aberta",
      dataPagamento: "2026-07-05",
      pessoa: {
        nome: "Pessoa Sintética",
        matricula: null,
        tipoVinculo: "clt",
        cargo: null,
        departamento: null,
        dataAdmissao: "2026-06-16",
        dataDesligamento: null,
        totais: { proventos: 300000, descontos: 0, liquido: 300000 },
        calculo: {
          inss: { memoria: ["R$ 10,00 − R$ 1,00"] },
          irrf: null,
          semTabela: [],
        },
      },
      colunas: [coluna("a", "ganhos"), coluna("h", "ganhos", "quantidade")],
      celulas: {
        a: { centavos: 300000, quantos: 1 },
        h: { centavos: 1250, quantos: 1 },
      },
      comparacao: {
        competencia: "2026-05",
        liquido: 290000,
        valores: { a: 290000 },
      },
      memoria: ["Líquido = proventos − descontos"],
      observacao: "Nota sintética",
    } as unknown as PreviaDaPessoaApi;
    const bytes = pdfDaPrevia("Empresa Sintética", previa);
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe("%PDF-");
  });
});
