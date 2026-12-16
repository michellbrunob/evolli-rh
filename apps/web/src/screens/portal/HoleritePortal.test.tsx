import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NoPortal } from "./portalDeTeste";
import { describe, expect, it, vi } from "vitest";
import { HoleritePortal } from "./HoleritePortal";

vi.mock("../../api/portalClient", () => ({
  listarHolerites: vi.fn(),
  confirmarHolerite: vi.fn(),
  urlDoDocumento: (id: string) => `/v1/portal/eu/documentos/${id}/arquivo`,
}));
vi.mock("./arquivosDoPortal", () => ({ verArquivo: vi.fn(async () => true) }));
import { confirmarHolerite, listarHolerites } from "../../api/portalClient";
import { verArquivo } from "./arquivosDoPortal";

/** T224 — Holerite mês a mês, com Ver e Baixar. Dados sintéticos. */
describe("T224 — Holerite", () => {
  it("sem holerites: o estado vazio", async () => {
    vi.mocked(listarHolerites).mockResolvedValue({
      itens: [],
      fonteDisponivel: true,
    });
    render(
      <NoPortal>
        <HoleritePortal />
      </NoPortal>,
    );
    expect(
      await screen.findByText("Nenhum holerite ainda"),
    ).toBeInTheDocument();
    // P-33 — ícone do vazio em quadro claro.
    expect(document.querySelector(".portal-vazio__icone")).not.toBeNull();
    expect(screen.getByText("Nenhum holerite ainda")).toBeInTheDocument();
    expect(
      screen.getByText(/disponibilizar o seu holerite, ele aparece aqui/),
    ).toBeInTheDocument();
  });

  it("lista mês a mês, com Ver e Baixar; em verificação, sem ações", async () => {
    vi.mocked(listarHolerites).mockResolvedValue({
      fonteDisponivel: true,
      itens: [
        {
          id: "h2",
          competencia: "2026-11",
          formato: "pdf",
          disponivel: true,
          enviadoEm: "2026-12-01T12:00:00Z",
          tipo: "mensal",
          pedeConfirmacao: false,
          confirmadoEm: null,
        },
        {
          id: "h1",
          competencia: "2026-10",
          formato: "pdf",
          disponivel: false,
          enviadoEm: "2026-11-01T12:00:00Z",
          tipo: "mensal",
          pedeConfirmacao: false,
          confirmadoEm: null,
        },
      ],
    });
    render(
      <NoPortal>
        <HoleritePortal />
      </NoPortal>,
    );
    const itens = await screen.findAllByRole("listitem");
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent(/novembro de 2026/i);
    const baixar = within(itens[0]!).getByRole("link", {
      name: /Baixar holerite de novembro de 2026/i,
    });
    expect(baixar).toHaveAttribute(
      "href",
      "/v1/portal/eu/documentos/h2/arquivo",
    );
    expect(baixar).toHaveAttribute("download");
    fireEvent.click(
      within(itens[0]!).getByRole("button", {
        name: /Ver holerite de novembro de 2026/i,
      }),
    );
    await waitFor(() =>
      expect(verArquivo).toHaveBeenCalledWith(
        "/v1/portal/eu/documentos/h2/arquivo",
      ),
    );
    expect(itens[1]).toHaveTextContent("Em verificação");
    expect(within(itens[1]!).queryByRole("link")).toBeNull();
  });

  it("T258 — o tipo aparece e o recebimento se confirma uma vez", async () => {
    const ferias = {
      id: "h3",
      competencia: "2026-11",
      formato: "pdf",
      disponivel: true,
      enviadoEm: "2026-12-01T12:00:00Z",
      tipo: "ferias" as const,
      pedeConfirmacao: true,
      confirmadoEm: null,
    };
    vi.mocked(listarHolerites)
      .mockResolvedValueOnce({ fonteDisponivel: true, itens: [ferias] })
      .mockResolvedValue({
        fonteDisponivel: true,
        itens: [{ ...ferias, confirmadoEm: "2026-12-02T12:00:00Z" }],
      });
    vi.mocked(confirmarHolerite)
      .mockRejectedValueOnce(new Error("x"))
      .mockResolvedValue({ confirmadoEm: "2026-12-02T12:00:00Z" });
    render(
      <NoPortal>
        <HoleritePortal />
      </NoPortal>,
    );
    const nome =
      "Confirmar o recebimento do holerite de novembro de 2026 (Férias)";
    const botao = await screen.findByRole("button", { name: nome });
    fireEvent.click(botao);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível confirmar agora.",
    );
    fireEvent.click(screen.getByRole("button", { name: nome }));
    expect(
      await screen.findByText(/Recebimento confirmado em/),
    ).toBeInTheDocument();
    expect(confirmarHolerite).toHaveBeenCalledWith("h3");
    expect(screen.queryByRole("button", { name: nome })).toBeNull();
  });

  it("falha ao carregar: tentar de novo", async () => {
    vi.mocked(listarHolerites).mockRejectedValueOnce(new Error("x"));
    render(
      <NoPortal>
        <HoleritePortal />
      </NoPortal>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar agora.",
    );
  });
});
