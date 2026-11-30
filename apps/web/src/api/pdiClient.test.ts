/**
 * T218 — cliente do PDI: rotas do contrato, CSRF só nas escritas, leitura sem
 * cache, anexo em binário com o nome codificado e o PDI vigente no 409.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfToken, setCsrfToken } from "./csrfClient";
import {
  agendaPrevia,
  anexarArquivo,
  ativarPdi,
  comentarEntregavel,
  criarPdi,
  enderecoDoAnexo,
  ErroDoPdi,
  eventosDoPdi,
  excluirPdi,
  extensaoDoArquivo,
  gravarPlano,
  mudarEntregavel,
  pdisDoColaborador,
  pedirAjuste,
  registrarConversa,
} from "./pdiClient";

const fetchMock = vi.fn();
const PDI = "11111111-1111-4111-8111-111111111111";
const ENT = "22222222-2222-4222-8222-222222222222";
const COL = "33333333-3333-4333-8333-333333333333";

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
    init: init as RequestInit,
    headers: (init as RequestInit).headers as Record<string, string>,
  };
}

describe("pdiClient (T218)", () => {
  it("a aba da ficha lê sem CSRF e sem cache", async () => {
    fetchMock.mockResolvedValueOnce(resposta({ historico: [] }));
    await pdisDoColaborador(COL);
    const { url, init, headers } = ultima();
    expect(url).toBe(`/v1/colaboradores/${COL}/pdis`);
    expect(init.method).toBe("GET");
    expect(init.cache).toBe("no-store");
    expect(headers["x-csrf-token"]).toBeUndefined();
  });

  it("criar leva o corpo em JSON e o CSRF", async () => {
    fetchMock.mockResolvedValueOnce(resposta({ id: PDI }, 201));
    await criarPdi({ colaboradorId: COL, titulo: "Plano" });
    const { url, init, headers } = ultima();
    expect(url).toBe("/v1/pdis");
    expect(init.method).toBe("POST");
    expect(headers["x-csrf-token"]).toBe("csrf-de-teste");
    expect(JSON.parse(init.body as string)).toEqual({
      colaboradorId: COL,
      titulo: "Plano",
    });
  });

  it("plano é PUT; ativar é POST sem corpo", async () => {
    fetchMock.mockResolvedValue(resposta({ id: PDI }));
    await gravarPlano(PDI, { categorias: [] });
    expect(ultima().url).toBe(`/v1/pdis/${PDI}/plano`);
    expect(ultima().init.method).toBe("PUT");
    await ativarPdi(PDI);
    expect(ultima().url).toBe(`/v1/pdis/${PDI}/ativar`);
    expect(ultima().init.body).toBeUndefined();
  });

  it("excluir aceita 204 sem corpo", async () => {
    fetchMock.mockResolvedValueOnce(resposta(undefined, 204));
    await expect(excluirPdi(PDI)).resolves.toBeUndefined();
    expect(ultima().init.method).toBe("DELETE");
  });

  it("entregável: concluir, reabrir e pedir ajuste com o texto", async () => {
    fetchMock.mockResolvedValue(resposta({ id: PDI }));
    await mudarEntregavel(PDI, ENT, "concluir");
    expect(ultima().url).toBe(`/v1/pdis/${PDI}/entregaveis/${ENT}/concluir`);
    await mudarEntregavel(PDI, ENT, "reabrir");
    expect(ultima().url).toBe(`/v1/pdis/${PDI}/entregaveis/${ENT}/reabrir`);
    await pedirAjuste(PDI, ENT, "Refazer a parte 2");
    expect(ultima().url).toBe(
      `/v1/pdis/${PDI}/entregaveis/${ENT}/pedir-ajuste`,
    );
    expect(JSON.parse(ultima().init.body as string)).toEqual({
      texto: "Refazer a parte 2",
    });
    await comentarEntregavel(PDI, ENT, "Ok");
    expect(ultima().url).toBe(`/v1/pdis/${PDI}/entregaveis/${ENT}/comentarios`);
  });

  it("conversa e agenda prévia nas rotas do contrato", async () => {
    fetchMock.mockResolvedValue(resposta({ datas: [], total: 0 }));
    await agendaPrevia({
      primeiraConversa: "2026-12-29",
      fim: "2027-02-28",
      cadencia: "mensal",
    });
    expect(ultima().url).toBe(
      "/v1/pdis/agenda-previa?primeiraConversa=2026-12-29&fim=2027-02-28&cadencia=mensal",
    );
    await registrarConversa(PDI, {
      realizadaEm: "2026-11-29",
      modo: "livre",
      texto: "Boa conversa",
    });
    expect(ultima().url).toBe(`/v1/pdis/${PDI}/conversas`);
    await eventosDoPdi(PDI, "conversas");
    expect(ultima().url).toBe(`/v1/pdis/${PDI}/eventos?grupo=conversas`);
  });

  it("anexo vai em binário, com tipo, extensão e nome codificado", async () => {
    fetchMock.mockResolvedValueOnce(resposta({ id: PDI }, 201));
    const arquivo = new File(["%PDF"], "Certificado Curso.PDF", {
      type: "application/pdf",
    });
    await anexarArquivo(PDI, ENT, arquivo);
    const { url, init, headers } = ultima();
    expect(url).toBe(`/v1/pdis/${PDI}/pontos/${ENT}/anexos`);
    expect(init.body).toBe(arquivo);
    expect(headers).toMatchObject({
      "Content-Type": "application/octet-stream",
      "x-csrf-token": "csrf-de-teste",
      "x-evolli-anexo-tipo": "application/pdf",
      "x-evolli-anexo-extensao": "pdf",
      "x-evolli-anexo-nome": "Certificado%20Curso.PDF",
    });
  });

  it("extensão do arquivo e endereço do anexo", () => {
    expect(extensaoDoArquivo("a.b.DOCX")).toBe("docx");
    expect(extensaoDoArquivo("sem-extensao")).toBe("");
    expect(enderecoDoAnexo(PDI, ENT)).toBe(
      `/v1/pdis/${PDI}/anexos/${ENT}/arquivo`,
    );
  });

  it("409 pdi_ja_em_andamento vira ErroDoPdi com o PDI vigente", async () => {
    fetchMock.mockResolvedValueOnce(
      resposta({ codigo: "pdi_ja_em_andamento", pdiId: PDI }, 409),
    );
    const erro = await ativarPdi(PDI).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDoPdi);
    expect((erro as ErroDoPdi).status).toBe(409);
    expect((erro as ErroDoPdi).codigo).toBe("pdi_ja_em_andamento");
    expect((erro as ErroDoPdi).pdiId).toBe(PDI);
  });

  it("422 traz os campos recusados", async () => {
    fetchMock.mockResolvedValueOnce(
      resposta({ erros: [{ campo: "titulo", motivo: "obrigatorio" }] }, 422),
    );
    const erro = (await ativarPdi(PDI).catch((e: unknown) => e)) as ErroDoPdi;
    expect(erro.erros).toEqual([{ campo: "titulo", motivo: "obrigatorio" }]);
    expect(erro.pdiId).toBeUndefined();
  });
});
