import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../api/portalClient";
import { MeusDadosPortal } from "./MeusDadosPortal";
import { comPortal, contextoFalso, DADOS_SINTETICOS } from "./testeDoPortalB";

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  obterDados: vi.fn(),
  cancelarAlteracao: vi.fn(),
}));

const obterDados = vi.mocked(api.obterDados);
const cancelarAlteracao = vi.mocked(api.cancelarAlteracao);

/** T224 — Meus dados (só leitura; editar é um pedido ao RH). */
describe("MeusDadosPortal", () => {
  beforeEach(() => {
    obterDados.mockReset();
    cancelarAlteracao.mockReset();
  });

  it("mostra o perfil, os dados pessoais e o contrato gerenciado pelo RH", async () => {
    obterDados.mockResolvedValue(DADOS_SINTETICOS);
    render(comPortal(<MeusDadosPortal />));
    expect(
      screen.getByRole("heading", { level: 1, name: "Meus dados" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Dados pessoais" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("529.982.247-25").length).toBeGreaterThan(0);
    expect(screen.getAllByText("(11) 90000-0000").length).toBeGreaterThan(0);
    expect(screen.getByText("Gerenciado pelo RH")).toBeInTheDocument();
    expect(screen.getByText("44 horas por semana")).toBeInTheDocument();
    expect(
      screen.getByText("Analista · Empresa Sintética · desde março de 2024"),
    ).toBeInTheDocument();
  });

  it("Editar meus dados navega para a edição", async () => {
    obterDados.mockResolvedValue(DADOS_SINTETICOS);
    const contexto = contextoFalso();
    render(comPortal(<MeusDadosPortal />, contexto));
    fireEvent.click(screen.getByRole("button", { name: "Editar meus dados" }));
    expect(contexto.navegar).toHaveBeenCalledWith("editar-dados");
  });

  it("pedido pendente: mostra de/para e cancela", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      pendente: {
        id: "alt-1",
        colaborador: { id: "c1", nome: "Ana" },
        situacao: "pendente",
        mudancas: [{ campo: "estado", rotulo: "UF", de: "SP", para: "RJ" }],
        pedidoEm: "2026-12-01T12:00:00.000Z",
        decididoEm: null,
        motivoRecusa: null,
      },
    });
    cancelarAlteracao.mockResolvedValue(undefined);
    render(comPortal(<MeusDadosPortal />));
    const cartao = (
      await screen.findByText("Alteração aguardando o RH")
    ).closest("section")!;
    expect(within(cartao).getByText("RJ")).toBeInTheDocument();
    fireEvent.click(
      within(cartao).getByRole("button", { name: "Cancelar pedido" }),
    );
    expect(cancelarAlteracao).toHaveBeenCalledWith("alt-1");
  });

  it("recusa anterior aparece com o motivo", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      ultimaDecidida: {
        id: "alt-2",
        colaborador: { id: "c1", nome: "Ana" },
        situacao: "recusada",
        mudancas: [],
        pedidoEm: "2026-11-01T12:00:00.000Z",
        decididoEm: "2026-11-02T12:00:00.000Z",
        motivoRecusa: "Envie o comprovante.",
      },
    });
    render(comPortal(<MeusDadosPortal />));
    expect(
      await screen.findByText(/foi recusado: Envie o comprovante\./),
    ).toBeInTheDocument();
  });

  it("abas: salários com plural e dependentes vazio", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      salarios: [
        {
          id: "s1",
          vigenciaInicio: "2024-03-10",
          salarioBruto: "1621.00",
          cargo: "Analista",
          modeloContrato: null,
          origem: "admissao",
        },
      ],
    });
    render(comPortal(<MeusDadosPortal />));
    fireEvent.click(await screen.findByRole("tab", { name: "Salários" }));
    expect(screen.getAllByText("R$ 1.621,00").length).toBeGreaterThan(0);
    expect(screen.getByText("1 registro")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Dependentes" }));
    expect(
      screen.getByText("Nenhum dependente cadastrado"),
    ).toBeInTheDocument();
    expect(screen.getByText("0 dependentes")).toBeInTheDocument();
  });
});
