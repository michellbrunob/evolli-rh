/**
 * T247 (AJ-26) — o card "Primeiros passos" do Portal com a mesma linguagem
 * dos cards do Dashboard (degradê do tema, brilho, vidro leve) e a
 * ilustração animada (avião, carta, linhas e iniciais), só sem movimento
 * reduzido.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/screens/portal-rh/PortalRh.css", "utf8").replace(
  /\r\n/g,
  "\n",
);
const bloco = css.slice(css.indexOf("/* ---- T247 (AJ-26)"));
const regra = (seletor: string) => {
  const i = bloco.indexOf(`${seletor} {`);
  expect(i, seletor).toBeGreaterThanOrEqual(0);
  return bloco.slice(i, bloco.indexOf("}", i));
};
const movimento = () => {
  const i = bloco.indexOf("@media (prefers-reduced-motion: no-preference) {");
  expect(i).toBeGreaterThanOrEqual(0);
  return bloco.slice(i, bloco.indexOf("\n}\n", i));
};

describe("T247 (AJ-26) — Primeiros passos do Portal", () => {
  it("degradê e brilho do tema, sem cor literal nem corte", () => {
    expect(bloco.length).toBeGreaterThan(100);
    expect(bloco).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    const card = regra(".portal-rh-passos");
    expect(card).toMatch(/linear-gradient\([\s\S]*var\(--color-action\)/);
    expect(card).toMatch(/isolation: isolate;/);
    expect(card).not.toMatch(/overflow: hidden/);
    expect(regra(".portal-rh-passos::before")).toMatch(
      /z-index: -1;[^}]*pointer-events: none;[\s\S]*radial-gradient/,
    );
  });

  it("os números em vidro leve, sólidos sem suporte ou com transparência reduzida", () => {
    expect(regra(".portal-rh-passos__numeros")).toMatch(
      /background: color-mix\(in srgb, var\(--surface-canvas\) \d+%, transparent\);[^}]*backdrop-filter: blur/,
    );
    expect(bloco).toMatch(
      /@media \(prefers-reduced-transparency: reduce\) \{\s*\.portal-rh-passos__numeros \{[^}]*background: var\(--surface-canvas\);/,
    );
    expect(bloco).toMatch(
      /:root\[data-theme="alto_contraste"\] \.portal-rh-passos::before \{\s*display: none;/,
    );
  });

  it("avião, carta, linhas e iniciais animados só sem movimento reduzido", () => {
    const fora = bloco.replace(
      /@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/g,
      "",
    );
    expect(fora).not.toMatch(/animation:/);
    const m = movimento();
    for (const alvo of [
      ".portal-rh-arte__aviao",
      ".portal-rh-arte__linha",
      ".portal-rh-arte__envelope-grupo",
      ".portal-rh-arte__rosto",
      ".portal-rh-arte__contador",
    ]) {
      expect(m, alvo).toMatch(new RegExp(`\\${alvo}[^{]*\\{[^}]*animation:`));
    }
    // Os grupos do SVG já têm `transform` no atributo: a animação usa as
    // propriedades `translate`/`rotate`, que somam em vez de substituir.
    const quadros = bloco.slice(bloco.indexOf("@keyframes"));
    expect(quadros).not.toMatch(/transform:/);
    expect(quadros).toMatch(/translate:/);
  });
});
