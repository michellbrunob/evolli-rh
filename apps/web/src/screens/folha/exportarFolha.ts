/**
 * T258 — a planilha da folha da competência (prévia ou fechada), gerada no
 * navegador com o que a tela já mostra. Sem CPF nem dado pessoal além do
 * nome e da matrícula. A primeira linha diz se é prévia ou folha fechada no
 * Evolli: nunca é a folha oficial.
 */
import type { FolhaDaCompetencia } from "../../api/folhaClient";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { type AbaXlsx, montarXlsx } from "../pessoas/importacao/planilhaXlsx";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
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
