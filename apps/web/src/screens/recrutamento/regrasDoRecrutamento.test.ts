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
  FILTROS_VAZIOS,
  filtrarVagas,
  mensagemDoArquivo,
  MODELOS_POR_ESTILO,
  moverItem,
  mudancasDaVaga,
  ordenarCandidatos,
  progressoDoRascunho,
  quantosFiltros,
  resumoDosErros,
  textoDeDivulgacao,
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

  it("o resumo nomeia os campos com concordância", () => {
    expect(resumoDosErros({ area: "x" })).toBe("Confira o campo: Área.");
    expect(resumoDosErros({ area: "x", nivel: "y", uf: "z" })).toBe(
      "Confira os campos: Área, Nível e UF.",
    );
    expect(resumoDosErros({})).toBe("");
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
    const l = [
      vaga({
        id: "x",
        candidatos: { total: 9, novos: 1, etapas: {} as never },
      }),
      vaga({
        id: "y",
        candidatos: { total: 1, novos: 4, etapas: {} as never },
      }),
    ];
    expect(filtrarVagas(l, FILTROS_VAZIOS, "novos").map((v) => v.id)).toEqual([
      "y",
      "x",
    ]);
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
    expect(quantosFiltros({ ...f, area: ["ti"] })).toBe(3);
  });

  it("R-105: progresso do rascunho, edição e dias até contratar", () => {
    expect(progressoDoRascunho(3)).toBe("Etapa 3 de 5 · Salário e benefícios");
    expect(progressoDoRascunho(9)).toBe("Etapa 5 de 5 · Revisão");
    const agora = new Date("2026-11-10T12:00:00.000Z");
    expect(editadoHa("2026-11-07T12:00:00.000Z", "Ana", agora)).toBe(
      "há 3 dias por Ana",
    );
    expect(editadoHa("2026-11-10T08:00:00.000Z", null, agora)).toBe("hoje");
    expect(editadoHa("2026-11-09T11:00:00.000Z", "Ana", agora)).toBe(
      "há 1 dia por Ana",
    );
    expect(
      diasAteContratar({
        publicadaEm: "2026-11-01T12:00:00.000Z",
        primeiraContratacaoEm: "2026-11-15T12:00:00.000Z",
      }),
    ).toBe(14);
    expect(
      diasAteContratar({ publicadaEm: null, primeiraContratacaoEm: null }),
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
  it("lista por seção, com itens novos e removidos, e conta os campos", () => {
    const depois = {
      ...VALIDA,
      titulo: "Outro título",
      cidade: "Outra",
      requisitosObrigatorios: ["Saber algo", "Novo requisito"],
      responsabilidades: [],
    };
    const r = mudancasDaVaga(VALIDA, depois);
    expect(r.total).toBe(4);
    expect(r.itens).toEqual([
      { secao: "Sobre a vaga", detalhe: "Mudou título e cidade" },
      { secao: "Responsabilidades", detalhe: "Item removido: “Fazer algo”" },
      {
        secao: "Requisitos obrigatórios",
        detalhe: "Novo item: “Novo requisito”",
      },
    ]);
    expect(mudancasDaVaga(VALIDA, VALIDA)).toEqual({ total: 0, itens: [] });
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
    ).toEqual([{ secao: "Responsabilidades", detalhe: "Mudou a ordem" }]);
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
