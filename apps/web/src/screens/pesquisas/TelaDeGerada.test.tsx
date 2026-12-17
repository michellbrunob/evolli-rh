/**
 * T216/T221 — o campo do link (copiar) e o convite por e-mail logo depois de
 * criar a pesquisa. Dados sintéticos.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CampoDoLink, ConvitePorEmail } from "./TelaDeGerada";

describe("TelaDeGerada — êxito no aviso flutuante", () => {
  it("Copiar link: 'Link copiado.' no aviso flutuante", async () => {
    const escrever = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: escrever },
      configurable: true,
    });
    render(<CampoDoLink link="/p/token-de-teste" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copiar link" }));
    });
    expect(escrever).toHaveBeenCalled();
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Link copiado.")).closest(".aviso-flutuante"),
    ).not.toBeNull();
  });

  it("Copiar link sem área de transferência: a orientação fica junto do campo", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("negado")) },
      configurable: true,
    });
    render(<CampoDoLink link="/p/token-de-teste" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copiar link" }));
    });
    const texto = await screen.findByText(
      "Não foi possível copiar. Selecione o endereço e copie.",
    );
    expect(texto.closest(".aviso-flutuante")).toBeNull();
  });

  it("Enviar convite por e-mail: o resultado no aviso flutuante", async () => {
    const enviar = vi.fn(async () => ({
      enfileirados: 3,
      semEmail: 0,
      bloqueados: 0,
    }));
    render(<ConvitePorEmail pesquisaId="p-1" enviar={enviar} />);
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Enviar convite por e-mail" }),
      );
    });
    expect(enviar).toHaveBeenCalledWith("p-1", "convite");
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText(/3 convites na fila de e-mail/)).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });
});
