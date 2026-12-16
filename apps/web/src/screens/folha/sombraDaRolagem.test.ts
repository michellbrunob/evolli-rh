import { describe, expect, it } from "vitest";
import { marcarRolagem } from "./sombraDaRolagem";

describe("T258 — sombra das colunas fixas", () => {
  const lados = (
    scrollLeft: number,
    clientWidth: number,
    scrollWidth = 1000,
  ) => {
    const grade = document.createElement("div");
    Object.defineProperties(grade, {
      scrollLeft: { value: scrollLeft },
      clientWidth: { value: clientWidth },
      scrollWidth: { value: scrollWidth },
    });
    marcarRolagem(grade);
    return [
      grade.hasAttribute("data-mais-a-esquerda"),
      grade.hasAttribute("data-mais-a-direita"),
    ];
  };

  it("só do lado em que há coluna escondida", () => {
    expect(lados(0, 600)).toEqual([false, true]);
    expect(lados(200, 600)).toEqual([true, true]);
    expect(lados(399.5, 600)).toEqual([true, false]);
    expect(lados(0, 1000)).toEqual([false, false]);
  });
});
