import {
  anotacaoDaPergunta,
  documentoDaCandidatura,
  LIMITES_DO_ROTEIRO,
  perguntaDoRoteiro,
} from "./ficha-do-candidato-regras";
import { RecusaDoRecrutamentoException } from "./recusa-do-recrutamento";

function campos(f: () => unknown): { campo: string; motivo: string }[] {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(RecusaDoRecrutamentoException);
    return [...(e as RecusaDoRecrutamentoException).campos];
  }
  throw new Error("não recusou");
}

describe("perguntaDoRoteiro (T232 — roteiro de entrevista sem IA)", () => {
  const base = {
    bloco: "pontos",
    pergunta: "Como você lida com prazos curtos?",
    verifica: "Organização",
    bomSinal: ["Dá exemplo concreto", "  "],
    alerta: ["Culpa a equipe"],
  };

  it("aceita, apara e descarta sinais vazios", () => {
    expect(perguntaDoRoteiro({ ...base, verifica: "  " })).toEqual({
      bloco: "pontos",
      pergunta: "Como você lida com prazos curtos?",
      verifica: null,
      bomSinal: ["Dá exemplo concreto"],
      alerta: ["Culpa a equipe"],
    });
  });

  it("pergunta com menos de 3 letras é curta; vazia é obrigatória", () => {
    expect(
      campos(() => perguntaDoRoteiro({ ...base, pergunta: "Oi" })),
    ).toEqual([{ campo: "pergunta", motivo: "curto" }]);
    expect(campos(() => perguntaDoRoteiro({ ...base, pergunta: " " }))).toEqual(
      [{ campo: "pergunta", motivo: "obrigatorio" }],
    );
    expect(perguntaDoRoteiro({ ...base, pergunta: "Abc" }).pergunta).toBe(
      "Abc",
    );
  });

  it("pergunta passa de 500 letras: longa", () => {
    const longa = "a".repeat(LIMITES_DO_ROTEIRO.pergunta + 1);
    expect(
      campos(() => perguntaDoRoteiro({ ...base, pergunta: longa })),
    ).toEqual([{ campo: "pergunta", motivo: "longo" }]);
    expect(
      perguntaDoRoteiro({
        ...base,
        pergunta: "a".repeat(LIMITES_DO_ROTEIRO.pergunta),
      }).pergunta,
    ).toHaveLength(500);
  });

  it("bloco fora da lista é recusado", () => {
    expect(
      campos(() => perguntaDoRoteiro({ ...base, bloco: "outro" })),
    ).toEqual([{ campo: "bloco", motivo: "invalido" }]);
    for (const bloco of ["experiencia", "pontos", "fit"]) {
      expect(perguntaDoRoteiro({ ...base, bloco }).bloco).toBe(bloco);
    }
  });

  it("o que verificar: até 80 letras", () => {
    expect(
      campos(() => perguntaDoRoteiro({ ...base, verifica: "v".repeat(81) })),
    ).toEqual([{ campo: "verifica", motivo: "longo" }]);
  });

  it("até 5 sinais de até 120 letras cada", () => {
    expect(
      campos(() =>
        perguntaDoRoteiro({
          ...base,
          bomSinal: ["1", "2", "3", "4", "5", "6"],
        }),
      ),
    ).toEqual([{ campo: "bomSinal", motivo: "muitos" }]);
    expect(
      perguntaDoRoteiro({ ...base, alerta: ["1", "2", "3", "4", "5"] }).alerta,
    ).toHaveLength(5);
    expect(
      campos(() => perguntaDoRoteiro({ ...base, alerta: ["x".repeat(121)] })),
    ).toEqual([{ campo: "alerta", motivo: "longo" }]);
    expect(
      campos(() => perguntaDoRoteiro({ ...base, alerta: "texto" })),
    ).toEqual([{ campo: "alerta", motivo: "invalido" }]);
  });
});

describe("anotacaoDaPergunta", () => {
  it("vazia apaga (nulo); até 4000 letras", () => {
    expect(anotacaoDaPergunta("   ")).toBeNull();
    expect(anotacaoDaPergunta(" Respondeu bem ")).toBe("Respondeu bem");
    expect(anotacaoDaPergunta("a".repeat(4000))).toHaveLength(4000);
    expect(campos(() => anotacaoDaPergunta("a".repeat(4001)))).toEqual([
      { campo: "texto", motivo: "longo" },
    ]);
  });
});

describe("documentoDaCandidatura (Que documento é?)", () => {
  it("tipo da lista leva o nome da lista", () => {
    expect(documentoDaCandidatura("identidade", "ignorado")).toEqual({
      tipo: "identidade",
      rotulo: "Documento de identidade",
    });
  });

  it("outro pede nome de 2 a 80 letras", () => {
    expect(documentoDaCandidatura("outro", " Carta de recomendação ")).toEqual({
      tipo: "outro",
      rotulo: "Carta de recomendação",
    });
    expect(campos(() => documentoDaCandidatura("outro", "A"))).toEqual([
      { campo: "rotulo", motivo: "curto" },
    ]);
    expect(campos(() => documentoDaCandidatura("outro", ""))).toEqual([
      { campo: "rotulo", motivo: "obrigatorio" },
    ]);
    expect(documentoDaCandidatura("outro", "Ab").rotulo).toBe("Ab");
    expect(
      campos(() => documentoDaCandidatura("outro", "x".repeat(81))),
    ).toEqual([{ campo: "rotulo", motivo: "longo" }]);
  });

  it("tipo desconhecido é recusado", () => {
    expect(campos(() => documentoDaCandidatura("curriculo", null))).toEqual([
      { campo: "tipo", motivo: "invalido" },
    ]);
  });
});
