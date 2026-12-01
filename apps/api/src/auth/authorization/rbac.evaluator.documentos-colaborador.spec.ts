import { AccessRole } from "@prisma/client";
import { evaluatePermission } from "./rbac.evaluator";
import type { AuthorizationAction } from "./permission.types";

/**
 * T213 — documentos do colaborador com arquivo (ADR 0021):
 * - rh e dp: lista, envio, troca/remoção e download, só na própria empresa;
 * - master_tecnico: acesso total (T221), em qualquer empresa;
 * - demais papéis: negados.
 */
const A = "empresa-a";
const B = "empresa-b";

const pode = (
  role: AccessRole,
  companyId: string | null,
  resource:
    | "documento_colaborador"
    | "conteudo_documento_colaborador"
    | "tipo_documento_personalizado",
  action: AuthorizationAction,
  targetCompanyId?: string | null,
) =>
  evaluatePermission(
    { userId: "u", role, companyId },
    {
      resource,
      action,
      ...(targetCompanyId !== undefined ? { targetCompanyId } : {}),
    },
  );

describe("RBAC — documentos do colaborador (T213)", () => {
  describe.each(["rh", "dp"] as const)("%s", (role) => {
    it.each(["read", "create", "alter"] as const)(
      "documento_colaborador/%s: só na própria empresa",
      (action) => {
        expect(pode(role, A, "documento_colaborador", action)).toBe(true);
        expect(pode(role, A, "documento_colaborador", action, A)).toBe(true);
        expect(pode(role, A, "documento_colaborador", action, B)).toBe(false);
        expect(pode(role, null, "documento_colaborador", action)).toBe(false);
      },
    );

    it("baixa o conteúdo só na própria empresa", () => {
      expect(pode(role, A, "conteudo_documento_colaborador", "read")).toBe(
        true,
      );
      expect(pode(role, A, "conteudo_documento_colaborador", "read", A)).toBe(
        true,
      );
      expect(pode(role, A, "conteudo_documento_colaborador", "read", B)).toBe(
        false,
      );
    });

    it("ações fora do conjunto são negadas", () => {
      expect(pode(role, A, "documento_colaborador", "manage", A)).toBe(false);
      expect(pode(role, A, "conteudo_documento_colaborador", "alter", A)).toBe(
        false,
      );
    });
  });

  describe("master_tecnico", () => {
    it("master_tecnico: acesso total (T221)", () => {
      for (const resource of [
        "documento_colaborador",
        "conteudo_documento_colaborador",
      ] as const) {
        for (const action of ["read", "create", "alter", "manage"] as const) {
          expect(pode("master_tecnico", A, resource, action)).toBe(true);
          expect(pode("master_tecnico", A, resource, action, A)).toBe(true);
          expect(pode("master_tecnico", A, resource, action, B)).toBe(true);
          expect(pode("master_tecnico", null, resource, action, A)).toBe(true);
        }
      }
    });
  });

  it.each([
    "gestor",
    "colaborador",
    "financeiro",
    "auditor",
    "dpo",
    "admin_tecnico",
  ] as const)("%s: negado em tudo", (role) => {
    for (const resource of [
      "documento_colaborador",
      "conteudo_documento_colaborador",
    ] as const) {
      for (const action of ["read", "create", "alter"] as const) {
        expect(pode(role, A, resource, action)).toBe(false);
        expect(pode(role, A, resource, action, A)).toBe(false);
      }
    }
  });
});

describe("RBAC — tipos de documento próprios da empresa (T217)", () => {
  const T = "tipo_documento_personalizado" as const;
  it.each(["rh", "dp"] as const)(
    "%s: lê, cria e altera só na própria empresa",
    (role) => {
      for (const action of ["read", "create", "alter"] as const) {
        expect(pode(role, A, T, action)).toBe(true);
        expect(pode(role, A, T, action, A)).toBe(true);
        expect(pode(role, A, T, action, B)).toBe(false);
        expect(pode(role, null, T, action)).toBe(false);
      }
    },
  );

  it("master_tecnico: acesso total (T221)", () => {
    for (const action of ["read", "create", "alter"] as const) {
      expect(pode("master_tecnico", A, T, action, A)).toBe(true);
      expect(pode("master_tecnico", null, T, action, A)).toBe(true);
      expect(pode("master_tecnico", A, T, action, B)).toBe(true);
    }
  });

  it("nenhuma ação além de ler, criar e alterar", () => {
    expect(pode("rh", A, T, "delete" as AuthorizationAction, A)).toBe(false);
  });
});
