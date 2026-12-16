import {
  diferencaParaAFolha,
  leituraValida,
  nomeDoArquivoDeHolerite,
  pareceUmPdf,
  recebeHolerite,
} from "./regras-holerites";

const ID = "11111111-1111-4111-8111-111111111111";
const leitura = {
  via: "cpf",
  motivoSemDono: null,
  avisos: ["outra_filial", "outra_filial"],
  competencia: "2026-12",
  tipoLido: "mensal",
  proventos: 300000,
  descontos: 50000,
  liquido: 250000,
  cpfMascarado: "***.456.789-**",
  sugestoes: [ID],
};

describe("T258 — regras dos holerites", () => {
  it("aceita a leitura na forma certa, sem repetir aviso", () => {
    expect(leituraValida(leitura)).toEqual({
      ...leitura,
      avisos: ["outra_filial"],
    });
    expect(leituraValida({})).toMatchObject({
      via: null,
      avisos: [],
      sugestoes: [],
      liquido: null,
    });
  });

  it.each([
    ["CPF inteiro", { cpfMascarado: "529.982.247-25" }],
    ["CPF só com números", { cpfMascarado: "52998224725" }],
    ["aviso fora da lista", { avisos: ["texto livre"] }],
    ["motivo fora da lista", { motivoSemDono: "qualquer" }],
    ["via fora da lista", { via: "ia" }],
    ["valor quebrado", { liquido: 10.5 }],
    ["valor como texto", { liquido: "250000" }],
    ["valor absurdo", { proventos: 100_000_000 }],
    ["mês inválido", { competencia: "2026-13" }],
    ["sugestão que não é id", { sugestoes: ["Ana"] }],
    ["sugestões demais", { sugestoes: Array(6).fill(ID) }],
  ])("recusa: %s", (_nome, troca) => {
    expect(leituraValida({ ...leitura, ...troca })).toBeNull();
  });

  it.each([[null], ["x"], [[]], [1]])("recusa o que não é objeto", (v) => {
    expect(leituraValida(v)).toBeNull();
  });

  it("diferença só no mensal e acima de 5 centavos", () => {
    expect(diferencaParaAFolha("mensal", 250005, 250000)).toBe(false);
    expect(diferencaParaAFolha("mensal", 250006, 250000)).toBe(true);
    expect(diferencaParaAFolha("mensal", 249994, 250000)).toBe(true);
    expect(diferencaParaAFolha("mensal", null, 250000)).toBe(false);
    expect(diferencaParaAFolha("mensal", 250000, null)).toBe(false);
    expect(diferencaParaAFolha("ferias", 1, 250000)).toBe(false);
  });

  it("PJ não recebe; o nome do arquivo não leva o da pessoa", () => {
    expect(recebeHolerite("pj")).toBe(false);
    expect(recebeHolerite("estagio")).toBe(true);
    expect(nomeDoArquivoDeHolerite("mensal", "2026-12")).toBe(
      "holerite-2026-12.pdf",
    );
    expect(nomeDoArquivoDeHolerite("decimo_primeira", "2026-11")).toBe(
      "13-primeira-parcela-2026-11.pdf",
    );
  });

  it("reconhece o PDF pelo começo do arquivo", () => {
    expect(pareceUmPdf(Buffer.from("%PDF-1.7\n"))).toBe(true);
    expect(pareceUmPdf(Buffer.from("\n\n%PDF-1.4"))).toBe(true);
    expect(pareceUmPdf(Buffer.from("<html>"))).toBe(false);
    expect(pareceUmPdf(Buffer.alloc(0))).toBe(false);
  });
});
