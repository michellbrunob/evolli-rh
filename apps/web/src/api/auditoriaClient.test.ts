import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AuditoriaApiError,
  exportarEventosDeAuditoria,
  listarEventosDeAuditoria,
  parametrosDosFiltros,
} from "./auditoriaClient";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("auditoriaClient (T250)", () => {
  it("período em dias civis de Brasília, do início ao fim do dia", () => {
    const params = parametrosDosFiltros({
      de: "2026-12-01",
      ate: "2026-12-11",
    });
    expect(params.get("occurredFrom")).toBe("2026-12-01T00:00:00-03:00");
    expect(params.get("occurredTo")).toBe("2026-12-11T23:59:59.999-03:00");
  });

  it("filtro vazio não vai à query", () => {
    expect(parametrosDosFiltros({}).toString()).toBe("");
    const params = parametrosDosFiltros({
      actorUserId: "u1",
      action: "logout",
      companyId: "e1",
      colaboradorId: "c1",
      result: "denied",
    });
    expect(Object.fromEntries(params)).toEqual({
      actorUserId: "u1",
      action: "logout",
      companyId: "e1",
      colaboradorId: "c1",
      result: "denied",
    });
  });

  it("lista com página e tamanho; erro vira AuditoriaApiError com o status", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [], page: 2, pageSize: 25, total: 0 }),
          {
            status: 200,
          },
        ),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    const pagina = await listarEventosDeAuditoria({ action: "logout" }, 2, 25);
    expect(pagina.page).toBe(2);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "/v1/audit/events?action=logout&page=2&pageSize=25",
    );

    await expect(listarEventosDeAuditoria({}, 1, 25)).rejects.toEqual(
      new AuditoriaApiError(403),
    );
  });

  it("exportação pede o CSV com os mesmos filtros", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("csv", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const blob = await exportarEventosDeAuditoria({ result: "failure" });
    expect(blob.size).toBe(3);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "/v1/audit/events/export?result=failure",
    );
  });
});
