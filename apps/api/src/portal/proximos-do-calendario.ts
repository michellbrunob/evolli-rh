/**
 * T234 (R-20, D17) — regras puras do calendário do Portal: os feriados
 * locais que valem para a unidade da pessoa, a volta ao trabalho depois das
 * férias e o bloco "Próximos" (90 dias). Só sai o que é da empresa toda ou
 * da própria pessoa; aniversário vai com nome e dia, nunca a idade.
 */
import {
  ehDiaUtil,
  somarDias,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import { aniversarioNoAno } from "../calendario/regras-datas";
import type { Aniversariante } from "./aniversariantes";

export const JANELA_DOS_PROXIMOS_DIAS = 90;
export const LIMITE_DE_DATAS_PROXIMAS = 4;

/** Os feriados locais sem unidade (valem para todos) e os da unidade. */
export function feriadosDaUnidade<T extends { unidadeIds: readonly string[] }>(
  locais: readonly T[],
  unidadeId: string | null,
): T[] {
  return locais.filter(
    (f) =>
      f.unidadeIds.length === 0 ||
      (unidadeId !== null && f.unidadeIds.includes(unidadeId)),
  );
}

/**
 * Os aniversários do mês (`AAAA-MM`), com nome e dia (nunca a idade); 29/02
 * vira 28/02 em ano não bissexto.
 */
export function aniversariosDoMes(
  pessoas: readonly Aniversariante[],
  mes: string,
  colaboradorId: string,
): { nome: string; dia: Dia; voce: boolean }[] {
  const ano = Number(mes.slice(0, 4));
  return pessoas
    .filter((a) => a.mesDia.slice(0, 2) === mes.slice(5))
    .map((a) => ({
      nome: a.nome,
      dia: aniversarioNoAno(a.mesDia, ano),
      voce: a.colaboradorId === colaboradorId,
    }))
    .sort((a, b) => a.dia.localeCompare(b.dia));
}

/** O próximo dia útil depois de `fim` (sem fim de semana, feriado ou dia fechado). */
export function voltaAoTrabalho(fim: Dia, fechados: ReadonlySet<Dia>): Dia {
  let d = somarDias(fim, 1);
  while (!ehDiaUtil(d) || fechados.has(d)) d = somarDias(d, 1);
  return d;
}

function diasCorridos(inicio: Dia, fim: Dia): number {
  return (
    Math.round(
      (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) /
        864e5,
    ) + 1
  );
}

export interface EventoDoPortal {
  readonly id: string;
  readonly titulo: string;
  readonly dia: Dia;
  readonly inicio: string;
  readonly fim: string | null;
  readonly formato: "local" | "online";
  readonly local: string | null;
  readonly presenca: "vou" | "talvez" | "nao_vou" | null;
}

export interface DataProxima {
  readonly dia: Dia;
  readonly nome: string;
  readonly tipo: "feriado" | "aniversario";
  readonly voce: boolean;
  /** O dia fecha (o ponto facultativo e o aniversário, não). */
  readonly fecha: boolean;
}

export interface ProximosDoPortal {
  readonly evento: EventoDoPortal | null;
  readonly ferias: {
    readonly inicio: Dia;
    readonly fim: Dia;
    readonly dias: number;
    readonly volta: Dia;
  } | null;
  readonly datas: DataProxima[];
}

/**
 * "Próximos" (de hoje até 90 dias): o próximo evento da empresa com a
 * resposta de presença, as próximas férias aprovadas e até 4 feriados e
 * aniversários (no mesmo dia, o feriado antes).
 */
export function proximosDoCalendario(entrada: {
  readonly hoje: Dia;
  readonly colaboradorId: string;
  readonly feriados: readonly { dia: Dia; nome: string; fecha: boolean }[];
  readonly aniversarios: readonly Aniversariante[];
  readonly eventos: readonly EventoDoPortal[];
  readonly ferias: readonly { inicio: Dia; fim: Dia }[];
  readonly fechados: ReadonlySet<Dia>;
}): ProximosDoPortal {
  const { hoje } = entrada;
  const ate = somarDias(hoje, JANELA_DOS_PROXIMOS_DIAS);
  const naJanela = (d: Dia) => d >= hoje && d <= ate;
  const ano = Number(hoje.slice(0, 4));

  const evento =
    [...entrada.eventos]
      .filter((e) => naJanela(e.dia))
      .sort((a, b) => a.inicio.localeCompare(b.inicio))[0] ?? null;

  const proximas = [...entrada.ferias]
    .filter((f) => f.fim >= hoje && f.inicio <= ate)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))[0];
  const ferias = proximas
    ? {
        inicio: proximas.inicio,
        fim: proximas.fim,
        dias: diasCorridos(proximas.inicio, proximas.fim),
        volta: voltaAoTrabalho(proximas.fim, entrada.fechados),
      }
    : null;

  const ordem = { feriado: 0, aniversario: 1 } as const;
  const datas: DataProxima[] = [
    ...entrada.feriados.map((f) => ({
      dia: f.dia,
      nome: f.nome,
      tipo: "feriado" as const,
      voce: false,
      fecha: f.fecha,
    })),
    ...entrada.aniversarios.map((a) => {
      // 29/02 vira 28/02 em ano não bissexto.
      const esteAno = aniversarioNoAno(a.mesDia, ano);
      return {
        dia: esteAno >= hoje ? esteAno : aniversarioNoAno(a.mesDia, ano + 1),
        nome: a.nome,
        tipo: "aniversario" as const,
        voce: a.colaboradorId === entrada.colaboradorId,
        fecha: false,
      };
    }),
  ]
    .filter((d) => naJanela(d.dia))
    .sort(
      (a, b) =>
        a.dia.localeCompare(b.dia) ||
        ordem[a.tipo] - ordem[b.tipo] ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    )
    .slice(0, LIMITE_DE_DATAS_PROXIMAS);

  return { evento, ferias, datas };
}
