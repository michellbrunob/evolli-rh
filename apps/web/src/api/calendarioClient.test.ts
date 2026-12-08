/**
 * T234 — cliente do Calendário: rotas e métodos do contrato, CSRF só nas
 * escritas, a recusa com código, mensagem e campos, e os nomes das camadas
 * traduzidos entre a tela e o servidor nas preferências.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfToken, setCsrfToken } from "./csrfClient";
import { calendarioClient, ErroDoCalendario } from "./calendarioClient";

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
  return {
    url: url as string,
    metodo: (init as RequestInit).method,
    corpo: (init as RequestInit).body
      ? JSON.parse((init as RequestInit).body as string)
      : undefined,
    headers: (init as RequestInit).headers as Record<string, string>,
  };
}

describe("calendarioClient (T234)", () => {
  it("pessoas: GET sem CSRF, devolve a lista como vem", async () => {
    const lista = [
      { tipo: "usuario", id: "u1", nome: "Conta Teste", detalhe: "RH" },
    ];
    fetchMock.mockResolvedValueOnce(resposta(lista));
    await expect(calendarioClient.pessoas()).resolves.toEqual(lista);
    expect(ultima().url).toBe("/v1/calendario/pessoas");
    expect(ultima().metodo).toBe("GET");
    expect(ultima().headers["x-csrf-token"]).toBeUndefined();
  });

  it("escritas do evento: rota, método e CSRF", async () => {
    fetchMock.mockResolvedValue(resposta({ id: "e1" }));
    await calendarioClient.editarEvento("e1", { concluida: true });
    expect(ultima()).toMatchObject({
      url: "/v1/calendario/eventos/e1",
      metodo: "PATCH",
      corpo: { concluida: true },
    });
    expect(ultima().headers["x-csrf-token"]).toBe("csrf-de-teste");
    await calendarioClient.salvarOcorrencia("e1", "2026-12-14", {
      cancelada: true,
    });
    expect(ultima()).toMatchObject({
      url: "/v1/calendario/eventos/e1/ocorrencias/2026-12-14",
      metodo: "PUT",
    });
    await calendarioClient.dividirSerie("e1", { desde: "2026-12-14" });
    expect(ultima()).toMatchObject({
      url: "/v1/calendario/eventos/e1/dividir",
      metodo: "POST",
      corpo: { desde: "2026-12-14" },
    });
    await calendarioClient.excluirEvento("e1");
    expect(ultima()).toMatchObject({
      url: "/v1/calendario/eventos/e1",
      metodo: "DELETE",
    });
  });

  it("Mural: publicar com o evento a arquivar, editar e excluir", async () => {
    fetchMock.mockResolvedValue(resposta({ publicacaoId: "p1" }));
    await calendarioClient.publicarNoMural({
      titulo: "Café",
      data: "2026-12-10",
      inicio: "15:00",
      arquivarEventoId: "e1",
    });
    expect(ultima()).toMatchObject({
      url: "/v1/calendario/mural",
      metodo: "POST",
      corpo: { arquivarEventoId: "e1" },
    });
    await calendarioClient.editarNoMural("p1", {
      titulo: "Café",
      data: "2026-12-10",
      inicio: "15:00",
    });
    expect(ultima()).toMatchObject({
      url: "/v1/calendario/mural/p1",
      metodo: "PATCH",
    });
    await calendarioClient.excluirDoMural("p1");
    expect(ultima()).toMatchObject({
      url: "/v1/calendario/mural/p1",
      metodo: "DELETE",
    });
  });

  it("a recusa traz código, mensagem e os campos", async () => {
    fetchMock.mockResolvedValueOnce(
      resposta(
        {
          codigo: "dados_invalidos",
          mensagem: "Revise os campos destacados.",
          camposDoCalendario: [
            { campo: "titulo", mensagem: "Dê um título ao evento." },
            { campo: 3, mensagem: "inválido" },
          ],
        },
        422,
      ),
    );
    const erro = await calendarioClient
      .criarEvento({
        tipo: "reuniao",
        titulo: "",
        data: "2026-12-10",
        visibilidade: "equipe",
        recorrencia: {
          tipo: "nenhuma",
          intervalo: 1,
          dias: null,
          ate: null,
          vezes: null,
        },
        participantes: { usuarioIds: [], colaboradorIds: [] },
      })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDoCalendario);
    expect(erro).toMatchObject({
      status: 422,
      codigo: "dados_invalidos",
      mensagem: "Revise os campos destacados.",
      campos: [{ campo: "titulo", mensagem: "Dê um título ao evento." }],
    });
  });

  it("preferências: as camadas vão e voltam com os nomes do servidor", async () => {
    fetchMock.mockResolvedValueOnce(
      resposta({
        visao: "lista",
        camadas: ["agenda", "ausencia", "aniver", "feriado"],
        fimDeSemana: "auto",
        inicioSemana: 1,
      }),
    );
    await expect(calendarioClient.preferencias()).resolves.toEqual({
      visao: "lista",
      camadas: ["agenda", "ausencias", "aniversarios", "datas"],
      fimDeSemana: "auto",
      inicioSemana: 1,
    });

    fetchMock.mockResolvedValueOnce(resposta(null));
    await expect(calendarioClient.preferencias()).resolves.toBeNull();

    const enviadas = {
      visao: "mes" as const,
      camadas: ["prazos", "dp", "datas"] as const,
      fimDeSemana: "sempre" as const,
      inicioSemana: 0 as const,
    };
    fetchMock.mockResolvedValueOnce(
      resposta({ ...enviadas, camadas: ["prazo", "dp", "feriado"] }),
    );
    await expect(
      calendarioClient.salvarPreferencias(enviadas),
    ).resolves.toMatchObject({ camadas: ["prazos", "dp", "datas"] });
    expect(ultima().metodo).toBe("PUT");
    expect(ultima().corpo.camadas).toEqual(["prazo", "dp", "feriado"]);
  });
});
