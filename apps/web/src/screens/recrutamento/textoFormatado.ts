/**
 * T232 — Texto formatado da descrição da vaga.
 *
 * Guardado como texto simples com poucas marcas, nunca como HTML:
 *  - `**negrito**`, `*itálico*`, `__sublinhado__`; `\` escapa a marca;
 *  - linha `- item` é marcador; `1. item` é lista numerada;
 *  - linha em branco separa os blocos.
 * A tela desenha com elementos React (sem injetar HTML), e o editor só
 * recebe HTML gerado aqui, com o texto escapado. Descrições antigas, sem
 * marcas, continuam valendo como parágrafos.
 */

export interface Trecho {
  readonly texto: string;
  readonly negrito: boolean;
  readonly italico: boolean;
  readonly sublinhado: boolean;
}

export type Bloco =
  | { readonly tipo: "paragrafo"; readonly trechos: readonly Trecho[] }
  | {
      readonly tipo: "marcadores" | "numerada";
      readonly itens: readonly (readonly Trecho[])[];
    };

type TipoBruto = "paragrafo" | "marcadores" | "numerada";
interface BlocoBruto {
  tipo: TipoBruto;
  linhas: string[];
}

const MARCADOR = /^- (.*)$/;
const NUMERO = /^\d+\. (.*)$/;

function blocosBrutos(texto: string): BlocoBruto[] {
  const blocos: BlocoBruto[] = [];
  let atual: BlocoBruto | null = null;
  for (const linha of texto.replace(/\r\n?/g, "\n").split("\n")) {
    if (!linha.trim()) {
      atual = null;
      continue;
    }
    const m = MARCADOR.exec(linha);
    const n = m ? null : NUMERO.exec(linha);
    const tipo: TipoBruto = m ? "marcadores" : n ? "numerada" : "paragrafo";
    const conteudo = m ? m[1]! : n ? n[1]! : linha;
    if (!atual || atual.tipo !== tipo) {
      atual = { tipo, linhas: [] };
      blocos.push(atual);
    }
    atual.linhas.push(conteudo);
  }
  return blocos;
}

function trechosDe(texto: string): Trecho[] {
  const trechos: Trecho[] = [];
  let negrito = false;
  let italico = false;
  let sublinhado = false;
  let buffer = "";
  const fechar = () => {
    if (!buffer) return;
    const ultimo = trechos[trechos.length - 1];
    if (
      ultimo &&
      ultimo.negrito === negrito &&
      ultimo.italico === italico &&
      ultimo.sublinhado === sublinhado
    ) {
      trechos[trechos.length - 1] = { ...ultimo, texto: ultimo.texto + buffer };
    } else {
      trechos.push({ texto: buffer, negrito, italico, sublinhado });
    }
    buffer = "";
  };
  for (let i = 0; i < texto.length;) {
    const c = texto[i]!;
    if (c === "\\" && i + 1 < texto.length) {
      buffer += texto[i + 1];
      i += 2;
    } else if (texto.startsWith("**", i)) {
      fechar();
      negrito = !negrito;
      i += 2;
    } else if (texto.startsWith("__", i)) {
      fechar();
      sublinhado = !sublinhado;
      i += 2;
    } else if (c === "*") {
      fechar();
      italico = !italico;
      i += 1;
    } else {
      buffer += c;
      i += 1;
    }
  }
  fechar();
  return trechos;
}

/** Os blocos prontos para desenhar. */
export function lerTextoFormatado(texto: string): Bloco[] {
  return blocosBrutos(texto).map((b) =>
    b.tipo === "paragrafo"
      ? { tipo: "paragrafo", trechos: trechosDe(b.linhas.join("\n")) }
      : { tipo: b.tipo, itens: b.linhas.map(trechosDe) },
  );
}

/** Só o texto, sem marcas: é o que conta no limite de caracteres. */
export function textoSemFormatacao(texto: string): string {
  return blocosBrutos(texto)
    .flatMap((b) =>
      b.linhas.map((l) =>
        trechosDe(l)
          .map((t) => t.texto)
          .join(""),
      ),
    )
    .join("\n");
}

const escaparHtml = (t: string) =>
  t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function htmlDosTrechos(trechos: readonly Trecho[]): string {
  return trechos
    .map((t) => {
      let h = escaparHtml(t.texto);
      if (t.sublinhado) h = `<u>${h}</u>`;
      if (t.italico) h = `<i>${h}</i>`;
      if (t.negrito) h = `<b>${h}</b>`;
      return h;
    })
    .join("");
}

/** HTML para abrir no editor; todo texto da pessoa sai escapado. */
export function htmlDoEditor(texto: string): string {
  const partes: string[] = [];
  let anterior: TipoBruto | null = null;
  for (const b of blocosBrutos(texto)) {
    if (b.tipo === "paragrafo") {
      if (anterior === "paragrafo") partes.push("<div><br></div>");
      for (const l of b.linhas) {
        partes.push(`<div>${htmlDosTrechos(trechosDe(l)) || "<br>"}</div>`);
      }
    } else {
      const tag = b.tipo === "marcadores" ? "ul" : "ol";
      partes.push(
        `<${tag}>${b.linhas.map((l) => `<li>${htmlDosTrechos(trechosDe(l))}</li>`).join("")}</${tag}>`,
      );
    }
    anterior = b.tipo;
  }
  return partes.join("");
}

const BLOCO = new Set(["DIV", "P", "H1", "H2", "H3", "H4", "BLOCKQUOTE"]);
const escaparMarcas = (t: string) => t.replace(/[\\*_]/g, (c) => `\\${c}`);

/** Lê o conteúdo do editor e devolve o texto com marcas. */
export function textoDoEditor(raiz: HTMLElement): string {
  const linhas: string[] = [];
  let atual: string | null = null;
  let deLista = false;
  const fechar = () => {
    if (atual === null) return;
    // Linha comum que começa como lista não pode virar lista na volta.
    linhas.push(
      !deLista && (MARCADOR.test(atual) || NUMERO.test(atual))
        ? `\\${atual}`
        : atual,
    );
    atual = null;
    deLista = false;
  };
  const percorrer = (no: Node) => {
    if (no.nodeType === Node.TEXT_NODE) {
      const t = (no.textContent ?? "").replace(/\u00a0/g, " ");
      if (t) atual = (atual ?? "") + escaparMarcas(t);
      return;
    }
    if (!(no instanceof HTMLElement)) return;
    const tag = no.tagName;
    if (tag === "BR") {
      const pai = no.parentElement;
      const ultimoDoBloco =
        !no.nextSibling && pai && pai !== raiz && BLOCO.has(pai.tagName);
      if (ultimoDoBloco && atual !== null) return;
      linhas.push(atual ?? "");
      atual = null;
      deLista = false;
      return;
    }
    if (tag === "UL" || tag === "OL") {
      fechar();
      if (linhas.length && linhas[linhas.length - 1] !== "") linhas.push("");
      let n = 0;
      for (const filho of Array.from(no.children)) {
        if (filho.tagName !== "LI") continue;
        n += 1;
        atual = tag === "UL" ? "- " : `${n}. `;
        deLista = true;
        filho.childNodes.forEach(percorrer);
        fechar();
      }
      linhas.push("");
      return;
    }
    if (BLOCO.has(tag) || tag === "LI") {
      fechar();
      no.childNodes.forEach(percorrer);
      fechar();
      return;
    }
    const marca =
      tag === "B" || tag === "STRONG"
        ? "**"
        : tag === "I" || tag === "EM"
          ? "*"
          : tag === "U"
            ? "__"
            : "";
    if (marca && (no.textContent ?? "").length > 0) {
      atual = (atual ?? "") + marca;
      no.childNodes.forEach(percorrer);
      atual = (atual ?? "") + marca;
      return;
    }
    no.childNodes.forEach(percorrer);
  };
  raiz.childNodes.forEach(percorrer);
  fechar();
  return linhas
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
