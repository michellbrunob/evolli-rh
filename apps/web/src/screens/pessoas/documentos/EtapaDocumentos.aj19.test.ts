/**
 * T247 (AJ-19) — a lista de documentos (etapa 4 e edição) no desenho das
 * outras etapas: seções abertas (sem cartão nem faixa cinza), linhas com a
 * divisória, nome em 260 px, a situação na coluna dos campos (40 px depois)
 * e o botão encostado à direita.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  "src/screens/pessoas/documentos/documentos.css",
  "utf8",
).replace(/\r\n/g, "\n");
const bloco = css.slice(css.indexOf("T247 (AJ-19)"));

describe("T247 (AJ-19) — documentos em linhas, como as outras etapas", () => {
  it("o bloco vem por último e vale com a lista larga", () => {
    expect(css.indexOf("T247 (AJ-19)")).toBeGreaterThan(0);
    expect(bloco).toMatch(/@container documentos \(min-width: 44\.8125rem\)/);
  });

  it("40 px do cabeçalho da etapa ao título (consulta do cadastro, não a do próprio contêiner)", () => {
    expect(bloco).toMatch(
      /@container \(min-width: 52rem\) \{\s*\.documentos \{[^}]*gap: 0;[^}]*max-width: none;[^}]*padding-top: 2\.5rem;/,
    );
    const daLista = bloco.slice(bloco.indexOf("@container documentos"));
    expect(daLista).not.toMatch(/^\s*\.documentos \{/m);
  });

  it("grupos sem cartão e sem faixa cinza; sem o cabeçalho 'Exigência'", () => {
    expect(bloco).toMatch(
      /\.documentos__grupo \{[^}]*border: 0;[^}]*border-radius: 0;/,
    );
    expect(bloco).toMatch(
      /\.documentos__grupo-cabecalho \{[^}]*padding: 0 0 0\.5rem;[^}]*background: none;[^}]*border-bottom: 0;/,
    );
    expect(bloco).toMatch(/\.documentos__grupo-colunas \{[^}]*display: none;/);
  });

  it("linha: 260 px de nome, situação 40 px depois, botão à direita", () => {
    expect(bloco).toMatch(
      /\.documentos__linha \{[^}]*grid-template-columns:\s+16\.25rem minmax\(0, max-content\)\s+minmax\(0, 1fr\) max-content;[^}]*padding: 1\.25rem 0;/,
    );
    expect(bloco).toMatch(
      /\.documentos__linha > \.documentos__estado-celula \{[^}]*padding-left: 2\.5rem;/,
    );
    expect(bloco).toMatch(
      /\.documentos__linha > \.documentos__acoes,\n\s*\.documentos__linha:not\(:has\(\.documentos__arquivo\)\) > \.documentos__acoes \{[^}]*grid-column: 4;[^}]*justify-self: end;/,
    );
    expect(bloco).toMatch(
      /\.documentos__grupo \.documentos__linha:last-child \{[^}]*border-bottom: 1px solid var\(--hairline\);/,
    );
  });
});
