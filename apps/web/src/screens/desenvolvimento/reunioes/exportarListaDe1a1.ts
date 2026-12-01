/**
 * T222 — R-07: o Excel da lista de 1:1 com a busca e os filtros de agora
 * (o servidor devolve as linhas; a planilha nasce no navegador). Nada de
 * nota privada, comentário ou conteúdo da conversa.
 */
import type { LinhaDe1a1 } from "../../../api/reunioes1a1Client";
import {
  type AbaXlsx,
  montarXlsx,
} from "../../pessoas/importacao/planilhaXlsx";
import { ROTULO_DA_SITUACAO } from "./regrasDas1a1";

function dataDoExcel(valor: string | null): AbaXlsx["linhas"][number][number] {
  if (!valor) return "";
  const [a, m, d] = valor.slice(0, 10).split("-").map(Number);
  return { numero: Date.UTC(a!, m! - 1, d!) / 864e5 + 25569, formato: "data" };
}

export const NOME_DO_EXCEL_DE_1A1 = (hoje: string) =>
  `reunioes-1a1-${hoje}.xlsx`;

export const CABECALHO_DO_EXCEL_DE_1A1 = [
  "Colaborador",
  "Cargo",
  "Departamento",
  "Gestor",
  "Última 1:1",
  "Dias sem 1:1",
  "Total de 1:1",
  "Entregáveis abertos",
  "Situação",
  "PDI em andamento",
] as const;

export function planilhaDas1a1(linhas: readonly LinhaDe1a1[]): Uint8Array {
  return montarXlsx([
    {
      nome: "Reuniões 1:1",
      cabecalho: true,
      larguras: [30, 22, 22, 26, 12, 12, 12, 12, 12, 12],
      linhas: [
        [...CABECALHO_DO_EXCEL_DE_1A1],
        ...linhas.map((l) => [
          l.colaborador.nome,
          l.cargo?.nome ?? "",
          l.departamento?.nome ?? "",
          l.gestor?.nome ?? "Sem gestor",
          dataDoExcel(l.ultima),
          l.diasDesde ?? "",
          l.total,
          l.entregaveisAbertos,
          ROTULO_DA_SITUACAO[l.situacao],
          l.temPdi ? "Sim" : "Não",
        ]),
      ],
    },
  ]);
}
