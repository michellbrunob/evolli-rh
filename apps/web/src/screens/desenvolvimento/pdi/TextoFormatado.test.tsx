/**
 * T218 — o texto com marcação leve (descrição do PDI e do ponto, registro da
 * conversa): negrito, itálico, listas e links seguros, sem HTML cru.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { EditorDeTexto, TextoFormatado } from "./TextoFormatado";

describe("TextoFormatado", () => {
  it("negrito, itálico e parágrafos", () => {
    const { container } = render(
      <TextoFormatado texto={"Olá **mundo** e _todos_\nSegunda linha"} />,
    );
    expect(container.querySelector("strong")?.textContent).toBe("mundo");
    expect(container.querySelector("em")?.textContent).toBe("todos");
    expect(container.querySelectorAll("p")).toHaveLength(2);
  });

  it("listas com marcador e numeradas", () => {
    const { container } = render(
      <TextoFormatado texto={"- um\n- dois\n\n1. primeiro\n2. segundo"} />,
    );
    expect(container.querySelectorAll("ul > li")).toHaveLength(2);
    expect(container.querySelectorAll("ol > li")).toHaveLength(2);
  });

  it("link http abre em aba nova; outros protocolos ficam como texto", () => {
    render(
      <TextoFormatado
        texto={"[Curso](https://exemplo.test/curso) e [x](javascript:alert(1))"}
      />,
    );
    const link = screen.getByRole("link", { name: "Curso" });
    expect(link).toHaveAttribute("href", "https://exemplo.test/curso");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByRole("link", { name: "x" })).toBeNull();
  });

  it("HTML no texto aparece como texto, nunca vira elemento", () => {
    const { container } = render(
      <TextoFormatado texto={"<img src=x onerror=alert(1)>"} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<img");
  });

  it("vazio mostra o texto de ausência", () => {
    render(<TextoFormatado texto={null} vazio="Sem descrição." />);
    expect(screen.getByText("Sem descrição.")).toBeInTheDocument();
  });
});

function Editor() {
  const [v, setV] = useState("texto");
  return (
    <>
      <EditorDeTexto rotulo="Descrição" valor={v} onMudar={setV} />
      <output data-testid="valor">{v}</output>
    </>
  );
}

describe("EditorDeTexto", () => {
  it("os botões aplicam a marcação ao trecho escolhido", () => {
    render(<Editor />);
    const campo = screen.getByRole("textbox", { name: "Descrição" });
    (campo as HTMLTextAreaElement).setSelectionRange(0, 5);
    fireEvent.click(screen.getByRole("button", { name: "Negrito" }));
    expect(screen.getByTestId("valor").textContent).toBe("**texto**");
  });

  it("lista com marcador no começo da linha", () => {
    render(<Editor />);
    const campo = screen.getByRole("textbox", { name: "Descrição" });
    (campo as HTMLTextAreaElement).setSelectionRange(2, 2);
    fireEvent.click(
      screen.getByRole("button", { name: "Lista com marcadores" }),
    );
    expect(screen.getByTestId("valor").textContent).toBe("- texto");
  });

  it("itálico e lista numerada", () => {
    render(<Editor />);
    const campo = screen.getByRole("textbox", { name: "Descrição" });
    (campo as HTMLTextAreaElement).setSelectionRange(0, 5);
    fireEvent.click(screen.getByRole("button", { name: "Itálico" }));
    expect(screen.getByTestId("valor").textContent).toBe("_texto_");
    (campo as HTMLTextAreaElement).setSelectionRange(0, 0);
    fireEvent.click(screen.getByRole("button", { name: "Lista numerada" }));
    expect(screen.getByTestId("valor").textContent).toBe("1. _texto_");
  });
});
