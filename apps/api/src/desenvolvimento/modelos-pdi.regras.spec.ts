import {
  ID_MODELO_INTEGRACAO,
  MODELOS_DO_SISTEMA,
  modeloDoSistema,
  ID_MODELO_LIDERANCA,
} from "./modelos-do-sistema";
import {
  categoriasDoPlano,
  conferirModelo,
  contagensDoModelo,
  planoComPrazos,
  planoDoModelo,
} from "./modelos-pdi.regras";
import { conferirPlano } from "./regras-pdi";

const modeloValido = (extra: Record<string, unknown> = {}) => ({
  nome: "Plano de vendas",
  descricao: "Para quem chega ao time comercial.",
  tituloSugerido: "Crescer em vendas",
  foco: "crescer_no_cargo",
  publico: "Time comercial",
  duracaoMeses: 3,
  cadencia: "quinzenal",
  plano: {
    categorias: [
      {
        chave: "resultados",
        pontos: [
          {
            titulo: "Bater a meta",
            prazoRelativoMes: 3,
            entregaveis: [
              { titulo: "Plano de contas", peso: 40 },
              { titulo: "Meta do trimestre", peso: 60 },
            ],
          },
        ],
      },
    ],
  },
  ...extra,
});

describe("T218 — modelos de PDI", () => {
  it("os 2 modelos do sistema são planos válidos, com prazos na duração", () => {
    expect(MODELOS_DO_SISTEMA).toHaveLength(2);
    for (const m of MODELOS_DO_SISTEMA) {
      const r = conferirPlano(planoDoModelo(m.categorias));
      expect(r.ok).toBe(true);
      const prazos = m.categorias.flatMap((c) =>
        c.pontos.map((p) => p.prazoMes),
      );
      expect(Math.max(...prazos)).toBeLessThanOrEqual(m.duracaoMeses);
      expect(m.id).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(modeloDoSistema(ID_MODELO_LIDERANCA)?.nome).toBe("Rumo à liderança");
    // Revisão T222 (item 9): primeiros 90 dias com 4 categorias.
    const integracao = modeloDoSistema(ID_MODELO_INTEGRACAO)!;
    expect(integracao.nome).toBe("Primeiros 90 dias no cargo");
    expect(integracao.duracaoMeses).toBe(3);
    expect(integracao.categorias).toHaveLength(4);
    expect(modeloDoSistema("x")).toBeNull();
  });

  it("modelo da empresa válido vira conteúdo com só as categorias usadas", () => {
    const r = conferirModelo(modeloValido());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.nome).toBe("Plano de vendas");
    expect(r.valor.categorias).toEqual([
      {
        chave: "resultados",
        nome: "Resultados",
        pontos: [
          {
            titulo: "Bater a meta",
            descricao: null,
            prazoMes: 3,
            entregaveis: [
              { titulo: "Plano de contas", peso: 40 },
              { titulo: "Meta do trimestre", peso: 60 },
            ],
          },
        ],
      },
    ]);
    expect(contagensDoModelo(r.valor.categorias)).toEqual({
      pontos: 1,
      entregaveis: 2,
      categorias: 1,
      chavesDasCategorias: [r.valor.categorias[0]!.chave ?? "propria"],
    });
  });

  it("recusa nome, duração, cadência, foco e prazo fora da duração", () => {
    const r = conferirModelo(
      modeloValido({
        nome: "",
        duracaoMeses: 2,
        cadencia: "semanal",
        foco: "x",
      }),
    );
    expect(r.ok ? [] : r.erros).toEqual([
      { campo: "nome", motivo: "obrigatorio" },
      { campo: "foco", motivo: "invalido" },
      { campo: "cadencia", motivo: "obrigatorio" },
      {
        campo: "plano.categorias[5].pontos[0].prazoRelativoMes",
        motivo: "fora_do_periodo",
      },
    ]);
    expect(conferirModelo(modeloValido({ duracaoMeses: 25 })).ok).toBe(false);
    expect(conferirModelo(modeloValido({ duracaoMeses: 1.5 })).ok).toBe(false);
  });

  it("todo ponto do modelo precisa de prazo relativo; plano inválido propaga", () => {
    const sem = modeloValido();
    (
      sem.plano.categorias[0]!.pontos[0] as Record<string, unknown>
    ).prazoRelativoMes = null;
    expect(conferirModelo(sem)).toEqual({
      ok: false,
      erros: [
        {
          campo: "plano.categorias[5].pontos[0].prazoRelativoMes",
          motivo: "obrigatorio",
        },
      ],
    });
    const pesos = modeloValido();
    pesos.plano.categorias[0]!.pontos[0]!.entregaveis[0]!.peso = 10;
    expect(conferirModelo(pesos)).toEqual({
      ok: false,
      erros: [
        {
          campo: "plano.categorias[0].pontos[0].entregaveis",
          motivo: "soma_diferente_de_100",
        },
      ],
    });
  });

  it("prazos relativos viram datas pelo início (e somem sem início)", () => {
    const r = conferirPlano(planoDoModelo(MODELOS_DO_SISTEMA[0]!.categorias));
    if (!r.ok) throw new Error("plano");
    const com = planoComPrazos(r.valor, "2026-12-01");
    const prazos = com.categorias.flatMap((c) => c.pontos.map((p) => p.prazo));
    expect(prazos).toEqual([
      "2027-02-28",
      "2026-12-31",
      "2026-12-31",
      "2027-01-31",
      "2027-02-28",
    ]);
    const sem = planoComPrazos(r.valor, null);
    expect(sem.categorias.flatMap((c) => c.pontos.map((p) => p.prazo))).toEqual(
      [null, null, null, null, null],
    );
    // Ponto sem relativo mantém o prazo informado.
    const fixo = conferirPlano({
      categorias: [
        {
          chave: "resultados",
          pontos: [
            {
              titulo: "X",
              prazo: "2027-05-05",
              entregaveis: [{ titulo: "A", peso: 100 }],
            },
          ],
        },
      ],
    });
    if (!fixo.ok) throw new Error("fixo");
    expect(
      planoComPrazos(fixo.valor, "2026-12-01").categorias[5]!.pontos[0]!.prazo,
    ).toBe("2027-05-05");
    expect(categoriasDoPlano(fixo.valor)[0]!.pontos[0]!.prazoMes).toBe(1);
  });

  it("contagens: chaves das categorias com pontos, a própria como 'propria' (P2-12)", () => {
    const ponto = {
      titulo: "P",
      descricao: null,
      prazoMes: 1,
      entregaveis: [{ titulo: "E", peso: 100 }],
    };
    expect(
      contagensDoModelo([
        { chave: "lideranca", nome: "Liderança", pontos: [ponto] },
        { chave: null, nome: "Idiomas", pontos: [ponto, ponto] },
        { chave: "resultados", nome: "Resultados", pontos: [] },
      ] as never),
    ).toEqual({
      pontos: 3,
      entregaveis: 3,
      categorias: 2,
      chavesDasCategorias: ["lideranca", "propria"],
    });
  });
});
