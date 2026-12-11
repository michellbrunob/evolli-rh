/**
 * T253 — Segurança › Sessões no sistema: só o master técnico (decisão da
 * proprietária de 11/12/2026). Item no grupo "Empresa" da navegação interna
 * de Segurança, ao lado de Registros de auditoria, com URL própria, trilha e
 * capacidade.
 */
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { capacidadeFuncionalDe } from "./mapaNavegacao";
import { destinoDaRota, rotaDoDestino } from "./rotasDoShell";
import { iconeDaTrilha, trilhaDoDestino } from "./trilhaDoShell";
import { NavegacaoSeguranca } from "../screens/seguranca/NavegacaoSeguranca";
import { listarEmpresasDoContexto } from "../api/contextoEmpresarialClient";
import { listarSessoesNoSistema } from "../api/sessoesNoSistemaClient";

vi.mock("../api/contextoEmpresarialClient", async () => {
  const actual = await vi.importActual<
    typeof import("../api/contextoEmpresarialClient")
  >("../api/contextoEmpresarialClient");
  return {
    ...actual,
    listarEmpresasDoContexto: vi.fn(),
    trocarEmpresaDoContexto: vi.fn(),
  };
});
vi.mock("../api/sessoesNoSistemaClient", async () => {
  const actual = await vi.importActual<
    typeof import("../api/sessoesNoSistemaClient")
  >("../api/sessoesNoSistemaClient");
  return { ...actual, listarSessoesNoSistema: vi.fn() };
});

const ROTA = "#/seguranca/sessoes-no-sistema";

beforeEach(() => {
  vi.mocked(listarEmpresasDoContexto).mockReset().mockResolvedValue([]);
  vi.mocked(listarSessoesNoSistema)
    .mockReset()
    .mockResolvedValue({
      items: [],
      total: 0,
      online: 0,
      page: 1,
      pageSize: 25,
    });
  window.history.replaceState(null, "", window.location.pathname);
});
afterEach(() => {
  window.history.replaceState(null, "", window.location.pathname);
});

describe("T253 — Sessões no sistema no shell", () => {
  it("capacidade: só o master técnico", () => {
    const ids = (papel: string) =>
      capacidadeFuncionalDe(papel).map((d) => d.id);
    expect(ids("master_tecnico")).toContain("sessoes-sistema");
    for (const papel of [
      "rh",
      "dp",
      "gestor",
      "financeiro",
      "colaborador",
      "auditor",
      "dpo",
      "admin_tecnico",
    ]) {
      expect(ids(papel), papel).not.toContain("sessoes-sistema");
    }
  });

  it("URL própria, de ida e volta; trilha Segurança › Sessões no sistema", () => {
    expect(rotaDoDestino("sessoes-sistema")).toBe(ROTA);
    expect(destinoDaRota(ROTA)).toBe("sessoes-sistema");
    expect(trilhaDoDestino("sessoes-sistema").map((i) => i.rotulo)).toEqual([
      "Segurança",
      "Sessões no sistema",
    ]);
    expect(iconeDaTrilha("sessoes-sistema")).toBe("seguranca");
  });

  it("navegação interna: ao lado de Registros de auditoria, marcado quando atual", () => {
    render(
      <NavegacaoSeguranca
        atual="sessoes-no-sistema"
        mostrarPermissoes
        mostrarAuditoria
        mostrarSessoesNoSistema
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Segurança" });
    const empresa = within(nav).getByRole("list", { name: "Empresa" });
    const links = within(empresa).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Permissões de acesso",
      "Registros de auditoria",
      "Sessões no sistema",
    ]);
    expect(links[2]).toHaveAttribute("href", ROTA);
    expect(links[2]).toHaveAttribute("aria-current", "page");
  });

  it("master técnico: a URL abre Segurança com a tela de sessões", async () => {
    window.history.replaceState(null, "", `/${ROTA}`);
    render(
      <App papelDoAtor="master_tecnico" destinoInicial="sessoes-sistema" />,
    );
    const titulos = screen.getAllByRole("heading", { level: 1 });
    expect(titulos).toHaveLength(1);
    expect(titulos[0]).toHaveTextContent("Segurança");
    expect(
      screen.getByRole("heading", { level: 2, name: "Sessões no sistema" }),
    ).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Segurança" });
    expect(
      within(nav).getByRole("link", { name: "Sessões no sistema" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: "Registros de auditoria" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      await screen.findByText("Nenhuma sessão válida agora"),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe(ROTA);
  });

  it("master técnico: as outras telas de Segurança também oferecem o item", () => {
    window.history.replaceState(null, "", "/#/seguranca/sessoes-ativas");
    render(<App papelDoAtor="master_tecnico" destinoInicial="seguranca" />);
    expect(
      within(screen.getByRole("navigation", { name: "Segurança" })).getByRole(
        "link",
        { name: "Sessões no sistema" },
      ),
    ).toBeInTheDocument();
  });

  it("RH: Segurança não oferece o item", () => {
    window.history.replaceState(null, "", "/#/seguranca/permissoes-de-acesso");
    render(<App papelDoAtor="rh" destinoInicial="contas-acesso" />);
    expect(
      within(screen.getByRole("navigation", { name: "Segurança" })).queryByRole(
        "link",
        { name: "Sessões no sistema" },
      ),
    ).toBeNull();
  });
});
