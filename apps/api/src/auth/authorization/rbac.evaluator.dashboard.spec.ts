import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type { AuthorizationAction } from "./permission.types";

/** T223 — o relatório do ano do Dashboard: só leitura, RH, DP e o master. */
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
  action: AuthorizationAction,
  alvo?: string | null,
  companyId: string | null = EMPRESA,
): boolean {
  return evaluatePermission(
    { userId: "u", role, companyId },
    {
      resource: "relatorio_anual",
      action,
      ...(alvo !== undefined ? { targetCompanyId: alvo } : {}),
    },
  );
}

describe("T223 — RBAC do relatório do ano", () => {
  it("lê: master (acesso total), rh e dp; os demais papéis, não", () => {
    expect(PAPEIS.filter((r) => pode(r, "read"))).toEqual([
      "master_tecnico",
      "rh",
      "dp",
    ]);
  });

  it("nenhuma ação além de ler (fora o acesso total do master)", () => {
    for (const acao of ["create", "alter", "manage"] as const) {
      expect(PAPEIS.filter((r) => pode(r, acao))).toEqual(["master_tecnico"]);
    }
  });

  it("fronteira: só a empresa ativa; sem empresa ativa, nada", () => {
    expect(pode("rh", "read", EMPRESA)).toBe(true);
    expect(pode("dp", "read", OUTRA)).toBe(false);
    expect(pode("rh", "read", undefined, null)).toBe(false);
  });
});
