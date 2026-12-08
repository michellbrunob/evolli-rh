/**
 * T221 — R-04: o modelo visual único dos e-mails do sistema. Sem imagem e
 * sem rastreador (D5).
 *
 * T235 — D7: a ordem aprovada pela proprietária, com textos e marca do
 * Evolli: pré-cabeçalho escondido; a empresa e o título (duas linhas);
 * parágrafos curtos; botão com seta e, abaixo, selos curtos; o endereço
 * para copiar se o botão não abrir; um bloco de segurança (opcional); a
 * assinatura do RH da empresa com monograma em texto; o rodapé do Evolli
 * ("enviado em nome de", LGPD, motivo do recebimento e ano). 600 px.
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
  /** T235 — D7: selos curtos logo abaixo do botão (ex.: validade). */
  selos?: readonly string[];
  /** T235 — D7: o bloco de segurança ("não reconhece? ignore…"). */
  seguranca?: string;
  /** T235 — D7: o pré-cabeçalho; sem ele, o começo do primeiro parágrafo. */
  preCabecalho?: string;
  /** T235 — D7: o ano do rodapé (padrão: o ano corrente). */
  ano?: number;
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

const NL = "\n";

const RODAPE =
  "Este é um e-mail automático do Evolli. Não é preciso responder.";
const LGPD =
  "Os seus dados são tratados conforme a Lei Geral de Proteção de Dados (LGPD).";

/** T235 — D7: as iniciais da empresa (até duas letras) para o monograma. */
export function monogramaDe(nome: string): string {
  const letras = nome
    .trim()
    .split(/\s+/)
    .filter((p) => /^[\p{L}\p{N}]/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  return letras || "E";
}

/** T235 — D7: quem assina — o RH da empresa, ou a equipe do Evolli. */
function assinaturaDe(empresa: string): string {
  return empresa === "Evolli" ? "Equipe Evolli" : `RH da ${empresa}`;
}

function preCabecalhoDe(c: ConteudoDoEmail): string {
  const base = c.preCabecalho ?? c.paragrafos[0] ?? c.titulo;
  return base.length > 140 ? `${base.slice(0, 139)}…` : base;
}

export function montarEmail(c: ConteudoDoEmail): EmailMontado {
  const link = c.acao ? `${MARCADOR_DA_URL}/${c.acao.caminho}` : null;
  const principal = corValida(c.cores?.principal) ?? "#1d4ed8";
  const fundo = corValida(c.cores?.fundo) ?? "#f3f4f6";
  const sobrePrincipal = corDoTextoSobre(principal);
  const ano = c.ano ?? new Date().getFullYear();
  const assinatura = assinaturaDe(c.empresa);
  const emNomeDe =
    c.empresa === "Evolli"
      ? "Enviado pelo Evolli."
      : `Enviado pelo Evolli em nome da ${c.empresa}.`;
  const p = (t: string) =>
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#1f2937">${escaparHtml(t)}</p>`;
  const pequeno = (t: string) =>
    `<p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#6b7280">${escaparHtml(t)}</p>`;
  const selos = (c.selos ?? []).filter((x) => x.trim() !== "");
  const html = [
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">',
    // T226 — no celular, a largura do aparelho (prévia em 375 px).
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escaparHtml(c.titulo)}</title></head>`,
    `<body style="margin:0;padding:24px 12px;background:${fundo};font-family:Arial,Helvetica,sans-serif">`,
    // D7 — o pré-cabeçalho: aparece na lista da caixa de entrada, não no corpo.
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0" aria-hidden="true">${escaparHtml(preCabecalhoDe(c))}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-top:4px solid ${principal}">`,
    '<tr><td style="padding:24px 24px 0">',
    `<p style="margin:0 0 4px;font-size:13px;font-weight:bold;color:#374151">${escaparHtml(c.empresa)}</p>`,
    `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827">${escaparHtml(c.titulo)}</h1>`,
    ...c.paragrafos.map(p),
    link && c.acao
      ? `<p style="margin:8px 0 8px"><a href="${link}" style="display:inline-block;padding:12px 20px;background:${principal};color:${sobrePrincipal};text-decoration:none;font-weight:bold;font-size:15px">${escaparHtml(c.acao.rotulo)} &rarr;</a></p>`
      : "",
    selos.length > 0
      ? `<p style="margin:0 0 16px;font-size:12px;color:#374151">${selos.map((x) => `<span style="display:inline-block;margin:0 8px 4px 0;padding:2px 8px;border:1px solid #d1d5db">${escaparHtml(x)}</span>`).join("")}</p>`
      : "",
    link
      ? `<div style="margin:16px 0;padding:12px;background:#f9fafb;border:1px solid #e5e7eb">${pequeno("O botão não abriu? Copie e cole este endereço no navegador:")}<p style="margin:0;font-size:12px;word-break:break-all;color:#1f2937">${link}</p></div>`
      : "",
    c.seguranca
      ? `<div style="margin:16px 0;padding:12px;border-left:3px solid #d1d5db">${pequeno(c.seguranca)}</div>`
      : "",
    // D7 — a assinatura, com o monograma em texto (sem imagem, D5).
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr>',
    `<td style="width:36px;height:36px;background:${principal};color:${sobrePrincipal};font-size:13px;font-weight:bold;text-align:center;vertical-align:middle">${escaparHtml(monogramaDe(c.empresa))}</td>`,
    `<td style="padding-left:10px;font-size:14px;color:#111827;font-weight:bold">${escaparHtml(assinatura)}</td>`,
    "</tr></table>",
    "</td></tr>",
    `<tr><td style="padding:16px 24px;border-top:1px solid #e5e7eb">`,
    c.observacao ? pequeno(c.observacao) : "",
    pequeno(emNomeDe),
    pequeno(LGPD),
    pequeno(RODAPE),
    pequeno(`© ${ano} Evolli`),
    "</td></tr>",
    "</table></body></html>",
  ].join("");
  const texto = [
    c.empresa,
    "",
    c.titulo,
    "",
    ...c.paragrafos.flatMap((t) => [t, ""]),
    ...(link && c.acao ? [`${c.acao.rotulo}: ${link}`, ""] : []),
    ...(selos.length > 0 ? [selos.join(" · "), ""] : []),
    ...(link
      ? [
          "O botão não abriu? Copie e cole este endereço no navegador:",
          link,
          "",
        ]
      : []),
    ...(c.seguranca ? [c.seguranca, ""] : []),
    assinatura,
    "",
    "--",
    ...(c.observacao ? [c.observacao] : []),
    emNomeDe,
    LGPD,
    RODAPE,
    `© ${ano} Evolli`,
  ].join(NL);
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
