/**
 * T238 — cliente do Suporte: rotas e métodos do contrato, CSRF só nas
 * escritas, o anexo em octet-stream com os cabeçalhos, a recusa com código
 * e campos, e a avaliação pública sem sessão.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfToken, setCsrfToken } from "./csrfClient";
import { ErroDoSuporte, suporteClient } from "./suporteClient";

const fetchMock = vi.fn();

const resposta = (body: unknown, status = 200) =>
  ({
    ok: status < 400,
    status,
    json: async () => body,
    clone() {
      return this;
    },
  }) as unknown as Response;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  clearCsrfToken();
  setCsrfToken("csrf-de-teste");
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearCsrfToken();
});

function ultima() {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  const i = init as RequestInit;
  return {
    url: url as string,
    metodo: i.method,
    corpo: typeof i.body === "string" ? JSON.parse(i.body) : i.body,
    headers: i.headers as Record<string, string>,
    credentials: i.credentials,
  };
}

describe("suporteClient (T238)", () => {
  it("leituras: GET sem CSRF", async () => {
    fetchMock.mockResolvedValue(resposta({ equipe: false, chamados: [] }));
    await suporteClient.listar();
    expect(ultima()).toMatchObject({
      url: "/v1/suporte/chamados",
      metodo: "GET",
    });
    expect(ultima().headers["x-csrf-token"]).toBeUndefined();
    await suporteClient.detalhe(12);
    expect(ultima().url).toBe("/v1/suporte/chamados/12");
    await suporteClient.contato();
    expect(ultima().url).toBe("/v1/suporte/contato");
    await suporteClient.configuracao();
    expect(ultima().url).toBe("/v1/sistema/suporte");
  });

  it("escritas: rota, método, corpo e CSRF", async () => {
    fetchMock.mockResolvedValue(resposta({ numero: 7 }, 201));
    await expect(
      suporteClient.abrir({
        tipo: "duvida",
        area: "colaboradores",
        relato: "Como cadastro um colaborador?",
      }),
    ).resolves.toEqual({ numero: 7 });
    expect(ultima()).toMatchObject({
      url: "/v1/suporte/chamados",
      metodo: "POST",
      corpo: { tipo: "duvida", area: "colaboradores" },
    });
    expect(ultima().headers["x-csrf-token"]).toBe("csrf-de-teste");

    await suporteClient.responder(7, { texto: "Oi", situacao: "resolvido" });
    expect(ultima()).toMatchObject({
      url: "/v1/suporte/chamados/7/mensagens",
      metodo: "POST",
      corpo: { texto: "Oi", situacao: "resolvido" },
    });
    await suporteClient.alterarSituacao(7, "em_correcao");
    expect(ultima()).toMatchObject({
      url: "/v1/suporte/chamados/7/situacao",
      metodo: "PUT",
      corpo: { situacao: "em_correcao" },
    });
    await suporteClient.avaliar(7, 5);
    expect(ultima()).toMatchObject({
      url: "/v1/suporte/chamados/7/avaliacao",
      metodo: "PUT",
      corpo: { nota: 5 },
    });
    await suporteClient.salvarConfiguracao({ whatsapp: "", tutoriaisUrl: "" });
    expect(ultima()).toMatchObject({
      url: "/v1/sistema/suporte",
      metodo: "PUT",
    });
    fetchMock.mockResolvedValueOnce(resposta(undefined, 204));
    await expect(suporteClient.descartarAnexo("a-1")).resolves.toBeUndefined();
    expect(ultima()).toMatchObject({
      url: "/v1/suporte/anexos/a-1",
      metodo: "DELETE",
    });
  });

  it("anexo: octet-stream com tipo, extensão e nome codificado", async () => {
    fetchMock.mockResolvedValue(
      resposta({ id: "a1", nome: "tela.png", formato: "png", tamanhoBytes: 3 }),
    );
    const arquivo = new File(["abc"], "tela do erro.PNG", {
      type: "image/png",
    });
    await suporteClient.enviarAnexo(arquivo);
    const u = ultima();
    expect(u.url).toBe("/v1/suporte/anexos");
    expect(u.metodo).toBe("POST");
    expect(u.headers).toMatchObject({
      "Content-Type": "application/octet-stream",
      "x-csrf-token": "csrf-de-teste",
      "x-evolli-anexo-tipo": "image/png",
      "x-evolli-anexo-extensao": "png",
      "x-evolli-anexo-nome": "tela%20do%20erro.PNG",
    });
    expect(suporteClient.enderecoDoAnexo("a1")).toBe(
      "/v1/suporte/anexos/a1/arquivo",
    );
  });

  it("recusa: código e campos, sem outros valores", async () => {
    fetchMock.mockResolvedValue(
      resposta(
        {
          codigo: "campos_recusados",
          camposDoSuporte: { relato: "relato_curto", x: 1 },
        },
        422,
      ),
    );
    const erro = await suporteClient
      .abrir({ tipo: "duvida", area: "outro", relato: "curto" })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDoSuporte);
    expect(erro).toMatchObject({
      status: 422,
      codigo: "campos_recusados",
      campos: { relato: "relato_curto" },
    });
  });

  it("avaliação pelo link: sem sessão nem CSRF", async () => {
    fetchMock.mockResolvedValue(
      resposta({ numero: 3, primeiroNome: "Ana", nota: 4, comentario: null }),
    );
    await suporteClient.avaliarPeloLink("tok_123", { nota: 4 });
    expect(ultima()).toMatchObject({
      url: "/v1/publico/suporte/avaliacao/tok_123",
      metodo: "POST",
      corpo: { nota: 4 },
      credentials: "omit",
    });
    expect(ultima().headers["x-csrf-token"]).toBeUndefined();
  });
});
