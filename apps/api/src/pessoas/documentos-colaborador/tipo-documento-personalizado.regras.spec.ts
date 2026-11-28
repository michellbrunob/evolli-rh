import {
  NOME_TIPO_MAXIMO,
  ORIENTACAO_TIPO_MAXIMO,
  TipoRecusado,
  conferirTipoPersonalizado,
  nomeComparavel,
} from "./tipo-documento-personalizado.regras";

const recusa = (fn: () => unknown) => {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof TipoRecusado) return erro.campo;
    throw erro;
  }
  return null;
};

const valido = {
  nome: "  Certificado de NR-35 ",
  orientacao: " Válido nos últimos 2 anos. ",
  grupo: "empresa",
  vinculos: ["clt", "temporario", "clt"],
  obrigatorio: true,
};

describe("conferirTipoPersonalizado (T217)", () => {
  it("apara nome e orientação e tira vínculo repetido", () => {
    expect(conferirTipoPersonalizado(valido)).toEqual({
      nome: "Certificado de NR-35",
      orientacao: "Válido nos últimos 2 anos.",
      grupo: "empresa",
      vinculos: ["clt", "temporario"],
      obrigatorio: true,
      // R1-06 — sem informar: arquivo, PDF, JPG e PNG, sem frente e verso.
      resposta: "arquivo",
      formatos: ["pdf", "jpg", "png"],
      frenteVerso: false,
    });
  });

  it("R1-06 — arquivo: formatos marcados (sem repetir, na ordem da lista) e frente e verso", () => {
    const r = conferirTipoPersonalizado({
      ...valido,
      resposta: "arquivo",
      formatos: ["webp", "pdf", "pdf", "docx"],
      frenteVerso: true,
    });
    expect(r.formatos).toEqual(["pdf", "docx", "webp"]);
    expect(r.frenteVerso).toBe(true);
  });

  it("R1-06 — texto: nunca frente e verso; formatos vazios voltam ao padrão", () => {
    const r = conferirTipoPersonalizado({
      ...valido,
      resposta: "texto",
      formatos: [],
      frenteVerso: true,
    });
    expect(r.resposta).toBe("texto");
    expect(r.frenteVerso).toBe(false);
    expect(r.formatos).toEqual(["pdf", "jpg", "png"]);
  });

  it.each([
    ["resposta desconhecida", { resposta: "audio" }, "resposta"],
    ["formato fora da lista", { formatos: ["heic"] }, "formatos"],
    ["formatos não é lista", { formatos: "pdf" }, "formatos"],
    ["arquivo sem formato", { formatos: [] }, "formatos"],
    ["frente e verso não booleano", { frenteVerso: "sim" }, "frenteVerso"],
  ])("R1-06 — %s: recusa no campo certo", (_, extra, campo) => {
    expect(
      recusa(() => conferirTipoPersonalizado({ ...valido, ...extra })),
    ).toBe(campo);
  });

  it("orientação vazia vira nula; obrigatório ausente vira falso", () => {
    const r = conferirTipoPersonalizado({
      ...valido,
      orientacao: "   ",
      obrigatorio: undefined,
    });
    expect(r.orientacao).toBeNull();
    expect(r.obrigatorio).toBe(false);
  });

  it.each([
    ["nome vazio", { nome: "  " }, "nome"],
    ["nome longo", { nome: "x".repeat(NOME_TIPO_MAXIMO + 1) }, "nome"],
    ["nome com controle", { nome: "a\u0007b" }, "nome"],
    [
      "orientação longa",
      { orientacao: "x".repeat(ORIENTACAO_TIPO_MAXIMO + 1) },
      "orientacao",
    ],
    ["grupo desconhecido", { grupo: "outro" }, "grupo"],
    ["sem vínculo", { vinculos: [] }, "vinculos"],
    ["vínculo desconhecido", { vinculos: ["clt", "cooperado"] }, "vinculos"],
    ["vínculos não lista", { vinculos: "clt" }, "vinculos"],
    ["obrigatório não booleano", { obrigatorio: "sim" }, "obrigatorio"],
  ] as const)("%s: recusado no campo certo", (_, sobre, campo) => {
    expect(
      recusa(() => conferirTipoPersonalizado({ ...valido, ...sobre })),
    ).toBe(campo);
  });

  it("os limites exatos são aceitos", () => {
    const r = conferirTipoPersonalizado({
      ...valido,
      nome: "n".repeat(NOME_TIPO_MAXIMO),
      orientacao: "o".repeat(ORIENTACAO_TIPO_MAXIMO),
    });
    expect(r.nome).toHaveLength(NOME_TIPO_MAXIMO);
    expect(r.orientacao).toHaveLength(ORIENTACAO_TIPO_MAXIMO);
  });
});

describe("nomeComparavel (T217)", () => {
  it("ignora maiúsculas, espaços nas pontas e espaços repetidos", () => {
    expect(nomeComparavel("  Certificado  de NR-35 ")).toBe(
      nomeComparavel("certificado de nr-35"),
    );
  });
  it("nomes diferentes continuam diferentes", () => {
    expect(nomeComparavel("NR-35")).not.toBe(nomeComparavel("NR-10"));
  });
});
