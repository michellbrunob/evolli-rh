/**
 * T234 (R-10 a R-14) — as regras do evento na tela: o rascunho (novo,
 * editado, duplicado), o fim que acompanha o início, as validações e limites
 * (com os do Mural), os corpos enviados, o que cada escolha da série pede ao
 * servidor e as travas de "Toda a empresa".
 */
import { describe, expect, it } from "vitest";
import {
  ErroDoCalendario,
  type MuralNoCalendarioApi,
  type PessoaDoSeletorApi,
} from "../../api/calendarioClient";
import { evento } from "./calendarioDeTeste";
import {
  camposDaData,
  comData,
  comDiaInteiro,
  comInicio,
  comTipo,
  corpoDoEvento,
  corpoDoMural,
  ehLink,
  errosDoServidor,
  escolhasDaSerie,
  filtrarPessoas,
  horaMaisUma,
  mensagemDoErro,
  motivoDeSoLeitura,
  muralNoLimite,
  opcaoDoMural,
  pedidoDeConclusao,
  pedidoDeCriacao,
  pedidoDeEdicao,
  pedidoDeExclusao,
  podeMudarEvento,
  presencasDoEvento,
  rascunhoAlterado,
  rascunhoDoEvento,
  rascunhoDuplicado,
  rascunhoNovo,
  textoDaExclusao,
  validarRascunho,
  type RascunhoDoEvento,
} from "./regrasDoEvento";
import { SEM_REPETICAO } from "./repeticaoDoCalendario";

const HOJE = { hoje: "2026-12-07", agora: "13:20" };

const base = (p: Partial<RascunhoDoEvento> = {}): RascunhoDoEvento => ({
  ...rascunhoNovo("reuniao", "2026-12-10", HOJE),
  titulo: "Alinhamento",
  ...p,
});

const MURAL: MuralNoCalendarioApi = {
  ligado: true,
  eventosFuturos: 3,
  proximos: [],
};

const SEMANAL = {
  tipo: "semanal" as const,
  intervalo: 1,
  dias: [1],
  ate: null,
  vezes: 10,
};

describe("T234 — rascunho (R-10)", () => {
  it("novo hoje: começa na próxima hora cheia e termina 1 h depois", () => {
    expect(rascunhoNovo("reuniao", "2026-12-07", HOJE)).toMatchObject({
      tipo: "reuniao",
      titulo: "",
      data: "2026-12-07",
      diaInteiro: false,
      inicio: "14:00",
      fim: "15:00",
      visibilidade: "equipe",
      prioridade: "media",
      recorrencia: SEM_REPETICAO,
      participantes: [],
    });
  });

  it("novo em outro dia: 09:00 às 10:00; tarefa é de dia inteiro", () => {
    expect(rascunhoNovo("evento", "2026-12-10", HOJE)).toMatchObject({
      inicio: "09:00",
      fim: "10:00",
    });
    expect(rascunhoNovo("tarefa", "2026-12-10", HOJE)).toMatchObject({
      diaInteiro: true,
    });
    expect(
      rascunhoNovo("reuniao", "2026-12-07", { ...HOJE, agora: "23:40" }),
    ).toMatchObject({ inicio: "23:00", fim: "23:59" });
  });

  it("o fim acompanha o início com 1 h (até 23:59)", () => {
    expect(horaMaisUma("09:30")).toBe("10:30");
    expect(horaMaisUma("23:10")).toBe("23:59");
    expect(comInicio(base({ fim: "18:00" }), "11:15")).toMatchObject({
      inicio: "11:15",
      fim: "12:15",
    });
  });

  it("desligar o dia inteiro volta com horário", () => {
    const r = comDiaInteiro(
      base({ diaInteiro: true, inicio: "", fim: "" }),
      false,
    );
    expect(r).toMatchObject({
      diaInteiro: false,
      inicio: "09:00",
      fim: "10:00",
    });
  });

  it("virar tarefa: dia inteiro, sem local, só colaboradores, fora do Mural", () => {
    const r = comTipo(
      base({
        local: "Sala 2",
        visibilidade: "empresa",
        participantes: [
          { tipo: "usuario", id: "u2", nome: "Conta Dois" },
          { tipo: "colaborador", id: "c1", nome: "Ana Teste" },
        ],
      }),
      "tarefa",
    );
    expect(r).toMatchObject({
      tipo: "tarefa",
      diaInteiro: true,
      local: "",
      visibilidade: "equipe",
      participantes: [{ tipo: "colaborador", id: "c1", nome: "Ana Teste" }],
    });
  });

  it("trocar a data leva junto a repetição predefinida", () => {
    const r = comData(
      base({ recorrencia: { ...SEMANAL, vezes: null, dias: [4] } }),
      "2026-12-14",
    );
    expect(r.recorrencia.dias).toEqual([1]);
    const personalizada = comData(base({ recorrencia: SEMANAL }), "2026-12-15");
    expect(personalizada.recorrencia).toEqual(SEMANAL);
  });

  it("do evento gravado; duplicar põe '(cópia)' e tira a repetição", () => {
    const e = evento({
      titulo: "Comitê",
      inicio: null,
      fim: null,
      local: "Sala 1",
      recorrencia: SEMANAL,
      participantes: [{ tipo: "colaborador", id: "c1", nome: "Ana Teste" }],
    });
    expect(rascunhoDoEvento(e)).toMatchObject({
      titulo: "Comitê",
      diaInteiro: true,
      local: "Sala 1",
      recorrencia: SEMANAL,
    });
    const copia = rascunhoDuplicado(e);
    expect(copia.titulo).toBe("Comitê (cópia)");
    expect(copia.recorrencia).toEqual(SEM_REPETICAO);
    expect(
      rascunhoDuplicado(evento({ titulo: "x".repeat(200) })).titulo,
    ).toHaveLength(200);
  });

  it("alterado compara o que importa", () => {
    const r = base();
    expect(rascunhoAlterado(r, { ...r })).toBe(false);
    expect(rascunhoAlterado(r, { ...r, titulo: "Outro" })).toBe(true);
  });
});

describe("T234 — validações e limites (R-10, R-14)", () => {
  it("título obrigatório, até 200 (80 no Mural)", () => {
    expect(validarRascunho(base({ titulo: "  " })).titulo).toBe(
      "Dê um título ao evento.",
    );
    expect(validarRascunho(base({ titulo: "x".repeat(200) }))).toEqual({});
    expect(validarRascunho(base({ titulo: "x".repeat(201) })).titulo).toBe(
      "O título pode ter até 200 caracteres.",
    );
    expect(
      validarRascunho(base({ titulo: "x".repeat(81), visibilidade: "empresa" }))
        .titulo,
    ).toBe("No Mural, o título pode ter até 80 caracteres.");
    expect(
      validarRascunho(
        base({ titulo: "x".repeat(80), visibilidade: "empresa" }),
      ),
    ).toEqual({});
  });

  it("data e horário: fim depois do início", () => {
    expect(validarRascunho(base({ data: "" })).data).toBe(
      "Informe uma data válida.",
    );
    expect(validarRascunho(base({ inicio: "" })).inicio).toBe(
      "Informe o horário de início.",
    );
    expect(validarRascunho(base({ inicio: "10:00", fim: "10:00" })).fim).toBe(
      "O fim precisa ser depois do início.",
    );
    expect(validarRascunho(base({ inicio: "10:00", fim: "" }))).toEqual({});
    expect(
      validarRascunho(base({ diaInteiro: true, inicio: "", fim: "" })),
    ).toEqual({});
  });

  it("local até 300 (120 no Mural) e anotação até 2000", () => {
    expect(validarRascunho(base({ local: "x".repeat(301) })).local).toBe(
      "O local pode ter até 300 caracteres.",
    );
    expect(
      validarRascunho(base({ local: "x".repeat(121), visibilidade: "empresa" }))
        .local,
    ).toBe("No Mural, o local pode ter até 120 caracteres.");
    expect(validarRascunho(base({ anotacao: "x".repeat(2001) })).anotacao).toBe(
      "A anotação pode ter até 2.000 caracteres.",
    );
    expect(validarRascunho(base({ anotacao: "x".repeat(2000) }))).toEqual({});
  });

  it("T234 — no Mural, o texto vai até 5.000 (o limite do Mural)", () => {
    const mural = (n: number) =>
      validarRascunho(
        base({
          visibilidade: "empresa",
          inicio: "09:00",
          anotacao: "x".repeat(n),
        }),
      ).anotacao;
    expect(mural(5000)).toBeUndefined();
    expect(mural(5001)).toBe("O texto pode ter até 5.000 caracteres.");
  });

  it("até 50 pessoas", () => {
    const pessoas = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        tipo: "colaborador" as const,
        id: `c${i}`,
        nome: `Pessoa ${i}`,
      }));
    expect(validarRascunho(base({ participantes: pessoas(50) }))).toEqual({});
    expect(
      validarRascunho(base({ participantes: pessoas(51) })).participantes,
    ).toBe("Até 50 pessoas por evento.");
  });

  it("repetição: a data final no início ou depois", () => {
    expect(
      validarRascunho(
        base({ recorrencia: { ...SEMANAL, vezes: null, ate: "2026-12-09" } }),
      ).recorrencia,
    ).toBe("A data final da repetição não pode ser antes do início.");
    expect(
      validarRascunho(
        base({ recorrencia: { ...SEMANAL, vezes: null, ate: "2026-12-10" } }),
      ).recorrencia,
    ).toBeUndefined();
  });

  it("Toda a empresa: precisa de horário e não se repete", () => {
    expect(
      validarRascunho(
        base({
          visibilidade: "empresa",
          diaInteiro: true,
          inicio: "",
          fim: "",
        }),
      ).inicio,
    ).toBe("Evento para toda a empresa precisa de horário.");
    expect(
      validarRascunho(base({ visibilidade: "empresa", recorrencia: SEMANAL }))
        .recorrencia,
    ).toBe("No Mural, o evento não se repete.");
  });

  it("tarefa não tem horário: o dia inteiro não é cobrado", () => {
    expect(
      validarRascunho(
        base({ tipo: "tarefa", diaInteiro: true, inicio: "", fim: "" }),
      ),
    ).toEqual({});
  });
});

describe("T234 — corpos enviados", () => {
  it("evento: aparado, sem horário no dia inteiro, participantes separados", () => {
    expect(
      corpoDoEvento(
        base({
          titulo: "  Alinhamento  ",
          local: " ",
          anotacao: " pauta ",
          participantes: [
            { tipo: "usuario", id: "u2", nome: "Conta Dois" },
            { tipo: "colaborador", id: "c1", nome: "Ana Teste" },
          ],
        }),
      ),
    ).toEqual({
      tipo: "reuniao",
      titulo: "Alinhamento",
      data: "2026-12-10",
      inicio: "09:00",
      fim: "10:00",
      local: null,
      anotacao: "pauta",
      visibilidade: "equipe",
      prioridade: null,
      recorrencia: SEM_REPETICAO,
      participantes: { usuarioIds: ["u2"], colaboradorIds: ["c1"] },
    });
    expect(corpoDoEvento(base({ diaInteiro: true, fim: "" }))).toMatchObject({
      inicio: null,
      fim: null,
    });
  });

  it("tarefa: prioridade, sem horário, sem local, só colaboradores", () => {
    expect(
      corpoDoEvento(
        base({
          tipo: "tarefa",
          prioridade: "alta",
          local: "Sala",
          participantes: [
            { tipo: "usuario", id: "u2", nome: "Conta Dois" },
            { tipo: "colaborador", id: "c1", nome: "Ana Teste" },
          ],
        }),
      ),
    ).toMatchObject({
      prioridade: "alta",
      inicio: null,
      fim: null,
      local: null,
      participantes: { usuarioIds: [], colaboradorIds: ["c1"] },
    });
  });

  it("Mural: texto = anotação; troca da equipe arquiva o original", () => {
    expect(
      corpoDoMural(
        base({ visibilidade: "empresa", anotacao: "Venham!", fim: "" }),
        { id: "e1" },
      ),
    ).toEqual({
      titulo: "Alinhamento",
      data: "2026-12-10",
      inicio: "09:00",
      fim: null,
      local: null,
      texto: "Venham!",
      arquivarEventoId: "e1",
    });
    expect(corpoDoMural(base({ visibilidade: "empresa" }))).not.toHaveProperty(
      "arquivarEventoId",
    );
  });
});

describe("T234 — o que cada ação pede ao servidor (R-12, R-14)", () => {
  const serie = evento({
    id: "s1",
    data: "2026-12-21",
    dataOcorrencia: "2026-12-21",
    dataSerie: "2026-12-07",
    recorrencia: SEMANAL,
  });

  it("criar: evento ou publicação no Mural", () => {
    expect(pedidoDeCriacao(base()).acao).toBe("criar");
    expect(pedidoDeCriacao(base({ visibilidade: "empresa" }))).toMatchObject({
      acao: "publicar",
      corpo: { titulo: "Alinhamento" },
    });
  });

  it("Só este: só os campos da data que mudaram", () => {
    const antes = rascunhoDoEvento(serie);
    const depois = {
      ...antes,
      titulo: "Comitê extra",
      inicio: "11:00",
      fim: "12:00",
    };
    expect(camposDaData(antes, depois)).toEqual({
      titulo: "Comitê extra",
      inicio: "11:00",
      fim: "12:00",
    });
    expect(pedidoDeEdicao(serie, antes, depois, "so_este")).toEqual({
      acao: "ocorrencia",
      id: "s1",
      dataOcorrencia: "2026-12-21",
      corpo: {
        campos: { titulo: "Comitê extra", inicio: "11:00", fim: "12:00" },
      },
    });
  });

  it("Este e os seguintes: divide na data; a repetição igual leva as vezes que sobram", () => {
    const antes = rascunhoDoEvento(serie);
    const depois = { ...antes, titulo: "Comitê novo" };
    expect(pedidoDeEdicao(serie, antes, depois, "seguintes")).toMatchObject({
      acao: "dividir",
      id: "s1",
      corpo: {
        desde: "2026-12-21",
        nova: {
          titulo: "Comitê novo",
          data: "2026-12-21",
          recorrencia: { ...SEMANAL, vezes: 8 },
        },
      },
    });
    const outraRegra = { ...depois, recorrencia: { ...SEMANAL, vezes: 3 } };
    expect(pedidoDeEdicao(serie, antes, outraRegra, "seguintes")).toMatchObject(
      { corpo: { nova: { recorrencia: { vezes: 3 } } } },
    );
  });

  it("Este e os seguintes na primeira data vale como Todos", () => {
    const primeira = evento({
      ...serie,
      data: "2026-12-07",
      dataOcorrencia: "2026-12-07",
    });
    const antes = rascunhoDoEvento(primeira);
    expect(
      pedidoDeEdicao(primeira, antes, { ...antes, titulo: "X" }, "seguintes")
        .acao,
    ).toBe("editar-serie");
  });

  it("T234 — na última data: editar os seguintes divide (nova de uma data só); excluir é Só este", () => {
    // 10 segundas a partir de 07/12/2026: a última é 08/02/2027.
    const ultima = evento({
      ...serie,
      data: "2027-02-08",
      dataOcorrencia: "2027-02-08",
    });
    const antes = rascunhoDoEvento(ultima);
    // Mudanças que a ocorrência não guarda (tipo, quem vê) não se perdem.
    const depois = {
      ...antes,
      titulo: "X",
      tipo: "evento" as const,
      visibilidade: "privado" as const,
    };
    const pedido = pedidoDeEdicao(ultima, antes, depois, "seguintes");
    expect(pedido).toMatchObject({
      acao: "dividir",
      id: "s1",
      corpo: {
        desde: "2027-02-08",
        nova: {
          titulo: "X",
          tipo: "evento",
          visibilidade: "privado",
          recorrencia: { ...SEMANAL, vezes: 1 },
        },
      },
    });
    // Com data final: a nova vai até a própria data final (uma data só).
    const fimNaData = evento({
      ...serie,
      data: "2026-12-21",
      dataOcorrencia: "2026-12-21",
      recorrencia: { ...SEMANAL, vezes: null, ate: "2026-12-21" },
    });
    const a2 = rascunhoDoEvento(fimNaData);
    expect(
      pedidoDeEdicao(fimNaData, a2, { ...a2, titulo: "Y" }, "seguintes"),
    ).toMatchObject({
      acao: "dividir",
      corpo: {
        desde: "2026-12-21",
        nova: { recorrencia: { ...SEMANAL, vezes: null, ate: "2026-12-21" } },
      },
    });
    expect(pedidoDeExclusao(ultima, "seguintes")).toEqual({
      acao: "ocorrencia",
      id: "s1",
      dataOcorrencia: "2027-02-08",
      corpo: { cancelada: true },
    });
    // Série com data final: a última é a própria data final.
    const comFim = evento({
      ...serie,
      recorrencia: { ...SEMANAL, vezes: null, ate: "2026-12-21" },
    });
    expect(pedidoDeExclusao(comFim, "seguintes")).toMatchObject({
      acao: "ocorrencia",
      corpo: { cancelada: true },
    });
  });

  it("T234 — excluir os seguintes a partir da 2ª data deixa a série de uma data só", () => {
    const diaria = evento({
      ...serie,
      data: "2026-12-08",
      dataOcorrencia: "2026-12-08",
      recorrencia: {
        tipo: "diaria",
        intervalo: 1,
        dias: null,
        ate: "2026-12-11",
        vezes: null,
      },
    });
    expect(pedidoDeExclusao(diaria, "seguintes")).toEqual({
      acao: "editar-serie",
      id: "s1",
      corpo: {
        recorrencia: {
          tipo: "diaria",
          intervalo: 1,
          dias: null,
          ate: "2026-12-07",
          vezes: null,
        },
      },
    });
  });

  it("Todos: a série inteira, com a data de início movida junto", () => {
    const antes = rascunhoDoEvento(serie);
    const depois = { ...antes, data: "2026-12-22" };
    expect(pedidoDeEdicao(serie, antes, depois, "todos")).toMatchObject({
      acao: "editar-serie",
      id: "s1",
      corpo: { data: "2026-12-08" },
    });
  });

  it("evento sem repetição: edita direto; do Mural, edita a publicação", () => {
    const unico = evento({ id: "e9" });
    const antes = rascunhoDoEvento(unico);
    expect(pedidoDeEdicao(unico, antes, antes, null)).toMatchObject({
      acao: "editar-serie",
      id: "e9",
    });
    const doMural = evento({
      origem: "mural",
      id: "p1",
      publicacaoId: "p1",
      visibilidade: "empresa",
    });
    expect(
      pedidoDeEdicao(
        doMural,
        rascunhoDoEvento(doMural),
        rascunhoDoEvento(doMural),
        null,
      ),
    ).toMatchObject({ acao: "editar-mural", publicacaoId: "p1" });
  });

  it("da equipe para Toda a empresa: publica e arquiva o original", () => {
    const unico = evento({ id: "e9" });
    const antes = rascunhoDoEvento(unico);
    expect(
      pedidoDeEdicao(unico, antes, { ...antes, visibilidade: "empresa" }, null),
    ).toMatchObject({
      acao: "publicar",
      corpo: { arquivarEventoId: "e9" },
    });
  });

  it("T234 — série para Toda a empresa: o escopo do que sai da série vai junto", () => {
    const antes = rascunhoDoEvento(serie);
    const depois = { ...antes, visibilidade: "empresa" as const };
    const escopo = (
      e: typeof serie,
      escolha: "so_este" | "seguintes" | "todos",
    ) => {
      const p = pedidoDeEdicao(e, rascunhoDoEvento(e), depois, escolha);
      return p.acao === "publicar"
        ? {
            escopo: p.corpo.arquivarEscopo,
            data: p.corpo.arquivarData,
            id: p.corpo.arquivarEventoId,
          }
        : p.acao;
    };
    expect(escopo(serie, "so_este")).toEqual({
      escopo: "so_este",
      data: "2026-12-21",
      id: "s1",
    });
    expect(escopo(serie, "seguintes")).toEqual({
      escopo: "seguintes",
      data: "2026-12-21",
      id: "s1",
    });
    expect(escopo(serie, "todos")).toEqual({
      escopo: "todos",
      data: undefined,
      id: "s1",
    });
    // Na primeira data, os seguintes são todos; na última, só ela.
    const primeira = evento({
      ...serie,
      data: "2026-12-07",
      dataOcorrencia: "2026-12-07",
    });
    expect(escopo(primeira, "seguintes")).toMatchObject({ escopo: "todos" });
    const ultima = evento({
      ...serie,
      data: "2027-02-08",
      dataOcorrencia: "2027-02-08",
    });
    expect(escopo(ultima, "seguintes")).toMatchObject({ escopo: "so_este" });
    // Todas as opções valem: a data vai ao Mural, a série fica.
    expect(
      escolhasDaSerie(depois, antes).map((o) => [o.valor, o.disponivel]),
    ).toEqual([
      ["so_este", true],
      ["seguintes", true],
      ["todos", true],
    ]);
  });

  it("excluir: só a data cancela; os seguintes encurtam a série; todos arquiva", () => {
    expect(pedidoDeExclusao(serie, "so_este")).toEqual({
      acao: "ocorrencia",
      id: "s1",
      dataOcorrencia: "2026-12-21",
      corpo: { cancelada: true },
    });
    expect(pedidoDeExclusao(serie, "seguintes")).toEqual({
      acao: "editar-serie",
      id: "s1",
      corpo: { recorrencia: { ...SEMANAL, vezes: 2 } },
    });
    expect(pedidoDeExclusao(serie, "todos")).toEqual({
      acao: "excluir",
      id: "s1",
    });
    expect(
      pedidoDeExclusao(
        evento({
          origem: "mural",
          publicacaoId: "p1",
          visibilidade: "empresa",
        }),
        null,
      ),
    ).toEqual({ acao: "excluir-do-mural", publicacaoId: "p1" });
  });

  it("concluir tarefa: na série, só a data", () => {
    const tarefa = evento({ ...serie, tipo: "tarefa" });
    expect(pedidoDeConclusao(tarefa, true)).toEqual({
      acao: "ocorrencia",
      id: "s1",
      dataOcorrencia: "2026-12-21",
      corpo: { concluida: true },
    });
    expect(
      pedidoDeConclusao(evento({ id: "t1", tipo: "tarefa" }), true),
    ).toEqual({ acao: "editar-serie", id: "t1", corpo: { concluida: true } });
  });

  it("as escolhas da série: Só este só quando muda o que é da data", () => {
    const antes = rascunhoDoEvento(serie);
    const soTitulo = escolhasDaSerie({ ...antes, titulo: "Y" }, antes);
    expect(soTitulo.map((o) => [o.valor, o.disponivel])).toEqual([
      ["so_este", true],
      ["seguintes", true],
      ["todos", true],
    ]);
    const comPessoas = escolhasDaSerie(
      {
        ...antes,
        participantes: [{ tipo: "colaborador", id: "c1", nome: "Ana Teste" }],
      },
      antes,
    );
    expect(comPessoas[0]).toMatchObject({
      valor: "so_este",
      disponivel: false,
      motivo:
        "Tipo, pessoas, quem vê, prioridade e repetição valem para a série toda.",
    });
    expect(escolhasDaSerie(null, null).every((o) => o.disponivel)).toBe(true);
  });
});

describe("T234 — Mural, permissões e textos", () => {
  it("Toda a empresa indisponível com o Mural desligado ou na tarefa", () => {
    expect(opcaoDoMural("reuniao", MURAL)).toEqual({
      disponivel: true,
      motivo: null,
    });
    expect(opcaoDoMural("reuniao", { ...MURAL, ligado: false })).toEqual({
      disponivel: false,
      motivo: "O Mural do Portal não está disponível para esta empresa.",
    });
    expect(opcaoDoMural("tarefa", MURAL)).toEqual({
      disponivel: false,
      motivo: "Tarefas não vão para o Mural.",
    });
  });

  it("limite de 20 eventos futuros só para publicação nova", () => {
    expect(muralNoLimite({ ...MURAL, eventosFuturos: 19 }, null)).toBe(false);
    expect(muralNoLimite({ ...MURAL, eventosFuturos: 20 }, null)).toBe(true);
    expect(muralNoLimite({ ...MURAL, eventosFuturos: 20 }, "p1")).toBe(false);
  });

  it("só o autor muda eventos próprios; os do Mural, quem edita", () => {
    expect(podeMudarEvento(evento({ ehMeu: true }), true)).toBe(true);
    expect(podeMudarEvento(evento({ ehMeu: false }), true)).toBe(false);
    expect(podeMudarEvento(evento({ ehMeu: true }), false)).toBe(false);
    expect(
      podeMudarEvento(evento({ origem: "mural", ehMeu: false }), true),
    ).toBe(true);
    expect(motivoDeSoLeitura(evento({ ehMeu: false }), true)).toBe(
      "Só quem criou este evento pode mudá-lo.",
    );
    expect(motivoDeSoLeitura(evento(), false)).toBe(
      "Só leitura: você consulta o calendário, mas não muda eventos.",
    );
    expect(motivoDeSoLeitura(evento(), true)).toBeNull();
  });

  it("o texto da exclusão depende de quem vê", () => {
    expect(textoDaExclusao(evento({ visibilidade: "privado" }))).toBe(
      "Só você vê este evento. Ele sai do seu calendário.",
    );
    expect(textoDaExclusao(evento({ visibilidade: "equipe" }))).toBe(
      "A equipe de RH deixa de ver este evento no calendário.",
    );
    expect(textoDaExclusao(evento({ visibilidade: "empresa" }))).toBe(
      "O evento sai do Mural do Portal e as respostas de presença deixam de aparecer.",
    );
  });

  it("presenças: contagens e proporções", () => {
    expect(presencasDoEvento({ vou: 3, talvez: 1, naoVou: 0 })).toEqual({
      total: 4,
      partes: [
        { tipo: "vou", rotulo: "Vou", quantidade: 3, pct: 75 },
        { tipo: "talvez", rotulo: "Talvez", quantidade: 1, pct: 25 },
        { tipo: "naoVou", rotulo: "Não vou", quantidade: 0, pct: 0 },
      ],
    });
    expect(presencasDoEvento({ vou: 0, talvez: 0, naoVou: 0 }).total).toBe(0);
  });

  it("link só com http(s)", () => {
    expect(ehLink("https://exemplo.test/sala")).toBe(true);
    expect(ehLink("Sala 2")).toBe(false);
    expect(ehLink("javascript:alert(1)")).toBe(false);
  });
});

describe("T234 — pessoas e recusas", () => {
  const pessoas: PessoaDoSeletorApi[] = [
    { tipo: "usuario", id: "u1", nome: "Conta Ágata", detalhe: "RH" },
    { tipo: "colaborador", id: "c1", nome: "Júlio Teste", detalhe: "Analista" },
    {
      tipo: "colaborador",
      id: "c2",
      nome: "Bruna Exemplo",
      detalhe: "Operações",
    },
  ];

  it("busca sem acento, por nome ou detalhe, sem os já escolhidos", () => {
    expect(filtrarPessoas(pessoas, "agata", {}).map((p) => p.id)).toEqual([
      "u1",
    ]);
    expect(filtrarPessoas(pessoas, "JULIO", {}).map((p) => p.id)).toEqual([
      "c1",
    ]);
    expect(filtrarPessoas(pessoas, "operacoes", {}).map((p) => p.id)).toEqual([
      "c2",
    ]);
    expect(
      filtrarPessoas(pessoas, "", { escolhidos: ["colaborador:c1"] }).map(
        (p) => p.id,
      ),
    ).toEqual(["u1", "c2"]);
    expect(
      filtrarPessoas(pessoas, "", { soColaboradores: true }).map((p) => p.id),
    ).toEqual(["c1", "c2"]);
  });

  it("os campos recusados pelo servidor vão para os campos da janela", () => {
    expect(
      errosDoServidor([
        { campo: "titulo", mensagem: "Dê um título ao evento." },
        {
          campo: "campos.local",
          mensagem: "O local pode ter até 300 caracteres.",
        },
        {
          campo: "recorrencia.vezes",
          mensagem: "A repetição pode ter de 1 a 500 vezes.",
        },
        { campo: "texto", mensagem: "O texto pode ter até 5.000 caracteres." },
      ]),
    ).toEqual({
      titulo: "Dê um título ao evento.",
      local: "O local pode ter até 300 caracteres.",
      recorrencia: "A repetição pode ter de 1 a 500 vezes.",
      anotacao: "O texto pode ter até 5.000 caracteres.",
    });
  });

  it("a mensagem da recusa vem do servidor; sem ela, o texto padrão", () => {
    expect(
      mensagemDoErro(
        new ErroDoCalendario(403, {
          codigo: "so_o_autor",
          mensagem: "Só quem criou o evento pode mudá-lo.",
        }),
        "Padrão.",
      ),
    ).toBe("Só quem criou o evento pode mudá-lo.");
    expect(mensagemDoErro(new Error("rede"), "Padrão.")).toBe("Padrão.");
  });
});
