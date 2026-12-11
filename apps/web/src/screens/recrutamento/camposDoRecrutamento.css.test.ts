/**
 * T232 — o estilo de campo de texto do Recrutamento não pode pegar caixas de
 * seleção: com ele a caixa crescia (altura de botão, respiro) e o `background`
 * apagava o visto, e marcar um benefício parecia não funcionar.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "Recrutamento.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

describe("T232 — campos do Recrutamento", () => {
  it("o estilo de campo não alcança checkbox nem radio", () => {
    const regra = /\.recrut__campo input([^\n]*)\r?\n/.exec(css);
    expect(regra).not.toBeNull();
    expect(regra![1]).toMatch(
      /:where\(:not\(\[type="checkbox"\], \[type="radio"\]\)\)/,
    );
  });
});

describe("T249 — campos e página do Recrutamento como na referência", () => {
  const bloco = (seletor: string) => {
    const i = css.indexOf(`${seletor} {`);
    expect(i).toBeGreaterThanOrEqual(0);
    return css.slice(i, css.indexOf("}", i));
  };

  it("campo de texto e busca usam cantos de campo e o recuo de 14px", () => {
    for (const seletor of [".recrut__campo-texto", ".recrut__busca input"]) {
      expect(bloco(seletor)).toContain("border-radius: var(--radius-sm)");
      expect(bloco(seletor)).toContain("var(--campo-recuo)");
    }
  });

  it("a coluna da página não cresce com o quadro do funil", () => {
    expect(bloco(".recrut")).toContain("grid-template-columns: minmax(0, 1fr)");
  });

  it("o contador fica dentro do campo, à direita", () => {
    expect(bloco(".recrut__contador--no-campo")).toContain(
      "position: absolute",
    );
  });
});
