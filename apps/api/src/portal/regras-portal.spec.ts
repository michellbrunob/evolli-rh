import {
  INTERVALO_DO_REENVIO_MS,
  podeGerarLinkNovo,
  statusInicialDoPedido,
  bloqueiosDoPedido,
  conferirMudancas,
  cpfConfere,
  DIAS_RETROATIVOS,
  estadoDoConvite,
  LISTA_DE_CAMPOS,
  podeReceberConvite,
  regrasDaSenha,
  senhaDoPortalValida,
  situacaoNoPortal,
  TENTATIVAS_DE_CPF,
  VALIDADE_DO_CONVITE_MS,
  type ValoresEditaveis,
} from "./regras-portal";

/** T224 — regras puras do Portal. Dados sintéticos. */

const AGORA = new Date("2026-12-01T12:00:00.000Z");
const convite = (
  extra: Partial<{
    expiraEm: Date;
    usadoEm: Date | null;
    revogadoEm: Date | null;
  }> = {},
) => ({
  expiraEm: new Date(AGORA.getTime() + 1000),
  usadoEm: null,
  revogadoEm: null,
  ...extra,
});

describe("convite", () => {
  it("vale 7 dias e 5 tentativas de CPF", () => {
    expect(VALIDADE_DO_CONVITE_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(TENTATIVAS_DE_CPF).toBe(5);
  });

  it("aberto antes de vencer; expirado no instante exato da validade", () => {
    expect(estadoDoConvite(convite(), AGORA)).toBe("aberto");
    expect(estadoDoConvite(convite({ expiraEm: AGORA }), AGORA)).toBe(
      "expirado",
    );
    expect(
      estadoDoConvite(
        convite({ expiraEm: new Date(AGORA.getTime() - 1) }),
        AGORA,
      ),
    ).toBe("expirado");
  });

  it("uso único: usado vence revogado e expirado", () => {
    expect(
      estadoDoConvite(
        convite({ usadoEm: AGORA, expiraEm: new Date(0), revogadoEm: AGORA }),
        AGORA,
      ),
    ).toBe("usado");
    expect(estadoDoConvite(convite({ revogadoEm: AGORA }), AGORA)).toBe(
      "revogado",
    );
  });

  it("situação no portal, na ordem: conta, e-mail, convite", () => {
    const s = (
      temEmail: boolean,
      conta: "portal" | "outra" | null,
      ultimo: ReturnType<typeof convite> | null,
    ) => situacaoNoPortal({ temEmail, conta, ultimoConvite: ultimo }, AGORA);
    expect(s(false, "portal", null)).toBe("no_portal");
    expect(s(true, "outra", convite())).toBe("outra_conta");
    expect(s(false, null, convite())).toBe("sem_email");
    expect(s(true, null, convite())).toBe("convidado");
    expect(s(true, null, convite({ expiraEm: AGORA }))).toBe("expirado");
    expect(s(true, null, convite({ revogadoEm: AGORA }))).toBe("nao_convidado");
    expect(s(true, null, null)).toBe("nao_convidado");
  });

  it("só recebe quem tem e-mail e ainda não tem conta", () => {
    expect(podeReceberConvite("nao_convidado")).toBe(true);
    expect(podeReceberConvite("convidado")).toBe(true);
    expect(podeReceberConvite("expirado")).toBe(true);
    expect(podeReceberConvite("sem_email")).toBe(false);
    expect(podeReceberConvite("no_portal")).toBe(false);
    expect(podeReceberConvite("outra_conta")).toBe(false);
  });

  it("CPF confere com ou sem máscara; sem CPF no cadastro, nunca", () => {
    expect(cpfConfere("529.982.247-25", "52998224725")).toBe(true);
    expect(cpfConfere("52998224725", "52998224725")).toBe(true);
    expect(cpfConfere("52998224724", "52998224725")).toBe(false);
    expect(cpfConfere("5299822472", "52998224725")).toBe(false);
    expect(cpfConfere("", null)).toBe(false);
    expect(cpfConfere("52998224725", null)).toBe(false);
  });
});

describe("senha", () => {
  it("as três regras ao vivo", () => {
    expect(regrasDaSenha("", "")).toEqual({
      tamanho: false,
      letraENumero: false,
      iguais: false,
    });
    expect(regrasDaSenha("abcdefg1", "abcdefg1")).toEqual({
      tamanho: true,
      letraENumero: true,
      iguais: true,
    });
    expect(regrasDaSenha("abcdefgh", "abcdefg").letraENumero).toBe(false);
    expect(regrasDaSenha("12345678", "x").letraENumero).toBe(false);
    expect(regrasDaSenha("abc1", "abc1").tamanho).toBe(false);
    expect(regrasDaSenha("açãoéum1", "açãoéum1").letraENumero).toBe(true);
  });

  it("válida: 8 a 256, letra e número, nunca senha comum", () => {
    expect(senhaDoPortalValida("Sintetica9")).toBe(true);
    expect(senhaDoPortalValida("Sintet9")).toBe(false);
    expect(senhaDoPortalValida("semnumeroaqui")).toBe(false);
    expect(senhaDoPortalValida("password1")).toBe(false);
    expect(senhaDoPortalValida(`a1${"x".repeat(255)}`)).toBe(false);
  });
});

describe("editar meus dados", () => {
  const atuais: ValoresEditaveis = {
    emailPessoal: "pessoa@example.test",
    celular: "+5511900000000",
    genero: null,
    estadoCivil: null,
    contatoEmergenciaNome: null,
    contatoEmergenciaTelefone: null,
    cep: "01001000",
    logradouro: "Rua Sintética",
    numero: "10",
    complemento: null,
    bairro: "Centro",
    cidade: "São Paulo",
    estado: "SP",
  };

  it("a lista fechada não tem cargo, CPF, RG nem contrato", () => {
    for (const proibido of ["cpf", "rg", "cargo", "nome", "salario"]) {
      expect(LISTA_DE_CAMPOS).not.toContain(proibido);
    }
    expect(conferirMudancas({ cpf: "52998224725" }, atuais).recusas).toEqual([
      { campo: "cpf", motivo: "nao_editavel" },
    ]);
  });

  it("normaliza como o cadastro e guarda de e para", () => {
    const r = conferirMudancas(
      {
        celular: "(21) 98888-7777",
        cep: "20.040-002",
        estado: "rj",
        genero: "feminino",
        estadoCivil: "Casado(a)",
        complemento: "  Apto   2 ",
      },
      atuais,
    );
    expect(r.recusas).toEqual([]);
    expect(r.mudancas).toEqual({
      celular: { de: "+5511900000000", para: "+5521988887777" },
      cep: { de: "01001000", para: "20040002" },
      estado: { de: "SP", para: "RJ" },
      genero: { de: null, para: "feminino" },
      estadoCivil: { de: null, para: "Casado(a)" },
      complemento: { de: null, para: "Apto 2" },
    });
  });

  it("o que não muda fica de fora; nada mudou é recusado", () => {
    const r = conferirMudancas(
      { emailPessoal: "PESSOA@example.test", estado: "SP" },
      atuais,
    );
    expect(r.mudancas).toEqual({});
    expect(r.recusas).toEqual([{ campo: "mudancas", motivo: "sem_alteracao" }]);
  });

  it("recusa valor fora da forma, da lista ou longo demais", () => {
    const r = conferirMudancas(
      {
        emailPessoal: "sem-arroba",
        celular: "123",
        genero: "x",
        estadoCivil: "Noivo",
        cep: "123",
        estado: "XX",
        bairro: "a".repeat(121),
        cidade: "linha\u0007",
        numero: 10,
      },
      atuais,
    );
    expect(r.recusas.map((x) => `${x.campo}:${x.motivo}`).sort()).toEqual(
      [
        "bairro:longo_demais",
        "celular:invalido",
        "cep:invalido",
        "cidade:invalido",
        "emailPessoal:invalido",
        "estado:invalido",
        "estadoCivil:invalido",
        "genero:invalido",
        "numero:invalido",
      ].sort(),
    );
  });

  it("apagar um campo opcional é mudança para nulo", () => {
    const r = conferirMudancas({ bairro: "" }, atuais);
    expect(r.mudancas).toEqual({ bairro: { de: "Centro", para: null } });
  });
});

describe("pedido de férias e ausências", () => {
  const HOJE = "2026-12-01";
  const base = {
    hoje: HOJE,
    avisosClt: [],
    violacoes: [],
  };

  it("tipo fora da lista do Portal", () => {
    expect(
      bloqueiosDoPedido({ ...base, tipo: "afastamento", inicio: "2026-12-10" }),
    ).toEqual([{ regra: "tipo_nao_permitido" }]);
    expect(
      bloqueiosDoPedido({
        ...base,
        tipo: "falta_sem_justificativa",
        inicio: "2026-12-10",
      }),
    ).toEqual([{ regra: "tipo_nao_permitido" }]);
  });

  it("férias começam depois de hoje (hoje mesmo, não)", () => {
    expect(
      bloqueiosDoPedido({ ...base, tipo: "ferias", inicio: HOJE }),
    ).toEqual([{ regra: "inicio_no_passado" }]);
    expect(
      bloqueiosDoPedido({ ...base, tipo: "ferias", inicio: "2026-12-02" }),
    ).toEqual([]);
  });

  it("licença médica olha até 30 dias para trás", () => {
    expect(
      bloqueiosDoPedido({
        ...base,
        tipo: "licenca_medica",
        inicio: "2026-11-01",
      }),
    ).toEqual([]);
    expect(
      bloqueiosDoPedido({
        ...base,
        tipo: "licenca_medica",
        inicio: "2026-10-31",
      }),
    ).toEqual([{ regra: "retroativo_demais", limite: DIAS_RETROATIVOS }]);
  });

  it("CLT bloqueia, menos o pagamento em dobro; política sempre", () => {
    const r = bloqueiosDoPedido({
      ...base,
      tipo: "ferias",
      inicio: "2026-12-10",
      avisosClt: [
        { regra: "minimo_5", dias: 3 },
        { regra: "pagamento_em_dobro", dias: 2, prazoGozo: "2026-12-11" },
      ],
      violacoes: [{ regra: "antecedencia_minima", dias: 8, minimo: 30 }],
    });
    expect(r).toEqual([
      { regra: "clt", aviso: { regra: "minimo_5", dias: 3 } },
      {
        regra: "politica",
        violacao: { regra: "antecedencia_minima", dias: 8, minimo: 30 },
      },
    ]);
  });

  it("CLT e política só valem para férias", () => {
    expect(
      bloqueiosDoPedido({
        ...base,
        tipo: "day_off",
        inicio: "2026-12-10",
        avisosClt: [{ regra: "minimo_5", dias: 1 }],
      }),
    ).toEqual([]);
  });

  it("recado para o RH até 500 caracteres", () => {
    expect(
      bloqueiosDoPedido({
        ...base,
        tipo: "day_off",
        inicio: "2026-12-10",
        observacao: "x".repeat(501),
      }),
    ).toEqual([{ regra: "observacao_longa", maximo: 500 }]);
  });
});

describe("revisão da T224", () => {
  it("pedido com gestor direto aguarda o gestor; sem ele (ou ele mesmo), o RH", () => {
    expect(statusInicialDoPedido("gestor-1", "pessoa-1")).toBe(
      "aguardando_gestor",
    );
    expect(statusInicialDoPedido(null, "pessoa-1")).toBe("aguardando_rh");
    expect(statusInicialDoPedido("pessoa-1", "pessoa-1")).toBe("aguardando_rh");
  });

  it("primeiro acesso: link novo só com convite aberto há 5 minutos ou mais", () => {
    expect(INTERVALO_DO_REENVIO_MS).toBe(5 * 60 * 1000);
    expect(podeGerarLinkNovo(null, AGORA)).toBe(true);
    const criadoEm = (msAtras: number) => ({
      criadoEm: new Date(AGORA.getTime() - msAtras),
    });
    expect(
      podeGerarLinkNovo(criadoEm(INTERVALO_DO_REENVIO_MS - 1), AGORA),
    ).toBe(false);
    expect(podeGerarLinkNovo(criadoEm(INTERVALO_DO_REENVIO_MS), AGORA)).toBe(
      true,
    );
  });
});
