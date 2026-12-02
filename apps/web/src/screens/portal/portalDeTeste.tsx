/** T224 — contexto falso do Portal para os testes das telas (sintético). */
import type { ReactNode } from "react";
import { vi } from "vitest";
import type { PerfilDoPortal } from "../../api/portalClient";
import { ProvedorDoPortal, type ContextoDoPortal } from "./contextoDoPortal";

export const PERFIL_DE_TESTE: PerfilDoPortal = {
  nome: "Pessoa Sintética Exemplo",
  emailLogin: "pessoa@example.test",
  empresa: { nome: "Empresa Exemplo", codigo: "EXE", cnpj: "11222333000181" },
  temEscala: true,
  cargo: "Analista",
  departamento: "Operações",
  tipoVinculo: "clt",
  admissao: "2025-01-10",
  matricula: "001",
  pendencias: { pesquisas: 1, pedidosEmAberto: 0, alteracaoPendente: false },
};

export function contextoDeTeste(
  extra: Partial<ContextoDoPortal> = {},
): ContextoDoPortal {
  return {
    perfil: PERFIL_DE_TESTE,
    recarregarPerfil: vi.fn(),
    navegar: vi.fn(),
    abrirAlterarSenha: vi.fn(),
    sair: vi.fn(),
    celular: false,
    ...extra,
  };
}

export function NoPortal({
  children,
  contexto = contextoDeTeste(),
}: {
  readonly children: ReactNode;
  readonly contexto?: ContextoDoPortal;
}) {
  return <ProvedorDoPortal value={contexto}>{children}</ProvedorDoPortal>;
}
