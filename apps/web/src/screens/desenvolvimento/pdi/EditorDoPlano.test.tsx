/**
 * T218 — etapa 2: categorias que abrem e fecham, ponto novo com entregáveis
 * e pesos (divisão, edição à mão, dividir igualmente), validação, categoria
 * própria, ordem e remoção.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { categoria, ponto } from "./dadosDeTesteDoPdi";
import { EditorDoPlano } from "./EditorDoPlano";
import {
  planoDoDetalhe,
  planoInicial,
  type CategoriaLocal,
} from "./planoLocal";

let ultimo: CategoriaLocal[] = [];

function Montado({ inicial }: { readonly inicial: CategoriaLocal[] }) {
  const [plano, setPlano] = useState(inicial);
  ultimo = plano;
  return <EditorDoPlano plano={plano} onMudar={setPlano} />;
}

describe("EditorDoPlano (T218)", () => {
  it("as 7 categorias aparecem com o resumo", () => {
    render(<Montado inicial={planoInicial()} />);
    expect(screen.getAllByText("Nenhum ponto ainda")).toHaveLength(7);
    expect(
      screen.getByRole("region", { name: "Liderança" }),
    ).toBeInTheDocument();
  });

  it("sem pontos, a 1ª categoria abre com a dica do que cabe nela", () => {
    render(<Montado inicial={planoInicial()} />);
    const primeira = screen.getByRole("region", {
      name: "Habilidades técnicas",
    });
    expect(
      within(primeira).getAllByRole("button", {
        name: /Habilidades técnicas/,
      })[0],
    ).toHaveAttribute("aria-expanded", "true");
    expect(within(primeira).getByText(/Cursos, certificações/)).toBeVisible();
    const outra = screen.getByRole("region", { name: "Liderança" });
    expect(
      within(outra).getByRole("button", { name: /Liderança/ }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("adicionar entregável leva o foco ao campo novo", () => {
    render(<Montado inicial={planoInicial()} />);
    const cat = screen.getByRole("region", { name: "Resultados" });
    fireEvent.click(within(cat).getByRole("button", { name: /Resultados/ }));
    fireEvent.click(
      within(cat).getByRole("button", {
        name: "Adicionar ponto em Resultados",
      }),
    );
    fireEvent.click(
      within(cat).getByRole("button", { name: "Adicionar entregável" }),
    );
    expect(within(cat).getByLabelText("Entregável 2")).toHaveFocus();
    fireEvent.click(
      within(cat).getByRole("button", { name: "Adicionar entregável" }),
    );
    expect(within(cat).getByLabelText("Entregável 3")).toHaveFocus();
  });

  it("ponto novo: título, prazo e pesos divididos igualmente", () => {
    render(<Montado inicial={planoInicial()} />);
    const cat = screen.getByRole("region", { name: "Resultados" });
    fireEvent.click(within(cat).getByRole("button", { name: /Resultados/ }));
    fireEvent.click(
      within(cat).getByRole("button", {
        name: "Adicionar ponto em Resultados",
      }),
    );
    fireEvent.change(within(cat).getByLabelText("Título"), {
      target: { value: "Metas do trimestre" },
    });
    expect(within(cat).getByText("18/80")).toBeInTheDocument();
    fireEvent.change(within(cat).getByLabelText("Prazo"), {
      target: { value: "2027-01-31" },
    });
    fireEvent.change(within(cat).getByLabelText("Entregável 1"), {
      target: { value: "Relatório" },
    });
    fireEvent.click(
      within(cat).getByRole("button", { name: "Adicionar entregável" }),
    );
    fireEvent.click(
      within(cat).getByRole("button", { name: "Adicionar entregável" }),
    );
    expect(
      [1, 2, 3].map(
        (i) =>
          (
            within(cat).getByLabelText(
              `Peso do entregável ${i}, em %`,
            ) as HTMLInputElement
          ).value,
      ),
    ).toEqual(["34", "33", "33"]);
    expect(within(cat).getByText("Divididos igualmente")).toBeInTheDocument();
    expect(within(cat).getByText("Total 100%")).toBeInTheDocument();
  });

  it("peso à mão: os demais recebem o resto e dá para dividir de novo", () => {
    render(<Montado inicial={planoInicial()} />);
    const cat = screen.getByRole("region", { name: "Resultados" });
    fireEvent.click(within(cat).getByRole("button", { name: /Resultados/ }));
    fireEvent.click(
      within(cat).getByRole("button", {
        name: "Adicionar ponto em Resultados",
      }),
    );
    fireEvent.click(
      within(cat).getByRole("button", { name: "Adicionar entregável" }),
    );
    fireEvent.change(within(cat).getByLabelText("Peso do entregável 1, em %"), {
      target: { value: "70" },
    });
    expect(
      (
        within(cat).getByLabelText(
          "Peso do entregável 2, em %",
        ) as HTMLInputElement
      ).value,
    ).toBe("30");
    expect(within(cat).getByText("editado à mão")).toBeInTheDocument();
    fireEvent.click(
      within(cat).getByRole("button", { name: "Dividir igualmente" }),
    );
    expect(
      (
        within(cat).getByLabelText(
          "Peso do entregável 1, em %",
        ) as HTMLInputElement
      ).value,
    ).toBe("50");
    expect(within(cat).queryByText("editado à mão")).toBeNull();
  });

  it("apagar o peso para digitar outro não briga com o campo", () => {
    render(<Montado inicial={planoInicial()} />);
    const cat = screen.getByRole("region", { name: "Resultados" });
    fireEvent.click(within(cat).getByRole("button", { name: /Resultados/ }));
    fireEvent.click(
      within(cat).getByRole("button", {
        name: "Adicionar ponto em Resultados",
      }),
    );
    fireEvent.click(
      within(cat).getByRole("button", { name: "Adicionar entregável" }),
    );
    const peso1 = within(cat).getByLabelText("Peso do entregável 1, em %");
    const peso2 = within(cat).getByLabelText("Peso do entregável 2, em %");
    fireEvent.change(peso1, { target: { value: "" } });
    expect(peso1).toHaveValue("");
    expect(peso2).toHaveValue("50");
    fireEvent.change(peso1, { target: { value: "7" } });
    expect(peso2).toHaveValue("93");
    fireEvent.change(peso1, { target: { value: "70" } });
    expect(peso1).toHaveValue("70");
    expect(peso2).toHaveValue("30");
    fireEvent.change(peso1, { target: { value: "7a" } });
    expect(peso1).toHaveValue("7");
    fireEvent.blur(peso1);
    expect(peso1).toHaveValue("7");
  });

  it("salvar sem os campos diz quantos itens revisar e não salva", () => {
    render(<Montado inicial={planoInicial()} />);
    const cat = screen.getByRole("region", { name: "Resultados" });
    fireEvent.click(within(cat).getByRole("button", { name: /Resultados/ }));
    fireEvent.click(
      within(cat).getByRole("button", {
        name: "Adicionar ponto em Resultados",
      }),
    );
    fireEvent.click(within(cat).getByRole("button", { name: "Salvar ponto" }));
    expect(within(cat).getByRole("alert")).toHaveTextContent(
      "Revise 3 itens para salvar o ponto.",
    );
    expect(within(cat).getByText("Dê um título ao ponto.")).toBeInTheDocument();
    expect(within(cat).getByText("Informe o prazo.")).toBeInTheDocument();
    expect(ultimo.find((c) => c.nome === "Resultados")!.pontos).toHaveLength(0);
  });

  it("salvar um ponto válido entra na categoria com o número global", () => {
    render(
      <Montado
        inicial={planoDoDetalhe([categoria({ chave: "habilidades_tecnicas" })])}
      />,
    );
    const cat = screen.getByRole("region", { name: "Resultados" });
    fireEvent.click(within(cat).getByRole("button", { name: /Resultados/ }));
    fireEvent.click(
      within(cat).getByRole("button", {
        name: "Adicionar ponto em Resultados",
      }),
    );
    fireEvent.change(within(cat).getByLabelText("Título"), {
      target: { value: "Metas" },
    });
    fireEvent.change(within(cat).getByLabelText("Prazo"), {
      target: { value: "2027-01-31" },
    });
    fireEvent.change(within(cat).getByLabelText("Entregável 1"), {
      target: { value: "Relatório" },
    });
    fireEvent.click(within(cat).getByRole("button", { name: "Salvar ponto" }));
    expect(
      within(cat).getByRole("article", { name: "Ponto 2: Metas" }),
    ).toBeInTheDocument();
    expect(within(cat).getByText("Até 31/01/2027")).toBeInTheDocument();
    expect(
      ultimo.find((c) => c.nome === "Resultados")!.pontos[0]!.entregaveis[0],
    ).toMatchObject({
      titulo: "Relatório",
      peso: 100,
    });
  });

  it("editar e excluir um ponto existente", () => {
    render(
      <Montado
        inicial={planoDoDetalhe([categoria({ chave: "habilidades_tecnicas" })])}
      />,
    );
    const cartao = screen.getByRole("article", {
      name: "Ponto 1: Ferramentas do dia a dia",
    });
    fireEvent.click(
      within(cartao).getByRole("button", {
        name: "Editar Ferramentas do dia a dia",
      }),
    );
    const titulo = screen.getByLabelText("Título");
    fireEvent.change(titulo, { target: { value: "Ferramentas" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar ponto" }));
    const novo = screen.getByRole("article", { name: "Ponto 1: Ferramentas" });
    fireEvent.click(
      within(novo).getByRole("button", { name: "Excluir Ferramentas" }),
    );
    expect(ultimo[0]!.pontos).toHaveLength(0);
  });

  it("subir e descer pontos na categoria", () => {
    render(
      <Montado
        inicial={planoDoDetalhe([
          categoria({
            chave: "habilidades_tecnicas",
            pontos: [
              ponto({ id: "a", titulo: "A" }),
              ponto({ id: "b", titulo: "B" }),
            ],
          }),
        ])}
      />,
    );
    expect(screen.getByRole("button", { name: "Subir A" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Descer A" }));
    expect(ultimo[0]!.pontos.map((p) => p.titulo)).toEqual(["B", "A"]);
    expect(
      screen.getByRole("article", { name: "Ponto 1: B" }),
    ).toBeInTheDocument();
  });

  it("categoria própria: valida o nome e entra no fim", () => {
    render(<Montado inicial={planoInicial()} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar categoria própria" }),
    );
    const campo = screen.getByLabelText("Nome da categoria");
    fireEvent.change(campo, { target: { value: "liderança" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(
      screen.getByText("Já existe uma categoria com este nome."),
    ).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "Idiomas" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(ultimo).toHaveLength(8);
    expect(screen.getByRole("region", { name: "Idiomas" })).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Remover a categoria Idiomas" }),
    );
    expect(ultimo).toHaveLength(7);
  });

  it("só leitura: sem botões de edição", () => {
    render(
      <EditorDoPlano
        plano={planoDoDetalhe([categoria({ chave: "habilidades_tecnicas" })])}
        onMudar={() => {}}
        somenteLeitura
      />,
    );
    expect(
      screen.queryByRole("button", { name: /Adicionar ponto/ }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Adicionar categoria própria" }),
    ).toBeNull();
  });
});
