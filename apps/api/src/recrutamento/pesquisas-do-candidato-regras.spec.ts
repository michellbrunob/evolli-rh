import {
  destinoDoEnvio,
  JANELA_DO_CANDIDATO_MS,
  pesquisaServeAoCandidato,
  proximoErro,
  tentativasEsgotadas,
  type PesquisaParaCandidato,
} from "./pesquisas-do-candidato-regras";

const AGORA = new Date("2026-12-05T12:00:00Z");
const base: PesquisaParaCandidato = {
  modelo: "disc",
  identificacao: "identificada",
  status: "ativa",
  encerraEm: null,
  publicadaEm: new Date("2026-12-01T00:00:00Z"),
  excluidaEm: null,
};

describe("pesquisaServeAoCandidato (D-41)", () => {
  it("ativa, publicada e identificada: serve", () => {
    expect(pesquisaServeAoCandidato(base, AGORA)).toBe(true);
  });

  it.each([
    ["confidencial", { identificacao: "confidencial" as const }],
    ["anônima", { identificacao: "anonima" as const }],
    ["pausada", { status: "pausada" as const }],
    ["rascunho", { status: "rascunho" as const }],
    ["sem publicação", { publicadaEm: null }],
    ["excluída", { excluidaEm: AGORA }],
    ["prazo vencido", { encerraEm: new Date("2026-12-01T00:00:00Z") }],
    ["avaliação 90°", { modelo: "avaliacao90" as const }],
    ["avaliação 180°", { modelo: "avaliacao180" as const }],
    ["onboarding", { modelo: "onboarding" as const }],
  ])("%s: não serve", (_n, mudanca) => {
    expect(pesquisaServeAoCandidato({ ...base, ...mudanca }, AGORA)).toBe(
      false,
    );
  });
});

describe("destinoDoEnvio (D-42)", () => {
  const c = { etapa: "triagem", colaboradorId: null, cpf: "11144477735" };
  it("no processo e com CPF: envia", () => {
    expect(destinoDoEnvio(c, false)).toBe("enviar");
  });
  it("já recebeu esta pesquisa", () => {
    expect(destinoDoEnvio(c, true)).toBe("ja_tinha");
  });
  it("reprovado ou contratado: fora do processo", () => {
    expect(destinoDoEnvio({ ...c, etapa: "reprovados" }, false)).toBe(
      "fora_do_processo",
    );
    expect(destinoDoEnvio({ ...c, colaboradorId: "x" }, false)).toBe(
      "fora_do_processo",
    );
  });
  it("sem CPF: não envia", () => {
    expect(destinoDoEnvio({ ...c, cpf: null }, false)).toBe("sem_cpf");
  });
});

describe("tentativas da confirmação do CPF", () => {
  const ha = (ms: number) => new Date(AGORA.getTime() - ms);
  it("5 erros dentro da janela bloqueiam", () => {
    expect(tentativasEsgotadas(5, ha(60_000), AGORA)).toBe(true);
    expect(tentativasEsgotadas(4, ha(60_000), AGORA)).toBe(false);
  });
  it("passada a janela, libera", () => {
    expect(tentativasEsgotadas(5, ha(JANELA_DO_CANDIDATO_MS), AGORA)).toBe(
      false,
    );
  });
  it("um erro fora da janela recomeça a contagem", () => {
    expect(proximoErro(4, ha(60_000), AGORA)).toEqual({
      tentativas: 5,
      tentativaEm: AGORA,
    });
    expect(proximoErro(5, ha(JANELA_DO_CANDIDATO_MS + 1), AGORA)).toEqual({
      tentativas: 1,
      tentativaEm: AGORA,
    });
    expect(proximoErro(0, null, AGORA).tentativas).toBe(1);
  });
});
