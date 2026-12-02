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
import { PortalApp, siglaDaEmpresa, telaLarga, tituloDaAba } from "./PortalApp";
import { PERFIL_DE_TESTE } from "./portalDeTeste";
import { ErroDoPortal, obterPerfil } from "../../api/portalClient";
import {
  definirLarguraDaJanela,
  redefinirLarguraDaJanela,
} from "../../test/viewport";
import { rotaDaTela, telaDaRota } from "./telasDoPortal";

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
    // K — o holerite mora no plural; o singular antigo ainda abre.
    expect(telaDaRota("#/portal/holerites")).toBe("holerite");
    expect(telaDaRota("#/portal/holerite")).toBe("holerite");
    expect(rotaDaTela("holerite")).toBe("#/portal/holerites");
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

  it("T225 — novidades do mural no item Início, com plural", async () => {
    vi.mocked(obterPerfil).mockResolvedValue({
      ...PERFIL_DE_TESTE,
      pendencias: {
        pesquisas: 0,
        pedidosEmAberto: 0,
        alteracaoPendente: false,
        muralNovas: 3,
      },
    });
    render(<PortalApp onSair={vi.fn()} />);
    await screen.findByRole("heading", { name: "Tela inicio" });
    const menu = screen.getByRole("navigation", {
      name: "Portal do colaborador",
    });
    expect(
      within(menu).getByLabelText("3 novidades no mural"),
    ).toHaveTextContent("3");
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

  it("clicar no menu na tela aberta remonta a tela (volta ao começo dela)", async () => {
    window.history.replaceState(null, "", "/#/portal/beneficios/b1");
    render(<PortalApp onSair={vi.fn()} />);
    const antes = await screen.findByRole("heading", {
      name: "Tela beneficios",
    });
    fireEvent.click(screen.getByRole("link", { name: "Benefícios" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Tela beneficios" })).not.toBe(
        antes,
      ),
    );
    expect(window.location.hash).toBe("#/portal/beneficios");
  });

  it("recarregar numa rota abre a mesma tela", async () => {
    window.history.replaceState(null, "", "/#/portal/ferias");
    render(<PortalApp onSair={vi.fn()} />);
    expect(
      await screen.findByRole("heading", { name: "Tela ferias" }),
    ).toBeInTheDocument();
  });

  it("403 sem cadastro ligado: mensagem para falar com o RH, só Sair", async () => {
    vi.mocked(obterPerfil).mockRejectedValue(
      new ErroDoPortal(403, { codigo: "sem_cadastro" }),
    );
    const onSair = vi.fn();
    render(<PortalApp onSair={onSair} />);
    expect(
      await screen.findByText(
        "Sua conta ainda não está ligada a um cadastro de colaborador. Fale com o RH da sua empresa.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Tentar de novo" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(onSair).toHaveBeenCalled();
  });

  it("403 sem vínculo ativo (desligado ou desativado): texto próprio", async () => {
    vi.mocked(obterPerfil).mockRejectedValue(
      new ErroDoPortal(403, { codigo: "sem_vinculo_ativo" }),
    );
    render(<PortalApp onSair={vi.fn()} />);
    expect(
      await screen.findByText(/Seu cadastro não está ativo nesta empresa/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Tentar de novo" }),
    ).not.toBeInTheDocument();
  });

  it("rede ou 5xx: falha genérica com Tentar de novo", async () => {
    vi.mocked(obterPerfil).mockRejectedValueOnce(new ErroDoPortal(503, {}));
    render(<PortalApp onSair={vi.fn()} />);
    expect(
      await screen.findByText("Não foi possível abrir o Portal agora."),
    ).toBeInTheDocument();
    vi.mocked(obterPerfil).mockRejectedValueOnce(new TypeError("rede"));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(
      await screen.findByText("Não foi possível abrir o Portal agora."),
    ).toBeInTheDocument();
  });

  it("401: a sessão acabou e volta ao login", async () => {
    vi.mocked(obterPerfil).mockRejectedValue(new ErroDoPortal(401, {}));
    const onSessaoEncerrada = vi.fn();
    render(
      <PortalApp onSair={vi.fn()} onSessaoEncerrada={onSessaoEncerrada} />,
    );
    await waitFor(() => expect(onSessaoEncerrada).toHaveBeenCalled());
    expect(
      screen.queryByText("Não foi possível abrir o Portal agora."),
    ).not.toBeInTheDocument();
  });

  it("rota inexistente: 404 dentro do Portal, com link para o Início", async () => {
    window.history.replaceState(null, "", "/#/portal/nao-existe");
    render(<PortalApp onSair={vi.fn()} />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Página não encontrada",
      }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/portal/nao-existe");
    // O menu continua lá, sem item marcado.
    const menu = screen.getByRole("navigation", {
      name: "Portal do colaborador",
    });
    expect(menu.querySelector("[aria-current]")).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Ir para o Início" }));
    expect(
      await screen.findByRole("heading", { name: "Tela inicio" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/portal/inicio");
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

describe("T224 — paridade do shell (computador)", () => {
  it("recolher o menu: só ícones com dica, a sigla e um ponto no lugar do contador", async () => {
    render(<PortalApp onSair={vi.fn()} />);
    await screen.findByRole("heading", { name: "Tela inicio" });
    const menu = screen.getByRole("navigation", {
      name: "Portal do colaborador",
    });
    expect(
      within(menu).getByText("CNPJ 11.222.333/0001-81"),
    ).toBeInTheDocument();
    fireEvent.click(
      within(menu).getByRole("button", { name: "Recolher menu" }),
    );
    expect(menu.className).toContain("portal-menu--recolhido");
    const botao = within(menu).getByRole("button", { name: "Expandir menu" });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(
      within(menu).getByRole("link", { name: "Benefícios" }),
    ).toHaveAttribute("data-dica", "Benefícios");
    // O ponto substitui o contador (o nome continua para o leitor de tela).
    expect(menu.querySelector(".portal-menu__contador")).toBeNull();
    expect(menu.querySelector(".portal-menu__ponto")).toHaveTextContent(
      "2 pesquisas para responder",
    );
    fireEvent.click(botao);
    expect(menu.className).not.toContain("portal-menu--recolhido");
  });

  it("Minha escala só aparece com escala ou padrão", async () => {
    vi.mocked(obterPerfil).mockResolvedValue({
      ...PERFIL_DE_TESTE,
      temEscala: false,
    });
    render(<PortalApp onSair={vi.fn()} />);
    await screen.findByRole("heading", { name: "Tela inicio" });
    expect(
      screen.queryByRole("link", { name: "Minha escala" }),
    ).not.toBeInTheDocument();
  });

  it("trilha com o ícone da tela, Ajuda em outra aba e Sair com porta", async () => {
    render(<PortalApp onSair={vi.fn()} />);
    await screen.findByRole("heading", { name: "Tela inicio" });
    const trilha = screen.getByRole("navigation", { name: "Trilha" });
    expect(trilha.querySelector("svg")).not.toBeNull();
    const ajuda = screen.getByRole("link", { name: /Ajuda/ });
    expect(ajuda).toHaveAttribute("href", "#/ajuda/portal");
    expect(ajuda).toHaveAttribute("target", "_blank");
    // P-35 — Ajuda só com o ícone (dica e nome acessível).
    expect(ajuda).toHaveAttribute("data-dica", "Ajuda");
    const visivel = ajuda.cloneNode(true) as HTMLElement;
    visivel.querySelectorAll(".portal-so-leitor").forEach((n) => n.remove());
    expect(visivel.textContent?.trim()).toBe("");
    // P-35 — "Portal" na trilha leva ao Início.
    expect(
      within(trilha).getByRole("link", { name: "Portal" }),
    ).toHaveAttribute("href", "#/portal/inicio");
    fireEvent.click(
      screen.getByRole("button", { name: /Pessoa Sintética Exemplo/ }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Sair" }).querySelector("svg"),
    ).not.toBeNull();
  });
});

describe("P-34/P-35 — casca", () => {
  it("sigla pelas duas primeiras palavras da empresa", () => {
    expect(siglaDaEmpresa("Empresa Demo Alfa")).toBe("ED");
    expect(siglaDaEmpresa("Acme")).toBe("A");
    expect(siglaDaEmpresa("(Teste) 9 Ltda")).toBe("TL");
  });

  it("título da aba do navegador como na tabela L.2", () => {
    expect(tituloDaAba("holerite")).toBe("Meus holerites");
    expect(tituloDaAba("ferias")).toBe("Minhas férias e ausências");
    expect(tituloDaAba("beneficios")).toBe("Meus benefícios");
    expect(tituloDaAba("pesquisas")).toBe("Minhas pesquisas");
    expect(tituloDaAba("inicio")).toBe("Início");
  });

  it("tela larga em Calendário e Meu desenvolvimento", () => {
    expect(telaLarga("calendario")).toBe(true);
    expect(telaLarga("desenvolvimento")).toBe(true);
    expect(telaLarga("inicio")).toBe(false);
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
    // "Precisa de ajuda?" é uma ação (abre a Central de ajuda).
    const abrir = vi.spyOn(window, "open").mockReturnValue(null);
    fireEvent.click(
      within(folha).getByRole("button", { name: /Precisa de ajuda/ }),
    );
    expect(abrir).toHaveBeenCalledWith(
      expect.stringContaining("#/ajuda/portal"),
      "_blank",
      "noopener",
    );
    abrir.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Mais" }));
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
