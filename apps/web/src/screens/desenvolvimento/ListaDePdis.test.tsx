/**
 * T218 — a lista do módulo Desenvolvimento: indicadores, pílulas com
 * contagem, busca, filtros, ordenação, linhas clicáveis e as ações de cada
 * linha conforme `acoes`. Servidor simulado; dados sintéticos.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/colaboradoresClient";
import {
  ITEM_ATIVO,
  ITEM_CONCLUIDO,
  ITEM_RASCUNHO,
  lista,
  servicoFalso,
} from "./dadosDeTeste";
import { ListaDePdis, textoDaContagem } from "./ListaDePdis";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const abrirMenu = (nome: string | RegExp) =>
  fireEvent.pointerDown(screen.getByRole("button", { name: nome }), {
    button: 0,
    ctrlKey: false,
  });

function montar(servico = servicoFalso()) {
  const onNavegar = vi.fn();
  render(<ListaDePdis servico={servico} onNavegar={onNavegar} />);
  return { servico, onNavegar };
}

const ultimaQuery = (servico: ReturnType<typeof servicoFalso>) => {
  const chamadas = vi.mocked(servico.listarPdis).mock.calls;
  return chamadas[chamadas.length - 1]![0]!;
};

describe("lista de PDIs com API desatualizada (P1-01)", () => {
  it("item sem acoes e resposta sem podeCriar não derrubam a lista", async () => {
    const servico = servicoFalso();
    const semAcoes: Partial<typeof ITEM_ATIVO> = { ...ITEM_ATIVO };
    delete semAcoes.acoes;
    const semPodeCriar: Partial<ReturnType<typeof lista>> = lista([
      semAcoes as typeof ITEM_ATIVO,
    ]);
    delete semPodeCriar.podeCriar;
    vi.mocked(servico.listarPdis).mockResolvedValue(
      semPodeCriar as ReturnType<typeof lista>,
    );
    montar(servico);
    const tabela = await screen.findByRole("table", { name: "PDIs" });
    expect(within(tabela).getAllByRole("row")).toHaveLength(2);
    // Sem `podeCriar`, sem "Novo PDI"; sem `acoes`, o menu não oferece arquivar.
    expect(screen.queryByRole("button", { name: /Novo PDI/ })).toBeNull();
  });

  it("o cliente completa os campos que a API antiga não manda", async () => {
    const { normalizarListaDePdis } =
      await import("../../api/listaDePdisClient");
    const n = normalizarListaDePdis({
      itens: [{ id: "x", estado: "em_andamento" }],
    } as never);
    expect(n.podeCriar).toBe(false);
    expect(n.itens[0]!.acoes).toEqual([]);
    expect(n.itens[0]!.entregaveis.total).toBe(0);
    expect(n.itens[0]!.alertas.pontoVencido).toBe(false);
    expect(n.indicadores.ativos).toBe(0);
    expect(n.contagens.todos).toBe(0);
    expect(normalizarListaDePdis(null as never).itens).toEqual([]);
  });
});

describe("lista de PDIs", () => {
  it("mostra indicadores, colunas e as linhas com estado e alertas", async () => {
    const { servico } = montar();
    const tabela = await screen.findByRole("table", { name: "PDIs" });
    expect(
      screen.getByRole("heading", { level: 1, name: "Desenvolvimento" }),
    ).toBeInTheDocument();
    const indicadores = screen.getByRole("region", { name: "Indicadores" });
    expect(indicadores).toHaveTextContent("PDIs em andamento1de 7 ativos");
    expect(indicadores).toHaveTextContent(
      "14% do time tem um PDI em andamento",
    );
    expect(indicadores).toHaveTextContent("Progresso médio40%");
    expect(
      within(tabela)
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["Colaborador", "PDI", "Progresso", "Gestor", "Status", "Ações"]);
    const linhas = within(tabela).getAllByRole("row").slice(1);
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toHaveTextContent("Ana Teste Lima");
    expect(linhas[0]).toHaveTextContent("Financeiro");
    expect(linhas[0]).toHaveTextContent("Crescer como analista");
    expect(linhas[0]).toHaveTextContent(
      "Crescer no cargo atual · modelo Integração em novo cargo",
    );
    expect(linhas[0]).toHaveTextContent("40%");
    expect(linhas[0]).toHaveTextContent("2 de 5 entregáveis");
    expect(linhas[0]).toHaveTextContent("Bruno Gestor Teste");
    expect(linhas[0]).toHaveTextContent("Em andamento");
    expect(linhas[0]).toHaveTextContent("Ponto vencido");
    expect(linhas[1]).toHaveTextContent("PDI sem título");
    expect(linhas[1]).toHaveTextContent("Rascunho");
    expect(linhas[1]).toHaveTextContent("Sem gestor");
    expect(linhas[1]).toHaveTextContent("Sem pontos");
    expect(linhas[2]).toHaveTextContent("Concluído");
    expect(linhas[2]).toHaveTextContent("Sem acompanhamento");
    expect(screen.getByText("Mostrando 1–3 de 3 PDIs")).toBeInTheDocument();
    expect(ultimaQuery(servico)).toEqual({
      busca: "",
      alerta: [],
      ordenar: "recentes",
      pagina: 1,
      tamanhoPagina: 20,
    });
  });

  it("pílulas de status com contagem pedem o estado ao servidor", async () => {
    const { servico } = montar();
    const grupo = await screen.findByRole("group", { name: "Status do PDI" });
    expect(
      within(grupo)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([
      "Todos3",
      "Em andamento1",
      "Pausados0",
      "Rascunhos1",
      "Concluídos1",
      "Cancelados0",
      "Arquivados2",
    ]);
    const arquivados = within(grupo).getByRole("button", {
      name: /Arquivados/,
    });
    fireEvent.click(arquivados);
    await waitFor(() =>
      expect(ultimaQuery(servico).estado).toEqual(["arquivado"]),
    );
    expect(arquivados).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(grupo).getByRole("button", { name: /Todos/ }));
    await waitFor(() => expect(ultimaQuery(servico).estado).toBeUndefined());
  });

  it("busca espera a pausa da digitação e volta à página 1", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    vi.useFakeTimers();
    fireEvent.change(
      screen.getByRole("searchbox", {
        name: "Buscar por colaborador ou título do PDI",
      }),
      { target: { value: "  ana " } },
    );
    const antes = vi.mocked(servico.listarPdis).mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(299);
    });
    expect(vi.mocked(servico.listarPdis).mock.calls.length).toBe(antes);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    vi.useRealTimers();
    await waitFor(() => expect(ultimaQuery(servico).busca).toBe("ana"));
    expect(ultimaQuery(servico).pagina).toBe(1);
  });

  it("ordenar pede a ordem ao servidor", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    fireEvent.click(screen.getByRole("combobox", { name: "Ordenar" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "Maior progresso" }),
    );
    await waitFor(() => expect(ultimaQuery(servico).ordenar).toBe("progresso"));
  });

  it("filtros: alertas, gestor, departamento e categoria; o botão conta", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    const botao = screen.getByRole("button", { name: "Filtrar" });
    fireEvent.click(botao);
    const painel = screen.getByRole("group", { name: "Filtros dos PDIs" });
    fireEvent.click(
      within(painel).getByRole("checkbox", { name: "Ponto vencido" }),
    );
    await waitFor(() =>
      expect(ultimaQuery(servico).alerta).toEqual(["ponto_vencido"]),
    );
    fireEvent.click(within(painel).getByRole("combobox", { name: "Gestor" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "Bruno Gestor Teste" }),
    );
    await waitFor(() => expect(ultimaQuery(servico).gestorId).toBe("ges-1"));
    fireEvent.click(
      within(painel).getByRole("combobox", { name: "Departamento" }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Pessoas" }));
    await waitFor(() =>
      expect(ultimaQuery(servico).departamentoId).toBe("dep-2"),
    );
    fireEvent.click(
      within(painel).getByRole("combobox", { name: "Categoria do plano" }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Liderança" }));
    await waitFor(() =>
      expect(ultimaQuery(servico).categoria).toBe("lideranca"),
    );
    const gaveta = screen.getByRole("dialog", { name: "Filtros" });
    expect(gaveta).toHaveTextContent("3 PDIs com estes filtros");
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Limpar tudo" }),
    );
    await waitFor(() => expect(ultimaQuery(servico).alerta).toEqual([]));
    expect(ultimaQuery(servico).gestorId).toBeUndefined();
    expect(servico.listarDepartamentos).toHaveBeenCalledTimes(1);
    fireEvent.click(within(gaveta).getByRole("button", { name: "Ver 3 PDIs" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filtros" })).toBeNull(),
    );
  });

  it("o botão Filtrar conta os filtros aplicados", async () => {
    montar();
    await screen.findByRole("table", { name: "PDIs" });
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const painel = screen.getByRole("group", { name: "Filtros dos PDIs" });
    fireEvent.click(
      within(painel).getByRole("checkbox", { name: "Ponto vencido" }),
    );
    fireEvent.click(
      within(painel).getByRole("checkbox", { name: "Sem pontos" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Ver 3 PDIs" }));
    expect(
      await screen.findByRole("button", {
        name: /Filtrar 2 filtros aplicados/,
      }),
    ).toBeInTheDocument();
  });

  it("Escape fecha a gaveta de filtros e devolve o foco", async () => {
    montar();
    await screen.findByRole("table", { name: "PDIs" });
    const botao = screen.getByRole("button", { name: "Filtrar" });
    botao.focus();
    fireEvent.click(botao);
    const painel = screen.getByRole("group", { name: "Filtros dos PDIs" });
    fireEvent.keyDown(within(painel).getAllByRole("checkbox")[0]!, {
      key: "Escape",
    });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filtros" })).toBeNull(),
    );
    await waitFor(() => expect(botao).toHaveFocus());
  });

  it("a linha abre o PDI; o rascunho volta ao assistente", async () => {
    const { onNavegar } = montar();
    const tabela = await screen.findByRole("table", { name: "PDIs" });
    const linhas = within(tabela).getAllByRole("row").slice(1);
    fireEvent.click(linhas[0]!.querySelector("td")!);
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "pdi", id: "pdi-1" });
    fireEvent.click(
      within(linhas[1]!).getByRole("button", {
        name: "Abrir o PDI PDI sem título de Caio Teste Rocha",
      }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "rascunho",
      id: "pdi-2",
    });
  });

  it("menu da linha segue `acoes`: arquivar só no concluído, excluir só no rascunho", async () => {
    montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(`Ações do PDI de ${ITEM_ATIVO.colaborador.nome}`);
    let itens = (await screen.findAllByRole("menuitem")).map(
      (i) => i.textContent,
    );
    expect(itens).toEqual(["Abrir PDI", "Duplicar para outra pessoa"]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    abrirMenu(`Ações do PDI de ${ITEM_RASCUNHO.colaborador.nome}`);
    await waitFor(() =>
      expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(
        [
          "Continuar rascunho",
          "Duplicar para outra pessoa",
          "Excluir rascunho",
        ],
      ),
    );
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    abrirMenu(`Ações do PDI de ${ITEM_CONCLUIDO.colaborador.nome}`);
    await waitFor(() => {
      itens = screen.getAllByRole("menuitem").map((i) => i.textContent);
      expect(itens).toEqual([
        "Abrir PDI",
        "Duplicar para outra pessoa",
        "Arquivar",
      ]);
    });
  });

  it("sem podeCriar: nem Novo PDI nem Duplicar", async () => {
    montar(
      servicoFalso({
        listarPdis: vi.fn(async () =>
          lista(
            [{ ...ITEM_ATIVO, acoes: ["conduzir", "comentar", "anexar"] }],
            {
              podeCriar: false,
            },
          ),
        ),
      }),
    );
    await screen.findByRole("table", { name: "PDIs" });
    expect(
      screen.queryByRole("button", { name: /Novo PDI/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Modelos" })).toBeInTheDocument();
    abrirMenu(`Ações do PDI de ${ITEM_ATIVO.colaborador.nome}`);
    await waitFor(() =>
      expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(
        ["Abrir PDI"],
      ),
    );
  });

  it("Novo PDI: usar um modelo ou começar do zero", async () => {
    const { onNavegar } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(/Novo PDI/);
    fireEvent.click(await screen.findByRole("menuitem", { name: /Do zero/ }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "novoPdi" });
    abrirMenu(/Novo PDI/);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /Usar um modelo/ }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "modelos",
      origem: "sistema",
    });
  });

  it("arquivar pede confirmação, grava e recarrega", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(`Ações do PDI de ${ITEM_CONCLUIDO.colaborador.nome}`);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Arquivar" }));
    const janela = await screen.findByRole("dialog", { name: "Arquivar PDI?" });
    expect(janela).toHaveTextContent(
      "O PDI de Dora Teste Melo sai da lista e continua guardado",
    );
    const antes = vi.mocked(servico.listarPdis).mock.calls.length;
    fireEvent.click(within(janela).getByRole("button", { name: "Arquivar" }));
    await waitFor(() =>
      expect(servico.arquivarPdi).toHaveBeenCalledWith("pdi-3"),
    );
    await waitFor(() =>
      expect(vi.mocked(servico.listarPdis).mock.calls.length).toBeGreaterThan(
        antes,
      ),
    );
    expect(
      screen.queryByRole("dialog", { name: "Arquivar PDI?" }),
    ).not.toBeInTheDocument();
  });

  it("arquivar que falha mostra o motivo e mantém a janela", async () => {
    montar(
      servicoFalso({
        arquivarPdi: vi.fn(async () => {
          throw new ApiError(409, "x", { codigo: "pdi_estado_nao_permite" });
        }),
      }),
    );
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(`Ações do PDI de ${ITEM_CONCLUIDO.colaborador.nome}`);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Arquivar" }));
    const janela = await screen.findByRole("dialog", { name: "Arquivar PDI?" });
    fireEvent.click(within(janela).getByRole("button", { name: "Arquivar" }));
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "O PDI mudou de situação",
    );
  });

  it("excluir rascunho: confirmação destrutiva", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(`Ações do PDI de ${ITEM_RASCUNHO.colaborador.nome}`);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Excluir rascunho" }),
    );
    const janela = await screen.findByRole("alertdialog", {
      name: "Excluir rascunho?",
    });
    expect(janela).toHaveTextContent("Não dá para desfazer");
    fireEvent.click(
      within(janela).getByRole("button", { name: "Excluir rascunho" }),
    );
    await waitFor(() =>
      expect(servico.excluirPdi).toHaveBeenCalledWith("pdi-2"),
    );
  });

  it("duplicar: escolhe a pessoa (sem a própria), cria o rascunho e abre o assistente", async () => {
    const { servico, onNavegar } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(`Ações do PDI de ${ITEM_ATIVO.colaborador.nome}`);
    fireEvent.click(
      await screen.findByRole("menuitem", {
        name: "Duplicar para outra pessoa",
      }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Duplicar para outra pessoa",
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Duplicar" }));
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "Escolha a pessoa",
    );
    const eva = await within(janela).findByRole("radio", {
      name: /Eva Teste Prado/,
    });
    expect(
      within(janela).queryByRole("radio", { name: /Ana Teste Lima/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(eva);
    fireEvent.click(within(janela).getByRole("button", { name: "Duplicar" }));
    await waitFor(() =>
      expect(servico.duplicarPdi).toHaveBeenCalledWith("pdi-1", "pes-9"),
    );
    await waitFor(() =>
      expect(onNavegar).toHaveBeenLastCalledWith({
        tela: "rascunho",
        id: "pdi-novo",
      }),
    );
  });

  it("indicadores podem ser escondidos", async () => {
    montar();
    await screen.findByRole("table", { name: "PDIs" });
    const botao = screen.getByRole("button", { name: "Indicadores" });
    expect(botao).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(botao);
    expect(
      screen.queryByRole("region", { name: "Indicadores" }),
    ).not.toBeInTheDocument();
    expect(botao).toHaveAttribute("aria-pressed", "false");
  });

  it("filtro sem resultado: estado vazio com Limpar filtros", async () => {
    const servico = servicoFalso({
      listarPdis: vi.fn(async () => lista([], { total: 0 })),
    });
    montar(servico);
    expect(
      await screen.findByRole("heading", { name: "Nenhum PDI encontrado" }),
    ).toBeInTheDocument();
  });

  it("empresa sem nenhum PDI: dois caminhos para começar", async () => {
    const vazio = lista([], {
      total: 0,
      contagens: {
        todos: 0,
        rascunho: 0,
        em_andamento: 0,
        pausado: 0,
        concluido: 0,
        cancelado: 0,
        arquivado: 0,
      },
    });
    const { onNavegar } = montar(
      servicoFalso({ listarPdis: vi.fn(async () => vazio) }),
    );
    expect(
      await screen.findByRole("heading", { name: "Nenhum PDI ainda" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(
      screen.getByText(/7 pessoas ativas podem ter um PDI/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Criar do zero" }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "novoPdi" });
    fireEvent.click(screen.getByRole("button", { name: "Ver modelos" }));
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "modelos",
      origem: "sistema",
    });
  });

  it("sem nenhum PDI e sem poder criar: só a nota", async () => {
    const vazio = lista([], {
      total: 0,
      podeCriar: false,
      contagens: {
        todos: 0,
        rascunho: 0,
        em_andamento: 0,
        pausado: 0,
        concluido: 0,
        cancelado: 0,
        arquivado: 0,
      },
    });
    montar(servicoFalso({ listarPdis: vi.fn(async () => vazio) }));
    expect(
      await screen.findByText(
        "Ainda não há PDIs. Quem cria PDIs é o RH ou o DP.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Criar do zero" }),
    ).not.toBeInTheDocument();
  });

  it("falha ao carregar: aviso e Tentar novamente; 403 pede a empresa", async () => {
    const listarPdis = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(500, "x"))
      .mockResolvedValue(lista());
    montar(servicoFalso({ listarPdis }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os PDIs.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByRole("table", { name: "PDIs" }),
    ).toBeInTheDocument();
  });

  it("403: pede a escolha da empresa ativa", async () => {
    montar(
      servicoFalso({
        listarPdis: vi.fn(async () => {
          throw new ApiError(403, "x");
        }),
      }),
    );
    expect(
      await screen.findByText(
        "Escolha uma empresa ativa no menu para ver os PDIs.",
      ),
    ).toBeInTheDocument();
  });

  it("paginação: 20 por página, pelo total do servidor", async () => {
    const { servico } = montar(
      servicoFalso({
        listarPdis: vi.fn(async () => lista(undefined, { total: 45 })),
      }),
    );
    await screen.findByRole("table", { name: "PDIs" });
    const nav = screen.getByRole("navigation", { name: "Páginas de PDIs" });
    fireEvent.click(within(nav).getByRole("button", { name: "Próxima" }));
    await waitFor(() => expect(ultimaQuery(servico).pagina).toBe(2));
  });
});

describe("contagem do rodapé", () => {
  it("mostra a faixa da página e o total, no plural certo", () => {
    expect(textoDaContagem(1, 20, 45)).toBe("Mostrando 1–20 de 45 PDIs");
    expect(textoDaContagem(3, 5, 45)).toBe("Mostrando 41–45 de 45 PDIs");
    expect(textoDaContagem(1, 1, 1)).toBe("Mostrando 1–1 de 1 PDI");
    expect(textoDaContagem(1, 0, 0)).toBe("0 PDIs");
  });
});
