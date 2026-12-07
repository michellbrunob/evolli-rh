/**
 * T234 (R-10 a R-14) — as regras do evento na tela, puras: o rascunho da
 * janela (novo, editado, duplicado), o fim que acompanha o início, as
 * validações e limites (os mesmos textos da API), os corpos enviados, o que
 * cada escolha da série pede ao servidor e as travas de "Toda a empresa".
 */
import {
  ErroDoCalendario,
  type CampoRecusadoDoCalendario,
  type CorpoDaDivisao,
  type CorpoDaEdicao,
  type CorpoDaOcorrencia,
  type CorpoDoEvento,
  type CorpoDoEventoNoMural,
  type EventoDoCalendarioApi,
  type MuralNoCalendarioApi,
  type PessoaDoSeletorApi,
  type PrioridadeDaTarefa,
  type RecorrenciaApi,
  type TipoDoEvento,
  type VisibilidadeDoEvento,
} from "../../api/calendarioClient";
import { normalizarBusca, somarDias } from "./regrasDoCalendario";
import {
  errosDaRepeticao,
  ehUltimaDataDaSerie,
  partesDaSerie,
  predefinicaoDe,
  recorrenciaDaPredefinicao,
  SEM_REPETICAO,
} from "./repeticaoDoCalendario";

export const LIMITES_DO_EVENTO = {
  titulo: 200,
  tituloNoMural: 80,
  local: 300,
  localNoMural: 120,
  anotacao: 2000,
  /** No Mural, a anotação vira o texto da publicação: o limite é o dele. */
  textoNoMural: 5000,
  participantes: 50,
  eventosFuturosNoMural: 20,
} as const;

/** Os textos são os da API (o que a tela diz é o que o servidor diria). */
export const MENSAGENS_DO_EVENTO = {
  tituloVazio: "Dê um título ao evento.",
  tituloLongo: "O título pode ter até 200 caracteres.",
  tituloLongoMural: "No Mural, o título pode ter até 80 caracteres.",
  data: "Informe uma data válida.",
  inicio: "Informe o horário de início.",
  fimDepoisDoInicio: "O fim precisa ser depois do início.",
  horarioObrigatorioMural: "Evento para toda a empresa precisa de horário.",
  local: "O local pode ter até 300 caracteres.",
  localMural: "No Mural, o local pode ter até 120 caracteres.",
  anotacao: "A anotação pode ter até 2.000 caracteres.",
  textoMural: "O texto pode ter até 5.000 caracteres.",
  participantesDemais: "Até 50 pessoas por evento.",
  muralSemRepeticao: "No Mural, o evento não se repete.",
  muralSemTarefa: "Tarefas não vão para o Mural.",
  muralDesligado: "O Mural do Portal não está disponível para esta empresa.",
} as const;

// ---------------------------------------------------------------- rascunho

export interface PessoaEscolhida {
  readonly tipo: "usuario" | "colaborador";
  readonly id: string;
  readonly nome: string;
}

export interface RascunhoDoEvento {
  readonly tipo: TipoDoEvento;
  readonly titulo: string;
  readonly data: string;
  readonly diaInteiro: boolean;
  /** `HH:MM`, ou vazio. */
  readonly inicio: string;
  readonly fim: string;
  readonly local: string;
  readonly anotacao: string;
  readonly visibilidade: VisibilidadeDoEvento;
  readonly prioridade: PrioridadeDaTarefa;
  readonly recorrencia: RecorrenciaApi;
  readonly participantes: readonly PessoaEscolhida[];
}

const INICIO_PADRAO = "09:00";
const dois = (n: number) => String(n).padStart(2, "0");

function minutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

function hora(min: number): string {
  return `${dois(Math.floor(min / 60))}:${dois(min % 60)}`;
}

/** Uma hora depois, sem passar de 23:59 (o evento fica no mesmo dia). */
export function horaMaisUma(inicio: string): string {
  return hora(Math.min(minutos(inicio) + 60, 23 * 60 + 59));
}

/** A próxima hora cheia depois de agora (no máximo 23:00). */
function proximaHoraCheia(agora: string): string {
  return hora(Math.min((Math.floor(minutos(agora) / 60) + 1) * 60, 23 * 60));
}

export function rascunhoNovo(
  tipo: TipoDoEvento,
  data: string,
  relogio: { readonly hoje: string; readonly agora: string },
): RascunhoDoEvento {
  const inicio =
    data === relogio.hoje ? proximaHoraCheia(relogio.agora) : INICIO_PADRAO;
  return {
    tipo,
    titulo: "",
    data,
    diaInteiro: tipo === "tarefa",
    inicio,
    fim: horaMaisUma(inicio),
    local: "",
    anotacao: "",
    visibilidade: "equipe",
    prioridade: "media",
    recorrencia: SEM_REPETICAO,
    participantes: [],
  };
}

export function rascunhoDoEvento(e: EventoDoCalendarioApi): RascunhoDoEvento {
  return {
    tipo: e.tipo,
    titulo: e.titulo,
    data: e.data,
    diaInteiro: e.inicio === null,
    inicio: e.inicio ?? "",
    fim: e.fim ?? "",
    local: e.local ?? "",
    anotacao: e.anotacao ?? "",
    visibilidade: e.visibilidade,
    prioridade: e.prioridade ?? "media",
    recorrencia: e.recorrencia,
    participantes: e.participantes.map((p) => ({
      tipo: p.tipo,
      id: p.id,
      nome: p.nome,
    })),
  };
}

const COPIA = " (cópia)";

/** R-13 — Duplicar: "(cópia)" no título (dentro do limite) e sem repetição. */
export function rascunhoDuplicado(e: EventoDoCalendarioApi): RascunhoDoEvento {
  const r = rascunhoDoEvento(e);
  const espaco = LIMITES_DO_EVENTO.titulo - [...COPIA].length;
  const titulo = [...r.titulo].slice(0, espaco).join("").trimEnd();
  return { ...r, titulo: `${titulo}${COPIA}`, recorrencia: SEM_REPETICAO };
}

/** R-10 — o fim acompanha o início, 1 h depois. */
export function comInicio(
  r: RascunhoDoEvento,
  inicio: string,
): RascunhoDoEvento {
  return { ...r, inicio, fim: inicio ? horaMaisUma(inicio) : r.fim };
}

export function comDiaInteiro(
  r: RascunhoDoEvento,
  diaInteiro: boolean,
): RascunhoDoEvento {
  if (diaInteiro || r.inicio) return { ...r, diaInteiro };
  return {
    ...r,
    diaInteiro,
    inicio: INICIO_PADRAO,
    fim: horaMaisUma(INICIO_PADRAO),
  };
}

/**
 * Tarefa: dia inteiro (sem horário), sem local, só colaboradores e fora do
 * Mural. De tarefa para os outros tipos, volta o horário.
 */
export function comTipo(
  r: RascunhoDoEvento,
  tipo: TipoDoEvento,
): RascunhoDoEvento {
  if (tipo === "tarefa") {
    return {
      ...r,
      tipo,
      diaInteiro: true,
      local: "",
      visibilidade: r.visibilidade === "empresa" ? "equipe" : r.visibilidade,
      participantes: r.participantes.filter((p) => p.tipo === "colaborador"),
    };
  }
  if (r.tipo === "tarefa") return comDiaInteiro({ ...r, tipo }, false);
  return { ...r, tipo };
}

/** A repetição predefinida acompanha a data ("toda semana na segunda"). */
export function comData(r: RascunhoDoEvento, data: string): RascunhoDoEvento {
  const pred = r.data ? predefinicaoDe(r.recorrencia, r.data) : "personalizada";
  if (!data || pred === "personalizada" || pred === "nenhuma") {
    return { ...r, data };
  }
  return { ...r, data, recorrencia: recorrenciaDaPredefinicao(pred, data) };
}

const chaveDoRascunho = (r: RascunhoDoEvento) =>
  JSON.stringify({
    ...r,
    participantes: r.participantes.map(chaveDaPessoa).sort(),
  });

export function rascunhoAlterado(
  antes: RascunhoDoEvento,
  depois: RascunhoDoEvento,
): boolean {
  return chaveDoRascunho(antes) !== chaveDoRascunho(depois);
}

// -------------------------------------------------------------- validações

export type CampoDoEvento =
  | "titulo"
  | "data"
  | "inicio"
  | "fim"
  | "local"
  | "anotacao"
  | "visibilidade"
  | "prioridade"
  | "participantes"
  | "recorrencia";

export type ErrosDoEvento = Partial<Record<CampoDoEvento, string>>;

const tamanho = (s: string) => [...s].length;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

export function validarRascunho(r: RascunhoDoEvento): ErrosDoEvento {
  const erros: ErrosDoEvento = {};
  const mural = r.visibilidade === "empresa";
  const tarefa = r.tipo === "tarefa";

  const titulo = r.titulo.trim();
  if (!titulo) erros.titulo = MENSAGENS_DO_EVENTO.tituloVazio;
  else if (mural && tamanho(titulo) > LIMITES_DO_EVENTO.tituloNoMural) {
    erros.titulo = MENSAGENS_DO_EVENTO.tituloLongoMural;
  } else if (tamanho(titulo) > LIMITES_DO_EVENTO.titulo) {
    erros.titulo = MENSAGENS_DO_EVENTO.tituloLongo;
  }

  if (!DIA.test(r.data)) erros.data = MENSAGENS_DO_EVENTO.data;

  if (!tarefa) {
    if (r.diaInteiro) {
      if (mural) erros.inicio = MENSAGENS_DO_EVENTO.horarioObrigatorioMural;
    } else if (!r.inicio) {
      erros.inicio = MENSAGENS_DO_EVENTO.inicio;
    } else if (r.fim && r.fim <= r.inicio) {
      erros.fim = MENSAGENS_DO_EVENTO.fimDepoisDoInicio;
    }
  }

  const local = r.local.trim();
  if (!tarefa) {
    if (mural && tamanho(local) > LIMITES_DO_EVENTO.localNoMural) {
      erros.local = MENSAGENS_DO_EVENTO.localMural;
    } else if (tamanho(local) > LIMITES_DO_EVENTO.local) {
      erros.local = MENSAGENS_DO_EVENTO.local;
    }
  }

  if (mural) {
    if (tamanho(r.anotacao.trim()) > LIMITES_DO_EVENTO.textoNoMural) {
      erros.anotacao = MENSAGENS_DO_EVENTO.textoMural;
    }
  } else if (tamanho(r.anotacao.trim()) > LIMITES_DO_EVENTO.anotacao) {
    erros.anotacao = MENSAGENS_DO_EVENTO.anotacao;
  }

  if (mural && tarefa) erros.visibilidade = MENSAGENS_DO_EVENTO.muralSemTarefa;

  if (!mural && r.participantes.length > LIMITES_DO_EVENTO.participantes) {
    erros.participantes = MENSAGENS_DO_EVENTO.participantesDemais;
  }

  if (mural && r.recorrencia.tipo !== "nenhuma") {
    erros.recorrencia = MENSAGENS_DO_EVENTO.muralSemRepeticao;
  } else {
    const [primeiro] = Object.values(errosDaRepeticao(r.recorrencia, r.data));
    if (primeiro) erros.recorrencia = primeiro;
  }
  return erros;
}

// ------------------------------------------------------------------ corpos

const ouNulo = (s: string) => {
  const t = s.trim();
  return t === "" ? null : t;
};

export function corpoDoEvento(r: RascunhoDoEvento): CorpoDoEvento {
  const tarefa = r.tipo === "tarefa";
  const semHorario = tarefa || r.diaInteiro;
  const pessoas = tarefa
    ? r.participantes.filter((p) => p.tipo === "colaborador")
    : r.participantes;
  return {
    tipo: r.tipo,
    titulo: r.titulo.trim(),
    data: r.data,
    inicio: semHorario ? null : r.inicio || null,
    fim: semHorario ? null : r.fim || null,
    local: tarefa ? null : ouNulo(r.local),
    anotacao: ouNulo(r.anotacao),
    visibilidade: r.visibilidade === "privado" ? "privado" : "equipe",
    prioridade: tarefa ? r.prioridade : null,
    recorrencia: r.recorrencia,
    participantes: {
      usuarioIds: pessoas.filter((p) => p.tipo === "usuario").map((p) => p.id),
      colaboradorIds: pessoas
        .filter((p) => p.tipo === "colaborador")
        .map((p) => p.id),
    },
  };
}

/** R-14 — "Toda a empresa": a publicação do Mural (D6). */
export function corpoDoMural(
  r: RascunhoDoEvento,
  arquivar?: {
    readonly id: string;
    readonly escopo?: "so_este" | "seguintes" | "todos";
    readonly data?: string;
  },
): CorpoDoEventoNoMural {
  return {
    titulo: r.titulo.trim(),
    data: r.data,
    inicio: r.inicio,
    fim: r.fim || null,
    local: ouNulo(r.local),
    texto: ouNulo(r.anotacao),
    ...(arquivar ? { arquivarEventoId: arquivar.id } : {}),
    ...(arquivar?.escopo ? { arquivarEscopo: arquivar.escopo } : {}),
    ...(arquivar?.data ? { arquivarData: arquivar.data } : {}),
  };
}

// ------------------------------------------------------------------- série

export type EscolhaDaSerie = "so_este" | "seguintes" | "todos";

export function ehSerie(e: EventoDoCalendarioApi): boolean {
  return e.origem === "evento" && e.recorrencia.tipo !== "nenhuma";
}

export function dataDaOcorrencia(e: EventoDoCalendarioApi): string {
  return e.dataOcorrencia ?? e.data;
}

const CAMPOS_DA_DATA = [
  "titulo",
  "data",
  "inicio",
  "fim",
  "local",
  "anotacao",
] as const;

type CamposDaData = NonNullable<CorpoDaOcorrencia["campos"]>;

/** "Só este": os campos da data que mudaram, no formato da API. */
export function camposDaData(
  antes: RascunhoDoEvento,
  depois: RascunhoDoEvento,
): CamposDaData {
  const a = corpoDoEvento(antes);
  const d = corpoDoEvento(depois);
  const campos: { -readonly [K in keyof CamposDaData]: CamposDaData[K] } = {};
  for (const c of CAMPOS_DA_DATA) {
    if (a[c] !== d[c]) (campos as Record<string, unknown>)[c] = d[c];
  }
  return campos;
}

const mesmaRecorrencia = (a: RecorrenciaApi, b: RecorrenciaApi) =>
  JSON.stringify({ ...a, dias: a.dias ? [...a.dias].sort() : null }) ===
  JSON.stringify({ ...b, dias: b.dias ? [...b.dias].sort() : null });

/** Mudou só o que pode valer para uma data (título, quando, local, anotação). */
function mudaSoADaData(antes: RascunhoDoEvento, depois: RascunhoDoEvento) {
  return (
    antes.tipo === depois.tipo &&
    antes.visibilidade === depois.visibilidade &&
    antes.prioridade === depois.prioridade &&
    mesmaRecorrencia(antes.recorrencia, depois.recorrencia) &&
    antes.participantes.map(chaveDaPessoa).sort().join() ===
      depois.participantes.map(chaveDaPessoa).sort().join()
  );
}

export interface OpcaoDaSerie {
  readonly valor: EscolhaDaSerie;
  readonly rotulo: string;
  readonly descricao: string;
  readonly disponivel: boolean;
  readonly motivo: string | null;
}

/**
 * R-12 — Só este / Este e os seguintes / Todos. Na edição, "Só este" só
 * vale quando a mudança cabe numa data; na exclusão (`null`), tudo vale.
 */
export function escolhasDaSerie(
  depois: RascunhoDoEvento | null,
  antes: RascunhoDoEvento | null,
): readonly OpcaoDaSerie[] {
  // T234 — para "Toda a empresa", a data vai ao Mural e sai da série.
  if (depois?.visibilidade === "empresa" && antes?.visibilidade !== "empresa") {
    return [
      {
        valor: "so_este",
        rotulo: "Só este",
        descricao:
          "Só esta data vai para o Mural; as outras seguem como estão.",
        disponivel: true,
        motivo: null,
      },
      {
        valor: "seguintes",
        rotulo: "Este e os seguintes",
        descricao: "A série termina na véspera e esta data vai para o Mural.",
        disponivel: true,
        motivo: null,
      },
      {
        valor: "todos",
        rotulo: "Todos",
        descricao: "A série sai do calendário e esta data vai para o Mural.",
        disponivel: true,
        motivo: null,
      },
    ];
  }
  const soEsteOk =
    depois === null || antes === null || mudaSoADaData(antes, depois);
  return [
    {
      valor: "so_este",
      rotulo: "Só este",
      descricao: "Só nesta data; as outras seguem como estão.",
      disponivel: soEsteOk,
      motivo: soEsteOk
        ? null
        : "Tipo, pessoas, quem vê, prioridade e repetição valem para a série toda.",
    },
    {
      valor: "seguintes",
      rotulo: "Este e os seguintes",
      descricao: "A série termina na véspera e uma nova começa nesta data.",
      disponivel: true,
      motivo: null,
    },
    {
      valor: "todos",
      rotulo: "Todos",
      descricao: "Todas as datas da série.",
      disponivel: true,
      motivo: null,
    },
  ];
}

/** O que a tela pede ao servidor, uma ação por vez. */
export type PedidoDoCalendario =
  | { readonly acao: "criar"; readonly corpo: CorpoDoEvento }
  | {
      readonly acao: "editar-serie";
      readonly id: string;
      readonly corpo: CorpoDaEdicao;
    }
  | {
      readonly acao: "ocorrencia";
      readonly id: string;
      readonly dataOcorrencia: string;
      readonly corpo: CorpoDaOcorrencia;
    }
  | {
      readonly acao: "dividir";
      readonly id: string;
      readonly corpo: CorpoDaDivisao;
    }
  | { readonly acao: "excluir"; readonly id: string }
  | { readonly acao: "publicar"; readonly corpo: CorpoDoEventoNoMural }
  | {
      readonly acao: "editar-mural";
      readonly publicacaoId: string;
      readonly corpo: CorpoDoEventoNoMural;
    }
  | { readonly acao: "excluir-do-mural"; readonly publicacaoId: string };

export function pedidoDeCriacao(r: RascunhoDoEvento): PedidoDoCalendario {
  return r.visibilidade === "empresa"
    ? { acao: "publicar", corpo: corpoDoMural(r) }
    : { acao: "criar", corpo: corpoDoEvento(r) };
}

function diasEntre(de: string, ate: string): number {
  return Math.round(
    (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 864e5,
  );
}

export function pedidoDeEdicao(
  e: EventoDoCalendarioApi,
  antes: RascunhoDoEvento,
  depois: RascunhoDoEvento,
  escolha: EscolhaDaSerie | null,
): PedidoDoCalendario {
  if (e.origem === "mural" && e.publicacaoId) {
    return {
      acao: "editar-mural",
      publicacaoId: e.publicacaoId,
      corpo: corpoDoMural(depois),
    };
  }
  if (depois.visibilidade === "empresa") {
    if (!ehSerie(e) || escolha === null) {
      return { acao: "publicar", corpo: corpoDoMural(depois, { id: e.id }) };
    }
    // T234 — da série: Só este cancela a data; os seguintes encurtam a
    // série (na primeira data são todos; na última, só ela); Todos arquiva.
    const data = dataDaOcorrencia(e);
    const escopo =
      escolha === "seguintes"
        ? data === e.dataSerie
          ? "todos"
          : ehUltimaDataDaSerie(e.dataSerie, e.recorrencia, data)
            ? "so_este"
            : "seguintes"
        : escolha;
    return {
      acao: "publicar",
      corpo: corpoDoMural(depois, {
        id: e.id,
        escopo,
        ...(escopo === "todos" ? {} : { data }),
      }),
    };
  }
  const corpo = corpoDoEvento(depois);
  if (!ehSerie(e) || escolha === null) {
    return { acao: "editar-serie", id: e.id, corpo };
  }
  const desde = dataDaOcorrencia(e);
  // Na última data, "os seguintes" divide mesmo assim: a nova série tem uma
  // data só e guarda tudo o que mudou (tipo, quem vê, pessoas, repetição),
  // o que a ocorrência sozinha não guardaria.
  if (escolha === "so_este") {
    return {
      acao: "ocorrencia",
      id: e.id,
      dataOcorrencia: desde,
      corpo: { campos: camposDaData(antes, depois) },
    };
  }
  const partes =
    escolha === "seguintes"
      ? partesDaSerie(e.dataSerie, e.recorrencia, desde)
      : null;
  if (partes !== null) {
    return {
      acao: "dividir",
      id: e.id,
      corpo: {
        desde,
        nova: {
          ...corpo,
          recorrencia: mesmaRecorrencia(antes.recorrencia, depois.recorrencia)
            ? partes.seguinte
            : depois.recorrencia,
        },
      },
    };
  }
  // Todos (ou "os seguintes" desde a primeira data): a série inteira, com o
  // início dela movido o mesmo tanto que a data desta ocorrência.
  return {
    acao: "editar-serie",
    id: e.id,
    corpo: {
      ...corpo,
      data: somarDias(e.dataSerie, diasEntre(antes.data, depois.data)),
    },
  };
}

export function pedidoDeExclusao(
  e: EventoDoCalendarioApi,
  escolha: EscolhaDaSerie | null,
): PedidoDoCalendario {
  if (e.origem === "mural" && e.publicacaoId) {
    return { acao: "excluir-do-mural", publicacaoId: e.publicacaoId };
  }
  if (!ehSerie(e) || escolha === null || escolha === "todos") {
    return { acao: "excluir", id: e.id };
  }
  const desde = dataDaOcorrencia(e);
  // Na última data de uma série que termina, "os seguintes" é só ela.
  if (
    escolha === "so_este" ||
    ehUltimaDataDaSerie(e.dataSerie, e.recorrencia, desde)
  ) {
    return {
      acao: "ocorrencia",
      id: e.id,
      dataOcorrencia: desde,
      corpo: { cancelada: true },
    };
  }
  const partes = partesDaSerie(e.dataSerie, e.recorrencia, desde);
  if (partes === null) return { acao: "excluir", id: e.id };
  return {
    acao: "editar-serie",
    id: e.id,
    corpo: { recorrencia: partes.anterior },
  };
}

/** R-12 — concluir tarefa que se repete vale só para a data. */
export function pedidoDeConclusao(
  e: EventoDoCalendarioApi,
  concluida: boolean,
): PedidoDoCalendario {
  if (ehSerie(e)) {
    return {
      acao: "ocorrencia",
      id: e.id,
      dataOcorrencia: dataDaOcorrencia(e),
      corpo: { concluida },
    };
  }
  return { acao: "editar-serie", id: e.id, corpo: { concluida } };
}

// --------------------------------------------------------------- Mural

export function opcaoDoMural(
  tipo: TipoDoEvento,
  mural: MuralNoCalendarioApi,
): { readonly disponivel: boolean; readonly motivo: string | null } {
  if (!mural.ligado) {
    return { disponivel: false, motivo: MENSAGENS_DO_EVENTO.muralDesligado };
  }
  if (tipo === "tarefa") {
    return { disponivel: false, motivo: MENSAGENS_DO_EVENTO.muralSemTarefa };
  }
  return { disponivel: true, motivo: null };
}

/** R-14 — 20 eventos futuros no Mural: a publicação nova não cabe. */
export function muralNoLimite(
  mural: MuralNoCalendarioApi,
  publicacaoAtual: string | null,
): boolean {
  return (
    publicacaoAtual === null &&
    mural.eventosFuturos >= LIMITES_DO_EVENTO.eventosFuturosNoMural
  );
}

export function presencasDoEvento(p: {
  readonly vou: number;
  readonly talvez: number;
  readonly naoVou: number;
}) {
  const total = p.vou + p.talvez + p.naoVou;
  const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 100));
  return {
    total,
    partes: [
      { tipo: "vou", rotulo: "Vou", quantidade: p.vou, pct: pct(p.vou) },
      {
        tipo: "talvez",
        rotulo: "Talvez",
        quantidade: p.talvez,
        pct: pct(p.talvez),
      },
      {
        tipo: "naoVou",
        rotulo: "Não vou",
        quantidade: p.naoVou,
        pct: pct(p.naoVou),
      },
    ] as const,
  };
}

// ------------------------------------------------- permissões e textos

/** R-13 — só o autor muda eventos próprios; os do Mural, quem edita. */
export function podeMudarEvento(
  e: EventoDoCalendarioApi,
  podeEditar: boolean,
): boolean {
  return podeEditar && (e.origem === "mural" || e.ehMeu);
}

export function motivoDeSoLeitura(
  e: EventoDoCalendarioApi,
  podeEditar: boolean,
): string | null {
  if (!podeEditar) {
    return "Só leitura: você consulta o calendário, mas não muda eventos.";
  }
  if (e.origem !== "mural" && !e.ehMeu) {
    return "Só quem criou este evento pode mudá-lo.";
  }
  return null;
}

export function textoDaExclusao(e: EventoDoCalendarioApi): string {
  switch (e.visibilidade) {
    case "privado":
      return "Só você vê este evento. Ele sai do seu calendário.";
    case "equipe":
      return "A equipe de RH deixa de ver este evento no calendário.";
    case "empresa":
      return "O evento sai do Mural do Portal e as respostas de presença deixam de aparecer.";
  }
}

/** Local ou link: começa com `http://` ou `https://` (mesma regra da API). */
export function ehLink(local: string | null): boolean {
  return local !== null && /^https?:\/\/\S+$/i.test(local);
}

// ------------------------------------------------------- pessoas e recusas

export function chaveDaPessoa(p: {
  readonly tipo: string;
  readonly id: string;
}) {
  return `${p.tipo}:${p.id}`;
}

/** R-10 — busca sem acento, por nome ou detalhe, sem os já escolhidos. */
export function filtrarPessoas(
  pessoas: readonly PessoaDoSeletorApi[],
  termo: string,
  opcoes: {
    readonly soColaboradores?: boolean;
    readonly escolhidos?: readonly string[];
  },
): PessoaDoSeletorApi[] {
  const busca = normalizarBusca(termo);
  const fora = new Set(opcoes.escolhidos ?? []);
  return pessoas.filter(
    (p) =>
      !fora.has(chaveDaPessoa(p)) &&
      (!opcoes.soColaboradores || p.tipo === "colaborador") &&
      (busca === "" ||
        normalizarBusca(p.nome).includes(busca) ||
        normalizarBusca(p.detalhe ?? "").includes(busca)),
  );
}

const CAMPO_DO_SERVIDOR: Readonly<Record<string, CampoDoEvento>> = {
  titulo: "titulo",
  data: "data",
  desde: "data",
  inicio: "inicio",
  fim: "fim",
  local: "local",
  anotacao: "anotacao",
  texto: "anotacao",
  visibilidade: "visibilidade",
  prioridade: "prioridade",
  participantes: "participantes",
  recorrencia: "recorrencia",
};

/** Os campos recusados pelo servidor, nos campos da janela. */
export function errosDoServidor(
  campos: readonly CampoRecusadoDoCalendario[],
): ErrosDoEvento {
  const erros: ErrosDoEvento = {};
  for (const { campo, mensagem } of campos) {
    const partes = campo.split(".");
    const nome =
      partes[0] === "campos" || partes[0] === "nova" ? partes[1] : partes[0];
    const alvo = nome ? CAMPO_DO_SERVIDOR[nome] : undefined;
    if (alvo && !erros[alvo]) erros[alvo] = mensagem;
  }
  return erros;
}

export function mensagemDoErro(erro: unknown, padrao: string): string {
  return erro instanceof ErroDoCalendario && erro.mensagem
    ? erro.mensagem
    : padrao;
}
