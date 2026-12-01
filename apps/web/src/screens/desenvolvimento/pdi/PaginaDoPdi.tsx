/**
 * T218 — a página do PDI (`#/desenvolvimento/pdis/:pdiId`): cabeçalho com o
 * anel de progresso, o estado e o mês; "Mais ações", "Editar plano" e
 * "Registrar conversa"; quatro indicadores; e as abas Plano, Conversas,
 * Arquivos e Histórico.
 *
 * Toda ação aparece só quando a resposta do servidor a traz em `acoes`
 * (estado ∩ permissão ∩ só leitura do desligado, D4). Concluído e cancelado
 * ficam só para leitura; arquivado não tem ação. Toda mudança devolve o PDI
 * inteiro, que substitui o da tela.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type {
  AnexoDoPdi,
  Dia,
  PdiDetalhe,
  PontoDoPdi,
} from "../../../api/pdiClient";
import { ErroDoPdi } from "../../../api/pdiClient";
import { Button } from "../../../components/Button";
import { plural } from "../../../format/plural";
import { diaCivilDeHoje } from "../../../format/data";
import {
  AvisoFlutuante,
  type ConteudoDoAviso,
} from "../../../ui/AvisoFlutuante";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../ui/DropdownMenu";
import {
  IconeArquivar,
  IconeCancelar,
  IconeCalendario,
  IconeComentario,
  IconeCopiar,
  IconeDescer,
  IconeDesativar,
  IconeDocumento,
  IconeEditar,
  IconeEquipe,
  IconeMaisAcoes,
  IconeRemover,
  IconeRepetir,
  IconeTempo,
  IconeVisto,
  IconeVoltar,
} from "../../../ui/icones";
import { TabsList, TabsTrigger } from "../../../ui/Tabs";
import { AbaArquivosDoPdi, JanelaDeAnexar } from "./AbaArquivosDoPdi";
import {
  AbaConversasDoPdi,
  type FormularioDaConversa,
} from "./AbaConversasDoPdi";
import { AbaHistoricoDoPdi } from "./AbaHistoricoDoPdi";
import { AbaPlanoDoPdi } from "./AbaPlanoDoPdi";
import {
  AnelDeProgresso,
  EsqueletoDaPaginaDoPdi,
  ItemDoMenu,
  SeloDoEstado,
} from "./componentesDoPdi";
import { EditorDoPlano } from "./EditorDoPlano";
import {
  JanelaDeCancelar,
  JanelaDeConcluir,
  JanelaDeConfirmacao,
  JanelaDeDuplicar,
  JanelaDeEditarDados,
  JanelaDePausar,
  type DadosEditaveis,
} from "./JanelasDoPdi";
import {
  planoDoDetalhe,
  planoLocalParaEntrada,
  totalDePontos,
  type CategoriaLocal,
} from "./planoLocal";
import {
  dataCompleta,
  diaDoInstante,
  diaEMes,
  iniciais,
  planoParaEntrada,
  primeiroNome,
} from "./regrasDoPdi";
import { servicoDoPdiDoServidor, type ServicoDoPdi } from "./servicoDoPdi";
import { mensagensDoErro } from "./AssistenteDoPdi";
import { pdfDoPdi } from "../../../api/pdfDesenvolvimentoClient";
import { baixarArquivo } from "../../dashboard/exportacao";
import "./Pdi.css";

export type AbaDoPdi = "plano" | "conversas" | "arquivos" | "historico";

type Janela =
  | "editar"
  | "gestor"
  | "duplicar"
  | "pausar"
  | "retomar"
  | "concluir"
  | "cancelar"
  | "arquivar"
  | "excluir"
  | null;

export interface PaginaDoPdiProps {
  readonly tituloId: string;
  readonly pdiId: string;
  /** Volta para a lista do módulo (ou para onde o shell decidir). */
  readonly onVoltar: () => void;
  readonly rotuloVoltar?: string;
  readonly onAbrirPdi: (pdiId: string) => void;
  readonly onAbrirRascunho: (pdiId: string) => void;
  /**
   * P2-12: "Duplicar para outra pessoa" abre o assistente com a cópia (sem
   * ele, a janela de escolher a pessoa).
   */
  readonly onDuplicar?: (pdiId: string) => void;
  /**
   * Concluído com "criar o próximo": abre o assistente do próximo PDI (o
   * rascunho só nasce ao avançar a etapa 1, sem órfão ao desistir).
   */
  readonly onCriarProximo?: (anteriorId: string, colaboradorId: string) => void;
  readonly onAbrirFicha?: (colaboradorId: string) => void;
  readonly abaInicial?: AbaDoPdi;
  /**
   * Revisão T222: o que abre junto, pelo ⋯ da lista ("Registrar
   * acompanhamento" abre o registro da conversa).
   */
  readonly janelaInicial?: "concluir" | "acompanhamento";
  readonly servico?: ServicoDoPdi;
  readonly hoje?: Dia;
}

export function PaginaDoPdi({
  tituloId,
  pdiId,
  onVoltar,
  rotuloVoltar = "PDIs",
  onAbrirPdi,
  onAbrirRascunho,
  onDuplicar,
  onCriarProximo,
  onAbrirFicha,
  abaInicial = "plano",
  janelaInicial,
  servico = servicoDoPdiDoServidor,
  hoje = diaCivilDeHoje(),
}: PaginaDoPdiProps) {
  const base = useId();
  const [pdi, setPdi] = useState<PdiDetalhe | null>(null);
  const [falha, setFalha] = useState<"nao-encontrado" | "erro" | null>(null);
  const [aba, setAba] = useState<AbaDoPdi>(abaInicial);
  const [janela, setJanela] = useState<Janela>(
    janelaInicial === "concluir" ? "concluir" : null,
  );
  const abriuAcompanhamento = useRef(false);
  // "Registrar acompanhamento" (⋯ da lista): o registro abre uma vez.
  useEffect(() => {
    if (
      !pdi ||
      janelaInicial !== "acompanhamento" ||
      abriuAcompanhamento.current
    )
      return;
    abriuAcompanhamento.current = true;
    setFormulario({
      aba: "registrar",
      conversaId: pdi.proximaConversa?.id ?? null,
    });
    setAba("conversas");
  }, [pdi, janelaInicial]);
  const [ocupado, setOcupado] = useState(false);
  const [erroDaJanela, setErroDaJanela] = useState<string | null>(null);
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);
  const [anexarEm, setAnexarEm] = useState<PontoDoPdi | null>(null);
  const [removerAnexo, setRemoverAnexo] = useState<AnexoDoPdi | null>(null);
  const [excluirPonto, setExcluirPonto] = useState<PontoDoPdi | null>(null);
  const [formulario, setFormulario] = useState<FormularioDaConversa | null>(
    null,
  );
  const [editandoPlano, setEditandoPlano] = useState<CategoriaLocal[] | null>(
    null,
  );
  const [versao, setVersao] = useState(0);
  const [tentativa, setTentativa] = useState(0);
  const titulo = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    let vivo = true;
    setFalha(null);
    servico
      .obterPdi(pdiId)
      .then((d) => {
        if (vivo) setPdi(d);
      })
      .catch((erro: unknown) => {
        if (!vivo) return;
        const status = (erro as { status?: unknown } | null)?.status;
        setFalha(status === 404 || status === 403 ? "nao-encontrado" : "erro");
      });
    return () => {
      vivo = false;
    };
  }, [pdiId, servico, tentativa]);

  const avisar = useCallback(
    (a: Omit<ConteudoDoAviso, "id">) => setAviso({ ...a, id: Date.now() }),
    [],
  );

  /** T222 — o PDF do PDI, gerado no servidor (sem a nota privada). */
  const baixarPdf = async () => {
    try {
      const arquivo = await (servico.pdfDoPdi ?? pdfDoPdi)(pdiId);
      baixarArquivo(arquivo.blob, arquivo.nome, "application/pdf");
      avisar({ titulo: "PDF gerado" });
    } catch {
      avisar({ titulo: "Não foi possível gerar o PDF.", tom: "erro" });
    }
  };

  const atualizar = useCallback((d: PdiDetalhe) => {
    setPdi(d);
    setVersao((v) => v + 1);
  }, []);

  const abrirJanela = (j: Janela) => {
    setErroDaJanela(null);
    setJanela(j);
  };

  const executar = async (acao: () => Promise<void>, falhaPadrao: string) => {
    setOcupado(true);
    setErroDaJanela(null);
    try {
      await acao();
    } catch (erro) {
      const msg =
        erro instanceof ErroDoPdi && (erro.erros?.length || erro.codigo)
          ? mensagensDoErro(
              erro,
              pdi ? pdi.colaborador.nome.split(" ")[0]! : "a pessoa",
            ).join(" ")
          : falhaPadrao;
      setErroDaJanela(msg);
      avisar({ titulo: falhaPadrao, tom: "erro" });
    } finally {
      setOcupado(false);
    }
  };

  if (falha) {
    return (
      <div className="pdi-pagina-falha" role="alert">
        <h1 id={tituloId} tabIndex={-1} className="pdi-pagina-falha__titulo">
          {falha === "nao-encontrado"
            ? "PDI não encontrado"
            : "Não foi possível abrir o PDI"}
        </h1>
        <p>
          {falha === "nao-encontrado"
            ? "Ele não existe nesta empresa ou você não tem acesso a ele."
            : "Confira a conexão e tente de novo."}
        </p>
        <div className="pdi-acoes-linha">
          <Button type="button" variant="secondary" onClick={onVoltar}>
            Voltar
          </Button>
          {falha === "erro" ? (
            <Button
              type="button"
              variant="primary"
              onClick={() => setTentativa((t) => t + 1)}
            >
              Tentar de novo
            </Button>
          ) : null}
        </div>
      </div>
    );
  }
  if (!pdi) {
    return (
      <div className="pdi-pagina">
        <EsqueletoDaPaginaDoPdi rotulo="Carregando o PDI…" />
      </div>
    );
  }

  const acoes = new Set(pdi.acoes);
  const encerrado = pdi.estado === "concluido" || pdi.estado === "cancelado";
  const realizadas = pdi.conversas.filter(
    (c) => c.situacao === "realizada",
  ).length;
  const nomeDoPdi = pdi.titulo || "PDI sem título";
  const temMaisAcoes =
    acoes.has("editar_dados") ||
    acoes.has("pausar") ||
    acoes.has("retomar") ||
    acoes.has("concluir") ||
    acoes.has("cancelar") ||
    acoes.has("arquivar") ||
    acoes.has("desarquivar") ||
    acoes.has("excluir") ||
    pdi.permissoes.editar;

  // ---- ações ----
  const salvarDados = (d: Partial<DadosEditaveis>) =>
    void executar(async () => {
      const corpo = {
        ...(d.titulo !== undefined ? { titulo: d.titulo.trim() } : {}),
        ...(d.descricao !== undefined
          ? { descricao: d.descricao.trim() || null }
          : {}),
        ...(d.foco !== undefined ? { foco: d.foco } : {}),
        ...(d.cargoAlvoId !== undefined
          ? { cargoAlvoId: d.cargoAlvoId || null }
          : {}),
        ...(d.gestorResponsavelId !== undefined
          ? { gestorResponsavelId: d.gestorResponsavelId || null }
          : {}),
        ...(d.inicio !== undefined ? { inicio: d.inicio } : {}),
        ...(d.fim !== undefined ? { fim: d.fim } : {}),
        ...(d.cadencia !== undefined ? { cadencia: d.cadencia } : {}),
      };
      atualizar(await servico.alterarPdi(pdi.id, corpo));
      setJanela(null);
      avisar({
        titulo: janela === "gestor" ? "Gestor trocado" : "PDI atualizado",
      });
    }, "Não foi possível salvar as mudanças.");

  const transicao = (
    chamada: () => Promise<PdiDetalhe>,
    sucesso: string,
    falhaTexto: string,
    depois?: (d: PdiDetalhe) => void,
  ) =>
    void executar(async () => {
      const d = await chamada();
      atualizar(d);
      setJanela(null);
      avisar({ titulo: sucesso });
      depois?.(d);
    }, falhaTexto);

  /** P2-08: retomar não pede confirmação. */
  const desarquivar = () =>
    transicao(
      () =>
        (servico.desarquivarPdi ?? servicoDoPdiDoServidor.desarquivarPdi!)(
          pdi.id,
        ),
      "PDI desarquivado",
      "Não foi possível desarquivar o PDI.",
    );

  const retomar = () =>
    transicao(
      () => servico.retomarPdi(pdi.id),
      "PDI retomado",
      "Não foi possível retomar o PDI.",
    );

  const salvarPlano = () => {
    if (!editandoPlano) return;
    if (pdi.estado !== "rascunho" && totalDePontos(editandoPlano) === 0) {
      avisar({ titulo: "O PDI precisa de pelo menos um ponto.", tom: "erro" });
      return;
    }
    void executar(async () => {
      atualizar(
        await servico.gravarPlano(pdi.id, planoLocalParaEntrada(editandoPlano)),
      );
      setEditandoPlano(null);
      avisar({ titulo: "Plano salvo" });
    }, "Não foi possível salvar o plano.");
  };

  const confirmarExclusaoDoPonto = () => {
    if (!excluirPonto) return;
    const plano = planoParaEntrada(pdi.categorias);
    plano.categorias = plano.categorias.map((c) => ({
      ...c,
      pontos: (c.pontos ?? []).filter((p) => p.id !== excluirPonto.id),
    }));
    void executar(async () => {
      atualizar(await servico.gravarPlano(pdi.id, plano));
      setExcluirPonto(null);
      avisar({ titulo: "Ponto excluído" });
    }, "Não foi possível excluir o ponto.");
  };

  const confirmarRemocaoDoAnexo = () => {
    if (!removerAnexo) return;
    void executar(async () => {
      atualizar(await servico.removerAnexo(pdi.id, removerAnexo.id));
      setRemoverAnexo(null);
      avisar({ titulo: "Anexo removido" });
    }, "Não foi possível remover o anexo.");
  };

  const abrirFormulario = (f: FormularioDaConversa) => {
    setFormulario(f);
    setAba("conversas");
  };

  // ---- indicadores ----
  const indicadores =
    pdi.estado === "concluido" && pdi.conclusao
      ? [
          {
            rotulo: "Entregas",
            valor: `${pdi.entregaveis.concluidos} de ${pdi.entregaveis.total} concluídas`,
            icone: <IconeVisto tamanho={16} />,
          },
          {
            rotulo: "Concluído em",
            valor: dataCompleta(diaDoInstante(pdi.conclusao.concluidoEm)),
            icone: <IconeVisto tamanho={16} />,
          },
          {
            rotulo: "Resultado",
            valor: pdi.resultado
              ? `${pdi.resultado.atingidos} de ${plural(pdi.resultado.totalPontos, "ponto atingido", "pontos atingidos")}`
              : "—",
            icone: <IconeDocumento tamanho={16} />,
          },
          {
            rotulo: "Período",
            valor: `${dataCompleta(pdi.inicio)} a ${dataCompleta(pdi.fim)}`,
            icone: <IconeTempo tamanho={16} />,
          },
        ]
      : [
          {
            rotulo: "Entregas",
            valor: `${pdi.entregaveis.concluidos} de ${pdi.entregaveis.total} concluídas`,
            icone: <IconeVisto tamanho={16} />,
          },
          {
            rotulo: "Próxima entrega",
            valor: pdi.proximaEntrega
              ? `${diaEMes(pdi.proximaEntrega.prazo)} · ${pdi.proximaEntrega.titulo}`
              : "—",
            icone: <IconeDocumento tamanho={16} />,
          },
          pdi.estado === "pausado" && pdi.pausa
            ? {
                rotulo: "Retomada prevista",
                valor: pdi.pausa.retomadaPrevista
                  ? dataCompleta(pdi.pausa.retomadaPrevista)
                  : "Sem data",
                icone: <IconeRepetir tamanho={16} />,
              }
            : pdi.estado === "cancelado" && pdi.cancelamento
              ? {
                  rotulo: "Cancelado em",
                  valor: dataCompleta(
                    diaDoInstante(pdi.cancelamento.canceladoEm),
                  ),
                  icone: <IconeDesativar tamanho={16} />,
                }
              : {
                  rotulo: "Próxima conversa",
                  valor: pdi.proximaConversa
                    ? `${diaEMes(pdi.proximaConversa.data)} com ${primeiroNome(pdi.colaborador.nome)}`
                    : "—",
                  icone: <IconeCalendario tamanho={16} />,
                },
          {
            rotulo: "Período",
            valor: pdi.inicio
              ? `${dataCompleta(pdi.inicio)} a ${dataCompleta(pdi.fim)}`
              : "—",
            icone: <IconeTempo tamanho={16} />,
          },
        ];

  const faixa = pdi.arquivado
    ? `Arquivado em ${dataCompleta(diaDoInstante(pdi.arquivadoEm))}${pdi.arquivadoPor ? ` por ${pdi.arquivadoPor}` : ""}. Fica guardado e fora da lista; não aceita mudanças.`
    : pdi.estado === "concluido" && pdi.conclusao
      ? `Concluído em ${dataCompleta(diaDoInstante(pdi.conclusao.concluidoEm))}${pdi.conclusao.concluidoPor ? ` por ${pdi.conclusao.concluidoPor}` : ""}. O PDI fica só para leitura.`
      : pdi.estado === "cancelado" && pdi.cancelamento
        ? `${pdi.cancelamento.porDesligamento ? "Cancelado no desligamento da pessoa" : "Cancelado"} em ${dataCompleta(diaDoInstante(pdi.cancelamento.canceladoEm))}${pdi.cancelamento.canceladoPor ? ` por ${pdi.cancelamento.canceladoPor}` : ""}.${pdi.cancelamento.motivo && !pdi.cancelamento.porDesligamento ? ` Motivo: ${pdi.cancelamento.motivo}` : ""} O PDI fica só para leitura.`
        : pdi.estado === "pausado" && pdi.pausa
          ? `Pausado${pdi.pausa.pausadoEm ? ` em ${dataCompleta(diaDoInstante(pdi.pausa.pausadoEm))}` : ""}: ${pdi.pausa.motivo ?? ""}${pdi.pausa.retomadaPrevista ? ` · retomada prevista em ${dataCompleta(pdi.pausa.retomadaPrevista)}` : ""}. Prazos e lembretes param; entregas, conversas, comentários e anexos continuam.`
          : pdi.somenteLeitura
            ? "A pessoa não tem vínculo ativo. O PDI fica só para leitura."
            : pdi.estado === "rascunho"
              ? "Este PDI ainda é um rascunho."
              : null;

  const idPainel = (a: AbaDoPdi) => `${base}-painel-${a}`;
  const idAba = (a: AbaDoPdi) => `${base}-aba-${a}`;
  const abas: {
    id: AbaDoPdi;
    rotulo: string;
    qtd?: number;
    icone: React.ReactNode;
  }[] = [
    {
      id: "plano",
      rotulo: "Plano",
      qtd: pdi.pontos,
      icone: <IconeDocumento tamanho={16} />,
    },
    {
      id: "conversas",
      rotulo: "Conversas",
      qtd: realizadas,
      icone: <IconeComentario tamanho={16} />,
    },
    {
      id: "arquivos",
      rotulo: "Arquivos",
      qtd: pdi.anexos.length,
      icone: <IconeDocumento tamanho={16} />,
    },
    {
      id: "historico",
      rotulo: "Histórico",
      icone: <IconeTempo tamanho={16} />,
    },
  ];

  return (
    <div className="pdi-pagina">
      <button type="button" className="pdi-voltar" onClick={onVoltar}>
        <span className="pdi-voltar__icone" aria-hidden="true">
          <IconeVoltar tamanho={16} />
        </span>
        {rotuloVoltar}
      </button>

      <header className="pdi-cabecalho">
        <span className="pdi-cabecalho__faixa" aria-hidden="true" />
        <div className="pdi-cabecalho__linha">
          <span className="pdi-cabecalho__avatar">
            <AnelDeProgresso
              valor={pdi.progresso}
              tamanho={88}
              espessura={5}
              rotulo="Progresso do PDI"
            >
              <span className="pdi-cabecalho__iniciais">
                {iniciais(pdi.colaborador.nome)}
              </span>
            </AnelDeProgresso>
            <span className="pdi-cabecalho__pct" aria-hidden="true">
              {pdi.progresso}%
            </span>
          </span>
          <div className="pdi-cabecalho__textos">
            <div className="pdi-cabecalho__titulo-linha">
              <h1
                id={tituloId}
                ref={titulo}
                tabIndex={-1}
                className="pdi-cabecalho__titulo"
                title={nomeDoPdi}
              >
                {nomeDoPdi}
              </h1>
              <SeloDoEstado estado={pdi.estado} arquivado={pdi.arquivado} />
              {pdi.estado !== "pausado" && pdi.mesAtual && pdi.duracaoMeses ? (
                <span className="pdi-cabecalho__mes">
                  Mês {pdi.mesAtual} de {pdi.duracaoMeses}
                </span>
              ) : null}
            </div>
            <p
              className="pdi-cabecalho__linha-pessoa"
              title={[
                pdi.colaborador.nome,
                pdi.cargoAtual?.nome,
                `gestor: ${pdi.gestorResponsavel?.nome ?? "sem gestor responsável"}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              {onAbrirFicha ? (
                <button
                  type="button"
                  className="pdi-link pdi-link--forte"
                  onClick={() => onAbrirFicha(pdi.colaborador.id)}
                >
                  {pdi.colaborador.nome}
                </button>
              ) : (
                <strong>{pdi.colaborador.nome}</strong>
              )}
              {pdi.cargoAtual ? <span> · {pdi.cargoAtual.nome}</span> : null}
              <span>
                {" "}
                · gestor:{" "}
                {pdi.gestorResponsavel?.nome ?? "sem gestor responsável"}
              </span>
            </p>
          </div>
          <div className="pdi-cabecalho__acoes">
            {temMaisAcoes ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="pdi-icone-botao pdi-icone-botao--borda"
                    aria-label="Mais ações"
                  >
                    <IconeMaisAcoes tamanho={18} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {/* Rodada final T222 (item 2): a ordem da referência. */}
                  {acoes.has("editar_dados") ? (
                    <ItemDoMenu
                      icone={<IconeEditar tamanho={16} />}
                      onSelect={() => abrirJanela("editar")}
                      titulo="Editar PDI"
                      descricao="Título, descrição, foco, período e cadência."
                    />
                  ) : null}
                  {pdi.permissoes.editar && pdi.estado !== "rascunho" ? (
                    <ItemDoMenu
                      icone={<IconeCopiar tamanho={16} />}
                      onSelect={() =>
                        onDuplicar
                          ? onDuplicar(pdi.id)
                          : abrirJanela("duplicar")
                      }
                      titulo="Duplicar para outra pessoa"
                      descricao="Copia o plano para um rascunho novo."
                    />
                  ) : null}
                  {pdi.estado !== "rascunho" ? (
                    <ItemDoMenu
                      icone={<IconeDocumento tamanho={16} />}
                      onSelect={() => void baixarPdf()}
                      titulo="Baixar PDF"
                      descricao="Sem a nota privada."
                    />
                  ) : null}
                  {acoes.has("editar_dados") ? (
                    <ItemDoMenu
                      icone={<IconeEquipe tamanho={16} />}
                      onSelect={() => abrirJanela("gestor")}
                      titulo="Trocar gestor"
                      descricao="Quem conduz as conversas deste PDI."
                    />
                  ) : null}
                  {acoes.has("pausar") ||
                  acoes.has("retomar") ||
                  acoes.has("concluir") ? (
                    <DropdownMenuSeparator />
                  ) : null}
                  {acoes.has("pausar") ? (
                    <ItemDoMenu
                      icone={<IconeDesativar tamanho={16} />}
                      onSelect={() => abrirJanela("pausar")}
                      titulo="Pausar PDI"
                      descricao="Prazos e lembretes param; dá para retomar."
                    />
                  ) : null}
                  {acoes.has("retomar") ? (
                    <ItemDoMenu
                      icone={<IconeRepetir tamanho={16} />}
                      onSelect={retomar}
                      titulo="Retomar PDI"
                      descricao="Volta a contar prazos e lembretes."
                    />
                  ) : null}
                  {acoes.has("concluir") ? (
                    <ItemDoMenu
                      icone={<IconeVisto tamanho={16} />}
                      onSelect={() => abrirJanela("concluir")}
                      titulo="Concluir PDI"
                      descricao="Resultado por ponto e aprendizados."
                    />
                  ) : null}
                  {pdi.permissoes.editar ? <DropdownMenuSeparator /> : null}
                  {acoes.has("cancelar") ? (
                    <ItemDoMenu
                      icone={<IconeCancelar tamanho={16} />}
                      perigo
                      onSelect={() => abrirJanela("cancelar")}
                      titulo="Cancelar PDI"
                      descricao="Encerra sem resultado; fica no histórico."
                    />
                  ) : null}
                  {acoes.has("desarquivar") ? (
                    <ItemDoMenu
                      icone={<IconeArquivar tamanho={16} />}
                      onSelect={desarquivar}
                      titulo="Desarquivar"
                      descricao="Volta à lista com o status de antes."
                    />
                  ) : pdi.permissoes.editar && pdi.estado !== "rascunho" ? (
                    <ItemDoMenu
                      icone={<IconeArquivar tamanho={16} />}
                      disabled={!acoes.has("arquivar")}
                      onSelect={() => abrirJanela("arquivar")}
                      titulo="Arquivar"
                      descricao={
                        acoes.has("arquivar")
                          ? "Sai da lista e continua guardado."
                          : "Só para PDI concluído ou cancelado."
                      }
                    />
                  ) : null}
                  {acoes.has("excluir") ? (
                    <ItemDoMenu
                      icone={<IconeRemover tamanho={16} />}
                      perigo
                      onSelect={() => abrirJanela("excluir")}
                      titulo="Excluir rascunho"
                      descricao="Apaga o rascunho e os anexos dele."
                    />
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {pdi.estado === "rascunho" && acoes.has("editar_dados") ? (
              <Button
                type="button"
                variant="primary"
                onClick={() => onAbrirRascunho(pdi.id)}
              >
                Continuar no assistente
              </Button>
            ) : null}
            {acoes.has("editar_plano") && pdi.estado !== "rascunho" ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setEditandoPlano(planoDoDetalhe(pdi.categorias));
                  setAba("plano");
                }}
              >
                <IconeEditar tamanho={16} />
                Editar plano
              </Button>
            ) : null}
            {acoes.has("conversar") ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="evolli-button evolli-button--primary"
                  >
                    <IconeComentario tamanho={16} />
                    Registrar conversa
                    <IconeDescer tamanho={14} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <ItemDoMenu
                    icone={<IconeComentario tamanho={16} />}
                    onSelect={() =>
                      abrirFormulario({
                        aba: "registrar",
                        conversaId: pdi.proximaConversa?.id ?? null,
                      })
                    }
                    titulo="Registrar agora"
                    descricao="Anota o que foi conversado hoje ou antes."
                  />
                  <ItemDoMenu
                    icone={<IconeCalendario tamanho={16} />}
                    onSelect={() => abrirFormulario({ aba: "agendar" })}
                    titulo="Agendar conversa"
                    descricao="Marca uma data fora da cadência."
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>
        <dl className="pdi-indicadores">
          {indicadores.map((i) => (
            <div key={i.rotulo} className="pdi-indicador">
              <span className="pdi-indicador__icone" aria-hidden="true">
                {i.icone}
              </span>
              <span className="pdi-indicador__textos">
                <dt>{i.rotulo}</dt>
                <dd title={i.valor}>{i.valor}</dd>
              </span>
            </div>
          ))}
        </dl>
      </header>

      {faixa ? (
        <p
          className={
            encerrado || pdi.arquivado
              ? "pdi-faixa-estado pdi-faixa-estado--encerrado"
              : "pdi-faixa-estado"
          }
          role="status"
        >
          {faixa}
          {pdi.estado === "pausado" && acoes.has("retomar") ? (
            <>
              {" "}
              <Button
                type="button"
                variant="secondary"
                className="pdi-faixa-estado__acao"
                onClick={retomar}
              >
                <IconeRepetir tamanho={16} />
                Retomar PDI
              </Button>
            </>
          ) : null}
          {pdi.proximoPdiId ? (
            <>
              {" "}
              <button
                type="button"
                className="pdi-link"
                onClick={() => onAbrirPdi(pdi.proximoPdiId!)}
              >
                Ver o próximo PDI
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {pdi.conclusao?.aprendizados ? (
        <section
          className="pdi-cartao pdi-aprendizados"
          aria-label="Aprendizados"
        >
          <h2 className="pdi-cartao__titulo">Aprendizados</h2>
          <p>{pdi.conclusao.aprendizados}</p>
        </section>
      ) : null}

      <TabsList label="Seções do PDI" className="pdi-abas">
        {abas.map((a) => (
          <TabsTrigger
            key={a.id}
            id={idAba(a.id)}
            selected={aba === a.id}
            controls={idPainel(a.id)}
            className="pdi-aba"
            onClick={() => setAba(a.id)}
          >
            <span className="pdi-aba__icone" aria-hidden="true">
              {a.icone}
            </span>
            {a.rotulo}
            {a.qtd ? <span className="pdi-aba__qtd">{a.qtd}</span> : null}
          </TabsTrigger>
        ))}
      </TabsList>

      <div
        id={idPainel(aba)}
        role="tabpanel"
        aria-labelledby={idAba(aba)}
        className="pdi-painel"
      >
        {aba === "plano" ? (
          editandoPlano ? (
            <section className="pdi-editar-plano" aria-label="Editar plano">
              <EditorDoPlano
                plano={editandoPlano}
                onMudar={setEditandoPlano}
                aviso="Mudanças nos pontos e entregáveis ficam no histórico. Entregáveis mantidos guardam o estado e os comentários."
              />
              <div className="pdi-rodape-fixo">
                <span className="pdi-ajuda">Alterações não salvas.</span>
                <Button
                  type="button"
                  variant="subtle"
                  disabled={ocupado}
                  onClick={() => setEditandoPlano(null)}
                >
                  Descartar
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={ocupado}
                  onClick={salvarPlano}
                >
                  Salvar plano
                </Button>
              </div>
            </section>
          ) : (
            <AbaPlanoDoPdi
              pdi={pdi}
              servico={servico}
              hoje={hoje}
              onAtualizar={atualizar}
              onAviso={avisar}
              onAnexar={setAnexarEm}
              onRemoverAnexo={setRemoverAnexo}
              onEditarPlano={() =>
                setEditandoPlano(planoDoDetalhe(pdi.categorias))
              }
              onExcluirPonto={setExcluirPonto}
              onEditarDados={() => abrirJanela("editar")}
            />
          )
        ) : aba === "conversas" ? (
          <AbaConversasDoPdi
            pdi={pdi}
            servico={servico}
            hoje={hoje}
            formulario={formulario}
            onFormulario={setFormulario}
            onAtualizar={atualizar}
            onAviso={avisar}
          />
        ) : aba === "arquivos" ? (
          <AbaArquivosDoPdi pdi={pdi} onRemover={setRemoverAnexo} />
        ) : (
          <AbaHistoricoDoPdi pdiId={pdi.id} servico={servico} versao={versao} />
        )}
      </div>

      {/* ---- janelas ---- */}
      <JanelaDeEditarDados
        aberto={janela === "editar" || janela === "gestor"}
        somenteGestor={janela === "gestor"}
        pdi={pdi}
        buscarPessoas={servico.buscarPessoasAtivas}
        buscarCargos={servico.buscarCargosAtivos}
        ocupado={ocupado}
        erro={erroDaJanela}
        onConfirmar={salvarDados}
        onFechar={() => setJanela(null)}
      />
      <JanelaDeDuplicar
        aberto={janela === "duplicar"}
        pdi={pdi}
        buscarPessoas={servico.buscarPessoasAtivas}
        ocupado={ocupado}
        onConfirmar={(colaboradorId) =>
          void executar(async () => {
            const novo = await servico.duplicarPdi(pdi.id, colaboradorId);
            setJanela(null);
            avisar({
              titulo: "PDI duplicado",
              texto: "O rascunho novo abre no assistente.",
            });
            onAbrirRascunho(novo.id);
          }, "Não foi possível duplicar o PDI.")
        }
        onFechar={() => setJanela(null)}
      />
      <JanelaDePausar
        aberto={janela === "pausar"}
        hoje={hoje}
        ocupado={ocupado}
        onConfirmar={(motivo, retomada) =>
          transicao(
            () =>
              servico.pausarPdi(pdi.id, {
                motivo,
                ...(retomada ? { retomadaPrevista: retomada } : {}),
              }),
            "PDI pausado",
            "Não foi possível pausar o PDI.",
          )
        }
        onFechar={() => setJanela(null)}
      />
      <JanelaDeConcluir
        aberto={janela === "concluir"}
        pdi={pdi}
        ocupado={ocupado}
        onConfirmar={({ criarProximo, ...r }) =>
          transicao(
            () => servico.concluirPdi(pdi.id, r),
            "PDI concluído",
            "Não foi possível concluir o PDI.",
            (d) => {
              if (criarProximo && onCriarProximo)
                onCriarProximo(d.id, d.colaborador.id);
            },
          )
        }
        onFechar={() => setJanela(null)}
      />
      <JanelaDeCancelar
        aberto={janela === "cancelar"}
        tituloDoPdi={pdi.titulo}
        rascunho={pdi.estado === "rascunho"}
        emAberto={pdi.entregaveis.pendentes + pdi.entregaveis.paraConferir}
        ocupado={ocupado}
        onConfirmar={(entrada) =>
          transicao(
            () => servico.cancelarPdi(pdi.id, entrada),
            "PDI cancelado",
            "Não foi possível cancelar o PDI.",
          )
        }
        onFechar={() => setJanela(null)}
      />
      <JanelaDeConfirmacao
        aberto={janela === "arquivar"}
        titulo="Arquivar este PDI?"
        descricao="Ele sai da lista e continua guardado no histórico da pessoa, só para leitura."
        rotulo="Arquivar"
        ocupado={ocupado}
        onConfirmar={() =>
          transicao(
            () => servico.arquivarPdi(pdi.id),
            "PDI arquivado",
            "Não foi possível arquivar o PDI.",
          )
        }
        onFechar={() => setJanela(null)}
      />
      <JanelaDeConfirmacao
        aberto={janela === "excluir"}
        titulo="Excluir este rascunho?"
        descricao="O rascunho e os anexos dele são apagados. Não dá para desfazer pela tela; fica uma cópia no backup do sistema."
        rotulo="Excluir rascunho"
        destrutiva
        ocupado={ocupado}
        onConfirmar={() =>
          void executar(async () => {
            await servico.excluirPdi(pdi.id);
            setJanela(null);
            onVoltar();
          }, "Não foi possível excluir o rascunho.")
        }
        onFechar={() => setJanela(null)}
      />
      <JanelaDeConfirmacao
        aberto={excluirPonto !== null}
        titulo="Excluir este ponto?"
        descricao={
          excluirPonto
            ? `“${excluirPonto.titulo}” sai do plano com os entregáveis, os comentários e os anexos dele.`
            : ""
        }
        rotulo="Excluir ponto"
        destrutiva
        ocupado={ocupado}
        onConfirmar={confirmarExclusaoDoPonto}
        onFechar={() => setExcluirPonto(null)}
      />
      <JanelaDeConfirmacao
        aberto={removerAnexo !== null}
        titulo="Remover este anexo?"
        descricao={removerAnexo ? `“${removerAnexo.nome}” sai do ponto.` : ""}
        rotulo="Remover"
        destrutiva
        ocupado={ocupado}
        onConfirmar={confirmarRemocaoDoAnexo}
        onFechar={() => setRemoverAnexo(null)}
      />
      <JanelaDeAnexar
        pdi={pdi}
        ponto={anexarEm}
        servico={servico}
        onFechar={() => setAnexarEm(null)}
        onAtualizar={atualizar}
        onAviso={avisar}
      />
      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </div>
  );
}
