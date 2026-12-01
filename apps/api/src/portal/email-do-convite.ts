/**
 * T224 — o e-mail do convite do Portal (D2). Estrutura própria, com a marca
 * Evolli: pré-cabeçalho, a prévia do Portal (atalhos), o convite com o botão,
 * os selos de validade e uso único, os três passos, o link para copiar, o
 * aviso de segurança e a assinatura do RH da empresa.
 *
 * O link é um caminho do sistema com o marcador `MARCADOR_DA_URL`: o endereço
 * entra só no envio (`comEnderecoDoSistema`), como nos demais e-mails. O
 * token viaja no fragmento (`#/portal/ativar?token=`), que o navegador não
 * manda ao servidor. Sem imagem e sem rastreador.
 */
import {
  escaparHtml,
  MARCADOR_DA_URL,
  type EmailMontado,
} from "../email/modelo-email";

/** Cores da marca Evolli (e-mail não lê os tokens da interface). */
const AZUL = "#1d4ed8";
const AZUL_ESCURO = "#1e3a8a";
const AZUL_CLARO = "#eff6ff";
const TEXTO = "#1f2937";
const TEXTO_FRACO = "#6b7280";
const BORDA = "#e5e7eb";
const FUNDO = "#f3f4f6";

export interface DadosDoConvite {
  primeiroNome: string;
  empresa: string;
  token: string;
}

export function caminhoDaAtivacao(token: string): string {
  return `#/portal/ativar?token=${encodeURIComponent(token)}`;
}

export function assuntoDoConvite(
  primeiroNome: string,
  empresa: string,
): string {
  return `${primeiroNome}, a ${empresa} liberou seu acesso ao Portal do Colaborador`;
}

const PRE_CABECALHO =
  "Ative seu acesso em 3 passos. O link vale por 7 dias e só pode ser usado uma vez.";

const ATALHOS: readonly [string, string][] = [
  ["Holerite", "Seus holerites do mês"],
  ["Férias", "Saldo e pedidos"],
  ["Benefícios", "Os que você tem"],
  ["Pesquisas", "Sua opinião conta"],
];

const PASSOS: readonly [string, string][] = [
  ["Confirme o e-mail", "Pelo botão acima"],
  ["Informe seu CPF", "Para confirmar que é você"],
  ["Crie sua senha", "E entre no Portal"],
];

export function montarEmailDoConvite(d: DadosDoConvite): EmailMontado {
  const link = `${MARCADOR_DA_URL}/${caminhoDaAtivacao(d.token)}`;
  const nome = escaparHtml(d.primeiroNome);
  const empresa = escaparHtml(d.empresa);
  const atalhos = ATALHOS.map(
    ([titulo, sub]) =>
      `<tr><td style="padding:8px 12px;border-top:1px solid ${BORDA}"><p style="margin:0;font-size:14px;font-weight:bold;color:${TEXTO}">${escaparHtml(titulo)}</p><p style="margin:2px 0 0;font-size:12px;color:${TEXTO_FRACO}">${escaparHtml(sub)}</p></td></tr>`,
  ).join("");
  const passos = PASSOS.map(
    ([titulo, sub], i) =>
      `<tr><td width="36" valign="top" style="padding:8px 0"><span style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;background:${AZUL_CLARO};color:${AZUL};font-weight:bold;font-size:14px">${i + 1}</span></td><td style="padding:8px 0"><p style="margin:0;font-size:14px;font-weight:bold;color:${TEXTO}">${escaparHtml(titulo)}</p><p style="margin:2px 0 0;font-size:13px;color:${TEXTO_FRACO}">${escaparHtml(sub)}</p></td></tr>`,
  ).join("");
  const html = [
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escaparHtml(assuntoDoConvite(d.primeiroNome, d.empresa))}</title></head>`,
    `<body style="margin:0;padding:24px 12px;background:${FUNDO};font-family:Arial,Helvetica,sans-serif">`,
    `<div style="display:none;max-height:0;overflow:hidden">${escaparHtml(PRE_CABECALHO)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid ${BORDA};border-top:4px solid ${AZUL}">`,
    // Prévia do Portal: saudação e atalhos, como a pessoa vai ver.
    `<tr><td style="padding:24px 24px 0">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:280px;margin:0 auto;border:1px solid ${BORDA};background:#ffffff">`,
    `<tr><td style="padding:12px;background:${AZUL_ESCURO}"><p style="margin:0;font-size:15px;font-weight:bold;color:#ffffff">Olá, ${nome}</p><p style="margin:2px 0 0;font-size:12px;color:#dbeafe">${empresa}</p></td></tr>`,
    atalhos,
    "</table></td></tr>",
    `<tr><td style="padding:24px 24px 0">`,
    `<p style="margin:0 0 8px;font-size:12px;font-weight:bold;letter-spacing:0.08em;color:${AZUL}">PORTAL DO COLABORADOR</p>`,
    `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827">Seu acesso ao Portal está pronto</h1>`,
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:${TEXTO}">Olá, ${nome}! A ${empresa} liberou seu acesso ao Portal do Colaborador. Lá você consulta seus dados, holerites, férias e benefícios e responde às pesquisas da empresa.</p>`,
    `<p style="margin:8px 0 12px"><a href="${link}" style="display:inline-block;padding:12px 20px;background:${AZUL};color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px">Confirmar meu e-mail</a></p>`,
    `<p style="margin:0 0 24px;font-size:12px;color:${TEXTO_FRACO}"><span style="display:inline-block;padding:2px 8px;background:${AZUL_CLARO};color:${AZUL_ESCURO}">Vale por 7 dias</span> <span style="display:inline-block;padding:2px 8px;background:${AZUL_CLARO};color:${AZUL_ESCURO}">Uso único</span></p>`,
    `<p style="margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:0.08em;color:${AZUL}">COMO FUNCIONA</p>`,
    `<p style="margin:0 0 8px;font-size:16px;font-weight:bold;color:#111827">Três passos, menos de 2 minutos</p>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${passos}</table>`,
    `<p style="margin:16px 0 4px;font-size:13px;font-weight:bold;color:${TEXTO}">O botão não abriu?</p>`,
    `<p style="margin:0 0 4px;font-size:13px;color:${TEXTO_FRACO}">Copie e cole este endereço no navegador:</p>`,
    `<p style="margin:0 0 24px;font-size:12px;word-break:break-all;color:${AZUL}">${link}</p>`,
    "</td></tr>",
    `<tr><td style="padding:16px 24px;background:${FUNDO}">`,
    `<p style="margin:0 0 4px;font-size:13px;font-weight:bold;color:${TEXTO}">Não reconhece este convite?</p>`,
    `<p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:${TEXTO_FRACO}">Ignore esta mensagem. Nenhum dado é liberado sem a confirmação do seu CPF. Dúvidas sobre o Portal? Fale com o RH da sua empresa.</p>`,
    `<p style="margin:0;font-size:13px;font-weight:bold;color:${TEXTO}">RH da ${empresa}</p>`,
    "</td></tr>",
    `<tr><td style="padding:16px 24px;border-top:1px solid ${BORDA};font-size:12px;line-height:1.5;color:${TEXTO_FRACO}">Enviado pelo Evolli em nome da ${empresa}. Você recebeu este e-mail porque a ${empresa} cadastrou você no Evolli. Este é um e-mail automático: não é preciso responder.</td></tr>`,
    "</table></body></html>",
  ].join("");
  const texto = [
    PRE_CABECALHO,
    "",
    "PORTAL DO COLABORADOR",
    "Seu acesso ao Portal está pronto",
    "",
    `Olá, ${d.primeiroNome}! A ${d.empresa} liberou seu acesso ao Portal do Colaborador. Lá você consulta seus dados, holerites, férias e benefícios e responde às pesquisas da empresa.`,
    "",
    `Confirmar meu e-mail: ${link}`,
    "Vale por 7 dias · Uso único",
    "",
    "Como funciona — três passos, menos de 2 minutos:",
    ...PASSOS.map(([t, s], i) => `${i + 1}. ${t} — ${s}`),
    "",
    "Não reconhece este convite? Ignore esta mensagem. Nenhum dado é liberado sem a confirmação do seu CPF. Dúvidas sobre o Portal? Fale com o RH da sua empresa.",
    "",
    `RH da ${d.empresa}`,
    "--",
    `Enviado pelo Evolli em nome da ${d.empresa}. Este é um e-mail automático: não é preciso responder.`,
  ].join("\n");
  return { html, texto };
}
