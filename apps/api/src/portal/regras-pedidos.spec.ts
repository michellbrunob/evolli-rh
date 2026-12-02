import {
  conferirConta,
  conferirDependenteDoPortal,
  conferirFormacao,
  conferirTroca,
  tempoDaPesquisaNoPortal,
  situacaoInicialDoPedido,
  TIPOS_DE_FORMACAO,
} from "./regras-pedidos";

/** T224 (paridade) — pedidos do Portal (dados sintéticos). */

const campos = (r: { recusas: { campo: string; motivo: string }[] }) =>
  r.recusas.map((x) => `${x.campo}:${x.motivo}`).sort();

describe("conta bancária", () => {
  it("vazio: cada obrigatório com a sua recusa", () => {
    expect(campos(conferirConta({}))).toEqual(
      [
        "agencia:obrigatorio",
        "banco:obrigatorio",
        "conta:obrigatorio",
        "tipo:obrigatorio",
      ].sort(),
    );
  });

  it("normaliza e aceita; principal por padrão", () => {
    const r = conferirConta({
      banco: " Banco Sintético ",
      tipo: "corrente",
      agencia: "0001",
      conta: "12345-6",
      pix: "",
    });
    expect(r.valor).toEqual({
      banco: "Banco Sintético",
      tipo: "corrente",
      agencia: "0001",
      conta: "12345-6",
      pix: null,
      principal: true,
    });
  });

  it("agência e conta fora da forma; tipo fora da lista", () => {
    expect(
      campos(
        conferirConta({
          banco: "B",
          tipo: "investimento",
          agencia: "ab",
          conta: "x",
        }),
      ),
    ).toEqual(["agencia:invalido", "conta:invalido", "tipo:invalido"]);
  });
});

describe("formação", () => {
  it("11 tipos", () => {
    expect(TIPOS_DE_FORMACAO).toHaveLength(11);
  });

  it("obrigatórios e datas", () => {
    expect(campos(conferirFormacao({}))).toEqual(
      [
        "curso:obrigatorio",
        "instituicao:obrigatorio",
        "tipo:obrigatorio",
      ].sort(),
    );
    expect(
      campos(
        conferirFormacao({
          tipo: "graduacao",
          instituicao: "Faculdade Sintética",
          curso: "Administração",
          inicio: "2024-02-30",
          cargaHoraria: -1,
        }),
      ),
    ).toEqual(["cargaHoraria:invalido", "inicio:invalido"]);
    expect(
      campos(
        conferirFormacao({
          tipo: "graduacao",
          instituicao: "F",
          curso: "C",
          inicio: "2024-02-01",
          conclusao: "2023-12-01",
        }),
      ),
    ).toEqual(["conclusao:invalido"]);
  });

  it("sem conclusão = cursando", () => {
    const r = conferirFormacao({
      tipo: "mba",
      instituicao: "Escola Sintética",
      curso: "Gestão",
      cargaHoraria: "360",
      inicio: "2025-03-01",
    });
    expect(r.valor).toMatchObject({ cargaHoraria: 360, conclusao: null });
  });
});

describe("dependente", () => {
  it("nome, parentesco e nascimento obrigatórios", () => {
    const r = conferirDependenteDoPortal({});
    expect(r.valor).toBeNull();
    expect(r.recusas.map((x) => x.campo)).toEqual(
      expect.arrayContaining(["nome", "parentesco"]),
    );
    expect(
      conferirDependenteDoPortal({
        nome: "Filha Sintética",
        parentesco: "filho",
      }).recusas,
    ).toEqual([{ campo: "dataNascimento", motivo: "obrigatorio" }]);
  });

  it("aceita com nascimento", () => {
    const r = conferirDependenteDoPortal({
      nome: "Filha Sintética",
      parentesco: "filho",
      dataNascimento: "2015-05-10",
    });
    expect(r.recusas).toEqual([]);
    expect(r.valor).toMatchObject({ nome: "Filha Sintética" });
  });

  it("nascimento no futuro: recusa própria", () => {
    const r = conferirDependenteDoPortal({
      nome: "Filha Sintética",
      parentesco: "filho",
      dataNascimento: "2999-01-01",
    });
    expect(r.valor).toBeNull();
    expect(r.recusas).toEqual([{ campo: "dataNascimento", motivo: "futura" }]);
  });
});

describe("troca na escala", () => {
  const HOJE = "2026-12-01";
  it("dia a partir de amanhã, tipo e mensagem", () => {
    expect(campos(conferirTroca({}, HOJE))).toEqual(
      ["dia:obrigatorio", "mensagem:obrigatorio", "tipo:obrigatorio"].sort(),
    );
    expect(
      campos(conferirTroca({ tipo: "folga", dia: HOJE, mensagem: "x" }, HOJE)),
    ).toEqual(["dia:invalido"]);
    expect(
      conferirTroca(
        { tipo: "turno", dia: "2026-12-05", mensagem: "Consulta médica" },
        HOJE,
      ).valor,
    ).toEqual({
      tipo: "turno",
      dia: "2026-12-05",
      diaDesejado: null,
      mensagem: "Consulta médica",
    });
  });

  it("com gestor direto, a troca aguarda o gestor; os demais pedidos, o RH", () => {
    expect(situacaoInicialDoPedido("troca_escala", "g", "p")).toBe(
      "aguardando_gestor",
    );
    expect(situacaoInicialDoPedido("troca_escala", null, "p")).toBe("pendente");
    expect(situacaoInicialDoPedido("conta_bancaria", "g", "p")).toBe(
      "pendente",
    );
  });
});

it("tempo estimado da pesquisa: o mesmo da página pública (modelo ou regra)", () => {
  const secoes = (n: number) => [
    { perguntas: Array.from({ length: n }, () => ({})) },
  ];
  // Pulso tem minutos fixos (2), mesmo com mais perguntas.
  expect(tempoDaPesquisaNoPortal("pulso", secoes(11))).toEqual({
    perguntas: 11,
    minutos: 2,
  });
  // Fora do mapa: 0,3 min por pergunta, no mínimo 3.
  expect(tempoDaPesquisaNoPortal("personalizada", secoes(5))).toEqual({
    perguntas: 5,
    minutos: 3,
  });
  expect(tempoDaPesquisaNoPortal(null, secoes(30)).minutos).toBe(9);
  expect(tempoDaPesquisaNoPortal("clima", "lixo").perguntas).toBe(0);
});
