import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CampoDeData } from "./CampoDeData";

function Controlado(p: {
  min?: string;
  max?: string;
  erro?: string;
  onMudar?: (v: string) => void;
}) {
  const [v, setV] = useState("");
  return (
    <CampoDeData
      id="campo"
      rotulo="Início"
      valor={v}
      onMudar={(x) => {
        setV(x);
        p.onMudar?.(x);
      }}
      {...(p.min ? { min: p.min } : {})}
      {...(p.max ? { max: p.max } : {})}
      {...(p.erro ? { erro: p.erro } : {})}
    />
  );
}

describe("CampoDeData (T224 · P-02)", () => {
  it("campo de texto com máscara dd/mm/aaaa, nunca o date nativo", () => {
    const mudou = vi.fn();
    render(<Controlado onMudar={mudou} />);
    const campo = screen.getByLabelText("Início");
    expect(campo).toHaveAttribute("type", "text");
    expect(campo).toHaveAttribute("placeholder", "dd/mm/aaaa");
    expect(campo).toHaveAttribute("inputmode", "numeric");
    fireEvent.change(campo, { target: { value: "15042027" } });
    expect(campo).toHaveValue("15/04/2027");
    expect(mudou).toHaveBeenLastCalledWith("15/04/2027");
    // O ícone de calendário fica à esquerda, decorativo.
    expect(
      campo.parentElement!.querySelector(".portal-campo-data__icone"),
    ).not.toBeNull();
  });

  it("fora do intervalo: avisa ao sair do campo", () => {
    render(<Controlado min="2027-01-10" max="2027-12-31" />);
    const campo = screen.getByLabelText("Início");
    fireEvent.change(campo, { target: { value: "01012027" } });
    fireEvent.blur(campo);
    expect(
      screen.getByText("Escolha uma data a partir de 10/01/2027."),
    ).toBeInTheDocument();
    expect(campo).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(campo, { target: { value: "01012028" } });
    fireEvent.blur(campo);
    expect(
      screen.getByText("Escolha uma data até 31/12/2027."),
    ).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "31022027" } });
    fireEvent.blur(campo);
    expect(
      screen.getByText("Informe uma data válida (dd/mm/aaaa)."),
    ).toBeInTheDocument();
  });

  it("o erro de quem usa o campo vence", () => {
    render(<Controlado erro="Escolha o início." />);
    expect(screen.getByText("Escolha o início.")).toBeInTheDocument();
  });
});
