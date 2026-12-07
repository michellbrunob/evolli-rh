/**
 * T232 — na confirmação, o visto fica no centro do círculo e o ícone do aviso
 * tem caixa própria: o respiro antigo de `.recrut-pub__ok` deslocava o visto.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  join(__dirname, "RecrutamentoPublico.css"),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

const regras = (seletor: string) =>
  [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .filter(([, sel]) => sel!.split(",").some((s) => s.trim() === seletor))
    .map(([, , corpo]) => corpo!);

describe("T232 — formas da confirmação", () => {
  it("a última regra do círculo do visto zera o respiro", () => {
    const ultima = regras(".recrut-pub__ok").at(-1);
    expect(ultima).toMatch(/padding:\s*0;/);
    expect(ultima).toMatch(/border-radius:\s*50%/);
  });

  it("o ícone do aviso tem caixa fixa, sem encolher", () => {
    const corpo = regras(".recrut-pub__aviso-icone").join("");
    expect(corpo).toMatch(/flex:\s*none/);
    expect(corpo).toMatch(/width:\s*1\.5rem/);
  });
});
