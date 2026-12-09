import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("./exportacoesClient");
vi.mock("./csrfClient", () => ({
  getCsrfToken: vi.fn(() => "token-de-teste"),
  refreshCsrfToken: vi.fn(async () => "token-renovado"),
  clearCsrfToken: vi.fn(),
}));

import { clearCsrfToken, getCsrfToken, refreshCsrfToken } from "./csrfClient";
import {
  ExportacaoNaoRegistrada,
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "./exportacoesClient";

function resposta(status: number): Response {
  return new Response(status === 204 ? null : "{}", { status });
}

describe("exportacoesClient (T242, R-227)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(getCsrfToken).mockReturnValue("token-de-teste");
    vi.mocked(clearCsrfToken).mockClear();
    vi.mocked(refreshCsrfToken).mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("registra só o tipo quando não há recurso, com o token CSRF", async () => {
    fetchMock.mockResolvedValue(resposta(204));
    await registrarExportacao("colaboradores");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("/v1/exportacoes");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect((init.headers as Record<string, string>)["x-csrf-token"]).toBe(
      "token-de-teste",
    );
    expect(JSON.parse(init.body as string)).toEqual({ tipo: "colaboradores" });
  });

  it("registra o tipo e o recurso quando há um registro único", async () => {
    fetchMock.mockResolvedValue(resposta(201));
    await registrarExportacao("ficha_do_colaborador", "pessoa-1");
    const [, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      tipo: "ficha_do_colaborador",
      recursoId: "pessoa-1",
    });
  });

  it("sem token em memória, renova antes de enviar", async () => {
    vi.mocked(getCsrfToken).mockReturnValue(null);
    fetchMock.mockResolvedValue(resposta(204));
    await registrarExportacao("dashboard");
    expect(refreshCsrfToken).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect((init.headers as Record<string, string>)["x-csrf-token"]).toBe(
      "token-renovado",
    );
  });

  it("resposta não-ok lança ExportacaoNaoRegistrada com o status", async () => {
    fetchMock.mockResolvedValue(resposta(500));
    const erro = await registrarExportacao("escala").catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ExportacaoNaoRegistrada);
    expect((erro as ExportacaoNaoRegistrada).status).toBe(500);
    expect(clearCsrfToken).not.toHaveBeenCalled();
  });

  it("401 descarta o token e lança", async () => {
    fetchMock.mockResolvedValue(resposta(401));
    await expect(registrarExportacao("beneficios")).rejects.toBeInstanceOf(
      ExportacaoNaoRegistrada,
    );
    expect(clearCsrfToken).toHaveBeenCalledTimes(1);
  });

  it("a mensagem padrão da falha", () => {
    expect(MENSAGEM_EXPORTACAO_NAO_REGISTRADA).toBe(
      "Não foi possível exportar agora. Tente de novo.",
    );
  });
});
