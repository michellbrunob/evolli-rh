/**
 * T218 (frente W1) — o módulo monta o assistente Novo PDI e a página do PDI
 * pelas rotas `#/desenvolvimento/pdis/…`; o rascunho recém-criado troca a
 * URL no lugar, e a página volta à lista.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DesenvolvimentoModulo } from "./DesenvolvimentoModulo";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";
import { detalhe, pdisDaFicha } from "./pdi/dadosDeTesteDoPdi";

vi.mock("./pdi/servicoDoPdi", () => ({
  servicoDoPdiDoServidor: {
    obterPdi: vi.fn(async () => detalhe()),
    listarPessoasAtivas: vi.fn(async () => []),
    listarCargosAtivos: vi.fn(async () => []),
    listarModelosDePdi: vi.fn(async () => []),
    pdisDoColaborador: vi.fn(async () => pdisDaFicha()),
    gestorDireto: vi.fn(async () => null),
    eventosDoPdi: vi.fn(async () => []),
  },
}));

function montar(rota: RotaDeDesenvolvimento) {
  const onNavegar = vi.fn();
  render(
    <DesenvolvimentoModulo
      servico={{} as ServicoDeDesenvolvimento}
      rota={rota}
      podeEditar
      onNavegar={onNavegar}
    />,
  );
  return onNavegar;
}

describe("DesenvolvimentoModulo — telas da frente W1", () => {
  it("a página do PDI pela rota, com Voltar à lista", async () => {
    const onNavegar = montar({ tela: "pdi", id: "pdi-1" });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Integração na função",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "PDIs" }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "lista" });
  });

  it("o assistente Novo PDI pela rota, já com a pessoa", async () => {
    montar({
      tela: "novoPdi",
      colaboradorId: "aaaaaaaa-0000-4000-8000-000000000001",
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Novo PDI" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /Etapa 1 de 4: Colaborador e título$/,
      }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByText(/não tem outro PDI em andamento/),
      ).toBeInTheDocument(),
    );
  });

  it("falha inesperada numa tela do módulo não derruba o shell (P1-01)", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const onNavegar = vi.fn();
    render(
      <DesenvolvimentoModulo
        servico={
          {
            listarPdis: vi.fn(async () => ({ itens: [{ quebrado: true }] })),
          } as unknown as ServicoDeDesenvolvimento
        }
        rota={{ tela: "lista" }}
        podeEditar
        onNavegar={onNavegar}
      />,
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Não foi possível mostrar esta tela",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar à lista" }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "lista" });
    erro.mockRestore();
  });

  it("o rascunho pela rota abre o assistente com ele", async () => {
    montar({ tela: "rascunho", id: "pdi-1" });
    expect(
      await screen.findByRole("heading", { name: "Este PDI já foi ativado" }),
    ).toBeInTheDocument();
  });
});
