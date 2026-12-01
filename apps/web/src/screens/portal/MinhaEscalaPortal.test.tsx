import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { diaCivilDeHoje } from "../../format/data";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";
import {
  horariosDoDia,
  MinhaEscalaPortal,
  somarDiasCivis,
} from "./MinhaEscalaPortal";

vi.mock("../../api/portalClient", () => ({
  obterEscala: vi.fn(),
  obterPonto: vi.fn(),
}));
import { obterEscala, obterPonto } from "../../api/portalClient";

/** T224 — Minha escala e ponto. Dados sintéticos. */
describe("T224 — Minha escala e ponto", () => {
  beforeEach(() => {
    vi.mocked(obterEscala).mockReset();
    vi.mocked(obterPonto).mockReset();
  });

  it("contas e horários", () => {
    expect(somarDiasCivis("2026-12-30", 3)).toBe("2027-01-02");
    expect(somarDiasCivis("2026-03-01", -1)).toBe("2026-02-28");
    expect(
      horariosDoDia([
        { inicio: "08:00", fim: "12:00" },
        { inicio: "13:00", fim: "17:00" },
      ]),
    ).toBe("08:00 às 12:00 · 13:00 às 17:00");
    expect(horariosDoDia("x")).toBeNull();
  });

  it("sem escala publicada: o aviso; pede 4 semanas a partir de hoje", async () => {
    vi.mocked(obterEscala).mockResolvedValue({
      padrao: {
        modelo: "5x2",
        diasTrabalho: [1, 2, 3, 4, 5],
        turno: "Comercial",
      },
      empresaPublica: false,
      dias: [],
    });
    render(<MinhaEscalaPortal />);
    expect(
      await screen.findByText("Sua escala ainda não foi publicada"),
    ).toBeInTheDocument();
    expect(screen.getByText("5x2 · Comercial")).toBeInTheDocument();
    const hoje = diaCivilDeHoje();
    expect(obterEscala).toHaveBeenCalledWith(hoje, somarDiasCivis(hoje, 27));
  });

  it("dias publicados com tipo, turno e horário; aba Ponto com as marcações", async () => {
    const hoje = diaCivilDeHoje();
    vi.mocked(obterEscala).mockResolvedValue({
      padrao: null,
      empresaPublica: true,
      dias: [
        {
          dia: hoje,
          tipo: "trabalho",
          turno: "Manhã",
          periodos: [{ inicio: "08:00", fim: "12:00" }],
          intervaloMinutos: 0,
          observacao: null,
        },
        {
          dia: somarDiasCivis(hoje, 1),
          tipo: "folga",
          turno: null,
          periodos: [],
          intervaloMinutos: 0,
          observacao: null,
        },
      ],
    });
    vi.mocked(obterPonto).mockImplementation(async (mes) => ({
      mes,
      dias: [
        {
          dia: hoje,
          marcacoes: [
            { hora: "08:02", tipo: "entrada" },
            { hora: "12:00", tipo: "saida" },
          ],
        },
      ],
    }));
    render(<MinhaEscalaPortal />);
    expect(
      await screen.findByText("Trabalho · Manhã · 08:00 às 12:00"),
    ).toBeInTheDocument();
    expect(screen.getByText("Folga")).toBeInTheDocument();
    expectSemIsoVisivel(document.body);
    fireEvent.click(screen.getByRole("tab", { name: "Ponto" }));
    expect(await screen.findByText("1 dia com marcação")).toBeInTheDocument();
    expect(screen.getByText("08:02")).toBeInTheDocument();
    expect(screen.getByText(/Entrada/)).toBeInTheDocument();
    // O mês que vem ainda não tem ponto: não dá para avançar.
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeDisabled();
    expectSemIsoVisivel(document.body);
  });
});
