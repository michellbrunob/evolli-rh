import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type {
  AuthorizationAction,
  AuthorizationResource,
} from "./permission.types";

/**
 * T224 — Portal do colaborador, lado do RH: convites e a aprovação das
 * alterações de dados. RH e DP com empresa ativa (e o master, pelo acesso
 * total); o próprio colaborador NÃO passa por aqui.
 */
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
const RECURSOS: AuthorizationResource[] = [
  "portal_convite",
  "portal_alteracao_dados",
  // T225 — o Mural do Portal (publicar e moderar): mesma matriz (D1).
  "portal_mural",
];

function pode(
  role: AccessRole,
  resource: AuthorizationResource,
  action: AuthorizationAction,
  alvo?: string,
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

describe("T224 — RBAC do Portal (lado do RH)", () => {
  it.each(RECURSOS)("%s: lê, cria e altera só master, rh e dp", (r) => {
    for (const acao of ["read", "create", "alter"] as const) {
      expect(PAPEIS.filter((p) => pode(p, r, acao))).toEqual([
        "master_tecnico",
        "rh",
        "dp",
      ]);
    }
  });

  it.each(RECURSOS)("%s: o colaborador nunca (nem na própria empresa)", (r) => {
    for (const acao of ["read", "create", "alter", "manage"] as const) {
      expect(pode("colaborador", r, acao, EMPRESA)).toBe(false);
    }
  });

  it.each(RECURSOS)("%s: outra empresa e sem empresa ativa, não", (r) => {
    expect(pode("rh", r, "read", OUTRA)).toBe(false);
    expect(pode("dp", r, "alter", OUTRA)).toBe(false);
    expect(pode("rh", r, "read", undefined, null)).toBe(false);
    expect(pode("rh", r, "read", EMPRESA)).toBe(true);
  });

  it.each(RECURSOS)("%s: ação fora da lista, não", (r) => {
    expect(pode("rh", r, "manage")).toBe(false);
    expect(pode("rh", r, "reset")).toBe(false);
  });
});
