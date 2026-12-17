/**
 * T258 — sombra das colunas fixas da planilha: diz, no próprio elemento, se
 * há coluna escondida de cada lado. Vai em atributo, sem estado do React: a
 * rolagem não redesenha a grade.
 */
import { useEffect } from "react";

/** A folga absorve a fração de pixel do fim da rolagem. */
const FOLGA = 2;

export function marcarRolagem(grade: HTMLElement): void {
  const { scrollLeft, clientWidth, scrollWidth } = grade;
  grade.toggleAttribute("data-mais-a-esquerda", scrollLeft > FOLGA);
  grade.toggleAttribute(
    "data-mais-a-direita",
    scrollLeft + clientWidth < scrollWidth - FOLGA,
  );
}

export function useSombraDaRolagem(grade: HTMLElement | null): void {
  useEffect(() => {
    if (!grade) return undefined;
    const medir = () => marcarRolagem(grade);
    medir();
    grade.addEventListener("scroll", medir, { passive: true });
    // A tabela também muda de largura: colunas escolhidas, valores maiores.
    const observador =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    observador?.observe(grade);
    if (grade.firstElementChild) observador?.observe(grade.firstElementChild);
    return () => {
      grade.removeEventListener("scroll", medir);
      observador?.disconnect();
    };
  }, [grade]);
}
