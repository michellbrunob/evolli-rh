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
      return `Recebemos sua candidatura: ${vaga}`;
    case "reprovacao":
      return `Retorno do processo seletivo: ${vaga}`;
    case "encerramento":
      return `Vaga encerrada: ${vaga}`;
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
    assunto: `Pesquisa do processo seletivo: ${d.vaga}`,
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

/**
 * T235 — R-01..R-04: o aviso de candidatura nova a quem cuida da vaga.
 * Pedido único por candidatura e destinatário. O prefixo `recrutamento_`
 * faz a limpeza do talento (LGPD) apagar o aviso junto.
 */
export const ORIGEM_DA_NOVA_CANDIDATURA = "recrutamento_nova_candidatura";

/** A conta que criou a vaga, como a fila precisa dela (D1). */
export interface CriadorDaVaga {
  readonly email: string;
  readonly ativo: boolean;
  /** A empresa da própria conta ou uma concessão vigente. */
  readonly temAcesso: boolean;
}

/**
 * D1 — quem recebe: a conta que criou a vaga, se ainda ativa e com acesso à
 * empresa; sem ela, as contas `rh` e `dp` ativas da empresa.
 */
export function destinosDoAvisoDeCandidatura(
  criador: CriadorDaVaga | null,
  rhDaEmpresa: readonly string[],
): { destinos: string[]; porCriar: boolean } {
  if (criador && criador.ativo && criador.temAcesso) {
    return { destinos: [criador.email.trim().toLowerCase()], porCriar: true };
  }
  return { destinos: [...rhDaEmpresa], porCriar: false };
}

/**
 * D3 — só o nome de quem se candidatou, a vaga e o botão para a ficha; nada
 * de e-mail, telefone, CPF, endereço ou currículo.
 */
export function emailDeNovaCandidatura(d: {
  readonly empresa: string;
  readonly vaga: string;
  readonly vagaId: string;
  readonly candidaturaId: string;
  readonly candidato: string;
  readonly porCriar: boolean;
}): EmailDoCandidato {
  return {
    assunto: `Novo candidato para ${d.vaga}`,
    conteudo: montarEmail({
      empresa: d.empresa,
      titulo: "Chegou uma candidatura",
      paragrafos: [
        `${d.candidato} se candidatou à vaga ${d.vaga} pela página de carreiras.`,
        "Abra a ficha para ver o currículo e decidir a próxima etapa.",
      ],
      acao: {
        rotulo: "Ver candidato",
        caminho: `#/recrutamento/vaga/${encodeURIComponent(d.vagaId)}/candidato/${encodeURIComponent(d.candidaturaId)}`,
      },
      observacao: d.porCriar
        ? "Você recebeu este aviso porque criou esta vaga no Evolli."
        : `Você recebeu este aviso porque faz parte do RH da ${d.empresa} no Evolli.`,
    }),
  };
}
