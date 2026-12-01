/**
 * T218 — regras puras da lista do módulo Desenvolvimento: filtros (P2-06),
 * busca (inclui o gestor, P2-07), ordenação, contagens do painel de
 * filtros (facetas) e o texto do motivo de cancelamento (P2-09).
 */
import type { Dia } from "../pessoas/ausencias/calculo-ausencias";
import {
  ESTADOS_DA_LISTA,
  FAIXAS_DO_FIM,
  SEM_REFERENCIA,
  type AlertaDaLista,
  type EstadoDaLista,
  type FaixaDoFim,
  type MotivoDeCancelamento,
  type OrdenacaoDaLista,
  type OrigemDaLista,
  FOCOS_PDI,
  type FocoPdi,
} from "./pdi.tipos";
import type { ResumoDoPdi } from "./projecao-pdi";

/** P2-09: o rótulo de cada motivo de cancelamento (gravado no PDI). */
export const ROTULO_DO_MOTIVO_DE_CANCELAMENTO: Readonly<
  Record<MotivoDeCancelamento, string>
> = {
  saiu_da_empresa: "A pessoa saiu da empresa",
  mudou_de_cargo_ou_area: "Mudou de cargo ou de área",
  deixou_de_fazer_sentido: "O plano deixou de fazer sentido",
  substituido_por_outro_pdi: "Substituído por outro PDI",
  outro: "Outro motivo",
};

/** "Mudou de cargo ou de área — detalhes" (o texto gravado e exibido). */
export function textoDoCancelamento(
  motivo: MotivoDeCancelamento,
  detalhes: string | null,
): string {
  const rotulo = ROTULO_DO_MOTIVO_DE_CANCELAMENTO[motivo];
  return detalhes ? `${rotulo} — ${detalhes}` : rotulo;
}

export type ConsultaDaLista = {
  busca?: string;
  estado?: EstadoDaLista[];
  alerta?: AlertaDaLista[];
  gestorId?: string[];
  colaboradorId?: string;
  departamentoId?: string[];
  /** Revisão T222 (item 4): unidade da lotação vigente. */
  unidadeId?: string[];
  cargoId?: string[];
  foco?: FocoPdi[];
  origem?: OrigemDaLista[];
  fimPrevisto?: FaixaDoFim[];
  categoria?: string;
  ordenar?: OrdenacaoDaLista;
  pagina: number;
  tamanhoPagina: number;
};

export interface LinhaDePontoExportada {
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
  resultado: string | null;
}

export interface LinhaDeEntregavelExportada {
  pdiId: string;
  colaborador: string;
  pdi: string | null;
  numeroDoPonto: number;
  ponto: string;
  titulo: string;
  peso: number;
  estado: string;
  concluidoEm: string | null;
}

export interface LinhaDaLista {
  linha: {
    colaboradorId: string;
    modeloOrigemId: string | null;
    categorias: { id: string; chave: string | null; nome: string }[];
    pontos: { categoriaId: string }[];
  };
  resumo: ResumoDoPdi;
  departamento: { id: string; nome: string } | null;
  unidade?: { id: string; nome: string } | null;
  cargo: { id: string; nome: string } | null;
}

export const estadoDaLista = (r: ResumoDoPdi): EstadoDaLista =>
  r.arquivado ? "arquivado" : r.estado;

/** A faixa do fim previsto em relação a hoje (sem fim: nenhuma). */
export function faixaDoFim(fim: Dia | null, hoje: Dia): FaixaDoFim | null {
  if (!fim) return null;
  if (fim < hoje) return "passou";
  const dias = Math.round(
    (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 864e5,
  );
  if (dias <= 30) return "ate_30";
  if (dias <= 90) return "de_31_a_90";
  return "mais_de_90";
}

const origemDaLinha = (t: LinhaDaLista): OrigemDaLista =>
  t.linha.modeloOrigemId || t.resumo.modeloOrigem ? "modelo" : "do_zero";

/** Os estados visíveis (sem pedido: todos menos os arquivados). */
function noEstado(t: LinhaDaLista, q: Pick<ConsultaDaLista, "estado">) {
  const e = estadoDaLista(t.resumo);
  const estados = q.estado && q.estado.length > 0 ? new Set(q.estado) : null;
  return estados ? estados.has(e) : e !== "arquivado";
}

type GrupoDoFiltro =
  | "alerta"
  | "gestor"
  | "departamento"
  | "unidade"
  | "cargo"
  | "foco"
  | "origem"
  | "fim"
  | "categoria";

/** A linha passa nos filtros (menos o grupo `exceto`, para as facetas). */
function passaNosFiltros(
  t: LinhaDaLista,
  q: ConsultaDaLista,
  hoje: Dia,
  exceto?: GrupoDoFiltro,
): boolean {
  const r = t.resumo;
  const termo = q.busca?.trim().toLocaleLowerCase("pt-BR") ?? "";
  if (termo) {
    // P2-07: a busca alcança a pessoa, o título e o gestor.
    const alvo = [
      r.colaborador.nome,
      r.titulo ?? "",
      r.gestorResponsavel?.nome ?? "",
    ]
      .join(" ")
      .toLocaleLowerCase("pt-BR");
    if (!alvo.includes(termo)) return false;
  }
  if (q.colaboradorId && r.colaborador.id !== q.colaboradorId) return false;
  if (q.gestorId?.length && exceto !== "gestor") {
    // Revisão T222 (item 4): "nenhum" = PDI sem gestor responsável.
    if (!q.gestorId.includes(r.gestorResponsavel?.id ?? SEM_REFERENCIA))
      return false;
  }
  if (q.departamentoId?.length && exceto !== "departamento") {
    if (!q.departamentoId.includes(t.departamento?.id ?? SEM_REFERENCIA))
      return false;
  }
  if (q.unidadeId?.length && exceto !== "unidade") {
    if (!q.unidadeId.includes(t.unidade?.id ?? SEM_REFERENCIA)) return false;
  }
  if (q.cargoId?.length && exceto !== "cargo") {
    if (!q.cargoId.includes(t.cargo?.id ?? SEM_REFERENCIA)) return false;
  }
  if (q.foco?.length && exceto !== "foco") {
    if (!r.foco || !q.foco.includes(r.foco)) return false;
  }
  if (q.origem?.length && exceto !== "origem") {
    if (!q.origem.includes(origemDaLinha(t))) return false;
  }
  if (q.fimPrevisto?.length && exceto !== "fim") {
    const faixa = faixaDoFim(r.fim, hoje);
    if (!faixa || !q.fimPrevisto.includes(faixa)) return false;
  }
  if (q.categoria && exceto !== "categoria") {
    const alvo = q.categoria.toLocaleLowerCase("pt-BR");
    const usadas = new Set(t.linha.pontos.map((p) => p.categoriaId));
    const tem = t.linha.categorias.some(
      (c) =>
        usadas.has(c.id) &&
        (c.chave === q.categoria || c.nome.toLocaleLowerCase("pt-BR") === alvo),
    );
    if (!tem) return false;
  }
  if (exceto !== "alerta") {
    for (const a of q.alerta ?? []) {
      if (a === "ponto_vencido" && !r.alertas.pontoVencido) return false;
      if (a === "sem_acompanhamento" && !r.alertas.semAcompanhamento)
        return false;
      if (a === "prazo_vencido" && !r.alertas.prazoVencido) return false;
      if (a === "sem_pontos" && !r.alertas.semPontos) return false;
    }
  }
  return true;
}

/** Filtra e ordena as linhas da lista (a mesma regra na exportação). */
export function filtrarDaLista<T extends LinhaDaLista>(
  todos: readonly T[],
  q: ConsultaDaLista,
  hoje: Dia,
): T[] {
  const filtrados = todos.filter(
    (t) => noEstado(t, q) && passaNosFiltros(t, q, hoje),
  );
  const ordem = q.ordenar ?? "recentes";
  filtrados.sort((a, b) => {
    const ra = a.resumo;
    const rb = b.resumo;
    const desempate =
      rb.criadoEm.localeCompare(ra.criadoEm) || ra.id.localeCompare(rb.id);
    if (ordem === "nome")
      return (
        ra.colaborador.nome.localeCompare(rb.colaborador.nome, "pt-BR") ||
        desempate
      );
    if (ordem === "progresso") return rb.progresso - ra.progresso || desempate;
    if (ordem === "prazo") {
      const fa = ra.fim ?? "9999-12-31";
      const fb = rb.fim ?? "9999-12-31";
      return fa.localeCompare(fb) || desempate;
    }
    return desempate;
  });
  return filtrados;
}

export interface OpcaoDaFaceta {
  id: string;
  nome: string;
  total: number;
}

function contarOpcoes(
  linhas: readonly LinhaDaLista[],
  ref: (t: LinhaDaLista) => { id: string; nome: string } | null,
  semNome: string | null,
): OpcaoDaFaceta[] {
  const m = new Map<string, OpcaoDaFaceta>();
  for (const t of linhas) {
    const r =
      ref(t) ?? (semNome ? { id: SEM_REFERENCIA, nome: semNome } : null);
    if (!r) continue;
    const atual = m.get(r.id) ?? { id: r.id, nome: r.nome, total: 0 };
    atual.total += 1;
    m.set(r.id, atual);
  }
  return [...m.values()].sort(
    (a, b) =>
      Number(a.id === SEM_REFERENCIA) - Number(b.id === SEM_REFERENCIA) ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

/**
 * P2-06 — as contagens do painel de filtros: para cada grupo, quantos PDIs
 * cada opção mostra com os demais filtros de agora (o próprio grupo fica de
 * fora). O estado conta sobre todos os estados (como as pílulas).
 */
export function facetasDaLista(
  todos: readonly LinhaDaLista[],
  q: ConsultaDaLista,
  hoje: Dia,
) {
  const base = (exceto: GrupoDoFiltro) =>
    todos.filter((t) => noEstado(t, q) && passaNosFiltros(t, q, hoje, exceto));
  const alerta = base("alerta");
  const categorias = new Map<string, OpcaoDaFaceta>();
  for (const t of base("categoria")) {
    const usadas = new Set(t.linha.pontos.map((p) => p.categoriaId));
    for (const c of t.linha.categorias) {
      if (!usadas.has(c.id)) continue;
      const id = c.chave ?? c.nome;
      const atual = categorias.get(id) ?? { id, nome: c.nome, total: 0 };
      atual.total += 1;
      categorias.set(id, atual);
    }
  }
  const comFiltros = todos.filter((t) => passaNosFiltros(t, q, hoje));
  const porFoco = base("foco");
  const porOrigem = base("origem");
  const porFim = base("fim");
  return {
    estados: Object.fromEntries(
      ESTADOS_DA_LISTA.map((e) => [
        e,
        comFiltros.filter((t) => estadoDaLista(t.resumo) === e).length,
      ]),
    ) as Record<EstadoDaLista, number>,
    alertas: {
      ponto_vencido: alerta.filter((t) => t.resumo.alertas.pontoVencido).length,
      sem_acompanhamento: alerta.filter(
        (t) => t.resumo.alertas.semAcompanhamento,
      ).length,
      prazo_vencido: alerta.filter((t) => t.resumo.alertas.prazoVencido).length,
      sem_pontos: alerta.filter((t) => t.resumo.alertas.semPontos).length,
    } satisfies Record<AlertaDaLista, number>,
    gestores: contarOpcoes(
      base("gestor"),
      (t) => t.resumo.gestorResponsavel,
      "Sem gestor",
    ),
    departamentos: contarOpcoes(
      base("departamento"),
      (t) => t.departamento,
      "Sem departamento",
    ),
    unidades: contarOpcoes(
      base("unidade"),
      (t) => t.unidade ?? null,
      "Sem unidade",
    ),
    cargos: contarOpcoes(base("cargo"), (t) => t.cargo, "Sem cargo"),
    categorias: [...categorias.values()],
    focos: Object.fromEntries(
      FOCOS_PDI.map((f) => [
        f,
        porFoco.filter((t) => t.resumo.foco === f).length,
      ]),
    ) as Record<FocoPdi, number>,
    origens: {
      modelo: porOrigem.filter((t) => origemDaLinha(t) === "modelo").length,
      do_zero: porOrigem.filter((t) => origemDaLinha(t) === "do_zero").length,
    } satisfies Record<OrigemDaLista, number>,
    fimPrevisto: Object.fromEntries(
      FAIXAS_DO_FIM.map((f) => [
        f,
        porFim.filter((t) => faixaDoFim(t.resumo.fim, hoje) === f).length,
      ]),
    ) as Record<FaixaDoFim, number>,
  };
}
