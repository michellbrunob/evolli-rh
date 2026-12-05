import {
  Background,
  type Connection,
  Controls,
  type Edge,
  MiniMap,
  type NodeChange,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  type MouseEvent as EventoDeMouse,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  motivoDaRecusaDoGestor,
  type OrganogramaApi,
  type PessoaDoOrganogramaApi,
  type ServicoDoOrganograma,
} from "../../../api/organogramaClient";
import { Button } from "../../../ui";
import {
  AvisoFlutuante,
  type ConteudoDoAviso,
} from "../../../ui/AvisoFlutuante";
import {
  IconeEditar,
  IconeTelaCheia,
  IconeTentarDeNovo,
} from "../../../ui/icones";
import {
  CartaoDoOrganograma,
  type DadosDoCartao,
  type NoDoCartao,
} from "./CartaoDoOrganograma";
import {
  formariaCiclo,
  montarQuadro,
  type Posicao,
} from "./regrasDoOrganograma";
import { SeletorDeGestor } from "./SeletorDeGestor";
import "./OrganogramaAba.css";

const TIPOS_DE_NO = { cartao: CartaoDoOrganograma };

/** Os textos de acessibilidade do quadro, em português. */
const ROTULOS_DO_QUADRO = {
  "node.a11yDescription.default":
    "Pressione Enter ou Espaço para selecionar o cartão. Com ele selecionado, as setas movem o cartão.",
  "node.a11yDescription.keyboardDisabled":
    "Pressione Enter ou Espaço para selecionar o cartão.",
  "node.a11yDescription.ariaLiveMessage": ({
    direction,
    x,
    y,
  }: {
    direction: string;
    x: number;
    y: number;
  }) => `Cartão movido para ${direction}. Posição: ${x}, ${y}.`,
  "edge.a11yDescription.default":
    "Pressione Enter ou Espaço para selecionar a ligação.",
  "controls.ariaLabel": "Controles do quadro",
  "controls.zoomIn.ariaLabel": "Aproximar",
  "controls.zoomOut.ariaLabel": "Afastar",
  "controls.fitView.ariaLabel": "Ajustar à tela",
  "controls.interactive.ariaLabel": "Travar o quadro",
  "minimap.ariaLabel": "Minimapa do organograma",
  "handle.ariaLabel": "Ponto de ligação",
} as const;

type Estado =
  | { readonly tipo: "carregando" }
  | { readonly tipo: "erro" }
  | { readonly tipo: "pronto"; readonly dados: OrganogramaApi };

/** A ligação clicada em edição, com o ponto do clique (no quadro). */
interface LigacaoClicada {
  readonly gestor: PessoaDoOrganogramaApi;
  readonly subordinado: PessoaDoOrganogramaApi;
  readonly x: number;
  readonly y: number;
}

export interface OrganogramaAbaProps {
  readonly servico: ServicoDoOrganograma;
  /** RH, DP e master técnico editam (o servidor confere de novo). */
  readonly podeEditar: boolean;
}

/**
 * T230 — a aba Organograma de Colaboradores: a árvore das pessoas com vínculo
 * ativo na empresa ativa, montada pelo gestor direto. Quem edita entra no
 * modo de edição (tela cheia): arrasta cartões (posição gravada), liga a
 * bolinha de baixo do gestor à de cima do subordinado, remove uma ligação
 * clicando nela e abre o seletor de gestor com duplo clique.
 */
export function OrganogramaAba(props: OrganogramaAbaProps) {
  return (
    <ReactFlowProvider>
      <QuadroDoOrganograma {...props} />
    </ReactFlowProvider>
  );
}

function QuadroDoOrganograma({ servico, podeEditar }: OrganogramaAbaProps) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [editando, setEditando] = useState(false);
  const [telaCheia, setTelaCheia] = useState(false);
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);
  const [seletorDe, setSeletorDe] = useState<PessoaDoOrganogramaApi | null>(
    null,
  );
  const [salvandoGestor, setSalvandoGestor] = useState(false);
  const [ligacaoClicada, setLigacaoClicada] = useState<LigacaoClicada | null>(
    null,
  );
  const [nos, setNos] = useState<NoDoCartao[]>([]);
  const contadorDeAvisos = useRef(0);
  const quadroRef = useRef<HTMLDivElement | null>(null);
  const cancelarDaLigacaoRef = useRef<HTMLButtonElement | null>(null);
  const fluxo = useReactFlow();

  const avisar = useCallback((titulo: string, tom?: "erro") => {
    contadorDeAvisos.current += 1;
    setAviso({
      id: contadorDeAvisos.current,
      titulo,
      ...(tom ? { tom } : {}),
    });
  }, []);

  const carregar = useCallback(() => {
    setEstado({ tipo: "carregando" });
    servico.consultar().then(
      (dados) => setEstado({ tipo: "pronto", dados }),
      () => setEstado({ tipo: "erro" }),
    );
  }, [servico]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const pessoas = useMemo(
    () => (estado.tipo === "pronto" ? estado.dados.pessoas : []),
    [estado],
  );

  /** Troca as pessoas do quadro (depois de uma gravação aceita). */
  const atualizarPessoas = useCallback(
    (
      mudar: (
        lista: readonly PessoaDoOrganogramaApi[],
      ) => PessoaDoOrganogramaApi[],
    ) => {
      setEstado((atual) =>
        atual.tipo === "pronto"
          ? {
              tipo: "pronto",
              dados: { ...atual.dados, pessoas: mudar(atual.dados.pessoas) },
            }
          : atual,
      );
    },
    [],
  );

  const gravarGestor = useCallback(
    async (
      colaboradorId: string,
      gestorId: string | null,
      sucesso: string,
    ): Promise<boolean> => {
      try {
        await servico.definirGestor(colaboradorId, gestorId);
      } catch (erro) {
        avisar(
          motivoDaRecusaDoGestor(erro) === "ciclo"
            ? "Não é possível criar um ciclo na hierarquia"
            : "Erro ao atualizar gestor",
          "erro",
        );
        return false;
      }
      atualizarPessoas((lista) =>
        lista.map((p) => (p.id === colaboradorId ? { ...p, gestorId } : p)),
      );
      avisar(sucesso);
      return true;
    },
    [servico, avisar, atualizarPessoas],
  );

  const trocarSelo = useCallback(
    async (pessoa: PessoaDoOrganogramaApi, ocultar: boolean) => {
      try {
        await servico.definirSeloGestor(pessoa.id, ocultar);
      } catch {
        avisar("Não foi possível alterar a tag de gestor", "erro");
        return;
      }
      atualizarPessoas((lista) =>
        lista.map((p) =>
          p.id === pessoa.id ? { ...p, ocultarSeloGestor: ocultar } : p,
        ),
      );
      avisar(ocultar ? "Tag de gestor removida" : "Marcado como gestor");
    },
    [servico, avisar, atualizarPessoas],
  );

  // Os cartões seguem as pessoas; o arraste mexe só na posição local até
  // soltar (aí grava).
  const quadro = useMemo(() => montarQuadro(pessoas), [pessoas]);
  useEffect(() => {
    setNos(
      quadro.cartoes.map((c) => ({
        id: c.pessoa.id,
        type: "cartao",
        position: c.posicao,
        data: {
          pessoa: c.pessoa,
          nivel: c.nivel,
          temSubordinados: c.temSubordinados,
          editando,
          podeEditar,
          onSelecionarGestor: setSeletorDe,
          onSeloGestor: (p, ocultar) => void trocarSelo(p, ocultar),
        } satisfies DadosDoCartao,
      })),
    );
  }, [quadro, editando, podeEditar, trocarSelo]);

  const ligacoes = useMemo<Edge[]>(
    () =>
      quadro.ligacoes.map((l) => ({
        id: l.id,
        source: l.gestorId,
        target: l.subordinadoId,
        type: "step",
        className: "organograma__ligacao",
        focusable: editando,
      })),
    [quadro, editando],
  );

  // Grava as posições finais: as do arraste (um cartão ou um grupo) e as das
  // setas do teclado. Falhou uma? Volta tudo à posição que o servidor tem.
  const gravarPosicoes = useCallback(
    async (movidos: readonly { id: string; posicao: Posicao }[]) => {
      if (movidos.length === 0) return;
      const gravados: { id: string; posicao: Posicao }[] = [];
      let falhou = false;
      for (const { id, posicao } of movidos) {
        try {
          await servico.definirPosicao(id, posicao);
          gravados.push({ id, posicao });
        } catch {
          falhou = true;
        }
      }
      if (falhou) avisar("Não foi possível salvar a nova posição", "erro");
      const porId = new Map(gravados.map((g) => [g.id, g.posicao]));
      atualizarPessoas((lista) =>
        lista.map((p) => {
          const posicao = porId.get(p.id);
          return posicao ? { ...p, posicao } : p;
        }),
      );
    },
    [servico, avisar, atualizarPessoas],
  );

  const aoMudarNos = useCallback(
    (mudancas: NodeChange<NoDoCartao>[]) => {
      setNos((atuais) => applyNodeChanges(mudancas, atuais));
      // `dragging: false` com posição = fim do arraste ou passo das setas.
      const finais = mudancas.flatMap((m) =>
        m.type === "position" && m.dragging === false && m.position
          ? [
              {
                id: m.id,
                posicao: {
                  x: Math.round(m.position.x),
                  y: Math.round(m.position.y),
                },
              },
            ]
          : [],
      );
      void gravarPosicoes(finais);
    },
    [gravarPosicoes],
  );

  const aoLigar = useCallback(
    (conexao: Connection) => {
      const gestorId = conexao.source;
      const subordinadoId = conexao.target;
      if (!gestorId || !subordinadoId) return;
      if (gestorId === subordinadoId) {
        avisar("Um colaborador não pode ser gestor de si mesmo", "erro");
        return;
      }
      if (formariaCiclo(pessoas, subordinadoId, gestorId)) {
        avisar("Não é possível criar um ciclo na hierarquia", "erro");
        return;
      }
      void gravarGestor(subordinadoId, gestorId, "Hierarquia atualizada");
    },
    [pessoas, avisar, gravarGestor],
  );

  const aoClicarLigacao = useCallback(
    (evento: EventoDeMouse, ligacao: Edge) => {
      if (!editando) return;
      const gestor = pessoas.find((p) => p.id === ligacao.source);
      const subordinado = pessoas.find((p) => p.id === ligacao.target);
      if (!gestor || !subordinado) return;
      const caixa = quadroRef.current?.getBoundingClientRect();
      setLigacaoClicada({
        gestor,
        subordinado,
        x: evento.clientX - (caixa?.left ?? 0),
        y: evento.clientY - (caixa?.top ?? 0),
      });
    },
    [editando, pessoas],
  );

  useEffect(() => {
    if (ligacaoClicada) cancelarDaLigacaoRef.current?.focus();
  }, [ligacaoClicada]);

  async function removerLigacao() {
    if (!ligacaoClicada) return;
    const { subordinado } = ligacaoClicada;
    setLigacaoClicada(null);
    await gravarGestor(subordinado.id, null, "Conexão removida");
  }

  async function salvarGestorDoSeletor(gestorId: string | null) {
    if (!seletorDe) return;
    setSalvandoGestor(true);
    const ok = await gravarGestor(
      seletorDe.id,
      gestorId,
      "Gestor atualizado com sucesso!",
    );
    setSalvandoGestor(false);
    if (ok) setSeletorDe(null);
  }

  async function reorganizar() {
    try {
      await servico.reorganizar();
    } catch {
      avisar("Não foi possível reorganizar o layout", "erro");
      return;
    }
    atualizarPessoas((lista) => lista.map((p) => ({ ...p, posicao: null })));
    avisar("Layout reorganizado automaticamente");
    // Depois que os cartões assumem o layout novo.
    requestAnimationFrame(() => void fluxo.fitView({ padding: 0.2 }));
  }

  function entrarNaEdicao() {
    setEditando(true);
    setTelaCheia(true);
  }

  function concluirEdicao() {
    setEditando(false);
    setTelaCheia(false);
    setLigacaoClicada(null);
  }

  // Esc sai da tela cheia (fora da edição) e fecha a pergunta da ligação.
  useEffect(() => {
    if (!telaCheia && !ligacaoClicada) return;
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key !== "Escape" || evento.defaultPrevented) return;
      if (ligacaoClicada) {
        setLigacaoClicada(null);
        return;
      }
      if (!editando && seletorDe === null) setTelaCheia(false);
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [telaCheia, ligacaoClicada, editando, seletorDe]);

  // Ao entrar e sair da tela cheia, o quadro muda de tamanho: reenquadra.
  useEffect(() => {
    if (estado.tipo !== "pronto") return;
    const quadro = requestAnimationFrame(
      () => void fluxo.fitView({ padding: 0.2 }),
    );
    return () => cancelAnimationFrame(quadro);
  }, [telaCheia, estado.tipo, fluxo]);

  if (estado.tipo === "carregando") {
    return (
      <div className="organograma__estado" role="status">
        Carregando organograma...
      </div>
    );
  }
  if (estado.tipo === "erro") {
    return (
      <div className="organograma__estado" role="alert">
        <p>Não foi possível carregar o organograma.</p>
        <Button variant="secondary" onClick={carregar}>
          Tentar novamente
        </Button>
      </div>
    );
  }
  if (estado.dados.empresaId === null) {
    return (
      <div className="organograma__estado">
        Escolha uma empresa no topo da tela para ver o organograma.
      </div>
    );
  }
  if (pessoas.length === 0) {
    return (
      <div className="organograma__estado">
        Nenhum colaborador ativo nesta empresa.
      </div>
    );
  }

  const foraDaArvore = estado.dados.gestorForaDoOrganograma;
  return (
    <section
      className={
        telaCheia ? "organograma organograma--tela-cheia" : "organograma"
      }
      aria-label="Organograma"
    >
      {editando ? (
        <div className="organograma__faixa-edicao">
          <p className="organograma__instrucoes">
            <strong>Modo de edição ativo</strong> — arraste os cartões para
            reorganizar. Para mudar a hierarquia, arraste a bolinha inferior de
            um gestor até a bolinha superior do subordinado. Duplo clique abre o
            seletor de gestor.
          </p>
          <div className="organograma__acoes">
            <Button variant="secondary" onClick={() => void reorganizar()}>
              <IconeTentarDeNovo tamanho={18} />
              Reorganizar automaticamente
            </Button>
            <Button variant="primary" onClick={concluirEdicao}>
              Concluir edição
            </Button>
          </div>
        </div>
      ) : (
        <div className="organograma__barra">
          {foraDaArvore > 0 ? (
            <p className="organograma__aviso">
              {foraDaArvore === 1
                ? "1 pessoa tem o gestor direto fora do organograma (desligado, desativado ou de outra empresa) e aparece sem gestor."
                : `${foraDaArvore} pessoas têm o gestor direto fora do organograma (desligado, desativado ou de outra empresa) e aparecem sem gestor.`}
            </p>
          ) : (
            <span />
          )}
          <div className="organograma__acoes">
            {podeEditar ? (
              <Button variant="secondary" onClick={entrarNaEdicao}>
                <IconeEditar tamanho={18} />
                Editar organograma
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => setTelaCheia((t) => !t)}>
              <IconeTelaCheia tamanho={18} />
              {telaCheia ? "Sair da tela cheia" : "Tela cheia"}
            </Button>
          </div>
        </div>
      )}
      <div className="organograma__quadro" ref={quadroRef}>
        <ReactFlow<NoDoCartao, Edge>
          nodes={nos}
          edges={ligacoes}
          nodeTypes={TIPOS_DE_NO}
          onNodesChange={aoMudarNos}
          onConnect={aoLigar}
          onEdgeClick={aoClicarLigacao}
          onPaneClick={() => setLigacaoClicada(null)}
          nodesDraggable={editando}
          nodesConnectable={editando}
          elementsSelectable={editando}
          edgesFocusable={editando}
          zoomOnDoubleClick={false}
          deleteKeyCode={null}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.1}
          proOptions={{ hideAttribution: true }}
          ariaLabelConfig={ROTULOS_DO_QUADRO}
        >
          <Background gap={20} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable />
        </ReactFlow>
        {ligacaoClicada ? (
          <div
            className="organograma__pergunta"
            role="dialog"
            aria-label="Remover conexão"
            style={{ left: ligacaoClicada.x, top: ligacaoClicada.y }}
          >
            <p>
              Remover conexão entre {ligacaoClicada.gestor.nome} e{" "}
              {ligacaoClicada.subordinado.nome}?
            </p>
            <div className="organograma__pergunta-acoes">
              <Button
                ref={cancelarDaLigacaoRef}
                variant="secondary"
                onClick={() => setLigacaoClicada(null)}
              >
                Cancelar
              </Button>
              <Button variant="danger" onClick={() => void removerLigacao()}>
                Excluir conexão
              </Button>
            </div>
          </div>
        ) : null}
      </div>
      <SeletorDeGestor
        pessoa={seletorDe}
        pessoas={pessoas}
        salvando={salvandoGestor}
        onSalvar={(gestorId) => void salvarGestorDoSeletor(gestorId)}
        onFechar={() => setSeletorDe(null)}
      />
      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </section>
  );
}
