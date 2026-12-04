/**
 * T224 — os avisos por e-mail do Portal (modelo único da T221):
 *
 * - ao RH/DP da empresa, quando chega pelo Portal uma alteração de dados, um
 *   pedido (dependente, conta, formação, troca na escala) ou um pedido de
 *   férias/ausência;
 * - à pessoa, quando sai a decisão de uma alteração ou de um pedido.
 *
 * Os textos não levam dados pessoais além do primeiro nome de quem recebe:
 * nada de CPF, valores, contas ou o conteúdo do pedido. O detalhe fica no
 * sistema, atrás do login.
 */
import { montarEmail, type EmailMontado } from "../email/modelo-email";

export type AssuntoDoAvisoAoRh =
  | "alteracao_dados"
  | "dependente"
  | "conta_bancaria"
  | "formacao"
  | "troca_escala"
  | "ferias";

const DESCRICAO_AO_RH: Record<AssuntoDoAvisoAoRh, string> = {
  alteracao_dados: "uma alteração de dados cadastrais",
  dependente: "a inclusão de um dependente",
  conta_bancaria: "a inclusão de uma conta bancária",
  formacao: "a inclusão de uma formação acadêmica",
  troca_escala: "uma troca na escala",
  ferias: "um pedido de férias ou ausência",
};

/** O caminho da tela do Portal no painel do RH (`#/portal-do-colaborador`). */
export const CAMINHO_DO_PORTAL_NO_PAINEL = "#/portal-do-colaborador";
export const CAMINHO_DO_PORTAL = "#/portal/solicitacoes";

export function assuntoDoAvisoAoRh(assunto: AssuntoDoAvisoAoRh): string {
  return assunto === "ferias"
    ? "Novo pedido de férias pelo Portal"
    : "Novo pedido pelo Portal do colaborador";
}

export function montarAvisoAoRh(
  empresa: string,
  assunto: AssuntoDoAvisoAoRh,
): EmailMontado {
  return montarEmail({
    empresa,
    titulo: assuntoDoAvisoAoRh(assunto),
    paragrafos: [
      `Uma pessoa da ${empresa} pediu ${DESCRICAO_AO_RH[assunto]} pelo Portal do colaborador.`,
      "Entre no Evolli para ver o pedido e decidir.",
    ],
    acao: {
      rotulo: "Abrir no Evolli",
      caminho:
        assunto === "ferias"
          ? "#/pessoas/colaboradores"
          : CAMINHO_DO_PORTAL_NO_PAINEL,
    },
  });
}

export type AssuntoDoAvisoAPessoa =
  | "alteracao_dados"
  | "dependente"
  | "conta_bancaria"
  | "formacao"
  | "troca_escala"
  | "ferias";

const DESCRICAO_A_PESSOA: Record<AssuntoDoAvisoAPessoa, string> = {
  alteracao_dados: "alteração dos seus dados",
  dependente: "inclusão de dependente",
  conta_bancaria: "inclusão de conta bancária",
  formacao: "inclusão de formação acadêmica",
  troca_escala: "troca na escala",
  ferias: "férias ou ausência",
};

export function assuntoDaDecisao(aprovado: boolean): string {
  return aprovado
    ? "Seu pedido no Portal foi aprovado"
    : "Seu pedido no Portal foi recusado";
}

export function montarAvisoDaDecisao(
  empresa: string,
  primeiroNome: string,
  assunto: AssuntoDoAvisoAPessoa,
  aprovado: boolean,
): EmailMontado {
  return montarEmail({
    empresa,
    titulo: assuntoDaDecisao(aprovado),
    paragrafos: [
      `Olá, ${primeiroNome}! O RH da ${empresa} ${aprovado ? "aprovou" : "recusou"} o seu pedido de ${DESCRICAO_A_PESSOA[assunto]}.`,
      assunto === "ferias"
        ? aprovado
          ? "As datas já aparecem no Portal, em Férias e ausências."
          : "O motivo está no Portal, em Férias e ausências. Se precisar, fale com o RH."
        : aprovado
          ? "A mudança já vale no seu cadastro."
          : "O motivo está no Portal, em Solicitações. Se precisar, fale com o RH.",
    ],
    acao: { rotulo: "Abrir o Portal", caminho: CAMINHO_DO_PORTAL },
  });
}

// ---------------------------------------------------------------- T226

/** "2027-01-04" → "04/01/2027". */
export function diaBrasileiro(dia: string): string {
  const [a, m, d] = dia.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

const diasPorExtenso = (n: number) => (n === 1 ? "1 dia" : `${n} dias`);

/** T226 — D2: a conta bancária salva pelo Portal (vale na hora). */
export const ASSUNTO_CONTA_A_PESSOA = "Sua conta bancária foi salva";
export const ASSUNTO_CONTA_AO_RH = "Conta bancária salva pelo Portal";

export function montarAvisoDeContaAPessoa(
  empresa: string,
  primeiroNome: string,
): EmailMontado {
  return montarEmail({
    empresa,
    titulo: ASSUNTO_CONTA_A_PESSOA,
    paragrafos: [
      `Olá, ${primeiroNome}! A conta bancária que você informou no Portal do colaborador foi salva e já vale no seu cadastro.`,
      "O RH da empresa também recebeu um aviso. Se não foi você quem fez essa mudança, fale com o RH agora.",
    ],
    acao: { rotulo: "Abrir o Portal", caminho: "#/portal/dados" },
  });
}

export function montarAvisoDeContaAoRh(
  empresa: string,
  nomeDaPessoa: string,
): EmailMontado {
  return montarEmail({
    empresa,
    titulo: ASSUNTO_CONTA_AO_RH,
    paragrafos: [
      `${nomeDaPessoa} salvou uma conta bancária pelo Portal do colaborador. A conta já vale no cadastro.`,
      "Os dados da conta ficam no Evolli, na ficha da pessoa.",
    ],
    acao: { rotulo: "Abrir no Evolli", caminho: "#/pessoas/colaboradores" },
  });
}

/** T226 — D3: o comunicado de férias registradas pelo RH/DP. */
export function assuntoDoComunicadoDeFerias(): string {
  return "Suas férias foram registradas";
}

export function montarComunicadoDeFerias(
  empresa: string,
  primeiroNome: string,
  f: { inicio: string; fim: string; dias: number | null; aprovada: boolean },
): EmailMontado {
  const periodo = `de ${diaBrasileiro(f.inicio)} a ${diaBrasileiro(f.fim)}${
    f.dias !== null ? ` (${diasPorExtenso(f.dias)})` : ""
  }`;
  return montarEmail({
    empresa,
    titulo: assuntoDoComunicadoDeFerias(),
    paragrafos: [
      f.aprovada
        ? `Olá, ${primeiroNome}! O RH da ${empresa} registrou as suas férias ${periodo}.`
        : `Olá, ${primeiroNome}! O RH da ${empresa} registrou as suas férias ${periodo}, aguardando aprovação.`,
      "Os detalhes estão no Portal, em Férias e ausências. Se algo estiver diferente do combinado, fale com o RH.",
    ],
    acao: { rotulo: "Abrir o Portal", caminho: "#/portal/ferias" },
  });
}

/** T226 — D7: o pedido de férias do Portal que aguarda o gestor. */
export function assuntoAoGestor(ferias: boolean): string {
  return ferias
    ? "Pedido de férias aguardando a sua decisão"
    : "Pedido de ausência aguardando a sua decisão";
}

export function montarAvisoAoGestor(
  empresa: string,
  primeiroNomeDoGestor: string,
  nomeDaPessoa: string,
  f: { inicio: string; fim: string; ferias: boolean },
): EmailMontado {
  return montarEmail({
    empresa,
    titulo: assuntoAoGestor(f.ferias),
    paragrafos: [
      `Olá, ${primeiroNomeDoGestor}! ${nomeDaPessoa} pediu ${f.ferias ? "férias" : "uma ausência"} de ${diaBrasileiro(f.inicio)} a ${diaBrasileiro(f.fim)} pelo Portal do colaborador.`,
      "O pedido aguarda a sua decisão. Depois dela, o RH conclui o registro.",
    ],
    acao: { rotulo: "Abrir no Evolli", caminho: "#/pessoas/colaboradores" },
  });
}
