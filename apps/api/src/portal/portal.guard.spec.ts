import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { RecusaDoPortalException } from "./recusa-do-portal";
import type { ExecutionContext } from "@nestjs/common";
import { PortalGuard } from "./portal.guard";

/**
 * T224 — D4: o Portal só abre para a conta `colaborador` com ligação vigente
 * à pessoa NA EMPRESA DA CONTA e vínculo ativo nela; o alvo sai daí, nunca
 * do pedido. Dados sintéticos.
 */
type Conta = { id: string; role: string; companyId: string | null };

function montar(opcoes: {
  conta?: Conta | null;
  ligacao?: { colaboradorId: string; empresaId: string } | null;
  ativo?: boolean;
}) {
  const consultas: { ligacao: unknown[]; vinculo: unknown[] } = {
    ligacao: [],
    vinculo: [],
  };
  const prisma = {
    accessUserColaborador: {
      findFirst: jest.fn(async (a: unknown) => {
        consultas.ligacao.push(a);
        return opcoes.ligacao ?? null;
      }),
    },
    vinculoFuncional: {
      findFirst: jest.fn(async (a: unknown) => {
        consultas.vinculo.push(a);
        return opcoes.ativo === false ? null : { id: "v1" };
      }),
    },
  };
  const audit = { record: jest.fn(async () => undefined) };
  const req: Record<string, unknown> = {
    authUser: opcoes.conta === undefined ? null : opcoes.conta,
    // O que vier no pedido não conta: o alvo é só o da sessão.
    params: { colaboradorId: "pessoa-de-outro" },
    body: { colaboradorId: "pessoa-de-outro", empresaId: "outra" },
    ip: "127.0.0.1",
    get: () => undefined,
    requestId: "r1",
  };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  const guard = new PortalGuard(prisma as never, audit as never);
  return { guard, ctx, req, consultas, audit };
}

const COLAB: Conta = { id: "conta-1", role: "colaborador", companyId: "emp-a" };

describe("T224 — PortalGuard", () => {
  it("sem sessão: 401", async () => {
    const { guard, ctx } = montar({});
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it.each(["rh", "dp", "gestor", "master_tecnico", "financeiro"])(
    "papel %s: 403 (o Portal é só do colaborador)",
    async (role) => {
      const { guard, ctx, audit } = montar({
        conta: { ...COLAB, role },
        ligacao: { colaboradorId: "p1", empresaId: "emp-a" },
      });
      await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(audit.record).toHaveBeenCalledTimes(1);
    },
  );

  it("colaborador sem empresa: 403", async () => {
    const { guard, ctx } = montar({ conta: { ...COLAB, companyId: null } });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("sem ligação vigente: 403 com o código sem_cadastro", async () => {
    const { guard, ctx } = montar({ conta: COLAB, ligacao: null });
    const erro = await guard.canActivate(ctx).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(RecusaDoPortalException);
    expect((erro as RecusaDoPortalException).getStatus()).toBe(403);
    expect((erro as RecusaDoPortalException).codigo).toBe("sem_cadastro");
  });

  it("sem vínculo ativo (desligado): 403", async () => {
    const { guard, ctx } = montar({
      conta: COLAB,
      ligacao: { colaboradorId: "p1", empresaId: "emp-a" },
      ativo: false,
    });
    const erro = await guard.canActivate(ctx).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(RecusaDoPortalException);
    expect((erro as RecusaDoPortalException).getStatus()).toBe(403);
    expect((erro as RecusaDoPortalException).codigo).toBe("sem_vinculo_ativo");
  });

  it("o alvo é a pessoa da ligação na empresa da CONTA, nunca a do pedido", async () => {
    const { guard, ctx, req, consultas } = montar({
      conta: COLAB,
      ligacao: { colaboradorId: "p1", empresaId: "emp-a" },
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.portal).toEqual({
      userId: "conta-1",
      colaboradorId: "p1",
      empresaId: "emp-a",
    });
    expect(consultas.ligacao[0]).toMatchObject({
      where: { userId: "conta-1", empresaId: "emp-a" },
    });
    expect(consultas.vinculo[0]).toMatchObject({
      where: { colaboradorId: "p1", empresaId: "emp-a", situacao: "ativo" },
    });
    // Desativado na empresa não entra (lixeira do cadastro).
    expect(consultas.vinculo[0]).toMatchObject({
      where: {
        colaborador: {
          desativacoes: {
            none: expect.objectContaining({ empresaId: "emp-a" }),
          },
        },
      },
    });
  });
});
