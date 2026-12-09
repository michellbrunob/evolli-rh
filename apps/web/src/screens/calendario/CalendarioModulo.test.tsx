/**
 * T234 — tela do Calendário do RH (fatia 1): cabeçalho com Pendências e o
 * botão dividido, barra do período, camadas e filtro com fichas, Mês (linhas,
 * "+N eventos", feriado, hoje), Lista (resumo, grupos, Agora, celular
 * compacto), janela do Dia (números, limite, subtela Fora com CSV) e os
 * estados (esqueleto, erro com Tentar de novo, sem colaboradores, só
 * leitura). Cliente falso e dados sintéticos; relógio fixo em 07/12/2026.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeriodoDoCalendarioApi } from "../../api/calendarioClient";
import {
  definirLarguraDaJanela,
  redefinirLarguraDaJanela,
} from "../../test/viewport";
import { MENSAGEM_EXPORTACAO_NAO_REGISTRADA } from "../../api/exportacoesClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../test/registroDeExportacao";
import { baixarArquivo } from "../dashboard/exportacao";
import {
  aniversario,
  clienteFalso,
  evento,
  fora,
  periodo,
  prazo,
} from "./calendarioDeTeste";
import { CalendarioModulo, type AcoesDoCalendario } from "./CalendarioModulo";
import { ESPERA_PARA_SALVAR_MS } from "./usePreferenciasDoCalendario";

vi.mock("../dashboard/exportacao", async () => {
  const real = await vi.importActual<typeof import("../dashboard/exportacao")>(
    "../dashboard/exportacao",
  );
  return { ...real, baixarArquivo: vi.fn() };
});

/** 07/12/2026, 10:00 em São Paulo. */
const agora = () => new Date("2026-12-07T13:00:00Z");

const DEZEMBRO = periodo({
  campanhas: [{ mes: 12, titulo: "Dezembro Teste · campanha" }],
  eventos: [
    ...Array.from({ length: 6 }, (_, i) =>
      evento({
        id: `r${i}`,
        chave: `r${i}`,
        data: "2026-12-10",
        inicio: `0${i + 1}:00`,
        fim: `0${i + 2}:00`,
        titulo: `Reunião ${i + 1}`,
      }),
    ),
    evento({
      id: "orc",
      chave: "orc",
      data: "2026-12-07",
      inicio: "09:00",
      fim: "09:30",
      titulo: "Revisão do orçamento",
      local: "Sala 2",
    }),
    evento({
      id: "tarde",
      chave: "tarde",
      data: "2026-12-07",
      inicio: "15:00",
      fim: "16:00",
      titulo: "Integração de novos",
      visibilidade: "privado",
    }),
  ],
  fora: [
    fora({ colaboradorId: "c1", nome: "Ana Teste", departamento: "Comercial" }),
    fora({
      colaboradorId: "c2",
      nome: "Bia Exemplo",
      departamento: "Comercial",
      tipo: "licenca_medica",
      grupo: "licenca",
    }),
    fora({
      colaboradorId: "c3",
      nome: "Caio Modelo",
      departamento: "Operações",
    }),
  ],
  prazos: [prazo({ data: "2026-12-07" })],
  aniversarios: [aniversario({ data: "2026-12-08" })],
  feriados: [
    { data: "2026-12-25", nome: "Natal", tipo: "nacional", unidades: [] },
  ],
  dp: [
    {
      id: "fgts",
      data: "2026-12-18",
      titulo: "FGTS Digital",
      descricao: "Guia do mês",
      detalhes: ["Recolher o FGTS do mês anterior."],
    },
  ],
});

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(baixarArquivo).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  act(() => redefinirLarguraDaJanela());
});

function montar(
  dados: Parameters<typeof clienteFalso>[0] = DEZEMBRO,
  acoes: AcoesDoCalendario = {},
  extra: Partial<Parameters<typeof CalendarioModulo>[0]> = {},
) {
  const cliente = clienteFalso(dados);
  const r = render(
    <CalendarioModulo
      cliente={cliente}
      empresaId="emp-1"
      agora={agora}
      acoes={acoes}
      {...extra}
    />,
  );
  return { cliente, ...r };
}

const celula = (dia: string) =>
  document.querySelector<HTMLElement>(`td[data-dia="${dia}"]`)!;

describe("T234 — Mês, cabeçalho e barra do período", () => {
  it("esqueleto enquanto carrega; depois a grade do mês com o resumo", async () => {
    let soltar: (p: PeriodoDoCalendarioApi) => void = () => undefined;
    const { cliente } = montar(
      () => new Promise<PeriodoDoCalendarioApi>((r) => (soltar = r)),
    );
    expect(
      screen.getByRole("status", { name: "Carregando o calendário" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(cliente.periodo).toHaveBeenCalledWith("2026-11-29", "2027-01-02"),
    );
    await act(async () => soltar(DEZEMBRO));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Calendário",
    );
    expect(
      screen.getByRole("heading", { name: "Dezembro de 2026" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 – 31 de dezembro · 22 dias úteis"),
    ).toBeInTheDocument();
    // A campanha do mês, com ícone e o nome lido por leitor de tela.
    expect(
      screen.getByText("Dezembro Teste · campanha").closest("span"),
    ).toHaveTextContent("Campanha do mês: Dezembro Teste · campanha");
  });

  it("célula: '+N eventos', feriado com nome, hoje em destaque, dias de fora do mês", async () => {
    montar();
    await screen.findByRole("table");
    const dez10 = celula("2026-12-10");
    expect(within(dez10).getAllByRole("listitem")).toHaveLength(5);
    // 6 reuniões + a linha Fora: 3 reuniões, "+3 eventos" e Fora 3.
    expect(within(dez10).getByText("+3 eventos")).toBeInTheDocument();
    expect(within(dez10).getByText("Fora 3")).toBeInTheDocument();
    expect(celula("2026-12-25")).toHaveClass("calendario-mes__dia--feriado");
    expect(within(celula("2026-12-25")).getByText("Natal")).toBeInTheDocument();
    expect(
      within(celula("2026-12-07")).getByRole("button", { name: /hoje/ }),
    ).toHaveAttribute("aria-current", "date");
    expect(celula("2026-11-29")).toHaveClass(
      "calendario-mes__dia--fora-do-mes",
    );
    expect(celula("2026-12-12")).toHaveClass(
      "calendario-mes__dia--fim-de-semana",
    );
    // Fora com várias pessoas: "Fora N".
    expect(
      within(celula("2026-12-07")).getByText("Fora 3"),
    ).toBeInTheDocument();
  });

  it("quem edita: clicar na célula abre a criação rápida no dia; o número abre o dia", async () => {
    montar();
    await screen.findByRole("table");
    fireEvent.click(celula("2026-12-15"));
    const rapida = screen.getByRole("dialog", { name: "Novo evento" });
    expect(within(rapida).getByLabelText(/^Data/)).toHaveValue("2026-12-15");
    fireEvent.click(
      within(celula("2026-12-15")).getByRole("button", {
        name: /^Abrir o dia/,
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Terça, 15 de dezembro" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Novo evento" })).toBeNull();
  });

  it("só leitura: aviso, sem Novo evento, e a célula abre o dia", async () => {
    montar(periodo({ ...DEZEMBRO, podeEditar: false }));
    await screen.findByRole("table");
    expect(screen.getByRole("note")).toHaveTextContent("Só leitura");
    expect(screen.queryByRole("button", { name: /Novo evento/ })).toBeNull();
    fireEvent.click(celula("2026-12-15"));
    expect(
      await screen.findByRole("dialog", { name: "Terça, 15 de dezembro" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Novo evento" })).toBeNull();
  });

  it("Pendências mostra as vencidas não resolvidas; o botão dividido oferece os cinco itens", async () => {
    montar();
    await screen.findByRole("table");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /^Pendências/ }),
      ).toHaveAccessibleName("Pendências (2 vencidas)"),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Novo evento/ }));
    const janela = await screen.findByRole("dialog", { name: "Novo evento" });
    expect(
      within(janela).getByRole("radio", { name: "Reunião" }),
    ).toBeChecked();
    expect(within(janela).getByLabelText(/^Data/)).toHaveValue("2026-12-07");
    fireEvent.click(within(janela).getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Novo evento" })).toBeNull(),
    );
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Mais opções de criação" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Reunião", "Evento", "Tarefa", "Registrar ausência", "Feriado"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Tarefa" }));
    const tarefa = await screen.findByRole("dialog", { name: "Novo evento" });
    expect(within(tarefa).getByRole("radio", { name: "Tarefa" })).toBeChecked();
    expect(within(tarefa).getByLabelText(/^Prazo/)).toHaveValue("2026-12-07");
  });

  it("anterior, próximo e Hoje trocam o mês pedido ao servidor", async () => {
    const { cliente } = montar();
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Próximo período" }));
    await screen.findByRole("heading", { name: "Janeiro de 2027" });
    expect(cliente.periodo).toHaveBeenLastCalledWith(
      "2026-12-27",
      "2027-02-06",
    );
    fireEvent.click(screen.getByRole("button", { name: "Hoje" }));
    await screen.findByRole("heading", { name: "Dezembro de 2026" });
  });

  it("Semana e Ausências abrem as visões delas, na mesma janela de datas", async () => {
    const { cliente } = montar();
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("radio", { name: "Semana" }));
    expect(
      await screen.findByRole("heading", {
        name: "6 – 12 de dezembro de 2026",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("GMT-3")).toBeInTheDocument();
    expect(cliente.periodo).toHaveBeenLastCalledWith(
      "2026-12-06",
      "2026-12-12",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Ausências" }));
    expect(
      await screen.findByRole("heading", {
        name: "Ausências · dezembro de 2026",
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("rowheader", { name: "Fora no dia" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Em desenvolvimento" }),
    ).toBeNull();
  });
});

describe("T234 — camadas, filtro, busca e preferências", () => {
  it("desligar Ausências tira a linha Fora; guarda no navegador e grava no servidor 2 s depois", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { cliente } = montar();
    await screen.findByRole("table");
    const chave = screen.getByRole("switch", { name: "Ausências" });
    expect(chave).toHaveAttribute("aria-checked", "true");
    fireEvent.click(chave);
    expect(chave).toHaveAttribute("aria-checked", "false");
    expect(within(celula("2026-12-07")).queryByText("Fora 3")).toBeNull();
    expect(
      JSON.parse(
        window.localStorage.getItem("evolli:calendario:preferencias:emp-1")!,
      ).camadas,
    ).not.toContain("ausencias");
    expect(cliente.salvarPreferencias).not.toHaveBeenCalled();
    // Antes dos 2 s, nada vai ao servidor.
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(cliente.salvarPreferencias).not.toHaveBeenCalled();
    expect(ESPERA_PARA_SALVAR_MS).toBe(2000);
    await act(async () => {
      vi.advanceTimersByTime(ESPERA_PARA_SALVAR_MS - 1500);
    });
    expect(cliente.salvarPreferencias).toHaveBeenCalledTimes(1);
    expect(cliente.salvarPreferencias.mock.calls[0]![0]).toMatchObject({
      visao: "mes",
      camadas: ["agenda", "prazos", "aniversarios", "dp", "datas"],
    });
  });

  it("preferências do servidor valem ao abrir", async () => {
    const cliente = clienteFalso(DEZEMBRO);
    cliente.preferencias.mockResolvedValue({
      visao: "lista",
      camadas: ["agenda"],
      fimDeSemana: "auto",
      inicioSemana: 1,
    } as never);
    render(
      <CalendarioModulo cliente={cliente} empresaId="emp-1" agora={agora} />,
    );
    expect(
      await screen.findByRole("heading", { name: "A partir de hoje" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Prazos" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("Filtrar por departamento vira ficha removível com contador", async () => {
    montar();
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: /^Filtrar/ }));
    const janela = await screen.findByRole("dialog", {
      name: "Filtrar o calendário",
    });
    expect(within(janela).getByText("4 ativos")).toBeInTheDocument();
    fireEvent.click(
      within(janela).getByRole("checkbox", { name: /Comercial/ }),
    );
    fireEvent.click(within(janela).getByRole("checkbox", { name: /Só eu/ }));
    fireEvent.click(
      within(janela).getByRole("button", { name: "Aplicar filtros" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      screen.getByRole("button", { name: /^Filtrar/ }),
    ).toHaveAccessibleName("Filtrar (2 filtros ativos)");
    // Comercial: 2 das 3 pessoas fora no dia 7.
    expect(
      within(celula("2026-12-07")).getByText("Fora 2"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Remover o filtro Comercial" }),
    );
    expect(
      within(celula("2026-12-07")).getByText("Fora 3"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.queryByRole("group", { name: "Filtros ativos" })).toBeNull();
  });

  it("busca abre no lugar do botão, filtra sem acento; Esc limpa e fecha", async () => {
    montar();
    await screen.findByRole("table");
    fireEvent.click(
      screen.getByRole("button", { name: "Buscar no calendário" }),
    );
    const campo = screen.getByRole("searchbox", {
      name: "Buscar no calendário",
    });
    expect(campo).toHaveFocus();
    fireEvent.change(campo, { target: { value: "ORCAMENTO" } });
    expect(
      within(celula("2026-12-07")).getByText("Revisão do orçamento"),
    ).toBeInTheDocument();
    expect(within(celula("2026-12-07")).queryByText("Fora 3")).toBeNull();
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(
      within(celula("2026-12-07")).getByText("Fora 3"),
    ).toBeInTheDocument();
  });
});

describe("T234 — Lista (R-07)", () => {
  it("30 dias a partir de hoje, resumo por dia, grupo Fora que abre e a linha Agora", async () => {
    const { cliente } = montar();
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("radio", { name: "Lista" }));
    await screen.findByRole("heading", { name: "A partir de hoje" });
    expect(cliente.periodo).toHaveBeenLastCalledWith(
      "2026-12-07",
      "2027-01-05",
    );
    expect(screen.getByText("Próximos 30 dias")).toBeInTheDocument();
    // Fora do Mês a campanha continua na barra.
    expect(screen.getByText("Dezembro Teste · campanha")).toBeInTheDocument();
    const bloco = screen
      .getByRole("button", { name: /Segunda, 7 de dezembro/ })
      .closest("tbody")!;
    expect(
      within(bloco).getByText("2 eventos · 3 fora · 1 prazo"),
    ).toBeInTheDocument();
    // 10:00: a reunião das 9h já passou; Agora fica antes das 15h.
    const linhas = within(bloco).getAllByRole("row");
    const indice = (texto: string) =>
      linhas.findIndex((l) => l.textContent?.includes(texto));
    expect(indice("Agora · 10:00")).toBeGreaterThan(
      indice("Revisão do orçamento"),
    );
    expect(indice("Agora · 10:00")).toBeLessThan(indice("Integração de novos"));
    expect(linhas[indice("Revisão do orçamento")]).toHaveClass(
      "calendario-lista__evento--passado",
    );
    const grupoFora = within(bloco).getByRole("button", { name: "3 fora" });
    expect(grupoFora).toHaveAttribute("aria-expanded", "false");
    expect(within(bloco).queryByText("Bia Exemplo")).toBeNull();
    fireEvent.click(grupoFora);
    expect(grupoFora).toHaveAttribute("aria-expanded", "true");
    expect(within(bloco).getByText("Bia Exemplo")).toBeInTheDocument();
    expect(
      screen.getAllByRole("columnheader").map((c) => c.textContent),
    ).toEqual(["Horário", "Item", "Quem vê", "Onde", "Pessoas"]);
  });

  it("celular (375 px): sempre a Lista, compacta, sem seletor de visão", async () => {
    act(() => definirLarguraDaJanela(375));
    montar();
    await screen.findByRole("heading", { name: "A partir de hoje" });
    expect(
      screen.queryByRole("radiogroup", { name: "Visão do calendário" }),
    ).toBeNull();
    await screen.findByRole("table");
    // T234 — sem o cabeçalho Horário · Item no celular.
    expect(screen.queryAllByRole("columnheader")).toEqual([]);
  });

  it("celular: o bloco de hoje sempre aparece, mesmo sem nada", async () => {
    act(() => definirLarguraDaJanela(375));
    montar(periodo());
    expect(await screen.findByText("Hoje")).toBeInTheDocument();
    expect(screen.getByText("Nada marcado para hoje.")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Nada nos próximos 30 dias" }),
    ).toBeNull();
  });

  it("vazio: convite para ligar camadas e criar evento", async () => {
    montar(periodo());
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("switch", { name: "Prazos" }));
    fireEvent.click(screen.getByRole("radio", { name: "Lista" }));
    expect(
      await screen.findByRole("heading", { name: "Nada nos próximos 30 dias" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Ligar todas as camadas" }),
    );
    expect(screen.getByRole("switch", { name: "Prazos" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(
      within(
        screen.getByRole("heading", { name: "Nada nos próximos 30 dias" })
          .parentElement!,
      ).getByRole("button", { name: /Novo evento/ }),
    );
    const janela = await screen.findByRole("dialog", { name: "Novo evento" });
    expect(within(janela).getByLabelText(/^Data/)).toHaveValue("2026-12-07");
  });
});

describe("T234 — janela do Dia (R-09)", () => {
  it("números, Agenda com Agora, quem está fora com limite e a subtela Fora com CSV", async () => {
    montar();
    await screen.findByRole("table");
    fireEvent.click(
      within(celula("2026-12-07")).getByRole("button", {
        name: /^Abrir o dia/,
      }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Segunda, 7 de dezembro",
    });
    expect(within(janela).getByText("Hoje")).toBeInTheDocument();
    const numeros = within(janela).getAllByRole("definition");
    expect(numeros.map((n) => n.textContent)).toEqual(["2", "3 de 14", "1"]);
    expect(within(janela).getByText("Agora · 10:00")).toBeInTheDocument();
    // Comercial: 2 de 4 (50% > 30%).
    const comercial = within(janela).getByText("Comercial").closest("li")!;
    expect(within(comercial).getByText("2 de 4")).toBeInTheDocument();
    expect(within(comercial).getByText("Acima do limite")).toBeInTheDocument();
    const operacoes = within(janela).getByText("Operações").closest("li")!;
    expect(within(operacoes).queryByText("Acima do limite")).toBeNull();

    fireEvent.click(
      within(janela).getByRole("button", { name: "Ver as 3 pessoas" }),
    );
    const fora = await screen.findByRole("dialog", {
      name: "Quem está fora · Segunda, 7 de dezembro",
    });
    expect(
      within(fora).getByRole("button", { name: /Atestado e licença/ }),
    ).toHaveTextContent("1");
    fireEvent.change(
      within(fora).getByRole("searchbox", {
        name: "Buscar pessoa ou departamento",
      }),
      { target: { value: "operacoes" } },
    );
    expect(within(fora).getByText("Caio Modelo")).toBeInTheDocument();
    expect(within(fora).queryByText("Ana Teste")).toBeNull();
    fireEvent.click(
      within(fora).getByRole("button", { name: /Exportar lista/ }),
    );
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalledTimes(1));
    esperarRegistroAntesDe(baixarArquivo, "calendario");
    const [csv, nome] = vi.mocked(baixarArquivo).mock.calls[0]!;
    expect(nome).toBe("fora-2026-12-07.csv");
    expect(String(csv).charCodeAt(0)).toBe(0xfeff);
    expect(String(csv)).toContain(
      "Bia Exemplo;Analista;Comercial;Licença médica",
    );
    fireEvent.click(
      within(fora).getByRole("button", { name: "Voltar ao dia" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Segunda, 7 de dezembro" }),
    ).toBeInTheDocument();
  });

  it("Exportar lista sem registro na trilha: o CSV não sai e a tela avisa (R-227)", async () => {
    falharORegistroDaExportacao();
    montar();
    await screen.findByRole("table");
    fireEvent.click(
      within(celula("2026-12-07")).getByRole("button", {
        name: /^Abrir o dia/,
      }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Segunda, 7 de dezembro",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Ver as 3 pessoas" }),
    );
    const fora = await screen.findByRole("dialog", {
      name: "Quem está fora · Segunda, 7 de dezembro",
    });
    fireEvent.click(
      within(fora).getByRole("button", { name: /Exportar lista/ }),
    );
    expect(
      await screen.findByText(MENSAGEM_EXPORTACAO_NAO_REGISTRADA),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
  });

  it("subtela Fora mostra 20 por vez por departamento", async () => {
    const muitos = periodo({
      fora: Array.from({ length: 25 }, (_, i) =>
        fora({
          colaboradorId: `p${i}`,
          ausenciaId: `a${i}`,
          nome: `Pessoa ${String(i).padStart(2, "0")}`,
        }),
      ),
    });
    montar(muitos);
    await screen.findByRole("table");
    fireEvent.click(
      within(celula("2026-12-07")).getByRole("button", {
        name: /^Abrir o dia/,
      }),
    );
    const janela = await screen.findByRole("dialog");
    fireEvent.click(
      within(janela).getByRole("button", { name: "Ver as 25 pessoas" }),
    );
    const fora25 = await screen.findByRole("dialog", {
      name: /Quem está fora/,
    });
    expect(within(fora25).getAllByText(/^Pessoa \d\d$/)).toHaveLength(20);
    fireEvent.click(
      within(fora25).getByRole("button", { name: "Mostrar mais (5)" }),
    );
    expect(within(fora25).getAllByText(/^Pessoa \d\d$/)).toHaveLength(25);
  });

  it("obrigação do DP abre a explicação; Ver na Lista troca a visão", async () => {
    montar();
    await screen.findByRole("table");
    fireEvent.click(within(celula("2026-12-18")).getByText("FGTS Digital"));
    const janela = await screen.findByRole("dialog", {
      name: "Sexta, 18 de dezembro",
    });
    const botao = within(janela).getByRole("button", { name: /FGTS Digital/ });
    expect(
      within(janela).getByText("Recolher o FGTS do mês anterior."),
    ).not.toBeVisible();
    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(
      within(janela).getByText("Recolher o FGTS do mês anterior."),
    ).toBeVisible();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Ver na Lista" }),
    );
    expect(
      await screen.findByRole("heading", { name: "A partir de 18/12/2026" }),
    ).toBeInTheDocument();
  });
});

describe("T234 — estados (R-17)", () => {
  it("erro com Tentar de novo", async () => {
    let falhar = true;
    const { cliente } = montar(() =>
      falhar ? Promise.reject(new Error("x")) : Promise.resolve(DEZEMBRO),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar o calendário",
    );
    falhar = false;
    fireEvent.click(screen.getByRole("button", { name: /Tentar de novo/ }));
    await screen.findByRole("table");
    expect(cliente.periodo).toHaveBeenCalledTimes(2);
  });

  it("período que falha não mostra o resumo do período anterior", async () => {
    let falhar = false;
    montar(() =>
      falhar ? Promise.reject(new Error("x")) : Promise.resolve(DEZEMBRO),
    );
    await screen.findByRole("table");
    expect(
      screen.getByText("1 – 31 de dezembro · 22 dias úteis"),
    ).toBeInTheDocument();
    falhar = true;
    fireEvent.click(screen.getByRole("radio", { name: "Ausências" }));
    fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar o calendário",
    );
    expect(screen.queryByText(/Ninguém fora neste mês/)).toBeNull();
    expect(screen.queryByText(/dias úteis/)).toBeNull();
    expect(screen.queryByText("Dezembro Teste · campanha")).toBeNull();
  });

  it("empresa sem colaboradores: faixa com convite para cadastrar", async () => {
    const onCadastrarColaboradores = vi.fn();
    montar(
      periodo({ temColaboradores: false }),
      {},
      { onCadastrarColaboradores },
    );
    await screen.findByRole("table");
    expect(screen.getByText(/ainda não tem colaboradores/)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Cadastrar colaboradores" }),
    );
    expect(onCadastrarColaboradores).toHaveBeenCalled();
  });

  it("sem empresa ativa: pede a escolha, sem consultar o servidor", () => {
    const { cliente } = montar(DEZEMBRO, {}, { semEmpresa: true });
    expect(
      screen.getByRole("heading", { name: "Escolha uma empresa" }),
    ).toBeInTheDocument();
    expect(cliente.periodo).not.toHaveBeenCalled();
  });
});
