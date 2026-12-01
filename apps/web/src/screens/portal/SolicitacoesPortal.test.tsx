import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../api/portalClient";
import { SolicitacoesPortal } from "./SolicitacoesPortal";
import { comPortal } from "./testeDoPortalB";

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  obterSolicitacoes: vi.fn(),
}));

const obterSolicitacoes = vi.mocked(api.obterSolicitacoes);

/** T224 — Solicitações: tudo o que a pessoa pediu. */
describe("SolicitacoesPortal", () => {
  beforeEach(() => obterSolicitacoes.mockReset());

  it("vazio: explica onde os pedidos aparecem", async () => {
    obterSolicitacoes.mockResolvedValue({
      ausencias: [],
      alteracoes: [],
      central: [],
    });
    render(comPortal(<SolicitacoesPortal />));
    expect(
      await screen.findByText("Você ainda não fez nenhum pedido"),
    ).toBeInTheDocument();
  });

  it("lista pedidos, alterações e as da Central, com situação", async () => {
    obterSolicitacoes.mockResolvedValue({
      ausencias: [
        {
          id: "a1",
          colaborador: { id: "c1", nome: "Ana", cargo: null, foto: null },
          tipo: "ferias",
          motivoAfastamento: null,
          inicio: "2027-01-11",
          fim: "2027-01-25",
          dias: 15,
          diasUteis: 11,
          diasVendidos: 0,
          periodoAquisitivo: null,
          status: "aguardando_rh",
          observacao: null,
          registradoEm: "2026-12-01T12:00:00.000Z",
          decididoEm: null,
          anexo: null,
          pedidoPorVoce: true,
        },
        {
          id: "a2",
          colaborador: { id: "c1", nome: "Ana", cargo: null, foto: null },
          tipo: "day_off",
          motivoAfastamento: null,
          inicio: "2026-11-11",
          fim: "2026-11-11",
          dias: 1,
          diasUteis: 1,
          diasVendidos: 0,
          periodoAquisitivo: null,
          status: "aprovada",
          observacao: null,
          registradoEm: "2026-11-01T12:00:00.000Z",
          decididoEm: null,
          anexo: null,
          pedidoPorVoce: false,
        },
      ],
      alteracoes: [
        {
          id: "x1",
          colaborador: { id: "c1", nome: "Ana" },
          situacao: "recusada",
          mudancas: [
            { campo: "bairro", rotulo: "Bairro", de: null, para: "Sé" },
          ],
          pedidoEm: "2026-11-20T12:00:00.000Z",
          decididoEm: "2026-11-21T12:00:00.000Z",
          motivoRecusa: "Envie o comprovante.",
        },
      ],
      central: [
        {
          id: "s1",
          tipo: "beneficios",
          situacao: "em_revisao_rh",
          criadaEm: "2026-11-10T12:00:00.000Z",
        },
      ],
    });
    render(comPortal(<SolicitacoesPortal />));
    expect(await screen.findByText("Férias")).toBeInTheDocument();
    // Só o que a própria pessoa pediu entra em "Férias e ausências".
    expect(screen.queryByText("Day off")).not.toBeInTheDocument();
    expect(screen.getByText("Aguardando o RH")).toBeInTheDocument();
    expect(
      screen.getByText(/Motivo: Envie o comprovante\./),
    ).toBeInTheDocument();
    expect(screen.getByText("Em análise no RH")).toBeInTheDocument();
    expect(screen.getAllByText("1 pedido")).toHaveLength(3);
  });
});
