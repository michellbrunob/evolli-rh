import {
  BadRequestException,
  Inject,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from "@nestjs/common";
import type { AccessUser } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { PasswordHashService } from "./password/password-hash.service";
import { PasswordPolicyService } from "./password/password-policy.service";
import {
  IssuedSession,
  SessionRequestMetadata,
  SessionService,
} from "./session/session.service";
import { RateLimitService } from "./rate-limit/rate-limit.service";
import {
  CREDENTIAL_VERIFIER,
  CredentialVerifier,
} from "./credential/credential-verifier.interface";
import {
  EMAIL_NOTIFIER,
  EmailNotifier,
  VALIDADE_DO_LINK_DE_SENHA_MS,
} from "./email/email-notifier.interface";
import {
  generateOpaqueToken,
  hashOpaqueToken,
} from "./crypto/opaque-token.util";
import { normalizeEmail } from "./normalize-email.util";
import { AuditService } from "../audit/audit.service";
import { MfaService } from "./mfa/mfa.service";
import { MfaConfigService } from "./mfa/mfa-config.service";
import { senhaDoPortalValida } from "../portal/regras-portal";

// T226 — D1: 30 min (janela §4: 15–30 min), uso único, só o mais novo vale.
const PASSWORD_RESET_TOKEN_TTL_MS = VALIDADE_DO_LINK_DE_SENHA_MS;

/** O token deixou de valer entre a leitura e o consumo (uso simultâneo). */
class TokenJaUsado extends Error {}

/**
 * Desfecho do login (T125): ou uma sessão plena (conta sem MFA ativo), ou um
 * challenge de 2º fator (conta com MFA ativo) — neste caso NENHUMA sessão nasce
 * ainda, e `login_succeeded` só é auditado depois da verificação do fator.
 */
export type LoginOutcome =
  | { kind: "session"; issued: IssuedSession }
  | { kind: "mfa_required"; challengeToken: string };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CREDENTIAL_VERIFIER)
    private readonly credentialVerifier: CredentialVerifier,
    private readonly rateLimitService: RateLimitService,
    private readonly sessionService: SessionService,
    private readonly passwordHashService: PasswordHashService,
    private readonly passwordPolicyService: PasswordPolicyService,
    @Inject(EMAIL_NOTIFIER) private readonly emailNotifier: EmailNotifier,
    private readonly auditService: AuditService,
    private readonly mfaService: MfaService,
    private readonly mfaConfig: MfaConfigService,
  ) {}

  async login(
    email: string,
    password: string,
    metadata: SessionRequestMetadata,
  ): Promise<LoginOutcome> {
    await this.rateLimitService.assertNotRateLimited(
      email,
      metadata.ip,
      metadata.requestId,
    );

    const result = await this.credentialVerifier.verify(email, password);
    await this.rateLimitService.recordAttempt(
      email,
      metadata.ip,
      result.outcome === "valid",
    );

    if (result.outcome !== "valid" || !result.user) {
      // Best-effort (ADR 0004 §2) — falha ao auditar nunca muda a negação.
      await this.auditService.record(
        result.user
          ? {
              actorType: "user",
              actorUserId: result.user.id,
              actorRole: result.user.role,
              companyId: result.user.companyId,
              action: "login_failed",
              resource: "access_user",
              resourceId: result.user.id,
              ip: metadata.ip,
              userAgent: metadata.userAgent,
              result: "failure",
              requestId: metadata.requestId,
            }
          : {
              actorType: "system",
              actorSystemId: "auth-service:login",
              action: "login_failed",
              resource: "access_user",
              resourceId: null,
              ip: metadata.ip,
              userAgent: metadata.userAgent,
              result: "failure",
              requestId: metadata.requestId,
            },
      );

      // Mesma resposta para credencial errada, conta inexistente,
      // desativada ou bloqueada — evita enumeração (spec §6).
      throw new UnauthorizedException();
    }

    const user = result.user;

    // T125/T131 — MFA: comportamento depende do interruptor de servidor.
    const hasActiveFactor = await this.mfaService.hasActiveTotp(user.id);
    if (hasActiveFactor) {
      if (this.mfaConfig.isEnabled()) {
        // MFA ativado: a senha correta NÃO cria sessão plena. Emite um challenge
        // opaco (uso único, 5 min); `login_succeeded` só é auditado após a
        // verificação do fator (`MfaService.completeMfaLogin`).
        const challengeToken = await this.mfaService.createLoginChallenge(
          user.id,
          metadata,
        );
        return { kind: "mfa_required", challengeToken };
      }

      // MFA DESATIVADO por configuração, mas esta conta tem um fator ATIVO
      // (ex.: cadastrou o 2º fator antes de o MFA ser desligado). Nunca rebaixar
      // para senha simples — isso seria bypass silencioso do fator. Nega o
      // acesso de forma segura e genérica (mesma resposta de credencial
      // inválida, anti-enumeração); a recuperação passa por reconfiguração de
      // servidor, nunca por degradar a conta.
      await this.auditService.record({
        actorType: "user",
        actorUserId: user.id,
        actorRole: user.role,
        companyId: user.companyId,
        action: "login_failed",
        resource: "access_user",
        resourceId: user.id,
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        result: "failure",
        requestId: metadata.requestId,
      });
      throw new UnauthorizedException();
    }

    // Ação sensível bem-sucedida: emissão da sessão e evento de auditoria
    // na mesma transação (ADR 0004 §2) — ou os dois persistem, ou nenhum.
    // O cookie só é emitido pelo controller depois que este método retorna,
    // ou seja, só depois do commit — nunca antes.
    const issued = await this.prisma.$transaction(async (tx) => {
      const issuedSession = await this.sessionService.issue(
        user.id,
        metadata,
        tx,
      );
      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: user.id,
          actorRole: user.role,
          companyId: user.companyId,
          action: "login_succeeded",
          resource: "access_session",
          resourceId: issuedSession.session.id,
          ip: metadata.ip,
          userAgent: metadata.userAgent,
          result: "success",
          requestId: metadata.requestId,
        },
        tx,
      );
      return issuedSession;
    });

    return { kind: "session", issued };
  }

  async requestPasswordReset(
    email: string,
    metadata: SessionRequestMetadata,
  ): Promise<void> {
    const normalized = normalizeEmail(email);
    // Limite ESPECÍFICO de recuperação de senha: conta toda solicitação da
    // janela (e-mail normalizado + IP), não só as "falhadas". Se reutilizasse
    // `assertNotRateLimited` (regra de falha de login), o disparo do fluxo —
    // que sempre grava tentativa "bem-sucedida" — nunca contaria, deixando o
    // endpoint público sem limite efetivo.
    await this.rateLimitService.assertRequestRateNotExceeded(
      `reset:${normalized}`,
      metadata.ip,
      metadata.requestId,
    );

    const user = await this.prisma.accessUser.findUnique({
      where: { email: normalized },
    });

    if (user) {
      const token = generateOpaqueToken();
      const agora = new Date();
      // T226 — R-02: só o link mais novo vale. Os anteriores ainda abertos
      // (inclusive o de um convite de conta) são anulados antes.
      await this.prisma.$transaction([
        this.prisma.accessPasswordResetToken.updateMany({
          where: { userId: user.id, usedAt: null, expiresAt: { gt: agora } },
          data: { usedAt: agora },
        }),
        this.prisma.accessPasswordResetToken.create({
          data: {
            userId: user.id,
            tokenHash: hashOpaqueToken(token),
            expiresAt: new Date(agora.getTime() + PASSWORD_RESET_TOKEN_TTL_MS),
          },
        }),
      ]);
      await this.emailNotifier.notifyPasswordResetRequested(user.email, token);
    }

    // Sempre grava a tentativa (uma por solicitação) — o limite de disparo do
    // fluxo (`assertRequestRateNotExceeded`) conta TODAS as solicitações da
    // janela, não só falhas, então cada requisição conta independentemente de
    // existir conta, enviar e-mail ou o fluxo ser tratado como bem-sucedido. A
    // resposta pública segue uniforme, exista ou não o e-mail — evita
    // enumeração (spec §6).
    await this.rateLimitService.recordAttempt(
      `reset:${normalized}`,
      metadata.ip,
      true,
    );

    // Resultado sempre "success" na auditoria também — o próprio ato de
    // solicitar (não a existência do e-mail) é o que se audita, mesma
    // proteção anti-enumeração da resposta HTTP (spec §6).
    await this.auditService.record(
      user
        ? {
            actorType: "user",
            actorUserId: user.id,
            actorRole: user.role,
            companyId: user.companyId,
            action: "password_reset_requested",
            resource: "access_user",
            resourceId: user.id,
            ip: metadata.ip,
            userAgent: metadata.userAgent,
            result: "success",
            requestId: metadata.requestId,
          }
        : {
            actorType: "system",
            actorSystemId: "auth-service:password-reset",
            action: "password_reset_requested",
            resource: "access_user",
            resourceId: null,
            ip: metadata.ip,
            userAgent: metadata.userAgent,
            result: "success",
            requestId: metadata.requestId,
          },
    );
  }

  async resetPassword(
    token: string,
    newPassword: string,
    metadata: SessionRequestMetadata,
  ): Promise<void> {
    await this.rateLimitService.assertNotRateLimited(
      `pwreset-attempt:${metadata.ip ?? "unknown"}`,
      metadata.ip,
      metadata.requestId,
    );

    // T224 — a conta do Portal (`colaborador`) segue a regra do Portal (8+,
    // letra e número, nunca senha comum); as demais, a política de sempre.
    // Fraca para as duas regras: recusa aqui, antes de olhar o token.
    if (
      !this.passwordPolicyService.isValid(newPassword) &&
      !senhaDoPortalValida(newPassword)
    ) {
      await this.rateLimitService.recordAttempt(
        `pwreset-attempt:${metadata.ip ?? "unknown"}`,
        metadata.ip,
        false,
      );
      await this.auditFailedResetCompletion(metadata);
      throw new UnprocessableEntityException();
    }

    const tokenHash = hashOpaqueToken(token);
    const resetToken = await this.prisma.accessPasswordResetToken.findFirst({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
      include: { user: true },
    });

    if (!resetToken) {
      await this.rateLimitService.recordAttempt(
        `pwreset-attempt:${metadata.ip ?? "unknown"}`,
        metadata.ip,
        false,
      );
      await this.auditFailedResetCompletion(metadata);
      throw new BadRequestException();
    }

    const valida =
      resetToken.user.role === "colaborador"
        ? senhaDoPortalValida(newPassword)
        : this.passwordPolicyService.isValid(newPassword);
    if (!valida) {
      await this.rateLimitService.recordAttempt(
        `pwreset-attempt:${metadata.ip ?? "unknown"}`,
        metadata.ip,
        false,
      );
      await this.auditFailedResetCompletion(metadata);
      throw new UnprocessableEntityException();
    }

    await this.rateLimitService.recordAttempt(
      `pwreset-attempt:${metadata.ip ?? "unknown"}`,
      metadata.ip,
      true,
    );

    const passwordHash = await this.passwordHashService.hash(newPassword);

    // Ação sensível bem-sucedida: senha, consumo do token, revogação de
    // TODAS as sessões ativas e os dois eventos correspondentes
    // (password_reset_completed, session_revoked) na mesma transação
    // (ADR 0004 §2) — ou tudo persiste, ou nada.
    try {
      await this.concluirRedefinicao(resetToken, passwordHash, metadata);
    } catch (e) {
      if (!(e instanceof TokenJaUsado)) throw e;
      // T226 — R-02: dois usos ao mesmo tempo — só o primeiro vale.
      await this.auditFailedResetCompletion(metadata);
      throw new BadRequestException();
    }
  }

  private async concluirRedefinicao(
    resetToken: {
      id: string;
      userId: string;
      user: { id: string; role: AccessUser["role"]; companyId: string | null };
    },
    passwordHash: string,
    metadata: SessionRequestMetadata,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // T226 — R-02: o consumo é condicional (uso único mesmo com dois
      // pedidos simultâneos): quem chega depois não troca a senha.
      const consumido = await tx.accessPasswordResetToken.updateMany({
        where: {
          id: resetToken.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: new Date() },
      });
      if (consumido.count !== 1) throw new TokenJaUsado();
      await tx.accessUser.update({
        where: { id: resetToken.userId },
        data: { passwordHash },
      });
      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: resetToken.user.id,
          actorRole: resetToken.user.role,
          companyId: resetToken.user.companyId,
          action: "password_reset_completed",
          resource: "access_user",
          resourceId: resetToken.userId,
          ip: metadata.ip,
          userAgent: metadata.userAgent,
          result: "success",
          requestId: metadata.requestId,
        },
        tx,
      );

      await this.sessionService.revokeAllForUser(
        resetToken.userId,
        "password_reset",
        undefined,
        tx,
      );
      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: resetToken.user.id,
          actorRole: resetToken.user.role,
          companyId: resetToken.user.companyId,
          action: "session_revoked",
          resource: "access_session",
          resourceId: resetToken.userId,
          ip: metadata.ip,
          userAgent: metadata.userAgent,
          result: "success",
          requestId: metadata.requestId,
        },
        tx,
      );
    });
  }

  private async auditFailedResetCompletion(
    metadata: SessionRequestMetadata,
  ): Promise<void> {
    await this.auditService.record({
      actorType: "system",
      actorSystemId: "auth-service:password-reset",
      action: "password_reset_completed",
      resource: "access_password_reset_token",
      resourceId: null,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      result: "failure",
      requestId: metadata.requestId,
    });
  }
}
