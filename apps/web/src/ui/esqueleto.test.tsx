/**
 * T252 — parte 2: esqueleto com brilho nas listas e fichas que carregam.
 *
 * - O brilho atravessa as linhas só com `transform`, em laço, e some com
 *   movimento reduzido (a linha fica lisa).
 * - As esperas de conteúdo que eram só texto ("Carregando colaboradores…")
 *   passam a usar o esqueleto, com o mesmo texto para o leitor de tela.
 * - Onde o "Carregando…" era só visual (`aria-hidden`), o esqueleto também é
 *   só visual: sem `status` novo para o leitor de tela.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Esqueleto } from "./movimento";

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

describe("T252 — o esqueleto com brilho", () => {
  it("o brilho atravessa a linha só com transform, em laço, e só com movimento", () => {
    const movimento = blocoDeMidia(
      CSS,
      "prefers-reduced-motion: no-preference",
    );
    expect(movimento).toMatch(
      /\.ev-esqueleto__linha::after \{[^}]*animation: ev-esqueleto-brilho [^;]*infinite/,
    );
    expect(propriedadesDoKeyframes(CSS, "ev-esqueleto-brilho")).toEqual([
      "transform",
    ]);
    expect(
      semBlocosDeMidia(CSS, "prefers-reduced-motion: no-preference"),
    ).not.toMatch(/ev-esqueleto-brilho [^;]*infinite/);
    // A linha recorta o brilho e não pulsa mais.
    expect(CSS).toMatch(/\.ev-esqueleto__linha \{[^}]*overflow: hidden;/);
    expect(CSS).not.toMatch(/\.ev-esqueleto__linha \{[^}]*animation:/);
  });

  it("o brilho só usa token de cor", () => {
    const regra = /\.ev-esqueleto__linha::after \{([^}]*)\}/.exec(CSS)?.[1];
    expect(regra).toMatch(/background: var\(--[a-z-]+\)/);
  });

  it("decorativo: só as linhas, sem status nem texto para o leitor de tela", () => {
    const { container } = render(
      <Esqueleto rotulo="Carregando…" linhas={2} atrasoMs={0} decorativo />,
    );
    expect(screen.queryByRole("status")).toBeNull();
    const caixa = container.querySelector(".ev-esqueleto");
    expect(caixa).toHaveAttribute("aria-hidden", "true");
    expect(caixa).not.toHaveTextContent("Carregando…");
    expect(container.querySelectorAll(".ev-esqueleto__linha")).toHaveLength(2);
  });

  it("sem anúncio: o texto fica para o leitor de tela, sem região viva", () => {
    const { container } = render(
      <Esqueleto
        rotulo="Carregando…"
        linhas={2}
        atrasoMs={0}
        anunciar={false}
      />,
    );
    expect(screen.queryByRole("status")).toBeNull();
    const caixa = container.querySelector(".ev-esqueleto");
    expect(caixa).not.toHaveAttribute("aria-hidden");
    expect(caixa).not.toHaveAttribute("aria-live");
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
  });

  it("compacto: sem o recuo de página, para caber em cartão, seção e janela", () => {
    const { container } = render(
      <Esqueleto rotulo="Carregando…" linhas={2} atrasoMs={0} compacto />,
    );
    expect(container.querySelector(".ev-esqueleto")).toHaveClass(
      "ev-esqueleto--compacto",
    );
    expect(CSS).toMatch(/\.ev-esqueleto--compacto \{[^}]*padding: 0;/);
  });
});

describe("T252 — nenhuma espera de conteúdo fica só em texto", () => {
  // Fora da varredura, de propósito: a abertura da sessão sem a tela de
  // abertura (troca de empresa), a lista do seletor de empresa e o título
  // do chamado (o texto dá nome à página por `id`).
  const EXCECOES = new Set([
    "app/AutenticacaoApp.tsx",
    "app/SeletorEmpresaAtiva.tsx",
    "screens/suporte/ChamadoAberto.tsx",
  ]);

  it("parágrafo só com 'Carregando…' vira esqueleto", () => {
    const so = /<p\b[^>]*>\s*Carregando[^<{}]*…\s*<\/p>/g;
    const achados = arquivosTsx(RAIZ).flatMap((arquivo) => {
      const nome = relative(RAIZ, arquivo).replace(/\\/g, "/");
      if (EXCECOES.has(nome)) return [];
      return [...ler(arquivo).matchAll(so)].map(
        (m) => `${nome}: ${m[0].replace(/\s+/g, " ")}`,
      );
    });
    expect(achados).toEqual([]);
  });
});
