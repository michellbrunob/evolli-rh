import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../api/portalClient";
import { PreviaDoConviteJanela } from "./PreviaDoConviteJanela";

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  previaDoConvite: vi.fn(),
}));

describe("D-25 — prévia do e-mail do convite", () => {
  beforeEach(() => {
    vi.mocked(api.previaDoConvite).mockResolvedValue({
      assunto:
        "Ana, a Empresa Sintética liberou seu acesso ao Portal do Colaborador",
      de: "RH Sintético <no-reply@example.test>",
      para: "ana@example.test",
      html: "<p>e-mail</p>",
    });
  });

  it("o título é o assunto; o subtítulo traz De e Para; só o X fecha", async () => {
    render(
      <PreviaDoConviteJanela aberto colaboradorId="c1" onFechar={vi.fn()} />,
    );
    const janela = await screen.findByRole("dialog", {
      name: "Ana, a Empresa Sintética liberou seu acesso ao Portal do Colaborador",
    });
    expect(
      within(janela).getByText(
        "De: RH Sintético <no-reply@example.test> · Para: ana@example.test",
      ),
    ).toBeInTheDocument();
    expect(
      within(janela).queryByRole("button", { name: /^Fechar$/ }),
    ).toBeInTheDocument();
    // Sem botão no rodapé: o único "Fechar" é o X do cabeçalho.
    expect(
      within(janela).getAllByRole("button", { name: /Fechar/ }),
    ).toHaveLength(1);
    expect(within(janela).getByTitle("E-mail do convite")).toBeInTheDocument();
  });

  it("F-27: janela de 640 px, De/Para sem corte e o e-mail de ponta a ponta", async () => {
    render(
      <PreviaDoConviteJanela aberto colaboradorId="c1" onFechar={vi.fn()} />,
    );
    const janela = await screen.findByRole("dialog");
    expect(janela).toHaveClass("portal-rh-previa");
    const quadro = within(janela).getByTitle("E-mail do convite");
    expect(quadro).toHaveClass("portal-rh-previa__quadro");
    const css = readFileSync(
      "src/screens/portal-rh/PreviaDoConviteJanela.css",
      "utf8",
    );
    // 640 px (40rem), acima do padrão das janelas.
    expect(css).toMatch(/\.portal-rh-previa[^{]*\{[^}]*max-width:\s*40rem/);
    // O subtítulo (De · Para) quebra em linhas em vez de cortar.
    expect(css).toMatch(/header p[^{]*\{[^}]*white-space:\s*normal/);
    // O assunto (título) em corpo menor, para caber numa linha.
    expect(css).toMatch(/header h2\s*\{[^}]*font-size:\s*var\(--text-body\)/);
    // O e-mail encosta nas bordas da janela, sem moldura própria.
    expect(css).toMatch(
      /\.portal-rh-previa__quadro\s*\{[^}]*border:\s*0[^}]*margin:\s*calc\(-1 \* var\(--space-lg\)\)/,
    );
  });

  it("sem remetente configurado: só o Para", async () => {
    vi.mocked(api.previaDoConvite).mockResolvedValue({
      assunto: "Assunto sintético",
      de: null,
      para: null,
      html: "<p>e-mail</p>",
    });
    render(<PreviaDoConviteJanela aberto onFechar={vi.fn()} />);
    expect(
      await screen.findByText("Para: o e-mail de cada pessoa"),
    ).toBeInTheDocument();
  });
});
