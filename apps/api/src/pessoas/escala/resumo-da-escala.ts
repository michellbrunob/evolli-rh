import type { Prisma } from "@prisma/client";
import { dataDoDia, diaDe } from "../ausencias/calculo-ausencias";
import { carregarCalendarioDasFaltas } from "../ausencias/carregar-calendario-das-faltas";
import { ausenciasQueValem } from "./ausencias-que-valem";
import { type Periodo, trecho } from "./dia-da-escala";
import { diaDaSemana, somarDias } from "./dia-do-padrao";

/**
 * T258 — o que a escala PUBLICADA de uma pessoa diz sobre um período: dias e
 * minutos de trabalho, minutos entre 22h e 5h, feriados trabalhados e
 * sobreaviso. Só o publicado conta (o rascunho e o padrão, não); o dia com
 * ausência aprovada, ou fora do vínculo, fica de fora.
 */
const DIA = 24 * 60;
/** 22h às 5h, do dia anterior ao seguinte. */
const FAIXAS_NOTURNAS: readonly [number, number][] = [
  [0, 5 * 60],
  [22 * 60, DIA + 5 * 60],
  [DIA + 22 * 60, 2 * DIA],
];

/** Os períodos em sequência, em minutos desde a 00:00 do primeiro dia. */
function trechos(periodos: readonly Periodo[]): [number, number][] {
  const lista: [number, number][] = [];
  for (const p of periodos) {
    let t = trecho(p);
    if (lista[0] && t[0] < lista[0][0]) t = trecho(p, DIA);
    lista.push(t);
  }
  return lista;
}

const duracao = (ts: readonly [number, number][]) =>
  ts.reduce((n, [i, f]) => n + f - i, 0);

/** Minutos de trabalho do dia, sem o intervalo. */
export function minutosDoDia(
  periodos: readonly Periodo[],
  intervalo: number,
): number {
  return Math.max(0, duracao(trechos(periodos)) - intervalo);
}

/**
 * Minutos entre 22h e 5h. O intervalo sai na mesma proporção do turno (a
 * escala não diz a hora dele).
 */
export function minutosNoturnos(
  periodos: readonly Periodo[],
  intervalo: number,
): number {
  const ts = trechos(periodos);
  const total = duracao(ts);
  if (total <= 0) return 0;
  let noite = 0;
  for (const [i, f] of ts)
    for (const [a, b] of FAIXAS_NOTURNAS)
      noite += Math.max(0, Math.min(f, b) - Math.max(i, a));
  return Math.round(noite * Math.max(0, 1 - intervalo / total));
}

export interface DiaPublicado {
  readonly dia: string;
  readonly tipo: string;
  readonly periodos: readonly Periodo[];
  readonly intervaloMinutos: number;
  readonly sobreaviso: readonly Periodo[];
}

export interface ResumoDaEscala {
  readonly diasPublicados: number;
  readonly cobreTudo: boolean;
  readonly diasTrabalhados: number;
  readonly minutosNoturnos: number;
  readonly minutosSobreaviso: number;
  readonly feriadosTrabalhados: readonly { dia: string; minutos: number }[];
  /** Do período inteiro, para o descanso sobre o adicional noturno. */
  readonly diasUteis: number;
  readonly diasDeRepouso: number;
}

export function resumirEscala(e: {
  readonly de: string;
  readonly ate: string;
  readonly publicados: readonly DiaPublicado[];
  readonly feriado: (dia: string) => boolean;
  /** Dentro do vínculo e sem ausência. */
  readonly conta: (dia: string) => boolean;
}): ResumoDaEscala {
  const porDia = new Map(e.publicados.map((d) => [d.dia, d]));
  let total = 0;
  let diasTrabalhados = 0;
  let noturnos = 0;
  let sobreaviso = 0;
  let diasDeRepouso = 0;
  const feriados: { dia: string; minutos: number }[] = [];
  for (let dia = e.de; dia <= e.ate; dia = somarDias(dia, 1)) {
    total += 1;
    const feriado = e.feriado(dia);
    if (diaDaSemana(dia) === 7 || feriado) diasDeRepouso += 1;
    const d = porDia.get(dia);
    if (!d || !e.conta(dia)) continue;
    if (d.tipo === "sobreaviso") sobreaviso += duracao(trechos(d.periodos));
    if (d.tipo !== "trabalho") continue;
    diasTrabalhados += 1;
    noturnos += minutosNoturnos(d.periodos, d.intervaloMinutos);
    sobreaviso += duracao(trechos(d.sobreaviso));
    const minutos = minutosDoDia(d.periodos, d.intervaloMinutos);
    if (feriado && minutos > 0) feriados.push({ dia, minutos });
  }
  return {
    diasPublicados: porDia.size,
    cobreTudo: porDia.size >= total,
    diasTrabalhados,
    minutosNoturnos: noturnos,
    minutosSobreaviso: sobreaviso,
    feriadosTrabalhados: feriados,
    diasUteis: total - diasDeRepouso,
    diasDeRepouso,
  };
}

export interface EscalaPublicadaDaPessoa {
  readonly resumo: ResumoDaEscala;
  readonly publicadaEm: Date;
  /** 12x36: feriado e descanso já compensados pelas 36 h (CLT, art. 59-A). */
  readonly plantao12x36: boolean;
  readonly jornadaSemanalHoras: number | null;
}

/** A escala publicada do vínculo entre `de` e `ate`; `null` sem publicação. */
export async function carregarResumoDaEscala(
  db: Prisma.TransactionClient,
  empresaId: string,
  vinculoId: string,
  de: string,
  ate: string,
): Promise<EscalaPublicadaDaPessoa | null> {
  const v = await db.vinculoFuncional.findFirst({
    where: { id: vinculoId, empresaId },
    select: {
      colaboradorId: true,
      dataAdmissao: true,
      dataDesligamento: true,
      contrato: { select: { escala: true, jornadaSemanalHoras: true } },
    },
  });
  if (!v) return null;
  const inicio = dataDoDia(de);
  const fim = dataDoDia(ate);
  const dias = await db.escalaDia.findMany({
    where: {
      empresaId,
      colaboradorId: v.colaboradorId,
      camada: "publicado",
      dia: { gte: inicio, lte: fim },
    },
    orderBy: { dia: "asc" },
  });
  if (dias.length === 0) return null;
  const [ausencias, plantao, calendarios] = await Promise.all([
    db.ausencia.findMany({
      where: ausenciasQueValem(empresaId, [v.colaboradorId], inicio, fim),
      select: { inicio: true, fim: true },
    }),
    db.escalaColaborador.count({
      where: {
        empresaId,
        colaboradorId: v.colaboradorId,
        modelo: "12x36",
        vigenciaInicio: { lte: fim },
        OR: [{ vigenciaFim: null }, { vigenciaFim: { gt: inicio } }],
      },
    }),
    carregarCalendarioDasFaltas(db, empresaId, [vinculoId], de, ate),
  ]);
  const admissao = v.dataAdmissao ? diaDe(v.dataAdmissao) : null;
  const saida = v.dataDesligamento ? diaDe(v.dataDesligamento) : null;
  const fora = ausencias.map((a) => ({
    inicio: diaDe(a.inicio),
    fim: a.fim ? diaDe(a.fim) : null,
  }));
  return {
    resumo: resumirEscala({
      de,
      ate,
      publicados: dias.map((d) => ({
        dia: diaDe(d.dia),
        tipo: d.tipo,
        periodos: d.periodos as unknown as Periodo[],
        intervaloMinutos: d.intervaloMinutos,
        sobreaviso: d.sobreaviso as unknown as Periodo[],
      })),
      feriado: calendarios.get(vinculoId)?.feriado ?? (() => false),
      conta: (dia) =>
        (admissao === null || dia >= admissao) &&
        (saida === null || dia <= saida) &&
        !fora.some((a) => a.inicio <= dia && (a.fim === null || dia <= a.fim)),
    }),
    publicadaEm: dias.reduce(
      (m, d) => (d.atualizadoEm > m ? d.atualizadoEm : m),
      dias[0]!.atualizadoEm,
    ),
    plantao12x36: plantao > 0 || v.contrato?.escala === "12x36",
    jornadaSemanalHoras: v.contrato?.jornadaSemanalHoras ?? null,
  };
}
