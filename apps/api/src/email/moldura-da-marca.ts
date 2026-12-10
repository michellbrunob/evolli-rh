/**
 * T244 — as peças comuns dos e-mails com a moldura nova (boas-vindas da
 * conta e convite do Portal): cores da marca, cabeçalho do documento com
 * os ajustes de celular, logo, pré-cabeçalho escondido e o rodapé do
 * Evolli (R-11, D4).
 *
 * D1 — o logo é a única imagem: PNG servido pelo próprio sistema
 * (`/email/...`), no mesmo endereço dos links (`MARCADOR_DA_URL`). As
 * ilustrações são HTML e texto. Sem rastreador.
 */
import { escaparHtml, MARCADOR_DA_URL } from "./modelo-email";

/** Cores do Evolli (o e-mail não lê os tokens da interface). */
export const MARCA = {
  principal: "#0066cc",
  principalEscura: "#004f9e",
  principalClara: "#e8f1fb",
  topo: "#eef5fd",
  textoForte: "#1d1d1f",
  texto: "#4a4a55",
  textoFraco: "#8a8a96",
  borda: "#e4e7ec",
  fundo: "#f4f6f9",
  cartao: "#f7f9fc",
  verde: "#22a35a",
} as const;

export const FONTE = "'Helvetica Neue',Helvetica,Arial,sans-serif";

/** O ano de hoje em São Paulo. */
export function anoEmSaoPaulo(): number {
  return Number(
    new Date()
      .toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
      .slice(0, 4),
  );
}

/** R-14/R-15: `<head>` com viewport, esquema de cor e os ajustes de celular. */
export function cabecaDoDocumento(titulo: string): string {
  return [
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="x-apple-disable-message-reformatting">',
    '<meta name="color-scheme" content="light only">',
    '<meta name="supported-color-schemes" content="light only">',
    `<title>${escaparHtml(titulo)}</title>`,
    "<style>",
    `body{margin:0;padding:0;background-color:${MARCA.fundo}}`,
    `a{color:${MARCA.principal}}`,
    "@media (max-width: 620px){",
    ".ev-externo{padding:12px 8px 28px !important}",
    ".ev-pad{padding-left:20px !important;padding-right:20px !important}",
    ".ev-pad-caixa{padding-left:12px !important;padding-right:12px !important}",
    ".ev-h1{font-size:32px !important;line-height:38px !important;letter-spacing:-1.2px !important}",
    ".ev-h2{font-size:23px !important;line-height:29px !important}",
    ".ev-col{display:block !important;width:100% !important;padding:0 0 10px 0 !important}",
    ".ev-metade{display:block !important;width:100% !important;padding-bottom:10px !important}",
    ".ev-botao{display:block !important;text-align:center !important}",
    ".ev-ocultar{display:none !important}",
    "}",
    "</style></head>",
  ].join("");
}

/** O pré-cabeçalho: aparece na lista da caixa de entrada, não no corpo. */
export function preCabecalhoOculto(texto: string): string {
  // Os espaços de largura zero evitam que o cliente puxe o corpo para a lista.
  const enchimento = "&#8199;&#847;".repeat(12);
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${MARCA.fundo};font-size:1px;line-height:1px" aria-hidden="true">${escaparHtml(texto)}${enchimento}</div>`;
}

/** D1 — o logo do Evolli (PNG do próprio sistema), com texto alternativo. */
export function logoDoEvolli(
  variante: "cor" | "branco",
  largura: number,
  centralizado = false,
): string {
  const arquivo =
    variante === "branco" ? "evolli-logo-branco.png" : "evolli-logo.png";
  const altura = Math.round((largura * 116) / 560);
  const margem = centralizado ? "margin:0 auto;" : "";
  return `<img src="${MARCADOR_DA_URL}/email/${arquivo}" width="${largura}" height="${altura}" alt="Evolli" style="display:block;${margem}width:${largura}px;height:auto;border:0;font-family:${FONTE};font-size:18px;font-weight:bold;color:${variante === "branco" ? "#ffffff" : MARCA.principal}">`;
}

/** Botão cheio (tabela com fundo) — funciona também no Outlook. */
export function botao(
  rotulo: string,
  href: string,
  o: { fundo: string; cor: string; seta: "circulo" | "simples" },
): string {
  const seta =
    o.seta === "circulo"
      ? `&nbsp;&nbsp;<span style="display:inline-block;width:26px;height:26px;line-height:26px;border-radius:13px;background-color:rgba(255,255,255,0.22);text-align:center;font-size:14px">&rarr;</span>`
      : "&nbsp;&nbsp;&rarr;";
  const pad = o.seta === "circulo" ? "14px 14px 14px 24px" : "14px 22px";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr><td bgcolor="${o.fundo}" style="background-color:${o.fundo};border-radius:12px"><a class="ev-botao" href="${href}" style="display:inline-block;padding:${pad};font-family:${FONTE};font-size:16px;line-height:22px;font-weight:bold;color:${o.cor};text-decoration:none">${escaparHtml(rotulo)}${seta}</a></td></tr></table>`;
}

export const SOBRE_O_EVOLLI =
  "O Evolli reúne o RH e o departamento pessoal da sua empresa em um só sistema.";
const AUTOMATICO = "Este é um e-mail automático: não é preciso responder.";

/** R-11 / D4: os links do rodapé (só do próprio sistema). */
const LINKS_DO_RODAPE: readonly [string, string][] = [
  ["Acessar o Evolli", "#/"],
  ["Suporte", "#/suporte"],
  ["Central de ajuda", "#/ajuda"],
];

export interface RodapeMontado {
  html: string;
  texto: string[];
}

/**
 * R-11 / D4: o rodapé, fora do cartão — logo menor, o que é o Evolli, os
 * links do sistema, divisória, pílula LGPD, o motivo do recebimento e o ano
 * com a política de privacidade. Sem redes, telefone ou selos de terceiros.
 */
export function rodapeDoEvolli(motivo: string, ano: number): RodapeMontado {
  const ponto = "&nbsp;&nbsp;&middot;&nbsp;&nbsp;";
  const links = LINKS_DO_RODAPE.map(
    ([rotulo, caminho]) =>
      `<a style="color:${MARCA.principal};text-decoration:none" href="${MARCADOR_DA_URL}/${caminho}">${rotulo}</a>`,
  ).join(ponto);
  const privacidade = `<a style="color:${MARCA.textoFraco}" href="${MARCADOR_DA_URL}/#/privacidade">Política de privacidade</a>`;
  const html =
    `<tr><td data-evolli="rodape" class="ev-pad" style="padding:36px 28px 0;font-family:${FONTE}">` +
    logoDoEvolli("cor", 96) +
    `<p style="margin:16px 0 0;font-size:14px;line-height:21px;color:${MARCA.textoForte}">${escaparHtml(SOBRE_O_EVOLLI)}</p>` +
    `<p style="margin:14px 0 0;font-size:13px;line-height:22px;font-weight:bold">${links}</p>` +
    `<div style="height:1px;line-height:1px;font-size:0;background-color:${MARCA.borda};margin:20px 0 16px">&nbsp;</div>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px"><tr><td style="padding:5px 12px;border:1px solid ${MARCA.borda};border-radius:999px;background-color:#ffffff;font-family:${FONTE};font-size:12px;line-height:16px;color:${MARCA.texto}"><span style="color:${MARCA.principal}">&#10003;</span>&nbsp;Dados tratados conforme a LGPD</td></tr></table>` +
    `<p style="margin:0;font-size:12px;line-height:18px;color:${MARCA.textoFraco}">${escaparHtml(motivo)} ${escaparHtml(AUTOMATICO)}</p>` +
    `<p style="margin:6px 0 0;font-size:12px;line-height:18px;color:${MARCA.textoFraco}">&copy; ${ano} Evolli${ponto}${privacidade}</p>` +
    `<span data-evolli="fim-rodape"></span></td></tr>`;
  const texto = [
    "--",
    "Evolli",
    SOBRE_O_EVOLLI,
    ...LINKS_DO_RODAPE.map(([r, c]) => `${r}: ${MARCADOR_DA_URL}/${c}`),
    "Dados tratados conforme a LGPD.",
    `${motivo} ${AUTOMATICO}`,
    `© ${ano} Evolli · Política de privacidade: ${MARCADOR_DA_URL}/#/privacidade`,
  ];
  return { html, texto };
}

/** O invólucro: fundo, coluna de 600 px, o cartão e o rodapé por fora. */
export function documento(o: {
  titulo: string;
  preCabecalho: string;
  cartao: string;
  rodape: string;
}): string {
  return [
    cabecaDoDocumento(o.titulo),
    `<body style="margin:0;padding:0;background-color:${MARCA.fundo}">`,
    preCabecalhoOculto(o.preCabecalho),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MARCA.fundo}"><tr><td class="ev-externo" align="center" style="padding:36px 16px">`,
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">`,
    `<tr><td style="background-color:#ffffff;border-radius:24px;overflow:hidden;border:1px solid ${MARCA.borda}">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${o.cartao}</table>`,
    "</td></tr>",
    o.rodape,
    "</table></td></tr></table></body></html>",
  ].join("");
}
