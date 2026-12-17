import {
  centavosDe,
  competenciaValida,
  conferirFechamento,
  avancarData,
  datasPelaBase,
  datasDaFolha,
  mesesEntre,
  pagamentoForaDoPrazo,
  quintoDiaUtil,
  diasNaCompetencia,
  elegibilidadeNaCompetencia,
  inconsistenciasDaPessoa,
  justificativaValida,
  proximaSituacao,
  reaisDe,
  salarioMinimo,
  totaisDaPessoa,
  type EntradaDaConferencia,
} from "./regras-folha";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("T258 — regras da Folha de Pagamento", () => {
  describe("competência (F1)", () => {
    it.each(["2026-01", "2026-12", "2030-07"])("%s é válida", (c) => {
      expect(competenciaValida(c)).toBe(true);
    });
    it.each(["2026-13", "2026-00", "26-01", "2026-1", "", "1999-12", "abc"])(
      "%s é recusada",
      (c) => {
        expect(competenciaValida(c)).toBe(false);
      },
    );
  });

  describe("valores em centavos (F4)", () => {
    it.each([
      ["0", 0],
      ["1621.00", 162100],
      ["1621.5", 162150],
      ["0.01", 1],
      ["9999999999.99", 999999999999],
    ])("%s → %d", (entrada, esperado) => {
      expect(centavosDe(entrada)).toBe(esperado);
    });
    it.each(["-1", "1,50", "1.234", "abc", "", "1e3", "10000000000.00"])(
      "%s é recusado",
      (entrada) => {
        expect(centavosDe(entrada)).toBeNull();
      },
    );
    it("aceita número com até 2 casas", () => {
      expect(centavosDe(12.34)).toBe(1234);
      expect(centavosDe(0.1 + 0.2)).toBeNull();
    });
    it("reaisDe formata com 2 casas", () => {
      expect(reaisDe(162150)).toBe("1621.50");
      expect(reaisDe(-5)).toBe("-0.05");
    });
  });

  describe("elegibilidade (F2)", () => {
    const c = "2026-11";
    it("ativo o mês todo", () => {
      expect(
        elegibilidadeNaCompetencia(
          { dataAdmissao: d("2025-01-10"), dataDesligamento: null },
          c,
        ),
      ).toEqual({
        elegivel: true,
        admitidoNoMes: false,
        desligadoNoMes: false,
      });
    });
    it("admitido no mês", () => {
      expect(
        elegibilidadeNaCompetencia(
          { dataAdmissao: d("2026-11-17"), dataDesligamento: null },
          c,
        ),
      ).toEqual({ elegivel: true, admitidoNoMes: true, desligadoNoMes: false });
    });
    it("desligado no mês (último dia inclusive)", () => {
      expect(
        elegibilidadeNaCompetencia(
          { dataAdmissao: d("2020-01-01"), dataDesligamento: d("2026-11-01") },
          c,
        ),
      ).toEqual({ elegivel: true, admitidoNoMes: false, desligadoNoMes: true });
    });
    it("admitido depois do mês", () => {
      expect(
        elegibilidadeNaCompetencia(
          { dataAdmissao: d("2026-12-01"), dataDesligamento: null },
          c,
        ),
      ).toEqual({ elegivel: false, motivo: "admissao_depois" });
    });
    it("desligado antes do mês", () => {
      expect(
        elegibilidadeNaCompetencia(
          { dataAdmissao: d("2020-01-01"), dataDesligamento: d("2026-10-31") },
          c,
        ),
      ).toEqual({ elegivel: false, motivo: "desligado_antes" });
    });
    it("sem data de admissão", () => {
      expect(
        elegibilidadeNaCompetencia(
          { dataAdmissao: null, dataDesligamento: null },
          c,
        ),
      ).toEqual({ elegivel: false, motivo: "sem_admissao" });
    });
  });

  describe("totais (F4)", () => {
    it("líquido = proventos − descontos; informativos fora", () => {
      expect(
        totaisDaPessoa([
          { natureza: "provento", centavos: 162100 },
          { natureza: "provento", centavos: 10000 },
          { natureza: "desconto", centavos: 2550 },
          { natureza: "informativa", centavos: 12968 },
        ]),
      ).toEqual({
        proventos: 172100,
        descontos: 2550,
        informativos: 12968,
        liquido: 169550,
      });
    });
    it("sem lançamentos é tudo zero", () => {
      expect(totaisDaPessoa([])).toEqual({
        proventos: 0,
        descontos: 0,
        informativos: 0,
        liquido: 0,
      });
    });
  });

  describe("dias na competência (F5)", () => {
    it("recorta o período ao mês", () => {
      expect(
        diasNaCompetencia(d("2026-10-25"), d("2026-11-05"), "2026-11"),
      ).toBe(5);
      expect(
        diasNaCompetencia(d("2026-11-10"), d("2026-11-10"), "2026-11"),
      ).toBe(1);
      expect(diasNaCompetencia(d("2026-11-20"), null, "2026-11")).toBe(11);
      expect(diasNaCompetencia(d("2026-12-01"), null, "2026-11")).toBe(0);
      expect(
        diasNaCompetencia(d("2026-10-01"), d("2026-10-31"), "2026-11"),
      ).toBe(0);
    });
  });

  describe("inconsistências (F6)", () => {
    const base: EntradaDaConferencia = {
      tipoVinculo: "clt",
      temSalarioBase: true,
      totais: { proventos: 100, descontos: 0, informativos: 0, liquido: 100 },
      editadosManualmente: 0,
      admitidoNoMes: false,
      desligadoNoMes: false,
      alteracaoSalarialNoMes: false,
      ocorrencias: [],
      encargosInformados: true,
    };
    it("sem nada a apontar", () => {
      expect(inconsistenciasDaPessoa(base)).toEqual([]);
    });
    it("T262 — tabela prevista é alerta: fechar pede ciência", () => {
      const r = inconsistenciasDaPessoa({ ...base, tabelaPrevista: true });
      expect(r).toEqual([{ codigo: "tabela_prevista", nivel: "alerta" }]);
      expect(conferirFechamento(r, false)).toBe("falta_ciencia");
      expect(conferirFechamento(r, true)).toBe("pode_fechar");
    });
    it("T262 — salário mínimo: o último oficial até sair o decreto", () => {
      expect(salarioMinimo("2026-12")).toBe(162_100);
      expect(salarioMinimo("2027-01")).toBe(162_100);
    });
    it("bloqueia sem salário e líquido negativo", () => {
      const r = inconsistenciasDaPessoa({
        ...base,
        temSalarioBase: false,
        totais: { proventos: 0, descontos: 10, informativos: 0, liquido: -10 },
      });
      expect(
        r.filter((i) => i.nivel === "bloqueia").map((i) => i.codigo),
      ).toEqual(["sem_salario_base", "liquido_negativo"]);
    });
    it("alertas que pedem ciência", () => {
      const r = inconsistenciasDaPessoa({
        ...base,
        totais: { proventos: 0, descontos: 0, informativos: 0, liquido: 0 },
        editadosManualmente: 2,
        admitidoNoMes: true,
        desligadoNoMes: true,
        alteracaoSalarialNoMes: true,
        ocorrencias: [
          { tipo: "ferias", dias: 10 },
          { tipo: "falta_sem_justificativa", dias: 1 },
        ],
        encargosInformados: false,
      });
      expect(r.every((i) => i.nivel === "alerta")).toBe(true);
      expect(r.map((i) => i.codigo)).toEqual([
        "liquido_zerado",
        "editado_manualmente",
        "admitido_no_mes",
        "desligado_no_mes",
        "alteracao_salarial_no_mes",
        "ferias_no_mes",
        "ausencia_no_mes",
        "encargos_nao_informados",
      ]);
    });
    it("encargos não informados só para quem tem INSS (DF-14)", () => {
      for (const tipoVinculo of ["estagio", "pj", "freelancer"]) {
        expect(
          inconsistenciasDaPessoa({
            ...base,
            tipoVinculo,
            encargosInformados: false,
          }),
        ).toEqual([]);
      }
    });
  });

  describe("conferência para fechar (F6)", () => {
    it("bloqueio impede sempre", () => {
      expect(
        conferirFechamento(
          [{ codigo: "liquido_negativo", nivel: "bloqueia" }],
          true,
        ),
      ).toBe("bloqueado");
    });
    it("alerta exige ciência", () => {
      const alerta = [{ codigo: "liquido_zerado", nivel: "alerta" } as const];
      expect(conferirFechamento(alerta, false)).toBe("falta_ciencia");
      expect(conferirFechamento(alerta, true)).toBe("pode_fechar");
      expect(conferirFechamento([], false)).toBe("pode_fechar");
    });
  });

  describe("situações (F7)", () => {
    it.each([
      ["aberta", "enviar_para_conferencia", "em_conferencia"],
      ["em_conferencia", "devolver_para_ajustes", "aberta"],
      ["em_conferencia", "fechar", "fechada"],
      ["fechada", "reabrir", "aberta"],
    ] as const)("%s + %s → %s", (de, acao, para) => {
      expect(proximaSituacao(de, acao)).toBe(para);
    });
    it.each([
      ["aberta", "fechar"],
      ["aberta", "reabrir"],
      ["aberta", "devolver_para_ajustes"],
      ["em_conferencia", "enviar_para_conferencia"],
      ["em_conferencia", "reabrir"],
      ["fechada", "fechar"],
      ["fechada", "enviar_para_conferencia"],
    ] as const)("%s + %s é recusado", (de, acao) => {
      expect(proximaSituacao(de, acao)).toBeNull();
    });
  });

  describe("justificativa (F7)", () => {
    it("10 a 500 caracteres, sem contar espaços nas pontas", () => {
      expect(justificativaValida("  curta  ")).toBeNull();
      expect(justificativaValida("x".repeat(501))).toBeNull();
      expect(justificativaValida("  Correção de lançamento  ")).toBe(
        "Correção de lançamento",
      );
      expect(justificativaValida(42)).toBeNull();
    });
  });

  describe("datas da folha (R-258-02)", () => {
    it("fechamento no mês; pagamento no mês se depois, senão no seguinte", () => {
      expect(
        datasDaFolha({ diaFechamento: 25, diaPagamento: 30 }, "2026-11"),
      ).toEqual({
        dataFechamento: "2026-11-25",
        dataPagamento: "2026-11-30",
      });
      expect(
        datasDaFolha({ diaFechamento: 25, diaPagamento: 5 }, "2026-11"),
      ).toEqual({
        dataFechamento: "2026-11-25",
        dataPagamento: "2026-12-05",
      });
    });
    it("dia além do fim do mês vira o último dia", () => {
      expect(
        datasDaFolha({ diaFechamento: 31, diaPagamento: 31 }, "2027-02"),
      ).toEqual({
        dataFechamento: "2027-02-28",
        dataPagamento: "2027-03-31",
      });
    });
    it("sem configuração, sem datas", () => {
      expect(
        datasDaFolha({ diaFechamento: null, diaPagamento: null }, "2026-11"),
      ).toEqual({
        dataFechamento: null,
        dataPagamento: null,
      });
    });
  });

  describe("mês do pagamento explícito (paridade P-08)", () => {
    it("mês seguinte, mesmo com o dia depois do fechamento", () => {
      expect(
        datasDaFolha(
          { diaFechamento: 25, diaPagamento: 28, pagamentoMesSeguinte: true },
          "2026-12",
        ),
      ).toEqual({ dataFechamento: "2026-12-25", dataPagamento: "2027-01-28" });
    });
    it("mesmo mês, com o dia limitado ao último", () => {
      expect(
        datasDaFolha(
          { diaFechamento: 20, diaPagamento: 31, pagamentoMesSeguinte: false },
          "2026-02",
        ),
      ).toEqual({ dataFechamento: "2026-02-20", dataPagamento: "2026-02-28" });
    });
  });

  describe("5º dia útil (CLT, art. 459, § 1º — L-08)", () => {
    it.each([
      // jan/2026: 1 feriado (qui), 2 sex, 3 sáb, 5 seg, 6 ter, 7 qua → 7
      [2026, 1, "2026-01-07"],
      // fev/2026: 2 seg … 6 sex → 6
      [2026, 2, "2026-02-06"],
      // abr/2026: 1 qua, 2 qui, 3 Sexta-feira Santa, 4 sáb, 6 seg, 7 ter → 7
      [2026, 4, "2026-04-07"],
      // nov/2026: 1 dom, 2 Finados, 3 ter … 7 sáb → 7
      [2026, 11, "2026-11-07"],
    ])(
      "%i-%i → %s (sábado conta; domingo e feriado nacional não)",
      (a, m, e) => {
        expect(quintoDiaUtil(a, m)).toBe(e);
      },
    );
    it("pagamento no mesmo mês nunca está fora do prazo", () => {
      expect(pagamentoForaDoPrazo("2026-12", "2026-12-30")).toBe(false);
    });
    it("até o 5º dia útil do mês seguinte está no prazo; depois, fora", () => {
      expect(pagamentoForaDoPrazo("2026-12", "2027-01-07")).toBe(false);
      expect(pagamentoForaDoPrazo("2026-12", "2027-01-08")).toBe(true);
      expect(pagamentoForaDoPrazo("2026-12", null)).toBe(false);
    });
  });

  describe("base para o mês seguinte (P-09)", () => {
    it("conta os meses entre competências", () => {
      expect(mesesEntre("2026-11", "2026-12")).toBe(1);
      expect(mesesEntre("2026-11", "2027-02")).toBe(3);
    });
    it("avança datas pelo mesmo número de meses, limitado ao fim do mês", () => {
      expect(avancarData("2026-12-05", 1)).toBe("2027-01-05");
      expect(avancarData("2027-01-31", 1)).toBe("2027-02-28");
      expect(avancarData(null, 1)).toBeNull();
    });
    it("segue a configuração quando a base a seguia: o dia 31 volta", () => {
      const cfg = {
        diaFechamento: 31,
        diaPagamento: 5,
        pagamentoMesSeguinte: true,
      };
      expect(
        datasPelaBase(
          { dataFechamento: "2027-02-28", dataPagamento: "2027-03-05" },
          cfg,
          "2027-02",
          "2027-03",
        ),
      ).toEqual({ dataFechamento: "2027-03-31", dataPagamento: "2027-04-05" });
    });
    it("a data mudada à mão na base avança o mesmo dia", () => {
      expect(
        datasPelaBase(
          { dataFechamento: "2026-12-20", dataPagamento: null },
          { diaFechamento: 25, diaPagamento: 5, pagamentoMesSeguinte: true },
          "2026-12",
          "2027-01",
        ),
      ).toEqual({ dataFechamento: "2027-01-20", dataPagamento: null });
    });
  });
});
