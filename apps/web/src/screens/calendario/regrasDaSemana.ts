/**
 * T234 (R-06) — regras puras da visão Semana: a grade de horas de 06h às
 * 22h, os eventos posicionados pelo horário com até 3 níveis de
 * sobreposição, o arrastar para criar em passos de 30 min (clique sem
 * arrastar = 1 h), a linha de "agora" e o fim de semana automático.
 */
import type {
  EventoDoCalendarioApi,
  FimDeSemanaDaVisao,
} from "../../api/calendarioClient";
import { ehFimDeSemana } from "./regrasDoCalendario";
import { horaMaisUma } from "./regrasDoEvento";

export const MINUTO_INICIAL = 6 * 60;
export const MINUTO_FINAL = 22 * 60;
const DURACAO_DA_GRADE = MINUTO_FINAL - MINUTO_INICIAL;
export const PASSO_DO_ARRASTE = 30;
/** O máximo de colunas lado a lado quando os eventos se sobrepõem. */
export const NIVEIS_DE_SOBREPOSICAO = 3;
/** A grade abre rolada até as 08h (fração da altura). */
export const ROLAGEM_INICIAL = (8 * 60 - MINUTO_INICIAL) / DURACAO_DA_GRADE;

const dois = (n: number) => String(n).padStart(2, "0");

export function minutosDe(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

function horaDosMinutos(m: number): string {
  return `${dois(Math.floor(m / 60))}:${dois(m % 60)}`;
}

/** Os rótulos da coluna de horas: 06:00 … 21:00. */
export function horasDaGrade(): string[] {
  const horas: string[] = [];
  for (let m = MINUTO_INICIAL; m < MINUTO_FINAL; m += 60) {
    horas.push(horaDosMinutos(m));
  }
  return horas;
}

export interface EventoNaGrade {
  readonly evento: EventoDoCalendarioApi;
  /** 0, 1 ou 2: a coluna dentro do grupo de sobrepostos. */
  readonly nivel: number;
  /** Quantas colunas o grupo usa (1 a 3). */
  readonly niveis: number;
  /** Frações da altura da grade (0 = 06h, 1 = 22h). */
  readonly topo: number;
  readonly altura: number;
}

/** Sem fim, o evento ocupa 1 h; o mínimo visível é meia hora. */
function intervaloNaGrade(e: EventoDoCalendarioApi): [number, number] {
  const inicio = minutosDe(e.inicio!);
  const fim = e.fim ? minutosDe(e.fim) : inicio + 60;
  let a = Math.max(inicio, MINUTO_INICIAL);
  let b = Math.min(Math.max(fim, inicio + PASSO_DO_ARRASTE), MINUTO_FINAL);
  if (a >= MINUTO_FINAL) a = MINUTO_FINAL - PASSO_DO_ARRASTE;
  if (b <= a) b = Math.min(a + PASSO_DO_ARRASTE, MINUTO_FINAL);
  return [a, b];
}

/**
 * Os eventos com horário, posicionados. Quem se sobrepõe divide a largura
 * em até 3 colunas; o 4º (e seguintes) entra na coluna que acaba primeiro.
 * Os de dia inteiro ficam de fora (vão na linha "Dia inteiro").
 */
export function posicionarEventos(
  eventos: readonly EventoDoCalendarioApi[],
): EventoNaGrade[] {
  const comHora = eventos
    .filter((e) => e.inicio !== null)
    .map((e) => ({ evento: e, intervalo: intervaloNaGrade(e) }))
    .sort(
      (x, y) =>
        x.intervalo[0] - y.intervalo[0] ||
        y.intervalo[1] - x.intervalo[1] ||
        x.evento.titulo.localeCompare(y.evento.titulo, "pt-BR"),
    );

  const resultado: EventoNaGrade[] = [];
  let grupo: { item: (typeof comHora)[number]; nivel: number }[] = [];
  let colunas: number[] = [];
  let fimDoGrupo = -1;

  const fechar = () => {
    const niveis = Math.min(colunas.length, NIVEIS_DE_SOBREPOSICAO);
    for (const { item, nivel } of grupo) {
      const [a, b] = item.intervalo;
      resultado.push({
        evento: item.evento,
        nivel,
        niveis,
        topo: (a - MINUTO_INICIAL) / DURACAO_DA_GRADE,
        altura: (b - a) / DURACAO_DA_GRADE,
      });
    }
    grupo = [];
    colunas = [];
  };

  for (const item of comHora) {
    const [a, b] = item.intervalo;
    if (grupo.length > 0 && a >= fimDoGrupo) fechar();
    let nivel = colunas.findIndex((fim) => fim <= a);
    if (nivel === -1) {
      if (colunas.length < NIVEIS_DE_SOBREPOSICAO) {
        nivel = colunas.length;
        colunas.push(b);
      } else {
        nivel = colunas.indexOf(Math.min(...colunas));
        colunas[nivel] = Math.max(colunas[nivel]!, b);
      }
    } else {
      colunas[nivel] = b;
    }
    grupo.push({ item, nivel });
    fimDoGrupo = grupo.length === 1 ? b : Math.max(fimDoGrupo, b);
  }
  if (grupo.length > 0) fechar();
  return resultado;
}

/** O passo de 30 min sob o ponto (px dentro da coluna de `altura` px). */
export function minutoDoPonto(y: number, altura: number): number {
  const bruto = MINUTO_INICIAL + (y / altura) * DURACAO_DA_GRADE;
  const passo =
    Math.floor((bruto - MINUTO_INICIAL) / PASSO_DO_ARRASTE) * PASSO_DO_ARRASTE +
    MINUTO_INICIAL;
  return Math.min(
    Math.max(passo, MINUTO_INICIAL),
    MINUTO_FINAL - PASSO_DO_ARRASTE,
  );
}

/**
 * O horário do arraste: do primeiro ao último passo tocado (nos dois
 * sentidos). Sem arrastar (o mesmo passo, ou só o seguinte), 1 h.
 */
export function intervaloDoArraste(
  inicio: number,
  atual: number,
): { readonly inicio: string; readonly fim: string } {
  const a = Math.min(inicio, atual);
  const b = Math.max(inicio, atual) + PASSO_DO_ARRASTE;
  const hora = horaDosMinutos(a);
  if (b - a <= 2 * PASSO_DO_ARRASTE)
    return { inicio: hora, fim: horaMaisUma(hora) };
  return { inicio: hora, fim: horaDosMinutos(Math.min(b, MINUTO_FINAL)) };
}

/** A faixa da prévia do arraste (frações da altura), igual ao que se cria. */
export function faixaDoArraste(
  inicio: number,
  atual: number,
): { readonly topo: number; readonly altura: number } {
  const h = intervaloDoArraste(inicio, atual);
  const a = minutosDe(h.inicio);
  const b = Math.min(minutosDe(h.fim), MINUTO_FINAL);
  return {
    topo: (a - MINUTO_INICIAL) / DURACAO_DA_GRADE,
    altura: (b - a) / DURACAO_DA_GRADE,
  };
}

/** A linha de "agora" (fração da altura); fora das 06h–22h, nenhuma. */
export function posicaoDoAgoraNaGrade(agora: string): number | null {
  const m = minutosDe(agora);
  if (m < MINUTO_INICIAL || m > MINUTO_FINAL) return null;
  return (m - MINUTO_INICIAL) / DURACAO_DA_GRADE;
}

export interface ColunaDaSemana {
  readonly dia: string;
  /** Fim de semana sem nada com horário (automático): estreito. */
  readonly estreita: boolean;
}

/**
 * As colunas da semana conforme a preferência do fim de semana: automático
 * (estreito sem nada com horário; o clique abre), sempre ou esconder.
 */
export function colunasDaSemana(
  dias: readonly string[],
  modo: FimDeSemanaDaVisao,
  temHorario: (dia: string) => boolean,
  abertos: ReadonlySet<string>,
): ColunaDaSemana[] {
  return dias
    .filter((dia) => modo !== "esconder" || !ehFimDeSemana(dia))
    .map((dia) => ({
      dia,
      estreita:
        modo === "auto" &&
        ehFimDeSemana(dia) &&
        !temHorario(dia) &&
        !abertos.has(dia),
    }));
}
