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
  it("fora o master (T221), só rh e dp leem, comentam e alteram", () => {
    for (const acao of ["read", "create", "alter"] as const) {
      expect(quem("comentario_colaborador", acao)).toEqual([
        "master_tecnico",
        "rh",
        "dp",
      ]);
    }
    expect(quem("comentario_colaborador", "manage")).toEqual([
      "master_tecnico",
    ]);
  });

  it("fronteira: só a mesma empresa; sem empresa ativa, nada", () => {
    expect(pode("rh", "comentario_colaborador", "read", EMPRESA)).toBe(true);
    expect(pode("dp", "comentario_colaborador", "alter", OUTRA)).toBe(false);
    expect(pode("rh", "comentario_colaborador", "read", undefined, null)).toBe(
      false,
    );
  });

  it("master_tecnico: acesso total (T221)", () => {
    for (const acao of ["read", "create", "alter", "manage"] as const) {
      expect(
        pode("master_tecnico", "comentario_colaborador", acao, EMPRESA),
      ).toBe(true);
      expect(
        pode("master_tecnico", "comentario_colaborador", acao, OUTRA),
      ).toBe(true);
      expect(
        pode("master_tecnico", "comentario_colaborador", acao, undefined, null),
      ).toBe(true);
    }
  });
});
