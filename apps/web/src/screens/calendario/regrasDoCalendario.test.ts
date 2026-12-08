/**
 * T234 — regras puras do Calendário do RH: grade do mês, janelas, títulos,
 * dias úteis, camadas e filtros, linhas da célula com "+N", resumo do dia,
 * limite de fora, CSV e preferências. Dados sintéticos.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  acimaDoLimite,
  limiteEmPessoas,
  ativosConsiderados,
  blocosDaLista,
  chaveDasPreferencias,
  conferirPreferencias,
  contagemPorGrupo,
  contarFiltros,
  contarVencidas,
  csvDoFora,
  dadosDoDia,
  dadosVisiveis,
  diasUteisDoMes,
  eventoPassado,
  filtrarFora,
  gruposDeFora,
  guardarPreferenciasLocais,
  inicioDaSemana,
  janelaDaVisao,
  lerPreferenciasLocais,
  linhasDaCelula,
  navegar,
  nomeDoCsvDoFora,
  nomesDosDias,
  normalizarBusca,
  posicaoDoAgora,
  PREFERENCIAS_PADRAO,
  resumoDoDia,
  resumoDoPeriodo,
  SEM_DEPARTAMENTO,
  SEM_FILTROS,
  semanasDoMes,
  TODAS_AS_CAMADAS,
  tituloDaSemana,
  tituloDoPeriodo,
} from "./regrasDoCalendario";
import { aniversario, evento, fora, periodo, prazo } from "./calendarioDeTeste";
import type { PendenciaApi } from "../../api/calendarioClient";

const todas = TODAS_AS_CAMADAS;

describe("T234 — grade e janelas", () => {
  it("semanas completas do mês, começando no domingo ou na segunda", () => {
    const dom = semanasDoMes("2026-12", 0);
    expect(dom).toHaveLength(5);
    expect(dom[0]![0]).toBe("2026-11-29");
    expect(dom[4]![6]).toBe("2027-01-02");
    const seg = semanasDoMes("2026-12", 1);
    expect(seg[0]![0]).toBe("2026-11-30");
    expect(seg[seg.length - 1]![6]).toBe("2027-01-03");
    // Fevereiro de 2026 começa num domingo: 4 linhas.
    expect(semanasDoMes("2026-02", 0)).toHaveLength(4);
    // Maio de 2027 precisa de 6 linhas (começa no sábado).
    expect(semanasDoMes("2027-05", 0)).toHaveLength(6);
  });

  it("cabeçalho dos dias segue o início da semana", () => {
    expect(nomesDosDias(0).map((d) => d.curto)).toEqual([
      "Dom",
      "Seg",
      "Ter",
      "Qua",
      "Qui",
      "Sex",
      "Sáb",
    ]);
    expect(nomesDosDias(1)[0]!.curto).toBe("Seg");
    expect(nomesDosDias(1)[6]!.longo).toBe("Domingo");
  });

  it("janela de cada visão (Mês = semanas completas; Lista = 30 dias)", () => {
    expect(janelaDaVisao("mes", "2026-12-15", 0)).toEqual({
      de: "2026-11-29",
      ate: "2027-01-02",
    });
    expect(janelaDaVisao("lista", "2026-12-07", 0)).toEqual({
      de: "2026-12-07",
      ate: "2027-01-05",
    });
    expect(janelaDaVisao("semana", "2026-12-09", 1)).toEqual({
      de: "2026-12-07",
      ate: "2026-12-13",
    });
    expect(inicioDaSemana("2026-12-06", 1)).toBe("2026-11-30");
  });

  it("anterior e próximo por visão", () => {
    expect(navegar("mes", "2026-12-15", 1)).toBe("2027-01-01");
    expect(navegar("mes", "2026-01-31", -1)).toBe("2025-12-01");
    expect(navegar("lista", "2026-12-07", 1)).toBe("2027-01-06");
    expect(navegar("semana", "2026-12-07", -1)).toBe("2026-11-30");
  });
});

describe("T234 — títulos e resumo do período (R-03)", () => {
  it("títulos de Mês, Lista, Semana e Ausências", () => {
    expect(tituloDoPeriodo("mes", "2026-12-07", "2026-12-07", 0)).toBe(
      "Dezembro de 2026",
    );
    expect(tituloDoPeriodo("lista", "2026-12-07", "2026-12-07", 0)).toBe(
      "A partir de hoje",
    );
    expect(tituloDoPeriodo("lista", "2026-12-10", "2026-12-07", 0)).toBe(
      "A partir de 10/12/2026",
    );
    expect(tituloDoPeriodo("ausencias", "2026-12-07", "2026-12-07", 0)).toBe(
      "Ausências · dezembro de 2026",
    );
    expect(tituloDaSemana("2026-12-07", "2026-12-13")).toBe(
      "7 – 13 de dezembro de 2026",
    );
    // Meses diferentes: abreviados.
    expect(tituloDaSemana("2026-11-30", "2026-12-06")).toBe(
      "30 de nov. – 6 de dez. de 2026",
    );
    expect(tituloDaSemana("2026-12-28", "2027-01-03")).toBe(
      "28 de dez. de 2026 – 3 de jan. de 2027",
    );
    // Maio não se abrevia.
    expect(tituloDaSemana("2027-04-26", "2027-05-02")).toBe(
      "26 de abr. – 2 de maio de 2027",
    );
  });

  it("dias úteis: sem fins de semana nem feriados (ponto facultativo conta)", () => {
    // Dezembro de 2026: 23 dias de segunda a sexta.
    expect(diasUteisDoMes("2026-12", [])).toBe(23);
    expect(
      diasUteisDoMes("2026-12", [
        { data: "2026-12-25", nome: "Natal", tipo: "nacional", unidades: [] },
        {
          data: "2026-12-08",
          nome: "Feriado local",
          tipo: "municipal",
          unidades: [],
        },
        {
          data: "2026-12-24",
          nome: "Véspera",
          tipo: "ponto_facultativo",
          unidades: [],
        },
        // Feriado num sábado não tira dia útil.
        {
          data: "2026-12-12",
          nome: "No sábado",
          tipo: "nacional",
          unidades: [],
        },
      ]),
    ).toBe(21);
  });

  it("resumo: o mês de ponta a ponta com os dias úteis; a campanha do mês em todas as visões", () => {
    // A API manda o número do mês (1 a 12) de cada mês da janela.
    const p = periodo({
      campanhas: [
        { mes: 11, titulo: "Campanha de novembro" },
        { mes: 12, titulo: "Campanha X" },
      ],
    });
    expect(resumoDoPeriodo("mes", "2026-12-07", p)).toEqual({
      partes: ["1 – 31 de dezembro", "23 dias úteis"],
      campanha: "Campanha X",
    });
    expect(resumoDoPeriodo("lista", "2026-12-07", p)).toEqual({
      partes: ["Próximos 30 dias"],
      campanha: "Campanha X",
    });
    expect(resumoDoPeriodo("semana", "2026-11-30", p)).toEqual({
      partes: [],
      campanha: "Campanha de novembro",
    });
    expect(resumoDoPeriodo("mes", "2027-02-07", p)).toEqual({
      partes: ["1 – 28 de fevereiro", "20 dias úteis"],
      campanha: null,
    });
    expect(resumoDoPeriodo("mes", "2026-12-07", null)).toEqual({
      partes: [],
      campanha: null,
    });
  });

  it("resumo de Ausências: pessoas e departamentos do mês", () => {
    const p = periodo({
      fora: [
        fora({ colaboradorId: "c1" }),
        fora({ colaboradorId: "c1", ausenciaId: "x" }),
        fora({ colaboradorId: "c2", departamento: "Comercial" }),
        fora({ colaboradorId: "c3", inicio: "2027-01-02", fim: "2027-01-05" }),
      ],
    });
    expect(resumoDoPeriodo("ausencias", "2026-12-07", p).partes).toEqual([
      "2 pessoas em 2 departamentos",
    ]);
    expect(
      resumoDoPeriodo("ausencias", "2026-12-07", periodo()).partes,
    ).toEqual(["Ninguém fora neste mês"]);
  });
});

describe("T234 — camadas, filtros e busca (R-04)", () => {
  const p = periodo({
    eventos: [
      evento({ id: "e1", titulo: "Reunião de orçamento" }),
      evento({ id: "e2", titulo: "Treinamento", visibilidade: "privado" }),
    ],
    fora: [
      fora({ colaboradorId: "c1", nome: "Ana Teste" }),
      fora({ colaboradorId: "c2", nome: "Caio Sem", departamento: null }),
      fora({
        colaboradorId: "c3",
        nome: "Bia Outra",
        departamento: "Comercial",
      }),
    ],
    prazos: [prazo(), prazo({ departamento: "Comercial", chave: "p2" })],
    aniversarios: [aniversario()],
    feriados: [
      { data: "2026-12-25", nome: "Natal", tipo: "nacional", unidades: [] },
    ],
  });

  it("camada desligada some", () => {
    const d = dadosVisiveis(
      p,
      todas.filter((c) => c !== "ausencias" && c !== "datas"),
      SEM_FILTROS,
      "",
    );
    expect(d.fora).toEqual([]);
    expect(d.feriados).toEqual([]);
    expect(d.eventos).toHaveLength(2);
  });

  it("departamento filtra Fora, Prazos e Aniversários, não a Agenda", () => {
    const d = dadosVisiveis(
      p,
      todas,
      { departamentos: ["Operações", SEM_DEPARTAMENTO], quemVe: [] },
      "",
    );
    expect(d.fora.map((f) => f.colaboradorId)).toEqual(["c1", "c2"]);
    expect(d.prazos).toHaveLength(1);
    expect(d.aniversarios).toEqual([]);
    expect(d.eventos).toHaveLength(2);
  });

  it("Quem vê filtra só a Agenda", () => {
    const d = dadosVisiveis(
      p,
      todas,
      { departamentos: [], quemVe: ["privado"] },
      "",
    );
    expect(d.eventos.map((e) => e.id)).toEqual(["e2"]);
    expect(d.fora).toHaveLength(3);
    expect(
      contarFiltros({ departamentos: ["A", "B"], quemVe: ["equipe"] }),
    ).toBe(3);
  });

  it("busca sem acento e sem caixa, em todas as camadas", () => {
    expect(normalizarBusca("  ORÇAMENTO ")).toBe("orcamento");
    const d = dadosVisiveis(p, todas, SEM_FILTROS, "orcamento");
    expect(d.eventos.map((e) => e.id)).toEqual(["e1"]);
    expect(d.fora).toEqual([]);
    const natal = dadosVisiveis(p, todas, SEM_FILTROS, "natal");
    expect(natal.feriados).toHaveLength(1);
    expect(natal.eventos).toEqual([]);
  });
});

describe("T234 — célula do Mês (R-05)", () => {
  const base = periodo();
  const doDia = (over: Parameters<typeof periodo>[0]) =>
    dadosDoDia(
      dadosVisiveis(periodo({ ...base, ...over }), todas, SEM_FILTROS, ""),
      "2026-12-07",
    );

  it("até 5 eventos cabem; o 6º vira '+2 eventos' (4 + a linha)", () => {
    const cinco = doDia({
      eventos: Array.from({ length: 5 }, (_, i) =>
        evento({ id: `e${i}`, chave: `e${i}`, inicio: `0${i + 1}:00` }),
      ),
    });
    expect(linhasDaCelula(cinco).map((l) => l.tipo)).toEqual(
      Array(5).fill("evento"),
    );
    const seis = doDia({
      eventos: Array.from({ length: 6 }, (_, i) =>
        evento({ id: `e${i}`, chave: `e${i}`, inicio: `0${i + 1}:00` }),
      ),
    });
    const linhas = linhasDaCelula(seis);
    expect(linhas).toHaveLength(5);
    expect(linhas[4]).toMatchObject({
      tipo: "mais-eventos",
      quantidade: 2,
      texto: "+2 eventos",
    });
  });

  it("Fora com uma pessoa mostra o nome; com várias, 'Fora N' (pessoas distintas)", () => {
    const um = doDia({ fora: [fora(), fora({ ausenciaId: "outra" })] });
    expect(linhasDaCelula(um)).toEqual([
      { tipo: "fora", quantidade: 1, texto: "Ana Teste" },
    ]);
    const tres = doDia({
      fora: [
        fora({ colaboradorId: "c1" }),
        fora({ colaboradorId: "c2", nome: "Bia" }),
        fora({ colaboradorId: "c3", nome: "Caio" }),
      ],
    });
    expect(linhasDaCelula(tres)[0]).toMatchObject({ texto: "Fora 3" });
  });

  it("eventos, depois Fora, prazos, aniversários, DP e datas; eventos dividem o espaço", () => {
    const dia = doDia({
      eventos: [
        evento({ id: "a", chave: "a", inicio: "08:00" }),
        evento({ id: "b", chave: "b", inicio: "09:00" }),
        evento({ id: "c", chave: "c", inicio: "10:00" }),
        evento({ id: "d", chave: "d", inicio: "11:00" }),
      ],
      fora: [fora()],
      prazos: [prazo(), prazo({ chave: "p2" })],
    });
    const linhas = linhasDaCelula(dia);
    expect(linhas.map((l) => l.tipo)).toEqual([
      "evento",
      "evento",
      "mais-eventos",
      "fora",
      "prazos",
    ]);
    expect(linhas[2]!.texto).toBe("+2 eventos");
    expect(linhas[4]!.texto).toBe("2 prazos");
  });

  it("com as cinco camadas e eventos, um evento fica e o resto vira '+N mais'", () => {
    const dia = doDia({
      eventos: [evento()],
      fora: [fora()],
      prazos: [prazo()],
      aniversarios: [aniversario(), aniversario({ colaboradorId: "c9" })],
      dp: [
        {
          id: "fgts",
          data: "2026-12-07",
          titulo: "FGTS",
          descricao: "",
          detalhes: [],
        },
      ],
      datas: [{ id: "d", data: "2026-12-07", titulo: "Data", descricao: "" }],
    });
    const linhas = linhasDaCelula(dia);
    expect(linhas.map((l) => l.tipo)).toEqual([
      "evento",
      "fora",
      "prazos",
      "aniversarios",
      "mais",
    ]);
    expect(linhas[4]!.texto).toBe("+2 mais");
    expect(linhas).toHaveLength(5);
  });

  it("dia inteiro vem antes dos horários", () => {
    const dia = doDia({
      eventos: [
        evento({ id: "h", chave: "h", inicio: "08:00", titulo: "B" }),
        evento({ id: "d", chave: "d", inicio: null, fim: null, titulo: "A" }),
      ],
    });
    expect(dia.eventos.map((e) => e.id)).toEqual(["d", "h"]);
  });
});

describe("T234 — Lista e resumo do dia (R-07)", () => {
  it("resumo com plural por quantidade", () => {
    const dia = dadosDoDia(
      dadosVisiveis(
        periodo({
          eventos: [evento(), evento({ id: "e2", chave: "e2" })],
          fora: [
            fora({ colaboradorId: "c1" }),
            fora({ colaboradorId: "c2" }),
            fora({ colaboradorId: "c3" }),
          ],
          prazos: [prazo()],
          aniversarios: [aniversario()],
        }),
        todas,
        SEM_FILTROS,
        "",
      ),
      "2026-12-07",
    );
    expect(resumoDoDia(dia)).toBe(
      "2 eventos · 3 fora · 1 prazo · 1 aniversário",
    );
  });

  it("um bloco por dia com algo, nos 30 dias; passado e hoje marcados", () => {
    const dados = dadosVisiveis(
      periodo({
        eventos: [
          evento({ data: "2026-12-06", chave: "a" }),
          evento({ data: "2026-12-07", chave: "b" }),
          evento({ data: "2027-01-05", chave: "c" }),
          evento({ data: "2027-01-06", chave: "fora-da-janela" }),
        ],
      }),
      todas,
      SEM_FILTROS,
      "",
    );
    const blocos = blocosDaLista(dados, "2026-12-06", "2026-12-07");
    // De 06/12 a 04/01 (30 dias): 05/01 fica de fora.
    expect(blocos.map((b) => b.dados.dia)).toEqual([
      "2026-12-06",
      "2026-12-07",
    ]);
    expect(blocos[0]!.passado).toBe(true);
    expect(blocos[1]!.ehHoje).toBe(true);
  });

  it("T234 — no celular, o bloco de hoje sempre aparece (mesmo vazio)", () => {
    const todas = [
      "agenda",
      "ausencias",
      "prazos",
      "aniversarios",
      "datas",
    ] as const;
    const dados = dadosVisiveis(
      periodo({
        eventos: [
          evento({ data: "2026-12-06", chave: "a" }),
          evento({ data: "2026-12-08", chave: "b" }),
        ],
      }),
      todas,
      SEM_FILTROS,
      "",
    );
    expect(
      blocosDaLista(dados, "2026-12-06", "2026-12-07").map((b) => b.dados.dia),
    ).toEqual(["2026-12-06", "2026-12-08"]);
    const comHoje = blocosDaLista(dados, "2026-12-06", "2026-12-07", {
      sempreHoje: true,
    });
    expect(comHoje.map((b) => b.dados.dia)).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
    ]);
    expect(comHoje[1]!.ehHoje).toBe(true);
    // Hoje fora da janela: nada a acrescentar.
    expect(
      blocosDaLista(dados, "2027-02-01", "2026-12-07", { sempreHoje: true }),
    ).toEqual([]);
  });

  it("evento passado e a posição da linha Agora", () => {
    const e = evento({ inicio: "09:00", fim: "10:00" });
    expect(eventoPassado(e, "2026-12-07", "09:30")).toBe(false);
    expect(eventoPassado(e, "2026-12-07", "10:00")).toBe(true);
    expect(
      eventoPassado(evento({ inicio: null, fim: null }), "2026-12-07", "23:00"),
    ).toBe(false);
    expect(
      eventoPassado(evento({ data: "2026-12-06" }), "2026-12-07", "00:00"),
    ).toBe(true);
    const lista = [
      evento({ inicio: null, fim: null }),
      evento({ inicio: "08:00" }),
      evento({ inicio: "11:00" }),
    ];
    expect(posicaoDoAgora(lista, "07:00")).toBe(1);
    expect(posicaoDoAgora(lista, "09:00")).toBe(2);
    expect(posicaoDoAgora(lista, "12:00")).toBe(3);
  });
});

describe("T234 — quem está fora e o limite (R-09)", () => {
  it("o limite em pessoas: o percentual do departamento, arredondado para baixo, no mínimo 1", () => {
    expect(limiteEmPessoas(10, 30)).toBe(3);
    expect(limiteEmPessoas(9, 30)).toBe(2);
    expect(limiteEmPessoas(3, 30)).toBe(1);
    expect(limiteEmPessoas(1, 10)).toBe(1);
    expect(limiteEmPessoas(20, 50)).toBe(10);
  });

  it("acima do limite só quando passa (estritamente) do limite em pessoas", () => {
    // 3 ativos a 30%: o limite é 1 pessoa (não 0,9).
    expect(acimaDoLimite(1, 3, 30)).toBe(false);
    expect(acimaDoLimite(2, 3, 30)).toBe(true);
    expect(acimaDoLimite(3, 10, 30)).toBe(false);
    expect(acimaDoLimite(4, 10, 30)).toBe(true);
    expect(acimaDoLimite(1, 0, 30)).toBe(false);
    expect(acimaDoLimite(1, 2, 50)).toBe(false);
    expect(acimaDoLimite(2, 3, 50)).toBe(true);
  });

  it("grupos por departamento, com ativos, limite e 'Sem departamento' no fim", () => {
    const grupos = gruposDeFora(
      [
        fora({ colaboradorId: "c1", nome: "Zeca", departamento: "Operações" }),
        fora({ colaboradorId: "c2", nome: "Ana", departamento: "Comercial" }),
        fora({ colaboradorId: "c3", nome: "Bia", departamento: "Comercial" }),
        fora({ colaboradorId: "c4", nome: "Duda", departamento: null }),
      ],
      [
        { nome: "Operações", ativos: 10 },
        { nome: "Comercial", ativos: 4 },
      ],
      30,
    );
    expect(grupos.map((g) => g.departamento)).toEqual([
      "Comercial",
      "Operações",
      SEM_DEPARTAMENTO,
    ]);
    expect(grupos[0]).toMatchObject({ quantidade: 2, ativos: 4, acima: true });
    expect(grupos[0]!.pessoas.map((p) => p.nome)).toEqual(["Ana", "Bia"]);
    expect(grupos[1]).toMatchObject({ quantidade: 1, acima: false });
    expect(grupos[2]).toMatchObject({ ativos: null, acima: false });
  });

  it("ativos considerados respeitam o filtro de departamento", () => {
    const deps = [
      { nome: "Operações", ativos: 10 },
      { nome: "Comercial", ativos: 4 },
    ];
    expect(ativosConsiderados(deps, SEM_FILTROS)).toBe(14);
    expect(
      ativosConsiderados(deps, { departamentos: ["Comercial"], quemVe: [] }),
    ).toBe(4);
  });

  it("subtela Fora: busca por pessoa ou departamento, tipo e contagem", () => {
    const pessoas = [
      fora({ colaboradorId: "c1", nome: "Joana Lima", grupo: "ferias" }),
      fora({
        colaboradorId: "c2",
        nome: "Caio",
        departamento: "Comercial",
        grupo: "licenca",
      }),
      fora({ colaboradorId: "c3", nome: "Lia", grupo: "folga" }),
    ];
    expect(filtrarFora(pessoas, "joana", null)).toHaveLength(1);
    expect(filtrarFora(pessoas, "comercial", null)).toHaveLength(1);
    expect(filtrarFora(pessoas, "", "folga").map((p) => p.nome)).toEqual([
      "Lia",
    ]);
    expect(contagemPorGrupo(pessoas)).toEqual({
      ferias: 1,
      licenca: 1,
      afastamento: 0,
      folga: 1,
    });
  });

  it("CSV com BOM, ponto e vírgula, tipo por nome e 'Sem data de volta'", () => {
    const csv = csvDoFora([
      fora({ nome: "Zeca", tipo: "licenca_medica", fim: null, cargo: null }),
      fora({ nome: "Ana; Maria", departamento: null }),
    ]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const linhas = csv.slice(1).split("\r\n");
    expect(linhas[0]).toBe("Nome;Cargo;Departamento;Tipo;Início;Fim");
    expect(linhas[1]).toBe(
      '"Ana; Maria";Analista;Sem departamento;Férias;01/12/2026;20/12/2026',
    );
    expect(linhas[2]).toBe(
      "Zeca;—;Operações;Licença médica;01/12/2026;Sem data de volta",
    );
    expect(nomeDoCsvDoFora("2026-12-07")).toBe("fora-2026-12-07.csv");
  });
});

describe("T234 — pendências e preferências", () => {
  it("vencidas não resolvidas contam no botão", () => {
    const item = (vencida: boolean, situacao: PendenciaApi["situacao"]) =>
      ({ ...prazo(), vencida, situacao, tarefa: null }) as PendenciaApi;
    expect(
      contarVencidas([
        item(true, "vencida"),
        item(true, "resolvida"),
        item(false, "aberta"),
        item(true, "adiada"),
      ]),
    ).toBe(2);
  });

  it("preferências inválidas voltam ao padrão, campo a campo", () => {
    expect(conferirPreferencias(null)).toEqual(PREFERENCIAS_PADRAO);
    expect(
      conferirPreferencias({
        visao: "lista",
        camadas: ["prazos", "xpto", "agenda"],
        fimDeSemana: "nunca",
        inicioSemana: 1,
      }),
    ).toEqual({
      visao: "lista",
      camadas: ["agenda", "prazos"],
      fimDeSemana: "auto",
      inicioSemana: 1,
    });
  });

  afterEach(() => window.localStorage.clear());

  it("guardadas no navegador por empresa", () => {
    guardarPreferenciasLocais("emp-1", {
      ...PREFERENCIAS_PADRAO,
      visao: "lista",
    });
    expect(lerPreferenciasLocais("emp-1")?.visao).toBe("lista");
    expect(lerPreferenciasLocais("emp-2")).toBeNull();
    expect(chaveDasPreferencias(null)).toBe(
      "evolli:calendario:preferencias:sem-empresa",
    );
  });
});
