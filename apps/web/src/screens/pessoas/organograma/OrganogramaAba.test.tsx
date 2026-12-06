/**
 * T230 — aba Organograma: estados, cartões, aviso do gestor fora da árvore,
 * tela cheia, modo de edição (ligar, remover ligação, seletor de gestor,
 * arrastar, reorganizar) e o selo de gestor. O quadro do React Flow é
 * trocado por um dublê que desenha os cartões e expõe os eventos.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ComponentType, MouseEvent, ReactNode } from "react";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError } from "../../../api/colaboradoresClient";
import type {
  OrganogramaApi,
  PessoaDoOrganogramaApi,
  ServicoDoOrganograma,
} from "../../../api/organogramaClient";
import { OrganogramaAba } from "./OrganogramaAba";

interface PropsDoQuadro {
  nodes: {
    id: string;
    type: string;
    data: unknown;
    position: { x: number; y: number };
  }[];
  edges: { id: string; source: string; target: string }[];
  nodeTypes: Record<string, ComponentType<{ id: string; data: unknown }>>;
  nodesDraggable: boolean;
  onConnect: (c: { source: string; target: string }) => void;
  onEdgeClick: (
    e: MouseEvent,
    edge: { id: string; source: string; target: string },
  ) => void;
  onNodesChange: (
    mudancas: {
      type: string;
      id: string;
      position?: { x: number; y: number };
      dragging?: boolean;
    }[],
  ) => void;
  children?: ReactNode;
}

const quadro = vi.hoisted(() => ({ props: null as unknown }));

vi.mock("@xyflow/react", () => ({
  ReactFlow: (props: PropsDoQuadro) => {
    quadro.props = props;
    return (
      <div data-testid="quadro" data-editavel={String(props.nodesDraggable)}>
        {props.nodes.map((n) => {
          const Cartao = props.nodeTypes[n.type]!;
          return (
            <div key={n.id} data-testid={`no-${n.id}`}>
              <Cartao id={n.id} data={n.data} />
            </div>
          );
        })}
        {props.edges.map((e) => (
          <button
            key={e.id}
            type="button"
            data-testid={`ligacao-${e.id}`}
            onClick={(ev) => props.onEdgeClick(ev, e)}
          >
            {e.id}
          </button>
        ))}
        {props.children}
      </div>
    );
  },
  ReactFlowProvider: ({ children }: { children: ReactNode }) => children,
  useReactFlow: () => ({ fitView: vi.fn() }),
  applyNodeChanges: (_m: unknown, nos: unknown) => nos,
  Handle: () => null,
  Position: { Top: "top", Bottom: "bottom" },
  Background: () => null,
  Controls: () => null,
  MiniMap: () => null,
}));
vi.mock("@xyflow/react/dist/style.css", () => ({}));

const props = () => quadro.props as PropsDoQuadro;

const ANA = "11111111-1111-4111-8111-111111111111";
const BRUNO = "22222222-2222-4222-8222-222222222222";
const CARLA = "33333333-3333-4333-8333-333333333333";
const DIEGO = "44444444-4444-4444-8444-444444444444";

function pessoa(
  id: string,
  nome: string,
  gestorId: string | null,
  extra: Partial<PessoaDoOrganogramaApi> = {},
): PessoaDoOrganogramaApi {
  return {
    id,
    nome,
    cargo: null,
    departamento: null,
    foto: null,
    gestorId,
    posicao: null,
    ocultarSeloGestor: false,
    ...extra,
  };
}

// Ana → Bruno → Carla ; Diego solto
const PESSOAS = [
  pessoa(ANA, "Ana Diretora", null, {
    cargo: "Diretora",
    departamento: "Diretoria",
  }),
  pessoa(BRUNO, "Bruno Gerente", ANA, {
    cargo: "Gerente",
    departamento: "Financeiro",
  }),
  pessoa(CARLA, "Carla Analista", BRUNO, { cargo: "Analista" }),
  pessoa(DIEGO, "Diego Solto", null),
];

function organograma(extra: Partial<OrganogramaApi> = {}): OrganogramaApi {
  return {
    empresaId: "e1",
    pessoas: PESSOAS,
    gestorForaDoOrganograma: 0,
    ...extra,
  };
}

function servico(dados: OrganogramaApi | Error = organograma()): {
  [K in keyof ServicoDoOrganograma]: Mock<ServicoDoOrganograma[K]>;
} {
  return {
    consultar: vi.fn(() =>
      dados instanceof Error ? Promise.reject(dados) : Promise.resolve(dados),
    ),
    definirGestor: vi.fn((colaboradorId: string, gestorId: string | null) =>
      Promise.resolve({ colaboradorId, gestorId }),
    ),
    definirPosicao: vi.fn(() => Promise.resolve({})),
    definirSeloGestor: vi.fn(() => Promise.resolve({})),
    reorganizar: vi.fn(() => Promise.resolve({ posicoes: 2 })),
  } as never;
}

async function abrir(s = servico(), podeEditar = true) {
  render(<OrganogramaAba servico={s} podeEditar={podeEditar} />);
  await screen.findByTestId("quadro");
  // Os cartões entram num efeito depois do quadro.
  await screen.findByTestId(`no-${ANA}`);
  return s;
}

async function entrarNaEdicao() {
  fireEvent.click(screen.getByRole("button", { name: /Editar organograma/ }));
  await screen.findByText(/Modo de edição ativo/);
}

beforeEach(() => {
  quadro.props = null;
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => {
    f(0);
    return 0;
  });
});

describe("OrganogramaAba — leitura", () => {
  it("carrega e mostra os cartões com selo, cargo e departamento", async () => {
    render(<OrganogramaAba servico={servico()} podeEditar />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Carregando organograma...",
    );
    await screen.findByTestId("quadro");
    const ana = within(await screen.findByTestId(`no-${ANA}`));
    expect(ana.getByText("Liderança máxima")).toBeInTheDocument();
    expect(ana.getByText("Ana Diretora")).toBeInTheDocument();
    expect(ana.getByText("Diretoria")).toBeInTheDocument();
    expect(
      within(screen.getByTestId(`no-${BRUNO}`)).getByText("Gestor"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId(`no-${CARLA}`)).queryByText("Gestor"),
    ).toBeNull();
    expect(screen.getByTestId(`ligacao-${ANA}->${BRUNO}`)).toBeInTheDocument();
    expect(screen.getByTestId("quadro")).toHaveAttribute(
      "data-editavel",
      "false",
    );
  });

  it("vazio, sem empresa e erro com Tentar novamente", async () => {
    const { unmount } = render(
      <OrganogramaAba
        servico={servico(organograma({ pessoas: [] }))}
        podeEditar
      />,
    );
    expect(
      await screen.findByText("Nenhum colaborador ativo nesta empresa."),
    ).toBeInTheDocument();
    unmount();

    const semEmpresa = render(
      <OrganogramaAba
        servico={servico(organograma({ empresaId: null, pessoas: [] }))}
        podeEditar
      />,
    );
    expect(
      await screen.findByText(/Escolha uma empresa no topo/),
    ).toBeInTheDocument();
    semEmpresa.unmount();

    const s = servico(new Error("falhou"));
    render(<OrganogramaAba servico={s} podeEditar />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar o organograma.",
    );
    s.consultar.mockResolvedValueOnce(organograma());
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByTestId("quadro")).toBeInTheDocument();
  });

  it("aviso discreto de quem tem o gestor fora do organograma (plural)", async () => {
    await abrir(servico(organograma({ gestorForaDoOrganograma: 2 })));
    expect(
      screen.getByText(/2 pessoas têm o gestor direto fora do organograma/),
    ).toBeInTheDocument();
  });

  it("sem permissão: sem Editar e sem Mais ações; Tela cheia alterna", async () => {
    await abrir(servico(), false);
    expect(
      screen.queryByRole("button", { name: /Editar organograma/ }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /Mais ações/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Tela cheia/ }));
    expect(screen.getByRole("region", { name: "Organograma" })).toHaveClass(
      "organograma--tela-cheia",
    );
    fireEvent.click(screen.getByRole("button", { name: /Sair da tela cheia/ }));
    expect(screen.getByRole("region", { name: "Organograma" })).not.toHaveClass(
      "organograma--tela-cheia",
    );
  });
});

describe("OrganogramaAba — edição", () => {
  it("Editar abre a tela cheia; Concluir sai", async () => {
    await abrir();
    await entrarNaEdicao();
    expect(screen.getByRole("region", { name: "Organograma" })).toHaveClass(
      "organograma--tela-cheia",
    );
    expect(screen.getByTestId("quadro")).toHaveAttribute(
      "data-editavel",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Concluir edição" }));
    expect(screen.queryByText(/Modo de edição ativo/)).toBeNull();
    expect(screen.getByRole("region", { name: "Organograma" })).not.toHaveClass(
      "organograma--tela-cheia",
    );
  });

  it("ligar gestor → subordinado grava; a própria pessoa e o ciclo são recusados antes", async () => {
    const s = await abrir();
    await entrarNaEdicao();
    act(() => props().onConnect({ source: ANA, target: ANA }));
    expect(
      await screen.findByText("Um colaborador não pode ser gestor de si mesmo"),
    ).toBeInTheDocument();
    act(() => props().onConnect({ source: CARLA, target: ANA }));
    expect(
      await screen.findByText("Não é possível criar um ciclo na hierarquia"),
    ).toBeInTheDocument();
    expect(s.definirGestor).not.toHaveBeenCalled();

    act(() => props().onConnect({ source: BRUNO, target: DIEGO }));
    expect(
      await screen.findByText("Hierarquia atualizada"),
    ).toBeInTheDocument();
    expect(s.definirGestor).toHaveBeenCalledWith(DIEGO, BRUNO);
    expect(
      screen.getByTestId(`ligacao-${BRUNO}->${DIEGO}`),
    ).toBeInTheDocument();
  });

  it("ciclo recusado pelo servidor vira a mensagem de ciclo", async () => {
    const s = servico();
    s.definirGestor.mockRejectedValueOnce(
      new ApiError(422, "x", {
        erros: [{ campo: "gestorId", motivo: "ciclo" }],
      }),
    );
    await abrir(s);
    await entrarNaEdicao();
    act(() => props().onConnect({ source: BRUNO, target: DIEGO }));
    expect(
      await screen.findByText("Não é possível criar um ciclo na hierarquia"),
    ).toBeInTheDocument();
  });

  it("clicar numa ligação pergunta; Cancelar e Esc fecham; Excluir conexão tira o gestor", async () => {
    const s = await abrir();
    // Fora da edição, a ligação não pergunta nada.
    fireEvent.click(screen.getByTestId(`ligacao-${BRUNO}->${CARLA}`));
    expect(
      screen.queryByRole("dialog", { name: "Remover conexão" }),
    ).toBeNull();

    await entrarNaEdicao();
    fireEvent.click(screen.getByTestId(`ligacao-${BRUNO}->${CARLA}`));
    const pergunta = screen.getByRole("dialog", { name: "Remover conexão" });
    expect(pergunta).toHaveTextContent(
      "Remover conexão entre Bruno Gerente e Carla Analista?",
    );
    expect(
      within(pergunta).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Remover conexão" }),
    ).toBeNull();
    // Esc não tirou da edição.
    expect(screen.getByText(/Modo de edição ativo/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId(`ligacao-${BRUNO}->${CARLA}`));
    fireEvent.click(screen.getByRole("button", { name: "Excluir conexão" }));
    expect(await screen.findByText("Conexão removida")).toBeInTheDocument();
    expect(s.definirGestor).toHaveBeenCalledWith(CARLA, null);
    expect(screen.queryByTestId(`ligacao-${BRUNO}->${CARLA}`)).toBeNull();
  });

  it("duplo clique abre o seletor sem a própria pessoa e sem os subordinados; Salvar grava", async () => {
    const s = await abrir();
    // Fora da edição, o duplo clique não abre nada.
    fireEvent.doubleClick(screen.getByText("Bruno Gerente"));
    expect(screen.queryByRole("dialog")).toBeNull();

    await entrarNaEdicao();
    fireEvent.doubleClick(screen.getByText("Bruno Gerente"));
    const janela = await screen.findByRole("dialog", {
      name: "Selecionar gestor para: Bruno Gerente",
    });
    const opcoes = within(janela).getAllByRole("radio");
    const nomes = opcoes.map((o) => o.closest("label")!.textContent);
    expect(nomes.some((n) => n!.includes("Sem gestor"))).toBe(true);
    expect(nomes.some((n) => n!.includes("Ana Diretora"))).toBe(true);
    expect(nomes.some((n) => n!.includes("Diego Solto"))).toBe(true);
    expect(nomes.some((n) => n!.includes("Carla Analista"))).toBe(false);
    expect(nomes.some((n) => n!.includes("Bruno Gerente"))).toBe(false);
    expect(
      within(janela).getByText(
        "Subordinados diretos e indiretos não aparecem na lista.",
      ),
    ).toBeInTheDocument();
    // O gestor atual vem marcado; Salvar só com mudança.
    expect(
      within(janela).getByRole("radio", { name: /Ana Diretora/ }),
    ).toBeChecked();
    expect(
      within(janela).getByRole("button", { name: "Salvar" }),
    ).toBeDisabled();

    fireEvent.change(within(janela).getByRole("searchbox"), {
      target: { value: "zzz" },
    });
    expect(
      within(janela).getByText("Nenhum colaborador encontrado"),
    ).toBeInTheDocument();
    fireEvent.change(within(janela).getByRole("searchbox"), {
      target: { value: "" },
    });

    fireEvent.click(within(janela).getByRole("radio", { name: /Diego Solto/ }));
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    expect(
      await screen.findByText("Gestor atualizado com sucesso!"),
    ).toBeInTheDocument();
    expect(s.definirGestor).toHaveBeenCalledWith(BRUNO, DIEGO);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("falha ao salvar no seletor mantém a janela e avisa", async () => {
    const s = servico();
    s.definirGestor.mockRejectedValueOnce(new ApiError(500, "x"));
    await abrir(s);
    await entrarNaEdicao();
    fireEvent.doubleClick(screen.getByText("Carla Analista"));
    const janela = await screen.findByRole("dialog");
    fireEvent.click(within(janela).getByRole("radio", { name: /Sem gestor/ }));
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    expect(
      await screen.findByText("Erro ao atualizar gestor"),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("posição final (arraste em grupo ou setas) é gravada arredondada; falha avisa", async () => {
    const s = await abrir();
    await entrarNaEdicao();
    // Durante o arraste nada vai ao servidor.
    await act(async () =>
      props().onNodesChange([
        {
          type: "position",
          id: CARLA,
          position: { x: 5, y: 5 },
          dragging: true,
        },
      ]),
    );
    expect(s.definirPosicao).not.toHaveBeenCalled();
    // Fim do arraste de um grupo: grava cada cartão.
    await act(async () =>
      props().onNodesChange([
        {
          type: "position",
          id: CARLA,
          position: { x: 10.6, y: 20.2 },
          dragging: false,
        },
        {
          type: "position",
          id: ANA,
          position: { x: 1.4, y: 2.5 },
          dragging: false,
        },
        { type: "select", id: ANA },
      ]),
    );
    expect(s.definirPosicao).toHaveBeenCalledWith(CARLA, { x: 11, y: 20 });
    expect(s.definirPosicao).toHaveBeenCalledWith(ANA, { x: 1, y: 3 });
    expect(s.definirPosicao).toHaveBeenCalledTimes(2);

    s.definirPosicao.mockRejectedValueOnce(new ApiError(500, "x"));
    await act(async () =>
      props().onNodesChange([
        {
          type: "position",
          id: CARLA,
          position: { x: 1, y: 2 },
          dragging: false,
        },
      ]),
    );
    expect(
      await screen.findByText("Não foi possível salvar a nova posição"),
    ).toBeInTheDocument();
  });

  it("Reorganizar automaticamente apaga as posições", async () => {
    const s = await abrir();
    await entrarNaEdicao();
    fireEvent.click(
      screen.getByRole("button", { name: /Reorganizar automaticamente/ }),
    );
    expect(
      await screen.findByText("Layout reorganizado automaticamente"),
    ).toBeInTheDocument();
    expect(s.reorganizar).toHaveBeenCalledTimes(1);
  });

  it("Mais ações: Remover tag de gestor e Marcar como gestor (não no topo)", async () => {
    const s = await abrir();
    expect(
      screen.queryByRole("button", { name: "Mais ações para Ana Diretora" }),
    ).toBeNull();
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Mais ações para Bruno Gerente" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Remover tag de gestor" }),
    );
    expect(
      await screen.findByText("Tag de gestor removida"),
    ).toBeInTheDocument();
    expect(s.definirSeloGestor).toHaveBeenCalledWith(BRUNO, true);
    expect(
      within(screen.getByTestId(`no-${BRUNO}`)).queryByText("Gestor"),
    ).toBeNull();

    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Mais ações para Bruno Gerente" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Marcar como gestor" }),
    );
    expect(await screen.findByText("Marcado como gestor")).toBeInTheDocument();
    expect(s.definirSeloGestor).toHaveBeenLastCalledWith(BRUNO, false);
  });
});
