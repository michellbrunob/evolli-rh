import {
  RespostaRecusada,
  VALOR_TEXTO_MAXIMO,
  conferirArquivoParaOTipo,
  conferirFormatoDoModelo,
  conferirLado,
  conferirValorTexto,
  type OpcoesDoTipo,
} from "./resposta-do-tipo";

const ARQUIVO: OpcoesDoTipo = {
  resposta: "arquivo",
  formatos: ["pdf", "png"],
  frenteVerso: false,
};
const TEXTO: OpcoesDoTipo = { ...ARQUIVO, resposta: "texto" };

const motivo = (fn: () => unknown): string => {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof RespostaRecusada) return erro.codigo;
    throw erro;
  }
  return "aceito";
};

describe("resposta do tipo próprio (T217, R1-06)", () => {
  it("arquivo: só nos formatos marcados no tipo", () => {
    expect(motivo(() => conferirArquivoParaOTipo(ARQUIVO, "pdf"))).toBe(
      "aceito",
    );
    expect(motivo(() => conferirArquivoParaOTipo(ARQUIVO, "png"))).toBe(
      "aceito",
    );
    expect(motivo(() => conferirArquivoParaOTipo(ARQUIVO, "jpg"))).toBe(
      "documento_formato_nao_aceito_no_tipo",
    );
    expect(motivo(() => conferirArquivoParaOTipo(ARQUIVO, "docx"))).toBe(
      "documento_formato_nao_aceito_no_tipo",
    );
  });

  it("tipo de texto não recebe arquivo; tipo de arquivo não recebe texto", () => {
    expect(motivo(() => conferirArquivoParaOTipo(TEXTO, "pdf"))).toBe(
      "documento_tipo_pede_texto",
    );
    expect(motivo(() => conferirValorTexto(ARQUIVO, "123"))).toBe(
      "documento_tipo_pede_arquivo",
    );
  });

  it("valor em texto: aparado, espaços simples, de 1 a 200 caracteres", () => {
    expect(conferirValorTexto(TEXTO, "  898  0012   3456 ")).toBe(
      "898 0012 3456",
    );
    expect(
      conferirValorTexto(TEXTO, "x".repeat(VALOR_TEXTO_MAXIMO)),
    ).toHaveLength(VALOR_TEXTO_MAXIMO);
    expect(motivo(() => conferirValorTexto(TEXTO, "   "))).toBe(
      "documento_valor_obrigatorio",
    );
    expect(motivo(() => conferirValorTexto(TEXTO, undefined))).toBe(
      "documento_valor_obrigatorio",
    );
    expect(
      motivo(() =>
        conferirValorTexto(TEXTO, "x".repeat(VALOR_TEXTO_MAXIMO + 1)),
      ),
    ).toBe("documento_valor_invalido");
    expect(motivo(() => conferirValorTexto(TEXTO, 123))).toBe(
      "documento_valor_invalido",
    );
    expect(motivo(() => conferirValorTexto(TEXTO, "a\u0007b"))).toBe(
      "documento_valor_invalido",
    );
  });

  it("frente e verso: lado obrigatório e só frente ou verso", () => {
    expect(conferirLado("frente", true)).toBe("frente");
    expect(conferirLado(" verso ", true)).toBe("verso");
    expect(motivo(() => conferirLado(undefined, true))).toBe(
      "documento_lado_obrigatorio",
    );
    expect(motivo(() => conferirLado("lado", true))).toBe(
      "documento_lado_invalido",
    );
  });

  it("sem frente e verso: o lado não pode vir", () => {
    expect(conferirLado(undefined, false)).toBeNull();
    expect(conferirLado("", false)).toBeNull();
    expect(motivo(() => conferirLado("frente", false))).toBe(
      "documento_lado_invalido",
    );
  });

  it("modelo: só PDF, DOC ou DOCX", () => {
    for (const formato of ["pdf", "doc", "docx"] as const) {
      expect(motivo(() => conferirFormatoDoModelo(formato))).toBe("aceito");
    }
    for (const formato of ["jpg", "png", "webp"] as const) {
      expect(motivo(() => conferirFormatoDoModelo(formato))).toBe(
        "documento_modelo_formato_invalido",
      );
    }
  });
});
