/**
 * T258 — cliente da Folha de Pagamento (docs/decisions/t258-folha-de-pagamento.md).
 *
 *   GET   /v1/folha/configuracao                        datas, responsável, integrações
 *   PUT   /v1/folha/configuracao
 *   GET   /v1/folha/rubricas                            rubricas da empresa
 *   POST  /v1/folha/rubricas
 *   PATCH /v1/folha/rubricas/:rubricaId
 *   GET   /v1/folha/competencias?ano=AAAA               os 12 meses do ano
 *   GET   /v1/folha/competencias/previa?competencia=…   primeira folha: quem entra
 *   POST  /v1/folha/competencias                        abrir (ou criar pela base)
 *   POST  /v1/folha/:folhaId/excluir                    excluir a folha não fechada
 *   GET   /v1/folha/:folhaId                            a folha (prévia ou fechada)
 *   GET   /v1/folha/:folhaId/historico
 *   POST  /v1/folha/:folhaId/datas                      datas e responsável da folha
 *   POST  /v1/folha/:folhaId/sincronizar
 *   POST  /v1/folha/:folhaId/pessoas                    incluir pessoas
 *   GET   /v1/folha/:folhaId/pessoas/:folhaPessoaId     prévia individual
 *   POST  /v1/folha/:folhaId/pessoas/:folhaPessoaId/remover
 *   POST  /v1/folha/:folhaId/pessoas/:folhaPessoaId/lancamentos
 *   GET   /v1/folha/:folhaId/pessoas/:folhaPessoaId/escala
 *   POST  /v1/folha/:folhaId/pessoas/:folhaPessoaId/observacao
 *   GET   /v1/folha/:folhaId/pessoas/:folhaPessoaId/pdf
 *   GET   /v1/folha/:folhaId/resumo/pdf
 *   PATCH/DELETE /v1/folha/:folhaId/lancamentos/:lancamentoId
 *   POST  /v1/folha/:folhaId/{enviar-para-conferencia,devolver-para-ajustes,fechar,reabrir}
 *
 * Valores em centavos inteiros na leitura; na escrita, texto "1234.56".
 */
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  repetirSeTokenDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";
import { baixarPdf } from "./pdfDesenvolvimentoClient";

export type SituacaoDaFolha = "aberta" | "em_conferencia" | "fechada";
export type NaturezaDaRubrica = "provento" | "desconto" | "informativa";
export type OrigemDoLancamento =
  | "cadastro"
  | "beneficio"
  | "manual"
  | "contabilidade"
  | "calculo"
  /** Faltas sem justificativa e o descanso (DSR) que elas levam. */
  | "ausencia";
export type ResponsavelDaFolha =
  "equipe_interna" | "escritorio_externo" | "software";
export type TipoDeEventoDaFolha =
  | "aberta"
  | "sincronizada"
  | "pessoas_incluidas"
  | "pessoa_removida"
  | "enviada_para_conferencia"
  | "devolvida_para_ajustes"
  | "fechada"
  | "reaberta";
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
  | "faltas_desatualizadas"
  | "encargos_nao_informados"
  | "encargo_divergente"
  | "calculo_desatualizado"
  | "tabela_prevista"
  | "ativo_fora_da_folha"
  | "fora_do_periodo"
  | "cadastro_mudou"
  | "salario_abaixo_do_minimo";
export type MotivoForaDaFolha =
  | "admissao_depois"
  | "desligado_antes"
  | "sem_admissao"
  | "removida"
  | "nao_incluida";

export interface Totais {
  readonly proventos: number;
  readonly descontos: number;
  readonly informativos: number;
  readonly liquido: number;
}

export interface Inconsistencia {
  readonly codigo: CodigoDeInconsistencia;
  readonly nivel: "bloqueia" | "alerta";
}

export interface IntegracaoDaFolha {
  readonly id: "ponto" | "esocial" | "contabilidade";
  readonly situacao: "aguardando_decisao";
}

export interface ConfiguracaoDaFolha {
  readonly configurada: boolean;
  readonly diaFechamento: number | null;
  readonly diaPagamento: number | null;
  /** true = mês seguinte; false = mesmo mês; null = configuração antiga. */
  readonly pagamentoMesSeguinte: boolean | null;
  readonly responsavel: ResponsavelDaFolha | null;
  readonly responsavelNome: string | null;
  readonly observacao: string | null;
  readonly anosComFolha: readonly number[];
  /** Quantas folhas cada ano tem (AAAA → n). */
  readonly folhasPorAno: Readonly<Record<string, number>>;
  readonly permissoes: { readonly editar: boolean };
  readonly integracoes: readonly IntegracaoDaFolha[];
}

export interface RubricaDaFolha {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly natureza: NaturezaDaRubrica;
  readonly sistema: boolean;
  readonly somenteInformada: boolean;
  readonly automatica: boolean;
  /** "Aparece na folha". */
  readonly ativa: boolean;
  readonly grupo: GrupoDaColuna;
  readonly formato: FormatoDaColuna;
  readonly origem: OrigemDaColuna;
  readonly ordem: number;
  /** Aceita lançamento na tela. */
  readonly editavel: boolean;
  readonly incideInss: boolean | null;
  readonly incideIrrf: boolean | null;
  readonly incideFgts: boolean | null;
  /** A que vale e a que a tabela sugere pelo nome. */
  readonly incidencia: Incidencia;
  readonly sugestao: Incidencia;
}

/** T258 (entrega 2) — colunas da folha da empresa. */
export type GrupoDaColuna = "ganhos" | "adicionais" | "descontos" | "empresa";
export type FormatoDaColuna = "moeda" | "quantidade";
export type OrigemDaColuna =
  "cadastro" | "lei" | "beneficios" | "ausencias" | "padrao" | "rh";

export interface Incidencia {
  readonly inss: boolean;
  readonly irrf: boolean;
  readonly fgts: boolean;
}

/** T258 (entrega 3) — a planilha da folha (pessoas × colunas). */
export interface CelulaDaPlanilha {
  readonly centavos: number;
  readonly quantos: number;
  readonly origem: OrigemDoLancamento | null;
  readonly editavel: boolean;
  readonly bloqueio:
    "automatica" | "varios" | "coluna" | "somente_leitura" | null;
  readonly por: string | null;
  readonly em: string | null;
  /** INSS e IRRF: o cálculo de conferência e se o lançado diverge. */
  readonly calculado?: number | null;
  readonly divergente?: boolean;
}

export interface LinhaDaPlanilha {
  readonly folhaPessoaId: string;
  readonly colaboradorId: string;
  readonly nome: string;
  readonly matricula: string | null;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly centroDeCusto: string | null;
  readonly tipoVinculo: string;
  readonly admitidoNoMes: boolean;
  /** Os códigos da conferência desta pessoa (para o filtro). */
  readonly codigos: readonly CodigoDeInconsistencia[];
  readonly bloqueios: number;
  readonly alertas: number;
  readonly editados: boolean;
  readonly totais: Totais;
  readonly celulas: Readonly<Record<string, CelulaDaPlanilha>>;
}

export interface PlanilhaDaFolha {
  readonly folhaId: string;
  readonly competencia: string;
  readonly situacao: SituacaoDaFolha;
  readonly versao: number;
  /** O nome da empresa, para a exportação. */
  readonly empresa: string;
  readonly permissoes: { readonly editar: boolean };
  readonly colunas: readonly RubricaDaFolha[];
  readonly linhas: readonly LinhaDaPlanilha[];
}

export interface CelulaParaGravar {
  readonly folhaPessoaId: string;
  readonly rubricaId: string;
  /** O valor que a pessoa viu (centavos; quantidade em centésimos). */
  readonly de: number;
  readonly para: number;
  /** Veio de "Da escala do mês": o servidor confere e guarda a conta. */
  readonly sugestao?: SugestaoDaEscala["id"];
  /** `para` zero volta a vazio (desfazer), em vez de gravar 0,00. */
  readonly vazio?: boolean;
}

/** T258 (P-41) — o que a escala publicada sugere para a folha. */
export interface SugestaoDaEscala {
  readonly id: "dias" | "feriado" | "noturno" | "dsr_noturno" | "sobreaviso";
  readonly rotulo: string;
  readonly quantidade: string;
  readonly detalhe: string;
  readonly centavos: number | null;
  readonly coluna: { readonly rubricaId: string; readonly nome: string } | null;
}

export interface EscalaDaPessoa {
  readonly publicadaEm: string;
  readonly diasPublicados: number;
  readonly cobreOMes: boolean;
  readonly sugestoes: readonly SugestaoDaEscala[];
}

export interface ConflitoDeCelula {
  readonly folhaPessoaId: string;
  readonly rubricaId: string;
  readonly motivo: "mudou" | "removido" | "bloqueada";
  readonly atual: number | null;
}

export interface ResultadoDasCelulas {
  readonly ok: boolean;
  readonly conflitos: readonly ConflitoDeCelula[];
  readonly gravadas: number;
  readonly versao: number | null;
  readonly linhas: readonly LinhaDaPlanilha[];
}

export interface ColunasDaFolha {
  readonly versao: number;
  readonly colunas: readonly RubricaDaFolha[];
  readonly permissoes: { readonly editar: boolean };
}

export interface MudancaDeColuna {
  readonly id: string;
  readonly ativa?: boolean;
  readonly ordem?: number;
  readonly incideInss?: boolean | null;
  readonly incideIrrf?: boolean | null;
  readonly incideFgts?: boolean | null;
}

export interface NovaColuna {
  readonly nome: string;
  readonly grupo: GrupoDaColuna;
  readonly formato: FormatoDaColuna;
  readonly incideInss: boolean | null;
  readonly incideIrrf: boolean | null;
  readonly incideFgts: boolean | null;
  /** Centavos (ou centésimos) para quem desta folha ainda não tem valor. */
  readonly valorParaTodos?: number;
  /** A posição no grupo; sem ela, vai ao fim. */
  readonly ordem?: number;
  /** `false`: nasce escondida. */
  readonly ativa?: boolean;
}

export interface ColunasParaSalvar {
  readonly versao: number;
  readonly mudancas: readonly MudancaDeColuna[];
  readonly novas: readonly NovaColuna[];
  readonly excluir: readonly string[];
  readonly folha?: { readonly id: string; readonly versao: number };
}

export interface MesDoAno {
  readonly competencia: string;
  readonly folhaId: string | null;
  readonly situacao: SituacaoDaFolha | null;
  readonly pessoas: number;
  readonly totais: Totais | null;
  readonly dataFechamento: string | null;
  readonly dataPagamento: string | null;
  /** Pagamento depois do 5º dia útil do mês seguinte (CLT, art. 459). */
  readonly pagamentoForaDoPrazo: boolean;
  /** A folha mais recente antes deste mês (base para criar). */
  readonly baseFolhaId: string | null;
  readonly versao: number | null;
  /** O mês seguinte ainda não tem folha e já pode ser criado. */
  readonly seguinteLivre: boolean;
}

/** A folha de destaque, de qualquer ano, e a anterior a ela. */
export interface FolhaAtual {
  readonly mes: MesDoAno;
  readonly anterior: {
    readonly competencia: string;
    readonly liquido: number;
  } | null;
}

export interface PreviaDaAbertura {
  readonly competencia: string;
  readonly empresa: string;
  /** Já existe folha viva nesta competência. */
  readonly folhaId: string | null;
  readonly pessoas: number;
  readonly nomes: readonly string[];
  readonly fora: readonly {
    readonly nome: string;
    readonly motivo: MotivoForaDaFolha;
  }[];
  readonly salarios: number;
  readonly semSalario: number;
  readonly dataFechamento: string | null;
  readonly dataPagamento: string | null;
  readonly pagamentoForaDoPrazo: boolean;
}

export interface OcorrenciaDaPessoa {
  readonly ausenciaId: string;
  readonly tipo: string;
  readonly motivo: string | null;
  readonly inicio: string;
  readonly fim: string | null;
  readonly diasNoMes: number;
  /** Falta sem justificativa: o que houve com o desconto (nulo: não se aplica). */
  readonly desconto?:
    "na_folha" | "pendente" | "nao_desconta" | "sem_dia" | null;
}

export interface PessoaDaFolha {
  readonly folhaPessoaId: string;
  readonly vinculoId: string;
  readonly colaboradorId: string;
  readonly nome: string;
  readonly matricula: string | null;
  readonly tipoVinculo: string;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly centroDeCusto: string | null;
  readonly dataAdmissao: string | null;
  readonly dataDesligamento: string | null;
  readonly salarioBase: number | null;
  readonly totais: Totais;
  readonly inconsistencias: readonly Inconsistencia[];
  readonly ocorrencias: readonly OcorrenciaDaPessoa[];
  readonly editadosManualmente: number;
  /** Entrega 4: cálculo de conferência de INSS e IRRF. */
  readonly calculo?: CalculoDaPessoa;
}

/** T258 (entrega 4) — o cálculo de conferência de um encargo. */
export interface ItemDoCalculo {
  readonly rubricaId: string;
  readonly calculado: number;
  readonly lancado: number | null;
  readonly origem: OrigemDoLancamento | null;
  readonly estado:
    "vazio" | "calculado" | "desatualizado" | "digitado" | "divergente";
  readonly memoria: readonly string[];
  /** IRRF: a redução da Lei 15.270 zerou o imposto. */
  readonly zeradoPelaReducao?: boolean;
}

export interface CalculoDaPessoa {
  readonly inss: ItemDoCalculo | null;
  readonly irrf: ItemDoCalculo | null;
  readonly semTabela: readonly ("inss" | "irrf")[];
  /** INSS calculado com a tabela prevista (a oficial do ano não saiu). */
  readonly tabelaPrevista?: boolean;
}

export interface ResultadoDoCalculo {
  readonly versao: number;
  readonly calculados: number;
  readonly mantidos: number;
  readonly divergentes: number;
  readonly semTabela: boolean;
  readonly tabelaPrevista?: boolean;
  /** Quantos valores ficaram diferentes do que estava na folha. */
  readonly mudaram: number;
}

export interface ForaDaFolha {
  readonly vinculoId: string;
  readonly colaboradorId: string;
  readonly nome: string;
  readonly tipoVinculo: string;
  readonly motivo: MotivoForaDaFolha;
  readonly podeIncluir: boolean;
  /** Entra só se o RH confirmar: o contrato não cobre o mês. */
  readonly foraDoPeriodo: boolean;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly dataAdmissao: string | null;
  readonly dataDesligamento: string | null;
  /** O salário do cadastro com que a pessoa entraria. */
  readonly salario: number | null;
}

export interface PorRubrica {
  readonly rubricaId: string;
  readonly codigo: string;
  readonly nome: string;
  readonly natureza: NaturezaDaRubrica;
  readonly grupo: GrupoDaColuna;
  readonly formato: FormatoDaColuna;
  readonly pessoas: number;
  readonly centavos: number;
}

export interface FolhaDaCompetencia {
  readonly id: string;
  readonly empresa: string;
  readonly competencia: string;
  readonly situacao: SituacaoDaFolha;
  readonly versao: number;
  readonly dataFechamento: string | null;
  readonly dataPagamento: string | null;
  readonly responsavel: ResponsavelDaFolha | null;
  readonly responsavelNome: string | null;
  /** Observações desta folha (saem no resumo da contabilidade). */
  readonly observacao: string | null;
  /** O 5º dia útil do mês seguinte (CLT, art. 459). */
  readonly limiteDoPagamento: string;
  readonly abertaEm: string;
  readonly abertaPor: string | null;
  readonly enviadaConferenciaEm: string | null;
  readonly enviadaConferenciaPor: string | null;
  readonly fechadaEm: string | null;
  readonly fechadaPor: string | null;
  readonly reaberturas: number;
  readonly totais: Totais;
  readonly pessoas: readonly PessoaDaFolha[];
  readonly fora: readonly ForaDaFolha[];
  readonly porRubrica: readonly PorRubrica[];
  readonly conferencia: {
    readonly bloqueios: number;
    readonly alertas: number;
    readonly porCodigo: Readonly<Record<string, number>>;
    readonly resultado: "pode_fechar" | "falta_ciencia" | "bloqueado";
  };
  readonly permissoes: {
    readonly editar: boolean;
    readonly conduzir: boolean;
    readonly reabrir: boolean;
    readonly excluir: boolean;
  };
}

export interface HistoricoDoLancamento {
  readonly acao: "criado" | "alterado" | "removido";
  readonly origem: OrigemDoLancamento;
  readonly valorAnterior: number | null;
  readonly valorNovo: number | null;
  readonly justificativa: string | null;
  readonly por: string | null;
  readonly em: string;
}

export interface LancamentoDaFolha {
  readonly id: string;
  readonly rubricaId: string;
  readonly codigo: string;
  readonly rubrica: string;
  readonly natureza: NaturezaDaRubrica;
  readonly descricao: string | null;
  readonly quantidade: string | null;
  readonly centavos: number;
  readonly origem: OrigemDoLancamento;
  readonly memoria: string;
  readonly editadoManualmente: boolean;
  readonly historico: readonly HistoricoDoLancamento[];
}

export interface PreviaDaPessoa {
  readonly folhaId: string;
  readonly competencia: string;
  readonly situacao: SituacaoDaFolha;
  readonly versao: number;
  readonly pessoa: PessoaDaFolha;
  readonly lancamentos: readonly LancamentoDaFolha[];
  readonly memoria: readonly string[];
  readonly mesAnterior: {
    readonly competencia: string;
    readonly liquido: number;
  } | null;
  readonly anterior: string | null;
  readonly proxima: string | null;
  readonly permissoes: { readonly editar: boolean };
  /** Entrega 5 (P-39 a P-42). */
  readonly dataPagamento: string | null;
  readonly fechadaEm: string | null;
  readonly colunas: readonly RubricaDaFolha[];
  readonly celulas: Readonly<Record<string, CelulaDaPlanilha>>;
  readonly comparacao: {
    readonly folhaId: string;
    readonly competencia: string;
    readonly liquido: number;
    readonly valores: Readonly<Record<string, number>>;
  } | null;
  readonly ultimosMeses: readonly {
    readonly folhaId: string;
    readonly competencia: string;
    readonly situacao: SituacaoDaFolha;
    readonly liquido: number;
  }[];
  readonly lista: readonly PessoaNaNavegacao[];
  readonly salarioCadastro: number | null;
  readonly proporcional: {
    readonly dia: number;
    readonly dias: number;
    readonly cheio: number;
    readonly sugerido: number;
  } | null;
  readonly observacao: string | null;
}

export interface PessoaNaNavegacao {
  readonly folhaPessoaId: string;
  readonly nome: string;
  readonly liquido: number;
  readonly alerta: "negativo" | "divergente" | "digitado" | null;
}

export interface EventoDaFolha {
  readonly tipo: TipoDeEventoDaFolha;
  readonly justificativa: string | null;
  readonly quantidade: number | null;
  readonly por: string | null;
  readonly em: string;
}

export interface ConfiguracaoParaSalvar {
  readonly diaFechamento: number | null;
  readonly diaPagamento: number | null;
  readonly pagamentoMesSeguinte: boolean | null;
  readonly responsavel: ResponsavelDaFolha | null;
  readonly responsavelNome: string | null;
  readonly observacao: string | null;
}

/** Datas e responsável só desta folha. */
export interface DatasDaFolha {
  readonly dataFechamento: string | null;
  readonly dataPagamento: string | null;
  readonly responsavel: ResponsavelDaFolha | null;
  readonly responsavelNome: string | null;
  readonly observacao: string | null;
}

export interface NovoLancamento {
  readonly rubricaId: string;
  /** "1234.56" */
  readonly valor: string;
  readonly quantidade?: string | null;
  readonly descricao?: string | null;
  /** Pedida para o salário lançado à mão. */
  readonly justificativa?: string;
}

export interface AjusteDoLancamento {
  readonly valor: string;
  readonly quantidade?: string | null;
  readonly descricao?: string | null;
  readonly justificativa?: string;
}

/** Recusa da Folha: o código fixo e os campos (nome → motivo). */
export class ErroDaFolha extends Error {
  readonly codigo: string | null;
  /** O texto da recusa escrito pelo servidor. */
  readonly mensagem: string | null;
  readonly campos: Readonly<Record<string, string>>;

  constructor(
    readonly status: number,
    corpo: unknown,
  ) {
    super("Erro na requisição da folha.");
    this.name = "ErroDaFolha";
    const c = (typeof corpo === "object" && corpo !== null ? corpo : {}) as {
      codigo?: unknown;
      mensagem?: unknown;
      camposDaFolha?: unknown;
    };
    this.codigo = typeof c.codigo === "string" ? c.codigo : null;
    this.mensagem = typeof c.mensagem === "string" ? c.mensagem : null;
    const campos: Record<string, string> = {};
    if (Array.isArray(c.camposDaFolha)) {
      for (const item of c.camposDaFolha) {
        const i = item as { campo?: unknown; motivo?: unknown };
        if (typeof i.campo === "string" && typeof i.motivo === "string") {
          campos[i.campo] = i.motivo;
        }
      }
    }
    this.campos = campos;
  }
}

type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Pedido da Folha (sessão, CSRF e `ErroDaFolha`); usado também pelos holerites. */
export async function pedir<T>(
  rota: string,
  metodo: Metodo = "GET",
  corpo?: unknown,
): Promise<T> {
  const escrita = metodo !== "GET";
  const enviar = async () =>
    fetch(`/v1${rota}`, {
      method: metodo,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(escrita ? { "x-csrf-token": await tokenCsrfParaGravacao() } : {}),
      },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (escrita) await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    throw new ErroDaFolha(res.status, await res.json().catch(() => ({})));
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const f = (folhaId: string) => `/folha/${encodeURIComponent(folhaId)}`;

export const folhaClient = {
  configuracao: () => pedir<ConfiguracaoDaFolha>("/folha/configuracao"),
  salvarConfiguracao: (c: ConfiguracaoParaSalvar) =>
    pedir<ConfiguracaoDaFolha>("/folha/configuracao", "PUT", c),
  rubricas: () => pedir<RubricaDaFolha[]>("/folha/rubricas"),
  colunas: () => pedir<ColunasDaFolha>("/folha/colunas"),
  salvarColunas: (c: ColunasParaSalvar) =>
    pedir<ColunasDaFolha & { aplicados: number }>("/folha/colunas", "POST", c),
  criarRubrica: (r: {
    codigo: string;
    nome: string;
    natureza: NaturezaDaRubrica;
  }) => pedir<RubricaDaFolha>("/folha/rubricas", "POST", r),
  alterarRubrica: (rubricaId: string, r: { nome?: string; ativa?: boolean }) =>
    pedir<RubricaDaFolha>(
      `/folha/rubricas/${encodeURIComponent(rubricaId)}`,
      "PATCH",
      r,
    ),
  ano: (ano: number) =>
    pedir<MesDoAno[]>(`/folha/competencias?ano=${encodeURIComponent(ano)}`),
  atual: () => pedir<{ atual: FolhaAtual | null }>("/folha/atual"),
  previaDaAbertura: (
    competencia: string,
    datas: {
      diaFechamento: number | null;
      diaPagamento: number | null;
      pagamentoMesSeguinte: boolean | null;
    },
  ) => {
    const q = new URLSearchParams({ competencia });
    if (datas.diaFechamento !== null)
      q.set("diaFechamento", String(datas.diaFechamento));
    if (datas.diaPagamento !== null)
      q.set("diaPagamento", String(datas.diaPagamento));
    if (datas.pagamentoMesSeguinte !== null)
      q.set("pagamentoMesSeguinte", String(datas.pagamentoMesSeguinte));
    return pedir<PreviaDaAbertura>(`/folha/competencias/previa?${q}`);
  },
  abrir: (competencia: string, baseFolhaId?: string) =>
    pedir<{ folhaId: string; criada: boolean }>("/folha/competencias", "POST", {
      competencia,
      ...(baseFolhaId ? { baseFolhaId } : {}),
    }),
  excluir: (folhaId: string, versao: number) =>
    pedir<{ excluida: true }>(`${f(folhaId)}/excluir`, "POST", { versao }),
  folha: (folhaId: string) => pedir<FolhaDaCompetencia>(f(folhaId)),
  calcular: (
    folhaId: string,
    corpo: {
      versao: number;
      folhaPessoaIds?: readonly string[];
      usar?: readonly { folhaPessoaId: string; rubricaId: string }[];
    },
  ) => pedir<ResultadoDoCalculo>(`${f(folhaId)}/calcular`, "POST", corpo),
  planilha: (folhaId: string) =>
    pedir<PlanilhaDaFolha>(`${f(folhaId)}/planilha`),
  gravarCelulas: (
    folhaId: string,
    corpo: { celulas: readonly CelulaParaGravar[]; forcar?: boolean },
  ) => pedir<ResultadoDasCelulas>(`${f(folhaId)}/celulas`, "POST", corpo),
  historico: (folhaId: string) =>
    pedir<EventoDaFolha[]>(`${f(folhaId)}/historico`),
  alterarDatas: (folhaId: string, versao: number, d: DatasDaFolha) =>
    pedir<{ versao: number }>(`${f(folhaId)}/datas`, "POST", { versao, ...d }),
  sincronizar: (folhaId: string, versao: number) =>
    pedir<{ mudancas: number }>(`${f(folhaId)}/sincronizar`, "POST", {
      versao,
    }),
  incluirPessoas: (
    folhaId: string,
    versao: number,
    vinculoIds: readonly string[],
    foraDoPeriodo = false,
  ) =>
    pedir<{ incluidas: number }>(`${f(folhaId)}/pessoas`, "POST", {
      versao,
      vinculoIds,
      ...(foraDoPeriodo ? { foraDoPeriodo: true } : {}),
    }),
  /** Quem tem este CPF nesta folha (o CPF vai no corpo, nunca no endereço). */
  pessoasPorCpf: (folhaId: string, cpf: string) =>
    pedir<{
      folhaPessoaIds: readonly string[];
      colaboradorIds: readonly string[];
    }>(`${f(folhaId)}/pessoas/por-cpf`, "POST", { cpf }),
  removerPessoas: (
    folhaId: string,
    versao: number,
    folhaPessoaIds: readonly string[],
    motivo: string | null,
  ) =>
    pedir<{ removidas: number }>(`${f(folhaId)}/pessoas/remover`, "POST", {
      versao,
      folhaPessoaIds,
      ...(motivo ? { motivo } : {}),
    }),
  pessoa: (folhaId: string, folhaPessoaId: string) =>
    pedir<PreviaDaPessoa>(
      `${f(folhaId)}/pessoas/${encodeURIComponent(folhaPessoaId)}`,
    ),
  escalaDaPessoa: (folhaId: string, folhaPessoaId: string) =>
    pedir<{ escala: EscalaDaPessoa | null }>(
      `${f(folhaId)}/pessoas/${encodeURIComponent(folhaPessoaId)}/escala`,
    ),
  observacao: (folhaId: string, folhaPessoaId: string, texto: string) =>
    pedir<{ observacao: string | null }>(
      `${f(folhaId)}/pessoas/${encodeURIComponent(folhaPessoaId)}/observacao`,
      "POST",
      { texto },
    ),
  /** O resumo da folha para a contabilidade, em PDF (P-46). */
  pdfDoResumo: (folhaId: string) =>
    baixarPdf(
      `/folha/${encodeURIComponent(folhaId)}/resumo/pdf`,
      "resumo-da-folha.pdf",
    ),
  pdfDaPessoa: (folhaId: string, folhaPessoaId: string) =>
    baixarPdf(
      `/folha/${encodeURIComponent(folhaId)}/pessoas/${encodeURIComponent(folhaPessoaId)}/pdf`,
      "previa.pdf",
    ),
  removerPessoa: (
    folhaId: string,
    folhaPessoaId: string,
    versao: number,
    motivo: string | null,
  ) =>
    pedir<void>(
      `${f(folhaId)}/pessoas/${encodeURIComponent(folhaPessoaId)}/remover`,
      "POST",
      { versao, ...(motivo ? { motivo } : {}) },
    ),
  lancar: (
    folhaId: string,
    folhaPessoaId: string,
    versao: number,
    l: NovoLancamento,
  ) =>
    pedir<{ lancamentoId: string }>(
      `${f(folhaId)}/pessoas/${encodeURIComponent(folhaPessoaId)}/lancamentos`,
      "POST",
      { versao, ...l },
    ),
  alterarLancamento: (
    folhaId: string,
    lancamentoId: string,
    versao: number,
    a: AjusteDoLancamento,
  ) =>
    pedir<void>(
      `${f(folhaId)}/lancamentos/${encodeURIComponent(lancamentoId)}`,
      "PATCH",
      { versao, ...a },
    ),
  removerLancamento: (
    folhaId: string,
    lancamentoId: string,
    versao: number,
    justificativa?: string,
  ) =>
    pedir<void>(
      `${f(folhaId)}/lancamentos/${encodeURIComponent(lancamentoId)}`,
      "DELETE",
      { versao, ...(justificativa ? { justificativa } : {}) },
    ),
  enviarParaConferencia: (folhaId: string, versao: number) =>
    pedir<{ situacao: SituacaoDaFolha }>(
      `${f(folhaId)}/enviar-para-conferencia`,
      "POST",
      { versao },
    ),
  devolverParaAjustes: (
    folhaId: string,
    versao: number,
    justificativa?: string,
  ) =>
    pedir<{ situacao: SituacaoDaFolha }>(
      `${f(folhaId)}/devolver-para-ajustes`,
      "POST",
      { versao, ...(justificativa ? { justificativa } : {}) },
    ),
  fechar: (folhaId: string, versao: number, cienteDosAlertas: boolean) =>
    pedir<{ situacao: SituacaoDaFolha }>(`${f(folhaId)}/fechar`, "POST", {
      versao,
      cienteDosAlertas,
    }),
  reabrir: (folhaId: string, versao: number, justificativa: string) =>
    pedir<{ situacao: SituacaoDaFolha }>(`${f(folhaId)}/reabrir`, "POST", {
      versao,
      justificativa,
    }),
};

export type ClienteDaFolha = typeof folhaClient;
