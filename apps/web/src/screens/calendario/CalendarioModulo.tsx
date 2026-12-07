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
 * Pontos de extensão das próximas fatias, em `AcoesDoCalendario`: criar e
 * abrir evento (fatia 2: criação rápida, janela completa, repetição e
 * série), Registrar ausência (R-19), Feriado (R-18) e Pendências (R-15). A
 * Semana (R-06) e o mapa de Ausências (R-08) entram em `VISOES_PRONTAS`.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  calendarioClient,
  type ClienteDoCalendario,
  type EventoDoCalendarioApi,
  type PeriodoDoCalendarioApi,
  type TipoDoEvento,
  type VisaoDoCalendario,
} from "../../api/calendarioClient";
import { MENSAGEM_EM_DESENVOLVIMENTO } from "../../app/menuLateral";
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
  IconeCalendario,
  IconeMais,
  IconeTentarDeNovo,
} from "../../ui/icones";
import { horaDe } from "../mural/regrasDoMural";
import { BarraDoPeriodo } from "./BarraDoPeriodo";
import { CamadasEFiltro } from "./CamadasEFiltro";
import { JanelaDoDia, type SecaoDoDia } from "./JanelaDoDia";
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
import { usePreferenciasDoCalendario } from "./usePreferenciasDoCalendario";
import { VisaoLista } from "./VisaoLista";
import { VisaoMes } from "./VisaoMes";
import "./Calendario.css";

export const CALENDARIO_TITULO_ID = "calendario-titulo";

/** Até 767 px a tela usa sempre a Lista, compacta (R-07). */
export const CONSULTA_DO_CELULAR = "(max-width: 767px)";

/** As visões com tela nesta fatia; as outras mostram "em desenvolvimento". */
const VISOES_PRONTAS: ReadonlySet<VisaoDoCalendario> = new Set([
  "mes",
  "lista",
]);

/**
 * As ações que as próximas fatias implementam. Ausentes, ficam sem efeito
 * (criar/abrir evento abre o dia; as demais aparecem indisponíveis).
 */
export interface AcoesDoCalendario {
  /** TODO fatia 2 — criação rápida ancorada e janela completa (R-10). */
  readonly criarEvento?: (tipo: TipoDoEvento, dia: string | null) => void;
  /** TODO fatia 2 — detalhe do evento ancorado (R-13). */
  readonly abrirEvento?: (evento: EventoDoCalendarioApi) => void;
  /** TODO fatia 4 — o registro de ausência de Férias e ausências (R-19). */
  readonly registrarAusencia?: () => void;
  /** TODO fatia 4 — o cadastro de feriado local da Escala (R-18). */
  readonly novoFeriado?: () => void;
  /** TODO fatia 4 — a janela de Pendências (R-15). */
  readonly abrirPendencias?: () => void;
}

export interface CalendarioModuloProps {
  readonly cliente?: ClienteDoCalendario;
  /** A empresa ativa (chave das preferências no navegador). */
  readonly empresaId: string | null;
  /** Acesso global sem empresa ativa: pede a escolha. */
  readonly semEmpresa?: boolean;
  /** Empresa sem colaboradores: o convite leva ao cadastro. */
  readonly onCadastrarColaboradores?: () => void;
  readonly acoes?: AcoesDoCalendario;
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

type Carga =
  | {
      readonly estado: "carregando";
      readonly periodo: PeriodoDoCalendarioApi | null;
    }
  | { readonly estado: "pronto"; readonly periodo: PeriodoDoCalendarioApi }
  | {
      readonly estado: "erro";
      readonly periodo: PeriodoDoCalendarioApi | null;
    };

const relogioDoSistema = () => new Date();

export function CalendarioModulo({
  cliente = calendarioClient,
  empresaId,
  semEmpresa = false,
  onCadastrarColaboradores,
  acoes = {},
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
      agora={agora}
    />
  );
}

function CalendarioDaEmpresa({
  cliente,
  empresaId,
  onCadastrarColaboradores,
  acoes,
  agora,
}: {
  readonly cliente: ClienteDoCalendario;
  readonly empresaId: string | null;
  readonly onCadastrarColaboradores: (() => void) | undefined;
  readonly acoes: AcoesDoCalendario;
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
  });
  const [vencidas, setVencidas] = useState<number | null>(null);

  const janela = janelaDaVisao(visao, ancora, preferencias.inicioSemana);

  useEffect(() => {
    let vivo = true;
    setCarga((c) => ({ estado: "carregando", periodo: c.periodo }));
    Promise.resolve()
      .then(() => cliente.periodo(janela.de, janela.ate))
      .then((periodo) => {
        if (vivo) setCarga({ estado: "pronto", periodo });
      })
      .catch(() => {
        if (vivo) setCarga((c) => ({ estado: "erro", periodo: c.periodo }));
      });
    return () => {
      vivo = false;
    };
  }, [cliente, janela.de, janela.ate, tentativa]);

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
  }, [cliente]);

  const periodo = carga.periodo;
  const podeEditar = periodo?.podeEditar ?? false;
  const dados = useMemo(
    () =>
      periodo === null
        ? null
        : dadosVisiveis(periodo, preferencias.camadas, filtros, busca),
    [periodo, preferencias.camadas, filtros, busca],
  );

  const criarEvento = useCallback(
    (tipo: TipoDoEvento, dia: string | null) => {
      // TODO fatia 2 — criação rápida e janela completa do evento.
      acoes.criarEvento?.(tipo, dia);
    },
    [acoes],
  );
  const abrirDia = useCallback((dia: string, secao?: SecaoDoDia) => {
    setDiaAberto({ dia, secao: secao ?? null });
  }, []);
  const abrirEvento = useCallback(
    (evento: EventoDoCalendarioApi) => {
      // TODO fatia 2 — o detalhe do evento; até lá, o dia na Agenda.
      if (acoes.abrirEvento) acoes.abrirEvento(evento);
      else abrirDia(evento.data, "agenda");
    },
    [acoes, abrirDia],
  );

  const indisponivel = {
    "aria-disabled": true,
    title: MENSAGEM_EM_DESENVOLVIMENTO,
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
            onClick={() => acoes.abrirPendencias?.()}
            {...(acoes.abrirPendencias ? {} : indisponivel)}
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
                  <DropdownMenuItem
                    // TODO fatia 4 — R-19.
                    onSelect={() => acoes.registrarAusencia?.()}
                  >
                    Registrar ausência
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    // TODO fatia 4 — R-18.
                    onSelect={() => acoes.novoFeriado?.()}
                  >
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
        resumo={resumoDoPeriodo(visao, ancora, periodo)}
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
        {carga.estado === "erro" ? (
          <div className="calendario__erro" role="alert">
            <p>Não foi possível carregar o calendário deste período.</p>
            <Button onClick={() => setTentativa((t) => t + 1)}>
              <IconeTentarDeNovo tamanho={16} />
              Tentar de novo
            </Button>
          </div>
        ) : dados === null ? (
          <Esqueleto visao={visao} />
        ) : !VISOES_PRONTAS.has(visao) ? (
          <EmptyState
            headingLevel={3}
            icon={<IconeCalendario tamanho={32} />}
            title="Em desenvolvimento"
            description={MENSAGEM_EM_DESENVOLVIMENTO}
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
            onCriarNoDia={(d) => criarEvento("reuniao", d)}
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
        onAbrirEvento={abrirEvento}
        onNovoEvento={(d) => criarEvento("reuniao", d)}
        onVerNaLista={(d) => {
          setDiaAberto(null);
          setAncora(d);
          mudarPreferencias({ visao: "lista" });
        }}
      />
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
