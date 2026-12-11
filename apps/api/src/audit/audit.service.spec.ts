import { PinoLogger } from "nestjs-pino";
import { AuditAction } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { AUDIT_EXPORT_MAX_EVENTS, AuditService } from "./audit.service";
import { AUDIT_ACTIONS } from "./audit.types";

function createLoggerMock() {
  return {
    setContext: jest.fn(),
    error: jest.fn(),
  } as unknown as PinoLogger & { setContext: jest.Mock; error: jest.Mock };
}

function createPrismaMock() {
  return {
    auditEvent: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
    },
    empresa: { findMany: jest.fn().mockResolvedValue([]) },
  } as unknown as PrismaService & {
    auditEvent: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      count: jest.Mock;
    };
    empresa: { findMany: jest.Mock };
  };
}

const baseUserEvent = {
  actorType: "user" as const,
  actorUserId: "user-1",
  actorRole: "admin_tecnico" as const,
  action: "login_succeeded" as const,
  resource: "access_session" as const,
  resourceId: "session-1",
  ip: "203.0.113.5",
  userAgent: "jest-agent",
  result: "success" as const,
  requestId: "req-1",
};

describe("AuditService", () => {
  it("record() persiste evento de ator usuário com os metadados esperados, nada além disso", async () => {
    const prisma = createPrismaMock();
    prisma.auditEvent.create.mockResolvedValue({});
    const service = new AuditService(prisma, createLoggerMock());

    await service.record(baseUserEvent);

    expect(prisma.auditEvent.create).toHaveBeenCalledTimes(1);
    const data = prisma.auditEvent.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      actorType: "user",
      actorUserId: "user-1",
      actorRole: "admin_tecnico",
      action: "login_succeeded",
      resource: "access_session",
      resourceId: "session-1",
      ip: "203.0.113.5",
      userAgent: "jest-agent",
      result: "success",
      requestId: "req-1",
    });
    expect(data.occurredAt).toBeInstanceOf(Date);
    // Nenhum campo além do conjunto fechado — em particular, nenhum
    // dado_anterior/dado_novo, nunca aceito por RecordAuditEventInput.
    expect(Object.keys(data).sort()).toEqual(
      [
        "occurredAt",
        "actorType",
        "actorUserId",
        "actorRole",
        "companyId",
        "unitId",
        "teamId",
        "action",
        "resource",
        "resourceId",
        "ip",
        "userAgent",
        "result",
        "requestId",
        "correlationId",
      ].sort(),
    );
  });

  it("record() persiste evento de ator sistema (sem usuário resolvido), papel nunca preenchido", async () => {
    const prisma = createPrismaMock();
    prisma.auditEvent.create.mockResolvedValue({});
    const service = new AuditService(prisma, createLoggerMock());

    await service.record({
      actorType: "system",
      actorSystemId: "auth-service:login",
      action: "login_failed",
      resource: "access_user",
      resourceId: null,
      ip: null,
      userAgent: null,
      result: "failure",
      requestId: "req-2",
    });

    const data = prisma.auditEvent.create.mock.calls[0][0].data;
    expect(data.actorType).toBe("system");
    expect(data.actorSystemId).toBe("auth-service:login");
    expect(data).not.toHaveProperty("actorUserId");
    expect(data).not.toHaveProperty("actorRole");
  });

  it("record() trunca user-agent muito longo (minimização)", async () => {
    const prisma = createPrismaMock();
    prisma.auditEvent.create.mockResolvedValue({});
    const service = new AuditService(prisma, createLoggerMock());

    const longUserAgent = "x".repeat(1000);
    await service.record({ ...baseUserEvent, userAgent: longUserAgent });

    const data = prisma.auditEvent.create.mock.calls[0][0].data;
    expect(data.userAgent.length).toBeLessThan(1000);
  });

  it("record() sem tx: falha de persistência é capturada, nunca propaga (best-effort)", async () => {
    const prisma = createPrismaMock();
    prisma.auditEvent.create.mockRejectedValue(new Error("conexão recusada"));
    const logger = createLoggerMock();
    const service = new AuditService(prisma, logger);

    await expect(service.record(baseUserEvent)).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledTimes(1);
    // Nunca loga a exceção original (poderia conter fragmento de conexão).
    const [loggedFields] = logger.error.mock.calls[0];
    expect(JSON.stringify(loggedFields)).not.toContain("conexão recusada");
  });

  it("record() com tx: falha de persistência propaga (atomicidade com a ação sensível)", async () => {
    const prisma = createPrismaMock();
    const service = new AuditService(prisma, createLoggerMock());
    const failingTx = {
      auditEvent: { create: jest.fn().mockRejectedValue(new Error("db down")) },
    } as never;

    await expect(service.record(baseUserEvent, failingTx)).rejects.toThrow(
      "db down",
    );
  });

  it("recordOrThrow() propaga falha de persistência (nunca resolve silenciosamente)", async () => {
    const prisma = createPrismaMock();
    prisma.auditEvent.create.mockRejectedValue(new Error("db down"));
    (prisma as unknown as { $transaction: jest.Mock }).$transaction = jest
      .fn()
      .mockImplementation((cb) => cb(prisma));
    const service = new AuditService(prisma, createLoggerMock());

    await expect(service.recordOrThrow(baseUserEvent)).rejects.toThrow(
      "db down",
    );
  });

  it("recordOrThrow() resolve normalmente quando a persistência funciona", async () => {
    const prisma = createPrismaMock();
    prisma.auditEvent.create.mockResolvedValue({});
    (prisma as unknown as { $transaction: jest.Mock }).$transaction = jest
      .fn()
      .mockImplementation((cb) => cb(prisma));
    const service = new AuditService(prisma, createLoggerMock());

    await expect(service.recordOrThrow(baseUserEvent)).resolves.toBeUndefined();
  });

  it("findMany() aplica paginação e filtros sem incluir chaves vazias", async () => {
    const prisma = createPrismaMock();
    prisma.auditEvent.findMany.mockResolvedValue([]);
    prisma.auditEvent.count.mockResolvedValue(0);
    const service = new AuditService(prisma, createLoggerMock());

    await service.findMany({}, { page: 2, pageSize: 10 });

    const call = prisma.auditEvent.findMany.mock.calls[0][0];
    expect(call.where).toEqual({});
    expect(call.skip).toBe(10);
    expect(call.take).toBe(10);
  });

  it("AUDIT_ACTIONS runtime está em sincronia com o enum de banco (nenhum drift silencioso)", () => {
    // Regressão: se o enum `AuditAction` do schema.prisma mudar sem
    // atualizar a lista runtime usada pela validação de DTO (@IsIn), este
    // teste falha — evita ação "fechada" na prática só de um lado.
    //
    // A comparação é feita contra o enum **gerado pelo Prisma a partir do
    // schema**, não contra uma lista fixa reescrita à mão: assim o teste
    // continua detectando drift quando uma fatia futura estender o enum,
    // em vez de só exigir que alguém atualize um número aqui.
    const doBanco = Object.values(AuditAction).sort();
    const doRuntime = [...AUDIT_ACTIONS].sort();
    expect(doRuntime).toEqual(doBanco);

    // Verbos da Etapa 0 (Fatias 3/4) continuam presentes — nenhuma extensão
    // posterior pode removê-los silenciosamente.
    expect(AUDIT_ACTIONS).toEqual(
      expect.arrayContaining([
        "login_succeeded",
        "login_failed",
        "logout",
        "session_revoked",
        "session_expired",
        "password_reset_requested",
        "password_reset_completed",
        "user_created",
        "user_role_changed",
        "user_disabled",
        "authorization_denied",
        "rate_limit_blocked",
        "audit_log_read",
      ]),
    );
  });

  // T250 — consulta da tela Auditoria: filtros novos, nomes legíveis,
  // colaborador e exportação.
  describe("consulta da tela Auditoria (T250)", () => {
    function eventoPersistido(parcial: Record<string, unknown> = {}) {
      return {
        id: "evt-1",
        occurredAt: new Date("2026-12-11T10:00:00.000Z"),
        actorType: "user",
        actorUserId: "user-1",
        actorSystemId: null,
        actorRole: "rh",
        companyId: "empresa-1",
        unitId: null,
        teamId: null,
        action: "pessoas_colaborador_atualizado",
        resource: "colaborador",
        resourceId: "colab-1",
        ip: "203.0.113.5",
        userAgent: "jest-agent",
        result: "success",
        requestId: "req-1",
        correlationId: null,
        createdAt: new Date("2026-12-11T10:00:00.000Z"),
        actorUser: { nomeExibicao: "Pessoa Sintética", email: "p@x.test" },
        ...parcial,
      };
    }

    it("filtra por registro exato, lista de registros, resultado e empresa nula", async () => {
      const prisma = createPrismaMock();
      prisma.auditEvent.findMany.mockResolvedValue([]);
      prisma.auditEvent.count.mockResolvedValue(0);
      const service = new AuditService(prisma, createLoggerMock());

      await service.findMany(
        { resourceId: "reg-1", result: "denied" },
        { page: 1, pageSize: 20 },
      );
      expect(prisma.auditEvent.findMany.mock.calls[0][0].where).toEqual({
        resourceId: "reg-1",
        result: "denied",
      });

      await service.findMany(
        { resourceIds: ["a", "b"], companyId: null },
        { page: 1, pageSize: 20 },
      );
      expect(prisma.auditEvent.findMany.mock.calls[1][0].where).toEqual({
        resourceId: { in: ["a", "b"] },
        companyId: null,
      });
    });

    it("registro exato e lista juntos: vale a interseção (AND), nunca a união", async () => {
      const prisma = createPrismaMock();
      prisma.auditEvent.findMany.mockResolvedValue([]);
      prisma.auditEvent.count.mockResolvedValue(0);
      const service = new AuditService(prisma, createLoggerMock());

      await service.findMany(
        { resourceId: "a", resourceIds: ["a", "b"] },
        { page: 1, pageSize: 20 },
      );
      expect(prisma.auditEvent.findMany.mock.calls[0][0].where).toEqual({
        AND: [{ resourceId: "a" }, { resourceId: { in: ["a", "b"] } }],
      });
    });

    it("devolve quem fez pelo nome de exibição (ou e-mail) e o nome da empresa, sem a conta inteira", async () => {
      const prisma = createPrismaMock();
      prisma.auditEvent.findMany.mockResolvedValue([
        eventoPersistido(),
        eventoPersistido({
          id: "evt-2",
          actorUser: { nomeExibicao: null, email: "sem.nome@x.test" },
          companyId: "empresa-2",
        }),
        eventoPersistido({
          id: "evt-3",
          actorType: "system",
          actorUserId: null,
          actorUser: null,
          companyId: null,
        }),
      ]);
      prisma.auditEvent.count.mockResolvedValue(3);
      prisma.empresa.findMany.mockResolvedValue([
        { id: "empresa-1", nome: "Empresa Um" },
      ]);
      const service = new AuditService(prisma, createLoggerMock());

      const result = await service.findMany({}, { page: 1, pageSize: 20 });

      const call = prisma.auditEvent.findMany.mock.calls[0][0];
      expect(call.include).toEqual({
        actorUser: { select: { nomeExibicao: true, email: true } },
      });
      expect(prisma.empresa.findMany.mock.calls[0][0]).toEqual({
        where: { id: { in: ["empresa-1", "empresa-2"] } },
        select: { id: true, nome: true },
      });
      expect(result.items.map((i) => [i.actorNome, i.empresaNome])).toEqual([
        ["Pessoa Sintética", "Empresa Um"],
        ["sem.nome@x.test", null],
        [null, null],
      ]);
      expect(result.items[0]).not.toHaveProperty("actorUser");
      expect(result.total).toBe(3);
    });

    it("ids ligados ao colaborador: o próprio, os registros com ele como dono e os do vínculo, sem repetição", async () => {
      const prisma = createPrismaMock() as unknown as Record<
        string,
        { findMany: jest.Mock }
      >;
      const tabelasDiretas = [
        "vinculoFuncional",
        "documentoMetadado",
        "solicitacaoDocumento",
        "vinculoHorario",
        "contatoColaborador",
        "ausencia",
        "anexoAusencia",
        "fotoColaborador",
        "documentoColaborador",
        "escalaColaborador",
        "dependenteColaborador",
        "pdi",
        "colaboradorComentario",
        "reuniao1a1",
        "portalConvite",
        "portalAlteracaoDados",
        "portalPedido",
        "contaBancariaColaborador",
        "beneficioPessoa",
        "reinicioPeriodoAquisitivo",
      ];
      const tabelasDoVinculo = [
        "alteracaoSalarial",
        "movimentacaoFuncional",
        "alocacaoOrganizacional",
      ];
      for (const t of [...tabelasDiretas, ...tabelasDoVinculo]) {
        prisma[t] = { findMany: jest.fn().mockResolvedValue([]) };
      }
      prisma.vinculoFuncional!.findMany.mockResolvedValue([{ id: "vinc-1" }]);
      prisma.ausencia!.findMany.mockResolvedValue([
        { id: "aus-1" },
        { id: "colab-1" },
      ]);
      prisma.alteracaoSalarial!.findMany.mockResolvedValue([{ id: "sal-1" }]);
      const service = new AuditService(
        prisma as unknown as PrismaService,
        createLoggerMock(),
      );

      const ids = await service.idsLigadosAoColaborador("colab-1");

      expect([...ids].sort()).toEqual(
        ["aus-1", "colab-1", "sal-1", "vinc-1"].sort(),
      );
      for (const t of tabelasDiretas) {
        expect(prisma[t]!.findMany).toHaveBeenCalledWith({
          where: { colaboradorId: "colab-1" },
          select: { id: true },
        });
      }
      for (const t of tabelasDoVinculo) {
        expect(prisma[t]!.findMany).toHaveBeenCalledWith({
          where: { vinculoId: { in: ["vinc-1"] } },
          select: { id: true },
        });
      }
    });

    it("exportação: mesmos filtros, mais recentes primeiro, no máximo 10.000 eventos", async () => {
      const prisma = createPrismaMock();
      prisma.auditEvent.findMany.mockResolvedValue([eventoPersistido()]);
      const service = new AuditService(prisma, createLoggerMock());

      const itens = await service.listarParaExportacao({ action: "logout" });

      const call = prisma.auditEvent.findMany.mock.calls[0][0];
      expect(call.where).toEqual({ action: "logout" });
      expect(call.orderBy).toEqual({ occurredAt: "desc" });
      expect(call.take).toBe(AUDIT_EXPORT_MAX_EVENTS);
      expect(AUDIT_EXPORT_MAX_EVENTS).toBe(10_000);
      expect(itens[0]!.actorNome).toBe("Pessoa Sintética");
    });
  });
});
