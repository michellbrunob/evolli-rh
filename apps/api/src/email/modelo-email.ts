/**
 * T221 — R-04: o modelo visual único dos e-mails do sistema. Nome da
 * empresa no topo, título, parágrafos, um botão de ação (opcional) e o
 * rodapé de e-mail automático. Sem imagem e sem rastreador (D5).
 *
 * Os links são caminhos do sistema (`#/p/...`) com o marcador
 * `MARCADOR_DA_URL`: o endereço do sistema entra só no envio
 * (`comEnderecoDoSistema`), então a fila não depende dele para guardar.
 */

export const MARCADOR_DA_URL = "{{EVOLLI_URL}}";

export interface ConteudoDoEmail {
  /** Nome da empresa (ou "Evolli", nos e-mails do sistema). */
  empresa: string;
  titulo: string;
  paragrafos: readonly string[];
  /** Caminho do sistema, começando por `#/` (o endereço entra no envio). */
  acao?: { rotulo: string; caminho: string };
  /** Linha extra antes do rodapé (ex.: validade do link). */
  observacao?: string;
  /**
   * T221 — cores personalizadas (e-mail do onboarding): a principal (topo e
   * botão) e o fundo. Só `#RRGGBB`; qualquer outra coisa é ignorada.
   */
  cores?: { principal?: string | null; fundo?: string | null };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** A cor, se for `#RRGGBB`; senão, `null` (nunca entra CSS livre). */
export function corValida(cor: string | null | undefined): string | null {
  return typeof cor === "string" && HEX.test(cor) ? cor.toLowerCase() : null;
}

/** Texto legível sobre a cor (luminância relativa, WCAG). */
export function corDoTextoSobre(cor: string): "#ffffff" | "#111827" {
  const canal = (i: number) => {
    const c = parseInt(cor.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
  return l > 0.179 ? "#111827" : "#ffffff";
}

export interface EmailMontado {
  html: string;
  texto: string;
}

export function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const RODAPE =
  "Este é um e-mail automático do Evolli. Não é preciso responder.";

export function montarEmail(c: ConteudoDoEmail): EmailMontado {
  const link = c.acao ? `${MARCADOR_DA_URL}/${c.acao.caminho}` : null;
  const principal = corValida(c.cores?.principal) ?? "#1d4ed8";
  const fundo = corValida(c.cores?.fundo) ?? "#f3f4f6";
  const sobrePrincipal = corDoTextoSobre(principal);
  const p = (t: string) =>
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#1f2937">${escaparHtml(t)}</p>`;
  const html = [
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">',
    // T226 — no celular, a largura do aparelho (prévia em 375 px).
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escaparHtml(c.titulo)}</title></head>`,
    `<body style="margin:0;padding:24px;background:${fundo};font-family:Arial,Helvetica,sans-serif">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-top:4px solid ${principal}">`,
    '<tr><td style="padding:24px 24px 0">',
    `<p style="margin:0 0 16px;font-size:13px;font-weight:bold;color:#374151">${escaparHtml(c.empresa)}</p>`,
    `<h1 style="margin:0 0 16px;font-size:20px;color:#111827">${escaparHtml(c.titulo)}</h1>`,
    ...c.paragrafos.map(p),
    link && c.acao
      ? `<p style="margin:8px 0 24px"><a href="${link}" style="display:inline-block;padding:12px 20px;background:${principal};color:${sobrePrincipal};text-decoration:none;font-weight:bold;font-size:15px">${escaparHtml(c.acao.rotulo)}</a></p>`
      : "",
    c.observacao ? p(c.observacao) : "",
    "</td></tr>",
    `<tr><td style="padding:16px 24px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280">${escaparHtml(RODAPE)}</td></tr>`,
    "</table></body></html>",
  ].join("");
  const texto = [
    c.empresa,
    "",
    c.titulo,
    "",
    ...c.paragrafos.flatMap((t) => [t, ""]),
    ...(link && c.acao ? [`${c.acao.rotulo}: ${link}`, ""] : []),
    ...(c.observacao ? [c.observacao, ""] : []),
    "--",
    RODAPE,
  ].join("\n");
  return { html, texto };
}

/** Troca o marcador pelo endereço do sistema (sem barra final). */
export function comEnderecoDoSistema(
  conteudo: string,
  url: string,
  formato: "html" | "texto",
): string {
  const base = url.replace(/\/+$/, "");
  const valor = formato === "html" ? escaparHtml(base) : base;
  return conteudo.split(MARCADOR_DA_URL).join(valor);
}

/** O endereço do sistema é aceitável? (http/https, sem credenciais.) */
export function urlDoSistemaValida(valor: string): boolean {
  try {
    const u = new URL(valor);
    return (
      (u.protocol === "https:" || u.protocol === "http:") &&
      u.username === "" &&
      u.password === "" &&
      u.search === "" &&
      u.hash === "" &&
      valor.length <= 255
    );
  } catch {
    return false;
  }
}
