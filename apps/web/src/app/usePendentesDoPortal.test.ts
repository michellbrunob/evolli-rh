import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Função comum (não espiã) controlada pelo teste: conta as chamadas e
// devolve o que cada caso pede.
const estado = vi.hoisted(() => ({
  chamadas: 0,
  resposta: (): Promise<{ pendentes: number }> =>
    Promise.resolve({ pendentes: 0 }),
}));
vi.mock("../api/portalClient", () => ({
  contarPendentesDoPortal: () => {
    estado.chamadas += 1;
    return estado.resposta();
  },
}));

import { usePendentesDoPortal } from "./usePendentesDoPortal";

describe("T224 — pendências do Portal no menu", () => {
  beforeEach(() => {
    estado.chamadas = 0;
    estado.resposta = () => Promise.resolve({ pendentes: 0 });
  });

  it("RH com empresa ativa: lê e devolve o contador do Portal", async () => {
    estado.resposta = () => Promise.resolve({ pendentes: 4 });
    const { result } = renderHook(() =>
      usePendentesDoPortal("rh", true, "dashboard"),
    );
    await waitFor(() =>
      expect(result.current).toEqual({ "portal-colaborador": 4 }),
    );
  });

  it("outros papéis ou sem empresa ativa: nem lê", () => {
    renderHook(() => usePendentesDoPortal("gestor", true, "dashboard"));
    renderHook(() => usePendentesDoPortal("rh", false, "dashboard"));
    expect(estado.chamadas).toBe(0);
  });

  it("falha na leitura: sem contador", async () => {
    estado.resposta = () => Promise.reject(new Error("falha sintética"));
    const { result } = renderHook(() =>
      usePendentesDoPortal("dp", true, "dashboard"),
    );
    await waitFor(() => expect(estado.chamadas).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toEqual({});
  });

  it("relê a cada troca de tela", async () => {
    estado.resposta = () => Promise.resolve({ pendentes: 1 });
    const { rerender } = renderHook(
      ({ d }) => usePendentesDoPortal("rh", true, d),
      { initialProps: { d: "dashboard" } },
    );
    rerender({ d: "portal-colaborador" });
    await waitFor(() => expect(estado.chamadas).toBe(2));
  });
});
