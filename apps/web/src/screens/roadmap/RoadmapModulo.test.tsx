/**
 * T241 — tela do Roadmap com um cliente falso: quadro, cartão e curtida
 * (R-211 a R-214), sugerir melhoria (R-215), curadoria do master com as
 * pendentes, a busca e a revisão (R-217, R-218) e nada de IA (R-219).
 * Dados sintéticos.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  type ClienteDoRoadmap,
  ErroDoRoadmap,
  type ItemDoRoadmap,
  type QuadroDoRoadmap,
} from "../../api/roadmapClient";
import { RoadmapModulo } from "./RoadmapModulo";

// Telas com painel lateral: consultas por papel são lentas no jsdom.
vi.setConfig({ testTimeout: 20_000 });

const item = (p: Partial<ItemDoRoadmap> = {}): ItemDoRoadmap => ({
  numero: 1,
  titulo: "Exportar férias em planilha",
  descricao: "Baixar o relatório de férias em planilha.",
  situacao: "ideias",
  destaque: false,
  curtidas: 0,
  curtidoPorMim: false,
  criadoEm: "2026-12-08T13:00:00.000Z",
  ...p,
});

function clienteFalso(
  quadro: QuadroDoRoadmap,
  extra: Partial<ClienteDoRoadmap> = {},
): ClienteDoRoadmap {
  return {
    listar: vi.fn().mockResolvedValue(quadro),
    sugerir: vi.fn().mockResolvedValue({ numero: 9 }),
    curtir: vi.fn().mockResolvedValue({ curtido: true, curtidas: 1 }),
    revisar: vi
      .fn()
      .mockImplementation(async (numero: number, r) => item({ numero, ...r })),
    recusar: vi.fn().mockImplementation(async (numero: number) => ({
      numero,
      situacao: "recusado",
    })),
    excluir: vi.fn().mockResolvedValue(undefined),
    ...extra,
  } as ClienteDoRoadmap;
}

const coluna = (nome: string) =>
  screen.getByRole("region", { name: new RegExp(`^${nome}`) });

describe("Roadmap — quadro de quem usa o painel (R-211 a R-214)", () => {
  it("cabeçalho, quatro colunas na ordem, contagem e coluna vazia", async () => {
    const cliente = clienteFalso({
      curadoria: false,
      itens: [
        item({ numero: 1, situacao: "ideias" }),
        item({ numero: 2, titulo: "Feriados", situacao: "ideias" }),
        item({ numero: 3, titulo: "Ponto no celular", situacao: "entregue" }),
      ],
    });
    render(<RoadmapModulo cliente={cliente} />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Roadmap" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sugerir melhoria" }),
    ).toBeInTheDocument();
    await screen.findByText("Feriados");
    const titulos = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(titulos).toEqual([
      "Ideias",
      "Planejado",
      "Em desenvolvimento",
      "Entregue",
    ]);
    expect(within(coluna("Ideias")).getByText("2 itens")).toBeInTheDocument();
    expect(within(coluna("Entregue")).getByText("1 item")).toBeInTheDocument();
    expect(
      within(coluna("Planejado")).getByText("Nenhum item"),
    ).toBeInTheDocument();
  });

  it("cartão: título, descrição, destaque e curtida com plural", async () => {
    const cliente = clienteFalso({
      curadoria: false,
      itens: [
        item({ destaque: true, curtidas: 1, curtidoPorMim: true }),
        item({ numero: 2, titulo: "Feriados", curtidas: 3 }),
      ],
    });
    render(<RoadmapModulo cliente={cliente} />);
    const titulo = await screen.findByRole("heading", {
      level: 3,
      name: "Exportar férias em planilha",
    });
    const cartao = titulo.closest("li")!;
    expect(
      within(cartao).getByText("Baixar o relatório de férias em planilha."),
    ).toBeInTheDocument();
    expect(within(cartao).getByText("Destaque")).toBeInTheDocument();
    const curtir = within(cartao).getByRole("button", {
      name: "Curtir “Exportar férias em planilha” · 1 curtida",
    });
    expect(curtir).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Curtir “Feriados” · 3 curtidas" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("descrição igual ao título não se repete no cartão nem na pendente", async () => {
    const igual = "Exportar férias em planilha";
    render(
      <RoadmapModulo
        cliente={clienteFalso({
          curadoria: true,
          itens: [
            item({ descricao: igual }),
            item({
              numero: 2,
              titulo: "Feriados",
              descricao: "Feriados",
              situacao: "pendente",
              sugeridoPor: null,
            }),
          ],
        })}
      />,
    );
    await screen.findByText(igual);
    expect(screen.getAllByText(igual)).toHaveLength(1);
    expect(screen.getAllByText("Feriados")).toHaveLength(1);
  });

  it("curtida em andamento ignora o segundo clique", async () => {
    let responder: (v: {
      curtido: boolean;
      curtidas: number;
    }) => void = () => {};
    const curtir = vi.fn(
      () =>
        new Promise<{ curtido: boolean; curtidas: number }>((ok) => {
          responder = ok;
        }),
    );
    const cliente = clienteFalso(
      { curadoria: false, itens: [item({ numero: 4 })] },
      { curtir },
    );
    render(<RoadmapModulo cliente={cliente} />);
    const botao = await screen.findByRole("button", { name: /^Curtir/ });
    fireEvent.click(botao);
    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-busy", "true");
    expect(curtir).toHaveBeenCalledTimes(1);
    responder({ curtido: true, curtidas: 1 });
    await waitFor(() => expect(botao).not.toHaveAttribute("aria-busy"));
    fireEvent.click(botao);
    expect(curtir).toHaveBeenCalledTimes(2);
  });

  it("curtir alterna e atualiza o total pela resposta", async () => {
    const curtir = vi
      .fn()
      .mockResolvedValueOnce({ curtido: true, curtidas: 5 })
      .mockResolvedValueOnce({ curtido: false, curtidas: 4 });
    const cliente = clienteFalso(
      { curadoria: false, itens: [item({ numero: 4, curtidas: 4 })] },
      { curtir },
    );
    render(<RoadmapModulo cliente={cliente} />);
    const botao = await screen.findByRole("button", { name: /^Curtir/ });
    fireEvent.click(botao);
    await waitFor(() =>
      expect(botao).toHaveAccessibleName(
        "Curtir “Exportar férias em planilha” · 5 curtidas",
      ),
    );
    expect(botao).toHaveAttribute("aria-pressed", "true");
    expect(curtir).toHaveBeenCalledWith(4);
    fireEvent.click(botao);
    await waitFor(() => expect(botao).toHaveAttribute("aria-pressed", "false"));
    expect(botao).toHaveAccessibleName(
      "Curtir “Exportar férias em planilha” · 4 curtidas",
    );
  });

  it("falha ao carregar mostra o convite a atualizar", async () => {
    const listar = vi
      .fn()
      .mockRejectedValueOnce(new ErroDoRoadmap(500, {}))
      .mockResolvedValueOnce({ curadoria: false, itens: [] });
    render(
      <RoadmapModulo
        cliente={clienteFalso({ curadoria: false, itens: [] }, { listar })}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar o roadmap.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    expect(await screen.findAllByText("Nenhum item")).toHaveLength(4);
  });

  it("sem IA em lugar nenhum (R-219)", async () => {
    render(
      <RoadmapModulo
        cliente={clienteFalso({
          curadoria: true,
          itens: [item({ situacao: "pendente" })],
        })}
      />,
    );
    await screen.findByText(/Pendentes de aprovação/);
    fireEvent.click(screen.getByRole("button", { name: /^Revisar/ }));
    await screen.findByRole("dialog");
    expect(document.body.textContent).not.toMatch(/\bIA\b|intelig/i);
  });
});

describe("Roadmap — sugerir melhoria (R-215)", () => {
  it("painel lateral: contador, envio e confirmação", async () => {
    const cliente = clienteFalso({ curadoria: false, itens: [] });
    render(<RoadmapModulo cliente={cliente} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Sugerir melhoria" }),
    );
    const painel = await screen.findByRole("dialog", {
      name: "Sugerir melhoria",
    });
    const enviar = within(painel).getByRole("button", {
      name: "Enviar sugestão",
    });
    expect(enviar).toBeDisabled();
    const campo = within(painel).getByLabelText(
      "Qual melhoria ou ajuste você quer sugerir?",
    );
    expect(campo).toHaveAttribute("maxLength", "500");
    expect(within(painel).getByText("0/500")).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "  Filtro por cargo  " } });
    expect(within(painel).getByText("20/500")).toBeInTheDocument();
    fireEvent.click(enviar);
    expect(
      await within(painel).findByRole("heading", { name: "Sugestão enviada" }),
    ).toBeInTheDocument();
    expect(cliente.sugerir).toHaveBeenCalledWith("Filtro por cargo");
    fireEvent.click(
      within(painel).getByRole("button", { name: "Voltar ao quadro" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Sugerir melhoria" }),
      ).not.toBeInTheDocument(),
    );
    // Reabrir começa limpo.
    fireEvent.click(screen.getByRole("button", { name: "Sugerir melhoria" }));
    expect(
      await screen.findByLabelText(
        "Qual melhoria ou ajuste você quer sugerir?",
      ),
    ).toHaveValue("");
  });

  it("falha no envio mantém o texto e avisa", async () => {
    const cliente = clienteFalso(
      { curadoria: false, itens: [] },
      { sugerir: vi.fn().mockRejectedValue(new ErroDoRoadmap(500, {})) },
    );
    render(<RoadmapModulo cliente={cliente} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Sugerir melhoria" }),
    );
    const painel = await screen.findByRole("dialog");
    const campo = within(painel).getByRole("textbox");
    fireEvent.change(campo, { target: { value: "Relatório anual" } });
    fireEvent.click(
      within(painel).getByRole("button", { name: "Enviar sugestão" }),
    );
    expect(await within(painel).findByRole("alert")).toHaveTextContent(
      "Não foi possível enviar a sugestão. Tente de novo.",
    );
    expect(campo).toHaveValue("Relatório anual");
  });
});

describe("Roadmap — curadoria do master (R-217, R-218)", () => {
  const pendente = item({
    numero: 10,
    titulo: "Atalho de aprovação de férias",
    descricao: "Atalho de aprovação de férias no painel.",
    textoOriginal: "Atalho de aprovação de férias no painel.",
    situacao: "pendente",
    sugeridoPor: {
      nome: "Ana Sintética",
      email: "ana@example.test",
      empresa: "Empresa Sintética",
    },
  });
  const outraPendente = item({
    numero: 11,
    titulo: "Relatório de admissões",
    descricao: "Relatório mensal.",
    textoOriginal: "Relatório mensal por unidade.",
    situacao: "pendente",
    sugeridoPor: null,
  });
  const planejado = item({
    numero: 12,
    titulo: "Feriados municipais",
    situacao: "planejado",
    curtidas: 2,
    textoOriginal: "Feriados da cidade.",
    sugeridoPor: null,
  });
  const quadro = {
    curadoria: true,
    itens: [pendente, outraPendente, planejado],
  };

  it("cabeçalho da curadoria, sem Sugerir; pendentes com busca sem acento", async () => {
    render(<RoadmapModulo cliente={clienteFalso(quadro)} />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Roadmap · Curadoria",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sugerir melhoria" }),
    ).not.toBeInTheDocument();
    const bloco = screen.getByRole("region", {
      name: "Pendentes de aprovação (2)",
    });
    expect(within(bloco).getByText("Ana Sintética")).toBeInTheDocument();
    expect(within(bloco).getByText("ana@example.test")).toBeInTheDocument();
    expect(within(bloco).getByText("Empresa Sintética")).toBeInTheDocument();
    expect(
      within(bloco).getAllByText(/^\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/),
    ).toHaveLength(2);
    expect(within(bloco).getByText("Conta removida")).toBeInTheDocument();
    const busca = within(bloco).getByRole("searchbox", {
      name: "Buscar nas pendentes",
    });
    fireEvent.change(busca, { target: { value: "APROVACAO" } });
    expect(within(bloco).queryByText("Relatório de admissões")).toBeNull();
    expect(
      within(bloco).getByText("Atalho de aprovação de férias"),
    ).toBeInTheDocument();
    // B3 — a busca também olha o texto original.
    fireEvent.change(busca, { target: { value: "unidade" } });
    expect(
      within(bloco).getByText("Relatório de admissões"),
    ).toBeInTheDocument();
    fireEvent.change(busca, { target: { value: "inexistente" } });
    expect(
      within(bloco).getByText("Nenhum item encontrado"),
    ).toBeInTheDocument();
    // Pendentes ficam fora das colunas; a curtida é só contagem.
    expect(
      within(coluna("Ideias")).getByText("Nenhum item"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Curtir/ })).toBeNull();
    expect(
      within(coluna("Planejado")).getByText("2 curtidas"),
    ).toBeInTheDocument();
  });

  it("sem pendentes, o bloco some", async () => {
    render(
      <RoadmapModulo
        cliente={clienteFalso({ curadoria: true, itens: [planejado] })}
      />,
    );
    await screen.findByText("Feriados municipais");
    expect(screen.queryByText(/Pendentes de aprovação/)).toBeNull();
  });

  it("recusar pela lista some com a pendente e avisa", async () => {
    const cliente = clienteFalso(quadro);
    render(<RoadmapModulo cliente={cliente} />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Recusar “Relatório de admissões”",
      }),
    );
    await waitFor(() => expect(cliente.recusar).toHaveBeenCalledWith(11));
    expect(await screen.findByText("Sugestão recusada")).toBeInTheDocument();
    expect(cliente.listar).toHaveBeenCalledTimes(2);
  });

  it("aprovar para Ideias abre a revisão com Ideias escolhido e salva", async () => {
    const cliente = clienteFalso(quadro);
    render(<RoadmapModulo cliente={cliente} />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Aprovar “Atalho de aprovação de férias” para Ideias",
      }),
    );
    const painel = await screen.findByRole("dialog", {
      name: "Revisar sugestão",
    });
    expect(within(painel).getByText("Ana Sintética")).toBeInTheDocument();
    expect(
      within(painel).getByText("Atalho de aprovação de férias no painel.", {
        selector: "blockquote",
      }),
    ).toBeInTheDocument();
    expect(within(painel).getByLabelText("Situação")).toHaveValue("ideias");
    const titulo = within(painel).getByLabelText("Título");
    expect(titulo).toHaveAttribute("maxLength", "100");
    fireEvent.change(titulo, { target: { value: "Aprovar férias rápido" } });
    fireEvent.click(within(painel).getByLabelText("Destaque"));
    fireEvent.click(
      within(painel).getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() =>
      expect(cliente.revisar).toHaveBeenCalledWith(10, {
        titulo: "Aprovar férias rápido",
        descricao: "Atalho de aprovação de férias no painel.",
        situacao: "ideias",
        destaque: true,
      }),
    );
    expect(await screen.findByText("Item atualizado")).toBeInTheDocument();
  });

  it("descrição acima de 140 não salva e avisa", async () => {
    const longa = item({
      ...pendente,
      descricao: "x".repeat(200),
      textoOriginal: "x".repeat(200),
    });
    const cliente = clienteFalso({ curadoria: true, itens: [longa] });
    render(<RoadmapModulo cliente={cliente} />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Revisar “Atalho de aprovação de férias”",
      }),
    );
    const painel = await screen.findByRole("dialog");
    expect(within(painel).getByText("200/140")).toBeInTheDocument();
    fireEvent.click(
      within(painel).getByRole("button", { name: "Salvar alterações" }),
    );
    expect(
      await within(painel).findByText("Use no máximo 140 caracteres."),
    ).toBeInTheDocument();
    expect(cliente.revisar).not.toHaveBeenCalled();
  });

  it("cartão do quadro abre a edição; excluir pede confirmação", async () => {
    const cliente = clienteFalso(quadro);
    render(<RoadmapModulo cliente={cliente} />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Revisar “Feriados municipais”",
      }),
    );
    const painel = await screen.findByRole("dialog", { name: "Editar item" });
    expect(within(painel).getByLabelText("Situação")).toHaveValue("planejado");
    fireEvent.click(within(painel).getByRole("button", { name: "Excluir" }));
    expect(cliente.excluir).not.toHaveBeenCalled();
    expect(
      within(painel).getByText(
        "Excluir “Feriados municipais”? O item e as curtidas somem e não dá para desfazer.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      within(painel).getByRole("button", { name: "Excluir item" }),
    );
    await waitFor(() => expect(cliente.excluir).toHaveBeenCalledWith(12));
    expect(await screen.findByText("Item excluído")).toBeInTheDocument();
  });
});
