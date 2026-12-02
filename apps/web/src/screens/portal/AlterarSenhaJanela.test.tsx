import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../api/portalClient";
import {
  AlterarSenhaJanela,
  erroDaTroca,
  forcaDaSenha,
  regrasDaSenha,
} from "./AlterarSenhaJanela";

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  alterarSenha: vi.fn(),
}));

const alterarSenha = vi.mocked(api.alterarSenha);

function preencher(atual: string, nova: string, confirmacao: string) {
  fireEvent.change(screen.getByLabelText("Senha atual"), {
    target: { value: atual },
  });
  fireEvent.change(screen.getByLabelText("Nova senha"), {
    target: { value: nova },
  });
  fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
    target: { value: confirmacao },
  });
}

/** T224 — Alterar senha (menu da conta). Senhas sintéticas. */
describe("AlterarSenhaJanela", () => {
  beforeEach(() => alterarSenha.mockReset());

  it("regras ao vivo e força", () => {
    expect(regrasDaSenha("abc", "abc")).toEqual({
      tamanho: false,
      letraENumero: false,
      iguais: true,
    });
    expect(regrasDaSenha("Sintetica9", "Sintetica9")).toEqual({
      tamanho: true,
      letraENumero: true,
      iguais: true,
    });
    expect(forcaDaSenha("")).toBe(0);
    expect(forcaDaSenha("abcdefg1")).toBe(1);
    expect(forcaDaSenha("Sintetica9#Longa")).toBe(4);
  });

  it("só habilita com as regras atendidas e envia", async () => {
    alterarSenha.mockResolvedValue(undefined);
    render(<AlterarSenhaJanela aberto onFechar={() => undefined} />);
    const salvar = screen.getByRole("button", { name: "Salvar nova senha" });
    preencher("Antiga2026x", "curta", "curta");
    expect(salvar).toBeDisabled();
    expect(screen.getByText(/Uma letra e um número/)).toHaveTextContent(
      "(pendente)",
    );
    preencher("Antiga2026x", "Sintetica9", "Sintetica9");
    expect(salvar).toBeEnabled();
    fireEvent.click(salvar);
    expect(alterarSenha).toHaveBeenCalledWith("Antiga2026x", "Sintetica9");
    expect(await screen.findByText(/Senha alterada/)).toBeInTheDocument();
  });

  it("recusas do servidor viram mensagens no lugar certo", () => {
    expect(
      erroDaTroca(
        new api.ErroDoPortal(422, { codigo: "senha_atual_incorreta" }),
      ),
    ).toEqual({ campo: "atual", texto: "A senha atual não confere." });
    expect(
      erroDaTroca(new api.ErroDoPortal(422, { codigo: "senha_fraca" })).campo,
    ).toBe("geral");
    expect(erroDaTroca(new Error("rede")).texto).toMatch(/Tente de novo/);
  });

  it("olho mostra e oculta", () => {
    render(<AlterarSenhaJanela aberto onFechar={() => undefined} />);
    const campo = screen.getByLabelText("Nova senha");
    expect(campo).toHaveAttribute("type", "password");
    const olhos = screen.getAllByRole("button", { name: "Mostrar senha" });
    fireEvent.click(olhos[1]!);
    expect(campo).toHaveAttribute("type", "text");
  });
});
