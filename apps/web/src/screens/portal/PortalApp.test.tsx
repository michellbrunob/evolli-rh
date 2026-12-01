/**
 * T224 — o shell do Portal: menu (computador), barra inferior e folha "Mais"
 * (celular, D9), menu da conta com "Alterar senha" (D8) e a rota
 * `#/portal/<tela>`. As telas são trocadas por marcadores: aqui só o shell.
 * Dados sintéticos.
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
import { PortalApp } from "./PortalApp";
import { PERFIL_DE_TESTE } from "./portalDeTeste";
import { obterPerfil } from "../../api/portalClient";
import {
  definirLarguraDaJanela,
  redefinirLarguraDaJanela,
} from "../../test/viewport";
import { telaDaRota } from "./telasDoPortal";

vi.mock("../../api/portalClient", async () => {
  const actual = await vi.importActual<typeof import("../../api/portalClient")>(
    "../../api/portalClient",
  );
  return { ...actual, obterPerfil: vi.fn() };
});

function marcador(tela: string) {
  return () => <h1 id={`portal-titulo-${tela}`}>Tela {tela}</h1>;
}
vi.mock("./InicioPortal", () => ({ InicioPortal: marcador("inicio") }));
vi.mock("./CalendarioPortal", () => ({
  CalendarioPortal: marcador("calendario"),
}));
vi.mock("./MinhaEscalaPortal", () => ({
  MinhaEscalaPortal: marcador("escala"),
}));
vi.mock("./MeusDadosPortal", () => ({ MeusDadosPortal: marcador("dados") }));
vi.mock("./EditarMeusDadosPortal", () => ({
  EditarMeusDadosPortal: marcador("editar-dados"),
}));
vi.mock("./DocumentosPortal", () => ({
  DocumentosPortal: marcador("documentos"),
}));
vi.mock("./HoleritePortal", () => ({ HoleritePortal: marcador("holerite") }));
vi.mock("./BeneficiosPortal", () => ({
  BeneficiosPortal: marcador("beneficios"),
}));
vi.mock("./FeriasPortal", () => ({ FeriasPortal: marcador("ferias") }));
vi.mock("./PesquisasPortal", () => ({
  PesquisasPortal: marcador("pesquisas"),
}));
vi.mock("./DesenvolvimentoPortal", () => ({
  DesenvolvimentoPortal: marcador("desenvolvimento"),
}));
vi.mock("./SolicitacoesPortal", () => ({
  SolicitacoesPortal: marcador("solicitacoes"),
}));
vi.mock("./AlterarSenhaJanela", () => ({
  AlterarSenhaJanela: ({ aberto }: { aberto: boolean }) =>
    aberto ? <div role="dialog" aria-label="Alterar senha" /> : null,
}));

beforeEach(() => {
  vi.mocked(obterPerfil).mockResolvedValue({
    ...PERFIL_DE_TESTE,
    pendencias: { pesquisas: 2, pedidosEmAberto: 0, alteracaoPendente: false },
  });
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  act(() => redefinirLarguraDaJanela());
  vi.clearAllMocks();
});

describe("T224 — rotas do Portal", () => {
  it("só telas conhecidas", () => {
    expect(telaDaRota("#/portal/ferias")).toBe("ferias");
    expect(telaDaRota("#/portal/editar-dados")).toBe("editar-dados");
    expect(telaDaRota("#/portal/qualquer")).toBeNull();
    expect(telaDaRota("#/pessoas/colaboradores")).toBeNull();
  });
});

describe("T224 — shell do Portal (computador)", () => {
  it("abre no Início, com o menu e o contador de pesquisas no plural", async () => {
    render(<PortalApp onSair={vi.fn()} />);
    expect(
      await screen.findByRole("heading", { name: "Tela inicio" }),
    ).toBeInTheDocument();
    const menu = screen.getByRole("navigation", {
      name: "Portal do colaborador",
    });
    const itens = within(menu)
      .getAllByRole("link")
      .map((l) => l.textContent);
    expect(itens[0]).toBe("Início");
    expect(itens).toContain("Férias e ausências");
    expect(itens).toContain("Meu desenvolvimento");
    expect(
      within(menu).getByLabelText("2 pesquisas para responder"),
    ).toHaveTextContent("2");
    expect(within(menu).getByRole("link", { name: "Início" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(window.location.hash).toBe("#/portal/inicio");
  });

  it("navega pelo menu e a URL acompanha", async () => {
    render(<PortalApp onSair={vi.fn()} />);
    await screen.findByRole("heading", { name: "Tela inicio" });
    fireEvent.click(screen.getByRole("link", { name: "Benefícios" }));
    expect(
      await screen.findByRole("heading", { name: "Tela beneficios" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/portal/beneficios");
    expect(
      screen.getByRole("navigation", { name: "Trilha" }),
    ).toHaveTextContent("Portal/Benefícios");
  });

  it("recarregar numa rota abre a mesma tela", async () => {
    window.history.replaceState(null, "", "/#/portal/ferias");
    render(<PortalApp onSair={vi.fn()} />);
    expect(
      await screen.findByRole("heading", { name: "Tela ferias" }),
    ).toBeInTheDocument();
  });

  it("menu da conta: e-mail de login, Meus dados, Alterar senha e Sair", async () => {
    const onSair = vi.fn();
    render(<PortalApp onSair={onSair} />);
    await screen.findByRole("heading", { name: "Tela inicio" });
    fireEvent.click(
      screen.getByRole("button", { name: /Pessoa Sintética Exemplo/ }),
    );
    const menu = screen.getByRole("menu");
    expect(menu).toHaveTextContent("pessoa@example.test");
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Alterar senha" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Alterar senha" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Pessoa Sintética Exemplo/ }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Sair" }));
    expect(onSair).toHaveBeenCalledTimes(1);
  });

  it("falha ao abrir: tenta de novo ou sai, sem tela quebrada", async () => {
    vi.mocked(obterPerfil).mockRejectedValueOnce(new Error("rede"));
    render(<PortalApp onSair={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível abrir o Portal agora.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(
      await screen.findByRole("heading", { name: "Tela inicio" }),
    ).toBeInTheDocument();
  });
});

describe("T224 — shell do Portal (celular, 375 px)", () => {
  beforeEach(() => {
    act(() => definirLarguraDaJanela(375));
  });

  it("barra inferior com 4 atalhos e Mais; sem menu lateral", async () => {
    render(<PortalApp onSair={vi.fn()} />);
    await screen.findByRole("heading", { name: "Tela inicio" });
    expect(
      screen.queryByRole("navigation", { name: "Portal do colaborador" }),
    ).not.toBeInTheDocument();
    const barra = screen.getByRole("navigation", { name: "Atalhos do Portal" });
    expect(
      within(barra)
        .getAllByRole("link")
        .map((l) => l.textContent?.trim()),
    ).toEqual([
      "Início",
      "Benefícios",
      "2 pesquisas para responderPesquisas",
      "Holerite",
    ]);
    expect(
      within(barra).getByRole("button", { name: "Mais" }),
    ).toBeInTheDocument();
  });

  it("a folha Mais lista as demais telas, a conta e fecha com Escape", async () => {
    render(<PortalApp onSair={vi.fn()} />);
    await screen.findByRole("heading", { name: "Tela inicio" });
    fireEvent.click(screen.getByRole("button", { name: "Mais" }));
    const folha = screen.getByRole("dialog", { name: "Mais" });
    for (const nome of [
      "Calendário",
      "Minha escala",
      "Meus dados",
      "Documentos",
      "Férias e ausências",
      "Meu desenvolvimento",
      "Solicitações",
      "Alterar senha",
      "Sair",
    ]) {
      expect(
        within(folha).getByRole("button", { name: new RegExp(nome) }),
      ).toBeInTheDocument();
    }
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Mais" }),
      ).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Mais" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Mais" })).getByRole("button", {
        name: /Férias e ausências/,
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Tela ferias" }),
    ).toBeInTheDocument();
    // A tela de "Mais" ativa marca o botão Mais.
    expect(screen.getByRole("button", { name: "Mais" }).className).toContain(
      "--ativo",
    );
  });
});
