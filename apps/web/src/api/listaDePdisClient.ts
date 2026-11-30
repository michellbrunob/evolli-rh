/**
 * T218 — a lista do módulo Desenvolvimento e as ações da linha:
 *
 *   GET    /pdis                     lista, contagens e indicadores
 *   POST   /pdis/:id/duplicar        duplicar para outra pessoa (CSRF)
 *   POST   /pdis/:id/arquivar        arquivar concluído/cancelado (CSRF)
 *   DELETE /pdis/:id                 excluir rascunho (CSRF)
 *
 * Os tipos seguem o apêndice B de `docs/decisions/t218-desenvolvimento-ficha.md`
 * (só os campos que a lista usa).
 */
import { pedir } from "./pesquisasClient";

export type EstadoPdi =
  "rascunho" | "em_andamento" | "pausado" | "concluido" | "cancelado";

/** Estado da lista: o arquivado é marca sobre o concluído ou cancelado. */
export type EstadoDaListaPdi = EstadoPdi | "arquivado";

export type FocoPdi =
  "crescer_no_cargo" | "preparar_outro_cargo" | "novo_no_cargo" | "sucessao";

export type CadenciaPdi = "quinzenal" | "mensal" | "bimestral";

export type AlertaDaListaPdi =
  "ponto_vencido" | "sem_acompanhamento" | "prazo_vencido" | "sem_pontos";

export type OrdenacaoDaListaPdi = "recentes" | "nome" | "progresso" | "prazo";

export type AcaoPdi =
  | "ativar"
  | "pausar"
  | "retomar"
  | "concluir"
  | "cancelar"
  | "arquivar"
  | "excluir"
  | "editar_dados"
  | "editar_plano"
  | "conduzir"
  | "conversar"
  | "comentar"
  | "anexar";

export interface ReferenciaApi {
  id: string;
  nome: string;
}

export interface ItemDaListaDePdis {
  id: string;
  estado: EstadoPdi;
  arquivado: boolean;
  arquivadoEm: string | null;
  titulo: string | null;
  foco: FocoPdi | null;
  cargoAlvo: ReferenciaApi | null;
  colaborador: ReferenciaApi;
  gestorResponsavel: ReferenciaApi | null;
  modeloOrigem: ReferenciaApi | null;
  departamento: ReferenciaApi | null;
  inicio: string | null;
  fim: string | null;
  duracaoMeses: number | null;
  mesAtual: number | null;
  cadencia: CadenciaPdi | null;
  progresso: number;
  entregaveis: {
    total: number;
    concluidos: number;
    paraConferir: number;
    pendentes: number;
    naoEntregues: number;
  };
  pontos: number;
  categoriasComPontos: number;
  conversas: { total: number; realizadas: number };
  proximaConversa: {
    id: string;
    data: string;
    numero: number;
    total: number;
    atrasada: boolean;
    diasDeAtraso: number;
  } | null;
  alertas: {
    pontoVencido: boolean;
    pontosVencidos: number;
    semAcompanhamento: boolean;
    prazoVencido: boolean;
    semPontos: boolean;
  };
  resultado: {
    atingidos: number;
    parciais: number;
    naoAtingidos: number;
    totalPontos: number;
    naoEntregues: number;
  } | null;
  terminoEm: string | null;
  canceladoPorDesligamento: boolean;
  criadoEm: string;
  /** O que o ator pode fazer agora nesta linha. */
  acoes: AcaoPdi[];
}

export interface IndicadoresDosPdis {
  emAndamento: number;
  ativos: number;
  percentualDoTime: number;
  progressoMedio: number;
  pontosVencidos: number;
  semAcompanhamento: number;
}

export type ContagensDosPdis = Record<"todos" | EstadoDaListaPdi, number>;

export interface ListaDePdisApi {
  itens: ItemDaListaDePdis[];
  pagina: number;
  tamanhoPagina: number;
  total: number;
  contagens: ContagensDosPdis;
  indicadores: IndicadoresDosPdis;
  /** O ator cria e duplica PDI (RH e DP). */
  podeCriar: boolean;
}

export interface ListarPdisQuery {
  busca?: string;
  estado?: readonly EstadoDaListaPdi[];
  alerta?: readonly AlertaDaListaPdi[];
  gestorId?: string;
  departamentoId?: string;
  categoria?: string;
  ordenar?: OrdenacaoDaListaPdi;
  pagina?: number;
  tamanhoPagina?: number;
}

/** A query de `GET /pdis` (sem parâmetros vazios). */
export function queryDaListaDePdis(q: ListarPdisQuery): string {
  const p = new URLSearchParams();
  const busca = q.busca?.trim();
  if (busca) p.set("busca", busca);
  if (q.estado && q.estado.length > 0) p.set("estado", q.estado.join(","));
  if (q.alerta && q.alerta.length > 0) p.set("alerta", q.alerta.join(","));
  if (q.gestorId) p.set("gestorId", q.gestorId);
  if (q.departamentoId) p.set("departamentoId", q.departamentoId);
  if (q.categoria) p.set("categoria", q.categoria);
  if (q.ordenar && q.ordenar !== "recentes") p.set("ordenar", q.ordenar);
  if (q.pagina !== undefined) p.set("pagina", String(q.pagina));
  if (q.tamanhoPagina !== undefined)
    p.set("tamanhoPagina", String(q.tamanhoPagina));
  return p.toString();
}

export async function listarPdis(
  q: ListarPdisQuery = {},
): Promise<ListaDePdisApi> {
  const qs = queryDaListaDePdis(q);
  return normalizarListaDePdis(
    await pedir(`/pdis${qs ? `?${qs}` : ""}`, "GET"),
  );
}

const ENTREGAVEIS_ZERADOS = {
  total: 0,
  concluidos: 0,
  paraConferir: 0,
  pendentes: 0,
  naoEntregues: 0,
};
const ALERTAS_ZERADOS = {
  pontoVencido: false,
  pontosVencidos: 0,
  semAcompanhamento: false,
  prazoVencido: false,
  semPontos: false,
};
const INDICADORES_ZERADOS: IndicadoresDosPdis = {
  emAndamento: 0,
  ativos: 0,
  percentualDoTime: 0,
  progressoMedio: 0,
  pontosVencidos: 0,
  semAcompanhamento: 0,
};

/**
 * P1-01 — a resposta de uma API mais antiga (sem `acoes`, `podeCriar`,
 * indicadores...) não pode derrubar a tela: o que faltar vira o valor neutro
 * (sem ação, sem criar, zero).
 */
export function normalizarListaDePdis(
  bruto: Partial<ListaDePdisApi> | null | undefined,
): ListaDePdisApi {
  const b = bruto ?? {};
  const itens = Array.isArray(b.itens) ? b.itens : [];
  return {
    itens: itens.map((i) => {
      const item = (i ?? {}) as Partial<ItemDaListaDePdis>;
      return {
        ...(item as ItemDaListaDePdis),
        arquivado: item.arquivado ?? false,
        progresso: item.progresso ?? 0,
        pontos: item.pontos ?? 0,
        colaborador: item.colaborador ?? { id: "", nome: "" },
        entregaveis: { ...ENTREGAVEIS_ZERADOS, ...item.entregaveis },
        conversas: item.conversas ?? { total: 0, realizadas: 0 },
        alertas: { ...ALERTAS_ZERADOS, ...item.alertas },
        acoes: Array.isArray(item.acoes) ? item.acoes : [],
      };
    }),
    pagina: b.pagina ?? 1,
    tamanhoPagina: b.tamanhoPagina ?? itens.length,
    total: b.total ?? itens.length,
    contagens: {
      todos: 0,
      rascunho: 0,
      em_andamento: 0,
      pausado: 0,
      concluido: 0,
      cancelado: 0,
      arquivado: 0,
      ...b.contagens,
    } as ContagensDosPdis,
    indicadores: { ...INDICADORES_ZERADOS, ...b.indicadores },
    podeCriar: b.podeCriar ?? false,
  };
}

const id = encodeURIComponent;

/** Duplicar para outra pessoa: o novo rascunho (só o `id` interessa). */
export function duplicarPdi(
  pdiId: string,
  colaboradorId: string,
): Promise<{ id: string }> {
  return pedir(`/pdis/${id(pdiId)}/duplicar`, "POST", { colaboradorId });
}

export function arquivarPdi(pdiId: string): Promise<unknown> {
  return pedir(`/pdis/${id(pdiId)}/arquivar`, "POST");
}

export function excluirPdi(pdiId: string): Promise<void> {
  return pedir(`/pdis/${id(pdiId)}`, "DELETE");
}
