import { Injectable, NotFoundException } from "@nestjs/common";
import {
  Prisma,
  type AuditAction,
  type FormatoColunaFolha,
  type GrupoColunaFolha,
  type NaturezaRubricaFolha,
  type OrigemColunaFolha,
  type OrigemLancamentoFolha,
  type ResponsavelFolha,
  type SituacaoFolha,
  type TipoEventoFolha,
} from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import type { AuditResource } from "../audit/audit.types";
import { PrismaService } from "../database/prisma.service";
import { BeneficiosService } from "../pessoas/beneficios/beneficios.service";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import {
  RecusaDaFolhaException,
  recusarCamposDaFolha,
  type CampoDaFolha,
} from "./recusa-da-folha";
import {
  anoMes,
  centavosDe,
  centavosDoDecimal,
  datasPelaBase,
  competenciaAnterior,
  competenciaDe,
  competenciaValida,
  conferirFechamento,
  datasDaFolha,
  diasNaCompetencia,
  elegibilidadeNaCompetencia,
  fimDaCompetencia,
  inconsistenciasDaPessoa,
  inicioDaCompetencia,
  justificativaValida,
  limiteDoPagamento,
  pagamentoForaDoPrazo,
  proximaSituacao,
  reaisDe,
  reaisNoTexto,
  somarTotais,
  totaisDaPessoa,
  type AcaoDaFolha,
  type Competencia,
  type Inconsistencia,
  type MotivoForaDaFolha,
  type Totais,
  salarioMinimo,
  VINCULOS_COM_ENCARGOS,
  VINCULOS_COM_MINIMO,
} from "./regras-folha";
import {
  calcularInss,
  calcularIrrf,
  divergente,
  memoriaDoInss,
  memoriaDoIrrf,
  salarioProporcional,
  tabelaDoInss,
  tabelaDoIrrf,
} from "./calculo-folha";
import {
  GRUPOS,
  chaveDoNome,
  colunaVisivel,
  contaNosTotais,
  foraDe,
  incidenciaEfetiva,
  naturezaDoGrupo,
  sugestaoDeIncidencia,
  type Incidencia,
} from "./colunas-folha";

import { emSaoPaulo } from "../calendario/calendario-comum";
import {
  descontosDasFaltas,
  FALTAS_OU_DSR,
  RUBRICA_DSR,
  RUBRICA_FALTAS,
  type DescontoDasFaltas,
} from "./faltas-na-folha";
import { VINCULOS_COM_DESCONTO_DE_FALTA } from "../pessoas/ausencias/desconto-das-faltas";
import { STATUS_QUE_VALEM } from "../pessoas/escala/ausencias-que-valem";
import { INICIO_TRANSICAO_PADRAO } from "../pessoas/escala/escala-regras.service";
import { carregarResumoDaEscala } from "../pessoas/escala/resumo-da-escala";
import {
  type IdDaSugestao,
  IDS_DAS_SUGESTOES,
  type SugestaoDaEscala,
  sugestoesDaEscala,
} from "./sugestoes-da-escala";
import { pdfDaPrevia } from "./pdf-da-previa";
import { pdfDoResumo } from "./pdf-do-resumo";

type Ctx = PessoasAuditContext;

/** Mês e texto da data de pagamento (IRRF segue o caixa, L-07). */
function pagamentoDaFolha(data: Date | null, c: Competencia) {
  if (data) {
    const d = dia(data)!;
    return { mes: d.slice(0, 7), texto: d.split("-").reverse().join("/") };
  }
  const [a, m] = anoMes(c);
  const mes =
    m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
  return { mes, texto: "sem data de pagamento; usado o mês seguinte" };
}

const DIGITADAS: ReadonlySet<OrigemLancamentoFolha> = new Set([
  "manual",
  "contabilidade",
]);
/** O que vem do sistema: mudar à mão pede o porquê e fica na atualização. */
const AUTOMATICAS: ReadonlySet<OrigemLancamentoFolha> = new Set([
  "cadastro",
  "beneficio",
  "ausencia",
]);
/** Ativos que ninguém tirou e não estão na folha (ou sem admissão). */
function quemFalta(fora: readonly ForaDaFolhaApi[]): number {
  return fora.filter(
    (x) => x.motivo === "nao_incluida" || x.motivo === "sem_admissao",
  ).length;
}

const nomeParaComparar = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** O código da coluna nova, sem repetir: `NOME`, `NOME_GRUPO`, `NOME_2`… */
function codigoLivre(
  chave: string,
  grupo: GrupoColunaFolha,
  usados: Set<string>,
): string {
  const com = (fim: string) => `${chave.slice(0, 32 - fim.length)}${fim}`;
  const opcoes = [chave, com(`_${grupo.toUpperCase()}`)];
  for (let i = 2; i < 100; i += 1) opcoes.push(com(`_${i}`));
  const livre = opcoes.find((x) => !usados.has(x));
  if (!livre) throw new RecusaDaFolhaException("coluna_repetida");
  usados.add(livre);
  return livre;
}

/** INSS e IRRF: zero digitado é um valor (não é célula vazia). */
const ENCARGOS = new Set(["INSS", "IRRF"]);

/** A memória do que se digita na planilha. */
function memoriaDoDigitado(origem: OrigemLancamentoFolha): string {
  return origem === "contabilidade"
    ? "Valor informado pela contabilidade, digitado na planilha. O cálculo do Evolli é só para conferência."
    : "Digitado na planilha pelo RH/DP nesta competência.";
}

/** "Da escala do mês": a conta (`memoria`) só vai para o lançamento. */
export interface EscalaDaPessoaApi {
  publicadaEm: string;
  diasPublicados: number;
  cobreOMes: boolean;
  sugestoes: Omit<SugestaoDaEscala, "memoria">[];
}

type LancamentoComRubrica = Prisma.FolhaLancamentoGetPayload<{
  include: { rubrica: true };
}>;

function itemDoCalculo(
  rubricaId: string,
  calculado: number,
  ls: readonly LancamentoComRubrica[],
  memoria: string[],
): ItemDoCalculoApi {
  if (ls.length === 0)
    return {
      rubricaId,
      calculado,
      lancado: null,
      origem: null,
      estado: "vazio",
      memoria,
    };
  const lancado = ls.reduce((s, l) => s + (centavosDoDecimal(l.valor) ?? 0), 0);
  const origem = ls.length === 1 ? ls[0]!.origem : null;
  const estado: ItemDoCalculoApi["estado"] =
    origem === "calculo"
      ? lancado === calculado
        ? "calculado"
        : "desatualizado"
      : divergente(lancado, calculado)
        ? "divergente"
        : "digitado";
  return { rubricaId, calculado, lancado, origem, estado, memoria };
}

/**
 * Cálculo de conferência da pessoa (P-30 a P-32): bases pelas colunas que
 * incidem, menos faltas e DSR; INSS para CLT e assemelhados; IRRF também
 * para estágio (L-19). O IRRF usa o INSS lançado à mão, se houver, senão o
 * calculado; a pensão vem da coluna de pensão.
 */
function calculoDaPessoa(
  tipoVinculo: string,
  meus: readonly LancamentoComRubrica[],
  c: Competencia,
  pagamento: { mes: string; texto: string },
  rubrica: { inss: string | undefined; irrf: string | undefined },
  /** "Usar o cálculo" no INSS: o digitado deixa de valer para o IRRF. */
  semInssDigitado = false,
): CalculoDaPessoaApi {
  const semTabela: ("inss" | "irrf")[] = [];
  const aplicaInss = VINCULOS_COM_ENCARGOS.has(tipoVinculo);
  const aplicaIrrf = aplicaInss || tipoVinculo === "estagio";
  if (!aplicaIrrf)
    return { inss: null, irrf: null, semTabela, tabelaPrevista: false };
  let baseInss = 0;
  let baseIrrf = 0;
  let pensao = 0;
  let comFaltas = false;
  const colunasInss = new Set<string>();
  const colunasIrrf = new Set<string>();
  for (const l of meus) {
    const v = centavosDoDecimal(l.valor) ?? 0;
    const r = l.rubrica;
    if (r.formato !== "moeda" || v === 0) continue;
    if (r.codigo === "PENSAO") {
      pensao += v;
      continue;
    }
    if (r.grupo === "descontos" && FALTAS_OU_DSR.test(r.codigo)) {
      baseInss -= v;
      baseIrrf -= v;
      comFaltas = true;
      continue;
    }
    const inc = incidenciaEfetiva(r);
    if (inc.inss) {
      baseInss += v;
      colunasInss.add(r.nome);
    }
    if (inc.irrf) {
      baseIrrf += v;
      colunasIrrf.add(r.nome);
    }
  }
  if (comFaltas)
    for (const s of [colunasInss, colunasIrrf]) s.add("menos faltas e DSR");
  baseInss = Math.max(0, baseInss);
  baseIrrf = Math.max(0, baseIrrf);
  const de = (id: string | undefined) =>
    id ? meus.filter((l) => l.rubricaId === id) : [];
  let inss: ItemDoCalculoApi | null = null;
  let tabelaPrevista = false;
  if (aplicaInss && rubrica.inss) {
    const t = tabelaDoInss(c);
    if (!t) semTabela.push("inss");
    else {
      tabelaPrevista = t.prevista === true;
      const r = calcularInss(baseInss, t);
      inss = itemDoCalculo(
        rubrica.inss,
        r.centavos,
        de(rubrica.inss),
        memoriaDoInss(r, t, [...colunasInss]),
      );
    }
  }
  let irrf: ItemDoCalculoApi | null = null;
  if (rubrica.irrf) {
    const t = tabelaDoIrrf(pagamento.mes);
    if (!t) semTabela.push("irrf");
    else if (
      // Sem o INSS (nem calculado, nem lançado), o imposto sairia a maior.
      aplicaInss &&
      !inss &&
      !de(rubrica.inss).some((l) => DIGITADAS.has(l.origem))
    )
      semTabela.push("irrf");
    else {
      const lsInss = de(rubrica.inss);
      const digitado =
        !semInssDigitado &&
        aplicaInss &&
        lsInss.length === 1 &&
        DIGITADAS.has(lsInss[0]!.origem)
          ? (centavosDoDecimal(lsInss[0]!.valor) ?? 0)
          : 0;
      const inssDoIrrf = !aplicaInss
        ? 0
        : digitado > 0
          ? digitado
          : (inss?.calculado ?? 0);
      const e = { bruto: baseIrrf, inss: inssDoIrrf, dependentes: 0, pensao };
      const r = calcularIrrf(e, t);
      irrf = itemDoCalculo(
        rubrica.irrf,
        r.centavos,
        de(rubrica.irrf),
        memoriaDoIrrf(r, t, {
          ...e,
          inssDigitado: digitado > 0,
          inssPrevisto: tabelaPrevista,
          pagamento: pagamento.texto,
          colunas: [...colunasIrrf],
        }),
      );
      irrf.zeradoPelaReducao = r.centavos === 0 && r.reducao > 0;
    }
  }
  return { inss, irrf, semTabela, tabelaPrevista };
}

const chaveDe = (x: { folhaPessoaId: string; rubricaId: string }) => ({
  folhaPessoaId: x.folhaPessoaId,
  rubricaId: x.rubricaId,
});

type Db = Prisma.TransactionClient;
type Corpo = Record<string, unknown>;
type FolhaCarregada = Awaited<ReturnType<FolhaService["carregarFolha"]>>;

/**
 * Colunas que o Evolli cria em toda empresa (F3, DF-03; paridade P-25). As
 * de origem "padrao" podem ser escondidas; as de cadastro e lei, não.
 */
export const RUBRICAS_DO_SISTEMA: readonly {
  codigo: string;
  nome: string;
  natureza: NaturezaRubricaFolha;
  grupo: GrupoColunaFolha;
  origem: OrigemColunaFolha;
  ordem: number;
  somenteInformada: boolean;
  ativa?: boolean;
  formato?: FormatoColunaFolha;
  editavel?: boolean;
  incide?: boolean;
}[] = [
  {
    codigo: "SALARIO_BASE",
    nome: "Salário base",
    natureza: "provento",
    grupo: "ganhos",
    origem: "cadastro",
    ordem: 1,
    somenteInformada: false,
    incide: true,
  },
  {
    codigo: "HORAS_EXTRAS",
    nome: "Horas extras",
    natureza: "provento",
    grupo: "adicionais",
    origem: "padrao",
    ordem: 1,
    somenteInformada: false,
  },
  {
    codigo: "BONUS",
    nome: "Bônus",
    natureza: "provento",
    grupo: "adicionais",
    origem: "padrao",
    ordem: 2,
    somenteInformada: false,
    ativa: false,
  },
  {
    codigo: "ADICIONAL_NOTURNO",
    nome: "Adicional noturno",
    natureza: "provento",
    grupo: "adicionais",
    origem: "padrao",
    ordem: 3,
    somenteInformada: false,
    ativa: false,
  },
  {
    codigo: "COMISSAO",
    nome: "Comissão",
    natureza: "provento",
    grupo: "adicionais",
    origem: "padrao",
    ordem: 4,
    somenteInformada: false,
    ativa: false,
  },
  {
    codigo: "HORAS_TRABALHADAS",
    nome: "Horas trabalhadas",
    natureza: "provento",
    grupo: "adicionais",
    origem: "padrao",
    ordem: 5,
    somenteInformada: false,
    ativa: false,
    formato: "quantidade",
    editavel: false,
  },
  {
    codigo: "BENEFICIO_ADICIONAL",
    nome: "Benefício pago em folha",
    natureza: "provento",
    grupo: "adicionais",
    origem: "beneficios",
    ordem: 9,
    somenteInformada: false,
  },
  {
    codigo: "INSS",
    nome: "INSS",
    natureza: "desconto",
    grupo: "descontos",
    origem: "lei",
    ordem: 1,
    somenteInformada: true,
  },
  {
    codigo: "IRRF",
    nome: "IRRF",
    natureza: "desconto",
    grupo: "descontos",
    origem: "lei",
    ordem: 2,
    somenteInformada: true,
  },
  {
    codigo: "VALE_TRANSPORTE",
    nome: "Vale-transporte",
    natureza: "desconto",
    grupo: "descontos",
    origem: "padrao",
    ordem: 3,
    somenteInformada: false,
    ativa: false,
  },
  {
    codigo: "PENSAO",
    nome: "Pensão alimentícia",
    natureza: "desconto",
    grupo: "descontos",
    origem: "padrao",
    ordem: 4,
    somenteInformada: false,
    ativa: false,
  },
  // Aparecem sozinhas na primeira falta descontada da empresa.
  {
    codigo: RUBRICA_FALTAS,
    nome: "Faltas sem justificativa",
    natureza: "desconto",
    grupo: "descontos",
    origem: "ausencias",
    ordem: 7,
    somenteInformada: false,
    ativa: false,
  },
  {
    codigo: RUBRICA_DSR,
    nome: "DSR das faltas",
    natureza: "desconto",
    grupo: "descontos",
    origem: "ausencias",
    ordem: 8,
    somenteInformada: false,
    ativa: false,
  },
  {
    codigo: "BENEFICIO_DESCONTO",
    nome: "Desconto de benefício",
    natureza: "desconto",
    grupo: "descontos",
    origem: "beneficios",
    ordem: 9,
    somenteInformada: false,
  },
  {
    codigo: "FGTS",
    nome: "FGTS do mês (informado pela contabilidade)",
    natureza: "informativa",
    grupo: "empresa",
    origem: "lei",
    ordem: 1,
    somenteInformada: true,
  },
];

/** Rubricas que só a sincronização preenche (não aceitam lançamento novo). */
const RUBRICAS_AUTOMATICAS = new Set([
  "SALARIO_BASE",
  "BENEFICIO_ADICIONAL",
  "BENEFICIO_DESCONTO",
  RUBRICA_FALTAS,
  RUBRICA_DSR,
]);
/** Rubricas de um lançamento só por pessoa. */
const RUBRICAS_UNICAS = new Set(["INSS", "IRRF", "FGTS"]);

const CODIGO_DE_RUBRICA = /^[A-Z0-9_]{2,32}$/;
/** Quem faz a folha, como sai no resumo para a contabilidade. */
const RESPONSAVEL_POR_EXTENSO: Readonly<Record<ResponsavelFolha, string>> = {
  equipe_interna: "Equipe interna",
  escritorio_externo: "Escritório de contabilidade",
  software: "Outro sistema de folha",
};

const RESPONSAVEIS: readonly ResponsavelFolha[] = [
  "equipe_interna",
  "escritorio_externo",
  "software",
];
const NATUREZAS: readonly NaturezaRubricaFolha[] = [
  "provento",
  "desconto",
  "informativa",
];
/** Ausências que viram ocorrência na folha (home office não é ausência). */
const TIPOS_SEM_OCORRENCIA = new Set(["home_office"]);
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TRANSACAO = { timeout: 60_000, maxWait: 10_000 } as const;

// ------------------------------------------------------------------ contratos

export interface IntegracaoDaFolhaApi {
  id: "ponto" | "esocial" | "contabilidade";
  situacao: "aguardando_decisao";
}

export interface ConfiguracaoDaFolhaApi {
  configurada: boolean;
  diaFechamento: number | null;
  diaPagamento: number | null;
  pagamentoMesSeguinte: boolean | null;
  responsavel: ResponsavelFolha | null;
  responsavelNome: string | null;
  observacao: string | null;
  /** Anos que têm folha (lista do ano, P-01). */
  anosComFolha: number[];
  /** Quantas folhas cada ano tem (AAAA → n). */
  folhasPorAno: Record<string, number>;
  /** O que a conta pode fazer (o financeiro só lê). */
  permissoes: { editar: boolean };
  integracoes: IntegracaoDaFolhaApi[];
}

export interface RubricaApi {
  id: string;
  codigo: string;
  nome: string;
  natureza: NaturezaRubricaFolha;
  sistema: boolean;
  somenteInformada: boolean;
  automatica: boolean;
  /** "Aparece na folha". */
  ativa: boolean;
  grupo: GrupoColunaFolha;
  formato: FormatoColunaFolha;
  origem: OrigemColunaFolha;
  ordem: number;
  /** Aceita lançamento na tela. */
  editavel: boolean;
  /** Marcações gravadas (nulo = segue a sugestão). */
  incideInss: boolean | null;
  incideIrrf: boolean | null;
  incideFgts: boolean | null;
  /** A que vale e a que a tabela sugere pelo nome (P-27). */
  incidencia: Incidencia;
  sugestao: Incidencia;
}

/** T258 (entrega 3) — uma célula da planilha (pessoa × coluna). */
export interface CelulaApi {
  centavos: number;
  /** Quantos lançamentos somam na célula. */
  quantos: number;
  origem: OrigemLancamentoFolha | null;
  /** Muda na planilha? Se não, por quê. */
  editavel: boolean;
  bloqueio: "automatica" | "varios" | "coluna" | "somente_leitura" | null;
  /** INSS e IRRF: o cálculo de conferência e se o lançado diverge. */
  calculado: number | null;
  divergente: boolean;
  /** Quem digitou por último e quando (sem valores). */
  por: string | null;
  em: string | null;
}

export interface LinhaDaPlanilhaApi {
  folhaPessoaId: string;
  colaboradorId: string;
  nome: string;
  matricula: string | null;
  cargo: string | null;
  departamento: string | null;
  centroDeCusto: string | null;
  tipoVinculo: string;
  admitidoNoMes: boolean;
  /** Códigos dos bloqueios e alertas (para filtrar por um deles). */
  codigos: string[];
  bloqueios: number;
  alertas: number;
  editados: boolean;
  totais: Totais;
  celulas: Record<string, CelulaApi>;
}

export interface PlanilhaApi {
  folhaId: string;
  competencia: Competencia;
  situacao: SituacaoFolha;
  versao: number;
  permissoes: { editar: boolean };
  colunas: RubricaApi[];
  linhas: LinhaDaPlanilhaApi[];
}

/** A planilha da tela: leva o nome da empresa para a exportação (P-45). */
export type PlanilhaDaTelaApi = PlanilhaApi & { empresa: string };

export interface ConflitoDeCelulaApi {
  folhaPessoaId: string;
  rubricaId: string;
  motivo: "mudou" | "removido" | "bloqueada";
  atual: number | null;
}

export interface ColunasDaFolhaApi {
  versao: number;
  colunas: RubricaApi[];
  permissoes: { editar: boolean };
}

export interface MesDoAnoApi {
  competencia: Competencia;
  folhaId: string | null;
  situacao: SituacaoFolha | null;
  pessoas: number;
  totais: Totais | null;
  dataFechamento: string | null;
  dataPagamento: string | null;
  /** Pagamento previsto depois do 5º dia útil do mês seguinte (L-08). */
  pagamentoForaDoPrazo: boolean;
  /** A folha viva mais recente antes deste mês (base para criar, P-09). */
  baseFolhaId: string | null;
  /** A versão da folha (para excluir sem apagar o que não se viu). */
  versao: number | null;
  /** O mês seguinte (mesmo em outro ano) ainda não tem folha. */
  seguinteLivre: boolean;
}

/** A folha do cartão de destaque, de qualquer ano, e a anterior a ela. */
export interface FolhaAtualApi {
  mes: MesDoAnoApi;
  anterior: { competencia: Competencia; liquido: number } | null;
}

/** Prévia da abertura (primeira folha, P-08): quem entra e o salário somado. */
export interface PreviaDaAberturaApi {
  competencia: Competencia;
  empresa: string;
  /** Já existe folha viva nesta competência. */
  folhaId: string | null;
  pessoas: number;
  /** Nomes de quem entra, em ordem alfabética. */
  nomes: string[];
  /** Contratados que não entram neste mês (admissão depois, por exemplo). */
  fora: { nome: string; motivo: MotivoForaDaFolha }[];
  salarios: number;
  semSalario: number;
  dataFechamento: string | null;
  dataPagamento: string | null;
  pagamentoForaDoPrazo: boolean;
}

export interface OcorrenciaApi {
  ausenciaId: string;
  tipo: string;
  motivo: string | null;
  inicio: string;
  fim: string | null;
  diasNoMes: number;
  /**
   * Falta sem justificativa de quem tem desconto automático: já descontada,
   * a descontar (atualizar a folha), sem desconto (quem registrou escolheu)
   * ou sem dia de trabalho no mês. `null`: não há desconto automático.
   */
  desconto: "na_folha" | "pendente" | "nao_desconta" | "sem_dia" | null;
}

export interface PessoaDaFolhaApi {
  folhaPessoaId: string;
  vinculoId: string;
  colaboradorId: string;
  nome: string;
  matricula: string | null;
  tipoVinculo: string;
  cargo: string | null;
  departamento: string | null;
  centroDeCusto: string | null;
  dataAdmissao: string | null;
  dataDesligamento: string | null;
  salarioBase: number | null;
  totais: Totais;
  inconsistencias: Inconsistencia[];
  ocorrencias: OcorrenciaApi[];
  editadosManualmente: number;
  /** Entrega 4: cálculo de conferência de INSS e IRRF. */
  calculo: CalculoDaPessoaApi;
}

/**
 * T258 (entrega 4) — o cálculo de um encargo para a pessoa:
 * vazio (nada lançado), calculado (lançado = cálculo), desatualizado
 * (calculado antes, hoje outro valor), digitado (lançado à mão, perto do
 * cálculo) ou divergente (lançado à mão, mais de 5% longe).
 */
export interface ItemDoCalculoApi {
  rubricaId: string;
  calculado: number;
  lancado: number | null;
  origem: OrigemLancamentoFolha | null;
  estado: "vazio" | "calculado" | "desatualizado" | "digitado" | "divergente";
  memoria: string[];
  /** IRRF: havia imposto, e a redução da Lei 15.270/2025 o zerou. */
  zeradoPelaReducao?: boolean;
}

export interface CalculoDaPessoaApi {
  /** Nulo: não se aplica ao vínculo (ou o ano não tem tabela). */
  inss: ItemDoCalculoApi | null;
  irrf: ItemDoCalculoApi | null;
  /** Encargos sem tabela cadastrada para o ano (não se calcula). */
  semTabela: ("inss" | "irrf")[];
  /** O INSS saiu da tabela prevista do ano: a oficial ainda não existe. */
  tabelaPrevista: boolean;
}

export interface ForaDaFolhaApi {
  vinculoId: string;
  colaboradorId: string;
  nome: string;
  tipoVinculo: string;
  motivo: MotivoForaDaFolha | "removida" | "nao_incluida";
  /** Falso só sem data de admissão. */
  podeIncluir: boolean;
  /** Admissão depois ou desligamento antes: incluir é uma exceção. */
  foraDoPeriodo: boolean;
  cargo: string | null;
  departamento: string | null;
  dataAdmissao: string | null;
  dataDesligamento: string | null;
  /** O salário do cadastro no mês (com que a pessoa entraria). */
  salario: number | null;
}

export interface PorRubricaApi {
  rubricaId: string;
  codigo: string;
  nome: string;
  natureza: NaturezaRubricaFolha;
  grupo: GrupoColunaFolha;
  formato: FormatoColunaFolha;
  pessoas: number;
  centavos: number;
}

export interface FolhaApi {
  id: string;
  empresa: string;
  competencia: Competencia;
  situacao: SituacaoFolha;
  versao: number;
  dataFechamento: string | null;
  dataPagamento: string | null;
  responsavel: ResponsavelFolha | null;
  responsavelNome: string | null;
  observacao: string | null;
  /** O 5º dia útil do mês seguinte (CLT, art. 459). */
  limiteDoPagamento: string;
  abertaEm: string;
  abertaPor: string | null;
  enviadaConferenciaEm: string | null;
  enviadaConferenciaPor: string | null;
  fechadaEm: string | null;
  fechadaPor: string | null;
  reaberturas: number;
  totais: Totais;
  pessoas: PessoaDaFolhaApi[];
  fora: ForaDaFolhaApi[];
  porRubrica: PorRubricaApi[];
  conferencia: {
    bloqueios: number;
    alertas: number;
    porCodigo: Record<string, number>;
    resultado: "pode_fechar" | "falta_ciencia" | "bloqueado";
  };
  permissoes: {
    editar: boolean;
    conduzir: boolean;
    reabrir: boolean;
    excluir: boolean;
  };
}

export interface HistoricoDoLancamentoApi {
  acao: "criado" | "alterado" | "removido";
  origem: OrigemLancamentoFolha;
  valorAnterior: number | null;
  valorNovo: number | null;
  justificativa: string | null;
  por: string | null;
  em: string;
}

export interface LancamentoApi {
  id: string;
  rubricaId: string;
  codigo: string;
  rubrica: string;
  natureza: NaturezaRubricaFolha;
  descricao: string | null;
  quantidade: string | null;
  centavos: number;
  origem: OrigemLancamentoFolha;
  memoria: string;
  editadoManualmente: boolean;
  historico: HistoricoDoLancamentoApi[];
}

export interface PreviaDaPessoaApi {
  folhaId: string;
  competencia: Competencia;
  situacao: SituacaoFolha;
  versao: number;
  pessoa: PessoaDaFolhaApi;
  lancamentos: LancamentoApi[];
  memoria: string[];
  mesAnterior: { competencia: Competencia; liquido: number } | null;
  anterior: string | null;
  proxima: string | null;
  permissoes: { editar: boolean };
  /** Entrega 5 (P-39 a P-42). */
  dataPagamento: string | null;
  fechadaEm: string | null;
  /** As colunas visíveis da folha e as células da pessoa (como na planilha). */
  colunas: RubricaApi[];
  celulas: Record<string, CelulaApi>;
  /** A folha anterior em que a pessoa aparece: o valor de cada coluna. */
  comparacao: {
    folhaId: string;
    competencia: Competencia;
    liquido: number;
    valores: Record<string, number>;
  } | null;
  /** Até 5 folhas com a pessoa, a mais recente primeiro (inclui esta). */
  ultimosMeses: {
    folhaId: string;
    competencia: Competencia;
    situacao: SituacaoFolha;
    liquido: number;
  }[];
  /** Todas as pessoas da folha, para a navegação com busca. */
  lista: {
    folhaPessoaId: string;
    nome: string;
    liquido: number;
    alerta: "negativo" | "divergente" | "digitado" | null;
  }[];
  /** Salário do cadastro (linha do tempo salarial) e o proporcional. */
  salarioCadastro: number | null;
  proporcional: {
    dia: number;
    dias: number;
    cheio: number;
    sugerido: number;
  } | null;
  observacao: string | null;
}

export interface EventoDaFolhaApi {
  tipo: TipoEventoFolha;
  justificativa: string | null;
  quantidade: number | null;
  por: string | null;
  em: string;
}

// ------------------------------------------------------------------ apoio

function texto(v: unknown, max: number): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  if (t.length === 0) return null;
  return t.length > max ? undefined : t;
}

function dia(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function brl(centavos: number): string {
  const r = reaisDe(Math.abs(centavos)).split(".");
  const inteiro = (r[0] ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${centavos < 0 ? "−" : ""}R$ ${inteiro},${r[1] ?? "00"}`;
}

function inteiroNoIntervalo(v: unknown, min: number, max: number): boolean {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

interface Desejado {
  rubricaCodigo: string;
  origem: "cadastro" | "beneficio" | "ausencia";
  origemId: string | null;
  descricao: string | null;
  centavos: number;
  memoria: string;
}

const DIAS_DE: Readonly<Record<string, string>> = {
  escala: "pela escala publicada",
  catalogo: "pela escala do cadastro",
  uteis: "úteis no mês",
  digitado: "informados em Benefícios",
};

/** " 21 dias pela escala publicada × R$ 38,00." (benefício por dia). */
function contaDosDias(b: {
  dias: number | null;
  origemDias: string | null;
  valorDia: number | null;
}): string {
  if (b.dias === null || b.valorDia === null) return "";
  return ` ${b.dias} ${b.dias === 1 ? "dia" : "dias"} ${DIAS_DE[b.origemDias ?? ""] ?? "no mês"} × ${reaisNoTexto(b.valorDia)}.`;
}

@Injectable()
export class FolhaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly beneficios: BeneficiosService,
  ) {}

  // ---------------------------------------------------------- contexto

  private empresa(ctx: Ctx): string {
    // O guard já exige rh/dp com empresa ativa; aqui só o escopo.
    const e = ctx.actor.companyId;
    if (e === null) throw new NotFoundException();
    return e;
  }

  private evento(
    ctx: Ctx,
    empresaId: string,
    action: AuditAction,
    resource: AuditResource,
    resourceId: string | null,
  ) {
    return {
      actorType: "user" as const,
      actorUserId: ctx.actor.id,
      actorRole: ctx.actor.role,
      companyId: empresaId,
      action,
      resource,
      resourceId,
      ip: ctx.metadata.ip,
      userAgent: ctx.metadata.userAgent,
      result: "success" as const,
      requestId: ctx.metadata.requestId,
    };
  }

  /** Mutação: a trilha na mesma transação (ou tudo ou nada). */
  private async trilha(
    tx: Db,
    ctx: Ctx,
    empresaId: string,
    action: AuditAction,
    resource: AuditResource,
    resourceId: string | null,
  ) {
    await this.audit.record(
      this.evento(ctx, empresaId, action, resource, resourceId),
      tx,
    );
  }

  /** Consulta: falha fechado — sem trilha, sem resposta. */
  private async consulta(
    ctx: Ctx,
    empresaId: string,
    resource: AuditResource,
    resourceId: string | null,
  ) {
    await this.audit.recordOrThrow(
      this.evento(ctx, empresaId, "folha_consultada", resource, resourceId),
    );
  }

  // T258 — o master técnico (cargo de confiança) tem o mesmo acesso do RH.
  private podeEditar(ctx: Ctx) {
    return ["rh", "dp", "master_tecnico"].includes(ctx.actor.role);
  }

  private podeReabrir(ctx: Ctx) {
    return ctx.actor.role === "rh" || ctx.actor.role === "master_tecnico";
  }

  // ----------------------------------------------------- configuração

  async configuracao(ctx: Ctx): Promise<ConfiguracaoDaFolhaApi> {
    const empresaId = this.empresa(ctx);
    const c = await this.prisma.folhaConfiguracao.findUnique({
      where: { empresaId },
    });
    const anos = await this.prisma.folhaPagamento.findMany({
      where: { empresaId, excluidaEm: null },
      select: { competencia: true },
      distinct: ["competencia"],
    });
    return {
      // A linha pode existir só pela versão das colunas (P-29).
      configurada: c !== null && c.diaFechamento !== null,
      diaFechamento: c?.diaFechamento ?? null,
      diaPagamento: c?.diaPagamento ?? null,
      pagamentoMesSeguinte: c?.pagamentoMesSeguinte ?? null,
      anosComFolha: [
        ...new Set(anos.map((a) => a.competencia.getUTCFullYear())),
      ].sort((a, b) => b - a),
      folhasPorAno: anos.reduce<Record<string, number>>((r, a) => {
        const ano = String(a.competencia.getUTCFullYear());
        r[ano] = (r[ano] ?? 0) + 1;
        return r;
      }, {}),
      permissoes: { editar: this.podeEditar(ctx) },
      responsavel: c?.responsavel ?? null,
      responsavelNome: c?.responsavelNome ?? null,
      observacao: c?.observacao ?? null,
      // F12 — nada conectado: tudo aguarda decisão (DF-09, DF-13, DF-01).
      integracoes: [
        { id: "ponto", situacao: "aguardando_decisao" },
        { id: "esocial", situacao: "aguardando_decisao" },
        { id: "contabilidade", situacao: "aguardando_decisao" },
      ],
    };
  }

  async salvarConfiguracao(
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<ConfiguracaoDaFolhaApi> {
    const empresaId = this.empresa(ctx);
    const erros: CampoDaFolha[] = [];
    const diaFechamento = corpo.diaFechamento ?? null;
    const diaPagamento = corpo.diaPagamento ?? null;
    if (diaFechamento !== null && !inteiroNoIntervalo(diaFechamento, 1, 31)) {
      erros.push({ campo: "diaFechamento", motivo: "fora_do_limite" });
    }
    if (diaPagamento !== null && !inteiroNoIntervalo(diaPagamento, 1, 31)) {
      erros.push({ campo: "diaPagamento", motivo: "fora_do_limite" });
    }
    const pagamentoMesSeguinte = corpo.pagamentoMesSeguinte ?? null;
    if (
      pagamentoMesSeguinte !== null &&
      typeof pagamentoMesSeguinte !== "boolean"
    ) {
      erros.push({ campo: "pagamentoMesSeguinte", motivo: "invalido" });
    } else if (
      pagamentoMesSeguinte === true &&
      diaPagamento !== null &&
      !inteiroNoIntervalo(diaPagamento, 1, 15)
    ) {
      // Paga no mês seguinte: até o dia 15 (a lei pede até o 5º dia útil; o
      // que passar disso vira alerta, L-08).
      erros.push({ campo: "diaPagamento", motivo: "fora_do_limite" });
    } else if (
      pagamentoMesSeguinte === false &&
      diaPagamento !== null &&
      diaFechamento !== null &&
      (diaPagamento as number) <= (diaFechamento as number)
    ) {
      erros.push({ campo: "diaPagamento", motivo: "antes_do_fechamento" });
    }
    const responsavel = corpo.responsavel ?? null;
    if (
      responsavel !== null &&
      !RESPONSAVEIS.includes(responsavel as ResponsavelFolha)
    ) {
      erros.push({ campo: "responsavel", motivo: "invalido" });
    }
    const responsavelNome = texto(corpo.responsavelNome, 120);
    if (responsavelNome === undefined && corpo.responsavelNome !== undefined) {
      erros.push({ campo: "responsavelNome", motivo: "fora_do_limite" });
    }
    if (
      (responsavel === "escritorio_externo" || responsavel === "software") &&
      !responsavelNome
    ) {
      erros.push({ campo: "responsavelNome", motivo: "obrigatorio" });
    }
    const observacao = texto(corpo.observacao, 500);
    if (observacao === undefined && corpo.observacao !== undefined) {
      erros.push({ campo: "observacao", motivo: "fora_do_limite" });
    }
    if (erros.length > 0) recusarCamposDaFolha(erros);
    const dados = {
      diaFechamento: diaFechamento as number | null,
      diaPagamento: diaPagamento as number | null,
      pagamentoMesSeguinte: pagamentoMesSeguinte as boolean | null,
      responsavel: responsavel as ResponsavelFolha | null,
      responsavelNome:
        responsavel === "equipe_interna" || responsavel === null
          ? (responsavelNome ?? null)
          : (responsavelNome as string),
      observacao: observacao ?? null,
      atualizadoPorId: ctx.actor.id,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.folhaConfiguracao.upsert({
        where: { empresaId },
        create: { empresaId, ...dados },
        update: dados,
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_configuracao_alterada",
        "folha_configuracao",
        empresaId,
      );
    });
    return this.configuracao(ctx);
  }

  // --------------------------------------------------------- rubricas

  private async garantirRubricas(db: Db, empresaId: string) {
    await db.folhaRubrica.createMany({
      data: RUBRICAS_DO_SISTEMA.map((r) => ({
        empresaId,
        codigo: r.codigo,
        nome: r.nome,
        natureza: r.natureza,
        grupo: r.grupo,
        origem: r.origem,
        ordem: r.ordem,
        ativa: r.ativa ?? true,
        formato: r.formato ?? "moeda",
        editavel: r.editavel ?? true,
        incideInss: r.incide ?? null,
        incideIrrf: r.incide ?? null,
        incideFgts: r.incide ?? null,
        somenteInformada: r.somenteInformada,
        sistema: true,
      })),
      skipDuplicates: true,
    });
  }

  private rubricaApi(r: Prisma.FolhaRubricaGetPayload<object>): RubricaApi {
    return {
      id: r.id,
      codigo: r.codigo,
      nome: r.nome,
      natureza: r.natureza,
      sistema: r.sistema,
      somenteInformada: r.somenteInformada,
      automatica: r.sistema && RUBRICAS_AUTOMATICAS.has(r.codigo),
      ativa: r.ativa,
      grupo: r.grupo,
      formato: r.formato,
      origem: r.origem,
      ordem: r.ordem,
      editavel: r.editavel,
      incideInss: r.incideInss,
      incideIrrf: r.incideIrrf,
      incideFgts: r.incideFgts,
      incidencia: incidenciaEfetiva(r),
      sugestao: sugestaoDeIncidencia(r.nome, r.grupo, r.formato),
    };
  }

  private async listaDeColunas(db: Db, empresaId: string) {
    const lista = await db.folhaRubrica.findMany({
      where: { empresaId, excluidaEm: null },
      orderBy: [{ ordem: "asc" }, { nome: "asc" }],
    });
    return lista
      .sort((a, b) => GRUPOS.indexOf(a.grupo) - GRUPOS.indexOf(b.grupo))
      .map((r) => this.rubricaApi(r));
  }

  // ------------------------------------------------------------ colunas

  async colunas(ctx: Ctx): Promise<ColunasDaFolhaApi> {
    const empresaId = this.empresa(ctx);
    await this.garantirRubricas(this.prisma, empresaId);
    const [colunas, cfg] = await Promise.all([
      this.listaDeColunas(this.prisma, empresaId),
      this.prisma.folhaConfiguracao.findUnique({ where: { empresaId } }),
    ]);
    return {
      versao: cfg?.colunasVersao ?? 0,
      colunas,
      permissoes: { editar: this.podeEditar(ctx) },
    };
  }

  /**
   * Salva as colunas numa operação só (P-29): mudanças nas existentes,
   * novas e exclusões, com controle de conflito pela versão das colunas da
   * empresa. Vale para todas as folhas abertas; as fechadas guardam o retrato
   * do fechamento. Excluir guarda os valores: recriar com o mesmo nome traz a
   * coluna de volta (P-28). "Mesmo valor para todos" vai só para as pessoas
   * da folha informada que ainda não têm valor nessa coluna.
   */
  async salvarColunas(
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<ColunasDaFolhaApi & { aplicados: number }> {
    const empresaId = this.empresa(ctx);
    const erros: CampoDaFolha[] = [];
    if (!inteiroNoIntervalo(corpo.versao, 0, Number.MAX_SAFE_INTEGER))
      erros.push({ campo: "versao", motivo: "obrigatorio" });
    const lista = (v: unknown, campo: string): Corpo[] => {
      if (v === undefined) return [];
      if (
        !Array.isArray(v) ||
        v.length > 100 ||
        v.some((x) => typeof x !== "object" || x === null || Array.isArray(x))
      ) {
        erros.push({ campo, motivo: "invalido" });
        return [];
      }
      return v as Corpo[];
    };
    const mudancas = lista(corpo.mudancas, "mudancas");
    const novas = lista(corpo.novas, "novas");
    const excluir = Array.isArray(corpo.excluir) ? corpo.excluir : [];
    if (
      corpo.excluir !== undefined &&
      (!Array.isArray(corpo.excluir) ||
        excluir.some((x) => typeof x !== "string" || !UUID_V4.test(x)))
    )
      erros.push({ campo: "excluir", motivo: "invalido" });
    const booleanoOuNulo = (v: unknown) =>
      v === undefined || v === null || typeof v === "boolean";
    for (const m of mudancas) {
      if (typeof m.id !== "string" || !UUID_V4.test(m.id))
        erros.push({ campo: "mudancas.id", motivo: "invalido" });
      if (m.ativa !== undefined && typeof m.ativa !== "boolean")
        erros.push({ campo: "mudancas.ativa", motivo: "invalido" });
      if (m.ordem !== undefined && !inteiroNoIntervalo(m.ordem, 1, 999))
        erros.push({ campo: "mudancas.ordem", motivo: "invalido" });
      for (const k of ["incideInss", "incideIrrf", "incideFgts"])
        if (!booleanoOuNulo(m[k]))
          erros.push({ campo: `mudancas.${k}`, motivo: "invalido" });
    }
    type Nova = {
      nome: string;
      chave: string;
      grupo: GrupoColunaFolha;
      formato: FormatoColunaFolha;
      incideInss: boolean | null;
      incideIrrf: boolean | null;
      incideFgts: boolean | null;
      valorParaTodos: number | null;
      /** A posição no grupo, quando o RH já a moveu; sem ela, vai ao fim. */
      ordem: number | null;
      ativa: boolean;
    };
    const novasOk: Nova[] = [];
    for (const n of novas) {
      const nome = texto(n.nome, 60);
      const grupo = n.grupo as GrupoColunaFolha;
      const formato = (n.formato ?? "moeda") as FormatoColunaFolha;
      if (!nome || nome.length < 2) {
        erros.push({ campo: "novas.nome", motivo: "obrigatorio" });
        continue;
      }
      if (!GRUPOS.includes(grupo))
        erros.push({ campo: "novas.grupo", motivo: "invalido" });
      if (formato !== "moeda" && formato !== "quantidade")
        erros.push({ campo: "novas.formato", motivo: "invalido" });
      for (const k of ["incideInss", "incideIrrf", "incideFgts"])
        if (!booleanoOuNulo(n[k]))
          erros.push({ campo: `novas.${k}`, motivo: "invalido" });
      if (
        n.ordem !== undefined &&
        n.ordem !== null &&
        !inteiroNoIntervalo(n.ordem, 1, 999)
      )
        erros.push({ campo: "novas.ordem", motivo: "invalido" });
      if (n.ativa !== undefined && typeof n.ativa !== "boolean")
        erros.push({ campo: "novas.ativa", motivo: "invalido" });
      const v = n.valorParaTodos;
      if (
        v !== undefined &&
        v !== null &&
        !inteiroNoIntervalo(v, 1, 99_999_999)
      )
        erros.push({ campo: "novas.valorParaTodos", motivo: "invalido" });
      const chave = chaveDoNome(nome);
      if (!chave) {
        erros.push({ campo: "novas.nome", motivo: "invalido" });
        continue;
      }
      const semIncidencia =
        formato === "quantidade" ||
        grupo === "descontos" ||
        grupo === "empresa";
      const inc = (x: unknown) =>
        semIncidencia ? false : ((x as boolean | null | undefined) ?? null);
      novasOk.push({
        nome,
        chave,
        grupo,
        formato,
        incideInss: inc(n.incideInss),
        incideIrrf: inc(n.incideIrrf),
        incideFgts: inc(n.incideFgts),
        valorParaTodos: typeof v === "number" ? v : null,
        ordem: typeof n.ordem === "number" ? n.ordem : null,
        ativa: n.ativa !== false,
      });
    }
    const comValor = novasOk.some((n) => n.valorParaTodos !== null);
    const folha = corpo.folha as Corpo | undefined;
    if (
      comValor &&
      (typeof folha !== "object" ||
        folha === null ||
        typeof folha.id !== "string" ||
        !UUID_V4.test(folha.id))
    )
      erros.push({ campo: "folha", motivo: "obrigatorio" });
    if (erros.length > 0) recusarCamposDaFolha(erros);
    const chaves = novasOk.map((n) => n.chave);
    const nomesNovos = novasOk.map(
      (n) => `${n.grupo}:${nomeParaComparar(n.nome)}`,
    );
    if (new Set(nomesNovos).size !== nomesNovos.length)
      throw new RecusaDaFolhaException("coluna_repetida");
    const reservadas = new Set(
      RUBRICAS_DO_SISTEMA.filter((r) => r.origem !== "padrao").map(
        (r) => r.codigo,
      ),
    );
    if (
      chaves.some(
        (c) =>
          reservadas.has(c) ||
          c === "SALARIO" ||
          FALTAS_OU_DSR.test(c) ||
          c.startsWith("BENEFICIO") ||
          c.startsWith("TOTAL_BENEFICIO"),
      )
    )
      throw new RecusaDaFolhaException("nome_reservado");

    await this.garantirRubricas(this.prisma, empresaId);
    return this.prisma.$transaction(async (tx) => {
      // Controle de conflito: a versão das colunas da empresa.
      await tx.folhaConfiguracao.upsert({
        where: { empresaId },
        create: { empresaId, atualizadoPorId: ctx.actor.id },
        update: {},
      });
      const n = await tx.folhaConfiguracao.updateMany({
        where: { empresaId, colunasVersao: corpo.versao as number },
        data: { colunasVersao: { increment: 1 } },
      });
      if (n.count === 0) throw new RecusaDaFolhaException("colunas_mudaram");
      const todas = await tx.folhaRubrica.findMany({ where: { empresaId } });
      const porId = new Map(todas.map((r) => [r.id, r]));
      const vivas = (id: unknown) => {
        const r = porId.get(id as string);
        if (!r || r.excluidaEm) throw new NotFoundException();
        return r;
      };
      // Mudanças nas existentes.
      for (const m of mudancas) {
        const r = vivas(m.id);
        const fixa = r.origem === "cadastro" || r.origem === "lei";
        if (m.ativa === false && fixa)
          throw new RecusaDaFolhaException("coluna_sempre_na_folha");
        const mexeIncidencia = ["incideInss", "incideIrrf", "incideFgts"].some(
          (k) => m[k] !== undefined,
        );
        if (
          mexeIncidencia &&
          (fixa ||
            r.formato === "quantidade" ||
            r.grupo === "descontos" ||
            r.grupo === "empresa")
        )
          throw new RecusaDaFolhaException("coluna_sem_incidencia");
        const pega = (k: string) =>
          m[k] === undefined ? {} : { [k]: m[k] as boolean | null };
        await tx.folhaRubrica.update({
          where: { id: r.id },
          data: {
            ...(m.ativa === undefined ? {} : { ativa: m.ativa as boolean }),
            ...(m.ordem === undefined ? {} : { ordem: m.ordem as number }),
            ...pega("incideInss"),
            ...pega("incideIrrf"),
            ...pega("incideFgts"),
          },
        });
      }
      // Exclusões (só criadas pelo RH; os valores ficam).
      const agora = new Date();
      for (const id of excluir as string[]) {
        const r = vivas(id);
        if (r.origem !== "rh")
          throw new RecusaDaFolhaException("coluna_nao_excluivel");
        await tx.folhaRubrica.update({
          where: { id: r.id },
          data: { excluidaEm: agora, excluidaPorId: ctx.actor.id },
        });
      }
      // Novas (ou de volta, se excluída com o mesmo nome).
      const maxOrdem = async (g: GrupoColunaFolha) =>
        (
          await tx.folhaRubrica.aggregate({
            where: { empresaId, grupo: g, excluidaEm: null },
            _max: { ordem: true },
          })
        )._max.ordem ?? 0;
      const criadas: { id: string; nome: string; valor: number | null }[] = [];
      const usados = new Set(todas.map((x) => x.codigo));
      for (const nv of novasOk) {
        // O mesmo nome pode existir em outro grupo: é outra coluna.
        const ja = todas.find(
          (r) =>
            r.grupo === nv.grupo &&
            nomeParaComparar(r.nome) === nomeParaComparar(nv.nome),
        );
        const excluidaAgora = ja && (excluir as string[]).includes(ja.id);
        if (ja && !ja.excluidaEm && !excluidaAgora)
          throw new RecusaDaFolhaException("coluna_repetida");
        const dados = {
          nome: nv.nome,
          grupo: nv.grupo,
          natureza: naturezaDoGrupo(nv.grupo),
          formato: nv.formato,
          incideInss: nv.incideInss,
          incideIrrf: nv.incideIrrf,
          incideFgts: nv.incideFgts,
          ordem: nv.ordem ?? (await maxOrdem(nv.grupo)) + 1,
          ativa: nv.ativa,
        };
        const r = ja
          ? await tx.folhaRubrica.update({
              where: { id: ja.id },
              data: { ...dados, excluidaEm: null, excluidaPorId: null },
            })
          : await tx.folhaRubrica.create({
              data: {
                ...dados,
                empresaId,
                codigo: codigoLivre(nv.chave, nv.grupo, usados),
                origem: "rh",
                criadaPorId: ctx.actor.id,
              },
            });
        criadas.push({ id: r.id, nome: r.nome, valor: nv.valorParaTodos });
      }
      // A coluna muda os totais das folhas ainda não fechadas: quem está
      // conferindo uma delas precisa vê-la de novo antes de fechar.
      await tx.folhaPagamento.updateMany({
        where: {
          empresaId,
          excluidaEm: null,
          situacao: { not: "fechada" },
          ...(comValor && folha ? { id: { not: folha.id as string } } : {}),
        },
        data: { versao: { increment: 1 } },
      });
      // Ordem contínua por grupo (1, 2, 3…).
      const depois = await tx.folhaRubrica.findMany({
        where: { empresaId, excluidaEm: null },
        orderBy: [{ ordem: "asc" }, { nome: "asc" }],
        select: { id: true, grupo: true, ordem: true },
      });
      for (const g of GRUPOS) {
        let i = 0;
        for (const r of depois.filter((x) => x.grupo === g)) {
          i += 1;
          if (r.ordem !== i)
            await tx.folhaRubrica.update({
              where: { id: r.id },
              data: { ordem: i },
            });
        }
      }
      // "Mesmo valor para todos" nesta folha (só quem ainda não tem valor).
      let aplicados = 0;
      if (comValor && folha) {
        const fl = await this.travar(
          tx,
          folha.id as string,
          empresaId,
          folha.versao,
          ["aberta"],
        );
        const pessoas = await tx.folhaPessoa.findMany({
          where: { folhaId: fl.id, empresaId, removidaEm: null },
          select: { id: true },
        });
        for (const c of criadas.filter((x) => x.valor !== null)) {
          const com = new Set(
            (
              await tx.folhaLancamento.findMany({
                where: {
                  folhaId: fl.id,
                  empresaId,
                  rubricaId: c.id,
                  removidoEm: null,
                },
                select: { folhaPessoaId: true },
              })
            ).map((l) => l.folhaPessoaId),
          );
          const valor = new Prisma.Decimal(reaisDe(c.valor as number));
          for (const p of pessoas.filter((x) => !com.has(x.id))) {
            const l = await tx.folhaLancamento.create({
              data: {
                folhaId: fl.id,
                empresaId,
                folhaPessoaId: p.id,
                rubricaId: c.id,
                valor,
                origem: "manual",
                memoria:
                  "Mesmo valor para todos, definido pelo RH/DP ao criar a coluna.",
                criadoPorId: ctx.actor.id,
              },
            });
            await tx.folhaLancamentoHistorico.create({
              data: {
                lancamentoId: l.id,
                folhaId: fl.id,
                empresaId,
                acao: "criado",
                origem: "manual",
                valorNovo: valor,
                porId: ctx.actor.id,
              },
            });
            aplicados += 1;
          }
        }
      }
      const cfg = await tx.folhaConfiguracao.findUniqueOrThrow({
        where: { empresaId },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_colunas_salvas",
        "folha_configuracao",
        empresaId,
      );
      return {
        versao: cfg.colunasVersao,
        colunas: await this.listaDeColunas(tx, empresaId),
        permissoes: { editar: true },
        aplicados,
      };
    }, TRANSACAO);
  }

  async rubricas(ctx: Ctx): Promise<RubricaApi[]> {
    const empresaId = this.empresa(ctx);
    await this.garantirRubricas(this.prisma, empresaId);
    return this.listaDeColunas(this.prisma, empresaId);
  }

  async criarRubrica(corpo: Corpo, ctx: Ctx): Promise<RubricaApi> {
    const empresaId = this.empresa(ctx);
    const erros: CampoDaFolha[] = [];
    const codigo =
      typeof corpo.codigo === "string" ? corpo.codigo.trim().toUpperCase() : "";
    if (!CODIGO_DE_RUBRICA.test(codigo)) {
      erros.push({
        campo: "codigo",
        motivo: codigo ? "invalido" : "obrigatorio",
      });
    }
    const nome = texto(corpo.nome, 80);
    if (!nome || nome.length < 2) {
      erros.push({
        campo: "nome",
        motivo: nome === undefined ? "fora_do_limite" : "obrigatorio",
      });
    }
    const natureza = corpo.natureza as NaturezaRubricaFolha;
    if (!NATUREZAS.includes(natureza)) {
      erros.push({ campo: "natureza", motivo: "invalido" });
    }
    if (erros.length > 0) recusarCamposDaFolha(erros);
    await this.garantirRubricas(this.prisma, empresaId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const r = await tx.folhaRubrica.create({
          data: {
            empresaId,
            codigo,
            nome: nome as string,
            natureza,
            grupo:
              natureza === "provento"
                ? "ganhos"
                : natureza === "desconto"
                  ? "descontos"
                  : "empresa",
            ordem: 999,
            criadaPorId: ctx.actor.id,
          },
        });
        await this.trilha(
          tx,
          ctx,
          empresaId,
          "folha_rubrica_registrada",
          "folha_rubrica",
          r.id,
        );
        return this.rubricaApi(r);
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        throw new RecusaDaFolhaException("codigo_em_uso", [
          { campo: "codigo", motivo: "indisponivel" },
        ]);
      }
      throw e;
    }
  }

  async alterarRubrica(
    rubricaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<RubricaApi> {
    const empresaId = this.empresa(ctx);
    const r = await this.prisma.folhaRubrica.findFirst({
      where: { id: rubricaId, empresaId, excluidaEm: null },
    });
    if (!r) throw new NotFoundException();
    if (r.sistema) throw new RecusaDaFolhaException("rubrica_do_sistema");
    const erros: CampoDaFolha[] = [];
    const nome = corpo.nome === undefined ? r.nome : texto(corpo.nome, 80);
    if (!nome || nome.length < 2) {
      erros.push({ campo: "nome", motivo: "invalido" });
    }
    const ativa = corpo.ativa === undefined ? r.ativa : corpo.ativa;
    if (typeof ativa !== "boolean") {
      erros.push({ campo: "ativa", motivo: "invalido" });
    }
    if (erros.length > 0) recusarCamposDaFolha(erros);
    return this.prisma.$transaction(async (tx) => {
      const novo = await tx.folhaRubrica.update({
        where: { id: r.id },
        data: { nome: nome as string, ativa: ativa as boolean },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_rubrica_alterada",
        "folha_rubrica",
        r.id,
      );
      return this.rubricaApi(novo);
    });
  }

  // -------------------------------------------------------- cálculo

  /**
   * Calcular INSS e IRRF (P-30): grava o cálculo de conferência onde não há
   * valor ou onde o valor já era calculado. O digitado à mão ou informado
   * pela contabilidade fica como está (a divergência vira alerta), a não ser
   * que a pessoa peça "usar o cálculo" naquela célula (`usar`).
   * `soDesatualizados`: só refaz o que já era calculado e mudou de base.
   */
  async calcular(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
    soDesatualizados = false,
  ): Promise<{
    versao: number;
    calculados: number;
    /** Dos calculados, os que ganharam outro valor. */
    mudaram: number;
    mantidos: number;
    divergentes: number;
    semTabela: boolean;
    tabelaPrevista: boolean;
  }> {
    const empresaId = this.empresa(ctx);
    const erros: CampoDaFolha[] = [];
    const ids = corpo.folhaPessoaIds;
    if (
      ids !== undefined &&
      (!Array.isArray(ids) ||
        ids.length === 0 ||
        ids.length > 500 ||
        ids.some((x) => typeof x !== "string" || !UUID_V4.test(x)))
    )
      erros.push({ campo: "folhaPessoaIds", motivo: "invalido" });
    const usar = corpo.usar;
    if (
      usar !== undefined &&
      (!Array.isArray(usar) ||
        usar.length > 500 ||
        usar.some(
          (x) =>
            typeof x !== "object" ||
            x === null ||
            typeof (x as Corpo).folhaPessoaId !== "string" ||
            !UUID_V4.test((x as Corpo).folhaPessoaId as string) ||
            typeof (x as Corpo).rubricaId !== "string" ||
            !UUID_V4.test((x as Corpo).rubricaId as string),
        ))
    )
      erros.push({ campo: "usar", motivo: "invalido" });
    if (!inteiroNoIntervalo(corpo.versao, 1, Number.MAX_SAFE_INTEGER))
      erros.push({ campo: "versao", motivo: "obrigatorio" });
    if (erros.length > 0) recusarCamposDaFolha(erros);
    const pedidos = new Set(
      ((usar ?? []) as Corpo[]).map((x) => `${x.folhaPessoaId}:${x.rubricaId}`),
    );
    const { f, ativas, lancamentos, recalcular } = await this.carregarFolha(
      folhaId,
      empresaId,
    );
    if (f.versao !== corpo.versao)
      throw new RecusaDaFolhaException("folha_mudou");
    const alvo = ids
      ? ativas.filter((p) => (ids as string[]).includes(p.folhaPessoaId))
      : ativas;
    if (ids && alvo.length !== (ids as string[]).length)
      throw new NotFoundException();
    let calculados = 0;
    let mudaram = 0;
    let mantidos = 0;
    let divergentes = 0;
    const versao = await this.prisma.$transaction(async (tx) => {
      const travada = await this.travar(tx, folhaId, empresaId, corpo.versao, [
        "aberta",
      ]);
      for (const p of alvo) {
        const ehPedido = (i: ItemDoCalculoApi | null) =>
          !!i && pedidos.has(`${p.folhaPessoaId}:${i.rubricaId}`);
        // Trocando o INSS digitado pelo calculado, o IRRF acompanha.
        const calculo = ehPedido(p.calculo.inss)
          ? recalcular(p.folhaPessoaId, p.tipoVinculo)
          : p.calculo;
        for (const item of [calculo.inss, calculo.irrf]) {
          if (!item) continue;
          // Pediu uma célula: só ela e o que já era calculado mudam.
          if (
            pedidos.size > 0 &&
            !ehPedido(item) &&
            item.estado !== "desatualizado" &&
            item.estado !== "calculado"
          )
            continue;
          // O calculado com o mesmo valor só acerta a memória (mais abaixo).
          if (
            soDesatualizados &&
            item.estado !== "desatualizado" &&
            item.estado !== "calculado"
          )
            continue;
          const memoria = item.memoria.join("\n");
          const valor = new Prisma.Decimal(reaisDe(item.calculado));
          const ls = lancamentos.filter(
            (l) =>
              l.folhaPessoaId === p.folhaPessoaId &&
              l.rubricaId === item.rubricaId,
          );
          if (item.estado === "vazio") {
            const novo = await tx.folhaLancamento.create({
              data: {
                folhaId,
                empresaId,
                folhaPessoaId: p.folhaPessoaId,
                rubricaId: item.rubricaId,
                valor,
                origem: "calculo",
                memoria,
                criadoPorId: ctx.actor.id,
              },
            });
            await tx.folhaLancamentoHistorico.create({
              data: {
                lancamentoId: novo.id,
                folhaId,
                empresaId,
                acao: "criado",
                origem: "calculo",
                valorNovo: valor,
                porId: ctx.actor.id,
              },
            });
            await this.trilha(
              tx,
              ctx,
              empresaId,
              "folha_lancamento_registrado",
              "folha_lancamento",
              novo.id,
            );
            calculados += 1;
            mudaram += 1;
            continue;
          }
          const l = ls.length === 1 ? ls[0]! : null;
          const pedido = pedidos.has(`${p.folhaPessoaId}:${item.rubricaId}`);
          const digitado =
            item.estado === "digitado" || item.estado === "divergente";
          if (!l || (digitado && !pedido)) {
            mantidos += 1;
            if (item.estado === "divergente") divergentes += 1;
            continue;
          }
          const mudaValor = item.estado !== "calculado";
          if (!mudaValor && l.memoria === memoria) {
            calculados += 1;
            continue;
          }
          await tx.folhaLancamento.update({
            where: { id: l.id },
            data: {
              valor,
              memoria,
              origem: "calculo",
              editadoManualmente: false,
            },
          });
          if (mudaValor) {
            await tx.folhaLancamentoHistorico.create({
              data: {
                lancamentoId: l.id,
                folhaId,
                empresaId,
                acao: "alterado",
                origem: "calculo",
                valorAnterior: l.valor,
                valorNovo: valor,
                justificativa: digitado
                  ? "Trocado pelo cálculo de conferência a pedido."
                  : null,
                porId: ctx.actor.id,
              },
            });
            await this.trilha(
              tx,
              ctx,
              empresaId,
              "folha_lancamento_alterado",
              "folha_lancamento",
              l.id,
            );
            mudaram += 1;
          }
          calculados += 1;
        }
      }
      return travada.versao;
    }, TRANSACAO);
    return {
      versao,
      calculados,
      mudaram,
      mantidos,
      divergentes,
      semTabela: alvo.some((p) => p.calculo.semTabela.length > 0),
      tabelaPrevista: alvo.some((p) => p.calculo.tabelaPrevista),
    };
  }

  // ------------------------------------------------------- planilha

  /**
   * A planilha (P-16): as colunas visíveis da folha (as de hoje ou, fechada,
   * as do fechamento) e uma linha por pessoa, com o valor de cada célula, a
   * origem, quem digitou por último e se a célula muda aqui. Salário e
   * Benefícios (automáticos) e células com mais de um lançamento só mudam na
   * tela da pessoa, onde se pede o porquê.
   */
  async planilha(folhaId: string, ctx: Ctx): Promise<PlanilhaDaTelaApi> {
    const empresaId = this.empresa(ctx);
    const r = await this.montarPlanilha(folhaId, empresaId, ctx);
    const empresa = await this.nomeDaEmpresa(empresaId);
    await this.consulta(ctx, empresaId, "folha_pagamento", folhaId);
    return { ...r, empresa };
  }

  /**
   * O resumo da folha para a contabilidade em PDF (P-46): totais por coluna
   * e por pessoa e as observações. Só gera o arquivo; não envia a ninguém.
   */
  async pdfDoResumo(
    folhaId: string,
    ctx: Ctx,
  ): Promise<{ nome: string; bytes: Uint8Array }> {
    const empresaId = this.empresa(ctx);
    const carregado = await this.carregarFolha(folhaId, empresaId);
    const { f, ativas } = carregado;
    const [planilha, empresa, notas] = await Promise.all([
      this.montarPlanilha(folhaId, empresaId, ctx, carregado),
      this.nomeDaEmpresa(empresaId),
      this.prisma.folhaPessoa.findMany({
        where: { folhaId, empresaId, observacao: { not: null } },
        select: { id: true, observacao: true },
      }),
    ]);
    await this.consulta(ctx, empresaId, "folha_pagamento", folhaId);
    const responsavel = f.responsavel
      ? RESPONSAVEL_POR_EXTENSO[f.responsavel]
      : null;
    return {
      nome: `resumo-da-folha-${planilha.competencia}.pdf`,
      bytes: pdfDoResumo({
        empresa,
        planilha,
        dataFechamento: dia(f.dataFechamento),
        dataPagamento: dia(f.dataPagamento),
        responsavel:
          responsavel && f.responsavelNome
            ? `${responsavel} (${f.responsavelNome})`
            : responsavel,
        matriculas: new Map(ativas.map((p) => [p.folhaPessoaId, p.matricula])),
        observacaoDaFolha: f.observacao,
        observacoes: new Map(notas.map((n) => [n.id, n.observacao ?? ""])),
        geradoEm: emSaoPaulo(new Date()).dia,
      }),
    };
  }

  private async nomeDaEmpresa(empresaId: string): Promise<string> {
    const e = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { nome: true },
    });
    return e?.nome ?? "Evolli";
  }

  private async montarPlanilha(
    folhaId: string,
    empresaId: string,
    ctx: Ctx,
    carregado?: FolhaCarregada,
  ): Promise<PlanilhaApi> {
    const { f, c, ativas, lancamentos } =
      carregado ?? (await this.carregarFolha(folhaId, empresaId));
    const fora = foraDe(f.colunasFora);
    const todas = await this.prisma.folhaRubrica.findMany({
      where: { empresaId },
      orderBy: [{ ordem: "asc" }, { nome: "asc" }],
    });
    const colunas = todas
      .filter(
        (r) =>
          colunaVisivel(r, fora) && (fora !== null || r.excluidaEm === null),
      )
      .sort((a, b) => GRUPOS.indexOf(a.grupo) - GRUPOS.indexOf(b.grupo));
    const historico = lancamentos.length
      ? await this.prisma.folhaLancamentoHistorico.findMany({
          where: {
            folhaId,
            empresaId,
            lancamentoId: { in: lancamentos.map((l) => l.id) },
          },
          orderBy: { em: "desc" },
          select: { lancamentoId: true, porId: true, em: true, origem: true },
        })
      : [];
    const ultimo = new Map<string, (typeof historico)[number]>();
    for (const h of historico)
      if (!ultimo.has(h.lancamentoId)) ultimo.set(h.lancamentoId, h);
    const nomes = await this.nomesDeContas(historico.map((h) => h.porId));
    const editar = this.podeEditar(ctx) && f.situacao === "aberta";
    const linhas = ativas.map((p): LinhaDaPlanilhaApi => {
      const meus = lancamentos.filter(
        (l) => l.folhaPessoaId === p.folhaPessoaId,
      );
      const celulas: Record<string, CelulaApi> = {};
      for (const col of colunas) {
        const ls = meus.filter((l) => l.rubricaId === col.id);
        const automatica =
          (col.sistema && RUBRICAS_AUTOMATICAS.has(col.codigo)) ||
          ls.some((l) => AUTOMATICAS.has(l.origem));
        const bloqueio: CelulaApi["bloqueio"] = !editar
          ? "somente_leitura"
          : automatica
            ? "automatica"
            : !col.editavel
              ? "coluna"
              : ls.length > 1
                ? "varios"
                : null;
        const h = ls.length === 1 ? ultimo.get(ls[0]!.id) : undefined;
        const digitado =
          h && (h.origem === "manual" || h.origem === "contabilidade");
        const item = [p.calculo.inss, p.calculo.irrf].find(
          (i) => i?.rubricaId === col.id,
        );
        celulas[col.id] = {
          calculado: item ? item.calculado : null,
          divergente: item?.estado === "divergente",
          centavos: ls.reduce(
            (s, l) => s + (centavosDoDecimal(l.valor) ?? 0),
            0,
          ),
          quantos: ls.length,
          origem: ls.length === 1 ? ls[0]!.origem : null,
          editavel: bloqueio === null,
          bloqueio,
          por: digitado ? (nomes.get(h.porId) ?? null) : null,
          em: digitado ? h.em.toISOString() : null,
        };
      }
      return {
        folhaPessoaId: p.folhaPessoaId,
        colaboradorId: p.colaboradorId,
        nome: p.nome,
        matricula: p.matricula,
        cargo: p.cargo,
        departamento: p.departamento,
        centroDeCusto: p.centroDeCusto,
        tipoVinculo: p.tipoVinculo,
        codigos: p.inconsistencias.map((i) => i.codigo),
        admitidoNoMes: (p.dataAdmissao ?? "").startsWith(c),
        bloqueios: p.inconsistencias.filter((i) => i.nivel === "bloqueia")
          .length,
        alertas: p.inconsistencias.filter((i) => i.nivel === "alerta").length,
        editados: meus.some(
          (l) =>
            l.editadoManualmente ||
            l.origem === "manual" ||
            l.origem === "contabilidade",
        ),
        totais: p.totais,
        celulas,
      };
    });
    return {
      folhaId: f.id,
      competencia: c,
      situacao: f.situacao,
      versao: f.versao,
      permissoes: { editar },
      colunas: colunas.map((r) => this.rubricaApi(r)),
      linhas,
    };
  }

  /**
   * Grava células da planilha (P-20, P-21): cada uma leva o valor que a
   * pessoa viu (`de`) e o novo (`para`), em centavos (quantidade: em
   * centésimos). A que mudou no servidor, travou ou é de quem saiu da folha
   * volta como conflito e as outras são gravadas; `forcar` grava por cima.
   * Zero tira o lançamento, menos em INSS e IRRF, onde é um valor digitado
   * (o cálculo não o troca). Cada célula gravada fica no histórico e na trilha,
   * sem valores na trilha.
   */
  async gravarCelulas(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{
    ok: boolean;
    conflitos: ConflitoDeCelulaApi[];
    gravadas: number;
    versao: number | null;
    linhas: LinhaDaPlanilhaApi[];
  }> {
    const empresaId = this.empresa(ctx);
    const erros: CampoDaFolha[] = [];
    const lista = corpo.celulas;
    if (
      !Array.isArray(lista) ||
      lista.length === 0 ||
      lista.length > 500 ||
      lista.some((x) => typeof x !== "object" || x === null)
    ) {
      recusarCamposDaFolha([{ campo: "celulas", motivo: "invalido" }]);
    }
    if (corpo.forcar !== undefined && typeof corpo.forcar !== "boolean")
      erros.push({ campo: "forcar", motivo: "invalido" });
    const celulas = (lista as Corpo[]).map((x) => ({
      folhaPessoaId: x.folhaPessoaId as string,
      rubricaId: x.rubricaId as string,
      de: x.de as number,
      para: x.para as number,
      sugestao: x.sugestao as IdDaSugestao | undefined,
      // Desfazer num INSS/IRRF que estava vazio: volta a ficar sem valor.
      vazio: x.vazio === true,
    }));
    // Sugestão da escala: uma célula por vez, conferida com a escala de agora.
    if (
      celulas.some(
        (x) =>
          x.sugestao !== undefined &&
          (celulas.length > 1 ||
            !(IDS_DAS_SUGESTOES as readonly string[]).includes(x.sugestao)),
      )
    )
      erros.push({ campo: "celulas.sugestao", motivo: "invalido" });
    for (const x of celulas) {
      if (typeof x.folhaPessoaId !== "string" || !UUID_V4.test(x.folhaPessoaId))
        erros.push({ campo: "celulas.folhaPessoaId", motivo: "invalido" });
      if (typeof x.rubricaId !== "string" || !UUID_V4.test(x.rubricaId))
        erros.push({ campo: "celulas.rubricaId", motivo: "invalido" });
      if (!inteiroNoIntervalo(x.de, 0, Number.MAX_SAFE_INTEGER))
        erros.push({ campo: "celulas.de", motivo: "invalido" });
      if (!inteiroNoIntervalo(x.para, 0, 99_999_999))
        erros.push({ campo: "celulas.para", motivo: "fora_do_limite" });
      if (x.vazio && x.para !== 0)
        erros.push({ campo: "celulas.vazio", motivo: "invalido" });
    }
    const chave = (p: string, r: string) => `${p}:${r}`;
    if (
      new Set(celulas.map((x) => chave(x.folhaPessoaId, x.rubricaId))).size !==
      celulas.length
    )
      erros.push({ campo: "celulas", motivo: "invalido" });
    if (erros.length > 0) recusarCamposDaFolha(erros);
    const forcar = corpo.forcar === true;
    let memoriaDaSugestao: string | null = null;
    const pedida = celulas[0]!;
    if (pedida.sugestao !== undefined) {
      const { sugestoes } = await this.montarSugestoes(
        folhaId,
        pedida.folhaPessoaId,
        ctx,
      );
      const s = sugestoes.find((y) => y.id === pedida.sugestao);
      if (
        s?.coluna?.rubricaId !== pedida.rubricaId ||
        s.centavos !== pedida.para
      )
        throw new RecusaDaFolhaException("sugestao_mudou");
      memoriaDaSugestao = s.memoria;
    }

    const conflitos: ConflitoDeCelulaApi[] = [];
    let gravadas = 0;
    const versao = await this.prisma.$transaction(async (tx) => {
      // Trava a folha (sem pedir a versão: o conflito é por célula).
      const n = await tx.folhaPagamento.updateMany({
        where: {
          id: folhaId,
          empresaId,
          excluidaEm: null,
          situacao: "aberta",
        },
        data: { versao: { increment: 1 } },
      });
      if (n.count === 0) {
        const existe = await tx.folhaPagamento.findFirst({
          where: { id: folhaId, empresaId, excluidaEm: null },
          select: { id: true },
        });
        if (!existe) throw new NotFoundException();
        throw new RecusaDaFolhaException("folha_travada");
      }
      const pessoaIds = [...new Set(celulas.map((x) => x.folhaPessoaId))];
      const rubricaIds = [...new Set(celulas.map((x) => x.rubricaId))];
      const [pessoas, rubricas, atuais] = await Promise.all([
        tx.folhaPessoa.findMany({
          where: { id: { in: pessoaIds }, folhaId, empresaId },
          select: { id: true, removidaEm: true },
        }),
        tx.folhaRubrica.findMany({
          where: { id: { in: rubricaIds }, empresaId },
        }),
        tx.folhaLancamento.findMany({
          where: {
            folhaId,
            empresaId,
            removidoEm: null,
            folhaPessoaId: { in: pessoaIds },
            rubricaId: { in: rubricaIds },
          },
        }),
      ]);
      const plano: {
        x: (typeof celulas)[number];
        r: (typeof rubricas)[number];
        l: (typeof atuais)[number] | null;
        tira: boolean;
      }[] = [];
      for (const x of celulas) {
        const p = pessoas.find((y) => y.id === x.folhaPessoaId);
        const r = rubricas.find((y) => y.id === x.rubricaId);
        if (!p || !r) throw new NotFoundException();
        if (p.removidaEm) {
          conflitos.push({ ...chaveDe(x), motivo: "removido", atual: null });
          continue;
        }
        const ls = atuais.filter(
          (l) => l.folhaPessoaId === p.id && l.rubricaId === r.id,
        );
        if (
          !r.ativa ||
          r.excluidaEm ||
          !r.editavel ||
          (r.sistema && RUBRICAS_AUTOMATICAS.has(r.codigo)) ||
          ls.length > 1 ||
          ls.some((l) => AUTOMATICAS.has(l.origem))
        ) {
          conflitos.push({
            ...chaveDe(x),
            motivo: "bloqueada",
            atual: ls.reduce(
              (soma, l) => soma + (centavosDoDecimal(l.valor) ?? 0),
              0,
            ),
          });
          continue;
        }
        const atual = ls[0] ? (centavosDoDecimal(ls[0].valor) ?? 0) : 0;
        if (!forcar && atual !== x.de) {
          conflitos.push({ ...chaveDe(x), motivo: "mudou", atual });
          continue;
        }
        const tira = x.para === 0 && (x.vazio || !ENCARGOS.has(r.codigo));
        const muda = tira ? !!ls[0] : atual !== x.para || !ls[0];
        if (muda) plano.push({ x, r, l: ls[0] ?? null, tira });
      }
      for (const { x, r, l, tira } of plano) {
        const valor = new Prisma.Decimal(reaisDe(x.para));
        if (l && tira) {
          await tx.folhaLancamento.update({
            where: { id: l.id },
            data: { removidoEm: new Date() },
          });
          await tx.folhaLancamentoHistorico.create({
            data: {
              lancamentoId: l.id,
              folhaId,
              empresaId,
              acao: "removido",
              origem: l.origem,
              valorAnterior: l.valor,
              porId: ctx.actor.id,
            },
          });
          await this.trilha(
            tx,
            ctx,
            empresaId,
            "folha_lancamento_removido",
            "folha_lancamento",
            l.id,
          );
        } else if (l) {
          // O calculado que se digita por cima passa a ser digitado.
          const origem: OrigemLancamentoFolha =
            l.origem !== "calculo"
              ? l.origem
              : r.somenteInformada
                ? "contabilidade"
                : "manual";
          await tx.folhaLancamento.update({
            where: { id: l.id },
            // Outro valor, outra conta: a memória acompanha.
            data: {
              valor,
              origem,
              memoria: memoriaDaSugestao ?? memoriaDoDigitado(origem),
            },
          });
          await tx.folhaLancamentoHistorico.create({
            data: {
              lancamentoId: l.id,
              folhaId,
              empresaId,
              acao: "alterado",
              origem,
              valorAnterior: l.valor,
              valorNovo: valor,
              porId: ctx.actor.id,
            },
          });
          await this.trilha(
            tx,
            ctx,
            empresaId,
            "folha_lancamento_alterado",
            "folha_lancamento",
            l.id,
          );
        } else {
          const origem: OrigemLancamentoFolha = r.somenteInformada
            ? "contabilidade"
            : "manual";
          const novo = await tx.folhaLancamento.create({
            data: {
              folhaId,
              empresaId,
              folhaPessoaId: x.folhaPessoaId,
              rubricaId: r.id,
              valor,
              origem,
              memoria: memoriaDaSugestao ?? memoriaDoDigitado(origem),
              criadoPorId: ctx.actor.id,
            },
          });
          await tx.folhaLancamentoHistorico.create({
            data: {
              lancamentoId: novo.id,
              folhaId,
              empresaId,
              acao: "criado",
              origem,
              valorNovo: valor,
              porId: ctx.actor.id,
            },
          });
          await this.trilha(
            tx,
            ctx,
            empresaId,
            "folha_lancamento_registrado",
            "folha_lancamento",
            novo.id,
          );
        }
        gravadas += 1;
      }
      const f = await tx.folhaPagamento.findUniqueOrThrow({
        where: { id: folhaId },
        select: { versao: true },
      });
      return f.versao;
    }, TRANSACAO);
    const tocadas = new Set(celulas.map((x) => x.folhaPessoaId));
    const p = await this.montarPlanilha(folhaId, empresaId, ctx);
    return {
      ok: conflitos.length === 0,
      conflitos,
      gravadas,
      versao,
      linhas: p.linhas.filter((l) => tocadas.has(l.folhaPessoaId)),
    };
  }

  // ------------------------------------------------------------ ano

  async ano(anoTexto: string | undefined, ctx: Ctx): Promise<MesDoAnoApi[]> {
    const meses = await this.mesesDoAno(anoTexto, ctx);
    await this.consulta(ctx, this.empresa(ctx), "folha_pagamento", null);
    return meses;
  }

  /**
   * A folha do cartão de destaque, de qualquer ano: a do mês corrente; sem
   * ela, a mais recente em aberto; sem nenhuma em aberto, a última criada.
   */
  async atual(ctx: Ctx): Promise<{ atual: FolhaAtualApi | null }> {
    const empresaId = this.empresa(ctx);
    const folhas = await this.prisma.folhaPagamento.findMany({
      where: { empresaId, excluidaEm: null },
      select: { competencia: true, situacao: true },
      orderBy: { competencia: "desc" },
    });
    const hoje = emSaoPaulo(new Date()).dia.slice(0, 7);
    const alvo =
      folhas.find((f) => competenciaDe(f.competencia) === hoje) ??
      folhas.find((f) => f.situacao !== "fechada") ??
      folhas[0];
    if (!alvo) return { atual: null };
    const c = competenciaDe(alvo.competencia);
    const antes = folhas.find((f) => competenciaDe(f.competencia) < c);
    const lidos = new Map<string, MesDoAnoApi[]>();
    const mes = async (x: Competencia) => {
      const a = x.slice(0, 4);
      if (!lidos.has(a)) lidos.set(a, await this.mesesDoAno(a, ctx));
      return lidos.get(a)!.find((m) => m.competencia === x)!;
    };
    const anterior = antes ? await mes(competenciaDe(antes.competencia)) : null;
    return {
      atual: {
        mes: await mes(c),
        anterior: anterior?.totais
          ? {
              competencia: anterior.competencia,
              liquido: anterior.totais.liquido,
            }
          : null,
      },
    };
  }

  private async mesesDoAno(
    anoTexto: string | undefined,
    ctx: Ctx,
  ): Promise<MesDoAnoApi[]> {
    const empresaId = this.empresa(ctx);
    const ano =
      anoTexto === undefined ? new Date().getUTCFullYear() : Number(anoTexto);
    if (!Number.isInteger(ano) || !competenciaValida(`${ano}-01`)) {
      recusarCamposDaFolha([{ campo: "ano", motivo: "invalido" }]);
    }
    const folhas = await this.prisma.folhaPagamento.findMany({
      where: {
        empresaId,
        excluidaEm: null,
        competencia: {
          gte: inicioDaCompetencia(`${ano}-01`),
          lte: inicioDaCompetencia(`${ano}-12`),
        },
      },
    });
    const ids = folhas.map((f) => f.id);
    const lancamentos = ids.length
      ? await this.prisma.folhaLancamento.findMany({
          where: {
            folhaId: { in: ids },
            empresaId,
            removidoEm: null,
            pessoa: { removidaEm: null },
          },
          select: {
            folhaId: true,
            folhaPessoaId: true,
            valor: true,
            rubrica: {
              select: {
                id: true,
                natureza: true,
                ativa: true,
                excluidaEm: true,
                formato: true,
              },
            },
          },
        })
      : [];
    const pessoas = ids.length
      ? await this.prisma.folhaPessoa.groupBy({
          by: ["folhaId"],
          where: { folhaId: { in: ids }, empresaId, removidaEm: null },
          _count: { _all: true },
        })
      : [];
    const cfg = await this.prisma.folhaConfiguracao.findUnique({
      where: { empresaId },
    });
    // Base (P-09): a folha viva mais recente antes de cada mês, inclusive de
    // anos anteriores.
    const anteriores = await this.prisma.folhaPagamento.findMany({
      where: {
        empresaId,
        excluidaEm: null,
        competencia: { lte: inicioDaCompetencia(`${ano + 1}-01`) },
      },
      select: { id: true, competencia: true },
      orderBy: { competencia: "desc" },
    });
    const baseDe = (c: Competencia) =>
      anteriores.find((x) => competenciaDe(x.competencia) < c)?.id ?? null;
    const criadas = new Set(
      anteriores.map((x) => competenciaDe(x.competencia)),
    );
    const seguinteLivre = (c: Competencia) => {
      const [a, m] = anoMes(c);
      return !criadas.has(
        m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`,
      );
    };
    return Array.from({ length: 12 }, (_, i) => {
      const competencia = `${ano}-${String(i + 1).padStart(2, "0")}`;
      const f = folhas.find(
        (x) => competenciaDe(x.competencia) === competencia,
      );
      if (!f) {
        const datas = datasDaFolha(
          {
            diaFechamento: cfg?.diaFechamento ?? null,
            diaPagamento: cfg?.diaPagamento ?? null,
            pagamentoMesSeguinte: cfg?.pagamentoMesSeguinte ?? null,
          },
          competencia,
        );
        return {
          competencia,
          folhaId: null,
          situacao: null,
          pessoas: 0,
          totais: null,
          ...datas,
          pagamentoForaDoPrazo: pagamentoForaDoPrazo(
            competencia,
            datas.dataPagamento,
          ),
          baseFolhaId: baseDe(competencia),
          versao: null,
          seguinteLivre: seguinteLivre(competencia),
        };
      }
      const fora = foraDe(f.colunasFora);
      const totais = totaisDaPessoa(
        lancamentos
          .filter((l) => l.folhaId === f.id && contaNosTotais(l.rubrica, fora))
          .map((l) => ({
            natureza: l.rubrica.natureza,
            centavos: centavosDoDecimal(l.valor) ?? 0,
          })),
      );
      return {
        competencia,
        folhaId: f.id,
        situacao: f.situacao,
        pessoas: pessoas.find((p) => p.folhaId === f.id)?._count._all ?? 0,
        totais,
        dataFechamento: dia(f.dataFechamento),
        dataPagamento: dia(f.dataPagamento),
        pagamentoForaDoPrazo: pagamentoForaDoPrazo(
          competencia,
          dia(f.dataPagamento),
        ),
        baseFolhaId: baseDe(competencia),
        versao: f.versao,
        seguinteLivre: seguinteLivre(competencia),
      };
    });
  }

  /** Primeira folha (P-08): quem entra e a soma dos salários do cadastro. */
  async previaDaAbertura(
    competencia: unknown,
    datasDigitadas: {
      diaFechamento?: string | undefined;
      diaPagamento?: string | undefined;
      pagamentoMesSeguinte?: string | undefined;
    },
    ctx: Ctx,
  ): Promise<PreviaDaAberturaApi> {
    const empresaId = this.empresa(ctx);
    if (!competenciaValida(competencia)) {
      recusarCamposDaFolha([{ campo: "competencia", motivo: "invalido" }]);
    }
    const c = competencia as Competencia;
    const [empresa, existente, contratados] = await Promise.all([
      this.prisma.empresa.findUniqueOrThrow({
        where: { id: empresaId },
        select: { nome: true },
      }),
      this.prisma.folhaPagamento.findFirst({
        where: {
          empresaId,
          competencia: inicioDaCompetencia(c),
          excluidaEm: null,
        },
        select: { id: true },
      }),
      this.prisma.vinculoFuncional.findMany({
        where: {
          empresaId,
          situacao: { in: ["ativo", "encerrado"] },
          OR: [
            { dataDesligamento: null },
            { dataDesligamento: { gte: inicioDaCompetencia(c) } },
          ],
        },
        select: {
          id: true,
          dataAdmissao: true,
          dataDesligamento: true,
          colaborador: { select: { nome: true } },
        },
      }),
    ]);
    const situacoes = contratados
      .map((v) => ({
        id: v.id,
        nome: v.colaborador.nome,
        e: elegibilidadeNaCompetencia(v, c),
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    const vinculos = situacoes.filter((v) => v.e.elegivel);
    const salarios = await this.prisma.alteracaoSalarial.findMany({
      where: {
        empresaId,
        vinculoId: { in: vinculos.map((v) => v.id) },
        removidaEm: null,
        vigenciaInicio: { lte: fimDaCompetencia(c) },
      },
      orderBy: [{ vigenciaInicio: "desc" }, { criadoEm: "desc" }],
      select: { vinculoId: true, salarioBruto: true },
    });
    let soma = 0;
    let semSalario = 0;
    for (const v of vinculos) {
      const s = salarios.find((x) => x.vinculoId === v.id);
      if (!s) semSalario += 1;
      else soma += centavosDoDecimal(s.salarioBruto) ?? 0;
    }
    const cfg = await this.prisma.folhaConfiguracao.findUnique({
      where: { empresaId },
    });
    // As datas do formulário (ainda não salvas) valem sobre as salvas.
    const diaDe = (t: string | undefined, salvo: number | null) => {
      if (t === undefined) return salvo;
      const n = Number(t);
      return t !== "" && inteiroNoIntervalo(n, 1, 31) ? n : null;
    };
    const mesSeguinte =
      datasDigitadas.pagamentoMesSeguinte === undefined
        ? (cfg?.pagamentoMesSeguinte ?? null)
        : datasDigitadas.pagamentoMesSeguinte === "true";
    const datas = datasDaFolha(
      {
        diaFechamento: diaDe(
          datasDigitadas.diaFechamento,
          cfg?.diaFechamento ?? null,
        ),
        diaPagamento: diaDe(
          datasDigitadas.diaPagamento,
          cfg?.diaPagamento ?? null,
        ),
        pagamentoMesSeguinte: mesSeguinte,
      },
      c,
    );
    await this.consulta(ctx, empresaId, "folha_pagamento", null);
    return {
      competencia: c,
      empresa: empresa.nome,
      folhaId: existente?.id ?? null,
      pessoas: vinculos.length,
      nomes: vinculos.map((v) => v.nome),
      fora: situacoes.flatMap((v) =>
        v.e.elegivel ? [] : [{ nome: v.nome, motivo: v.e.motivo }],
      ),
      salarios: soma,
      semSalario,
      ...datas,
      pagamentoForaDoPrazo: pagamentoForaDoPrazo(c, datas.dataPagamento),
    };
  }

  // ----------------------------------------------------- abertura (F1)

  async abrir(
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ folhaId: string; criada: boolean }> {
    const empresaId = this.empresa(ctx);
    const competencia = corpo.competencia;
    if (!competenciaValida(competencia)) {
      recusarCamposDaFolha([{ campo: "competencia", motivo: "invalido" }]);
    }
    const inicio = inicioDaCompetencia(competencia);
    const existente = await this.prisma.folhaPagamento.findFirst({
      where: { empresaId, competencia: inicio, excluidaEm: null },
      select: { id: true },
    });
    if (existente) return { folhaId: existente.id, criada: false };
    // P-09 — base: uma folha viva anterior da mesma empresa.
    const baseFolhaId = corpo.baseFolhaId ?? null;
    let base: {
      id: string;
      competencia: Date;
      dataFechamento: Date | null;
      dataPagamento: Date | null;
      responsavel: ResponsavelFolha | null;
      responsavelNome: string | null;
      abertaEm: Date;
    } | null = null;
    if (baseFolhaId !== null) {
      base =
        typeof baseFolhaId === "string" && UUID_V4.test(baseFolhaId)
          ? await this.prisma.folhaPagamento.findFirst({
              where: { id: baseFolhaId, empresaId, excluidaEm: null },
              select: {
                id: true,
                competencia: true,
                dataFechamento: true,
                dataPagamento: true,
                responsavel: true,
                responsavelNome: true,
                abertaEm: true,
              },
            })
          : null;
      if (!base || competenciaDe(base.competencia) >= competencia) {
        recusarCamposDaFolha([{ campo: "baseFolhaId", motivo: "invalido" }]);
      }
    }
    let criada: { folhaId: string; criada: boolean };
    try {
      criada = await this.prisma.$transaction(async (tx) => {
        await this.garantirRubricas(tx, empresaId);
        const cfg = await tx.folhaConfiguracao.findUnique({
          where: { empresaId },
        });
        // A base vale até alguém mudar "Configurar a folha" depois dela.
        const daBase =
          base && !(cfg && cfg.atualizadoEm > base.abertaEm) ? base : null;
        const dias = {
          diaFechamento: cfg?.diaFechamento ?? null,
          diaPagamento: cfg?.diaPagamento ?? null,
          pagamentoMesSeguinte: cfg?.pagamentoMesSeguinte ?? null,
        };
        const datas = daBase
          ? datasPelaBase(
              {
                dataFechamento: dia(daBase.dataFechamento),
                dataPagamento: dia(daBase.dataPagamento),
              },
              dias,
              competenciaDe(daBase.competencia),
              competencia,
            )
          : datasDaFolha(dias, competencia);
        const folha = await tx.folhaPagamento.create({
          data: {
            empresaId,
            competencia: inicio,
            dataFechamento: datas.dataFechamento
              ? new Date(`${datas.dataFechamento}T00:00:00Z`)
              : null,
            dataPagamento: datas.dataPagamento
              ? new Date(`${datas.dataPagamento}T00:00:00Z`)
              : null,
            responsavel: (daBase ?? cfg)?.responsavel ?? null,
            responsavelNome: (daBase ?? cfg)?.responsavelNome ?? null,
            // A observação é do mês: só a primeira folha usa a que se
            // escreveu ao configurar.
            observacao: base ? null : (cfg?.observacao ?? null),
            abertaPorId: ctx.actor.id,
          },
        });
        const vinculos = await this.vinculosElegiveis(
          tx,
          empresaId,
          competencia,
        );
        const ids: string[] = [];
        for (const v of vinculos) {
          const p = await tx.folhaPessoa.create({
            data: {
              folhaId: folha.id,
              empresaId,
              vinculoId: v.id,
              incluidaPorId: ctx.actor.id,
            },
          });
          ids.push(p.id);
        }
        await this.sincronizarPessoas(
          tx,
          ctx,
          folha.id,
          empresaId,
          competencia,
          ids,
        );
        if (base) {
          await this.copiarDaBase(tx, ctx, base.id, folha.id, empresaId);
        }
        await tx.folhaEvento.create({
          data: {
            folhaId: folha.id,
            empresaId,
            tipo: "aberta",
            quantidade: ids.length,
            porId: ctx.actor.id,
          },
        });
        await this.trilha(
          tx,
          ctx,
          empresaId,
          "folha_aberta",
          "folha_pagamento",
          folha.id,
        );
        return { folhaId: folha.id, criada: true };
      }, TRANSACAO);
    } catch (e) {
      // F1 — duas aberturas ao mesmo tempo: a segunda recebe a mesma folha.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        const f = await this.prisma.folhaPagamento.findFirst({
          where: { empresaId, competencia: inicio, excluidaEm: null },
          select: { id: true },
        });
        if (f) return { folhaId: f.id, criada: false };
      }
      throw e;
    }
    // Criada a partir de outra, já nasce com INSS e IRRF de conferência (a
    // primeira folha calcula na própria geração). O digitado que veio da
    // base não muda.
    if (base) await this.calcularAgora(criada.folhaId, ctx);
    return criada;
  }

  /** Calcula com a versão de agora; se a folha mudou no meio, deixa estar. */
  private async calcularAgora(
    folhaId: string,
    ctx: Ctx,
    folhaPessoaIds?: string[],
  ) {
    const f = await this.prisma.folhaPagamento.findFirst({
      where: { id: folhaId, empresaId: this.empresa(ctx), excluidaEm: null },
      select: { versao: true },
    });
    if (!f) return;
    try {
      await this.calcular(
        folhaId,
        { versao: f.versao, ...(folhaPessoaIds ? { folhaPessoaIds } : {}) },
        ctx,
      );
    } catch (e) {
      if (!(e instanceof RecusaDaFolhaException)) throw e;
    }
  }

  /**
   * P-09 — copia da base o que foi digitado (origem manual ou contabilidade)
   * para as mesmas pessoas (mesmo vínculo) da folha nova. Salário e
   * benefícios não vêm: saem do cadastro do mês (sincronização). Rubrica
   * inativa não é copiada.
   */
  private async copiarDaBase(
    tx: Db,
    ctx: Ctx,
    baseId: string,
    folhaId: string,
    empresaId: string,
  ) {
    const [pessoasNovas, daBase] = await Promise.all([
      tx.folhaPessoa.findMany({
        where: { folhaId, empresaId, removidaEm: null },
        select: { id: true, vinculoId: true },
      }),
      tx.folhaLancamento.findMany({
        where: {
          folhaId: baseId,
          empresaId,
          removidoEm: null,
          origem: { in: ["manual", "contabilidade"] },
          pessoa: { removidaEm: null },
          rubrica: { ativa: true, excluidaEm: null },
        },
        include: {
          pessoa: { select: { vinculoId: true } },
          folha: { select: { competencia: true } },
        },
        orderBy: { criadoEm: "asc" },
      }),
    ]);
    for (const l of daBase) {
      const destino = pessoasNovas.find(
        (p) => p.vinculoId === l.pessoa.vinculoId,
      );
      if (!destino) continue;
      const [a, m] = anoMes(competenciaDe(l.folha.competencia));
      const novo = await tx.folhaLancamento.create({
        data: {
          folhaId,
          empresaId,
          folhaPessoaId: destino.id,
          rubricaId: l.rubricaId,
          descricao: l.descricao,
          quantidade: l.quantidade,
          valor: l.valor,
          origem: l.origem,
          // Só a última origem (copiar todo mês não acumula o texto).
          memoria:
            `Copiado da folha de ${String(m).padStart(2, "0")}/${a} (base). ${l.memoria.replace(/^(Copiado da folha de \d{2}\/\d{4} \(base\)\. )+/, "")}`.slice(
              0,
              1000,
            ),
          editadoManualmente: l.editadoManualmente,
          criadoPorId: ctx.actor.id,
        },
      });
      await tx.folhaLancamentoHistorico.create({
        data: {
          lancamentoId: novo.id,
          folhaId,
          empresaId,
          acao: "criado",
          origem: l.origem,
          valorNovo: l.valor,
          porId: ctx.actor.id,
        },
      });
    }
  }

  /** P-05 — exclui a folha não fechada (lógica); a competência volta a "não criada". */
  async excluir(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ excluida: true }> {
    const empresaId = this.empresa(ctx);
    return this.prisma.$transaction(async (tx) => {
      await this.travar(tx, folhaId, empresaId, corpo.versao, [
        "aberta",
        "em_conferencia",
      ]);
      await tx.folhaPagamento.update({
        where: { id: folhaId },
        data: { excluidaEm: new Date(), excluidaPorId: ctx.actor.id },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_excluida",
        "folha_pagamento",
        folhaId,
      );
      return { excluida: true as const };
    });
  }

  private async vinculosElegiveis(db: Db, empresaId: string, c: Competencia) {
    const vinculos = await db.vinculoFuncional.findMany({
      where: {
        empresaId,
        situacao: { in: ["ativo", "encerrado"] },
        dataAdmissao: { lte: fimDaCompetencia(c) },
        OR: [
          { dataDesligamento: null },
          { dataDesligamento: { gte: inicioDaCompetencia(c) } },
        ],
      },
      select: { id: true, dataAdmissao: true, dataDesligamento: true },
      orderBy: { dataAdmissao: "asc" },
    });
    return vinculos.filter((v) => elegibilidadeNaCompetencia(v, c).elegivel);
  }

  // ---------------------------------------------- sincronização (F3)

  /**
   * O que o cadastro pede na folha do mês: o salário da linha do tempo
   * (proporcional na admissão) e os benefícios. Só leitura.
   */
  private async doCadastro(
    db: Db,
    empresaId: string,
    c: Competencia,
    pessoas: readonly {
      id: string;
      vinculoId: string;
      vinculo: { colaboradorId: string; dataAdmissao: Date | null };
    }[],
  ): Promise<Map<string, Desejado[]>> {
    const salarios = await db.alteracaoSalarial.findMany({
      where: {
        empresaId,
        vinculoId: { in: pessoas.map((p) => p.vinculoId) },
        removidaEm: null,
        vigenciaInicio: { lte: fimDaCompetencia(c) },
      },
      orderBy: [{ vigenciaInicio: "desc" }, { criadoEm: "desc" }],
    });
    const beneficios = await this.beneficios.valoresParaFolha(db, empresaId, c);
    const r = new Map<string, Desejado[]>();
    for (const p of pessoas) {
      const desejados: Desejado[] = [];
      const s = salarios.find((x) => x.vinculoId === p.vinculoId);
      if (s) {
        const cheio = centavosDoDecimal(s.salarioBruto) ?? 0;
        const vigencia = dia(s.vigenciaInicio)?.split("-").reverse().join("/");
        const admissao = dia(p.vinculo.dataAdmissao);
        // Admissão no mês: proporcional no mês comercial de 30 dias (P-34).
        const prop =
          admissao && admissao.startsWith(c)
            ? salarioProporcional(cheio, Number(admissao.slice(8, 10)))
            : null;
        desejados.push({
          rubricaCodigo: "SALARIO_BASE",
          origem: "cadastro",
          origemId: s.id,
          descricao: null,
          centavos: prop && prop.dias < 30 ? prop.centavos : cheio,
          memoria:
            prop && prop.dias < 30
              ? `Salário de ${reaisNoTexto(cheio)} da linha do tempo salarial (vigente desde ${vigencia}), proporcional à admissão em ${admissao!
                  .slice(5)
                  .split("-")
                  .reverse()
                  .join(
                    "/",
                  )}: ${reaisNoTexto(cheio)} ÷ 30 × ${prop.dias} dias = ${reaisNoTexto(prop.centavos)} (mês comercial de 30 dias).`
              : `Salário da linha do tempo salarial, vigente desde ${vigencia}.`,
        });
      }
      for (const b of beneficios.filter(
        (x) => x.colaboradorId === p.vinculo.colaboradorId,
      )) {
        desejados.push({
          rubricaCodigo:
            b.tipo === "desconto"
              ? "BENEFICIO_DESCONTO"
              : "BENEFICIO_ADICIONAL",
          origem: "beneficio",
          origemId: b.beneficioId,
          descricao: b.nome,
          centavos: b.centavos,
          memoria:
            (b.tipo === "desconto"
              ? `Parte do colaborador em ${b.nome} no mês, conforme o módulo Benefícios.`
              : `${b.nome} pago em folha no mês, conforme o módulo Benefícios.`) +
            contaDosDias(b),
        });
      }
      r.set(p.id, desejados);
    }
    return r;
  }

  /**
   * Quem tem salário ou benefício diferente do cadastro de agora: a folha
   * só muda com "Atualizar com o cadastro"; até lá, é um alerta. O que foi
   * ajustado ou tirado à mão não conta.
   */
  private async cadastroMudou(
    folhaId: string,
    empresaId: string,
    c: Competencia,
    pessoas: readonly {
      id: string;
      vinculoId: string;
      vinculo: { colaboradorId: string; dataAdmissao: Date | null };
    }[],
  ): Promise<Set<string>> {
    const r = new Set<string>();
    if (pessoas.length === 0) return r;
    const [desejados, atuais] = await Promise.all([
      this.doCadastro(this.prisma, empresaId, c, pessoas),
      this.prisma.folhaLancamento.findMany({
        where: {
          folhaId,
          empresaId,
          origem: { in: ["cadastro", "beneficio"] },
        },
        select: {
          folhaPessoaId: true,
          origemId: true,
          valor: true,
          removidoEm: true,
          editadoManualmente: true,
          rubrica: { select: { codigo: true } },
        },
      }),
    ]);
    for (const p of pessoas) {
      const meus = atuais.filter((l) => l.folhaPessoaId === p.id);
      const salarioAMao = meus.some(
        (l) => l.rubrica.codigo === "SALARIO_BASE" && l.editadoManualmente,
      );
      const pedidos = (desejados.get(p.id) ?? []).filter(
        (d) => !(salarioAMao && d.rubricaCodigo === "SALARIO_BASE"),
      );
      const igual = (d: Desejado) =>
        meus.some(
          (l) =>
            l.rubrica.codigo === d.rubricaCodigo &&
            l.origemId === d.origemId &&
            (l.editadoManualmente ||
              (l.removidoEm === null &&
                centavosDoDecimal(l.valor) === d.centavos)),
        );
      const sobra = meus.some(
        (l) =>
          l.removidoEm === null &&
          !l.editadoManualmente &&
          !pedidos.some(
            (d) =>
              d.rubricaCodigo === l.rubrica.codigo && d.origemId === l.origemId,
          ),
      );
      if (sobra || !pedidos.every(igual)) r.add(p.id);
    }
    return r;
  }

  /**
   * Salário (linha do tempo), Benefícios e faltas sem justificativa →
   * lançamentos automáticos. O que
   * foi editado à mão não muda (nem volta, se removido à mão). Tudo com
   * histórico da origem.
   */
  private async sincronizarPessoas(
    tx: Db,
    ctx: Ctx,
    folhaId: string,
    empresaId: string,
    c: Competencia,
    folhaPessoaIds: readonly string[],
  ): Promise<number> {
    if (folhaPessoaIds.length === 0) return 0;
    // Empresa de antes das colunas de faltas: elas nascem aqui.
    await this.garantirRubricas(tx, empresaId);
    const rubricas = await tx.folhaRubrica.findMany({
      where: { empresaId, sistema: true },
    });
    const rubricaDe = (codigo: string) => {
      const r = rubricas.find((x) => x.codigo === codigo);
      if (!r) throw new Error(`rubrica do sistema ausente: ${codigo}`);
      return r;
    };
    const pessoas = await tx.folhaPessoa.findMany({
      where: { id: { in: [...folhaPessoaIds] }, folhaId, empresaId },
      select: {
        id: true,
        vinculoId: true,
        vinculo: {
          select: { colaboradorId: true, dataAdmissao: true, tipo: true },
        },
      },
    });
    const faltas = await descontosDasFaltas(
      tx,
      empresaId,
      c,
      pessoas.map((p) => ({ vinculoId: p.vinculoId, ...p.vinculo })),
    );
    const desejadosDe = await this.doCadastro(tx, empresaId, c, pessoas);
    // Escondida, a coluna tiraria o desconto do líquido.
    for (const [codigo, usada] of [
      [RUBRICA_FALTAS, [...faltas.values()].some((x) => x.faltas)],
      [RUBRICA_DSR, [...faltas.values()].some((x) => x.dsr)],
    ] as const)
      if (usada && !rubricaDe(codigo).ativa)
        await tx.folhaRubrica.update({
          where: { id: rubricaDe(codigo).id },
          data: { ativa: true },
        });
    const existentes = await tx.folhaLancamento.findMany({
      where: {
        folhaId,
        empresaId,
        folhaPessoaId: { in: pessoas.map((p) => p.id) },
        origem: { in: [...AUTOMATICAS] },
      },
      include: { rubrica: { select: { codigo: true } } },
    });
    let mudancas = 0;
    for (const p of pessoas) {
      const desejados = [...(desejadosDe.get(p.id) ?? [])];
      const falta = faltas.get(p.vinculoId);
      for (const [rubricaCodigo, v] of [
        [RUBRICA_FALTAS, falta?.faltas],
        [RUBRICA_DSR, falta?.dsr],
      ] as const)
        if (v)
          desejados.push({
            rubricaCodigo,
            origem: "ausencia",
            origemId: null,
            descricao: null,
            centavos: v.centavos,
            memoria: v.memoria,
          });
      const meus = existentes.filter((l) => l.folhaPessoaId === p.id);
      for (const d of desejados) {
        const r = rubricaDe(d.rubricaCodigo);
        // Salário ajustado ou lançado à mão: um reajuste não cria outro.
        if (
          d.rubricaCodigo === "SALARIO_BASE" &&
          meus.some((l) => l.rubricaId === r.id && l.editadoManualmente)
        )
          continue;
        const atual = meus.find(
          (l) => l.rubricaId === r.id && l.origemId === d.origemId,
        );
        if (atual?.editadoManualmente) continue;
        const valor = new Prisma.Decimal(reaisDe(d.centavos));
        if (!atual) {
          const novo = await tx.folhaLancamento.create({
            data: {
              folhaId,
              empresaId,
              folhaPessoaId: p.id,
              rubricaId: r.id,
              descricao: d.descricao,
              valor,
              origem: d.origem,
              origemId: d.origemId,
              memoria: d.memoria,
              criadoPorId: ctx.actor.id,
            },
          });
          await tx.folhaLancamentoHistorico.create({
            data: {
              lancamentoId: novo.id,
              folhaId,
              empresaId,
              acao: "criado",
              origem: d.origem,
              valorNovo: valor,
              porId: ctx.actor.id,
            },
          });
          mudancas += 1;
          continue;
        }
        const antes = centavosDoDecimal(atual.valor);
        if (
          antes !== d.centavos ||
          atual.removidoEm !== null ||
          atual.memoria !== d.memoria
        ) {
          await tx.folhaLancamento.update({
            where: { id: atual.id },
            data: {
              valor,
              memoria: d.memoria,
              descricao: d.descricao,
              removidoEm: null,
            },
          });
          if (antes !== d.centavos || atual.removidoEm !== null) {
            await tx.folhaLancamentoHistorico.create({
              data: {
                lancamentoId: atual.id,
                folhaId,
                empresaId,
                acao: "alterado",
                origem: d.origem,
                valorAnterior: atual.removidoEm ? null : atual.valor,
                valorNovo: valor,
                porId: ctx.actor.id,
              },
            });
            mudancas += 1;
          }
        }
      }
      // O que saiu da origem (benefício encerrado, linha removida) sai daqui.
      for (const l of meus) {
        if (l.removidoEm !== null || l.editadoManualmente) continue;
        const aindaVale = desejados.some(
          (d) =>
            rubricaDe(d.rubricaCodigo).id === l.rubricaId &&
            d.origemId === l.origemId,
        );
        if (aindaVale) continue;
        await tx.folhaLancamento.update({
          where: { id: l.id },
          data: { removidoEm: new Date() },
        });
        await tx.folhaLancamentoHistorico.create({
          data: {
            lancamentoId: l.id,
            folhaId,
            empresaId,
            acao: "removido",
            origem: l.origem,
            valorAnterior: l.valor,
            porId: ctx.actor.id,
          },
        });
        mudancas += 1;
      }
    }
    return mudancas;
  }

  // --------------------------------------------- trava e versão (F11)

  private async travar(
    tx: Db,
    folhaId: string,
    empresaId: string,
    versao: unknown,
    situacoes: readonly SituacaoFolha[],
  ) {
    const f = await tx.folhaPagamento.findFirst({
      where: { id: folhaId, empresaId, excluidaEm: null },
    });
    if (!f) throw new NotFoundException();
    if (!inteiroNoIntervalo(versao, 1, Number.MAX_SAFE_INTEGER)) {
      recusarCamposDaFolha([{ campo: "versao", motivo: "obrigatorio" }]);
    }
    const n = await tx.folhaPagamento.updateMany({
      where: {
        id: folhaId,
        empresaId,
        excluidaEm: null,
        versao: versao as number,
      },
      data: { versao: { increment: 1 } },
    });
    if (n.count === 0) throw new RecusaDaFolhaException("folha_mudou");
    if (!situacoes.includes(f.situacao)) {
      throw new RecusaDaFolhaException(
        f.situacao === "aberta" ? "situacao_invalida" : "folha_travada",
      );
    }
    return { ...f, versao: f.versao + 1 };
  }

  /**
   * Datas e responsável só desta folha (a configuração da empresa não muda).
   * Vale até fechar: muda o prazo e quem aparece no resumo, não os valores.
   */
  async alterarDatas(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ versao: number }> {
    const empresaId = this.empresa(ctx);
    const erros: CampoDaFolha[] = [];
    const data = (campo: "dataFechamento" | "dataPagamento") => {
      const v = corpo[campo] ?? null;
      if (v === null) return null;
      const d =
        typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
          ? new Date(`${v}T00:00:00Z`)
          : null;
      if (!d || Number.isNaN(d.getTime()) || dia(d) !== v) {
        erros.push({ campo, motivo: "invalido" });
        return null;
      }
      return d;
    };
    const dataFechamento = data("dataFechamento");
    const dataPagamento = data("dataPagamento");
    if (dataFechamento && dataPagamento && dataPagamento <= dataFechamento)
      erros.push({ campo: "dataPagamento", motivo: "antes_do_fechamento" });
    const responsavel = corpo.responsavel ?? null;
    if (
      responsavel !== null &&
      !RESPONSAVEIS.includes(responsavel as ResponsavelFolha)
    )
      erros.push({ campo: "responsavel", motivo: "invalido" });
    const responsavelNome = texto(corpo.responsavelNome, 120);
    if (responsavelNome === undefined && corpo.responsavelNome !== undefined)
      erros.push({ campo: "responsavelNome", motivo: "fora_do_limite" });
    const deFora =
      responsavel === "escritorio_externo" || responsavel === "software";
    if (deFora && !responsavelNome)
      erros.push({ campo: "responsavelNome", motivo: "obrigatorio" });
    const observacao = texto(corpo.observacao, 500);
    if (observacao === undefined && corpo.observacao !== undefined)
      erros.push({ campo: "observacao", motivo: "fora_do_limite" });
    if (erros.length > 0) recusarCamposDaFolha(erros);
    return this.prisma.$transaction(async (tx) => {
      const f = await this.travar(tx, folhaId, empresaId, corpo.versao, [
        "aberta",
        "em_conferencia",
      ]);
      await tx.folhaPagamento.update({
        where: { id: folhaId },
        data: {
          dataFechamento,
          dataPagamento,
          responsavel: responsavel as ResponsavelFolha | null,
          responsavelNome: deFora ? (responsavelNome as string) : null,
          ...(observacao !== undefined ? { observacao } : {}),
        },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_configuracao_alterada",
        "folha_pagamento",
        folhaId,
      );
      return { versao: f.versao };
    }, TRANSACAO);
  }

  async sincronizar(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ mudancas: number }> {
    const empresaId = this.empresa(ctx);
    const feito = await this.prisma.$transaction(async (tx) => {
      const f = await this.travar(tx, folhaId, empresaId, corpo.versao, [
        "aberta",
      ]);
      const pessoas = await tx.folhaPessoa.findMany({
        where: { folhaId, empresaId, removidaEm: null },
        select: { id: true },
      });
      const mudancas = await this.sincronizarPessoas(
        tx,
        ctx,
        folhaId,
        empresaId,
        competenciaDe(f.competencia),
        pessoas.map((p) => p.id),
      );
      await tx.folhaEvento.create({
        data: {
          folhaId,
          empresaId,
          tipo: "sincronizada",
          quantidade: mudancas,
          porId: ctx.actor.id,
        },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_sincronizada",
        "folha_pagamento",
        folhaId,
      );
      return { mudancas, versao: f.versao };
    }, TRANSACAO);
    // A base mudou: o INSS e o IRRF calculados acompanham (o digitado, não).
    if (feito.mudancas > 0)
      await this.calcular(folhaId, { versao: feito.versao }, ctx, true);
    return { mudancas: feito.mudancas };
  }

  // ----------------------------------------------- leitura da folha

  private async nomesDeContas(ids: readonly (string | null)[]) {
    const unicos = [...new Set(ids.filter((x): x is string => !!x))];
    if (unicos.length === 0) return new Map<string, string>();
    const contas = await this.prisma.accessUser.findMany({
      where: { id: { in: unicos } },
      select: { id: true, nomeExibicao: true, role: true },
    });
    const rotulo: Record<string, string> = {
      rh: "RH",
      dp: "DP",
      master_tecnico: "Master técnico",
    };
    return new Map(
      contas.map((c) => [c.id, c.nomeExibicao ?? rotulo[c.role] ?? "Equipe"]),
    );
  }

  private async carregarFolha(folhaId: string, empresaId: string) {
    const f = await this.prisma.folhaPagamento.findFirst({
      where: { id: folhaId, empresaId, excluidaEm: null },
    });
    if (!f) throw new NotFoundException();
    const c = competenciaDe(f.competencia);
    const pessoas = await this.prisma.folhaPessoa.findMany({
      where: { folhaId, empresaId },
      select: {
        id: true,
        vinculoId: true,
        removidaEm: true,
        vinculo: {
          select: {
            colaboradorId: true,
            matricula: true,
            tipo: true,
            dataAdmissao: true,
            dataDesligamento: true,
            colaborador: { select: { nome: true } },
            alocacoes: {
              where: { vigenteAte: null },
              select: {
                cargo: { select: { nome: true } },
                departamento: { select: { nome: true } },
                centroCusto: { select: { nome: true } },
              },
              take: 1,
            },
          },
        },
      },
    });
    // Colunas escondidas ou excluídas saem da tela e dos totais; a folha
    // fechada usa o retrato do fechamento (P-29).
    const fora = foraDe(f.colunasFora);
    const lancamentos = (
      await this.prisma.folhaLancamento.findMany({
        where: { folhaId, empresaId, removidoEm: null },
        include: { rubrica: true },
        orderBy: { criadoEm: "asc" },
      })
    ).filter((l) => colunaVisivel(l.rubrica, fora));
    const vinculoIds = pessoas.map((p) => p.vinculoId);
    const encargos = await this.prisma.folhaRubrica.findMany({
      where: { empresaId, sistema: true, codigo: { in: ["INSS", "IRRF"] } },
      select: { id: true, codigo: true },
    });
    const pagamento = pagamentoDaFolha(f.dataPagamento, c);
    const [ausencias, alteracoes] = await Promise.all([
      this.prisma.ausencia.findMany({
        where: {
          empresaId,
          vinculoId: { in: vinculoIds },
          status: { in: [...STATUS_QUE_VALEM] },
          excluidaEm: null,
          inicio: { lte: fimDaCompetencia(c) },
          OR: [{ fim: null }, { fim: { gte: inicioDaCompetencia(c) } }],
        },
        select: {
          id: true,
          vinculoId: true,
          tipo: true,
          motivoAfastamento: true,
          inicio: true,
          fim: true,
          descontarNaFolha: true,
        },
        orderBy: { inicio: "asc" },
      }),
      this.prisma.alteracaoSalarial.findMany({
        where: {
          empresaId,
          vinculoId: { in: vinculoIds },
          removidaEm: null,
          origem: "alteracao",
          vigenciaInicio: {
            gte: inicioDaCompetencia(c),
            lte: fimDaCompetencia(c),
          },
        },
        select: { vinculoId: true },
      }),
    ]);
    const faltas = await descontosDasFaltas(
      this.prisma,
      empresaId,
      c,
      pessoas
        .filter((p) => p.removidaEm === null)
        .map((p) => ({ vinculoId: p.vinculoId, ...p.vinculo })),
    );
    // Ajustado ou tirado à mão: vale a decisão de quem mexeu.
    const faltasAMao = await this.prisma.folhaLancamento.findMany({
      where: {
        folhaId,
        empresaId,
        origem: "ausencia",
        editadoManualmente: true,
      },
      select: { folhaPessoaId: true, rubrica: { select: { codigo: true } } },
    });
    const mudaram =
      f.situacao === "fechada"
        ? new Set<string>()
        : await this.cadastroMudou(
            folhaId,
            empresaId,
            c,
            pessoas.filter((p) => p.removidaEm === null),
          );
    const montar = (p: (typeof pessoas)[number]): PessoaDaFolhaApi => {
      const meus = lancamentos.filter((l) => l.folhaPessoaId === p.id);
      const totais = totaisDaPessoa(
        meus
          .filter((l) => contaNosTotais(l.rubrica, fora))
          .map((l) => ({
            natureza: l.rubrica.natureza,
            centavos: centavosDoDecimal(l.valor) ?? 0,
          })),
      );
      const salario = meus.find((l) => l.rubrica.codigo === "SALARIO_BASE");
      const falta = faltas.get(p.vinculoId);
      const emDia = (codigo: string, v: DescontoDasFaltas["faltas"]) =>
        faltasAMao.some(
          (l) => l.folhaPessoaId === p.id && l.rubrica.codigo === codigo,
        ) ||
        meus
          .filter((l) => l.rubrica.codigo === codigo)
          .reduce((s, l) => s + (centavosDoDecimal(l.valor) ?? 0), 0) ===
          (v?.centavos ?? 0);
      const faltasEmDia = emDia(RUBRICA_FALTAS, falta?.faltas ?? null);
      const descontoDa = (a: {
        id: string;
        tipo: string;
        descontarNaFolha: boolean;
      }): OcorrenciaApi["desconto"] =>
        a.tipo !== "falta_sem_justificativa" ||
        !VINCULOS_COM_DESCONTO_DE_FALTA.has(p.vinculo.tipo)
          ? null
          : !a.descontarNaFolha
            ? "nao_desconta"
            : !falta
              ? null
              : !falta.porFalta.get(a.id)
                ? "sem_dia"
                : faltasEmDia
                  ? "na_folha"
                  : "pendente";
      const ocorrencias: OcorrenciaApi[] = ausencias
        .filter(
          (a) =>
            a.vinculoId === p.vinculoId && !TIPOS_SEM_OCORRENCIA.has(a.tipo),
        )
        .map((a) => ({
          ausenciaId: a.id,
          tipo: a.tipo,
          motivo: a.motivoAfastamento,
          inicio: dia(a.inicio) as string,
          fim: dia(a.fim),
          diasNoMes: diasNaCompetencia(a.inicio, a.fim, c),
          desconto: descontoDa(a),
        }))
        .filter((o) => o.diasNoMes > 0);
      const eleg = elegibilidadeNaCompetencia(p.vinculo, c);
      const editados = meus.filter((l) => l.editadoManualmente).length;
      const informado = (codigo: string) =>
        meus.some((l) => l.rubrica.codigo === codigo);
      const alocacao = p.vinculo.alocacoes[0];
      const calculo = calculoDaPessoa(p.vinculo.tipo, meus, c, pagamento, {
        inss: encargos.find((r) => r.codigo === "INSS")?.id,
        irrf: encargos.find((r) => r.codigo === "IRRF")?.id,
      });
      const itens = [calculo.inss, calculo.irrf];
      return {
        calculo,
        folhaPessoaId: p.id,
        vinculoId: p.vinculoId,
        colaboradorId: p.vinculo.colaboradorId,
        nome: p.vinculo.colaborador.nome,
        matricula: p.vinculo.matricula,
        tipoVinculo: p.vinculo.tipo,
        cargo: alocacao?.cargo?.nome ?? null,
        departamento: alocacao?.departamento?.nome ?? null,
        centroDeCusto: alocacao?.centroCusto?.nome ?? null,
        dataAdmissao: dia(p.vinculo.dataAdmissao),
        dataDesligamento: dia(p.vinculo.dataDesligamento),
        salarioBase: salario ? centavosDoDecimal(salario.valor) : null,
        totais,
        ocorrencias,
        editadosManualmente: editados,
        inconsistencias: inconsistenciasDaPessoa({
          tipoVinculo: p.vinculo.tipo,
          temSalarioBase: !!salario,
          totais,
          editadosManualmente: editados,
          // Admitido no dia 1º: mês cheio, nada a conferir.
          admitidoNoMes:
            eleg.elegivel &&
            eleg.admitidoNoMes &&
            dia(p.vinculo.dataAdmissao)?.slice(8) !== "01",
          desligadoNoMes: eleg.elegivel && eleg.desligadoNoMes,
          alteracaoSalarialNoMes: alteracoes.some(
            (a) => a.vinculoId === p.vinculoId,
          ),
          ocorrencias: ocorrencias.map((o) => ({
            tipo: o.tipo,
            dias: o.diasNoMes,
            resolvida: o.desconto !== null,
          })),
          // Vazio com cálculo zero (isento) não é esquecimento.
          encargosInformados:
            (informado("INSS") || calculo.inss?.calculado === 0) &&
            (informado("IRRF") || calculo.irrf?.calculado === 0),
          encargoDivergente: itens.some((i) => i?.estado === "divergente"),
          calculoDesatualizado: itens.some(
            (i) => i?.estado === "desatualizado",
          ),
          // O valor da contabilidade, digitado, não é previsão.
          tabelaPrevista:
            calculo.tabelaPrevista &&
            calculo.inss?.origem === "calculo" &&
            (calculo.inss.lancado ?? 0) > 0,
          faltasDesatualizadas:
            f.situacao !== "fechada" &&
            !(faltasEmDia && emDia(RUBRICA_DSR, falta?.dsr ?? null)),
          foraDoPeriodo: f.situacao !== "fechada" && !eleg.elegivel,
          cadastroMudou: mudaram.has(p.id),
          salarioAbaixoDoMinimo:
            VINCULOS_COM_MINIMO.has(p.vinculo.tipo) &&
            !!salario &&
            eleg.elegivel &&
            !eleg.admitidoNoMes &&
            !eleg.desligadoNoMes &&
            (centavosDoDecimal(salario.valor) ?? 0) < salarioMinimo(c),
        }),
      };
    };
    const ordenar = (a: PessoaDaFolhaApi, b: PessoaDaFolhaApi) =>
      a.nome.localeCompare(b.nome, "pt-BR");
    const ativas = pessoas
      .filter((p) => p.removidaEm === null)
      .map(montar)
      .sort(ordenar);
    /** O cálculo da pessoa como se o INSS não tivesse sido digitado. */
    const recalcular = (folhaPessoaId: string, tipoVinculo: string) =>
      calculoDaPessoa(
        tipoVinculo,
        lancamentos.filter((l) => l.folhaPessoaId === folhaPessoaId),
        c,
        pagamento,
        {
          inss: encargos.find((r) => r.codigo === "INSS")?.id,
          irrf: encargos.find((r) => r.codigo === "IRRF")?.id,
        },
        true,
      );
    return { f, c, pessoas, ativas, lancamentos, recalcular };
  }

  private async foraDaFolha(
    empresaId: string,
    c: Competencia,
    pessoas: readonly { vinculoId: string; removidaEm: Date | null }[],
  ): Promise<ForaDaFolhaApi[]> {
    // Quem está fora: ativos no mês que não estão na folha, e os removidos.
    const naFolha = new Set(pessoas.map((p) => p.vinculoId));
    const candidatos = await this.prisma.vinculoFuncional.findMany({
      where: {
        empresaId,
        situacao: { in: ["ativo", "encerrado"] },
        OR: [
          { dataDesligamento: null },
          // Quem saiu há pouco pode ter acerto pago na folha seguinte.
          {
            dataDesligamento: {
              gte: inicioDaCompetencia(
                competenciaAnterior(competenciaAnterior(c)),
              ),
            },
          },
        ],
      },
      select: {
        id: true,
        colaboradorId: true,
        tipo: true,
        dataAdmissao: true,
        dataDesligamento: true,
        colaborador: { select: { nome: true } },
        alocacoes: {
          where: { vigenteAte: null },
          select: {
            cargo: { select: { nome: true } },
            departamento: { select: { nome: true } },
          },
          take: 1,
        },
      },
    });
    const removidas = new Set(
      pessoas.filter((p) => p.removidaEm !== null).map((p) => p.vinculoId),
    );
    const deFora = candidatos.filter(
      (v) => !naFolha.has(v.id) || removidas.has(v.id),
    );
    const salarios = deFora.length
      ? await this.prisma.alteracaoSalarial.findMany({
          where: {
            empresaId,
            vinculoId: { in: deFora.map((v) => v.id) },
            removidaEm: null,
            vigenciaInicio: { lte: fimDaCompetencia(c) },
          },
          orderBy: [{ vigenciaInicio: "desc" }, { criadoEm: "desc" }],
          select: { vinculoId: true, salarioBruto: true },
        })
      : [];
    return deFora
      .map((v): ForaDaFolhaApi => {
        const e = elegibilidadeNaCompetencia(v, c);
        return {
          vinculoId: v.id,
          colaboradorId: v.colaboradorId,
          nome: v.colaborador.nome,
          tipoVinculo: v.tipo,
          motivo: e.elegivel
            ? removidas.has(v.id)
              ? "removida"
              : "nao_incluida"
            : e.motivo,
          podeIncluir: e.elegivel || e.motivo !== "sem_admissao",
          foraDoPeriodo: !e.elegivel,
          cargo: v.alocacoes[0]?.cargo?.nome ?? null,
          departamento: v.alocacoes[0]?.departamento?.nome ?? null,
          dataAdmissao: dia(v.dataAdmissao),
          dataDesligamento: dia(v.dataDesligamento),
          salario:
            centavosDoDecimal(
              salarios.find((s) => s.vinculoId === v.id)?.salarioBruto ?? null,
            ) ?? null,
        };
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }

  async detalhe(folhaId: string, ctx: Ctx): Promise<FolhaApi> {
    const empresaId = this.empresa(ctx);
    const { f, c, pessoas, ativas, lancamentos } = await this.carregarFolha(
      folhaId,
      empresaId,
    );
    const fora = await this.foraDaFolha(empresaId, c, pessoas);
    const ativosIds = new Set(ativas.map((p) => p.folhaPessoaId));
    const porRubrica = new Map<string, PorRubricaApi & { quem: Set<string> }>();
    for (const l of lancamentos) {
      if (!ativosIds.has(l.folhaPessoaId)) continue;
      const atual = porRubrica.get(l.rubricaId) ?? {
        rubricaId: l.rubricaId,
        codigo: l.rubrica.codigo,
        nome: l.rubrica.nome,
        natureza: l.rubrica.natureza,
        grupo: l.rubrica.grupo,
        formato: l.rubrica.formato,
        pessoas: 0,
        centavos: 0,
        quem: new Set<string>(),
      };
      atual.centavos += centavosDoDecimal(l.valor) ?? 0;
      atual.quem.add(l.folhaPessoaId);
      atual.pessoas = atual.quem.size;
      porRubrica.set(l.rubricaId, atual);
    }
    const todas = ativas.flatMap((p) => p.inconsistencias);
    const porCodigo: Record<string, number> = {};
    for (const i of todas) porCodigo[i.codigo] = (porCodigo[i.codigo] ?? 0) + 1;
    const esquecidos = quemFalta(fora);
    if (esquecidos > 0) porCodigo.ativo_fora_da_folha = esquecidos;
    const alertas =
      todas.filter((i) => i.nivel === "alerta").length + esquecidos;
    const bloqueios = todas.filter((i) => i.nivel === "bloqueia").length;
    const [nomes, empresa] = await Promise.all([
      this.nomesDeContas([
        f.abertaPorId,
        f.enviadaConferenciaPorId,
        f.fechadaPorId,
      ]),
      this.prisma.empresa.findUniqueOrThrow({
        where: { id: empresaId },
        select: { nome: true },
      }),
    ]);
    await this.consulta(ctx, empresaId, "folha_pagamento", folhaId);
    return {
      id: f.id,
      empresa: empresa.nome,
      competencia: c,
      situacao: f.situacao,
      versao: f.versao,
      dataFechamento: dia(f.dataFechamento),
      dataPagamento: dia(f.dataPagamento),
      responsavel: f.responsavel,
      responsavelNome: f.responsavelNome,
      observacao: f.observacao,
      limiteDoPagamento: limiteDoPagamento(c),
      abertaEm: f.abertaEm.toISOString(),
      abertaPor: nomes.get(f.abertaPorId) ?? null,
      enviadaConferenciaEm: f.enviadaConferenciaEm?.toISOString() ?? null,
      enviadaConferenciaPor: f.enviadaConferenciaPorId
        ? (nomes.get(f.enviadaConferenciaPorId) ?? null)
        : null,
      fechadaEm: f.fechadaEm?.toISOString() ?? null,
      fechadaPor: f.fechadaPorId ? (nomes.get(f.fechadaPorId) ?? null) : null,
      reaberturas: f.reaberturas,
      totais: somarTotais(ativas.map((p) => p.totais)),
      pessoas: ativas,
      fora,
      porRubrica: [...porRubrica.values()]
        .map(({ quem: _q, ...r }) => r)
        .sort(
          (a, b) =>
            NATUREZAS.indexOf(a.natureza) - NATUREZAS.indexOf(b.natureza) ||
            a.nome.localeCompare(b.nome, "pt-BR"),
        ),
      conferencia: {
        bloqueios,
        alertas,
        porCodigo,
        resultado:
          bloqueios > 0
            ? "bloqueado"
            : alertas > 0
              ? "falta_ciencia"
              : "pode_fechar",
      },
      permissoes: {
        editar: this.podeEditar(ctx) && f.situacao === "aberta",
        conduzir: this.podeEditar(ctx),
        reabrir: this.podeReabrir(ctx) && f.situacao === "fechada",
        excluir: this.podeEditar(ctx) && f.situacao !== "fechada",
      },
    };
  }

  /**
   * Entrega 5 — o que a tela da pessoa mostra além da prévia: as células
   * (como na planilha), a comparação com a folha anterior em que a pessoa
   * aparece, os últimos 5 meses, a lista para a navegação, o salário do
   * cadastro com o proporcional da admissão e a observação.
   */
  private async extrasDaPessoa(
    carregado: FolhaCarregada,
    folhaPessoaId: string,
    p: PessoaDaFolhaApi,
    empresaId: string,
    ctx: Ctx,
  ) {
    const { f, c, ativas, lancamentos } = carregado;
    const planilha = await this.montarPlanilha(f.id, empresaId, ctx, carregado);
    const linha = planilha.linhas.find(
      (l) => l.folhaPessoaId === folhaPessoaId,
    );
    // Folhas anteriores com a pessoa (a mais recente primeiro).
    const passadas = await this.prisma.folhaPessoa.findMany({
      where: {
        empresaId,
        vinculoId: p.vinculoId,
        removidaEm: null,
        folha: {
          empresaId,
          excluidaEm: null,
          competencia: { lt: inicioDaCompetencia(c) },
        },
      },
      select: {
        id: true,
        folha: {
          select: {
            id: true,
            competencia: true,
            situacao: true,
            colunasFora: true,
          },
        },
      },
      orderBy: { folha: { competencia: "desc" } },
      take: 4,
    });
    const ls = passadas.length
      ? await this.prisma.folhaLancamento.findMany({
          where: {
            empresaId,
            removidoEm: null,
            folhaPessoaId: { in: passadas.map((x) => x.id) },
          },
          select: {
            folhaPessoaId: true,
            rubricaId: true,
            valor: true,
            rubrica: {
              select: {
                id: true,
                natureza: true,
                ativa: true,
                excluidaEm: true,
                formato: true,
              },
            },
          },
        })
      : [];
    const resumo = passadas.map((x) => {
      const fora = foraDe(x.folha.colunasFora);
      const meus = ls.filter(
        (l) => l.folhaPessoaId === x.id && contaNosTotais(l.rubrica, fora),
      );
      const valores: Record<string, number> = {};
      for (const l of ls.filter((l) => l.folhaPessoaId === x.id))
        valores[l.rubricaId] =
          (valores[l.rubricaId] ?? 0) + (centavosDoDecimal(l.valor) ?? 0);
      return {
        folhaId: x.folha.id,
        competencia: dia(x.folha.competencia)!.slice(0, 7) as Competencia,
        situacao: x.folha.situacao,
        liquido: totaisDaPessoa(
          meus.map((l) => ({
            natureza: l.rubrica.natureza,
            centavos: centavosDoDecimal(l.valor) ?? 0,
          })),
        ).liquido,
        valores,
      };
    });
    const primeira = resumo[0];
    // Salário do cadastro e o proporcional da admissão no mês (P-34).
    const cheio = await this.salarioVigente(empresaId, p.vinculoId, c);
    const admissao = p.dataAdmissao;
    const prop =
      cheio !== null && admissao && admissao.startsWith(c)
        ? salarioProporcional(cheio, Number(admissao.slice(8, 10)))
        : null;
    const fp = await this.prisma.folhaPessoa.findFirst({
      where: { id: folhaPessoaId, empresaId },
      select: { observacao: true },
    });
    const manuais = new Set(
      lancamentos
        .filter(
          (l) =>
            l.editadoManualmente ||
            l.origem === "manual" ||
            l.origem === "contabilidade",
        )
        .map((l) => l.folhaPessoaId),
    );
    return {
      dataPagamento: dia(f.dataPagamento),
      fechadaEm: f.fechadaEm?.toISOString() ?? null,
      colunas: planilha.colunas,
      celulas: linha?.celulas ?? {},
      comparacao: primeira
        ? {
            folhaId: primeira.folhaId,
            competencia: primeira.competencia,
            liquido: primeira.liquido,
            valores: primeira.valores,
          }
        : null,
      ultimosMeses: [
        {
          folhaId: f.id,
          competencia: c,
          situacao: f.situacao,
          liquido: p.totais.liquido,
        },
        ...resumo.map((r) => ({
          folhaId: r.folhaId,
          competencia: r.competencia,
          situacao: r.situacao,
          liquido: r.liquido,
        })),
      ],
      lista: ativas.map((a) => ({
        folhaPessoaId: a.folhaPessoaId,
        nome: a.nome,
        liquido: a.totais.liquido,
        alerta:
          a.totais.liquido < 0
            ? ("negativo" as const)
            : [a.calculo.inss, a.calculo.irrf].some(
                  (i) => i?.estado === "divergente",
                )
              ? ("divergente" as const)
              : manuais.has(a.folhaPessoaId)
                ? ("digitado" as const)
                : null,
      })),
      salarioCadastro: cheio,
      proporcional:
        prop && cheio !== null && prop.dias < 30
          ? {
              dia: Number(admissao!.slice(8, 10)),
              dias: prop.dias,
              cheio,
              sugerido: prop.centavos,
            }
          : null,
      observacao: fp?.observacao ?? null,
    };
  }

  /**
   * Observação do RH para a contabilidade (P-41): só com a folha em
   * preparação; até 1.000 caracteres; vazio apaga. A trilha não leva o texto.
   */
  async observacao(
    folhaId: string,
    folhaPessoaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ observacao: string | null }> {
    const empresaId = this.empresa(ctx);
    const bruto = corpo.texto;
    if (bruto !== null && typeof bruto !== "string")
      recusarCamposDaFolha([{ campo: "texto", motivo: "invalido" }]);
    const texto = (bruto ?? "").trim();
    if (texto.length > 1000)
      recusarCamposDaFolha([{ campo: "texto", motivo: "fora_do_limite" }]);
    return this.prisma.$transaction(async (tx) => {
      const f = await tx.folhaPagamento.findFirst({
        where: { id: folhaId, empresaId, excluidaEm: null },
        select: { situacao: true },
      });
      if (!f) throw new NotFoundException();
      if (f.situacao !== "aberta")
        throw new RecusaDaFolhaException("folha_travada");
      const fp = await tx.folhaPessoa.findFirst({
        where: { id: folhaPessoaId, folhaId, empresaId, removidaEm: null },
        select: { id: true },
      });
      if (!fp) throw new NotFoundException();
      await tx.folhaPessoa.update({
        where: { id: fp.id },
        data: { observacao: texto || null },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_pessoa_observacao_alterada",
        "folha_pessoa",
        fp.id,
      );
      return { observacao: texto || null };
    }, TRANSACAO);
  }

  /** PDF da prévia da pessoa (P-42): conferência, nunca holerite. */
  async pdfDaPessoa(
    folhaId: string,
    folhaPessoaId: string,
    ctx: Ctx,
  ): Promise<{ nome: string; bytes: Uint8Array }> {
    const empresaId = this.empresa(ctx);
    const previa = await this.pessoa(folhaId, folhaPessoaId, ctx, false);
    const empresa = await this.nomeDaEmpresa(empresaId);
    await this.consulta(ctx, empresaId, "folha_pessoa", folhaPessoaId);
    return {
      nome: `previa-${previa.competencia}-${previa.pessoa.matricula ?? "pessoa"}.pdf`,
      bytes: pdfDaPrevia(empresa, previa),
    };
  }

  async pessoa(
    folhaId: string,
    folhaPessoaId: string,
    ctx: Ctx,
    consultar = true,
  ): Promise<PreviaDaPessoaApi> {
    const empresaId = this.empresa(ctx);
    const carregado = await this.carregarFolha(folhaId, empresaId);
    const { f, c, ativas, lancamentos } = carregado;
    const i = ativas.findIndex((p) => p.folhaPessoaId === folhaPessoaId);
    if (i < 0) throw new NotFoundException();
    const p = ativas[i] as PessoaDaFolhaApi;
    const meus = lancamentos.filter((l) => l.folhaPessoaId === folhaPessoaId);
    const historico = await this.prisma.folhaLancamentoHistorico.findMany({
      where: {
        empresaId,
        folhaId,
        lancamentoId: { in: meus.map((l) => l.id) },
      },
      orderBy: { em: "asc" },
    });
    const nomes = await this.nomesDeContas(historico.map((h) => h.porId));
    const ordem = NATUREZAS;
    const lista: LancamentoApi[] = meus
      .map((l) => ({
        id: l.id,
        rubricaId: l.rubricaId,
        codigo: l.rubrica.codigo,
        rubrica: l.rubrica.nome,
        natureza: l.rubrica.natureza,
        descricao: l.descricao,
        quantidade: l.quantidade ? l.quantidade.toFixed(2) : null,
        centavos: centavosDoDecimal(l.valor) ?? 0,
        origem: l.origem,
        memoria: l.memoria,
        editadoManualmente: l.editadoManualmente,
        historico: historico
          .filter((h) => h.lancamentoId === l.id)
          .map((h) => ({
            acao: h.acao,
            origem: h.origem,
            valorAnterior: centavosDoDecimal(h.valorAnterior),
            valorNovo: centavosDoDecimal(h.valorNovo),
            justificativa: h.justificativa,
            por: nomes.get(h.porId) ?? null,
            em: h.em.toISOString(),
          })),
      }))
      .sort((a, b) => ordem.indexOf(a.natureza) - ordem.indexOf(b.natureza));
    const soma = (n: NaturezaRubricaFolha) =>
      lista.filter((l) => l.natureza === n);
    const linha = (rotulo: string, itens: LancamentoApi[], total: number) =>
      itens.length === 0
        ? `${rotulo}: nenhum lançamento = ${brl(0)}`
        : `${rotulo}: ${itens.map((l) => `${l.descricao ?? l.rubrica} ${brl(l.centavos)}`).join(" + ")} = ${brl(total)}`;
    const memoria = [
      linha("Proventos", soma("provento"), p.totais.proventos),
      linha("Descontos", soma("desconto"), p.totais.descontos),
      `Líquido = proventos − descontos = ${brl(p.totais.proventos)} − ${brl(p.totais.descontos)} = ${brl(p.totais.liquido)}`,
      ...(soma("informativa").length > 0
        ? [
            `${linha("Informativos (não mudam o líquido)", soma("informativa"), p.totais.informativos)}`,
          ]
        : []),
      f.situacao === "fechada"
        ? "Folha fechada no Evolli. O documento oficial é emitido por quem processa a folha."
        : "Prévia: os valores ainda podem mudar e não substituem a folha oficial.",
    ];
    const extras = await this.extrasDaPessoa(
      carregado,
      folhaPessoaId,
      p,
      empresaId,
      ctx,
    );
    // Mês anterior: o líquido da mesma pessoa, se houver folha.
    const anterior = await this.prisma.folhaPagamento.findFirst({
      where: {
        empresaId,
        competencia: inicioDaCompetencia(competenciaAnterior(c)),
        excluidaEm: null,
      },
      select: { id: true, colunasFora: true },
    });
    let mesAnterior: PreviaDaPessoaApi["mesAnterior"] = null;
    if (anterior) {
      const pa = await this.prisma.folhaPessoa.findFirst({
        where: {
          folhaId: anterior.id,
          empresaId,
          vinculoId: p.vinculoId,
          removidaEm: null,
        },
        select: { id: true },
      });
      if (pa) {
        const ls = await this.prisma.folhaLancamento.findMany({
          where: { folhaPessoaId: pa.id, empresaId, removidoEm: null },
          select: {
            valor: true,
            rubrica: {
              select: {
                id: true,
                natureza: true,
                ativa: true,
                excluidaEm: true,
                formato: true,
              },
            },
          },
        });
        const foraAnt = foraDe(anterior.colunasFora);
        mesAnterior = {
          competencia: competenciaAnterior(c),
          liquido: totaisDaPessoa(
            ls
              .filter((l) => contaNosTotais(l.rubrica, foraAnt))
              .map((l) => ({
                natureza: l.rubrica.natureza,
                centavos: centavosDoDecimal(l.valor) ?? 0,
              })),
          ).liquido,
        };
      }
    }
    if (consultar)
      await this.consulta(ctx, empresaId, "folha_pessoa", folhaPessoaId);
    return {
      ...extras,
      folhaId: f.id,
      competencia: c,
      situacao: f.situacao,
      versao: f.versao,
      pessoa: p,
      lancamentos: lista,
      memoria,
      mesAnterior,
      anterior: ativas[i - 1]?.folhaPessoaId ?? null,
      proxima: ativas[i + 1]?.folhaPessoaId ?? null,
      permissoes: { editar: this.podeEditar(ctx) && f.situacao === "aberta" },
    };
  }

  /**
   * "Da escala do mês" (P-41): o que a escala publicada da pessoa sugere
   * para a folha, ou `null` quando ela não tem escala publicada no mês.
   */
  async escalaDaPessoa(
    folhaId: string,
    folhaPessoaId: string,
    ctx: Ctx,
  ): Promise<{ escala: EscalaDaPessoaApi | null }> {
    const r = await this.montarSugestoes(folhaId, folhaPessoaId, ctx);
    await this.consulta(ctx, this.empresa(ctx), "folha_pessoa", folhaPessoaId);
    return {
      escala: r.escala
        ? {
            publicadaEm: r.escala.publicadaEm.toISOString(),
            diasPublicados: r.escala.resumo.diasPublicados,
            cobreOMes: r.escala.resumo.cobreTudo,
            sugestoes: r.sugestoes.map(({ memoria: _, ...s }) => s),
          }
        : null,
    };
  }

  private async montarSugestoes(
    folhaId: string,
    folhaPessoaId: string,
    ctx: Ctx,
  ) {
    const empresaId = this.empresa(ctx);
    const carregado = await this.carregarFolha(folhaId, empresaId);
    const { c, ativas } = carregado;
    const p = ativas.find((x) => x.folhaPessoaId === folhaPessoaId);
    if (!p) throw new NotFoundException();
    const primeiroDia = dia(inicioDaCompetencia(c))!;
    const escala = await carregarResumoDaEscala(
      this.prisma,
      empresaId,
      p.vinculoId,
      primeiroDia,
      dia(fimDaCompetencia(c))!,
    );
    if (!escala) return { escala, sugestoes: [] };
    const [planilha, salario, regras] = await Promise.all([
      this.montarPlanilha(folhaId, empresaId, ctx, carregado),
      this.salarioVigente(empresaId, p.vinculoId, c),
      this.prisma.escalaRegras.findUnique({
        where: { empresaId },
        select: { inicioTransicao: true },
      }),
    ]);
    return {
      escala,
      sugestoes: sugestoesDaEscala({
        escala,
        tipoVinculo: p.tipoVinculo,
        salario,
        primeiroDia,
        inicioTransicao:
          dia(regras?.inicioTransicao ?? null) ?? INICIO_TRANSICAO_PADRAO,
        colunas: planilha.colunas,
      }),
    };
  }

  /** O salário do cadastro vigente no fim do mês, em centavos. */
  private async salarioVigente(
    empresaId: string,
    vinculoId: string,
    c: Competencia,
  ): Promise<number | null> {
    const s = await this.prisma.alteracaoSalarial.findFirst({
      where: {
        empresaId,
        vinculoId,
        removidaEm: null,
        vigenciaInicio: { lte: fimDaCompetencia(c) },
      },
      orderBy: [{ vigenciaInicio: "desc" }, { criadoEm: "desc" }],
      select: { salarioBruto: true },
    });
    return s ? (centavosDoDecimal(s.salarioBruto) ?? 0) : null;
  }

  async historico(folhaId: string, ctx: Ctx): Promise<EventoDaFolhaApi[]> {
    const empresaId = this.empresa(ctx);
    const f = await this.prisma.folhaPagamento.findFirst({
      where: { id: folhaId, empresaId, excluidaEm: null },
      select: { id: true },
    });
    if (!f) throw new NotFoundException();
    const eventos = await this.prisma.folhaEvento.findMany({
      where: { folhaId, empresaId },
      orderBy: { em: "desc" },
      take: 200,
    });
    const nomes = await this.nomesDeContas(eventos.map((e) => e.porId));
    await this.consulta(ctx, empresaId, "folha_pagamento", folhaId);
    return eventos.map((e) => ({
      tipo: e.tipo,
      justificativa: e.justificativa,
      quantidade: e.quantidade,
      por: nomes.get(e.porId) ?? null,
      em: e.em.toISOString(),
    }));
  }

  /** Entrega 7 — a competência da folha (de outra empresa: 404). */
  async competenciaDaFolha(folhaId: string, ctx: Ctx): Promise<Competencia> {
    const f = await this.prisma.folhaPagamento.findFirst({
      where: { id: folhaId, empresaId: this.empresa(ctx), excluidaEm: null },
      select: { competencia: true },
    });
    if (!f) throw new NotFoundException();
    return competenciaDe(f.competencia);
  }

  /** Entrega 7 — quem está na folha, com os totais, para os holerites. */
  async pessoasDosHolerites(folhaId: string, ctx: Ctx) {
    const { c, ativas } = await this.carregarFolha(folhaId, this.empresa(ctx));
    return { c, pessoas: ativas };
  }

  // ------------------------------------------------ pessoas (F2)

  async incluirPessoas(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ incluidas: number }> {
    const empresaId = this.empresa(ctx);
    const ids = corpo.vinculoIds;
    if (
      !Array.isArray(ids) ||
      ids.length === 0 ||
      ids.length > 500 ||
      !ids.every((x) => typeof x === "string") ||
      new Set(ids).size !== ids.length
    ) {
      recusarCamposDaFolha([{ campo: "vinculoIds", motivo: "invalido" }]);
    }
    const feito = await this.prisma.$transaction(async (tx) => {
      const f = await this.travar(tx, folhaId, empresaId, corpo.versao, [
        "aberta",
      ]);
      const c = competenciaDe(f.competencia);
      const vinculos = await tx.vinculoFuncional.findMany({
        where: {
          id: { in: ids as string[] },
          empresaId,
          situacao: { in: ["ativo", "encerrado"] },
        },
        select: { id: true, dataAdmissao: true, dataDesligamento: true },
      });
      if (vinculos.length !== ids.length) throw new NotFoundException();
      // Fora do período (admissão depois, desligamento antes): só de
      // propósito, com o aviso da tela. Sem data de admissão, nunca.
      if (
        vinculos.some((v) => {
          const e = elegibilidadeNaCompetencia(v, c);
          return (
            !e.elegivel &&
            (e.motivo === "sem_admissao" || corpo.foraDoPeriodo !== true)
          );
        })
      ) {
        throw new RecusaDaFolhaException("fora_da_competencia");
      }
      const existentes = await tx.folhaPessoa.findMany({
        where: { folhaId, empresaId, vinculoId: { in: ids as string[] } },
      });
      if (existentes.some((p) => p.removidaEm === null)) {
        throw new RecusaDaFolhaException("ja_na_folha");
      }
      // Quem volta, volta como novo: o digitado antes de sair não retorna.
      await this.limparLancamentos(
        tx,
        ctx,
        folhaId,
        empresaId,
        existentes.map((p) => p.id),
      );
      const folhaPessoaIds: string[] = [];
      for (const v of vinculos) {
        const antes = existentes.find((p) => p.vinculoId === v.id);
        const p = antes
          ? await tx.folhaPessoa.update({
              where: { id: antes.id },
              data: {
                removidaEm: null,
                removidaPorId: null,
                motivoRemocao: null,
                observacao: null,
                incluidaPorId: ctx.actor.id,
                incluidaEm: new Date(),
              },
            })
          : await tx.folhaPessoa.create({
              data: {
                folhaId,
                empresaId,
                vinculoId: v.id,
                incluidaPorId: ctx.actor.id,
              },
            });
        folhaPessoaIds.push(p.id);
      }
      await this.sincronizarPessoas(
        tx,
        ctx,
        folhaId,
        empresaId,
        c,
        folhaPessoaIds,
      );
      await tx.folhaEvento.create({
        data: {
          folhaId,
          empresaId,
          tipo: "pessoas_incluidas",
          quantidade: folhaPessoaIds.length,
          porId: ctx.actor.id,
        },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_pessoas_incluidas",
        "folha_pagamento",
        folhaId,
      );
      return folhaPessoaIds;
    }, TRANSACAO);
    await this.calcularAgora(folhaId, ctx, feito);
    return { incluidas: feito.length };
  }

  /** Tira os lançamentos destas pessoas (ficam no histórico). */
  private async limparLancamentos(
    tx: Db,
    ctx: Ctx,
    folhaId: string,
    empresaId: string,
    folhaPessoaIds: readonly string[],
  ) {
    if (folhaPessoaIds.length === 0) return;
    const onde = {
      folhaId,
      empresaId,
      folhaPessoaId: { in: [...folhaPessoaIds] },
    };
    const vivos = await tx.folhaLancamento.findMany({
      where: { ...onde, removidoEm: null },
      select: { id: true, origem: true, valor: true },
    });
    await tx.folhaLancamentoHistorico.createMany({
      data: vivos.map((l) => ({
        lancamentoId: l.id,
        folhaId,
        empresaId,
        acao: "removido" as const,
        origem: l.origem,
        valorAnterior: l.valor,
        justificativa: "A pessoa saiu da folha e voltou: entra de novo.",
        porId: ctx.actor.id,
      })),
    });
    await tx.folhaLancamento.updateMany({
      where: { ...onde, removidoEm: null },
      data: { removidoEm: new Date() },
    });
    // O automático volta a seguir o cadastro.
    await tx.folhaLancamento.updateMany({
      where: onde,
      data: { editadoManualmente: false },
    });
  }

  async removerPessoa(
    folhaId: string,
    folhaPessoaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<void> {
    await this.removerPessoas(
      folhaId,
      { ...corpo, folhaPessoaIds: [folhaPessoaId] },
      ctx,
    );
  }

  /** Tira uma ou várias pessoas de uma vez: ou saem todas, ou nenhuma. */
  async removerPessoas(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ removidas: number }> {
    const empresaId = this.empresa(ctx);
    const ids = corpo.folhaPessoaIds;
    if (
      !Array.isArray(ids) ||
      ids.length === 0 ||
      ids.length > 500 ||
      ids.some((x) => typeof x !== "string" || !UUID_V4.test(x)) ||
      new Set(ids).size !== ids.length
    )
      recusarCamposDaFolha([{ campo: "folhaPessoaIds", motivo: "invalido" }]);
    const motivo = texto(corpo.motivo, 200);
    if (motivo === undefined && corpo.motivo !== undefined) {
      recusarCamposDaFolha([{ campo: "motivo", motivo: "fora_do_limite" }]);
    }
    return this.prisma.$transaction(async (tx) => {
      await this.travar(tx, folhaId, empresaId, corpo.versao, ["aberta"]);
      const n = await tx.folhaPessoa.updateMany({
        where: {
          id: { in: ids as string[] },
          folhaId,
          empresaId,
          removidaEm: null,
        },
        data: {
          removidaEm: new Date(),
          removidaPorId: ctx.actor.id,
          motivoRemocao: motivo ?? null,
        },
      });
      if (n.count !== ids.length) throw new NotFoundException();
      await tx.folhaEvento.create({
        data: {
          folhaId,
          empresaId,
          tipo: "pessoa_removida",
          quantidade: n.count,
          justificativa: motivo ?? null,
          porId: ctx.actor.id,
        },
      });
      for (const id of ids as string[])
        await this.trilha(
          tx,
          ctx,
          empresaId,
          "folha_pessoa_removida",
          "folha_pessoa",
          id,
        );
      return { removidas: n.count };
    }, TRANSACAO);
  }

  /**
   * Busca da planilha por CPF: devolve só quem é, nunca o número. Pede o CPF
   * inteiro (no corpo, não no endereço) para não servir de adivinhação.
   */
  async pessoasPorCpf(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ folhaPessoaIds: string[]; colaboradorIds: string[] }> {
    const empresaId = this.empresa(ctx);
    const cpf =
      typeof corpo.cpf === "string" ? corpo.cpf.replace(/\D/g, "") : "";
    if (cpf.length !== 11)
      recusarCamposDaFolha([{ campo: "cpf", motivo: "invalido" }]);
    const folha = await this.prisma.folhaPagamento.count({
      where: { id: folhaId, empresaId, excluidaEm: null },
    });
    if (folha === 0) throw new NotFoundException();
    const colaboradorIds = (
      await this.prisma.perfilPessoalColaborador.findMany({
        where: { empresaId, cpf },
        select: { colaboradorId: true },
      })
    ).map((p) => p.colaboradorId);
    const achadas = await this.prisma.folhaPessoa.findMany({
      where: {
        folhaId,
        empresaId,
        removidaEm: null,
        vinculo: { colaboradorId: { in: colaboradorIds } },
      },
      select: { id: true },
    });
    return { folhaPessoaIds: achadas.map((p) => p.id), colaboradorIds };
  }

  // ----------------------------------------------- lançamentos (F3)

  private valorDoCorpo(corpo: Corpo, erros: CampoDaFolha[]): number | null {
    const centavos = centavosDe(corpo.valor);
    if (centavos === null)
      erros.push({
        campo: "valor",
        motivo: corpo.valor === undefined ? "obrigatorio" : "invalido",
      });
    return centavos;
  }

  private quantidadeDoCorpo(
    corpo: Corpo,
    erros: CampoDaFolha[],
  ): Prisma.Decimal | null | undefined {
    if (corpo.quantidade === undefined) return undefined;
    if (corpo.quantidade === null || corpo.quantidade === "") return null;
    const c = centavosDe(corpo.quantidade);
    if (c === null || c > 99_999_999) {
      erros.push({ campo: "quantidade", motivo: "invalido" });
      return undefined;
    }
    return new Prisma.Decimal(reaisDe(c));
  }

  async lancar(
    folhaId: string,
    folhaPessoaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ lancamentoId: string }> {
    const empresaId = this.empresa(ctx);
    const erros: CampoDaFolha[] = [];
    const centavos = this.valorDoCorpo(corpo, erros);
    const quantidade = this.quantidadeDoCorpo(corpo, erros);
    const descricao = texto(corpo.descricao, 120);
    if (descricao === undefined && corpo.descricao !== undefined)
      erros.push({ campo: "descricao", motivo: "fora_do_limite" });
    if (typeof corpo.rubricaId !== "string")
      erros.push({ campo: "rubricaId", motivo: "obrigatorio" });
    const justificativa =
      corpo.justificativa === undefined || corpo.justificativa === ""
        ? null
        : justificativaValida(corpo.justificativa);
    if (corpo.justificativa && !justificativa)
      erros.push({ campo: "justificativa", motivo: "fora_do_limite" });
    if (erros.length > 0) recusarCamposDaFolha(erros);
    return this.prisma.$transaction(async (tx) => {
      await this.travar(tx, folhaId, empresaId, corpo.versao, ["aberta"]);
      const pessoa = await tx.folhaPessoa.findFirst({
        where: { id: folhaPessoaId, folhaId, empresaId, removidaEm: null },
      });
      if (!pessoa) throw new NotFoundException();
      const rubrica = await tx.folhaRubrica.findFirst({
        where: {
          id: corpo.rubricaId as string,
          empresaId,
          ativa: true,
          excluidaEm: null,
          editavel: true,
        },
      });
      if (!rubrica)
        recusarCamposDaFolha([{ campo: "rubricaId", motivo: "indisponivel" }]);
      const salario = rubrica.codigo === "SALARIO_BASE";
      if (
        rubrica.sistema &&
        RUBRICAS_AUTOMATICAS.has(rubrica.codigo) &&
        !salario
      ) {
        throw new RecusaDaFolhaException("rubrica_automatica");
      }
      // Salário à mão: só quando a pessoa está sem, e com o porquê.
      if (salario && !justificativa)
        recusarCamposDaFolha([
          { campo: "justificativa", motivo: "obrigatorio" },
        ]);
      if (salario || RUBRICAS_UNICAS.has(rubrica.codigo)) {
        const ja = await tx.folhaLancamento.count({
          where: {
            folhaPessoaId,
            empresaId,
            rubricaId: rubrica.id,
            removidoEm: null,
          },
        });
        if (ja > 0) throw new RecusaDaFolhaException("ja_lancado");
      }
      const origem: OrigemLancamentoFolha = salario
        ? "cadastro"
        : rubrica.somenteInformada
          ? "contabilidade"
          : "manual";
      const valor = new Prisma.Decimal(reaisDe(centavos as number));
      const l = await tx.folhaLancamento.create({
        data: {
          folhaId,
          empresaId,
          folhaPessoaId,
          rubricaId: rubrica.id,
          descricao: descricao ?? null,
          quantidade: quantidade ?? null,
          valor,
          origem,
          editadoManualmente: salario,
          memoria: salario
            ? "Salário lançado à mão nesta competência: não veio do cadastro."
            : origem === "contabilidade"
              ? "Valor informado pela contabilidade. O cálculo do Evolli é só para conferência."
              : "Lançado à mão pelo RH/DP nesta competência.",
          criadoPorId: ctx.actor.id,
        },
      });
      await tx.folhaLancamentoHistorico.create({
        data: {
          lancamentoId: l.id,
          folhaId,
          empresaId,
          acao: "criado",
          origem: salario ? "manual" : origem,
          valorNovo: valor,
          justificativa,
          porId: ctx.actor.id,
        },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_lancamento_registrado",
        "folha_lancamento",
        l.id,
      );
      return { lancamentoId: l.id };
    });
  }

  async alterarLancamento(
    folhaId: string,
    lancamentoId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<void> {
    const empresaId = this.empresa(ctx);
    const erros: CampoDaFolha[] = [];
    const centavos = this.valorDoCorpo(corpo, erros);
    const quantidade = this.quantidadeDoCorpo(corpo, erros);
    const descricao = texto(corpo.descricao, 120);
    if (descricao === undefined && corpo.descricao !== undefined)
      erros.push({ campo: "descricao", motivo: "fora_do_limite" });
    const justificativa =
      corpo.justificativa === undefined || corpo.justificativa === ""
        ? null
        : justificativaValida(corpo.justificativa);
    if (
      corpo.justificativa !== undefined &&
      corpo.justificativa !== "" &&
      justificativa === null
    ) {
      erros.push({ campo: "justificativa", motivo: "fora_do_limite" });
    }
    if (erros.length > 0) recusarCamposDaFolha(erros);
    await this.prisma.$transaction(async (tx) => {
      await this.travar(tx, folhaId, empresaId, corpo.versao, ["aberta"]);
      const l = await tx.folhaLancamento.findFirst({
        where: {
          id: lancamentoId,
          folhaId,
          empresaId,
          removidoEm: null,
          pessoa: { removidaEm: null },
        },
      });
      if (!l) throw new NotFoundException();
      const automatico = AUTOMATICAS.has(l.origem);
      // Mudar um valor que veio do cadastro ou de Benefícios pede o porquê.
      if (automatico && !justificativa) {
        recusarCamposDaFolha([
          { campo: "justificativa", motivo: "obrigatorio" },
        ]);
      }
      const valor = new Prisma.Decimal(reaisDe(centavos as number));
      await tx.folhaLancamento.update({
        where: { id: l.id },
        data: {
          valor,
          ...(quantidade !== undefined ? { quantidade } : {}),
          ...(descricao !== undefined && !automatico ? { descricao } : {}),
          editadoManualmente: automatico ? true : l.editadoManualmente,
          // Outro valor, outra conta: a memória acompanha.
          memoria: automatico
            ? `Ajustado à mão nesta competência; antes, ${reaisNoTexto(centavosDoDecimal(l.valor) ?? 0)}.`
            : memoriaDoDigitado(
                l.origem === "calculo" ? "contabilidade" : l.origem,
              ),
          // O calculado que se muda à mão passa a ser o informado.
          ...(l.origem === "calculo"
            ? { origem: "contabilidade" as const }
            : {}),
        },
      });
      await tx.folhaLancamentoHistorico.create({
        data: {
          lancamentoId: l.id,
          folhaId,
          empresaId,
          acao: "alterado",
          origem: automatico
            ? "manual"
            : l.origem === "calculo"
              ? "contabilidade"
              : l.origem,
          valorAnterior: l.valor,
          valorNovo: valor,
          justificativa,
          porId: ctx.actor.id,
        },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_lancamento_alterado",
        "folha_lancamento",
        l.id,
      );
    });
  }

  async removerLancamento(
    folhaId: string,
    lancamentoId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<void> {
    const empresaId = this.empresa(ctx);
    const justificativa =
      corpo.justificativa === undefined || corpo.justificativa === ""
        ? null
        : justificativaValida(corpo.justificativa);
    if (
      corpo.justificativa !== undefined &&
      corpo.justificativa !== "" &&
      justificativa === null
    ) {
      recusarCamposDaFolha([
        { campo: "justificativa", motivo: "fora_do_limite" },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      await this.travar(tx, folhaId, empresaId, corpo.versao, ["aberta"]);
      const l = await tx.folhaLancamento.findFirst({
        where: {
          id: lancamentoId,
          folhaId,
          empresaId,
          removidoEm: null,
          pessoa: { removidaEm: null },
        },
      });
      if (!l) throw new NotFoundException();
      const automatico = AUTOMATICAS.has(l.origem);
      if (automatico && !justificativa) {
        recusarCamposDaFolha([
          { campo: "justificativa", motivo: "obrigatorio" },
        ]);
      }
      await tx.folhaLancamento.update({
        where: { id: l.id },
        // Removido à mão: a sincronização não o traz de volta.
        data: {
          removidoEm: new Date(),
          editadoManualmente: automatico ? true : l.editadoManualmente,
        },
      });
      await tx.folhaLancamentoHistorico.create({
        data: {
          lancamentoId: l.id,
          folhaId,
          empresaId,
          acao: "removido",
          origem: automatico ? "manual" : l.origem,
          valorAnterior: l.valor,
          justificativa,
          porId: ctx.actor.id,
        },
      });
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_lancamento_removido",
        "folha_lancamento",
        l.id,
      );
    });
  }

  /**
   * T266 — a parte da empresa nos benefícios de cada pessoa, para o custo do
   * Dashboard: gravada ao fechar (o custo do mês não muda depois) e apagada
   * ao reabrir (`c` nulo). Quem tem dois vínculos na folha recebe num só.
   */
  private async gravarBeneficiosDaEmpresa(
    tx: Db,
    folhaId: string,
    empresaId: string,
    c: Competencia | null,
  ): Promise<void> {
    await tx.folhaPessoa.updateMany({
      where: { folhaId, empresaId, beneficiosEmpresa: { not: null } },
      data: { beneficiosEmpresa: null },
    });
    if (c === null) return;
    const [valores, pessoas] = await Promise.all([
      this.beneficios.parteDaEmpresaForaDaFolha(tx, empresaId, c),
      tx.folhaPessoa.findMany({
        where: { folhaId, empresaId, removidaEm: null },
        select: { id: true, vinculo: { select: { colaboradorId: true } } },
        orderBy: [{ incluidaEm: "asc" }, { id: "asc" }],
      }),
    ]);
    // Uma gravação por valor: a maioria das pessoas tem o mesmo.
    const porValor = new Map<number, string[]>();
    const jaContado = new Set<string>();
    for (const p of pessoas) {
      const colaborador = p.vinculo.colaboradorId;
      const centavos = jaContado.has(colaborador)
        ? 0
        : (valores.get(colaborador) ?? 0);
      jaContado.add(colaborador);
      porValor.set(centavos, [...(porValor.get(centavos) ?? []), p.id]);
    }
    for (const [centavos, ids] of porValor)
      await tx.folhaPessoa.updateMany({
        where: { id: { in: ids }, folhaId, empresaId },
        data: { beneficiosEmpresa: reaisDe(centavos) },
      });
  }

  // ---------------------------------------------- situações (F6, F7)

  async conduzir(
    folhaId: string,
    acao: AcaoDaFolha,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ situacao: SituacaoFolha }> {
    const empresaId = this.empresa(ctx);
    let justificativa: string | null = null;
    if (acao === "reabrir") {
      justificativa = justificativaValida(corpo.justificativa);
      if (!justificativa) {
        recusarCamposDaFolha([
          {
            campo: "justificativa",
            motivo:
              typeof corpo.justificativa === "string" &&
              corpo.justificativa.trim()
                ? "fora_do_limite"
                : "obrigatorio",
          },
        ]);
      }
    } else if (
      acao === "devolver_para_ajustes" &&
      corpo.justificativa !== undefined &&
      corpo.justificativa !== ""
    ) {
      justificativa = justificativaValida(corpo.justificativa);
      if (!justificativa)
        recusarCamposDaFolha([
          { campo: "justificativa", motivo: "fora_do_limite" },
        ]);
    }
    if (acao === "fechar") {
      // A conferência é a da folha como está agora (mesma versão).
      const atual = await this.prisma.folhaPagamento.findFirst({
        where: { id: folhaId, empresaId, excluidaEm: null },
      });
      if (!atual) throw new NotFoundException();
      if (atual.versao !== corpo.versao)
        throw new RecusaDaFolhaException("folha_mudou");
      const det = await this.carregarFolha(folhaId, empresaId);
      const todas: Inconsistencia[] = det.ativas.flatMap(
        (p) => p.inconsistencias,
      );
      const ciente = corpo.cienteDosAlertas === true;
      let resultado = conferirFechamento(todas, ciente);
      // Gente ativa fora da folha também pede ciência (como na tela).
      if (
        resultado === "pode_fechar" &&
        !ciente &&
        quemFalta(await this.foraDaFolha(empresaId, det.c, det.pessoas)) > 0
      )
        resultado = "falta_ciencia";
      if (resultado === "bloqueado")
        throw new RecusaDaFolhaException("fechamento_bloqueado");
      if (resultado === "falta_ciencia")
        throw new RecusaDaFolhaException("falta_ciencia");
    }
    const situacoesDe: Record<AcaoDaFolha, SituacaoFolha> = {
      enviar_para_conferencia: "aberta",
      devolver_para_ajustes: "em_conferencia",
      fechar: "em_conferencia",
      reabrir: "fechada",
    };
    const tipos: Record<AcaoDaFolha, [TipoEventoFolha, AuditAction]> = {
      enviar_para_conferencia: [
        "enviada_para_conferencia",
        "folha_enviada_para_conferencia",
      ],
      devolver_para_ajustes: [
        "devolvida_para_ajustes",
        "folha_devolvida_para_ajustes",
      ],
      fechar: ["fechada", "folha_fechada"],
      reabrir: ["reaberta", "folha_reaberta"],
    };
    return this.prisma.$transaction(async (tx) => {
      const f = await this.travar(tx, folhaId, empresaId, corpo.versao, [
        situacoesDe[acao],
      ]);
      const nova = proximaSituacao(f.situacao, acao);
      if (!nova) throw new RecusaDaFolhaException("situacao_invalida");
      const agora = new Date();
      // Retrato das colunas fora dos totais (o total fechado não muda depois).
      const colunasFora =
        acao === "fechar"
          ? (
              await tx.folhaRubrica.findMany({
                where: {
                  empresaId,
                  OR: [{ ativa: false }, { excluidaEm: { not: null } }],
                },
                select: { id: true },
              })
            ).map((r) => r.id)
          : [];
      await tx.folhaPagamento.update({
        where: { id: folhaId },
        data: {
          situacao: nova,
          ...(acao === "enviar_para_conferencia"
            ? {
                enviadaConferenciaEm: agora,
                enviadaConferenciaPorId: ctx.actor.id,
              }
            : {}),
          ...(acao === "fechar"
            ? { fechadaEm: agora, fechadaPorId: ctx.actor.id, colunasFora }
            : {}),
          ...(acao === "reabrir"
            ? {
                fechadaEm: null,
                fechadaPorId: null,
                enviadaConferenciaEm: null,
                enviadaConferenciaPorId: null,
                reaberturas: { increment: 1 },
                colunasFora: Prisma.DbNull,
              }
            : {}),
          ...(acao === "devolver_para_ajustes"
            ? { enviadaConferenciaEm: null, enviadaConferenciaPorId: null }
            : {}),
        },
      });
      if (acao === "fechar" || acao === "reabrir")
        await this.gravarBeneficiosDaEmpresa(
          tx,
          folhaId,
          empresaId,
          acao === "fechar" ? competenciaDe(f.competencia) : null,
        );
      const [tipo, action] = tipos[acao];
      await tx.folhaEvento.create({
        data: { folhaId, empresaId, tipo, justificativa, porId: ctx.actor.id },
      });
      await this.trilha(tx, ctx, empresaId, action, "folha_pagamento", folhaId);
      return { situacao: nova };
    });
  }
}
