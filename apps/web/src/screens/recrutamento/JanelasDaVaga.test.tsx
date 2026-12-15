/**
 * T232 — janelas da vaga abertas pela lista: Duplicar (cartão da original,
 * o que vai para a cópia, nome obrigatório, Enter confirma) e Excluir
 * (rascunho, confirmação dos candidatos e "Encerrar em vez disso" no lugar
 * de Cancelar). Cliente falso, dados sintéticos.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, vi } from "vitest";
import { it } from "../../test/itAssentado";
import type { ClienteDoRecrutamento } from "../../api/recrutamentoClient";
import { JanelaDeDuplicar, JanelaDeExcluirVaga } from "./JanelasDaVaga";

const VAGA = {
  id: "v1",
  titulo: "Analista Sintético",
  situacao: "publicada" as const,
  candidatos: { total: 3 },
};

describe("T232 — Duplicar vaga", () => {
  it("mostra a original e o que vai junto; nome vazio trava; Enter duplica", async () => {
    const duplicar = vi.fn().mockResolvedValue({ id: "nova" });
    const onFeito = vi.fn();
    render(
      <JanelaDeDuplicar
        cliente={{ duplicar } as unknown as ClienteDoRecrutamento}
        vaga={VAGA}
        linhaDaVaga="TI · Analista Pleno · Remoto · CLT"
        resumoDoSalario="R$ 3.000,00 a R$ 4.000,00 · 2 benefícios"
        onFechar={vi.fn()}
        onFeito={onFeito}
      />,
    );
    const janela = screen.getByRole("dialog", { name: "Duplicar vaga" });
    expect(within(janela).getByText("Original")).toBeInTheDocument();
    expect(
      within(janela).getByText("TI · Analista Pleno · Remoto · CLT"),
    ).toBeInTheDocument();
    expect(within(janela).getByText("Sempre vai junto")).toBeInTheDocument();
    expect(
      within(janela).getByText("R$ 3.000,00 a R$ 4.000,00 · 2 benefícios"),
    ).toBeInTheDocument();
    expect(within(janela).getByText("Só o RH vê")).toBeInTheDocument();
    const nome = within(janela).getByRole("textbox", {
      name: /^Nome do rascunho/,
    });
    fireEvent.change(nome, { target: { value: "  " } });
    expect(
      within(janela).getByRole("button", { name: "Duplicar e revisar" }),
    ).toBeDisabled();
    fireEvent.change(nome, { target: { value: "Cópia Sintética" } });
    fireEvent.click(
      within(janela).getByRole("checkbox", { name: /Perfil ideal/ }),
    );
    fireEvent.keyDown(nome, { key: "Enter" });
    expect(duplicar).toHaveBeenCalledWith("v1", "Cópia Sintética", true, false);
    await waitFor(() => expect(onFeito).toHaveBeenCalledWith("nova"));
  });
});

describe("T232 — Excluir vaga", () => {
  it("rascunho: título e botão de rascunho, sem confirmação", () => {
    render(
      <JanelaDeExcluirVaga
        cliente={{} as ClienteDoRecrutamento}
        vaga={{ ...VAGA, situacao: "rascunho", candidatos: { total: 0 } }}
        onFechar={vi.fn()}
        onEncerrarEmVez={vi.fn()}
        onFeito={vi.fn()}
      />,
    );
    const janela = screen.getByRole("alertdialog", {
      name: "Excluir rascunho Analista Sintético?",
    });
    expect(
      within(janela).getByRole("button", { name: "Excluir rascunho" }),
    ).toBeEnabled();
    expect(within(janela).getByRole("button", { name: "Cancelar" }));
  });

  it("publicada com candidatos: confirma os candidatos e oferece encerrar no lugar de Cancelar", () => {
    const onEncerrarEmVez = vi.fn();
    render(
      <JanelaDeExcluirVaga
        cliente={{} as ClienteDoRecrutamento}
        vaga={VAGA}
        onFechar={vi.fn()}
        onEncerrarEmVez={onEncerrarEmVez}
        onFeito={vi.fn()}
      />,
    );
    const janela = screen.getByRole("alertdialog", {
      name: "Excluir Analista Sintético?",
    });
    expect(
      within(janela).queryByRole("button", { name: "Cancelar" }),
    ).not.toBeInTheDocument();
    const excluir = within(janela).getByRole("button", {
      name: "Excluir vaga",
    });
    expect(excluir).toBeDisabled();
    fireEvent.click(
      within(janela).getByRole("checkbox", {
        name: "Entendi que os 3 candidatos serão apagados",
      }),
    );
    expect(excluir).toBeEnabled();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Encerrar em vez disso" }),
    );
    expect(onEncerrarEmVez).toHaveBeenCalledWith(VAGA);
  });
});
