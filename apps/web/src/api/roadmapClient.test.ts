/**
 * T241 — cliente do Roadmap: rotas e métodos do contrato, CSRF só nas
 * escritas e a recusa com código e campos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfToken, setCsrfToken } from "./csrfClient";
import {
  COLUNAS_DO_ROADMAP,
  ErroDoRoadmap,
  roadmapClient,
} from "./roadmapClient";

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
  };
}

describe("roadmapClient (T241)", () => {
  it("colunas na ordem da decisão D4", () => {
    expect(COLUNAS_DO_ROADMAP.map((c) => c.titulo)).toEqual([
      "Ideias",
      "Planejado",
      "Em desenvolvimento",
      "Entregue",
    ]);
  });

  it("quadro: GET sem CSRF", async () => {
    fetchMock.mockResolvedValue(resposta({ curadoria: false, itens: [] }));
    await roadmapClient.listar();
    expect(ultima()).toMatchObject({ url: "/v1/roadmap", metodo: "GET" });
    expect(ultima().headers["x-csrf-token"]).toBeUndefined();
  });

  it("escritas com CSRF, rota e corpo certos", async () => {
    fetchMock.mockResolvedValue(resposta({ numero: 3 }, 201));
    await roadmapClient.sugerir("Exportar em planilha");
    expect(ultima()).toMatchObject({
      url: "/v1/roadmap/sugestoes",
      metodo: "POST",
      corpo: { texto: "Exportar em planilha" },
    });
    expect(ultima().headers["x-csrf-token"]).toBe("csrf-de-teste");

    fetchMock.mockResolvedValue(resposta({ curtido: true, curtidas: 1 }));
    await roadmapClient.curtir(3);
    expect(ultima()).toMatchObject({
      url: "/v1/roadmap/itens/3/curtida",
      metodo: "POST",
    });

    const revisao = {
      titulo: "T",
      descricao: "",
      situacao: "ideias",
      destaque: true,
    } as const;
    await roadmapClient.revisar(3, revisao);
    expect(ultima()).toMatchObject({
      url: "/v1/roadmap/itens/3",
      metodo: "PUT",
      corpo: revisao,
    });

    await roadmapClient.recusar(3);
    expect(ultima()).toMatchObject({
      url: "/v1/roadmap/itens/3/recusa",
      metodo: "POST",
    });

    fetchMock.mockResolvedValue(resposta(undefined, 204));
    await expect(roadmapClient.excluir(3)).resolves.toBeUndefined();
    expect(ultima()).toMatchObject({
      url: "/v1/roadmap/itens/3",
      metodo: "DELETE",
    });
  });

  it("recusa vira ErroDoRoadmap com código e campos", async () => {
    fetchMock.mockResolvedValue(
      resposta(
        {
          codigo: "campos_recusados",
          camposDoRoadmap: { texto: "obrigatorio" },
        },
        422,
      ),
    );
    const erro = await roadmapClient.sugerir(" ").catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDoRoadmap);
    expect(erro).toMatchObject({
      status: 422,
      codigo: "campos_recusados",
      campos: { texto: "obrigatorio" },
    });
  });
});
