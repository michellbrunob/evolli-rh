import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type {
  AuthorizationAction,
  AuthorizationResource,
} from "./permission.types";

/** T218 — matriz do PDI (D3): capacidade e fronteira de empresa. */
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

describe("T218 — RBAC do PDI", () => {
  it("pdi: rh, dp, gestor e master leem; só rh e dp criam e alteram", () => {
    expect(quem("pdi", "read")).toEqual([
      "master_tecnico",
      "rh",
      "dp",
      "gestor",
    ]);
    expect(quem("pdi", "create")).toEqual(["rh", "dp"]);
    expect(quem("pdi", "alter")).toEqual(["rh", "dp"]);
    expect(quem("pdi", "manage")).toEqual([]);
  });

  it("condução: rh, dp e gestor; nunca master", () => {
    expect(quem("conducao_pdi", "alter")).toEqual(["rh", "dp", "gestor"]);
    expect(quem("conducao_pdi", "read")).toEqual([]);
    expect(pode("master_tecnico", "conducao_pdi", "alter")).toBe(false);
  });

  it("nota privada: só rh e gestor", () => {
    expect(quem("nota_privada_pdi", "read")).toEqual(["rh", "gestor"]);
    expect(quem("nota_privada_pdi", "alter")).toEqual(["rh", "gestor"]);
    expect(pode("dp", "nota_privada_pdi", "read")).toBe(false);
  });

  it("anexo: rh, dp e gestor baixam; modelos: rh e dp operam, master lê", () => {
    expect(quem("anexo_pdi", "read")).toEqual(["rh", "dp", "gestor"]);
    expect(quem("modelo_pdi", "read")).toEqual(["master_tecnico", "rh", "dp"]);
    expect(quem("modelo_pdi", "create")).toEqual(["rh", "dp"]);
    expect(quem("modelo_pdi", "alter")).toEqual(["rh", "dp"]);
  });

  it("fronteira: só a mesma empresa; sem empresa ativa, nada", () => {
    expect(pode("rh", "pdi", "read", EMPRESA)).toBe(true);
    expect(pode("rh", "pdi", "read", OUTRA)).toBe(false);
    expect(pode("gestor", "conducao_pdi", "alter", OUTRA)).toBe(false);
    expect(pode("master_tecnico", "pdi", "read", undefined, null)).toBe(false);
    expect(pode("rh", "pdi", "read", undefined, null)).toBe(false);
    expect(pode("master_tecnico", "pdi", "read", EMPRESA)).toBe(true);
  });

  it("DP e master nunca leem a nota privada, nem na própria empresa", () => {
    expect(pode("dp", "nota_privada_pdi", "read", EMPRESA)).toBe(false);
    expect(pode("master_tecnico", "nota_privada_pdi", "read", EMPRESA)).toBe(
      false,
    );
    expect(pode("gestor", "nota_privada_pdi", "read", EMPRESA)).toBe(true);
  });
});
