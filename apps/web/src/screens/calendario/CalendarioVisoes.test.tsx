/**
 * T234 — fatia 3 da tela: Semana (R-06), mapa de Ausências com o limite e o
 * resumo da ausência (R-08) e a janela de Pendências (R-15). Cliente falso,
 * dados sintéticos e relógio fixo em 07/12/2026, 10:00 em São Paulo.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PendenciaApi,
  PeriodoDoCalendarioApi,
} from "../../api/calendarioClient";
import type {
  AusenciaApi,
  ServicoDeAusencias,
} from "../pessoas/ferias/tiposAusencia";
import {
  clienteFalso,
  evento,
  fora,
  periodo,
  prazo,
} from "./calendarioDeTeste";
import { CalendarioModulo } from "./CalendarioModulo";

const agora = () => new Date("2026-12-07T13:00:00Z");

// A visão escolhida fica guardada no navegador: cada teste começa no Mês.
beforeEach(() => window.localStorage.clear());

const DADOS = periodo({
  eventos: [
    evento({
      id: "e1",
      chave: "e1",
      data: "2026-12-08",
      inicio: "09:00",
      fim: "10:00",
      titulo: "Entrevista",
    }),
    evento({
      id: "e2",
      chave: "e2",
      data: "2026-12-08",
      inicio: "09:30",
      fim: "11:00",
      titulo: "Alinhamento",
    }),
    evento({
      id: "e3",
      chave: "e3",
      data: "2026-12-09",
      inicio: null,
      fim: null,
      titulo: "Semana de integração",
    }),
  ],
  fora: [
    fora({
      colaboradorId: "c1",
      nome: "Ana Teste",
      inicio: "2026-12-14",
      fim: "2026-12-24",
    }),
    fora({
      colaboradorId: "c2",
      ausenciaId: "a2",
      nome: "Bruno Exemplo",
      inicio: "2026-12-16",
      fim: "2026-12-18",
    }),
    fora({
      colaboradorId: "c3",
      ausenciaId: "a3",
      nome: "Carla Modelo",
      inicio: "2026-12-17",
      fim: "2026-12-17",
      tipo: "licenca_medica",
      grupo: "licenca",
    }),
    fora({
      colaboradorId: "c4",
      ausenciaId: "a4",
      nome: "Davi Exemplo",
      inicio: "2026-12-17",
      fim: "2026-12-30",
      tipo: "folga",
      grupo: "folga",
    }),
    fora({
      colaboradorId: "k1",
      ausenciaId: "k1",
      nome: "Kátia Teste",
      departamento: "Comercial",
      inicio: "2026-12-09",
      fim: "2026-12-09",
    }),
  ],
  feriados: [
    { data: "2026-12-25", nome: "Natal", tipo: "nacional", unidades: [] },
  ],
});

function servicoDeAusenciasFalso(itens: readonly AusenciaApi[] = []) {
  return {
    listar: vi.fn(() =>
      Promise.resolve({
        itens,
        pagina: 1,
        tamanhoPagina: 100,
        total: itens.length,
        indicadores: {},
      }),
    ),
    obter: vi.fn((id: string) => {
      const achada = itens.find((a) => a.id === id);
      return achada
        ? Promise.resolve(achada)
        : Promise.reject(new Error("404"));
    }),
    registrar: vi.fn(),
    simular: vi.fn(() => new Promise(() => undefined)),
    aprovar: vi.fn(),
    recusar: vi.fn(),
    cancelar: vi.fn(),
    alterar: vi.fn(),
    buscarPessoas: vi.fn(() => Promise.resolve([])),
  } as unknown as ServicoDeAusencias & {
    listar: ReturnType<typeof vi.fn>;
    obter: ReturnType<typeof vi.fn>;
  };
}

function montar(
  dados: PeriodoDoCalendarioApi = DADOS,
  opcoes: {
    readonly pendencias?: readonly PendenciaApi[];
    readonly ausencias?: readonly AusenciaApi[];
  } = {},
) {
  const cliente = clienteFalso(dados);
  if (opcoes.pendencias) {
    cliente.pendencias.mockResolvedValue({ itens: opcoes.pendencias });
  }
  const servicoDeAusencias = servicoDeAusenciasFalso(opcoes.ausencias);
  const abrirFicha = vi.fn();
  render(
    <CalendarioModulo
      cliente={cliente}
      empresaId="emp-1"
      agora={agora}
      servicoDeAusencias={servicoDeAusencias}
      acoes={{ abrirFicha }}
    />,
  );
  return { cliente, servicoDeAusencias, abrirFicha };
}

async function irPara(visao: "Semana" | "Ausências") {
  await screen.findByRole("table");
  fireEvent.click(screen.getByRole("radio", { name: visao }));
}

const coluna = (dia: string) =>
  document.querySelector<HTMLElement>(
    `.calendario-semana__coluna[data-dia="${dia}"]`,
  )!;

function comAltura(el: HTMLElement) {
  el.getBoundingClientRect = () =>
    ({
      top: 100,
      height: 960,
      bottom: 1060,
      left: 0,
      right: 100,
      width: 100,
      x: 0,
      y: 100,
    }) as DOMRect;
}

describe("T234 — Semana (R-06)", () => {
  it("título, GMT-3, dia inteiro em pílula, eventos sobrepostos lado a lado e a linha de agora", async () => {
    montar();
    await irPara("Semana");
    expect(
      await screen.findByRole("heading", {
        name: "6 – 12 de dezembro de 2026",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("GMT-3")).toBeInTheDocument();
    const pilulas = screen.getByRole("list", {
      name: "Dia inteiro, Quarta, 9 de dezembro",
    });
    expect(
      within(pilulas).getByText("Semana de integração"),
    ).toBeInTheDocument();
    expect(within(pilulas).getByText("Kátia Teste")).toBeInTheDocument();
    // Evento com hora fica na grade, não na linha "Dia inteiro".
    expect(
      within(
        screen.getByRole("list", { name: "Dia inteiro, Terça, 8 de dezembro" }),
      ).queryByText("Entrevista"),
    ).toBeNull();
    const entrevista = within(coluna("2026-12-08")).getByRole("button", {
      name: /Entrevista/,
    });
    const alinhamento = within(coluna("2026-12-08")).getByRole("button", {
      name: /Alinhamento/,
    });
    expect(entrevista.style.top).toBe("18.75%");
    expect(entrevista.style.width).toBe("50%");
    expect(alinhamento.style.left).toBe("50%");
    // 10:00 em São Paulo: 4 de 16 horas.
    const linha = within(coluna("2026-12-07")).getByRole("img", {
      name: "Agora, 10:00",
    });
    expect(linha.style.top).toBe("25%");
    expect(
      within(coluna("2026-12-08")).queryByRole("img", { name: /Agora/ }),
    ).toBeNull();
  });

  it("clicar no evento abre o detalhe", async () => {
    montar();
    await irPara("Semana");
    fireEvent.click(
      await within(coluna("2026-12-08")).findByRole("button", {
        name: /Entrevista/,
      }),
    );
    expect(
      screen.getByRole("dialog", { name: "Entrevista" }),
    ).toBeInTheDocument();
  });

  it("arrastar na coluna cria no horário (passos de 30 min) e salva", async () => {
    const { cliente } = montar();
    await irPara("Semana");
    await screen.findByText("GMT-3");
    const col = coluna("2026-12-10");
    comAltura(col);
    // top 100: 09:00 = 180 px abaixo; 10:30 = 270 px.
    fireEvent.mouseDown(col, { button: 0, clientY: 280 });
    act(() => {
      fireEvent.mouseMove(window, { clientY: 370 });
    });
    expect(col.querySelector(".calendario-semana__previa")).toHaveTextContent(
      "09:00 – 11:00",
    );
    act(() => {
      fireEvent.mouseUp(window, { clientY: 370 });
    });
    const rapida = screen.getByRole("dialog", { name: "Novo evento" });
    expect(within(rapida).getByLabelText(/^Data/)).toHaveValue("2026-12-10");
    expect(within(rapida).getByLabelText(/^Início/)).toHaveValue("09:00");
    expect(within(rapida).getByLabelText(/^Fim/)).toHaveValue("11:00");
    fireEvent.change(within(rapida).getByLabelText(/^Título/), {
      target: { value: "Conversa" },
    });
    fireEvent.click(within(rapida).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.criarEvento).toHaveBeenCalled());
    expect(cliente.criarEvento.mock.calls[0]![0]).toMatchObject({
      data: "2026-12-10",
      inicio: "09:00",
      fim: "11:00",
    });
  });

  it("clique sem arrastar cria 1 h", async () => {
    montar();
    await irPara("Semana");
    await screen.findByText("GMT-3");
    const col = coluna("2026-12-10");
    comAltura(col);
    fireEvent.mouseDown(col, { button: 0, clientY: 100 + 8.5 * 60 });
    act(() => {
      fireEvent.mouseUp(window);
    });
    const rapida = screen.getByRole("dialog", { name: "Novo evento" });
    expect(within(rapida).getByLabelText(/^Início/)).toHaveValue("14:30");
    expect(within(rapida).getByLabelText(/^Fim/)).toHaveValue("15:30");
  });

  it("fim de semana automático: estreito sem nada com horário; abre ao clicar", async () => {
    montar();
    await irPara("Semana");
    const domingo = await screen.findByRole("button", {
      name: "Mostrar Domingo, 6 de dezembro",
    });
    expect(
      screen.getByRole("button", { name: "Mostrar Sábado, 12 de dezembro" }),
    ).toBeInTheDocument();
    expect(coluna("2026-12-06")).toHaveClass(
      "calendario-semana__coluna--estreita",
    );
    fireEvent.click(domingo);
    expect(
      screen.getByRole("button", {
        name: /^Abrir o dia: Domingo, 6 de dezembro/,
      }),
    ).toBeInTheDocument();
    expect(coluna("2026-12-06")).not.toHaveClass(
      "calendario-semana__coluna--estreita",
    );
  });

  it("fim de semana 'esconder' tira sábado e domingo", async () => {
    montar();
    await irPara("Semana");
    await screen.findByText("GMT-3");
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Opções da visão" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    fireEvent.click(
      await screen.findByRole("menuitemradio", {
        name: "Fim de semana na Semana: Esconder",
      }),
    );
    await waitFor(() => expect(coluna("2026-12-06")).toBeNull());
    expect(coluna("2026-12-12")).toBeNull();
    expect(coluna("2026-12-07")).not.toBeNull();
  });
});

describe("T234 — Ausências (R-08)", () => {
  it("mapa: resumo, total do mês, Fora no dia, grupo com limite e destaque acima do limite", async () => {
    montar();
    await irPara("Ausências");
    expect(
      await screen.findByRole("heading", {
        name: "Ausências · dezembro de 2026",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("5 pessoas em 2 departamentos"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("5 de 14 pessoas com ausência no mês"),
    ).toBeInTheDocument();
    const legenda = screen.getByRole("list", { name: "Legenda" });
    expect(within(legenda).getAllByRole("listitem")).toHaveLength(4);
    const linhaFora = screen.getByRole("rowheader", {
      name: "Fora no dia",
    }).parentElement!;
    // 17/12: Ana, Bruno, Carla e Davi.
    expect(within(linhaFora).getAllByRole("cell")[16]).toHaveTextContent("4");
    const grupo = screen
      .getByRole("button", { name: "Operações" })
      .closest("tr")!;
    expect(grupo).toHaveTextContent("4 pessoas fora de 10 · limite 3 pessoas");
    const dia17 = within(grupo).getAllByRole("cell")[16]!;
    expect(dia17).toHaveClass("calendario-ausencias__dia--acima");
    expect(dia17).toHaveAttribute(
      "title",
      "4 de 10 pessoas fora · acima do limite de 3 (30%)",
    );
    expect(
      screen.getByRole("button", {
        name: "Férias · Ana Teste · De 14/12/2026 a 24/12/2026",
      }),
    ).toBeInTheDocument();
  });

  it("o mapa vale com a camada Ausências desligada", async () => {
    montar();
    await screen.findByRole("table");
    const camada = screen.getByRole("switch", { name: "Ausências" });
    fireEvent.click(camada);
    expect(camada).toHaveAttribute("aria-checked", "false");
    await irPara("Ausências");
    expect(
      await screen.findByRole("button", {
        name: "Férias · Ana Teste · De 14/12/2026 a 24/12/2026",
      }),
    ).toBeInTheDocument();
  });

  it("o grupo abre e fecha", async () => {
    montar();
    await irPara("Ausências");
    const alternar = await screen.findByRole("button", { name: "Operações" });
    expect(alternar).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(alternar);
    expect(alternar).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("rowheader", { name: /Ana Teste/ })).toBeNull();
  });

  it("resumo da ausência: período, dias corridos, volta pulando o Natal, pico; Abrir na ficha", async () => {
    const { abrirFicha } = montar();
    await irPara("Ausências");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Férias · Ana Teste · De 14/12/2026 a 24/12/2026",
      }),
    );
    const resumo = screen.getByRole("dialog", { name: "Ana Teste" });
    expect(resumo).toHaveTextContent("Férias · Operações");
    expect(resumo).toHaveTextContent("PeríodoDe 14/12/2026 a 24/12/2026");
    expect(resumo).toHaveTextContent("Dias corridos11 dias");
    expect(resumo).toHaveTextContent(
      "VoltaSegunda, 28 de dezembro (28/12/2026)Depois do feriado: Natal (25/12/2026).",
    );
    expect(resumo).toHaveTextContent(
      "Pico do departamento4 de 10 pessoas fora em 17/12/2026Acima do limite de 30%",
    );
    fireEvent.click(
      within(resumo).getByRole("button", { name: "Abrir na ficha" }),
    );
    expect(abrirFicha).toHaveBeenCalledWith("c1", "ferias");
  });

  it("Editar abre o registro de ausência em edição", async () => {
    const ausencia = {
      id: "a-c1",
      colaborador: { id: "c1", nome: "Ana Teste", cargo: "Analista" },
      tipo: "ferias",
      motivoAfastamento: null,
      inicio: "2026-12-14",
      fim: "2026-12-24",
      dias: 11,
      diasUteis: 8,
      diasVendidos: 0,
      periodoAquisitivo: null,
      status: "aprovada",
      observacao: null,
      registradoEm: "2026-11-01T12:00:00Z",
      decididoEm: null,
    } as unknown as AusenciaApi;
    const { servicoDeAusencias } = montar(DADOS, { ausencias: [ausencia] });
    await irPara("Ausências");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Férias · Ana Teste · De 14/12/2026 a 24/12/2026",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Ana Teste" })).getByRole(
        "button",
        { name: "Editar" },
      ),
    );
    expect(
      await screen.findByRole("dialog", { name: "Editar ausência" }),
    ).toBeInTheDocument();
    // Pelo id (GET /ausencias/:id), sem procurar pelo nome.
    expect(servicoDeAusencias.obter).toHaveBeenCalledWith("a-c1");
    expect(servicoDeAusencias.listar).not.toHaveBeenCalled();
  });

  it("Editar sem achar a ausência avisa o erro", async () => {
    montar();
    await irPara("Ausências");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Férias · Ana Teste · De 14/12/2026 a 24/12/2026",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Ana Teste" })).getByRole(
        "button",
        { name: "Editar" },
      ),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível abrir a ausência para editar.",
    );
  });

  it("quem edita troca o limite (PUT) e o mapa é lido de novo", async () => {
    const { cliente } = montar();
    await irPara("Ausências");
    const limite = await screen.findByRole("combobox", {
      name: "Limite de fora por departamento",
    });
    expect(limite).toHaveTextContent("30%");
    fireEvent.click(limite);
    fireEvent.click(screen.getByRole("option", { name: "20%" }));
    await waitFor(() => expect(cliente.definirLimite).toHaveBeenCalledWith(20));
    expect(
      await screen.findByText("Limite de fora: 20% por departamento."),
    ).toBeInTheDocument();
    await waitFor(() => expect(cliente.periodo).toHaveBeenCalledTimes(2));
  });

  it("recarga que falha mantém os dados, com aviso discreto e Tentar de novo", async () => {
    const { cliente } = montar();
    await irPara("Ausências");
    const limite = await screen.findByRole("combobox", {
      name: "Limite de fora por departamento",
    });
    cliente.periodo.mockRejectedValueOnce(new Error("x"));
    fireEvent.click(limite);
    fireEvent.click(screen.getByRole("option", { name: "20%" }));
    const aviso = await screen.findByText(
      "Não foi possível atualizar o calendário.",
    );
    // Os dados ficam; a visão não vira a tela de erro.
    expect(
      screen.getByRole("button", {
        name: "Férias · Ana Teste · De 14/12/2026 a 24/12/2026",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        "Não foi possível carregar o calendário deste período.",
      ),
    ).toBeNull();
    fireEvent.click(
      within(aviso.parentElement!).getByRole("button", {
        name: /Tentar de novo/,
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByText("Não foi possível atualizar o calendário."),
      ).toBeNull(),
    );
  });

  it("só leitura: o limite aparece em texto e não há Registrar ausência", async () => {
    montar(periodo({ ...DADOS, podeEditar: false }));
    await irPara("Ausências");
    expect(
      await screen.findByText("Limite de fora: 30% por departamento"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", {
        name: "Limite de fora por departamento",
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Registrar ausência" }),
    ).toBeNull();
  });

  it("mês sem ausências: 'Ninguém fora neste mês'", async () => {
    montar(periodo());
    await irPara("Ausências");
    expect(
      await screen.findByRole("heading", { name: "Ninguém fora neste mês" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ninguém fora neste mês", { selector: "p span, p" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    expect(
      await screen.findByRole("dialog", { name: "Registrar ausência" }),
    ).toBeInTheDocument();
  });
});

function pendencia(p: Partial<PendenciaApi> = {}): PendenciaApi {
  const base = prazo(p);
  return {
    ...base,
    vencida: (p.situacao ?? base.situacao) === "vencida",
    tarefa: null,
    ...p,
  };
}

const PENDENCIAS: readonly PendenciaApi[] = [
  pendencia({
    chave: "ferias_vencidas|c1|2026-11-30",
    tipo: "ferias_vencidas",
    data: "2026-11-30",
    titulo: "Férias vencidas",
    situacao: "vencida",
  }),
  ...["c2", "c3", "c4", "c5"].map((id, i) =>
    pendencia({
      chave: `experiencia_fim|${id}|2026-12-1${i}`,
      tipo: "experiencia_fim",
      colaboradorId: id,
      nome: `Pessoa ${i + 1}`,
      departamento: "Comercial",
      data: `2026-12-1${i}`,
      titulo: "Fim da experiência",
    }),
  ),
  pendencia({
    chave: "reajuste_12m|c1|2026-12-03",
    tipo: "reajuste_12m",
    data: "2026-12-03",
    titulo: "Reajuste salarial",
    situacao: "resolvida",
  }),
  pendencia({
    chave: "rel|2026-12-05",
    tipo: "tarefa",
    colaboradorId: null,
    nome: null,
    departamento: null,
    data: "2026-12-05",
    titulo: "Relatório da folha",
    situacao: "vencida",
    tarefa: {
      id: "rel",
      chave: "rel|2026-12-05",
      titulo: "Relatório da folha",
      data: "2026-12-05",
      dataOcorrencia: "2026-12-05",
      recorrente: true,
      concluida: false,
    },
  }),
];

async function abrirPendencias() {
  await screen.findByRole("table");
  const botao = await screen.findByRole("button", {
    name: "Pendências (2 vencidas)",
  });
  fireEvent.click(botao);
  return screen.findByRole("dialog", { name: "Pendências" });
}

describe("T234 — Pendências (R-15)", () => {
  it("o botão mostra as vencidas e abre a janela com abas, grupos e Mostrar mais", async () => {
    const { cliente } = montar(DADOS, { pendencias: PENDENCIAS });
    const janela = await abrirPendencias();
    expect(cliente.pendencias).toHaveBeenLastCalledWith(30);
    const abas = within(janela).getAllByRole("tab");
    expect(abas.map((a) => a.textContent)).toEqual([
      "Abertas6",
      "Vencidas2",
      "Resolvidas1",
    ]);
    // Os 2 primeiros grupos com vencidos começam abertos.
    expect(
      within(janela).getByRole("button", { name: /Férias vencidas/ }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      within(janela).getByRole("button", { name: /Minhas tarefas/ }),
    ).toHaveAttribute("aria-expanded", "true");
    const experiencia = within(janela).getByRole("button", {
      name: /Fim da experiência/,
    });
    expect(experiencia).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(experiencia);
    const grupo = within(janela).getByRole("region", {
      name: "Fim da experiência",
    });
    expect(within(grupo).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(
      within(grupo).getByRole("button", { name: "Mostrar mais (1 restante)" }),
    );
    expect(within(grupo).getAllByRole("listitem")).toHaveLength(4);
    expect(
      within(janela).getByText("Venceu em 30/11/2026 · há 7 dias"),
    ).toBeInTheDocument();
  });

  it("resolver um item marca no servidor e o aviso desfaz", async () => {
    const { cliente } = montar(DADOS, { pendencias: PENDENCIAS });
    const janela = await abrirPendencias();
    const acoes = within(janela).getByRole("group", {
      name: "Ações: Férias vencidas, Ana Teste",
    });
    fireEvent.click(within(acoes).getByRole("button", { name: "Resolver" }));
    await waitFor(() =>
      expect(cliente.marcarPendencias).toHaveBeenCalledWith({
        acao: "resolver",
        itens: [
          { tipo: "ferias_vencidas", colaboradorId: "c1", data: "2026-11-30" },
        ],
      }),
    );
    expect(await screen.findByText("Pendência resolvida.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() =>
      expect(cliente.marcarPendencias).toHaveBeenLastCalledWith({
        acao: "reabrir",
        itens: [
          { tipo: "ferias_vencidas", colaboradorId: "c1", data: "2026-11-30" },
        ],
      }),
    );
    expect(await screen.findByText("Ação desfeita.")).toBeInTheDocument();
  });

  it("lote: seleciona, adia 1 semana; 'Outra data' pede data depois de hoje", async () => {
    const { cliente } = montar(DADOS, { pendencias: PENDENCIAS });
    const janela = await abrirPendencias();
    fireEvent.click(
      within(janela).getByRole("checkbox", {
        name: "Selecionar Férias vencidas de Ana Teste",
      }),
    );
    fireEvent.click(
      within(janela).getByRole("checkbox", {
        name: "Selecionar Relatório da folha",
      }),
    );
    const lote = within(janela).getByRole("region", { name: "Ações em lote" });
    expect(lote).toHaveTextContent("2 selecionadas");
    fireEvent.pointerDown(within(lote).getByRole("button", { name: "Adiar" }), {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Outra data…" }),
    );
    const data = within(lote).getByLabelText("Adiar para");
    fireEvent.change(data, { target: { value: "2026-12-07" } });
    expect(
      within(lote).getByText("Escolha uma data depois de hoje."),
    ).toBeInTheDocument();
    expect(
      within(lote).getAllByRole("button", { name: "Adiar" }).at(-1),
    ).toBeDisabled();
    fireEvent.pointerDown(
      within(lote).getAllByRole("button", { name: "Adiar" })[0]!,
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "1 semana" }));
    // A tarefa que se repete não se adia: só o prazo vai.
    await waitFor(() =>
      expect(cliente.marcarPendencias).toHaveBeenCalledWith({
        acao: "adiar",
        adiadoPara: "2026-12-14",
        itens: [
          { tipo: "ferias_vencidas", colaboradorId: "c1", data: "2026-11-30" },
        ],
      }),
    );
    expect(cliente.editarEvento).not.toHaveBeenCalled();
    expect(
      await screen.findByText("Pendência adiada para 14/12/2026."),
    ).toBeInTheDocument();
  });

  it("tarefa que se repete: sem adiar; resolver vale só para a data", async () => {
    const { cliente } = montar(DADOS, { pendencias: PENDENCIAS });
    const janela = await abrirPendencias();
    const acoes = within(janela).getByRole("group", {
      name: "Ações: Relatório da folha",
    });
    expect(within(acoes).queryByRole("button", { name: /Adiar/ })).toBeNull();
    fireEvent.click(within(acoes).getByRole("button", { name: "Resolver" }));
    await waitFor(() =>
      expect(cliente.salvarOcorrencia).toHaveBeenCalledWith(
        "rel",
        "2026-12-05",
        { concluida: true },
      ),
    );
    expect(cliente.marcarPendencias).not.toHaveBeenCalled();
  });

  it("Registrar férias abre o registro com a pessoa; Abrir ficha leva à ficha", async () => {
    const { abrirFicha } = montar(DADOS, { pendencias: PENDENCIAS });
    let janela = await abrirPendencias();
    const acoes = within(janela).getByRole("group", {
      name: "Ações: Férias vencidas, Ana Teste",
    });
    fireEvent.click(within(acoes).getByRole("button", { name: "Abrir ficha" }));
    expect(abrirFicha).toHaveBeenCalledWith("c1", "ferias");
    fireEvent.click(
      within(acoes).getByRole("button", { name: "Registrar férias" }),
    );
    const gaveta = await screen.findByRole("dialog", {
      name: "Registrar ausência",
    });
    expect(gaveta).toHaveTextContent("Ana Teste");
    janela = screen.queryByRole("dialog", { name: "Pendências" })!;
    expect(janela).toBeNull();
  });

  it("período de 90 dias pede de novo; busca e departamento filtram", async () => {
    const { cliente } = montar(DADOS, { pendencias: PENDENCIAS });
    const janela = await abrirPendencias();
    const [periodoDias, departamento] = within(janela).getAllByRole("combobox");
    fireEvent.click(periodoDias!);
    fireEvent.click(screen.getByRole("option", { name: "Próximos 90 dias" }));
    await waitFor(() =>
      expect(cliente.pendencias).toHaveBeenLastCalledWith(90),
    );
    fireEvent.click(departamento!);
    fireEvent.click(screen.getByRole("option", { name: "Comercial" }));
    await waitFor(() =>
      expect(within(janela).getAllByRole("tab")[0]).toHaveTextContent("6"),
    );
    expect(
      within(janela).queryByRole("region", { name: "Férias vencidas" }),
    ).toBeNull();
    fireEvent.change(within(janela).getByLabelText("Buscar pendência"), {
      target: { value: "pessoa 4" },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: /Fim da experiência/ }),
    );
    expect(
      within(
        within(janela).getByRole("region", { name: "Fim da experiência" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(1);
  });

  it("Vencidas e Resolvidas: a aba troca a lista; na Resolvida o item reabre", async () => {
    const { cliente } = montar(DADOS, { pendencias: PENDENCIAS });
    const janela = await abrirPendencias();
    fireEvent.click(within(janela).getByRole("tab", { name: /Resolvidas/ }));
    const grupo = within(janela).getByRole("button", {
      name: /Reajuste salarial/,
    });
    fireEvent.click(grupo);
    const acoes = within(janela).getByRole("group", {
      name: "Ações: Reajuste salarial, Ana Teste",
    });
    fireEvent.click(within(acoes).getByRole("button", { name: "Reabrir" }));
    await waitFor(() =>
      expect(cliente.marcarPendencias).toHaveBeenCalledWith({
        acao: "reabrir",
        itens: [
          { tipo: "reajuste_12m", colaboradorId: "c1", data: "2026-12-03" },
        ],
      }),
    );
  });
});
