import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InicioDoPortal, PerfilDoPortal } from "../../api/portalClient";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";
import { ProvedorDoPortal, type ContextoDoPortal } from "./contextoDoPortal";
import {
  dataDoCabecalho,
  diaDoAniversario,
  InicioPortal,
  pendenciasDoInicio,
} from "./InicioPortal";

vi.mock("../../api/portalClient", () => ({ obterInicio: vi.fn() }));
import { obterInicio } from "../../api/portalClient";
// T225 — o mural do Início fala com um cliente em memória.
vi.mock("../../api/muralClient", async () => {
  const { clienteDeTeste } = await import("../mural/clienteDeTeste");
  return { clienteDoMural: () => clienteDeTeste("colaborador") };
});

/** T224 — Início do Portal. Dados sintéticos. */
const PERFIL: PerfilDoPortal = {
  nome: "Ana Sintética Souza",
  emailLogin: "ana@example.test",
  empresa: { nome: "Empresa Sintética", codigo: "SIN", cnpj: null },
  temEscala: false,
  cargo: "Analista",
  departamento: "RH",
  tipoVinculo: "clt",
  admissao: "2024-01-10",
  matricula: null,
  pendencias: { pesquisas: 2, pedidosEmAberto: 1, alteracaoPendente: true },
};

function montar(navegar = vi.fn(), celular = false) {
  const ctx: ContextoDoPortal = {
    perfil: PERFIL,
    recarregarPerfil: vi.fn(),
    navegar,
    abrirAlterarSenha: vi.fn(),
    sair: vi.fn(),
    celular,
  };
  render(
    <ProvedorDoPortal value={ctx}>
      <InicioPortal />
    </ProvedorDoPortal>,
  );
  return navegar;
}

const INICIO: InicioDoPortal = {
  pendencias: { pesquisas: 2, pedidosEmAberto: 1, alteracaoPendente: true },
  aniversarios: [
    { nome: "Bruno Sintético", dia: "2026-12-10", voce: false },
    { nome: "Ana Sintética Souza", dia: "2026-12-20", voce: true },
  ],
  eventos: [{ dia: "2026-12-25", nome: "Natal", tipo: "feriado" }],
};

describe("T224 — Início do Portal", () => {
  beforeEach(() => vi.mocked(obterInicio).mockReset());

  it("boas-vindas pelo primeiro nome, pendências com plural e navegação", async () => {
    vi.mocked(obterInicio).mockResolvedValue(INICIO);
    const navegar = montar();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Boas-vindas ao portal, Ana!",
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText("2 pesquisas abertas")).toBeInTheDocument();
    expect(
      screen.getByText("1 pedido aguardando resposta"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Responder: 2 pesquisas abertas" }),
    );
    expect(navegar).toHaveBeenCalledWith("pesquisas");
    // "Responder" é um botão neutro (não o de ação colorido).
    expect(
      screen.getByRole("button", { name: "Responder: 2 pesquisas abertas" }),
    ).toHaveClass("portal-botao-neutro");
    // "Ver calendário" à direita do título "Próximos eventos", na mesma linha.
    const eventos = screen.getByRole("region", { name: "Próximos eventos" });
    expect(eventos).toHaveClass("portal-cartao--acao-na-linha");
    expect(
      within(eventos)
        .getByRole("button", { name: "Ver calendário" })
        .closest(".portal-cartao__acao"),
    ).not.toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: /Acompanhar: 1 pedido/ }),
    );
    expect(navegar).toHaveBeenCalledWith("ferias");
    fireEvent.click(screen.getByRole("button", { name: /^Ver: Alteração/ }));
    expect(navegar).toHaveBeenCalledWith("dados");
    // P-32 — feriados ficam no Calendário; aqui, só eventos da empresa.
    expect(screen.queryByText("Natal")).toBeNull();
    expect(
      await within(eventos).findByText("Nenhum evento agendado por enquanto."),
    ).toBeInTheDocument();
    // T225 — o mural fica abaixo do "Para você".
    expect(
      await screen.findByRole("heading", { name: "Mural" }),
    ).toBeInTheDocument();
    // P-31 — data do aniversário em pílula, nome numa linha só.
    expect(within(aniversarios_(screen)).getByText("10 dez")).toHaveClass(
      "portal-inicio__dia",
    );
    expect(screen.getByText("Sua opinião ajuda a empresa")).toBeInTheDocument();
    const aniversarios = screen.getByRole("region", {
      name: "Aniversariantes",
    });
    // C-01 — o nome da própria pessoa sem marca.
    expect(within(aniversarios).queryByText("(você)")).toBeNull();
    expect(within(aniversarios).getByText("10 dez")).toBeInTheDocument();
    expectSemIsoVisivel(document.body);
  });

  it("sem pendências: tudo em dia", async () => {
    vi.mocked(obterInicio).mockResolvedValue({
      pendencias: {
        pesquisas: 0,
        pedidosEmAberto: 0,
        alteracaoPendente: false,
      },
      aniversarios: [],
      eventos: [],
    });
    montar();
    expect(await screen.findByText("Tudo em dia")).toBeInTheDocument();
    expect(
      await screen.findByText("Nenhum evento agendado por enquanto."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ninguém faz aniversário nos próximos 30 dias."),
    ).toBeInTheDocument();
  });

  it("falha ao carregar: tentar de novo", async () => {
    vi.mocked(obterInicio).mockRejectedValueOnce(new Error("x"));
    vi.mocked(obterInicio).mockResolvedValue(INICIO);
    montar();
    fireEvent.click(
      await screen.findByRole("button", { name: /Tentar de novo/ }),
    );
    expect(await screen.findByText("2 pesquisas abertas")).toBeInTheDocument();
  });

  it("celular: pendência em linha inteira clicável, sem o título Para você", async () => {
    vi.mocked(obterInicio).mockResolvedValue(INICIO);
    const navegar = montar(vi.fn(), true);
    const linha = await screen.findByRole("button", {
      name: /2 pesquisas abertas/,
    });
    expect(linha).toHaveTextContent("Sua opinião");
    fireEvent.click(linha);
    expect(navegar).toHaveBeenCalledWith("pesquisas");
    expect(screen.queryByRole("heading", { name: /Para você/ })).toBeNull();
    const aniversarios = screen.getByRole("region", {
      name: "Aniversariantes",
    });
    expect(within(aniversarios).getByText("Próximos")).toBeInTheDocument();
  });

  it("uma pesquisa: singular", () => {
    expect(
      pendenciasDoInicio({
        pesquisas: 1,
        pedidosEmAberto: 0,
        alteracaoPendente: false,
      })[0]!.titulo,
    ).toBe("1 pesquisa aberta");
    expect(
      pendenciasDoInicio({
        pesquisas: 0,
        pedidosEmAberto: 0,
        alteracaoPendente: false,
        holeritesAConfirmar: 1,
      })[0],
    ).toMatchObject({ titulo: "1 holerite para confirmar", tela: "holerite" });
  });
});

describe("T224 — datas do Início", () => {
  it('cabeçalho com o dia da semana completo; aniversário em "10 dez"', () => {
    expect(dataDoCabecalho("2026-12-02")).toBe("Quarta-feira, 2 de dezembro");
    expect(dataDoCabecalho("2026-12-05")).toBe("Sábado, 5 de dezembro");
    expect(dataDoCabecalho("2026-12-06")).toBe("Domingo, 6 de dezembro");
    expect(diaDoAniversario("2026-12-10")).toBe("10 dez");
    expect(diaDoAniversario("2027-01-07")).toBe("7 jan");
  });
});

function aniversarios_(tela: typeof screen) {
  return tela.getByRole("region", { name: "Aniversariantes" });
}
