import {
  competenciaPorExtenso,
  deveAvisarHolerite,
  emailDoHolerite,
  ORIGEM_DO_AVISO_DE_HOLERITE,
} from "./aviso-de-holerite";

describe("T235 — aviso de holerite disponível (R-08..R-11)", () => {
  it("competência por extenso, em UTC", () => {
    expect(competenciaPorExtenso(new Date("2026-11-01T00:00:00Z"))).toBe(
      "novembro de 2026",
    );
    expect(competenciaPorExtenso(new Date("2027-01-01T00:00:00Z"))).toBe(
      "janeiro de 2027",
    );
  });

  it("assunto, primeiro nome, empresa e botão para os holerites; sem valores", () => {
    const e = emailDoHolerite({
      primeiroNome: "Pessoa",
      empresa: "Empresa Exemplo",
      competencia: new Date("2026-11-01T00:00:00Z"),
    });
    expect(e.assunto).toBe("Seu holerite de novembro de 2026 está no Portal");
    expect(e.conteudo.texto).toContain("Pessoa");
    expect(e.conteudo.texto).toContain("Empresa Exemplo");
    expect(e.conteudo.texto).toContain("#/portal/holerites");
    expect(e.conteudo.texto).not.toMatch(/R\$|\d+,\d{2}/);
  });

  it("o nome não vira HTML", () => {
    const e = emailDoHolerite({
      primeiroNome: "<b>x</b>",
      empresa: "Empresa Exemplo",
      competencia: new Date("2026-11-01T00:00:00Z"),
    });
    expect(e.conteudo.html).not.toContain("<b>x</b>");
  });

  it("origem de até 40 caracteres", () => {
    expect(ORIGEM_DO_AVISO_DE_HOLERITE.length).toBeLessThanOrEqual(40);
  });

  describe("quando avisar (D9)", () => {
    const BASE = { categoria: "holerite", numero: 1, estado: "aprovado" };
    it("holerite novo e liberado: sim", () => {
      expect(deveAvisarHolerite(BASE)).toBe(true);
    });
    it("outro tipo de documento: não", () => {
      expect(deveAvisarHolerite({ ...BASE, categoria: "rg" })).toBe(false);
    });
    it("versão nova (correção): não", () => {
      expect(deveAvisarHolerite({ ...BASE, numero: 2 })).toBe(false);
    });
    it("ainda em verificação ou reprovado: não", () => {
      expect(deveAvisarHolerite({ ...BASE, estado: "em_verificacao" })).toBe(
        false,
      );
      expect(deveAvisarHolerite({ ...BASE, estado: "reprovado" })).toBe(false);
    });
  });
});
