import {
  cabeNaJanela,
  codigoDoErro,
  fimDaJanelaDeAgrupamento,
  JANELA_DE_AGRUPAMENTO_MS,
  depoisDaFalha,
  destinoPermitido,
  esperaDepoisDaFalha,
  inicioDaJanela,
  itemDaListaValido,
  lerListaPermitida,
  MAXIMO_DE_TENTATIVAS,
  ordemDeSaida,
  prioridadeDe,
  segurancaPadrao,
  vagasNaJanela,
} from "./regras-email";

describe("T221 — regras do e-mail", () => {
  describe("D4 — prioridade", () => {
    it("senha e teste antes de convites, convites antes de lembretes e avisos", () => {
      expect(prioridadeDe("senha")).toBe(0);
      expect(prioridadeDe("teste")).toBe(0);
      expect(prioridadeDe("convite")).toBe(1);
      expect(prioridadeDe("lembrete")).toBe(2);
      expect(prioridadeDe("aviso")).toBe(2);
    });

    it("a fila sai por prioridade e, empatada, por ordem de chegada", () => {
      const t = (min: number) => new Date(Date.UTC(2026, 10, 30, 12, min));
      const fila = ordemDeSaida([
        { id: "a", prioridade: 2, criadoEm: t(0) },
        { id: "b", prioridade: 1, criadoEm: t(5) },
        { id: "c", prioridade: 0, criadoEm: t(9) },
        { id: "d", prioridade: 1, criadoEm: t(1) },
      ]);
      expect(fila.map((x) => x.id)).toEqual(["c", "d", "b", "a"]);
    });
  });

  describe("R-02 — limite em 24 h contínuas", () => {
    it("vagas = limite − enviados na janela, nunca negativo", () => {
      expect(vagasNaJanela(0, 100)).toBe(100);
      expect(vagasNaJanela(99, 100)).toBe(1);
      expect(vagasNaJanela(100, 100)).toBe(0);
      expect(vagasNaJanela(130, 100)).toBe(0);
    });

    it("a janela é contínua: as 24 h anteriores ao instante", () => {
      const agora = new Date("2026-11-30T15:00:00.000Z");
      expect(inicioDaJanela(agora).toISOString()).toBe(
        "2026-11-29T15:00:00.000Z",
      );
    });
  });

  describe("D3 — lista permitida fora da produção", () => {
    const lista = lerListaPermitida(
      "Ana@Example.com; @teste.example.com\nbia@example.test",
    );

    it("lê endereços e domínios, sem caixa e sem repetição", () => {
      expect(lista).toEqual([
        "ana@example.com",
        "@teste.example.com",
        "bia@example.test",
      ]);
      expect(lerListaPermitida("")).toEqual([]);
      expect(lerListaPermitida(undefined)).toEqual([]);
    });

    it("fora da produção só passa quem está na lista (endereço ou domínio)", () => {
      expect(destinoPermitido("ANA@example.com", lista, false)).toBe(true);
      expect(destinoPermitido("joao@teste.example.com", lista, false)).toBe(
        true,
      );
      expect(destinoPermitido("joao@example.com", lista, false)).toBe(false);
      expect(destinoPermitido("x@sub.teste.example.com", lista, false)).toBe(
        false,
      );
      expect(destinoPermitido("ana@example.com", [], false)).toBe(false);
    });

    it("em produção a lista não se aplica", () => {
      expect(destinoPermitido("joao@example.com", [], true)).toBe(true);
    });

    it("confere os itens da lista", () => {
      expect(itemDaListaValido("ana@example.com")).toBe(true);
      expect(itemDaListaValido("@example.com")).toBe(true);
      expect(itemDaListaValido("example.com")).toBe(false);
      expect(itemDaListaValido("@")).toBe(false);
    });
  });

  describe("R-01 — novas tentativas com espera crescente", () => {
    it("a espera cresce a cada falha", () => {
      const esperas = [1, 2, 3, 4].map(esperaDepoisDaFalha);
      for (let i = 1; i < esperas.length; i += 1) {
        expect(esperas[i]!).toBeGreaterThan(esperas[i - 1]!);
      }
      expect(esperas[0]).toBe(60_000);
    });

    it("tenta de novo até o máximo e então desiste", () => {
      const agora = new Date("2026-11-30T15:00:00.000Z");
      const r = depoisDaFalha(1, agora);
      expect(r).toEqual({
        situacao: "pendente",
        proximaTentativaEm: new Date("2026-11-30T15:01:00.000Z"),
      });
      expect(depoisDaFalha(MAXIMO_DE_TENTATIVAS - 1, agora).situacao).toBe(
        "pendente",
      );
      expect(depoisDaFalha(MAXIMO_DE_TENTATIVAS, agora)).toEqual({
        situacao: "falhou",
      });
    });
  });

  it("segurança padrão pela porta", () => {
    expect(segurancaPadrao(465)).toBe("ssl");
    expect(segurancaPadrao(587)).toBe("starttls");
  });

  it("o erro vira só código técnico, nunca a mensagem", () => {
    expect(codigoDoErro({ code: "EAUTH", message: "ana@example.com" })).toBe(
      "EAUTH",
    );
    expect(codigoDoErro({ responseCode: 550 })).toBe("SMTP_550");
    expect(codigoDoErro(new Error("ana@example.com recusado"))).toBe(
      "ERRO_DESCONHECIDO",
    );
    expect(codigoDoErro({ code: "mensagem com espaço" })).toBe(
      "ERRO_DESCONHECIDO",
    );
  });
});

describe("T226 — agrupamento (R-12)", () => {
  it("a janela tem 30 minutos, contados do primeiro evento", () => {
    const inicio = new Date(Date.UTC(2026, 11, 3, 12, 0));
    expect(JANELA_DE_AGRUPAMENTO_MS).toBe(30 * 60 * 1000);
    expect(fimDaJanelaDeAgrupamento(inicio).toISOString()).toBe(
      "2026-12-03T12:30:00.000Z",
    );
  });

  it("o evento entra até o último instante antes do envio, não depois", () => {
    const saiEm = new Date(Date.UTC(2026, 11, 3, 12, 30));
    expect(
      cabeNaJanela(saiEm, new Date(Date.UTC(2026, 11, 3, 12, 29, 59))),
    ).toBe(true);
    expect(cabeNaJanela(saiEm, saiEm)).toBe(false);
    expect(cabeNaJanela(saiEm, new Date(Date.UTC(2026, 11, 3, 12, 31)))).toBe(
      false,
    );
  });
});
