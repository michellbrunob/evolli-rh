import { describe, expect, it } from "vitest";
import {
  ROTA_DO_CONVIDAR_O_TIME,
  destinoDaRota,
  paginaDoPortalRh,
  rotaDoDestino,
} from "./rotasDoShell";

describe("T224 — as duas páginas do Portal no painel do RH", () => {
  it("a inicial e Convidar o time são o mesmo destino", () => {
    expect(rotaDoDestino("portal-colaborador")).toBe("#/portal-do-colaborador");
    expect(ROTA_DO_CONVIDAR_O_TIME).toBe("#/portal-do-colaborador/convidar");
    expect(paginaDoPortalRh("#/portal-do-colaborador")).toBe("inicio");
    expect(paginaDoPortalRh("#/portal-do-colaborador/convidar")).toBe(
      "convidar",
    );
    expect(paginaDoPortalRh("#/portal-do-colaborador/convidar/")).toBe(
      "convidar",
    );
    expect(paginaDoPortalRh("#/portal-do-colaborador/outra")).toBeNull();
    expect(destinoDaRota("#/portal-do-colaborador/convidar")).toBe(
      "portal-colaborador",
    );
    expect(destinoDaRota("#/portal-do-colaborador")).toBe("portal-colaborador");
    expect(destinoDaRota("#/portal-do-colaborador/outra")).toBeNull();
  });
});
