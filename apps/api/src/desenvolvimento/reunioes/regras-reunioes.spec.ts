import {
  ancoraDaSituacao,
  conferirDataDaReuniao,
  conferirHorario,
  coberturaEmDias,
  diasDesde,
  entregaveisValidos,
  podeVerNotaPrivada,
  situacaoDaPessoa,
  situacaoDoGestor,
  alcancaReuniao,
  resumoParaOGestor,
} from "./regras-reunioes";

/** T222 — as regras puras das Reuniões 1:1 (dados sintéticos). */
describe("T222 — regras das Reuniões 1:1", () => {
  const HOJE = "2026-12-01";

  describe("situação da pessoa (R-05)", () => {
    it("nunca teve 1:1: sem 1:1", () => {
      expect(situacaoDaPessoa(null, HOJE)).toBe("sem");
    });
    it("até 30 dias: em dia (limite incluído)", () => {
      expect(situacaoDaPessoa(HOJE, HOJE)).toBe("em_dia");
      expect(situacaoDaPessoa("2026-11-01", HOJE)).toBe("em_dia"); // 30 dias
    });
    it("31 a 44 dias: atenção (limites incluídos)", () => {
      expect(situacaoDaPessoa("2026-10-31", HOJE)).toBe("atencao"); // 31
      expect(situacaoDaPessoa("2026-10-18", HOJE)).toBe("atencao"); // 44
    });
    it("45 dias ou mais: sem 1:1", () => {
      expect(situacaoDaPessoa("2026-10-17", HOJE)).toBe("sem"); // 45
      expect(situacaoDaPessoa("2025-01-01", HOJE)).toBe("sem");
    });
    it("diasDesde conta os dias corridos entre as datas", () => {
      expect(diasDesde("2026-11-30", HOJE)).toBe(1);
      expect(diasDesde(HOJE, HOJE)).toBe(0);
    });
    it("a âncora usa as constantes 30 e 44", () => {
      expect(ancoraDaSituacao).toEqual({ emDiaAte: 30, atencaoAte: 44 });
    });
  });

  describe("situação do gestor (R-29)", () => {
    const em = (n: number) => Array.from({ length: n }, () => HOJE);
    it("80% ou mais do time com 1:1 em 30 dias: em dia", () => {
      expect(situacaoDoGestor([...em(4), null], HOJE)).toBe("em_dia"); // 80%
      expect(situacaoDoGestor(em(3), HOJE)).toBe("em_dia");
    });
    it("abaixo de 80%: atenção", () => {
      // 3 de 4 = 75%
      expect(situacaoDoGestor([...em(3), null], HOJE)).toBe("atencao");
      // 1:1 antiga conta como "teve", mas não como em dia.
      expect(situacaoDoGestor(["2026-01-01", null], HOJE)).toBe("atencao");
    });
    it("ninguém do time teve 1:1: sem 1:1", () => {
      expect(situacaoDoGestor([null, null], HOJE)).toBe("sem");
      expect(situacaoDoGestor([], HOJE)).toBe("sem");
    });
    it("cobertura: % do time com 1:1 em até 30 dias", () => {
      expect(coberturaEmDias([HOJE, null, "2026-01-01", HOJE], HOJE)).toBe(50);
      expect(coberturaEmDias([], HOJE)).toBe(0);
      expect(coberturaEmDias([HOJE, null, null], HOJE)).toBe(33);
    });
  });

  describe("data e horário (R-11)", () => {
    it("data vazia é obrigatória", () => {
      expect(conferirDataDaReuniao(undefined, HOJE)).toBe("obrigatorio");
      expect(conferirDataDaReuniao("", HOJE)).toBe("obrigatorio");
    });
    it("data futura é bloqueada; hoje e passado aceitos", () => {
      expect(conferirDataDaReuniao("2026-12-02", HOJE)).toBe("futura");
      expect(conferirDataDaReuniao(HOJE, HOJE)).toBeNull();
      expect(conferirDataDaReuniao("2026-01-15", HOJE)).toBeNull();
    });
    it("data que não existe é inválida", () => {
      expect(conferirDataDaReuniao("2026-02-30", HOJE)).toBe("invalido");
      expect(conferirDataDaReuniao("ontem", HOJE)).toBe("invalido");
    });
    it("horário é opcional e no formato HH:MM", () => {
      expect(conferirHorario(null)).toBeNull();
      expect(conferirHorario("09:30")).toBeNull();
      expect(conferirHorario("24:00")).toBe("invalido");
      expect(conferirHorario("9h")).toBe("invalido");
    });
  });

  describe("entregáveis (R-15/R-16)", () => {
    it("sem título (ou só espaços) é ignorado; prazo passado aceito", () => {
      const r = entregaveisValidos([
        { titulo: "  ", responsavel: "colaborador" },
        { titulo: "", responsavel: "gestor", prazo: "2026-12-10" },
        {
          titulo: " Revisar o relatório ",
          responsavel: "gestor",
          prazo: "2020-01-01",
        },
        { titulo: "Ler o guia", responsavel: "colaborador" },
      ]);
      expect(r).toEqual([
        {
          titulo: "Revisar o relatório",
          responsavel: "gestor",
          prazo: "2020-01-01",
          levarProxima: true,
        },
        {
          titulo: "Ler o guia",
          responsavel: "colaborador",
          prazo: null,
          levarProxima: true,
        },
      ]);
    });
    it("'levar para a próxima' vem marcado salvo se desmarcado", () => {
      const [e] = entregaveisValidos([
        { titulo: "A", responsavel: "colaborador", levarProxima: false },
      ]);
      expect(e!.levarProxima).toBe(false);
    });
  });

  describe("nota privada (R-14)", () => {
    const reuniao = { gestorId: "g1" };
    it("RH e master leem", () => {
      expect(podeVerNotaPrivada("rh", null, reuniao)).toBe(true);
      expect(podeVerNotaPrivada("master_tecnico", null, reuniao)).toBe(true);
    });
    it("só o gestor da própria 1:1", () => {
      expect(podeVerNotaPrivada("gestor", "g1", reuniao)).toBe(true);
      expect(podeVerNotaPrivada("gestor", "g2", reuniao)).toBe(false);
      expect(podeVerNotaPrivada("gestor", null, reuniao)).toBe(false);
      // 1:1 conduzida pelo RH (sem gestor): nenhum gestor lê.
      expect(podeVerNotaPrivada("gestor", "g1", { gestorId: null })).toBe(
        false,
      );
    });
    it("DP e os demais papéis não leem", () => {
      for (const p of ["dp", "colaborador", "financeiro", "auditor"]) {
        expect(podeVerNotaPrivada(p, "g1", reuniao)).toBe(false);
      }
    });
  });

  describe("escopo do gestor (R-32)", () => {
    const alcance = {
      gestorColaboradorId: "g1",
      colaboradorIds: new Set(["p1", "p2"]),
    };
    it("sem alcance (RH, DP, master): tudo", () => {
      expect(alcancaReuniao(null, { colaboradorId: "x", gestorId: null })).toBe(
        true,
      );
    });
    it("gestor: pessoas do time e as 1:1 que conduziu", () => {
      expect(
        alcancaReuniao(alcance, { colaboradorId: "p1", gestorId: "z" }),
      ).toBe(true);
      expect(
        alcancaReuniao(alcance, { colaboradorId: "p9", gestorId: "g1" }),
      ).toBe(true);
      expect(
        alcancaReuniao(alcance, { colaboradorId: "p9", gestorId: "z" }),
      ).toBe(false);
    });
    it("gestor não alcança a própria 1:1 como participante de fora", () => {
      expect(
        alcancaReuniao(alcance, { colaboradorId: "g1", gestorId: "z" }),
      ).toBe(false);
      expect(
        alcancaReuniao(alcance, { colaboradorId: "g1", gestorId: "g1" }),
      ).toBe(false);
    });
  });
});

describe("T226 — D8: resumo agrupado ao gestor", () => {
  it("plural pela quantidade, só o que houve", () => {
    expect(resumoParaOGestor(1, 0)).toBe(
      "Nos últimos 30 minutos: 1 comentário novo em entregável nas conversas 1:1 da sua equipe.",
    );
    expect(resumoParaOGestor(3, 2)).toBe(
      "Nos últimos 30 minutos: 3 comentários novos em entregáveis e 2 entregáveis concluídos nas conversas 1:1 da sua equipe.",
    );
    expect(resumoParaOGestor(0, 1)).toBe(
      "Nos últimos 30 minutos: 1 entregável concluído nas conversas 1:1 da sua equipe.",
    );
  });
});
