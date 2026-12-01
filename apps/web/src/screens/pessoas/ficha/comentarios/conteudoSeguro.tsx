/**
 * T219 — o conteúdo do comentário na tela, por LISTA BRANCA.
 *
 * O servidor já grava o HTML limpo; aqui ele é lido de novo, como defesa em
 * profundidade, e nunca vai cru para a página: o texto vira elementos React
 * (leitura) ou nós criados um a um (o editor da edição). Só `p`, `br`,
 * `strong`/`b`, `em`/`i`, `u` e `a` com endereço http, https ou mailto — o
 * link sempre abre em nova aba com `rel="noopener noreferrer"`. Qualquer
 * outra tag some e deixa o texto; `script` e `style` somem com o conteúdo.
 */
import { Fragment, type ReactNode } from "react";

type TagSegura = "p" | "br" | "strong" | "em" | "u" | "a" | "ul" | "ol" | "li";

const CANONICA: Readonly<Record<string, TagSegura>> = {
  P: "p",
  DIV: "p",
  BR: "br",
  B: "strong",
  STRONG: "strong",
  I: "em",
  EM: "em",
  U: "u",
  A: "a",
};

/** T222 — o texto rico da 1:1 aceita listas; o comentário da ficha, não. */
const COM_LISTAS: Readonly<Record<string, TagSegura>> = {
  ...CANONICA,
  UL: "ul",
  OL: "ol",
  LI: "li",
};

const DESCARTAR = new Set([
  "SCRIPT",
  "STYLE",
  "TEMPLATE",
  "NOSCRIPT",
  "TEXTAREA",
  "TITLE",
  "IFRAME",
  "OBJECT",
  "SVG",
  "MATH",
]);

const LINK_VALIDO = /^(?:https?:\/\/\S+|mailto:[^\s@]+@[^\s@]+)$/i;

/** O endereço que pode virar link, ou `null`. */
export function enderecoDeLinkSeguro(bruto: string | null): string | null {
  if (!bruto) return null;
  // eslint-disable-next-line no-control-regex
  const limpo = bruto.replace(/[\s\u0000-\u001f\u007f]+/g, "");
  return limpo.length > 0 && limpo.length <= 2000 && LINK_VALIDO.test(limpo)
    ? limpo
    : null;
}

function analisar(html: string): Node {
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    "text/html",
  );
  return doc.body;
}

function paraReact(
  no: Node,
  chave: string,
  tags: Readonly<Record<string, TagSegura>> = CANONICA,
): ReactNode {
  if (no.nodeType === Node.TEXT_NODE) return no.textContent;
  if (no.nodeType !== Node.ELEMENT_NODE) return null;
  const el = no as Element;
  if (DESCARTAR.has(el.tagName.toUpperCase())) return null;
  const filhos = Array.from(el.childNodes).map((f, i) =>
    paraReact(f, `${chave}.${i}`, tags),
  );
  const tag = tags[el.tagName.toUpperCase()];
  if (!tag) return <Fragment key={chave}>{filhos}</Fragment>;
  if (tag === "br") return <br key={chave} />;
  if (tag === "a") {
    const href = enderecoDeLinkSeguro(el.getAttribute("href"));
    if (!href) return <Fragment key={chave}>{filhos}</Fragment>;
    return (
      <a key={chave} href={href} target="_blank" rel="noopener noreferrer">
        {filhos}
      </a>
    );
  }
  const Tag = tag;
  return <Tag key={chave}>{filhos}</Tag>;
}

export function ConteudoDoComentario({
  html,
  className,
  listas = false,
}: {
  readonly html: string;
  readonly className?: string;
  /** T222 — aceita listas (texto rico da 1:1). */
  readonly listas?: boolean;
}) {
  const corpo = analisar(html);
  return (
    <div className={className}>
      {Array.from(corpo.childNodes).map((f, i) =>
        paraReact(f, String(i), listas ? COM_LISTAS : CANONICA),
      )}
    </div>
  );
}

function copiarSeguro(
  origem: Node,
  destino: Node,
  doc: Document,
  tags: Readonly<Record<string, TagSegura>> = CANONICA,
): void {
  for (const no of Array.from(origem.childNodes)) {
    if (no.nodeType === Node.TEXT_NODE) {
      destino.appendChild(doc.createTextNode(no.textContent ?? ""));
      continue;
    }
    if (no.nodeType !== Node.ELEMENT_NODE) continue;
    const el = no as Element;
    if (DESCARTAR.has(el.tagName.toUpperCase())) continue;
    const tag = tags[el.tagName.toUpperCase()];
    if (!tag) {
      copiarSeguro(el, destino, doc, tags);
      continue;
    }
    if (tag === "br") {
      destino.appendChild(doc.createElement("br"));
      continue;
    }
    let novo: HTMLElement;
    if (tag === "a") {
      const href = enderecoDeLinkSeguro(el.getAttribute("href"));
      if (!href) {
        copiarSeguro(el, destino, doc, tags);
        continue;
      }
      novo = doc.createElement("a");
      novo.setAttribute("href", href);
      novo.setAttribute("target", "_blank");
      novo.setAttribute("rel", "noopener noreferrer");
    } else {
      novo = doc.createElement(tag);
    }
    copiarSeguro(el, novo, doc, tags);
    destino.appendChild(novo);
  }
}

/** Põe o conteúdo no editor da edição, nó a nó (nunca `innerHTML`). */
export function preencherEditor(
  editor: HTMLElement,
  html: string,
  listas = false,
): void {
  editor.replaceChildren();
  copiarSeguro(
    analisar(html),
    editor,
    editor.ownerDocument,
    listas ? COM_LISTAS : CANONICA,
  );
}

/** O texto que a pessoa vê no editor (para vazio e contador). */
export function textoDoEditor(editor: HTMLElement | null): string {
  return (editor?.textContent ?? "").replace(/\u00a0/g, " ");
}
