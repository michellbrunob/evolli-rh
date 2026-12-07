/**
 * T234 — Calendário do RH (Pessoas › Calendário).
 *
 * RH, DP e master técnico (leitura); RH e DP gravam (D1). A empresa vem da
 * sessão (empresa ativa, T189); `empresaId` opcional vai na query, como nos
 * outros clientes.
 *
 *   GET    /calendario/periodo?de&ate             a janela já expandida (D4)
 *   GET    /calendario/pessoas                    quem pode participar
 *   POST   /calendario/eventos                    criar (D5)
 *   PATCH  /calendario/eventos/:id                editar a série toda
 *   DELETE /calendario/eventos/:id                excluir (arquivar)
 *   PUT    /calendario/eventos/:id/ocorrencias/:dataOcorrencia   só esta data
 *   POST   /calendario/eventos/:id/dividir        este e os seguintes
 *   POST   /calendario/mural                      "Toda a empresa" (D6)
 *   PATCH  /calendario/mural/:publicacaoId
 *   DELETE /calendario/mural/:publicacaoId
 *   GET    /calendario/pendencias?dias=7|30|90    (D12)
 *   POST   /calendario/pendencias/marcar
 *   PUT    /calendario/limite                     (D14)
 *   GET    /calendario/preferencias               (D13)
 *   PUT    /calendario/preferencias
 *
 * Datas `AAAA-MM-DD` e horas `HH:MM`, sempre no fuso de negócio.
 */
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  repetirSeTokenDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";

const BASE = "/v1/calendario";

// ---------------------------------------------------------------- erros

/** Um campo recusado pelo servidor: o caminho e a mensagem fixa. */
export interface CampoRecusadoDoCalendario {
  readonly campo: string;
  readonly mensagem: string;
}

export class ErroDoCalendario extends Error {
  /** Código estável da recusa (ex.: `mural_limite`), quando vem. */
  readonly codigo: string | null;
  /** A mensagem própria do código, em português (texto fixo do servidor). */
  readonly mensagem: string | null;
  /** Os campos recusados (`dados_invalidos`), sem o valor enviado. */
  readonly campos: readonly CampoRecusadoDoCalendario[];

  constructor(
    readonly status: number,
    corpo: unknown,
  ) {
    super("Erro na requisição do calendário.");
    this.name = "ErroDoCalendario";
    const c = (typeof corpo === "object" && corpo !== null ? corpo : {}) as {
      codigo?: unknown;
      mensagem?: unknown;
      camposDoCalendario?: unknown;
    };
    this.codigo = typeof c.codigo === "string" ? c.codigo : null;
    this.mensagem = typeof c.mensagem === "string" ? c.mensagem : null;
    this.campos = Array.isArray(c.camposDoCalendario)
      ? c.camposDoCalendario.filter(
          (x): x is CampoRecusadoDoCalendario =>
            typeof x === "object" &&
            x !== null &&
            typeof (x as { campo?: unknown }).campo === "string" &&
            typeof (x as { mensagem?: unknown }).mensagem === "string",
        )
      : [];
  }
}

// ---------------------------------------------------------------- tipos

export type TipoDoEvento = "reuniao" | "evento" | "tarefa";
export type VisibilidadeDoEvento = "privado" | "equipe" | "empresa";
export type PrioridadeDaTarefa = "baixa" | "media" | "alta";
export type TipoDaRecorrencia =
  "nenhuma" | "diaria" | "semanal" | "mensal" | "anual";

export interface RecorrenciaApi {
  readonly tipo: TipoDaRecorrencia;
  /** 1–12 ("a cada 15 dias" = semanal com intervalo 2). */
  readonly intervalo: number;
  /** Dias da semana (0 = domingo) da semanal; `null` nas demais. */
  readonly dias: readonly number[] | null;
  readonly ate: string | null;
  readonly vezes: number | null;
}

export interface PessoaDoEventoApi {
  readonly tipo: "usuario" | "colaborador";
  readonly id: string;
  readonly nome: string;
}

export interface EventoDoCalendarioApi {
  /** Única na janela (série + data da ocorrência, ou a publicação). */
  readonly chave: string;
  readonly id: string;
  readonly origem: "evento" | "mural";
  readonly tipo: TipoDoEvento;
  readonly titulo: string;
  readonly data: string;
  /** A data da ocorrência numa série; `null` no evento sem repetição. */
  readonly dataOcorrencia: string | null;
  /** A data de início da série (para editar a série toda). */
  readonly dataSerie: string;
  readonly inicio: string | null;
  readonly fim: string | null;
  readonly local: string | null;
  readonly online: boolean;
  readonly anotacao: string | null;
  readonly visibilidade: VisibilidadeDoEvento;
  readonly prioridade: PrioridadeDaTarefa | null;
  readonly concluida: boolean;
  readonly recorrencia: RecorrenciaApi;
  /** A ocorrência tem campos alterados só nela (exceção). */
  readonly alteradaSoNesta: boolean;
  readonly autor: { readonly id: string; readonly nome: string } | null;
  readonly ehMeu: boolean;
  readonly participantes: readonly PessoaDoEventoApi[];
  readonly publicacaoId: string | null;
  readonly presencas: {
    readonly vou: number;
    readonly talvez: number;
    readonly naoVou: number;
  } | null;
}

/** As quatro cores de ausência (D7). */
export type GrupoDaAusencia = "ferias" | "licenca" | "afastamento" | "folga";

export interface ForaApi {
  readonly ausenciaId: string;
  readonly colaboradorId: string;
  readonly nome: string;
  readonly cargo: string | null;
  readonly departamento: string | null;
  /** O tipo do módulo de Férias e ausências (`ferias`, `licenca_medica`…). */
  readonly tipo: string;
  readonly grupo: GrupoDaAusencia;
  readonly inicio: string;
  /** `null`: afastamento sem data de volta. */
  readonly fim: string | null;
  readonly feriasColetivas: boolean;
}

export type SituacaoDoPrazo = "aberta" | "vencida" | "adiada" | "resolvida";

export interface PrazoApi {
  /** `tipo|colaborador|data` (D3). */
  readonly chave: string;
  readonly tipo: string;
  readonly colaboradorId: string | null;
  readonly nome: string | null;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly data: string;
  readonly titulo: string;
  readonly descricao: string;
  readonly situacao: SituacaoDoPrazo;
  readonly adiadoPara: string | null;
}

export interface AniversarioApi {
  readonly data: string;
  readonly colaboradorId: string;
  readonly nome: string;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly tipo: "aniversario" | "tempo_de_casa";
  /** "Completa 30 anos", "3 anos de casa". */
  readonly detalhe: string;
}

export type TipoDoFeriado =
  "nacional" | "ponto_facultativo_nacional" | "municipal" | "ponto_facultativo";

export interface FeriadoApi {
  readonly data: string;
  readonly nome: string;
  readonly tipo: TipoDoFeriado;
  /** Nomes das unidades (feriado local); vazio = todas. */
  readonly unidades: readonly string[];
}

export interface ObrigacaoDoDpApi {
  readonly id: string;
  readonly data: string;
  readonly titulo: string;
  readonly descricao: string;
  /** A explicação, em parágrafos curtos. */
  readonly detalhes: readonly string[];
}

export interface DataDoMesApi {
  readonly id: string;
  readonly data: string;
  readonly titulo: string;
  readonly descricao: string;
}

export interface CampanhaDoMesApi {
  /** O número do mês (1 a 12), um por mês que a janela toca. */
  readonly mes: number;
  readonly titulo: string;
}

export interface DepartamentoDoQuadroApi {
  readonly nome: string;
  readonly ativos: number;
}

export interface MuralNoCalendarioApi {
  readonly ligado: boolean;
  readonly eventosFuturos: number;
  readonly proximos: readonly {
    readonly publicacaoId: string;
    readonly data: string;
    readonly titulo: string;
    readonly vou: number;
  }[];
}

export interface PeriodoDoCalendarioApi {
  readonly de: string;
  readonly ate: string;
  readonly hoje: string;
  readonly podeEditar: boolean;
  readonly temColaboradores: boolean;
  readonly eventos: readonly EventoDoCalendarioApi[];
  readonly fora: readonly ForaApi[];
  readonly prazos: readonly PrazoApi[];
  readonly aniversarios: readonly AniversarioApi[];
  readonly feriados: readonly FeriadoApi[];
  readonly dp: readonly ObrigacaoDoDpApi[];
  readonly datas: readonly DataDoMesApi[];
  readonly campanhas: readonly CampanhaDoMesApi[];
  readonly departamentos: readonly DepartamentoDoQuadroApi[];
  /** 10–50 (D14). */
  readonly limiteForaPct: number;
  readonly mural: MuralNoCalendarioApi;
}

/**
 * Quem pode participar de um evento (R-10): a equipe de RH (contas, `usuario`)
 * e os colaboradores ativos. `detalhe`: o papel da conta, ou o cargo (ou o
 * departamento) do colaborador.
 */
export interface PessoaDoSeletorApi {
  readonly tipo: "usuario" | "colaborador";
  readonly id: string;
  readonly nome: string;
  readonly detalhe: string | null;
}

/** Corpo de criação e edição de evento (D5). */
export interface CorpoDoEvento {
  readonly tipo: TipoDoEvento;
  readonly titulo: string;
  readonly data: string;
  readonly inicio?: string | null;
  readonly fim?: string | null;
  readonly local?: string | null;
  readonly anotacao?: string | null;
  readonly visibilidade: "privado" | "equipe";
  readonly prioridade?: PrioridadeDaTarefa | null;
  readonly recorrencia: RecorrenciaApi;
  readonly participantes: {
    readonly usuarioIds: readonly string[];
    readonly colaboradorIds: readonly string[];
  };
}

/**
 * Editar a série toda (PATCH): só os campos que mudam; `concluida` só em
 * tarefa (R-12: na série, concluir vale só para a data, pela ocorrência).
 */
export type CorpoDaEdicao = Partial<CorpoDoEvento> & {
  readonly concluida?: boolean;
};

/** Só uma data da série (exceção). */
export interface CorpoDaOcorrencia {
  readonly cancelada?: boolean;
  readonly concluida?: boolean;
  readonly campos?: Partial<
    Pick<
      CorpoDoEvento,
      "titulo" | "data" | "inicio" | "fim" | "local" | "anotacao"
    >
  >;
}

/** Este e os seguintes: a série termina na véspera de `desde`. */
export interface CorpoDaDivisao {
  readonly desde: string;
  readonly nova?: CorpoDoEvento;
}

/** "Toda a empresa": evento publicado no Mural (D6). */
export interface CorpoDoEventoNoMural {
  readonly titulo: string;
  readonly data: string;
  readonly inicio: string;
  readonly fim?: string | null;
  readonly local?: string | null;
  readonly texto?: string | null;
  /** O evento da equipe trocado para "Toda a empresa" (sai na mesma gravação). */
  readonly arquivarEventoId?: string;
  /**
   * T234 — da série: só a data (`so_este`), a data em diante (`seguintes`:
   * a série termina na véspera) ou a série toda (`todos`, o padrão).
   */
  readonly arquivarEscopo?: "so_este" | "seguintes" | "todos";
  /** A data da série que vai ao Mural (com `so_este` e `seguintes`). */
  readonly arquivarData?: string;
}

export interface PendenciaApi extends PrazoApi {
  readonly vencida: boolean;
  /** As tarefas do próprio usuário entram como pendência (R-15). */
  readonly tarefa: {
    readonly id: string;
    readonly chave: string;
    readonly titulo: string;
    readonly data: string;
    readonly dataOcorrencia: string | null;
    readonly recorrente: boolean;
    readonly concluida: boolean;
  } | null;
}

export type AcaoDaPendencia = "resolver" | "adiar" | "reabrir";

export interface CorpoDaMarcacao {
  readonly itens: readonly {
    readonly tipo: string;
    readonly colaboradorId: string | null;
    readonly data: string;
  }[];
  readonly acao: AcaoDaPendencia;
  readonly adiadoPara?: string;
}

export type VisaoDoCalendario = "mes" | "semana" | "lista" | "ausencias";
export type CamadaDoCalendario =
  "agenda" | "ausencias" | "prazos" | "aniversarios" | "dp" | "datas";
export type FimDeSemanaDaVisao = "auto" | "sempre" | "esconder";

export interface PreferenciasDoCalendarioApi {
  readonly visao: VisaoDoCalendario;
  readonly camadas: readonly CamadaDoCalendario[];
  readonly fimDeSemana: FimDeSemanaDaVisao;
  /** 0 = domingo, 1 = segunda. */
  readonly inicioSemana: 0 | 1;
}

/**
 * O servidor guarda as camadas com nomes curtos (`ausencia`, `prazo`,
 * `aniver`, `feriado`); a tela usa os nomes dela. A tradução fica aqui.
 */
const CAMADA_NO_SERVIDOR: Readonly<Record<CamadaDoCalendario, string>> = {
  agenda: "agenda",
  ausencias: "ausencia",
  prazos: "prazo",
  aniversarios: "aniver",
  dp: "dp",
  datas: "feriado",
};

function camadasParaOServidor(
  camadas: readonly CamadaDoCalendario[],
): string[] {
  return camadas.map((c) => CAMADA_NO_SERVIDOR[c]);
}

function camadasDoServidor(camadas: unknown): CamadaDoCalendario[] {
  if (!Array.isArray(camadas)) return [];
  const daTela = Object.entries(CAMADA_NO_SERVIDOR) as [
    CamadaDoCalendario,
    string,
  ][];
  return daTela.filter(([, s]) => camadas.includes(s)).map(([c]) => c);
}

function preferenciasDoServidor(
  p: PreferenciasDoCalendarioApi | null,
): PreferenciasDoCalendarioApi | null {
  return p === null ? null : { ...p, camadas: camadasDoServidor(p.camadas) };
}

// ---------------------------------------------------------------- envio

const q = encodeURIComponent;

type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Acrescenta `empresaId` à query, quando vem. */
function comEmpresa(rota: string, empresaId?: string): string {
  if (!empresaId) return rota;
  return `${rota}${rota.includes("?") ? "&" : "?"}empresaId=${q(empresaId)}`;
}

async function pedir<T>(
  rota: string,
  metodo: Metodo = "GET",
  corpo?: unknown,
): Promise<T> {
  const escrita = metodo !== "GET";
  const enviar = async () =>
    fetch(`${BASE}${rota}`, {
      method: metodo,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(escrita ? { "x-csrf-token": await tokenCsrfParaGravacao() } : {}),
      },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (escrita) await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    throw new ErroDoCalendario(res.status, await res.json().catch(() => ({})));
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ---------------------------------------------------------------- cliente

export const calendarioClient = {
  periodo: (de: string, ate: string, empresaId?: string) =>
    pedir<PeriodoDoCalendarioApi>(
      comEmpresa(`/periodo?de=${q(de)}&ate=${q(ate)}`, empresaId),
    ),
  pessoas: (empresaId?: string) =>
    pedir<readonly PessoaDoSeletorApi[]>(comEmpresa("/pessoas", empresaId)),

  criarEvento: (corpo: CorpoDoEvento, empresaId?: string) =>
    pedir<{ readonly id: string }>(
      comEmpresa("/eventos", empresaId),
      "POST",
      corpo,
    ),
  editarEvento: (id: string, corpo: CorpoDaEdicao, empresaId?: string) =>
    pedir<{ readonly id: string }>(
      comEmpresa(`/eventos/${q(id)}`, empresaId),
      "PATCH",
      corpo,
    ),
  excluirEvento: (id: string, empresaId?: string) =>
    pedir<{ readonly id: string }>(
      comEmpresa(`/eventos/${q(id)}`, empresaId),
      "DELETE",
    ),
  salvarOcorrencia: (
    id: string,
    dataOcorrencia: string,
    corpo: CorpoDaOcorrencia,
    empresaId?: string,
  ) =>
    pedir<{ readonly id: string; readonly dataOcorrencia: string }>(
      comEmpresa(
        `/eventos/${q(id)}/ocorrencias/${q(dataOcorrencia)}`,
        empresaId,
      ),
      "PUT",
      corpo,
    ),
  dividirSerie: (id: string, corpo: CorpoDaDivisao, empresaId?: string) =>
    pedir<{ readonly id: string }>(
      comEmpresa(`/eventos/${q(id)}/dividir`, empresaId),
      "POST",
      corpo,
    ),

  publicarNoMural: (corpo: CorpoDoEventoNoMural, empresaId?: string) =>
    pedir<{ readonly publicacaoId: string }>(
      comEmpresa("/mural", empresaId),
      "POST",
      corpo,
    ),
  editarNoMural: (
    publicacaoId: string,
    corpo: CorpoDoEventoNoMural,
    empresaId?: string,
  ) =>
    pedir<{ readonly publicacaoId: string }>(
      comEmpresa(`/mural/${q(publicacaoId)}`, empresaId),
      "PATCH",
      corpo,
    ),
  excluirDoMural: (publicacaoId: string, empresaId?: string) =>
    pedir<{ readonly publicacaoId: string }>(
      comEmpresa(`/mural/${q(publicacaoId)}`, empresaId),
      "DELETE",
    ),

  pendencias: (dias: 7 | 30 | 90, empresaId?: string) =>
    pedir<{ readonly itens: readonly PendenciaApi[] }>(
      comEmpresa(`/pendencias?dias=${dias}`, empresaId),
    ),
  marcarPendencias: (corpo: CorpoDaMarcacao, empresaId?: string) =>
    pedir<{ readonly atualizados: number }>(
      comEmpresa("/pendencias/marcar", empresaId),
      "POST",
      corpo,
    ),

  definirLimite: (pct: number, empresaId?: string) =>
    pedir<{ readonly pct: number }>(comEmpresa("/limite", empresaId), "PUT", {
      pct,
    }),

  preferencias: (empresaId?: string) =>
    pedir<PreferenciasDoCalendarioApi | null>(
      comEmpresa("/preferencias", empresaId),
    ).then(preferenciasDoServidor),
  salvarPreferencias: (
    preferencias: PreferenciasDoCalendarioApi,
    empresaId?: string,
  ) =>
    pedir<PreferenciasDoCalendarioApi>(
      comEmpresa("/preferencias", empresaId),
      "PUT",
      {
        ...preferencias,
        camadas: camadasParaOServidor(preferencias.camadas),
      },
    ).then((p) => preferenciasDoServidor(p) ?? preferencias),
};

export type ClienteDoCalendario = typeof calendarioClient;
