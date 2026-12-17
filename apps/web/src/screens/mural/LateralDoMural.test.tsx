/**
 * T225 — "Fixar uma imagem" na coluna do mural (lado do RH). Dados
 * sintéticos; o cliente é o de memória dos testes do mural.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ImagemFixada } from "../../api/muralClient";
import { ImagemFixadaDoMural } from "./LateralDoMural";
import { clienteDeTeste } from "./clienteDeTeste";

const IMAGEM: ImagemFixada = {
  link: null,
  atualizadoEm: "2026-12-01T10:00:00Z",
  formato: "png",
};

function montar() {
  const cliente = clienteDeTeste(
    "rh",
    {},
    {
      imagemFixada: () => Promise.resolve({ imagem: IMAGEM }),
      linkDaImagem: vi.fn(async (link: string | null) => ({
        imagem: { ...IMAGEM, link },
      })),
      removerImagem: vi.fn(async () => undefined),
    },
  );
  render(
    <ImagemFixadaDoMural cliente={cliente} embrulho={(c) => <div>{c}</div>} />,
  );
  return cliente;
}

describe("ImagemFixadaDoMural (RH)", () => {
  it("remover a imagem: êxito no aviso flutuante", async () => {
    const cliente = montar();
    const remover = await screen.findByRole("button", {
      name: "Remover imagem",
    });
    await act(async () => {
      fireEvent.click(remover);
    });
    expect(cliente.removerImagem).toHaveBeenCalled();
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Imagem removida.")).closest(".aviso-flutuante"),
    ).not.toBeNull();
  });

  it("salvar o link: êxito no aviso flutuante", async () => {
    const cliente = montar();
    fireEvent.click(
      await screen.findByRole("button", { name: "Adicionar link" }),
    );
    fireEvent.change(screen.getByLabelText("Link ao clicar na imagem"), {
      target: { value: "exemplo.com.br/vagas" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar link" }));
    });
    expect(cliente.linkDaImagem).toHaveBeenCalledWith("exemplo.com.br/vagas");
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Link salvo.")).closest(".aviso-flutuante"),
    ).not.toBeNull();
  });
});
