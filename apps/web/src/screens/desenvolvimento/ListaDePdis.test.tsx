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
import type { ItemDaListaDePdis } from "../../api/listaDePdisClient";
import {
  ITEM_ATIVO,
  ITEM_CONCLUIDO,
  ITEM_RASCUNHO,
  lista,
  servicoFalso,
} from "./dadosDeTeste";
import { ListaDePdis, textoDaContagem } from "./ListaDePdis";
import { registrarExportacao } from "../../api/exportacoesClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../test/registroDeExportacao";
import { baixarArquivo } from "../dashboard/exportacao";
import { lerAbasXlsx } from "../pessoas/importacao/planilhaXlsx";
import { ProvedorDeAvisos } from "../pesquisas/avisos";

vi.mock("../dashboard/exportacao", async (original) => {
  const actual = await original<typeof import("../dashboard/exportacao")>();
  return { ...actual, baixarArquivo: vi.fn() };
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const abrirMenu = (nome: string | RegExp) =>
  fireEvent.pointerDown(screen.getByRole("button", { name: nome }), {
    button: 0,
    ctrlKey: false,
  });

/** O nome de cada item do menu (o título, sem a descrição do item). */
const nomesDosItens = () =>
  screen.getAllByRole("menuitem").map((i) => {
    const rotulo = i.getAttribute("aria-labelledby");
    return rotulo
      ? document.getElementById(rotulo)!.textContent
      : i.textContent;
  });

function montar(servico = servicoFalso(), comAvisos = false) {
  const onNavegar = vi.fn();
  const tela = <ListaDePdis servico={servico} onNavegar={onNavegar} />;
  render(comAvisos ? <ProvedorDeAvisos>{tela}</ProvedorDeAvisos> : tela);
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
    ).toEqual([
      "",
      "Colaborador",
      "PDI",
      "Progresso",
      "Gestor",
      "Status",
      "Ações",
    ]);
    const linhas = within(tabela).getAllByRole("row").slice(1);
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toHaveTextContent("Ana Teste Lima");
    // P2-07: o cargo atual sob o nome; o gestor com as iniciais.
    expect(linhas[0]).toHaveTextContent("Ana Teste LimaAnalista Teste");
    expect(linhas[0]).toHaveTextContent("BTBruno Gestor Teste");
    expect(linhas[0]).toHaveTextContent("Crescer como analista");
    // Revisão T222 (item 5): a coluna PDI só com o título, sem o foco.
    expect(linhas[0]).not.toHaveTextContent("Crescer no cargo atual");
    expect(linhas[0]).toHaveTextContent("40%");
    expect(linhas[0]).not.toHaveTextContent("entregáveis");
    expect(linhas[0]).toHaveTextContent("Bruno Gestor Teste");
    expect(linhas[0]).toHaveTextContent("Em andamento");
    expect(linhas[0]).toHaveTextContent("Ponto vencido");
    expect(linhas[1]).toHaveTextContent("PDI sem título");
    expect(linhas[1]).toHaveTextContent("Rascunho");
    expect(linhas[1]).toHaveTextContent("Sem gestor");
    expect(linhas[1]).toHaveTextContent("Sem cargo");
    // Revisão T222 (item 3): "Sem pontos" só em andamento, nunca no rascunho.
    expect(linhas[1]).not.toHaveTextContent("Sem pontos");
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

  it("P3-12: Limpar tudo sempre no topo do painel; nomes em uma linha; busca curta", async () => {
    montar();
    await screen.findByRole("table", { name: "PDIs" });
    expect(
      screen.getByRole("searchbox", {
        name: "Buscar por colaborador, PDI ou gestor",
      }),
    ).toHaveAttribute("placeholder", "Buscar pessoa, PDI ou gestor");
    const nome = screen.getAllByTitle(ITEM_RASCUNHO.colaborador.nome)[0]!;
    expect(nome).toHaveClass("desenvolvimento__uma-linha");
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const gaveta = screen.getByRole("dialog", { name: "Filtros" });
    expect(
      within(gaveta).getByRole("button", { name: "Limpar tudo" }),
    ).toBeDisabled();
  });

  it("status no painel: caixas com a cor e a contagem; arquivados à parte (P2-06)", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    expect(screen.queryByRole("group", { name: "Status do PDI" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const painel = screen.getByRole("group", { name: "Filtros dos PDIs" });
    const status = within(painel).getByRole("group", { name: "Status" });
    const caixas = within(status).getAllByRole("checkbox");
    expect(caixas.map((c) => c.closest("label")!.textContent)).toEqual([
      "Em andamento1",
      "Pausado0",
      "Concluído1",
      "Cancelado0",
      "Rascunho1",
    ]);
    expect(caixas.every((c) => (c as HTMLInputElement).checked)).toBe(true);
    expect(status.querySelectorAll(".desenvolvimento__bolinha")).toHaveLength(
      5,
    );
    fireEvent.click(
      within(status).getByRole("checkbox", { name: /Concluído/ }),
    );
    await waitFor(() =>
      expect(ultimaQuery(servico).estado).toEqual([
        "em_andamento",
        "pausado",
        "cancelado",
        "rascunho",
      ]),
    );
    fireEvent.click(
      within(painel).getByRole("button", { name: /Mostrar na lista/ }),
    );
    await waitFor(() =>
      expect(ultimaQuery(servico).estado).toEqual([
        "em_andamento",
        "pausado",
        "cancelado",
        "rascunho",
        "arquivado",
      ]),
    );
    fireEvent.click(within(painel).getByRole("button", { name: "Ocultos" }));
    fireEvent.click(
      within(status).getByRole("checkbox", { name: /Concluído/ }),
    );
    await waitFor(() => expect(ultimaQuery(servico).estado).toBeUndefined());
  });

  it("busca espera a pausa da digitação e volta à página 1", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    vi.useFakeTimers();
    fireEvent.change(
      screen.getByRole("searchbox", {
        name: "Buscar por colaborador, PDI ou gestor",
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

  it("filtros com contagem: alertas, gestor, categoria, departamento, cargo, foco, origem e fim (P2-06)", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const painel = screen.getByRole("group", { name: "Filtros dos PDIs" });
    const pilula = (nome: RegExp) =>
      within(painel).getByRole("button", { name: nome });
    expect(pilula(/^Ponto vencido/)).toHaveTextContent("Ponto vencido1");
    fireEvent.click(pilula(/^Ponto vencido/));
    await waitFor(() =>
      expect(ultimaQuery(servico).alerta).toEqual(["ponto_vencido"]),
    );
    expect(pilula(/^Ponto vencido/)).toHaveAttribute("aria-pressed", "true");
    const caixa = (grupo: string, nome: RegExp) =>
      within(within(painel).getByRole("group", { name: grupo })).getByRole(
        "checkbox",
        { name: nome },
      );
    expect(
      caixa("Gestor", /Bruno Gestor Teste/).closest("label"),
    ).toHaveTextContent("Bruno Gestor Teste2");
    fireEvent.click(caixa("Gestor", /Bruno Gestor Teste/));
    await waitFor(() =>
      expect(ultimaQuery(servico).gestorId).toEqual(["ges-1"]),
    );
    fireEvent.click(caixa("Departamento", /Sem departamento/));
    await waitFor(() =>
      expect(ultimaQuery(servico).departamentoId).toEqual(["nenhum"]),
    );
    fireEvent.click(caixa("Cargo", /Analista Teste/));
    await waitFor(() =>
      expect(ultimaQuery(servico).cargoId).toEqual(["car-1"]),
    );
    fireEvent.click(caixa("Foco", /Crescer no cargo atual/));
    await waitFor(() =>
      expect(ultimaQuery(servico).foco).toEqual(["crescer_no_cargo"]),
    );
    fireEvent.click(pilula(/^Do zero/));
    await waitFor(() =>
      expect(ultimaQuery(servico).origem).toEqual(["do_zero"]),
    );
    fireEvent.click(pilula(/^Em 31 a 90 dias/));
    await waitFor(() =>
      expect(ultimaQuery(servico).fimPrevisto).toEqual(["de_31_a_90"]),
    );
    fireEvent.click(pilula(/^Habilidades técnicas/));
    await waitFor(() =>
      expect(ultimaQuery(servico).categoria).toBe("habilidades_tecnicas"),
    );
    const gaveta = screen.getByRole("dialog", { name: "Filtros" });
    expect(gaveta).toHaveTextContent("3 PDIs com estes filtros");
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Limpar tudo" }),
    );
    await waitFor(() => expect(ultimaQuery(servico).alerta).toEqual([]));
    expect(ultimaQuery(servico).gestorId).toBeUndefined();
    expect(ultimaQuery(servico).cargoId).toBeUndefined();
    fireEvent.click(within(gaveta).getByRole("button", { name: "Ver 3 PDIs" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filtros" })).toBeNull(),
    );
  });

  it("revisão T222 (item 4): filtros de Gestor e Unidade", async () => {
    const servico = servicoFalso();
    montar(servico);
    await screen.findByRole("table", { name: "PDIs" });
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const painel = screen.getByRole("group", { name: "Filtros dos PDIs" });
    expect(within(painel).getByText("Gestor")).toBeInTheDocument();
    expect(within(painel).getByText("Unidade")).toBeInTheDocument();
    fireEvent.click(
      within(painel).getByRole("checkbox", { name: /Matriz Teste/ }),
    );
    await waitFor(() =>
      expect(ultimaQuery(servico)).toMatchObject({ unidadeId: ["uni-1"] }),
    );
  });

  it("o botão Filtrar conta os filtros aplicados", async () => {
    montar();
    await screen.findByRole("table", { name: "PDIs" });
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const painel = screen.getByRole("group", { name: "Filtros dos PDIs" });
    fireEvent.click(
      within(painel).getByRole("button", { name: /^Ponto vencido/ }),
    );
    fireEvent.click(
      within(painel).getByRole("button", { name: /^Sem pontos/ }),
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
    // A 1ª célula é a caixa de seleção (não abre); a 2ª abre o PDI.
    fireEvent.click(linhas[0]!.querySelectorAll("td")[0]!);
    expect(onNavegar).not.toHaveBeenCalled();
    fireEvent.click(linhas[0]!.querySelectorAll("td")[1]!);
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
    await screen.findAllByRole("menuitem");
    // Rodada final T222 (item 1): em andamento, na ordem da referência.
    expect(nomesDosItens()).toEqual([
      "Abrir PDI",
      "Registrar acompanhamento",
      // T221 — R-10: o PDI em andamento recebe lembrete por e-mail.
      "Enviar lembrete",
      "Exportar PDF",
      "Duplicar para outra pessoa",
      "Pausar PDI",
      "Cancelar PDI",
    ]);
    expect(screen.getByRole("menuitem", { name: "Cancelar PDI" })).toHaveClass(
      "desenvolvimento__menu-perigo",
    );
    expect(screen.getAllByRole("separator")).toHaveLength(1);
    // T222 — o PDF do PDI (sem a nota privada) está habilitado.
    const pdf = screen.getByRole("menuitem", { name: "Exportar PDF" });
    expect(pdf).not.toHaveAttribute("aria-disabled");
    expect(pdf).toHaveAccessibleDescription("Sem a nota privada");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    abrirMenu(`Ações do PDI de ${ITEM_RASCUNHO.colaborador.nome}`);
    await waitFor(() =>
      expect(nomesDosItens()).toEqual([
        "Continuar rascunho",
        "Cancelar PDI",
        "Excluir rascunho",
      ]),
    );
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    abrirMenu(`Ações do PDI de ${ITEM_CONCLUIDO.colaborador.nome}`);
    await waitFor(() =>
      expect(nomesDosItens()).toEqual([
        "Abrir PDI",
        "Exportar PDF",
        "Duplicar para outra pessoa",
        "Arquivar",
      ]),
    );
  });

  it("rodada final T222 (item 1): pausado com Retomar; arquivado sem Duplicar e com Desarquivar", async () => {
    const pausado = {
      ...ITEM_ATIVO,
      id: "pdi-p",
      estado: "pausado" as const,
      colaborador: { id: "pes-p", nome: "Paula Pausada" },
      acoes: ["retomar", "concluir", "cancelar"] as ItemDaListaDePdis["acoes"],
    };
    const arquivado = {
      ...ITEM_CONCLUIDO,
      id: "pdi-a",
      arquivado: true,
      colaborador: { id: "pes-a", nome: "Artur Arquivado" },
      acoes: ["desarquivar"] as ItemDaListaDePdis["acoes"],
    };
    const desarquivarPdi = vi.fn(async () => ({}));
    const retomarPdi = vi.fn(async () => ({}));
    const { onNavegar } = montar(
      servicoFalso({
        listarPdis: vi.fn(async () => lista([pausado, arquivado])),
        desarquivarPdi,
        retomarPdi,
      }),
    );
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu("Ações do PDI de Paula Pausada");
    await waitFor(() =>
      expect(nomesDosItens()).toEqual([
        "Abrir PDI",
        "Exportar PDF",
        "Duplicar para outra pessoa",
        "Retomar PDI",
        "Cancelar PDI",
      ]),
    );
    await act(async () => {
      fireEvent.click(
        await screen.findByRole("menuitem", { name: "Retomar PDI" }),
      );
    });
    expect(onNavegar).not.toHaveBeenCalled();
    expect(retomarPdi).toHaveBeenCalledWith("pdi-p");
    abrirMenu("Ações do PDI de Artur Arquivado");
    await waitFor(() =>
      expect(nomesDosItens()).toEqual([
        "Abrir PDI",
        "Exportar PDF",
        "Desarquivar",
      ]),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Desarquivar" }));
    });
    expect(desarquivarPdi).toHaveBeenCalledWith("pdi-a");
  });

  it("revisão T222 (item 3): Novo PDI com seta, descrição e rodapé do Portal", async () => {
    montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(/Novo PDI/);
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).getByRole("menuitem", { name: "Usar um modelo" }),
    ).toHaveAccessibleDescription("Da biblioteca ou criado pela empresa");
    expect(menu.querySelectorAll(".pdi-menu-item__seta")).toHaveLength(2);
    expect(menu).toHaveTextContent("O colaborador vê o PDI no Portal.");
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
      expect(nomesDosItens()).toEqual([
        "Abrir PDI",
        // T221 — o lembrete não depende de `podeCriar`.
        "Enviar lembrete",
        "Exportar PDF",
      ]),
    );
  });

  it("Novo PDI: usar um modelo ou começar do zero (sem IA na v1)", async () => {
    const { onNavegar } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(/Novo PDI/);
    await screen.findAllByRole("menuitem");
    expect(nomesDosItens()).toEqual(["Usar um modelo", "Do zero"]);
    expect(screen.queryByText(/com IA/)).toBeNull();
    fireEvent.click(await screen.findByRole("menuitem", { name: /Do zero/ }));
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "novoPdi",
      comecar: "zero",
    });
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

  it("Indicadores abre a página própria (P2-05)", async () => {
    const { onNavegar } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    fireEvent.click(screen.getByRole("button", { name: "Indicadores" }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "indicadores" });
    // Os 4 números ficam sempre na lista.
    expect(screen.getByRole("region", { name: "Indicadores" })).toBeVisible();
  });

  it("Exportar ▾: Excel da lista com os filtros; PDF dos selecionados só com seleção (P2-04, T222)", async () => {
    vi.mocked(baixarArquivo).mockClear();
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(/^Exportar/);
    const menu = await screen.findByRole("menu");
    // Revisão T222 (itens 3 e 4): descrição, rodapé e PDF sem seleção
    // desabilitado com o motivo.
    expect(menu).toHaveTextContent("o colaborador vê o PDI no Portal");
    expect(
      within(menu).getByRole("menuitem", { name: "PDF dos PDIs selecionados" }),
    ).toHaveAccessibleDescription("Selecione PDIs na lista para gerar o PDF");
    expect(
      within(menu).getByRole("menuitem", { name: /PDF dos PDIs selecionados/ }),
    ).toHaveAttribute("aria-disabled", "true");
    await act(async () => {
      fireEvent.click(
        within(menu).getByRole("menuitem", { name: /Excel da lista/ }),
      );
    });
    expect(servico.exportarPdis).toHaveBeenCalledWith({
      busca: "",
      alerta: [],
      ordenar: "recentes",
    });
    expect(baixarArquivo).toHaveBeenCalledTimes(1);
    esperarRegistroAntesDe(baixarArquivo, "lista_de_pdis");
    const [bytes, nome] = vi.mocked(baixarArquivo).mock.calls[0]!;
    expect(nome).toMatch(/^pdis-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const abas = await lerAbasXlsx(bytes as Uint8Array);
    expect(Object.keys(abas)).toEqual(["PDIs", "Pontos", "Entregáveis"]);
  });

  it("Excel da lista sem registro na trilha: a planilha não sai e o aviso aparece (R-227)", async () => {
    vi.mocked(baixarArquivo).mockClear();
    falharORegistroDaExportacao();
    montar(servicoFalso(), true);
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(/^Exportar/);
    const menu = await screen.findByRole("menu");
    await act(async () => {
      fireEvent.click(
        within(menu).getByRole("menuitem", { name: /Excel da lista/ }),
      );
    });
    expect(
      await screen.findByText(
        "Não foi possível gerar a planilha. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
  });

  it("seleção por linha e de toda a página (P2-04)", async () => {
    montar();
    const tabela = await screen.findByRole("table", { name: "PDIs" });
    const linha = within(tabela).getByRole("checkbox", {
      name: "Selecionar o PDI de Ana Teste Lima",
    });
    fireEvent.click(linha);
    expect(screen.getByText("1 PDI selecionado")).toBeInTheDocument();
    const todos = within(tabela).getByRole("checkbox", {
      name: "Selecionar os PDIs desta página",
    }) as HTMLInputElement;
    expect(todos.indeterminate).toBe(true);
    fireEvent.click(todos);
    expect(screen.getByText("3 PDIs selecionados")).toBeInTheDocument();
    fireEvent.click(todos);
    expect(screen.queryByText(/selecionados?$/)).toBeNull();
  });

  it("seleção mostra a barra flutuante com as ações em massa; Esc limpa", async () => {
    const { servico } = montar();
    const tabela = await screen.findByRole("table", { name: "PDIs" });
    expect(screen.queryByRole("toolbar")).toBeNull();
    const marcar = (nome: string) =>
      fireEvent.click(
        within(tabela).getByRole("checkbox", {
          name: `Selecionar o PDI de ${nome}`,
        }),
      );
    marcar(ITEM_ATIVO.colaborador.nome);
    marcar(ITEM_CONCLUIDO.colaborador.nome);
    const barra = screen.getByRole("toolbar", {
      name: "Ações para os PDIs selecionados",
    });
    expect(barra).toHaveTextContent("2 PDIs selecionados");
    const botao = (nome: string) =>
      within(barra).getByRole("button", { name: nome });
    // T221 — R-10: há um PDI em andamento na seleção, o lembrete fica
    // habilitado. T222 — o PDF dos selecionados sai do servidor.
    expect(botao("Enviar lembrete")).toBeEnabled();
    expect(botao("Enviar lembrete")).not.toHaveAttribute("title");
    vi.mocked(baixarArquivo).mockClear();
    await act(async () => {
      fireEvent.click(botao("Exportar PDF"));
    });
    expect(servico.pdfDosPdis).toHaveBeenCalledWith([
      ITEM_ATIVO.id,
      ITEM_CONCLUIDO.id,
    ]);
    expect(baixarArquivo).toHaveBeenCalledWith(
      expect.any(Blob),
      "pdis-selecionados.pdf",
      "application/pdf",
    );
    // T242 — o PDF sai do servidor, que já registra: sem registro duplicado.
    expect(registrarExportacao).not.toHaveBeenCalled();
    expect(botao("Pausar")).toBeEnabled();
    expect(botao("Arquivar")).toBeEnabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("toolbar")).toBeNull();
    marcar(ITEM_RASCUNHO.colaborador.nome);
    fireEvent.click(
      within(screen.getByRole("toolbar")).getByRole("button", {
        name: "Limpar seleção",
      }),
    );
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("barra: Pausar e Arquivar desabilitados (com o motivo) quando nenhum selecionado permite", async () => {
    montar();
    const tabela = await screen.findByRole("table", { name: "PDIs" });
    fireEvent.click(
      within(tabela).getByRole("checkbox", {
        name: `Selecionar o PDI de ${ITEM_RASCUNHO.colaborador.nome}`,
      }),
    );
    const barra = screen.getByRole("toolbar");
    // T221 — sem PDI em andamento na seleção, nada de lembrete.
    const lembrete = within(barra).getByRole("button", {
      name: "Enviar lembrete",
    });
    expect(lembrete).toBeDisabled();
    expect(lembrete).toHaveAttribute(
      "title",
      "Só PDIs em andamento recebem lembrete.",
    );
    const pausar = within(barra).getByRole("button", { name: "Pausar" });
    const arquivar = within(barra).getByRole("button", { name: "Arquivar" });
    expect(pausar).toBeDisabled();
    expect(pausar).toHaveAttribute(
      "title",
      "Só PDIs em andamento podem ser pausados.",
    );
    expect(arquivar).toBeDisabled();
    expect(arquivar).toHaveAttribute(
      "title",
      "Só PDIs concluídos ou cancelados podem ser arquivados.",
    );
  });

  it("Pausar em massa: só os em andamento, motivo obrigatório, grava, avisa e recarrega", async () => {
    const { servico } = montar(servicoFalso(), true);
    const tabela = await screen.findByRole("table", { name: "PDIs" });
    for (const nome of [
      ITEM_ATIVO.colaborador.nome,
      ITEM_RASCUNHO.colaborador.nome,
    ]) {
      fireEvent.click(
        within(tabela).getByRole("checkbox", {
          name: `Selecionar o PDI de ${nome}`,
        }),
      );
    }
    fireEvent.click(
      within(screen.getByRole("toolbar")).getByRole("button", {
        name: "Pausar",
      }),
    );
    const janela = await screen.findByRole("dialog", { name: "Pausar 1 PDI" });
    expect(janela).toHaveTextContent(
      "1 PDI selecionado não está em andamento e fica como está.",
    );
    const confirmar = within(janela).getByRole("button", {
      name: "Pausar 1 PDI",
    });
    fireEvent.click(confirmar);
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "Escolha o motivo da pausa.",
    );
    expect(servico.pausarPdi).not.toHaveBeenCalled();
    fireEvent.click(within(janela).getByRole("radio", { name: "Licença" }));
    const antes = vi.mocked(servico.listarPdis).mock.calls.length;
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(servico.pausarPdi).toHaveBeenCalledWith("pdi-1", {
        motivo: "Licença",
        retomadaPrevista: null,
      }),
    );
    expect(servico.pausarPdi).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("1 PDI pausado.")).toBeInTheDocument();
    await waitFor(() =>
      expect(vi.mocked(servico.listarPdis).mock.calls.length).toBeGreaterThan(
        antes,
      ),
    );
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("Arquivar em massa: lista os que podem, ignora os demais e conta as falhas", async () => {
    const outro = {
      ...ITEM_CONCLUIDO,
      id: "pdi-4",
      colaborador: { id: "pes-4", nome: "Eva Teste Prado" },
    };
    const servico = servicoFalso({
      listarPdis: vi.fn(async () =>
        lista([ITEM_ATIVO, ITEM_RASCUNHO, ITEM_CONCLUIDO, outro]),
      ),
      arquivarPdi: vi.fn(async (id: string) => {
        if (id === "pdi-4")
          throw new ApiError(409, "x", { codigo: "pdi_estado_nao_permite" });
        return {};
      }),
    });
    montar(servico, true);
    const tabela = await screen.findByRole("table", { name: "PDIs" });
    fireEvent.click(
      within(tabela).getByRole("checkbox", {
        name: "Selecionar os PDIs desta página",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("toolbar")).getByRole("button", {
        name: "Arquivar",
      }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Arquivar 2 PDIs?",
    });
    const itens = within(janela)
      .getAllByRole("listitem")
      .map((i) => i.textContent);
    expect(itens).toHaveLength(2);
    expect(itens[0]).toContain("Dora Teste Melo");
    expect(itens[1]).toContain("Eva Teste Prado");
    expect(janela).toHaveTextContent(
      "2 PDIs selecionados não estão concluídos nem cancelados e ficam como estão.",
    );
    fireEvent.click(
      within(janela).getByRole("button", { name: "Arquivar 2 PDIs" }),
    );
    await waitFor(() => expect(servico.arquivarPdi).toHaveBeenCalledTimes(2));
    expect(servico.arquivarPdi).toHaveBeenCalledWith("pdi-3");
    expect(servico.arquivarPdi).toHaveBeenCalledWith("pdi-4");
    expect(
      await screen.findByText(
        "1 PDI arquivado. 1 não pôde ser arquivado; atualize a lista e confira.",
      ),
    ).toBeInTheDocument();
  });

  it("rascunho: Cancelar PDI pede o motivo da lista e recarrega (P2-07)", async () => {
    const { servico } = montar();
    await screen.findByRole("table", { name: "PDIs" });
    abrirMenu(`Ações do PDI de ${ITEM_RASCUNHO.colaborador.nome}`);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Cancelar PDI" }),
    );
    const janela = await screen.findByRole("alertdialog", {
      name: "Cancelar este PDI?",
    });
    const botao = within(janela).getByRole("button", { name: "Cancelar PDI" });
    expect(botao).toBeDisabled();
    // P3-09: texto próprio do rascunho (sem agenda nem entregas em curso).
    expect(janela).toHaveTextContent(
      "O rascunho fica guardado no histórico, só para leitura, e não pode mais ser ativado.",
    );
    expect(janela).not.toHaveTextContent(/conversas previstas|não entregue/);
    // A dica fica sob o motivo; o rodapé só com os botões (não muda de lugar).
    const rodape = botao.closest(".pdi-cancelar__rodape") as HTMLElement;
    expect(rodape.querySelector(".pdi-ajuda")).toBeNull();
    expect(
      within(janela).getByText(/libera depois de escolher o motivo/),
    ).toBeInTheDocument();
    // A lista do motivo abre no fluxo da janela.
    expect(janela).toHaveClass("pdi-janela--lista-no-fluxo");
    fireEvent.click(within(janela).getByRole("combobox", { name: /Motivo/ }));
    fireEvent.click(
      screen.getByRole("option", { name: "O plano deixou de fazer sentido" }),
    );
    expect(within(janela).queryByText(/libera depois/)).toBeNull();
    const antes = vi.mocked(servico.listarPdis).mock.calls.length;
    await act(async () => fireEvent.click(botao));
    expect(servico.cancelarPdi).toHaveBeenCalledWith("pdi-2", {
      motivo: "deixou_de_fazer_sentido",
      detalhes: null,
    });
    await waitFor(() =>
      expect(vi.mocked(servico.listarPdis).mock.calls.length).toBeGreaterThan(
        antes,
      ),
    );
  });

  it("filtro sem resultado: estado vazio com Limpar filtros", async () => {
    const servico = servicoFalso({
      listarPdis: vi.fn(async () => lista([], { total: 0 })),
    });
    montar(servico);
    // Sem filtro, nada a limpar (item 1 da revisão T222).
    expect(
      await screen.findByRole("heading", { name: "Nenhum PDI na lista" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).toBeNull();
    fireEvent.change(
      screen.getByRole("searchbox", { name: /Buscar por colaborador/ }),
      { target: { value: "zzz" } },
    );
    expect(
      await screen.findByRole(
        "heading",
        { name: "Nenhum PDI encontrado" },
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Limpar filtros" }),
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
      await screen.findByRole("heading", {
        name: "Crie o primeiro PDI da empresa",
      }),
    ).toBeInTheDocument();
    // Item 1/2: cartões "Usar um modelo" (com exemplos) e "Do zero"; no
    // cabeçalho, só Modelos e Novo PDI (sem Exportar e sem a mensagem de filtro).
    expect(
      screen.getByRole("heading", { name: "Usar um modelo" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/primeiros 90 dias no cargo/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Do zero" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Exportar/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Modelos/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Novo PDI/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/limpe os filtros/)).toBeNull();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(
      screen.getByText(/7 pessoas ativas podem ter um PDI/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Criar do zero" }));
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "novoPdi",
      comecar: "zero",
    });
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
