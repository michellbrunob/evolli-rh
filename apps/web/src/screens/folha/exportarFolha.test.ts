import { describe, expect, it } from "vitest";
import type {
  FolhaDaCompetencia,
  PlanilhaDaFolha,
} from "../../api/folhaClient";
import { lerAbasXlsx } from "../pessoas/importacao/planilhaXlsx";
import {
  abaDoMes,
  planilhaDaFolha,
  planilhaDoAno,
  somaDasColunas,
} from "./exportarFolha";

const coluna = (id: string, grupo: string, formato = "moeda") => ({
  id,
  nome: `Coluna ${id}`,
  grupo,
  formato,
});
const colunas = [
  coluna("sal", "ganhos"),
  coluna("horas", "ganhos", "quantidade"),
  coluna("extra", "ganhos"),
  coluna("bonus", "adicionais"),
  coluna("inss", "descontos"),
  coluna("fgts", "empresa"),
];
const celula = (centavos: number, quantos = 1) => ({ centavos, quantos });

function dadosSinteticos(competencia = "2026-11", pessoas = 2) {
  const linhas = Array.from({ length: pessoas }, (_, i) => ({
    folhaPessoaId: `p${i + 1}`,
    nome: `Pessoa Sintética ${i + 1}`,
    cargo: "Analista",
    departamento: null,
    tipoVinculo: "clt",
    celulas: {
      sal: celula(300010 + i),
      horas: celula(22050),
      extra: celula(0, 0),
      bonus: celula(10005),
      inss: celula(27009),
      fgts: celula(24000),
    },
  }));
  const proventos = linhas.reduce(
    (s, l) => s + l.celulas.sal.centavos + 10005,
    0,
  );
  const folha = {
    id: "f",
    competencia,
    situacao: "aberta",
    dataFechamento: `${competencia}-25`,
    dataPagamento: null,
    responsavel: "escritorio_externo",
    responsavelNome: "Contábil Exemplo",
    totais: {
      proventos,
      descontos: 27009 * pessoas,
      informativos: 24000 * pessoas,
      liquido: proventos - 27009 * pessoas,
    },
    pessoas: linhas.map((l, i) => ({
      folhaPessoaId: l.folhaPessoaId,
      nome: l.nome,
      matricula: i === 0 ? "007" : null,
      inconsistencias:
        i === 0 ? [{ codigo: "sem_salario_base", nivel: "bloqueia" }] : [],
    })),
  } as unknown as FolhaDaCompetencia;
  const planilha = {
    competencia,
    situacao: "aberta",
    empresa: "Empresa Sintética",
    colunas,
    linhas,
  } as unknown as PlanilhaDaFolha;
  return { folha, planilha };
}

describe("T258 (entrega 6) — planilha do mês e do ano", () => {
  it("soma em faixas, pulando o que não é dinheiro", () => {
    expect(somaDasColunas([5, 7, 8, 9], 7)).toBe("SUM(F7,H7:J7)");
    expect(somaDasColunas([26], 7)).toBe("SUM(AA7)");
    expect(somaDasColunas([], 7)).toBe("0");
  });

  it("grupos, colunas visíveis, vazio sem lançamento e totais por fórmula", () => {
    const aba = abaDoMes(dadosSinteticos(), "Folha");
    expect(aba.linhas[2]![0]).toBe(
      "Empresa Sintética · Situação: Em preparação · Fecha em 25/11/2026 · Pagamento em — · Quem faz a folha: Escritório de contabilidade (Contábil Exemplo)",
    );
    expect(aba.mesclagens).toEqual(["A5:E5", "F5:H5", "L5:O5"]);
    expect(aba.linhas[4]).toEqual([
      "Informações",
      "",
      "",
      "",
      "",
      "Ganhos",
      "",
      "",
      "Adicionais",
      "Descontos",
      "Empresa",
      "Resultado",
      "",
      "",
      "",
    ]);
    const primeira = aba.linhas[6]!;
    expect(primeira.slice(0, 5)).toEqual([
      "Pessoa Sintética 1",
      "007",
      "CLT",
      "Analista",
      "",
    ]);
    expect(primeira.slice(5, 8)).toEqual([
      { numero: 3000.1, formato: "moeda" },
      220.5,
      "",
    ]);
    expect(primeira.slice(11)).toEqual([
      { formula: "SUM(F7,H7:I7)", valor: 3100.15, formato: "moeda" },
      { formula: "SUM(J7)", valor: 270.09, formato: "moeda" },
      { formula: "L7-M7", valor: 2830.06, formato: "moeda" },
      { formula: "SUM(K7)", valor: 240, formato: "moeda" },
    ]);
    const total = aba.linhas[8]!;
    expect(total[5]).toEqual({
      formula: "SUM(F7:F8)",
      valor: 6000.21,
      formato: "moedaTotal",
    });
    expect(total[6]).toEqual({ formula: "SUM(G7:G8)", valor: 441 });
    expect(total[13]).toEqual({
      formula: "L9-M9",
      valor: 5660.13,
      formato: "moedaTotal",
    });
  });

  it("o arquivo do mês tem as três abas e nenhum CPF", async () => {
    const abas = await lerAbasXlsx(planilhaDaFolha(dadosSinteticos()));
    expect(Object.keys(abas)).toEqual([
      "Folha",
      "Por coluna",
      "Conferência",
    ]);
    const texto = JSON.stringify(abas);
    expect(texto).toContain("Sem salário base");
    expect(texto).not.toContain("CPF");
  });

  it("o ano: resumo e uma aba por mês com pessoas", async () => {
    const abas = await lerAbasXlsx(
      planilhaDoAno(2026, [
        dadosSinteticos("2026-11"),
        dadosSinteticos("2026-02"),
        dadosSinteticos("2026-03", 0),
      ]),
    );
    expect(Object.keys(abas)).toEqual([
      "Resumo do ano",
      "Fev 2026",
      "Nov 2026",
    ]);
  });
});
