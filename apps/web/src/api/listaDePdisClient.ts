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

/** P2-06: origem do PDI e faixas do fim previsto. */
export type OrigemDaListaPdi = "modelo" | "do_zero";
export type FaixaDoFimPdi = "passou" | "ate_30" | "de_31_a_90" | "mais_de_90";

/** Departamento ou cargo ausente nos filtros. */
export const SEM_REFERENCIA_PDI = "nenhum";

export type AcaoPdi =
  | "ativar"
  | "pausar"
  | "retomar"
  | "concluir"
  | "cancelar"
  | "arquivar"
  | "desarquivar"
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
  /** P2-07: o cargo atual da pessoa (lotação vigente). */
  cargo: ReferenciaApi | null;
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

export interface OpcaoDaFaceta {
  id: string;
  nome: string;
  total: number;
}

/** P2-06: as contagens do painel de filtros (cada grupo sem o próprio). */
export interface FacetasDosPdis {
  estados: Record<EstadoDaListaPdi, number>;
  alertas: Record<AlertaDaListaPdi, number>;
  gestores: OpcaoDaFaceta[];
  departamentos: OpcaoDaFaceta[];
  /** Revisão T222 (item 4): unidade da lotação vigente. */
  unidades?: OpcaoDaFaceta[];
  cargos: OpcaoDaFaceta[];
  categorias: OpcaoDaFaceta[];
  focos: Record<FocoPdi, number>;
  origens: Record<OrigemDaListaPdi, number>;
  fimPrevisto: Record<FaixaDoFimPdi, number>;
}

export interface ListaDePdisApi {
  itens: ItemDaListaDePdis[];
  pagina: number;
  tamanhoPagina: number;
  total: number;
  contagens: ContagensDosPdis;
  indicadores: IndicadoresDosPdis;
  facetas: FacetasDosPdis;
  /** O ator cria e duplica PDI (RH e DP). */
  podeCriar: boolean;
}

export interface ListarPdisQuery {
  busca?: string;
  estado?: readonly EstadoDaListaPdi[];
  alerta?: readonly AlertaDaListaPdi[];
  gestorId?: readonly string[];
  departamentoId?: readonly string[];
  unidadeId?: readonly string[];
  cargoId?: readonly string[];
  foco?: readonly FocoPdi[];
  origem?: readonly OrigemDaListaPdi[];
  fimPrevisto?: readonly FaixaDoFimPdi[];
  colaboradorId?: string;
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
  const lista = (chave: string, v: readonly string[] | undefined) => {
    if (v && v.length > 0) p.set(chave, v.join(","));
  };
  lista("gestorId", q.gestorId);
  lista("departamentoId", q.departamentoId);
  lista("unidadeId", q.unidadeId);
  lista("cargoId", q.cargoId);
  lista("foco", q.foco);
  lista("origem", q.origem);
  lista("fimPrevisto", q.fimPrevisto);
  if (q.colaboradorId) p.set("colaboradorId", q.colaboradorId);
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
const FACETAS_VAZIAS: FacetasDosPdis = {
  estados: {
    rascunho: 0,
    em_andamento: 0,
    pausado: 0,
    concluido: 0,
    cancelado: 0,
    arquivado: 0,
  },
  alertas: {
    ponto_vencido: 0,
    sem_acompanhamento: 0,
    prazo_vencido: 0,
    sem_pontos: 0,
  },
  gestores: [],
  departamentos: [],
  unidades: [],
  cargos: [],
  categorias: [],
  focos: {
    crescer_no_cargo: 0,
    preparar_outro_cargo: 0,
    novo_no_cargo: 0,
    sucessao: 0,
  },
  origens: { modelo: 0, do_zero: 0 },
  fimPrevisto: { passou: 0, ate_30: 0, de_31_a_90: 0, mais_de_90: 0 },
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
        cargo: item.cargo ?? null,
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
    facetas: { ...FACETAS_VAZIAS, ...b.facetas },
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

/** Revisão T222 — o arquivado volta ao estado anterior. */
export function desarquivarPdi(pdiId: string): Promise<unknown> {
  return pedir(`/pdis/${id(pdiId)}/desarquivar`, "POST");
}

/** Revisão T222 — retomar o pausado pela linha da lista. */
export function retomarPdiDaLista(pdiId: string): Promise<unknown> {
  return pedir(`/pdis/${id(pdiId)}/retomar`, "POST");
}

export function excluirPdi(pdiId: string): Promise<void> {
  return pedir(`/pdis/${id(pdiId)}`, "DELETE");
}

/** P2-04: as linhas do "Excel da lista" (os filtros de agora, sem páginas). */
export interface ExportacaoDosPdis {
  pdis: (ItemDaListaDePdis & { acoes?: AcaoPdi[] })[];
  pontos: {
    pdiId: string;
    colaborador: string;
    pdi: string | null;
    numero: number;
    categoria: string;
    titulo: string;
    prazo: string | null;
    progresso: number;
    entregaveisConcluidos: number;
    entregaveisTotal: number;
    resultado: "atingido" | "parcial" | "nao_atingido" | null;
  }[];
  entregaveis: {
    pdiId: string;
    colaborador: string;
    pdi: string | null;
    numeroDoPonto: number;
    ponto: string;
    titulo: string;
    peso: number;
    estado: "pendente" | "para_conferir" | "concluido" | "nao_entregue";
    concluidoEm: string | null;
  }[];
}

export function exportarPdis(
  q: Omit<ListarPdisQuery, "pagina" | "tamanhoPagina"> = {},
): Promise<ExportacaoDosPdis> {
  const qs = queryDaListaDePdis(q);
  return pedir(`/pdis/exportacao${qs ? `?${qs}` : ""}`, "GET");
}

/** P2-07: cancelar (o rascunho também), com o motivo da lista. */
export function cancelarPdiDaLista(
  pdiId: string,
  entrada: {
    motivo:
      | "saiu_da_empresa"
      | "mudou_de_cargo_ou_area"
      | "deixou_de_fazer_sentido"
      | "substituido_por_outro_pdi"
      | "outro";
    detalhes?: string | null;
  },
): Promise<unknown> {
  return pedir(`/pdis/${id(pdiId)}/cancelar`, "POST", entrada);
}
