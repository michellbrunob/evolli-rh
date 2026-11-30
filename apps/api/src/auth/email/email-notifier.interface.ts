export const EMAIL_NOTIFIER = Symbol("EMAIL_NOTIFIER");

/**
 * O aviso de recuperação de senha. T221 — a implementação é a fila de
 * e-mail do sistema (`NotificadorDeSenhaPorEmail`); a interface mantém o
 * fluxo de senha desacoplado do provedor.
 */
export interface EmailNotifier {
  notifyPasswordResetRequested(
    email: string,
    resetToken: string,
  ): Promise<void>;
}
