import {
  caiuNaArmadilha,
  codigoDaPagina,
  codigoDaVaga,
  conferirCadastroPublico,
  conferirCandidaturaPublica,
  conferirVaga,
  destinatariosDoEncerramento,
  detalheDoBeneficio,
  diasAteEncerrar,
  etapaPendenteDoRascunho,
  faltasDaVaga,
  LIMITES,
  motivoPadraoValido,
  nomeDeMotivoValido,
  nomeDoMotivoPadrao,
  projetarVagaPublica,
  resumoDoEncerramento,
  semAcento,
  slugDe,
  slugLivre,
  tempoMedioAteContratar,
  textoLongo,
  textoSemFormatacao,
  transicaoPermitida,
  type VagaParaProjetar,
} from "./regras-recrutamento";

/** CPF sintético (dígitos verificadores válidos, de exemplo). */
const CPF = "11144477735";

const VAGA_COMPLETA = {
  titulo: "Analista de RH Pleno",
  area: "rh",
  nivel: "analista_pleno",
  modeloTrabalho: "hibrido",
  cidade: "Cidade Exemplo",
  uf: "SP",
  regime: "clt",
  descricao: "Primeiro parágrafo.\n\nSegundo parágrafo.",
  responsabilidades: ["Conduzir processos seletivos"],
  requisitosObrigatorios: ["Experiência com recrutamento"],
  salarioMinimo: 4000,
  salarioMaximo: 5000,
  perfilDesejado: "Perfil interno, só para o RH.",
  competencias: [{ nome: "Comunicação", indicador: "Clareza ao explicar" }],
};

describe("conferirVaga e faltasDaVaga (R-04..R-08)", () => {
  it("vaga completa: sem erros nem faltas", () => {
    const { dados, erros } = conferirVaga(VAGA_COMPLETA);
    expect(erros).toEqual([]);
    expect(faltasDaVaga(dados)).toEqual([]);
    expect(dados.descricao).toBe("Primeiro parágrafo.\n\nSegundo parágrafo.");
  });

  it("rascunho só com título: faltas por etapa, sem erro de forma", () => {
    const { dados, erros } = conferirVaga({ titulo: "Só o título" });
    expect(erros).toEqual([]);
    const faltas = faltasDaVaga(dados).map((f) => `${f.etapa}:${f.campo}`);
    expect(faltas).toEqual([
      "1:area",
      "1:nivel",
      "1:cidade",
      "1:uf",
      "2:descricao",
      "2:responsabilidades",
      "2:requisitosObrigatorios",
      "3:salario",
    ]);
  });

  it("'Outro' exige o texto; cidade 'Não informado' não vale", () => {
    const { dados } = conferirVaga({
      ...VAGA_COMPLETA,
      modeloTrabalho: "outro",
      regime: "outro",
      cidade: "Não informado",
    });
    expect(faltasDaVaga(dados).map((f) => f.campo)).toEqual([
      "modeloTrabalhoOutro",
      "cidade",
      "regimeOutro",
    ]);
  });

  it("descrição formatada: as marcas não contam no limite, o texto sim", () => {
    const noLimite = "**" + "a".repeat(LIMITES.descricao) + "**";
    expect(
      conferirVaga({ ...VAGA_COMPLETA, descricao: noLimite }).erros,
    ).toEqual([]);
    expect(
      conferirVaga({ ...VAGA_COMPLETA, descricao: noLimite }).dados.descricao,
    ).toBe(noLimite);
    const passou = "- " + "a".repeat(LIMITES.descricao) + "\n- b";
    expect(
      conferirVaga({ ...VAGA_COMPLETA, descricao: passou }).erros,
    ).toContainEqual({
      campo: "descricao",
      motivo: "longo",
    });
  });

  it("limites: título, descrição, listas e benefícios", () => {
    const { erros } = conferirVaga({
      ...VAGA_COMPLETA,
      titulo: "x".repeat(LIMITES.titulo + 1),
      descricao: "y".repeat(LIMITES.descricao + 1),
      responsabilidades: Array.from({ length: 9 }, (_, i) => `item ${i}`),
      requisitosObrigatorios: Array.from({ length: 7 }, (_, i) => `req ${i}`),
      requisitosDesejaveis: Array.from({ length: 5 }, (_, i) => `des ${i}`),
      beneficios: Array.from({ length: 16 }, (_, i) => ({
        nome: `Benefício ${i}`,
      })),
      competencias: Array.from({ length: 7 }, (_, i) => ({
        nome: `C${i}`,
        indicador: "",
      })),
    });
    expect(erros).toEqual(
      expect.arrayContaining([
        { campo: "titulo", motivo: "longo" },
        { campo: "descricao", motivo: "longo" },
        { campo: "responsabilidades", motivo: "muitos" },
        { campo: "requisitosObrigatorios", motivo: "muitos" },
        { campo: "requisitosDesejaveis", motivo: "muitos" },
        { campo: "beneficios", motivo: "muitos" },
        { campo: "competencias", motivo: "muitos" },
      ]),
    );
  });

  it("salário: mínimo de R$ 100 e máximo não menor que o mínimo", () => {
    expect(
      conferirVaga({ ...VAGA_COMPLETA, salarioMinimo: 99 }).erros,
    ).toContainEqual({
      campo: "salarioMinimo",
      motivo: "abaixo_do_minimo",
    });
    expect(
      conferirVaga({
        ...VAGA_COMPLETA,
        salarioMinimo: 5000,
        salarioMaximo: 4000,
      }).erros,
    ).toContainEqual({ campo: "salarioMaximo", motivo: "maximo_menor" });
    const so = conferirVaga({
      ...VAGA_COMPLETA,
      salarioMinimo: null,
      salarioMaximo: 3000,
    });
    expect(so.erros).toEqual([]);
    expect(faltasDaVaga(so.dados)).toEqual([]);
  });

  it("listas fechadas recusam valor de fora", () => {
    const { erros } = conferirVaga({
      ...VAGA_COMPLETA,
      area: "x",
      uf: "ZZ",
      regime: "y",
    });
    expect(erros.map((e) => e.campo)).toEqual(["area", "uf", "regime"]);
  });

  it("benefício repetido entra uma vez; item avulso até 60", () => {
    const { dados, erros } = conferirVaga({
      ...VAGA_COMPLETA,
      beneficios: [
        { nome: "Vale-refeição" },
        { nome: "vale-refeição" },
        { nome: "z".repeat(61) },
      ],
    });
    expect(dados.beneficios).toHaveLength(1);
    expect(erros).toContainEqual({ campo: "beneficios", motivo: "longo" });
  });
});

describe("transicaoPermitida (D-07)", () => {
  it.each([
    ["rascunho", "publicar", true],
    ["publicada", "publicar", false],
    ["encerrada", "publicar", false],
    ["publicada", "encerrar", true],
    ["rascunho", "encerrar", false],
    ["encerrada", "encerrar", false],
    ["encerrada", "reabrir", true],
    ["publicada", "reabrir", false],
    ["rascunho", "reabrir", false],
  ] as const)("%s + %s → %s", (situacao, acao, esperado) => {
    expect(transicaoPermitida(situacao, acao)).toBe(esperado);
  });
});

describe("projetarVagaPublica (R-08, R-19)", () => {
  const gravada = {
    ...VAGA_COMPLETA,
    codigo: "abc234",
    slug: "analista-de-rh-pleno",
    modeloTrabalhoOutro: null,
    regimeOutro: null,
    requisitosDesejaveis: [],
    formacaoMinima: null,
    mostrarSalario: true,
    beneficios: [
      { beneficioId: null, nome: "Vale-refeição", detalhe: "R$ 30 por dia" },
    ],
    publicadaEm: new Date("2026-12-01T12:00:00Z"),
    metaDias: 30,
    criadoPorId: "conta-interna",
    atualizadoPorNome: "Pessoa do RH",
  } as unknown as VagaParaProjetar;

  it("nunca leva perfil ideal, competências, meta nem quem editou", () => {
    const p = projetarVagaPublica(gravada);
    const texto = JSON.stringify(p);
    expect(texto).not.toContain("Perfil interno");
    expect(texto).not.toContain("Comunicação");
    expect(Object.keys(p)).not.toEqual(
      expect.arrayContaining(["perfilDesejado"]),
    );
    for (const proibido of [
      "perfilDesejado",
      "competencias",
      "metaDias",
      "criadoPorId",
      "atualizadoPorNome",
      "empresaId",
      "id",
    ]) {
      expect(p).not.toHaveProperty(proibido);
    }
  });

  it("benefícios só com o nome; faixa escondida vira null", () => {
    expect(projetarVagaPublica(gravada).beneficios).toEqual(["Vale-refeição"]);
    expect(
      projetarVagaPublica({ ...gravada, mostrarSalario: false }).salario,
    ).toBeNull();
    expect(projetarVagaPublica(gravada).salario).toEqual({
      minimo: 4000,
      maximo: 5000,
    });
  });
});

describe("destinatariosDoEncerramento (D-16)", () => {
  it("só inscritos, triagem e entrevista; sem contratado; sem repetir e-mail", () => {
    const r = destinatariosDoEncerramento([
      {
        id: "1",
        etapa: "inscritos",
        email: "a@example.test",
        colaboradorId: null,
      },
      {
        id: "2",
        etapa: "triagem",
        email: "A@example.test",
        colaboradorId: null,
      },
      {
        id: "3",
        etapa: "entrevista",
        email: "b@example.test",
        colaboradorId: null,
      },
      {
        id: "4",
        etapa: "aprovados",
        email: "c@example.test",
        colaboradorId: null,
      },
      {
        id: "5",
        etapa: "reprovados",
        email: "d@example.test",
        colaboradorId: null,
      },
      {
        id: "6",
        etapa: "entrevista",
        email: "e@example.test",
        colaboradorId: "col",
      },
      { id: "7", etapa: "inscritos", email: "invalido", colaboradorId: null },
    ]);
    expect(r.map((c) => c.id)).toEqual(["1", "3"]);
  });
});

describe("envios públicos (R-20, R-23)", () => {
  const PESSOA = {
    nome: "Pessoa",
    sobrenome: "Exemplo",
    email: "pessoa@example.test",
    telefone: "(11) 91234-5678",
    cpf: CPF,
    cep: "01001-000",
    experiencia: "ate_2_anos",
    consentimento: true,
  };

  it("candidatura válida normaliza telefone, CPF e CEP", () => {
    const { dados, erros } = conferirCandidaturaPublica(PESSOA);
    expect(erros).toEqual([]);
    expect(dados.telefone).toBe("11912345678");
    expect(dados.cep).toBe("01001000");
  });

  it("consentimento é obrigatório (só `true`)", () => {
    for (const consentimento of [undefined, false, "true", 1]) {
      expect(
        conferirCandidaturaPublica({ ...PESSOA, consentimento }).erros,
      ).toContainEqual({
        campo: "consentimento",
        motivo: "obrigatorio",
      });
    }
  });

  it("CPF inválido, e-mail inválido, telefone sem DDD e mensagem longa", () => {
    const { erros } = conferirCandidaturaPublica({
      ...PESSOA,
      cpf: "11111111111",
      email: "sem-arroba",
      telefone: "91234567",
      mensagem: "m".repeat(LIMITES.mensagem + 1),
    });
    expect(erros.map((e) => e.campo)).toEqual([
      "email",
      "telefone",
      "cpf",
      "mensagem",
    ]);
  });

  it("cadastro no banco exige cargo procurado e experiência", () => {
    const { erros } = conferirCadastroPublico({
      ...PESSOA,
      experiencia: undefined,
    });
    expect(erros.map((e) => e.campo)).toEqual(["cargoDesejado", "experiencia"]);
  });

  it("campo-armadilha: preenchido é robô; vazio ou ausente, não", () => {
    expect(caiuNaArmadilha({ ...PESSOA, site: "http://x" })).toBe(true);
    expect(caiuNaArmadilha({ ...PESSOA, site: 0 })).toBe(true);
    expect(caiuNaArmadilha({ ...PESSOA, site: "  " })).toBe(false);
    expect(caiuNaArmadilha(PESSOA)).toBe(false);
  });
});

describe("endereços e códigos (D-10)", () => {
  it("slug sem acento, com -2, -3 quando repete", () => {
    expect(slugDe("Analista de RH — Pleno!")).toBe("analista-de-rh-pleno");
    expect(slugDe("!!!")).toBe("vaga");
    expect(slugLivre("vaga", new Set(["vaga", "vaga-2"]))).toBe("vaga-3");
  });

  it("código da vaga: 6 caracteres sem os ambíguos", () => {
    for (let i = 0; i < 200; i += 1)
      expect(codigoDaVaga()).toMatch(/^[a-hjkmnp-z2-9]{6}$/);
  });

  it("código da página: o próximo número com 3 dígitos", () => {
    expect(codigoDaPagina(0)).toBe("001");
    expect(codigoDaPagina(41)).toBe("042");
  });
});

describe("motivos e textos (D-20)", () => {
  it("motivo padrão: lista fechada", () => {
    expect(motivoPadraoValido("outro_candidato_selecionado")).toBe(true);
    expect(motivoPadraoValido("inventado")).toBe(false);
    expect(nomeDoMotivoPadrao("vaga_cancelada")).toBe("Vaga cancelada");
  });

  it("motivo próprio: 2 a 80 caracteres, com letras", () => {
    expect(nomeDeMotivoValido(" Perfil  técnico ")).toBe("Perfil técnico");
    expect(nomeDeMotivoValido("1")).toBeNull();
    expect(nomeDeMotivoValido("a".repeat(81))).toBeNull();
  });

  it("texto longo guarda parágrafos e tira caracteres de controle", () => {
    expect(textoLongo("a\r\n\r\n\r\n\r\nb\u0007")).toBe("a\n\nb");
    expect(textoSemFormatacao("- **ab**\n1. *c* \\* __d__")).toBe("ab\nc * d");
    expect(semAcento("Técnico")).toBe("tecnico");
  });
});

describe("resumoDoEncerramento (R-122)", () => {
  it("divide por etapa, nomeia quem está sem e-mail e conta quem não recebe", () => {
    const c = (
      id: string,
      etapa:
        "inscritos" | "triagem" | "entrevista" | "aprovados" | "reprovados",
      email: string,
      extra: { colaboradorId?: string; nome?: string } = {},
    ) => ({
      id,
      etapa,
      email,
      nome: extra.nome ?? "Pessoa",
      sobrenome: "Teste",
      colaboradorId: extra.colaboradorId ?? null,
    });
    const r = resumoDoEncerramento([
      c("1", "inscritos", "a@example.test"),
      c("2", "inscritos", "sem-arroba", { nome: "Ana" }),
      c("3", "triagem", "a@example.test"),
      c("4", "entrevista", "b@example.test"),
      c("5", "aprovados", "c@example.test"),
      c("6", "reprovados", "d@example.test"),
      c("7", "entrevista", "e@example.test", { colaboradorId: "x" }),
    ]);
    expect(r.avisados).toBe(2);
    expect(r.porEtapa).toEqual([
      { etapa: "inscritos", recebem: 1, total: 2 },
      { etapa: "triagem", recebem: 0, total: 1 },
      { etapa: "entrevista", recebem: 1, total: 1 },
    ]);
    expect(r.semEmail).toEqual(["Ana Teste"]);
    expect(r.emailRepetido).toBe(1);
    expect(r.contratados).toBe(1);
    expect(r.aprovados).toBe(1);
    expect(r.reprovados).toBe(1);
  });
});

describe("detalheDoBeneficio (R-119)", () => {
  it("valor por dia útil, por mês, faixa etária e coparticipação", () => {
    expect(detalheDoBeneficio("dia_util", { valorDia: 30 })).toBe(
      "R$ 30,00 por dia útil",
    );
    expect(detalheDoBeneficio("fixo", { valorMensal: 1500.5 })).toBe(
      "R$ 1.500,50 por mês",
    );
    expect(detalheDoBeneficio("faixa_etaria", { coparticipacao: true })).toBe(
      "Valor por faixa etária · coparticipação",
    );
    expect(detalheDoBeneficio("individual", {})).toBeNull();
    expect(detalheDoBeneficio("fixo", null)).toBeNull();
  });
});

describe("T232 — lista de vagas: falta preencher e tempo até contratar", () => {
  it("o rascunho mostra a primeira etapa com falta; 4 sem perfil; 5 pronto", () => {
    expect(
      etapaPendenteDoRascunho(conferirVaga({ titulo: "Só o título" }).dados),
    ).toBe(1);
    expect(
      etapaPendenteDoRascunho(
        conferirVaga({ ...VAGA_COMPLETA, descricao: "" }).dados,
      ),
    ).toBe(2);
    expect(
      etapaPendenteDoRascunho(
        conferirVaga({
          ...VAGA_COMPLETA,
          salarioMinimo: null,
          salarioMaximo: null,
        }).dados,
      ),
    ).toBe(3);
    expect(
      etapaPendenteDoRascunho(
        conferirVaga({
          ...VAGA_COMPLETA,
          perfilDesejado: "",
          competencias: [],
        }).dados,
      ),
    ).toBe(4);
    expect(
      etapaPendenteDoRascunho(
        conferirVaga({ ...VAGA_COMPLETA, perfilDesejado: "" }).dados,
      ),
    ).toBe(5);
    expect(etapaPendenteDoRascunho(conferirVaga(VAGA_COMPLETA).dados)).toBe(5);
  });

  it("média só das encerradas no ano com contratação, da publicação ao encerramento", () => {
    const d = (iso: string) => new Date(iso);
    const base = {
      situacao: "encerrada" as const,
      publicadaEm: d("2026-03-01T12:00:00Z"),
      criadoEm: d("2026-02-01T12:00:00Z"),
      encerradaEm: d("2026-03-11T12:00:00Z"),
      contratou: true,
    };
    expect(diasAteEncerrar(base)).toBe(10);
    expect(diasAteEncerrar({ ...base, publicadaEm: null })).toBe(38);
    expect(diasAteEncerrar({ ...base, encerradaEm: null })).toBeNull();
    expect(
      tempoMedioAteContratar(
        [
          base,
          { ...base, encerradaEm: d("2026-03-21T12:00:00Z") },
          // sem contratação, aberta ou de outro ano: fora da média
          { ...base, contratou: false, encerradaEm: d("2026-12-01T12:00:00Z") },
          { ...base, situacao: "publicada" as const },
          { ...base, encerradaEm: d("2025-12-30T12:00:00Z") },
        ],
        2026,
      ),
    ).toBe(15);
    expect(tempoMedioAteContratar([{ ...base, contratou: false }], 2026)).toBe(
      null,
    );
  });
});
