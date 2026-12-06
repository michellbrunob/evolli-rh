/**
 * T231 — R-106, R-107, R-110 e R-114; T232 — R-24 e R-25: banco de talentos
 * e perfil com cliente falso e dados sintéticos (cartões, atalhos com
 * contagem, coluna "Vagas", janela de filtros com vários valores, seleção e
 * lote, Esc, lixeira da linha, planilha que segue os filtros, estado vazio,
 * abas do perfil, anterior/próxima, editar dados, link do perfil, anotação
 * e o visualizador do currículo).
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type ItemDoBanco,
  type PaginaDoBanco,
  type PerfilDoTalento as Perfil,
} from "../../api/recrutamentoClient";
import {
  avisoDeLevarAVaga,
  BancoDeTalentos,
  colunaDeVagas,
  dadosDoTalento,
  FILTROS_VAZIOS,
  filtrosParaOServidor,
  iniciais,
  PerfilDoTalento,
  quandoAtualizado,
  quantosFiltros,
  textoDaSelecao,
} from "./BancoDeTalentos";
import { ProvedorDeAvisos } from "../pesquisas/avisos";
import { faixaMostrada } from "./PaginacaoMostrando";
import {
  abreNaTela,
  proximoZoom,
  VisualizadorDeCurriculo,
} from "./VisualizadorDeCurriculo";

function item(i: number, extra: Partial<ItemDoBanco> = {}): ItemDoBanco {
  return {
    id: `t${i}`,
    nome: `Pessoa ${i}`,
    sobrenome: null,
    email: `p${i}@exemplo.com`,
    telefone: null,
    cidade: "Curitiba",
    uf: "PR",
    cargoDesejado: null,
    experiencia: null,
    origem: "candidatura",
    situacao: "sem_processo",
    criadoEm: "2026-11-01T12:00:00.000Z",
    novo: false,
    temCurriculo: false,
    ultimaVaga: null,
    vagas: 0,
    ...extra,
  };
}

function pagina(itens: ItemDoBanco[], total = itens.length): PaginaDoBanco {
  return {
    resumo: {
      total,
      emProcesso: 0,
      novos: 0,
      cadastroAberto: 4,
      peloRh: 0,
      ultimos30: 1,
      vagasEmProcesso: 2,
      importados: 1,
    },
    segmentos: {
      todos: total,
      em_processo: 3,
      ja_participaram: 5,
      cadastro_aberto: 4,
      importados: 1,
    },
    facetas: {
      situacao: { em_processo: 3, sem_vaga: 19, contratado: 1 },
      origem: {
        candidatura: 17,
        cadastro_aberto: 4,
        importado: 1,
        cadastrado_rh: 1,
      },
      locais: [{ valor: "PR|curitiba", rotulo: "Curitiba, PR", n: 23 }],
    },
    total,
    pagina: 1,
    paginas: Math.max(1, Math.ceil(total / 20)),
    porPagina: 20,
    itens,
  };
}

const processo = (
  titulo: string,
  aberta: boolean,
  etapa: "triagem" | "entrevista" = "triagem",
) => ({ vagaId: titulo, titulo, etapa, aberta, contratada: false });

describe("regras puras", () => {
  it("concordância, faixa mostrada e aviso de levar à vaga", () => {
    expect(textoDaSelecao(1)).toBe("1 pessoa selecionada");
    expect(textoDaSelecao(3)).toBe("3 pessoas selecionadas");
    expect(faixaMostrada(2, 20, 53)).toBe("Mostrando 21–40 de 53");
    expect(faixaMostrada(3, 20, 53)).toBe("Mostrando 41–53 de 53");
    expect(faixaMostrada(1, 20, 0)).toBe("");
    expect(avisoDeLevarAVaga({ adicionados: 2, jaEstavam: 1 }, null)).toEqual({
      titulo: "2 pessoas entraram em Inscritos na vaga",
      texto: "1 já estava na vaga e não foi duplicada.",
    });
    expect(avisoDeLevarAVaga({ adicionados: 0, jaEstavam: 1 }, "Ana")).toEqual({
      titulo: "Ana já estava nesta vaga",
    });
    expect(proximoZoom(300, 1)).toBe(300);
    expect(proximoZoom(50, -1)).toBe(50);
    expect(abreNaTela("PDF")).toBe(true);
    expect(abreNaTela("docx")).toBe(false);
  });

  it("filtros da janela: um número por grupo; vários valores por vírgula", () => {
    expect(quantosFiltros(FILTROS_VAZIOS)).toBe(0);
    const f = {
      situacoes: ["sem_vaga", "contratado"] as const,
      origens: ["importado"] as const,
      experiencias: [] as const,
      local: "PR|curitiba",
    };
    expect(quantosFiltros(f)).toBe(3);
    expect(
      quantosFiltros({ ...FILTROS_VAZIOS, experiencias: ["ate_2_anos"] }),
    ).toBe(1);
    expect(filtrosParaOServidor(f)).toEqual({
      situacao: "sem_vaga,contratado",
      origem: "importado",
      local: "PR|curitiba",
    });
    expect(filtrosParaOServidor(FILTROS_VAZIOS)).toEqual({});
  });

  it("Atualizado: agora, minutos, horas e, depois de um dia, a data", () => {
    const base = Date.parse("2026-11-20T15:00:00.000Z");
    const antes = (ms: number) => new Date(base - ms).toISOString();
    expect(quandoAtualizado(antes(59_000), base)).toBe("agora");
    expect(quandoAtualizado(antes(60_000), base)).toBe("há 1 min");
    expect(quandoAtualizado(antes(59 * 60_000), base)).toBe("há 59 min");
    expect(quandoAtualizado(antes(60 * 60_000), base)).toBe("há 1 h");
    expect(quandoAtualizado(antes(23 * 3_600_000), base)).toBe("há 23 h");
    expect(quandoAtualizado(antes(24 * 3_600_000), base)).toMatch(
      /^\d{2}\/\d{2}$/,
    );
    expect(iniciais("  ana maria souza ")).toBe("AM");
  });

  it("coluna Vagas: colaborador, uma, várias, anteriores e nenhuma", () => {
    expect(colunaDeVagas(item(1, { situacao: "contratado" }))).toEqual({
      tipo: "colaborador",
    });
    expect(colunaDeVagas(item(1))).toEqual({ tipo: "nenhuma" });
    expect(
      colunaDeVagas(
        item(1, { processos: [processo("A", false), processo("B", true)] }),
      ),
    ).toEqual({ tipo: "uma", titulo: "B", etapa: "Triagem" });
    expect(
      colunaDeVagas(
        item(1, { processos: [processo("A", true), processo("B", true)] }),
      ),
    ).toEqual({ tipo: "varias", n: 2 });
    expect(
      colunaDeVagas(
        item(1, {
          processos: [processo("A", false, "entrevista"), processo("B", false)],
        }),
      ),
    ).toEqual({ tipo: "anteriores", n: 2, titulo: "A", etapa: "Entrevista" });
  });
});

describe("R-24 — banco de talentos", () => {
  it("cartões, atalhos com contagem, seleção com lote e Esc", async () => {
    const itens = [
      item(1, { processos: [processo("Vaga Teste", true)] }),
      item(2, { novo: true }),
      item(3),
    ];
    const talentos = vi.fn().mockResolvedValue(pagina(itens, 23));
    const listarVagas = vi.fn().mockResolvedValue({
      vagas: [
        {
          id: "v1",
          titulo: "Vaga Teste",
          situacao: "publicada",
          cidade: "Curitiba",
          uf: "PR",
        },
      ],
    });
    const adicionarDoBanco = vi
      .fn()
      .mockResolvedValue({ adicionados: 2, jaEstavam: 0 });
    const excluirTalentos = vi.fn().mockResolvedValue({ excluidos: 3 });
    const cliente = {
      talentos,
      listarVagas,
      adicionarDoBanco,
      excluirTalentos,
    } as unknown as ClienteDoRecrutamento;
    render(<BancoDeTalentos cliente={cliente} onNavegar={vi.fn()} />);

    expect(await screen.findByText("Mostrando 1–20 de 23")).toBeInTheDocument();
    expect(
      screen.getByText("1 entrou nos últimos 30 dias"),
    ).toBeInTheDocument();
    expect(screen.getByText("Em 2 vagas abertas")).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Importados (1)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Todos (23)" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Coluna Vagas: título da vaga aberta e a etapa.
    const linha1 = screen.getByText("Pessoa 1").closest("tr")!;
    expect(within(linha1).getByText("Vaga Teste")).toBeInTheDocument();
    expect(within(linha1).getByText("Triagem")).toBeInTheDocument();
    expect(
      within(screen.getByText("Pessoa 2").closest("tr")!).getByText("Novo"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Selecionar Pessoa 1"));
    expect(screen.getByText("1 pessoa selecionada")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("1 pessoa selecionada")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Selecionar Pessoa 1"));
    fireEvent.click(screen.getByLabelText("Selecionar Pessoa 2"));
    expect(screen.getByText("2 pessoas selecionadas")).toBeInTheDocument();

    // Adicionar a uma vaga: as duas pessoas de uma vez (vaga já escolhida).
    fireEvent.click(
      within(
        screen.getByRole("toolbar", { name: "Ações das pessoas selecionadas" }),
      ).getByRole("button", { name: "Adicionar a uma vaga" }),
    );
    const radio = await screen.findByRole("radio", { name: /Vaga Teste/ });
    await waitFor(() => expect(radio).toBeChecked());
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar 2 pessoas" }),
    );
    await waitFor(() =>
      expect(adicionarDoBanco).toHaveBeenCalledWith("v1", ["t1", "t2"]),
    );
    await waitFor(() =>
      expect(screen.queryByText("2 pessoas selecionadas")).toBeNull(),
    );

    // Excluir do banco em lote: exige escrever a quantidade.
    fireEvent.click(screen.getByLabelText("Marcar a página"));
    expect(screen.getByText("3 pessoas selecionadas")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Excluir do banco" }));
    const excluir = await screen.findByRole("button", {
      name: "Excluir 3 pessoas",
    });
    expect(excluir).toBeDisabled();
    const campo = screen.getByLabelText("Para confirmar, escreva 3");
    fireEvent.change(campo, { target: { value: "2" } });
    expect(excluir).toBeDisabled();
    fireEvent.change(campo, { target: { value: " 3 " } });
    fireEvent.click(excluir);
    await waitFor(() =>
      expect(excluirTalentos).toHaveBeenCalledWith(["t1", "t2", "t3"], "3"),
    );
  });

  it("atalho vai ao servidor; a lixeira da linha pede o nome", async () => {
    const talentos = vi.fn().mockResolvedValue(pagina([item(1)]));
    const excluirTalento = vi.fn().mockResolvedValue({ ok: true });
    const onNavegar = vi.fn();
    const cliente = {
      talentos,
      excluirTalento,
    } as unknown as ClienteDoRecrutamento;
    render(<BancoDeTalentos cliente={cliente} onNavegar={onNavegar} />);
    await screen.findByText("Mostrando 1–1 de 1");

    fireEvent.click(screen.getByRole("tab", { name: "Importados (1)" }));
    await waitFor(() =>
      expect(talentos).toHaveBeenLastCalledWith(
        expect.objectContaining({ segmento: "importados", pagina: 1 }),
      ),
    );

    // A lixeira não abre o perfil (o clique na linha abre).
    fireEvent.click(
      screen.getByRole("button", { name: "Excluir Pessoa 1 do banco" }),
    );
    expect(onNavegar).not.toHaveBeenCalled();
    fireEvent.change(
      await screen.findByLabelText("Para confirmar, escreva Pessoa 1"),
      { target: { value: "Pessoa 1" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Excluir dados" }));
    await waitFor(() =>
      expect(excluirTalento).toHaveBeenCalledWith("t1", "Pessoa 1"),
    );

    fireEvent.click(screen.getByText("Curitiba, PR"));
    expect(onNavegar).toHaveBeenCalledWith({
      tela: "talento",
      talentoId: "t1",
    });
  });

  it("banco vazio: só o estado vazio, com copiar link e importar", async () => {
    const onNavegar = vi.fn();
    const cliente = {
      talentos: vi.fn().mockResolvedValue(pagina([], 0)),
    } as unknown as ClienteDoRecrutamento;
    render(<BancoDeTalentos cliente={cliente} onNavegar={onNavegar} />);
    expect(
      await screen.findByText("Seu banco de talentos começa aqui"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Filtrar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Exportar" })).toBeNull();
    expect(screen.queryByText("Pessoas no banco")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Copiar link de cadastro" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Importar currículos" }),
    );
    expect(onNavegar).toHaveBeenCalledWith({ tela: "importar", vagaId: null });
  });

  it("erro ao carregar: aviso e tentar de novo", async () => {
    const talentos = vi
      .fn()
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce(pagina([item(1)]));
    const cliente = { talentos } as unknown as ClienteDoRecrutamento;
    render(<BancoDeTalentos cliente={cliente} onNavegar={vi.fn()} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(await screen.findByText("Mostrando 1–1 de 1")).toBeInTheDocument();
  });

  it("janela de filtros: vários valores vão juntos ao servidor", async () => {
    const talentos = vi.fn().mockResolvedValue(pagina([item(1)]));
    const cliente = { talentos } as unknown as ClienteDoRecrutamento;
    render(<BancoDeTalentos cliente={cliente} onNavegar={vi.fn()} />);
    await screen.findByText("Mostrando 1–1 de 1");

    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    fireEvent.click(
      await screen.findByRole("checkbox", { name: /Sem vaga no momento/ }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Virou colaborador/ }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /^Importado/ }));
    fireEvent.click(screen.getByRole("button", { name: "Até 2 anos" }));
    // A contagem do rodapé usa os filtros marcados (sem aplicar ainda).
    await waitFor(() =>
      expect(talentos).toHaveBeenLastCalledWith(
        expect.objectContaining({
          situacao: "sem_vaga,contratado",
          origem: "importado",
          experiencia: "ate_2_anos",
        }),
      ),
    );
    fireEvent.click(await screen.findByRole("button", { name: /^Ver / }));
    expect(
      await screen.findByRole("button", { name: "Filtrar, 3 filtros ativos" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(talentos).toHaveBeenLastCalledWith(
        expect.objectContaining({
          situacao: "sem_vaga,contratado",
          origem: "importado",
          experiencia: "ate_2_anos",
          pagina: 1,
        }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(
      await screen.findByRole("button", { name: "Filtrar" }),
    ).toBeInTheDocument();
  });

  it("busca vai ao servidor depois da digitação; planilha segue a tela", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const talentos = vi.fn().mockResolvedValue(pagina([item(1)]));
      const exportarBanco = vi.fn().mockResolvedValue({ talentos: [] });
      const cliente = {
        talentos,
        exportarBanco,
      } as unknown as ClienteDoRecrutamento;
      render(
        <ProvedorDeAvisos>
          <BancoDeTalentos cliente={cliente} onNavegar={vi.fn()} />
        </ProvedorDeAvisos>,
      );
      await screen.findByText("Mostrando 1–1 de 1");
      fireEvent.change(
        screen.getByPlaceholderText("Buscar por nome, cargo, CPF ou e-mail"),
        { target: { value: "Londrina" } },
      );
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      await waitFor(() =>
        expect(talentos).toHaveBeenLastCalledWith(
          expect.objectContaining({ busca: "Londrina", pagina: 1 }),
        ),
      );
      fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
      await waitFor(() =>
        expect(exportarBanco).toHaveBeenCalledWith(
          expect.objectContaining({ busca: "Londrina", segmento: "todos" }),
        ),
      );
      expect(
        await screen.findByText("Nada para exportar com esses filtros."),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

const PERFIL: Perfil = {
  talento: {
    id: "t1",
    nome: "Ana",
    sobrenome: "Teste",
    email: "ana@exemplo.com",
    cpf: null,
    telefone: "41999990000",
    cep: null,
    cidade: "Curitiba",
    uf: "PR",
    bairro: null,
    cargoDesejado: "Analista",
    experiencia: null,
    sobre: null,
    origem: "cadastrado_rh",
    colaboradorId: null,
    criadoEm: "2026-11-01T12:00:00.000Z",
    situacao: "sem_processo",
  },
  candidaturas: [],
  curriculos: [
    {
      id: "cv1",
      formato: "pdf",
      tamanhoBytes: 2048,
      nomeOriginal: null,
      situacao: "aprovado",
      enviadoPor: "rh",
      criadoEm: "2026-11-01T12:00:00.000Z",
    },
  ],
  anotacoes: [],
};

describe("R-25 — perfil do talento", () => {
  const original = navigator.clipboard;
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });
  afterEach(() => {
    Object.assign(navigator, { clipboard: original });
    sessionStorage.clear();
  });

  function abrirMais() {
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Mais ações do perfil" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
  }

  it("edita os dados (recusa por campo) e copia o link pelo menu", async () => {
    const corrigirTalento = vi
      .fn()
      .mockRejectedValueOnce(
        new ErroDoRecrutamento(422, {
          codigo: "dados_invalidos",
          camposRecusados: [{ campo: "email", motivo: "em_uso" }],
        }),
      )
      .mockResolvedValueOnce({ id: "t1" });
    const cliente = {
      talento: vi.fn().mockResolvedValue(PERFIL),
      corrigirTalento,
      urlDoCurriculo: (id: string) => `/cv/${id}`,
      arquivoDoCurriculo: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    render(
      <PerfilDoTalento
        cliente={cliente}
        talentoId="t1"
        aba="resumo"
        onNavegar={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Ana Teste" }),
    ).toBeInTheDocument();
    expect(screen.getByText("(41) 99999-0000")).toBeInTheDocument();

    abrirMais();
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /Copiar link do perfil/ }),
    );
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        expect.stringContaining("#/recrutamento/banco-de-talentos/t1"),
      ),
    );

    abrirMais();
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /Editar dados/ }),
    );
    const email = await screen.findByLabelText("E-mail * (edição)");
    expect(email).toHaveValue("ana@exemplo.com");
    expect(screen.getByLabelText("Telefone com DDD (edição)")).toHaveValue(
      "(41) 99999-0000",
    );
    fireEvent.change(email, { target: { value: "ana2@exemplo.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar dados" }));
    expect(
      await screen.findByText("Já é de outra pessoa do banco de talentos."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar dados" }));
    await waitFor(() => expect(corrigirTalento).toHaveBeenCalledTimes(2));
    expect(corrigirTalento.mock.calls[1]?.[1]).toMatchObject({
      nome: "Ana",
      sobrenome: "Teste",
      email: "ana2@exemplo.com",
      telefone: "(41) 99999-0000",
    });
  });

  it("abas trocam a rota sem novo histórico; anotação na aba Anotações", async () => {
    const anotarTalento = vi.fn().mockResolvedValue({ id: "a1" });
    const onNavegar = vi.fn();
    const cliente = {
      talento: vi.fn().mockResolvedValue(PERFIL),
      anotarTalento,
      urlDoCurriculo: (id: string) => `/cv/${id}`,
      arquivoDoCurriculo: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    const { rerender } = render(
      <PerfilDoTalento
        cliente={cliente}
        talentoId="t1"
        aba="resumo"
        onNavegar={onNavegar}
      />,
    );
    await screen.findByRole("heading", { level: 1, name: "Ana Teste" });
    expect(
      screen.getByText("Ainda não participou de nenhuma vaga.", {
        exact: false,
      }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Vagas" }));
    expect(onNavegar).toHaveBeenLastCalledWith(
      { tela: "talento", talentoId: "t1", aba: "vagas" },
      { substituir: true },
    );

    rerender(
      <PerfilDoTalento
        cliente={cliente}
        talentoId="t1"
        aba="anotacoes"
        onNavegar={onNavegar}
      />,
    );
    fireEvent.change(screen.getByLabelText("Nova anotação"), {
      target: { value: "Boa conversa" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar anotação" }));
    await waitFor(() =>
      expect(anotarTalento).toHaveBeenCalledWith("t1", "Boa conversa"),
    );
  });

  it("anterior e próxima pela ordem da lista; pessoa não encontrada", async () => {
    sessionStorage.setItem(
      "evolli-recrutamento-banco-ordem",
      JSON.stringify(["t0", "t1", "t2"]),
    );
    const onNavegar = vi.fn();
    const cliente = {
      talento: vi
        .fn()
        .mockRejectedValue(
          new ErroDoRecrutamento(404, { codigo: "nao_encontrado" }),
        ),
    } as unknown as ClienteDoRecrutamento;
    render(
      <PerfilDoTalento
        cliente={cliente}
        talentoId="t1"
        aba="vagas"
        onNavegar={onNavegar}
      />,
    );
    expect(
      await screen.findByText("Pessoa não encontrada"),
    ).toBeInTheDocument();
    expect(screen.getByText("2 de 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Próxima pessoa (J)" }));
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "talento",
      talentoId: "t2",
      aba: "vagas",
    });
    fireEvent.keyDown(window, { key: "k" });
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "talento",
      talentoId: "t0",
      aba: "vagas",
    });
  });

  it("dados do perfil viram os campos do cadastro manual", () => {
    expect(
      dadosDoTalento({ ...PERFIL.talento, cpf: "11144477735" }),
    ).toMatchObject({ cpf: "111.444.777-35", sobrenome: "Teste", uf: "PR" });
  });
});

describe("R-110 — visualizador do currículo", () => {
  const criar = URL.createObjectURL;
  const revogar = URL.revokeObjectURL;
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:local/1");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    URL.createObjectURL = criar;
    URL.revokeObjectURL = revogar;
  });

  it("PDF abre num quadro com o endereço local, só quando pedido", async () => {
    const arquivoDoCurriculo = vi
      .fn()
      .mockResolvedValue(new Blob(["%PDF"], { type: "application/pdf" }));
    const { unmount } = render(
      <VisualizadorDeCurriculo
        cliente={{ arquivoDoCurriculo, urlDoCurriculo: (id) => `/cv/${id}` }}
        curriculo={{ id: "cv1", formato: "pdf" }}
        nome="Ana"
      />,
    );
    expect(arquivoDoCurriculo).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Ver o currículo aqui" }),
    );
    const quadro = await screen.findByTitle("Currículo de Ana (PDF)");
    expect(quadro).toHaveAttribute("src", "blob:local/1#view=FitH");
    expect(arquivoDoCurriculo).toHaveBeenCalledWith("cv1");
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:local/1");
  });

  it("imagem com zoom; Word só baixar", async () => {
    const arquivoDoCurriculo = vi
      .fn()
      .mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    const { rerender } = render(
      <VisualizadorDeCurriculo
        cliente={{ arquivoDoCurriculo, urlDoCurriculo: (id) => `/cv/${id}` }}
        curriculo={{ id: "cv2", formato: "png" }}
        nome="Ana"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Ver o currículo aqui" }),
    );
    const img = await screen.findByAltText("Currículo de Ana");
    fireEvent.click(screen.getByRole("button", { name: "Aumentar" }));
    expect(img).toHaveStyle({ width: "125%" });
    fireEvent.click(screen.getByRole("button", { name: "Voltar a 100%" }));
    expect(img).toHaveStyle({ width: "100%" });

    rerender(
      <VisualizadorDeCurriculo
        cliente={{ arquivoDoCurriculo, urlDoCurriculo: (id) => `/cv/${id}` }}
        curriculo={{ id: "cv3", formato: "docx" }}
        nome="Ana"
      />,
    );
    expect(
      screen.getByText(/Arquivos do Word não abrem dentro da tela/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Baixar/ })).toHaveAttribute(
      "href",
      "/cv/cv3",
    );
  });
});
