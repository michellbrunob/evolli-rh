/**
 * T227 — Configurações › Novidades: o histórico de versões do arquivo
 * versionado, com a versão em uso marcada.
 */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NOVIDADES_TITULO_ID, NovidadesScreen } from "./NovidadesScreen";
import type { Novidade } from "../../versao/novidades";

const HISTORICO: readonly Novidade[] = [
  {
    versao: "1.1.0",
    data: "2027-01-15",
    resumo: "Versão sintética de teste.",
    impactos: ["Um impacto sintético."],
  },
  {
    versao: "1.0.0",
    data: "2026-12-09",
    resumo: "Primeira versão sintética.",
    impactos: ["Primeiro impacto.", "Segundo impacto."],
  },
];

describe("NovidadesScreen", () => {
  it("título único de página, com o id que recebe o foco", () => {
    render(<NovidadesScreen novidades={HISTORICO} versaoEmUso="1.0.0" />);
    const titulo = screen.getByRole("heading", { level: 1 });
    expect(titulo).toHaveTextContent("Configurações");
    expect(titulo).toHaveAttribute("id", NOVIDADES_TITULO_ID);
    expect(
      screen.getByRole("region", { name: "Novidades" }),
    ).toBeInTheDocument();
  });

  it("cada versão com data, resumo e impactos, da mais nova para a mais antiga", () => {
    render(<NovidadesScreen novidades={HISTORICO} versaoEmUso="1.0.0" />);
    const versoes = screen.getAllByRole("article");
    expect(
      versoes.map(
        (v) => within(v).getByRole("heading", { level: 3 }).textContent,
      ),
    ).toEqual(["v1.1.0", "v1.0.0"]);

    const atual = screen.getByRole("article", { name: "v1.0.0" });
    expect(within(atual).getByText("09/12/2026")).toHaveAttribute(
      "dateTime",
      "2026-12-09",
    );
    expect(within(atual).getByText("Primeira versão sintética.")).toBeVisible();
    expect(within(atual).getAllByRole("listitem")).toHaveLength(2);
    // Plural pela quantidade.
    expect(within(atual).getByText("Na prática (2 itens)")).toBeVisible();
    expect(
      within(screen.getByRole("article", { name: "v1.1.0" })).getByText(
        "Na prática (1 item)",
      ),
    ).toBeVisible();
  });

  it("marca só a versão em uso e diz qual é", () => {
    render(<NovidadesScreen novidades={HISTORICO} versaoEmUso="1.0.0" />);
    expect(screen.getByText(/Você está usando a v1\.0\.0\./)).toBeVisible();
    expect(
      within(screen.getByRole("article", { name: "v1.0.0" })).getByText(
        "Em uso",
      ),
    ).toBeVisible();
    expect(
      within(screen.getByRole("article", { name: "v1.1.0" })).queryByText(
        "Em uso",
      ),
    ).toBeNull();
  });

  it("navegação interna com Novidades atual, no grupo Evolli", () => {
    render(<NovidadesScreen novidades={HISTORICO} versaoEmUso="1.0.0" />);
    const interna = screen.getByRole("navigation", { name: "Configurações" });
    const novidades = within(interna).getByRole("link", { name: "Novidades" });
    expect(novidades).toHaveAttribute("aria-current", "page");
    expect(novidades).toHaveAttribute("href", "#/configuracoes/novidades");
    expect(
      within(interna).getByRole("link", { name: "Meu perfil" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("com o conteúdo do repositório: a v1.0.0 resume os módulos de hoje", () => {
    render(<NovidadesScreen versaoEmUso="1.0.0" />);
    const v1 = screen.getByRole("article", { name: "v1.0.0" });
    for (const modulo of [
      "Colaboradores",
      "Escala de trabalho",
      "Férias",
      "Benefícios",
      "Documentos",
      "Pesquisas",
      "Desenvolvimento",
      "Portal do colaborador",
      "Mural",
      "E-mails do sistema",
    ]) {
      expect(within(v1).getByText(new RegExp(`^${modulo}:`))).toBeVisible();
    }
  });
});
