import type { PlanilhaApi } from "./folha.service";
import { pdfDoResumo, totaisPorGrupo } from "./pdf-do-resumo";

const coluna = (id: string, grupo: string, formato = "moeda") =>
  ({
    id,
    nome: `Coluna ${id}`,
    grupo,
    formato,
  }) as unknown as PlanilhaApi["colunas"][number];
const colunas = [
  coluna("g", "ganhos"),
  coluna("h", "ganhos", "quantidade"),
  coluna("a", "adicionais"),
  coluna("d", "descontos"),
  coluna("e", "empresa"),
  coluna("vazia", "ganhos"),
];
const linha = (n: number) =>
  ({
    folhaPessoaId: `p${n}`,
    nome: `Pessoa Sintética ${n}`,
    tipoVinculo: "clt",
    totais: {
      proventos: 110000,
      descontos: 20000,
      informativos: 5000,
      liquido: 90000,
    },
    celulas: {
      g: { centavos: 100000, quantos: 1 },
      h: { centavos: 1050, quantos: 1 },
      a: { centavos: 10000, quantos: 1 },
      d: { centavos: 20000, quantos: 1 },
      e: { centavos: 5000, quantos: 1 },
      vazia: { centavos: 0, quantos: 0 },
    },
  }) as unknown as PlanilhaApi["linhas"][number];

const gerar = (n: number, situacao: PlanilhaApi["situacao"] = "aberta") =>
  Buffer.from(
    pdfDoResumo({
      empresa: "Empresa Sintética",
      planilha: {
        competencia: "2026-06",
        situacao,
        colunas,
        linhas: Array.from({ length: n }, (_, i) => linha(i + 1)),
      },
      observacaoDaFolha: null,
      dataFechamento: "2026-06-25",
      dataPagamento: "2026-07-05",
      responsavel: "Equipe interna",
      matriculas: new Map([["p1", "M-1"]]),
      observacoes: new Map([["p1", "Nota − sintética"]]),
      geradoEm: "2026-06-26",
    }),
  ).toString("latin1");

describe("T258 (entrega 6) — resumo da folha em PDF", () => {
  it("soma por grupo, sem contar quantidade", () => {
    expect(totaisPorGrupo(colunas, linha(1).celulas)).toEqual({
      ganhos: 100000,
      adicionais: 10000,
      descontos: 20000,
      empresa: 5000,
    });
  });

  it("traz totais, pessoas e observação; avisa que é prévia", () => {
    const t = gerar(2);
    expect(t.startsWith("%PDF-")).toBe(true);
    expect(t).toContain("R$ 1.800,00"); // líquido das duas
    expect(t).toContain("(21)"); // 10,5 + 10,5 horas: quantidade, não dinheiro
    expect(t).toContain("(M-1)");
    expect(t).toContain("Nota - sint");
    expect(t).toContain("VIA: os valores ainda podem mudar");
    expect(t).not.toContain("(Coluna vazia)");
    expect(t).not.toContain("CPF");
  });

  it("fechada não diz que é prévia; muitas pessoas quebram a página", () => {
    const t = gerar(80, "fechada");
    expect(t).not.toContain("VIA: os valores");
    expect(t).toMatch(/gina 4 de \d\)/);
  });
});
