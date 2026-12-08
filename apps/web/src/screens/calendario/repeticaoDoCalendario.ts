/**
 * T234 (R-11, R-12) — a repetição do evento na tela, pura.
 *
 * A expansão das datas é a MESMA regra da API (`regras-repeticao.ts`), para o
 * resumo da janela dizer exatamente o que o servidor vai gravar:
 * - `diaria`: a cada `intervalo` dias;
 * - `semanal`: nos `dias` da semana (0 = domingo; vazio = o dia do início), a
 *   cada `intervalo` semanas contadas da semana do início (domingo a sábado);
 * - `mensal`: no dia do início, a cada `intervalo` meses; o dia que não existe
 *   no mês (31, 30, 29) vira o último dia dele;
 * - `anual`: na data do início, a cada `intervalo` anos; 29/02 vira 28/02 nos
 *   anos não bissextos.
 * Fim: `ate` (inclusive) ou `vezes` (1 a 500). Sem fim, a série vai até 2
 * anos depois do início (exclusive). Nunca passa de 800 datas.
 */
import type {
  RecorrenciaApi,
  TipoDaRecorrencia,
} from "../../api/calendarioClient";
import { diaPorExtensoComSemana, formatarDiaCivil } from "../../format/data";
import { plural } from "../../format/plural";
import { diaDaSemana, somarDias } from "./regrasDoCalendario";

export const LIMITES_DA_REPETICAO = {
  maxOcorrencias: 800,
  maxVezes: 500,
  intervaloMaximo: 12,
  mesesSemFim: 24,
} as const;

/** Quantas datas o resumo lista; acima disso, "N vezes, a última em …". */
export const DATAS_NO_RESUMO = 6;

export const SEM_REPETICAO: RecorrenciaApi = {
  tipo: "nenhuma",
  intervalo: 1,
  dias: null,
  ate: null,
  vezes: null,
};

/** As mensagens são as da API (mesmo texto na tela e na recusa). */
export const MENSAGENS_DA_REPETICAO = {
  intervalo: "O intervalo da repetição vai de 1 a 12.",
  dias: "Escolha ao menos um dia da semana.",
  ate: "A data final da repetição não pode ser antes do início.",
  vezes: "A repetição pode ter de 1 a 500 vezes.",
} as const;

const DIAS_UTEIS = [1, 2, 3, 4, 5] as const;

export const NOME_DO_DIA_DA_SEMANA = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
] as const;

// ------------------------------------------------------------------ datas

/** Soma meses a um dia; o dia que não existe no mês vira o último dele. */
export function somarMesesAoDia(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  const alvo = new Date(Date.UTC(a, m - 1 + n, 1));
  const ultimo = new Date(
    Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0),
  ).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

function* candidatas(inicio: string, rec: RecorrenciaApi): Generator<string> {
  const passo = Math.max(1, rec.intervalo);
  switch (rec.tipo) {
    case "nenhuma":
      yield inicio;
      return;
    case "diaria":
      for (let k = 0; ; k++) yield somarDias(inicio, k * passo);
    case "semanal": {
      const dias = [
        ...new Set(
          rec.dias && rec.dias.length > 0 ? rec.dias : [diaDaSemana(inicio)],
        ),
      ].sort((a, b) => a - b);
      const domingo = somarDias(inicio, -diaDaSemana(inicio));
      for (let semana = 0; ; semana += passo) {
        const base = somarDias(domingo, semana * 7);
        for (const d of dias) {
          const dia = somarDias(base, d);
          if (dia >= inicio) yield dia;
        }
      }
    }
    case "mensal":
      for (let k = 0; ; k++) yield somarMesesAoDia(inicio, k * passo);
    case "anual":
      for (let k = 0; ; k++) yield somarMesesAoDia(inicio, 12 * k * passo);
  }
}

/** Sem data final e sem número de vezes. */
export function semFim(rec: RecorrenciaApi): boolean {
  return rec.tipo !== "nenhuma" && rec.ate === null && rec.vezes === null;
}

/** Todas as datas da série, em ordem (no máximo 800). */
export function datasDaSerie(inicio: string, rec: RecorrenciaApi): string[] {
  if (rec.tipo === "nenhuma") return [inicio];
  const limite =
    rec.ate ??
    (rec.vezes === null
      ? somarDias(somarMesesAoDia(inicio, LIMITES_DA_REPETICAO.mesesSemFim), -1)
      : null);
  const maximo = Math.min(
    LIMITES_DA_REPETICAO.maxOcorrencias,
    rec.vezes ?? LIMITES_DA_REPETICAO.maxOcorrencias,
  );
  const datas: string[] = [];
  for (const dia of candidatas(inicio, rec)) {
    if (limite !== null && dia > limite) break;
    datas.push(dia);
    if (datas.length >= maximo) break;
  }
  return datas;
}

/**
 * R-12 "Este e os seguintes": a série original termina na véspera de `desde`
 * e nasce outra a partir dele (mesma regra da API). `null` quando não há o
 * que dividir: sem repetição, data fora da série ou a primeira data (aí é a
 * série toda).
 */
export function partesDaSerie(
  inicio: string,
  rec: RecorrenciaApi,
  desde: string,
): { anterior: RecorrenciaApi; seguinte: RecorrenciaApi } | null {
  if (rec.tipo === "nenhuma") return null;
  const posicao = datasDaSerie(inicio, rec).indexOf(desde);
  if (posicao <= 0) return null;
  if (rec.vezes !== null) {
    return {
      anterior: { ...rec, ate: null, vezes: posicao },
      seguinte: { ...rec, ate: null, vezes: rec.vezes - posicao },
    };
  }
  return {
    anterior: { ...rec, ate: somarDias(desde, -1), vezes: null },
    seguinte: { ...rec, ate: rec.ate, vezes: null },
  };
}

/**
 * T234 — a data é a última de uma série que termina (data final ou vezes):
 * ali, "este e os seguintes" vale como "Só este".
 */
export function ehUltimaDataDaSerie(
  inicio: string,
  rec: RecorrenciaApi,
  dia: string,
): boolean {
  if (rec.tipo === "nenhuma" || (rec.ate === null && rec.vezes === null)) {
    return false;
  }
  const datas = datasDaSerie(inicio, rec);
  return datas.length > 0 && datas[datas.length - 1] === dia;
}

// ---------------------------------------------------------- predefinições

export type PredefinicaoDaRepeticao =
  | "nenhuma"
  | "dia_util"
  | "semanal"
  | "quinzenal"
  | "mensal"
  | "anual"
  | "personalizada";

/** "na segunda", "no sábado". */
function noDia(dia: number): string {
  return `${dia === 0 || dia === 6 ? "no" : "na"} ${NOME_DO_DIA_DA_SEMANA[dia]}`;
}

/** "7 de dezembro" (sem o dia da semana). */
function diaEMesPorExtenso(dia: string): string {
  const extenso = diaPorExtensoComSemana(dia);
  const virgula = extenso.indexOf(", ");
  return virgula < 0 ? extenso : extenso.slice(virgula + 2);
}

function numeroDoDiaNoMes(dia: string): number {
  return Number(dia.slice(8, 10));
}

export function opcoesDeRepeticao(
  data: string,
): readonly { valor: PredefinicaoDaRepeticao; rotulo: string }[] {
  const dia = diaDaSemana(data);
  return [
    { valor: "nenhuma", rotulo: "Não se repete" },
    { valor: "dia_util", rotulo: "Todo dia útil (segunda a sexta)" },
    { valor: "semanal", rotulo: `Toda semana ${noDia(dia)}` },
    { valor: "quinzenal", rotulo: `A cada 15 dias, ${noDia(dia)}` },
    { valor: "mensal", rotulo: `Todo mês no dia ${numeroDoDiaNoMes(data)}` },
    { valor: "anual", rotulo: `Todo ano em ${diaEMesPorExtenso(data)}` },
    { valor: "personalizada", rotulo: "Personalizar…" },
  ];
}

/** A regra que cada predefinição grava ("a cada 15 dias" = semanal a cada 2). */
export function recorrenciaDaPredefinicao(
  p: Exclude<PredefinicaoDaRepeticao, "personalizada">,
  data: string,
): RecorrenciaApi {
  const dia = diaDaSemana(data);
  switch (p) {
    case "nenhuma":
      return SEM_REPETICAO;
    case "dia_util":
      return { ...SEM_REPETICAO, tipo: "semanal", dias: [...DIAS_UTEIS] };
    case "semanal":
      return { ...SEM_REPETICAO, tipo: "semanal", dias: [dia] };
    case "quinzenal":
      return { ...SEM_REPETICAO, tipo: "semanal", intervalo: 2, dias: [dia] };
    case "mensal":
      return { ...SEM_REPETICAO, tipo: "mensal" };
    case "anual":
      return { ...SEM_REPETICAO, tipo: "anual" };
  }
}

const mesmaLista = (a: readonly number[] | null, b: readonly number[]) =>
  a !== null &&
  a.length === b.length &&
  [...a].sort((x, y) => x - y).every((x, i) => x === b[i]);

/** A predefinição de uma regra gravada; o que não for uma delas é personalizada. */
export function predefinicaoDe(
  rec: RecorrenciaApi,
  data: string,
): PredefinicaoDaRepeticao {
  if (rec.tipo === "nenhuma") return "nenhuma";
  if (rec.ate !== null || rec.vezes !== null) return "personalizada";
  const dia = diaDaSemana(data);
  if (rec.tipo === "semanal") {
    if (rec.intervalo === 1 && mesmaLista(rec.dias, DIAS_UTEIS)) {
      return "dia_util";
    }
    if (mesmaLista(rec.dias, [dia])) {
      if (rec.intervalo === 1) return "semanal";
      if (rec.intervalo === 2) return "quinzenal";
    }
    return "personalizada";
  }
  if (rec.intervalo !== 1) return "personalizada";
  if (rec.tipo === "mensal") return "mensal";
  if (rec.tipo === "anual") return "anual";
  return "personalizada";
}

// ---------------------------------------------------------- Personalizar

export type FrequenciaPersonalizada = Exclude<TipoDaRecorrencia, "nenhuma">;
export type FimDaRepeticao = "nunca" | "data" | "vezes";

export interface RepeticaoPersonalizada {
  readonly frequencia: FrequenciaPersonalizada;
  readonly intervalo: number;
  /** Só na semanal. */
  readonly dias: readonly number[];
  readonly fim: FimDaRepeticao;
  /** `AAAA-MM-DD`, ou vazio. */
  readonly ate: string;
  readonly vezes: number;
}

const VEZES_PADRAO = 10;

/** O Personalizar aberto a partir da regra atual (ou da semana do dia). */
export function personalizadaDe(
  rec: RecorrenciaApi,
  data: string,
): RepeticaoPersonalizada {
  const nenhuma = rec.tipo === "nenhuma";
  return {
    frequencia: nenhuma ? "semanal" : rec.tipo,
    intervalo: nenhuma ? 1 : rec.intervalo,
    // Na semanal, "nenhum dia marcado" é escolha da pessoa (a validação
    // pede um); o dia da data só entra quando a regra não tinha dias.
    dias:
      rec.dias && (rec.tipo === "semanal" || rec.dias.length > 0)
        ? [...rec.dias]
        : [diaDaSemana(data)],
    fim: rec.ate !== null ? "data" : rec.vezes !== null ? "vezes" : "nunca",
    ate: rec.ate ?? "",
    vezes: rec.vezes ?? VEZES_PADRAO,
  };
}

export function recorrenciaDe(p: RepeticaoPersonalizada): RecorrenciaApi {
  return {
    tipo: p.frequencia,
    intervalo: p.intervalo,
    dias: p.frequencia === "semanal" ? [...p.dias].sort((a, b) => a - b) : null,
    // "Em" sem data fica vazio (e a validação pede a data).
    ate: p.fim === "data" ? p.ate : null,
    vezes: p.fim === "vezes" ? p.vezes : null,
  };
}

export type ErrosDaRepeticao = Partial<
  Record<keyof typeof MENSAGENS_DA_REPETICAO, string>
>;

/** As mesmas validações da API, com as mesmas mensagens. */
export function errosDaRepeticao(
  rec: RecorrenciaApi,
  data: string,
): ErrosDaRepeticao {
  if (rec.tipo === "nenhuma") return {};
  const erros: ErrosDaRepeticao = {};
  if (
    !Number.isInteger(rec.intervalo) ||
    rec.intervalo < 1 ||
    rec.intervalo > LIMITES_DA_REPETICAO.intervaloMaximo
  ) {
    erros.intervalo = MENSAGENS_DA_REPETICAO.intervalo;
  }
  if (rec.tipo === "semanal" && (rec.dias === null || rec.dias.length === 0)) {
    erros.dias = MENSAGENS_DA_REPETICAO.dias;
  }
  if (rec.ate !== null && (rec.ate === "" || rec.ate < data)) {
    erros.ate = MENSAGENS_DA_REPETICAO.ate;
  }
  if (
    rec.vezes !== null &&
    (!Number.isInteger(rec.vezes) ||
      rec.vezes < 1 ||
      rec.vezes > LIMITES_DA_REPETICAO.maxVezes)
  ) {
    erros.vezes = MENSAGENS_DA_REPETICAO.vezes;
  }
  return erros;
}

// ------------------------------------------------------ descrição e resumo

/** "a, b e c". */
export function juntarComE(itens: readonly string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

function textoDoFim(rec: RecorrenciaApi): string {
  if (rec.ate !== null) return `, até ${formatarDiaCivil(rec.ate)}`;
  if (rec.vezes !== null) return `, ${plural(rec.vezes, "vez", "vezes")}`;
  return "";
}

/** A regra em português ("A cada 2 semanas: segunda e quarta, 6 vezes"). */
export function descricaoDaRepeticao(
  rec: RecorrenciaApi,
  data: string,
): string {
  const n = rec.intervalo;
  let base: string;
  switch (rec.tipo) {
    case "nenhuma":
      return "Não se repete";
    case "diaria":
      base = n === 1 ? "Todo dia" : `A cada ${n} dias`;
      break;
    case "semanal": {
      const dias = [
        ...new Set(
          rec.dias && rec.dias.length > 0 ? rec.dias : [diaDaSemana(data)],
        ),
      ].sort((a, b) => a - b);
      if (n === 1 && mesmaLista(dias, DIAS_UTEIS)) {
        base = "Todo dia útil (segunda a sexta)";
      } else {
        const nomes = juntarComE(dias.map((d) => NOME_DO_DIA_DA_SEMANA[d]!));
        base = `${n === 1 ? "Toda semana" : `A cada ${n} semanas`}: ${nomes}`;
      }
      break;
    }
    case "mensal": {
      const dia = numeroDoDiaNoMes(data);
      base = `${n === 1 ? "Todo mês" : `A cada ${n} meses`} no dia ${dia}${
        dia > 28 ? " (ou no último dia do mês)" : ""
      }`;
      break;
    }
    case "anual":
      base = `${n === 1 ? "Todo ano" : `A cada ${n} anos`} em ${diaEMesPorExtenso(data)}`;
      break;
  }
  return `${base}${textoDoFim(rec)}`;
}

/**
 * O resumo das datas sob a repetição: até 6, a lista; acima, quantas vezes e
 * a última; sem fim, avisa que a série vai por 2 anos.
 */
export function resumoDasDatas(data: string, rec: RecorrenciaApi): string {
  if (rec.tipo === "nenhuma" || data === "" || rec.ate === "") return "";
  const datas = datasDaSerie(data, rec);
  const ultima = formatarDiaCivil(datas.at(-1));
  const vezes = plural(datas.length, "vez", "vezes");
  const noTeto = datas.length >= LIMITES_DA_REPETICAO.maxOcorrencias;
  if (semFim(rec)) {
    return `Sem data final, a série vai por 2 anos: ${vezes}, a última em ${ultima}.`;
  }
  if (noTeto) {
    return `${vezes} (o máximo de uma série), a última em ${ultima}.`;
  }
  if (datas.length <= DATAS_NO_RESUMO) {
    return `Datas: ${juntarComE(datas.map((d) => formatarDiaCivil(d)))}.`;
  }
  return `${vezes}, a última em ${ultima}.`;
}
