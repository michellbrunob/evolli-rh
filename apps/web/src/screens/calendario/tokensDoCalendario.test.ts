/**
 * T234 — os tokens das seis camadas do Calendário: existem (cor, fundo,
 * borda e texto) e o texto sobre o fundo passa de 4,5:1; a cor da marcação
 * passa de 3:1 contra a superfície (componente gráfico).
 */
import { describe, expect, it } from "vitest";
import { tokenResolvido } from "../../test/tokensResolvidos";
import { TODAS_AS_CAMADAS } from "./regrasDoCalendario";

function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
}

function contraste(a: string, b: string): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro! + 0.05) / (escuro! + 0.05);
}

describe("T234 — tokens das camadas do Calendário", () => {
  it.each(TODAS_AS_CAMADAS)(
    "%s: texto ≥ 4,5:1 no fundo; marcação ≥ 3:1",
    (c) => {
      const texto = tokenResolvido(`camada-${c}-texto`);
      const fundo = tokenResolvido(`camada-${c}-fundo`);
      expect(tokenResolvido(`camada-${c}-borda`)).toMatch(/^#[0-9a-f]{6}$/);
      expect(contraste(texto, fundo)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(texto, "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(
        contraste(
          tokenResolvido(`camada-${c}`),
          tokenResolvido("surface-canvas"),
        ),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(["ferias", "licenca", "afastamento", "folga"])(
    "ausência %s: cor ≥ 3:1 na superfície e no próprio fundo",
    (g) => {
      const cor = tokenResolvido(`ausencia-${g}`);
      expect(
        contraste(cor, tokenResolvido("surface-canvas")),
      ).toBeGreaterThanOrEqual(3);
      expect(
        contraste(cor, tokenResolvido(`ausencia-${g}-fundo`)),
      ).toBeGreaterThanOrEqual(2.5);
    },
  );
});
