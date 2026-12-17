/**
 * T258 — regras puras da Folha de Pagamento (docs/decisions/t258-folha-de-pagamento.md).
 *
 * Nada aqui aplica percentual, tabela legal ou proporcionalidade: essas regras
 * aguardam decisão do RH/DP e da contabilidade (DF-02 a DF-07). O que existe é
 * aritmética exata em centavos inteiros (F4), elegibilidade por datas (F2), a
 * conferência (F6) e as situações da folha (F7).
 */

import { feriadosNacionaisDoAno } from "../calendario/regras-datas";

/** Competência no formato `AAAA-MM`. */
export type Competencia = string;

export type SituacaoDaFolha = "aberta" | "em_conferencia" | "fechada";
export type NaturezaDaRubrica = "provento" | "desconto" | "informativa";
export type AcaoDaFolha =
  "enviar_para_conferencia" | "devolver_para_ajustes" | "fechar" | "reabrir";

const COMPETENCIA = /^(\d{4})-(0[1-9]|1[0-2])$/;
const ANO_MINIMO = 2000;
const ANO_MAXIMO = 2100;

export function competenciaValida(c: unknown): c is Competencia {
  if (typeof c !== "string") return false;
  const m = COMPETENCIA.exec(c);
  if (!m) return false;
  const ano = Number(m[1]);
  return ano >= ANO_MINIMO && ano <= ANO_MAXIMO;
}

/** Ano e mês da competência. */
export function anoMes(c: Competencia): [number, number] {
  return [Number(c.slice(0, 4)), Number(c.slice(5, 7))];
}

/** Primeiro dia da competência (data civil, UTC 00:00). */
export function inicioDaCompetencia(c: Competencia): Date {
  return new Date(`${c}-01T00:00:00.000Z`);
}

/** Último dia da competência (data civil, UTC 00:00). */
export function fimDaCompetencia(c: Competencia): Date {
  const [ano, mes] = anoMes(c);
  return new Date(Date.UTC(ano, mes, 0));
}

export function competenciaDe(data: Date): Competencia {
  return data.toISOString().slice(0, 7);
}

/** A competência anterior (`2026-01` → `2025-12`). */
export function competenciaAnterior(c: Competencia): Competencia {
  const [ano, mes] = anoMes(c);
  const d = new Date(Date.UTC(ano, mes - 2, 1));
  return competenciaDe(d);
}

function diaCivil(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------- valores (F4)

const VALOR = /^\d{1,10}(\.\d{1,2})?$/;

/**
 * Reais → centavos inteiros, sem arredondar: texto `1234.56` (ponto decimal,
 * até 2 casas, até 10 dígitos inteiros) ou número com até 2 casas exatas.
 * Negativo, vírgula, notação científica ou mais casas: `null`.
 */
export function centavosDe(entrada: unknown): number | null {
  let texto: string;
  if (typeof entrada === "number") {
    if (!Number.isFinite(entrada) || entrada < 0) return null;
    texto = String(entrada);
  } else if (typeof entrada === "string") {
    texto = entrada.trim();
  } else {
    return null;
  }
  if (!VALOR.test(texto)) return null;
  const [inteiro = "0", frac = ""] = texto.split(".");
  return Number(inteiro) * 100 + Number(frac.padEnd(2, "0"));
}

/** Centavos inteiros → texto em reais com 2 casas (`162150` → `1621.50`). */
export function reaisDe(centavos: number): string {
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  const inteiro = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${sinal}${inteiro}.${frac}`;
}

export interface Totais {
  proventos: number;
  descontos: number;
  informativos: number;
  liquido: number;
}

/** Totais da pessoa em centavos: líquido = proventos − descontos. */
export function totaisDaPessoa(
  lancamentos: readonly { natureza: NaturezaDaRubrica; centavos: number }[],
): Totais {
  let proventos = 0;
  let descontos = 0;
  let informativos = 0;
  for (const l of lancamentos) {
    if (l.natureza === "provento") proventos += l.centavos;
    else if (l.natureza === "desconto") descontos += l.centavos;
    else informativos += l.centavos;
  }
  return { proventos, descontos, informativos, liquido: proventos - descontos };
}

export function somarTotais(lista: readonly Totais[]): Totais {
  return lista.reduce(
    (t, x) => ({
      proventos: t.proventos + x.proventos,
      descontos: t.descontos + x.descontos,
      informativos: t.informativos + x.informativos,
      liquido: t.liquido + x.liquido,
    }),
    { proventos: 0, descontos: 0, informativos: 0, liquido: 0 },
  );
}

// ------------------------------------------------------- elegibilidade (F2)

export type MotivoForaDaFolha =
  "admissao_depois" | "desligado_antes" | "sem_admissao";

export type Elegibilidade =
  | { elegivel: true; admitidoNoMes: boolean; desligadoNoMes: boolean }
  | { elegivel: false; motivo: MotivoForaDaFolha };

/**
 * Ativo em algum dia do mês: admissão até o último dia e sem desligamento
 * antes do primeiro (o dia do desligamento conta como trabalhado).
 */
export function elegibilidadeNaCompetencia(
  v: { dataAdmissao: Date | null; dataDesligamento: Date | null },
  c: Competencia,
): Elegibilidade {
  if (!v.dataAdmissao) return { elegivel: false, motivo: "sem_admissao" };
  const inicio = diaCivil(inicioDaCompetencia(c));
  const fim = diaCivil(fimDaCompetencia(c));
  const admissao = diaCivil(v.dataAdmissao);
  const desligamento = v.dataDesligamento ? diaCivil(v.dataDesligamento) : null;
  if (admissao > fim) return { elegivel: false, motivo: "admissao_depois" };
  if (desligamento !== null && desligamento < inicio) {
    return { elegivel: false, motivo: "desligado_antes" };
  }
  return {
    elegivel: true,
    admitidoNoMes: admissao >= inicio,
    desligadoNoMes: desligamento !== null && desligamento <= fim,
  };
}

/** Dias do período `[inicio, fim]` (fim nulo = sem data de volta) no mês. */
export function diasNaCompetencia(
  inicio: Date,
  fim: Date | null,
  c: Competencia,
): number {
  const ini = Math.max(inicio.getTime(), inicioDaCompetencia(c).getTime());
  const ultimo = fimDaCompetencia(c).getTime();
  const f = Math.min(fim ? fim.getTime() : ultimo, ultimo);
  if (f < ini) return 0;
  return Math.round((f - ini) / 86_400_000) + 1;
}

// -------------------------------------------------------- conferência (F6)

export type CodigoDeInconsistencia =
  | "sem_salario_base"
  | "liquido_negativo"
  | "liquido_zerado"
  | "editado_manualmente"
  | "admitido_no_mes"
  | "desligado_no_mes"
  | "alteracao_salarial_no_mes"
  | "ferias_no_mes"
  | "ausencia_no_mes"
  | "encargos_nao_informados"
  | "encargo_divergente"
  | "calculo_desatualizado"
  | "tabela_prevista"
  | "faltas_desatualizadas"
  | "fora_do_periodo"
  | "cadastro_mudou"
  | "salario_abaixo_do_minimo";

export interface Inconsistencia {
  codigo: CodigoDeInconsistencia;
  nivel: "bloqueia" | "alerta";
}

/** Vínculos com INSS/IRRF esperados na folha (os demais: DF-14). */
export const VINCULOS_COM_ENCARGOS: ReadonlySet<string> = new Set([
  "clt",
  "aprendiz",
  "temporario",
  "part_time",
  "trainee",
]);

export interface EntradaDaConferencia {
  tipoVinculo: string;
  temSalarioBase: boolean;
  totais: Totais;
  editadosManualmente: number;
  admitidoNoMes: boolean;
  desligadoNoMes: boolean;
  alteracaoSalarialNoMes: boolean;
  /** `resolvida`: a falta já desconta (ou alguém decidiu não descontar). */
  ocorrencias: readonly { tipo: string; dias: number; resolvida?: boolean }[];
  /** INSS e IRRF informados pela contabilidade (valor lançado, mesmo 0). */
  encargosInformados: boolean;
  /** Entrega 4: valor lançado diverge do cálculo de conferência (> 5%). */
  encargoDivergente?: boolean;
  /** Entrega 4: valor calculado antes ficou diferente do cálculo de hoje. */
  calculoDesatualizado?: boolean;
  /** INSS calculado com a tabela prevista do ano (a oficial não saiu). */
  tabelaPrevista?: boolean;
  /** As faltas do mês pedem um desconto diferente do lançado. */
  faltasDesatualizadas?: boolean;
  /** O vínculo já não está no período (desligamento registrado depois). */
  foraDoPeriodo?: boolean;
  /** Salário ou benefício mudou no cadastro depois de gerada a folha. */
  cadastroMudou?: boolean;
  /** Salário cheio do mês abaixo do mínimo (L-01): confira a jornada. */
  salarioAbaixoDoMinimo?: boolean;
}

/** Salário mínimo em centavos, por ano (Decreto 12.797/2025). */
const SALARIO_MINIMO: Readonly<Record<number, number>> = { 2026: 162_100 };

/**
 * O mínimo em vigor na competência. Ano sem decreto cadastrado usa o último
 * oficial: previsão não vira alerta de salário abaixo do mínimo.
 */
export function salarioMinimo(c: Competencia): number {
  const [ano] = anoMes(c);
  const anos = Object.keys(SALARIO_MINIMO).map(Number);
  const vale = anos.filter((a) => a <= ano);
  return SALARIO_MINIMO[Math.max(...(vale.length ? vale : anos))]!;
}

/** Quem recebe ao menos o mínimo na jornada cheia. */
export const VINCULOS_COM_MINIMO: ReadonlySet<string> = new Set([
  "clt",
  "temporario",
  "trainee",
]);

export function inconsistenciasDaPessoa(
  e: EntradaDaConferencia,
): Inconsistencia[] {
  const r: Inconsistencia[] = [];
  const bloqueia = (codigo: CodigoDeInconsistencia) =>
    r.push({ codigo, nivel: "bloqueia" });
  const alerta = (codigo: CodigoDeInconsistencia) =>
    r.push({ codigo, nivel: "alerta" });
  if (!e.temSalarioBase) bloqueia("sem_salario_base");
  if (e.totais.liquido < 0) bloqueia("liquido_negativo");
  if (e.totais.liquido === 0) alerta("liquido_zerado");
  if (e.editadosManualmente > 0) alerta("editado_manualmente");
  if (e.admitidoNoMes) alerta("admitido_no_mes");
  if (e.desligadoNoMes) alerta("desligado_no_mes");
  if (e.alteracaoSalarialNoMes) alerta("alteracao_salarial_no_mes");
  if (e.ocorrencias.some((o) => o.tipo === "ferias" && o.dias > 0)) {
    alerta("ferias_no_mes");
  }
  if (
    e.ocorrencias.some((o) => o.tipo !== "ferias" && o.dias > 0 && !o.resolvida)
  ) {
    alerta("ausencia_no_mes");
  }
  if (VINCULOS_COM_ENCARGOS.has(e.tipoVinculo) && !e.encargosInformados) {
    alerta("encargos_nao_informados");
  }
  if (e.encargoDivergente) alerta("encargo_divergente");
  if (e.calculoDesatualizado) alerta("calculo_desatualizado");
  if (e.tabelaPrevista) alerta("tabela_prevista");
  if (e.faltasDesatualizadas) alerta("faltas_desatualizadas");
  if (e.foraDoPeriodo) alerta("fora_do_periodo");
  if (e.cadastroMudou) alerta("cadastro_mudou");
  if (e.salarioAbaixoDoMinimo) alerta("salario_abaixo_do_minimo");
  return r;
}

export type ResultadoDaConferencia =
  "pode_fechar" | "falta_ciencia" | "bloqueado";

export function conferirFechamento(
  inconsistencias: readonly Inconsistencia[],
  cienteDosAlertas: boolean,
): ResultadoDaConferencia {
  if (inconsistencias.some((i) => i.nivel === "bloqueia")) return "bloqueado";
  if (inconsistencias.length > 0 && !cienteDosAlertas) return "falta_ciencia";
  return "pode_fechar";
}

// ----------------------------------------------------------- situações (F7)

const TRANSICOES: Record<AcaoDaFolha, [SituacaoDaFolha, SituacaoDaFolha]> = {
  enviar_para_conferencia: ["aberta", "em_conferencia"],
  devolver_para_ajustes: ["em_conferencia", "aberta"],
  fechar: ["em_conferencia", "fechada"],
  reabrir: ["fechada", "aberta"],
};

export function proximaSituacao(
  atual: SituacaoDaFolha,
  acao: AcaoDaFolha,
): SituacaoDaFolha | null {
  const [de, para] = TRANSICOES[acao];
  return atual === de ? para : null;
}

export const JUSTIFICATIVA_MIN = 10;
export const JUSTIFICATIVA_MAX = 500;

/** A justificativa sem espaços nas pontas, ou `null` se fora de 10 a 500. */
export function justificativaValida(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const t = texto.trim();
  if (t.length < JUSTIFICATIVA_MIN || t.length > JUSTIFICATIVA_MAX) return null;
  return t;
}

// ------------------------------------------------------- datas (R-258-02)

function diaNoMes(ano: number, mes: number, dia: number): string {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return diaCivil(new Date(Date.UTC(ano, mes - 1, Math.min(dia, ultimo))));
}

/**
 * Datas previstas da folha a partir da configuração: o fechamento no próprio
 * mês; o pagamento no próprio mês se o dia vier depois do fechamento, senão no
 * mês seguinte. Dia além do fim do mês vira o último dia.
 */
export function datasDaFolha(
  cfg: {
    diaFechamento: number | null;
    diaPagamento: number | null;
    /** Explícito desde a paridade (P-08); nulo = regra antiga pelo fechamento. */
    pagamentoMesSeguinte?: boolean | null;
  },
  c: Competencia,
): { dataFechamento: string | null; dataPagamento: string | null } {
  const [ano, mes] = anoMes(c);
  const dataFechamento =
    cfg.diaFechamento === null ? null : diaNoMes(ano, mes, cfg.diaFechamento);
  let dataPagamento: string | null = null;
  if (cfg.diaPagamento !== null) {
    const noMesmo =
      cfg.pagamentoMesSeguinte === true
        ? false
        : cfg.pagamentoMesSeguinte === false
          ? true
          : cfg.diaFechamento === null || cfg.diaPagamento > cfg.diaFechamento;
    const m = noMesmo ? mes : mes + 1;
    const a = m > 12 ? ano + 1 : ano;
    dataPagamento = diaNoMes(a, m > 12 ? 1 : m, cfg.diaPagamento);
  }
  return { dataFechamento, dataPagamento };
}

/**
 * 5º dia útil do mês (CLT, art. 459, § 1º — L-08): o sábado conta; domingo e
 * feriado nacional não. Feriados estaduais e municipais não entram (o alerta é
 * conservador só para os nacionais).
 */
export function quintoDiaUtil(ano: number, mes: number): string {
  const feriados = new Set(
    feriadosNacionaisDoAno(ano)
      .filter((f) => f.tipo === "nacional")
      .map((f) => f.data),
  );
  let uteis = 0;
  for (let dia = 1; dia <= 31; dia++) {
    const d = new Date(Date.UTC(ano, mes - 1, dia));
    const iso = diaCivil(d);
    if (d.getUTCDay() === 0 || feriados.has(iso)) continue;
    uteis += 1;
    if (uteis === 5) return iso;
  }
  throw new Error("mês sem 5 dias úteis");
}

/** O último dia legal do pagamento: o 5º dia útil do mês seguinte (L-08). */
export function limiteDoPagamento(c: Competencia): string {
  const [ano, mes] = anoMes(c);
  return mes === 12 ? quintoDiaUtil(ano + 1, 1) : quintoDiaUtil(ano, mes + 1);
}

/** Pagamento depois do 5º dia útil do mês seguinte à competência (L-08). */
export function pagamentoForaDoPrazo(
  c: Competencia,
  dataPagamento: string | null,
): boolean {
  return dataPagamento !== null && dataPagamento > limiteDoPagamento(c);
}

/** Meses de `de` até `ate` (positivo quando `ate` vem depois). */
export function mesesEntre(de: Competencia, ate: Competencia): number {
  const [a1, m1] = anoMes(de);
  const [a2, m2] = anoMes(ate);
  return (a2 - a1) * 12 + (m2 - m1);
}

/** A data avançada `meses` meses, com o dia limitado ao fim do mês. */
export function avancarData(dia: string | null, meses: number): string | null {
  if (dia === null) return null;
  const [a = 0, m = 1, d = 1] = dia.split("-").map(Number);
  const total = a * 12 + (m - 1) + meses;
  return diaNoMes(Math.floor(total / 12), (total % 12) + 1, d);
}

type DatasDoMes = {
  dataFechamento: string | null;
  dataPagamento: string | null;
};

/**
 * As datas do mês novo a partir da folha base. Se a data da base é a da
 * configuração, o mês novo também a segue (o dia 31 volta a ser 31 depois
 * de um mês curto); se foi mudada à mão na base, avança o mesmo dia.
 */
export function datasPelaBase(
  base: DatasDoMes,
  cfg: Parameters<typeof datasDaFolha>[0],
  cBase: Competencia,
  c: Competencia,
): DatasDoMes {
  const daCfg = datasDaFolha(cfg, cBase);
  const novas = datasDaFolha(cfg, c);
  const meses = mesesEntre(cBase, c);
  const uma = (k: keyof DatasDoMes) =>
    base[k] !== null && base[k] === daCfg[k]
      ? novas[k]
      : avancarData(base[k], meses);
  return {
    dataFechamento: uma("dataFechamento"),
    dataPagamento: uma("dataPagamento"),
  };
}

/** Valor do banco (numeric) em centavos. */
export function centavosDoDecimal(
  v: { toFixed: (casas: number) => string } | null,
): number | null {
  return v === null ? null : centavosDe(v.toFixed(2));
}

export const reaisNoTexto = (c: number) =>
  `R$ ${(c / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
