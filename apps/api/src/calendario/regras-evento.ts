import { linha, textoLongo } from "../portal/mural/regras-mural";
import { ehDiaValido, type Dia } from "./regras-datas";
import {
  LIMITES_DA_REPETICAO,
  TIPOS_DE_REPETICAO,
  type CamposDaOcorrencia,
  type Recorrencia,
  type TipoDeRepeticao,
} from "./regras-repeticao";

/**
 * T234 — validação do evento do calendário (R-10, R-11, R-14), pura. Devolve
 * o valor normalizado ou a lista de campos recusados, cada um com uma
 * mensagem própria em português (texto fixo: nunca reflete o valor enviado).
 */

export const LIMITES_DO_CALENDARIO = {
  titulo: 200,
  local: 300,
  anotacao: 2000,
  participantes: 50,
  tituloNoMural: 80,
  localNoMural: 120,
  textoNoMural: 5000,
  eventosFuturosNoMural: 20,
  janelaEmDias: 62,
} as const;

export type TipoDeEvento = "reuniao" | "evento" | "tarefa";
export type Visibilidade = "privado" | "equipe";
export type Prioridade = "baixa" | "media" | "alta";

export const TIPOS_DE_EVENTO: readonly TipoDeEvento[] = [
  "reuniao",
  "evento",
  "tarefa",
];

export interface ErroDoEvento {
  readonly campo: string;
  readonly mensagem: string;
}

export type Conferido<T> =
  | { readonly ok: true; readonly valor: T }
  | { readonly ok: false; readonly erros: readonly ErroDoEvento[] };

export interface EventoConferido {
  tipo: TipoDeEvento;
  titulo: string;
  data: Dia;
  inicio: string | null;
  fim: string | null;
  local: string | null;
  anotacao: string | null;
  visibilidade: Visibilidade;
  prioridade: Prioridade | null;
  recorrencia: Recorrencia;
  participantes: { usuarioIds: string[]; colaboradorIds: string[] };
}

export interface EventoDoMuralConferido {
  titulo: string;
  data: Dia;
  inicio: string;
  fim: string | null;
  local: string | null;
  texto: string | null;
  online: boolean;
}

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const MENSAGENS = {
  tipo: "Escolha reunião, evento ou tarefa.",
  tituloVazio: "Dê um título ao evento.",
  tituloLongo: "O título pode ter até 200 caracteres.",
  tituloLongoMural: "No Mural, o título pode ter até 80 caracteres.",
  data: "Informe uma data válida.",
  hora: "Informe a hora no formato HH:MM.",
  inicioAntesDoFim: "Informe o início antes do fim.",
  fimDepoisDoInicio: "O fim precisa ser depois do início.",
  horarioObrigatorioMural: "Evento para toda a empresa precisa de horário.",
  local: "O local pode ter até 300 caracteres.",
  localMural: "No Mural, o local pode ter até 120 caracteres.",
  anotacao: "A anotação pode ter até 2.000 caracteres.",
  textoMural: "O texto pode ter até 5.000 caracteres.",
  visibilidade: "Escolha quem vê: só você ou a equipe de RH.",
  prioridade: "A prioridade é baixa, média ou alta.",
  tarefaSemHorario: "Tarefa não tem horário.",
  tarefaSemLocal: "Tarefa não tem local.",
  tarefaSoColaboradores:
    "Na tarefa, só colaboradores entram como pessoas relacionadas.",
  participantesDemais: "Até 50 pessoas por evento.",
  participanteInvalido: "Escolha as pessoas da lista.",
  repeticaoTipo: "Escolha uma repetição da lista.",
  repeticaoIntervalo: "O intervalo da repetição vai de 1 a 12.",
  repeticaoDias: "Escolha ao menos um dia da semana.",
  repeticaoAte: "A data final da repetição não pode ser antes do início.",
  repeticaoVezes: "A repetição pode ter de 1 a 500 vezes.",
  repeticaoDoisFins: "Escolha só um fim: uma data ou um número de vezes.",
} as const;

const tamanho = (s: string) => [...s].length;

function texto(valor: unknown): string | null {
  const v = linha(valor);
  return v === "" ? null : v;
}

function horaOuNulo(
  valor: unknown,
  campo: string,
  erros: ErroDoEvento[],
): string | null {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string" || !HORA.test(valor)) {
    erros.push({ campo, mensagem: MENSAGENS.hora });
    return null;
  }
  return valor;
}

/** Local ou link: começa com `http://` ou `https://`. */
export interface ParticipantesDoEvento {
  usuarioIds: string[];
  colaboradorIds: string[];
}

/**
 * T234 — na edição, só as pessoas que entram agora são conferidas contra a
 * lista do seletor; quem já estava (mesmo desligado ou sem acesso) continua.
 */
export function participantesNovos(
  atuais: ParticipantesDoEvento,
  pedidos: ParticipantesDoEvento,
): ParticipantesDoEvento {
  const contas = new Set(atuais.usuarioIds);
  const pessoas = new Set(atuais.colaboradorIds);
  return {
    usuarioIds: pedidos.usuarioIds.filter((id) => !contas.has(id)),
    colaboradorIds: pedidos.colaboradorIds.filter((id) => !pessoas.has(id)),
  };
}

export function ehLink(local: string | null): boolean {
  return local !== null && /^https?:\/\/\S+$/i.test(local);
}

function idsUnicos(valor: unknown): string[] | null {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) return null;
  const ids: string[] = [];
  for (const v of valor) {
    if (typeof v !== "string" || !UUID.test(v)) return null;
    const id = v.toLowerCase();
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

function conferirRecorrencia(
  valor: unknown,
  data: Dia | null,
  erros: ErroDoEvento[],
): Recorrencia {
  const r = (valor ?? {}) as Record<string, unknown>;
  const tipo = (r.tipo ?? "nenhuma") as TipoDeRepeticao;
  if (!TIPOS_DE_REPETICAO.includes(tipo)) {
    erros.push({
      campo: "recorrencia.tipo",
      mensagem: MENSAGENS.repeticaoTipo,
    });
    return {
      tipo: "nenhuma",
      intervalo: 1,
      dias: null,
      ate: null,
      vezes: null,
    };
  }
  if (tipo === "nenhuma") {
    return { tipo, intervalo: 1, dias: null, ate: null, vezes: null };
  }
  const intervalo = r.intervalo ?? 1;
  const intervaloOk =
    Number.isInteger(intervalo) &&
    (intervalo as number) >= 1 &&
    (intervalo as number) <= LIMITES_DA_REPETICAO.intervaloMaximo;
  if (!intervaloOk) {
    erros.push({
      campo: "recorrencia.intervalo",
      mensagem: MENSAGENS.repeticaoIntervalo,
    });
  }
  let dias: number[] | null = null;
  if (tipo === "semanal") {
    const lista = r.dias;
    const valido =
      Array.isArray(lista) &&
      lista.length > 0 &&
      lista.every((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (!valido) {
      erros.push({
        campo: "recorrencia.dias",
        mensagem: MENSAGENS.repeticaoDias,
      });
    } else {
      dias = [...new Set(lista as number[])].sort((a, b) => a - b);
    }
  }
  const temAte = r.ate !== undefined && r.ate !== null && r.ate !== "";
  const temVezes = r.vezes !== undefined && r.vezes !== null;
  let ate: Dia | null = null;
  let vezes: number | null = null;
  if (temAte && temVezes) {
    erros.push({ campo: "recorrencia", mensagem: MENSAGENS.repeticaoDoisFins });
  } else if (temAte) {
    // T234 — a data final pode ser o próprio início: a série de uma data só
    // (o que sobra ao excluir "este e os seguintes" a partir da 2ª data).
    if (!ehDiaValido(r.ate) || (data !== null && (r.ate as string) < data)) {
      erros.push({
        campo: "recorrencia.ate",
        mensagem: MENSAGENS.repeticaoAte,
      });
    } else {
      ate = r.ate as string;
    }
  } else if (temVezes) {
    const ok =
      Number.isInteger(r.vezes) &&
      (r.vezes as number) >= 1 &&
      (r.vezes as number) <= LIMITES_DA_REPETICAO.maxVezes;
    if (!ok) {
      erros.push({
        campo: "recorrencia.vezes",
        mensagem: MENSAGENS.repeticaoVezes,
      });
    } else {
      vezes = r.vezes as number;
    }
  }
  return {
    tipo,
    intervalo: intervaloOk ? (intervalo as number) : 1,
    dias,
    ate,
    vezes,
  };
}

/** Início e fim do mesmo dia: fim só com início, e depois dele. */
function conferirHorario(
  inicio: string | null,
  fim: string | null,
  erros: ErroDoEvento[],
): void {
  if (fim !== null && inicio === null) {
    erros.push({ campo: "inicio", mensagem: MENSAGENS.inicioAntesDoFim });
  } else if (fim !== null && inicio !== null && fim <= inicio) {
    erros.push({ campo: "fim", mensagem: MENSAGENS.fimDepoisDoInicio });
  }
}

/** R-10/R-11 — o evento inteiro (criação, ou a série depois de mesclada). */
export function conferirEvento(corpo: unknown): Conferido<EventoConferido> {
  const c = (corpo ?? {}) as Record<string, unknown>;
  const erros: ErroDoEvento[] = [];

  const tipo = c.tipo as TipoDeEvento;
  if (!TIPOS_DE_EVENTO.includes(tipo)) {
    erros.push({ campo: "tipo", mensagem: MENSAGENS.tipo });
  }
  const tarefa = tipo === "tarefa";

  const titulo = linha(c.titulo);
  if (!titulo) erros.push({ campo: "titulo", mensagem: MENSAGENS.tituloVazio });
  else if (tamanho(titulo) > LIMITES_DO_CALENDARIO.titulo) {
    erros.push({ campo: "titulo", mensagem: MENSAGENS.tituloLongo });
  }

  const data = ehDiaValido(c.data) ? c.data : null;
  if (data === null) erros.push({ campo: "data", mensagem: MENSAGENS.data });

  const errosDeHora: ErroDoEvento[] = [];
  const inicio = horaOuNulo(c.inicio, "inicio", errosDeHora);
  const fim = horaOuNulo(c.fim, "fim", errosDeHora);
  if (tarefa && (inicio !== null || fim !== null)) {
    erros.push({
      campo: inicio !== null ? "inicio" : "fim",
      mensagem: MENSAGENS.tarefaSemHorario,
    });
  } else if (errosDeHora.length > 0) {
    erros.push(...errosDeHora);
  } else {
    conferirHorario(inicio, fim, erros);
  }

  const local = texto(c.local);
  if (tarefa && local !== null) {
    erros.push({ campo: "local", mensagem: MENSAGENS.tarefaSemLocal });
  } else if (local !== null && tamanho(local) > LIMITES_DO_CALENDARIO.local) {
    erros.push({ campo: "local", mensagem: MENSAGENS.local });
  }

  const anotacao = textoLongo(c.anotacao) || null;
  if (anotacao !== null && tamanho(anotacao) > LIMITES_DO_CALENDARIO.anotacao) {
    erros.push({ campo: "anotacao", mensagem: MENSAGENS.anotacao });
  }

  const visibilidade = c.visibilidade as Visibilidade;
  if (visibilidade !== "privado" && visibilidade !== "equipe") {
    erros.push({ campo: "visibilidade", mensagem: MENSAGENS.visibilidade });
  }

  let prioridade: Prioridade | null = null;
  if (tarefa && c.prioridade !== undefined && c.prioridade !== null) {
    if (
      c.prioridade !== "baixa" &&
      c.prioridade !== "media" &&
      c.prioridade !== "alta"
    ) {
      erros.push({ campo: "prioridade", mensagem: MENSAGENS.prioridade });
    } else {
      prioridade = c.prioridade;
    }
  }

  const recorrencia = conferirRecorrencia(c.recorrencia, data, erros);

  const p = (c.participantes ?? {}) as Record<string, unknown>;
  const usuarioIds = idsUnicos(p.usuarioIds);
  const colaboradorIds = idsUnicos(p.colaboradorIds);
  if (usuarioIds === null || colaboradorIds === null) {
    erros.push({
      campo: "participantes",
      mensagem: MENSAGENS.participanteInvalido,
    });
  } else if (tarefa && usuarioIds.length > 0) {
    erros.push({
      campo: "participantes",
      mensagem: MENSAGENS.tarefaSoColaboradores,
    });
  } else if (
    usuarioIds.length + colaboradorIds.length >
    LIMITES_DO_CALENDARIO.participantes
  ) {
    erros.push({
      campo: "participantes",
      mensagem: MENSAGENS.participantesDemais,
    });
  }

  if (erros.length > 0) return { ok: false, erros };
  return {
    ok: true,
    valor: {
      tipo,
      titulo,
      data: data!,
      inicio,
      fim,
      local,
      anotacao,
      visibilidade,
      prioridade,
      recorrencia,
      participantes: {
        usuarioIds: usuarioIds!,
        colaboradorIds: colaboradorIds!,
      },
    },
  };
}

/**
 * R-10 — os campos de uma data só da série ("Só este"). Parcial: só confere
 * o que veio; o horário, quando vierem os dois. Tarefa não tem horário nem
 * local.
 */
export function conferirCamposDaOcorrencia(
  campos: unknown,
  tipo: TipoDeEvento,
): Conferido<CamposDaOcorrencia> {
  const c = (campos ?? {}) as Record<string, unknown>;
  const erros: ErroDoEvento[] = [];
  const valor: {
    -readonly [K in keyof CamposDaOcorrencia]: CamposDaOcorrencia[K];
  } = {};
  if ("titulo" in c) {
    const titulo = linha(c.titulo);
    if (!titulo)
      erros.push({ campo: "titulo", mensagem: MENSAGENS.tituloVazio });
    else if (tamanho(titulo) > LIMITES_DO_CALENDARIO.titulo) {
      erros.push({ campo: "titulo", mensagem: MENSAGENS.tituloLongo });
    } else valor.titulo = titulo;
  }
  if ("data" in c) {
    if (!ehDiaValido(c.data))
      erros.push({ campo: "data", mensagem: MENSAGENS.data });
    else valor.data = c.data;
  }
  for (const campo of ["inicio", "fim"] as const) {
    if (!(campo in c)) continue;
    const errosDeHora: ErroDoEvento[] = [];
    const hora = horaOuNulo(c[campo], campo, errosDeHora);
    if (tipo === "tarefa" && hora !== null) {
      erros.push({ campo, mensagem: MENSAGENS.tarefaSemHorario });
    } else if (errosDeHora.length > 0) erros.push(...errosDeHora);
    else valor[campo] = hora;
  }
  if (
    valor.inicio !== undefined &&
    valor.fim !== undefined &&
    !erros.some((e) => e.campo === "inicio" || e.campo === "fim")
  ) {
    conferirHorario(valor.inicio, valor.fim, erros);
  }
  if ("local" in c) {
    const local = texto(c.local);
    if (tipo === "tarefa" && local !== null) {
      erros.push({ campo: "local", mensagem: MENSAGENS.tarefaSemLocal });
    } else if (local !== null && tamanho(local) > LIMITES_DO_CALENDARIO.local) {
      erros.push({ campo: "local", mensagem: MENSAGENS.local });
    } else valor.local = local;
  }
  if ("anotacao" in c) {
    const anotacao = textoLongo(c.anotacao) || null;
    if (
      anotacao !== null &&
      tamanho(anotacao) > LIMITES_DO_CALENDARIO.anotacao
    ) {
      erros.push({ campo: "anotacao", mensagem: MENSAGENS.anotacao });
    } else valor.anotacao = anotacao;
  }
  return erros.length > 0 ? { ok: false, erros } : { ok: true, valor };
}

/**
 * R-14/D6 — "Toda a empresa" (publicação no Mural): exige horário, não se
 * repete (o corpo nem tem repetição), título até 80 e local até 120. O
 * evento é "online" quando o local é um link.
 */
export function conferirEventoDoMural(
  corpo: unknown,
): Conferido<EventoDoMuralConferido> {
  const c = (corpo ?? {}) as Record<string, unknown>;
  const erros: ErroDoEvento[] = [];
  const titulo = linha(c.titulo);
  if (!titulo) erros.push({ campo: "titulo", mensagem: MENSAGENS.tituloVazio });
  else if (tamanho(titulo) > LIMITES_DO_CALENDARIO.tituloNoMural) {
    erros.push({ campo: "titulo", mensagem: MENSAGENS.tituloLongoMural });
  }
  const data = ehDiaValido(c.data) ? c.data : null;
  if (data === null) erros.push({ campo: "data", mensagem: MENSAGENS.data });
  const errosDeHora: ErroDoEvento[] = [];
  const inicio = horaOuNulo(c.inicio, "inicio", errosDeHora);
  const fim = horaOuNulo(c.fim, "fim", errosDeHora);
  if (errosDeHora.length > 0) erros.push(...errosDeHora);
  else if (inicio === null) {
    erros.push({
      campo: "inicio",
      mensagem: MENSAGENS.horarioObrigatorioMural,
    });
  } else conferirHorario(inicio, fim, erros);
  const local = texto(c.local);
  if (local !== null && tamanho(local) > LIMITES_DO_CALENDARIO.localNoMural) {
    erros.push({ campo: "local", mensagem: MENSAGENS.localMural });
  }
  const corpoDoTexto = textoLongo(c.texto) || null;
  if (
    corpoDoTexto !== null &&
    tamanho(corpoDoTexto) > LIMITES_DO_CALENDARIO.textoNoMural
  ) {
    erros.push({ campo: "texto", mensagem: MENSAGENS.textoMural });
  }
  if (erros.length > 0) return { ok: false, erros };
  return {
    ok: true,
    valor: {
      titulo,
      data: data!,
      inicio: inicio!,
      fim,
      local,
      texto: corpoDoTexto,
      online: ehLink(local),
    },
  };
}
