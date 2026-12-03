import { lembretesDaConversa } from "./regras-pdi";
import {
  assuntoDaAtivacao,
  assuntoDaConferencia,
  assuntoDaRemarcacao,
  assuntoDoLembreteAutomatico,
  lembreteDevido,
  montarAvisoDeAtivacao,
  montarAvisoDeConferencia,
  montarAvisoDeRemarcacao,
  montarLembreteAutomatico,
} from "./avisos-do-pdi";
import { intervaloDosLembretesDoPdi } from "./pdi-avisos.service";

/** T226 — D9: os e-mails do PDI (dados sintéticos). */
describe("T226 — avisos do PDI", () => {
  const base = {
    empresa: "Empresa X",
    primeiroNome: "Ana",
    titulo: "Liderança",
    pessoa: "Ana Souza",
  };

  it("o lembrete automático é gravado 2 dias antes da conversa", () => {
    const [antes] = lembretesDaConversa("2027-03-10", {
      gestor: true,
      colaborador: true,
      rh: false,
    });
    expect(antes).toMatchObject({
      tipo: "antes_da_conversa",
      data: "2027-03-08",
      destinatarios: ["gestor", "colaborador"],
    });
  });

  describe("lembreteDevido", () => {
    const conversa = { dataPrevista: "2027-03-10", realizada: false };
    const antes = { tipo: "antes_da_conversa", data: "2027-03-08" };
    it("antes do dia do lembrete: aguarda", () => {
      expect(lembreteDevido(antes, conversa, "2027-03-07")).toBe("aguardar");
    });
    it("do dia do lembrete até o dia da conversa: envia", () => {
      expect(lembreteDevido(antes, conversa, "2027-03-08")).toBe("enviar");
      expect(lembreteDevido(antes, conversa, "2027-03-10")).toBe("enviar");
    });
    it("depois da conversa ou já registrada: descarta", () => {
      expect(lembreteDevido(antes, conversa, "2027-03-11")).toBe("descartar");
      expect(
        lembreteDevido(antes, { ...conversa, realizada: true }, "2027-03-09"),
      ).toBe("descartar");
    });
    it("sem registro: envia do dia dele em diante, enquanto não registrada", () => {
      const sem = { tipo: "sem_registro", data: "2027-03-17" };
      expect(lembreteDevido(sem, conversa, "2027-03-16")).toBe("aguardar");
      expect(lembreteDevido(sem, conversa, "2027-03-20")).toBe("enviar");
      expect(
        lembreteDevido(sem, { ...conversa, realizada: true }, "2027-03-20"),
      ).toBe("descartar");
    });
  });

  it("textos por papel, com a data em pt-BR e sem dados do plano", () => {
    const col = montarLembreteAutomatico({
      ...base,
      papel: "colaborador",
      tipo: "antes_da_conversa",
      dataPrevista: "2027-03-10",
    });
    expect(col.texto).toContain("Olá, Ana.");
    expect(col.texto).toContain(
      'do seu PDI "Liderança" está prevista para 10/03/2027',
    );
    const rh = montarLembreteAutomatico({
      ...base,
      primeiroNome: null,
      papel: "rh",
      tipo: "sem_registro",
      dataPrevista: "2027-03-10",
    });
    expect(rh.texto).toContain("ainda não foi registrada (7 dias depois)");
    expect(assuntoDoLembreteAutomatico("antes_da_conversa", "Liderança")).toBe(
      "Lembrete: conversa do PDI Liderança",
    );
    expect(assuntoDoLembreteAutomatico("sem_registro", "Liderança")).toBe(
      "Conversa do PDI sem registro: Liderança",
    );
  });

  it("ativação, conferência e remarcação", () => {
    expect(assuntoDaAtivacao("Liderança")).toBe("PDI iniciado: Liderança");
    expect(montarAvisoDeAtivacao({ ...base, papel: "gestor" }).texto).toContain(
      "de Ana Souza, que você acompanha, começou",
    );
    expect(assuntoDaConferencia("concluir")).toBe("Entrega do PDI concluída");
    expect(assuntoDaConferencia("pedir_ajuste")).toBe(
      "Entrega do PDI com ajuste pedido",
    );
    expect(
      montarAvisoDeConferencia({
        ...base,
        papel: "colaborador",
        entregavel: "Curso X",
        conferencia: "pedir_ajuste",
      }).texto,
    ).toContain('A entrega "Curso X"');
    expect(assuntoDaRemarcacao("Liderança")).toBe(
      "Conversa do PDI remarcada: Liderança",
    );
    expect(
      montarAvisoDeRemarcacao({
        ...base,
        papel: "colaborador",
        de: "2027-03-10",
        para: "2027-03-12",
      }).texto,
    ).toContain("remarcada de 10/03/2027 para 12/03/2027");
  });

  it("agendador: 15 min por padrão, desligado nos testes, configurável", () => {
    expect(intervaloDosLembretesDoPdi({})).toBe(15 * 60 * 1000);
    expect(intervaloDosLembretesDoPdi({ NODE_ENV: "test" })).toBe(0);
    expect(
      intervaloDosLembretesDoPdi({ PDI_LEMBRETES_INTERVALO_MS: "60000" }),
    ).toBe(60000);
  });
});
