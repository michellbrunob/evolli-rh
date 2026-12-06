/**
 * T231 — R-106, R-107, R-110 e R-114: banco de talentos e perfil com cliente
 * falso e dados sintéticos (seleção e lote, Esc, "Mostrando a–b de N",
 * estado vazio com ações, editar dados, link do perfil, anotação e o
 * visualizador do currículo).
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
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
  dadosDoTalento,
  PerfilDoTalento,
  textoDaSelecao,
} from "./BancoDeTalentos";
import { faixaMostrada } from "./PaginacaoMostrando";
import {
  abreNaTela,
  proximoZoom,
  VisualizadorDeCurriculo,
} from "./VisualizadorDeCurriculo";

function item(i: number): ItemDoBanco {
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
    },
    total,
    pagina: 1,
    paginas: Math.max(1, Math.ceil(total / 20)),
    porPagina: 20,
    itens,
  };
}

describe("regras puras", () => {
  it("concordância e faixa mostrada", () => {
    expect(textoDaSelecao(1)).toBe("1 pessoa selecionada");
    expect(textoDaSelecao(3)).toBe("3 pessoas selecionadas");
    expect(faixaMostrada(2, 20, 53)).toBe("Mostrando 21–40 de 53");
    expect(faixaMostrada(3, 20, 53)).toBe("Mostrando 41–53 de 53");
    expect(faixaMostrada(1, 20, 0)).toBe("");
    expect(avisoDeLevarAVaga({ adicionados: 2, jaEstavam: 1 }, null)).toEqual({
      titulo: "2 pessoas entraram em Inscritos na vaga",
      texto: "1 já estava na vaga e não foi duplicada.",
    });
    expect(proximoZoom(300, 1)).toBe(300);
    expect(proximoZoom(50, -1)).toBe(50);
    expect(abreNaTela("PDF")).toBe(true);
    expect(abreNaTela("docx")).toBe(false);
  });
});

describe("R-106 e R-114 — banco de talentos", () => {
  it("resumo, Mostrando a–b de N, seleção com lote e Esc", async () => {
    const itens = [item(1), item(2), item(3)];
    const talentos = vi.fn().mockResolvedValue(pagina(itens, 23));
    const listarVagas = vi.fn().mockResolvedValue({
      vagas: [{ id: "v1", titulo: "Vaga Teste", situacao: "publicada" }],
    });
    const adicionarDoBanco = vi
      .fn()
      .mockResolvedValue({ adicionados: 2, jaEstavam: 0 });
    const excluirTalentos = vi.fn().mockResolvedValue({ excluidos: 2 });
    const cliente = {
      talentos,
      listarVagas,
      adicionarDoBanco,
      excluirTalentos,
    } as unknown as ClienteDoRecrutamento;
    render(<BancoDeTalentos cliente={cliente} onNavegar={vi.fn()} />);

    expect(await screen.findByText("Mostrando 1–20 de 23")).toBeInTheDocument();
    expect(screen.getByText("pelo cadastro aberto")).toBeInTheDocument();
    expect(
      screen.getByText("1 entrou nos últimos 30 dias"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Selecionar Pessoa 1"));
    expect(screen.getByText("1 pessoa selecionada")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("1 pessoa selecionada")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Selecionar Pessoa 1"));
    fireEvent.click(screen.getByLabelText("Selecionar Pessoa 2"));
    expect(screen.getByText("2 pessoas selecionadas")).toBeInTheDocument();

    // Levar a uma vaga: as duas pessoas de uma vez.
    fireEvent.click(screen.getByRole("button", { name: "Levar a uma vaga" }));
    expect(
      await screen.findByText("Levar 2 pessoas para uma vaga"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("combobox", { name: "Vaga de destino" }));
    fireEvent.click(await screen.findByRole("option", { name: "Vaga Teste" }));
    expect(
      screen.getByRole("combobox", { name: "Vaga de destino" }),
    ).toHaveTextContent("Vaga Teste");
    expect(
      screen.getByRole("button", { name: "Levar para a vaga" }),
    ).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Levar para a vaga" }));
    await waitFor(() =>
      expect(adicionarDoBanco).toHaveBeenCalledWith("v1", ["t1", "t2"]),
    );
    await waitFor(() =>
      expect(screen.queryByText("2 pessoas selecionadas")).toBeNull(),
    );

    // Excluir do banco: exige marcar a confirmação.
    fireEvent.click(screen.getByLabelText("Marcar todas desta página"));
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

  it("banco vazio: estado vazio com copiar link e importar", async () => {
    const onNavegar = vi.fn();
    const cliente = {
      talentos: vi.fn().mockResolvedValue(pagina([], 0)),
    } as unknown as ClienteDoRecrutamento;
    render(<BancoDeTalentos cliente={cliente} onNavegar={onNavegar} />);
    expect(
      await screen.findByText("O banco de talentos começa aqui"),
    ).toBeInTheDocument();
    const importar = screen.getAllByRole("button", {
      name: "Importar currículos",
    });
    expect(importar.length).toBe(2);
    fireEvent.click(importar[1]!);
    expect(onNavegar).toHaveBeenCalledWith({ tela: "importar", vagaId: null });
  });

  it("filtro por cidade vai ao servidor depois da digitação", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const talentos = vi.fn().mockResolvedValue(pagina([item(1)]));
      const cliente = { talentos } as unknown as ClienteDoRecrutamento;
      render(<BancoDeTalentos cliente={cliente} onNavegar={vi.fn()} />);
      await screen.findByText("Mostrando 1–1 de 1");
      fireEvent.change(screen.getByPlaceholderText("Cidade"), {
        target: { value: "Londrina" },
      });
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      await waitFor(() =>
        expect(talentos).toHaveBeenLastCalledWith(
          expect.objectContaining({ cidade: "Londrina", pagina: 1 }),
        ),
      );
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

describe("R-107 — perfil do talento", () => {
  const original = navigator.clipboard;
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });
  afterEach(() => {
    Object.assign(navigator, { clipboard: original });
  });

  it("edita os dados (recusa por campo), copia o link e escreve anotação", async () => {
    const corrigirTalento = vi
      .fn()
      .mockRejectedValueOnce(
        new ErroDoRecrutamento(422, {
          codigo: "dados_invalidos",
          camposRecusados: [{ campo: "email", motivo: "em_uso" }],
        }),
      )
      .mockResolvedValueOnce({ id: "t1" });
    const anotarTalento = vi.fn().mockResolvedValue({ id: "a1" });
    const cliente = {
      talento: vi.fn().mockResolvedValue(PERFIL),
      corrigirTalento,
      anotarTalento,
      urlDoCurriculo: (id: string) => `/cv/${id}`,
      arquivoDoCurriculo: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    render(
      <PerfilDoTalento cliente={cliente} talentoId="t1" onNavegar={vi.fn()} />,
    );
    await screen.findByText("Ana Teste", { exact: false });

    fireEvent.click(screen.getByRole("button", { name: "Editar dados" }));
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

    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Mais ações do perfil" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Copiar link do perfil" }),
    );
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        expect.stringContaining("#/recrutamento/banco-de-talentos/t1"),
      ),
    );

    fireEvent.change(screen.getByLabelText("Nova anotação"), {
      target: { value: "Boa conversa" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar anotação" }));
    await waitFor(() =>
      expect(anotarTalento).toHaveBeenCalledWith("t1", "Boa conversa"),
    );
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
