import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type { AuthorizationAction } from "./permission.types";

/**
 * T234 — Calendário do RH (D1):
 * - rh e dp: leem, criam e alteram, só na própria empresa;
 * - master_tecnico: SÓ lê (exceção ao acesso total da T221, decisão D1);
 * - demais papéis (gestor e colaborador inclusive): negados.
 */
const A = "empresa-a";
const B = "empresa-b";

const pode = (
  role: AccessRole,
  companyId: string | null,
  action: AuthorizationAction,
  targetCompanyId?: string | null,
) =>
  evaluatePermission(
    { userId: "u", role, companyId },
    {
      resource: "calendario",
      action,
      ...(targetCompanyId !== undefined ? { targetCompanyId } : {}),
    },
  );

describe("RBAC — calendario (T234)", () => {
  describe.each(["rh", "dp"] as const)("%s", (role) => {
    it.each(["read", "create", "alter"] as const)(
      "%s: só na própria empresa",
      (action) => {
        expect(pode(role, A, action)).toBe(true);
        expect(pode(role, A, action, A)).toBe(true);
        expect(pode(role, A, action, B)).toBe(false);
        expect(pode(role, null, action)).toBe(false);
        expect(pode(role, null, action, A)).toBe(false);
      },
    );

    it("ações fora do conjunto são negadas", () => {
      for (const action of ["manage", "reset"] as const) {
        expect(pode(role, A, action, A)).toBe(false);
      }
    });
  });

  describe("master_tecnico", () => {
    it("lê, com ou sem empresa ativa", () => {
      expect(pode("master_tecnico", A, "read")).toBe(true);
      expect(pode("master_tecnico", A, "read", A)).toBe(true);
      expect(pode("master_tecnico", null, "read")).toBe(true);
      expect(pode("master_tecnico", null, "read", B)).toBe(true);
    });

    it("nunca cria nem altera (D1, exceção ao acesso total)", () => {
      for (const action of ["create", "alter", "manage"] as const) {
        expect(pode("master_tecnico", A, action)).toBe(false);
        expect(pode("master_tecnico", A, action, A)).toBe(false);
        expect(pode("master_tecnico", null, action)).toBe(false);
      }
    });

    it("o acesso total continua valendo nos outros recursos", () => {
      expect(
        evaluatePermission(
          { userId: "u", role: "master_tecnico", companyId: A },
          { resource: "organograma", action: "alter", targetCompanyId: A },
        ),
      ).toBe(true);
    });
  });

  it.each([
    "gestor",
    "colaborador",
    "financeiro",
    "admin_tecnico",
    "auditor",
    "dpo",
  ] as const)("%s: negado em tudo", (role) => {
    for (const action of ["read", "create", "alter"] as const) {
      expect(pode(role, A, action)).toBe(false);
      expect(pode(role, A, action, A)).toBe(false);
    }
  });
});
