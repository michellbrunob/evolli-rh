/**
 * T234 (R-15) — regras puras das Pendências: abas (Abertas · Vencidas ·
 * Resolvidas) com contagem, busca sem acento e departamento, um grupo por
 * tipo (tarefas do próprio usuário no fim; os 2 primeiros com vencidos já
 * abertos), o texto da situação, as ações de cada item, as datas de adiar e
 * o plano de cada ação e do Desfazer.
 *
 * Prazos vão para `POST /calendario/pendencias/marcar` (o estado vale para a
 * empresa e não apaga o prazo do calendário); tarefas são concluídas ou
 * mudam de data pelo evento (a que se repete vale só para a data e não se
 * adia).
 */
import type {
  AcaoDaPendencia,
  CorpoDaEdicao,
  CorpoDaMarcacao,
  CorpoDaOcorrencia,
  PendenciaApi,
} from "../../api/calendarioClient";
import { formatarDiaCivil } from "../../format/data";
import { plural } from "../../format/plural";
import {
  normalizarBusca,
  SEM_DEPARTAMENTO,
  somarDias,
} from "./regrasDoCalendario";
import { somarMesesAoDia } from "./repeticaoDoCalendario";

export type AbaDasPendencias = "abertas" | "vencidas" | "resolvidas";

export const ABAS_DAS_PENDENCIAS: readonly {
  readonly id: AbaDasPendencias;
  readonly rotulo: string;
}[] = [
  { id: "abertas", rotulo: "Abertas" },
  { id: "vencidas", rotulo: "Vencidas" },
  { id: "resolvidas", rotulo: "Resolvidas" },
];

/** Próximos 7, 30 ou 90 dias (mais os 30 para trás, no servidor). */
export const PERIODOS_DAS_PENDENCIAS = [7, 30, 90] as const;
export type PeriodoDasPendencias = (typeof PERIODOS_DAS_PENDENCIAS)[number];

/** Itens por vez em cada grupo ("Mostrar mais"). */
export const ITENS_POR_VEZ = 3;

/** O ícone e a cor de cada tipo (a tela escolhe o desenho). */
export type MarcaDoTipo =
  "ferias" | "pessoa" | "saude" | "dinheiro" | "documento" | "tarefa";

const TIPOS: readonly {
  readonly tipo: string;
  readonly rotulo: string;
  readonly marca: MarcaDoTipo;
}[] = [
  { tipo: "ferias_vencidas", rotulo: "Férias vencidas", marca: "ferias" },
  {
    tipo: "ferias_limite",
    rotulo: "Prazo para conceder férias",
    marca: "ferias",
  },
  { tipo: "ferias_aviso_previo", rotulo: "Aviso de férias", marca: "ferias" },
  { tipo: "ferias_direito", rotulo: "Direito a férias", marca: "ferias" },
  { tipo: "experiencia_fim", rotulo: "Fim da experiência", marca: "pessoa" },
  { tipo: "estagio_limite", rotulo: "Fim do estágio", marca: "pessoa" },
  { tipo: "exame_periodico", rotulo: "Exame periódico", marca: "saude" },
  { tipo: "reajuste_12m", rotulo: "Reajuste salarial", marca: "dinheiro" },
  { tipo: "decimo_terceiro", rotulo: "13º salário", marca: "dinheiro" },
];

const OUTROS = {
  tipo: "outros",
  rotulo: "Outros prazos",
  marca: "documento",
} as const;
const TAREFAS = {
  tipo: "tarefa",
  rotulo: "Minhas tarefas",
  marca: "tarefa",
} as const;

/** Os tipos de férias em que "Registrar férias" faz sentido. */
const TIPOS_DE_REGISTRAR_FERIAS = new Set(["ferias_vencidas", "ferias_limite"]);

function tipoDoItem(item: PendenciaApi) {
  if (item.tarefa !== null || item.tipo === "tarefa") return TAREFAS;
  return TIPOS.find((t) => t.tipo === item.tipo) ?? OUTROS;
}

const resolvida = (i: PendenciaApi) => i.situacao === "resolvida";
const vencida = (i: PendenciaApi) => i.situacao === "vencida";

export function contarAbas(
  itens: readonly PendenciaApi[],
): Readonly<Record<AbaDasPendencias, number>> {
  return {
    abertas: itens.filter((i) => !resolvida(i)).length,
    vencidas: itens.filter(vencida).length,
    resolvidas: itens.filter(resolvida).length,
  };
}

export interface FiltroDasPendencias {
  readonly aba: AbaDasPendencias;
  readonly busca: string;
  /** Nome do departamento; `null` = todos. */
  readonly departamento: string | null;
}

export function filtrarPendencias(
  itens: readonly PendenciaApi[],
  filtro: FiltroDasPendencias,
): PendenciaApi[] {
  const termo = normalizarBusca(filtro.busca);
  return itens.filter((i) => {
    const naAba =
      filtro.aba === "abertas"
        ? !resolvida(i)
        : filtro.aba === "vencidas"
          ? vencida(i)
          : resolvida(i);
    const noDepartamento =
      filtro.departamento === null ||
      (i.departamento ?? SEM_DEPARTAMENTO) === filtro.departamento;
    const naBusca =
      termo === "" ||
      [i.titulo, i.nome, i.departamento, tipoDoItem(i).rotulo].some(
        (c) => typeof c === "string" && normalizarBusca(c).includes(termo),
      );
    return naAba && noDepartamento && naBusca;
  });
}

export interface GrupoDePendencias {
  readonly tipo: string;
  readonly rotulo: string;
  readonly marca: MarcaDoTipo;
  readonly itens: readonly PendenciaApi[];
  readonly vencidos: number;
}

/** Um grupo por tipo, na ordem fixa; "Outros prazos" e as tarefas no fim. */
export function gruposDasPendencias(
  itens: readonly PendenciaApi[],
): GrupoDePendencias[] {
  const ordem = [...TIPOS, OUTROS, TAREFAS];
  return ordem
    .map((t) => {
      const doTipo = itens
        .filter((i) => tipoDoItem(i).tipo === t.tipo)
        .sort((a, b) =>
          a.data === b.data
            ? (a.nome ?? a.titulo).localeCompare(b.nome ?? b.titulo, "pt-BR")
            : a.data < b.data
              ? -1
              : 1,
        );
      return {
        tipo: t.tipo,
        rotulo: t.rotulo,
        marca: t.marca,
        itens: doTipo,
        vencidos: doTipo.filter(vencida).length,
      };
    })
    .filter((g) => g.itens.length > 0);
}

/** Os 2 primeiros grupos com vencidos começam abertos. */
export function gruposAbertosDeInicio(
  grupos: readonly GrupoDePendencias[],
): ReadonlySet<string> {
  return new Set(
    grupos
      .filter((g) => g.vencidos > 0)
      .slice(0, 2)
      .map((g) => g.tipo),
  );
}

function diasEntre(de: string, ate: string): number {
  const [a1, m1, d1] = de.split("-").map(Number) as [number, number, number];
  const [a2, m2, d2] = ate.split("-").map(Number) as [number, number, number];
  return Math.round(
    (Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000,
  );
}

/**
 * "Venceu em 30/11/2026 · há 7 dias", "Hoje · vence hoje", "Até 10/12/2026 ·
 * em 3 dias", "Adiada para 14/12/2026" ou "Resolvida".
 */
export function textoDaSituacao(item: PendenciaApi, hoje: string): string {
  if (resolvida(item)) return "Resolvida";
  if (item.situacao === "adiada" && item.adiadoPara !== null) {
    return `Adiada para ${formatarDiaCivil(item.adiadoPara)}`;
  }
  const dias = diasEntre(hoje, item.data);
  if (dias < 0) {
    return `Venceu em ${formatarDiaCivil(item.data)} · há ${plural(-dias, "dia", "dias")}`;
  }
  if (dias === 0) return "Hoje · vence hoje";
  return `Até ${formatarDiaCivil(item.data)} · em ${plural(dias, "dia", "dias")}`;
}

export interface AcoesDoItem {
  readonly resolver: boolean;
  readonly adiar: boolean;
  readonly reabrir: boolean;
  readonly registrarFerias: boolean;
  readonly abrirFicha: boolean;
}

export function acoesDoItem(item: PendenciaApi): AcoesDoItem {
  const feito = resolvida(item);
  return {
    resolver: !feito,
    adiar: !feito && !(item.tarefa?.recorrente ?? false),
    reabrir: feito || item.situacao === "adiada",
    registrarFerias:
      !feito &&
      item.colaboradorId !== null &&
      TIPOS_DE_REGISTRAR_FERIAS.has(item.tipo),
    abrirFicha: item.colaboradorId !== null,
  };
}

export type PrazoDeAdiar = "dia" | "semana" | "mes";

/** A data de adiar, sempre depois de hoje. */
export function dataDeAdiar(hoje: string, prazo: PrazoDeAdiar): string {
  if (prazo === "dia") return somarDias(hoje, 1);
  if (prazo === "semana") return somarDias(hoje, 7);
  return somarMesesAoDia(hoje, 1);
}

// ---------------------------------------------------------------- planos

export type PedidoDeTarefa =
  | {
      readonly tipo: "editar";
      readonly id: string;
      readonly corpo: Pick<CorpoDaEdicao, "concluida" | "data">;
    }
  | {
      readonly tipo: "ocorrencia";
      readonly id: string;
      readonly data: string;
      readonly corpo: Pick<CorpoDaOcorrencia, "concluida">;
    };

export interface PlanoDaAcao {
  readonly marcacao: CorpoDaMarcacao | null;
  readonly tarefas: readonly PedidoDeTarefa[];
  /** Quantos itens a ação muda. */
  readonly quantidade: number;
}

function itemDaMarcacao(i: PendenciaApi) {
  return { tipo: i.tipo, colaboradorId: i.colaboradorId, data: i.data };
}

function concluir(i: PendenciaApi, concluida: boolean): PedidoDeTarefa {
  const t = i.tarefa!;
  return t.recorrente
    ? {
        tipo: "ocorrencia",
        id: t.id,
        data: t.dataOcorrencia ?? t.data,
        corpo: { concluida },
      }
    : { tipo: "editar", id: t.id, corpo: { concluida } };
}

/** Tarefa que dá para adiar: simples e ainda não concluída. */
const tarefaAdiavel = (i: PendenciaApi) =>
  !i.tarefa!.recorrente && !i.tarefa!.concluida;

export function planoDaAcao(
  itens: readonly PendenciaApi[],
  acao: AcaoDaPendencia,
  adiadoPara?: string,
): PlanoDaAcao {
  const prazos = itens.filter((i) => i.tarefa === null);
  const tarefas = itens.filter((i) => i.tarefa !== null);
  const pedidos: PedidoDeTarefa[] =
    acao === "adiar"
      ? tarefas.filter(tarefaAdiavel).map((i) => ({
          tipo: "editar",
          id: i.tarefa!.id,
          corpo: { data: adiadoPara! },
        }))
      : tarefas.map((i) => concluir(i, acao === "resolver"));
  const marcacao: CorpoDaMarcacao | null =
    prazos.length === 0
      ? null
      : {
          acao,
          ...(acao === "adiar" ? { adiadoPara: adiadoPara! } : {}),
          itens: prazos.map(itemDaMarcacao),
        };
  return {
    marcacao,
    tarefas: pedidos,
    quantidade: prazos.length + pedidos.length,
  };
}

export interface PlanoDoDesfazer {
  readonly marcacoes: readonly CorpoDaMarcacao[];
  readonly tarefas: readonly PedidoDeTarefa[];
}

/** Volta cada item (como estava antes da ação) ao estado de antes. */
export function planoDoDesfazer(
  antes: readonly PendenciaApi[],
  acao: AcaoDaPendencia,
  hoje: string,
): PlanoDoDesfazer {
  const marcacoes: CorpoDaMarcacao[] = [];
  for (const i of antes.filter((x) => x.tarefa === null)) {
    const volta: Pick<CorpoDaMarcacao, "acao" | "adiadoPara"> = resolvida(i)
      ? { acao: "resolver" }
      : i.situacao === "adiada" && i.adiadoPara !== null && i.adiadoPara > hoje
        ? { acao: "adiar", adiadoPara: i.adiadoPara }
        : { acao: "reabrir" };
    const mesma = marcacoes.find(
      (m) => m.acao === volta.acao && m.adiadoPara === volta.adiadoPara,
    );
    if (mesma) {
      marcacoes[marcacoes.indexOf(mesma)] = {
        ...mesma,
        itens: [...mesma.itens, itemDaMarcacao(i)],
      };
    } else {
      marcacoes.push({ ...volta, itens: [itemDaMarcacao(i)] });
    }
  }
  const tarefas = antes.filter((x) => x.tarefa !== null);
  const pedidos: PedidoDeTarefa[] =
    acao === "adiar"
      ? tarefas.filter(tarefaAdiavel).map((i) => ({
          tipo: "editar",
          id: i.tarefa!.id,
          corpo: { data: i.tarefa!.data },
        }))
      : tarefas
          .filter((i) => i.tarefa!.concluida !== (acao === "resolver"))
          .map((i) => concluir(i, i.tarefa!.concluida));
  return { marcacoes, tarefas: pedidos };
}

/** O título do aviso de cada ação. */
export function textoDaAcao(
  acao: AcaoDaPendencia,
  quantidade: number,
  adiadoPara?: string,
): string {
  const quem = quantidade === 1 ? "Pendência" : `${quantidade} pendências`;
  const um = quantidade === 1;
  if (acao === "resolver") return `${quem} ${um ? "resolvida" : "resolvidas"}.`;
  if (acao === "reabrir") return `${quem} ${um ? "reaberta" : "reabertas"}.`;
  return `${quem} ${um ? "adiada" : "adiadas"} para ${formatarDiaCivil(adiadoPara ?? "")}.`;
}
