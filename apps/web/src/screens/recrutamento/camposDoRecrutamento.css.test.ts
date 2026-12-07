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
