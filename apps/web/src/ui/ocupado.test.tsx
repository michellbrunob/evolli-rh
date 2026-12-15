/**
 * T252 — parte 3: anel pequeno nos botões em ação e barra de progresso com o
 * desenho do sistema.
 *
 * - Botão com `aria-busy="true"` mostra um anel antes do texto ("Salvando…",
 *   "Enviando…"); o anel gira só com `transform` e fica parado com
 *   movimento reduzido.
 * - Todo botão que troca o texto para uma ação em curso ("…ndo…") diz que
 *   está ocupado (`aria-busy`) com a mesma condição.
 * - A barra de progresso nativa (`<progress>`) tem trilho neutro e
 *   preenchimento na cor de ação, em qualquer tela.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = join(__dirname, "..");
const ler = (caminho: string) =>
  readFileSync(caminho, "utf8").replace(/\r\n/g, "\n");
const CSS = ler(join(__dirname, "movimento.css")).replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

function blocoDeMidia(css: string, consulta: string): string {
  // Todos os blocos com a mesma consulta, juntos.
  const blocos: string[] = [];
  let de = 0;
  for (;;) {
    const inicio = css.indexOf(`@media (${consulta})`, de);
    if (inicio < 0) break;
    let profundidade = 0;
    let fim = inicio;
    for (let i = css.indexOf("{", inicio); i < css.length; i += 1) {
      if (css[i] === "{") profundidade += 1;
      if (css[i] === "}") profundidade -= 1;
      if (profundidade === 0) {
        fim = i;
        break;
      }
    }
    blocos.push(css.slice(inicio, fim + 1));
    de = fim + 1;
  }
  return blocos.join("\n");
}

/** O CSS sem os blocos `@media (consulta)`. */
function semBlocosDeMidia(css: string, consulta: string): string {
  return blocoDeMidia(css, consulta)
    .split(/\n(?=@media \()/)
    .reduce((resto, bloco) => resto.replace(bloco, ""), css);
}

function propriedadesDoKeyframes(css: string, nome: string): string[] {
  const inicio = css.indexOf(`@keyframes ${nome}`);
  if (inicio < 0) return [];
  const fim = css.indexOf("\n}", inicio);
  return [
    ...new Set(
      [...css.slice(inicio, fim).matchAll(/([a-z-]+)\s*:/g)].map(
        (m) => m[1] ?? "",
      ),
    ),
  ];
}

function arquivosTsx(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return arquivosTsx(caminho);
    return nome.endsWith(".tsx") && !nome.includes(".test.") ? [caminho] : [];
  });
}

/** Fim da tag de abertura que começa em `inicio` (ignora `>` entre chaves). */
function fimDaTag(fonte: string, inicio: number): number {
  let chaves = 0;
  for (let i = inicio; i < fonte.length; i += 1) {
    const c = fonte[i];
    if (c === "{") chaves += 1;
    else if (c === "}") chaves -= 1;
    else if (c === ">" && chaves === 0) return i;
  }
  return -1;
}

/**
 * Para cada texto de ação em curso num ternário (`cond ? "Salvando…" :`),
 * o botão que o contém (se houver) e se ele tem `aria-busy`.
 */
function botoesComAcaoEmCurso(fonte: string) {
  const achados: { tag: string; texto: string }[] = [];
  const ternario = /\?\s*"([A-ZÀ-Ú][a-zà-ú]*ndo\b[^"]*…)"/g;
  for (const m of fonte.matchAll(ternario)) {
    const antes = fonte.slice(0, m.index);
    const abertura = Math.max(
      antes.lastIndexOf("<button"),
      antes.lastIndexOf("<Button"),
    );
    if (abertura < 0) continue;
    const fechamento = Math.max(
      antes.lastIndexOf("</button>"),
      antes.lastIndexOf("</Button>"),
    );
    if (fechamento > abertura) continue;
    const fim = fimDaTag(fonte, abertura);
    if (fim < 0 || fim > (m.index ?? 0)) continue; // ternário dentro da tag
    // Saiu da expressão JSX (há um comando terminado no meio): não é filho.
    if (/;\s*\n/.test(fonte.slice(fim, m.index))) continue;
    if (fonte[fim - 1] === "/") continue; // botão sem filhos
    achados.push({ tag: fonte.slice(abertura, fim + 1), texto: m[1] ?? "" });
  }
  return achados;
}

describe("T252 — anel nos botões em ação", () => {
  it("botão ocupado mostra um anel na cor do texto, antes do texto", () => {
    const regra = /button\[aria-busy="true"\]::before \{([^}]*)\}/.exec(
      CSS,
    )?.[1];
    expect(regra).toBeDefined();
    expect(regra).toMatch(/content: "";/);
    expect(regra).toMatch(/border: 2px solid currentColor;/);
    expect(regra).toMatch(/border-right-color: transparent;/);
    expect(regra).toMatch(/border-radius: 50%;/);
  });

  it("o anel gira só com transform, em laço, e só com movimento", () => {
    const movimento = blocoDeMidia(
      CSS,
      "prefers-reduced-motion: no-preference",
    );
    expect(movimento).toMatch(
      /button\[aria-busy="true"\]::before \{[^}]*animation: ev-anel-gira [^;]*infinite/,
    );
    expect(propriedadesDoKeyframes(CSS, "ev-anel-gira")).toEqual(["transform"]);
    expect(
      semBlocosDeMidia(CSS, "prefers-reduced-motion: no-preference"),
    ).not.toMatch(/ev-anel-gira [^;]*infinite/);
  });

  it("todo botão que mostra uma ação em curso diz que está ocupado (aria-busy)", () => {
    const sem = arquivosTsx(RAIZ).flatMap((arquivo) =>
      botoesComAcaoEmCurso(ler(arquivo))
        .filter(({ tag }) => !/\baria-busy=/.test(tag))
        .map(
          ({ texto }) =>
            `${relative(RAIZ, arquivo).replace(/\\/g, "/")}: "${texto}"`,
        ),
    );
    expect(sem).toEqual([]);
  });

  it("a varredura enxerga o padrão (e o botão com aria-busy passa)", () => {
    const fonte = [
      "<Button onClick={salvar} disabled={salvando}>",
      '  {salvando ? "Salvando…" : "Salvar"}',
      "</Button>",
      '<button aria-busy={enviando}>{enviando ? "Enviando…" : "Enviar"}</button>',
    ].join("\n");
    const achados = botoesComAcaoEmCurso(fonte);
    expect(achados.map((a) => a.texto)).toEqual(["Salvando…", "Enviando…"]);
    expect(achados.map((a) => /aria-busy=/.test(a.tag))).toEqual([false, true]);
  });
});

describe("T252 — barra de progresso com o desenho do sistema", () => {
  it("trilho neutro e preenchimento na cor de ação, nos dois motores", () => {
    expect(CSS).toMatch(/:where\(progress\) \{[^}]*appearance: none;/);
    expect(CSS).toMatch(
      /:where\(progress\) \{[^}]*border-radius: var\(--radius-pill\);/,
    );
    expect(CSS).toMatch(
      /:where\(progress\)::-webkit-progress-bar \{[^}]*background: var\(--hairline\);/,
    );
    expect(CSS).toMatch(
      /:where\(progress\)::-webkit-progress-value \{[^}]*background: var\(--color-action\);/,
    );
    expect(CSS).toMatch(
      /:where\(progress\)::-moz-progress-bar \{[^}]*background: var\(--color-action\);/,
    );
  });

  it("o preenchimento avança suave, e sem transição com movimento reduzido", () => {
    const movimento = blocoDeMidia(
      CSS,
      "prefers-reduced-motion: no-preference",
    );
    expect(movimento).toMatch(
      /:where\(progress\)::-webkit-progress-value \{[^}]*transition: width/,
    );
  });
});
