import {
  dataDoDia,
  diaDe,
  somarDias,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";

/**
 * T234 — datas do Calendário do RH, puras (dias civis `AAAA-MM-DD`, sem
 * fuso). Os feriados NACIONAIS de data fixa são os mesmos do cálculo das
 * férias (T215); aqui se somam os móveis da Páscoa (R-16, D11):
 * Sexta-feira Santa (feriado nacional, Lei 9.093/1995), Carnaval (segunda e
 * terça) e Corpus Christi (pontos facultativos nacionais).
 *
 * Dia útil do calendário = segunda a sexta que não é feriado nem ponto
 * facultativo nacional. Para os vencimentos do DP (D10) isso é a regra
 * conservadora: o prazo nunca cai num dia sem expediente bancário.
 */

export type { Dia };

export type TipoDeFeriadoNacional = "nacional" | "ponto_facultativo_nacional";

export interface FeriadoNacional {
  readonly data: Dia;
  readonly nome: string;
  readonly tipo: TipoDeFeriadoNacional;
}

/** Os nacionais fixos (mês-dia), com o nome. */
const FIXOS: readonly (readonly [string, string])[] = [
  ["01-01", "Confraternização Universal"],
  ["04-21", "Tiradentes"],
  ["05-01", "Dia do Trabalho"],
  ["09-07", "Independência do Brasil"],
  ["10-12", "Nossa Senhora Aparecida"],
  ["11-02", "Finados"],
  ["11-15", "Proclamação da República"],
  ["11-20", "Dia Nacional de Zumbi e da Consciência Negra"],
  ["12-25", "Natal"],
];

/** Domingo de Páscoa (algoritmo gregoriano de Meeus/Jones/Butcher). */
export function pascoa(ano: number): Dia {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** 0 = domingo … 6 = sábado. */
export function diaDaSemana(dia: Dia): number {
  return dataDoDia(dia).getUTCDay();
}

const cacheDoAno = new Map<number, readonly FeriadoNacional[]>();

/** Os nacionais (fixos e móveis) de um ano, em ordem. */
export function feriadosNacionaisDoAno(
  ano: number,
): readonly FeriadoNacional[] {
  const pronto = cacheDoAno.get(ano);
  if (pronto) return pronto;
  const p = pascoa(ano);
  const lista: FeriadoNacional[] = [
    ...FIXOS.map(([md, nome]) => ({
      data: `${ano}-${md}`,
      nome,
      tipo: "nacional" as const,
    })),
    {
      data: somarDias(p, -48),
      nome: "Carnaval",
      tipo: "ponto_facultativo_nacional",
    },
    {
      data: somarDias(p, -47),
      nome: "Carnaval",
      tipo: "ponto_facultativo_nacional",
    },
    { data: somarDias(p, -2), nome: "Sexta-feira Santa", tipo: "nacional" },
    {
      data: somarDias(p, 60),
      nome: "Corpus Christi",
      tipo: "ponto_facultativo_nacional",
    },
  ];
  lista.sort((x, y) => (x.data < y.data ? -1 : x.data > y.data ? 1 : 0));
  cacheDoAno.set(ano, lista);
  return lista;
}

/** Os nacionais dentro de `[de, ate]`, atravessando os anos. */
export function feriadosNacionaisEntre(de: Dia, ate: Dia): FeriadoNacional[] {
  const lista: FeriadoNacional[] = [];
  for (
    let ano = Number(de.slice(0, 4));
    ano <= Number(ate.slice(0, 4));
    ano++
  ) {
    for (const f of feriadosNacionaisDoAno(ano)) {
      if (f.data >= de && f.data <= ate) lista.push(f);
    }
  }
  return lista;
}

function ehFeriadoNacionalOuFacultativo(dia: Dia): boolean {
  return feriadosNacionaisDoAno(Number(dia.slice(0, 4))).some(
    (f) => f.data === dia,
  );
}

/** Segunda a sexta, fora dos feriados e pontos facultativos nacionais. */
export function ehDiaUtilNoCalendario(
  dia: Dia,
  outrosFeriados: ReadonlySet<Dia> = new Set(),
): boolean {
  const semana = diaDaSemana(dia);
  return (
    semana !== 0 &&
    semana !== 6 &&
    !ehFeriadoNacionalOuFacultativo(dia) &&
    !outrosFeriados.has(dia)
  );
}

/** O próprio dia, se for útil; senão, o dia útil anterior (D10). */
export function anteciparParaDiaUtil(dia: Dia): Dia {
  let d = dia;
  while (!ehDiaUtilNoCalendario(d)) d = somarDias(d, -1);
  return d;
}

/** Último dia do mês (`mes` de 1 a 12). */
export function ultimoDiaDoMes(ano: number, mes: number): Dia {
  return diaDe(new Date(Date.UTC(ano, mes, 0)));
}

export function ultimoDiaUtilDoMes(ano: number, mes: number): Dia {
  return anteciparParaDiaUtil(ultimoDiaDoMes(ano, mes));
}

/**
 * R-08 — o dia da volta de uma ausência: o primeiro dia útil depois do
 * último, pulando fins de semana, os nacionais e os feriados locais dados.
 */
export function diaDaVoltaNoCalendario(
  fim: Dia,
  feriadosLocais: readonly Dia[] = [],
): Dia {
  const locais = new Set(feriadosLocais);
  let d = somarDias(fim, 1);
  while (!ehDiaUtilNoCalendario(d, locais)) d = somarDias(d, 1);
  return d;
}

/** Os meses (ano e mês de 1 a 12) que a janela toca, em ordem. */
export function mesesEntre(de: Dia, ate: Dia): { ano: number; mes: number }[] {
  const meses: { ano: number; mes: number }[] = [];
  let ano = Number(de.slice(0, 4));
  let mes = Number(de.slice(5, 7));
  const anoFim = Number(ate.slice(0, 4));
  const mesFim = Number(ate.slice(5, 7));
  while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
    meses.push({ ano, mes });
    mes += 1;
    if (mes > 12) {
      mes = 1;
      ano += 1;
    }
  }
  return meses;
}

/** `AAAA-MM-DD` de ano, mês e dia (sem conferir se o dia existe). */
export function montarDia(ano: number, mes: number, dia: number): Dia {
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Dia civil válido (`AAAA-MM-DD` que existe no calendário). */
export function ehDiaValido(valor: unknown): valor is Dia {
  if (typeof valor !== "string") return false;
  const m = DIA.exec(valor);
  if (!m) return false;
  const ano = Number(m[1]);
  if (ano < 1900 || ano > 2199) return false;
  const data = new Date(Date.UTC(ano, Number(m[2]) - 1, Number(m[3])));
  return diaDe(data) === valor;
}

/**
 * A data do aniversário num ano: 29/02 vira 28/02 nos anos não bissextos
 * (R-16).
 */
export function aniversarioNoAno(mesDia: string, ano: number): Dia {
  const dia = `${ano}-${mesDia}`;
  return ehDiaValido(dia) ? dia : `${ano}-02-28`;
}
