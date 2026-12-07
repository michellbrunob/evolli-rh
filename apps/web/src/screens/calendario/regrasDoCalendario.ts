/**
 * T234 — regras puras do Calendário do RH: datas da grade, janela de cada
 * visão, títulos e resumo do período, camadas e filtros, linhas da célula do
 * Mês (R-05), blocos da Lista (R-07), quem está fora e o limite do
 * departamento (R-09), o CSV da subtela Fora e as preferências (D13).
 *
 * Datas civis `AAAA-MM-DD` (fuso de negócio, já resolvido pelo servidor),
 * calculadas em UTC para não depender do fuso do navegador.
 */
import type {
  AniversarioApi,
  CamadaDoCalendario,
  DataDoMesApi,
  DepartamentoDoQuadroApi,
  EventoDoCalendarioApi,
  FeriadoApi,
  FimDeSemanaDaVisao,
  ForaApi,
  GrupoDaAusencia,
  ObrigacaoDoDpApi,
  PendenciaApi,
  PeriodoDoCalendarioApi,
  PrazoApi,
  PreferenciasDoCalendarioApi,
  TipoDoEvento,
  VisaoDoCalendario,
  VisibilidadeDoEvento,
} from "../../api/calendarioClient";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { plural } from "../../format/plural";
import { montarCsv, nomeDoArquivo } from "../dashboard/exportacao";
import {
  ROTULO_DO_TIPO,
  type TipoAusencia,
} from "../pessoas/ferias/tiposAusencia";

// ---------------------------------------------------------------- rótulos

export const CAMADAS: readonly {
  readonly id: CamadaDoCalendario;
  readonly rotulo: string;
}[] = [
  { id: "agenda", rotulo: "Agenda" },
  { id: "ausencias", rotulo: "Ausências" },
  { id: "prazos", rotulo: "Prazos" },
  { id: "aniversarios", rotulo: "Aniversários" },
  { id: "dp", rotulo: "Obrigações do DP" },
  { id: "datas", rotulo: "Feriados e datas" },
];

export const TODAS_AS_CAMADAS: readonly CamadaDoCalendario[] = CAMADAS.map(
  (c) => c.id,
);

export const VISOES: readonly {
  readonly id: VisaoDoCalendario;
  readonly rotulo: string;
}[] = [
  { id: "mes", rotulo: "Mês" },
  { id: "semana", rotulo: "Semana" },
  { id: "lista", rotulo: "Lista" },
  { id: "ausencias", rotulo: "Ausências" },
];

export const ROTULO_DO_TIPO_DE_EVENTO: Readonly<Record<TipoDoEvento, string>> =
  {
    reuniao: "Reunião",
    evento: "Evento",
    tarefa: "Tarefa",
  };

export const ROTULO_DE_QUEM_VE: Readonly<Record<VisibilidadeDoEvento, string>> =
  {
    privado: "Só eu",
    equipe: "Equipe de RH",
    empresa: "Toda a empresa",
  };

export const ROTULO_DO_GRUPO: Readonly<Record<GrupoDaAusencia, string>> = {
  ferias: "Férias",
  licenca: "Atestado e licença",
  afastamento: "Afastamento",
  folga: "Folga e banco de horas",
};

export const GRUPOS_DE_AUSENCIA: readonly GrupoDaAusencia[] = [
  "ferias",
  "licenca",
  "afastamento",
  "folga",
];

/** O tipo do módulo de Férias e ausências pelo nome; desconhecido, como veio. */
export function rotuloDoTipoDeAusencia(tipo: string): string {
  return ROTULO_DO_TIPO[tipo as TipoAusencia] ?? tipo;
}

/** Quem está sem departamento, nos grupos e no filtro. */
export const SEM_DEPARTAMENTO = "Sem departamento";

// ---------------------------------------------------------------- datas

const dois = (n: number) => String(n).padStart(2, "0");

function emUtc(dia: string): Date {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d));
}

function diaDe(data: Date): string {
  return `${data.getUTCFullYear()}-${dois(data.getUTCMonth() + 1)}-${dois(data.getUTCDate())}`;
}

export function somarDias(dia: string, n: number): string {
  const data = emUtc(dia);
  data.setUTCDate(data.getUTCDate() + n);
  return diaDe(data);
}

/** 0 = domingo … 6 = sábado. */
export function diaDaSemana(dia: string): number {
  return emUtc(dia).getUTCDay();
}

export function ehFimDeSemana(dia: string): boolean {
  const s = diaDaSemana(dia);
  return s === 0 || s === 6;
}

/** O primeiro dia da semana de `dia` (domingo ou segunda). */
export function inicioDaSemana(dia: string, inicioSemana: 0 | 1): string {
  const recuo = (diaDaSemana(dia) - inicioSemana + 7) % 7;
  return somarDias(dia, -recuo);
}

/** `AAAA-MM` do dia. */
export function mesDe(dia: string): string {
  return dia.slice(0, 7);
}

/** `AAAA-MM` somado de `n` meses. */
export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const data = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${data.getUTCFullYear()}-${dois(data.getUTCMonth() + 1)}`;
}

export function ultimoDiaDoMes(mes: string): string {
  return somarDias(`${somarMeses(mes, 1)}-01`, -1);
}

/** As semanas completas que cobrem o mês (5 ou 6 linhas de 7 dias). */
export function semanasDoMes(mes: string, inicioSemana: 0 | 1): string[][] {
  const primeiro = inicioDaSemana(`${mes}-01`, inicioSemana);
  const ultimo = ultimoDiaDoMes(mes);
  const semanas: string[][] = [];
  for (let inicio = primeiro; inicio <= ultimo; inicio = somarDias(inicio, 7)) {
    semanas.push(Array.from({ length: 7 }, (_, i) => somarDias(inicio, i)));
  }
  return semanas;
}

const DIAS_ABREVIADOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIAS_POR_EXTENSO = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

/** Os nomes das colunas da grade, a partir do início da semana. */
export function nomesDosDias(
  inicioSemana: 0 | 1,
): readonly { readonly curto: string; readonly longo: string }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const s = (i + inicioSemana) % 7;
    return { curto: DIAS_ABREVIADOS[s]!, longo: DIAS_POR_EXTENSO[s]! };
  });
}

export interface Janela {
  readonly de: string;
  readonly ate: string;
}

/** Dias da Lista a partir do dia escolhido (R-07). */
export const DIAS_DA_LISTA = 30;

/** A janela pedida ao servidor para cada visão (D4: até 62 dias). */
export function janelaDaVisao(
  visao: VisaoDoCalendario,
  ancora: string,
  inicioSemana: 0 | 1,
): Janela {
  if (visao === "lista") {
    return { de: ancora, ate: somarDias(ancora, DIAS_DA_LISTA - 1) };
  }
  if (visao === "semana") {
    const de = inicioDaSemana(ancora, inicioSemana);
    return { de, ate: somarDias(de, 6) };
  }
  const semanas = semanasDoMes(mesDe(ancora), inicioSemana);
  return { de: semanas[0]![0]!, ate: semanas[semanas.length - 1]![6]! };
}

/** Anterior / próximo: um mês, uma semana ou os próximos 30 dias. */
export function navegar(
  visao: VisaoDoCalendario,
  ancora: string,
  passo: -1 | 1,
): string {
  if (visao === "lista") return somarDias(ancora, passo * DIAS_DA_LISTA);
  if (visao === "semana") return somarDias(ancora, passo * 7);
  return `${somarMeses(mesDe(ancora), passo)}-01`;
}

// ---------------------------------------------------------------- títulos

export function maiuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** "dezembro de 2026" → ["dezembro", "2026"]. */
function mesEAno(mes: string): [string, string] {
  const [nome, ano] = formatarCompetenciaPorExtenso(mes).split(" de ");
  return [nome ?? "", ano ?? ""];
}

/** Os meses abreviados ("maio" fica inteiro). */
const MESES_ABREVIADOS = [
  "jan.",
  "fev.",
  "mar.",
  "abr.",
  "maio",
  "jun.",
  "jul.",
  "ago.",
  "set.",
  "out.",
  "nov.",
  "dez.",
];

function mesAbreviado(dia: string): string {
  return MESES_ABREVIADOS[Number(dia.split("-")[1]) - 1] ?? "";
}

/**
 * "7 – 13 de dezembro de 2026"; entre meses, abreviados ("30 de nov. – 6 de
 * dez. de 2026"); entre anos, com os dois anos.
 */
export function tituloDaSemana(de: string, ate: string): string {
  const [m2, a2] = mesEAno(mesDe(ate));
  const a1 = de.split("-")[0];
  const d1 = Number(de.split("-")[2]);
  const d2 = Number(ate.split("-")[2]);
  const c1 = mesAbreviado(de);
  const c2 = mesAbreviado(ate);
  if (a1 !== a2) return `${d1} de ${c1} de ${a1} – ${d2} de ${c2} de ${a2}`;
  if (mesDe(de) !== mesDe(ate))
    return `${d1} de ${c1} – ${d2} de ${c2} de ${a2}`;
  return `${d1} – ${d2} de ${m2} de ${a2}`;
}

/** O título da barra do período (R-03). */
export function tituloDoPeriodo(
  visao: VisaoDoCalendario,
  ancora: string,
  hoje: string,
  inicioSemana: 0 | 1,
): string {
  if (visao === "lista") {
    return ancora === hoje
      ? "A partir de hoje"
      : `A partir de ${formatarDiaCivil(ancora)}`;
  }
  if (visao === "semana") {
    const { de, ate } = janelaDaVisao("semana", ancora, inicioSemana);
    return tituloDaSemana(de, ate);
  }
  const mes = formatarCompetenciaPorExtenso(mesDe(ancora));
  return visao === "ausencias" ? `Ausências · ${mes}` : maiuscula(mes);
}

/** Feriados que fecham o dia (os pontos facultativos são dias úteis). */
export function ehFeriadoQueFecha(f: FeriadoApi): boolean {
  return f.tipo === "nacional" || f.tipo === "municipal";
}

/** Dias úteis do mês: sem sábados, domingos e feriados (R-03). */
export function diasUteisDoMes(
  mes: string,
  feriados: readonly FeriadoApi[],
): number {
  const fechados = new Set(
    feriados.filter(ehFeriadoQueFecha).map((f) => f.data),
  );
  const ultimo = ultimoDiaDoMes(mes);
  let total = 0;
  for (let dia = `${mes}-01`; dia <= ultimo; dia = somarDias(dia, 1)) {
    if (!ehFimDeSemana(dia) && !fechados.has(dia)) total += 1;
  }
  return total;
}

export interface ResumoDoPeriodo {
  readonly partes: readonly string[];
  /** A campanha de saúde do mês da âncora, com ícone na barra. */
  readonly campanha: string | null;
}

/** A linha de resumo sob o título (R-03): as partes e a campanha do mês. */
export function resumoDoPeriodo(
  visao: VisaoDoCalendario,
  ancora: string,
  periodo: PeriodoDoCalendarioApi | null,
): ResumoDoPeriodo {
  if (periodo === null) return { partes: [], campanha: null };
  // A API manda o número do mês (1 a 12) de cada mês que a janela toca.
  const numeroDoMes = Number(mesDe(ancora).split("-")[1]);
  const campanha =
    periodo.campanhas.find((c) => c.mes === numeroDoMes)?.titulo ?? null;
  const partes: string[] = [];
  if (visao === "mes") {
    const mes = mesDe(ancora);
    const [nome] = mesEAno(mes);
    partes.push(
      `1 – ${Number(ultimoDiaDoMes(mes).split("-")[2])} de ${nome}`,
      plural(diasUteisDoMes(mes, periodo.feriados), "dia útil", "dias úteis"),
    );
  } else if (visao === "lista") {
    partes.push(`Próximos ${DIAS_DA_LISTA} dias`);
  } else if (visao === "ausencias") {
    const mes = mesDe(ancora);
    const doMes = periodo.fora.filter(
      (f) =>
        f.inicio <= ultimoDiaDoMes(mes) &&
        (f.fim === null || f.fim >= `${mes}-01`),
    );
    const pessoas = new Set(doMes.map((f) => f.colaboradorId)).size;
    const departamentos = new Set(
      doMes.map((f) => f.departamento ?? SEM_DEPARTAMENTO),
    ).size;
    partes.push(
      pessoas === 0
        ? "Ninguém fora neste mês"
        : `${plural(pessoas, "pessoa", "pessoas")} em ${plural(departamentos, "departamento", "departamentos")}`,
    );
  }
  return { partes, campanha };
}

// ---------------------------------------------------------------- filtros

export interface FiltrosDoCalendario {
  /** Nomes dos departamentos (Fora, Prazos e Aniversários). */
  readonly departamentos: readonly string[];
  /** Só a Agenda. */
  readonly quemVe: readonly VisibilidadeDoEvento[];
}

export const SEM_FILTROS: FiltrosDoCalendario = {
  departamentos: [],
  quemVe: [],
};

export function contarFiltros(f: FiltrosDoCalendario): number {
  return f.departamentos.length + f.quemVe.length;
}

/** Busca sem acento e sem caixa. */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function casa(termo: string, ...campos: (string | null | undefined)[]) {
  if (termo === "") return true;
  return campos.some(
    (c) => typeof c === "string" && normalizarBusca(c).includes(termo),
  );
}

export interface DadosVisiveis {
  readonly eventos: readonly EventoDoCalendarioApi[];
  readonly fora: readonly ForaApi[];
  readonly prazos: readonly PrazoApi[];
  readonly aniversarios: readonly AniversarioApi[];
  readonly feriados: readonly FeriadoApi[];
  readonly dp: readonly ObrigacaoDoDpApi[];
  readonly datas: readonly DataDoMesApi[];
}

/**
 * O que aparece na tela: camadas desligadas somem; o filtro de departamento
 * vale para Fora, Prazos e Aniversários; Quem vê, só para a Agenda; a busca
 * (sem acento) vale para tudo.
 */
export function dadosVisiveis(
  periodo: PeriodoDoCalendarioApi,
  camadas: readonly CamadaDoCalendario[],
  filtros: FiltrosDoCalendario,
  busca: string,
): DadosVisiveis {
  const ligada = (c: CamadaDoCalendario) => camadas.includes(c);
  const termo = normalizarBusca(busca);
  const deps = new Set(filtros.departamentos);
  const doDepartamento = (d: string | null) =>
    deps.size === 0 || deps.has(d ?? SEM_DEPARTAMENTO);
  const visiveis = new Set(filtros.quemVe);
  return {
    eventos: ligada("agenda")
      ? periodo.eventos.filter(
          (e) =>
            (visiveis.size === 0 || visiveis.has(e.visibilidade)) &&
            casa(
              termo,
              e.titulo,
              e.local,
              ...e.participantes.map((p) => p.nome),
            ),
        )
      : [],
    fora: ligada("ausencias")
      ? periodo.fora.filter(
          (f) =>
            doDepartamento(f.departamento) &&
            casa(
              termo,
              f.nome,
              f.departamento,
              f.cargo,
              rotuloDoTipoDeAusencia(f.tipo),
            ),
        )
      : [],
    prazos: ligada("prazos")
      ? periodo.prazos.filter(
          (p) =>
            doDepartamento(p.departamento) &&
            casa(termo, p.titulo, p.nome, p.departamento),
        )
      : [],
    aniversarios: ligada("aniversarios")
      ? periodo.aniversarios.filter(
          (a) =>
            doDepartamento(a.departamento) &&
            casa(termo, a.nome, a.departamento, a.detalhe),
        )
      : [],
    feriados: ligada("datas")
      ? periodo.feriados.filter((f) => casa(termo, f.nome))
      : [],
    dp: ligada("dp") ? periodo.dp.filter((d) => casa(termo, d.titulo)) : [],
    datas: ligada("datas")
      ? periodo.datas.filter((d) => casa(termo, d.titulo))
      : [],
  };
}

// ---------------------------------------------------------------- o dia

/** A ausência cobre o dia (sem fim: sem data de volta). */
export function estaForaNoDia(f: ForaApi, dia: string): boolean {
  return f.inicio <= dia && (f.fim === null || f.fim >= dia);
}

/** Dia inteiro primeiro; depois pelo horário e pelo título. */
export function ordenarEventos(
  eventos: readonly EventoDoCalendarioApi[],
): EventoDoCalendarioApi[] {
  return [...eventos].sort((a, b) => {
    const ha = a.inicio ?? "";
    const hb = b.inicio ?? "";
    if (ha !== hb) return ha < hb ? -1 : 1;
    return a.titulo.localeCompare(b.titulo, "pt-BR");
  });
}

const porNome = <T extends { readonly nome: string }>(a: T, b: T) =>
  a.nome.localeCompare(b.nome, "pt-BR");

export interface DadosDoDia extends DadosVisiveis {
  readonly dia: string;
}

export function dadosDoDia(dados: DadosVisiveis, dia: string): DadosDoDia {
  return {
    dia,
    eventos: ordenarEventos(dados.eventos.filter((e) => e.data === dia)),
    fora: dados.fora.filter((f) => estaForaNoDia(f, dia)).sort(porNome),
    prazos: dados.prazos.filter((p) => p.data === dia),
    aniversarios: dados.aniversarios
      .filter((a) => a.data === dia)
      .sort(porNome),
    feriados: dados.feriados.filter((f) => f.data === dia),
    dp: dados.dp.filter((d) => d.data === dia),
    datas: dados.datas.filter((d) => d.data === dia),
  };
}

/** Pessoas distintas fora no dia. */
export function pessoasForaNoDia(dia: DadosDoDia): number {
  return new Set(dia.fora.map((f) => f.colaboradorId)).size;
}

export function diaVazio(dia: DadosDoDia): boolean {
  return (
    dia.eventos.length === 0 &&
    dia.fora.length === 0 &&
    dia.prazos.length === 0 &&
    dia.aniversarios.length === 0 &&
    dia.feriados.length === 0 &&
    dia.dp.length === 0 &&
    dia.datas.length === 0
  );
}

/** "2 eventos · 3 fora · 1 prazo" (R-07). */
export function resumoDoDia(dia: DadosDoDia): string {
  const partes: string[] = [];
  const n = dia.eventos.length;
  if (n > 0) partes.push(plural(n, "evento", "eventos"));
  const fora = pessoasForaNoDia(dia);
  if (fora > 0) partes.push(`${fora} fora`);
  if (dia.prazos.length > 0)
    partes.push(plural(dia.prazos.length, "prazo", "prazos"));
  if (dia.aniversarios.length > 0)
    partes.push(plural(dia.aniversarios.length, "aniversário", "aniversários"));
  if (dia.dp.length > 0)
    partes.push(plural(dia.dp.length, "obrigação do DP", "obrigações do DP"));
  if (dia.datas.length > 0)
    partes.push(plural(dia.datas.length, "data", "datas"));
  return partes.join(" · ");
}

/** Horário do evento: "09:00 – 10:00", "09:00" ou "Dia inteiro". */
export function horarioDoEvento(e: EventoDoCalendarioApi): string {
  if (e.inicio === null) return "Dia inteiro";
  return e.fim ? `${e.inicio} – ${e.fim}` : e.inicio;
}

// ---------------------------------------------------------------- Mês

/** Linhas por dia na célula do Mês (R-05). */
export const LINHAS_POR_DIA = 5;

export type CamadaDaLinha = "fora" | "prazos" | "aniversarios" | "dp" | "datas";

export type LinhaDaCelula =
  | {
      readonly tipo: "evento";
      readonly evento: EventoDoCalendarioApi;
      readonly hora: string | null;
      readonly texto: string;
    }
  | {
      readonly tipo: "mais-eventos";
      readonly quantidade: number;
      readonly texto: string;
    }
  | {
      readonly tipo: CamadaDaLinha;
      readonly quantidade: number;
      readonly texto: string;
    }
  | {
      readonly tipo: "mais";
      readonly quantidade: number;
      readonly texto: string;
    };

function linhaDeGrupo(
  tipo: CamadaDaLinha,
  quantidade: number,
  um: string,
  varios: string,
): LinhaDaCelula | null {
  if (quantidade === 0) return null;
  return { tipo, quantidade, texto: quantidade === 1 ? um : varios };
}

/**
 * As linhas da célula, até `max`: os eventos com hora (os que não cabem
 * viram "+N eventos"), uma linha de Fora (o nome, se for uma pessoa; "Fora
 * N", se forem várias), prazos, aniversários, DP e datas. Com eventos, ao
 * menos uma linha é deles; as camadas que não couberem viram "+N mais".
 */
export function linhasDaCelula(
  dia: DadosDoDia,
  max: number = LINHAS_POR_DIA,
): LinhaDaCelula[] {
  const pessoasFora = [...new Map(dia.fora.map((f) => [f.colaboradorId, f]))]
    .length;
  const grupos = [
    linhaDeGrupo(
      "fora",
      pessoasFora,
      dia.fora[0]?.nome ?? "",
      `Fora ${pessoasFora}`,
    ),
    linhaDeGrupo(
      "prazos",
      dia.prazos.length,
      dia.prazos[0]?.titulo ?? "",
      plural(dia.prazos.length, "prazo", "prazos"),
    ),
    linhaDeGrupo(
      "aniversarios",
      dia.aniversarios.length,
      dia.aniversarios[0]?.nome ?? "",
      plural(dia.aniversarios.length, "aniversário", "aniversários"),
    ),
    linhaDeGrupo(
      "dp",
      dia.dp.length,
      dia.dp[0]?.titulo ?? "",
      plural(dia.dp.length, "obrigação do DP", "obrigações do DP"),
    ),
    linhaDeGrupo(
      "datas",
      dia.datas.length,
      dia.datas[0]?.titulo ?? "",
      plural(dia.datas.length, "data", "datas"),
    ),
  ].filter((l): l is LinhaDaCelula => l !== null);

  const reservaDosEventos = dia.eventos.length > 0 ? 1 : 0;
  let visiveis = grupos;
  let restantes = 0;
  if (grupos.length + reservaDosEventos > max) {
    visiveis = grupos.slice(0, Math.max(0, max - reservaDosEventos - 1));
    restantes = grupos
      .slice(visiveis.length)
      .reduce((s, l) => s + (l.tipo === "evento" ? 1 : l.quantidade), 0);
  }

  const espaco = max - visiveis.length - (restantes > 0 ? 1 : 0);
  const linhas: LinhaDaCelula[] = [];
  const eventos = dia.eventos;
  const cabem =
    eventos.length <= espaco ? eventos.length : Math.max(0, espaco - 1);
  for (const evento of eventos.slice(0, cabem)) {
    linhas.push({
      tipo: "evento",
      evento,
      hora: evento.inicio,
      texto: evento.titulo,
    });
  }
  if (cabem < eventos.length) {
    const n = eventos.length - cabem;
    linhas.push({
      tipo: "mais-eventos",
      quantidade: n,
      texto: `+${plural(n, "evento", "eventos")}`,
    });
  }
  linhas.push(...visiveis);
  if (restantes > 0) {
    linhas.push({
      tipo: "mais",
      quantidade: restantes,
      texto: `+${restantes} mais`,
    });
  }
  return linhas;
}

/** O nome dos feriados do dia, ao lado do número. */
export function nomeDosFeriados(dia: DadosDoDia): string {
  return dia.feriados.map((f) => f.nome).join(" · ");
}

// ---------------------------------------------------------------- Lista

export interface BlocoDaLista {
  readonly dados: DadosDoDia;
  readonly resumo: string;
  readonly ehHoje: boolean;
  readonly passado: boolean;
}

/** Um bloco por dia com algo, nos `DIAS_DA_LISTA` dias a partir de `de`. */
export function blocosDaLista(
  dados: DadosVisiveis,
  de: string,
  hoje: string,
  /** T234 — no celular, o bloco de hoje fica mesmo vazio (se estiver na janela). */
  opcoes: { readonly sempreHoje?: boolean } = {},
): BlocoDaLista[] {
  const blocos: BlocoDaLista[] = [];
  for (let i = 0; i < DIAS_DA_LISTA; i += 1) {
    const dia = somarDias(de, i);
    const doDia = dadosDoDia(dados, dia);
    if (diaVazio(doDia) && !(opcoes.sempreHoje === true && dia === hoje)) {
      continue;
    }
    blocos.push({
      dados: doDia,
      resumo: resumoDoDia(doDia),
      ehHoje: dia === hoje,
      passado: dia < hoje,
    });
  }
  return blocos;
}

/** O evento já passou (hoje: terminou — ou começou, sem fim — antes de agora). */
export function eventoPassado(
  e: EventoDoCalendarioApi,
  hoje: string,
  agora: string,
): boolean {
  if (e.data < hoje) return true;
  if (e.data > hoje) return false;
  const marco = e.fim ?? e.inicio;
  return marco !== null && marco <= agora;
}

/**
 * Onde entra a linha "Agora" na agenda de hoje: antes do primeiro evento com
 * horário que ainda não começou (os de dia inteiro ficam acima dela).
 */
export function posicaoDoAgora(
  eventos: readonly EventoDoCalendarioApi[],
  agora: string,
): number {
  const i = eventos.findIndex((e) => e.inicio !== null && e.inicio > agora);
  return i === -1 ? eventos.length : i;
}

// ---------------------------------------------------------------- Fora e limite

/**
 * O limite do departamento em pessoas: o percentual dos ativos, arredondado
 * para baixo, e no mínimo 1 (R-08).
 */
export function limiteEmPessoas(ativos: number, limitePct: number): number {
  return Math.max(1, Math.floor((ativos * limitePct) / 100));
}

/** O departamento passa (estritamente) do limite em pessoas. */
export function acimaDoLimite(
  fora: number,
  ativos: number,
  limitePct: number,
): boolean {
  return ativos > 0 && fora > limiteEmPessoas(ativos, limitePct);
}

export interface GrupoDeFora {
  readonly departamento: string;
  readonly pessoas: readonly ForaApi[];
  /** Pessoas distintas. */
  readonly quantidade: number;
  /** Ativos do departamento; `null` quando o quadro não o traz. */
  readonly ativos: number | null;
  readonly acima: boolean;
}

/** Quem está fora, por departamento (nome; "Sem departamento" no fim). */
export function gruposDeFora(
  pessoas: readonly ForaApi[],
  departamentos: readonly DepartamentoDoQuadroApi[],
  limitePct: number,
): GrupoDeFora[] {
  const porDepartamento = new Map<string, ForaApi[]>();
  for (const p of pessoas) {
    const nome = p.departamento ?? SEM_DEPARTAMENTO;
    const lista = porDepartamento.get(nome) ?? [];
    lista.push(p);
    porDepartamento.set(nome, lista);
  }
  const ativosDe = new Map(departamentos.map((d) => [d.nome, d.ativos]));
  return [...porDepartamento]
    .map(([departamento, lista]) => {
      const quantidade = new Set(lista.map((p) => p.colaboradorId)).size;
      const ativos = ativosDe.get(departamento) ?? null;
      return {
        departamento,
        pessoas: [...lista].sort(porNome),
        quantidade,
        ativos,
        acima: ativos !== null && acimaDoLimite(quantidade, ativos, limitePct),
      };
    })
    .sort((a, b) => {
      if (a.departamento === SEM_DEPARTAMENTO) return 1;
      if (b.departamento === SEM_DEPARTAMENTO) return -1;
      return a.departamento.localeCompare(b.departamento, "pt-BR");
    });
}

/** Ativos considerados no "de N" do Dia (só os departamentos filtrados). */
export function ativosConsiderados(
  departamentos: readonly DepartamentoDoQuadroApi[],
  filtros: FiltrosDoCalendario,
): number {
  const deps = new Set(filtros.departamentos);
  return departamentos
    .filter((d) => deps.size === 0 || deps.has(d.nome))
    .reduce((s, d) => s + d.ativos, 0);
}

/** A subtela Fora: busca por pessoa ou departamento e o tipo escolhido. */
export function filtrarFora(
  pessoas: readonly ForaApi[],
  busca: string,
  grupo: GrupoDaAusencia | null,
): ForaApi[] {
  const termo = normalizarBusca(busca);
  return pessoas.filter(
    (p) =>
      (grupo === null || p.grupo === grupo) &&
      casa(termo, p.nome, p.departamento ?? SEM_DEPARTAMENTO),
  );
}

export function contagemPorGrupo(
  pessoas: readonly ForaApi[],
): Readonly<Record<GrupoDaAusencia, number>> {
  const total: Record<GrupoDaAusencia, number> = {
    ferias: 0,
    licenca: 0,
    afastamento: 0,
    folga: 0,
  };
  for (const p of pessoas) total[p.grupo] += 1;
  return total;
}

/** Pessoas por vez em cada grupo da subtela Fora ("Mostrar mais"). */
export const PESSOAS_POR_VEZ = 20;

/** O CSV da subtela Fora: BOM, ponto e vírgula (R-09). */
export function csvDoFora(pessoas: readonly ForaApi[]): string {
  return montarCsv(
    ["Nome", "Cargo", "Departamento", "Tipo", "Início", "Fim"],
    [...pessoas]
      .sort(porNome)
      .map((p) => [
        p.nome,
        p.cargo,
        p.departamento ?? SEM_DEPARTAMENTO,
        rotuloDoTipoDeAusencia(p.tipo),
        formatarDiaCivil(p.inicio),
        p.fim === null ? "Sem data de volta" : formatarDiaCivil(p.fim),
      ]),
  );
}

export function nomeDoCsvDoFora(dia: string): string {
  return nomeDoArquivo(["fora", dia], "csv");
}

// ---------------------------------------------------------------- Pendências

/** O número do botão Pendências: vencidas ainda não resolvidas. */
export function contarVencidas(itens: readonly PendenciaApi[]): number {
  return itens.filter((i) => i.vencida && i.situacao !== "resolvida").length;
}

// ---------------------------------------------------------------- preferências

export const PREFERENCIAS_PADRAO: PreferenciasDoCalendarioApi = {
  visao: "mes",
  camadas: TODAS_AS_CAMADAS,
  fimDeSemana: "auto",
  inicioSemana: 0,
};

const FINS_DE_SEMANA: readonly FimDeSemanaDaVisao[] = [
  "auto",
  "sempre",
  "esconder",
];

/** Confere o que veio (servidor ou navegador); o inválido volta ao padrão. */
export function conferirPreferencias(
  valor: unknown,
): PreferenciasDoCalendarioApi {
  if (typeof valor !== "object" || valor === null) return PREFERENCIAS_PADRAO;
  const v = valor as Record<string, unknown>;
  const visao = VISOES.some((x) => x.id === v.visao)
    ? (v.visao as VisaoDoCalendario)
    : PREFERENCIAS_PADRAO.visao;
  const camadas = Array.isArray(v.camadas)
    ? TODAS_AS_CAMADAS.filter((c) => (v.camadas as unknown[]).includes(c))
    : PREFERENCIAS_PADRAO.camadas;
  const fimDeSemana = FINS_DE_SEMANA.includes(v.fimDeSemana as never)
    ? (v.fimDeSemana as FimDeSemanaDaVisao)
    : PREFERENCIAS_PADRAO.fimDeSemana;
  const inicioSemana = v.inicioSemana === 1 ? 1 : 0;
  return { visao, camadas, fimDeSemana, inicioSemana };
}

export function chaveDasPreferencias(empresa: string | null): string {
  return `evolli:calendario:preferencias:${empresa ?? "sem-empresa"}`;
}

export function lerPreferenciasLocais(
  empresa: string | null,
): PreferenciasDoCalendarioApi | null {
  try {
    const texto = window.localStorage.getItem(chaveDasPreferencias(empresa));
    return texto === null ? null : conferirPreferencias(JSON.parse(texto));
  } catch {
    return null;
  }
}

export function guardarPreferenciasLocais(
  empresa: string | null,
  preferencias: PreferenciasDoCalendarioApi,
): void {
  try {
    window.localStorage.setItem(
      chaveDasPreferencias(empresa),
      JSON.stringify(preferencias),
    );
  } catch {
    // Navegador sem armazenamento: o servidor guarda.
  }
}
