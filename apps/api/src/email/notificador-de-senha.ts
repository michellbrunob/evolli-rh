import { Injectable } from "@nestjs/common";
import {
  VALIDADE_DO_CONVITE_DE_CONTA_MS,
  VALIDADE_DO_LINK_DE_SENHA_MS,
  type DadosDoConviteDeConta,
  type EmailNotifier,
} from "../auth/email/email-notifier.interface";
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

export function assuntoDoConviteDeConta(empresa: string | null): string {
  return empresa
    ? `Sua conta no Evolli para a ${empresa} está pronta`
    : "Sua conta no Evolli está pronta";
}

/** T226 — D6: o convite de uma conta nova do painel (7 dias, uso único). */
export function montarConviteDeConta(
  token: string,
  d: DadosDoConviteDeConta,
): EmailMontado {
  return montarEmail({
    empresa: d.empresa ?? "Evolli",
    titulo: "Crie a sua senha para entrar no Evolli",
    paragrafos: [
      d.empresa
        ? `Uma conta no Evolli foi criada para você na ${d.empresa}, com o perfil ${d.papel}.`
        : `Uma conta no Evolli foi criada para você, com o perfil ${d.papel}.`,
      "Para entrar, crie a sua própria senha pelo botão abaixo. Ninguém mais conhece essa senha, nem quem criou a conta.",
      "Se você não esperava este convite, ignore este e-mail: sem a senha, a conta não é usada.",
    ],
    acao: { rotulo: "Criar minha senha", caminho: caminhoDaSenha(token, true) },
    selos: ["Vale 7 dias", "Uso único"],
    observacao:
      "O link vale por 7 dias e só pode ser usado uma vez. Depois disso, peça um novo em “Esqueci minha senha”, na tela de entrada.",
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
      assunto: assuntoDoConviteDeConta(dados.empresa),
      conteudo: montarConviteDeConta(token, dados),
      expiraEm: new Date(Date.now() + VALIDADE_DO_CONVITE_DE_CONTA_MS),
    });
  }
}
