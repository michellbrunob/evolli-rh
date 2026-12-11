/**
 * T250 — Segurança › Registros de auditoria: só o master técnico (decisão da
 * proprietária de 11/12/2026). Item no grupo "Empresa" da navegação interna
 * de Segurança, URL própria, trilha e capacidade.
 */
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { capacidadeFuncionalDe } from "./mapaNavegacao";
import { destinoDaRota, rotaDoDestino } from "./rotasDoShell";
import { iconeDaTrilha, trilhaDoDestino } from "./trilhaDoShell";
import { NavegacaoSeguranca } from "../screens/seguranca/NavegacaoSeguranca";
import { listarEmpresasDoContexto } from "../api/contextoEmpresarialClient";
import {
  listarAcoesDeAuditoria,
  listarEventosDeAuditoria,
} from "../api/auditoriaClient";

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
vi.mock("../api/auditoriaClient", async () => {
  const actual = await vi.importActual<typeof import("../api/auditoriaClient")>(
    "../api/auditoriaClient",
  );
  return {
    ...actual,
    listarAcoesDeAuditoria: vi.fn(),
    listarEventosDeAuditoria: vi.fn(),
  };
});
vi.mock("../api/usersClient", async () => {
  const actual =
    await vi.importActual<typeof import("../api/usersClient")>(
      "../api/usersClient",
    );
  return {
    ...actual,
    listarUsuarios: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
  };
});
vi.mock("../api/organizacaoClient", async () => {
  const actual = await vi.importActual<
    typeof import("../api/organizacaoClient")
  >("../api/organizacaoClient");
  return {
    ...actual,
    listarEmpresasMulti: vi
      .fn()
      .mockResolvedValue({
        itens: [],
        pagina: 1,
        tamanhoPagina: 100,
        total: 0,
      }),
  };
});

const ROTA = "#/seguranca/registros-de-auditoria";

beforeEach(() => {
  vi.mocked(listarEmpresasDoContexto).mockReset().mockResolvedValue([]);
  vi.mocked(listarAcoesDeAuditoria).mockReset().mockResolvedValue([]);
  vi.mocked(listarEventosDeAuditoria)
    .mockReset()
    .mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0 });
  window.history.replaceState(null, "", window.location.pathname);
});
afterEach(() => {
  window.history.replaceState(null, "", window.location.pathname);
});

describe("T250 — Registros de auditoria no shell", () => {
  it("capacidade: só o master técnico", () => {
    const ids = (papel: string) =>
      capacidadeFuncionalDe(papel).map((d) => d.id);
    expect(ids("master_tecnico")).toContain("auditoria");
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
      expect(ids(papel), papel).not.toContain("auditoria");
    }
  });

  it("URL própria, de ida e volta; trilha Segurança › Registros de auditoria", () => {
    expect(rotaDoDestino("auditoria")).toBe(ROTA);
    expect(destinoDaRota(ROTA)).toBe("auditoria");
    expect(trilhaDoDestino("auditoria").map((i) => i.rotulo)).toEqual([
      "Segurança",
      "Registros de auditoria",
    ]);
    expect(iconeDaTrilha("auditoria")).toBe("seguranca");
  });

  it("navegação interna: item no grupo Empresa, marcado quando atual", () => {
    render(
      <NavegacaoSeguranca
        atual="registros-de-auditoria"
        mostrarPermissoes
        mostrarAuditoria
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Segurança" });
    const empresa = within(nav).getByRole("list", { name: "Empresa" });
    const links = within(empresa).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Permissões de acesso",
      "Registros de auditoria",
    ]);
    expect(links[1]).toHaveAttribute("href", ROTA);
    expect(links[1]).toHaveAttribute("aria-current", "page");
  });

  it("sem a capacidade, o item não aparece", () => {
    render(
      <NavegacaoSeguranca atual="permissoes-de-acesso" mostrarPermissoes />,
    );
    expect(
      screen.queryByRole("link", { name: "Registros de auditoria" }),
    ).toBeNull();
  });

  it("master técnico: a URL abre Segurança com a tela de auditoria", async () => {
    window.history.replaceState(null, "", `/${ROTA}`);
    render(<App papelDoAtor="master_tecnico" destinoInicial="auditoria" />);
    const titulos = screen.getAllByRole("heading", { level: 1 });
    expect(titulos).toHaveLength(1);
    expect(titulos[0]).toHaveTextContent("Segurança");
    expect(
      screen.getByRole("heading", { level: 2, name: "Registros de auditoria" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Segurança" })).getByRole(
        "link",
        { name: "Registros de auditoria" },
      ),
    ).toHaveAttribute("aria-current", "page");
    expect(
      await screen.findByText("Nenhum registro encontrado"),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe(ROTA);
  });

  it("RH: Segurança não oferece o item", () => {
    window.history.replaceState(null, "", "/#/seguranca/permissoes-de-acesso");
    render(<App papelDoAtor="rh" destinoInicial="contas-acesso" />);
    expect(
      within(screen.getByRole("navigation", { name: "Segurança" })).queryByRole(
        "link",
        { name: "Registros de auditoria" },
      ),
    ).toBeNull();
  });
});
