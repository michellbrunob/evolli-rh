import { Injectable } from "@nestjs/common";
import type { EmailNotifier } from "../auth/email/email-notifier.interface";
import { FilaDeEmail } from "./fila-de-email.service";
import { montarEmail } from "./modelo-email";

/** Igual à validade do token de redefinição (auth.service: 20 min). */
export const VALIDADE_DO_LINK_DE_SENHA_MS = 20 * 60 * 1000;

/**
 * T221 — R-05: o e-mail de recuperação de senha, pela fila (prioridade
 * máxima). Só grava o pedido: a resposta da rota continua neutra e não
 * espera o SMTP. O link leva o token no fragmento (`#/redefinir-senha`),
 * que o navegador não manda ao servidor; o e-mail expira junto com o token.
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
      assunto: "Redefinição de senha do Evolli",
      conteudo: montarEmail({
        empresa: "Evolli",
        titulo: "Redefinição de senha",
        paragrafos: [
          "Recebemos um pedido para redefinir a senha da sua conta no Evolli.",
          "Se foi você, use o botão abaixo para criar uma senha nova. Se não foi, ignore este e-mail: a sua senha continua a mesma.",
        ],
        acao: {
          rotulo: "Criar senha nova",
          caminho: `#/redefinir-senha?token=${encodeURIComponent(resetToken)}`,
        },
        observacao: "O link vale por 20 minutos e só pode ser usado uma vez.",
      }),
      expiraEm: new Date(Date.now() + VALIDADE_DO_LINK_DE_SENHA_MS),
    });
  }
}
