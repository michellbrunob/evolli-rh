/**
 * T222 — R-13/R-14: o texto rico da 1:1 (comentários e nota privada). A
 * mesma limpeza por lista branca dos comentários da ficha (T219), com
 * listas. Vazio vale (R-18: pode salvar sem texto) e vira `null`.
 */
import {
  limparHtmlDoComentario,
  textoVisivel,
} from "../../pessoas/comentarios/conteudo-comentario";

export const LIMITE_TEXTO_1A1 = 10_000;
export const LIMITE_HTML_1A1 = 50_000;
const LIMITE_ENTRADA = 300_000;

export type TextoDa1a1 =
  | { ok: true; html: string | null }
  | { ok: false; motivo: "invalido" | "limite" };

export function conferirTextoDa1a1(v: unknown): TextoDa1a1 {
  if (v === undefined || v === null) return { ok: true, html: null };
  if (typeof v !== "string") return { ok: false, motivo: "invalido" };
  if (v.length > LIMITE_ENTRADA) return { ok: false, motivo: "limite" };
  const html = limparHtmlDoComentario(v, { listas: true });
  const texto = textoVisivel(html).trim();
  if (texto === "") return { ok: true, html: null };
  if ([...texto].length > LIMITE_TEXTO_1A1 || html.length > LIMITE_HTML_1A1)
    return { ok: false, motivo: "limite" };
  return { ok: true, html };
}

/** O texto do comentário de entregável: simples, 1 a 2.000 caracteres. */
export function conferirComentarioDeEntregavel(
  v: unknown,
): { ok: true; texto: string } | { ok: false } {
  if (typeof v !== "string") return { ok: false };
  const t = v.trim();
  if (t === "" || [...t].length > 2000) return { ok: false };
  return { ok: true, texto: t };
}
