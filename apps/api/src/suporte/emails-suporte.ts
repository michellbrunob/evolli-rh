import { montarEmail, type EmailMontado } from "../email/modelo-email";

/**
 * T238 — R-193: os e-mails do Suporte, no padrão visual do sistema. Nunca
 * levam o texto da conversa: só o número, o assunto e o botão para o
 * chamado (a conversa fica no Evolli).
 */
export const ORIGEM_DO_SUPORTE = "suporte_chamado";

const EMPRESA = "Evolli";

export interface ChamadoDoEmail {
  readonly numero: number;
  readonly assunto: string;
}

export interface EmailDoSuporte {
  readonly assunto: string;
  readonly conteudo: EmailMontado;
}

/** Caminho do chamado no sistema (o endereço entra no envio). */
export function caminhoDoChamado(numero: number): string {
  return `#/suporte/${numero}`;
}

/** R-189 — a página pública de avaliação, pelo token do e-mail. */
export function caminhoDaAvaliacao(token: string): string {
  return `#/suporte/avaliar/${token}`;
}

function saudacao(primeiroNome: string): string {
  return primeiroNome ? `Olá, ${primeiroNome}!` : "Olá!";
}

/** Ao usuário: o chamado foi aberto. */
export function emailDeChamadoAberto(
  c: ChamadoDoEmail,
  primeiroNome: string,
): EmailDoSuporte {
  return {
    assunto: `Chamado #${c.numero} aberto: ${c.assunto}`,
    conteudo: montarEmail({
      empresa: EMPRESA,
      titulo: `Chamado #${c.numero} aberto`,
      paragrafos: [
        `${saudacao(primeiroNome)} Recebemos o seu chamado "${c.assunto}".`,
        "A equipe de suporte vai responder no próprio Evolli, e avisamos por e-mail a cada resposta.",
      ],
      acao: { rotulo: "Ver o chamado", caminho: caminhoDoChamado(c.numero) },
      selos: [`Chamado #${c.numero}`],
      observacao:
        "Para responder, use o chamado no Evolli. Nunca mande senha ou CPF.",
    }),
  };
}

/** À equipe (master): chamado novo ou resposta do usuário. */
export function emailParaAEquipe(
  c: ChamadoDoEmail,
  motivo: "novo" | "resposta",
  empresaDoSolicitante: string | null,
): EmailDoSuporte {
  const novo = motivo === "novo";
  const deOnde = empresaDoSolicitante ? ` (${empresaDoSolicitante})` : "";
  return {
    assunto: novo
      ? `Novo chamado #${c.numero}: ${c.assunto}`
      : `Nova resposta no chamado #${c.numero}`,
    conteudo: montarEmail({
      empresa: EMPRESA,
      titulo: novo ? `Novo chamado #${c.numero}` : `Chamado #${c.numero}`,
      paragrafos: [
        novo
          ? `Um usuário${deOnde} abriu o chamado "${c.assunto}".`
          : `O usuário${deOnde} respondeu no chamado "${c.assunto}".`,
        "Abra a caixa de atendimento do Suporte para ler e responder.",
      ],
      acao: {
        rotulo: "Abrir o chamado",
        caminho: caminhoDoChamado(c.numero),
      },
      observacao: "Você recebeu este aviso porque atende o Suporte do Evolli.",
    }),
  };
}

/** Ao usuário: a equipe respondeu (com a situação nova, se mudou). */
export function emailDeResposta(
  c: ChamadoDoEmail,
  primeiroNome: string,
  aguardandoVoce: boolean,
): EmailDoSuporte {
  return {
    assunto: `Resposta no chamado #${c.numero}: ${c.assunto}`,
    conteudo: montarEmail({
      empresa: EMPRESA,
      titulo: `Resposta no chamado #${c.numero}`,
      paragrafos: [
        `${saudacao(primeiroNome)} A equipe de suporte respondeu no chamado "${c.assunto}".`,
        aguardandoVoce
          ? "Estamos aguardando o seu retorno. Sem resposta em 2 dias, o chamado é encerrado."
          : "Abra o chamado para ler a resposta.",
      ],
      acao: { rotulo: "Ler a resposta", caminho: caminhoDoChamado(c.numero) },
      selos: [`Chamado #${c.numero}`],
    }),
  };
}

/** Ao usuário: chamado resolvido, com o convite para avaliar (R-189). */
export function emailDeResolvido(
  c: ChamadoDoEmail,
  primeiroNome: string,
  token: string,
): EmailDoSuporte {
  return {
    assunto: `Chamado #${c.numero} resolvido: conte como foi`,
    conteudo: montarEmail({
      empresa: EMPRESA,
      titulo: `Chamado #${c.numero} resolvido`,
      paragrafos: [
        `${saudacao(primeiroNome)} O chamado "${c.assunto}" foi marcado como resolvido.`,
        "Como foi o atendimento? Escolha uma nota em poucos segundos. Se ainda precisar de ajuda, responda no chamado e ele é reaberto.",
      ],
      acao: {
        rotulo: "Avaliar o atendimento",
        caminho: caminhoDaAvaliacao(token),
      },
      selos: ["Link válido por 30 dias"],
    }),
  };
}

/** Ao usuário: chamado encerrado (pela equipe ou sem retorno em 2 dias). */
export function emailDeEncerrado(
  c: ChamadoDoEmail,
  primeiroNome: string,
  semRetorno: boolean,
): EmailDoSuporte {
  return {
    assunto: `Chamado #${c.numero} encerrado`,
    conteudo: montarEmail({
      empresa: EMPRESA,
      titulo: `Chamado #${c.numero} encerrado`,
      paragrafos: [
        semRetorno
          ? `${saudacao(primeiroNome)} O chamado "${c.assunto}" foi encerrado porque ficou 2 dias sem o seu retorno.`
          : `${saudacao(primeiroNome)} O chamado "${c.assunto}" foi encerrado pela equipe de suporte.`,
        "Se precisar de ajuda de novo, abra um novo chamado no Evolli.",
      ],
      acao: { rotulo: "Ver o chamado", caminho: caminhoDoChamado(c.numero) },
    }),
  };
}
