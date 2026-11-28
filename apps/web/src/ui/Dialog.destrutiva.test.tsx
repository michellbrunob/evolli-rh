/**
 * T217 (R2-15) — confirmação destrutiva: o foco inicial vai à ação segura do
 * rodapé (Cancelar), como o padrão das confirmações destrutivas do sistema;
 * as demais janelas seguem com o foco no título.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it } from "vitest";
import { Button, Dialog } from "./index";

function Palco({
  destrutiva,
  comRef = false,
}: {
  readonly destrutiva?: boolean;
  readonly comRef?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button onClick={() => setAberto(true)}>Abrir</Button>
      <Dialog
        aberto={aberto}
        titulo="Remover item?"
        onFechar={() => setAberto(false)}
        {...(destrutiva !== undefined ? { destrutiva } : {})}
        {...(comRef ? { focoInicialRef: campo } : {})}
        rodape={
          <>
            <Button data-acao-segura onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button variant="danger">Remover</Button>
          </>
        }
      >
        <input ref={campo} aria-label="Motivo" />
      </Dialog>
    </>
  );
}

async function abrir() {
  fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
  await screen.findByRole("dialog", { name: "Remover item?" });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("Dialog (T217, R2-15) — confirmação destrutiva", () => {
  it("destrutiva: o foco inicial vai a Cancelar (a ação segura)", async () => {
    render(<Palco destrutiva />);
    await abrir();
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  });

  it("sem destrutiva: o foco segue no título", async () => {
    render(<Palco />);
    await abrir();
    expect(
      screen.getByRole("heading", { name: "Remover item?" }),
    ).toHaveFocus();
  });

  it("foco pedido pela tela (focoInicialRef) vale antes da ação segura", async () => {
    render(<Palco destrutiva comRef />);
    await abrir();
    expect(screen.getByLabelText("Motivo")).toHaveFocus();
  });
});
