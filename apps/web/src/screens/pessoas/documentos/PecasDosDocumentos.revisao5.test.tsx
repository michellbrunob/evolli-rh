import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IconeBaixarArquivo, IconeModeloDoDocumento } from "../../../ui/icones";
import { BotaoDoModelo, useFocoDepois } from "./PecasDosDocumentos";

/**
 * T217 — 5ª revisão: o foco adiado depois de remover não se perde quando a
 * confirmação ainda está saindo da tela (R5-03), e o "Baixar modelo" ao lado
 * do nome tem ícone próprio e não aumenta a linha (R5-04).
 */

let pedir: (achar: () => HTMLElement | null) => void = () => {};

function Sonda({ estado }: { readonly estado: "open" | "closed" | null }) {
  pedir = useFocoDepois();
  return (
    <>
      <button type="button">Alvo</button>
      {estado ? (
        <div role="alertdialog" data-state={estado}>
          <button type="button">Remover</button>
        </div>
      ) : null}
      <div role="menu" data-state="closed">
        <button type="button">Item do menu</button>
      </div>
      <div role="dialog" data-state="closed">
        <button type="button">Fechar painel</button>
      </div>
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const alvo = () => screen.getByRole("button", { name: "Alvo" });

function pedirFoco() {
  act(() => {
    pedir(() => alvo());
  });
  act(() => {
    vi.runAllTimers();
  });
}

describe("useFocoDepois (T217) — 5ª revisão (R5-03)", () => {
  it("com a confirmação saindo da tela (data-state=closed), o foco vai ao alvo", () => {
    render(<Sonda estado="closed" />);
    screen.getByRole("button", { name: "Remover" }).focus();
    pedirFoco();
    expect(alvo()).toHaveFocus();
  });

  it("com o menu saindo da tela (data-state=closed), o foco vai ao alvo", () => {
    render(<Sonda estado={null} />);
    screen.getByRole("button", { name: "Item do menu" }).focus();
    pedirFoco();
    expect(alvo()).toHaveFocus();
  });

  it("com o painel lateral saindo da tela (data-state=closed), o foco vai ao alvo", () => {
    render(<Sonda estado={null} />);
    screen.getByRole("button", { name: "Fechar painel" }).focus();
    pedirFoco();
    expect(alvo()).toHaveFocus();
  });

  it("com a janela ABERTA, o pedido é descartado (o foco fica na janela)", () => {
    render(<Sonda estado="open" />);
    const remover = screen.getByRole("button", { name: "Remover" });
    remover.focus();
    pedirFoco();
    expect(remover).toHaveFocus();
  });

  it("sem janela nenhuma (foco no corpo), o foco vai ao alvo", () => {
    render(<Sonda estado={null} />);
    pedirFoco();
    expect(alvo()).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe("BotaoDoModelo (T217) — 5ª revisão (R5-04)", () => {
  const montar = () =>
    render(
      <BotaoDoModelo
        item={{ rotulo: "Termo", temModelo: true, tipoPersonalizadoId: "t1" }}
        aoFalhar={vi.fn()}
      />,
    );

  const desenho = (no: Element) => no.querySelector("svg")!.innerHTML;

  it("usa o ícone próprio do modelo, diferente do de Baixar", () => {
    const { container } = montar();
    const proprio = render(<IconeModeloDoDocumento />).container;
    const baixar = render(<IconeBaixarArquivo />).container;
    expect(desenho(container)).toBe(desenho(proprio));
    expect(desenho(container)).not.toBe(desenho(baixar));
  });

  it("tem a classe do botão do modelo (altura do texto, área de toque expandida)", () => {
    montar();
    const botao = screen.getByRole("button", {
      name: "Baixar modelo de Termo",
    });
    expect(botao).toHaveClass("documentos__botao-modelo");
    expect(botao).toHaveAttribute("title", "Baixar modelo");
  });

  it("o ícone tem 16 px (cabe na altura da linha do nome)", () => {
    const { container } = montar();
    expect(container.querySelector("svg")).toHaveAttribute("width", "16");
  });
});
