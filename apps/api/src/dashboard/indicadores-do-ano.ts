import type {
  StatusPesquisa,
  TipoMovimentacao,
  TipoVinculo,
} from "@prisma/client";
import { arredondar, suprimirGrupos } from "../pesquisas/calculo-resultados";
import {
  diasCorridos,
  direitoDoTipo,
  ehDiaUtil,
  periodosAquisitivos,
  regraDeFeriasDoTipo,
  somarDias,
  somarMeses,
  type AusenciaDoSaldo,
  type Dia,
  type ReinicioDoSaldo,
} from "../pessoas/ausencias/calculo-ausencias";

/**
 * T223 — a fonte única dos indicadores do ano (D4). Função PURA: recebe o
 * que a leitura do banco trouxe da empresa ativa (`leitura-do-ano.ts`) e
 * devolve todos os números do relatório, já com as regras de sigilo (R-11),
 * de "—" no lugar de zero (R-10) e de coerência entre páginas (R-12). O PDF
 * só desenha o que sai daqui; as abas do Dashboard podem ler a mesma fonte
 * depois.
 *
 * ## Regras
 *
 * - Pessoa ativa no FIM do dia `d`: admitida até `d` e sem desligamento
 *   efetivado até `d`. Assim, ativos no fim do mês = mês anterior +
 *   entradas - saídas, sempre (contagem por vínculo efetivado).
 * - Turnover do mês: saídas ÷ média de ativos (início e fim do mês); do ano:
 *   saídas ÷ média mensal de ativos.
 * - Sigilo: grupo com menos de `MINIMO_DO_GRUPO` pessoas não aparece pelo
 *   nome — fica junto dos outros grupos pequenos, com a proteção do grupo
 *   menor das pesquisas (`suprimirGrupos`). Célula de pirâmide com 1 ou 2
 *   pessoas fica `null`.
 * - Sem dado não é zero: o indicador vem com `valor: null` e o motivo.
 */

export const MINIMO_DO_GRUPO = 3;

export interface PeriodoDoRelatorio {
  readonly ano: number;
  /** `AAAA-01-01`. */
  readonly inicio: Dia;
  /** Hoje (ano corrente) ou `AAAA-12-31` (ano encerrado). */
  readonly fim: Dia;
  /** Meses do período: até o de hoje no ano corrente, 12 no encerrado. */
  readonly meses: number;
  readonly ateHoje: boolean;
}

/** O período do ano pedido; `null` para ano futuro (nada a relatar). */
export function periodoDoRelatorio(
  ano: number,
  hoje: Dia,
): PeriodoDoRelatorio | null {
  const anoDeHoje = Number(hoje.slice(0, 4));
  if (ano > anoDeHoje) return null;
  const ateHoje = ano === anoDeHoje;
  return {
    ano,
    inicio: `${ano}-01-01`,
    fim: ateHoje ? hoje : `${ano}-12-31`,
    meses: ateHoje ? Number(hoje.slice(5, 7)) : 12,
    ateHoje,
  };
}

export interface Indicador {
  readonly valor: number | null;
  /** Por que não há valor (R-10); `null` quando há. */
  readonly motivo: string | null;
}

export const comValor = (valor: number): Indicador => ({
  valor: arredondar(valor),
  motivo: null,
});
export const semValor = (motivo: string): Indicador => ({
  valor: null,
  motivo,
});

export interface Grupo {
  readonly id: string;
  readonly nome: string;
}

/** O que a leitura entrega de cada vínculo efetivado da empresa. */
export interface VinculoDoAno {
  readonly id: string;
  readonly colaboradorId: string;
  readonly tipo: TipoVinculo;
  /** Dia da admissão efetivada. */
  readonly admissao: Dia;
  /** Dia do desligamento efetivado (`null` = segue no time). */
  readonly desligamento: Dia | null;
  /** Lotação no fim do período (ou a última, para quem saiu). */
  readonly departamento: Grupo | null;
  readonly unidade: Grupo | null;
  /** T247 (AJ-22) — para a distribuição do Dashboard. */
  readonly centroDeCusto: Grupo | null;
  readonly area: Grupo | null;
  readonly cargo: Grupo | null;
  readonly nivel: string | null;
  /** O colaborador gestor direto (contrato do vínculo). */
  readonly gestorColaboradorId: string | null;
  /** Salário do cadastro vigente no fim do período. */
  readonly salario: number | null;
  readonly nascimento: Dia | null;
  /** O gênero da ficha (`generoDoCadastro`): feminino, masculino, outro… */
  readonly sexo: string | null;
  readonly escolaridade: string | null;
}

export interface MovimentoDoAno {
  readonly tipo: Extract<
    TipoMovimentacao,
    "transferencia_organizacional" | "mudanca_cargo"
  >;
  readonly promocao: boolean;
  readonly vigencia: Dia;
}

export interface AusenciaDoAno extends AusenciaDoSaldo {
  readonly vinculoId: string;
}

export interface ReinicioDoAno extends ReinicioDoSaldo {
  readonly vinculoId: string;
}

export interface BeneficioDoAno {
  readonly nome: string;
  readonly categoria: string;
  /** Pessoas no benefício no fim do período. */
  readonly pessoas: number;
}

export type FamiliaDePesquisa = "clima" | "enps" | "nr1" | "saude_financeira";

export interface PesquisaDoAno {
  readonly familia: FamiliaDePesquisa;
  readonly status: StatusPesquisa;
  readonly respostas: number;
  /** `null` na anônima (sem lista de participantes). */
  readonly participantes: number | null;
  readonly minimo: number;
  /** Já `null` abaixo do mínimo de respostas (sigilo da pesquisa). */
  readonly enps: number | null;
  /** Média geral 0–10, já `null` abaixo do mínimo. */
  readonly mediaGeral: number | null;
}

export interface EntradaDoAno {
  readonly periodo: PeriodoDoRelatorio;
  readonly hoje: Dia;
  readonly vinculos: readonly VinculoDoAno[];
  readonly movimentos: readonly MovimentoDoAno[];
  readonly ausencias: readonly AusenciaDoAno[];
  readonly reinicios: readonly ReinicioDoAno[];
  readonly beneficios: readonly BeneficioDoAno[];
  readonly pesquisas: readonly PesquisaDoAno[];
}

// ---------------------------------------------------------------------------
// Distribuições com sigilo

export interface ParteDaDistribuicao {
  /** O id do grupo (vazio nas partes juntas e sem dado). */
  readonly id: string;
  readonly rotulo: string;
  readonly pessoas: number;
  /** Inteiro; todas as partes somam 100 (maior resto). */
  readonly percentual: number;
}

export interface Distribuicao {
  readonly total: number;
  /** Grupos com o mínimo de pessoas, do maior para o menor. */
  readonly itens: readonly ParteDaDistribuicao[];
  /** Os grupos pequenos, juntos (nenhum nome). */
  readonly agrupados:
    (ParteDaDistribuicao & { readonly grupos: number }) | null;
  /** Quem não tem o campo preenchido. */
  readonly semDado: ParteDaDistribuicao | null;
}

/** Percentuais inteiros que somam 100 (método do maior resto). */
export function percentuaisQueFecham(valores: readonly number[]): number[] {
  const total = valores.reduce((s, v) => s + v, 0);
  if (total <= 0) return valores.map(() => 0);
  const exatos = valores.map((v) => (v / total) * 100);
  const base = exatos.map((e) => Math.floor(e));
  let falta = 100 - base.reduce((s, v) => s + v, 0);
  const ordem = exatos
    .map((e, i) => ({ i, resto: e - Math.floor(e) }))
    .sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (const o of ordem) {
    if (falta <= 0) break;
    base[o.i]! += 1;
    falta -= 1;
  }
  return base;
}

export const ROTULO_DOS_AGRUPADOS = "Grupos pequenos";

/**
 * Conta pessoas por grupo, com o sigilo: grupos abaixo do mínimo (e o menor
 * visível, quando só um grupo ficaria escondido) vão juntos, sem nome.
 */
export function distribuir(
  valores: readonly (Grupo | null)[],
  rotuloSemDado: string,
  opcoes: {
    readonly minimo?: number;
    /** Ordem fixa dos grupos (ids); sem ela, do maior para o menor. */
    readonly ordem?: readonly string[];
  } = {},
): Distribuicao {
  const minimo = opcoes.minimo ?? MINIMO_DO_GRUPO;
  const ordem = opcoes.ordem;
  const contagem = new Map<string, { nome: string; pessoas: number }>();
  let semDado = 0;
  for (const v of valores) {
    if (!v) {
      semDado += 1;
      continue;
    }
    const atual = contagem.get(v.id);
    if (atual) atual.pessoas += 1;
    else contagem.set(v.id, { nome: v.nome, pessoas: 1 });
  }
  const grupos = [...contagem].map(([id, g]) => ({
    id,
    nome: g.nome,
    respostas: g.pessoas,
  }));
  const motivo = suprimirGrupos(grupos, semDado, minimo);
  const visiveis = grupos
    .filter((g) => motivo.get(g.id) === null)
    .sort((a, b) =>
      ordem
        ? ordem.indexOf(a.id) - ordem.indexOf(b.id)
        : b.respostas - a.respostas || a.nome.localeCompare(b.nome, "pt-BR"),
    );
  const ocultos = grupos.filter((g) => motivo.get(g.id) !== null);
  const pessoasOcultas = ocultos.reduce((s, g) => s + g.respostas, 0);
  const partes = [...visiveis.map((g) => g.respostas), pessoasOcultas, semDado];
  const pct = percentuaisQueFecham(partes);
  return {
    total: valores.length,
    itens: visiveis.map((g, i) => ({
      id: g.id,
      rotulo: g.nome,
      pessoas: g.respostas,
      percentual: pct[i]!,
    })),
    agrupados:
      ocultos.length > 0
        ? {
            id: "",
            rotulo: ROTULO_DOS_AGRUPADOS,
            grupos: ocultos.length,
            pessoas: pessoasOcultas,
            percentual: pct[visiveis.length]!,
          }
        : null,
    semDado:
      semDado > 0
        ? {
            id: "",
            rotulo: rotuloSemDado,
            pessoas: semDado,
            percentual: pct[visiveis.length + 1]!,
          }
        : null,
  };
}

/** Contagem de uma célula com sigilo: 1 ou 2 pessoas viram `null`. */
export function celulaComSigilo(
  n: number,
  minimo = MINIMO_DO_GRUPO,
): number | null {
  return n > 0 && n < minimo ? null : n;
}

// ---------------------------------------------------------------------------
// Datas

function ultimoDiaDoMes(ano: number, mes: number): Dia {
  const d = new Date(Date.UTC(ano, mes + 1, 0));
  return d.toISOString().slice(0, 10);
}

function inicioDoMes(ano: number, mes: number): Dia {
  return `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
}

/** Ativo no fim do dia `d`. */
export function ativoNoFimDe(v: VinculoDoAno, d: Dia): boolean {
  return v.admissao <= d && (v.desligamento === null || v.desligamento > d);
}

/** Ativo durante o dia `d` (para os dias úteis possíveis). */
function ativoNoDia(v: VinculoDoAno, d: Dia): boolean {
  return v.admissao <= d && (v.desligamento === null || v.desligamento >= d);
}

function idadeEm(nascimento: Dia, d: Dia): number {
  let idade = Number(d.slice(0, 4)) - Number(nascimento.slice(0, 4));
  if (d.slice(5) < nascimento.slice(5)) idade -= 1;
  return idade;
}

function anosEntre(inicio: Dia, fim: Dia): number {
  return diasCorridos(inicio, fim) / 365.25;
}

/** T247 (AJ-22) — a mediana do salário em cada nível, com sigilo. */
function salarioPorNivel(ativos: readonly VinculoDoAno[]): {
  porNivel: SalarioDoNivel[];
  niveisAgrupados: number;
} {
  const porNivel = new Map<string, VinculoDoAno[]>();
  for (const v of ativos) {
    if (v.salario === null || v.salario <= 0) continue;
    const rotulo = v.nivel?.trim() || "Sem nível";
    porNivel.set(rotulo, [...(porNivel.get(rotulo) ?? []), v]);
  }
  const doSexo = (lista: VinculoDoAno[], sexo: string, nome: string) => {
    const s = lista.filter((v) => v.sexo === sexo).map((v) => v.salario!);
    return s.length >= MINIMO_DO_GRUPO
      ? comValor(mediana(s))
      : semValor(`menos de 3 ${nome} no nível`);
  };
  const visiveis = [...porNivel.entries()].filter(
    ([, l]) => l.length >= MINIMO_DO_GRUPO,
  );
  return {
    porNivel: visiveis
      .map(([rotulo, l]) => ({
        rotulo,
        pessoas: l.length,
        mediana: comValor(mediana(l.map((v) => v.salario!))),
        mulheres: doSexo(l, "feminino", "mulheres"),
        homens: doSexo(l, "masculino", "homens"),
      }))
      .sort(
        (a, b) =>
          (a.mediana.valor ?? 0) - (b.mediana.valor ?? 0) ||
          a.rotulo.localeCompare(b.rotulo),
      ),
    niveisAgrupados: porNivel.size - visiveis.length,
  };
}

function media(valores: readonly number[]): number {
  return valores.reduce((s, v) => s + v, 0) / valores.length;
}

function mediana(valores: readonly number[]): number {
  const o = [...valores].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
}

const pct = (parte: number, todo: number) => (parte / todo) * 100;

// ---------------------------------------------------------------------------
// Saída

export interface MesDoQuadro {
  readonly mes: number;
  readonly entradas: number;
  readonly saidas: number;
  readonly ativosNoFim: number;
  readonly turnover: Indicador;
}

export interface FaixaContada {
  readonly rotulo: string;
  readonly pessoas: number;
}

export interface FaixaDaPiramide {
  readonly rotulo: string;
  /** `null` = 1 ou 2 pessoas (sigilo). */
  readonly feminino: number | null;
  readonly masculino: number | null;
}

export interface TrimestreDeRetencao {
  readonly trimestre: number;
  readonly admitidos: number;
  readonly ficaram: number;
  readonly taxa: Indicador;
}

export interface SalarioDoNivel {
  readonly rotulo: string;
  readonly pessoas: number;
  readonly mediana: Indicador;
  readonly mulheres: Indicador;
  readonly homens: Indicador;
}

export interface LinhaPorDepartamento {
  readonly rotulo: string;
  readonly pessoas: number;
  readonly saidas: number;
  readonly turnover: Indicador;
}

export interface CampoDoCadastro {
  readonly campo: CampoConferido;
  readonly rotulo: string;
  readonly preenchidos: number;
  readonly total: number;
}

export type CampoConferido =
  | "nascimento"
  | "sexo"
  | "escolaridade"
  | "departamento"
  | "cargo"
  | "unidade"
  | "gestor"
  | "nivel"
  | "salario";

export type EstadoDaPesquisa =
  "aplicada" | "sem_respostas_suficientes" | "nao_aplicada";

export interface ResumoDaPesquisa {
  readonly familia: FamiliaDePesquisa;
  readonly estado: EstadoDaPesquisa;
  readonly pesquisas: number;
  readonly respostas: number;
  /** Adesão (%) da pesquisa usada; `null` na anônima ou sem pesquisa. */
  readonly adesao: Indicador;
  /** eNPS (−100 a 100) na família eNPS; média geral (0–10) nas outras. */
  readonly resultado: Indicador;
}

export type Selo =
  | { readonly tipo: "completo" }
  | { readonly tipo: "parcial" }
  | { readonly tipo: "aguardando" }
  | { readonly tipo: "pesquisas"; readonly aFazer: number };

export type Capitulo =
  "visaoGeral" | "pessoas" | "movimentacao" | "remuneracao" | "climaESaude";

export interface IndicadoresDoAno {
  readonly periodo: PeriodoDoRelatorio;
  readonly quadro: {
    readonly ativosNoInicio: number;
    readonly ativosNoFim: number;
    readonly entradas: number;
    readonly saidas: number;
    readonly saldo: number;
    readonly porMes: readonly MesDoQuadro[];
    readonly mediaDeAtivos: Indicador;
    /** Variação (%) de ativos entre 1º de janeiro e o fim. */
    readonly crescimento: Indicador;
  };
  readonly distribuicoes: {
    readonly departamento: Distribuicao;
    readonly tipoVinculo: Distribuicao;
    readonly unidade: Distribuicao;
    readonly centroDeCusto: Distribuicao;
    readonly area: Distribuicao;
  };
  readonly retrato: {
    readonly sexo: Distribuicao;
    readonly idadeMedia: Indicador;
    /** T264 — a menor e a maior idade; `null` com menos de 3 datas. */
    readonly idadeMinima: number | null;
    readonly idadeMaxima: number | null;
    readonly comNascimento: number;
    readonly piramide: readonly FaixaDaPiramide[];
    /** Pessoas com nascimento fora de feminino/masculino (ou sem gênero). */
    readonly piramideOutros: number;
    readonly geracoes: Distribuicao;
    readonly escolaridade: Distribuicao;
    readonly comEnsinoSuperior: Indicador;
  };
  readonly tempoDeCasa: {
    readonly mediaAnos: Indicador;
    readonly medianaAnos: Indicador;
    readonly faixas: readonly FaixaContada[];
    readonly maisDeDoisAnos: Indicador;
  };
  readonly gestao: {
    readonly gestores: number;
    readonly mediaPorGestor: Indicador;
    readonly maiorTime: Indicador;
    readonly semGestor: number;
    readonly mulheresNaGestao: Indicador;
    readonly mulheresPorNivel: readonly {
      readonly rotulo: string;
      readonly pessoas: number;
      readonly mulheres: Indicador;
    }[];
    readonly niveisAgrupados: number;
  };
  readonly cadastro: {
    readonly pessoas: number;
    readonly campos: readonly CampoDoCadastro[];
    readonly percentual: Indicador;
    readonly vazios: number;
  };
  readonly completar: readonly {
    readonly campo: CampoConferido;
    readonly rotulo: string;
    readonly faltam: number;
  }[];
  readonly movimentacao: {
    readonly turnoverAnual: Indicador;
    readonly porDepartamento: {
      readonly itens: readonly LinhaPorDepartamento[];
      readonly agrupados: (LinhaPorDepartamento & { grupos: number }) | null;
      readonly semDepartamento: LinhaPorDepartamento | null;
    };
    readonly saidasPorTempoDeCasa: readonly FaixaContada[];
    readonly saidasAntesDe90Dias: Indicador;
    readonly retencao: readonly TrimestreDeRetencao[];
    readonly retencao90: Indicador;
    readonly transferencias: number;
    readonly mudancasDeCargo: number;
    readonly promocoes: number;
  };
  readonly remuneracao: {
    readonly comSalario: number;
    readonly semSalario: number;
    readonly mediana: Indicador;
    readonly faixas: Distribuicao;
    readonly beneficios: readonly {
      readonly nome: string;
      readonly categoria: string;
      /** `null` = 1 ou 2 pessoas (sigilo). */
      readonly pessoas: number | null;
    }[];
    readonly promocoes: number;
    /**
     * T247 (AJ-22) — mediana do salário por nível (só com 3 ou mais
     * salários), e de mulheres e de homens no nível (só com 3 de cada).
     */
    readonly porNivel: readonly SalarioDoNivel[];
    /** Níveis com menos de 3 salários (escondidos). */
    readonly niveisAgrupados: number;
  };
  readonly ferias: {
    readonly elegiveis: number;
    readonly vencidas: number;
    readonly emFerias: number;
    readonly aVencer: number;
    readonly primeiroAno: number;
    readonly emDia: number;
    readonly outrosTipos: number;
    /** Ano corrente: quem começa férias nos próximos 6 meses, por mês. */
    readonly saidasProgramadas:
      | readonly {
          readonly mes: Dia;
          readonly pessoas: number;
        }[]
      | null;
  };
  readonly ausencias: {
    readonly diasPerdidos: number;
    readonly diasPossiveis: number;
    readonly absenteismo: Indicador;
    readonly porTipo: readonly {
      readonly tipo: TipoDeAbsenteismo;
      readonly dias: number;
    }[];
    readonly porMes: readonly number[];
    /** Pessoas ausentes por dia útil (mapa diário). */
    readonly mapa: ReadonlyMap<Dia, number>;
    readonly absenteismoDoUltimoMes: Indicador;
    /** T247 (AJ-22) — absenteísmo de cada mês do período. */
    readonly absenteismoPorMes: readonly Indicador[];
    /** Índice do mês com mais dias perdidos (`null` sem nenhum). */
    readonly mesDePico: number | null;
  };
  readonly pesquisas: {
    readonly clima: ResumoDaPesquisa;
    readonly enps: ResumoDaPesquisa;
    readonly nr1: ResumoDaPesquisa;
    readonly saudeFinanceira: ResumoDaPesquisa;
    /** Famílias essenciais (clima, eNPS e NR-1) sem pesquisa no ano. */
    readonly aFazer: number;
  };
  readonly selos: Readonly<Record<Capitulo, Selo>>;
}

export const TIPOS_DE_ABSENTEISMO = [
  "licenca_medica",
  "falta_justificada",
  "falta_sem_justificativa",
  "afastamento",
] as const;
export type TipoDeAbsenteismo = (typeof TIPOS_DE_ABSENTEISMO)[number];

export const ROTULO_DO_TIPO_DE_VINCULO: Readonly<Record<TipoVinculo, string>> =
  {
    clt: "CLT",
    estagio: "Estágio",
    aprendiz: "Aprendiz",
    pj: "PJ",
    temporario: "Temporário",
    outro_controlado: "Outro",
    part_time: "Part-time",
    freelancer: "Freelancer",
    trainee: "Trainee",
  };

export const ROTULO_DO_CAMPO: Readonly<Record<CampoConferido, string>> = {
  nascimento: "Data de nascimento",
  sexo: "Gênero",
  escolaridade: "Escolaridade",
  departamento: "Departamento",
  cargo: "Cargo",
  unidade: "Unidade",
  gestor: "Gestor direto",
  nivel: "Nível",
  salario: "Salário",
};

const FAIXAS_ETARIAS: readonly {
  rotulo: string;
  ate: number;
}[] = [
  { rotulo: "Até 24", ate: 24 },
  { rotulo: "25 a 34", ate: 34 },
  { rotulo: "35 a 44", ate: 44 },
  { rotulo: "45 a 54", ate: 54 },
  { rotulo: "55 ou mais", ate: Infinity },
];

export const GERACOES: readonly {
  id: string;
  nome: string;
  de: number;
  ate: number;
}[] = [
  { id: "boomers", nome: "Baby boomers", de: 0, ate: 1964 },
  { id: "x", nome: "Geração X", de: 1965, ate: 1980 },
  { id: "y", nome: "Millennials", de: 1981, ate: 1996 },
  { id: "z", nome: "Geração Z", de: 1997, ate: 2012 },
  { id: "alfa", nome: "Geração Alfa", de: 2013, ate: 9999 },
];

const FAIXAS_DE_TEMPO: readonly { rotulo: string; ateMeses: number }[] = [
  { rotulo: "Até 6m", ateMeses: 6 },
  { rotulo: "6 a 12m", ateMeses: 12 },
  { rotulo: "1 a 2 anos", ateMeses: 24 },
  { rotulo: "2 a 5 anos", ateMeses: 60 },
  { rotulo: "5 a 10 anos", ateMeses: 120 },
  { rotulo: "+10 anos", ateMeses: Infinity },
];

const FAIXAS_NA_SAIDA: readonly { rotulo: string; ateMeses: number }[] = [
  { rotulo: "Até 3m", ateMeses: 3 },
  { rotulo: "3 a 6m", ateMeses: 6 },
  { rotulo: "6 a 12m", ateMeses: 12 },
  { rotulo: "1 a 2 anos", ateMeses: 24 },
  { rotulo: "+2 anos", ateMeses: Infinity },
];

const FAIXAS_SALARIAIS: readonly { id: string; nome: string; ate: number }[] = [
  { id: "s1", nome: "Até 2 mil", ate: 2000 },
  { id: "s2", nome: "De 2 a 4 mil", ate: 4000 },
  { id: "s3", nome: "De 4 a 7 mil", ate: 7000 },
  { id: "s4", nome: "De 7 a 12 mil", ate: 12000 },
  { id: "s5", nome: "Acima de 12 mil", ate: Infinity },
];

const SUPERIOR = /superior completo|p[óo]s|mestrado|doutorado|mba|especializa/i;

/** Meses inteiros entre duas datas (para as faixas de tempo de casa). */
function mesesEntre(inicio: Dia, fim: Dia): number {
  let m = 0;
  while (somarMeses(inicio, m + 1) <= fim) m += 1;
  return m;
}

function faixaDe<T extends { ateMeses: number }>(
  faixas: readonly T[],
  meses: number,
): T {
  return faixas.find((f) => meses < f.ateMeses) ?? faixas[faixas.length - 1]!;
}

// ---------------------------------------------------------------------------

export interface OpcoesDosIndicadores {
  /**
   * T267 — na tela, o retrato (gênero, gerações, pirâmide e escolaridade)
   * mostra todos os grupos: quem vê já abre a ficha de cada pessoa. No PDF,
   * que circula fora do RH, segue o mínimo de 3.
   */
  readonly retratoAberto?: boolean;
}

export function calcularIndicadoresDoAno(
  e: EntradaDoAno,
  { retratoAberto = false }: OpcoesDosIndicadores = {},
): IndicadoresDoAno {
  const minimoDoRetrato = retratoAberto ? 1 : MINIMO_DO_GRUPO;
  const { periodo } = e;
  const ano = periodo.ano;
  const vs = e.vinculos.filter((v) => v.admissao <= periodo.fim);
  const vespera = somarDias(periodo.inicio, -1);

  // --- Quadro mês a mês -----------------------------------------------------
  const ativosNoInicio = vs.filter((v) => ativoNoFimDe(v, vespera)).length;
  const porMes: MesDoQuadro[] = [];
  let anterior = ativosNoInicio;
  for (let m = 0; m < periodo.meses; m += 1) {
    const ini = inicioDoMes(ano, m);
    const fimMes =
      m === periodo.meses - 1 ? periodo.fim : ultimoDiaDoMes(ano, m);
    const entradas = vs.filter(
      (v) => v.admissao >= ini && v.admissao <= fimMes,
    ).length;
    const saidas = vs.filter(
      (v) =>
        v.desligamento !== null &&
        v.desligamento >= ini &&
        v.desligamento <= fimMes,
    ).length;
    const ativosNoFim = vs.filter((v) => ativoNoFimDe(v, fimMes)).length;
    const mediaDoMes = (anterior + ativosNoFim) / 2;
    porMes.push({
      mes: m,
      entradas,
      saidas,
      ativosNoFim,
      turnover:
        mediaDoMes > 0
          ? comValor(pct(saidas, mediaDoMes))
          : semValor("sem pessoas ativas no mês"),
    });
    anterior = ativosNoFim;
  }
  const entradas = porMes.reduce((s, m) => s + m.entradas, 0);
  const saidas = porMes.reduce((s, m) => s + m.saidas, 0);
  const ativosFinais = vs.filter((v) => ativoNoFimDe(v, periodo.fim));
  const ativosNoFim = ativosFinais.length;
  const mediasMensais = porMes.map((m, i) =>
    i === 0
      ? (ativosNoInicio + m.ativosNoFim) / 2
      : (porMes[i - 1]!.ativosNoFim + m.ativosNoFim) / 2,
  );
  const mediaAtivos = mediasMensais.length ? media(mediasMensais) : 0;
  const mediaDeAtivos =
    mediaAtivos > 0
      ? comValor(mediaAtivos)
      : semValor("sem pessoas ativas no período");
  const crescimento =
    ativosNoInicio > 0
      ? comValor(pct(ativosNoFim - ativosNoInicio, ativosNoInicio))
      : semValor("ninguém estava ativo em 1º de janeiro");

  // --- Distribuições (ativos no fim) ---------------------------------------
  const departamento = distribuir(
    ativosFinais.map((v) => v.departamento),
    "Sem departamento",
  );
  const tipoVinculo = distribuir(
    ativosFinais.map((v) => ({
      id: v.tipo,
      nome: ROTULO_DO_TIPO_DE_VINCULO[v.tipo],
    })),
    "Sem tipo",
  );
  const unidade = distribuir(
    ativosFinais.map((v) => v.unidade),
    "Sem unidade",
  );
  const centroDeCusto = distribuir(
    ativosFinais.map((v) => v.centroDeCusto),
    "Sem centro de custo",
  );
  const area = distribuir(
    ativosFinais.map((v) => v.area),
    "Sem área",
  );

  // --- Retrato ---------------------------------------------------------------
  const ROTULO_SEXO: Record<string, string> = {
    feminino: "Mulheres",
    masculino: "Homens",
    intersexo: "Intersexo",
    outro: "Outro",
    prefiro_nao_informar: "Preferiu não informar",
  };
  const sexo = distribuir(
    ativosFinais.map((v) =>
      v.sexo ? { id: v.sexo, nome: ROTULO_SEXO[v.sexo] ?? "Outro" } : null,
    ),
    "Não informado",
    { minimo: minimoDoRetrato, ordem: Object.keys(ROTULO_SEXO) },
  );
  const comNascimento = ativosFinais.filter((v) => v.nascimento !== null);
  const idades = comNascimento.map((v) => idadeEm(v.nascimento!, periodo.fim));
  const idadeMedia =
    idades.length >= MINIMO_DO_GRUPO
      ? comValor(media(idades))
      : semValor("menos de 3 pessoas com data de nascimento");
  const temIdades = idades.length >= MINIMO_DO_GRUPO;
  const ordenadas = [...idades].sort((a, b) => a - b);
  const idadeMinima = temIdades ? ordenadas[0]! : null;
  const idadeMaxima = temIdades ? ordenadas[ordenadas.length - 1]! : null;
  const piramideBruta = FAIXAS_ETARIAS.map((f) => ({
    rotulo: f.rotulo,
    feminino: 0,
    masculino: 0,
  }));
  let piramideOutros = 0;
  comNascimento.forEach((v, i) => {
    const idade = idades[i]!;
    const faixa =
      piramideBruta[FAIXAS_ETARIAS.findIndex((f) => idade <= f.ate)]!;
    if (v.sexo === "feminino") faixa.feminino += 1;
    else if (v.sexo === "masculino") faixa.masculino += 1;
    else piramideOutros += 1;
  });
  const piramide = piramideBruta.map((f) => ({
    rotulo: f.rotulo,
    feminino: celulaComSigilo(f.feminino, minimoDoRetrato),
    masculino: celulaComSigilo(f.masculino, minimoDoRetrato),
  }));
  const geracoes = distribuir(
    ativosFinais.map((v) => {
      if (!v.nascimento) return null;
      const a = Number(v.nascimento.slice(0, 4));
      const g = GERACOES.find((x) => a >= x.de && a <= x.ate)!;
      return { id: g.id, nome: g.nome };
    }),
    "Sem data de nascimento",
    { minimo: minimoDoRetrato, ordem: GERACOES.map((g) => g.id) },
  );
  const escolaridade = distribuir(
    ativosFinais.map((v) => {
      const t = v.escolaridade?.trim();
      return t ? { id: t.toLocaleLowerCase("pt-BR"), nome: t } : null;
    }),
    "Sem escolaridade",
    { minimo: minimoDoRetrato },
  );
  const informados = ativosFinais.filter((v) => v.escolaridade?.trim());
  const comEnsinoSuperior =
    informados.length >= MINIMO_DO_GRUPO
      ? comValor(
          pct(
            informados.filter((v) => SUPERIOR.test(v.escolaridade!)).length,
            informados.length,
          ),
        )
      : semValor("menos de 3 pessoas com escolaridade");

  // --- Tempo de casa ---------------------------------------------------------
  const anosDeCasa = ativosFinais.map((v) =>
    anosEntre(v.admissao, periodo.fim),
  );
  const temTempo = anosDeCasa.length >= MINIMO_DO_GRUPO;
  const faixasDeTempo = FAIXAS_DE_TEMPO.map((f) => ({
    rotulo: f.rotulo,
    pessoas: 0,
  }));
  for (const v of ativosFinais) {
    const meses = mesesEntre(v.admissao, periodo.fim);
    faixasDeTempo[
      FAIXAS_DE_TEMPO.indexOf(faixaDe(FAIXAS_DE_TEMPO, meses))
    ]!.pessoas += 1;
  }
  const tempoDeCasa = {
    mediaAnos: temTempo
      ? comValor(media(anosDeCasa))
      : semValor("menos de 3 pessoas ativas"),
    medianaAnos: temTempo
      ? comValor(mediana(anosDeCasa))
      : semValor("menos de 3 pessoas ativas"),
    faixas: faixasDeTempo,
    maisDeDoisAnos: temTempo
      ? comValor(
          pct(anosDeCasa.filter((a) => a >= 2).length, anosDeCasa.length),
        )
      : semValor("menos de 3 pessoas ativas"),
  };

  // --- Gestão ----------------------------------------------------------------
  const porGestor = new Map<string, number>();
  for (const v of ativosFinais) {
    if (v.gestorColaboradorId) {
      porGestor.set(
        v.gestorColaboradorId,
        (porGestor.get(v.gestorColaboradorId) ?? 0) + 1,
      );
    }
  }
  const comGestor = [...porGestor.values()].reduce((s, n) => s + n, 0);
  const sexoDe = new Map(ativosFinais.map((v) => [v.colaboradorId, v.sexo]));
  const gestoresComSexo = [...porGestor.keys()].filter((g) => sexoDe.get(g));
  const niveis = new Map<string, { pessoas: number; mulheres: number }>();
  for (const v of ativosFinais) {
    const n = v.nivel?.trim();
    if (!n) continue;
    const atual = niveis.get(n) ?? { pessoas: 0, mulheres: 0 };
    atual.pessoas += 1;
    if (v.sexo === "feminino") atual.mulheres += 1;
    niveis.set(n, atual);
  }
  const niveisVisiveis = [...niveis]
    .filter(([, n]) => n.pessoas >= MINIMO_DO_GRUPO)
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  const gestao = {
    gestores: porGestor.size,
    mediaPorGestor:
      porGestor.size > 0
        ? comValor(comGestor / porGestor.size)
        : semValor("nenhum gestor direto no cadastro"),
    maiorTime:
      porGestor.size > 0
        ? comValor(Math.max(...porGestor.values()))
        : semValor("nenhum gestor direto no cadastro"),
    semGestor: ativosNoFim - comGestor,
    mulheresNaGestao:
      gestoresComSexo.length >= MINIMO_DO_GRUPO
        ? comValor(
            pct(
              gestoresComSexo.filter((g) => sexoDe.get(g) === "feminino")
                .length,
              gestoresComSexo.length,
            ),
          )
        : semValor(
            porGestor.size < MINIMO_DO_GRUPO
              ? "menos de 3 gestores"
              : "menos de 3 gestores com gênero informado",
          ),
    mulheresPorNivel: niveisVisiveis.map(([rotulo, n]) => ({
      rotulo,
      pessoas: n.pessoas,
      mulheres: comValor(pct(n.mulheres, n.pessoas)),
    })),
    niveisAgrupados: niveis.size - niveisVisiveis.length,
  };

  // --- Cadastro --------------------------------------------------------------
  const conferir: Record<CampoConferido, (v: VinculoDoAno) => boolean> = {
    nascimento: (v) => v.nascimento !== null,
    sexo: (v) => v.sexo !== null,
    escolaridade: (v) => Boolean(v.escolaridade?.trim()),
    departamento: (v) => v.departamento !== null,
    cargo: (v) => v.cargo !== null,
    unidade: (v) => v.unidade !== null,
    gestor: (v) => v.gestorColaboradorId !== null,
    nivel: (v) => Boolean(v.nivel?.trim()),
    salario: (v) => v.salario !== null,
  };
  const campos = (Object.keys(conferir) as CampoConferido[]).map((campo) => ({
    campo,
    rotulo: ROTULO_DO_CAMPO[campo],
    preenchidos: ativosFinais.filter(conferir[campo]).length,
    total: ativosNoFim,
  }));
  const totalDeCampos = campos.length * ativosNoFim;
  const preenchidos = campos.reduce((s, c) => s + c.preenchidos, 0);
  const cadastro = {
    pessoas: ativosNoFim,
    campos,
    percentual:
      totalDeCampos > 0
        ? comValor(pct(preenchidos, totalDeCampos))
        : semValor("sem pessoas ativas"),
    vazios: totalDeCampos - preenchidos,
  };
  const completar = campos
    .filter((c) => c.preenchidos < c.total)
    .map((c) => ({
      campo: c.campo,
      rotulo: c.rotulo,
      faltam: c.total - c.preenchidos,
    }))
    .sort((a, b) => b.faltam - a.faltam);

  // --- Movimentação ----------------------------------------------------------
  const turnoverAnual =
    mediaAtivos > 0
      ? comValor(pct(saidas, mediaAtivos))
      : semValor("sem pessoas ativas no período");
  const noPeriodo = vs.filter(
    (v) => v.desligamento === null || v.desligamento >= periodo.inicio,
  );
  const desligados = vs.filter(
    (v) =>
      v.desligamento !== null &&
      v.desligamento >= periodo.inicio &&
      v.desligamento <= periodo.fim,
  );
  const idsDesligados = new Set(desligados.map((v) => v.id));
  const linhaDeDepto = (
    rotulo: string,
    grupo: readonly VinculoDoAno[],
  ): LinhaPorDepartamento => {
    const ini = grupo.filter((v) => ativoNoFimDe(v, vespera)).length;
    const fim = grupo.filter((v) => ativoNoFimDe(v, periodo.fim)).length;
    const s = grupo.filter((v) => idsDesligados.has(v.id)).length;
    const m = (ini + fim) / 2;
    return {
      rotulo,
      pessoas: grupo.length,
      saidas: s,
      turnover:
        grupo.length < MINIMO_DO_GRUPO
          ? semValor("grupo com menos de 3 pessoas")
          : m > 0
            ? comValor(pct(s, m))
            : semValor("sem pessoas ativas no grupo"),
    };
  };
  const porDepto = new Map<string, { nome: string; vs: VinculoDoAno[] }>();
  const semDepto: VinculoDoAno[] = [];
  for (const v of noPeriodo) {
    if (!v.departamento) {
      semDepto.push(v);
      continue;
    }
    const g = porDepto.get(v.departamento.id) ?? {
      nome: v.departamento.nome,
      vs: [],
    };
    g.vs.push(v);
    porDepto.set(v.departamento.id, g);
  }
  const ocultacao = suprimirGrupos(
    [...porDepto].map(([id, g]) => ({
      id,
      nome: g.nome,
      respostas: g.vs.length,
    })),
    semDepto.length,
    MINIMO_DO_GRUPO,
  );
  const visiveis = [...porDepto]
    .filter(([id]) => ocultacao.get(id) === null)
    .map(([, g]) => linhaDeDepto(g.nome, g.vs))
    .sort((a, b) => b.pessoas - a.pessoas || a.rotulo.localeCompare(b.rotulo));
  const ocultos = [...porDepto].filter(([id]) => ocultacao.get(id) !== null);
  const porDepartamento = {
    itens: visiveis,
    agrupados:
      ocultos.length > 0
        ? {
            ...linhaDeDepto(
              ROTULO_DOS_AGRUPADOS,
              ocultos.flatMap(([, g]) => g.vs),
            ),
            grupos: ocultos.length,
          }
        : null,
    semDepartamento:
      semDepto.length > 0 ? linhaDeDepto("Sem departamento", semDepto) : null,
  };
  const saidasPorTempoDeCasa = FAIXAS_NA_SAIDA.map((f) => ({
    rotulo: f.rotulo,
    pessoas: 0,
  }));
  let antesDe90 = 0;
  for (const v of desligados) {
    const meses = mesesEntre(v.admissao, v.desligamento!);
    saidasPorTempoDeCasa[
      FAIXAS_NA_SAIDA.indexOf(faixaDe(FAIXAS_NA_SAIDA, meses))
    ]!.pessoas += 1;
    if (diasCorridos(v.admissao, v.desligamento!) <= 90) antesDe90 += 1;
  }
  const saidasAntesDe90Dias =
    desligados.length > 0
      ? comValor(pct(antesDe90, desligados.length))
      : semValor("nenhum desligamento no período");
  const retencao: TrimestreDeRetencao[] = [0, 1, 2, 3].map((t) => {
    const ini = inicioDoMes(ano, t * 3);
    const fimT = ultimoDiaDoMes(ano, t * 3 + 2);
    if (ini > periodo.fim) {
      return {
        trimestre: t + 1,
        admitidos: 0,
        ficaram: 0,
        taxa: semValor("trimestre ainda não começou"),
      };
    }
    const ate = fimT < periodo.fim ? fimT : periodo.fim;
    const admitidos = vs.filter((v) => v.admissao >= ini && v.admissao <= ate);
    const ficaram = admitidos.filter((v) => ativoNoFimDe(v, periodo.fim));
    return {
      trimestre: t + 1,
      admitidos: admitidos.length,
      ficaram: ficaram.length,
      taxa:
        admitidos.length > 0
          ? comValor(pct(ficaram.length, admitidos.length))
          : semValor("ninguém entrou no trimestre"),
    };
  });
  const elegiveis90 = vs.filter(
    (v) =>
      v.admissao >= periodo.inicio && somarDias(v.admissao, 90) <= periodo.fim,
  );
  const retencao90 =
    elegiveis90.length > 0
      ? comValor(
          pct(
            elegiveis90.filter(
              (v) =>
                v.desligamento === null ||
                v.desligamento > somarDias(v.admissao, 90),
            ).length,
            elegiveis90.length,
          ),
        )
      : semValor("ninguém completou 90 dias de casa no período");
  const movimentosNoPeriodo = e.movimentos.filter(
    (m) => m.vigencia >= periodo.inicio && m.vigencia <= periodo.fim,
  );
  const promocoes = movimentosNoPeriodo.filter((m) => m.promocao).length;
  const movimentacao = {
    turnoverAnual,
    porDepartamento,
    saidasPorTempoDeCasa,
    saidasAntesDe90Dias,
    retencao,
    retencao90,
    transferencias: movimentosNoPeriodo.filter(
      (m) => m.tipo === "transferencia_organizacional",
    ).length,
    mudancasDeCargo: movimentosNoPeriodo.filter(
      (m) => m.tipo === "mudanca_cargo",
    ).length,
    promocoes,
  };

  // --- Remuneração -----------------------------------------------------------
  const salarios = ativosFinais
    .map((v) => v.salario)
    .filter((s): s is number => s !== null && s > 0);
  const remuneracao = {
    comSalario: salarios.length,
    semSalario: ativosNoFim - salarios.length,
    mediana:
      salarios.length >= MINIMO_DO_GRUPO
        ? comValor(mediana(salarios))
        : semValor("menos de 3 salários no cadastro"),
    faixas: distribuir(
      ativosFinais.map((v) => {
        if (v.salario === null || v.salario <= 0) return null;
        const f = FAIXAS_SALARIAIS.find((x) => v.salario! <= x.ate)!;
        return { id: f.id, nome: f.nome };
      }),
      "Sem salário no cadastro",
      { ordem: FAIXAS_SALARIAIS.map((f) => f.id) },
    ),
    beneficios: [...e.beneficios]
      .sort((a, b) => b.pessoas - a.pessoas || a.nome.localeCompare(b.nome))
      .map((b) => ({
        nome: b.nome,
        categoria: b.categoria,
        pessoas: celulaComSigilo(b.pessoas),
      })),
    promocoes,
    ...salarioPorNivel(ativosFinais),
  };

  // --- Férias ----------------------------------------------------------------
  const referencia = periodo.fim;
  const ausenciasDe = new Map<string, AusenciaDoAno[]>();
  for (const a of e.ausencias) {
    const l = ausenciasDe.get(a.vinculoId) ?? [];
    l.push(a);
    ausenciasDe.set(a.vinculoId, l);
  }
  const reiniciosDe = new Map<string, ReinicioDoAno[]>();
  for (const r of e.reinicios) {
    const l = reiniciosDe.get(r.vinculoId) ?? [];
    l.push(r);
    reiniciosDe.set(r.vinculoId, l);
  }
  const ferias = {
    elegiveis: 0,
    vencidas: 0,
    emFerias: 0,
    aVencer: 0,
    primeiroAno: 0,
    emDia: 0,
    outrosTipos: 0,
  };
  for (const v of ativosFinais) {
    if (regraDeFeriasDoTipo(v.tipo) !== "calculada") {
      ferias.outrosTipos += 1;
      continue;
    }
    ferias.elegiveis += 1;
    const doVinculo = ausenciasDe.get(v.id) ?? [];
    const periodos = periodosAquisitivos({
      admissao: v.admissao,
      ate: referencia,
      hoje: referencia,
      direito: direitoDoTipo(v.tipo),
      ausencias: doVinculo,
      reinicios: reiniciosDe.get(v.id) ?? [],
    });
    const emFerias = doVinculo.some(
      (a) =>
        a.tipo === "ferias" &&
        a.status === "aprovada" &&
        a.inicio <= referencia &&
        (a.fim ?? a.inicio) >= referencia,
    );
    if (periodos.some((p) => p.situacao === "vencido")) ferias.vencidas += 1;
    else if (emFerias) ferias.emFerias += 1;
    else if (
      periodos.some(
        (p) =>
          p.situacao === "disponivel" &&
          p.disponiveis > 0 &&
          p.prazoGozo <= somarDias(referencia, 60),
      )
    ) {
      ferias.aVencer += 1;
    } else if (periodos.every((p) => p.situacao === "em_aquisicao")) {
      ferias.primeiroAno += 1;
    } else ferias.emDia += 1;
  }
  let saidasProgramadas: { mes: Dia; pessoas: number }[] | null = null;
  if (periodo.ateHoje) {
    saidasProgramadas = [];
    const ativosIds = new Set(ativosFinais.map((v) => v.id));
    for (let k = 0; k < 6; k += 1) {
      const base = somarMeses(`${e.hoje.slice(0, 7)}-01`, k);
      const ini = k === 0 ? e.hoje : base;
      const fimM = somarDias(somarMeses(base, 1), -1);
      const pessoas = new Set(
        e.ausencias
          .filter(
            (a) =>
              a.tipo === "ferias" &&
              a.status === "aprovada" &&
              ativosIds.has(a.vinculoId) &&
              a.inicio >= ini &&
              a.inicio <= fimM,
          )
          .map((a) => a.vinculoId),
      ).size;
      saidasProgramadas.push({ mes: base, pessoas });
    }
  }

  // --- Ausências -------------------------------------------------------------
  const porTipo = new Map<TipoDeAbsenteismo, number>(
    TIPOS_DE_ABSENTEISMO.map((t) => [t, 0]),
  );
  const porMesAus = new Array<number>(periodo.meses).fill(0);
  const mapa = new Map<Dia, number>();
  const vinculoPorId = new Map(vs.map((v) => [v.id, v]));
  let diasPerdidos = 0;
  for (const a of e.ausencias) {
    if (a.status !== "aprovada") continue;
    if (!(TIPOS_DE_ABSENTEISMO as readonly string[]).includes(a.tipo)) continue;
    const v = vinculoPorId.get(a.vinculoId);
    if (!v) continue;
    const de = [a.inicio, periodo.inicio, v.admissao].sort().at(-1)!;
    const ate = [
      a.fim ?? periodo.fim,
      periodo.fim,
      v.desligamento ?? periodo.fim,
    ]
      .sort()
      .at(0)!;
    for (let d = de; d <= ate; d = somarDias(d, 1)) {
      if (!ehDiaUtil(d)) continue;
      diasPerdidos += 1;
      porTipo.set(
        a.tipo as TipoDeAbsenteismo,
        porTipo.get(a.tipo as TipoDeAbsenteismo)! + 1,
      );
      porMesAus[Number(d.slice(5, 7)) - 1]! += 1;
      mapa.set(d, (mapa.get(d) ?? 0) + 1);
    }
  }
  const possiveisPorMes = new Array<number>(periodo.meses).fill(0);
  for (let d = periodo.inicio; d <= periodo.fim; d = somarDias(d, 1)) {
    if (!ehDiaUtil(d)) continue;
    possiveisPorMes[Number(d.slice(5, 7)) - 1]! += vs.filter((v) =>
      ativoNoDia(v, d),
    ).length;
  }
  const diasPossiveis = possiveisPorMes.reduce((s, n) => s + n, 0);
  const ultimo = periodo.meses - 1;
  const maiorMes = Math.max(...porMesAus, 0);
  const ausencias = {
    diasPerdidos,
    diasPossiveis,
    absenteismo:
      diasPossiveis > 0
        ? comValor(pct(diasPerdidos, diasPossiveis))
        : semValor("sem dia útil com pessoas ativas"),
    porTipo: TIPOS_DE_ABSENTEISMO.map((tipo) => ({
      tipo,
      dias: porTipo.get(tipo)!,
    })),
    porMes: porMesAus,
    mapa,
    absenteismoDoUltimoMes:
      possiveisPorMes[ultimo]! > 0
        ? comValor(pct(porMesAus[ultimo]!, possiveisPorMes[ultimo]!))
        : semValor("sem dia útil com pessoas ativas no mês"),
    mesDePico: maiorMes > 0 ? porMesAus.indexOf(maiorMes) : null,
    absenteismoPorMes: possiveisPorMes.map((possiveis, m) =>
      possiveis > 0
        ? comValor(pct(porMesAus[m]!, possiveis))
        : semValor("sem dia útil com pessoas ativas no mês"),
    ),
  };

  // --- Pesquisas -------------------------------------------------------------
  const resumo = (familia: FamiliaDePesquisa): ResumoDaPesquisa => {
    const daFamilia = e.pesquisas.filter((p) => p.familia === familia);
    const comResultado = daFamilia.find((p) =>
      familia === "enps" ? p.enps !== null : p.mediaGeral !== null,
    );
    const usada = comResultado ?? daFamilia[0] ?? null;
    const respostas = daFamilia.reduce((s, p) => s + p.respostas, 0);
    const adesao =
      usada === null
        ? semValor("nenhuma pesquisa no ano")
        : usada.participantes && usada.participantes > 0
          ? comValor(pct(usada.respostas, usada.participantes))
          : semValor("pesquisa anônima, sem lista de participantes");
    if (daFamilia.length === 0) {
      return {
        familia,
        estado: "nao_aplicada",
        pesquisas: 0,
        respostas: 0,
        adesao,
        resultado: semValor("nenhuma pesquisa no ano"),
      };
    }
    if (!comResultado) {
      return {
        familia,
        estado: "sem_respostas_suficientes",
        pesquisas: daFamilia.length,
        respostas,
        adesao,
        resultado: semValor("menos de 3 respostas"),
      };
    }
    return {
      familia,
      estado: "aplicada",
      pesquisas: daFamilia.length,
      respostas,
      adesao,
      resultado: comValor(
        familia === "enps" ? comResultado.enps! : comResultado.mediaGeral!,
      ),
    };
  };
  const pesquisas = {
    clima: resumo("clima"),
    enps: resumo("enps"),
    nr1: resumo("nr1"),
    saudeFinanceira: resumo("saude_financeira"),
    aFazer: 0,
  };
  pesquisas.aFazer = [pesquisas.clima, pesquisas.enps, pesquisas.nr1].filter(
    (p) => p.estado === "nao_aplicada",
  ).length;

  // --- Selos -----------------------------------------------------------------
  const lacunas = (
    indicadores: readonly Indicador[],
    distribuicoes: readonly Distribuicao[],
  ) =>
    indicadores.some((i) => i.valor === null) ||
    distribuicoes.some((d) => d.semDado !== null);
  const seloDe = (temLacuna: boolean): Selo =>
    temLacuna ? { tipo: "parcial" } : { tipo: "completo" };
  const selos: Record<Capitulo, Selo> = {
    visaoGeral: seloDe(
      lacunas(
        [crescimento, tempoDeCasa.mediaAnos, idadeMedia],
        [departamento, sexo],
      ),
    ),
    pessoas: seloDe(
      lacunas(
        [idadeMedia, comEnsinoSuperior, gestao.mediaPorGestor],
        [geracoes, escolaridade, unidade],
      ) || completar.length > 0,
    ),
    // O recrutamento ainda não tem fonte no Evolli (D3): sempre parcial.
    movimentacao: { tipo: "parcial" },
    // O custo depende da folha (D2): no máximo parcial.
    remuneracao:
      salarios.length === 0 && e.beneficios.length === 0
        ? { tipo: "aguardando" }
        : { tipo: "parcial" },
    climaESaude:
      pesquisas.aFazer > 0
        ? { tipo: "pesquisas", aFazer: pesquisas.aFazer }
        : seloDe(
            lacunas(
              [
                ausencias.absenteismo,
                pesquisas.clima.resultado,
                pesquisas.enps.resultado,
                pesquisas.nr1.resultado,
              ],
              [],
            ),
          ),
  };

  return {
    periodo,
    quadro: {
      ativosNoInicio,
      ativosNoFim,
      entradas,
      saidas,
      saldo: entradas - saidas,
      porMes,
      mediaDeAtivos,
      crescimento,
    },
    distribuicoes: { departamento, tipoVinculo, unidade, centroDeCusto, area },
    retrato: {
      sexo,
      idadeMedia,
      idadeMinima,
      idadeMaxima,
      comNascimento: comNascimento.length,
      piramide,
      piramideOutros,
      geracoes,
      escolaridade,
      comEnsinoSuperior,
    },
    tempoDeCasa,
    gestao,
    cadastro,
    completar,
    movimentacao,
    remuneracao,
    ferias: { ...ferias, saidasProgramadas },
    ausencias,
    pesquisas,
    selos,
  };
}
