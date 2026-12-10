/**
 * T244 — R-01 a R-15: as boas-vindas da conta do painel (RH, DP, gestor…).
 * Um só modelo para as duas formas de criar a conta:
 *
 * - convite (T226 — D6): o botão leva à tela de criar a senha (7 dias, uso
 *   único), com os selos e o endereço para copiar;
 * - conta criada já com senha (D3): o botão leva à tela de entrada, sem
 *   link de senha nem selos de validade.
 *
 * A ordem segue o modelo de referência; textos, marca e logo são do Evolli.
 * Sem números de marketing nem selos de certificação (R-07, R-08).
 */
import {
  escaparHtml,
  MARCADOR_DA_URL,
  type EmailMontado,
} from "./modelo-email";
import {
  anoEmSaoPaulo,
  botao,
  documento,
  FONTE,
  logoDoEvolli,
  MARCA,
  rodapeDoEvolli,
} from "./moldura-da-marca";

export interface DadosDasBoasVindas {
  /** O nome de exibição da conta (D2), se houver. */
  nome: string | null;
  /** A empresa da conta, ou `null` para conta sem empresa. */
  empresa: string | null;
  /** O papel, já em texto ("RH", "Gestor"...). */
  papel: string;
  acesso: { tipo: "convite"; token: string } | { tipo: "senha" };
  /** O ano do rodapé (padrão: o ano corrente em São Paulo). */
  ano?: number;
}

/** O primeiro nome, ou `null` se não houver nome. */
export function primeiroNomeDe(nome: string | null | undefined): string | null {
  const primeiro = (nome ?? "").trim().split(/\s+/)[0] ?? "";
  return primeiro === "" ? null : primeiro;
}

/** R-12: com nome, a saudação; sem nome, a forma de antes (T226 — D6). */
export function assuntoDasBoasVindas(
  nome: string | null,
  empresa: string | null,
): string {
  const primeiro = primeiroNomeDe(nome);
  if (primeiro) return `Boas-vindas ao Evolli, ${primeiro}`;
  return empresa
    ? `Sua conta no Evolli para a ${empresa} está pronta`
    : "Sua conta no Evolli está pronta";
}

/** O caminho da tela de senha do convite (o mesmo da redefinição). */
function caminhoDoConvite(token: string): string {
  return `#/redefinir-senha?token=${encodeURIComponent(token)}&convite=1`;
}

const MENU_DA_TELA = [
  "Início",
  "Colaboradores",
  "Escala",
  "Férias",
  "Pesquisas",
] as const;
const BLOCOS_DA_TELA = ["Colaboradores", "Férias", "Solicitações"] as const;

const SELOS_DE_SEGURANCA: readonly [string, string][] = [
  ["LGPD", "Lei 13.709"],
  ["Senha", "pessoal"],
  ["Acesso", "por perfil"],
  ["Ações", "registradas"],
];

const MODULOS: readonly [string, string, string][] = [
  ["&#128101;", "Colaboradores", "Ficha, documentos e histórico"],
  ["&#128197;", "Escala de trabalho", "Jornadas, ausências e feriados"],
  ["&#127796;", "Férias", "Pedidos, aprovação e saldo"],
  ["&#128241;", "Portal do colaborador", "Holerites, mural e pedidos"],
  ["&#128202;", "Pesquisas", "Clima, eNPS e questionários prontos"],
  ["&#128270;", "Recrutamento", "Vagas, candidatos e carreiras"],
];

const SEGURANCA_TITULO = "Seus dados e os do time, protegidos";
const SEGURANCA_TEXTO =
  "Cada pessoa entra com a própria senha e vê só o que o perfil dela permite. As ações importantes ficam registradas, e os dados pessoais são tratados conforme a LGPD.";
const MODULOS_TITULO = "O dia a dia do RH, organizado";
const DUVIDA =
  "Ficou com alguma dúvida? Abra um chamado no Suporte, dentro do Evolli: a nossa equipe responde por lá.";

/** R-05: a prévia da tela inicial, só em HTML. */
function prevDaTela(primeiro: string | null): string {
  const saudacao = primeiro ? `Olá, ${escaparHtml(primeiro)}` : "Olá!";
  const menu = MENU_DA_TELA.map(
    (item, i) =>
      `<tr><td style="padding:6px 10px;border-radius:8px;font-size:12px;line-height:16px;${i === 0 ? `background-color:${MARCA.principalClara};color:${MARCA.principal};font-weight:bold` : `color:${MARCA.texto}`}">${item}</td></tr>`,
  ).join("");
  const blocos = BLOCOS_DA_TELA.map(
    (b) =>
      `<td width="33%" valign="top" style="padding:0 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MARCA.cartao};border-radius:10px"><tr><td style="padding:12px 10px;font-family:${FONTE}">` +
      `<div style="font-size:11px;line-height:14px;color:${MARCA.textoFraco}">${b}</div>` +
      `<div style="margin-top:8px;height:8px;width:60%;border-radius:4px;background-color:${MARCA.principal};font-size:0;line-height:0">&nbsp;</div>` +
      `<div style="margin-top:6px;height:6px;width:85%;border-radius:3px;background-color:${MARCA.borda};font-size:0;line-height:0">&nbsp;</div>` +
      `</td></tr></table></td>`,
  ).join("");
  return (
    `<tr><td data-evolli="tela" class="ev-pad" style="padding:36px 40px 0">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#ffffff;border:1px solid ${MARCA.borda};border-bottom:0;border-radius:16px 16px 0 0">` +
    `<tr><td colspan="2" style="padding:10px 14px;border-bottom:1px solid ${MARCA.borda};font-size:0;line-height:0">` +
    ["#f87171", "#fbbf24", "#34d399"]
      .map(
        (c) =>
          `<span style="display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:4px;background-color:${c}"></span>`,
      )
      .join("") +
    `</td></tr><tr>` +
    `<td class="ev-ocultar" width="130" valign="top" style="padding:12px 8px;border-right:1px solid ${MARCA.borda};font-family:${FONTE}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${menu}</table></td>` +
    `<td valign="top" style="padding:14px 12px 20px;font-family:${FONTE}">` +
    `<div style="padding:0 4px;font-size:15px;line-height:20px;font-weight:bold;color:${MARCA.textoForte}">${saudacao}</div>` +
    `<div style="padding:2px 4px 12px;font-size:12px;line-height:16px;color:${MARCA.textoFraco}">Resumo de hoje</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${blocos}</tr></table>` +
    `</td></tr></table><span data-evolli="fim-tela"></span></td></tr>`
  );
}

function seloCircular([titulo, sub]: readonly [string, string]): string {
  return (
    `<td data-evolli="selo-circular" width="50%" align="center" valign="middle" style="padding:0 4px">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="96" height="96" style="width:96px;height:96px;border-radius:48px;border:5px solid ${MARCA.principalClara};background-color:#ffffff"><tr><td align="center" valign="middle" style="font-family:${FONTE}">` +
    `<div style="font-size:14px;line-height:18px;font-weight:bold;color:${MARCA.textoForte}">${titulo}</div>` +
    `<div style="font-size:10px;line-height:13px;color:${MARCA.textoFraco}">${sub}</div>` +
    `</td></tr></table></td>`
  );
}

function blocoDeSeguranca(): string {
  const metade = (par: readonly [string, string][]) =>
    `<td class="ev-metade" width="50%" valign="middle"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${par.map(seloCircular).join("")}</tr></table></td>`;
  return (
    `<tr><td data-evolli="seguranca" class="ev-pad-caixa" style="padding:40px 28px 8px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MARCA.cartao};border-radius:20px"><tr><td class="ev-pad" style="padding:32px 28px 28px;font-family:${FONTE}">` +
    `<div style="font-size:11px;line-height:14px;letter-spacing:1.6px;color:${MARCA.textoFraco};font-weight:bold">SEGURANÇA</div>` +
    `<h2 class="ev-h2" style="margin:12px 0 0;font-family:${FONTE};font-size:26px;line-height:32px;font-weight:normal;letter-spacing:-0.8px;color:${MARCA.textoForte}">${SEGURANCA_TITULO}</h2>` +
    `<p style="margin:14px 0 0;font-size:15px;line-height:24px;color:${MARCA.texto}">${SEGURANCA_TEXTO}</p>` +
    `<p style="margin:14px 0 0;font-size:14px;line-height:20px;font-weight:bold"><a href="${MARCADOR_DA_URL}/#/privacidade" style="color:${MARCA.principal};text-decoration:none">Ver a política de privacidade&nbsp;&rarr;</a></p>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px"><tr>${metade(SELOS_DE_SEGURANCA.slice(0, 2))}${metade(SELOS_DE_SEGURANCA.slice(2))}</tr></table>` +
    `</td></tr></table><span data-evolli="fim-seguranca"></span></td></tr>`
  );
}

function blocoDeModulos(): string {
  const cartao = (
    [icone, nome, sub]: readonly [string, string, string],
    i: number,
  ) =>
    `<td data-evolli="modulo" class="ev-col" width="50%" valign="top" style="padding:${i % 2 === 0 ? "0 6px 12px 0" : "0 0 12px 6px"}">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MARCA.cartao};border-radius:16px"><tr><td style="padding:18px;font-family:${FONTE}">` +
    `<div style="width:40px;height:40px;line-height:40px;border-radius:12px;background-color:#ffffff;text-align:center;font-size:20px">${icone}</div>` +
    `<div style="padding-top:12px;font-size:16px;line-height:22px;font-weight:bold;color:${MARCA.textoForte}">${nome}</div>` +
    `<div style="padding-top:4px;font-size:13px;line-height:19px;color:${MARCA.textoFraco}">${sub}</div>` +
    `</td></tr></table></td>`;
  const linhas: string[] = [];
  for (let i = 0; i < MODULOS.length; i += 2) {
    linhas.push(
      `<tr>${cartao(MODULOS[i]!, i)}${MODULOS[i + 1] ? cartao(MODULOS[i + 1]!, i + 1) : ""}</tr>`,
    );
  }
  return (
    `<tr><td data-evolli="modulos" class="ev-pad" style="padding:44px 40px 8px;font-family:${FONTE}">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:6px 14px;border:1px solid ${MARCA.borda};border-radius:999px;font-family:${FONTE};font-size:13px;line-height:18px;font-weight:bold;color:${MARCA.textoForte}">O que você encontra no Evolli</td></tr></table>` +
    `<h2 class="ev-h2" style="margin:16px 0 0;font-family:${FONTE};font-size:28px;line-height:34px;font-weight:normal;letter-spacing:-1px;color:${MARCA.textoForte}">${MODULOS_TITULO}</h2>` +
    `<p style="margin:10px 0 22px;font-size:15px;line-height:24px;color:${MARCA.texto}">Alguns módulos para começar:</p>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhas.join("")}</table>` +
    `<span data-evolli="fim-modulos"></span></td></tr>`
  );
}

function blocoDeFechamento(empresa: string | null): string {
  const sub = empresa ? `Em nome da ${escaparHtml(empresa)}` : "Evolli";
  const duvida = escaparHtml(DUVIDA).replace(
    "Suporte",
    `<a href="${MARCADOR_DA_URL}/#/suporte" style="color:${MARCA.principal};font-weight:bold;text-decoration:none">Suporte</a>`,
  );
  return (
    `<tr><td data-evolli="fechamento" class="ev-pad" style="padding:36px 40px 40px;font-family:${FONTE}">` +
    `<p style="margin:0;font-size:15px;line-height:24px;color:${MARCA.texto}">${duvida}</p>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px"><tr>` +
    `<td valign="middle" style="padding-right:12px"><div style="width:40px;height:40px;line-height:40px;border-radius:20px;background-color:${MARCA.principal};color:#ffffff;text-align:center;font-family:${FONTE};font-size:16px;font-weight:bold">E</div></td>` +
    `<td valign="middle" style="font-family:${FONTE}"><div style="font-size:15px;line-height:20px;font-weight:bold;color:${MARCA.textoForte}">Equipe Evolli</div><div style="font-size:13px;line-height:18px;color:${MARCA.textoFraco}">${sub}</div></td>` +
    `</tr></table><span data-evolli="fim-fechamento"></span></td></tr>`
  );
}

export function montarBoasVindasDaConta(d: DadosDasBoasVindas): EmailMontado {
  const ano = d.ano ?? anoEmSaoPaulo();
  const primeiro = primeiroNomeDe(d.nome);
  const convite = d.acesso.tipo === "convite";
  const linkBruto =
    d.acesso.tipo === "convite"
      ? `${MARCADOR_DA_URL}/${caminhoDoConvite(d.acesso.token)}`
      : `${MARCADOR_DA_URL}/#/`;
  const link = escaparHtml(linkBruto);
  const rotulo = convite ? "Criar minha senha" : "Acessar o Evolli";
  const quem = d.empresa
    ? `A ${d.empresa} criou uma conta para você com o perfil ${d.papel}.`
    : `Uma conta no Evolli foi criada para você com o perfil ${d.papel}.`;
  const subtitulo = convite
    ? `${quem} Crie sua própria senha para entrar: só você vai conhecê-la.`
    : `${quem} Entre com este e-mail e a senha que você recebeu de quem criou a conta.`;
  const preCabecalho = convite
    ? "Sua conta está pronta. Crie sua senha para entrar: o link vale 7 dias."
    : "Sua conta está pronta. Veja por onde começar no Evolli.";
  const titulo = primeiro
    ? `Boas-vindas ao Evolli,<br><span style="color:${MARCA.principal}">${escaparHtml(primeiro)}</span>`
    : `Boas-vindas<br>ao <span style="color:${MARCA.principal}">Evolli</span>`;
  const tituloTexto = primeiro
    ? `Boas-vindas ao Evolli, ${primeiro}`
    : "Boas-vindas ao Evolli";
  const motivo = d.empresa
    ? `Você recebeu este e-mail porque a ${d.empresa} criou uma conta para você no Evolli. Ele é enviado uma única vez.`
    : "Você recebeu este e-mail porque uma conta foi criada para você no Evolli. Ele é enviado uma única vez.";
  const rodape = rodapeDoEvolli(motivo, ano);
  const selo = (icone: string, texto: string) =>
    `<span style="display:inline-block;margin:0 4px 6px;padding:5px 12px;border-radius:999px;background-color:#ffffff;color:${MARCA.texto};font-size:12px;line-height:16px"><span style="color:${MARCA.principal}">${icone}</span>&nbsp;${texto}</span>`;

  const topo =
    `<tr><td data-evolli="topo" bgcolor="${MARCA.topo}" style="background-color:${MARCA.topo};border-radius:24px 24px 0 0">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">` +
    `<tr><td class="ev-pad" align="center" style="padding:36px 40px 0;font-family:${FONTE}">` +
    logoDoEvolli("cor", 120, true) +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:36px auto 0"><tr><td style="background-color:#ffffff;border-radius:999px;padding:7px 14px 7px 12px;font-family:${FONTE};font-size:13px;line-height:18px;font-weight:bold;color:${MARCA.textoForte}"><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background-color:${MARCA.verde};margin-right:8px;vertical-align:1px"></span>Sua conta está pronta</td></tr></table>` +
    `<h1 class="ev-h1" style="margin:18px 0 0;font-family:${FONTE};font-size:44px;line-height:50px;font-weight:normal;letter-spacing:-2px;color:${MARCA.textoForte};text-align:center">${titulo}</h1>` +
    `<p style="margin:14px auto 0;max-width:460px;font-size:16px;line-height:26px;color:${MARCA.texto};text-align:center">${escaparHtml(subtitulo)}</p>` +
    `<div data-evolli="botao" style="margin:26px 0 0">${botao(rotulo, link, { fundo: MARCA.principal, cor: "#ffffff", seta: "circulo" })}<span data-evolli="fim-botao"></span></div>` +
    (convite
      ? `<p data-evolli="selos" style="margin:16px 0 0;text-align:center">${selo("&#9719;", "Vale 7 dias")}${selo("&#10003;", "Uso único")}<span data-evolli="fim-selos"></span></p>`
      : "") +
    `</td></tr>` +
    prevDaTela(primeiro) +
    `</table><span data-evolli="fim-topo"></span></td></tr>`;

  const copiar = convite
    ? `<tr><td data-evolli="copiar" class="ev-pad" style="padding:28px 40px 0;font-family:${FONTE}">` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${MARCA.borda};border-radius:14px"><tr><td style="padding:14px 16px;font-family:${FONTE}">` +
      `<p style="margin:0;font-size:13px;line-height:18px;font-weight:bold;color:${MARCA.textoForte}">O botão não abriu?</p>` +
      `<p style="margin:2px 0 6px;font-size:13px;line-height:18px;color:${MARCA.textoFraco}">Copie e cole este endereço no navegador:</p>` +
      `<p style="margin:0;font-size:12px;line-height:18px;word-break:break-all;color:${MARCA.principal}">${link}</p>` +
      `</td></tr></table><span data-evolli="fim-copiar"></span></td></tr>`
    : "";

  const html = documento({
    titulo: assuntoDasBoasVindas(d.nome, d.empresa),
    preCabecalho,
    cartao:
      topo +
      copiar +
      blocoDeSeguranca() +
      blocoDeModulos() +
      blocoDeFechamento(d.empresa),
    rodape: rodape.html,
  });

  const texto = [
    "Sua conta está pronta",
    "",
    tituloTexto,
    "",
    subtitulo,
    "",
    `${rotulo}: ${linkBruto}`,
    ...(convite
      ? [
          "Vale 7 dias · Uso único",
          "",
          "O botão não abriu? Copie e cole este endereço no navegador:",
          linkBruto,
        ]
      : []),
    "",
    "SEGURANÇA",
    SEGURANCA_TITULO,
    SEGURANCA_TEXTO,
    `Ver a política de privacidade: ${MARCADOR_DA_URL}/#/privacidade`,
    "",
    "O que você encontra no Evolli",
    MODULOS_TITULO,
    ...MODULOS.map(([, nome, sub]) => `- ${nome}: ${sub}`),
    "",
    `${DUVIDA} ${MARCADOR_DA_URL}/#/suporte`,
    "",
    "Equipe Evolli",
    d.empresa ? `Em nome da ${d.empresa}` : "Evolli",
    "",
    ...rodape.texto,
  ].join("\n");

  return { html, texto };
}
