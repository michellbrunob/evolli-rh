import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type { AuthorizationAction } from "./permission.types";

/**
 * T258 — Folha de Pagamento (F9):
 * - rh e dp: leem, criam e alteram, só na própria empresa ativa;
 * - reabrir folha fechada (`reset`): só rh (DF-11);
 * - master_tecnico: acesso total (cargo de confiança, regra geral da T221;
 *   decisão da proprietária de 14/12/2026);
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
      resource: "folha_pagamento",
      action,
      ...(targetCompanyId !== undefined ? { targetCompanyId } : {}),
    },
  );

describe("RBAC — folha_pagamento (T258)", () => {
  describe.each(["rh", "dp"] as const)("%s", (role) => {
    it.each(["read", "create", "alter"] as const)(
      "%s: só na própria empresa ativa",
      (action) => {
        expect(pode(role, A, action)).toBe(true);
        expect(pode(role, A, action, A)).toBe(true);
        expect(pode(role, A, action, B)).toBe(false);
        expect(pode(role, null, action)).toBe(false);
      },
    );

    it("manage é negado", () => {
      expect(pode(role, A, "manage", A)).toBe(false);
    });
  });

  it("reabrir (reset): só rh, na própria empresa", () => {
    expect(pode("rh", A, "reset")).toBe(true);
    expect(pode("rh", A, "reset", B)).toBe(false);
    expect(pode("rh", null, "reset")).toBe(false);
    expect(pode("dp", A, "reset")).toBe(false);
  });

  it("master_tecnico: acesso total, como nos demais módulos", () => {
    for (const action of [
      "read",
      "create",
      "alter",
      "manage",
      "reset",
    ] as const) {
      expect(pode("master_tecnico", A, action)).toBe(true);
      expect(pode("master_tecnico", A, action, B)).toBe(true);
      expect(pode("master_tecnico", null, action)).toBe(true);
    }
  });

  it.each([
    "admin_tecnico",
    "gestor",
    "colaborador",
    "auditor",
    "dpo",
  ] as const)("%s: negado", (role) => {
    for (const action of ["read", "create", "alter", "reset"] as const) {
      expect(pode(role, A, action, A)).toBe(false);
    }
  });

  it("financeiro: só leitura, na própria empresa", () => {
    expect(pode("financeiro", A, "read", A)).toBe(true);
    expect(pode("financeiro", A, "read", B)).toBe(false);
    for (const action of ["create", "alter", "reset"] as const) {
      expect(pode("financeiro", A, action, A)).toBe(false);
    }
  });
});
