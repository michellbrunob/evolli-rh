import {
  MOTIVO_REVISAO_MAXIMO,
  RevisaoRecusada,
  conferirRevisao,
  situacaoInicialDaRevisao,
} from "./revisao-documento";

const motivo = (fn: () => unknown) => {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof RevisaoRecusada) return erro.codigo;
    throw erro;
  }
  return null;
};

const aguardando = {
  revisao: "aguardando_revisao",
  estado: "aprovado",
} as const;

describe("situacaoInicialDaRevisao (T217)", () => {
  it("o que o RH envia já entra aprovado", () => {
    expect(situacaoInicialDaRevisao("rh")).toBe("aprovado");
  });
  it("o que vier do portal entra aguardando revisão", () => {
    expect(situacaoInicialDaRevisao("portal")).toBe("aguardando_revisao");
  });
});

describe("conferirRevisao (T217)", () => {
  it("aprovar: aprovado, sem motivo", () => {
    expect(conferirRevisao(aguardando, "aprovar", undefined)).toEqual({
      situacao: "aprovado",
      motivo: null,
      acao: "pessoas_documento_colaborador_revisao_aprovada",
    });
  });

  it("aprovar ignora motivo enviado", () => {
    expect(conferirRevisao(aguardando, "aprovar", "ok").motivo).toBeNull();
  });

  it("reprovar: guarda o motivo aparado", () => {
    expect(
      conferirRevisao(aguardando, "reprovar", "  Documento ilegível. "),
    ).toEqual({
      situacao: "reprovado",
      motivo: "Documento ilegível.",
      acao: "pessoas_documento_colaborador_revisao_reprovada",
    });
  });

  it("pedir correção: correção pedida, com o motivo", () => {
    expect(
      conferirRevisao(aguardando, "pedir_correcao", "Falta o verso."),
    ).toEqual({
      situacao: "correcao_pedida",
      motivo: "Falta o verso.",
      acao: "pessoas_documento_colaborador_correcao_pedida",
    });
  });

  it.each([
    ["reprovar", undefined],
    ["reprovar", "   "],
    ["pedir_correcao", ""],
    ["pedir_correcao", undefined],
  ] as const)("%s sem motivo (%p): recusado", (decisao, texto) => {
    expect(motivo(() => conferirRevisao(aguardando, decisao, texto))).toBe(
      "documento_revisao_motivo_obrigatorio",
    );
  });

  it("motivo longo demais ou com caractere de controle: recusado", () => {
    expect(
      motivo(() =>
        conferirRevisao(
          aguardando,
          "reprovar",
          "x".repeat(MOTIVO_REVISAO_MAXIMO + 1),
        ),
      ),
    ).toBe("documento_revisao_motivo_invalido");
    expect(
      motivo(() => conferirRevisao(aguardando, "reprovar", "a\u0000b")),
    ).toBe("documento_revisao_motivo_invalido");
    // Quebra de linha é aceita; o limite exato também.
    expect(
      conferirRevisao(aguardando, "reprovar", "linha 1\nlinha 2").motivo,
    ).toBe("linha 1\nlinha 2");
    expect(
      conferirRevisao(aguardando, "reprovar", "x".repeat(MOTIVO_REVISAO_MAXIMO))
        .motivo,
    ).toHaveLength(MOTIVO_REVISAO_MAXIMO);
  });

  it.each(["aprovado", "reprovado", "correcao_pedida"] as const)(
    "versão %s: não está aguardando revisão",
    (revisao) => {
      expect(
        motivo(() =>
          conferirRevisao(
            { revisao, estado: "aprovado" },
            "aprovar",
            undefined,
          ),
        ),
      ).toBe("documento_revisao_indisponivel");
    },
  );

  it("decisão desconhecida: recusada", () => {
    expect(
      motivo(() => conferirRevisao(aguardando, "arquivar", undefined)),
    ).toBe("documento_revisao_decisao_invalida");
  });

  it("aprovar exige o antivírus aprovado; reprovar e pedir correção não", () => {
    for (const estado of ["em_verificacao", "reprovado"] as const) {
      expect(
        motivo(() =>
          conferirRevisao(
            { revisao: "aguardando_revisao", estado },
            "aprovar",
            undefined,
          ),
        ),
      ).toBe("documento_revisao_sem_verificacao");
      expect(
        conferirRevisao(
          { revisao: "aguardando_revisao", estado },
          "reprovar",
          "Arquivo bloqueado.",
        ).situacao,
      ).toBe("reprovado");
    }
  });
});
