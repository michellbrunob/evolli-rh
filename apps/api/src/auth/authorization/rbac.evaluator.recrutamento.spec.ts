import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type {
  AuthorizationAction,
  AuthorizationResource,
} from "./permission.types";

/**
 * T229 — Recrutamento (D-05): só o RH com empresa ativa (e o master
 * técnico, pelo acesso total). DP, gestor, financeiro, colaborador,
 * auditor, DPO e admin técnico são negados.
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

describe("T229 — RBAC do Recrutamento", () => {
  it("recrutamento: lê, cria e altera só master e rh", () => {
    for (const acao of ["read", "create", "alter"] as const) {
      expect(PAPEIS.filter((p) => pode(p, "recrutamento", acao))).toEqual([
        "master_tecnico",
        "rh",
      ]);
    }
  });

  it("curriculo_candidato: só leitura (baixar), só master e rh", () => {
    expect(
      PAPEIS.filter((p) => pode(p, "curriculo_candidato", "read")),
    ).toEqual(["master_tecnico", "rh"]);
    expect(pode("rh", "curriculo_candidato", "alter")).toBe(false);
    expect(pode("rh", "curriculo_candidato", "create")).toBe(false);
  });

  it("DP e gestor nunca (nem na própria empresa)", () => {
    for (const p of ["dp", "gestor", "colaborador"] as const) {
      for (const acao of ["read", "create", "alter", "manage"] as const) {
        expect(pode(p, "recrutamento", acao, EMPRESA)).toBe(false);
      }
    }
  });

  it("outra empresa e sem empresa ativa, não", () => {
    expect(pode("rh", "recrutamento", "read", OUTRA)).toBe(false);
    expect(pode("rh", "curriculo_candidato", "read", OUTRA)).toBe(false);
    expect(pode("rh", "recrutamento", "read", undefined, null)).toBe(false);
    expect(pode("rh", "recrutamento", "read", EMPRESA)).toBe(true);
  });

  it("ação fora da lista, não", () => {
    expect(pode("rh", "recrutamento", "manage")).toBe(false);
    expect(pode("rh", "recrutamento", "reset")).toBe(false);
  });
});
