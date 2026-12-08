import {
  emailDoResumo,
  horaDoResumo,
  itensDoResumo,
  ORIGEM_DO_RESUMO,
  type PrazoDoResumo,
} from "./resumo-de-prazos";

const HOJE = "2026-12-08";

const prazo = (p: Partial<PrazoDoResumo>): PrazoDoResumo => ({
  tipo: "experiencia_fim",
  nome: "Pessoa Exemplo",
  data: HOJE,
  titulo: "Experiência: 90 dias",
  situacao: "aberta",
  adiadoPara: null,
  ...p,
});

describe("T235 — resumo diário de prazos (R-18..R-22)", () => {
  describe("antecedências por tipo (D18)", () => {
    it.each([
      ["experiencia_fim", 7, true],
      ["experiencia_fim", 0, true],
      ["experiencia_fim", 30, false],
      ["ferias_limite", 60, true],
      ["ferias_limite", 30, true],
      ["ferias_limite", 7, true],
      ["ferias_limite", 0, true],
      ["ferias_limite", 15, false],
      ["estagio_limite", 60, true],
      ["exame_periodico", 30, true],
      ["exame_periodico", 7, false],
      ["reajuste_12m", 30, true],
      ["ferias_aviso_previo", 0, true],
      ["ferias_aviso_previo", 7, false],
      ["ferias_direito", 0, true],
      ["ferias_direito", 7, false],
    ] as const)("%s a %i dias: %s", (tipo, dias, entra) => {
      const data = new Date(Date.parse(`${HOJE}T00:00:00Z`) + dias * 864e5)
        .toISOString()
        .slice(0, 10);
      expect(itensDoResumo([prazo({ tipo, data })], HOJE)).toHaveLength(
        entra ? 1 : 0,
      );
    });
  });

  it("resolvido não entra", () => {
    expect(itensDoResumo([prazo({ situacao: "resolvida" })], HOJE)).toEqual([]);
  });

  it("adiado entra só no dia novo", () => {
    expect(
      itensDoResumo(
        [prazo({ data: "2026-12-15", situacao: "adiada", adiadoPara: HOJE })],
        HOJE,
      ),
    ).toHaveLength(1);
    expect(
      itensDoResumo(
        [
          prazo({
            data: "2026-12-15",
            situacao: "adiada",
            adiadoPara: "2026-12-10",
          }),
        ],
        HOJE,
      ),
    ).toEqual([]);
  });

  it("férias vencidas: a cada 30 dias depois do limite", () => {
    const vencida = (data: string) =>
      itensDoResumo(
        [prazo({ tipo: "ferias_vencidas", data, situacao: "vencida" })],
        HOJE,
      );
    expect(vencida("2026-11-08")).toHaveLength(1);
    expect(vencida("2026-10-09")).toHaveLength(1);
    expect(vencida("2026-11-09")).toEqual([]);
    expect(vencida(HOJE)).toEqual([]);
  });

  describe("e-mail (D19)", () => {
    const itens = itensDoResumo(
      [
        prazo({
          tipo: "ferias_limite",
          data: "2026-12-15",
          nome: "Pessoa B",
          titulo: "Prazo para conceder férias",
        }),
        prazo({ nome: "Pessoa A" }),
        prazo({
          tipo: "ferias_vencidas",
          data: "2026-11-08",
          nome: "Pessoa C",
          titulo: "Férias vencidas",
          situacao: "vencida",
        }),
      ],
      HOJE,
    );

    it("assunto com a quantidade", () => {
      expect(emailDoResumo({ empresa: "Empresa Exemplo", itens }).assunto).toBe(
        "Resumo do RH: 3 prazos para acompanhar hoje",
      );
      expect(
        emailDoResumo({ empresa: "Empresa Exemplo", itens: itens.slice(0, 1) })
          .assunto,
      ).toBe("Resumo do RH: 1 prazo para acompanhar hoje");
    });

    it("agrupado por tipo, na ordem do calendário, com quando e o botão", () => {
      const { texto } = emailDoResumo({
        empresa: "Empresa Exemplo",
        itens,
      }).conteudo;
      const a = texto.indexOf("Fim da experiência (1)");
      const b = texto.indexOf("Prazo para conceder férias (1)");
      const c = texto.indexOf("Férias vencidas (1)");
      expect(a).toBeGreaterThan(-1);
      expect(a).toBeLessThan(b);
      expect(b).toBeLessThan(c);
      expect(texto).toContain(
        "Pessoa A — Experiência: 90 dias: hoje (08/12/2026)",
      );
      expect(texto).toContain("em 7 dias (15/12/2026)");
      expect(texto).toContain("desde 08/11/2026");
      expect(texto).toContain("#/calendario");
      expect(texto).toContain("Meu perfil");
    });

    it("o nome não vira HTML", () => {
      const html = emailDoResumo({
        empresa: "Empresa Exemplo",
        itens: itensDoResumo([prazo({ nome: "<b>x</b>" })], HOJE),
      }).conteudo.html;
      expect(html).not.toContain("<b>x</b>");
    });
  });

  it("sai a partir das 7h de Brasília", () => {
    expect(horaDoResumo(new Date("2026-12-08T09:59:00Z"))).toBe(false);
    expect(horaDoResumo(new Date("2026-12-08T10:00:00Z"))).toBe(true);
  });

  it("origem de até 40 caracteres", () => {
    expect(ORIGEM_DO_RESUMO.length).toBeLessThanOrEqual(40);
  });
});
