import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type {
  AuthorizationAction,
  AuthorizationResource,
} from "./permission.types";

/** T219 — matriz dos comentários da ficha (D4): capacidade e fronteira de empresa. */
const EMPRESA = "empresa-a";
const OUTRA = "empresa-b";
const PAPEIS: AccessRole[] = [
  "master_tecnico",
  "admin_tecnico",
  "rh",
  "dp",
  "gestor",
  "colaborador",
  "financeiro",
  "auditor",
  "dpo",
];

function pode(
  role: AccessRole,
  resource: AuthorizationResource,
  action: AuthorizationAction,
  alvo?: string | null,
  companyId: string | null = EMPRESA,
): boolean {
  return evaluatePermission(
    { userId: "u", role, companyId },
    {
      resource,
      action,
      ...(alvo !== undefined ? { targetCompanyId: alvo } : {}),
    },
  );
}

const quem = (resource: AuthorizationResource, action: AuthorizationAction) =>
  PAPEIS.filter((r) => pode(r, resource, action));

describe("T219 — RBAC dos comentários da ficha", () => {
  it("só rh e dp leem, comentam e alteram", () => {
    for (const acao of ["read", "create", "alter"] as const) {
      expect(quem("comentario_colaborador", acao)).toEqual(["rh", "dp"]);
    }
    expect(quem("comentario_colaborador", "manage")).toEqual([]);
  });

  it("fronteira: só a mesma empresa; sem empresa ativa, nada", () => {
    expect(pode("rh", "comentario_colaborador", "read", EMPRESA)).toBe(true);
    expect(pode("dp", "comentario_colaborador", "alter", OUTRA)).toBe(false);
    expect(pode("rh", "comentario_colaborador", "read", undefined, null)).toBe(
      false,
    );
    expect(
      pode("master_tecnico", "comentario_colaborador", "read", EMPRESA),
    ).toBe(false);
  });
});
