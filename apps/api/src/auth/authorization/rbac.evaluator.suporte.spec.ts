import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type { AuthorizationAction } from "./permission.types";

/**
 * T238 — Suporte (D1): toda conta do painel lê, abre e responde os próprios
 * chamados (o serviço filtra pelo solicitante); o colaborador não tem
 * Suporte; o master técnico atende (acesso total).
 */
const pode = (
  role: AccessRole,
  companyId: string | null,
  action: AuthorizationAction,
) =>
  evaluatePermission(
    { userId: "u", role, companyId },
    { resource: "suporte", action },
  );

describe("RBAC — suporte (T238)", () => {
  it.each([
    "rh",
    "dp",
    "gestor",
    "financeiro",
    "admin_tecnico",
    "auditor",
    "dpo",
  ] as const)("%s lê, abre e responde", (role) => {
    for (const action of ["read", "create", "alter"] as const) {
      expect(pode(role, "empresa-a", action)).toBe(true);
    }
    expect(pode(role, "empresa-a", "manage")).toBe(false);
  });

  it("colaborador não tem Suporte", () => {
    for (const action of ["read", "create", "alter"] as const) {
      expect(pode("colaborador", "empresa-a", action)).toBe(false);
    }
  });

  it("master técnico atende, com ou sem empresa ativa", () => {
    for (const action of ["read", "create", "alter", "manage"] as const) {
      expect(pode("master_tecnico", null, action)).toBe(true);
      expect(pode("master_tecnico", "empresa-a", action)).toBe(true);
    }
  });
});
