import { montarEmail, type EmailMontado } from "../email/modelo-email";

/**
 * T229 — os e-mails ao candidato (D-16), no modelo visual único do Evolli
 * (T221): a empresa no topo, título, parágrafos curtos e o rodapé de e-mail
 * automático. Nunca citam motivo nem comentário interno da reprovação, e não
 * levam dado além do primeiro nome e do título da vaga.
 *
 * `origem` (até 40 caracteres) + id da candidatura fazem o pedido único da
 * fila (T226): o mesmo e-mail nunca sai duas vezes para a mesma pessoa.
 */

export type TipoDeEmailDoCandidato =
  "confirmacao" | "reprovacao" | "encerramento";

export const ORIGEM_DO_EMAIL: Readonly<Record<TipoDeEmailDoCandidato, string>> =
  {
    confirmacao: "recrutamento_confirmacao",
    reprovacao: "recrutamento_reprovacao",
    encerramento: "recrutamento_encerramento",
  };

export interface DadosDoEmailDoCandidato {
  readonly primeiroNome: string;
  readonly vaga: string;
  readonly empresa: string;
}

export interface EmailDoCandidato {
  readonly assunto: string;
  readonly conteudo: EmailMontado;
}

export function assuntoDoEmail(
  tipo: TipoDeEmailDoCandidato,
  vaga: string,
): string {
  switch (tipo) {
    case "confirmacao":
      return `Candidatura recebida · ${vaga}`;
    case "reprovacao":
      return `Atualização sobre sua candidatura · ${vaga}`;
    case "encerramento":
      return `Atualização sobre o processo seletivo: ${vaga}`;
  }
}

export function emailDoCandidato(
  tipo: TipoDeEmailDoCandidato,
  d: DadosDoEmailDoCandidato,
): EmailDoCandidato {
  const ola = `Olá, ${d.primeiroNome}.`;
  const assunto = assuntoDoEmail(tipo, d.vaga);
  const porQue = `Você recebeu este e-mail porque se candidatou a uma vaga da ${d.empresa}. Este endereço não recebe respostas.`;
  switch (tipo) {
    case "confirmacao":
      return {
        assunto,
        conteudo: montarEmail({
          empresa: d.empresa,
          titulo: "Recebemos sua candidatura",
          paragrafos: [
            `${ola} Sua candidatura para a vaga ${d.vaga} chegou à ${d.empresa}.`,
            "O RH costuma analisar as candidaturas em até 5 dias úteis. Se você seguir no processo, a empresa entra em contato por e-mail ou telefone. Se não seguir, você também recebe um aviso por aqui.",
            "Seus dados ficam só com a empresa, e você pode pedir a exclusão quando quiser.",
          ],
          observacao: porQue,
        }),
      };
    case "reprovacao":
      return {
        assunto,
        conteudo: montarEmail({
          empresa: d.empresa,
          titulo: "Obrigado por participar",
          paragrafos: [
            `${ola} Agradecemos o interesse na vaga ${d.vaga} e o tempo que você dedicou ao processo seletivo da ${d.empresa}.`,
            "Depois de avaliar com cuidado, a empresa decidiu seguir com outras candidaturas neste momento.",
            "Seu currículo continua no banco de talentos da empresa e pode ser lembrado em próximas oportunidades. Desejamos sucesso na sua caminhada.",
          ],
          observacao: porQue,
        }),
      };
    case "encerramento":
      return {
        assunto,
        conteudo: montarEmail({
          empresa: d.empresa,
          titulo: "A vaga foi encerrada",
          paragrafos: [
            `${ola} A vaga ${d.vaga} foi encerrada e, por isso, a ${d.empresa} não vai seguir com a sua candidatura agora.`,
            "Seu currículo continua no banco de talentos da empresa. Quando abrir uma vaga com o seu perfil, o RH pode entrar em contato.",
            "Obrigado pelo interesse e pelo tempo dedicado.",
          ],
          observacao: porQue,
        }),
      };
  }
}

/**
 * T231 — R-17/D-42: o convite para responder uma pesquisa. Pedido único por
 * envio (`origem` + id do envio da pesquisa). O link leva só o código do
 * envio; a pessoa confirma o CPF antes das perguntas.
 */
export const ORIGEM_DA_PESQUISA = "recrutamento_pesquisa";

export function emailDaPesquisaAoCandidato(d: {
  readonly primeiroNome: string;
  readonly vaga: string;
  readonly empresa: string;
  readonly pesquisa: string;
  readonly token: string;
}): EmailDoCandidato {
  return {
    assunto: `Uma etapa do processo seletivo · ${d.vaga}`,
    conteudo: montarEmail({
      empresa: d.empresa,
      titulo: "Responda a uma pesquisa",
      paragrafos: [
        `Olá, ${d.primeiroNome}. Como parte do processo seletivo da vaga ${d.vaga}, a ${d.empresa} pede que você responda à pesquisa ${d.pesquisa}.`,
        "Para começar, confirme o seu CPF. A pesquisa aceita uma única resposta.",
      ],
      acao: {
        rotulo: "Responder a pesquisa",
        caminho: `#/pesquisa-candidato/${d.token}`,
      },
      observacao: `Você recebeu este e-mail porque se candidatou a uma vaga da ${d.empresa}. Este endereço não recebe respostas.`,
    }),
  };
}
