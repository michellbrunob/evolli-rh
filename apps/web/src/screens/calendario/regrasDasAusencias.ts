/**
 * T234 (R-08) — regras puras do mapa de Ausências: a linha "Fora no dia",
 * um grupo por departamento com o total, o limite em pessoas e a contagem
 * por dia (em destaque acima do limite), as barras por pessoa nas quatro
 * cores, a barra única de 3 ou mais ausências iguais ("Férias coletivas"
 * quando é o departamento todo) e o resumo da ausência (período, dias
 * corridos, volta no próximo dia útil e o pico do departamento).
 */
import type {
  DepartamentoDoQuadroApi,
  FeriadoApi,
  ForaApi,
  GrupoDaAusencia,
} from "../../api/calendarioClient";
import { formatarDiaCivil, periodoDaAusencia } from "../../format/data";
import { plural } from "../../format/plural";
import {
  ehFeriadoQueFecha,
  ehFimDeSemana,
  estaForaNoDia,
  limiteEmPessoas,
  ROTULO_DO_GRUPO,
  SEM_DEPARTAMENTO,
  somarDias,
  ultimoDiaDoMes,
} from "./regrasDoCalendario";

/** Ausências iguais (período e grupo) que viram uma barra só. */
export const MINIMO_PARA_JUNTAR = 3;

export interface BarraDaAusencia {
  readonly chave: string;
  readonly grupo: GrupoDaAusencia;
  /** A coluna do mês (0 = dia 1) e quantas colunas ocupa. */
  readonly colunaInicial: number;
  readonly colunas: number;
  readonly continuaAntes: boolean;
  readonly continuaDepois: boolean;
  /** As ausências da barra (uma, ou as iguais juntadas). */
  readonly ausencias: readonly ForaApi[];
}

export interface LinhaDoMapa {
  readonly tipo: "pessoa" | "coletiva";
  readonly chave: string;
  /** O nome da pessoa, ou "Férias coletivas" / "3 pessoas · Férias". */
  readonly rotulo: string;
  /** O cargo da pessoa, ou os nomes de quem está na barra única. */
  readonly detalhe: string | null;
  readonly barras: readonly BarraDaAusencia[];
}

export interface GrupoDoMapa {
  readonly departamento: string;
  /** Ativos do departamento; `null` quando o quadro não o traz. */
  readonly ativos: number | null;
  /** O limite em pessoas; `null` sem o quadro. */
  readonly limite: number | null;
  /** Pessoas distintas com ausência no mês. */
  readonly pessoas: number;
  readonly porDia: readonly number[];
  readonly acimaNoDia: readonly boolean[];
  readonly linhas: readonly LinhaDoMapa[];
}

export interface MapaDasAusencias {
  readonly dias: readonly string[];
  readonly foraNoDia: readonly number[];
  readonly grupos: readonly GrupoDoMapa[];
  /** "X de Y pessoas com ausência no mês". */
  readonly pessoasComAusencia: number;
  readonly totalDePessoas: number;
}

function diasDoMes(mes: string): string[] {
  const dias: string[] = [];
  const ultimo = ultimoDiaDoMes(mes);
  for (let d = `${mes}-01`; d <= ultimo; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

function tocaOMes(f: ForaApi, primeiro: string, ultimo: string): boolean {
  return f.inicio <= ultimo && (f.fim === null || f.fim >= primeiro);
}

function contarPorDia(
  pessoas: readonly ForaApi[],
  dias: readonly string[],
): number[] {
  return dias.map(
    (dia) =>
      new Set(
        pessoas
          .filter((f) => estaForaNoDia(f, dia))
          .map((f) => f.colaboradorId),
      ).size,
  );
}

function barra(
  ausencias: readonly ForaApi[],
  dias: readonly string[],
): BarraDaAusencia {
  const f = ausencias[0]!;
  const primeiro = dias[0]!;
  const ultimo = dias[dias.length - 1]!;
  const de = f.inicio < primeiro ? primeiro : f.inicio;
  const ate = f.fim === null || f.fim > ultimo ? ultimo : f.fim;
  const colunaInicial = dias.indexOf(de);
  return {
    chave: ausencias.map((a) => a.ausenciaId).join("+"),
    grupo: f.grupo,
    colunaInicial,
    colunas: dias.indexOf(ate) - colunaInicial + 1,
    continuaAntes: f.inicio < primeiro,
    continuaDepois: f.fim === null || f.fim > ultimo,
    ausencias,
  };
}

const porNome = (a: ForaApi, b: ForaApi) =>
  a.nome.localeCompare(b.nome, "pt-BR");

function linhasDoDepartamento(
  ausencias: readonly ForaApi[],
  ativos: number | null,
  dias: readonly string[],
): LinhaDoMapa[] {
  // As iguais (mesmo período e grupo, pessoas diferentes) juntam a partir de 3.
  const iguais = new Map<string, ForaApi[]>();
  for (const f of ausencias) {
    const chave = `${f.inicio}|${f.fim ?? ""}|${f.grupo}`;
    iguais.set(chave, [...(iguais.get(chave) ?? []), f]);
  }
  const coletivas: LinhaDoMapa[] = [];
  const juntadas = new Set<string>();
  for (const [chave, lista] of iguais) {
    const pessoas = new Set(lista.map((f) => f.colaboradorId)).size;
    if (pessoas < MINIMO_PARA_JUNTAR) continue;
    for (const f of lista) juntadas.add(f.ausenciaId);
    const ordenadas = [...lista].sort(porNome);
    const todoODepartamento = ativos !== null && pessoas >= ativos;
    coletivas.push({
      tipo: "coletiva",
      chave,
      rotulo:
        todoODepartamento && lista[0]!.grupo === "ferias"
          ? "Férias coletivas"
          : `${plural(pessoas, "pessoa", "pessoas")} · ${ROTULO_DO_GRUPO[lista[0]!.grupo]}`,
      detalhe: ordenadas.map((f) => f.nome).join(", "),
      barras: [barra(ordenadas, dias)],
    });
  }
  coletivas.sort((a, b) =>
    a.barras[0]!.colunaInicial === b.barras[0]!.colunaInicial
      ? a.rotulo.localeCompare(b.rotulo, "pt-BR")
      : a.barras[0]!.colunaInicial - b.barras[0]!.colunaInicial,
  );

  const porPessoa = new Map<string, ForaApi[]>();
  for (const f of ausencias) {
    if (juntadas.has(f.ausenciaId)) continue;
    porPessoa.set(f.colaboradorId, [
      ...(porPessoa.get(f.colaboradorId) ?? []),
      f,
    ]);
  }
  const pessoas: LinhaDoMapa[] = [...porPessoa.values()]
    .map((lista) => {
      const ordenadas = [...lista].sort((a, b) =>
        a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0,
      );
      const f = ordenadas[0]!;
      return {
        tipo: "pessoa" as const,
        chave: f.colaboradorId,
        rotulo: f.nome,
        detalhe: f.cargo,
        barras: ordenadas.map((a) => barra([a], dias)),
      };
    })
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));

  return [...coletivas, ...pessoas];
}

/** O mapa do mês `AAAA-MM` com as ausências que o tocam. */
export function mapaDasAusencias(
  fora: readonly ForaApi[],
  departamentos: readonly DepartamentoDoQuadroApi[],
  mes: string,
  limitePct: number,
): MapaDasAusencias {
  const dias = diasDoMes(mes);
  const primeiro = dias[0]!;
  const ultimo = dias[dias.length - 1]!;
  const doMes = fora.filter((f) => tocaOMes(f, primeiro, ultimo));
  const ativosDe = new Map(departamentos.map((d) => [d.nome, d.ativos]));

  const porDepartamento = new Map<string, ForaApi[]>();
  for (const f of doMes) {
    const nome = f.departamento ?? SEM_DEPARTAMENTO;
    porDepartamento.set(nome, [...(porDepartamento.get(nome) ?? []), f]);
  }

  const grupos: GrupoDoMapa[] = [...porDepartamento]
    .map(([departamento, lista]) => {
      const ativos = ativosDe.get(departamento) ?? null;
      const limite =
        ativos === null ? null : limiteEmPessoas(ativos, limitePct);
      const porDia = contarPorDia(lista, dias);
      return {
        departamento,
        ativos,
        limite,
        pessoas: new Set(lista.map((f) => f.colaboradorId)).size,
        porDia,
        acimaNoDia: porDia.map((n) => limite !== null && n > limite),
        linhas: linhasDoDepartamento(lista, ativos, dias),
      };
    })
    .sort((a, b) => {
      if (a.departamento === SEM_DEPARTAMENTO) return 1;
      if (b.departamento === SEM_DEPARTAMENTO) return -1;
      return a.departamento.localeCompare(b.departamento, "pt-BR");
    });

  return {
    dias,
    foraNoDia: contarPorDia(doMes, dias),
    grupos,
    pessoasComAusencia: new Set(doMes.map((f) => f.colaboradorId)).size,
    totalDePessoas: departamentos.reduce((s, d) => s + d.ativos, 0),
  };
}

/** O título da contagem do dia no grupo: quantos, de quantos e o limite. */
export function tituloDaContagem(
  fora: number,
  ativos: number | null,
  limite: number | null,
  limitePct: number,
): string {
  if (ativos === null || limite === null) {
    return `${plural(fora, "pessoa", "pessoas")} fora`;
  }
  const acima = fora > limite;
  return `${fora} de ${plural(ativos, "pessoa", "pessoas")} fora · ${acima ? "acima do limite" : "limite"} de ${limite} (${limitePct}%)`;
}

// ------------------------------------------------------------ o resumo

/**
 * O dia da volta: o próximo dia útil depois do fim, pulando sábado, domingo
 * e os feriados que fecham o dia (os pontos facultativos são dias úteis).
 */
export function diaDaVolta(
  fim: string,
  feriados: readonly FeriadoApi[],
): { readonly dia: string; readonly feriados: readonly FeriadoApi[] } {
  const fechados = feriados.filter(ehFeriadoQueFecha);
  const pulados: FeriadoApi[] = [];
  let dia = somarDias(fim, 1);
  for (;;) {
    const doDia = fechados.filter((f) => f.data === dia);
    if (doDia.length > 0) pulados.push(...doDia);
    else if (!ehFimDeSemana(dia)) return { dia, feriados: pulados };
    dia = somarDias(dia, 1);
  }
}

function diasEntre(de: string, ate: string): number {
  const [a1, m1, d1] = de.split("-").map(Number) as [number, number, number];
  const [a2, m2, d2] = ate.split("-").map(Number) as [number, number, number];
  return Math.round(
    (Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000,
  );
}

export interface ResumoDaAusencia {
  readonly periodo: string;
  readonly diasCorridos: number | null;
  readonly volta: string | null;
  /** Os feriados pulados até a volta, quando há. */
  readonly observacaoDaVolta: string | null;
  /** O dia com mais gente do departamento fora durante a ausência. */
  readonly pico: {
    readonly pessoas: number;
    readonly dia: string;
    readonly ativos: number | null;
    readonly acima: boolean;
  } | null;
}

export function resumoDaAusencia(
  f: ForaApi,
  todas: readonly ForaApi[],
  departamentos: readonly DepartamentoDoQuadroApi[],
  limitePct: number,
  feriados: readonly FeriadoApi[],
): ResumoDaAusencia {
  const departamento = f.departamento ?? SEM_DEPARTAMENTO;
  const doDepartamento = todas.filter(
    (o) => (o.departamento ?? SEM_DEPARTAMENTO) === departamento,
  );
  // Sem data de volta, o pico vai até o fim do que se sabe do período.
  const ate =
    f.fim ??
    doDepartamento.reduce(
      (m, o) => ((o.fim ?? o.inicio) > m ? (o.fim ?? o.inicio) : m),
      f.inicio,
    );
  let pico: { pessoas: number; dia: string } | null = null;
  for (let dia = f.inicio; dia <= ate; dia = somarDias(dia, 1)) {
    const pessoas = new Set(
      doDepartamento
        .filter((o) => estaForaNoDia(o, dia))
        .map((o) => o.colaboradorId),
    ).size;
    if (pico === null || pessoas > pico.pessoas) pico = { pessoas, dia };
  }
  const ativos =
    departamentos.find((d) => d.nome === departamento)?.ativos ?? null;
  const volta = f.fim === null ? null : diaDaVolta(f.fim, feriados);
  const pulados = volta?.feriados ?? [];
  const nomes = pulados
    .map((h) => `${h.nome} (${formatarDiaCivil(h.data)})`)
    .join(", ");
  return {
    periodo: periodoDaAusencia(f.inicio, f.fim),
    diasCorridos: f.fim === null ? null : diasEntre(f.inicio, f.fim) + 1,
    volta: volta?.dia ?? null,
    observacaoDaVolta:
      pulados.length === 0
        ? null
        : `${pulados.length === 1 ? "Depois do feriado" : "Depois dos feriados"}: ${nomes}.`,
    pico:
      pico === null
        ? null
        : {
            ...pico,
            ativos,
            acima:
              ativos !== null &&
              pico.pessoas > limiteEmPessoas(ativos, limitePct),
          },
  };
}
