/**
 * T217 (4ª revisão) — o papel da janela: `alertdialog` na confirmação que
 * pede atenção (ex.: remover documento); `dialog` nas demais. O nome e o
 * `aria-modal` continuam os mesmos.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Button, Dialog } from "./index";

function Palco({ papel }: { readonly papel?: "dialog" | "alertdialog" }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button onClick={() => setAberto(true)}>Abrir</Button>
      <Dialog
        aberto={aberto}
        titulo="Remover item?"
        descricao="O item sai da lista."
        onFechar={() => setAberto(false)}
        {...(papel ? { papel } : {})}
      >
        {null}
      </Dialog>
    </>
  );
}

describe("Dialog (T217) — papel da janela", () => {
  it("papel alertdialog: a janela é um alertdialog modal, com nome e descrição", async () => {
    render(<Palco papel="alertdialog" />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    const janela = await screen.findByRole("alertdialog", {
      name: "Remover item?",
    });
    expect(janela).toHaveAttribute("aria-modal", "true");
    expect(janela).toHaveAccessibleDescription("O item sai da lista.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sem papel: continua dialog", async () => {
    render(<Palco />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(
      await screen.findByRole("dialog", { name: "Remover item?" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("papel dialog explícito: dialog", async () => {
    render(<Palco papel="dialog" />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(
      await screen.findByRole("dialog", { name: "Remover item?" }),
    ).toBeInTheDocument();
  });
});
