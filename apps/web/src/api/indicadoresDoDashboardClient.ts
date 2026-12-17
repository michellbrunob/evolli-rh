/**
 * T247 (AJ-22) — os indicadores do ano para as abas do Dashboard:
 *
 *   GET /dashboard/indicadores?ano=   os mesmos números do relatório em PDF
 *   GET /dashboard/quem-falta?ano=    quem está sem data de nascimento ou gênero
 *
 * Só RH, DP e o master técnico, na empresa ativa. Sem cache. Grupos com
 * menos de 3 pessoas já chegam juntos (ou `null`) do servidor.
 */
import { ApiError } from "./colaboradoresClient";
import { clearCsrfToken } from "./csrfClient";

/** Um número, ou "—" com o motivo (nunca zero no lugar de sem dado). */
export interface IndicadorApi {
  readonly valor: number | null;
  readonly motivo: string | null;
}

export interface ParteDaDistribuicaoApi {
  readonly id: string;
  readonly rotulo: string;
  readonly pessoas: number;
  readonly percentual: number;
}

export interface DistribuicaoApi {
  readonly total: number;
  readonly itens: readonly ParteDaDistribuicaoApi[];
  readonly agrupados:
    (ParteDaDistribuicaoApi & { readonly grupos: number }) | null;
  readonly semDado: ParteDaDistribuicaoApi | null;
}

export interface TurnoverDoDepartamentoApi {
  readonly rotulo: string;
  readonly pessoas: number;
  readonly saidas: number;
  readonly turnover: IndicadorApi;
}

export interface SalarioDoNivelApi {
  readonly rotulo: string;
  readonly pessoas: number;
  readonly mediana: IndicadorApi;
  readonly mulheres: IndicadorApi;
  readonly homens: IndicadorApi;
}

/** T247 (AJ-22) — o que o Dashboard lê além dos indicadores do ano. */
export interface ComplementosDoDashboardApi {
  readonly recrutamento: {
    readonly funil: {
      readonly vagas: number;
      readonly inscritos: number;
      readonly triagem: number;
      readonly entrevista: number;
      readonly aprovados: number;
    };
    readonly vagasFechadas: number;
    readonly tempoAteContratar: IndicadorApi;
    readonly porArea: readonly {
      readonly rotulo: string;
      readonly vagas: number;
      readonly dias: number;
    }[];
  };
  readonly climaPorTema: {
    readonly respostas: number;
    readonly favoravel: number | null;
    readonly temas: readonly {
      readonly rotulo: string;
      readonly favoravel: number | null;
    }[];
  } | null;
  readonly enpsPorDepartamento: {
    readonly respostas: number;
    readonly itens: readonly {
      readonly rotulo: string;
      readonly respostas: number;
      readonly enps: number;
    }[];
    readonly escondidos: number;
  } | null;
}

export interface FaixaContadaApi {
  readonly rotulo: string;
  readonly pessoas: number;
}

export type EstadoDaPesquisaApi =
  "aplicada" | "sem_respostas_suficientes" | "nao_aplicada";

export interface ResumoDaPesquisaApi {
  readonly familia: "clima" | "enps" | "nr1" | "saude_financeira";
  readonly estado: EstadoDaPesquisaApi;
  readonly pesquisas: number;
  readonly respostas: number;
  readonly adesao: IndicadorApi;
  readonly resultado: IndicadorApi;
}

export interface IndicadoresDoAnoApi {
  readonly quadro: {
    readonly ativosNoInicio: number;
    readonly ativosNoFim: number;
    readonly entradas: number;
    readonly saidas: number;
    readonly saldo: number;
    readonly porMes: readonly {
      readonly mes: number;
      readonly entradas: number;
      readonly saidas: number;
      readonly ativosNoFim: number;
      readonly turnover: IndicadorApi;
    }[];
    readonly mediaDeAtivos: IndicadorApi;
    readonly crescimento: IndicadorApi;
  };
  readonly distribuicoes: {
    readonly departamento: DistribuicaoApi;
    readonly tipoVinculo: DistribuicaoApi;
    readonly unidade: DistribuicaoApi;
    readonly centroDeCusto: DistribuicaoApi;
    readonly area: DistribuicaoApi;
  };
  readonly retrato: {
    readonly sexo: DistribuicaoApi;
    readonly idadeMedia: IndicadorApi;
    /** T264 — a menor e a maior idade; `null` com menos de 3 datas. */
    readonly idadeMinima: number | null;
    readonly idadeMaxima: number | null;
    readonly comNascimento: number;
    readonly piramide: readonly {
      readonly rotulo: string;
      readonly feminino: number | null;
      readonly masculino: number | null;
    }[];
    readonly piramideOutros: number;
    readonly geracoes: DistribuicaoApi;
    readonly escolaridade: DistribuicaoApi;
    readonly comEnsinoSuperior: IndicadorApi;
  };
  readonly tempoDeCasa: {
    readonly mediaAnos: IndicadorApi;
    readonly medianaAnos: IndicadorApi;
    readonly faixas: readonly FaixaContadaApi[];
    readonly maisDeDoisAnos: IndicadorApi;
  };
  readonly gestao: {
    readonly gestores: number;
    readonly mediaPorGestor: IndicadorApi;
    readonly maiorTime: IndicadorApi;
    readonly semGestor: number;
    readonly mulheresNaGestao: IndicadorApi;
    readonly mulheresPorNivel: readonly {
      readonly rotulo: string;
      readonly pessoas: number;
      readonly mulheres: IndicadorApi;
    }[];
    readonly niveisAgrupados: number;
  };
  readonly cadastro: {
    readonly pessoas: number;
    readonly campos: readonly {
      readonly campo: string;
      readonly rotulo: string;
      readonly preenchidos: number;
      readonly total: number;
    }[];
    readonly percentual: IndicadorApi;
    readonly vazios: number;
  };
  readonly movimentacao: {
    readonly turnoverAnual: IndicadorApi;
    readonly porDepartamento: {
      readonly itens: readonly TurnoverDoDepartamentoApi[];
      readonly agrupados:
        (TurnoverDoDepartamentoApi & { readonly grupos: number }) | null;
      readonly semDepartamento: TurnoverDoDepartamentoApi | null;
    };
    readonly saidasPorTempoDeCasa: readonly FaixaContadaApi[];
    readonly saidasAntesDe90Dias: IndicadorApi;
    readonly retencao: readonly {
      readonly trimestre: number;
      readonly admitidos: number;
      readonly ficaram: number;
      readonly taxa: IndicadorApi;
    }[];
    readonly retencao90: IndicadorApi;
    readonly transferencias: number;
    readonly mudancasDeCargo: number;
    readonly promocoes: number;
  };
  readonly remuneracao: {
    readonly comSalario: number;
    readonly semSalario: number;
    readonly mediana: IndicadorApi;
    readonly faixas: DistribuicaoApi;
    readonly beneficios: readonly {
      readonly nome: string;
      readonly categoria: string;
      readonly pessoas: number | null;
    }[];
    readonly promocoes: number;
    readonly porNivel: readonly SalarioDoNivelApi[];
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
    readonly saidasProgramadas:
      readonly { readonly mes: string; readonly pessoas: number }[] | null;
  };
  readonly ausencias: {
    readonly diasPerdidos: number;
    readonly diasPossiveis: number;
    readonly absenteismo: IndicadorApi;
    readonly porTipo: readonly {
      readonly tipo: string;
      readonly dias: number;
    }[];
    readonly porMes: readonly number[];
    readonly absenteismoDoUltimoMes: IndicadorApi;
    readonly absenteismoPorMes: readonly IndicadorApi[];
    readonly mesDePico: number | null;
  };
  readonly pesquisas: {
    readonly clima: ResumoDaPesquisaApi;
    readonly enps: ResumoDaPesquisaApi;
    readonly nr1: ResumoDaPesquisaApi;
    readonly saudeFinanceira: ResumoDaPesquisaApi;
    readonly aFazer: number;
  };
}

/** T266 — uma parte do custo do mês; "juntas" = partes de poucas pessoas. */
export interface ParteDoCustoApi {
  readonly id: "salarios" | "beneficios" | "encargos" | "juntas";
  readonly rotulo: string;
  readonly valor: number;
  readonly percentual: number;
}

/** T266 — o custo de um mês com folha fechada (`mes`: 0 = janeiro). */
export interface MesDoCustoApi {
  readonly mes: number;
  readonly pessoas: number;
  readonly total: IndicadorApi;
  readonly porPessoa: IndicadorApi;
  readonly partes: readonly ParteDoCustoApi[];
  readonly horasExtras: IndicadorApi;
  /** Alguém com direito a FGTS está sem o valor na folha. */
  readonly semFgts: boolean;
  /** Fechada antes de a parte da empresa nos benefícios ser gravada. */
  readonly semBeneficiosDaEmpresa: boolean;
}

export interface CustoDoDepartamentoApi {
  readonly rotulo: string;
  readonly pessoas: number;
  readonly valor: number;
  readonly porPessoa: number;
  readonly percentual: number;
}

/** T266 — só os meses fechados, em ordem; departamentos do último deles. */
export interface CustoDaFolhaApi {
  readonly meses: readonly MesDoCustoApi[];
  readonly porDepartamento: {
    readonly itens: readonly CustoDoDepartamentoApi[];
    readonly agrupados:
      (CustoDoDepartamentoApi & { readonly grupos: number }) | null;
  } | null;
}

export interface IndicadoresDoDashboardApi {
  readonly ano: number;
  readonly periodo: {
    readonly ano: number;
    readonly inicio: string;
    readonly fim: string;
    readonly meses: number;
    readonly ateHoje: boolean;
  };
  readonly lidoEm: string;
  readonly indicadores: IndicadoresDoAnoApi;
  readonly complementos: ComplementosDoDashboardApi;
  readonly custo: CustoDaFolhaApi;
}

/** T264 — o que pode faltar no cadastro para as contas do time. */
export type DadoQueFaltaApi = "nascimento" | "sexo" | "escolaridade";

export interface PessoaComDadoEmBrancoApi {
  readonly colaboradorId: string;
  readonly nome: string;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly faltam: readonly DadoQueFaltaApi[];
}

export async function obterQuemFalta(
  ano: number,
  signal?: AbortSignal,
): Promise<readonly PessoaComDadoEmBrancoApi[]> {
  const r = await ler<{
    readonly pessoas: readonly PessoaComDadoEmBrancoApi[];
  }>("quem-falta", ano, signal);
  return r.pessoas;
}

export function obterIndicadoresDoDashboard(
  ano: number,
  signal?: AbortSignal,
): Promise<IndicadoresDoDashboardApi> {
  return ler<IndicadoresDoDashboardApi>("indicadores", ano, signal);
}

async function ler<T>(
  recurso: "indicadores" | "quem-falta",
  ano: number,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(
    `/v1/dashboard/${recurso}?ano=${encodeURIComponent(String(ano))}`,
    {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
      ...(signal ? { signal } : {}),
    },
  );
  if (!res.ok) {
    if (res.status === 401) clearCsrfToken();
    const erro: unknown = await res.json().catch(() => ({}));
    throw new ApiError(res.status, "Erro na requisição.", erro);
  }
  return (await res.json()) as T;
}
