/**
 * T218 (frente W1) — o módulo monta o assistente Novo PDI e a página do PDI
 * pelas rotas `#/desenvolvimento/pdis/…`; o rascunho recém-criado troca a
 * URL no lugar, e a página volta à lista.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, vi } from "vitest";
import { assentar, it } from "../../test/itAssentado";
import { chaveDaTela, DesenvolvimentoModulo } from "./DesenvolvimentoModulo";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";
import { detalhe, pdisDaFicha } from "./pdi/dadosDeTesteDoPdi";

vi.mock("./pdi/servicoDoPdi", () => ({
  servicoDoPdiDoServidor: {
    obterPdi: vi.fn(async () => detalhe()),
    buscarPessoasAtivas: vi.fn(async () => []),
    buscarCargosAtivos: vi.fn(async () => []),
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
    await assentar();
  });

  it("o rascunho recém-criado troca a rota sem remontar o assistente (P2-01)", async () => {
    const props = {
      servico: {} as ServicoDeDesenvolvimento,
      podeEditar: true,
      onNavegar: vi.fn(),
    };
    const { rerender } = render(
      <DesenvolvimentoModulo
        {...props}
        rota={{
          tela: "novoPdi",
          colaboradorId: "aaaaaaaa-0000-4000-8000-000000000001",
        }}
      />,
    );
    const titulo = await screen.findByRole("heading", {
      level: 1,
      name: "Novo PDI",
    });
    const etapa = screen.getByRole("heading", {
      name: /Etapa 1 de 4: Colaborador e título$/,
    });
    rerender(
      <DesenvolvimentoModulo
        {...props}
        rota={{ tela: "rascunho", id: "pdi-1" }}
      />,
    );
    // O mesmo assistente (mesmos nós): a etapa e o que foi digitado ficam.
    expect(titulo.isConnected).toBe(true);
    expect(etapa.isConnected).toBe(true);
  });

  it("de outra tela para o assistente, a tela é montada de novo", async () => {
    const props = {
      servico: {} as ServicoDeDesenvolvimento,
      podeEditar: true,
      onNavegar: vi.fn(),
    };
    const { rerender } = render(
      <DesenvolvimentoModulo {...props} rota={{ tela: "pdi", id: "pdi-1" }} />,
    );
    const titulo = await screen.findByRole("heading", {
      level: 1,
      name: "Integração na função",
    });
    rerender(
      <DesenvolvimentoModulo
        {...props}
        rota={{
          tela: "novoPdi",
          colaboradorId: "aaaaaaaa-0000-4000-8000-000000000001",
        }}
      />,
    );
    expect(titulo.isConnected).toBe(false);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Novo PDI" }),
    ).toBeInTheDocument();
  });

  it("o rascunho pela rota abre o assistente com ele", async () => {
    montar({ tela: "rascunho", id: "pdi-1" });
    expect(
      await screen.findByRole("heading", { name: "Este PDI já foi ativado" }),
    ).toBeInTheDocument();
  });
});

describe("chaveDaTela (P2-01)", () => {
  it("o Novo PDI e o rascunho que nasce dele têm a mesma chave", () => {
    expect(chaveDaTela({ tela: "novoPdi", colaboradorId: "c1" })).toBe(
      chaveDaTela({ tela: "rascunho", id: "pdi-9" }),
    );
  });
  it("'Criar outro' (nova geração) troca a chave do assistente", () => {
    expect(chaveDaTela({ tela: "novoPdi" }, 1)).not.toBe(
      chaveDaTela({ tela: "novoPdi" }, 0),
    );
  });
  it("as demais telas têm chave por rota", () => {
    expect(chaveDaTela({ tela: "pdi", id: "a" })).not.toBe(
      chaveDaTela({ tela: "pdi", id: "b" }),
    );
    expect(chaveDaTela({ tela: "lista" })).not.toBe(
      chaveDaTela({ tela: "novoPdi" }),
    );
  });
});
