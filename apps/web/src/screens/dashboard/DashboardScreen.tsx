/**
 * T205 — Dashboard inicial: a visão do ano, só com dados reais (D-1 a D-12).
 * T207 — Dashboard funcional: cinco abas com rota, o mesmo ano para todas
 * (V-3, V-4), e a Visão Geral reorganizada em resumo, indicadores, pessoas
 * hoje, tipo de vínculo e movimentação mensal (V-1).
 *
 * ## Só dado real
 *
 * Toda leitura vem de contratos existentes:
 * - `GET /v1/colaboradores` → `contadores` (pessoas hoje, por situação e por
 *   tipo de vínculo, da empresa inteira);
 * - `GET /v1/movimentacoes?tipo=&status=efetivada` → as quatro movimentações
 *   efetivadas no ano, agrupadas por mês da vigência, com o teto da T205.
 *
 * Turnover, absenteísmo e custo por pessoa não têm fonte no Evolli: aparecem
 * como cards honestos (V-2) — "—", um selo de estado em texto e a explicação
 * do que falta — sem porcentagem, tendência nem ação. Remuneração e Clima e
 * saúde são abas reais, com rota, mas sem número: dizem por que não há dado.
 *
 * ## O que não mudou desde a T205
 *
 * Geração por leitura (resposta atrasada descartada), paginação abandonada ao
 * trocar de ano ou desmontar, nenhum número parcial acima do teto, um nó de
 * status para carga e conclusão, alerta só para falha, nova tentativa por
 * bloco com o foco no título dele, e nenhuma consulta sem empresa ativa (D-6).
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button } from "../../components";
import {
  listarColaboradores,
  type ContadoresColaboradoresApi,
  type TipoVinculo,
} from "../../api/colaboradoresClient";
import {
  listarMovimentacoes,
  type TipoMovimentacao,
} from "../../api/movimentacaoClient";
import { formatarInstante } from "../../format/data";
import {
  ABAS_DO_DASHBOARD,
  ANO_MINIMO_DO_DASHBOARD,
  ESTADO_INICIAL_DA_LISTAGEM,
  FILTROS_VAZIOS,
  anoCorrente,
  rotaDaListagem,
  type AbaDoDashboard,
  type EstadoDaListagem,
} from "../../app/rotasDoShell";
import {
  ROTULO_DA_MOVIMENTACAO,
  TETO_DE_PAGINAS_POR_SERIE,
  TAMANHO_PAGINA_MOVIMENTACOES,
  TIPOS_DE_MOVIMENTACAO,
  anosDoFiltro,
  lerPrimeiroAnoComDados,
  lerSerieMensal,
  nomeDoMes,
  periodoDoAno,
  plural,
  type PeriodoDoDashboard,
  type SerieMensal,
  lerTimeDeHoje,
  type TimeDeHoje,
} from "./dashboardDados";
import {
  BlocoSemDado,
  EstadoIndisponivel,
  InfoComoCalculamos,
  type BlocoComVista,
  type VistaDoBloco,
} from "./componentesDoDashboard";
import { QuadroDeColaboradores } from "./QuadroDeColaboradores";
import {
  baixarArquivo,
  imprimirSomente,
  limparImpressao,
  montarCsv,
  nomeDoArquivo,
  type CelulaDoCsv,
} from "./exportacao";
import { CartaoPrincipal } from "./CartaoPrincipal";
import { SeletorDePeriodo } from "./SeletorDePeriodo";
import {
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "../../api/exportacoesClient";
import { MenuDeAcoes, type AcaoDoMenu } from "./MenuDeAcoes";
import { ProvedorDeQuemFalta } from "./QuemFalta";
import { IconeBaixarArquivo, IconeTentarDeNovo } from "../../ui/icones";
import { DistribuicaoDoTimeBloco, TempoDeCasaBloco } from "./BlocosDoTime";
import {
  CustoDePessoas,
  CustoPorDepartamento,
  HorasExtrasDoAno,
  kpisDoCusto,
  ParaOndeVai,
} from "./CustoDePessoas";
import { GraficoMensal } from "./GraficoMensal";
import { RelatorioDoAno } from "./RelatorioDoAno";
import {
  obterIndicadoresDoDashboard,
  type ComplementosDoDashboardApi,
  type CustoDaFolhaApi,
  type IndicadoresDoAnoApi,
  type IndicadoresDoDashboardApi,
} from "../../api/indicadoresDoDashboardClient";
import {
  AbsenteismoDoAno,
  BeneficiosDoAno,
  DistribuicaoPorDimensao,
  EnpsBloco,
  FeriasDoAno,
  Grade,
  IdadeEGenero,
  MulheresPorNivel,
  OndeTrabalham,
  PessoasPorGestor,
  PromocoesDoAno,
  QualidadeDoCadastro,
  QuemEOTime,
  QuemEntrouEFicou,
  TempoDeCasaDoAno,
  type MenuDoBloco,
  TurnoverMesAMes,
  absenteismoComVariacao,
  kpisDeClima,
  kpisDeMovimentacao,
  kpisDePessoas,
  kpiDoSalarioMediano,
  porcento,
} from "./IndicadoresDoAno";
import {
  ClimaPorTema,
  EnpsPorDepartamento,
  Escolaridade,
  FaixasPorNivel,
  FunilDeRecrutamento,
  Geracoes,
  MulheresEHomensPorNivel,
  PesquisaDaFamilia,
  QuandoAsPessoasSaem,
  ResumoDaAba,
  TempoAteContratarPorArea,
  TurnoverPorDepartamento,
  fraseDeClima,
  fraseDeMovimentacao,
  fraseDePessoas,
  fraseDeRemuneracao,
} from "./BlocosDasAbas";
import "./DashboardScreen.css";
import { Esqueleto } from "../../ui/movimento";

export const DASHBOARD_TITULO_ID = "dashboard-titulo";

/** Limite de uma série, em vínculos (o teto da T205). */
export const LIMITE_DA_SERIE =
  TETO_DE_PAGINAS_POR_SERIE * TAMANHO_PAGINA_MOVIMENTACOES;
/**
 * O limite escrito para quem lê. Texto fixo (a formatação de números fica no
 * módulo central); o teste prende os dois juntos.
 */
export const LIMITE_DA_SERIE_TEXTO = "2.000";

/** T266 — sem a leitura (ou sem folha fechada no ano). */
const SEM_CUSTO: CustoDaFolhaApi = { meses: [], porDepartamento: null };

const TIPOS: readonly TipoVinculo[] = [
  "clt",
  "estagio",
  "aprendiz",
  "pj",
  "temporario",
  "outro_controlado",
];

const ROTULO_TIPO: Record<TipoVinculo, string> = {
  clt: "CLT",
  estagio: "Estágio",
  aprendiz: "Aprendiz",
  pj: "PJ",
  temporario: "Temporário",
  outro_controlado: "Outro controlado",
  part_time: "Part-time",
  freelancer: "Freelancer",
  trainee: "Trainee",
};

/** T207 — o nome de cada aba, na ordem da rota. */
export const ROTULO_DA_ABA: Readonly<Record<AbaDoDashboard, string>> = {
  "visao-geral": "Visão Geral",
  pessoas: "Pessoas",
  movimentacao: "Movimentação",
  remuneracao: "Remuneração",
  "clima-e-saude": "Clima e saúde",
};

/** T207 — abas que leem dados; as outras dizem por que não há. */
/**
 * T247 (AJ-22) — todas as abas leem: Remuneração e Clima e saúde passaram a
 * ter números (cadastro, Benefícios, Pesquisas, férias e ausências).
 */
function abaLeDados(aba: AbaDoDashboard): boolean {
  return (
    aba === "visao-geral" ||
    aba === "pessoas" ||
    aba === "movimentacao" ||
    aba === "remuneracao" ||
    aba === "clima-e-saude"
  );
}

/** Uma parte da leitura: carregando, com dados, ou com falha. */
type Parte<T> =
  | { readonly tipo: "carregando" }
  | { readonly tipo: "dados"; readonly dados: T }
  | {
      readonly tipo: "erro";
      readonly falhas: number;
      readonly relendo: boolean;
    };

interface Series {
  readonly periodo: PeriodoDoDashboard;
  readonly porTipo: Readonly<Record<TipoMovimentacao, SerieMensal>>;
}

function proximaFalha<T>(anterior: Parte<T>): Parte<T> {
  return {
    tipo: "erro",
    falhas: anterior.tipo === "erro" ? anterior.falhas + 1 : 1,
    relendo: false,
  };
}

function emNovaLeitura<T>(anterior: Parte<T>): Parte<T> {
  return anterior.tipo === "erro" ? { ...anterior, relendo: true } : anterior;
}

export interface DashboardScreenProps {
  /** O ano consultado (já validado pelo shell, a partir da URL). */
  readonly ano: number;
  /** T207 — a aba aberta (já validada pelo shell, a partir da URL). */
  readonly aba?: AbaDoDashboard;
  /** A empresa ativa da sessão; `null` = sem empresa (nada é consultado). */
  readonly empresaAtiva: { readonly nome: string } | null;
  /** Outro ano: o shell troca a URL (uma entrada nova no histórico). */
  readonly onTrocarAno: (ano: number) => void;
  /** T207 — outra aba: o shell troca a URL (uma entrada nova). */
  readonly onTrocarAba?: (aba: AbaDoDashboard) => void;
  /** Um indicador clicado: a listagem de Colaboradores com este estado. */
  readonly onAbrirListagem: (estado: EstadoDaListagem) => void;
  /**
   * T207 — gráfico ou tabela em cada bloco que tem as duas vistas. Guardado
   * por quem monta o shell, em memória e por conta (ver `AutenticacaoApp`):
   * vale só nesta aba do navegador e não passa para outra conta. Ausente, a
   * tela guarda sozinha, enquanto estiver montada.
   */
  readonly vistas?:
    Readonly<Partial<Record<BlocoComVista, VistaDoBloco>>> | undefined;
  readonly onTrocarVista?:
    ((bloco: BlocoComVista, vista: VistaDoBloco) => void) | undefined;
  /**
   * T223 — "Relatório do ano em PDF" no menu Exportar: só para RH, DP e o
   * master técnico (o servidor confere de novo; os demais recebem 403).
   */
  readonly podeGerarRelatorioAnual?: boolean;
}

export function DashboardScreen({
  ano,
  aba = "visao-geral",
  empresaAtiva,
  onTrocarAno,
  onTrocarAba,
  onAbrirListagem,
  vistas,
  onTrocarVista,
  podeGerarRelatorioAnual = false,
}: DashboardScreenProps) {
  /** T223 — a janela do relatório do ano. */
  const [relatorioAberto, setRelatorioAberto] = useState(false);
  const prefixo = useId();
  const ids = {
    pessoas: `${prefixo}-pessoas`,
    serie: `${prefixo}-serie`,
    tipos: `${prefixo}-tipos`,
    seletorAno: `${prefixo}-ano`,
    hoje: `${prefixo}-hoje`,
    indicadores: `${prefixo}-indicadores`,
    distribuicao: `${prefixo}-distribuicao`,
    tempoDeCasa: `${prefixo}-tempo-de-casa`,
  };
  const idDaAba = (a: AbaDoDashboard) => `${prefixo}-aba-${a}`;
  const idDoPainel = (a: AbaDoDashboard) => `${prefixo}-painel-${a}`;
  const temEmpresa = empresaAtiva !== null;
  const lerDados = temEmpresa && abaLeDados(aba);

  const [contadores, setContadores] = useState<
    Parte<ContadoresColaboradoresApi>
  >({ tipo: "carregando" });
  const [series, setSeries] = useState<Parte<Series>>({ tipo: "carregando" });
  /** T207 — as pessoas ativas de hoje (distribuição e tempo de casa). */
  const [time, setTime] = useState<Parte<TimeDeHoje>>({ tipo: "carregando" });
  /** T247 (AJ-22) — os indicadores do ano (os números do relatório). */
  const [indicadores, setIndicadores] = useState<
    Parte<IndicadoresDoDashboardApi>
  >({ tipo: "carregando" });
  const podeLerIndicadores = podeGerarRelatorioAnual;
  /**
   * O ano a que a última série lida (ou a última falha) se refere. Ao trocar
   * de ano, o que estava na tela é de outro ano e não pode ser desenhado com
   * o rótulo do ano novo, nem por um único desenho.
   */
  const [anoDaSerie, setAnoDaSerie] = useState<number | null>(null);
  const [lendo, setLendo] = useState(lerDados);
  /** O anúncio da última leitura concluída (um `span` novo por leitura). */
  const [aviso, setAviso] = useState<{
    readonly texto: string;
    readonly n: number;
  } | null>(null);
  const [lidoEm, setLidoEm] = useState<string | null>(null);
  const [vistasLocais, setVistasLocais] = useState<
    Partial<Record<BlocoComVista, VistaDoBloco>>
  >({});
  const vistaDe = (bloco: BlocoComVista): VistaDoBloco =>
    (vistas ?? vistasLocais)[bloco] ?? "grafico";
  const trocarVista = (bloco: BlocoComVista) => (vista: VistaDoBloco) => {
    if (onTrocarVista) onTrocarVista(bloco, vista);
    else setVistasLocais((atuais) => ({ ...atuais, [bloco]: vista }));
  };

  /**
   * T214 — o primeiro ano com cadastro (admissão efetivada mais antiga):
   * `undefined` antes de ler, "lendo", `null` sem cadastro, "falha" se a
   * leitura falhou.
   */
  const [primeiroAno, setPrimeiroAno] = useState<
    number | null | "lendo" | "falha" | undefined
  >(undefined);
  /** Só a leitura mais recente do primeiro ano vale (outra empresa, outra tela). */
  const leituraDoPrimeiroAnoRef = useRef(0);
  // Outra empresa: o primeiro ano lido não vale mais.
  const nomeDaEmpresa = empresaAtiva?.nome ?? null;
  useEffect(() => {
    leituraDoPrimeiroAnoRef.current += 1;
    setPrimeiroAno(undefined);
  }, [nomeDaEmpresa]);
  /**
   * Lido só quando o filtro é aberto (uma vez por empresa): nenhuma consulta
   * a mais para quem não usa o filtro, nem nas abas sem dado.
   */
  function garantirPrimeiroAno() {
    if (primeiroAno !== undefined && primeiroAno !== "falha") return;
    setPrimeiroAno("lendo");
    const leitura = ++leituraDoPrimeiroAnoRef.current;
    const vale = () =>
      vivaRef.current && leitura === leituraDoPrimeiroAnoRef.current;
    lerPrimeiroAnoComDados(listarMovimentacoes).then(
      (lido) => {
        if (vale()) setPrimeiroAno(lido);
      },
      () => {
        if (vale()) setPrimeiroAno("falha");
      },
    );
  }

  const vivaRef = useRef(true);
  useEffect(() => {
    vivaRef.current = true;
    return () => {
      vivaRef.current = false;
    };
  }, []);
  /** Há uma leitura das pessoas ativas valendo agora. */
  const timeEmLeituraRef = useRef(false);
  /** Só a leitura mais recente de cada parte vale. */
  const geracaoRef = useRef({
    leitura: 0,
    contadores: 0,
    series: 0,
    time: 0,
    indicadores: 0,
  });
  const contadorDeAvisosRef = useRef(0);
  /** `id` do elemento que recebe o foco depois do próximo desenho. */
  const focoRef = useRef<string | null>(null);
  /** A aba exibida agora (lida depois de cada espera). */
  const abaRef = useRef(aba);
  abaRef.current = aba;
  /**
   * Pede o foco para depois do próximo desenho — só se a pessoa continua na
   * aba em que pediu a nova tentativa. Trocou de aba no meio: nada de foco.
   */
  function pedirFoco(id: string, abaDoPedido: AbaDoDashboard) {
    if (abaRef.current === abaDoPedido) focoRef.current = id;
  }

  const lerContadores = useCallback(async (): Promise<boolean> => {
    const geracao = ++geracaoRef.current.contadores;
    try {
      const resposta = await listarColaboradores({ tamanhoPagina: 1 });
      if (!vivaRef.current || geracao !== geracaoRef.current.contadores) {
        return false;
      }
      setContadores({ tipo: "dados", dados: resposta.contadores });
      return true;
    } catch {
      if (!vivaRef.current || geracao !== geracaoRef.current.contadores) {
        return false;
      }
      setContadores(proximaFalha);
      return false;
    }
  }, []);

  const lerSeries = useCallback(
    async (anoLido: number): Promise<Series | null> => {
      const geracao = ++geracaoRef.current.series;
      const periodo = periodoDoAno(anoLido);
      // Outro ano, outra leitura ou a tela desmontada: as páginas restantes
      // não são pedidas.
      const vale = () =>
        vivaRef.current && geracao === geracaoRef.current.series;
      try {
        const lidas = await Promise.all(
          TIPOS_DE_MOVIMENTACAO.map((tipo) =>
            lerSerieMensal(tipo, periodo, listarMovimentacoes, vale),
          ),
        );
        if (!vivaRef.current || geracao !== geracaoRef.current.series) {
          return null;
        }
        const porTipo = Object.fromEntries(
          TIPOS_DE_MOVIMENTACAO.map((tipo, i) => [tipo, lidas[i]!]),
        ) as Record<TipoMovimentacao, SerieMensal>;
        const dados = { periodo, porTipo };
        setSeries({ tipo: "dados", dados });
        setAnoDaSerie(anoLido);
        return dados;
      } catch {
        if (!vivaRef.current || geracao !== geracaoRef.current.series) {
          return null;
        }
        setSeries(proximaFalha);
        setAnoDaSerie(anoLido);
        return null;
      }
    },
    [],
  );

  /**
   * T207 — as pessoas ativas de hoje, de 100 em 100, com o teto da T205.
   * Outra leitura ou a tela desmontada: as páginas restantes não são pedidas.
   */
  const lerTime = useCallback(async (): Promise<boolean> => {
    const geracao = ++geracaoRef.current.time;
    const vale = () => vivaRef.current && geracao === geracaoRef.current.time;
    timeEmLeituraRef.current = true;
    try {
      const lido = await lerTimeDeHoje(
        (query) => listarColaboradores(query),
        vale,
      );
      if (!vale()) return false;
      timeEmLeituraRef.current = false;
      setTime({ tipo: "dados", dados: lido });
      return true;
    } catch {
      if (!vale()) return false;
      timeEmLeituraRef.current = false;
      setTime(proximaFalha);
      return false;
    }
  }, []);

  /** T247 (AJ-22) — os indicadores do ano; outra leitura invalida esta. */
  const lerIndicadores = useCallback(
    async (anoLido: number): Promise<boolean> => {
      const geracao = ++geracaoRef.current.indicadores;
      const vale = () =>
        vivaRef.current && geracao === geracaoRef.current.indicadores;
      try {
        const lido = await obterIndicadoresDoDashboard(anoLido);
        if (!vale()) return false;
        setIndicadores({ tipo: "dados", dados: lido });
        return true;
      } catch {
        if (!vale()) return false;
        setIndicadores(proximaFalha);
        return false;
      }
    },
    [],
  );

  /** Conclui uma leitura: hora da leitura e um anúncio. */
  const concluir = useCallback((texto: string) => {
    const instante = formatarInstante(new Date().toISOString());
    setLidoEm(instante);
    contadorDeAvisosRef.current += 1;
    setAviso({
      texto: texto.replace("{instante}", instante),
      n: contadorDeAvisosRef.current,
    });
  }, []);

  /** Um anúncio no status, sem mexer na hora da leitura (exportações). */
  const anunciar = useCallback((texto: string) => {
    contadorDeAvisosRef.current += 1;
    setAviso({ texto, n: contadorDeAvisosRef.current });
  }, []);

  /** Leitura completa: na entrada, ao trocar de ano e em "Atualizar". */
  const lerTudo = useCallback(
    async (anoLido: number) => {
      const geracao = ++geracaoRef.current.leitura;
      setLendo(true);
      setAviso(null);
      // "Atualizar" mantém na tela o que já estava lido (do mesmo ano) até
      // a leitura nova chegar; outro ano começa do zero.
      setContadores((c) => (c.tipo === "dados" ? c : { tipo: "carregando" }));
      setSeries((s) =>
        s.tipo === "dados" && s.dados.periodo.ano === anoLido
          ? s
          : { tipo: "carregando" },
      );
      // As pessoas ativas só são lidas onde são usadas: na Visão Geral.
      const comTime = abaRef.current === "visao-geral";
      if (comTime) {
        setTime((p) => (p.tipo === "dados" ? p : { tipo: "carregando" }));
      }
      setIndicadores((p) =>
        p.tipo === "dados" && p.dados.ano === anoLido
          ? p
          : { tipo: "carregando" },
      );
      const [okContadores, dadosSeries, okTime, okIndicadores] =
        await Promise.all([
          lerContadores(),
          lerSeries(anoLido),
          comTime ? lerTime() : Promise.resolve(false),
          podeLerIndicadores ? lerIndicadores(anoLido) : Promise.resolve(false),
        ]);
      if (!vivaRef.current || geracao !== geracaoRef.current.leitura) return;
      setLendo(false);
      if (okContadores || dadosSeries || okTime || okIndicadores) {
        concluir(
          `Dashboard de ${anoLido} lido em {instante}.${
            dadosSeries && excedeu(dadosSeries)
              ? " Alguma movimentação do ano passa do limite desta visão."
              : ""
          }`,
        );
      }
    },
    [
      lerContadores,
      lerSeries,
      lerTime,
      lerIndicadores,
      podeLerIndicadores,
      concluir,
    ],
  );

  // Leitura na entrada, a cada ano e ao chegar numa aba que lê dados; sem
  // empresa ativa, ou numa aba sem dados, nenhuma.
  useEffect(() => {
    if (!lerDados) {
      // Uma leitura em andamento deixa de valer: a aba nova não a exibe.
      geracaoRef.current.leitura += 1;
      geracaoRef.current.series += 1;
      geracaoRef.current.contadores += 1;
      geracaoRef.current.time += 1;
      geracaoRef.current.indicadores += 1;
      timeEmLeituraRef.current = false;
      // Uma nova tentativa do time abandonada aqui não deixa "Tentar de novo"
      // travado na volta à Visão Geral.
      setTime((p) =>
        p.tipo === "erro" && p.relendo ? { ...p, relendo: false } : p,
      );
      setLendo(false);
      return;
    }
    void lerTudo(ano);
  }, [lerDados, ano, lerTudo]);

  // As pessoas ativas de hoje: só na Visão Geral. Chegar a ela sem o time lido
  // (vindo de outra aba) lê uma vez; sair no meio da leitura a invalida, e a
  // volta lê de novo — nada de outra aba é desenhado depois.
  const leTime = lerDados && aba === "visao-geral";
  const timeRef = useRef(time);
  timeRef.current = time;
  useEffect(() => {
    if (!leTime) {
      if (timeEmLeituraRef.current) {
        geracaoRef.current.time += 1;
        timeEmLeituraRef.current = false;
        // Uma nova tentativa abandonada não deixa "Tentar de novo" travado.
        setTime((p) =>
          p.tipo === "erro" && p.relendo ? { ...p, relendo: false } : p,
        );
      }
      return;
    }
    if (timeEmLeituraRef.current || timeRef.current.tipo !== "carregando") {
      return;
    }
    void lerTime();
  }, [leTime, lerTime]);

  async function novaTentativaDosContadores() {
    const abaDoPedido = abaRef.current;
    if (contadores.tipo !== "erro" || contadores.relendo) return;
    setContadores(emNovaLeitura);
    if (await lerContadores()) {
      pedirFoco(ids.pessoas, abaDoPedido);
      concluir(`Totais de pessoas lidos em {instante}.`);
    }
  }

  async function novaTentativaDaSerie() {
    const abaDoPedido = abaRef.current;
    if (series.tipo !== "erro" || series.relendo) return;
    setSeries(emNovaLeitura);
    if ((await lerSeries(ano)) !== null) {
      pedirFoco(ids.serie, abaDoPedido);
      concluir(`Movimentações de ${ano} lidas em {instante}.`);
    }
  }

  async function novaTentativaDoTime() {
    const abaDoPedido = abaRef.current;
    if (time.tipo !== "erro" || time.relendo) return;
    setTime(emNovaLeitura);
    if (await lerTime()) {
      pedirFoco(ids.distribuicao, abaDoPedido);
      concluir(`Distribuição e tempo de casa lidos em {instante}.`);
    }
  }

  async function novaTentativaDosIndicadores() {
    if (indicadores.tipo !== "erro" || indicadores.relendo) return;
    setIndicadores(emNovaLeitura);
    if (await lerIndicadores(ano)) {
      concluir(`Indicadores de ${ano} lidos em {instante}.`);
    }
  }

  function atualizar() {
    if (lendo) return;
    void lerTudo(ano);
  }

  // Foco depois do desenho; e, ao abrir a tela sem foco em lugar nenhum (a
  // entrada pelo login, o "voltar" do navegador), o título.
  const tituloRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    const ativo = document.activeElement;
    if (ativo === null || ativo === document.body) tituloRef.current?.focus();
  }, []);
  useEffect(() => {
    const id = focoRef.current;
    if (id === null) return;
    // O pedido vale uma vez: com o alvo ausente (outra aba), é descartado.
    focoRef.current = null;
    document.getElementById(id)?.focus();
  });
  // Trocar de aba descarta um pedido de foco ainda não atendido.
  useEffect(() => {
    focoRef.current = null;
  }, [aba]);
  // A preparação de uma impressão não depende só do `afterprint` (que nem todo
  // navegador dispara): trocar de aba ou sair da tela também a desfaz.
  useEffect(() => () => limparImpressao(), [aba]);

  // ---- Abas: setas, Home e End movem o foco; Enter e Espaço ativam --------
  function aoTeclarNaAba(evento: KeyboardEvent<HTMLButtonElement>) {
    const atual = ABAS_DO_DASHBOARD.indexOf(
      (evento.currentTarget.dataset.aba ?? aba) as AbaDoDashboard,
    );
    const total = ABAS_DO_DASHBOARD.length;
    let alvo: number | null = null;
    if (evento.key === "ArrowRight") alvo = (atual + 1) % total;
    if (evento.key === "ArrowLeft") alvo = (atual - 1 + total) % total;
    if (evento.key === "Home") alvo = 0;
    if (evento.key === "End") alvo = total - 1;
    if (alvo === null) return;
    evento.preventDefault();
    document.getElementById(idDaAba(ABAS_DO_DASHBOARD[alvo]!))?.focus();
  }

  const corrente = anoCorrente();
  const titulo = (
    <h1
      id={DASHBOARD_TITULO_ID}
      ref={tituloRef}
      tabIndex={-1}
      className="dashboard__titulo"
    >
      Dashboard
    </h1>
  );

  if (!temEmpresa) {
    return (
      <section className="dashboard" aria-labelledby={DASHBOARD_TITULO_ID}>
        <header className="dashboard__cabecalho">{titulo}</header>
        <div className="dashboard__orientacao">
          <p>Escolha uma empresa ativa no menu para ver o Dashboard.</p>
          <p className="dashboard__nota">
            Sem empresa ativa, os números de empresas diferentes ficariam
            misturados; por isso nada é consultado.
          </p>
        </div>
      </section>
    );
  }

  const linkDaListagem = (estado: EstadoDaListagem) => ({
    href: rotaDaListagem(estado),
    onClick: (evento: React.MouseEvent<HTMLAnchorElement>) => {
      if (
        evento.button !== 0 ||
        evento.metaKey ||
        evento.ctrlKey ||
        evento.shiftKey ||
        evento.altKey
      ) {
        return;
      }
      evento.preventDefault();
      onAbrirListagem(estado);
    },
  });

  // T214 — só os anos com cadastro; lendo, o corrente (e o aberto); com
  // falha na leitura, a faixa completa (ninguém fica preso a um ano).
  const anos = anosDoFiltro({
    corrente,
    primeiro:
      primeiroAno === "falha"
        ? ANO_MINIMO_DO_DASHBOARD
        : primeiroAno === undefined || primeiroAno === "lendo"
          ? corrente
          : primeiroAno,
    aberto: ano,
  });
  const dadosContadores = contadores.tipo === "dados" ? contadores.dados : null;
  // Só a série (ou a falha) do ano exibido conta; a de outro ano é tratada
  // como "carregando" até a leitura deste ano terminar.
  const dadosSeries =
    series.tipo === "dados" && series.dados.periodo.ano === ano
      ? series.dados
      : null;
  const falhaDaSerie =
    series.tipo === "erro" && anoDaSerie === ano ? series : null;
  const periodo = dadosSeries?.periodo ?? periodoDoAno(ano);
  const quando = periodo.ateHoje ? `em ${ano}, até hoje` : `em ${ano}`;
  const completa = (tipo: TipoMovimentacao) => {
    const s = dadosSeries?.porTipo[tipo];
    return s?.tipo === "completa" ? s : null;
  };
  const admissoes = completa("admissao");
  const desligamentos = completa("desligamento");

  const textoDoStatus = lendo ? `Carregando o Dashboard de ${ano}…` : null;
  const dadosDoTime = time.tipo === "dados" ? time.dados : null;
  const falhaDoTime =
    time.tipo === "erro" ? (
      <div className="dashboard__falha">
        <p key={time.falhas} role="alert">
          Não foi possível carregar as pessoas ativas de hoje.
        </p>
        <Button
          type="button"
          variant="secondary"
          aria-disabled={time.relendo}
          onClick={() => void novaTentativaDoTime()}
        >
          Tentar de novo
          <span className="dashboard__so-leitor">
            {" "}
            as pessoas ativas de hoje
          </span>
        </Button>
      </div>
    ) : null;

  // T247 (AJ-22) — os indicadores do ano: só os do ano aberto valem.
  const dadosInd: IndicadoresDoAnoApi | null =
    indicadores.tipo === "dados" && indicadores.dados.ano === ano
      ? indicadores.dados.indicadores
      : null;
  const dadosComp: ComplementosDoDashboardApi | null =
    indicadores.tipo === "dados" && indicadores.dados.ano === ano
      ? indicadores.dados.complementos
      : null;
  // T266 — o custo pela folha fechada; sem leitura, como sem folha.
  const dadosCusto: CustoDaFolhaApi =
    indicadores.tipo === "dados" && indicadores.dados.ano === ano
      ? indicadores.dados.custo
      : SEM_CUSTO;
  const kpisDaFolha = kpisDoCusto(dadosCusto);
  const kpiDoResumo =
    dadosCusto.meses.length > 0
      ? kpisDaFolha.porPessoa
      : {
          ...kpisDaFolha.porPessoa,
          nota: "depois da primeira folha fechada",
        };
  const estadoDosIndicadores: ReactNode =
    indicadores.tipo === "erro" ? (
      <div className="dashboard__falha">
        <p key={indicadores.falhas} role="alert">
          Não foi possível carregar os indicadores de {ano}.
        </p>
        <Button
          type="button"
          variant="secondary"
          aria-disabled={indicadores.relendo}
          onClick={() => void novaTentativaDosIndicadores()}
        >
          Tentar de novo
          <span className="dashboard__so-leitor"> os indicadores</span>
        </Button>
      </div>
    ) : (
      <Esqueleto decorativo rotulo="Carregando…" linhas={3} compacto />
    );
  /** Com os indicadores, o conteúdo; sem permissão, o de antes. */
  const comIndicadores = (
    conteudo: (
      i: IndicadoresDoAnoApi,
      c: ComplementosDoDashboardApi,
    ) => ReactNode,
    semPermissao: ReactNode = null,
  ): ReactNode =>
    !podeLerIndicadores
      ? semPermissao
      : dadosInd && dadosComp
        ? conteudo(dadosInd, dadosComp)
        : estadoDosIndicadores;

  const falhaDosContadores =
    contadores.tipo === "erro" ? (
      <div className="dashboard__falha">
        <p key={contadores.falhas} role="alert">
          Não foi possível carregar os totais de pessoas.
        </p>
        <Button
          type="button"
          variant="secondary"
          aria-disabled={contadores.relendo}
          onClick={() => void novaTentativaDosContadores()}
        >
          Tentar de novo
          <span className="dashboard__so-leitor"> os totais de pessoas</span>
        </Button>
      </div>
    ) : null;

  const estadoDaSerie = (
    tipos: readonly TipoMovimentacao[],
    conteudo: (
      series: Readonly<Record<TipoMovimentacao, number[]>>,
    ) => ReactNode,
  ): ReactNode => {
    if (falhaDaSerie) {
      return (
        <div className="dashboard__falha">
          <p key={falhaDaSerie.falhas} role="alert">
            Não foi possível carregar as movimentações de {ano}.
          </p>
          <Button
            type="button"
            variant="secondary"
            aria-disabled={falhaDaSerie.relendo}
            onClick={() => void novaTentativaDaSerie()}
          >
            Tentar de novo
            <span className="dashboard__so-leitor"> as movimentações</span>
          </Button>
        </div>
      );
    }
    if (dadosSeries === null) {
      return <Esqueleto decorativo rotulo="Carregando…" linhas={3} compacto />;
    }
    const excedidas = tipos.filter(
      (t) => dadosSeries.porTipo[t].tipo === "excedida",
    );
    if (excedidas.length > 0) {
      return (
        <p className="dashboard__aviso">
          {juntarRotulos(excedidas)}: mais de {LIMITE_DA_SERIE_TEXTO} vínculos
          efetivados {quando}, o limite desta visão. Os números não são exibidos
          para não mostrar um total incompleto.
        </p>
      );
    }
    const porTipo = Object.fromEntries(
      tipos.map((t) => {
        const s = dadosSeries.porTipo[t];
        return [t, s.tipo === "completa" ? [...s.porMes] : []];
      }),
    ) as Record<TipoMovimentacao, number[]>;
    return conteudo(porTipo);
  };

  // ---- Visão Geral --------------------------------------------------------
  /** T264 — o menu de reticências de um card dos indicadores do ano. */
  const menuDoBloco = (bloco: BlocoComVista): MenuDoBloco => ({
    empresa: empresaAtiva.nome,
    quando,
    vista: vistaDe(bloco),
    onTrocarVista: trocarVista(bloco),
    onAnunciar: anunciar,
  });

  /** T264 — Pessoas hoje e tipo de vínculo, no topo do Resumo do time. */
  const quadrosDoResumo = (
    <>
      <section className="dashboard__resumo-quadro" aria-labelledby={ids.hoje}>
        <div className="dashboard__titulo-com-info dashboard__ancora-info">
          <h3 id={ids.hoje} className="dashboard__resumo-quadro-titulo">
            Pessoas hoje
          </h3>
          {dadosContadores ? (
            <InfoComoCalculamos assunto="pessoas hoje">
              <p>
                Situação de cada pessoa hoje, pelo vínculo principal: ativa, em
                admissão (vínculo previsto) ou desligada (vínculo encerrado).
                Inativas soma em admissão e desligadas; não é um terceiro grupo.
              </p>
            </InfoComoCalculamos>
          ) : null}
        </div>
        {dadosContadores ? (
          <>
            <ul className="dashboard__situacoes">
              <li>
                <a
                  className="dashboard__situacao"
                  {...linkDaListagem({
                    ...ESTADO_INICIAL_DA_LISTAGEM,
                    aba: "ativos",
                  })}
                >
                  <span className="dashboard__situacao-rotulo">Ativas</span>
                  <span className="dashboard__situacao-valor">
                    {String(dadosContadores.ativos)}
                  </span>
                </a>
              </li>
              <li>
                <a
                  className="dashboard__situacao"
                  {...linkDaListagem({
                    ...ESTADO_INICIAL_DA_LISTAGEM,
                    aba: "em-admissao",
                  })}
                >
                  <span className="dashboard__situacao-rotulo">
                    Em admissão
                  </span>
                  <span className="dashboard__situacao-valor">
                    {String(dadosContadores.emAdmissao)}
                  </span>
                </a>
              </li>
              <li>
                <a
                  className="dashboard__situacao"
                  {...linkDaListagem({
                    ...ESTADO_INICIAL_DA_LISTAGEM,
                    aba: "desligados",
                  })}
                >
                  <span className="dashboard__situacao-rotulo">Desligadas</span>
                  <span className="dashboard__situacao-valor">
                    {String(dadosContadores.desligados)}
                  </span>
                </a>
              </li>
              <li>
                <div className="dashboard__situacao dashboard__situacao--total">
                  <span className="dashboard__situacao-rotulo">
                    Inativas
                    <span className="dashboard__situacao-detalhe">
                      em admissão ou desligadas
                    </span>
                  </span>
                  <span className="dashboard__situacao-valor">
                    {String(dadosContadores.inativos)}
                  </span>
                </div>
              </li>
            </ul>
          </>
        ) : contadores.tipo === "erro" ? (
          <p className="dashboard__nota">Indisponível no momento.</p>
        ) : (
          <Esqueleto decorativo rotulo="Carregando…" linhas={3} compacto />
        )}
      </section>

      <section className="dashboard__resumo-quadro" aria-labelledby={ids.tipos}>
        <h3 id={ids.tipos} className="dashboard__resumo-quadro-titulo">
          Pessoas ativas por tipo de vínculo
        </h3>
        {dadosContadores ? (
          <DistribuicaoPorTipo
            contadores={dadosContadores}
            linkDaListagem={linkDaListagem}
          />
        ) : contadores.tipo === "erro" ? (
          <p className="dashboard__nota">Indisponível no momento.</p>
        ) : (
          <Esqueleto decorativo rotulo="Carregando…" linhas={3} compacto />
        )}
      </section>
    </>
  );

  const visaoGeral = (
    <>
      <CartaoPrincipal
        idTitulo={ids.pessoas}
        prefixo={prefixo}
        lidoEm={lidoEm}
        ativos={dadosContadores ? dadosContadores.ativos : null}
        emAdmissao={dadosContadores ? dadosContadores.emAdmissao : null}
        falhouAoLer={contadores.tipo === "erro"}
        entradas={admissoes}
        saidas={desligamentos}
        periodo={periodo}
        falha={falhaDosContadores}
        quadros={quadrosDoResumo}
        outros={
          dadosInd
            ? [
                {
                  rotulo: "Turnover no ano",
                  valor:
                    dadosInd.movimentacao.turnoverAnual.valor === null
                      ? null
                      : porcento(dadosInd.movimentacao.turnoverAnual.valor),
                  nota:
                    dadosInd.movimentacao.turnoverAnual.motivo ??
                    (dadosInd.quadro.saidas === 0
                      ? "nenhuma saída"
                      : plural(dadosInd.quadro.saidas, "saída", "saídas")),
                },
                absenteismoComVariacao(dadosInd),
                kpiDoResumo,
              ]
            : null
        }
      />

      <QuadroDeColaboradores
        idTitulo={ids.serie}
        empresa={empresaAtiva.nome}
        periodo={periodo}
        quando={quando}
        ativosHoje={dadosContadores ? dadosContadores.ativos : null}
        dados={
          admissoes && desligamentos
            ? { entradas: admissoes.porMes, saidas: desligamentos.porMes }
            : null
        }
        semDados={
          admissoes && desligamentos
            ? null
            : estadoDaSerie(["admissao", "desligamento"], () => null)
        }
        historico={
          dadosInd
            ? {
                ativosNoInicio: dadosInd.quadro.ativosNoInicio,
                ativosNoFim: dadosInd.quadro.porMes.map((m) => m.ativosNoFim),
                turnover: dadosInd.quadro.porMes.map((m) => m.turnover.valor),
                crescimento: dadosInd.quadro.crescimento.valor,
              }
            : null
        }
        vista={vistaDe("quadro")}
        onTrocarVista={trocarVista("quadro")}
        onAnunciar={anunciar}
      />

      <div className="dashboard__grade">
        {dadosInd ? (
          <DistribuicaoPorDimensao indicadores={dadosInd} />
        ) : (
          <DistribuicaoDoTimeBloco
            idTitulo={ids.distribuicao}
            time={dadosDoTime}
            falha={falhaDoTime}
            empresa={empresaAtiva.nome}
            vista={vistaDe("distribuicao")}
            onTrocarVista={trocarVista("distribuicao")}
            onAnunciar={anunciar}
          />
        )}
        {dadosInd ? (
          <EnpsBloco indicadores={dadosInd} />
        ) : (
          <BlocoSemDado
            titulo="eNPS"
            subtitulo="Quanto o time recomendaria a empresa como lugar para trabalhar."
            selo="Indisponível no Evolli"
          >
            O Evolli ainda não tem pesquisas internas. Sem uma pesquisa
            respondida pelo time, não há nota a mostrar.
          </BlocoSemDado>
        )}
        {dadosInd ? (
          <QuemEOTime
            indicadores={dadosInd}
            menu={menuDoBloco("quem-e-o-time")}
          />
        ) : (
          <BlocoSemDado
            titulo="Quem é o time"
            subtitulo="Retrato agregado de quem está ativo hoje."
            selo="Indisponível no Evolli"
          >
            Idade, gênero e escolaridade são dados pessoais restritos e não
            fazem parte da leitura do Dashboard. Um retrato agregado do time
            depende de uma regra de privacidade aprovada.
          </BlocoSemDado>
        )}
        {dadosInd ? (
          <TempoDeCasaDoAno
            indicadores={dadosInd}
            menu={menuDoBloco("tempo-de-casa")}
          />
        ) : (
          <TempoDeCasaBloco
            idTitulo={ids.tempoDeCasa}
            time={dadosDoTime}
            empresa={empresaAtiva.nome}
            vista={vistaDe("tempo-de-casa")}
            onTrocarVista={trocarVista("tempo-de-casa")}
            onAnunciar={anunciar}
            falha={
              falhaDoTime ? (
                <p className="dashboard__nota">
                  Depende da leitura das pessoas ativas de hoje, que não foi
                  carregada. A nova tentativa fica em Distribuição do time.
                </p>
              ) : null
            }
          />
        )}
      </div>

      {dadosInd ? (
        <>
          <CustoDePessoas
            largo
            comNumeros
            custo={dadosCusto}
            ano={ano}
            meses={periodo.meses}
            titulo="Custo de pessoas"
            subtitulo="Salários e benefícios pagos pela empresa a cada mês"
          />
          <PesquisaDaFamilia
            pesquisa={dadosInd.pesquisas.saudeFinanceira}
            titulo="Saúde financeira"
          />
        </>
      ) : null}
    </>
  );

  // ---- Pessoas ------------------------------------------------------------
  const porTipoDeVinculo = (
    <section className="dashboard__bloco" aria-labelledby={ids.pessoas}>
      <div className="dashboard__titulo-com-info dashboard__ancora-info">
        <h2 id={ids.pessoas} tabIndex={-1} className="dashboard__subtitulo">
          Pessoas ativas por tipo de vínculo
        </h2>
        {dadosContadores ? (
          <InfoComoCalculamos assunto="tipo de vínculo">
            <p>
              Pessoas ativas hoje, pelo tipo do vínculo principal ativo. A soma
              dos tipos é o total de pessoas ativas; o percentual é a parte de
              cada tipo nesse total.
            </p>
          </InfoComoCalculamos>
        ) : null}
      </div>
      {falhaDosContadores}
      {dadosContadores ? (
        <DistribuicaoPorTipo
          contadores={dadosContadores}
          linkDaListagem={linkDaListagem}
          comTabela
        />
      ) : contadores.tipo === "erro" ? null : (
        <Esqueleto decorativo rotulo="Carregando…" linhas={3} compacto />
      )}
    </section>
  );

  const pessoas = (
    <>
      {comIndicadores((i) => (
        <>
          <ResumoDaAba
            titulo="Resumo de pessoas"
            ano={ano}
            frase={fraseDePessoas(i)}
            kpis={kpisDePessoas(i)}
          />
          <Grade>
            <QuemEOTime
              indicadores={i}
              completo
              menu={menuDoBloco("quem-e-o-time")}
            />
            <IdadeEGenero indicadores={i} />
            <Geracoes indicadores={i} />
            <Escolaridade indicadores={i} />
            <MulheresPorNivel indicadores={i} />
            <PessoasPorGestor indicadores={i} />
            <OndeTrabalham indicadores={i} />
            <QualidadeDoCadastro indicadores={i} />
          </Grade>
        </>
      ))}
      {porTipoDeVinculo}
    </>
  );

  // ---- Movimentação -------------------------------------------------------
  const movimentacoesPorMes = (
    <section className="dashboard__bloco" aria-labelledby={ids.serie}>
      <div className="dashboard__titulo-com-info dashboard__ancora-info">
        <h2 id={ids.serie} tabIndex={-1} className="dashboard__subtitulo">
          Movimentações efetivadas por mês
        </h2>
        {dadosSeries ? <ComoCalculamosMovimentacao /> : null}
      </div>
      <p className="dashboard__explicacao">
        Admissões, desligamentos, transferências e mudanças de cargo efetivadas
        em cada mês do ano escolhido. São eventos do período, contados em
        vínculos.
      </p>
      {estadoDaSerie(TIPOS_DE_MOVIMENTACAO, (porTipo) => (
        <>
          <ul className="dashboard__totais">
            {TIPOS_DE_MOVIMENTACAO.map((t) => (
              <li key={t} className="dashboard__total">
                <span
                  className={`dashboard__marca dashboard__marca--${t}`}
                  aria-hidden="true"
                />
                <span className="dashboard__total-rotulo">
                  {ROTULO_DA_MOVIMENTACAO[t]}
                </span>
                <span className="dashboard__total-valor">
                  {String(porTipo[t].reduce((a, b) => a + b, 0))}
                </span>
              </li>
            ))}
          </ul>
          <SerieMensalVisual
            periodo={periodo}
            tipos={TIPOS_DE_MOVIMENTACAO}
            porTipo={porTipo}
            quando={quando}
          />
        </>
      ))}
    </section>
  );

  const movimentacao = (
    <>
      {comIndicadores((i, c) => (
        <>
          <ResumoDaAba
            titulo="Resumo de movimentação"
            ano={ano}
            frase={fraseDeMovimentacao(i, ano)}
            kpis={kpisDeMovimentacao(i, c)}
          />
          <TurnoverMesAMes indicadores={i} />
          <Grade>
            <TurnoverPorDepartamento indicadores={i} />
            <QuandoAsPessoasSaem indicadores={i} />
            <FunilDeRecrutamento complementos={c} />
            <QuemEntrouEFicou indicadores={i} />
            <TempoAteContratarPorArea complementos={c} />
          </Grade>
        </>
      ))}
      {movimentacoesPorMes}
    </>
  );

  // ---- Remuneração e Clima e saúde (T247, AJ-22) --------------------------
  const remuneracao = comIndicadores(
    (i) => (
      <>
        <ResumoDaAba
          titulo="Resumo de remuneração"
          ano={ano}
          frase={fraseDeRemuneracao(i, dadosCusto, ano)}
          kpis={[
            kpisDaFolha.custo,
            kpisDaFolha.porPessoa,
            kpiDoSalarioMediano(i),
            kpisDaFolha.horasExtras,
          ]}
        />
        <Grade larguras="2-1">
          <CustoDePessoas
            custo={dadosCusto}
            ano={ano}
            meses={periodo.meses}
            titulo="Custo de pessoas mês a mês"
            subtitulo="Salários e benefícios pagos pela empresa, mês a mês"
          />
          <ParaOndeVai custo={dadosCusto} ano={ano} />
        </Grade>
        <Grade>
          <FaixasPorNivel indicadores={i} />
          <MulheresEHomensPorNivel indicadores={i} />
          <CustoPorDepartamento custo={dadosCusto} ano={ano} />
          <BeneficiosDoAno indicadores={i} />
          <PromocoesDoAno indicadores={i} />
          <HorasExtrasDoAno
            custo={dadosCusto}
            ano={ano}
            meses={periodo.meses}
          />
        </Grade>
      </>
    ),
    <EstadoIndisponivel
      titulo="Remuneração"
      texto="Os indicadores de remuneração são lidos só pelo RH, pelo DP e pela administração do sistema."
    />,
  );
  const climaESaude = comIndicadores(
    (i, c) => (
      <>
        <ResumoDaAba
          titulo="Resumo de clima e saúde"
          ano={ano}
          frase={fraseDeClima(i)}
          kpis={kpisDeClima(i)}
        />
        <Grade>
          <ClimaPorTema complementos={c} />
          <EnpsPorDepartamento complementos={c} />
          <AbsenteismoDoAno indicadores={i} />
          <FeriasDoAno indicadores={i} />
          <PesquisaDaFamilia
            pesquisa={i.pesquisas.saudeFinanceira}
            titulo="Saúde financeira"
          />
          <PesquisaDaFamilia
            pesquisa={i.pesquisas.nr1}
            titulo="Riscos psicossociais (NR-1)"
          />
        </Grade>
      </>
    ),
    <EstadoIndisponivel
      titulo="Clima e saúde"
      texto="Os indicadores de clima e saúde são lidos só pelo RH, pelo DP e pela administração do sistema."
    />,
  );

  const paineis: Record<AbaDoDashboard, ReactNode> = {
    "visao-geral": visaoGeral,
    pessoas,
    movimentacao,
    remuneracao,
    "clima-e-saude": climaESaude,
  };

  // T214 — exportar: o CSV com os indicadores do período e a impressão só
  // da aba aberta (no destino, "Salvar como PDF").
  const saldoDoPeriodo =
    admissoes && desligamentos ? admissoes.total - desligamentos.total : null;
  const linhasDoCsv: (readonly CelulaDoCsv[])[] = [
    ["Colaboradores ativos (hoje)", dadosContadores?.ativos ?? null, "pessoas"],
    ["Em admissão (hoje)", dadosContadores?.emAdmissao ?? null, "pessoas"],
    [`Entradas ${quando}`, admissoes?.total ?? null, "vínculos efetivados"],
    [`Saídas ${quando}`, desligamentos?.total ?? null, "vínculos efetivados"],
    [`Saldo ${quando}`, saldoDoPeriodo, "entradas menos saídas"],
    [
      "Turnover no ano (%)",
      dadosInd?.movimentacao.turnoverAnual.valor ?? null,
      "saídas ÷ média de pessoas ativas",
    ],
    [
      "Absenteísmo no período (%)",
      dadosInd?.ausencias.absenteismo.valor ?? null,
      "dias úteis perdidos ÷ dias úteis possíveis",
    ],
    [
      "Custo por pessoa (R$)",
      dadosCusto.meses.at(-1)?.porPessoa.valor ?? null,
      kpiDoResumo.nota,
    ],
  ];
  const acoesDeExportar: AcaoDoMenu[] = [
    {
      id: "csv",
      rotulo: "Baixar CSV",
      descricao: `Indicadores de ${ano}, para planilha`,
      aoEscolher: () => {
        void (async () => {
          // T242 (R-227): registrado na trilha antes de o arquivo sair.
          try {
            await registrarExportacao("dashboard");
          } catch {
            anunciar(MENSAGEM_EXPORTACAO_NAO_REGISTRADA);
            return;
          }
          const nome = nomeDoArquivo(
            ["dashboard", empresaAtiva.nome, ano],
            "csv",
          );
          baixarArquivo(
            montarCsv(["Indicador", "Valor", "Observação"], linhasDoCsv),
            nome,
          );
          anunciar(`Arquivo ${nome} baixado.`);
        })();
      },
    },
    {
      id: "pdf",
      rotulo: "Imprimir ou salvar em PDF",
      descricao: "Só esta aba; no destino, escolha Salvar como PDF",
      aoEscolher: () => {
        void (async () => {
          try {
            await registrarExportacao("dashboard");
          } catch {
            anunciar(MENSAGEM_EXPORTACAO_NAO_REGISTRADA);
            return;
          }
          anunciar(
            `Impressão aberta com a aba ${ROTULO_DA_ABA[aba]}. No destino, escolha Salvar como PDF.`,
          );
          window.setTimeout(() => {
            const painel = document.getElementById(idDoPainel(aba));
            if (painel) imprimirSomente(painel);
          }, 0);
        })();
      },
    },
    ...(podeGerarRelatorioAnual
      ? [
          {
            id: "relatorio-anual",
            rotulo: "Relatório do ano em PDF",
            descricao: `Os 5 capítulos de ${ano}, em A4 deitado`,
            aoEscolher: () => setRelatorioAberto(true),
          },
        ]
      : []),
  ];

  return (
    <section className="dashboard" aria-labelledby={DASHBOARD_TITULO_ID}>
      <header className="dashboard__cabecalho">
        {/* T209 — sem a frase de contexto: a empresa já está no seletor e o
            módulo, na trilha da barra superior. */}
        {titulo}
      </header>

      {/* Um só nó de status do começo ao fim: a carga e o fim de cada leitura
          (um `span` novo por leitura, para o mesmo texto ser anunciado de
          novo numa nova leitura). */}
      <p role="status" className="dashboard__so-leitor">
        {textoDoStatus ??
          (aviso ? <span key={aviso.n}>{aviso.texto}</span> : null)}
      </p>

      <div className="dashboard__navegacao">
        <div
          role="tablist"
          aria-label="Seções do Dashboard"
          className="dashboard__abas"
        >
          {ABAS_DO_DASHBOARD.map((a) => {
            const selecionada = a === aba;
            return (
              <button
                key={a}
                type="button"
                role="tab"
                id={idDaAba(a)}
                data-aba={a}
                aria-selected={selecionada}
                aria-controls={idDoPainel(a)}
                tabIndex={selecionada ? 0 : -1}
                className={
                  selecionada
                    ? "evolli-aba dashboard__aba dashboard__aba--ativa"
                    : "evolli-aba dashboard__aba"
                }
                onClick={() => {
                  if (!selecionada) onTrocarAba?.(a);
                }}
                onKeyDown={aoTeclarNaAba}
              >
                {ROTULO_DA_ABA[a]}
              </button>
            );
          })}
        </div>

        <div className="dashboard__barra">
          <SeletorDePeriodo
            ano={ano}
            anos={anos}
            corrente={corrente}
            onTrocarAno={onTrocarAno}
            onAbrir={garantirPrimeiroAno}
            lendoAnos={primeiroAno === "lendo"}
          />
          {abaLeDados(aba) ? (
            <div className="dashboard__leitura">
              {aba !== "visao-geral" ? (
                <span className="dashboard__nota">
                  {lidoEm ? `Lido em ${lidoEm}` : "Ainda não lido"}
                </span>
              ) : null}
              <button
                type="button"
                className="dashboard__botao-icone"
                aria-label={lendo ? "Atualizando…" : "Atualizar"}
                title={lendo ? "Atualizando…" : "Atualizar"}
                aria-disabled={lendo}
                onClick={atualizar}
              >
                <IconeTentarDeNovo tamanho={18} />
              </button>
              <MenuDeAcoes
                assunto="Dashboard"
                nome="Exportar"
                icone={<IconeBaixarArquivo tamanho={20} />}
                classe="dashboard__exportar"
                acoes={acoesDeExportar}
              />
            </div>
          ) : null}
        </div>
      </div>

      {podeGerarRelatorioAnual ? (
        <RelatorioDoAno
          aberto={relatorioAberto}
          ano={ano}
          onFechar={() => setRelatorioAberto(false)}
          anunciar={anunciar}
        />
      ) : null}

      {ABAS_DO_DASHBOARD.map((a) => (
        <div
          key={a}
          role="tabpanel"
          id={idDoPainel(a)}
          aria-labelledby={idDaAba(a)}
          hidden={a !== aba}
          className="dashboard__painel"
        >
          {a === aba ? (
            <ProvedorDeQuemFalta ano={ano}>{paineis[a]}</ProvedorDeQuemFalta>
          ) : null}
        </div>
      ))}
    </section>
  );
}

/** "Admissões e desligamentos"; "A, b, c e d" — a partir do segundo, minúsculo. */
function juntarRotulos(tipos: readonly TipoMovimentacao[]): string {
  const rotulos = tipos.map((t, i) =>
    i === 0
      ? ROTULO_DA_MOVIMENTACAO[t]
      : ROTULO_DA_MOVIMENTACAO[t].toLocaleLowerCase("pt-BR"),
  );
  if (rotulos.length <= 1) return rotulos[0] ?? "";
  return `${rotulos.slice(0, -1).join(", ")} e ${rotulos[rotulos.length - 1]}`;
}

function excedeu(series: Series): boolean {
  return TIPOS_DE_MOVIMENTACAO.some(
    (t) => series.porTipo[t].tipo === "excedida",
  );
}

function sinal(n: number): string {
  if (n > 0) return `+${String(n)}`;
  if (n < 0) return `−${String(Math.abs(n))}`;
  return "0";
}

function ComoCalculamosMovimentacao() {
  return (
    <InfoComoCalculamos assunto="movimentação mensal">
      <p>
        Movimentações com status efetivada e vigência no ano escolhido (até
        hoje, no ano corrente), agrupadas pelo mês da vigência. Programadas,
        solicitadas, canceladas e retificadas não contam; a retificação conta
        pela movimentação nova, quando efetivada.
      </p>
      <p>
        A contagem é em vínculos. Cada tipo é lido até {LIMITE_DA_SERIE_TEXTO}{" "}
        movimentações no ano; acima disso, o total não é exibido.
      </p>
    </InfoComoCalculamos>
  );
}

function DistribuicaoPorTipo({
  contadores,
  linkDaListagem,
  comTabela = false,
}: {
  readonly contadores: ContadoresColaboradoresApi;
  readonly linkDaListagem: (estado: EstadoDaListagem) => {
    href: string;
    onClick: (evento: React.MouseEvent<HTMLAnchorElement>) => void;
  };
  readonly comTabela?: boolean;
}) {
  if (contadores.ativos === 0) {
    return <p className="dashboard__vazio">Nenhuma pessoa ativa hoje.</p>;
  }
  const presentes = TIPOS.filter((t) => contadores.ativosPorTipo[t] > 0);
  const pct = (n: number) => Math.round((n / contadores.ativos) * 100);
  return (
    <>
      <div className="dashboard__barra-tipos" aria-hidden="true">
        {presentes.map((t) => (
          <span
            key={t}
            className={`dashboard__barra-tipo dashboard__barra-tipo--${t}`}
            style={{ flexGrow: contadores.ativosPorTipo[t] }}
          />
        ))}
      </div>
      <ul className="dashboard__tipos">
        {presentes.map((t) => {
          const n = contadores.ativosPorTipo[t];
          return (
            <li key={t}>
              <a
                className="dashboard__tipo"
                {...linkDaListagem({
                  ...ESTADO_INICIAL_DA_LISTAGEM,
                  aba: "ativos",
                  filtros: { ...FILTROS_VAZIOS, tipos: [t] },
                })}
              >
                <span
                  className={`dashboard__marca dashboard__barra-tipo--${t}`}
                  aria-hidden="true"
                />
                <span>
                  {ROTULO_TIPO[t]}: {plural(n, "pessoa", "pessoas")} ({pct(n)}%)
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {comTabela ? (
        <div className="dashboard__quadro">
          <table className="dashboard__tabela">
            <caption>Pessoas ativas hoje por tipo de vínculo</caption>
            <thead>
              <tr>
                <th scope="col">Tipo de vínculo</th>
                <th scope="col">Pessoas</th>
                <th scope="col">Percentual</th>
              </tr>
            </thead>
            <tbody>
              {TIPOS.map((t) => (
                <tr key={t}>
                  <th scope="row">{ROTULO_TIPO[t]}</th>
                  <td>{contadores.ativosPorTipo[t]}</td>
                  <td>{pct(contadores.ativosPorTipo[t])}%</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td>{contadores.ativos}</td>
                <td>100%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : null}
    </>
  );
}

function SerieMensalVisual({
  periodo,
  tipos,
  porTipo,
  quando,
}: {
  readonly periodo: PeriodoDoDashboard;
  readonly tipos: readonly TipoMovimentacao[];
  readonly porTipo: Readonly<Record<TipoMovimentacao, number[]>>;
  readonly quando: string;
}) {
  const valor = (t: TipoMovimentacao, i: number) => porTipo[t]?.[i] ?? 0;
  const total = (t: TipoMovimentacao) =>
    (porTipo[t] ?? []).reduce((a, b) => a + b, 0);
  if (tipos.every((t) => total(t) === 0)) {
    return (
      <p className="dashboard__vazio">
        {tipos.length === 2
          ? `Nenhuma admissão ou desligamento efetivado ${quando}.`
          : `Nenhuma movimentação efetivada ${quando}.`}
      </p>
    );
  }
  const meses = Array.from({ length: periodo.meses }, (_, i) => i);
  const comSaldo = tipos.includes("admissao") && tipos.includes("desligamento");
  return (
    <>
      <GraficoMensal
        ano={periodo.ano}
        meses={periodo.meses}
        tipos={tipos}
        porTipo={porTipo}
        rotulo={`${juntarRotulos(tipos)} por mês — use as setas para percorrer os meses`}
      />
      <div className="dashboard__quadro">
        <table className="dashboard__tabela">
          <caption>
            {juntarRotulos(tipos)} de vínculos efetivados por mês, {quando}
          </caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              {tipos.map((t) => (
                <th key={t} scope="col">
                  {ROTULO_DA_MOVIMENTACAO[t]}
                </th>
              ))}
              {comSaldo ? <th scope="col">Diferença</th> : null}
            </tr>
          </thead>
          <tbody>
            {meses.map((i) => (
              <tr key={i}>
                <th scope="row">{nomeDoMes(i)}</th>
                {tipos.map((t) => (
                  <td key={t}>{valor(t, i)}</td>
                ))}
                {comSaldo ? (
                  <td>
                    {sinal(valor("admissao", i) - valor("desligamento", i))}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              {tipos.map((t) => (
                <td key={t}>{total(t)}</td>
              ))}
              {comSaldo ? (
                <td>{sinal(total("admissao") - total("desligamento"))}</td>
              ) : null}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
