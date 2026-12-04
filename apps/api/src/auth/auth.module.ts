import { forwardRef, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { EscritaDoMasterInterceptor } from "./authorization/escrita-do-master.interceptor";
import { AuthController } from "./auth.controller";
import { ContextoEmpresarialService } from "./contexto-empresarial.service";
import { AuthService } from "./auth.service";
import { PasswordHashService } from "./password/password-hash.service";
import { PasswordPolicyService } from "./password/password-policy.service";
import { SessionService } from "./session/session.service";
import { SessionGuard } from "./session/session.guard";
import { CsrfGuard } from "./csrf/csrf.guard";
import { RateLimitService } from "./rate-limit/rate-limit.service";
import { AuthorizationGuard } from "./authorization/authorization.guard";
import { CREDENTIAL_VERIFIER } from "./credential/credential-verifier.interface";
import { LocalCredentialVerifier } from "./credential/local-credential-verifier.service";
import { EMAIL_NOTIFIER } from "./email/email-notifier.interface";
import { NotificadorDeSenhaPorEmail } from "../email/notificador-de-senha";
import { MfaController } from "./mfa/mfa.controller";
import { MfaService } from "./mfa/mfa.service";
import { MfaConfigService } from "./mfa/mfa-config.service";
import { MfaEnabledGuard } from "./mfa/mfa-enabled.guard";
import { TotpSecretCipher } from "./mfa/crypto/totp-secret-cipher";
import { AuditModule } from "../audit/audit.module";

@Module({
  imports: [forwardRef(() => AuditModule)],
  controllers: [AuthController, MfaController],
  providers: [
    // T221 — a trilha de toda escrita do master técnico (desfecho real).
    { provide: APP_INTERCEPTOR, useClass: EscritaDoMasterInterceptor },
    AuthService,
    PasswordHashService,
    PasswordPolicyService,
    SessionService,
    // T163 — politica e troca do contexto empresarial ativo.
    ContextoEmpresarialService,
    SessionGuard,
    CsrfGuard,
    RateLimitService,
    AuthorizationGuard,
    // T125 — MFA TOTP no mesmo módulo (sem dependência circular): `MfaService`
    // usa Session/PasswordHash/Audit já presentes aqui; `AuthService` usa
    // `MfaService` no login.
    MfaService,
    // T131 — interruptor de servidor do MFA e o portão de disponibilidade das
    // rotas (404 quando desativado).
    MfaConfigService,
    MfaEnabledGuard,
    TotpSecretCipher,
    { provide: CREDENTIAL_VERIFIER, useClass: LocalCredentialVerifier },
    // T221 — a recuperação de senha sai pela fila de e-mail (EmailModule).
    { provide: EMAIL_NOTIFIER, useExisting: NotificadorDeSenhaPorEmail },
  ],
  exports: [
    PasswordHashService,
    PasswordPolicyService,
    SessionService,
    SessionGuard,
    CsrfGuard,
    AuthorizationGuard,
    RateLimitService,
    // Exportado para o `UsersModule` expor a rota de reset administrativo.
    MfaService,
    // Exportados para o `UsersModule` (reset administrativo e `mfaAvailable` em
    // GET /users/me) refletirem o mesmo interruptor de servidor.
    MfaConfigService,
    MfaEnabledGuard,
    // T226 — D6: o convite de conta do painel (UsersModule).
    EMAIL_NOTIFIER,
  ],
})
export class AuthModule {}
