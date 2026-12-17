import {
  chaveDoNome,
  contaNosTotais,
  incidenciaEfetiva,
  naturezaDoGrupo,
  sugestaoDeIncidencia,
  textoDaIncidencia,
} from "./colunas-folha";

describe("T258 — colunas da folha (paridade, entrega 2)", () => {
  describe("chave pelo nome (P-28: recriar com o mesmo nome traz os valores)", () => {
    it.each([
      ["Auxílio-creche", "AUXILIO_CRECHE"],
      ["  Prêmio   de produção ", "PREMIO_DE_PRODUCAO"],
      ["Comissão 2%", "COMISSAO_2"],
      ["horas extras 50%", "HORAS_EXTRAS_50"],
    ])("%s → %s", (nome, chave) => {
      expect(chaveDoNome(nome)).toBe(chave);
    });
    it("sem letra nem número não gera chave", () => {
      expect(chaveDoNome("---")).toBeNull();
      expect(chaveDoNome("x")).toBeNull();
    });
  });

  describe("sugestão de incidência pelo nome (P-27)", () => {
    it.each([
      ["Aviso prévio indenizado", { inss: false, irrf: false, fgts: true }],
      ["Abono pecuniário de férias", { inss: false, irrf: false, fgts: false }],
      ["Pagamento em dinheiro", { inss: true, irrf: true, fgts: true }],
      ["Prêmio de produção", { inss: false, irrf: true, fgts: false }],
      ["Ajuda de custo", { inss: false, irrf: true, fgts: false }],
      ["Auxílio-creche", { inss: false, irrf: false, fgts: false }],
      ["Vale-refeição", { inss: false, irrf: false, fgts: false }],
      ["Plano de saúde", { inss: false, irrf: false, fgts: false }],
      ["Horas extras", { inss: true, irrf: true, fgts: true }],
      ["Comissão", { inss: true, irrf: true, fgts: true }],
    ])("%s", (nome, esperado) => {
      expect(sugestaoDeIncidencia(nome, "adicionais", "moeda")).toEqual(
        esperado,
      );
    });
    it("descontos, custo da empresa e quantidade: nenhuma", () => {
      const nada = { inss: false, irrf: false, fgts: false };
      expect(
        sugestaoDeIncidencia("Horas extras", "descontos", "moeda"),
      ).toEqual(nada);
      expect(sugestaoDeIncidencia("Horas extras", "empresa", "moeda")).toEqual(
        nada,
      );
      expect(
        sugestaoDeIncidencia("Horas extras", "ganhos", "quantidade"),
      ).toEqual(nada);
    });
    it("texto da sugestão", () => {
      expect(textoDaIncidencia({ inss: true, irrf: true, fgts: true })).toBe(
        "INSS, IRRF e FGTS",
      );
      expect(textoDaIncidencia({ inss: false, irrf: true, fgts: false })).toBe(
        "só IRRF",
      );
      expect(textoDaIncidencia({ inss: true, irrf: false, fgts: true })).toBe(
        "INSS e FGTS",
      );
      expect(textoDaIncidencia({ inss: false, irrf: false, fgts: false })).toBe(
        "nenhum dos três",
      );
    });
  });

  describe("incidência efetiva", () => {
    it("marcada vale; nula usa a sugestão; FGTS nulo segue o INSS", () => {
      expect(
        incidenciaEfetiva({
          nome: "Prêmio",
          grupo: "adicionais",
          formato: "moeda",
          incideInss: true,
          incideIrrf: null,
          incideFgts: null,
        }),
      ).toEqual({ inss: true, irrf: true, fgts: true });
      expect(
        incidenciaEfetiva({
          nome: "Prêmio",
          grupo: "adicionais",
          formato: "moeda",
          incideInss: null,
          incideIrrf: null,
          incideFgts: null,
        }),
      ).toEqual({ inss: false, irrf: true, fgts: false });
    });
    it("descontos nunca incidem, mesmo marcados", () => {
      expect(
        incidenciaEfetiva({
          nome: "X",
          grupo: "descontos",
          formato: "moeda",
          incideInss: true,
          incideIrrf: true,
          incideFgts: true,
        }),
      ).toEqual({ inss: false, irrf: false, fgts: false });
    });
  });

  it("a natureza acompanha o grupo", () => {
    expect(naturezaDoGrupo("ganhos")).toBe("provento");
    expect(naturezaDoGrupo("adicionais")).toBe("provento");
    expect(naturezaDoGrupo("descontos")).toBe("desconto");
    expect(naturezaDoGrupo("empresa")).toBe("informativa");
  });

  describe("o que conta nos totais (P-26, P-29)", () => {
    const base = {
      id: "a",
      ativa: true,
      excluidaEm: null,
      formato: "moeda" as const,
    };
    it("coluna visível em dinheiro conta", () => {
      expect(contaNosTotais(base, null)).toBe(true);
    });
    it("escondida, excluída ou quantidade não conta", () => {
      expect(contaNosTotais({ ...base, ativa: false }, null)).toBe(false);
      expect(contaNosTotais({ ...base, excluidaEm: new Date() }, null)).toBe(
        false,
      );
      expect(contaNosTotais({ ...base, formato: "quantidade" }, null)).toBe(
        false,
      );
    });
    it("folha fechada usa o retrato do fechamento, não as colunas de hoje", () => {
      expect(contaNosTotais({ ...base, ativa: false }, [])).toBe(true);
      expect(contaNosTotais(base, ["a"])).toBe(false);
      expect(contaNosTotais({ ...base, formato: "quantidade" }, [])).toBe(
        false,
      );
    });
  });
});
