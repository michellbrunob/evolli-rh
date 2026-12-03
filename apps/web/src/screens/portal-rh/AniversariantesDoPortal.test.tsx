import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AniversarianteDoPortal } from "../../api/portalClient";
import { AniversariantesDoPortal } from "./AniversariantesDoPortal";

// Função comum (não `vi.fn`): o `vi.fn` acompanha a promessa recusada sem
// tratá-la, e a falha de rede vira erro solto no teste.
type Resposta = Promise<{ aniversariantes: AniversarianteDoPortal[] }>;
let responder: () => Resposta = () => Promise.resolve({ aniversariantes: [] });
vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  obterAniversariantesDoPortal: () => responder(),
}));

describe("D-06 — Aniversariantes no Portal do RH", () => {
  beforeEach(() => {
    responder = () => Promise.resolve({ aniversariantes: [] });
    // V-21 — "próximos 30 dias" depende do dia de hoje.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("V-21 — só os próximos 30 dias, até 4", async () => {
    responder = () =>
      Promise.resolve({
        aniversariantes: [
          "12-04",
          "12-10",
          "12-20",
          "12-28",
          "12-30",
          "04-01",
        ].map((mesDia, i) => ({
          colaboradorId: `c${i}`,
          nome: `Pessoa ${i}`,
          mesDia,
        })),
      });
    render(<AniversariantesDoPortal />);
    const itens = await screen.findAllByRole("listitem");
    expect(itens.map((i) => i.textContent)).toEqual([
      expect.stringContaining("4 dez"),
      expect.stringContaining("10 dez"),
      expect.stringContaining("20 dez"),
      expect.stringContaining("28 dez"),
    ]);
  });

  it("V-21 — ninguém nos próximos 30 dias", async () => {
    responder = () =>
      Promise.resolve({
        aniversariantes: [{ colaboradorId: "x", nome: "X", mesDia: "04-01" }],
      });
    render(<AniversariantesDoPortal />);
    expect(
      await screen.findByText("Ninguém faz aniversário nos próximos 30 dias."),
    ).toBeInTheDocument();
  });

  it("próximos: iniciais, nome e data curta", async () => {
    vi.setSystemTime(new Date("2026-12-09T12:00:00.000Z"));
    responder = () =>
      Promise.resolve({
        aniversariantes: [
          { colaboradorId: "a", nome: "Ana Sintética Souza", mesDia: "12-10" },
          { colaboradorId: "b", nome: "Bruno Teste", mesDia: "01-03" },
        ],
      });
    render(<AniversariantesDoPortal />);
    const cartao = await screen.findByRole("region", {
      name: "Aniversariantes",
    });
    expect(within(cartao).getByText("Próximos")).toBeInTheDocument();
    const itens = await within(cartao).findAllByRole("listitem");
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent("AS");
    expect(itens[0]).toHaveTextContent("Ana Sintética Souza");
    expect(itens[0]).toHaveTextContent("10 dez");
    expect(itens[1]).toHaveTextContent("3 jan");
    // F-12 — ícone de bolo em quadro, "Próximos" abaixo do título, data em
    // pílula e avatar com tom por pessoa.
    expect(
      cartao.querySelector(".aniversariantes-rh__icone svg"),
    ).not.toBeNull();
    expect(
      cartao.querySelector(
        ".aniversariantes-rh__cabeca .aniversariantes-rh__sub",
      ),
    ).toHaveTextContent("Próximos");
    expect(itens[0]!.querySelector(".aniversariantes-rh__data")).toHaveClass(
      "aniversariantes-rh__pilula",
    );
    expect(
      itens[0]!.querySelector("[class*='portal-rh__avatar--tom-']"),
    ).not.toBeNull();
  });

  it("vazio: texto próprio", async () => {
    responder = () => Promise.resolve({ aniversariantes: [] });
    render(<AniversariantesDoPortal />);
    expect(
      await screen.findByText(/Nenhuma data de nascimento cadastrada/),
    ).toBeInTheDocument();
  });

  it("falha: aviso discreto, sem derrubar a página", async () => {
    responder = () => Promise.reject(new Error("rede"));
    render(<AniversariantesDoPortal />);
    expect(
      await screen.findByText("Não foi possível carregar os aniversariantes."),
    ).toBeInTheDocument();
  });
});
