/**
 * T252 — parte 1: a abertura com a marca pulsando e a barra contínua no
 * topo; a barra também enquanto o código de uma tela chega e enquanto há
 * esqueleto na tela. Só CSS (`transform`/`opacity`), parado com movimento
 * reduzido, decorativo para o leitor de tela (quem anuncia é o `status`).
 */
import { act, render, screen } from "@testing-library/react";
import { configure } from "@testing-library/react";
import { readFileSync } from "node:fs";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { TelaDeAbertura } from "./TelaDeAbertura";
import { RaizDaAplicacao } from "../RaizDaAplicacao";

configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

const ler = (caminho: string) =>
  readFileSync(caminho, "utf8").replace(/\r\n/g, "\n");
const semComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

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

/** As propriedades usadas dentro de um `@keyframes nome { ... }`. */
function propriedadesDoKeyframes(css: string, nome: string): string[] {
  const inicio = css.indexOf(`@keyframes ${nome}`);
  if (inicio < 0) return [];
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
  return [
    ...new Set(
      [...css.slice(inicio, fim).matchAll(/([a-z-]+)\s*:/g)].map(
        (m) => m[1] ?? "",
      ),
    ),
  ];
}

describe("T252 — abertura com a marca pulsando e a barra no topo", () => {
  it("mostra a barra no topo, decorativa, e a mensagem continua como status", () => {
    const { container } = render(
      <TelaDeAbertura mensagem="Verificando sessão…" carregarAnimacao={null} />,
    );
    const barra = container.querySelector(".ev-barra-topo");
    expect(barra).not.toBeNull();
    expect(barra).toHaveAttribute("aria-hidden", "true");
    expect(barra?.querySelector(".ev-barra-topo__faixa")).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Verificando sessão…");
    // A barra não é focável nem anunciada.
    expect(container.querySelectorAll("[tabindex], button, a")).toHaveLength(0);
  });

  it("a marca estática pulsa em laço, só com escala e opacidade, e para com movimento reduzido", () => {
    const css = semComentarios(ler("src/app/abertura/TelaDeAbertura.css"));
    const movimento = blocoDeMidia(
      css,
      "prefers-reduced-motion: no-preference",
    );
    expect(movimento).toMatch(
      /\.tela-abertura__marca-estatica \{[^}]*animation: tela-abertura-pulso [^;]*infinite/,
    );
    expect(propriedadesDoKeyframes(css, "tela-abertura-pulso").sort()).toEqual([
      "opacity",
      "transform",
    ]);
    // Fora do bloco de movimento, a marca não pulsa.
    expect(
      semBlocosDeMidia(css, "prefers-reduced-motion: no-preference"),
    ).not.toMatch(/tela-abertura-pulso [^;]*infinite/);
  });
});

describe("T252 — contrato de CSS da barra no topo", () => {
  const css = semComentarios(ler("src/ui/movimento.css"));

  it("faixa fina, fixa no topo, na cor de ação do tema, acima de tudo", () => {
    expect(css).toMatch(/\.ev-barra-topo \{[^}]*position: fixed;/);
    expect(css).toMatch(/\.ev-barra-topo \{[^}]*top: 0;/);
    expect(css).toMatch(/\.ev-barra-topo \{[^}]*pointer-events: none;/);
    expect(css).toMatch(
      /\.ev-barra-topo__faixa \{[^}]*background: var\(--color-action\);/,
    );
  });

  it("corre em laço só com transform, entra com atraso curto e para com movimento reduzido", () => {
    const movimento = blocoDeMidia(
      css,
      "prefers-reduced-motion: no-preference",
    );
    expect(movimento).toMatch(
      /\.ev-barra-topo__faixa \{[^}]*animation: ev-barra-topo-corre [^;]*infinite/,
    );
    expect(propriedadesDoKeyframes(css, "ev-barra-topo-corre")).toEqual([
      "transform",
    ]);
    expect(movimento).toMatch(
      /\.ev-barra-topo \{[^}]*animation: ev-barra-topo-entra [^;]*\d+ms both/,
    );
    expect(propriedadesDoKeyframes(css, "ev-barra-topo-entra")).toEqual([
      "opacity",
    ]);
    // Fora do bloco de movimento a faixa não corre.
    expect(
      semBlocosDeMidia(css, "prefers-reduced-motion: no-preference"),
    ).not.toMatch(/ev-barra-topo-corre [^;]*infinite/);
  });

  it("a barra do esqueleto só aparece enquanto há linhas de esqueleto na tela", () => {
    expect(css).toMatch(/\.ev-barra-topo--esqueleto \{[^}]*display: none;/);
    expect(css).toMatch(
      /:root:has\(\.ev-esqueleto__linha\) \.ev-barra-topo--esqueleto \{[^}]*display: block;/,
    );
  });
});

describe("T252 — a raiz da aplicação", () => {
  beforeAll(async () => {
    await import("../AutenticacaoApp");
  }, 180_000);

  beforeEach(() => {
    window.sessionStorage.clear();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ mensagem: "sem sessão" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = "";
  });

  it("enquanto o código da tela chega, mostra a abertura com a barra (não a tela em branco)", async () => {
    const { container } = render(<RaizDaAplicacao />);
    // Primeiro quadro: o `lazy` ainda não resolveu.
    expect(screen.getByRole("status")).toHaveTextContent("Carregando…");
    expect(
      container.querySelector(".tela-abertura .ev-barra-topo"),
    ).not.toBeNull();
    // Depois, a tela de entrada substitui a abertura.
    await screen.findByRole("heading", { level: 1 });
    await act(async () => undefined);
  });

  it("tem uma barra de topo única para as esperas com esqueleto, decorativa", async () => {
    const { container } = render(<RaizDaAplicacao />);
    await screen.findByRole("heading", { level: 1 });
    const barras = container.querySelectorAll(".ev-barra-topo--esqueleto");
    expect(barras).toHaveLength(1);
    expect(barras[0]).toHaveAttribute("aria-hidden", "true");
  });
});
