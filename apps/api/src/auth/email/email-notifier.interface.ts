export const EMAIL_NOTIFIER = Symbol("EMAIL_NOTIFIER");

/** T226 — D1: o link de redefinição de senha vale 30 minutos. */
export const VALIDADE_DO_LINK_DE_SENHA_MS = 30 * 60 * 1000;

/** T226 — D6: o convite de usuário do painel vale 7 dias. */
export const VALIDADE_DO_CONVITE_DE_CONTA_MS = 7 * 24 * 60 * 60 * 1000;

/** T226 — D6: o que o e-mail do convite de conta precisa saber. */
export interface DadosDoConviteDeConta {
  /** Nome da empresa da conta (ou `null` para conta sem empresa). */
  empresa: string | null;
  /** O papel, já em texto ("RH", "Gestor"...). */
  papel: string;
  /** T244 — D2: o nome de exibição informado na criação, se houver. */
  nome: string | null;
}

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
  /** T226 — D6: o convite de uma conta nova do painel. */
  notifyAccountInvitation(
    email: string,
    token: string,
    dados: DadosDoConviteDeConta,
  ): Promise<void>;
  /** T244 — D3: as boas-vindas da conta criada já com senha (sem link). */
  notifyAccountCreated(
    email: string,
    dados: DadosDoConviteDeConta,
  ): Promise<void>;
}
