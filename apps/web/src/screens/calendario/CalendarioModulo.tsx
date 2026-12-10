/**
 * T234 — Calendário do RH (Pessoas › Calendário): a agenda da equipe, quem
 * está fora, prazos, aniversários e tempo de casa, obrigações do DP,
 * feriados e datas, montados pelo servidor a partir do que o Evolli guarda.
 *
 * Fatia 1 (web): cabeçalho (R-02), barra do período (R-03), camadas e filtro
 * (R-04), Mês (R-05), Lista (R-07, e no celular sempre a Lista compacta),
 * janela do Dia (R-09) e os estados (R-17). RH e DP editam; o master técnico
 * só lê — quem decide é o servidor (`podeEditar` do período).
 *
 * Fatia 2 (web): criação rápida ancorada e janela completa do evento
 * (R-10), repetição (R-11), série (R-12), detalhe (R-13), "Toda a empresa"
 * no Mural (R-14), Feriado com o cadastro da Escala (R-18) e Registrar
 * ausência com o registro de Férias e ausências (R-19). Depois de cada
 * gravação, o período é lido de novo.
 *
 * Fatia 3 (web): a Semana (R-06) com arrastar para criar, o mapa de
 * Ausências (R-08) com o limite e o resumo da ausência (Abrir na ficha e
 * Editar), e a janela de Pendências (R-15), que o botão do cabeçalho abre
 * (com o número de vencidas dos próximos 30 dias).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  calendarioClient,
  type ClienteDoCalendario,
  type EventoDoCalendarioApi,
  type MuralNoCalendarioApi,
  type PeriodoDoCalendarioApi,
  type TipoDoEvento,
  type VisaoDoCalendario,
} from "../../api/calendarioClient";
import {
  criarFeriadoLocal,
  type FeriadoLocalDto,
} from "../../api/escalaClient";
import {
  listarUnidades,
  type UnidadeOrganizacionalApi,
} from "../../api/organizacaoClient";
import { AvisoFlutuante, type ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import { DialogoFeriado } from "../horarios/quadro/RegrasDaEscalaScreen";
import type { AusenciaApi } from "../pessoas/ferias/tiposAusencia";
import { RegistrarAusenciaGaveta } from "../pessoas/ferias/RegistrarAusenciaGaveta";
import { servicoDeAusenciasDoServidor } from "../pessoas/ferias/servicoDeAusenciasDoServidor";
import type {
  PessoaParaAusencia,
  ServicoDeAusencias,
  TipoAusencia,
} from "../pessoas/ferias/tiposAusencia";
import { EmptyState, PageHeader } from "../../components";
import { diaCivilDeHoje } from "../../format/data";
import { plural } from "../../format/plural";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../ui";
import {
  IconeAbrir,
  IconeAviso,
  IconeMais,
  IconeTentarDeNovo,
} from "../../ui/icones";
import { horaDe } from "../mural/regrasDoMural";
import { BarraDoPeriodo } from "./BarraDoPeriodo";
import { CamadasEFiltro } from "./CamadasEFiltro";
import { CriacaoRapida } from "./CriacaoRapida";
import { DetalheDoEvento } from "./DetalheDoEvento";
import { EscolhaDaSerie } from "./EscolhaDaSerie";
import { avisoDoPedido, executarPedido } from "./gravacaoDoEvento";
import { origemDe, type OrigemDaJanela } from "./JanelaAncorada";
import { JanelaDePendencias } from "./JanelaDePendencias";
import { JanelaDoDia, type SecaoDoDia } from "./JanelaDoDia";
import { JanelaDoEvento, type ModoDaJanela } from "./JanelaDoEvento";
import {
  ativosConsiderados,
  contarVencidas,
  dadosDoDia,
  dadosVisiveis,
  janelaDaVisao,
  mesDe,
  navegar,
  resumoDoPeriodo,
  SEM_FILTROS,
  TODAS_AS_CAMADAS,
  tituloDoPeriodo,
  type FiltrosDoCalendario,
} from "./regrasDoCalendario";
import {
  ehSerie,
  escolhasDaSerie,
  mensagemDoErro,
  pedidoDeConclusao,
  pedidoDeExclusao,
  rascunhoDoEvento,
  rascunhoDuplicado,
  rascunhoNovo,
  textoDaExclusao,
  type EscolhaDaSerie as Escolha,
  type PedidoDoCalendario,
  type RascunhoDoEvento,
} from "./regrasDoEvento";
import type { BarraDaAusencia } from "./regrasDasAusencias";
import { ResumoDaAusenciaAncorado } from "./ResumoDaAusencia";
import { usePreferenciasDoCalendario } from "./usePreferenciasDoCalendario";
import { VisaoAusencias } from "./VisaoAusencias";
import { VisaoLista } from "./VisaoLista";
import { VisaoMes } from "./VisaoMes";
import { VisaoSemana } from "./VisaoSemana";
import "./Calendario.css";

export const CALENDARIO_TITULO_ID = "calendario-titulo";

/** Até 767 px a tela usa sempre a Lista, compacta (R-07). */
export const CONSULTA_DO_CELULAR = "(max-width: 767px)";

/** Os atalhos para fora do calendário (o shell decide a rota). */
export interface AcoesDoCalendario {
  /** "Abrir na ficha" / "Abrir ficha": a ficha do colaborador. */
  readonly abrirFicha?: (
    colaboradorId: string,
    aba?: "dados" | "ferias",
  ) => void;
}

/** R-18 — o cadastro de feriado local da Escala (unidades e gravação). */
export interface ServicoDeFeriados {
  readonly unidades: () => Promise<readonly UnidadeOrganizacionalApi[]>;
  readonly criar: (dto: FeriadoLocalDto) => Promise<unknown>;
}

const servicoDeFeriadosDoServidor: ServicoDeFeriados = {
  unidades: () =>
    listarUnidades({ status: "ativo", tamanhoPagina: 100 }).then(
      (r) => r.itens,
    ),
  criar: (dto) => criarFeriadoLocal(dto),
};

/**
 * R-19 — a pessoa e o tipo já escolhidos, quando vêm (ex.: Pendências), ou
 * a ausência em edição (resumo da ausência › Editar).
 */
export interface OpcoesDaAusencia {
  readonly pessoa?: PessoaParaAusencia;
  readonly tipo?: TipoAusencia;
  readonly editando?: AusenciaApi;
}

const MURAL_DESLIGADO: MuralNoCalendarioApi = {
  ligado: false,
  eventosFuturos: 0,
  proximos: [],
};

type Aberto =
  | {
      readonly tipo: "rapida";
      readonly rascunho: RascunhoDoEvento;
      readonly origem: OrigemDaJanela;
    }
  | {
      readonly tipo: "janela";
      readonly modo: ModoDaJanela;
      readonly evento: EventoDoCalendarioApi | null;
      readonly rascunho: RascunhoDoEvento;
    }
  | {
      readonly tipo: "detalhe";
      readonly evento: EventoDoCalendarioApi;
      readonly origem: OrigemDaJanela;
    }
  | { readonly tipo: "excluir"; readonly evento: EventoDoCalendarioApi }
  | {
      readonly tipo: "ausencia";
      readonly barra: BarraDaAusencia;
      readonly origem: OrigemDaJanela;
    };

export interface CalendarioModuloProps {
  readonly cliente?: ClienteDoCalendario;
  /** A empresa ativa (chave das preferências no navegador). */
  readonly empresaId: string | null;
  /** Acesso global sem empresa ativa: pede a escolha. */
  readonly semEmpresa?: boolean;
  /** Empresa sem colaboradores: o convite leva ao cadastro. */
  readonly onCadastrarColaboradores?: () => void;
  readonly acoes?: AcoesDoCalendario;
  /** R-19 — o registro de ausência (padrão: o servidor). */
  readonly servicoDeAusencias?: ServicoDeAusencias;
  /** R-18 — o cadastro de feriado local (padrão: o servidor). */
  readonly servicoDeFeriados?: ServicoDeFeriados;
  /** R-13 — "Ver no Mural": o Mural do Portal no painel. */
  readonly onVerNoMural?: () => void;
  /** Relógio (testes). */
  readonly agora?: () => Date;
}

function useCelular(): boolean {
  const consulta = () =>
    typeof window.matchMedia === "function" &&
    window.matchMedia(CONSULTA_DO_CELULAR).matches;
  const [celular, setCelular] = useState(consulta);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(CONSULTA_DO_CELULAR);
    const mudar = () => setCelular(mq.matches);
    mq.addEventListener("change", mudar);
    window.addEventListener("resize", mudar);
    return () => {
      mq.removeEventListener("change", mudar);
      window.removeEventListener("resize", mudar);
    };
  }, []);
  return celular;
}

/** `janela` diz de qual período (de|até) são os dados guardados. */
type Carga =
  | {
      readonly estado: "carregando";
      readonly periodo: PeriodoDoCalendarioApi | null;
      readonly janela: string | null;
    }
  | {
      readonly estado: "pronto";
      readonly periodo: PeriodoDoCalendarioApi;
      readonly janela: string;
    }
  | {
      readonly estado: "erro";
      readonly periodo: PeriodoDoCalendarioApi | null;
      readonly janela: string | null;
    };

const relogioDoSistema = () => new Date();

export function CalendarioModulo({
  cliente = calendarioClient,
  empresaId,
  semEmpresa = false,
  onCadastrarColaboradores,
  acoes = {},
  servicoDeAusencias = servicoDeAusenciasDoServidor,
  servicoDeFeriados = servicoDeFeriadosDoServidor,
  onVerNoMural,
  agora = relogioDoSistema,
}: CalendarioModuloProps) {
  if (semEmpresa) {
    return (
      <div className="calendario">
        <PageHeader
          headingLevel={1}
          titleId={CALENDARIO_TITULO_ID}
          title="Calendário"
        />
        <EmptyState
          title="Escolha uma empresa"
          description="O calendário mostra a agenda, as ausências e os prazos de uma empresa. Escolha a empresa ativa no seletor do topo."
        />
      </div>
    );
  }
  return (
    <CalendarioDaEmpresa
      cliente={cliente}
      empresaId={empresaId}
      onCadastrarColaboradores={onCadastrarColaboradores}
      acoes={acoes}
      servicoDeAusencias={servicoDeAusencias}
      servicoDeFeriados={servicoDeFeriados}
      onVerNoMural={onVerNoMural}
      agora={agora}
    />
  );
}

function CalendarioDaEmpresa({
  cliente,
  empresaId,
  onCadastrarColaboradores,
  acoes,
  servicoDeAusencias,
  servicoDeFeriados,
  onVerNoMural,
  agora,
}: {
  readonly cliente: ClienteDoCalendario;
  readonly empresaId: string | null;
  readonly onCadastrarColaboradores: (() => void) | undefined;
  readonly acoes: AcoesDoCalendario;
  readonly servicoDeAusencias: ServicoDeAusencias;
  readonly servicoDeFeriados: ServicoDeFeriados;
  readonly onVerNoMural: (() => void) | undefined;
  readonly agora: () => Date;
}) {
  const instante = agora();
  const hoje = diaCivilDeHoje(instante);
  const horaAgora = horaDe(instante.toISOString());
  const celular = useCelular();
  const [preferencias, mudarPreferencias] = usePreferenciasDoCalendario(
    cliente,
    empresaId,
  );
  const visao: VisaoDoCalendario = celular ? "lista" : preferencias.visao;
  const [ancora, setAncora] = useState(hoje);
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState<FiltrosDoCalendario>(SEM_FILTROS);
  const [diaAberto, setDiaAberto] = useState<{
    readonly dia: string;
    readonly secao: SecaoDoDia | null;
  } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [carga, setCarga] = useState<Carga>({
    estado: "carregando",
    periodo: null,
    janela: null,
  });
  const [vencidas, setVencidas] = useState<number | null>(null);
  /** Muda a cada gravação: o período e as Pendências são lidos de novo. */
  const [versao, setVersao] = useState(0);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);
  const [ausencia, setAusencia] = useState<OpcoesDaAusencia | null>(null);
  const [feriadoAberto, setFeriadoAberto] = useState(false);
  const [unidades, setUnidades] = useState<readonly UnidadeOrganizacionalApi[]>(
    [],
  );
  const [pendenciasAbertas, setPendenciasAbertas] = useState(false);
  const [salvandoLimite, setSalvandoLimite] = useState(false);
  /** A linha de "agora" da Semana lê o relógio a cada minuto. */
  const relogioDaSemana = useCallback(
    () => horaDe(agora().toISOString()),
    [agora],
  );

  const janela = janelaDaVisao(visao, ancora, preferencias.inicioSemana);

  useEffect(() => {
    let vivo = true;
    setCarga((c) => ({ ...c, estado: "carregando" }));
    Promise.resolve()
      .then(() => cliente.periodo(janela.de, janela.ate))
      .then((periodo) => {
        if (vivo) {
          setCarga({
            estado: "pronto",
            periodo,
            janela: `${janela.de}|${janela.ate}`,
          });
        }
      })
      .catch(() => {
        if (vivo) setCarga((c) => ({ ...c, estado: "erro" }));
      });
    return () => {
      vivo = false;
    };
  }, [cliente, janela.de, janela.ate, tentativa, versao]);

  useEffect(() => {
    let vivo = true;
    Promise.resolve()
      .then(() => cliente.pendencias(30))
      .then((r) => {
        if (vivo) setVencidas(contarVencidas(r.itens));
      })
      .catch(() => {
        if (vivo) setVencidas(null);
      });
    return () => {
      vivo = false;
    };
  }, [cliente, versao]);

  /**
   * T234 — a recarga do MESMO período falhou: os dados ficam na tela, com um
   * aviso discreto. Período novo que falha não mostra os dados do anterior.
   */
  const recargaFalhou =
    carga.estado === "erro" &&
    carga.periodo !== null &&
    carga.janela === `${janela.de}|${janela.ate}`;
  const falhou = carga.estado === "erro" && !recargaFalhou;
  const periodo = carga.periodo;
  const podeEditar = periodo?.podeEditar ?? false;
  const dados = useMemo(
    () =>
      periodo === null
        ? null
        : dadosVisiveis(periodo, preferencias.camadas, filtros, busca),
    [periodo, preferencias.camadas, filtros, busca],
  );

  /** O mapa de Ausências vale com a camada desligada (filtro e busca valem). */
  const foraDoMapa = useMemo(
    () =>
      periodo === null
        ? []
        : dadosVisiveis(periodo, ["ausencias"], filtros, busca).fora,
    [periodo, filtros, busca],
  );
  const mural = periodo?.mural ?? MURAL_DESLIGADO;
  const relogio = { hoje, agora: horaAgora };

  const avisar = (
    titulo: string,
    extra: Pick<ConteudoDoAviso, "texto" | "tom" | "acao"> = {},
  ) => setAviso({ id: Date.now(), titulo, ...extra });

  /** Grava, fecha a janela, avisa e lê o período de novo. */
  const gravar = async (pedido: PedidoDoCalendario) => {
    await executarPedido(cliente, pedido);
    setAberto(null);
    avisar(avisoDoPedido(pedido));
    setVersao((v) => v + 1);
  };

  const excluirDoMural = async (publicacaoId: string) => {
    try {
      await cliente.excluirDoMural(publicacaoId);
      avisar("Evento excluído do Mural.");
      setVersao((v) => v + 1);
    } catch (e) {
      avisar(mensagemDoErro(e, "Não foi possível excluir o evento do Mural."), {
        tom: "erro",
      });
    }
  };

  const carregarPessoas = useCallback(() => cliente.pessoas(), [cliente]);

  /** R-10 — a janela completa (botão Novo evento, Dia, Lista). */
  const criarEvento = (tipo: TipoDoEvento, dia: string | null) => {
    setDiaAberto(null);
    setAberto({
      tipo: "janela",
      modo: "novo",
      evento: null,
      rascunho: rascunhoNovo(tipo, dia ?? hoje, relogio),
    });
  };
  /** R-10 — a criação rápida, ancorada na célula do dia. */
  const criarNoDia = (dia: string, elemento: HTMLElement) =>
    setAberto({
      tipo: "rapida",
      rascunho: rascunhoNovo("reuniao", dia, relogio),
      origem: origemDe(elemento),
    });
  /** R-06 — arrastar (ou clicar) na coluna da Semana: o horário escolhido. */
  const criarNoHorario = useCallback(
    (
      dia: string,
      horario: { readonly inicio: string; readonly fim: string },
      elemento: HTMLElement,
    ) =>
      setAberto({
        tipo: "rapida",
        rascunho: {
          ...rascunhoNovo("reuniao", dia, { hoje: dia, agora: "00:00" }),
          inicio: horario.inicio,
          fim: horario.fim,
        },
        origem: origemDe(elemento),
      }),
    [],
  );
  const abrirDia = useCallback((dia: string, secao?: SecaoDoDia) => {
    setAberto(null);
    setDiaAberto({ dia, secao: secao ?? null });
  }, []);
  /** R-13 — o detalhe, ancorado onde se clicou. */
  const abrirEvento = (
    evento: EventoDoCalendarioApi,
    elemento: HTMLElement | null,
  ) => {
    setDiaAberto(null);
    setAberto({ tipo: "detalhe", evento, origem: origemDe(elemento) });
  };
  /** R-19 — o registro de ausência de Férias e ausências. */
  const registrarAusencia = (opcoes: OpcoesDaAusencia = {}) => {
    setAberto(null);
    setAusencia(opcoes);
  };
  /** R-08 — o resumo da ausência, ancorado na barra. */
  const abrirAusencia = (barra: BarraDaAusencia, elemento: HTMLElement) =>
    setAberto({ tipo: "ausencia", barra, origem: origemDe(elemento) });
  /** R-08 › Editar — o registro de ausência em edição. */
  const editarAusencia = (f: { ausenciaId: string }) => {
    setAberto(null);
    const obter = servicoDeAusencias.obter;
    (obter
      ? obter(f.ausenciaId)
      : Promise.reject(new Error("sem consulta da ausência"))
    )
      .then((achada) => setAusencia({ editando: achada }))
      .catch(() =>
        avisar("Não foi possível abrir a ausência para editar.", {
          texto: "Tente de novo ou edite em Férias e ausências.",
          tom: "erro",
        }),
      );
  };
  /** R-08 / D14 — o limite de fora por departamento. */
  const mudarLimite = (pct: number) => {
    setSalvandoLimite(true);
    cliente
      .definirLimite(pct)
      .then((r) => {
        avisar(`Limite de fora: ${r.pct}% por departamento.`);
        setVersao((v) => v + 1);
      })
      .catch((e: unknown) =>
        avisar(mensagemDoErro(e, "Não foi possível mudar o limite."), {
          tom: "erro",
        }),
      )
      .finally(() => setSalvandoLimite(false));
  };
  /** R-18 — o cadastro de feriado local da Escala. */
  const novoFeriado = () => {
    setAberto(null);
    setFeriadoAberto(true);
    servicoDeFeriados
      .unidades()
      .then(setUnidades)
      .catch(() => setUnidades([]));
  };

  const excluir = (evento: EventoDoCalendarioApi, escolha: Escolha | null) => {
    setExcluindo(true);
    gravar(pedidoDeExclusao(evento, escolha))
      .catch((e: unknown) =>
        avisar(mensagemDoErro(e, "Não foi possível excluir o evento."), {
          tom: "erro",
        }),
      )
      .finally(() => setExcluindo(false));
  };

  const cabecalho = (
    <PageHeader
      headingLevel={1}
      titleId={CALENDARIO_TITULO_ID}
      title="Calendário"
      description="A agenda do RH e do DP com quem está fora, prazos, aniversários, obrigações do mês e feriados, num lugar só."
      actions={
        <div className="calendario__acoes">
          <Button
            onClick={() => {
              setAberto(null);
              setDiaAberto(null);
              setPendenciasAbertas(true);
            }}
          >
            Pendências
            {vencidas !== null && vencidas > 0 ? (
              <span className="calendario__contador calendario__contador--alerta">
                <span aria-hidden="true">{vencidas}</span>
                <span className="calendario-oculto">
                  {` (${plural(vencidas, "vencida", "vencidas")})`}
                </span>
              </span>
            ) : null}
          </Button>
          {podeEditar ? (
            <div className="calendario__dividido">
              <Button
                variant="primary"
                onClick={() => criarEvento("reuniao", null)}
              >
                <IconeMais tamanho={16} />
                Novo evento
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="primary"
                    className="calendario__dividido-seta"
                    aria-label="Mais opções de criação"
                  >
                    <IconeAbrir tamanho={16} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent aria-label="Criar no calendário">
                  <DropdownMenuItem
                    onSelect={() => criarEvento("reuniao", null)}
                  >
                    Reunião
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => criarEvento("evento", null)}
                  >
                    Evento
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => criarEvento("tarefa", null)}
                  >
                    Tarefa
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => registrarAusencia()}>
                    Registrar ausência
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={novoFeriado}>
                    Feriado
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null}
        </div>
      }
    />
  );

  const dia =
    diaAberto !== null && dados !== null
      ? dadosDoDia(dados, diaAberto.dia)
      : null;

  return (
    <div className="calendario">
      {cabecalho}

      {periodo !== null && !podeEditar ? (
        <p className="calendario__faixa" role="note">
          <IconeAviso tamanho={16} />
          Só leitura: você consulta o calendário, mas não cria nem edita
          eventos.
        </p>
      ) : null}
      {periodo !== null && !periodo.temColaboradores ? (
        <div
          className="calendario__faixa calendario__faixa--convite"
          role="note"
        >
          <span>
            Esta empresa ainda não tem colaboradores. Cadastre as pessoas para
            ver aqui as ausências, os prazos e os aniversários.
          </span>
          {onCadastrarColaboradores ? (
            <Button onClick={onCadastrarColaboradores}>
              Cadastrar colaboradores
            </Button>
          ) : null}
        </div>
      ) : null}

      <BarraDoPeriodo
        hoje={hoje}
        titulo={tituloDoPeriodo(visao, ancora, hoje, preferencias.inicioSemana)}
        resumo={resumoDoPeriodo(
          visao,
          ancora,
          // Sem os dados do período (falhou), nada de resumo do anterior.
          falhou ? null : periodo,
        )}
        visao={visao}
        compacta={celular}
        busca={busca}
        onBusca={setBusca}
        onAnterior={() => setAncora((a) => navegar(visao, a, -1))}
        onHoje={() => setAncora(hoje)}
        onProximo={() => setAncora((a) => navegar(visao, a, 1))}
        onVisao={(v) => mudarPreferencias({ visao: v })}
        fimDeSemana={preferencias.fimDeSemana}
        onFimDeSemana={(fimDeSemana) => mudarPreferencias({ fimDeSemana })}
        inicioSemana={preferencias.inicioSemana}
        onInicioSemana={(inicioSemana) => mudarPreferencias({ inicioSemana })}
      />

      <CamadasEFiltro
        camadas={preferencias.camadas}
        onCamadas={(camadas) => mudarPreferencias({ camadas })}
        filtros={filtros}
        onFiltros={setFiltros}
        departamentos={periodo?.departamentos ?? []}
      />

      <div
        className={`calendario__visao${carga.estado === "carregando" && periodo !== null ? " calendario__visao--carregando" : ""}`}
        aria-busy={carga.estado === "carregando"}
      >
        {recargaFalhou ? (
          <div className="calendario__aviso-de-recarga" role="status">
            <span>Não foi possível atualizar o calendário.</span>
            <Button onClick={() => setTentativa((t) => t + 1)}>
              <IconeTentarDeNovo tamanho={16} />
              Tentar de novo
            </Button>
          </div>
        ) : null}
        {falhou ? (
          <div className="calendario__erro" role="alert">
            <p>Não foi possível carregar o calendário deste período.</p>
            <Button onClick={() => setTentativa((t) => t + 1)}>
              <IconeTentarDeNovo tamanho={16} />
              Tentar de novo
            </Button>
          </div>
        ) : dados === null ? (
          <Esqueleto visao={visao} />
        ) : visao === "semana" ? (
          <VisaoSemana
            ancora={ancora}
            hoje={hoje}
            relogio={relogioDaSemana}
            inicioSemana={preferencias.inicioSemana}
            fimDeSemana={preferencias.fimDeSemana}
            dados={dados}
            podeEditar={podeEditar}
            onAbrirDia={abrirDia}
            onAbrirEvento={abrirEvento}
            onCriarNoHorario={criarNoHorario}
          />
        ) : visao === "ausencias" && periodo !== null ? (
          <VisaoAusencias
            mes={mesDe(ancora)}
            hoje={hoje}
            fora={foraDoMapa}
            feriados={periodo.feriados}
            departamentos={periodo.departamentos}
            limitePct={periodo.limiteForaPct}
            podeEditar={podeEditar}
            salvandoLimite={salvandoLimite}
            onLimite={mudarLimite}
            onRegistrarAusencia={() => registrarAusencia()}
            onAbrirAusencia={abrirAusencia}
          />
        ) : visao === "mes" ? (
          <VisaoMes
            mes={mesDe(ancora)}
            hoje={hoje}
            inicioSemana={preferencias.inicioSemana}
            dados={dados}
            podeEditar={podeEditar}
            onAbrirDia={abrirDia}
            onAbrirEvento={abrirEvento}
            onCriarNoDia={criarNoDia}
          />
        ) : (
          <VisaoLista
            de={ancora}
            hoje={hoje}
            agora={horaAgora}
            dados={dados}
            camadas={preferencias.camadas}
            compacta={celular}
            podeEditar={podeEditar}
            onAbrirDia={abrirDia}
            onAbrirEvento={abrirEvento}
            onNovoEvento={(d) => criarEvento("reuniao", d)}
            onLigarTodasAsCamadas={() =>
              mudarPreferencias({ camadas: TODAS_AS_CAMADAS })
            }
          />
        )}
      </div>

      <JanelaDoDia
        dia={dia}
        secao={diaAberto?.secao ?? null}
        hoje={hoje}
        agora={horaAgora}
        departamentos={periodo?.departamentos ?? []}
        ativos={ativosConsiderados(periodo?.departamentos ?? [], filtros)}
        limitePct={periodo?.limiteForaPct ?? 30}
        podeEditar={podeEditar}
        onFechar={() => setDiaAberto(null)}
        onFalhaAoExportar={(mensagem) => avisar(mensagem, { tom: "erro" })}
        onAbrirEvento={abrirEvento}
        onNovoEvento={(d) => criarEvento("reuniao", d)}
        onVerNaLista={(d) => {
          setDiaAberto(null);
          setAncora(d);
          mudarPreferencias({ visao: "lista" });
        }}
      />

      {aberto?.tipo === "rapida" ? (
        <CriacaoRapida
          key={`${aberto.rascunho.data}-${aberto.rascunho.inicio}-${aberto.origem.retangulo?.top ?? 0}`}
          origem={aberto.origem}
          rascunhoInicial={aberto.rascunho}
          mural={mural}
          onGravar={gravar}
          onExcluirDoMural={excluirDoMural}
          onMaisOpcoes={(rascunho) =>
            setAberto({ tipo: "janela", modo: "novo", evento: null, rascunho })
          }
          onRegistrarAusencia={() => registrarAusencia()}
          onFechar={() => setAberto(null)}
        />
      ) : null}

      {aberto?.tipo === "janela" ? (
        <JanelaDoEvento
          modo={aberto.modo}
          evento={aberto.evento}
          rascunhoInicial={aberto.rascunho}
          mural={mural}
          carregarPessoas={carregarPessoas}
          onGravar={gravar}
          onExcluirDoMural={excluirDoMural}
          onRegistrarAusencia={() => registrarAusencia()}
          onFechar={() => setAberto(null)}
        />
      ) : null}

      {aberto?.tipo === "detalhe" ? (
        <DetalheDoEvento
          key={aberto.evento.chave}
          evento={aberto.evento}
          origem={aberto.origem}
          podeEditar={podeEditar}
          onEditar={() =>
            setAberto({
              tipo: "janela",
              modo: "editar",
              evento: aberto.evento,
              rascunho: rascunhoDoEvento(aberto.evento),
            })
          }
          onDuplicar={() =>
            setAberto({
              tipo: "janela",
              modo: "duplicar",
              evento: null,
              rascunho: rascunhoDuplicado(aberto.evento),
            })
          }
          onExcluir={() =>
            setAberto({ tipo: "excluir", evento: aberto.evento })
          }
          onConcluir={(concluida) =>
            gravar(pedidoDeConclusao(aberto.evento, concluida)).catch(
              (e: unknown) =>
                avisar(mensagemDoErro(e, "Não foi possível salvar a tarefa."), {
                  tom: "erro",
                }),
            )
          }
          onVerNoMural={onVerNoMural}
          onFechar={() => setAberto(null)}
        />
      ) : null}

      {aberto?.tipo === "ausencia" && periodo !== null ? (
        <ResumoDaAusenciaAncorado
          key={aberto.barra.chave}
          barra={aberto.barra}
          origem={aberto.origem}
          todas={periodo.fora}
          departamentos={periodo.departamentos}
          limitePct={periodo.limiteForaPct}
          feriados={periodo.feriados}
          podeEditar={podeEditar}
          onAbrirFicha={
            acoes.abrirFicha
              ? (id) => acoes.abrirFicha?.(id, "ferias")
              : undefined
          }
          onEditar={editarAusencia}
          onFechar={() => setAberto(null)}
        />
      ) : null}

      <JanelaDePendencias
        aberta={pendenciasAbertas}
        cliente={cliente}
        hoje={hoje}
        podeEditar={podeEditar}
        departamentos={(periodo?.departamentos ?? []).map((d) => d.nome)}
        onFechar={() => setPendenciasAbertas(false)}
        onMudou={() => setVersao((v) => v + 1)}
        avisar={({ titulo, ...extra }) => avisar(titulo, extra)}
        onRegistrarFerias={(item) => {
          setPendenciasAbertas(false);
          registrarAusencia({
            pessoa: {
              id: item.colaboradorId!,
              nome: item.nome ?? "",
              cargo: item.cargo,
            },
            tipo: "ferias",
          });
        }}
        onAbrirFicha={
          acoes.abrirFicha
            ? (id, deFerias) =>
                acoes.abrirFicha?.(id, deFerias ? "ferias" : "dados")
            : undefined
        }
      />

      <EscolhaDaSerie
        aberta={aberto?.tipo === "excluir"}
        modo="excluir"
        titulo={
          aberto?.tipo === "excluir"
            ? `Excluir “${aberto.evento.titulo}”?`
            : "Excluir o evento?"
        }
        {...(aberto?.tipo === "excluir"
          ? { texto: textoDaExclusao(aberto.evento) }
          : {})}
        opcoes={
          aberto?.tipo === "excluir" && ehSerie(aberto.evento)
            ? escolhasDaSerie(null, null)
            : []
        }
        enviando={excluindo}
        onEscolher={(escolha) => {
          if (aberto?.tipo === "excluir") excluir(aberto.evento, escolha);
        }}
        onCancelar={() => setAberto(null)}
      />

      {ausencia ? (
        <RegistrarAusenciaGaveta
          aberta
          servico={servicoDeAusencias}
          {...(ausencia.pessoa ? { pessoaInicial: ausencia.pessoa } : {})}
          {...(ausencia.tipo ? { tipoInicial: ausencia.tipo } : {})}
          {...(ausencia.editando
            ? {
                editando: ausencia.editando,
                onAlterada: (_a: AusenciaApi, avisoDoAnexo?: string) => {
                  setAusencia(null);
                  avisar(
                    "Ausência alterada.",
                    avisoDoAnexo ? { texto: avisoDoAnexo } : {},
                  );
                  setVersao((v) => v + 1);
                },
              }
            : {})}
          onFechar={() => setAusencia(null)}
          onRegistrada={(_ausencia, avisoDoAnexo) => {
            setAusencia(null);
            avisar(
              "Ausência registrada.",
              avisoDoAnexo ? { texto: avisoDoAnexo } : {},
            );
            setVersao((v) => v + 1);
          }}
        />
      ) : null}

      {feriadoAberto ? (
        <DialogoFeriado
          unidades={unidades}
          feriado={null}
          onFechar={() => setFeriadoAberto(false)}
          onSalvar={async (dto) => {
            await servicoDeFeriados.criar(dto);
            setFeriadoAberto(false);
            avisar("Feriado adicionado.", {
              texto: "Já aparece no calendário e no quadro da escala.",
            });
            setVersao((v) => v + 1);
          }}
        />
      ) : null}

      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </div>
  );
}

/** Carregando: o desenho da visão, sem dados (R-17). */
function Esqueleto({ visao }: { readonly visao: VisaoDoCalendario }) {
  const linhas = visao === "lista" ? 6 : 5;
  return (
    <div
      className={`calendario-esqueleto calendario-esqueleto--${visao === "lista" ? "lista" : "grade"}`}
      aria-label="Carregando o calendário"
      role="status"
    >
      {Array.from(
        { length: visao === "lista" ? linhas : linhas * 7 },
        (_, i) => (
          <span key={i} className="calendario-esqueleto__bloco" />
        ),
      )}
    </div>
  );
}
