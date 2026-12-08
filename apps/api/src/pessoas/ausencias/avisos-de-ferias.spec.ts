import type { PeriodoAquisitivo } from "./calculo-ausencias";
import {
  emailDosPrazosDeFerias,
  horaDeEnviar,
  itensDaPessoa,
  ORIGEM_DOS_PRAZOS_DE_FERIAS,
} from "./avisos-de-ferias";

const HOJE = "2026-12-08";

function periodo(prazoGozo: string, extra: Partial<PeriodoAquisitivo> = {}) {
  return {
    inicio: "2024-01-01",
    fim: "2024-12-31",
    direito: 30,
    solicitados: 0,
    disponiveis: 30,
    prazoGozo,
    situacao: prazoGozo < HOJE ? "vencido" : "disponivel",
    encurtado: null,
    ...extra,
  } as PeriodoAquisitivo;
}

const pessoa = (
  periodos: PeriodoAquisitivo[],
  ferias: { inicio: string; status: string }[] = [],
) => itensDaPessoa({ nome: "Pessoa Exemplo", periodos, ferias, hoje: HOJE });

describe("T235 — prazos de férias (R-12..R-16)", () => {
  describe("limite para conceder: 60, 30, 7 e 0 dias antes (D13)", () => {
    it.each([
      ["2027-02-06", 60],
      ["2027-01-07", 30],
      ["2026-12-15", 7],
      ["2026-12-08", 0],
    ])("limite %s avisa com %i dias", (limite, dias) => {
      expect(pessoa([periodo(limite)])).toEqual([
        { tipo: "limite", nome: "Pessoa Exemplo", limite, dias },
      ]);
    });

    it.each(["2027-02-07", "2027-01-08", "2026-12-14", "2026-12-09"])(
      "fora dos marcos (%s) não avisa",
      (limite) => {
        expect(pessoa([periodo(limite)])).toEqual([]);
      },
    );

    it("sem saldo no período não avisa", () => {
      expect(
        pessoa([periodo("2026-12-15", { disponiveis: 0, solicitados: 30 })]),
      ).toEqual([]);
    });

    it("período ainda em aquisição não avisa", () => {
      expect(
        pessoa([periodo("2026-12-15", { situacao: "em_aquisicao" })]),
      ).toEqual([]);
    });
  });

  describe("férias vencidas: lembrete a cada 30 dias (D14)", () => {
    it.each([
      ["2026-11-08", 30],
      ["2026-10-09", 60],
    ])("limite %s avisa com %i dias depois", (limite, diasDepois) => {
      expect(pessoa([periodo(limite)])).toEqual([
        { tipo: "vencidas", nome: "Pessoa Exemplo", limite, diasDepois },
      ]);
    });

    it.each(["2026-12-07", "2026-11-09", "2026-11-07"])(
      "fora do ciclo (%s) não avisa",
      (limite) => {
        expect(pessoa([periodo(limite)])).toEqual([]);
      },
    );
  });

  describe("comunicar o colaborador 30 dias antes das férias (D15)", () => {
    it("férias aprovadas que começam daqui a 30 dias", () => {
      expect(
        pessoa([], [{ inicio: "2027-01-07", status: "aprovada" }]),
      ).toEqual([
        { tipo: "comunicar", nome: "Pessoa Exemplo", inicio: "2027-01-07" },
      ]);
    });
    it("outro dia ou ainda não aprovadas: não", () => {
      expect(
        pessoa(
          [],
          [
            { inicio: "2027-01-08", status: "aprovada" },
            { inicio: "2027-01-07", status: "aguardando_rh" },
          ],
        ),
      ).toEqual([]);
    });
  });

  describe("e-mail do dia (D16)", () => {
    const itens = [
      {
        tipo: "comunicar" as const,
        nome: "Pessoa Três",
        inicio: "2027-01-07",
      },
      {
        tipo: "limite" as const,
        nome: "Pessoa Um",
        limite: "2026-12-15",
        dias: 7,
      },
      {
        tipo: "vencidas" as const,
        nome: "Pessoa Dois",
        limite: "2026-11-08",
        diasDepois: 30,
      },
    ];

    it("assunto com a quantidade, em português", () => {
      expect(
        emailDosPrazosDeFerias({ empresa: "Empresa Exemplo", itens }).assunto,
      ).toBe("Férias: 3 prazos para acompanhar hoje");
      expect(
        emailDosPrazosDeFerias({
          empresa: "Empresa Exemplo",
          itens: [itens[1]!],
        }).assunto,
      ).toBe("Férias: 1 prazo para acompanhar hoje");
    });

    it("nomes e datas na ordem limite, vencidas, comunicar; botão para Férias e ausências", () => {
      const { texto } = emailDosPrazosDeFerias({
        empresa: "Empresa Exemplo",
        itens,
      }).conteudo;
      const um = texto.indexOf("Pessoa Um");
      const dois = texto.indexOf("Pessoa Dois");
      const tres = texto.indexOf("Pessoa Três");
      expect(um).toBeGreaterThan(-1);
      expect(um).toBeLessThan(dois);
      expect(dois).toBeLessThan(tres);
      expect(texto).toContain("15/12/2026");
      expect(texto).toContain("em 7 dias");
      expect(texto).toContain("#/pessoas/colaboradores?aba=ferias");
    });

    it("limite hoje diz hoje", () => {
      const { texto } = emailDosPrazosDeFerias({
        empresa: "Empresa Exemplo",
        itens: [{ tipo: "limite", nome: "P", limite: HOJE, dias: 0 }],
      }).conteudo;
      expect(texto).toContain("é hoje");
    });

    it("o nome não vira HTML", () => {
      const { html } = emailDosPrazosDeFerias({
        empresa: "Empresa Exemplo",
        itens: [{ tipo: "limite", nome: "<b>x</b>", limite: HOJE, dias: 0 }],
      }).conteudo;
      expect(html).not.toContain("<b>x</b>");
    });
  });

  it("sai a partir das 7h de Brasília (D17)", () => {
    expect(horaDeEnviar(new Date("2026-12-08T09:59:00Z"))).toBe(false);
    expect(horaDeEnviar(new Date("2026-12-08T10:00:00Z"))).toBe(true);
  });

  it("origem de até 40 caracteres", () => {
    expect(ORIGEM_DOS_PRAZOS_DE_FERIAS.length).toBeLessThanOrEqual(40);
  });
});
