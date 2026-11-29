/**
 * T178 — `listarColaboradores`: a query que sai do navegador.
 *
 * A busca é do servidor; o cliente só a normaliza (apara, corta no teto, omite
 * se vazia). A empresa nunca entra na query — é a da sessão.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  type AdmitirColaboradorDto,
  BUSCA_COLABORADORES_MAXIMO,
  admitirColaborador,
  enviarAdmissao,
  enviarFotoColaborador,
  listarColaboradores,
  obterModeloDoTipo,
} from "./colaboradoresClient";

const VAZIA = {
  itens: [],
  pagina: 1,
  tamanhoPagina: 20,
  total: 0,
  contadores: {
    ativos: 0,
    inativos: 0,
    emAdmissao: 0,
    desligados: 0,
    total: 0,
    ativosPorTipo: {
      clt: 0,
      estagio: 0,
      aprendiz: 0,
      pj: 0,
      temporario: 0,
      outro_controlado: 0,
      part_time: 0,
      freelancer: 0,
      trainee: 0,
    },
  },
};

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => VAZIA,
  } as unknown as Response);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function queryEnviada(): URLSearchParams {
  const [url] = fetchMock.mock.calls.at(-1)!;
  return new URL(String(url), "http://localhost").searchParams;
}

describe("T178 — listarColaboradores", () => {
  it("envia busca aparada junto com filtros e paginação, sem empresa", async () => {
    await listarColaboradores({
      situacao: "ativo",
      situacaoVinculo: "previsto",
      busca: "  Ana  ",
      pagina: 2,
      tamanhoPagina: 20,
    });
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(String(url).startsWith("/v1/colaboradores?")).toBe(true);
    expect((init as RequestInit).method ?? "GET").toBe("GET");
    const q = queryEnviada();
    expect(q.get("busca")).toBe("Ana");
    expect(q.get("situacao")).toBe("ativo");
    expect(q.get("situacaoVinculo")).toBe("previsto");
    expect(q.get("pagina")).toBe("2");
    expect(q.has("empresaId")).toBe(false);
  });

  it.each([
    ["vazia", ""],
    ["só espaços", "   "],
    ["ausente", undefined],
  ])("busca %s não vai na query", async (_nome, busca) => {
    await listarColaboradores(
      busca === undefined ? { pagina: 1 } : { busca, pagina: 1 },
    );
    expect(queryEnviada().has("busca")).toBe(false);
  });

  it.each([
    ["CPF com máscara", "529.982.247-25"],
    ["e-mail", "Ana@Example.test"],
    ["id", "8f0c2a4e-1b2c-4d3e-8f4a-5b6c7d8e9f01"],
  ])(
    "T215 — busca por %s vai como digitada (o servidor decide)",
    async (_nome, termo) => {
      await listarColaboradores({ busca: termo });
      expect(queryEnviada().get("busca")).toBe(termo);
    },
  );

  it("T215 — devolve CPF, contatos, salário e os indicadores do cartão como vieram", async () => {
    const linha = {
      id: "c-1",
      nome: "Pessoa Sintetica",
      situacao: "ativo",
      criadoEm: "2026-11-01T12:00:00.000Z",
      atualizadoEm: "2026-11-01T12:00:00.000Z",
      vinculos: [],
      cpf: "52998224725",
      contatos: { emailPessoal: "pessoa@example.test", celular: null },
      salarioBruto: "5000.00",
    };
    const contadores = {
      ...VAZIA.contadores,
      admitidosNoMes: 1,
      desligadosNoAno: 0,
      serieAtivos: [0, 0, 0, 0, 1, 1],
    };
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ...VAZIA, itens: [linha], total: 1, contadores }),
    } as unknown as Response);
    const r = await listarColaboradores();
    expect(r.itens[0]).toMatchObject({
      cpf: "52998224725",
      contatos: { emailPessoal: "pessoa@example.test", celular: null },
      salarioBruto: "5000.00",
    });
    expect(r.contadores.serieAtivos).toEqual([0, 0, 0, 0, 1, 1]);
    expect(r.contadores.admitidosNoMes).toBe(1);
  });

  it("busca acima do teto é cortada em 160 caracteres", async () => {
    await listarColaboradores({ busca: "b".repeat(300) });
    expect(queryEnviada().get("busca")).toBe(
      "b".repeat(BUSCA_COLABORADORES_MAXIMO),
    );
    expect(BUSCA_COLABORADORES_MAXIMO).toBe(160);
  });

  it("T209 — o sinal de cancelamento chega ao fetch; sem ele, nenhum sinal", async () => {
    const controle = new AbortController();
    await listarColaboradores({ pagina: 1 }, { signal: controle.signal });
    expect((fetchMock.mock.calls.at(-1)![1] as RequestInit).signal).toBe(
      controle.signal,
    );
    await listarColaboradores({ pagina: 1 });
    expect(
      (fetchMock.mock.calls.at(-1)![1] as RequestInit).signal,
    ).toBeUndefined();
  });

  it("T199 — grupo e tipo de vínculo vão na query; ausentes, não vão", async () => {
    await listarColaboradores({
      grupo: "em_admissao",
      tipoVinculo: "estagio",
      pagina: 1,
    });
    let q = queryEnviada();
    expect(q.get("grupo")).toBe("em_admissao");
    expect(q.get("tipoVinculo")).toBe("estagio");

    await listarColaboradores({ pagina: 1 });
    q = queryEnviada();
    expect(q.has("grupo")).toBe(false);
    expect(q.has("tipoVinculo")).toBe(false);
  });

  it("devolve o envelope com `contadores` como veio do servidor", async () => {
    await expect(listarColaboradores()).resolves.toEqual(VAZIA);
  });
});

// ---------------------------------------------------------------------------
// T179 — admissão com chave de idempotência, e o corpo do erro chegando à
// tela só com `erros` e `codigo`.
// ---------------------------------------------------------------------------
vi.mock("./csrfClient", () => ({
  clearCsrfToken: vi.fn(),
  getCsrfToken: () => "token-sintetico",
  refreshCsrfToken: vi.fn(async () => "token-sintetico"),
  // T179 — o token das gravações vem por aqui.
  tokenCsrfParaGravacao: vi.fn(async () => "token-sintetico"),
  // T179 (revisão definitiva) — descarte do token num 403 csrf_invalido.
  descartarTokenSeDesatualizado: vi.fn(async () => undefined),
}));

const DTO: AdmitirColaboradorDto = {
  nome: "Pessoa Sintética",
  empresaId: "44444444-4444-4444-4444-444444444444",
  matricula: "MAT-1",
  tipo: "clt",
  dataAdmissao: "2026-11-03",
  motivoCodigo: "admissao_inicial",
  departamentoId: "55555555-5555-5555-5555-555555555555",
  cargoId: "77777777-7777-4777-8777-777777777777",
  unidadeOrganizacionalId: "88888888-8888-4888-8888-888888888888",
  perfilPessoal: {
    dataNascimento: "1990-05-20",
    sexo: null,
    saudacao: null,
    estadoCivil: null,
    nacionalidade: null,
    naturalidade: null,
    escolaridade: null,
    curso: null,
    nomePai: null,
    nomeMae: null,
  },
  contatos: {
    emailPessoal: "pessoa@exemplo.test",
    celular: "+5531999990000",
    telefone: "+553133330000",
  },
};

function respostaDeErro(status: number, corpo: unknown): Response {
  return {
    ok: false,
    status,
    json: async () => corpo,
  } as unknown as Response;
}

describe("T179 — admitirColaborador", () => {
  it("envia a chave no cabeçalho Idempotency-Key, junto do CSRF", async () => {
    await admitirColaborador(DTO, {
      chaveIdempotencia: "12345678-1234-4234-8234-123456789abc",
    });
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe("/v1/colaboradores");
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect((init as RequestInit).method).toBe("POST");
    expect(headers["Idempotency-Key"]).toBe(
      "12345678-1234-4234-8234-123456789abc",
    );
    expect(headers["x-csrf-token"]).toBe("token-sintetico");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual(DTO);
  });

  it("sem chave, não manda o cabeçalho", async () => {
    await admitirColaborador(DTO);
    const [, init] = fetchMock.mock.calls.at(-1)!;
    expect(
      (init as RequestInit).headers as Record<string, string>,
    ).not.toHaveProperty("Idempotency-Key");
  });

  it("409 por campo: o ApiError carrega `erros`, sem valores, e o status", async () => {
    fetchMock.mockResolvedValueOnce(
      respostaDeErro(409, {
        status_code: 409,
        message: "Conflito.",
        request_id: "r",
        timestamp: "t",
        erros: [
          { campo: "matricula", motivo: "em_uso" },
          { campo: "contatos.emailPessoal", motivo: "em_uso", extra: "x" },
          { campo: 1, motivo: "em_uso" },
        ],
      }),
    );
    const erro = await admitirColaborador(DTO).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ApiError);
    expect((erro as ApiError).status).toBe(409);
    expect((erro as ApiError).message).toBe("Conflito.");
    // Só `{campo, motivo}` em texto; o resto do item e itens malformados somem.
    expect((erro as ApiError).erros).toEqual([
      { campo: "matricula", motivo: "em_uso" },
      { campo: "contatos.emailPessoal", motivo: "em_uso" },
    ]);
    expect((erro as ApiError).codigo).toBeUndefined();
  });

  it("422 com código: o ApiError carrega `codigo`", async () => {
    fetchMock.mockResolvedValueOnce(
      respostaDeErro(422, {
        message: "Divergente.",
        codigo: "idempotencia_conteudo_divergente",
      }),
    );
    const erro = (await admitirColaborador(DTO).catch(
      (e: unknown) => e,
    )) as ApiError;
    expect(erro.status).toBe(422);
    expect(erro.codigo).toBe("idempotencia_conteudo_divergente");
    expect(erro.erros).toBeUndefined();
  });

  it("corpo de erro ilegível ainda vira ApiError com o status", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("sem JSON");
      },
    } as unknown as Response);
    const erro = (await admitirColaborador(DTO).catch(
      (e: unknown) => e,
    )) as ApiError;
    expect(erro.status).toBe(500);
    expect(erro.message).toBe("Erro na requisição.");
  });
});

describe("T190 — listarColaboradores com filtros de lotação", () => {
  it("envia departamento e cargo quando vêm, e nada quando vazios", async () => {
    await listarColaboradores({
      departamentoId: "55555555-5555-4555-8555-555555555555",
      cargoId: "66666666-6666-4666-8666-666666666666",
      situacao: "ativo",
    });
    let q = queryEnviada();
    expect(q.get("departamentoId")).toBe(
      "55555555-5555-4555-8555-555555555555",
    );
    expect(q.get("cargoId")).toBe("66666666-6666-4666-8666-666666666666");
    expect(q.get("situacao")).toBe("ativo");

    await listarColaboradores({ departamentoId: "", cargoId: "" });
    q = queryEnviada();
    expect(q.has("departamentoId")).toBe(false);
    expect(q.has("cargoId")).toBe(false);
  });
});

describe("T215 — listarColaboradores com os grupos da gaveta Filtrar", () => {
  it("cada grupo vai em um parâmetro, valores separados por vírgula", async () => {
    await listarColaboradores({
      departamentos: ["d1", "d2"],
      areas: ["a1"],
      centrosCusto: ["c1"],
      unidades: ["u1"],
      cargos: ["k1", "k2"],
      niveis: ["pleno", "senior"],
      tipos: ["clt", "pj"],
      generos: ["feminino", "outro"],
    });
    const q = queryEnviada();
    expect(q.get("departamentos")).toBe("d1,d2");
    expect(q.get("areas")).toBe("a1");
    expect(q.get("centrosCusto")).toBe("c1");
    expect(q.get("unidades")).toBe("u1");
    expect(q.get("cargos")).toBe("k1,k2");
    expect(q.get("niveis")).toBe("pleno,senior");
    expect(q.get("tipos")).toBe("clt,pj");
    expect(q.get("generos")).toBe("feminino,outro");
  });

  it("lista vazia não vai à query", async () => {
    await listarColaboradores({
      departamentos: [],
      areas: [],
      centrosCusto: [],
      unidades: [],
      cargos: [],
      niveis: [],
      tipos: [],
      generos: [],
    });
    const q = queryEnviada();
    for (const nome of [
      "departamentos",
      "areas",
      "centrosCusto",
      "unidades",
      "cargos",
      "niveis",
      "tipos",
      "generos",
    ]) {
      expect(q.has(nome)).toBe(false);
    }
  });
});

describe("T209 (Bloco C) — enviarAdmissao diz se foi reenvio", () => {
  function resposta(cabecalhos: Record<string, string>): Response {
    return {
      ok: true,
      status: 201,
      headers: new Headers(cabecalhos),
      json: async () => ({ id: "col-1" }),
    } as unknown as Response;
  }

  it("Idempotent-Replayed: true → reenvio (nada novo criado)", async () => {
    fetchMock.mockResolvedValueOnce(
      resposta({ "Idempotent-Replayed": "true" }),
    );
    const enviada = await enviarAdmissao(DTO, {
      chaveIdempotencia: "12345678-1234-5234-8234-123456789abc",
    });
    expect(enviada).toEqual({ admissao: { id: "col-1" }, reenvio: true });
  });

  it("sem o cabeçalho → admissão nova", async () => {
    fetchMock.mockResolvedValueOnce(resposta({}));
    expect((await enviarAdmissao(DTO)).reenvio).toBe(false);
  });
});

describe("T209 — enviarFotoColaborador", () => {
  it("PUT dos bytes do arquivo, octet-stream, com tipo, extensão e CSRF", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        versao: 1,
        atualizadoEm: "2026-11-16T12:00:00.000Z",
      }),
    } as unknown as Response);
    const arquivo = new File([new Uint8Array([1, 2, 3])], "Retrato.JPG", {
      type: "image/jpeg",
    });
    const r = await enviarFotoColaborador("col-1", arquivo);
    expect(r).toEqual({ versao: 1, atualizadoEm: "2026-11-16T12:00:00.000Z" });
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe("/v1/colaboradores/col-1/foto");
    expect(init.method).toBe("PUT");
    expect(init.body).toBe(arquivo);
    expect(init.headers).toMatchObject({
      "Content-Type": "application/octet-stream",
      "x-csrf-token": "token-sintetico",
      "x-evolli-foto-tipo": "image/jpeg",
      "x-evolli-foto-extensao": "jpg",
    });
  });

  it("recusa do servidor vira ApiError com o código", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({ message: "x", codigo: "foto_pequena" }),
    } as unknown as Response);
    const erro = await enviarFotoColaborador(
      "col-1",
      new File([new Uint8Array([1])], "a.png", { type: "image/png" }),
    ).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ApiError);
    expect((erro as ApiError).codigo).toBe("foto_pequena");
  });
});

describe("obterModeloDoTipo (T217, R2-08) — o nome do download", () => {
  const resposta = (disposicao: string | null) =>
    ({
      ok: true,
      status: 200,
      headers: new Headers(
        disposicao ? { "content-disposition": disposicao } : {},
      ),
      blob: async () => new Blob(["%PDF-1.4"], { type: "application/pdf" }),
    }) as unknown as Response;

  it("usa o nome original (filename*, UTF-8) quando o servidor manda", async () => {
    fetchMock.mockResolvedValue(
      resposta(
        "attachment; filename=\"modelo.pdf\"; filename*=UTF-8''Formul%C3%A1rio%20de%20ades%C3%A3o.pdf",
      ),
    );
    const { nome } = await obterModeloDoTipo("t1");
    expect(nome).toBe("Formulário de adesão.pdf");
  });

  it("sem o original, fica o nome neutro", async () => {
    fetchMock.mockResolvedValue(resposta('attachment; filename="modelo.pdf"'));
    expect((await obterModeloDoTipo("t1")).nome).toBe("modelo.pdf");
  });

  it("original malformado cai no neutro; sem cabeçalho, 'modelo'", async () => {
    fetchMock.mockResolvedValue(
      resposta(
        "attachment; filename=\"modelo.pdf\"; filename*=UTF-8''%E0%A4%A",
      ),
    );
    expect((await obterModeloDoTipo("t1")).nome).toBe("modelo.pdf");
    fetchMock.mockResolvedValue(resposta(null));
    expect((await obterModeloDoTipo("t1")).nome).toBe("modelo");
  });
});
