import { diaDaSemana, somarDias } from "../escala/dia-do-padrao";

/**
 * T258 — o desconto das faltas sem justificativa (Lei 605/1949, art. 6º):
 *
 * - cada dia de trabalho com falta desconta salário ÷ 30;
 * - cada semana (segunda a domingo) com falta perde o descanso semanal e os
 *   feriados de segunda a sábado dela, também a salário ÷ 30 por dia;
 * - duas faltas na mesma semana perdem um descanso só;
 * - na semana que passa de um mês para o outro, o descanso entra no mês da
 *   primeira falta da semana (nunca nos dois).
 *
 * Regra pura: os dias de trabalho e os feriados da pessoa vêm de fora.
 */

/** Vínculos com desconto automático (os mesmos do INSS na folha). */
export const VINCULOS_COM_DESCONTO_DE_FALTA: ReadonlySet<string> = new Set([
  "clt",
  "aprendiz",
  "temporario",
  "part_time",
  "trainee",
]);

export interface FaltaParaDesconto {
  readonly id: string;
  /** AAAA-MM-DD. */
  readonly inicio: string;
  readonly fim: string;
  /** Leva junto o descanso da semana. */
  readonly dsr: boolean;
}

export interface CalendarioDaPessoa {
  readonly trabalha: (dia: string) => boolean;
  readonly feriado: (dia: string) => boolean;
}

export interface DescansoPerdido {
  /** Segunda e domingo da semana. */
  readonly inicio: string;
  readonly fim: string;
  readonly feriados: readonly string[];
}

export interface DiasDoDesconto {
  readonly dias: readonly string[];
  readonly descansos: readonly DescansoPerdido[];
  /** Dias de falta de cada ausência no período. */
  readonly porFalta: ReadonlyMap<string, number>;
}

export function segundaDaSemana(dia: string): string {
  return somarDias(dia, 1 - diaDaSemana(dia));
}

/** Os dias e os descansos que o período `[de, ate]` desconta. */
export function diasDoDesconto(
  de: string,
  ate: string,
  faltas: readonly FaltaParaDesconto[],
  calendario: CalendarioDaPessoa,
): DiasDoDesconto {
  const comFalta = new Set<string>();
  const primeiroDaSemana = new Map<string, string>();
  const porFalta = new Map<string, number>();
  for (const f of faltas) {
    for (let d = f.inicio; d <= f.fim; d = somarDias(d, 1)) {
      if (!calendario.trabalha(d)) continue;
      if (!comFalta.has(d) && d >= de && d <= ate)
        porFalta.set(f.id, (porFalta.get(f.id) ?? 0) + 1);
      comFalta.add(d);
      if (!f.dsr) continue;
      const semana = segundaDaSemana(d);
      const antes = primeiroDaSemana.get(semana);
      if (!antes || d < antes) primeiroDaSemana.set(semana, d);
    }
  }
  const descansos = [...primeiroDaSemana]
    .filter(([, primeiro]) => primeiro >= de && primeiro <= ate)
    .map(([segunda]): DescansoPerdido => {
      const feriados: string[] = [];
      for (let i = 0; i < 6; i += 1) {
        const d = somarDias(segunda, i);
        // Feriado em que a pessoa trabalharia e faltou já conta como falta.
        if (calendario.feriado(d) && !comFalta.has(d)) feriados.push(d);
      }
      return { inicio: segunda, fim: somarDias(segunda, 6), feriados };
    })
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  return {
    dias: [...comFalta].filter((d) => d >= de && d <= ate).sort(),
    descansos,
    porFalta,
  };
}

export function diasDeDescanso(descansos: readonly DescansoPerdido[]): number {
  return descansos.reduce((s, d) => s + 1 + d.feriados.length, 0);
}

/** Salário ÷ 30 × dias, em centavos (meio para cima), até o limite. */
export function centavosPorDias(
  salario: number,
  dias: number,
  limite: number,
): number {
  return Math.min(Math.max(0, limite), Math.floor((salario * dias + 15) / 30));
}

const curta = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

function emLista(itens: readonly string[]): string {
  return itens.length < 2
    ? (itens[0] ?? "")
    : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

const conta = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

export function memoriaDasFaltas(
  d: DiasDoDesconto,
  salario: string,
  total: string,
): string {
  return `Falta sem justificativa em ${emLista(d.dias.map(curta))}: ${salario} ÷ 30 × ${conta(d.dias.length)} = ${total}.`;
}

export function memoriaDoDsr(
  d: DiasDoDesconto,
  salario: string,
  total: string,
): string {
  const semanas = d.descansos.map(
    (x) => `de ${curta(x.inicio)} a ${curta(x.fim)}`,
  );
  const feriados = d.descansos.flatMap((x) => x.feriados.map(curta));
  return `Descanso ${semanas.length === 1 ? "da semana" : "das semanas"} ${emLista(semanas)}${
    feriados.length
      ? `, com ${feriados.length === 1 ? "o feriado" : "os feriados"} de ${emLista(feriados)}`
      : ""
  }: ${salario} ÷ 30 × ${conta(diasDeDescanso(d.descansos))} = ${total}.`;
}
