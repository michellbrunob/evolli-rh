/**
 * T227 — o histórico de versões versionado no repositório: a primeira
 * entrada é a versão do bundle, em ordem da mais nova para a mais antiga,
 * com datas válidas e sem nada de IA.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NOVIDADES } from "./novidades";
import { RELEASE_DO_BUNDLE } from "./release";

function partes(versao: string): number[] {
  return versao.split(".").map(Number);
}

function maisNova(a: string, b: string): boolean {
  const [pa, pb] = [partes(a), partes(b)];
  for (let i = 0; i < 3; i += 1) {
    if (pa[i]! !== pb[i]!) return pa[i]! > pb[i]!;
  }
  return false;
}

describe("NOVIDADES", () => {
  it("a primeira entrada é a versão do package.json (a do bundle)", () => {
    const pacote = JSON.parse(
      readFileSync("package.json", "utf8"),
    ) as { version: string };
    expect(RELEASE_DO_BUNDLE.versao).toBe(pacote.version);
    expect(NOVIDADES[0]!.versao).toBe(pacote.version);
  });

  it("a primeira versão operacional é a v1.0.0", () => {
    expect(NOVIDADES.at(-1)!.versao).toBe("1.0.0");
  });

  it("da mais nova para a mais antiga, sem repetir versão", () => {
    for (let i = 1; i < NOVIDADES.length; i += 1) {
      expect(maisNova(NOVIDADES[i - 1]!.versao, NOVIDADES[i]!.versao)).toBe(
        true,
      );
    }
  });

  it("toda entrada tem SemVer, data AAAA-MM-DD, resumo e impactos", () => {
    for (const novidade of NOVIDADES) {
      expect(novidade.versao).toMatch(/^\d+\.\d+\.\d+$/);
      expect(novidade.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(novidade.resumo.trim()).not.toBe("");
      expect(novidade.impactos.length).toBeGreaterThan(0);
    }
  });

  it("nenhuma menção a IA no conteúdo", () => {
    const texto = JSON.stringify(NOVIDADES);
    expect(texto).not.toMatch(/\bIA\b|intelig[êe]ncia artificial|\bAI\b/i);
  });
});
