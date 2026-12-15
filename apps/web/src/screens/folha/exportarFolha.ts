/**
 * T258 — a planilha da folha da competência (prévia ou fechada), gerada no
 * navegador com o que a tela já mostra. Sem CPF nem dado pessoal além do
 * nome e da matrícula. A primeira linha diz se é prévia ou folha fechada no
 * Evolli: nunca é a folha oficial.
 */
import type { FolhaDaCompetencia, PreviaDaPessoa } from "../../api/folhaClient";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { type AbaXlsx, montarXlsx } from "../pessoas/importacao/planilhaXlsx";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import {
  BLOCOS,
  TITULO_DO_BLOCO,
  TOTAL_DO_BLOCO,
  colunasDoBloco,
  rotuloDaColuna,
  totalDoBloco,
} from "./regrasDaPessoa";
import { CONFERENCIA, NATUREZA_DA_RUBRICA } from "./textosDaFolha";

const reais = (centavos: number) => ({
  numero: Math.round(centavos) / 100,
  formato: "decimal" as const,
});

export const nomeDaPlanilhaDaFolha = (competencia: string) =>
  `folha-${competencia}.xlsx`;

export function avisoDaPlanilha(folha: FolhaDaCompetencia): string {
  const mes = formatarCompetenciaPorExtenso(folha.competencia);
  return folha.situacao === "fechada"
    ? `Folha de ${mes} fechada no Evolli. Conferência interna: não substitui a folha oficial nem o holerite.`
    : `Prévia de ${mes} para conferência. Não é a folha oficial: os valores podem mudar.`;
}

export function planilhaDaFolha(folha: FolhaDaCompetencia): Uint8Array {
  const aviso = avisoDaPlanilha(folha);
  const pessoas: AbaXlsx = {
    nome: "Pessoas",
    larguras: [34, 14, 14, 24, 16, 16, 16, 16, 16, 40],
    linhas: [
      [aviso],
      [],
      [
        "Nome",
        "Matrícula",
        "Vínculo",
        "Cargo",
        "Salário base",
        "Proventos",
        "Descontos",
        "Líquido",
        "Informativos",
        "Conferência",
      ],
      ...folha.pessoas.map((p) => [
        p.nome,
        p.matricula ?? "",
        rotuloDoVinculo(p.tipoVinculo),
        p.cargo ?? "",
        p.salarioBase === null ? "" : reais(p.salarioBase),
        reais(p.totais.proventos),
        reais(p.totais.descontos),
        reais(p.totais.liquido),
        reais(p.totais.informativos),
        p.inconsistencias.map((i) => CONFERENCIA[i.codigo].titulo).join("; "),
      ]),
      [
        "Total",
        "",
        "",
        "",
        "",
        reais(folha.totais.proventos),
        reais(folha.totais.descontos),
        reais(folha.totais.liquido),
        reais(folha.totais.informativos),
        "",
      ],
    ],
  };
  const rubricas: AbaXlsx = {
    nome: "Por rubrica",
    cabecalho: true,
    larguras: [16, 34, 14, 10, 16],
    linhas: [
      ["Código", "Rubrica", "Natureza", "Pessoas", "Total"],
      ...folha.porRubrica.map((r) => [
        r.codigo,
        r.nome,
        NATUREZA_DA_RUBRICA[r.natureza],
        r.pessoas,
        reais(r.centavos),
      ]),
    ],
  };
  return montarXlsx([pessoas, rubricas]);
}

export const nomeDaPlanilhaDoAno = (ano: number) => `folha-${ano}.xlsx`;

const MESES_CURTOS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

/**
 * O ano numa planilha: um resumo e uma aba por mês com folha (a mesma lista
 * de pessoas da planilha do mês). Nunca a folha oficial.
 */
export function planilhaDoAno(
  ano: number,
  folhas: readonly FolhaDaCompetencia[],
): Uint8Array {
  const ordenadas = [...folhas].sort((a, b) =>
    a.competencia.localeCompare(b.competencia),
  );
  const resumo: AbaXlsx = {
    nome: "Resumo do ano",
    larguras: [22, 18, 10, 16, 16, 16],
    linhas: [
      [
        `Folhas de ${ano} no Evolli, para conferência. Não substitui a folha oficial nem os holerites.`,
      ],
      [],
      [
        "Competência",
        "Situação",
        "Pessoas",
        "Proventos",
        "Descontos",
        "Líquido",
      ],
      ...ordenadas.map((f) => [
        formatarCompetenciaPorExtenso(f.competencia),
        f.situacao === "fechada"
          ? "Fechada"
          : f.situacao === "em_conferencia"
            ? "Em conferência"
            : "Em preparação",
        f.pessoas.length,
        reais(f.totais.proventos),
        reais(f.totais.descontos),
        reais(f.totais.liquido),
      ]),
    ],
  };
  const meses: AbaXlsx[] = ordenadas.map((f) => {
    const [, m = "1"] = f.competencia.split("-");
    return {
      nome: `${MESES_CURTOS[Number(m) - 1]} ${ano}`,
      larguras: [34, 14, 14, 16, 16, 16],
      linhas: [
        [avisoDaPlanilha(f)],
        [],
        ["Nome", "Matrícula", "Vínculo", "Proventos", "Descontos", "Líquido"],
        ...f.pessoas.map((p) => [
          p.nome,
          p.matricula ?? "",
          rotuloDoVinculo(p.tipoVinculo),
          reais(p.totais.proventos),
          reais(p.totais.descontos),
          reais(p.totais.liquido),
        ]),
        [
          "Total",
          "",
          "",
          reais(f.totais.proventos),
          reais(f.totais.descontos),
          reais(f.totais.liquido),
        ],
      ],
    };
  });
  return montarXlsx([resumo, ...meses]);
}

/** T258 (entrega 5, P-42) — o nome do arquivo da prévia de uma pessoa. */
export const nomeDaPreviaDaPessoa = (p: PreviaDaPessoa) =>
  `previa-${p.competencia}-${p.pessoa.matricula ?? "pessoa"}.xlsx`;

/** A prévia de uma pessoa: colunas por grupo, mês anterior e cálculo. */
export function planilhaDaPrevia(previa: PreviaDaPessoa): Uint8Array {
  const mes = formatarCompetenciaPorExtenso(previa.competencia);
  const p = previa.pessoa;
  const antes = previa.comparacao;
  const linhas: (string | ReturnType<typeof reais>)[][] = [
    [
      previa.situacao === "fechada"
        ? `Folha de ${mes} fechada no Evolli. Conferência interna: não é holerite nem a folha oficial.`
        : `Prévia de ${mes} para conferência. Não é holerite nem a folha oficial: os valores podem mudar.`,
    ],
    [],
    ["Pessoa", p.nome],
    ["Contrato", rotuloDoVinculo(p.tipoVinculo)],
    ["Cargo", p.cargo ?? ""],
    ["Departamento", p.departamento ?? ""],
    [],
    [
      "Grupo",
      "Coluna",
      antes ? formatarCompetenciaPorExtenso(antes.competencia) : "Mês anterior",
      mes,
      "Diferença",
    ],
  ];
  for (const g of BLOCOS) {
    for (const c of colunasDoBloco(previa.colunas, g)) {
      const atual = previa.celulas[c.id]?.centavos ?? 0;
      const anterior = antes?.valores[c.id];
      linhas.push([
        TITULO_DO_BLOCO[g],
        rotuloDaColuna(c, p.tipoVinculo),
        anterior === undefined ? "" : reais(anterior),
        reais(atual),
        anterior === undefined ? "" : reais(atual - anterior),
      ]);
    }
    linhas.push([
      "",
      TOTAL_DO_BLOCO[g],
      "",
      reais(totalDoBloco(previa.colunas, previa.celulas, g)),
      "",
    ]);
  }
  linhas.push(
    [],
    ["", "Líquido", antes ? reais(antes.liquido) : "", reais(p.totais.liquido)],
  );
  if (previa.observacao)
    linhas.push([], ["Observação para a contabilidade", previa.observacao]);
  const calculo: AbaXlsx = {
    nome: "Cálculo",
    larguras: [90],
    linhas: [
      ["Como o INSS e o IRRF foram calculados (conferência)"],
      ...[p.calculo?.inss, p.calculo?.irrf]
        .filter((i) => i !== null && i !== undefined)
        .flatMap((i) => i.memoria.map((m) => [m])),
      [],
      ...previa.memoria.map((m) => [m]),
    ],
  };
  return montarXlsx([
    { nome: "Prévia", larguras: [22, 34, 18, 18, 16], linhas },
    calculo,
  ]);
}
