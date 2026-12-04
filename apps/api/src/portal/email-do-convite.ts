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

/** Iniciais da empresa para o avatar da assinatura (só letras; sem letra, "RH"). */
export function iniciaisDaEmpresa(nome: string): string {
  const partes = nome
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}]/gu, ""))
    .filter(Boolean);
  if (partes.length === 0) return "RH";
  const primeira = partes[0]!.charAt(0);
  const ultima = partes.length > 1 ? partes[partes.length - 1]!.charAt(0) : "";
  return `${primeira}${ultima}`.toLocaleUpperCase("pt-BR");
}

const PRE_CABECALHO =
  "Ative seu acesso em 3 passos. O link vale por 7 dias e só pode ser usado uma vez.";

/**
 * Os atalhos do celular ilustrado, um por linha: ícone (entidade de texto,
 * sem imagem), título, linha de apoio e selo.
 */
const ATALHOS: readonly [string, string, string, string | null][] = [
  ["&#9636;", "Holerite", "Todo mês, com o PDF", "Novo"],
  ["&#9992;", "Férias", "Saldo e pedidos", null],
  ["&#9733;", "Benefícios", "Os que você tem", null],
  ["&#10003;", "Pesquisas", "Sua opinião conta", null],
];

const PASSOS: readonly [string, string][] = [
  ["Confirme o e-mail", "Pelo botão acima"],
  ["Informe seu CPF", "Para confirmar que é você"],
  ["Crie sua senha", "E entre no Portal"],
];

/** Anel decorativo (círculo concêntrico) em volta do celular. */
function anel(conteudo: string, espaco: number, opacidade: number): string {
  return `<div data-evolli="anel" style="display:inline-block;padding:${espaco}px;border-radius:999px;border:1px solid rgba(255,255,255,${opacidade})">${conteudo}</div>`;
}

/** T226 — D5: o que é o Evolli, no rodapé (texto próprio). */
const SOBRE_O_EVOLLI =
  "Evolli: RH e departamento pessoal da sua empresa num lugar só.";
const LGPD =
  "Seus dados são tratados pela sua empresa conforme a LGPD (Lei 13.709/2018).";

/**
 * T226 — D5: o rodapé do convite — o bloco do Evolli (o sistema, o botão
 * para acessar e a LGPD), em nome de quem o e-mail sai, o motivo do
 * recebimento e o ano. Sem redes sociais, telefone ou selos de terceiros.
 */
function rodapeDoEvolli(empresaBruta: string, ano: number): string {
  const empresa = escaparHtml(empresaBruta);
  const acessar = `${MARCADOR_DA_URL}/#/`;
  return (
    `<tr><td data-evolli="rodape" style="padding:20px 24px;border-top:1px solid ${BORDA};background:${FUNDO};font-size:12px;line-height:1.5;color:${TEXTO_FRACO}">` +
    `<p style="margin:0 0 4px;font-size:14px;font-weight:bold;color:${TEXTO}">Evolli</p>` +
    `<p style="margin:0 0 12px">${escaparHtml(SOBRE_O_EVOLLI)}</p>` +
    `<p style="margin:0 0 12px"><a href="${acessar}" style="color:${AZUL};font-weight:bold;text-decoration:none">Acessar o Evolli &rarr;</a></p>` +
    `<p style="margin:0 0 12px">${escaparHtml(LGPD)}</p>` +
    `<p style="margin:0 0 4px">Enviado pelo Evolli em nome da ${empresa}. Você recebeu este e-mail porque a ${empresa} cadastrou você no Evolli. Este é um e-mail automático: não é preciso responder.</p>` +
    `<p style="margin:0">&copy; ${ano} Evolli</p>` +
    `<span data-evolli="fim-rodape"></span></td></tr>`
  );
}

function rodapeEmTexto(empresa: string, ano: number): string[] {
  return [
    "--",
    "Evolli",
    SOBRE_O_EVOLLI,
    `Acessar o Evolli: ${MARCADOR_DA_URL}/#/`,
    LGPD,
    `Enviado pelo Evolli em nome da ${empresa}. Você recebeu este e-mail porque a ${empresa} cadastrou você no Evolli. Este é um e-mail automático: não é preciso responder.`,
    `© ${ano} Evolli`,
  ];
}

/** O ano de hoje em São Paulo. */
function anoAtual(): number {
  return Number(
    new Date()
      .toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
      .slice(0, 4),
  );
}

export function montarEmailDoConvite(d: DadosDoConvite): EmailMontado {
  const ano = anoAtual();
  const link = `${MARCADOR_DA_URL}/${caminhoDaAtivacao(d.token)}`;
  const nome = escaparHtml(d.primeiroNome);
  const empresa = escaparHtml(d.empresa);
  // Um atalho por linha, com ícone em quadro tingido.
  const atalhos = ATALHOS.map(
    ([icone, titulo, sub, selo]) =>
      `<tr><td data-evolli="atalho" style="padding:3px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid ${BORDA};border-radius:10px"><tr>` +
      `<td width="40" valign="middle" style="padding:8px 0 8px 8px"><span data-evolli="icone" style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;border-radius:8px;background:${AZUL_CLARO};color:${AZUL};font-size:14px">${icone}</span></td>` +
      `<td valign="middle" style="padding:8px"><p style="margin:0;font-size:13px;font-weight:bold;color:${TEXTO}">${escaparHtml(titulo)}${selo ? ` <span style="display:inline-block;padding:0 6px;border-radius:999px;font-size:10px;font-weight:bold;background:${AZUL};color:#ffffff">${escaparHtml(selo)}</span>` : ""}</p><p style="margin:2px 0 0;font-size:11px;color:${TEXTO_FRACO}">${escaparHtml(sub)}</p></td>` +
      `</tr></table></td></tr>`,
  ).join("");
  const celular =
    `<table data-evolli="celular" role="presentation" width="210" cellpadding="0" cellspacing="0" style="width:210px;margin:0 auto;background:#0f172a;border-radius:30px">` +
    `<tr><td style="padding:10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FUNDO};border-radius:24px">` +
    `<tr><td style="padding:10px 16px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:11px;font-weight:bold;color:${TEXTO}">9:41</td><td align="right"><span style="display:inline-block;width:44px;height:6px;border-radius:999px;background:#cbd5e1"></span></td></tr></table></td></tr>` +
    `<tr><td style="padding:10px 14px 4px" align="left"><p style="margin:0;font-size:16px;font-weight:bold;color:#111827">Olá, ${nome}</p><p style="margin:2px 0 0;font-size:12px;color:${TEXTO_FRACO}">${empresa}</p></td></tr>` +
    `<tr><td style="padding:6px 10px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${atalhos}</table></td></tr>` +
    `</table></td></tr></table><span data-evolli="fim-celular"></span>`;
  // Os 3 passos numa linha: círculos numerados ligados por traço.
  const circulo = (i: number) =>
    `<td data-evolli="passo"${i === 0 ? ' data-destaque="sim"' : ""} width="28%" align="center" valign="top"><span style="display:inline-block;width:32px;height:32px;line-height:32px;border-radius:999px;text-align:center;font-weight:bold;font-size:14px;${i === 0 ? `background:${AZUL};color:#ffffff` : `background:${AZUL_CLARO};color:${AZUL}`}">${i + 1}</span></td>`;
  const traco = `<td data-evolli="traco" width="8%" valign="top" style="padding-top:15px"><div style="height:2px;background:#bfdbfe;font-size:0;line-height:0">&nbsp;</div></td>`;
  const passos =
    `<table data-evolli="passos" role="presentation" width="100%" cellpadding="0" cellspacing="0">` +
    `<tr>${circulo(0)}${traco}${circulo(1)}${traco}${circulo(2)}</tr>` +
    `<tr>${PASSOS.map(
      ([titulo, sub], i) =>
        `${i > 0 ? "<td></td>" : ""}<td align="center" valign="top" style="padding:8px 4px 0"><p style="margin:0;font-size:13px;font-weight:bold;color:${TEXTO}">${escaparHtml(titulo)}</p><p style="margin:2px 0 0;font-size:12px;color:${TEXTO_FRACO}">${escaparHtml(sub)}</p></td>`,
    ).join("")}</tr></table><span data-evolli="fim-passos"></span>`;
  const selo = (icone: string, texto: string) =>
    `<span style="display:inline-block;margin:0 4px 4px 0;padding:4px 10px;border-radius:999px;background:${AZUL_CLARO};color:${AZUL_ESCURO}"><span data-evolli="icone-selo" style="color:${AZUL}">${icone}</span> ${texto}</span>`;
  const html = [
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escaparHtml(assuntoDoConvite(d.primeiroNome, d.empresa))}</title></head>`,
    `<body style="margin:0;padding:24px 12px;background:${FUNDO};font-family:Arial,Helvetica,sans-serif">`,
    `<div style="display:none;max-height:0;overflow:hidden">${escaparHtml(PRE_CABECALHO)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid ${BORDA};border-radius:16px;overflow:hidden">`,
    // Bloco colorido da marca: os anéis com o celular ilustrado (só HTML, sem
    // imagem) e, embaixo, o convite com o botão.
    `<tr><td data-evolli="topo" align="center" style="padding:24px 16px 28px;background:${AZUL_ESCURO};background-image:linear-gradient(160deg,${AZUL_ESCURO} 0%,${AZUL} 100%);overflow:hidden">`,
    `<p style="margin:0 0 16px;font-size:18px;font-weight:bold;letter-spacing:0.02em;color:#ffffff">Evolli</p>`,
    anel(anel(celular, 10, 0.22), 10, 0.12),
    `<p style="margin:24px 0 8px;font-size:12px;font-weight:bold;letter-spacing:0.08em;color:#bfdbfe">PORTAL DO COLABORADOR</p>`,
    `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#ffffff">Seu acesso ao Portal está pronto</h1>`,
    `<p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#dbeafe">Olá, ${nome}! A ${empresa} liberou seu acesso ao Portal do Colaborador. Lá você consulta seus dados, holerites, férias e benefícios e responde às pesquisas da empresa.</p>`,
    `<p style="margin:0"><a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#ffffff;color:${AZUL_ESCURO};text-decoration:none;font-weight:bold;font-size:15px">Confirmar meu e-mail &rarr;</a></p>`,
    `<span data-evolli="fim-topo"></span></td></tr>`,
    `<tr><td style="padding:24px 24px 0">`,
    `<p data-evolli="selos" style="margin:0 0 24px;font-size:12px" align="center">${selo("&#9719;", "Vale por 7 dias")}${selo("&#10003;", "Uso único")}<span data-evolli="fim-selos"></span></p>`,
    `<p style="margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:0.08em;color:${AZUL}" align="center">COMO FUNCIONA</p>`,
    `<p style="margin:0 0 16px;font-size:16px;font-weight:bold;color:#111827" align="center">Três passos, menos de 2 minutos</p>`,
    passos,
    `<p style="margin:24px 0 4px;font-size:13px;font-weight:bold;color:${TEXTO}">O botão não abriu?</p>`,
    `<p style="margin:0 0 4px;font-size:13px;color:${TEXTO_FRACO}">Copie e cole este endereço no navegador:</p>`,
    `<p style="margin:0 0 24px;font-size:12px;word-break:break-all;color:${AZUL}">${link}</p>`,
    "</td></tr>",
    `<tr><td data-evolli="aviso" style="padding:16px 24px;background:${FUNDO}">`,
    `<p style="margin:0 0 4px;font-size:13px;font-weight:bold;color:${TEXTO}">Não reconhece este convite?</p>`,
    `<p style="margin:0;font-size:13px;line-height:1.5;color:${TEXTO_FRACO}">Ignore esta mensagem. Nenhum dado é liberado sem a confirmação do seu CPF.</p>`,
    `<span data-evolli="fim-aviso"></span></td></tr>`,
    `<tr><td style="padding:20px 24px 8px"><p style="margin:0;font-size:14px;color:${TEXTO}">Dúvidas sobre o Portal? Fale com o RH da sua empresa.</p></td></tr>`,
    `<tr><td data-evolli="assinatura" style="padding:8px 24px 20px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>`,
    `<td width="44" valign="middle"><span style="display:inline-block;width:36px;height:36px;line-height:36px;border-radius:999px;text-align:center;background:${AZUL_CLARO};color:${AZUL_ESCURO};font-weight:bold;font-size:13px">${escaparHtml(iniciaisDaEmpresa(d.empresa))}</span></td>`,
    `<td valign="middle"><p style="margin:0;font-size:14px;font-weight:bold;color:${TEXTO}">RH da ${empresa}</p><p style="margin:2px 0 0;font-size:12px;color:${TEXTO_FRACO}">Enviado pelo Evolli</p></td>`,
    `</tr></table><span data-evolli="fim-assinatura"></span></td></tr>`,
    rodapeDoEvolli(d.empresa, ano),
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
    "Não reconhece este convite? Ignore esta mensagem. Nenhum dado é liberado sem a confirmação do seu CPF.",
    "",
    "Dúvidas sobre o Portal? Fale com o RH da sua empresa.",
    "",
    `RH da ${d.empresa}`,
    "Enviado pelo Evolli",
    ...rodapeEmTexto(d.empresa, ano),
  ].join("\n");
  return { html, texto };
}
