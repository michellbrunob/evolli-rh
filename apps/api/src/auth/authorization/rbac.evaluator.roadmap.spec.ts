import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type { AuthorizationAction } from "./permission.types";

/**
 * T241 — Roadmap (R-209, D1): toda conta do painel vê o quadro, curte e
 * sugere; o colaborador (Portal) não tem Roadmap; a curadoria é só do
 * master técnico (ramo geral do topo, e a guarda própria nas rotas).
 */
const pode = (
  role: AccessRole,
  companyId: string | null,
  action: AuthorizationAction,
) =>
  evaluatePermission(
    { userId: "u", role, companyId },
    { resource: "roadmap", action },
  );

describe("RBAC — roadmap (T241)", () => {
  it.each([
    "rh",
    "dp",
    "gestor",
    "financeiro",
    "admin_tecnico",
    "auditor",
    "dpo",
  ] as const)("%s vê, curte e sugere, sem curadoria", (role) => {
    for (const action of ["read", "create"] as const) {
      expect(pode(role, "empresa-a", action)).toBe(true);
    }
    expect(pode(role, "empresa-a", "alter")).toBe(false);
    expect(pode(role, "empresa-a", "manage")).toBe(false);
  });

  it("colaborador não tem Roadmap", () => {
    for (const action of ["read", "create", "alter"] as const) {
      expect(pode("colaborador", "empresa-a", action)).toBe(false);
    }
  });

  it("master técnico cura, com ou sem empresa ativa", () => {
    for (const action of ["read", "create", "alter", "manage"] as const) {
      expect(pode("master_tecnico", null, action)).toBe(true);
    }
  });
});
