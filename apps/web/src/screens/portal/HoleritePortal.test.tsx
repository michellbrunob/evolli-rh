import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HoleritePortal } from "./HoleritePortal";

vi.mock("../../api/portalClient", () => ({ listarHolerites: vi.fn() }));
import { listarHolerites } from "../../api/portalClient";

/** T224 — Holerite: sem fonte, o estado vazio. Dados sintéticos. */
describe("T224 — Holerite", () => {
  it("sem fonte de holerites: o estado vazio", async () => {
    vi.mocked(listarHolerites).mockResolvedValue({
      itens: [],
      fonteDisponivel: false,
    });
    render(<HoleritePortal />);
    expect(
      await screen.findByText("Nenhum holerite ainda"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Quando o RH enviar os seus holerites/),
    ).toBeInTheDocument();
  });

  it("falha ao carregar: tentar de novo", async () => {
    vi.mocked(listarHolerites).mockRejectedValueOnce(new Error("x"));
    render(<HoleritePortal />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar agora.",
    );
  });
});
