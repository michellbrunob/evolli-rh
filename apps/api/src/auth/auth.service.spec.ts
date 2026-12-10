import { UnauthorizedException } from "@nestjs/common";
import { AuthService } from "./auth.service";

/**
 * T131 — comportamento do login conforme o interruptor de servidor do MFA.
 *
 * Três ramos cobertos com dependências mockadas (o fluxo completo com
 * PostgreSQL real vive em `test/mfa.e2e-spec.ts`):
 *  - MFA desativado + conta SEM fator → sessão normal por senha;
 *  - MFA desativado + conta COM fator ativo → negação genérica, SEM bypass
 *    (nunca rebaixa para senha simples);
 *  - MFA ativado + conta COM fator ativo → challenge de 2º fator (sem sessão).
 */

const USUARIO = {
  id: "user-1",
  role: "colaborador",
  companyId: "empresa-a",
} as const;

const METADATA = { ip: "127.0.0.1", userAgent: "jest", requestId: "req-1" };

interface Mocks {
  hasActiveTotp: jest.Mock;
  isEnabled: jest.Mock;
  createLoginChallenge: jest.Mock;
  issue: jest.Mock;
  record: jest.Mock;
}

function build(mfaEnabled: boolean, hasFactor: boolean) {
  const mocks: Mocks = {
    hasActiveTotp: jest.fn().mockResolvedValue(hasFactor),
    isEnabled: jest.fn().mockReturnValue(mfaEnabled),
    createLoginChallenge: jest.fn().mockResolvedValue("challenge-opaco"),
    issue: jest
      .fn()
      .mockResolvedValue({ session: { id: "sess-1" }, csrfToken: "csrf" }),
    record: jest.fn().mockResolvedValue(undefined),
  };

  const prisma = {
    // Executa a callback com um "tx" fictício — as gravações usam os mocks.
    $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb({})),
  };
  const credentialVerifier = {
    verify: jest.fn().mockResolvedValue({ outcome: "valid", user: USUARIO }),
  };
  const rateLimitService = {
    assertNotRateLimited: jest.fn().mockResolvedValue(undefined),
    recordAttempt: jest.fn().mockResolvedValue(undefined),
  };
  const sessionService = { issue: mocks.issue };
  const auditService = { record: mocks.record };
  const mfaService = {
    hasActiveTotp: mocks.hasActiveTotp,
    createLoginChallenge: mocks.createLoginChallenge,
  };
  const mfaConfig = { isEnabled: mocks.isEnabled };

  const service = new AuthService(
    prisma as never,
    credentialVerifier as never,
    rateLimitService as never,
    sessionService as never,
    {} as never, // passwordHashService (não usado no login)
    {} as never, // passwordPolicyService (não usado no login)
    {} as never, // emailNotifier (não usado no login)
    auditService as never,
    mfaService as never,
    mfaConfig as never,
  );

  return { service, mocks };
}

describe("AuthService.login — interruptor de MFA (T131)", () => {
  it("MFA desativado + conta sem fator → sessão normal", async () => {
    const { service, mocks } = build(false, false);
    const outcome = await service.login("e@x.test", "senha", METADATA);
    expect(outcome.kind).toBe("session");
    expect(mocks.issue).toHaveBeenCalledTimes(1);
    expect(mocks.createLoginChallenge).not.toHaveBeenCalled();
  });

  it("MFA desativado + conta com fator ativo → nega sem bypass (sem sessão, sem challenge)", async () => {
    const { service, mocks } = build(false, true);
    await expect(service.login("e@x.test", "senha", METADATA)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.createLoginChallenge).not.toHaveBeenCalled();
    // A negação é auditada como login_failed (best-effort), nunca revela o motivo.
    expect(mocks.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "login_failed", result: "failure" }),
    );
  });

  it("MFA ativado + conta com fator ativo → challenge de 2º fator (sem sessão)", async () => {
    const { service, mocks } = build(true, true);
    const outcome = await service.login("e@x.test", "senha", METADATA);
    expect(outcome).toEqual({
      kind: "mfa_required",
      challengeToken: "challenge-opaco",
    });
    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.createLoginChallenge).toHaveBeenCalledTimes(1);
  });
});

/** T226 — R-02: o link de senha (30 min, só o mais novo, uso único). */
describe("AuthService — redefinição de senha (T226)", () => {
  function montar(consumidos: number) {
    const tx = {
      accessPasswordResetToken: {
        updateMany: jest.fn().mockResolvedValue({ count: consumidos }),
      },
      accessUser: { update: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      accessUser: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ ...USUARIO, email: "e@x.test" }),
      },
      accessPasswordResetToken: {
        updateMany: jest.fn().mockReturnValue("anular"),
        create: jest.fn().mockReturnValue("criar"),
        findFirst: jest.fn().mockResolvedValue({
          id: "tok-1",
          userId: USUARIO.id,
          user: USUARIO,
        }),
      },
      $transaction: jest.fn(async (arg: unknown) =>
        typeof arg === "function" ? (arg as (t: unknown) => unknown)(tx) : arg,
      ),
    };
    const rate = {
      assertRequestRateNotExceeded: jest.fn().mockResolvedValue(undefined),
      assertNotRateLimited: jest.fn().mockResolvedValue(undefined),
      recordAttempt: jest.fn().mockResolvedValue(undefined),
    };
    const notifier = {
      notifyPasswordResetRequested: jest.fn().mockResolvedValue(undefined),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new AuthService(
      prisma as never,
      {} as never,
      rate as never,
      { revokeAllForUser: jest.fn().mockResolvedValue(0) } as never,
      { hash: jest.fn().mockResolvedValue("hash") } as never,
      {
        isValid: jest.fn().mockReturnValue(true),
        validate: jest.fn().mockReturnValue([]),
      } as never,
      notifier as never,
      audit as never,
      {} as never,
      {} as never,
    );
    return { service, prisma, tx, audit };
  }

  it("o token novo vence em 30 min e os anteriores ainda abertos são anulados na mesma transação", async () => {
    const { service, prisma } = montar(1);
    const antes = Date.now();
    await service.requestPasswordReset("e@x.test", METADATA);
    const anular = prisma.accessPasswordResetToken.updateMany.mock.calls[0][0];
    expect(anular.where).toMatchObject({ userId: USUARIO.id, usedAt: null });
    const criado = prisma.accessPasswordResetToken.create.mock.calls[0][0];
    const ttl = criado.data.expiresAt.getTime() - antes;
    expect(ttl).toBeGreaterThanOrEqual(30 * 60 * 1000 - 1000);
    expect(ttl).toBeLessThanOrEqual(30 * 60 * 1000 + 1000);
    // As duas operações vão juntas (anular + criar).
    expect(prisma.$transaction).toHaveBeenCalledWith(["anular", "criar"]);
  });

  it("uso único: o consumo é condicional; se outro uso chegou antes, recusa sem trocar a senha", async () => {
    const { service, tx } = montar(0);
    await expect(
      service.resetPassword("tok", "uma-senha-bem-longa-123", METADATA),
    ).rejects.toThrow("Bad Request");
    expect(tx.accessPasswordResetToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "tok-1", usedAt: null }),
      }),
    );
    expect(tx.accessUser.update).not.toHaveBeenCalled();
  });

  it("consumido agora: a senha é trocada", async () => {
    const { service, tx } = montar(1);
    await service.resetPassword("tok", "uma-senha-bem-longa-123", METADATA);
    expect(tx.accessUser.update).toHaveBeenCalledTimes(1);
  });
});
