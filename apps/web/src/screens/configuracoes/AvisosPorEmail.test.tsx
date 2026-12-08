/**
 * T235 — Meu perfil › Avisos por e-mail: a caixa grava na hora; falha volta
 * ao que era e avisa.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { atualizarAvisosPorEmail } from "../../api/usersClient";
import {
  AvisosPorEmail,
  MENSAGEM_DESLIGADO,
  MENSAGEM_FALHA,
  MENSAGEM_LIGADO,
} from "./AvisosPorEmail";

vi.mock("../../api/usersClient", async () => {
  const actual = await vi.importActual<typeof import("../../api/usersClient")>(
    "../../api/usersClient",
  );
  return { ...actual, atualizarAvisosPorEmail: vi.fn() };
});

const ATOR = {
  id: "conta-sintetica",
  email: "pessoa@example.test",
  role: "rh",
  companyId: null,
  unitId: null,
  teamId: null,
  status: "active",
  createdAt: "2026-11-01T12:00:00.000Z",
};

const gravar = vi.mocked(atualizarAvisosPorEmail);

afterEach(() => vi.clearAllMocks());

describe("AvisosPorEmail (T235)", () => {
  it("desligar grava, avisa e devolve o ator", async () => {
    gravar.mockResolvedValue({ ...ATOR, receberResumoDiario: false } as never);
    const onContaAtualizada = vi.fn();
    const onAnuncio = vi.fn();
    render(
      <AvisosPorEmail
        ligado
        onContaAtualizada={onContaAtualizada}
        onAnuncio={onAnuncio}
      />,
    );
    const caixa = screen.getByRole("checkbox", {
      name: "Receber o resumo diário de prazos",
    });
    expect(caixa).toBeChecked();
    fireEvent.click(caixa);
    await waitFor(() =>
      expect(onAnuncio).toHaveBeenCalledWith(MENSAGEM_DESLIGADO),
    );
    expect(gravar).toHaveBeenCalledWith(false);
    expect(caixa).not.toBeChecked();
    expect(onContaAtualizada).toHaveBeenCalledTimes(1);
  });

  it("ligar avisa quando chega", async () => {
    gravar.mockResolvedValue({ ...ATOR, receberResumoDiario: true } as never);
    const onAnuncio = vi.fn();
    render(<AvisosPorEmail ligado={false} onAnuncio={onAnuncio} />);
    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() =>
      expect(onAnuncio).toHaveBeenCalledWith(MENSAGEM_LIGADO),
    );
    expect(gravar).toHaveBeenCalledWith(true);
  });

  it("falha volta ao que era e avisa", async () => {
    gravar.mockRejectedValue(new Error("falhou"));
    render(<AvisosPorEmail ligado onAnuncio={vi.fn()} />);
    const caixa = screen.getByRole("checkbox");
    fireEvent.click(caixa);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(MENSAGEM_FALHA),
    );
    expect(caixa).toBeChecked();
  });
});
