/**
 * T219 — conteúdo do comentário da ficha: HTML limpo por LISTA BRANCA (D3).
 *
 * Só saem `p`, `br`, `strong`, `em`, `u` e `a` — `b`/`i` viram
 * `strong`/`em`, e o `div` do editor vira `p`. O link só com endereço
 * http, https ou mailto, sempre com `target="_blank"` e
 * `rel="noopener noreferrer"`; qualquer outro atributo é descartado.
 * `script`, `style` e afins saem com o conteúdo; as demais tags saem e o
 * texto fica. Todo texto é reescapado: nada que não seja uma das tags acima,
 * montada aqui, chega à saída.
 */

export const LIMITE_TEXTO_COMENTARIO = 5000;
export const LIMITE_HTML_COMENTARIO = 20000;
/** Teto da entrada bruta, antes de limpar (evita trabalho com lixo enorme). */
const LIMITE_ENTRADA = 200_000;
const LIMITE_HREF = 2000;

type Tag = "p" | "br" | "strong" | "em" | "u" | "a" | "ul" | "ol" | "li";

/** T222 — listas, só quando o chamador pede (texto rico da 1:1). */
const LISTAS: Readonly<Record<string, Tag>> = { ul: "ul", ol: "ol", li: "li" };

const CANONICA: Readonly<Record<string, Tag>> = {
  p: "p",
  div: "p",
  br: "br",
  b: "strong",
  strong: "strong",
  i: "em",
  em: "em",
  u: "u",
  a: "a",
};

/** Saem com tudo o que têm dentro. */
const DESCARTAR_COM_CONTEUDO = new Set([
  "script",
  "style",
  "template",
  "noscript",
  "textarea",
  "title",
  "iframe",
  "object",
  "svg",
  "math",
  "head",
]);

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/y;
const HREF = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const LINK_VALIDO = /^(?:https?:\/\/\S+|mailto:[^\s@]+@[^\s@]+)$/i;

const ENTIDADES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

function decodificar(t: string): string {
  return t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteira, nome: string) => {
    if (nome.startsWith("#")) {
      const codigo =
        nome[1] === "x" || nome[1] === "X"
          ? parseInt(nome.slice(2), 16)
          : parseInt(nome.slice(1), 10);
      return Number.isFinite(codigo) && codigo > 0 && codigo <= 0x10ffff
        ? String.fromCodePoint(codigo)
        : "";
    }
    return ENTIDADES[nome.toLowerCase()] ?? inteira;
  });
}

function escapar(t: string): string {
  return t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** O endereço do link, já conferido e escapado; `null` se não serve. */
function enderecoSeguro(atributos: string): string | null {
  const m = HREF.exec(atributos);
  if (!m) return null;
  const bruto = decodificar(m[1] ?? m[2] ?? m[3] ?? "");
  // Navegadores ignoram espaços e controles no meio do endereço
  // ("jav\tascript:"); eles saem antes da conferência.
  // eslint-disable-next-line no-control-regex
  const limpo = bruto.replace(/[\s\u0000-\u001f\u007f]+/g, "");
  if (limpo.length === 0 || limpo.length > LIMITE_HREF) return null;
  return LINK_VALIDO.test(limpo) ? escapar(limpo) : null;
}

const PONTA_VAZIA = "(?:\\s|<br>|<p>(?:\\s|<br>|\u00a0)*</p>)+";
const INICIO_VAZIO = new RegExp(`^${PONTA_VAZIA}`);
const FIM_VAZIO = new RegExp(`${PONTA_VAZIA}$`);

export function limparHtmlDoComentario(
  entrada: string,
  opcoes: { listas?: boolean } = {},
): string {
  const saida: string[] = [];
  const pilha: Tag[] = [];
  const fecharAte = (alvo: Tag) => {
    while (pilha.length > 0) {
      const t = pilha.pop()!;
      saida.push(`</${t}>`);
      if (t === alvo) return;
    }
  };

  let i = 0;
  while (i < entrada.length) {
    if (entrada.startsWith("<!--", i)) {
      const fim = entrada.indexOf("-->", i + 4);
      i = fim === -1 ? entrada.length : fim + 3;
      continue;
    }
    if (entrada[i] === "<") {
      TAG.lastIndex = i;
      const m = TAG.exec(entrada);
      if (m) {
        i = TAG.lastIndex;
        const fechamento = m[1] === "/";
        const nome = m[2]!.toLowerCase();
        const atributos = m[3] ?? "";
        if (!fechamento && DESCARTAR_COM_CONTEUDO.has(nome)) {
          const fim = entrada.toLowerCase().indexOf(`</${nome}`, i);
          if (fim === -1) {
            i = entrada.length;
          } else {
            const fecha = entrada.indexOf(">", fim);
            i = fecha === -1 ? entrada.length : fecha + 1;
          }
          continue;
        }
        const tag =
          CANONICA[nome] ?? (opcoes.listas ? LISTAS[nome] : undefined);
        if (!tag) continue;
        if (fechamento) {
          if (tag !== "br" && pilha.includes(tag)) fecharAte(tag);
          continue;
        }
        if (tag === "br") {
          saida.push("<br>");
          continue;
        }
        if (tag === "p" && pilha.includes("p")) fecharAte("p");
        // Item novo fecha o anterior; lista não fica dentro de parágrafo.
        if (tag === "li" && pilha.includes("li")) fecharAte("li");
        if ((tag === "ul" || tag === "ol") && pilha.includes("p"))
          fecharAte("p");
        if (tag === "a") {
          // Link dentro de link não existe; sem endereço válido, só o texto.
          if (pilha.includes("a")) continue;
          const href = enderecoSeguro(atributos);
          if (!href) continue;
          saida.push(
            `<a href="${href}" target="_blank" rel="noopener noreferrer">`,
          );
          pilha.push("a");
          continue;
        }
        saida.push(`<${tag}>`);
        pilha.push(tag);
        continue;
      }
      // "<" solto: é texto.
      saida.push("&lt;");
      i += 1;
      continue;
    }
    const proximo = entrada.indexOf("<", i);
    const fim = proximo === -1 ? entrada.length : proximo;
    saida.push(escapar(decodificar(entrada.slice(i, fim))));
    i = fim;
  }
  while (pilha.length > 0) saida.push(`</${pilha.pop()!}>`);

  let html = saida.join("");
  let antes: string;
  do {
    antes = html;
    html = html.replace(INICIO_VAZIO, "").replace(FIM_VAZIO, "");
  } while (html !== antes);
  return html;
}

/** O texto que a pessoa vê (sem tags, entidades decodificadas). */
export function textoVisivel(html: string): string {
  return decodificar(html.replace(/<[^>]*>/g, "")).replace(/\u00a0/g, " ");
}

export type ConteudoConferido =
  | { ok: true; html: string }
  | { ok: false; motivo: "obrigatorio" | "invalido" | "limite" };

/**
 * Confere e limpa o conteúdo recebido. Vazio, só espaços ou parágrafos
 * vazios: `obrigatorio`. Acima de 5.000 caracteres de texto visível, ou de
 * 20.000 de HTML limpo: `limite`.
 */
export function conferirConteudoDoComentario(v: unknown): ConteudoConferido {
  if (v === undefined || v === null)
    return { ok: false, motivo: "obrigatorio" };
  if (typeof v !== "string") return { ok: false, motivo: "invalido" };
  if (v.length > LIMITE_ENTRADA) return { ok: false, motivo: "limite" };
  const html = limparHtmlDoComentario(v);
  const texto = textoVisivel(html).trim();
  if (texto === "") return { ok: false, motivo: "obrigatorio" };
  if ([...texto].length > LIMITE_TEXTO_COMENTARIO) {
    return { ok: false, motivo: "limite" };
  }
  if (html.length > LIMITE_HTML_COMENTARIO) {
    return { ok: false, motivo: "limite" };
  }
  return { ok: true, html };
}
