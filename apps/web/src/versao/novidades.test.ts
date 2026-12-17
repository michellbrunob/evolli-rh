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
    const pacote = JSON.parse(readFileSync("package.json", "utf8")) as {
      version: string;
    };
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

  it("T262 — a v1.2.0 traz a Folha, sem chamá-la de oficial", () => {
    const v = NOVIDADES[0]!;
    expect(v.versao).toBe("1.2.0");
    expect(v.data).toBe("2026-12-17");
    const texto = [v.resumo, ...v.impactos].join(" ");
    for (const parte of [
      "Folha de Pagamento",
      "o da contabilidade",
      "Holerites",
      "tabela prevista",
      "Aviso de versão nova",
    ]) {
      expect(texto, parte).toContain(parte);
    }
    expect(texto).not.toMatch(/T\d{3}|folha oficial|ciclo de avalia/i);
  });

  it("T247 — a v1.1.0 traz os ajustes do RH e os módulos que faltavam", () => {
    const v = NOVIDADES.find((n) => n.versao === "1.1.0")!;
    expect(v.data).toBe("2026-12-15");
    const texto = [v.resumo, ...v.impactos].join(" ");
    for (const modulo of [
      "Recrutamento",
      "Organograma",
      "Calendário",
      "Estrutura organizacional",
      "Suporte",
      "Roadmap",
      "Permissões de acesso",
      "modelos de e-mail",
      "convites pendentes",
      "senha",
      "animação",
    ]) {
      expect(texto, modulo).toContain(modulo);
    }
    // Ajustes do RH em linguagem de quem usa (sem códigos AJ-xx).
    for (const ajuste of [
      "Em admissão",
      "auxílios não tributáveis",
      "quitação eleitoral",
      "Dashboard",
      "Reserva Fiscal",
      "aviso",
    ]) {
      expect(texto, ajuste).toContain(ajuste);
    }
    expect(texto).not.toMatch(/AJ-\d|T\d{3}/);
    // Fora da main: não entram na lista.
    expect(texto).not.toMatch(/folha de pagamento|ciclo de avalia/i);
  });

  it("nenhuma menção a IA no conteúdo", () => {
    const texto = JSON.stringify(NOVIDADES);
    expect(texto).not.toMatch(/\bIA\b|intelig[êe]ncia artificial|\bAI\b/i);
  });
});
