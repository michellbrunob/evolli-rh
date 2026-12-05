/**
 * Pessoas (T072) — wrapper de navegação local entre "Colaboradores" (padrão,
 * T072), "Horário de trabalho" (T046), "Histórico funcional" (T088),
 * "Dados contratuais" (T089), "Documentos" (T090), "Solicitações" (T091),
 * "Benefícios" (T092), "Dependentes" (T093) e "Afastamentos" (T094).
 *
 * A troca de aba é feita só por estado React local (`useState`) — sem React
 * Router, sem rota real, sem API/fetch. A cada vez que o destino "Pessoas"
 * é selecionado no shell, este componente remonta e volta ao padrão
 * "Colaboradores" (mesmo princípio do "Ponto" — T063 — do "Documentos" —
 * T070 — e do "Portal do Colaborador" — T067). Como só a aba ativa é
 * renderizada por vez, existe sempre exatamente um `h1` na página — cada
 * tela (`ColaboradoresScreen`, `PessoasHorarioScreen`,
 * `HistoricoFuncionalScreen`, `DadosContratuaisScreen`,
 * `PessoasDocumentosScreen`, `SolicitacoesScreen`, `BeneficiosScreen`,
 * `DependentesScreen`, `AfastamentosScreen`) já traz o seu próprio.
 *
 * As abas usam o padrão ARIA de abas (`role="tablist"`/`role="tab"` +
 * `aria-selected`), distinto do `aria-current` do `PainelNavigation` (que
 * marca um destino de navegação, não uma aba de conteúdo). O item ativo nunca
 * depende só de cor: soma `aria-selected`, peso de fonte e uma barra inferior
 * sólida (mesmo princípio do `PainelNavigation`/`StatusBadge`).
 */
import { useEffect, useRef, useState } from "react";
import { type EstadoDestino } from "../../app/mapaNavegacao";
import { AREAS_DE_EDICAO, AreaDeEdicao } from "../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import type {
  AbaDaFicha,
  EstadoDaListagem,
  OpcoesDaMudancaDaListagem,
  RotaDaFicha,
  SecaoDaEdicao,
} from "../../app/rotasDoShell";
import {
  FICHA_DO_COLABORADOR_TITULO_ID,
  FichaDoColaborador,
} from "./ficha/FichaDoColaborador";
import {
  AFASTAMENTOS_TITULO_ID,
  AfastamentosScreen,
} from "./AfastamentosScreen";
import { BeneficiosScreen, BENEFICIOS_TITULO_ID } from "./BeneficiosScreen";
import {
  COLABORADORES_TITULO_ID,
  ColaboradoresScreen,
} from "./ColaboradoresScreen";
import {
  DADOS_CONTRATUAIS_TITULO_ID,
  DadosContratuaisScreen,
} from "./DadosContratuaisScreen";
import { DEPENDENTES_TITULO_ID, DependentesScreen } from "./DependentesScreen";
import {
  HISTORICO_FUNCIONAL_TITULO_ID,
  HistoricoFuncionalScreen,
} from "./HistoricoFuncionalScreen";
import {
  PESSOAS_DOCUMENTOS_TITULO_ID,
  PessoasDocumentosScreen,
} from "./PessoasDocumentosScreen";
import {
  PESSOAS_HORARIO_TITULO_ID,
  PessoasHorarioScreen,
} from "./PessoasHorarioScreen";
import type { ColaboradoresScreenProps } from "./ColaboradoresScreen";
import { servicoDeAusenciasDoServidor } from "./ferias/servicoDeAusenciasDoServidor";
import {
  type ServicoDoOrganograma,
  servicoDoOrganogramaDoServidor,
} from "../../api/organogramaClient";
import {
  EDITAR_COLABORADOR_TITULO_ID,
  EditarColaboradorScreen,
} from "./edicao/EditarColaboradorScreen";
import "./PessoasScreen.css";
import {
  SOLICITACOES_TITULO_ID,
  SolicitacoesScreen,
} from "./SolicitacoesScreen";

export { PESSOAS_HORARIO_TITULO_ID };

type AbaPessoas =
  | "colaboradores"
  | "horario"
  | "historico_funcional"
  | "dados_contratuais"
  | "documentos"
  | "solicitacoes"
  | "beneficios"
  | "dependentes"
  | "afastamentos";

interface AbaDefinicao {
  readonly id: AbaPessoas;
  readonly rotulo: string;
  /** T159 — funcional fala com a API; demonstrativo lê fixtures. */
  readonly estado: EstadoDestino;
  readonly tituloId: string;
}

const ABAS: readonly AbaDefinicao[] = [
  {
    id: "colaboradores",
    rotulo: "Colaboradores",
    tituloId: COLABORADORES_TITULO_ID,
    estado: "funcional",
  },
  {
    id: "horario",
    rotulo: "Horário de trabalho",
    tituloId: PESSOAS_HORARIO_TITULO_ID,
    estado: "funcional",
  },
  {
    id: "historico_funcional",
    rotulo: "Histórico funcional",
    tituloId: HISTORICO_FUNCIONAL_TITULO_ID,
    estado: "funcional",
  },
  {
    id: "dados_contratuais",
    rotulo: "Dados contratuais",
    tituloId: DADOS_CONTRATUAIS_TITULO_ID,
    estado: "funcional",
  },
  {
    id: "documentos",
    rotulo: "Documentos",
    tituloId: PESSOAS_DOCUMENTOS_TITULO_ID,
    estado: "funcional",
  },
  {
    id: "solicitacoes",
    rotulo: "Solicitações",
    tituloId: SOLICITACOES_TITULO_ID,
    estado: "funcional",
  },
  {
    id: "beneficios",
    rotulo: "Benefícios",
    tituloId: BENEFICIOS_TITULO_ID,
    estado: "demonstrativo",
  },
  {
    id: "dependentes",
    rotulo: "Dependentes",
    tituloId: DEPENDENTES_TITULO_ID,
    estado: "demonstrativo",
  },
  {
    id: "afastamentos",
    rotulo: "Afastamentos",
    tituloId: AFASTAMENTOS_TITULO_ID,
    estado: "demonstrativo",
  },
];

export interface PessoasScreenProps {
  /**
   * T164 — a empresa de trabalho ATIVA, resolvida pelo servidor.
   *
   * Desce pelo shell em vez de ser lida aqui: o `AutenticacaoApp` já tem o
   * ator, e pedir `/v1/users/me` de novo seria uma requisição a mais para um
   * dado que já está em memória. É contexto, nunca controle — quem troca de
   * empresa é o Hub, e só para os papéis que o servidor autoriza.
   */
  readonly empresaAtiva?: {
    readonly nome: string;
    readonly codigo: string;
  } | null;
  /**
   * T159 — quais abas este contêiner mostra.
   *
   * `funcional` lista só as abas que falam com o servidor; `demonstrativo`,
   * só as de exemplo. A separação é de arquitetura de informação: nenhuma
   * tela mudou, e nenhuma deixou de ser alcançável — as demonstrativas vivem
   * no grupo Demonstração da navegação, nomeado como tal.
   *
   * O padrão é `funcional`: quem renderizar este contêiner sem dizer o modo
   * recebe a navegação primária, nunca a maquete.
   */
  modo?: EstadoDestino;
  /** Informa o `id` do `h1` atualmente visível, para o shell rotular o
   * `<main>` (`aria-labelledby`) mesmo quando a aba muda sem trocar de
   * destino. Não é navegação real — só sincroniza o rótulo de acessibilidade. */
  onTituloIdChange?: (tituloId: string) => void;
  /**
   * T198 — a ficha pedida pela rota (`#/pessoas/colaboradores/:id/:aba`).
   * Com ela, este contêiner mostra a ficha unificada no lugar das abas, e a
   * listagem fica montada por baixo, escondida, com busca, filtros e página.
   */
  ficha?: RotaDaFicha | null;
  /**
   * T198 — "Abrir ficha": o shell troca a rota. T209 — o menu "Ações" da
   * listagem abre a ficha já numa aba; sem aba, "Dados do colaborador".
   */
  onAbrirFicha?: (colaboradorId: string, aba?: AbaDaFicha) => void;
  /** T198 — outra aba da ficha: o shell troca a rota. */
  onTrocarAbaDaFicha?: (aba: AbaDaFicha) => void;
  /** T216 — abrir ou fechar uma pesquisa na aba Pesquisas (vai à URL). */
  onAbrirPesquisaDaFicha?: (pesquisaId: string | null) => void;
  /** T202 — outra competência da aba de ponto: o shell troca a rota. */
  onTrocarCompetenciaDaFicha?: (competencia: string) => void;
  /** T198 — volta da ficha à listagem: o shell troca a rota. */
  onFecharFicha?: () => void;
  /**
   * T215 — "Editar colaborador" (⋯ da linha e ficha): o shell abre a
   * página, na seção pedida (sem seção, Dados básicos).
   */
  onAbrirEdicao?: (colaboradorId: string, secao?: SecaoDaEdicao) => void;
  /**
   * T215 — voltar da página de edição: à ficha, quando foi aberta por ela;
   * senão, à lista.
   */
  onVoltarDaEdicao?: () => void;
  /** T215 — outra seção da página de edição: o shell troca a rota. */
  onTrocarSecaoDaEdicao?: (secao: SecaoDaEdicao) => void;
  /** T176 — "Completar contatos" da Nova admissão: foco nos contatos. */
  focarContatosNaFicha?: boolean;
  /** T177 — leva "Novo colaborador" à página de Nova admissão. */
  onNovaAdmissao?: ColaboradoresScreenProps["onNovaAdmissao"];
  /** T209 (Bloco C) — importação por planilha (só para quem admite). */
  onImportarPlanilha?: ColaboradoresScreenProps["onImportarPlanilha"];
  /** T212 — o arquivo escolhido no painel "Adicionar colaborador". */
  onImportarArquivo?: ColaboradoresScreenProps["onImportarArquivo"];
  /** T181 — repassado à aba Colaboradores (ver `ColaboradoresScreenProps`). */
  podeEditarFicha?: boolean;
  /**
   * T183 — o perfil atribui, troca e encerra jornadas: na ficha (aba
   * Colaboradores) e na aba Horário de trabalho. Sem isso, as duas são só
   * consulta.
   */
  podeOperarJornada?: boolean;
  /** T215 — RH e DP definem, alteram e encerram a escala na ficha. */
  podeOperarEscala?: boolean;
  /** T215 — a aba Escala leva a Jornadas de trabalho (os turnos). */
  onAbrirJornadas?: () => void;
  /** T203 — a aba Solicitações da ficha existe para este papel (não o DP). */
  podeVerSolicitacoes?: boolean;
  /**
   * T230 — o serviço da aba "Organograma" (os testes trocam por dublê). A aba
   * só existe para quem edita a ficha (RH, DP e master técnico), os mesmos
   * papéis que leem e editam o organograma no servidor.
   */
  servicoDoOrganograma?: ServicoDoOrganograma;
  /** T215 — a engrenagem de Férias e ausências leva às Políticas de férias. */
  onAbrirPoliticasDeFerias?: () => void;
  /**
   * T199 — o estado do dashboard de Colaboradores (aba, página e ids de
   * filtros), guardado pelo shell na URL. Sem ele, o dashboard guarda o
   * próprio estado (telas montadas sozinhas, como nos testes).
   */
  listagem?: EstadoDaListagem;
  onListagemChange?: (
    listagem: EstadoDaListagem,
    opcoes?: OpcoesDaMudancaDaListagem,
  ) => void;
}

export function PessoasScreen({
  onTituloIdChange,
  modo = "funcional",
  empresaAtiva = null,
  ficha = null,
  onAbrirFicha,
  onTrocarAbaDaFicha,
  onAbrirPesquisaDaFicha,
  onTrocarCompetenciaDaFicha: _onTrocarCompetenciaDaFicha,
  onFecharFicha,
  onAbrirEdicao,
  onTrocarSecaoDaEdicao,
  onVoltarDaEdicao,
  focarContatosNaFicha: _focarContatosNaFicha = false,
  onNovaAdmissao,
  onImportarPlanilha,
  onImportarArquivo,
  podeEditarFicha = false,
  podeOperarJornada = false,
  podeOperarEscala = false,
  onAbrirJornadas,
  podeVerSolicitacoes: _podeVerSolicitacoes = false,
  servicoDoOrganograma = servicoDoOrganogramaDoServidor,
  onAbrirPoliticasDeFerias,
  listagem,
  onListagemChange,
}: PessoasScreenProps) {
  // Só as abas do modo. `ABAS` continua sendo a fonte única; o filtro é
  // de apresentação, e a primeira aba do conjunto vira o padrão — assim
  // o contêiner nunca abre numa aba que ele mesmo não lista.
  const abas = ABAS.filter((aba) => aba.estado === modo);
  const [abaAtiva, setAbaAtiva] = useState<AbaPessoas>(abas[0]!.id);
  /** T215 — a faixa de seções some na página de Colaboradores. */
  const mostrarFaixa = modo !== "funcional" || abaAtiva !== "colaboradores";
  const guarda = useGuardaDeSaida();
  /**
   * T187 — o atalho da "Vida funcional" da ficha: abre o Histórico funcional
   * já no colaborador e no vínculo. Vale só para essa abertura; trocar de aba
   * pela barra limpa a seleção.
   */
  const [selecaoHistorico, setSelecaoHistorico] = useState<{
    colaboradorId: string;
    vinculoId: string;
  } | null>(null);
  const focarAbaHistoricoRef = useRef(false);
  useEffect(() => {
    if (!focarAbaHistoricoRef.current) return;
    focarAbaHistoricoRef.current = false;
    document.getElementById("pessoas-tab-historico_funcional")?.focus();
  }, [abaAtiva]);

  const definicaoAtiva = abas.find((aba) => aba.id === abaAtiva) ?? abas[0]!;

  // ---- T198 — a ficha unificada --------------------------------------------
  const fichaAberta = modo === "funcional" && ficha !== null;
  /**
   * A listagem só monta quando é vista pela primeira vez: a ficha aberta por
   * endereço direto não lê a lista por baixo. Depois, fica montada.
   */
  const [listagemMontada, setListagemMontada] = useState(!fichaAberta);
  /** Releitura da listagem ao voltar da ficha (ver `atualizacao`). */
  const [atualizacaoDaListagem, setAtualizacaoDaListagem] = useState(0);
  /** Quem abriu a ficha: recebe o foco de volta ao fechar. */
  const gatilhoDaFichaRef = useRef<HTMLElement | null>(null);
  /** O atalho para o Histórico funcional já leva o foco à aba dele. */
  const pularRestauroRef = useRef(false);
  const fichaAnteriorRef = useRef(fichaAberta);

  useEffect(() => {
    const vinhaDaFicha = fichaAnteriorRef.current;
    fichaAnteriorRef.current = fichaAberta;
    if (fichaAberta || !vinhaDaFicha) return;
    // A listagem que ficou por baixo relê a página atual; a que nunca foi
    // vista monta agora e lê sozinha.
    if (listagemMontada) setAtualizacaoDaListagem((n) => n + 1);
    setListagemMontada(true);
    const gatilho = gatilhoDaFichaRef.current;
    gatilhoDaFichaRef.current = null;
    if (pularRestauroRef.current) {
      pularRestauroRef.current = false;
      return;
    }
    if (gatilho && document.contains(gatilho)) {
      gatilho.focus();
    } else {
      document.getElementById(`pessoas-tab-${abaAtiva}`)?.focus();
    }
    // Só a transição ficha → listagem importa aqui.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaAberta]);

  function abrirFicha(colaboradorId: string, aba?: AbaDaFicha) {
    gatilhoDaFichaRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (aba === undefined) onAbrirFicha?.(colaboradorId);
    else onAbrirFicha?.(colaboradorId, aba);
  }

  /**
   * T200 — trocar a aba de Pessoas desmonta o painel atual: com edição
   * pendente nele, a guarda do shell pergunta antes. A mesma aba não
   * desmonta nada.
   */
  function trocarAbaDePessoas(id: AbaPessoas, depois?: () => void) {
    if (id === abaAtiva) {
      depois?.();
      setAbaAtiva(id);
      return;
    }
    guarda.solicitarSaida({
      area: AREAS_DE_EDICAO.painelPessoas,
      executar: () => {
        depois?.();
        setAbaAtiva(id);
      },
    });
  }

  useEffect(() => {
    onTituloIdChange?.(
      fichaAberta
        ? ficha?.edicao !== undefined
          ? EDITAR_COLABORADOR_TITULO_ID
          : FICHA_DO_COLABORADOR_TITULO_ID
        : definicaoAtiva.tituloId,
    );
  }, [fichaAberta, ficha?.edicao, definicaoAtiva.tituloId, onTituloIdChange]);

  /**
   * T178 — voltar a Colaboradores pela trilha. O botão acionado vira texto (a
   * página atual não é clicável), e o foco cairia no `<body>`: vai para a aba
   * Colaboradores, que é onde a pessoa chegou.
   */
  const focarAbaColaboradoresRef = useRef(false);
  useEffect(() => {
    if (!focarAbaColaboradoresRef.current) return;
    focarAbaColaboradoresRef.current = false;
    document.getElementById("pessoas-tab-colaboradores")?.focus();
  }, [abaAtiva]);

  return (
    <div className="pessoas-screen">
      {fichaAberta && ficha && ficha.edicao !== undefined ? (
        // T215 — a página "Editar colaborador", no lugar da ficha.
        <AreaDeEdicao id={AREAS_DE_EDICAO.ficha}>
          <EditarColaboradorScreen
            key={ficha.colaboradorId}
            colaboradorId={ficha.colaboradorId}
            secao={ficha.edicao}
            onTrocarSecao={(secao) => onTrocarSecaoDaEdicao?.(secao)}
            rotuloVoltar={
              ficha.voltarParaFicha
                ? "Voltar para a ficha"
                : "Voltar para Colaboradores"
            }
            onVoltar={() =>
              guarda.solicitarSaida({
                area: AREAS_DE_EDICAO.ficha,
                executar: () =>
                  onVoltarDaEdicao ? onVoltarDaEdicao() : onFecharFicha?.(),
              })
            }
          />
        </AreaDeEdicao>
      ) : fichaAberta && ficha ? (
        // T200 — a ficha declara a própria área de edição (ver o componente).
        /* T215 — a ficha no desenho da referência. */
        <FichaDoColaborador
          key={ficha.colaboradorId}
          colaboradorId={ficha.colaboradorId}
          aba={ficha.aba}
          onTrocarAba={(aba) => onTrocarAbaDaFicha?.(aba)}
          pesquisaAberta={ficha.pesquisa ?? null}
          {...(onAbrirPesquisaDaFicha
            ? { onAbrirPesquisa: onAbrirPesquisaDaFicha }
            : {})}
          onVoltar={() =>
            guarda.solicitarSaida({
              area: AREAS_DE_EDICAO.ficha,
              executar: () => onFecharFicha?.(),
            })
          }
          podeEditar={podeEditarFicha}
          {...(onAbrirEdicao
            ? {
                onEditar: (secao: SecaoDaEdicao) =>
                  onAbrirEdicao(ficha.colaboradorId, secao),
              }
            : {})}
          podeOperarEscala={podeOperarEscala}
          {...(onAbrirJornadas ? { onAbrirJornadas } : {})}
          servicoDeAusencias={servicoDeAusenciasDoServidor}
        />
      ) : null}
      {listagemMontada || !fichaAberta ? (
        <div className="pessoas-screen__conteudo" hidden={fichaAberta}>
          {/* T209 — a trilha fica só na barra superior (sem repetição).
              T215 — na página de Colaboradores (como a referência), sem a
              faixa: as outras visões abrem pela ficha e pela aba Escala de
              trabalho, e mostram a faixa para voltar. */}
          {mostrarFaixa ? (
            <div
              role="tablist"
              aria-label="Seções de Pessoas"
              className="pessoas-screen__tabs"
            >
              {abas.map((aba) => {
                const selecionada = aba.id === abaAtiva;
                return (
                  <button
                    key={aba.id}
                    type="button"
                    role="tab"
                    id={`pessoas-tab-${aba.id}`}
                    aria-selected={selecionada}
                    aria-controls={`pessoas-panel-${aba.id}`}
                    className={
                      selecionada
                        ? "evolli-aba pessoas-screen__tab pessoas-screen__tab--ativa"
                        : "evolli-aba pessoas-screen__tab"
                    }
                    onClick={() =>
                      trocarAbaDePessoas(aba.id, () =>
                        setSelecaoHistorico(null),
                      )
                    }
                  >
                    {aba.rotulo}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div
            {...(mostrarFaixa
              ? {
                  role: "tabpanel",
                  "aria-labelledby": `pessoas-tab-${definicaoAtiva.id}`,
                }
              : {})}
            id={`pessoas-panel-${definicaoAtiva.id}`}
            className="pessoas-screen__panel"
          >
            <AreaDeEdicao id={AREAS_DE_EDICAO.painelPessoas}>
              {abaAtiva === "colaboradores" ? (
                <ColaboradoresScreen
                  empresaAtiva={empresaAtiva}
                  {...(onNovaAdmissao ? { onNovaAdmissao } : {})}
                  {...(onImportarPlanilha ? { onImportarPlanilha } : {})}
                  {...(onImportarArquivo ? { onImportarArquivo } : {})}
                  {...(podeEditarFicha
                    ? { servicoDoOrganograma, podeEditarOrganograma: true }
                    : {})}
                  {...(onAbrirPoliticasDeFerias
                    ? { onPoliticasDeFerias: onAbrirPoliticasDeFerias }
                    : {})}
                  {...(onAbrirFicha ? { onAbrirFicha: abrirFicha } : {})}
                  {...(onAbrirEdicao && podeEditarFicha
                    ? {
                        // T215 — a página "Editar colaborador".
                        onEditarColaborador: (colaboradorId: string) => {
                          gatilhoDaFichaRef.current =
                            document.activeElement instanceof HTMLElement
                              ? document.activeElement
                              : null;
                          onAbrirEdicao(colaboradorId);
                        },
                      }
                    : {})}
                  atualizacao={atualizacaoDaListagem}
                  {...(listagem && onListagemChange
                    ? { estado: listagem, onEstadoChange: onListagemChange }
                    : {})}
                  podeOperarJornada={podeOperarJornada}
                  servicoDeAusencias={servicoDeAusenciasDoServidor}
                  podeRegistrarAusencia={podeEditarFicha}
                />
              ) : abaAtiva === "horario" ? (
                <PessoasHorarioScreen
                  podeOperar={podeOperarJornada}
                  {...(onAbrirFicha ? { onAbrirFicha: abrirFicha } : {})}
                />
              ) : abaAtiva === "historico_funcional" ? (
                <HistoricoFuncionalScreen
                  selecaoInicial={selecaoHistorico}
                  {...(onAbrirFicha ? { onAbrirFicha: abrirFicha } : {})}
                />
              ) : abaAtiva === "dados_contratuais" ? (
                <DadosContratuaisScreen
                  {...(onAbrirFicha ? { onAbrirFicha: abrirFicha } : {})}
                />
              ) : abaAtiva === "documentos" ? (
                <PessoasDocumentosScreen />
              ) : abaAtiva === "solicitacoes" ? (
                <SolicitacoesScreen />
              ) : abaAtiva === "beneficios" ? (
                <BeneficiosScreen />
              ) : abaAtiva === "dependentes" ? (
                <DependentesScreen />
              ) : (
                <AfastamentosScreen />
              )}
            </AreaDeEdicao>
          </div>
        </div>
      ) : null}
    </div>
  );
}
