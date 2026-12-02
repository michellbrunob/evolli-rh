import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AlteracaoDeDados,
  PessoaDoConvite,
  ResumoDosConvites,
} from "../../api/portalClient";

const api = vi.hoisted(() => ({
  obterConvites: vi.fn(),
  enviarConvites: vi.fn(),
  revogarConvite: vi.fn(),
  previaDoConvite: vi.fn(),
  listarAlteracoes: vi.fn(),
  aprovarAlteracao: vi.fn(),
  recusarAlteracao: vi.fn(),
  listarPedidosDoPortal: vi.fn(),
  aprovarPedidoDoPortal: vi.fn(),
  recusarPedidoDoPortal: vi.fn(),
}));
vi.mock("../../api/portalClient", () => api);

import { PortalRhScreen, prazoDoConvite } from "./PortalRhScreen";

const pessoa = (
  id: string,
  nome: string,
  situacao: PessoaDoConvite["situacao"],
  extra: Partial<PessoaDoConvite> = {},
): PessoaDoConvite => ({
  colaboradorId: id,
  nome,
  cargo: "Analista",
  departamento: "Operações",
  email: situacao === "sem_email" ? null : `${id}@example.test`,
  situacao,
  convidadoEm: null,
  expiraEm: null,
  ...extra,
});

const RESUMO: ResumoDosConvites = {
  resumo: {
    ativos: 5,
    comEmail: 4,
    semEmail: 1,
    noPortal: 1,
    prontos: 2,
    convidados: 1,
  },
  pessoas: [
    pessoa("a", "Ana Sintética", "nao_convidado"),
    pessoa("b", "Bruno Sintético", "expirado"),
    pessoa("c", "Carla Sintética", "convidado", {
      convidadoEm: "2026-12-01T12:00:00.000Z",
      expiraEm: "2026-12-08T12:00:00.000Z",
    }),
    pessoa("d", "Davi Sintético", "sem_email"),
    pessoa("e", "Eva Sintética", "no_portal"),
  ],
};

const ALTERACAO: AlteracaoDeDados = {
  id: "alt1",
  colaborador: { id: "a", nome: "Ana Sintética" },
  situacao: "pendente",
  mudancas: [
    { campo: "cep", rotulo: "CEP", de: "01001000", para: "20040002" },
    { campo: "genero", rotulo: "Gênero", de: null, para: "feminino" },
  ],
  pedidoEm: "2026-12-01T12:00:00.000Z",
  decididoEm: null,
  motivoRecusa: null,
};

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset();
  api.obterConvites.mockResolvedValue(RESUMO);
  api.enviarConvites.mockResolvedValue({ enviados: 2, resultados: [] });
  api.revogarConvite.mockResolvedValue({ revogados: 1 });
  api.listarAlteracoes.mockResolvedValue({ itens: [ALTERACAO], pendentes: 1 });
  api.aprovarAlteracao.mockResolvedValue({
    ...ALTERACAO,
    situacao: "aprovada",
  });
  api.recusarAlteracao.mockResolvedValue({
    ...ALTERACAO,
    situacao: "recusada",
  });
});

describe("T224 — Portal do colaborador (RH)", () => {
  it("indicadores, cobertura e quem ainda não está no Portal, com filtros", async () => {
    const titulo = vi.fn();
    render(<PortalRhScreen onTituloIdChange={titulo} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Portal do colaborador" }),
    ).toBeInTheDocument();
    expect(titulo).toHaveBeenCalledWith("portal-rh-titulo");
    const numeros = await screen.findByRole("list", {
      name: "Números do Portal",
    });
    expect(numeros).toHaveTextContent("Colaboradores ativos5");
    expect(numeros).toHaveTextContent("No Portal1");
    expect(screen.getByText("80% do time já tem e-mail")).toBeInTheDocument();
    // Quem já está no Portal não aparece na lista.
    expect(screen.queryByText("Eva Sintética")).toBeNull();
    expect(screen.getByRole("button", { name: "Todos · 4" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Convidados · 2" }));
    expect(screen.getByText("Bruno Sintético")).toBeInTheDocument();
    expect(screen.getByText("Carla Sintética")).toBeInTheDocument();
    expect(screen.queryByText("Ana Sintética")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sem e-mail · 1" }));
    expect(screen.getByText("Sem e-mail no cadastro")).toBeInTheDocument();
    expect(
      screen.getByText(
        "1 pessoa sem e-mail fica fora do envio. Cadastre o e-mail na ficha para convidar depois.",
      ),
    ).toBeInTheDocument();
  });

  it("Convidar N pessoas: os prontos, com confirmação (plural)", async () => {
    render(<PortalRhScreen />);
    const botao = await screen.findByRole("button", {
      name: "Convidar 2 pessoas",
    });
    fireEvent.click(botao);
    const janela = await screen.findByRole("dialog", {
      name: "Enviar 2 convites?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Enviar 2 convites" }),
    );
    await waitFor(() =>
      expect(api.enviarConvites).toHaveBeenCalledWith(["a", "b"]),
    );
    expect(await screen.findByText("2 convites enviados.")).toBeInTheDocument();
  });

  it("seleção: uma pessoa; sem e-mail fica sem caixa (só o aviso)", async () => {
    render(<PortalRhScreen />);
    fireEvent.click(
      await screen.findByRole("checkbox", {
        name: "Selecionar Carla Sintética",
      }),
    );
    expect(
      screen.queryByRole("checkbox", { name: "Selecionar Davi Sintético" }),
    ).toBeNull();
    const davi = screen.getByText("Davi Sintético").closest("li")!;
    expect(davi).toHaveTextContent("Sem e-mail");
    fireEvent.click(screen.getByRole("button", { name: "Convidar 1 pessoa" }));
    const janela = await screen.findByRole("dialog", {
      name: "Enviar 1 convite?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Enviar 1 convite" }),
    );
    await waitFor(() => expect(api.enviarConvites).toHaveBeenCalledWith(["c"]));
  });

  it("cada linha abre a ficha da pessoa", async () => {
    render(<PortalRhScreen />);
    const link = await screen.findByRole("link", { name: "Ana Sintética" });
    expect(link).toHaveAttribute("href", "#/pessoas/colaboradores/a/dados");
    // Clicar na linha (fora dos controles) também abre a ficha.
    window.history.replaceState(null, "", "/#/portal");
    fireEvent.click(link.closest("li")!.querySelector(".portal-rh__avatar")!);
    expect(window.location.hash).toBe("#/pessoas/colaboradores/a/dados");
    window.history.replaceState(null, "", "/");
  });

  it("convidados: data do envio e o prazo, com plural", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T15:00:00.000Z"));
    try {
      render(<PortalRhScreen />);
      const carla = (await screen.findByText("Carla Sintética")).closest("li")!;
      expect(carla).toHaveTextContent(
        "Convite enviado em 01/12 · expira em 6 dias",
      );
      expect(
        prazoDoConvite(
          "2026-12-03T12:00:00.000Z",
          new Date("2026-12-02T15:00:00.000Z"),
        ),
      ).toBe("expira em 1 dia");
      expect(
        prazoDoConvite(
          "2026-12-02T20:00:00.000Z",
          new Date("2026-12-02T15:00:00.000Z"),
        ),
      ).toBe("expira hoje");
      expect(
        prazoDoConvite(
          "2026-12-01T12:00:00.000Z",
          new Date("2026-12-02T15:00:00.000Z"),
        ),
      ).toBe("vencido");
    } finally {
      vi.useRealTimers();
    }
  });

  it("busca por nome e paginação de 20", async () => {
    const muitas = Array.from({ length: 25 }, (_, i) =>
      pessoa(
        `p${i}`,
        `Pessoa ${String(i + 1).padStart(2, "0")}`,
        "nao_convidado",
      ),
    );
    api.obterConvites.mockResolvedValue({ ...RESUMO, pessoas: muitas });
    render(<PortalRhScreen />);
    expect(await screen.findByText("Pessoa 01")).toBeInTheDocument();
    expect(screen.queryByText("Pessoa 21")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(screen.getByText("Pessoa 21")).toBeInTheDocument();
    expect(screen.queryByText("Pessoa 01")).toBeNull();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Buscar por nome" }),
      {
        target: { value: "pessoa 03" },
      },
    );
    expect(screen.getByText("Pessoa 03")).toBeInTheDocument();
    expect(screen.queryByText("Pessoa 21")).toBeNull();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Buscar por nome" }),
      {
        target: { value: "ninguém" },
      },
    );
    expect(screen.getByText("Ninguém com esse nome.")).toBeInTheDocument();
  });

  it("revogar o convite aberto", async () => {
    render(<PortalRhScreen />);
    const linha = (await screen.findByText("Carla Sintética")).closest("li")!;
    fireEvent.click(
      within(linha as HTMLElement).getByRole("button", { name: "Revogar" }),
    );
    await waitFor(() => expect(api.revogarConvite).toHaveBeenCalledWith("c"));
    expect(
      await screen.findByText("O convite de Carla Sintética foi cancelado."),
    ).toBeInTheDocument();
  });

  it("prévia do e-mail num iframe isolado", async () => {
    api.previaDoConvite.mockResolvedValue({
      assunto: "Assunto sintético",
      para: null,
      html: "<p>oi</p>",
    });
    render(<PortalRhScreen />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver prévia do e-mail" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Prévia do e-mail do convite",
    });
    const quadro = await within(janela).findByTitle("E-mail do convite");
    expect(quadro).toHaveAttribute("sandbox", "");
    expect(within(janela).getByText("Assunto sintético")).toBeInTheDocument();
  });

  it("alterações de dados: aprovar e recusar (motivo obrigatório)", async () => {
    render(<PortalRhScreen />);
    fireEvent.click(screen.getByRole("tab", { name: "Alterações de dados" }));
    const cartao = await screen.findByRole("article", {
      name: "Ana Sintética",
    });
    const tabela = within(cartao).getByRole("table");
    expect(tabela).toHaveTextContent("CEP01001-00020040-002");
    expect(tabela).toHaveTextContent("Gênero—Feminino");
    fireEvent.click(within(cartao).getByRole("button", { name: "Recusar" }));
    const janela = await screen.findByRole("dialog", {
      name: /Recusar a alteração/,
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Recusar alteração" }),
    );
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "Diga o motivo",
    );
    expect(api.recusarAlteracao).not.toHaveBeenCalled();
    fireEvent.change(within(janela).getByLabelText(/Motivo/), {
      target: { value: "Envie o comprovante." },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Recusar alteração" }),
    );
    await waitFor(() =>
      expect(api.recusarAlteracao).toHaveBeenCalledWith(
        "alt1",
        "Envie o comprovante.",
      ),
    );
  });

  it("aprovar grava e avisa", async () => {
    render(<PortalRhScreen />);
    fireEvent.click(screen.getByRole("tab", { name: "Alterações de dados" }));
    const cartao = await screen.findByRole("article", {
      name: "Ana Sintética",
    });
    fireEvent.click(within(cartao).getByRole("button", { name: "Aprovar" }));
    await waitFor(() =>
      expect(api.aprovarAlteracao).toHaveBeenCalledWith("alt1"),
    );
    expect(
      await screen.findByText(
        "Alteração de Ana Sintética aprovada e gravada no cadastro.",
      ),
    ).toBeInTheDocument();
  });

  it("pedidos do Portal: conteúdo legível, aprovar e recusar com motivo", async () => {
    const conta = {
      id: "p1",
      tipo: "conta_bancaria" as const,
      situacao: "pendente" as const,
      conteudo: {
        banco: "Banco Sintético",
        tipo: "corrente",
        agencia: "0001",
        conta: "12345-6",
        pix: null,
        principal: true,
      },
      colaborador: { id: "c1", nome: "Ana Sintética" },
      documentoId: null,
      pedidoEm: "2026-12-01T12:00:00.000Z",
      decididoEm: null,
      motivoRecusa: null,
    };
    const troca = {
      ...conta,
      id: "p2",
      tipo: "troca_escala" as const,
      situacao: "aguardando_gestor" as const,
      conteudo: {
        tipo: "folga",
        dia: "2026-12-10",
        diaDesejado: null,
        mensagem: "Consulta sintética",
      },
    };
    api.listarPedidosDoPortal.mockResolvedValue({
      itens: [conta, troca],
      pendentes: 2,
    });
    api.aprovarPedidoDoPortal.mockResolvedValue({
      ...conta,
      situacao: "aprovada",
    });
    api.recusarPedidoDoPortal.mockResolvedValue({
      ...troca,
      situacao: "recusada",
    });
    render(<PortalRhScreen />);
    fireEvent.click(screen.getByRole("tab", { name: "Pedidos do Portal" }));
    const cartao = await screen.findByRole("article", {
      name: "Conta bancária · Ana Sintética",
    });
    expect(cartao).toHaveTextContent("Banco Sintético");
    expect(cartao).toHaveTextContent("Corrente");
    expect(
      screen.getByRole("button", { name: "Pendentes · 2" }),
    ).toBeInTheDocument();
    const outro = screen.getByRole("article", {
      name: "Troca na escala · Ana Sintética",
    });
    expect(outro).toHaveTextContent("Troca de folga");
    expect(outro).toHaveTextContent("10/12/2026");
    expect(outro).toHaveTextContent("Aguardando o gestor");
    fireEvent.click(within(cartao).getByRole("button", { name: "Aprovar" }));
    await waitFor(() =>
      expect(api.aprovarPedidoDoPortal).toHaveBeenCalledWith("p1"),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Pedido de conta bancária de Ana Sintética aprovado e gravado no cadastro.",
    );
    fireEvent.click(within(outro).getByRole("button", { name: "Recusar" }));
    const janela = await screen.findByRole("dialog");
    fireEvent.click(
      within(janela).getByRole("button", { name: "Recusar pedido" }),
    );
    expect(within(janela).getByRole("alert")).toHaveTextContent(
      "Diga o motivo",
    );
    fireEvent.change(within(janela).getByLabelText(/Motivo/), {
      target: { value: "Sem cobertura no dia." },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Recusar pedido" }),
    );
    await waitFor(() =>
      expect(api.recusarPedidoDoPortal).toHaveBeenCalledWith(
        "p2",
        "Sem cobertura no dia.",
      ),
    );
  });
});
