/**
 * T234 — regras das Pendências (R-15): abas com contagem, busca e
 * departamento, grupos por tipo (tarefas no fim; os 2 primeiros com vencidos
 * já abertos), o texto da situação, as ações por item, as datas de adiar e o
 * plano de cada ação (marcar prazos, concluir ou mudar a data de tarefas) e
 * do Desfazer.
 */
import { describe, expect, it } from "vitest";
import type { PendenciaApi } from "../../api/calendarioClient";
import { prazo } from "./calendarioDeTeste";
import {
  acoesDoItem,
  contarAbas,
  dataDeAdiar,
  filtrarPendencias,
  gruposDasPendencias,
  gruposAbertosDeInicio,
  planoDaAcao,
  planoDoDesfazer,
  textoDaAcao,
  textoDaSituacao,
} from "./regrasDasPendencias";

const HOJE = "2026-12-07";

function pendencia(p: Partial<PendenciaApi> = {}): PendenciaApi {
  const base = prazo(p);
  return {
    ...base,
    vencida: (p.situacao ?? base.situacao) === "vencida",
    tarefa: null,
    ...p,
  };
}

function tarefa(
  id: string,
  data: string,
  extra: Partial<NonNullable<PendenciaApi["tarefa"]>> = {},
  situacao: PendenciaApi["situacao"] = "aberta",
): PendenciaApi {
  return pendencia({
    chave: `${id}|${data}`,
    tipo: "tarefa",
    colaboradorId: null,
    nome: null,
    departamento: null,
    data,
    titulo: `Tarefa ${id}`,
    situacao,
    tarefa: {
      id,
      chave: `${id}|${data}`,
      titulo: `Tarefa ${id}`,
      data,
      dataOcorrencia: null,
      recorrente: false,
      concluida: situacao === "resolvida",
      ...extra,
    },
  });
}

const VENCIDA = pendencia({
  chave: "ferias_vencidas|c1|2026-11-30",
  tipo: "ferias_vencidas",
  data: "2026-11-30",
  titulo: "Férias vencidas",
  situacao: "vencida",
});
const EXPERIENCIA = pendencia({
  chave: "experiencia_fim|c2|2026-12-10",
  tipo: "experiencia_fim",
  colaboradorId: "c2",
  nome: "Bruno Exemplo",
  departamento: "Comercial",
  data: "2026-12-10",
  titulo: "Fim da experiência",
});
const ADIADA = pendencia({
  chave: "exame_periodico|c1|2026-12-01",
  tipo: "exame_periodico",
  data: "2026-12-01",
  titulo: "Exame periódico",
  situacao: "adiada",
  adiadoPara: "2026-12-14",
});
const RESOLVIDA = pendencia({
  chave: "reajuste_12m|c1|2026-12-03",
  tipo: "reajuste_12m",
  data: "2026-12-03",
  titulo: "Reajuste salarial",
  situacao: "resolvida",
});
const ITENS = [
  tarefa("t1", "2026-12-05", {}, "vencida"),
  RESOLVIDA,
  EXPERIENCIA,
  ADIADA,
  VENCIDA,
];

describe("T234 — abas, busca e grupos (R-15)", () => {
  it("contagem das abas: abertas (não resolvidas), vencidas e resolvidas", () => {
    expect(contarAbas(ITENS)).toEqual({
      abertas: 4,
      vencidas: 2,
      resolvidas: 1,
    });
  });

  it("filtra pela aba, pela busca sem acento e pelo departamento", () => {
    expect(
      filtrarPendencias(ITENS, {
        aba: "vencidas",
        busca: "",
        departamento: null,
      }),
    ).toHaveLength(2);
    expect(
      filtrarPendencias(ITENS, {
        aba: "abertas",
        busca: "experiencia",
        departamento: null,
      }).map((i) => i.chave),
    ).toEqual([EXPERIENCIA.chave]);
    expect(
      filtrarPendencias(ITENS, {
        aba: "abertas",
        busca: "bruno",
        departamento: null,
      }),
    ).toHaveLength(1);
    expect(
      filtrarPendencias(ITENS, {
        aba: "abertas",
        busca: "",
        departamento: "Operações",
      }).map((i) => i.tipo),
    ).toEqual(["exame_periodico", "ferias_vencidas"]);
  });

  it("um grupo por tipo, na ordem fixa, com as tarefas no fim e a data mais antiga primeiro", () => {
    const outra = pendencia({
      ...VENCIDA,
      chave: "ferias_vencidas|c3|2026-10-01",
      colaboradorId: "c3",
      data: "2026-10-01",
    });
    const grupos = gruposDasPendencias([...ITENS, outra]);
    expect(
      grupos.map((g) => [g.tipo, g.rotulo, g.itens.length, g.vencidos]),
    ).toEqual([
      ["ferias_vencidas", "Férias vencidas", 2, 2],
      ["experiencia_fim", "Fim da experiência", 1, 0],
      ["exame_periodico", "Exame periódico", 1, 0],
      ["reajuste_12m", "Reajuste salarial", 1, 0],
      ["tarefa", "Minhas tarefas", 1, 1],
    ]);
    expect(grupos[0]!.itens[0]!.data).toBe("2026-10-01");
  });

  it("os 2 primeiros grupos com vencidos começam abertos", () => {
    const grupos = gruposDasPendencias([
      ...ITENS,
      pendencia({ ...EXPERIENCIA, chave: "x", situacao: "vencida" }),
    ]);
    expect([...gruposAbertosDeInicio(grupos)]).toEqual([
      "ferias_vencidas",
      "experiencia_fim",
    ]);
  });

  it("tipo desconhecido vai para 'Outros prazos', antes das tarefas", () => {
    const grupos = gruposDasPendencias([
      tarefa("t1", "2026-12-08"),
      pendencia({ tipo: "novo_tipo", chave: "n" }),
    ]);
    expect(grupos.map((g) => g.rotulo)).toEqual([
      "Outros prazos",
      "Minhas tarefas",
    ]);
  });
});

describe("T234 — situação e ações por item (R-15)", () => {
  it("o texto da situação", () => {
    expect(textoDaSituacao(VENCIDA, HOJE)).toBe(
      "Venceu em 30/11/2026 · há 7 dias",
    );
    expect(
      textoDaSituacao(
        pendencia({ data: "2026-12-06", situacao: "vencida" }),
        HOJE,
      ),
    ).toBe("Venceu em 06/12/2026 · há 1 dia");
    expect(textoDaSituacao(pendencia({ data: HOJE }), HOJE)).toBe(
      "Hoje · vence hoje",
    );
    expect(textoDaSituacao(EXPERIENCIA, HOJE)).toBe(
      "Até 10/12/2026 · em 3 dias",
    );
    expect(textoDaSituacao(pendencia({ data: "2026-12-08" }), HOJE)).toBe(
      "Até 08/12/2026 · em 1 dia",
    );
    expect(textoDaSituacao(ADIADA, HOJE)).toBe("Adiada para 14/12/2026");
    expect(textoDaSituacao(RESOLVIDA, HOJE)).toBe("Resolvida");
  });

  it("ações: resolver, adiar, reabrir, Registrar férias e Abrir ficha", () => {
    expect(acoesDoItem(VENCIDA)).toEqual({
      resolver: true,
      adiar: true,
      reabrir: false,
      registrarFerias: true,
      abrirFicha: true,
    });
    expect(acoesDoItem(EXPERIENCIA)).toMatchObject({
      registrarFerias: false,
      abrirFicha: true,
    });
    expect(
      acoesDoItem(pendencia({ tipo: "ferias_limite" })).registrarFerias,
    ).toBe(true);
    expect(acoesDoItem(ADIADA)).toMatchObject({
      resolver: true,
      reabrir: true,
    });
    expect(acoesDoItem(RESOLVIDA)).toEqual({
      resolver: false,
      adiar: false,
      reabrir: true,
      registrarFerias: false,
      abrirFicha: true,
    });
    // 13º não tem pessoa.
    expect(
      acoesDoItem(pendencia({ tipo: "decimo_terceiro", colaboradorId: null }))
        .abrirFicha,
    ).toBe(false);
  });

  it("tarefa que se repete não se adia", () => {
    expect(acoesDoItem(tarefa("t1", "2026-12-08")).adiar).toBe(true);
    expect(
      acoesDoItem(tarefa("t2", "2026-12-08", { recorrente: true })).adiar,
    ).toBe(false);
    expect(acoesDoItem(tarefa("t1", "2026-12-08")).abrirFicha).toBe(false);
  });

  it("datas de adiar a partir de hoje: 1 dia, 1 semana, 1 mês (dia que não existe vira o último)", () => {
    expect(dataDeAdiar(HOJE, "dia")).toBe("2026-12-08");
    expect(dataDeAdiar(HOJE, "semana")).toBe("2026-12-14");
    expect(dataDeAdiar(HOJE, "mes")).toBe("2027-01-07");
    expect(dataDeAdiar("2027-01-31", "mes")).toBe("2027-02-28");
  });
});

describe("T234 — plano de cada ação e o Desfazer (R-15)", () => {
  it("prazos vão juntos para a marcação; tarefas, para a conclusão", () => {
    const recorrente = tarefa("t2", "2026-12-09", {
      recorrente: true,
      dataOcorrencia: "2026-12-09",
    });
    const plano = planoDaAcao(
      [VENCIDA, EXPERIENCIA, tarefa("t1", "2026-12-05"), recorrente],
      "resolver",
    );
    expect(plano.marcacao).toEqual({
      acao: "resolver",
      itens: [
        { tipo: "ferias_vencidas", colaboradorId: "c1", data: "2026-11-30" },
        { tipo: "experiencia_fim", colaboradorId: "c2", data: "2026-12-10" },
      ],
    });
    expect(plano.tarefas).toEqual([
      { tipo: "editar", id: "t1", corpo: { concluida: true } },
      {
        tipo: "ocorrencia",
        id: "t2",
        data: "2026-12-09",
        corpo: { concluida: true },
      },
    ]);
    expect(plano.quantidade).toBe(4);
  });

  it("adiar: prazos com a data; tarefa simples muda de data; a que se repete fica de fora", () => {
    const plano = planoDaAcao(
      [
        VENCIDA,
        tarefa("t1", "2026-12-05"),
        tarefa("t2", "2026-12-09", { recorrente: true }),
      ],
      "adiar",
      "2026-12-14",
    );
    expect(plano.marcacao).toEqual({
      acao: "adiar",
      adiadoPara: "2026-12-14",
      itens: [
        { tipo: "ferias_vencidas", colaboradorId: "c1", data: "2026-11-30" },
      ],
    });
    expect(plano.tarefas).toEqual([
      { tipo: "editar", id: "t1", corpo: { data: "2026-12-14" } },
    ]);
    expect(plano.quantidade).toBe(2);
  });

  it("só tarefas: sem marcação", () => {
    expect(
      planoDaAcao([tarefa("t1", "2026-12-05")], "reabrir").marcacao,
    ).toBeNull();
  });

  it("Desfazer volta cada item ao estado de antes", () => {
    const desfazer = planoDoDesfazer(
      [
        VENCIDA,
        ADIADA,
        RESOLVIDA,
        tarefa("t1", "2026-12-05"),
        tarefa("t3", "2026-12-04", {}, "resolvida"),
      ],
      "adiar",
      HOJE,
    );
    expect(desfazer.marcacoes).toEqual([
      {
        acao: "reabrir",
        itens: [
          { tipo: "ferias_vencidas", colaboradorId: "c1", data: "2026-11-30" },
        ],
      },
      {
        acao: "adiar",
        adiadoPara: "2026-12-14",
        itens: [
          { tipo: "exame_periodico", colaboradorId: "c1", data: "2026-12-01" },
        ],
      },
      {
        acao: "resolver",
        itens: [
          { tipo: "reajuste_12m", colaboradorId: "c1", data: "2026-12-03" },
        ],
      },
    ]);
    // Adiar tarefa: volta a data; a resolvida não foi adiada.
    expect(desfazer.tarefas).toEqual([
      { tipo: "editar", id: "t1", corpo: { data: "2026-12-05" } },
    ]);
  });

  it("Desfazer de resolver reabre as tarefas concluídas agora", () => {
    const desfazer = planoDoDesfazer(
      [tarefa("t1", "2026-12-05")],
      "resolver",
      HOJE,
    );
    expect(desfazer.tarefas).toEqual([
      { tipo: "editar", id: "t1", corpo: { concluida: false } },
    ]);
  });

  it("o texto do aviso por ação e quantidade", () => {
    expect(textoDaAcao("resolver", 1)).toBe("Pendência resolvida.");
    expect(textoDaAcao("resolver", 3)).toBe("3 pendências resolvidas.");
    expect(textoDaAcao("adiar", 1, "2026-12-14")).toBe(
      "Pendência adiada para 14/12/2026.",
    );
    expect(textoDaAcao("adiar", 2, "2026-12-14")).toBe(
      "2 pendências adiadas para 14/12/2026.",
    );
    expect(textoDaAcao("reabrir", 1)).toBe("Pendência reaberta.");
  });
});
