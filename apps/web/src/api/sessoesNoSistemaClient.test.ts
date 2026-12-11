import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SessoesNoSistemaApiError,
  encerrarSessaoNoSistema,
  listarSessoesNoSistema,
} from "./sessoesNoSistemaClient";

vi.mock("./csrfClient", () => ({
  clearCsrfToken: vi.fn(),
  getCsrfToken: vi.fn(() => "csrf-sintetico"),
  refreshCsrfToken: vi.fn(async () => "csrf-novo"),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sessoesNoSistemaClient (T253)", () => {
  it("lista a página pedida, sem cache", async () => {
    const pagina = { items: [], total: 0, online: 0, page: 2, pageSize: 25 };
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(pagina), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listarSessoesNoSistema(2, 25)).resolves.toEqual(pagina);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/v1/sistema/sessoes?page=2&pageSize=25");
    expect(init).toMatchObject({
      credentials: "same-origin",
      cache: "no-store",
    });
  });

  it("falha da lista vira erro com o status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 403 })),
    );
    await expect(listarSessoesNoSistema(1, 25)).rejects.toEqual(
      new SessoesNoSistemaApiError(403),
    );
  });

  it("encerra pelo id, com o token CSRF", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await encerrarSessaoNoSistema("sessao-1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/v1/sistema/sessoes/sessao-1");
    expect(init.method).toBe("DELETE");
    expect(init.headers).toMatchObject({ "x-csrf-token": "csrf-sintetico" });
  });

  it("encerramento recusado vira erro com o status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 404 })),
    );
    await expect(encerrarSessaoNoSistema("sessao-1")).rejects.toEqual(
      new SessoesNoSistemaApiError(404),
    );
  });
});
