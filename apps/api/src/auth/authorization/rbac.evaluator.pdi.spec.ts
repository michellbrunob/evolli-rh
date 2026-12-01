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
  it("pdi: rh, dp, gestor e master leem; rh, dp e master (T221) criam e alteram", () => {
    expect(quem("pdi", "read")).toEqual([
      "master_tecnico",
      "rh",
      "dp",
      "gestor",
    ]);
    expect(quem("pdi", "create")).toEqual(["master_tecnico", "rh", "dp"]);
    expect(quem("pdi", "alter")).toEqual(["master_tecnico", "rh", "dp"]);
    expect(quem("pdi", "manage")).toEqual(["master_tecnico"]);
  });

  it("condução: rh, dp, gestor e master (T221)", () => {
    expect(quem("conducao_pdi", "alter")).toEqual([
      "master_tecnico",
      "rh",
      "dp",
      "gestor",
    ]);
    expect(quem("conducao_pdi", "read")).toEqual(["master_tecnico"]);
    expect(pode("master_tecnico", "conducao_pdi", "alter")).toBe(true);
  });

  it("nota privada: só rh, gestor e master (T221)", () => {
    expect(quem("nota_privada_pdi", "read")).toEqual([
      "master_tecnico",
      "rh",
      "gestor",
    ]);
    expect(quem("nota_privada_pdi", "alter")).toEqual([
      "master_tecnico",
      "rh",
      "gestor",
    ]);
    expect(pode("dp", "nota_privada_pdi", "read")).toBe(false);
  });

  it("anexo: rh, dp, gestor e master baixam; modelos: rh, dp e master operam", () => {
    expect(quem("anexo_pdi", "read")).toEqual([
      "master_tecnico",
      "rh",
      "dp",
      "gestor",
    ]);
    expect(quem("modelo_pdi", "read")).toEqual(["master_tecnico", "rh", "dp"]);
    expect(quem("modelo_pdi", "create")).toEqual([
      "master_tecnico",
      "rh",
      "dp",
    ]);
    expect(quem("modelo_pdi", "alter")).toEqual(["master_tecnico", "rh", "dp"]);
  });

  it("fronteira: só a mesma empresa; sem empresa ativa, nada (exceto master, T221)", () => {
    expect(pode("rh", "pdi", "read", EMPRESA)).toBe(true);
    expect(pode("rh", "pdi", "read", OUTRA)).toBe(false);
    expect(pode("gestor", "conducao_pdi", "alter", OUTRA)).toBe(false);
    expect(pode("master_tecnico", "pdi", "read", undefined, null)).toBe(true);
    expect(pode("rh", "pdi", "read", undefined, null)).toBe(false);
    expect(pode("master_tecnico", "pdi", "read", EMPRESA)).toBe(true);
    expect(pode("master_tecnico", "pdi", "alter", OUTRA)).toBe(true);
  });

  it("DP nunca lê a nota privada; master lê (T221)", () => {
    expect(pode("dp", "nota_privada_pdi", "read", EMPRESA)).toBe(false);
    expect(pode("master_tecnico", "nota_privada_pdi", "read", EMPRESA)).toBe(
      true,
    );
    expect(pode("gestor", "nota_privada_pdi", "read", EMPRESA)).toBe(true);
  });
});

/** T222 — Reuniões 1:1: RH, DP, gestor (time, no service) e master. */
describe("T222 — RBAC das Reuniões 1:1", () => {
  it("1:1: rh, dp, gestor e master leem, registram e alteram", () => {
    for (const acao of ["read", "create", "alter"] as const) {
      expect(quem("reuniao_1a1", acao)).toEqual([
        "master_tecnico",
        "rh",
        "dp",
        "gestor",
      ]);
    }
  });
  it("nota privada: só rh, gestor (o da 1:1, no service) e master", () => {
    expect(quem("nota_privada_1a1", "read")).toEqual([
      "master_tecnico",
      "rh",
      "gestor",
    ]);
    expect(quem("nota_privada_1a1", "alter")).toEqual([
      "master_tecnico",
      "rh",
      "gestor",
    ]);
  });
  it("lembrete aos gestores: rh, dp e master", () => {
    expect(quem("lembrete_1a1", "create")).toEqual([
      "master_tecnico",
      "rh",
      "dp",
    ]);
    expect(quem("lembrete_1a1", "read")).toEqual([
      "master_tecnico",
      "rh",
      "dp",
    ]);
  });
  it("fronteira de empresa", () => {
    expect(pode("rh", "reuniao_1a1", "read", OUTRA)).toBe(false);
    expect(pode("gestor", "reuniao_1a1", "create", EMPRESA)).toBe(true);
    expect(pode("rh", "reuniao_1a1", "read", undefined, null)).toBe(false);
  });
});
