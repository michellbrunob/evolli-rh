/**
 * T229 — regras puras do Recrutamento no navegador: conferência das etapas
 * da Nova vaga, busca sem acento na lista, texto de divulgação (sem dado
 * interno) e as mensagens das recusas do currículo. O servidor confere tudo
 * de novo.
 */
import { describe, expect, it } from "vitest";
import type { ItemDaListaDeVagas } from "../../api/recrutamentoClient";
import {
  candidatos,
  dataDaOrdem,
  diasAteContratar,
  editadoHa,
  errosDaEtapa,
  etapaComPendencia,
  etapaParaContinuar,
  etapaQueBarra,
  FILTROS_VAZIOS,
  filtrarVagas,
  fracaoDoRascunho,
  incluirItem,
  mensagemDoArquivo,
  MODELOS_POR_ESTILO,
  moverItem,
  mudancasDaVaga,
  ORDENS_DA_ABA,
  ordemDaAba,
  ordenarCandidatos,
  progressoDoRascunho,
  quandoFoiEditado,
  quantosFiltros,
  resumoDosErros,
  textoDeDivulgacao,
  usarRascunhoLocal,
  VAGA_VAZIA,
  type VagaParaDivulgar,
} from "./regrasDoRecrutamento";

const VALIDA = {
  ...VAGA_VAZIA,
  titulo: "Analista Sintético",
  area: "ti",
  nivel: "analista_pleno",
  cidade: "Cidade Teste",
  uf: "MG",
  descricao: "Descrição sintética.",
  responsabilidades: ["Fazer algo"],
  requisitosObrigatorios: ["Saber algo"],
  salarioMinimo: 3000,
  salarioMaximo: 4000,
};

describe("T229 — conferência da Nova vaga", () => {
  it("vaga completa não tem pendência para publicar", () => {
    expect(etapaComPendencia(VALIDA)).toBeNull();
  });

  it("etapa 1: título, área, nível, cidade e UF obrigatórios", () => {
    const e = errosDaEtapa(1, VAGA_VAZIA);
    expect(Object.keys(e).sort()).toEqual([
      "area",
      "cidade",
      "nivel",
      "titulo",
      "uf",
    ]);
    expect(etapaComPendencia(VAGA_VAZIA)).toBe(1);
    expect(
      errosDaEtapa(1, { ...VALIDA, cidade: "Não informado" }).cidade,
    ).toBeDefined();
    expect(errosDaEtapa(1, { ...VALIDA, titulo: "x".repeat(201) }).titulo).toBe(
      "Use até 200 caracteres.",
    );
  });

  it("etapa 1: 'Outro' exige a descrição do modelo e do contrato", () => {
    const e = errosDaEtapa(1, {
      ...VALIDA,
      modeloTrabalho: "outro",
      regime: "outro",
    });
    expect(e.modeloTrabalhoOutro).toBeDefined();
    expect(e.regimeOutro).toBeDefined();
  });

  it("etapa 2: listas ignoram itens vazios", () => {
    const e = errosDaEtapa(2, {
      ...VALIDA,
      responsabilidades: ["  "],
      requisitosObrigatorios: [],
    });
    expect(e.responsabilidades).toBeDefined();
    expect(e.requisitosObrigatorios).toBeDefined();
    expect(etapaComPendencia({ ...VALIDA, descricao: null })).toBe(2);
  });

  it("etapa 3: faixa salarial com mínimo de R$ 100 e máximo ≥ mínimo", () => {
    expect(
      errosDaEtapa(3, { ...VALIDA, salarioMinimo: null, salarioMaximo: null })
        .salario,
    ).toBe("Informe ao menos um valor da faixa salarial.");
    expect(
      errosDaEtapa(3, { ...VALIDA, salarioMinimo: 50, salarioMaximo: null })
        .salario,
    ).toBe("O valor mínimo aceito é R$ 100,00.");
    expect(
      errosDaEtapa(3, { ...VALIDA, salarioMinimo: 5000, salarioMaximo: 4000 })
        .salario,
    ).toBe("O valor máximo não pode ser menor que o mínimo.");
    expect(
      errosDaEtapa(3, { ...VALIDA, salarioMinimo: 4000, salarioMaximo: 4000 }),
    ).toEqual({});
  });

  it("T232: o resumo diz quantos campos faltam para seguir, com concordância", () => {
    expect(resumoDosErros({ area: "x" })).toBe(
      "Falta 1 campo para seguir: área.",
    );
    expect(resumoDosErros(errosDaEtapa(1, VAGA_VAZIA))).toBe(
      "Faltam 5 campos para seguir: título da vaga, área, nível, cidade e UF.",
    );
    expect(
      resumoDosErros({ salario: "x", beneficios: "y", competencias: "" }),
    ).toBe("Faltam 2 campos para seguir: faixa salarial e benefícios.");
    expect(resumoDosErros({})).toBe("");
  });
});

describe("T232 — navegação e rascunho da Nova vaga", () => {
  it("o rascunho reabre na primeira etapa incompleta (1 a 4) ou na revisão", () => {
    expect(etapaParaContinuar(VAGA_VAZIA)).toBe(1);
    expect(etapaParaContinuar({ ...VALIDA, descricao: null })).toBe(2);
    expect(
      etapaParaContinuar({
        ...VALIDA,
        salarioMinimo: null,
        salarioMaximo: null,
      }),
    ).toBe(3);
    expect(
      etapaParaContinuar({
        ...VALIDA,
        competencias: [{ nome: "", indicador: "Sem nome" }],
      }),
    ).toBe(4);
    expect(etapaParaContinuar(VALIDA)).toBe(5);
  });

  it("pular etapas adiante para na primeira etapa com pendência", () => {
    expect(etapaQueBarra(1, 4, { ...VALIDA, descricao: null })).toBe(2);
    expect(etapaQueBarra(1, 2, { ...VALIDA, descricao: null })).toBeNull();
    expect(etapaQueBarra(3, 5, VALIDA)).toBeNull();
    expect(etapaQueBarra(2, 1, VAGA_VAZIA)).toBeNull();
    expect(etapaQueBarra(1, 3, VAGA_VAZIA)).toBe(1);
  });

  it("a cópia do navegador só vale se for mais nova que o salvo e diferente dele", () => {
    const local = {
      dados: { ...VALIDA, titulo: "Local" },
      etapa: 2,
      alcancada: 3,
      salvoEm: "2026-12-06T12:00:00.000Z",
    };
    expect(usarRascunhoLocal(local, VALIDA, "2026-12-06T11:00:00.000Z")).toBe(
      true,
    );
    expect(usarRascunhoLocal(local, VALIDA, "2026-12-06T13:00:00.000Z")).toBe(
      false,
    );
    expect(
      usarRascunhoLocal(
        { ...local, dados: VALIDA },
        VALIDA,
        "2026-12-06T11:00:00.000Z",
      ),
    ).toBe(false);
    expect(
      usarRascunhoLocal(
        { dados: local.dados, etapa: 1, alcancada: 1 },
        VALIDA,
        "2026-12-06T11:00:00.000Z",
      ),
    ).toBe(false);
    expect(usarRascunhoLocal(null, VALIDA, "2026-12-06T11:00:00.000Z")).toBe(
      false,
    );
  });

  it("incluir item: sem vazio, sem repetir (sem diferença de maiúsculas) e no limite", () => {
    expect(incluirItem(["Atender"], "  Vender ", 3)).toEqual([
      "Atender",
      "Vender",
    ]);
    expect(incluirItem(["Atender"], "   ", 3)).toEqual(["Atender"]);
    expect(incluirItem(["Atender"], "atender", 3)).toEqual(["Atender"]);
    expect(incluirItem(["a", "b"], "c", 2)).toEqual(["a", "b"]);
  });
});

function vaga(p: Partial<ItemDaListaDeVagas>): ItemDaListaDeVagas {
  return {
    id: "id",
    codigo: null,
    slug: null,
    situacao: "publicada",
    titulo: "Vaga",
    area: null,
    nivel: null,
    modeloTrabalho: "presencial",
    modeloTrabalhoOutro: null,
    regime: "clt",
    regimeOutro: null,
    cidade: null,
    uf: null,
    etapaAlcancada: 5,
    metaDias: null,
    publicadaEm: "2026-11-01T12:00:00.000Z",
    encerradaEm: null,
    primeiraContratacaoEm: null,
    criadoEm: "2026-11-01T12:00:00.000Z",
    atualizadoEm: "2026-11-01T12:00:00.000Z",
    atualizadoPorNome: null,
    candidatos: {
      total: 0,
      novos: 0,
      etapas: {} as ItemDaListaDeVagas["candidatos"]["etapas"],
    },
    ...p,
  };
}

describe("T229 — lista de vagas: busca e ordem", () => {
  const lista = [
    vaga({
      id: "a",
      titulo: "Técnico de Manutenção",
      cidade: "São José",
      publicadaEm: "2026-11-01T12:00:00.000Z",
    }),
    vaga({
      id: "b",
      titulo: "Analista",
      cidade: "Belo Horizonte",
      publicadaEm: "2026-11-03T12:00:00.000Z",
      candidatos: {
        total: 9,
        novos: 0,
        etapas: {} as ItemDaListaDeVagas["candidatos"]["etapas"],
      },
    }),
  ];

  it("busca sem acento e sem caixa, por título e cidade", () => {
    expect(
      filtrarVagas(
        lista,
        { ...FILTROS_VAZIOS, busca: "tecnico" },
        "recentes",
      ).map((v) => v.id),
    ).toEqual(["a"]);
    expect(
      filtrarVagas(
        lista,
        { ...FILTROS_VAZIOS, busca: "SAO JOSE" },
        "recentes",
      ).map((v) => v.id),
    ).toEqual(["a"]);
    expect(
      filtrarVagas(
        lista,
        { ...FILTROS_VAZIOS, busca: "inexistente" },
        "recentes",
      ),
    ).toEqual([]);
  });

  it("ordena por recentes, antigas, título e candidatos", () => {
    const ids = (o: Parameters<typeof filtrarVagas>[2]) =>
      filtrarVagas(lista, FILTROS_VAZIOS, o).map((v) => v.id);
    expect(ids("recentes")).toEqual(["b", "a"]);
    expect(ids("antigas")).toEqual(["a", "b"]);
    expect(ids("titulo")).toEqual(["b", "a"]);
    expect(ids("candidatos")).toEqual(["b", "a"]);
    expect(ids("novos")).toEqual(["b", "a"]);
  });

  it("R-111: padrão por candidatos novos; rascunho pela edição e encerrada pelo encerramento", () => {
    // T232 — "novos" é quem está em Inscritos (para triar); empate: mais
    // candidatos e, depois, o título.
    const l = [
      vaga({
        id: "x",
        titulo: "B",
        candidatos: { total: 9, novos: 9, etapas: { inscritos: 1 } as never },
      }),
      vaga({
        id: "y",
        titulo: "C",
        candidatos: { total: 4, novos: 0, etapas: { inscritos: 4 } as never },
      }),
      vaga({
        id: "z",
        titulo: "A",
        candidatos: { total: 9, novos: 0, etapas: { inscritos: 1 } as never },
      }),
    ];
    expect(filtrarVagas(l, FILTROS_VAZIOS, "novos").map((v) => v.id)).toEqual([
      "y",
      "z",
      "x",
    ]);
    expect(
      filtrarVagas(l, FILTROS_VAZIOS, "candidatos").map((v) => v.id),
    ).toEqual(["z", "x", "y"]);
    expect(
      dataDaOrdem(
        vaga({
          situacao: "encerrada",
          publicadaEm: "2026-01-01T00:00:00.000Z",
          encerradaEm: "2026-03-01T00:00:00.000Z",
        }),
      ),
    ).toBe(new Date("2026-03-01T00:00:00.000Z").getTime());
    expect(
      dataDaOrdem(
        vaga({
          situacao: "rascunho",
          publicadaEm: null,
          atualizadoEm: "2026-02-01T00:00:00.000Z",
        }),
      ),
    ).toBe(new Date("2026-02-01T00:00:00.000Z").getTime());
  });

  it("R-112: filtros com vários valores (lista vazia = todos)", () => {
    const l = [
      vaga({ id: "p", modeloTrabalho: "presencial", area: "ti" }),
      vaga({ id: "r", modeloTrabalho: "remoto", area: "rh" }),
      vaga({ id: "h", modeloTrabalho: "hibrido", area: "ti" }),
    ];
    const f = { ...FILTROS_VAZIOS, modelo: ["presencial", "remoto"] };
    expect(
      filtrarVagas(l, f, "titulo")
        .map((v) => v.id)
        .sort(),
    ).toEqual(["p", "r"]);
    expect(
      filtrarVagas(l, { ...f, area: ["ti"] }, "titulo").map((v) => v.id),
    ).toEqual(["p"]);
    // T232 — o número no "Filtrar" conta os grupos com filtro, não os valores.
    expect(quantosFiltros({ ...f, area: ["ti"] })).toBe(2);
    expect(quantosFiltros({ ...f, busca: "x" })).toBe(1);
  });

  it("T232: as ordens de cada aba; fora da lista vale a primeira", () => {
    expect(ORDENS_DA_ABA.publicada).toEqual([
      "novos",
      "candidatos",
      "recentes",
      "antigas",
      "titulo",
    ]);
    expect(ORDENS_DA_ABA.rascunho).toEqual(["recentes", "titulo"]);
    expect(ORDENS_DA_ABA.encerrada).toEqual([
      "recentes",
      "candidatos",
      "titulo",
    ]);
    expect(ordemDaAba("rascunho", "novos")).toBe("recentes");
    expect(ordemDaAba("rascunho", "titulo")).toBe("titulo");
    expect(ordemDaAba("encerrada", "novos")).toBe("recentes");
    expect(ordemDaAba("encerrada", "candidatos")).toBe("candidatos");
    expect(ordemDaAba("encerrada", "antigas")).toBe("recentes");
    expect(ordemDaAba("publicada", "antigas")).toBe("antigas");
  });

  it("R-105: progresso do rascunho, edição e dias até contratar", () => {
    expect(progressoDoRascunho(3)).toBe("Etapa 3 de 5 · Salário e benefícios");
    expect(progressoDoRascunho(4)).toBe("Etapa 4 de 5 · Perfil ideal");
    expect(progressoDoRascunho(5)).toBe("Pronto para publicar");
    expect(progressoDoRascunho(9)).toBe("Pronto para publicar");
    expect(fracaoDoRascunho(1)).toBe(0);
    expect(fracaoDoRascunho(3)).toBe(0.4);
    expect(fracaoDoRascunho(5)).toBe(1);
    const agora = new Date("2026-11-10T12:00:00.000Z");
    expect(editadoHa("2026-11-07T12:00:00.000Z", "Ana", agora)).toBe(
      "há 3 dias por Ana",
    );
    expect(editadoHa("2026-11-10T08:00:00.000Z", null, agora)).toBe("hoje");
    expect(editadoHa("2026-11-09T11:00:00.000Z", "Ana", agora)).toBe(
      "ontem por Ana",
    );
    expect(quandoFoiEditado("2026-10-12T12:00:00.000Z", agora)).toBe(
      "há 29 dias",
    );
    expect(quandoFoiEditado("2026-10-11T12:00:00.000Z", agora)).toBe(
      "há 1 mês",
    );
    expect(quandoFoiEditado("2026-06-01T12:00:00.000Z", agora)).toBe(
      "há 5 meses",
    );
    expect(quandoFoiEditado("2025-11-01T12:00:00.000Z", agora)).toBe(
      "há 1 ano",
    );
    expect(quandoFoiEditado("2023-11-01T12:00:00.000Z", agora)).toBe(
      "há 3 anos",
    );
    // T232 — da publicação (ou criação) ao encerramento.
    expect(
      diasAteContratar({
        publicadaEm: "2026-11-01T12:00:00.000Z",
        criadoEm: "2026-10-01T12:00:00.000Z",
        encerradaEm: "2026-11-15T12:00:00.000Z",
      }),
    ).toBe(14);
    expect(
      diasAteContratar({
        publicadaEm: null,
        criadoEm: "2026-11-01T12:00:00.000Z",
        encerradaEm: "2026-11-03T12:00:00.000Z",
      }),
    ).toBe(2);
    expect(
      diasAteContratar({
        publicadaEm: "2026-11-01T12:00:00.000Z",
        criadoEm: "2026-11-01T12:00:00.000Z",
        encerradaEm: null,
      }),
    ).toBeNull();
  });
});

describe("R-103 — ordem do funil", () => {
  const c = (nome: string, criadoEm: string) => ({
    nome,
    sobrenome: null,
    criadoEm,
  });
  const l = [
    c("Bruno", "2026-11-02T00:00:00.000Z"),
    c("álvaro", "2026-11-03T00:00:00.000Z"),
    c("Carla", "2026-11-01T00:00:00.000Z"),
  ];
  it("recentes, antigos e nome (sem acento nem caixa)", () => {
    expect(ordenarCandidatos(l, "recentes").map((x) => x.nome)).toEqual([
      "álvaro",
      "Bruno",
      "Carla",
    ]);
    expect(ordenarCandidatos(l, "antigos").map((x) => x.nome)).toEqual([
      "Carla",
      "Bruno",
      "álvaro",
    ]);
    expect(ordenarCandidatos(l, "nome").map((x) => x.nome)).toEqual([
      "álvaro",
      "Bruno",
      "Carla",
    ]);
  });
});

describe("R-116 — o que mudou na vaga", () => {
  it("T232: uma linha por parte da vaga, com a etapa, e o total conta as partes", () => {
    const depois = {
      ...VALIDA,
      titulo: "Outro título",
      cidade: "Outra",
      requisitosObrigatorios: ["Saber algo", "Novo requisito"],
      responsabilidades: [],
    };
    const r = mudancasDaVaga(VALIDA, depois);
    expect(r.total).toBe(3);
    expect(r.itens).toEqual([
      { etapa: 1, secao: "Sobre a vaga", detalhe: "Mudou título, cidade" },
      {
        etapa: 2,
        secao: "Responsabilidades",
        detalhe: "Removido: “Fazer algo”",
      },
      {
        etapa: 2,
        secao: "Requisitos obrigatórios",
        detalhe: "Novo item: “Novo requisito”",
      },
    ]);
    expect(mudancasDaVaga(VALIDA, VALIDA)).toEqual({ total: 0, itens: [] });
  });

  it("T232: área e nível, UF, formação, faixa, exibição, benefícios, perfil e competências", () => {
    const depois = {
      ...VALIDA,
      area: "rh",
      nivel: "gerente",
      uf: "SP",
      descricao: "Outra descrição.",
      requisitosDesejaveis: ["a", "b"],
      formacaoMinima: "Superior",
      salarioMinimo: null,
      mostrarSalario: false,
      beneficios: [{ beneficioId: null, nome: "Day off", detalhe: null }],
      perfilDesejado: "Organizada",
      competencias: [{ nome: "Comunicação", indicador: "Fala claro" }],
    };
    expect(mudancasDaVaga(VALIDA, depois).itens).toEqual([
      {
        etapa: 1,
        secao: "Sobre a vaga",
        detalhe: "Mudou área e nível, cidade",
      },
      { etapa: 2, secao: "Descrição", detalhe: "Texto da descrição reescrito" },
      { etapa: 2, secao: "Requisitos desejáveis", detalhe: "2 novos" },
      { etapa: 2, secao: "Formação mínima", detalhe: "Superior" },
      {
        etapa: 3,
        secao: "Faixa salarial",
        detalhe: "sem valor a R$ 4.000,00",
      },
      {
        etapa: 3,
        secao: "Salário na vaga",
        detalhe: "Fica visível só para o RH",
      },
      { etapa: 3, secao: "Benefícios", detalhe: "Novo item: “Day off”" },
      {
        etapa: 4,
        secao: "Perfil desejado",
        detalhe: "Texto do perfil reescrito",
      },
      { etapa: 4, secao: "Competências", detalhe: "Novo item: “Comunicação”" },
    ]);
    expect(
      mudancasDaVaga(
        { ...VALIDA, formacaoMinima: "Superior", mostrarSalario: false },
        { ...VALIDA, formacaoMinima: null, mostrarSalario: true },
      ).itens.map((m) => m.detalhe),
    ).toEqual(["Removida", "Volta a aparecer para o candidato"]);
    expect(
      mudancasDaVaga(
        { ...VALIDA, requisitosDesejaveis: ["a", "b"] },
        { ...VALIDA, requisitosDesejaveis: ["c"] },
      ).itens[0]!.detalhe,
    ).toBe("1 novo, 2 removidos");
  });

  it("R-118: mover item na lista", () => {
    expect(moverItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moverItem(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
    expect(moverItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    const r = mudancasDaVaga(VALIDA, {
      ...VALIDA,
      responsabilidades: ["Fazer algo"],
      requisitosObrigatorios: ["Saber algo"],
    });
    expect(r.total).toBe(0);
    expect(
      mudancasDaVaga(
        { ...VALIDA, responsabilidades: ["a", "b"] },
        { ...VALIDA, responsabilidades: ["b", "a"] },
      ).itens,
    ).toEqual([
      { etapa: 2, secao: "Responsabilidades", detalhe: "Ordem alterada" },
    ]);
  });

  it("plural por quantidade", () => {
    expect(candidatos(1)).toBe("1 candidato");
    expect(candidatos(3)).toBe("3 candidatos");
  });
});

describe("T229 — texto de divulgação", () => {
  const v: VagaParaDivulgar = {
    titulo: "Analista Sintético",
    empresa: "Empresa Teste",
    modeloTrabalho: "remoto",
    modeloTrabalhoOutro: null,
    cidade: "Cidade Teste",
    uf: "MG",
    regime: "clt",
    regimeOutro: null,
    salarioMinimo: 3000,
    salarioMaximo: null,
    mostrarSalario: false,
    link: "https://exemplo.test/#/vaga/empresa/ab12cd/analista",
  };

  it.each(["curto", "topicos", "completo", "cordial"] as const)(
    "estilo %s leva título, empresa e link; sem salário quando oculto",
    (estilo) => {
      const t = textoDeDivulgacao(v, estilo, "redes");
      expect(t).toContain("Analista Sintético");
      expect(t).toContain("Empresa Teste");
      expect(t).toContain(v.link);
      expect(t).not.toMatch(/R\$/);
    },
  );

  it("WhatsApp usa negrito com asteriscos; salário aparece quando mostrado", () => {
    const t = textoDeDivulgacao(
      { ...v, mostrarSalario: true },
      "curto",
      "whatsapp",
    );
    expect(t).toMatch(/^\*Estamos contratando: Analista Sintético\*/);
    expect(t).toMatch(/A partir de R\$\s?3\.000,00/);
  });

  it("R-121: 'Gerar outro' alterna os modelos do estilo; o link fica no fim", () => {
    for (const estilo of ["curto", "topicos", "completo", "cordial"] as const) {
      const textos = Array.from({ length: MODELOS_POR_ESTILO }, (_, m) =>
        textoDeDivulgacao(v, estilo, "redes", m),
      );
      expect(new Set(textos).size).toBe(MODELOS_POR_ESTILO);
      for (const t of textos) expect(t.trimEnd().endsWith(v.link)).toBe(true);
      expect(textoDeDivulgacao(v, estilo, "redes", MODELOS_POR_ESTILO)).toBe(
        textos[0],
      );
    }
  });
});

describe("T229 — recusas do currículo", () => {
  it.each([
    ["curriculo_vazio", /vazio/],
    ["curriculo_grande_demais", /10 MB/],
    ["curriculo_formato_invalido", /Formato não aceito/],
    ["curriculo_malformado", /corrompido/],
    ["curriculo_com_macro", /macro/],
    ["curriculo_reprovado_antivirus", /antivírus/],
    ["curriculo_armazenamento_indisponivel", /guardar o arquivo/],
    [null, /Não foi possível enviar/],
  ] as const)("%s tem mensagem própria", (codigo, esperado) => {
    expect(mensagemDoArquivo(codigo)).toMatch(esperado);
  });
});
