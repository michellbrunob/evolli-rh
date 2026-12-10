/**
 * T224 — o e-mail do convite do Portal (D2). T244 — R-16 a R-24: a
 * estrutura do modelo de referência, com a marca Evolli: topo da marca em
 * degradê com anéis, o logo branco e o celular ilustrado (cabeçalho na cor
 * da marca, atalhos em cartões claros); pílula do Portal, título em duas
 * linhas, botão e selos no topo; os três passos em cartões; a caixa do
 * endereço para copiar; o aviso de segurança com escudo; a assinatura do RH
 * e o rodapé comum do Evolli.
 *
 * O link é um caminho do sistema com o marcador `MARCADOR_DA_URL`: o endereço
 * entra só no envio (`comEnderecoDoSistema`), como nos demais e-mails. O
 * token viaja no fragmento (`#/portal/ativar?token=`), que o navegador não
 * manda ao servidor. A única imagem é o logo do próprio sistema (T244 — D1);
 * sem rastreador.
 */
import {
  escaparHtml,
  MARCADOR_DA_URL,
  type EmailMontado,
} from "../email/modelo-email";
import {
  anoEmSaoPaulo,
  botao,
  documento,
  FONTE,
  logoDoEvolli,
  MARCA,
  rodapeDoEvolli,
} from "../email/moldura-da-marca";

export interface DadosDoConvite {
  primeiroNome: string;
  empresa: string;
  token: string;
  /** O ano do rodapé (padrão: o ano corrente em São Paulo). */
  ano?: number;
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

/** Os atalhos do celular ilustrado: ícone (texto), título, apoio e selo. */
const ATALHOS: readonly [string, string, string, string | null][] = [
  ["&#128196;", "Holerite", "Todo mês, com o PDF", "Novo"],
  ["&#127796;", "Férias", "Saldo e pedidos", null],
  ["&#11088;", "Benefícios", "Os que você tem", null],
  ["&#128172;", "Pesquisas", "Sua opinião conta", null],
];

const PASSOS: readonly [string, string][] = [
  ["Confirme o e-mail", "Pelo botão acima"],
  ["Informe seu CPF", "Para confirmar que é você"],
  ["Crie sua senha", "E entre no Portal"],
];

const TITULO_DOS_PASSOS = "Pronto em três passos rápidos";
const TEXTO_DO_CONVITE = (nome: string, empresa: string) =>
  `Olá, ${nome}! A ${empresa} liberou seu acesso ao Portal do Colaborador. Lá você consulta seus dados, holerites, férias e benefícios e responde às pesquisas da empresa.`;
const AVISO =
  "Ignore esta mensagem. Nenhum dado é liberado sem a confirmação do seu CPF.";
const DUVIDAS = "Dúvidas sobre o Portal? Fale com o RH da sua empresa.";

/** Anel decorativo (círculo concêntrico) em volta do celular. */
function anel(conteudo: string, espaco: number, opacidade: number): string {
  return `<div data-evolli="anel" style="display:inline-block;padding:${espaco}px;border-radius:999px;border:1px solid rgba(255,255,255,${opacidade})">${conteudo}</div>`;
}

/** R-16: o celular — cabeçalho na cor da marca e os atalhos em cartões. */
function celular(nome: string, empresa: string): string {
  const atalhos = ATALHOS.map(
    ([icone, titulo, sub, selo]) =>
      `<tr><td data-evolli="atalho" style="padding:4px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MARCA.cartao};border-radius:14px"><tr>` +
      `<td width="30" valign="middle" style="padding:9px 0 9px 10px"><div data-evolli="icone" style="width:30px;height:30px;line-height:30px;border-radius:9px;background-color:#ffffff;text-align:center;font-size:15px">${icone}</div></td>` +
      `<td valign="middle" style="padding:9px 8px;font-family:${FONTE};text-align:left"><div style="font-size:12px;line-height:15px;font-weight:bold;color:${MARCA.textoForte}">${titulo}</div><div style="font-size:10px;line-height:13px;color:${MARCA.textoFraco}">${sub}</div></td>` +
      `<td valign="middle" align="right" style="padding:9px 10px 9px 0;font-family:${FONTE}">${selo ? `<span style="display:inline-block;padding:2px 7px;border-radius:999px;background-color:${MARCA.principalClara};color:${MARCA.principal};font-size:9px;line-height:12px;font-weight:bold">${selo}</span>` : ""}</td>` +
      `</tr></table></td></tr>`,
  ).join("");
  return (
    `<table data-evolli="celular" role="presentation" width="220" cellpadding="0" cellspacing="0" border="0" style="width:220px;margin:0 auto;background-color:#ffffff;border-radius:32px"><tr><td style="padding:8px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">` +
    `<tr><td data-evolli="cabeca-celular" bgcolor="${MARCA.principal}" style="background-color:${MARCA.principal};background-image:linear-gradient(135deg,${MARCA.principal} 0%,#3b8fe0 100%);border-radius:24px 24px 0 0;padding:12px 16px 16px;font-family:${FONTE};text-align:left">` +
    `<div style="font-size:10px;line-height:12px;font-weight:bold;color:#ffffff">9:41</div>` +
    `<div style="padding-top:10px;font-size:17px;line-height:22px;font-weight:bold;color:#ffffff">Olá, ${nome}</div>` +
    `<div style="font-size:11px;line-height:15px;color:#e3eefb">${empresa}</div>` +
    `<span data-evolli="fim-cabeca-celular"></span></td></tr>` +
    `<tr><td style="padding:6px 6px 14px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${atalhos}</table>` +
    `</td></tr></table></td></tr></table><span data-evolli="fim-celular"></span>`
  );
}

/** R-19: os três passos em cartões, ligados por traço. */
function passos(): string {
  const cartao = ([titulo, sub]: readonly [string, string], i: number) =>
    `<td data-evolli="passo" class="ev-col" width="30%" valign="top"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MARCA.cartao};border-radius:16px"><tr><td align="center" style="padding:18px 10px;font-family:${FONTE}">` +
    `<div style="width:34px;height:34px;line-height:34px;margin:0 auto;border-radius:17px;text-align:center;font-size:15px;font-weight:bold;${i === 0 ? `background-color:${MARCA.principal};color:#ffffff` : `background-color:${MARCA.principalClara};color:${MARCA.principal}`}">${i + 1}</div>` +
    `<div style="padding-top:10px;font-size:14px;line-height:19px;font-weight:bold;color:${MARCA.textoForte}">${titulo}</div>` +
    `<div style="padding-top:2px;font-size:12px;line-height:17px;color:${MARCA.textoFraco}">${sub}</div>` +
    `</td></tr></table></td>`;
  const traco = `<td data-evolli="traco" class="ev-ocultar" width="5%" valign="middle"><div style="height:2px;background-color:${MARCA.principalClara};font-size:0;line-height:0">&nbsp;</div></td>`;
  return (
    `<table data-evolli="passos" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>` +
    PASSOS.map((p, i) => cartao(p, i)).join(traco) +
    `</tr></table><span data-evolli="fim-passos"></span>`
  );
}

export function montarEmailDoConvite(d: DadosDoConvite): EmailMontado {
  const ano = d.ano ?? anoEmSaoPaulo();
  const linkBruto = `${MARCADOR_DA_URL}/${caminhoDaAtivacao(d.token)}`;
  const link = escaparHtml(linkBruto);
  const nome = escaparHtml(d.primeiroNome);
  const empresa = escaparHtml(d.empresa);
  const motivo = `Enviado pelo Evolli em nome da ${d.empresa}. Você recebeu este e-mail porque a ${d.empresa} cadastrou você no Evolli.`;
  const rodape = rodapeDoEvolli(motivo, ano);
  const selo = (icone: string, texto: string) =>
    `<span style="display:inline-block;margin:0 4px 6px;padding:6px 12px;border-radius:999px;background-color:rgba(255,255,255,0.16);color:#ffffff;font-size:12px;line-height:16px"><span data-evolli="icone-selo">${icone}</span>&nbsp;${texto}</span>`;

  const topo =
    `<tr><td data-evolli="topo" class="ev-pad" align="center" bgcolor="${MARCA.principal}" style="padding:32px 32px 36px;background-color:${MARCA.principal};background-image:linear-gradient(135deg,${MARCA.principal} 0%,${MARCA.principalEscura} 100%);border-radius:24px 24px 0 0;font-family:${FONTE}">` +
    logoDoEvolli("branco", 108, true) +
    `<div style="height:28px;line-height:28px;font-size:0">&nbsp;</div>` +
    anel(anel(celular(nome, empresa), 12, 0.28), 14, 0.14) +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:28px auto 0"><tr><td style="padding:6px 14px;border-radius:999px;background-color:rgba(255,255,255,0.16);font-family:${FONTE};font-size:13px;line-height:18px;font-weight:bold;color:#ffffff">Portal do Colaborador</td></tr></table>` +
    `<h1 class="ev-h1" style="margin:16px 0 0;font-family:${FONTE};font-size:38px;line-height:44px;font-weight:normal;letter-spacing:-1.4px;color:#ffffff;text-align:center">Seu acesso ao<br>Portal do Colaborador</h1>` +
    `<p style="margin:14px auto 0;max-width:460px;font-size:16px;line-height:26px;color:#e3eefb;text-align:center">${escaparHtml(TEXTO_DO_CONVITE(d.primeiroNome, d.empresa))}</p>` +
    `<div style="margin:24px 0 0">${botao("Confirmar meu e-mail", link, { fundo: "#ffffff", cor: MARCA.principalEscura, seta: "simples" })}</div>` +
    `<p data-evolli="selos" style="margin:16px 0 0;text-align:center">${selo("&#9719;", "Vale por 7 dias")}${selo("&#10003;", "Uso único")}<span data-evolli="fim-selos"></span></p>` +
    `<span data-evolli="fim-topo"></span></td></tr>`;

  const comoFunciona =
    `<tr><td class="ev-pad" style="padding:36px 32px 0;font-family:${FONTE}" align="center">` +
    `<div style="font-size:11px;line-height:14px;letter-spacing:1.6px;font-weight:bold;color:${MARCA.principal}">COMO FUNCIONA</div>` +
    `<h2 class="ev-h2" style="margin:10px 0 20px;font-family:${FONTE};font-size:24px;line-height:30px;font-weight:normal;letter-spacing:-0.6px;color:${MARCA.textoForte}">${TITULO_DOS_PASSOS}</h2>` +
    passos() +
    `</td></tr>`;

  const copiar =
    `<tr><td data-evolli="copiar" class="ev-pad" style="padding:24px 32px 0;font-family:${FONTE}">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${MARCA.borda};border-radius:14px"><tr><td style="padding:14px 16px;font-family:${FONTE}">` +
    `<div style="font-size:11px;line-height:14px;letter-spacing:1.4px;font-weight:bold;color:${MARCA.textoFraco}">O BOTÃO NÃO ABRIU?</div>` +
    `<p style="margin:4px 0 6px;font-size:13px;line-height:18px;color:${MARCA.texto}">Copie e cole este endereço no navegador:</p>` +
    `<p style="margin:0;font-size:12px;line-height:18px;word-break:break-all;color:${MARCA.principal}">${link}</p>` +
    `</td></tr></table><span data-evolli="fim-copiar"></span></td></tr>`;

  const aviso =
    `<tr><td data-evolli="aviso" class="ev-pad" style="padding:20px 32px 0;font-family:${FONTE}">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MARCA.cartao};border-radius:14px"><tr>` +
    `<td width="40" valign="top" style="padding:14px 0 14px 16px"><div data-evolli="escudo" style="width:32px;height:32px;line-height:32px;border-radius:16px;background-color:#ffffff;text-align:center;font-size:16px">&#128737;</div></td>` +
    `<td valign="top" style="padding:14px 16px 14px 12px;font-family:${FONTE}"><div style="font-size:14px;line-height:19px;font-weight:bold;color:${MARCA.textoForte}">Não reconhece este convite?</div><div style="padding-top:2px;font-size:13px;line-height:19px;color:${MARCA.texto}">${escaparHtml(AVISO)}</div></td>` +
    `</tr></table><span data-evolli="fim-aviso"></span></td></tr>`;

  const assinatura =
    `<tr><td class="ev-pad" style="padding:28px 32px 0;font-family:${FONTE}"><p style="margin:0;font-size:14px;line-height:21px;color:${MARCA.texto}">${escaparHtml(DUVIDAS)}</p></td></tr>` +
    `<tr><td data-evolli="assinatura" class="ev-pad" style="padding:16px 32px 36px;font-family:${FONTE}"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
    `<td valign="middle" style="padding-right:12px"><div style="width:40px;height:40px;line-height:40px;border-radius:20px;background-color:${MARCA.principalClara};color:${MARCA.principal};text-align:center;font-family:${FONTE};font-size:14px;font-weight:bold">${escaparHtml(iniciaisDaEmpresa(d.empresa))}</div></td>` +
    `<td valign="middle" style="font-family:${FONTE}"><div style="font-size:15px;line-height:20px;font-weight:bold;color:${MARCA.textoForte}">RH da ${empresa}</div><div style="font-size:13px;line-height:18px;color:${MARCA.textoFraco}">Enviado pelo Evolli</div></td>` +
    `</tr></table><span data-evolli="fim-assinatura"></span></td></tr>`;

  const html = documento({
    titulo: assuntoDoConvite(d.primeiroNome, d.empresa),
    preCabecalho: PRE_CABECALHO,
    cartao: topo + comoFunciona + copiar + aviso + assinatura,
    rodape: rodape.html,
  });

  const texto = [
    "PORTAL DO COLABORADOR",
    "Seu acesso ao Portal do Colaborador",
    "",
    TEXTO_DO_CONVITE(d.primeiroNome, d.empresa),
    "",
    `Confirmar meu e-mail: ${linkBruto}`,
    "Vale por 7 dias · Uso único",
    "",
    `Como funciona — ${TITULO_DOS_PASSOS.toLowerCase()}:`,
    ...PASSOS.map(([t, s], i) => `${i + 1}. ${t} — ${s}`),
    "",
    "O botão não abriu? Copie e cole este endereço no navegador:",
    linkBruto,
    "",
    `Não reconhece este convite? ${AVISO}`,
    "",
    DUVIDAS,
    "",
    `RH da ${d.empresa}`,
    "Enviado pelo Evolli",
    "",
    ...rodape.texto,
  ].join("\n");
  return { html, texto };
}
