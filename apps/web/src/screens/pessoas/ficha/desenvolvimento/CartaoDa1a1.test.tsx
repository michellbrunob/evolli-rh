/** T222 — D3: o cartão da última 1:1 na aba Desenvolvimento (sintético). */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { HistoricoDe1a1 } from "../../../../api/reunioes1a1Client";
import { CartaoDa1a1 } from "./CartaoDa1a1";

const H: HistoricoDe1a1 = {
  colaborador: { id: "p1", nome: "Ana Sintética", cargo: null },
  gestor: { id: "g1", nome: "Gestora Exemplo" },
  ativo: true,
  situacao: "atencao",
  ultima: "2026-10-25",
  diasDesde: 37,
  total: 2,
  primeira: "2026-09-01",
  entregaveisAbertos: 1,
  pdi: null,
  reunioes: [
    {
      id: "r1",
      data: "2026-10-25",
      horario: null,
      gestor: { id: "g1", nome: "Gestora Exemplo" },
      temComentarios: true,
      entregaveis: 1,
      abertos: 1,
    },
  ],
  podeRegistrar: true,
};

describe("cartão da 1:1 na ficha", () => {
  it("mostra a última 1:1, a situação e o atalho ao histórico", async () => {
    const navegar = vi.fn();
    render(
      <CartaoDa1a1
        colaboradorId="p1"
        carregar={vi.fn().mockResolvedValue(H)}
        navegar={navegar}
      />,
    );
    expect(await screen.findByText("Atenção")).toBeTruthy();
    expect(
      screen.getByText(
        "Última 1:1 em 25/10/2026 (há 37 dias), com Gestora Exemplo. Total de 1:1: 2; 1 entregável aberto.",
      ),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Ver histórico de 1:1" }),
    );
    expect(navegar).toHaveBeenCalledWith("#/desenvolvimento/1a1/pessoas/p1");
  });

  it("sem acesso, não aparece", async () => {
    const { container } = render(
      <CartaoDa1a1
        colaboradorId="p1"
        carregar={vi.fn().mockRejectedValue(new Error("403"))}
        navegar={vi.fn()}
      />,
    );
    await Promise.resolve();
    expect(container.innerHTML).toBe("");
  });
});
