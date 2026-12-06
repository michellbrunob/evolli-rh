import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type { AuthorizationAction } from "./permission.types";

/**
 * T230 — organograma da empresa (árvore por gestor direto, posição e selo):
 * - rh e dp: leem e editam, só na própria empresa;
 * - master_tecnico: acesso total (T221);
 * - demais papéis: negados.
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
      resource: "organograma",
      action,
      ...(targetCompanyId !== undefined ? { targetCompanyId } : {}),
    },
  );

describe("RBAC — organograma (T230)", () => {
  describe.each(["rh", "dp"] as const)("%s", (role) => {
    it.each(["read", "alter"] as const)(
      "%s: só na própria empresa",
      (action) => {
        expect(pode(role, A, action, A)).toBe(true);
        expect(pode(role, A, action, B)).toBe(false);
        expect(pode(role, null, action, A)).toBe(false);
      },
    );

    it("ações fora do conjunto são negadas", () => {
      for (const action of ["create", "manage", "reset"] as const) {
        expect(pode(role, A, action, A)).toBe(false);
      }
    });
  });

  it("master_tecnico: acesso total (T221)", () => {
    for (const action of ["read", "alter"] as const) {
      expect(pode("master_tecnico", null, action)).toBe(true);
      expect(pode("master_tecnico", A, action, B)).toBe(true);
    }
  });

  it.each([
    "gestor",
    "colaborador",
    "financeiro",
    "admin_tecnico",
    "auditor",
    "dpo",
  ] as const)("%s: negado em tudo", (role) => {
    for (const action of ["read", "alter"] as const) {
      expect(pode(role, A, action)).toBe(false);
      expect(pode(role, A, action, A)).toBe(false);
    }
  });
});
