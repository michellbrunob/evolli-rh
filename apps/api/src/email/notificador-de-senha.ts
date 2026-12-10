import { Injectable } from "@nestjs/common";
import {
  VALIDADE_DO_CONVITE_DE_CONTA_MS,
  VALIDADE_DO_LINK_DE_SENHA_MS,
  type DadosDoConviteDeConta,
  type EmailNotifier,
} from "../auth/email/email-notifier.interface";
import {
  assuntoDasBoasVindas,
  montarBoasVindasDaConta,
} from "./boas-vindas-da-conta";
import { FilaDeEmail } from "./fila-de-email.service";
import { montarEmail, type EmailMontado } from "./modelo-email";

export { VALIDADE_DO_LINK_DE_SENHA_MS };

export const ASSUNTO_DA_SENHA = "Redefinição de senha do Evolli";

/** O caminho da tela de senha; o convite de conta leva `convite=1`. */
export function caminhoDaSenha(token: string, convite = false): string {
  return `#/redefinir-senha?token=${encodeURIComponent(token)}${convite ? "&convite=1" : ""}`;
}

/** T221 — R-05 / T226 — D1: o e-mail de redefinição (30 min, uso único). */
export function montarEmailDaSenha(token: string): EmailMontado {
  return montarEmail({
    empresa: "Evolli",
    titulo: "Redefinição de senha",
    paragrafos: [
      "Recebemos um pedido para redefinir a senha da sua conta no Evolli.",
      "Se foi você, use o botão abaixo para criar uma senha nova. Se não foi, ignore este e-mail: a sua senha continua a mesma.",
    ],
    acao: { rotulo: "Criar senha nova", caminho: caminhoDaSenha(token) },
    selos: ["Vale 30 minutos", "Uso único"],
    seguranca:
      "Não pediu? Ignore esta mensagem: ninguém muda a sua senha sem este link.",
    observacao:
      "O link vale por 30 minutos e só pode ser usado uma vez. Se você pediu mais de um, só o mais novo funciona.",
  });
}

/**
 * T226 — D6 / T244: o convite de uma conta nova do painel (7 dias, uso
 * único) sai no modelo das boas-vindas (R-01 a R-15).
 */
export function montarConviteDeConta(
  token: string,
  d: DadosDoConviteDeConta,
): EmailMontado {
  return montarBoasVindasDaConta({
    nome: d.nome,
    empresa: d.empresa,
    papel: d.papel,
    acesso: { tipo: "convite", token },
  });
}

/**
 * T221 — R-05: o e-mail de recuperação de senha, pela fila (prioridade
 * máxima). Só grava o pedido: a resposta da rota continua neutra e não
 * espera o SMTP. O link leva o token no fragmento (`#/redefinir-senha`),
 * que o navegador não manda ao servidor; o e-mail expira junto com o token.
 *
 * T226 — D6: também o convite de conta do painel (categoria "convite").
 */
@Injectable()
export class NotificadorDeSenhaPorEmail implements EmailNotifier {
  constructor(private readonly fila: FilaDeEmail) {}

  async notifyPasswordResetRequested(
    email: string,
    resetToken: string,
  ): Promise<void> {
    await this.fila.enfileirar({
      categoria: "senha",
      destinatario: email,
      assunto: ASSUNTO_DA_SENHA,
      conteudo: montarEmailDaSenha(resetToken),
      expiraEm: new Date(Date.now() + VALIDADE_DO_LINK_DE_SENHA_MS),
    });
  }

  async notifyAccountInvitation(
    email: string,
    token: string,
    dados: DadosDoConviteDeConta,
  ): Promise<void> {
    await this.fila.enfileirar({
      categoria: "convite",
      destinatario: email,
      assunto: assuntoDasBoasVindas(dados.nome, dados.empresa),
      conteudo: montarConviteDeConta(token, dados),
      expiraEm: new Date(Date.now() + VALIDADE_DO_CONVITE_DE_CONTA_MS),
    });
  }

  /** T244 — D3: conta criada com senha — as boas-vindas, sem link de senha. */
  async notifyAccountCreated(
    email: string,
    dados: DadosDoConviteDeConta,
  ): Promise<void> {
    await this.fila.enfileirar({
      categoria: "aviso",
      destinatario: email,
      assunto: assuntoDasBoasVindas(dados.nome, dados.empresa),
      conteudo: montarBoasVindasDaConta({
        nome: dados.nome,
        empresa: dados.empresa,
        papel: dados.papel,
        acesso: { tipo: "senha" },
      }),
    });
  }
}
