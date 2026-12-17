/**
 * T215 — módulo Férias e ausências na lista de Colaboradores, no desenho da
 * referência: quatro cartões, busca e filtros (Período, Tipo, Status), a
 * engrenagem das políticas, "Registrar ausência", a tabela com as ações e a
 * gaveta de cinco perguntas, com o resumo calculado pelo servidor.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, vi } from "vitest";
import { assentar, it } from "../../../test/itAssentado";
import { CartoesDeAusencias, FeriasEAusenciasAba } from "./FeriasEAusenciasAba";
import { RegistrarAusenciaGaveta } from "./RegistrarAusenciaGaveta";
import type {
  AusenciaApi,
  IndicadoresDeAusencias,
  ServicoDeAusencias,
} from "./tiposAusencia";
import { textoDaExclusao } from "./tiposAusencia";

const MARIA = {
  id: "11111111-1111-4111-8111-111111111111",
  nome: "Maria Teste Santos",
  cargo: "Analista de RH",
};

const INDICADORES: IndicadoresDeAusencias = {
  emFeriasAgora: 2,
  licencasEAfastamentos: 1,
  faltasEsteMes: 3,
  proximasFerias: 4,
  pendentes: 1,
  ausentesHoje: 2,
};

function ausencia(parcial: Partial<AusenciaApi> = {}): AusenciaApi {
  return {
    id: "a-1",
    colaborador: { ...MARIA, foto: null },
    tipo: "ferias",
    motivoAfastamento: null,
    inicio: "2027-01-05",
    fim: "2027-01-24",
    dias: 20,
    diasUteis: 14,
    diasVendidos: 0,
    periodoAquisitivo: { inicio: "2026-01-01", fim: "2026-12-31" },
    status: "aguardando_rh",
    observacao: null,
    registradoEm: "2026-11-23T12:00:00.000Z",
    decididoEm: null,
    ...parcial,
  };
}

function servicoFalso(itens: AusenciaApi[] = [ausencia()]): ServicoDeAusencias {
  return {
    listar: vi.fn(async () => ({
      itens,
      pagina: 1,
      tamanhoPagina: 20,
      total: itens.length,
      indicadores: INDICADORES,
    })),
    registrar: vi.fn(async (nova) =>
      ausencia({
        id: "a-nova",
        tipo: nova.tipo,
        inicio: nova.inicio,
        fim: nova.fim ?? null,
        status: nova.aprovada ? "aprovada" : "aguardando_rh",
      }),
    ),
    simular: vi.fn(async (c) => ({
      dias: 20,
      diasUteis: 14,
      volta: "2027-01-25",
      periodo:
        c.tipo === "ferias"
          ? { inicio: "2026-01-01", fim: "2026-12-31" }
          : null,
      saldoAntes: c.tipo === "ferias" ? 30 : null,
      saldoDepois: c.tipo === "ferias" ? 10 - (c.diasVendidos ?? 0) : null,
      maxVendaveis: 10,
      prazoAbono: "2026-12-16",
    })),
    aprovar: vi.fn(async (id) => ausencia({ id, status: "aprovada" })),
    recusar: vi.fn(async (id) => ausencia({ id, status: "recusada" })),
    cancelar: vi.fn(async (id) => ausencia({ id, status: "cancelada" })),
    alterar: vi.fn(async (id) => ausencia({ id })),
    excluir: vi.fn(async () => undefined),
    buscarPessoas: vi.fn(async () => [MARIA]),
  };
}

let servico: ServicoDeAusencias;
beforeEach(() => {
  servico = servicoFalso();
});

/** T226 — D3: responde a janela "Enviar o comunicado por e-mail…". */
async function responderComunicado(enviar: boolean) {
  const pergunta = await screen.findByRole("alertdialog", {
    name: "Enviar o comunicado por e-mail ao colaborador?",
  });
  fireEvent.click(
    within(pergunta).getByRole("button", {
      name: enviar ? "Enviar" : "Não enviar",
    }),
  );
  await assentar();
}

describe("T215 — Férias e ausências: como a referência (2026-11-26)", () => {
  it("cartões no singular com 1", () => {
    render(
      <CartoesDeAusencias
        indicadores={{
          ...INDICADORES,
          emFeriasAgora: 1,
          faltasEsteMes: 1,
        }}
      />,
    );
    expect(
      within(screen.getByRole("group", { name: "Em férias agora" })).getByText(
        "pessoa",
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("group", { name: "Faltas este mês" })).getByText(
        "registrada",
      ),
    ).toBeInTheDocument();
  });

  it("linha: foto (iniciais), ponto do tipo, datas curtas e dias úteis; Pendente; N registros", async () => {
    servico = servicoFalso([
      ausencia(),
      ausencia({
        id: "a-2",
        tipo: "day_off",
        inicio: "2026-11-30",
        fim: "2026-11-30",
        dias: 1,
        diasUteis: 1,
        status: "aprovada",
      }),
      ausencia({
        id: "a-3",
        tipo: "falta_sem_justificativa",
        inicio: "2026-12-31",
        fim: "2027-01-04",
        dias: 5,
        diasUteis: 2,
        status: "aprovada",
      }),
    ]);
    render(<FeriasEAusenciasAba servico={servico} podeRegistrar podeDecidir />);
    const tabela = await screen.findByRole("table", {
      name: "Férias e ausências",
    });
    const [, ferias, dayOff, falta] = within(tabela).getAllByRole("row");
    expect(ferias!.querySelector(".ausencias__avatar")).toHaveTextContent("MS");
    expect(ferias!.querySelector(".ausencias__ponto")).not.toBeNull();
    expect(ferias).toHaveTextContent("05/01 – 24/01/2027");
    expect(ferias).toHaveTextContent("14 dias úteis");
    expect(ferias).toHaveTextContent("Pendente");
    expect(dayOff).toHaveTextContent("Day off aniversário");
    expect(dayOff).toHaveTextContent("30/11/2026");
    expect(dayOff).toHaveTextContent("1 dia útil");
    expect(falta).toHaveTextContent("Falta injustificada");
    // Anos diferentes: as duas datas completas.
    expect(falta).toHaveTextContent("31/12/2026 – 04/01/2027");
    expect(screen.getByText("3 registros")).toBeInTheDocument();
  });
});

describe("T215 — Férias e ausências: cartões", () => {
  it("os quatro cartões, com os números do servidor", () => {
    render(<CartoesDeAusencias indicadores={INDICADORES} />);
    const esperado = [
      ["Em férias agora", "2", "pessoas"],
      ["Licenças e afastamentos", "1", "em andamento"],
      ["Faltas este mês", "3", "registradas"],
      ["Próximas férias", "4", "nos próximos 30 dias"],
    ] as const;
    for (const [titulo, numero, sufixo] of esperado) {
      const cartao = screen.getByRole("group", { name: titulo });
      expect(within(cartao).getByText(numero)).toBeInTheDocument();
      expect(within(cartao).getByText(sufixo)).toBeInTheDocument();
    }
  });
});

describe("T215 — Férias e ausências: lista", () => {
  function montar(
    props: Partial<Parameters<typeof FeriasEAusenciasAba>[0]> = {},
  ) {
    const onIndicadores = vi.fn();
    const onPoliticas = vi.fn();
    render(
      <FeriasEAusenciasAba
        servico={servico}
        podeRegistrar
        podeDecidir
        onIndicadores={onIndicadores}
        onPoliticas={onPoliticas}
        {...props}
      />,
    );
    return { onIndicadores, onPoliticas };
  }

  it("barra: busca, Período, Tipo, Status, engrenagem e Registrar ausência", async () => {
    const { onIndicadores, onPoliticas } = montar();
    await screen.findByRole("table", { name: "Férias e ausências" });
    expect(onIndicadores).toHaveBeenCalledWith(INDICADORES);
    expect(
      screen.getByRole("searchbox", { name: "Buscar colaborador" }),
    ).toBeInTheDocument();
    for (const nome of ["Período: Todos", "Tipo: Todos", "Status: Todos"]) {
      expect(screen.getByRole("button", { name: nome })).toBeInTheDocument();
    }
    fireEvent.click(
      screen.getByRole("button", { name: "Políticas de férias" }),
    );
    expect(onPoliticas).toHaveBeenCalledTimes(1);
    expect(
      screen.getAllByRole("button", { name: "Registrar ausência" }).length,
    ).toBeGreaterThan(0);
  });

  it.each([
    ["Período: Todos", "Em férias agora", { periodo: "em_ferias_agora" }],
    ["Tipo: Todos", "Licenças", { tipo: "licencas" }],
    ["Status: Todos", "Aguardando você", { status: "aguardando_voce" }],
  ] as const)(
    "o filtro %s → %s consulta o servidor",
    async (botao, opcao, consulta) => {
      montar();
      await screen.findByRole("table", { name: "Férias e ausências" });
      fireEvent.keyDown(screen.getByRole("button", { name: botao }), {
        key: "Enter",
      });
      fireEvent.click(
        await screen.findByRole("menuitemradio", { name: opcao }),
      );
      await waitFor(() =>
        expect(vi.mocked(servico.listar).mock.calls.at(-1)![0]).toMatchObject({
          ...consulta,
          pagina: 1,
        }),
      );
    },
  );

  it("busca por colaborador, pouco depois de digitar", async () => {
    montar();
    await screen.findByRole("table", { name: "Férias e ausências" });
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Buscar colaborador" }),
      { target: { value: "maria" } },
    );
    await waitFor(() =>
      expect(vi.mocked(servico.listar).mock.calls.at(-1)![0]).toMatchObject({
        busca: "maria",
      }),
    );
  });

  it("tabela: Colaborador, Tipo, Período, Status e Ações; aprovar relê", async () => {
    montar();
    const tabela = await screen.findByRole("table", {
      name: "Férias e ausências",
    });
    expect(
      within(tabela)
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["Colaborador", "Tipo", "Período", "Status", "Ações"]);
    const [, linha] = within(tabela).getAllByRole("row");
    expect(linha).toHaveTextContent("Maria Teste Santos");
    expect(linha).toHaveTextContent("Analista de RH");
    expect(linha).toHaveTextContent("Férias");
    expect(linha).toHaveTextContent("05/01 – 24/01/2027");
    expect(linha).toHaveTextContent("14 dias úteis");
    expect(linha).toHaveTextContent("Pendente");
    fireEvent.keyDown(
      within(linha!).getByRole("button", {
        name: "Ações da ausência de Maria Teste Santos",
      }),
      { key: "Enter" },
    );
    const menu = await screen.findByRole("menu");
    // Como a referência: o pendente se responde, edita ou exclui.
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Responder", "Editar", "Excluir"]);
    const leituras = vi.mocked(servico.listar).mock.calls.length;
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Responder" }));
    const janela = await screen.findByRole("dialog", {
      name: "Responder solicitação",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Aprovar pedido" }),
    );
    await responderComunicado(false);
    await waitFor(() =>
      expect(servico.aprovar).toHaveBeenCalledWith("a-1", undefined, false),
    );
    await waitFor(() =>
      expect(vi.mocked(servico.listar).mock.calls.length).toBeGreaterThan(
        leituras,
      ),
    );
    await assentar();
  });

  it("aprovada: Editar e Excluir (sem Responder nem Cancelar); excluir confirma", async () => {
    servico = servicoFalso([ausencia({ status: "aprovada" })]);
    montar();
    const tabela = await screen.findByRole("table", {
      name: "Férias e ausências",
    });
    fireEvent.keyDown(
      within(tabela).getByRole("button", { name: /^Ações da ausência/ }),
      { key: "Enter" },
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Editar", "Excluir"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Excluir" }));
    const confirma = await screen.findByRole("dialog", {
      name: "Excluir esta ausência?",
    });
    expect(confirma).toHaveTextContent(
      "As férias de Maria Teste Santos (05/01 – 24/01/2027) serão removidas do histórico e do calendário. Essa ação não pode ser desfeita.",
    );
    // T217 (R2-15) — confirmação destrutiva abre com o foco em Cancelar.
    await waitFor(() =>
      expect(
        within(confirma).getByRole("button", { name: "Cancelar" }),
      ).toHaveFocus(),
    );
    fireEvent.click(within(confirma).getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(servico.excluir).toHaveBeenCalledWith("a-1"));
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Ausência excluída.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });

  it("sem permissão de decidir: sem o ⋯", async () => {
    render(
      <FeriasEAusenciasAba
        servico={servico}
        podeRegistrar={false}
        podeDecidir={false}
      />,
    );
    const tabela = await screen.findByRole("table", {
      name: "Férias e ausências",
    });
    expect(
      within(tabela).queryByRole("button", { name: /^Ações da ausência/ }),
    ).toBeNull();
  });

  it("vazio: título, texto e o botão de registrar", async () => {
    servico = servicoFalso([]);
    montar();
    expect(
      await screen.findByText("Nenhuma ausência registrada"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Férias, licenças e faltas do time aparecem aqui assim que forem registradas.",
      ),
    ).toBeInTheDocument();
  });
});

describe("T215 — Registrar ausência (gaveta)", () => {
  function montarGaveta() {
    const onRegistrada = vi.fn();
    const onFechar = vi.fn();
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={onFechar}
        onRegistrada={onRegistrada}
      />,
    );
    return { onRegistrada, onFechar };
  }

  async function escolherMaria() {
    fireEvent.click(
      screen.getByRole("button", { name: "Escolher colaborador" }),
    );
    fireEvent.change(
      await screen.findByRole("searchbox", {
        name: "Buscar por nome ou cargo",
      }),
      { target: { value: "mar" } },
    );
    fireEvent.click(
      await screen.findByRole("option", { name: /Maria Teste Santos/ }),
    );
  }

  it("as cinco perguntas, os nove tipos e o botão travado até completar", () => {
    montarGaveta();
    const gaveta = screen.getByRole("dialog", { name: "Registrar ausência" });
    expect(
      within(gaveta).getByText("Responda as perguntas abaixo."),
    ).toBeInTheDocument();
    for (const pergunta of [
      "Quem vai se ausentar?",
      "Qual o tipo de ausência?",
      "Quando?",
      "Essa ausência já está aprovada?",
      "Quer deixar uma observação?",
    ]) {
      expect(within(gaveta).getByText(pergunta)).toBeInTheDocument();
    }
    expect(
      within(gaveta)
        .getAllByRole("radio")
        .slice(0, 9)
        .map((r) => r.textContent),
    ).toEqual([
      "Férias",
      "Licença médica",
      "Licença maternidade",
      "Licença paternidade",
      "Afastamento",
      "Falta justificada",
      "Falta sem justificativa",
      "Day off",
      "Home office",
    ]);
    expect(
      within(gaveta).getByRole("button", { name: "Registrar ausência" }),
    ).toBeDisabled();
  });

  async function feriasDaMaria(inicio: string, fim: string) {
    await escolherMaria();
    fireEvent.click(screen.getByRole("radio", { name: "Férias" }));
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: inicio },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: fim },
    });
  }

  it("Regras da CLT: os avisos do servidor aparecem e não travam o registro", async () => {
    const simular = vi.mocked(servico.simular);
    simular.mockImplementation(async () => ({
      dias: 3,
      diasUteis: 1,
      volta: "2026-12-07",
      periodo: { inicio: "2025-01-05", fim: "2026-01-04" },
      saldoAntes: 30,
      saldoDepois: 27,
      maxVendaveis: 10,
      prazoAbono: "2025-12-20",
      avisosClt: [
        {
          regra: "inicio_antes_de_descanso" as const,
          antesDe: "domingo" as const,
          dia: "2026-12-06",
        },
        { regra: "minimo_5" as const, dias: 3 },
        { regra: "ate_3_periodos" as const, ordem: 4 },
        { regra: "um_com_14" as const },
        { regra: "coletiva_minimo_10" as const, dias: 5 },
        {
          regra: "inicio_antes_de_descanso" as const,
          antesDe: "feriado" as const,
          dia: "2026-12-25",
        },
      ],
      periodosDisponiveis: [
        { inicio: "2025-01-05", fim: "2026-01-04", disponiveis: 30 },
      ],
    }));
    montarGaveta();
    await feriasDaMaria("2026-12-04", "2026-12-06");
    const regras = await screen.findByRole("note", { name: "Regras da CLT" });
    expect(
      within(regras)
        .getAllByRole("listitem")
        .map((l) => l.textContent),
    ).toEqual([
      "Início em 04/12, nos 2 dias antes de domingo (CLT art. 134, § 3º).",
      "3 dias corridos; a lei pede pelo menos 5 por período (CLT art. 134, § 1º).",
      "Seria o 4º período de férias deste período aquisitivo; a lei permite até 3 (CLT art. 134, § 1º).",
      "Nenhum período chegaria a 14 dias; a lei pede um com pelo menos 14 (CLT art. 134, § 1º).",
      "Férias coletivas de 5 dias corridos; a lei pede pelo menos 10 por período (CLT art. 139, § 1º).",
      "Início em 04/12, nos 2 dias antes do feriado de 25/12 (CLT art. 134, § 3º).",
    ]);
    // Com um período só, não há o que trocar.
    expect(screen.queryByRole("button", { name: "trocar" })).toBeNull();
  });

  it("trocar: escolhe outro período com saldo e a simulação desconta dele", async () => {
    const simular = vi.mocked(servico.simular);
    simular.mockImplementation(async (c) => ({
      dias: 20,
      diasUteis: 14,
      volta: "2027-01-25",
      periodo:
        c.periodoAquisitivoInicio === "2025-01-05"
          ? { inicio: "2025-01-05", fim: "2026-01-04" }
          : { inicio: "2024-01-05", fim: "2025-01-04" },
      saldoAntes: 30,
      saldoDepois: 10,
      maxVendaveis: 10,
      prazoAbono: "2025-12-20",
      avisosClt: [],
      periodosDisponiveis: [
        { inicio: "2024-01-05", fim: "2025-01-04", disponiveis: 12 },
        { inicio: "2025-01-05", fim: "2026-01-04", disponiveis: 30 },
      ],
    }));
    montarGaveta();
    await feriasDaMaria("2027-01-05", "2027-01-24");
    expect(
      await screen.findByText("Desconta do período 2024/2025 (automático)"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("note", { name: "Regras da CLT" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "trocar" }));
    const escolha = screen.getByRole("radiogroup", {
      name: "De que período descontar",
    });
    expect(
      within(escolha)
        .getAllByRole("radio")
        .map((r) => r.textContent),
    ).toEqual([
      "Período 2024/2025 · 05/01/2024 – 04/01/2025 · 12 dias",
      "Período 2025/2026 · 05/01/2025 – 04/01/2026 · 30 dias",
    ]);
    fireEvent.click(
      within(escolha).getByRole("radio", { name: /^Período 2025\/2026/ }),
    );
    await waitFor(() =>
      expect(simular).toHaveBeenLastCalledWith(
        expect.objectContaining({ periodoAquisitivoInicio: "2025-01-05" }),
        expect.anything(),
      ),
    );
    expect(
      await screen.findByText("Desconta do período 2025/2026 (escolhido)"),
    ).toBeInTheDocument();
  });

  it("São férias coletivas? (menos de 12 meses de casa, CLT art. 140): explica, simula e registra", async () => {
    const simular = vi.mocked(servico.simular);
    simular.mockImplementation(async (c) => ({
      dias: 10,
      diasUteis: 8,
      volta: "2026-12-10",
      periodo: c.feriasColetivas
        ? { inicio: "2026-02-16", fim: "2026-11-29" }
        : null,
      saldoAntes: c.feriasColetivas ? 23 : 0,
      saldoDepois: c.feriasColetivas ? 13 : -10,
      maxVendaveis: c.feriasColetivas ? 7 : 0,
      prazoAbono: null,
      avisosClt: [],
      periodosDisponiveis: [],
      podeSerColetiva: true,
      coletiva: c.feriasColetivas
        ? { dias: 23, novoPeriodo: "2026-11-30" }
        : null,
    }));
    const { onRegistrada } = montarGaveta();
    await feriasDaMaria("2026-11-30", "2026-12-09");
    expect(
      await screen.findByText(
        "Maria tem menos de 12 meses de casa. Na coletiva, a CLT (art. 140) dá férias proporcionais e recomeça o período aquisitivo.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("switch", { name: "São férias coletivas?" }),
    );
    expect(
      await screen.findByText(
        "Pela CLT (art. 140), Maria tira 23 dias proporcionais e começa um novo período aquisitivo em 30/11/2026.",
      ),
    ).toBeInTheDocument();
    expect(simular).toHaveBeenLastCalledWith(
      expect.objectContaining({ feriasColetivas: true }),
      expect.anything(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    await responderComunicado(true);
    await waitFor(() =>
      expect(servico.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          tipo: "ferias",
          comunicarPorEmail: true,
          feriasColetivas: true,
          periodoAquisitivoInicio: "2026-02-16",
        }),
      ),
    );
    await waitFor(() => expect(onRegistrada).toHaveBeenCalled());
    await assentar();
  });

  it("quem já tem 12 meses de casa não vê a pergunta da coletiva", async () => {
    montarGaveta();
    await feriasDaMaria("2027-01-05", "2027-01-24");
    await screen.findByText("20 dias de férias (14 dias úteis)");
    expect(
      screen.queryByRole("switch", { name: "São férias coletivas?" }),
    ).toBeNull();
  });

  it("fora da política: o quadro, o motivo obrigatório e 'Registrar mesmo assim'", async () => {
    const simular = vi.mocked(servico.simular);
    simular.mockImplementation(async () => ({
      dias: 4,
      diasUteis: 4,
      volta: "2026-12-04",
      periodo: { inicio: "2025-01-05", fim: "2026-01-04" },
      saldoAntes: 30,
      saldoDepois: 26,
      maxVendaveis: 10,
      prazoAbono: null,
      avisosClt: [],
      periodosDisponiveis: [],
      podeSerColetiva: false,
      coletiva: null,
      politica: {
        id: "p-1",
        nome: "Política do time",
        violacoes: [
          { regra: "antecedencia_minima" as const, dias: 4, minimo: 30 },
          { regra: "duracao_minima" as const, dias: 4, minimo: 10 },
          { regra: "volta_na_sexta" as const, dia: "2026-12-04" },
          {
            regra: "bloqueio" as const,
            nome: "Fechamento",
            inicio: "2026-12-20",
            fim: "2026-12-31",
          },
          { regra: "antecedencia_maxima" as const, meses: 7, maximo: 6 },
          { regra: "duracao_maxima" as const, dias: 25, maximo: 20 },
          { regra: "periodos_por_ano" as const, ordem: 3, maximo: 2 },
          { regra: "periodo_maior" as const, minimo: 14 },
          { regra: "intervalo" as const, dias: 9, minimo: 30 },
          {
            regra: "inicio_antes_de_descanso" as const,
            antesDe: "domingo" as const,
            dia: "2026-12-06",
          },
          { regra: "inicio_no_descanso" as const, dia: "2026-12-05" },
          { regra: "volta_na_vespera" as const, dia: "2026-12-24" },
          { regra: "alem_do_saldo" as const },
          { regra: "equipe" as const, fora: 2, maximo: 2 },
        ],
      },
    }));
    montarGaveta();
    await feriasDaMaria("2026-11-30", "2026-12-03");
    const quadro = await screen.findByRole("note", {
      name: "Fora da política Política do time",
    });
    expect(
      within(quadro)
        .getAllByRole("listitem")
        .map((l) => l.textContent),
    ).toEqual([
      "Pedido com 4 dias de antecedência; a política pede 30.",
      "4 dias corridos; a política pede pelo menos 10 por período.",
      "Volta numa sexta-feira (04/12); a política pede outro dia.",
      "Encosta no bloqueio Fechamento (20/12 a 31/12).",
      "Pedido com 7 meses de antecedência; a política aceita até 6.",
      "25 dias corridos; a política aceita até 20 por período.",
      "Seria o 3º período; a política aceita até 2.",
      "Nenhum período chegaria a 14 dias; a política pede um com pelo menos 14.",
      "9 dias desde as outras férias; a política pede 30 entre um período e outro.",
      "Início em 30/11, nos 2 dias antes de domingo; a política pede outro dia.",
      "Início num fim de semana ou feriado (05/12); a política pede outro dia.",
      "Volta na véspera de feriado (24/12); a política pede outro dia.",
      "Passa do saldo do período; a política não aceita.",
      "2 pessoas do mesmo departamento já estão fora nessas datas; a política aceita até 2.",
    ]);
    expect(
      within(quadro).getByText(
        "Dá para registrar mesmo assim, com o motivo abaixo.",
      ),
    ).toBeInTheDocument();
    const botao = screen.getByRole("button", { name: "Registrar mesmo assim" });
    expect(botao).toBeDisabled();
    const motivo = screen.getByLabelText("Por que registrar fora da política?");
    fireEvent.change(motivo, { target: { value: "   " } });
    expect(botao).toBeDisabled();
    fireEvent.change(motivo, { target: { value: " Combinado com a gestão " } });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    await responderComunicado(false);
    await waitFor(() =>
      expect(servico.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          comunicarPorEmail: false,
          motivoForaDaPolitica: "Combinado com a gestão",
        }),
      ),
    );
    await assentar();
  });

  it("dentro da política: sem quadro, sem a pergunta do motivo", async () => {
    vi.mocked(servico.simular).mockImplementation(async () => ({
      dias: 20,
      diasUteis: 14,
      volta: "2027-01-25",
      periodo: { inicio: "2026-01-01", fim: "2026-12-31" },
      saldoAntes: 30,
      saldoDepois: 10,
      maxVendaveis: 10,
      prazoAbono: null,
      politica: { id: "p-1", nome: "Política do time", violacoes: [] },
    }));
    montarGaveta();
    await feriasDaMaria("2027-01-05", "2027-01-24");
    await screen.findByText("20 dias de férias (14 dias úteis)");
    expect(
      screen.queryByRole("note", { name: /^Fora da política/ }),
    ).toBeNull();
    expect(
      screen.queryByLabelText("Por que registrar fora da política?"),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Registrar ausência" }),
    ).toBeInTheDocument();
  });

  it("férias: o resumo do servidor, a venda de dias e o registro", async () => {
    const { onRegistrada } = montarGaveta();
    await escolherMaria();
    expect(screen.getByText("Maria Teste Santos")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trocar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Férias" }));
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2027-01-24" },
    });
    expect(
      await screen.findByText("20 dias de férias (14 dias úteis)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Volta ao trabalho em 25/01/2027 · restam 10 dias de saldo",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Desconta do período 2026 (automático)"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("switch", { name: "Vender dias destas férias?" }),
    );
    fireEvent.change(screen.getByLabelText("Dias vendidos"), {
      target: { value: "10" },
    });
    expect(
      await screen.findByText(
        "20 dias de férias (14 dias úteis) + 10 vendidos",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pela CLT, dá para vender até 10 dias deste período (1/3 do direito).",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^Ainda não/ }));
    fireEvent.change(screen.getByLabelText("Observação"), {
      target: { value: "viagem" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    // T226 — D3: a janela pergunta; nada é gravado antes da resposta.
    await screen.findByRole("alertdialog");
    expect(servico.registrar).not.toHaveBeenCalled();
    await responderComunicado(true);
    await waitFor(() =>
      expect(servico.registrar).toHaveBeenCalledWith({
        colaboradorId: MARIA.id,
        tipo: "ferias",
        inicio: "2027-01-05",
        fim: "2027-01-24",
        diasVendidos: 10,
        periodoAquisitivoInicio: "2026-01-01",
        aprovada: false,
        observacao: "viagem",
        comunicarPorEmail: true,
      }),
    );
    await waitFor(() => expect(onRegistrada).toHaveBeenCalled());
    await assentar();
  });

  it("afastamento: motivo, sem data de volta e sem a pergunta de aprovação", async () => {
    montarGaveta();
    await escolherMaria();
    fireEvent.click(screen.getByRole("radio", { name: "Afastamento" }));
    expect(
      screen.getByText("Qual o motivo do afastamento?"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Essa ausência já está aprovada?")).toBeNull();
    fireEvent.click(
      screen.getByRole("radio", { name: /^Acidente de trabalho/ }),
    );
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2026-11-20" },
    });
    expect(
      screen.getByRole("radio", { name: /^Sem data de volta/ }),
    ).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    await waitFor(() =>
      expect(servico.registrar).toHaveBeenCalledWith({
        colaboradorId: MARIA.id,
        tipo: "afastamento",
        motivoAfastamento: "acidente_trabalho",
        inicio: "2026-11-20",
        aprovada: true,
      }),
    );
  });

  it("sobreposição recusada pelo servidor: diz o motivo e não fecha", async () => {
    vi.mocked(servico.registrar).mockRejectedValueOnce(
      Object.assign(new Error("Erro na requisição."), {
        status: 409,
        erros: [{ campo: "inicio", motivo: "sobreposicao" }],
      }),
    );
    const { onRegistrada } = montarGaveta();
    await escolherMaria();
    fireEvent.click(screen.getByRole("radio", { name: "Day off" }));
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2026-12-01" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2026-12-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    expect(
      await screen.findByText("Já existe uma ausência de Maria nessas datas."),
    ).toBeInTheDocument();
    expect(onRegistrada).not.toHaveBeenCalled();
  });
});

describe("T215 — Registrar ausência: anexo e regra de férias do vínculo", () => {
  const PESSOA = { id: MARIA.id, nome: MARIA.nome, cargo: MARIA.cargo };

  function montar(
    extra: Partial<{
      regraDeFerias: "calculada" | "sem_ferias" | "sem_regra";
    }> = {},
  ) {
    const onRegistrada = vi.fn();
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={onRegistrada}
        pessoaInicial={PESSOA}
        {...(extra.regraDeFerias ? { regraDeFerias: extra.regraDeFerias } : {})}
      />,
    );
    return { onRegistrada };
  }

  function preencherLicenca() {
    fireEvent.click(screen.getByRole("radio", { name: "Licença médica" }));
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2027-01-07" },
    });
  }

  const arquivo = (
    nome = "atestado.pdf",
    tamanho = 3,
    tipo = "application/pdf",
  ) => new File([new Uint8Array(tamanho)], nome, { type: tipo });

  it("anexar: o arquivo escolhido aparece, e vai depois do registro", async () => {
    const enviarAnexo = vi.fn(async () => undefined);
    servico = { ...servico, enviarAnexo };
    const { onRegistrada } = montar();
    preencherLicenca();
    expect(
      screen.getByRole("button", { name: "Anexar atestado ou documento" }),
    ).toBeInTheDocument();
    const campo = screen.getByLabelText("Arquivo do atestado ou documento");
    expect(campo.getAttribute("accept")).toBe(
      ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.heic,.heif",
    );
    const escolhido = arquivo();
    fireEvent.change(campo, { target: { files: [escolhido] } });
    expect(screen.getByText("atestado.pdf")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    await waitFor(() =>
      expect(enviarAnexo).toHaveBeenCalledWith("a-nova", escolhido),
    );
    await waitFor(() => expect(onRegistrada).toHaveBeenCalled());
    expect(onRegistrada.mock.calls[0]![1]).toBeUndefined();
  });

  it("tirar o arquivo antes de registrar: nada é anexado", async () => {
    const enviarAnexo = vi.fn(async () => undefined);
    servico = { ...servico, enviarAnexo };
    montar();
    preencherLicenca();
    fireEvent.change(
      screen.getByLabelText("Arquivo do atestado ou documento"),
      {
        target: { files: [arquivo()] },
      },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Tirar o arquivo atestado.pdf" }),
    );
    expect(screen.queryByText("atestado.pdf")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    await waitFor(() => expect(servico.registrar).toHaveBeenCalled());
    expect(enviarAnexo).not.toHaveBeenCalled();
  });

  it.each([
    [
      "formato fora da lista",
      arquivo("foto.gif", 3, "image/gif"),
      "Use PDF, JPG, PNG, WEBP, HEIC, DOC ou DOCX.",
    ],
    [
      "maior que 10 MB",
      arquivo("grande.pdf", 10 * 1024 * 1024 + 1),
      "O arquivo passa de 10 MB.",
    ],
  ])("%s: recusado na hora, sem anexar", (_r, escolhido, texto) => {
    servico = { ...servico, enviarAnexo: vi.fn(async () => undefined) };
    montar();
    preencherLicenca();
    fireEvent.change(
      screen.getByLabelText("Arquivo do atestado ou documento"),
      {
        target: { files: [escolhido] },
      },
    );
    expect(screen.getByText(texto)).toBeInTheDocument();
    expect(screen.queryByText(escolhido.name)).not.toBeInTheDocument();
  });

  it("o anexo falha depois do registro: a ausência fica, e o aviso diz o que fazer", async () => {
    servico = {
      ...servico,
      enviarAnexo: vi.fn(async () => {
        throw Object.assign(new Error("x"), {
          status: 422,
          codigo: "anexo_reprovado_antivirus",
        });
      }),
    };
    const { onRegistrada } = montar();
    preencherLicenca();
    fireEvent.change(
      screen.getByLabelText("Arquivo do atestado ou documento"),
      {
        target: { files: [arquivo()] },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    await waitFor(() => expect(onRegistrada).toHaveBeenCalled());
    expect(onRegistrada.mock.calls[0]![1]).toBe(
      "Ausência registrada, mas o anexo não foi enviado: o antivírus recusou o arquivo. Anexe outro arquivo pelo histórico.",
    );
  });

  it("PJ e Freelancer (sem férias): a opção Férias fica indisponível", () => {
    montar({ regraDeFerias: "sem_ferias" });
    const ferias = screen.getByRole("radio", { name: "Férias" });
    expect(ferias).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(ferias);
    expect(ferias).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByText("Este contrato não tem férias (PJ e Freelancer)."),
    ).toBeInTheDocument();
  });

  it("sem regra automática (Aprendiz): avisa que o saldo não é calculado e não oferece venda", async () => {
    servico = {
      ...servico,
      simular: vi.fn(async () => ({
        dias: 20,
        diasUteis: 14,
        volta: "2027-01-25",
        periodo: null,
        saldoAntes: null,
        saldoDepois: null,
        maxVendaveis: null,
        prazoAbono: null,
        regraDeFerias: "sem_regra" as const,
      })),
    };
    montar();
    fireEvent.click(screen.getByRole("radio", { name: "Férias" }));
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2027-01-24" },
    });
    expect(
      await screen.findByText(
        "Contrato sem regra automática de férias: o saldo não é calculado. Confira os dias antes de registrar.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: "Vender dias destas férias?" }),
    ).not.toBeInTheDocument();
  });

  it("pente fino: diz quanto passa do saldo e não oferece venda com limite zero", async () => {
    servico = {
      ...servico,
      simular: vi.fn(async () => ({
        dias: 10,
        diasUteis: 8,
        volta: "2026-12-17",
        periodo: null,
        saldoAntes: 0,
        saldoDepois: -10,
        maxVendaveis: 0,
        prazoAbono: null,
        regraDeFerias: "calculada" as const,
        politica: {
          id: "pol-1",
          nome: "Política teste",
          violacoes: [{ regra: "alem_do_saldo" as const }],
        },
      })),
    };
    montar();
    fireEvent.click(screen.getByRole("radio", { name: "Férias" }));
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2026-12-07" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2026-12-16" },
    });
    expect(
      await screen.findByText(
        "Volta ao trabalho em 17/12/2026 · passa 10 dias do saldo",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: "Vender dias destas férias?" }),
    ).not.toBeInTheDocument();
    // A CLT não deixa passar do saldo: a gaveta avisa antes e trava o botão;
    // a política não entra (não há "registrar mesmo assim").
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Esses dias passam do saldo de férias do período. Escolha menos dias.",
    );
    expect(screen.queryByText(/Fora da política/)).not.toBeInTheDocument();
    const gaveta = screen.getByRole("dialog", { name: "Registrar ausência" });
    expect(
      within(gaveta).getByRole("button", { name: "Registrar ausência" }),
    ).toBeDisabled();
  });
});

describe("T215 — resumo da gaveta no singular", () => {
  it("1 dia de day off (1 dia útil)", async () => {
    servico = {
      ...servicoFalso(),
      simular: vi.fn(async () => ({
        dias: 1,
        diasUteis: 1,
        volta: "2026-12-16",
        periodo: null,
        saldoAntes: null,
        saldoDepois: null,
        maxVendaveis: null,
        prazoAbono: null,
      })),
    };
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={vi.fn()}
        pessoaInicial={{ id: MARIA.id, nome: MARIA.nome, cargo: MARIA.cargo }}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Day off" }));
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2026-12-15" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2026-12-15" },
    });
    expect(
      await screen.findByText("1 dia de day off (1 dia útil)"),
    ).toBeInTheDocument();
  });
});

describe("T215 — correções da revisão (gaveta e lista)", () => {
  const simulacaoDeFerias = (extra: Record<string, unknown> = {}) => ({
    dias: 20,
    diasUteis: 14,
    volta: "2027-01-25",
    periodo: { inicio: "2026-01-01", fim: "2026-12-31" },
    saldoAntes: 30,
    saldoDepois: 10,
    maxVendaveis: 10,
    prazoAbono: null,
    regraDeFerias: "calculada" as const,
    ...extra,
  });

  function montarEdicao(editando: AusenciaApi) {
    const onAlterada = vi.fn();
    render(
      <RegistrarAusenciaGaveta
        aberta
        editando={editando}
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={vi.fn()}
        onAlterada={onAlterada}
      />,
    );
    return { onAlterada };
  }

  const simulacaoDeFalta = (extra: Record<string, unknown> = {}) => ({
    dias: 1,
    diasUteis: 1,
    volta: "2026-08-06",
    periodo: null,
    saldoAntes: null,
    saldoDepois: null,
    maxVendaveis: 0,
    prazoAbono: null,
    descontoDaFalta: {
      dias: ["2026-08-05"],
      descansos: [{ inicio: "2026-08-03", fim: "2026-08-09", feriados: [] }],
      folhasFechadas: [],
      ...extra,
    },
  });

  it("falta sem justificativa: desconta por padrão, com o descanso; dá para tirar", async () => {
    vi.mocked(servico.simular).mockResolvedValue(simulacaoDeFalta());
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={vi.fn()}
        pessoaInicial={MARIA}
        tipoInicial="falta_sem_justificativa"
      />,
    );
    for (const rotulo of ["Primeiro dia", "Último dia"])
      fireEvent.change(screen.getByLabelText(rotulo), {
        target: { value: "2026-08-05" },
      });
    const chave = await screen.findByRole("switch", {
      name: "Descontar na folha?",
    });
    expect(chave).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByText(
        "Entra na folha do mês: 1 dia de falta e 1 dia de descanso, cada dia a 1/30 do salário.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /Descontar também o descanso da semana/,
      }),
    );
    expect(
      screen.getByText(
        "Entra na folha do mês: 1 dia de falta, a 1/30 do salário.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(chave);
    expect(
      screen.getByText("A falta fica registrada, sem desconto no salário."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /DSR/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    await waitFor(() =>
      expect(servico.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          tipo: "falta_sem_justificativa",
          descontarNaFolha: false,
          descontarDsr: false,
        }),
      ),
    );
  });

  it("editar falta: as respostas gravadas voltam; folha fechada e feriado aparecem", async () => {
    vi.mocked(servico.simular).mockResolvedValue(
      simulacaoDeFalta({
        descansos: [
          {
            inicio: "2026-08-03",
            fim: "2026-08-09",
            feriados: ["2026-08-06"],
          },
        ],
        folhasFechadas: ["2026-08"],
      }),
    );
    const { onAlterada } = montarEdicao(
      ausencia({
        tipo: "falta_sem_justificativa",
        inicio: "2026-08-05",
        fim: "2026-08-05",
        status: "aprovada",
        desconto: { naFolha: true, dsr: false },
      }),
    );
    const dsr = await screen.findByRole("checkbox", {
      name: /Descontar também o descanso da semana/,
    });
    expect(dsr).not.toBeChecked();
    expect(screen.getByText(/com o feriado de 06\/08/)).toBeInTheDocument();
    expect(
      screen.getByText(/A folha de agosto de 2026 já está fechada/),
    ).toBeInTheDocument();
    const salvar = screen.getByRole("button", { name: "Salvar alterações" });
    expect(salvar).toBeDisabled();
    fireEvent.click(dsr);
    expect(
      screen.getByText(/1 dia de falta e 2 dias de descanso/),
    ).toBeInTheDocument();
    fireEvent.click(salvar);
    await waitFor(() => expect(onAlterada).toHaveBeenCalled());
    expect(servico.alterar).toHaveBeenCalledWith(
      "a-1",
      expect.objectContaining({ descontarNaFolha: true, descontarDsr: true }),
    );
  });

  it("editar coletiva fora da política: a coletiva e o motivo vêm da ausência e vão no salvar", async () => {
    vi.mocked(servico.simular).mockImplementation(async (c) =>
      simulacaoDeFerias({
        podeSerColetiva: true,
        coletiva: c.feriasColetivas
          ? { dias: 23, novoPeriodo: "2027-01-05" }
          : null,
        politica: {
          id: "p-1",
          nome: "Política do time",
          violacoes: [{ regra: "antecedencia_minima", dias: 4, minimo: 30 }],
        },
      }),
    );
    const { onAlterada } = montarEdicao(
      ausencia({
        status: "aprovada",
        feriasColetivas: true,
        motivoForaDaPolitica: "Combinado com a gestão",
      }),
    );
    const coletiva = await screen.findByRole("switch", {
      name: "São férias coletivas?",
    });
    expect(coletiva).toHaveAttribute("aria-checked", "true");
    await waitFor(() =>
      expect(servico.simular).toHaveBeenLastCalledWith(
        expect.objectContaining({ feriasColetivas: true, ignorar: "a-1" }),
        expect.anything(),
      ),
    );
    expect(
      screen.getByLabelText("Por que registrar fora da política?"),
    ).toHaveValue("Combinado com a gestão");
    fireEvent.change(screen.getByLabelText("Observação"), {
      target: { value: "nova observação" },
    });
    const salvar = screen.getByRole("button", { name: "Salvar alterações" });
    await waitFor(() => expect(salvar).toBeEnabled());
    fireEvent.click(salvar);
    await waitFor(() =>
      expect(servico.alterar).toHaveBeenCalledWith(
        "a-1",
        expect.objectContaining({
          feriasColetivas: true,
          motivoForaDaPolitica: "Combinado com a gestão",
          observacao: "nova observação",
        }),
      ),
    );
    await waitFor(() => expect(onAlterada).toHaveBeenCalled());
  });

  it("venda em frações: diz quanto ainda dá para vender no período", async () => {
    vi.mocked(servico.simular).mockImplementation(async () =>
      simulacaoDeFerias({ maxVendaveis: 4, vendidosNoPeriodo: 6 }),
    );
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={vi.fn()}
        pessoaInicial={MARIA}
        tipoInicial="ferias"
      />,
    );
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2027-01-24" },
    });
    expect(
      await screen.findByText(
        "Abono pecuniário: Maria pode trocar até 4 dias por dinheiro (CLT art. 143, 1/3 das férias). Já foram vendidos 6 dias neste período.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("switch", { name: "Vender dias destas férias?" }),
    );
    expect(
      screen.getByText(
        "Pela CLT, dá para vender até 4 dias deste período (1/3 do direito, menos 6 dias já vendidos).",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Dias vendidos")).toHaveAttribute("max", "4");
  });

  it("venda no limite: sem a pergunta, com o porquê", async () => {
    vi.mocked(servico.simular).mockImplementation(async () =>
      simulacaoDeFerias({ maxVendaveis: 0, vendidosNoPeriodo: 10 }),
    );
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={vi.fn()}
        pessoaInicial={MARIA}
        tipoInicial="ferias"
      />,
    );
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2027-01-24" },
    });
    expect(
      await screen.findByText(
        "A venda deste período já chegou ao limite: 10 dias vendidos.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: "Vender dias destas férias?" }),
    ).toBeNull();
  });

  it("plurais: + 1 vendido e até 1 dia", async () => {
    vi.mocked(servico.simular).mockImplementation(async () =>
      simulacaoDeFerias({ maxVendaveis: 1 }),
    );
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={vi.fn()}
        pessoaInicial={MARIA}
        tipoInicial="ferias"
      />,
    );
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2027-01-24" },
    });
    expect(
      await screen.findByText(
        "Abono pecuniário: Maria pode trocar até 1 dia por dinheiro (CLT art. 143, 1/3 das férias).",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("switch", { name: "Vender dias destas férias?" }),
    );
    fireEvent.change(screen.getByLabelText("Dias vendidos"), {
      target: { value: "1" },
    });
    expect(
      await screen.findByText("20 dias de férias (14 dias úteis) + 1 vendido"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pela CLT, dá para vender até 1 dia deste período (1/3 do direito).",
      ),
    ).toBeInTheDocument();
  });

  it("período vencido: o aviso de pagamento em dobro nas Regras da CLT", async () => {
    vi.mocked(servico.simular).mockImplementation(async () =>
      simulacaoDeFerias({
        avisosClt: [
          {
            regra: "pagamento_em_dobro",
            dias: 20,
            prazoGozo: "2026-12-31",
          },
        ],
      }),
    );
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={vi.fn()}
        pessoaInicial={MARIA}
        tipoInicial="ferias"
      />,
    );
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2027-01-24" },
    });
    const regras = await screen.findByRole("note", { name: "Regras da CLT" });
    expect(regras).toHaveTextContent(
      "20 dias depois do prazo de gozo (31/12/2026): pagamento em dobro (CLT art. 137).",
    );
  });

  it("recusas novas do servidor, na voz da tela", async () => {
    vi.mocked(servico.registrar).mockRejectedValueOnce({
      status: 422,
      erros: [{ campo: "inicio", motivo: "antes_da_admissao" }],
    });
    render(
      <RegistrarAusenciaGaveta
        aberta
        servico={servico}
        onFechar={vi.fn()}
        onRegistrada={vi.fn()}
        pessoaInicial={MARIA}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Day off" }));
    fireEvent.change(screen.getByLabelText("Primeiro dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.change(screen.getByLabelText("Último dia"), {
      target: { value: "2027-01-05" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Registrar ausência" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A ausência não pode começar antes da admissão de Maria.",
    );
  });

  it("excluir coletiva: o texto diz que o período volta a contar como antes", () => {
    expect(
      textoDaExclusao(
        ausencia({ feriasColetivas: true }),
        "Maria Teste Santos",
      ),
    ).toBe(
      "As férias de Maria Teste Santos (05/01 – 24/01/2027) serão removidas do histórico e do calendário, e o novo período aquisitivo que a coletiva abriu é desfeito. Essa ação não pode ser desfeita.",
    );
  });

  it("lista: ajuste sugerido mostra a sugestão e tem Responder", async () => {
    servico = servicoFalso([
      ausencia({
        status: "ajuste_sugerido",
        sugestao: { inicio: "2027-01-12", fim: "2027-01-31" },
      }),
    ]);
    render(<FeriasEAusenciasAba servico={servico} podeRegistrar podeDecidir />);
    expect(
      await screen.findByText("Sugerido: 12/01 – 31/01/2027"),
    ).toBeInTheDocument();
    fireEvent.pointerDown(
      screen.getByRole("button", {
        name: "Ações da ausência de Maria Teste Santos",
      }),
      { button: 0, ctrlKey: false },
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).getByRole("menuitem", { name: "Responder" }),
    ).toBeInTheDocument();
  });
});
