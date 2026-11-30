/**
 * T218 (P2-04) — "Excel da lista" do módulo Desenvolvimento: as abas PDIs,
 * Pontos e Entregáveis com os filtros de agora (o servidor devolve as
 * linhas; a planilha nasce no navegador, sem dependência nova). Só dados do
 * plano: nada de nota privada, comentário ou anexo.
 */
import type {
  EstadoDaListaPdi,
  ExportacaoDosPdis,
} from "../../api/listaDePdisClient";
import { type AbaXlsx, montarXlsx } from "../pessoas/importacao/planilhaXlsx";
import { ROTULO_DO_ESTADO, ROTULO_DO_FOCO } from "./regrasDeDesenvolvimento";

const ROTULO_DO_ENTREGAVEL: Readonly<
  Record<ExportacaoDosPdis["entregaveis"][number]["estado"], string>
> = {
  pendente: "Pendente",
  para_conferir: "Para conferir",
  concluido: "Concluído",
  nao_entregue: "Não entregue",
};

const ROTULO_DO_RESULTADO: Readonly<Record<string, string>> = {
  atingido: "Atingido",
  parcial: "Parcialmente",
  nao_atingido: "Não atingido",
};

/** Dia civil `AAAA-MM-DD` (ou instante ISO) → número de data do Excel. */
function dataDoExcel(valor: string | null): AbaXlsx["linhas"][number][number] {
  if (!valor) return "";
  const [a, m, d] = valor.slice(0, 10).split("-").map(Number);
  const ms = Date.UTC(a!, m! - 1, d!);
  return { numero: ms / 864e5 + 25569, formato: "data" };
}

const percentual = (n: number) => ({
  numero: n / 100,
  formato: "percentual" as const,
});

export const NOME_DO_EXCEL_DA_LISTA = (hoje: string) => `pdis-${hoje}.xlsx`;

export function planilhaDosPdis(exp: ExportacaoDosPdis): Uint8Array {
  const abas: AbaXlsx[] = [
    {
      nome: "PDIs",
      cabecalho: true,
      larguras: [30, 22, 22, 34, 24, 22, 26, 14, 12, 12, 11, 12, 12, 9, 26],
      linhas: [
        [
          "Colaborador",
          "Cargo",
          "Departamento",
          "PDI",
          "Foco",
          "Cargo-alvo",
          "Gestor",
          "Status",
          "Início",
          "Fim previsto",
          "Progresso",
          "Entregáveis concluídos",
          "Entregáveis",
          "Pontos",
          "Origem",
        ],
        ...exp.pdis.map((p) => {
          const estado: EstadoDaListaPdi = p.arquivado ? "arquivado" : p.estado;
          return [
            p.colaborador.nome,
            p.cargo?.nome ?? "",
            p.departamento?.nome ?? "",
            p.titulo?.trim() || "PDI sem título",
            p.foco ? ROTULO_DO_FOCO[p.foco] : "",
            p.cargoAlvo?.nome ?? "",
            p.gestorResponsavel?.nome ?? "",
            ROTULO_DO_ESTADO[estado],
            dataDoExcel(p.inicio),
            dataDoExcel(p.fim),
            percentual(p.progresso),
            p.entregaveis.concluidos,
            p.entregaveis.total,
            p.pontos,
            p.modeloOrigem ? `Modelo ${p.modeloOrigem.nome}` : "Do zero",
          ];
        }),
      ],
    },
    {
      nome: "Pontos",
      cabecalho: true,
      larguras: [30, 34, 6, 26, 40, 12, 11, 12, 12, 14],
      linhas: [
        [
          "Colaborador",
          "PDI",
          "Nº",
          "Categoria",
          "Ponto",
          "Prazo",
          "Progresso",
          "Entregáveis concluídos",
          "Entregáveis",
          "Resultado",
        ],
        ...exp.pontos.map((p) => [
          p.colaborador,
          p.pdi?.trim() || "PDI sem título",
          p.numero,
          p.categoria,
          p.titulo,
          dataDoExcel(p.prazo),
          percentual(p.progresso),
          p.entregaveisConcluidos,
          p.entregaveisTotal,
          p.resultado ? (ROTULO_DO_RESULTADO[p.resultado] ?? "") : "",
        ]),
      ],
    },
    {
      nome: "Entregáveis",
      cabecalho: true,
      larguras: [30, 34, 6, 34, 40, 8, 14, 14],
      linhas: [
        [
          "Colaborador",
          "PDI",
          "Nº do ponto",
          "Ponto",
          "Entregável",
          "Peso",
          "Status",
          "Concluído em",
        ],
        ...exp.entregaveis.map((e) => [
          e.colaborador,
          e.pdi?.trim() || "PDI sem título",
          e.numeroDoPonto,
          e.ponto,
          e.titulo,
          percentual(e.peso),
          ROTULO_DO_ENTREGAVEL[e.estado],
          dataDoExcel(e.concluidoEm),
        ]),
      ],
    },
  ];
  return montarXlsx(abas);
}
