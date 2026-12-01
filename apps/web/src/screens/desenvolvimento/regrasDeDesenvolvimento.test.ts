/**
 * T218 — regras puras da lista e dos modelos de PDI: pesos dos entregáveis,
 * conversas no período, o modelo em edição (ida e volta com a API) e a
 * conferência antes de salvar.
 */
import { describe, expect, it } from "vitest";
import type { AcaoPdi } from "../../api/listaDePdisClient";
import type { ModeloDePdiDetalhe } from "../../api/modelosDePdiClient";
import {
  acoesDaSelecao,
  CATEGORIAS_PADRAO_PDI,
  conferirModelo,
  conferirPonto,
  conversasNoPeriodo,
  corpoDoModelo,
  dividirIgualmente,
  editarPeso,
  modeloEmEdicao,
  modeloVazio,
  pontoVazio,
  rotuloDoPrazoRelativo,
  somaDosPesos,
  textoDoLote,
  type PontoEmEdicao,
} from "./regrasDeDesenvolvimento";

const ent = (peso: number, pesoManual = false) => ({
  chaveLocal: `e${peso}${pesoManual ? "m" : ""}`,
  titulo: "Entrega",
  peso,
  pesoManual,
});

describe("pesos dos entregáveis", () => {
  it("divide igualmente com o resto nas primeiras", () => {
    expect(
      dividirIgualmente([ent(1), ent(1), ent(1)]).map((e) => e.peso),
    ).toEqual([34, 33, 33]);
    expect(dividirIgualmente([ent(9), ent(9)]).map((e) => e.peso)).toEqual([
      50, 50,
    ]);
    expect(dividirIgualmente([ent(3)]).map((e) => e.peso)).toEqual([100]);
    expect(
      dividirIgualmente(Array.from({ length: 6 }, () => ent(1))).map(
        (e) => e.peso,
      ),
    ).toEqual([17, 17, 17, 17, 16, 16]);
  });

  it("dividir igualmente tira a marca de editado à mão", () => {
    const r = dividirIgualmente([ent(70, true), ent(30)]);
    expect(r.every((e) => !e.pesoManual)).toBe(true);
  });

  it("editar um peso: o editado fica, os demais dividem o restante", () => {
    const r = editarPeso([ent(34), ent(33), ent(33)], 0, 50);
    expect(r.map((e) => e.peso)).toEqual([50, 25, 25]);
    expect(r.map((e) => e.pesoManual)).toEqual([true, false, false]);
    expect(somaDosPesos(r)).toBe(100);
  });

  it("editar limita para deixar 1 a cada um dos demais", () => {
    expect(
      editarPeso([ent(34), ent(33), ent(33)], 1, 100).map((e) => e.peso),
    ).toEqual([1, 98, 1]);
    expect(editarPeso([ent(50), ent(50)], 0, 0).map((e) => e.peso)).toEqual([
      1, 99,
    ]);
  });

  it("com um só entregável, o peso é sempre 100", () => {
    expect(editarPeso([ent(100)], 0, 40).map((e) => e.peso)).toEqual([100]);
  });

  it("resto da divisão do restante vai aos primeiros dos demais", () => {
    expect(
      editarPeso([ent(25), ent(25), ent(25), ent(25)], 3, 10).map(
        (e) => e.peso,
      ),
    ).toEqual([30, 30, 30, 10]);
    expect(
      editarPeso([ent(25), ent(25), ent(25), ent(25)], 0, 11).map(
        (e) => e.peso,
      ),
    ).toEqual([11, 30, 30, 29]);
  });
});

describe("conversas no período", () => {
  it.each([
    ["mensal", 6, 6],
    ["bimestral", 6, 3],
    ["quinzenal", 6, 13],
    ["mensal", 3, 3],
    ["bimestral", 1, 1],
    ["quinzenal", 1, 2],
  ] as const)("%s em %i meses: %i", (cadencia, meses, total) => {
    expect(conversasNoPeriodo(cadencia, meses)).toBe(total);
  });
});

describe("prazo relativo", () => {
  it("fala o mês por extenso curto", () => {
    expect(rotuloDoPrazoRelativo(1)).toBe("até o 1º mês");
    expect(rotuloDoPrazoRelativo(12)).toBe("até o 12º mês");
    expect(rotuloDoPrazoRelativo(null)).toBe("sem prazo");
  });
});

const DETALHE: ModeloDePdiDetalhe = {
  id: "m1",
  origem: "empresa",
  nome: "Analista: crescer no cargo",
  descricao: "Para quem quer crescer.",
  foco: "crescer_no_cargo",
  publico: "Analistas",
  duracaoMeses: 6,
  cadencia: "mensal",
  pontos: 2,
  entregaveis: 3,
  categorias: 2,
  usos: 0,
  editavel: true,
  tituloSugerido: "Crescer como analista",
  plano: [
    {
      chave: "resultados",
      nome: "Resultados",
      pontos: [
        {
          titulo: "Metas do trimestre",
          descricao: null,
          prazoMes: 3,
          entregaveis: [
            { titulo: "Bater a meta", peso: 60 },
            { titulo: "Apresentar", peso: 40 },
          ],
        },
      ],
    },
    {
      chave: null,
      nome: "Idiomas",
      pontos: [
        {
          titulo: "Inglês",
          descricao: "Curso",
          prazoMes: 6,
          entregaveis: [{ titulo: "Certificado", peso: 100 }],
        },
      ],
    },
  ],
  usadoEm: [],
};

describe("modelo em edição", () => {
  it("vazio: as 7 categorias padrão, sem pontos, 6 meses mensal", () => {
    const m = modeloVazio();
    expect(m.categorias.map((c) => c.chave)).toEqual(
      CATEGORIAS_PADRAO_PDI.map((c) => c.chave),
    );
    expect(m.categorias.every((c) => c.pontos.length === 0)).toBe(true);
    expect(m.duracaoMeses).toBe(6);
    expect(m.cadencia).toBe("mensal");
    expect(m.foco).toBe("crescer_no_cargo");
  });

  it("do detalhe: padrão na ordem, a própria no fim; pesos não iguais ficam à mão", () => {
    const m = modeloEmEdicao(DETALHE);
    expect(m.categorias).toHaveLength(8);
    expect(m.categorias[5]!.chave).toBe("resultados");
    expect(
      m.categorias[5]!.pontos[0]!.entregaveis.map((e) => e.pesoManual),
    ).toEqual([true, true]);
    expect(m.categorias[7]).toMatchObject({ chave: null, nome: "Idiomas" });
    expect(m.categorias[7]!.pontos[0]!.entregaveis[0]!.pesoManual).toBe(false);
  });

  it("ida e volta: o corpo leva só as categorias com pontos", () => {
    const corpo = corpoDoModelo(modeloEmEdicao(DETALHE));
    expect(corpo).toEqual({
      nome: "Analista: crescer no cargo",
      descricao: "Para quem quer crescer.",
      tituloSugerido: "Crescer como analista",
      foco: "crescer_no_cargo",
      publico: "Analistas",
      duracaoMeses: 6,
      cadencia: "mensal",
      plano: {
        categorias: [
          {
            chave: "resultados",
            pontos: [
              {
                titulo: "Metas do trimestre",
                descricao: null,
                prazoRelativoMes: 3,
                entregaveis: [
                  { titulo: "Bater a meta", peso: 60, pesoManual: true },
                  { titulo: "Apresentar", peso: 40, pesoManual: true },
                ],
              },
            ],
          },
          {
            nome: "Idiomas",
            pontos: [
              {
                titulo: "Inglês",
                descricao: "Curso",
                prazoRelativoMes: 6,
                entregaveis: [
                  { titulo: "Certificado", peso: 100, pesoManual: false },
                ],
              },
            ],
          },
        ],
      },
    });
  });

  it("textos vazios vão como null e são aparados", () => {
    const m = {
      ...modeloVazio(),
      nome: "  Novo  ",
      descricao: "  ",
      publico: "",
    };
    const corpo = corpoDoModelo(m);
    expect(corpo.nome).toBe("Novo");
    expect(corpo.descricao).toBeNull();
    expect(corpo.publico).toBeNull();
    expect(corpo.tituloSugerido).toBeNull();
  });
});

describe("conferir antes de salvar", () => {
  const pontoOk = (): PontoEmEdicao => ({
    ...pontoVazio(),
    titulo: "Ponto",
    prazoMes: 2,
    entregaveis: [{ ...pontoVazio().entregaveis[0]!, titulo: "Entrega" }],
  });

  it("ponto: título, prazo e entregáveis com título", () => {
    expect(conferirPonto(pontoOk(), 6)).toEqual({});
    expect(conferirPonto(pontoVazio(), 6)).toEqual({
      titulo: "Informe o título do ponto.",
      prazo: "Escolha até quando o ponto deve ser feito.",
      entregaveis: "Dê um título a cada entregável.",
    });
  });

  it("ponto: prazo depois do fim do modelo e título longo", () => {
    expect(
      conferirPonto({ ...pontoOk(), prazoMes: 7, titulo: "x".repeat(81) }, 6),
    ).toEqual({
      titulo: "Use até 80 caracteres.",
      prazo: "O prazo passa da duração do modelo (6 meses).",
    });
  });

  it("ponto: soma dos pesos diferente de 100", () => {
    const p = pontoOk();
    const r = conferirPonto(
      { ...p, entregaveis: [{ ...p.entregaveis[0]!, peso: 90 }] },
      6,
    );
    expect(r.entregaveis).toBe("Os pesos precisam somar 100%.");
  });

  it("modelo: nome obrigatório, pelo menos um ponto e prazos dentro da duração", () => {
    expect(conferirModelo(modeloVazio())).toEqual({
      nome: "Informe o nome do modelo.",
      plano: "Adicione pelo menos um ponto.",
    });
    const m = modeloVazio();
    m.nome = "Modelo";
    m.duracaoMeses = 3;
    m.categorias[0]!.pontos.push({ ...pontoOk(), prazoMes: 5 });
    expect(conferirModelo(m)).toEqual({
      plano: "1 ponto tem prazo depois da duração do modelo.",
    });
    m.categorias[0]!.pontos[0]!.prazoMes = 3;
    expect(conferirModelo(m)).toEqual({});
  });
});

describe("seleção em massa da lista", () => {
  const item = (id: string, acoes: AcaoPdi[]) => ({ id, acoes });

  it("separa quem pode ser pausado e quem pode ser arquivado pelas `acoes`", () => {
    const ativo = item("a", ["pausar", "concluir"]);
    const concluido = item("c", ["arquivar"]);
    const rascunho = item("r", ["excluir", "cancelar"]);
    const r = acoesDaSelecao([ativo, concluido, rascunho]);
    expect(r.pausaveis).toEqual([ativo]);
    expect(r.arquivaveis).toEqual([concluido]);
  });

  it("item sem `acoes` (API antiga) não entra em nenhum lote", () => {
    const antigo: { id: string; acoes?: AcaoPdi[] } = { id: "x" };
    expect(acoesDaSelecao([antigo])).toEqual({
      pausaveis: [],
      arquivaveis: [],
      // T221 — sem `estado`, também não recebe lembrete.
      lembraveis: [],
    });
  });

  it("o aviso do lote: tudo certo, parte falhou ou nada foi feito", () => {
    expect(textoDoLote("pausar", 1, 0)).toBe("1 PDI pausado.");
    expect(textoDoLote("arquivar", 3, 0)).toBe("3 PDIs arquivados.");
    expect(textoDoLote("arquivar", 2, 1)).toBe(
      "2 PDIs arquivados. 1 não pôde ser arquivado; atualize a lista e confira.",
    );
    expect(textoDoLote("pausar", 1, 2)).toBe(
      "1 PDI pausado. 2 não puderam ser pausados; atualize a lista e confira.",
    );
    expect(textoDoLote("pausar", 0, 2)).toBe(
      "Nenhum PDI foi pausado. Atualize a lista e tente de novo.",
    );
  });
});
