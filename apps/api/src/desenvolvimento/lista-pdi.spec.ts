import {
  facetasDaLista,
  faixaDoFim,
  filtrarDaLista,
  textoDoCancelamento,
  type ConsultaDaLista,
  type LinhaDaLista,
} from "./lista-pdi";
import type { ResumoDoPdi } from "./projecao-pdi";
import { MOTIVO_DO_DESLIGAMENTO } from "./desligamento-pdi";

const HOJE = "2026-12-01";

function linha(
  id: string,
  extra: {
    estado?: ResumoDoPdi["estado"];
    arquivado?: boolean;
    pessoa?: string;
    titulo?: string;
    gestor?: { id: string; nome: string } | null;
    foco?: ResumoDoPdi["foco"];
    fim?: string | null;
    modelo?: boolean;
    departamento?: { id: string; nome: string } | null;
    cargo?: { id: string; nome: string } | null;
    alertas?: Partial<ResumoDoPdi["alertas"]>;
  } = {},
): LinhaDaLista {
  return {
    linha: {
      colaboradorId: `c-${id}`,
      modeloOrigemId: extra.modelo ? "m-1" : null,
      categorias: [{ id: "cat-1", chave: "lideranca", nome: "Liderança" }],
      pontos: [{ categoriaId: "cat-1" }],
    },
    resumo: {
      id,
      estado: extra.estado ?? "em_andamento",
      arquivado: extra.arquivado ?? false,
      titulo: extra.titulo ?? `PDI ${id}`,
      colaborador: { id: `c-${id}`, nome: extra.pessoa ?? `Pessoa ${id}` },
      gestorResponsavel:
        extra.gestor === undefined
          ? { id: "g-1", nome: "Gestora Um" }
          : extra.gestor,
      foco: extra.foco ?? "crescer_no_cargo",
      fim: extra.fim === undefined ? "2027-03-01" : extra.fim,
      modeloOrigem: extra.modelo ? { id: "m-1", nome: "Modelo" } : null,
      progresso: 0,
      criadoEm: `2026-11-${id.padStart(2, "0")}T00:00:00.000Z`,
      alertas: {
        pontoVencido: false,
        pontosVencidos: 0,
        semAcompanhamento: false,
        prazoVencido: false,
        semPontos: false,
        ...extra.alertas,
      },
    } as ResumoDoPdi,
    departamento: extra.departamento ?? null,
    cargo:
      extra.cargo === undefined ? { id: "k-1", nome: "Analista" } : extra.cargo,
  };
}

const q = (extra: Partial<ConsultaDaLista> = {}): ConsultaDaLista => ({
  pagina: 1,
  tamanhoPagina: 20,
  ...extra,
});

describe("lista de PDIs — regras (P2-06, P2-07, P2-09)", () => {
  const todos = [
    linha("1", {
      pessoa: "Ana Lima",
      gestor: { id: "g-1", nome: "Bruna Reis" },
    }),
    linha("2", {
      pessoa: "Caio Dias",
      gestor: { id: "g-2", nome: "Davi Souza" },
      foco: "sucessao",
      modelo: true,
      fim: "2026-12-20",
      cargo: { id: "k-2", nome: "Coordenador" },
      departamento: { id: "d-1", nome: "Financeiro" },
      alertas: { pontoVencido: true, pontosVencidos: 1 },
    }),
    linha("3", { estado: "rascunho", gestor: null, cargo: null, fim: null }),
    linha("4", { estado: "concluido", arquivado: true }),
  ];

  it("faixa do fim previsto", () => {
    expect(faixaDoFim("2026-11-30", HOJE)).toBe("passou");
    expect(faixaDoFim("2026-12-31", HOJE)).toBe("ate_30");
    expect(faixaDoFim("2027-01-01", HOJE)).toBe("de_31_a_90");
    expect(faixaDoFim("2027-03-01", HOJE)).toBe("de_31_a_90");
    expect(faixaDoFim("2027-03-02", HOJE)).toBe("mais_de_90");
    expect(faixaDoFim(null, HOJE)).toBeNull();
  });

  it("a busca alcança o nome do gestor", () => {
    const ids = (c: ConsultaDaLista) =>
      filtrarDaLista(todos, c, HOJE).map((t) => t.resumo.id);
    expect(ids(q({ busca: "davi" }))).toEqual(["2"]);
    expect(ids(q({ busca: "ana" }))).toEqual(["1"]);
    expect(ids(q({ busca: "PDI 3" }))).toEqual(["3"]);
  });

  it("filtros por cargo, foco, origem, fim previsto e 'nenhum'", () => {
    const ids = (c: ConsultaDaLista) =>
      filtrarDaLista(todos, c, HOJE).map((t) => t.resumo.id);
    expect(ids(q({ cargoId: ["k-2"] }))).toEqual(["2"]);
    expect(ids(q({ cargoId: ["nenhum"] }))).toEqual(["3"]);
    expect(ids(q({ departamentoId: ["nenhum"] }))).toEqual(["3", "1"]);
    expect(ids(q({ foco: ["sucessao", "novo_no_cargo"] }))).toEqual(["2"]);
    expect(ids(q({ origem: ["do_zero"] }))).toEqual(["3", "1"]);
    expect(ids(q({ fimPrevisto: ["ate_30"] }))).toEqual(["2"]);
    expect(ids(q({ gestorId: ["g-1", "g-2"] }))).toEqual(["2", "1"]);
    // Sem estado, os arquivados ficam fora; pedidos, aparecem.
    expect(ids(q({ estado: ["arquivado"] }))).toEqual(["4"]);
  });

  it("facetas: cada grupo conta sem o próprio filtro", () => {
    const f = facetasDaLista(todos, q({ cargoId: ["k-2"] }), HOJE);
    // O grupo do cargo ignora o próprio filtro: todas as opções aparecem.
    expect(f.cargos).toEqual([
      { id: "k-1", nome: "Analista", total: 1 },
      { id: "k-2", nome: "Coordenador", total: 1 },
      { id: "nenhum", nome: "Sem cargo", total: 1 },
    ]);
    // Os outros grupos já respeitam o filtro de cargo.
    expect(f.gestores).toEqual([{ id: "g-2", nome: "Davi Souza", total: 1 }]);
    expect(f.alertas.ponto_vencido).toBe(1);
    expect(f.origens).toEqual({ modelo: 1, do_zero: 0 });
    expect(f.fimPrevisto.ate_30).toBe(1);
    expect(f.focos.sucessao).toBe(1);
    expect(f.estados).toMatchObject({ em_andamento: 1, rascunho: 0 });
  });

  it("facetas sem filtros: departamento 'Sem departamento' no fim", () => {
    const f = facetasDaLista(todos, q(), HOJE);
    expect(f.departamentos).toEqual([
      { id: "d-1", nome: "Financeiro", total: 1 },
      { id: "nenhum", nome: "Sem departamento", total: 2 },
    ]);
    expect(f.estados).toMatchObject({
      em_andamento: 2,
      rascunho: 1,
      arquivado: 1,
    });
    expect(f.categorias).toEqual([
      { id: "lideranca", nome: "Liderança", total: 3 },
    ]);
  });

  it("revisão T222 (item 4): filtros de unidade e de gestor, com 'nenhum'", () => {
    const comUnidade = [
      { ...linha("10"), unidade: { id: "u-1", nome: "Matriz" } },
      linha("11", { gestor: null }),
    ];
    expect(
      filtrarDaLista(comUnidade, q({ unidadeId: ["u-1"] }), HOJE).map(
        (t) => t.resumo.id,
      ),
    ).toEqual(["10"]);
    expect(
      filtrarDaLista(comUnidade, q({ unidadeId: ["nenhum"] }), HOJE).map(
        (t) => t.resumo.id,
      ),
    ).toEqual(["11"]);
    expect(
      filtrarDaLista(comUnidade, q({ gestorId: ["nenhum"] }), HOJE).map(
        (t) => t.resumo.id,
      ),
    ).toEqual(["11"]);
    const f = facetasDaLista(comUnidade, q(), HOJE);
    expect(f.unidades).toEqual([
      { id: "u-1", nome: "Matriz", total: 1 },
      { id: "nenhum", nome: "Sem unidade", total: 1 },
    ]);
    expect(f.gestores.map((g) => g.id)).toEqual(["g-1", "nenhum"]);
  });

  it("texto do motivo de cancelamento", () => {
    expect(textoDoCancelamento("saiu_da_empresa", null)).toBe(
      "A pessoa saiu da empresa",
    );
    expect(textoDoCancelamento("outro", "Pediu para encerrar")).toBe(
      "Outro motivo — Pediu para encerrar",
    );
    expect(textoDoCancelamento("substituido_por_outro_pdi", "")).toBe(
      "Substituído por outro PDI",
    );
  });

  it("P3-06: o desligamento grava o mesmo rótulo de “saiu da empresa”", () => {
    expect(MOTIVO_DO_DESLIGAMENTO).toBe(
      textoDoCancelamento("saiu_da_empresa", null),
    );
  });
});
