/**
 * T247 (AJ-22) — o CSS dos blocos novos do Dashboard: toda classe usada em
 * `IndicadoresDoAno.tsx` tem regra, e as barras e colunas não dependem só
 * da cor (o número fica escrito ao lado).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emAnos, linhasDaDistribuicao } from "./IndicadoresDoAno";

const css = readFileSync(
  "src/screens/dashboard/DashboardScreen.css",
  "utf8",
).replace(/\r\n/g, "\n");
const tsx =
  readFileSync("src/screens/dashboard/IndicadoresDoAno.tsx", "utf8") +
  readFileSync("src/screens/dashboard/BlocosDasAbas.tsx", "utf8");

describe("T247 (AJ-22) — CSS dos indicadores do ano", () => {
  it("toda classe dashboard__ dos blocos novos tem regra no CSS", () => {
    const classes = new Set(
      [...tsx.matchAll(/dashboard__[a-z0-9-]+/g)]
        .map((m) => m[0])
        .filter((c) => !c.endsWith("-")),
    );
    const faltam = [...classes].filter(
      (c) => !new RegExp(`\\.${c}(?![a-z0-9-])`).test(css),
    );
    expect(faltam).toEqual([]);
  });

  it("barra horizontal: rótulo, trilho e número em três colunas", () => {
    expect(css).toMatch(
      /\.dashboard__barra-h \{[^}]*grid-template-columns: minmax\(0, 9rem\) minmax\(0, 1fr\) max-content;/,
    );
  });

  it("botões de dimensão quadrados, com o estado em aria-pressed", () => {
    expect(css).toMatch(
      /\.dashboard__dimensao \{[^}]*border-radius: var\(--radius-botao\);/,
    );
    expect(css).toMatch(/\.dashboard__dimensao\[aria-pressed="true"\] \{/);
  });

  it("bloco largo ocupa a linha inteira da grade", () => {
    expect(css).toMatch(
      /\.dashboard__bloco--largo \{[^}]*grid-column: 1 \/ -1;/,
    );
  });
});

describe("T247 (AJ-22) — formatação dos indicadores", () => {
  it("tempo menor que 1 ano vai em meses; a partir de 1 ano, em anos", () => {
    expect(emAnos(0.9)).toBe("11 meses");
    expect(emAnos(1 / 12)).toBe("1 mês");
    expect(emAnos(1)).toBe("1 ano");
    expect(emAnos(2.34)).toBe("2,3 anos");
  });

  it("o grupo junto se chama 'Grupos com menos de 3', sem a contagem no nome", () => {
    const linhas = linhasDaDistribuicao({
      total: 4,
      itens: [],
      agrupados: {
        id: "",
        rotulo: "Grupos pequenos",
        pessoas: 4,
        percentual: 100,
        grupos: 2,
      },
      semDado: null,
    });
    expect(linhas[0]!.rotulo).toBe("Grupos com menos de 3");
  });
});

describe("T247 (AJ-22) — abas na grade da referência", () => {
  it("grade 2/1 na tela larga (custo mês a mês ao lado de para onde vai)", () => {
    expect(css).toMatch(
      /\.dashboard__grade--2-1 \{[^}]*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 1fr\);/,
    );
  });

  it("funil: rótulo, número, trilho e taxa em quatro colunas", () => {
    expect(css).toMatch(
      /\.dashboard__funil-etapa \{[^}]*grid-template-columns: minmax\(0, 7rem\) 3rem minmax\(0, 1fr\) minmax\(0, 11rem\);/,
    );
  });

  it("resumo de cada aba com o mesmo card do Resumo do time", () => {
    const b = readFileSync("src/screens/dashboard/BlocosDasAbas.tsx", "utf8");
    expect(b).toMatch(/className="dashboard__resumo"/);
    expect(b).toMatch(/className="dashboard__chip-titulo"/);
  });
});

describe("T247 (AJ-22) — conferência na homologação", () => {
  it("ponto de pessoa sem dado tem preenchimento visível", () => {
    expect(css).toMatch(
      /\.dashboard__amostra--sem \{[^}]*background: var\(--hairline\);/,
    );
  });
});

describe("T247 (AJ-22) — área vazia como na referência", () => {
  it("quadro vazio alto, com respiro curto entre título, texto e ação", () => {
    expect(css).toMatch(
      /\.dashboard__vazio-quadro \{[^}]*gap: var\(--space-xs\);[^}]*min-height: 15rem;/,
    );
  });

  it("texto do vazio menor e em coluna estreita", () => {
    expect(css).toMatch(
      /\.dashboard__vazio-texto \{[^}]*max-width: 22\.5rem;[^}]*font-size: var\(--text-caption\);/,
    );
  });

  it("ação do vazio é botão quadrado com contorno", () => {
    expect(css).toMatch(
      /\.dashboard__vazio-acao \{[^}]*border: 1px solid var\(--hairline\);[^}]*border-radius: var\(--radius-botao\);/,
    );
  });
});

describe("T247 (AJ-26) — visual dos cards do Dashboard", () => {
  const bloco = css.slice(css.indexOf("/* ---- T247 (AJ-26)"));
  const regra = (seletor: string) => {
    const i = bloco.indexOf(`${seletor} {`);
    expect(i, seletor).toBeGreaterThanOrEqual(0);
    return bloco.slice(i, bloco.indexOf("}", i));
  };

  it("degradê e brilhos derivados do tema, sem cor literal", () => {
    expect(bloco.length).toBeGreaterThan(100);
    expect(bloco).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    for (const card of [".dashboard__resumo", ".dashboard__bloco"]) {
      expect(regra(card)).toMatch(
        /linear-gradient\([\s\S]*var\(--color-action\)/,
      );
      expect(regra(card)).toMatch(/isolation: isolate;/);
      expect(regra(card)).not.toMatch(/overflow: hidden/);
    }
    expect(regra(".dashboard__resumo::before")).toMatch(/radial-gradient/);
    expect(regra(".dashboard__bloco::before")).toMatch(/radial-gradient/);
    // Os brilhos ficam atrás e não capturam o clique.
    expect(bloco).toMatch(
      /\.dashboard__resumo::before,\n\.dashboard__resumo::after \{[^}]*z-index: -1;[^}]*pointer-events: none;/,
    );
    expect(regra(".dashboard__bloco::before")).toMatch(
      /z-index: -1;[^}]*pointer-events: none;/,
    );
    // "Como calculamos" aberto fica acima dos cards vizinhos.
    expect(bloco).toMatch(
      /\.dashboard__bloco:has\(\.dashboard__info-painel:not\(\[hidden\]\)\) \{\s*z-index: 2;/,
    );
  });

  it("indicadores translúcidos, com fundo sólido quando o vidro não existe", () => {
    expect(
      regra(
        ".dashboard__resumo .dashboard__indicador,\n.dashboard__bloco .dashboard__indicador",
      ),
    ).toMatch(
      /background: color-mix\(in srgb, var\(--surface-canvas\) \d+%, transparent\);/,
    );
    expect(bloco).toMatch(
      /@supports not \(\s*\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\s*\) \{\s*\.dashboard__resumo \.dashboard__indicador,\s*\.dashboard__bloco \.dashboard__indicador \{\s*background: var\(--surface-canvas\);/,
    );
    expect(bloco).toMatch(
      /@media \(prefers-reduced-transparency: reduce\) \{\s*\.dashboard__resumo \.dashboard__indicador,\s*\.dashboard__bloco \.dashboard__indicador \{[^}]*background: var\(--surface-canvas\);/,
    );
    // Alto Contraste: sem vidro nem brilho, borda forte.
    expect(bloco).toMatch(
      /:root\[data-theme="alto_contraste"\] \.dashboard__bloco \{[^}]*background: var\(--surface-canvas\);[^}]*border-color: var\(--hairline\);/,
    );
    expect(bloco).toMatch(
      /:root\[data-theme="alto_contraste"\] \.dashboard__bloco::before \{\s*display: none;/,
    );
  });

  it("entrada suave só sem movimento reduzido; impressão sem efeito", () => {
    const fora = bloco.replace(
      /@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/g,
      "",
    );
    expect(fora).not.toMatch(/animation:[^;]*dashboard-resumo/);
    expect(bloco).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{\s*\.dashboard__resumo,\s*\.dashboard__bloco \{\s*animation: dashboard-resumo-entrar[^;]*backwards;/,
    );
    expect(bloco).toMatch(/@keyframes dashboard-resumo-entrar \{/);
    expect(bloco).toMatch(
      /@media print \{\s*\.dashboard__resumo,\s*\.dashboard__bloco,\s*\.dashboard__indicador \{\s*background: var\(--papel-impressao\);\s*box-shadow: none;/,
    );
  });
});

describe("T247 (AJ-28) — Visão geral: quadro, distribuição e tempo de casa", () => {
  const inicio = css.indexOf("/* ---- T247 (AJ-28)");
  const bloco = css.slice(inicio, css.indexOf("/* ---- T247 (AJ-26)"));

  it("o bloco existe, vem antes do AJ-26 e não usa cor literal", () => {
    expect(inicio).toBeGreaterThan(0);
    expect(bloco.length).toBeGreaterThan(100);
    expect(bloco).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  it("botão 'i' discreto: 18 px, letra menor e cor suave, com a área de toque mantida", () => {
    expect(bloco).toMatch(
      /\.dashboard__info-botao \{[^}]*width: 1\.125rem;[^}]*height: 1\.125rem;[^}]*color: var\(--color-ink-subtle\);[^}]*font-size: 0\.6875rem;/,
    );
    // A área de toque continua maior que o desenho.
    expect(css).toMatch(/\.dashboard__info-botao::after \{[^}]*inset: -10px;/);
  });

  it("linha das pessoas ativas na cor do tema e mini barras com listras", () => {
    expect(bloco).toMatch(
      /\.dashboard__linha-ativos-traco \{[^}]*stroke: var\(--evolli-azul\);/,
    );
    expect(bloco).toMatch(
      /\.dashboard__barras--divergente \.dashboard__barra-mes \{[^}]*repeating-linear-gradient/,
    );
    expect(bloco).toMatch(
      /\.dashboard__barras--divergente \{[^}]*align-items: stretch;/,
    );
  });
});

describe("T247 (AJ-29) — o estilo novo nas outras abas", () => {
  const inicio = css.indexOf("/* ---- T247 (AJ-29)");
  const bloco = css.slice(inicio, css.indexOf("/* ---- T247 (AJ-26)"));

  it("o bloco existe, vem antes do AJ-26 e não usa cor literal", () => {
    expect(inicio).toBeGreaterThan(css.indexOf("/* ---- T247 (AJ-28)"));
    expect(bloco).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  it("barras e colunas com listras; a maior coluna sólida na cor do tema", () => {
    expect(bloco).toMatch(
      /\.dashboard__barra-h-valor \{[^}]*repeating-linear-gradient/,
    );
    expect(bloco).toMatch(
      /\.dashboard__coluna-v--maior \.dashboard__coluna-v-barra \{[^}]*background-color: var\(--evolli-azul\);/,
    );
    expect(bloco).toMatch(/\.dashboard__barra-h-referencia \{[^}]*dashed/);
  });

  it("no celular, as duas colunas viram uma", () => {
    expect(bloco).toMatch(
      /@media \(max-width: 48rem\) \{[\s\S]*\.dashboard__duas-colunas--2-1 \{[^}]*grid-template-columns: minmax\(0, 1fr\);/,
    );
  });
});

describe("T264 — tamanhos do card Quem é o time iguais aos dos outros cards", () => {
  const regra = (seletor: string) => {
    const i = css.indexOf(`\n${seletor} {`);
    expect(i).toBeGreaterThan(-1);
    return css.slice(i, css.indexOf("}", i));
  };

  it("os pontos nunca passam de 13 px (0,8125rem), com pouca ou muita gente", () => {
    const tamanhos = [...css.matchAll(/--ponto:\s*([\d.]+)rem/g)].map((m) =>
      Number(m[1]),
    );
    expect(tamanhos.length).toBeGreaterThan(0);
    expect(Math.max(...tamanhos)).toBeLessThanOrEqual(0.8125);
  });

  it("percentual da legenda em 15 px; unidade, nome e pessoas no tamanho de apoio", () => {
    expect(regra(".dashboard__retrato-percentual")).toContain(
      "font-size: 0.9375rem",
    );
    expect(regra(".dashboard__unidade")).toContain(
      "font-size: var(--text-caption)",
    );
  });

  it("os pontos ficam no alto do card, junto do título", () => {
    expect(regra(".dashboard__pontos-quadro")).toContain("align-items: start");
  });

  it("rodapé em 13 px, como o texto de apoio, com a seta discreta", () => {
    // Link e botão com a mesma altura: rodapés vizinhos na mesma linha.
    expect(
      regra(".dashboard__base-calculo > .dashboard__ver-quem-falta"),
    ).toContain("min-height: 1.5rem");
    expect(regra(".dashboard__base-calculo")).toContain(
      "font-size: var(--text-caption)",
    );
    expect(
      regra('.dashboard__ver-quem-falta > [aria-hidden="true"]'),
    ).toContain("color: var(--color-ink-subtle)");
  });
});
