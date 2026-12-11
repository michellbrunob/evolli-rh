import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type { AuthorizationAction } from "./permission.types";

/**
 * T253 — Segurança › Sessões no sistema (S1): só o `master_tecnico` vê as
 * sessões de todas as contas e encerra a de outra pessoa. Nenhum outro papel,
 * em nenhuma empresa, com nenhuma ação.
 */
const pode = (
  role: AccessRole,
  companyId: string | null,
  action: AuthorizationAction,
) =>
  evaluatePermission(
    { userId: "u", role, companyId },
    { resource: "sessoes_sistema", action },
  );

const ACOES = ["read", "create", "alter", "manage"] as const;

describe("RBAC — sessões no sistema (T253)", () => {
  it("master técnico lê e encerra, sem empresa", () => {
    expect(pode("master_tecnico", null, "read")).toBe(true);
    expect(pode("master_tecnico", null, "manage")).toBe(true);
  });

  it.each([
    "admin_tecnico",
    "rh",
    "dp",
    "gestor",
    "financeiro",
    "colaborador",
    "auditor",
    "dpo",
  ] as const)("%s não vê nem encerra sessões de ninguém", (role) => {
    for (const action of ACOES) {
      expect(pode(role, "empresa-a", action)).toBe(false);
      expect(pode(role, null, action)).toBe(false);
    }
  });
});
