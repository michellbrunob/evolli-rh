/**
 * T218 — modelos de PDI: galeria por origem (sistema só leitura, empresa
 * editável), página do modelo, editor com pontos, prazos relativos e pesos,
 * e o módulo que liga as telas pela rota. Servidor simulado; dados
 * sintéticos.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/colaboradoresClient";
import {
  DETALHE_EMPRESA,
  DETALHE_SISTEMA,
  MODELO_EMPRESA,
  MODELO_SISTEMA,
  servicoFalso,
} from "./dadosDeTeste";
import { DesenvolvimentoModulo, niveisDaTrilha } from "./DesenvolvimentoModulo";
import { EditorDeModelo } from "./EditorDeModelo";
import { ModelosDePdi } from "./ModelosDePdi";
import { PaginaDoModelo } from "./PaginaDoModelo";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";

afterEach(() => {
  vi.restoreAllMocks();
});

const abrirMenu = (nome: string | RegExp) =>
  fireEvent.pointerDown(screen.getByRole("button", { name: nome }), {
    button: 0,
    ctrlKey: false,
  });

describe("galeria de modelos", () => {
  function montar(
    origem: "sistema" | "empresa",
    podeEditar = true,
    servico = servicoFalso(),
  ) {
    const onNavegar = vi.fn();
    render(
      <ModelosDePdi
        servico={servico}
        origem={origem}
        podeEditar={podeEditar}
        onNavegar={onNavegar}
      />,
    );
    return { servico, onNavegar };
  }

  it("do sistema: cartões com foco, público, duração e uso; contagem nas abas", async () => {
    montar("sistema");
    const lista = await screen.findByRole("list", { name: "Modelos" });
    const cartoes = within(lista).getAllByRole("listitem");
    expect(cartoes).toHaveLength(1);
    expect(cartoes[0]).toHaveTextContent(MODELO_SISTEMA.nome);
    expect(cartoes[0]).toHaveTextContent("FocoNovo no cargo");
    expect(cartoes[0]).toHaveTextContent("PúblicoQualquer cargo");
    expect(cartoes[0]).toHaveTextContent("Duração3 meses · conversas mensais");
    expect(cartoes[0]).toHaveTextContent(
      "3 categorias · 4 pontos · 9 entregáveis",
    );
    expect(cartoes[0]).toHaveTextContent("Usado em 1 PDI");
    expect(screen.getByRole("tab", { name: /Do sistema/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // P2-12: a aba da empresa vem primeiro; o cartão traz os ícones das
    // categorias.
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      expect.stringMatching(/^Da empresa/),
      expect.stringMatching(/^Do sistema/),
    ]);
    expect(cartoes[0]!.querySelectorAll(".pdi-cat__icone")).toHaveLength(3);
    expect(screen.getByRole("tab", { name: /Do sistema/ })).toHaveTextContent(
      "1",
    );
    expect(screen.getByRole("tab", { name: /Da empresa/ })).toHaveTextContent(
      "1",
    );
    expect(
      screen.getByText(
        "Para mudar um modelo do sistema, duplique para a empresa.",
      ),
    ).toBeInTheDocument();
  });

  /** O nome de cada item (o título, sem a descrição). */
  const nomes = () =>
    screen.getAllByRole("menuitem").map((i) => {
      const r = i.getAttribute("aria-labelledby");
      return r ? document.getElementById(r)!.textContent : i.textContent;
    });

  it("modelo do sistema: sem Editar nem Arquivar; Duplicar para a empresa abre a cópia", async () => {
    const { servico, onNavegar } = montar("sistema");
    await screen.findByRole("list", { name: "Modelos" });
    abrirMenu(`Ações do modelo ${MODELO_SISTEMA.nome}`);
    await waitFor(() =>
      expect(nomes()).toEqual([
        "Ver prévia",
        "Usar em um PDI",
        "Duplicar para a empresa",
      ]),
    );
    expect(
      screen.getByRole("menuitem", { name: "Duplicar para a empresa" }),
    ).toHaveAccessibleDescription("Vira um modelo seu, que dá para editar");
    expect(
      screen.getByRole("menuitem", { name: "Ver prévia" }),
    ).toHaveAccessibleDescription("O plano do modelo, sem criar nada");
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Duplicar para a empresa" }),
    );
    await waitFor(() =>
      expect(servico.duplicarModelo).toHaveBeenCalledWith(MODELO_SISTEMA.id),
    );
    await waitFor(() =>
      expect(onNavegar).toHaveBeenLastCalledWith({
        tela: "editarModelo",
        id: "mod-copia",
      }),
    );
  });

  it("modelo da empresa: editar, usar e arquivar com confirmação", async () => {
    const { servico, onNavegar } = montar("empresa");
    await screen.findByRole("list", { name: "Modelos" });
    abrirMenu(`Ações do modelo ${MODELO_EMPRESA.nome}`);
    await waitFor(() =>
      expect(nomes()).toEqual([
        "Ver prévia",
        "Usar em um PDI",
        "Editar modelo",
        "Duplicar",
        "Arquivar modelo",
      ]),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Usar em um PDI" }));
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "novoPdi",
      modeloId: MODELO_EMPRESA.id,
    });
    abrirMenu(`Ações do modelo ${MODELO_EMPRESA.nome}`);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Arquivar modelo" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Arquivar modelo?",
    });
    expect(janela).toHaveTextContent(
      "Os PDIs criados com ele continuam iguais.",
    );
    const antes = vi.mocked(servico.listarModelos).mock.calls.length;
    fireEvent.click(
      within(janela).getByRole("button", { name: "Arquivar modelo" }),
    );
    await waitFor(() =>
      expect(servico.arquivarModelo).toHaveBeenCalledWith(MODELO_EMPRESA.id),
    );
    await waitFor(() =>
      expect(
        vi.mocked(servico.listarModelos).mock.calls.length,
      ).toBeGreaterThan(antes),
    );
  });

  it("sem poder editar: sem Novo modelo e o menu só abre a página", async () => {
    montar("empresa", false);
    await screen.findByRole("list", { name: "Modelos" });
    expect(
      screen.queryByRole("button", { name: /Novo modelo/ }),
    ).not.toBeInTheDocument();
    abrirMenu(`Ações do modelo ${MODELO_EMPRESA.nome}`);
    await waitFor(() => expect(nomes()).toEqual(["Ver prévia"]));
  });

  it("abas trocam a origem no lugar (sem empilhar) e a busca filtra pelo nome sem acento", async () => {
    const { onNavegar } = montar("empresa");
    await screen.findByRole("list", { name: "Modelos" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar modelo" }), {
      target: { value: "ANALISTA" },
    });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar modelo" }), {
      target: { value: "inexistente" },
    });
    expect(
      screen.getByRole("heading", { name: "Nenhum modelo encontrado" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Do sistema/ }));
    expect(onNavegar).toHaveBeenLastCalledWith(
      { tela: "modelos", origem: "sistema" },
      { substituir: true },
    );
  });

  it("empresa sem modelos: estado vazio com Criar modelo", async () => {
    const { onNavegar } = montar(
      "empresa",
      true,
      servicoFalso({ listarModelos: vi.fn(async () => [MODELO_SISTEMA]) }),
    );
    expect(
      await screen.findByRole("heading", {
        name: "Nenhum modelo da empresa ainda",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Criar modelo" }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "novoModelo" });
  });

  it("falha ao carregar: Tentar novamente", async () => {
    const listarModelos = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(500, "x"))
      .mockResolvedValue([MODELO_SISTEMA]);
    montar("sistema", true, servicoFalso({ listarModelos }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os modelos.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByRole("list", { name: "Modelos" }),
    ).toBeInTheDocument();
  });
});

describe("página do modelo", () => {
  function montar(id: string, podeEditar = true, servico = servicoFalso()) {
    const onNavegar = vi.fn();
    render(
      <PaginaDoModelo
        servico={servico}
        modeloId={id}
        podeEditar={podeEditar}
        onNavegar={onNavegar}
      />,
    );
    return { servico, onNavegar };
  }

  it("do sistema: só leitura, plano com prazos relativos e pesos", async () => {
    const { onNavegar } = montar(MODELO_SISTEMA.id);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Integração em novo cargo/,
      }),
    ).toHaveTextContent("Modelo do sistema");
    expect(screen.getByText("só leitura")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Editar modelo" }),
    ).not.toBeInTheDocument();
    const ponto = screen.getByRole("list", {
      name: "Entregáveis de Dominar a rotina",
    });
    expect(ponto).toHaveTextContent("Acompanhar a rotina34%");
    expect(screen.getByText("até o 1º mês")).toBeInTheDocument();
    expect(screen.getByText("3 conversas no período")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usar em um PDI" }));
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "novoPdi",
      modeloId: MODELO_SISTEMA.id,
    });
  });

  it("onde foi usado: abre o PDI", async () => {
    const { onNavegar } = montar(MODELO_SISTEMA.id);
    fireEvent.click(await screen.findByRole("tab", { name: /Onde foi usado/ }));
    fireEvent.click(
      screen.getByRole("button", { name: /Crescer como analista/ }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "pdi", id: "pdi-1" });
  });

  it("da empresa: Editar modelo e Arquivar pelo menu", async () => {
    const { servico, onNavegar } = montar(MODELO_EMPRESA.id);
    fireEvent.click(
      await screen.findByRole("button", { name: "Editar modelo" }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "editarModelo",
      id: MODELO_EMPRESA.id,
    });
    abrirMenu(`Mais ações do modelo ${MODELO_EMPRESA.nome}`);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Arquivar modelo" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Arquivar modelo?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Arquivar modelo" }),
    );
    await waitFor(() =>
      expect(onNavegar).toHaveBeenLastCalledWith({
        tela: "modelos",
        origem: "empresa",
      }),
    );
    expect(servico.arquivarModelo).toHaveBeenCalledWith(MODELO_EMPRESA.id);
  });

  it("modelo inexistente: aviso e volta aos modelos", async () => {
    montar(
      "x",
      true,
      servicoFalso({
        obterModelo: vi.fn(async () => {
          throw new ApiError(404, "x");
        }),
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Modelo não encontrado" }),
    ).toBeInTheDocument();
  });
});

describe("editor de modelo", () => {
  function montar(modeloId?: string, servico = servicoFalso()) {
    const onNavegar = vi.fn();
    render(
      <EditorDeModelo
        servico={servico}
        {...(modeloId ? { modeloId } : {})}
        onNavegar={onNavegar}
      />,
    );
    return { servico, onNavegar };
  }

  const adicionarPonto = async (categoria: string) => {
    fireEvent.click(
      screen.getByRole("button", { name: `Adicionar ponto em ${categoria}` }),
    );
    return screen.findByRole("group", { name: `Novo ponto em ${categoria}` });
  };

  it("novo: nome obrigatório e pelo menos um ponto, sem chamar o servidor", async () => {
    const { servico } = montar();
    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    expect(
      await screen.findByText("Informe o nome do modelo."),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nome" })).toHaveFocus();
    fireEvent.change(screen.getByRole("textbox", { name: "Nome" }), {
      target: { value: "Modelo teste" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    expect(
      await screen.findByText("Adicione pelo menos um ponto."),
    ).toBeInTheDocument();
    expect(servico.criarModelo).not.toHaveBeenCalled();
  });

  it("ponto: título, prazo e entregáveis; pesos dividem e editam à mão", async () => {
    montar();
    const form = await adicionarPonto("Habilidades técnicas");
    expect(within(form).getByRole("textbox", { name: "Título" })).toHaveFocus();
    fireEvent.click(within(form).getByRole("button", { name: "Salvar ponto" }));
    expect(form).toHaveTextContent("Informe o título do ponto.");
    expect(form).toHaveTextContent(
      "Escolha até quando o ponto deve ser feito.",
    );
    expect(form).toHaveTextContent("3 campos precisam de atenção");
    fireEvent.click(
      within(form).getByRole("button", { name: "Adicionar entregável" }),
    );
    fireEvent.click(
      within(form).getByRole("button", { name: "Adicionar entregável" }),
    );
    const pesos = () =>
      within(form)
        .getAllByRole("spinbutton")
        .map((i) => (i as HTMLInputElement).value);
    expect(pesos()).toEqual(["34", "33", "33"]);
    expect(form).toHaveTextContent("Divididos igualmente");
    fireEvent.change(
      within(form).getByRole("spinbutton", {
        name: "Peso do entregável 1, em porcentagem",
      }),
      { target: { value: "50" } },
    );
    expect(pesos()).toEqual(["50", "25", "25"]);
    fireEvent.click(
      within(form).getByRole("button", { name: "Dividir igualmente" }),
    );
    expect(pesos()).toEqual(["34", "33", "33"]);
    expect(within(form).getByText("Total 100%")).toBeInTheDocument();
    fireEvent.click(
      within(form).getByRole("button", { name: "Remover o entregável 3" }),
    );
    expect(pesos()).toEqual(["50", "50"]);
  });

  it("cria: o corpo leva só as categorias com pontos e abre a página do modelo", async () => {
    const { servico, onNavegar } = montar();
    fireEvent.change(screen.getByRole("textbox", { name: "Nome" }), {
      target: { value: "Modelo teste" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Bimestral" }));
    expect(
      screen.getByText("Bimestral: 3 conversas em 6 meses"),
    ).toBeInTheDocument();
    const form = await adicionarPonto("Habilidades técnicas");
    fireEvent.change(within(form).getByRole("textbox", { name: "Título" }), {
      target: { value: "Curso de planilhas" },
    });
    fireEvent.click(within(form).getByRole("combobox", { name: "Prazo" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "Até o 2º mês" }),
    );
    fireEvent.change(
      within(form).getByRole("textbox", { name: "Título do entregável 1" }),
      { target: { value: "Certificado" } },
    );
    fireEvent.click(within(form).getByRole("button", { name: "Salvar ponto" }));
    const ponto = await screen.findByRole("article", {
      name: "Ponto 1: Curso de planilhas",
    });
    expect(ponto).toHaveTextContent("até o 2º mês");
    expect(ponto).toHaveTextContent("Certificado100%");
    expect(
      screen.getByText("1 categoria · 1 ponto · 1 entregável"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    await waitFor(() => expect(servico.criarModelo).toHaveBeenCalledTimes(1));
    expect(vi.mocked(servico.criarModelo).mock.calls[0]![0]).toEqual({
      nome: "Modelo teste",
      descricao: null,
      tituloSugerido: null,
      foco: "crescer_no_cargo",
      publico: null,
      duracaoMeses: 6,
      cadencia: "bimestral",
      plano: {
        categorias: [
          {
            chave: "habilidades_tecnicas",
            pontos: [
              {
                titulo: "Curso de planilhas",
                descricao: null,
                prazoRelativoMes: 2,
                entregaveis: [
                  { titulo: "Certificado", peso: 100, pesoManual: false },
                ],
              },
            ],
          },
        ],
      },
    });
    await waitFor(() =>
      expect(onNavegar).toHaveBeenLastCalledWith({
        tela: "modelo",
        id: "mod-novo",
      }),
    );
  });

  it("editar: carrega o modelo, encurtar a duração acusa o prazo e PUT grava", async () => {
    const { servico, onNavegar } = montar(MODELO_EMPRESA.id);
    expect(await screen.findByRole("textbox", { name: "Nome" })).toHaveValue(
      DETALHE_EMPRESA.nome,
    );
    expect(
      screen.getByRole("article", { name: "Ponto 1: Metas do trimestre" }),
    ).toHaveTextContent("até o 3º mês");
    fireEvent.click(screen.getByRole("combobox", { name: "Duração padrão" }));
    fireEvent.click(await screen.findByRole("option", { name: "2 meses" }));
    expect(
      screen.getByRole("article", { name: "Ponto 1: Metas do trimestre" }),
    ).toHaveTextContent("depois do fim");
    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    expect(
      await screen.findByText("1 ponto tem prazo depois da duração do modelo."),
    ).toBeInTheDocument();
    expect(servico.alterarModelo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("combobox", { name: "Duração padrão" }));
    fireEvent.click(await screen.findByRole("option", { name: "3 meses" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    await waitFor(() =>
      expect(servico.alterarModelo).toHaveBeenCalledWith(
        MODELO_EMPRESA.id,
        expect.objectContaining({ duracaoMeses: 3 }),
      ),
    );
    await waitFor(() =>
      expect(onNavegar).toHaveBeenLastCalledWith({
        tela: "modelo",
        id: MODELO_EMPRESA.id,
      }),
    );
  });

  it("editar ponto, mover e remover", async () => {
    const detalhe = {
      ...DETALHE_EMPRESA,
      plano: [
        {
          ...DETALHE_EMPRESA.plano[0]!,
          pontos: [
            DETALHE_EMPRESA.plano[0]!.pontos[0]!,
            {
              ...DETALHE_EMPRESA.plano[0]!.pontos[0]!,
              titulo: "Segundo ponto",
            },
          ],
        },
      ],
    };
    const { servico } = montar(
      MODELO_EMPRESA.id,
      servicoFalso({ obterModelo: vi.fn(async () => detalhe) }),
    );
    await screen.findByRole("article", { name: "Ponto 2: Segundo ponto" });
    fireEvent.click(
      screen.getByRole("button", { name: "Subir Segundo ponto" }),
    );
    expect(
      screen.getByRole("article", { name: "Ponto 1: Segundo ponto" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Editar Segundo ponto" }),
    );
    const form = screen.getByRole("group", { name: "Editar ponto" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Título" }), {
      target: { value: "Ponto renomeado" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Salvar ponto" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Remover Metas do trimestre" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    await waitFor(() => expect(servico.alterarModelo).toHaveBeenCalled());
    const corpo = vi.mocked(servico.alterarModelo).mock.calls[0]![1];
    expect(corpo.plano.categorias).toHaveLength(1);
    expect(corpo.plano.categorias[0]!.pontos.map((p) => p.titulo)).toEqual([
      "Ponto renomeado",
    ]);
  });

  it("ponto aberto: Escape fecha sem salvar", async () => {
    montar();
    fireEvent.change(screen.getByRole("textbox", { name: "Nome" }), {
      target: { value: "Modelo teste" },
    });
    const form = await adicionarPonto("Habilidades técnicas");
    fireEvent.keyDown(within(form).getByRole("textbox", { name: "Título" }), {
      key: "Escape",
    });
    expect(
      screen.queryByRole("group", {
        name: "Novo ponto em Habilidades técnicas",
      }),
    ).not.toBeInTheDocument();
  });

  it("modelo do sistema não abre no editor", async () => {
    montar(
      MODELO_SISTEMA.id,
      servicoFalso({ obterModelo: vi.fn(async () => DETALHE_SISTEMA) }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Modelos do sistema são só leitura.",
    );
  });

  it("falha 422 do servidor: aviso sem perder o que foi digitado", async () => {
    const { servico } = montar(
      MODELO_EMPRESA.id,
      servicoFalso({
        alterarModelo: vi.fn(async () => {
          throw new ApiError(422, "x", {
            erros: [{ campo: "nome", motivo: "obrigatorio" }],
          });
        }),
      }),
    );
    await screen.findByRole("article", { name: "Ponto 1: Metas do trimestre" });
    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Revise o nome do modelo.",
    );
    expect(servico.alterarModelo).toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Nome" })).toHaveValue(
      DETALHE_EMPRESA.nome,
    );
  });
});

describe("módulo Desenvolvimento", () => {
  function montar(rota: RotaDeDesenvolvimento, podeEditar = true) {
    const onNavegar = vi.fn();
    render(
      <DesenvolvimentoModulo
        servico={servicoFalso()}
        rota={rota}
        podeEditar={podeEditar}
        onNavegar={onNavegar}
      />,
    );
    return onNavegar;
  }

  it("lista, modelos, página e editor pela rota", async () => {
    montar({ tela: "lista" });
    expect(
      await screen.findByRole("table", { name: "PDIs" }),
    ).toBeInTheDocument();
  });

  it("modelos pela rota", async () => {
    montar({ tela: "modelos", origem: "empresa" });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Modelos de PDI" }),
    ).toBeInTheDocument();
  });

  it("editor sem poder editar: aviso, sem formulário", () => {
    montar({ tela: "novoModelo" }, false);
    expect(
      screen.getByText("Quem cria e edita modelos é o RH ou o DP."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Salvar modelo" }),
    ).not.toBeInTheDocument();
  });

  it("sem empresa ativa: pede a escolha", () => {
    render(
      <DesenvolvimentoModulo
        servico={servicoFalso()}
        rota={{ tela: "lista" }}
        podeEditar
        semEmpresa
        onNavegar={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Escolha uma empresa ativa",
    );
  });
});

describe("trilha do módulo", () => {
  it("cada tela acrescenta o próprio nível; Modelos volta à galeria", () => {
    const onNavegar = vi.fn();
    expect(niveisDaTrilha({ tela: "lista" }, onNavegar)).toBeNull();
    expect(
      niveisDaTrilha({ tela: "modelos", origem: "empresa" }, onNavegar)?.map(
        (n) => n.rotulo,
      ),
    ).toEqual(["Modelos"]);
    const novo = niveisDaTrilha({ tela: "novoModelo" }, onNavegar)!;
    expect(novo.map((n) => n.rotulo)).toEqual(["Modelos", "Novo modelo"]);
    novo[0]!.onSelecionar!();
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "modelos",
      origem: "sistema",
    });
    expect(
      niveisDaTrilha({ tela: "editarModelo", id: "m" }, onNavegar)?.map(
        (n) => n.rotulo,
      ),
    ).toEqual(["Modelos", "Editar modelo"]);
    expect(
      niveisDaTrilha({ tela: "rascunho", id: "p" }, onNavegar)?.map(
        (n) => n.rotulo,
      ),
    ).toEqual(["Novo PDI"]);
  });
});
