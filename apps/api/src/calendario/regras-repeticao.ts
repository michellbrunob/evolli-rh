import {
  somarDias,
  somarMeses,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import { diaDaSemana } from "./regras-datas";

/**
 * T234 — repetição dos eventos do calendário (D3, R-11, R-12), pura.
 *
 * - `diaria`: a cada `intervalo` dias;
 * - `semanal`: nos `dias` da semana (0 = domingo; vazio = o dia do início),
 *   a cada `intervalo` semanas contadas a partir da semana do início
 *   (domingo a sábado). "Todo dia útil" = segunda a sexta; "a cada 15 dias"
 *   = intervalo 2;
 * - `mensal`: no dia do início, a cada `intervalo` meses; o dia que não
 *   existe no mês (31, 30, 29) vira o último dia dele;
 * - `anual`: na data do início, a cada `intervalo` anos; 29/02 vira 28/02
 *   nos anos não bissextos.
 *
 * Fim: `ate` (inclusive) ou `vezes` (1 a 500). Sem fim, a série vai até 2
 * anos depois do início (exclusive). Nunca passa de 800 ocorrências.
 */

export type TipoDeRepeticao =
  "nenhuma" | "diaria" | "semanal" | "mensal" | "anual";

export const TIPOS_DE_REPETICAO: readonly TipoDeRepeticao[] = [
  "nenhuma",
  "diaria",
  "semanal",
  "mensal",
  "anual",
];

export interface Recorrencia {
  readonly tipo: TipoDeRepeticao;
  readonly intervalo: number;
  readonly dias: readonly number[] | null;
  readonly ate: Dia | null;
  readonly vezes: number | null;
}

export const SEM_REPETICAO: Recorrencia = {
  tipo: "nenhuma",
  intervalo: 1,
  dias: null,
  ate: null,
  vezes: null,
};

export const LIMITES_DA_REPETICAO = {
  maxOcorrencias: 800,
  maxVezes: 500,
  intervaloMaximo: 12,
  mesesSemFim: 24,
} as const;

/** Campos que uma data da série pode ter só para ela. */
export interface CamposDaOcorrencia {
  readonly titulo?: string;
  readonly data?: Dia;
  readonly inicio?: string | null;
  readonly fim?: string | null;
  readonly local?: string | null;
  readonly anotacao?: string | null;
}

/** A exceção gravada para uma data da série (`calendario_excecao`). */
export interface Excecao {
  readonly dataOcorrencia: Dia;
  readonly cancelada: boolean;
  /** `null`: segue a série. */
  readonly concluida: boolean | null;
  readonly campos: CamposDaOcorrencia | null;
}

export interface Ocorrencia {
  /** A data original na série. */
  readonly dataOcorrencia: Dia;
  /** A data em que aparece (a movida, se houver). */
  readonly data: Dia;
  readonly concluida: boolean | null;
  readonly campos: CamposDaOcorrencia | null;
  /** Tem campos alterados só nesta data. */
  readonly alteradaSoNesta: boolean;
}

export type CodigoDaRepeticao =
  "serie_sem_repeticao" | "data_fora_da_serie" | "divisao_no_inicio";

export class RecusaDaRepeticao extends Error {
  constructor(readonly codigo: CodigoDaRepeticao) {
    super(codigo);
    this.name = "RecusaDaRepeticao";
  }
}

/** Gera as datas, em ordem, enquanto `continuar` aceitar (com teto). */
function* candidatas(inicio: Dia, rec: Recorrencia): Generator<Dia> {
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
      for (let k = 0; ; k++) yield somarMeses(inicio, k * passo);
    case "anual":
      for (let k = 0; ; k++) yield somarMeses(inicio, 12 * k * passo);
  }
}

/** Todas as datas da série (no máximo 800). */
export function datasDaSerie(inicio: Dia, rec: Recorrencia): Dia[] {
  if (rec.tipo === "nenhuma") return [inicio];
  const limite =
    rec.ate ??
    (rec.vezes === null
      ? somarDias(somarMeses(inicio, LIMITES_DA_REPETICAO.mesesSemFim), -1)
      : null);
  const maximo = Math.min(
    LIMITES_DA_REPETICAO.maxOcorrencias,
    rec.vezes ?? LIMITES_DA_REPETICAO.maxOcorrencias,
  );
  const datas: Dia[] = [];
  for (const dia of candidatas(inicio, rec)) {
    if (limite !== null && dia > limite) break;
    datas.push(dia);
    if (datas.length >= maximo) break;
  }
  return datas;
}

function temCampos(c: CamposDaOcorrencia | null): boolean {
  return c !== null && Object.keys(c).length > 0;
}

/**
 * As ocorrências que aparecem na janela `[de, ate]`, com as exceções
 * aplicadas: a cancelada sai; a movida aparece na data nova (entra na janela
 * vinda de fora, ou sai dela); os campos e a conclusão valem só nela.
 * Exceção de data que não é da série é ignorada. Em ordem de data.
 */
export function ocorrenciasNaJanela(
  inicio: Dia,
  rec: Recorrencia,
  excecoes: readonly Excecao[],
  janela: { de: Dia; ate: Dia },
): Ocorrencia[] {
  const porData = new Map(excecoes.map((e) => [e.dataOcorrencia, e]));
  const lista: Ocorrencia[] = [];
  for (const dataOcorrencia of datasDaSerie(inicio, rec)) {
    const e = porData.get(dataOcorrencia);
    if (e?.cancelada) continue;
    const campos = e && temCampos(e.campos) ? e.campos : null;
    const data = campos?.data ?? dataOcorrencia;
    if (data < janela.de || data > janela.ate) continue;
    lista.push({
      dataOcorrencia,
      data,
      concluida: e?.concluida ?? null,
      campos,
      alteradaSoNesta: campos !== null,
    });
  }
  return lista.sort((a, b) =>
    a.data !== b.data
      ? a.data < b.data
        ? -1
        : 1
      : a.dataOcorrencia < b.dataOcorrencia
        ? -1
        : a.dataOcorrencia > b.dataOcorrencia
          ? 1
          : 0,
  );
}

/** A data pertence à série. */
export function ehDataDaSerie(
  inicio: Dia,
  rec: Recorrencia,
  dia: Dia,
): boolean {
  return datasDaSerie(inicio, rec).includes(dia);
}

/**
 * R-12 "Este e os seguintes": a série original termina na véspera de
 * `desde` e nasce outra a partir dele. Com `vezes`, as vezes são repartidas
 * (as anteriores ficam na original); com data final ou sem fim, a original
 * termina na véspera e a seguinte guarda o fim que havia.
 */
export function dividirSerie(
  inicio: Dia,
  rec: Recorrencia,
  desde: Dia,
): { anterior: Recorrencia; seguinte: Recorrencia } {
  if (rec.tipo === "nenhuma")
    throw new RecusaDaRepeticao("serie_sem_repeticao");
  const datas = datasDaSerie(inicio, rec);
  const posicao = datas.indexOf(desde);
  if (posicao < 0) throw new RecusaDaRepeticao("data_fora_da_serie");
  if (posicao === 0) throw new RecusaDaRepeticao("divisao_no_inicio");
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
