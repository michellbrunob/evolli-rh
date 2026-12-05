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
  errosDaEtapa,
  etapaComPendencia,
  FILTROS_VAZIOS,
  filtrarVagas,
  mensagemDoArquivo,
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

  it.each(["direto", "acolhedor", "objetivo"] as const)(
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
      "direto",
      "whatsapp",
    );
    expect(t).toMatch(/^\*Estamos contratando: Analista Sintético\*/);
    expect(t).toMatch(/A partir de R\$\s?3\.000,00/);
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
