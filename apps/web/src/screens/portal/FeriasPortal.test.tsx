import {
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, vi } from "vitest";
import { assentar, it } from "../../test/itAssentado";
import * as api from "../../api/portalClient";
import type { AusenciaDoPortal, FeriasDoPortal } from "../../api/portalClient";
import { FeriasPortal } from "./FeriasPortal";
import { escolherNoIntervalo, tituloDoMes } from "./IntervaloNoCalendario";
import { mensagemDoBloqueio } from "./textosDoPortal";
import { comPortal, contextoFalso } from "./testeDoPortalB";

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  obterFerias: vi.fn(),
  simularPedido: vi.fn(),
  enviarPedido: vi.fn(),
  cancelarPedido: vi.fn(),
  responderSugestao: vi.fn(),
}));

const obterFerias = vi.mocked(api.obterFerias);
const simularPedido = vi.mocked(api.simularPedido);
const enviarPedido = vi.mocked(api.enviarPedido);
const cancelarPedido = vi.mocked(api.cancelarPedido);
const responderSugestao = vi.mocked(api.responderSugestao);

function ausencia(extra: Partial<AusenciaDoPortal>): AusenciaDoPortal {
  return {
    id: "a1",
    colaborador: { id: "c1", nome: "Ana", cargo: null, foto: null },
    tipo: "day_off",
    motivoAfastamento: null,
    inicio: "2026-12-20",
    fim: "2026-12-20",
    dias: 1,
    diasUteis: 1,
    diasVendidos: 0,
    periodoAquisitivo: null,
    status: "aguardando_rh",
    observacao: null,
    registradoEm: "2026-12-01T12:00:00.000Z",
    decididoEm: null,
    anexo: null,
    pedidoPorVoce: true,
    ...extra,
  };
}

const FERIAS: FeriasDoPortal = {
  regraDeFerias: "calculada",
  vinculo: { tipo: "clt", dataAdmissao: "2025-01-10" },
  periodos: [
    {
      inicio: "2025-01-10",
      fim: "2026-01-09",
      direito: 30,
      solicitados: 0,
      disponiveis: 30,
      prazoGozo: "2027-01-09",
      situacao: "disponivel",
      encurtado: null,
    },
  ],
  periodoAtual: 0,
  proximaAusencia: null,
  historico: [
    ausencia({}),
    ausencia({
      id: "a2",
      tipo: "ferias",
      inicio: "2025-07-01",
      fim: "2025-07-15",
      dias: 15,
      status: "aprovada",
      pedidoPorVoce: false,
    }),
  ],
  reinicios: [],
};

/** T224 — Férias e ausências do Portal. */
describe("FeriasPortal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    obterFerias.mockResolvedValue(FERIAS);
  });

  it("P-27/P-28: planeje com balão das regras (sem escurecer) e nota fora do cartão", async () => {
    render(comPortal(<FeriasPortal />));
    const link = await screen.findByRole("button", {
      name: /Entenda as regras/,
    });
    expect(link).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(link);
    const balao = screen.getByRole("region", {
      name: "Regras das férias (CLT)",
    });
    expect(balao).toHaveTextContent("O RH confirma as datas com você.");
    // Não é janela modal: nada de diálogo nem botão "Entendi".
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Entendi" }),
    ).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: /Regras/ })).toBeNull();
    // A nota dos registros do RH fica fora do cartão "Seus pedidos".
    const nota = screen.getByText(/Registros lançados pelo RH/);
    expect(nota.closest("section")).toBeNull();
    // Filtros em controle segmentado.
    expect(
      screen.getByRole("button", { name: "Em aberto" }).className,
    ).toContain("portal-segmentado__opcao");
  });

  it("P-03/P-04: tipos em cartões com ícone e rodapé Cancelar | Enviar", async () => {
    render(comPortal(<FeriasPortal />));
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Solicitar férias ou ausência/,
      }),
    );
    const gaveta = await screen.findByRole("dialog");
    expect(gaveta).toHaveTextContent(
      "O pedido fica pendente até o RH responder.",
    );
    const ferias = within(gaveta).getByRole("button", { name: "Férias" });
    expect(ferias.className).toContain("ferias-portal__tipo");
    expect(ferias.querySelector("svg")).not.toBeNull();
    expect(ferias).toHaveAttribute("aria-pressed", "true");
    // Campos de data próprios (texto com máscara), nunca o date nativo.
    expect(gaveta.querySelector('input[type="date"]')).toBeNull();
    expect(within(gaveta).getByLabelText("Início")).toHaveAttribute(
      "placeholder",
      "dd/mm/aaaa",
    );
    expect(within(gaveta).getByLabelText(/Recado para o RH/)).toHaveAttribute(
      "placeholder",
      "Ex.: viagem em família já marcada",
    );
    const botoes = within(gaveta)
      .getAllByRole("button")
      .filter((b) => /^(Cancelar|Enviar pedido)$/.test(b.textContent ?? ""));
    expect(botoes.map((b) => b.textContent)).toEqual([
      "Cancelar",
      "Enviar pedido",
    ]);
  });

  it("saldo, pedidos por ano e o filtro", async () => {
    render(comPortal(<FeriasPortal />));
    expect(await screen.findByText("30 dias")).toBeInTheDocument();
    expect(screen.getByText(/2 registros · férias/)).toBeInTheDocument();
    expect(screen.getByText("Aguardando o RH")).toBeInTheDocument();
    expect(screen.getByText(/Lançado pelo RH/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Concluídos" }));
    expect(screen.queryByText("Aguardando o RH")).not.toBeInTheDocument();
    expect(screen.getByText("Aprovada")).toBeInTheDocument();
  });

  it("cancela só o pedido da própria pessoa que ainda aguarda", async () => {
    cancelarPedido.mockResolvedValue(undefined);
    render(comPortal(<FeriasPortal />));
    const botoes = await screen.findAllByRole("button", {
      name: /Cancelar o pedido/,
    });
    expect(botoes).toHaveLength(1);
    fireEvent.click(botoes[0]!);
    expect(cancelarPedido).toHaveBeenCalledWith("a1");
    await assentar();
  });

  it("sugestão de outras datas: a pessoa vê as datas e aceita ou recusa", async () => {
    obterFerias.mockResolvedValue({
      ...FERIAS,
      historico: [
        ausencia({
          status: "ajuste_sugerido",
          sugestao: { inicio: "2026-12-21", fim: "2026-12-22" },
        }),
        // Lançado pelo RH: sem resposta da pessoa.
        ausencia({
          id: "a3",
          status: "ajuste_sugerido",
          pedidoPorVoce: false,
          sugestao: { inicio: "2026-12-28", fim: "2026-12-28" },
        }),
      ],
    });
    responderSugestao.mockResolvedValue(ausencia({}));
    render(comPortal(<FeriasPortal />));
    const caixa = await screen.findByRole("group", {
      name: "Outras datas sugeridas",
    });
    expect(caixa).toHaveTextContent("21/12/2026 a 22/12/2026");
    expect(
      screen.getAllByRole("group", { name: "Outras datas sugeridas" }),
    ).toHaveLength(1);
    fireEvent.click(
      within(caixa).getByRole("button", { name: "Aceitar as novas datas" }),
    );
    expect(responderSugestao).toHaveBeenCalledWith("a1", "aceitar");
    await waitFor(() => expect(obterFerias).toHaveBeenCalledTimes(2));
    fireEvent.click(
      within(
        await screen.findByRole("group", { name: "Outras datas sugeridas" }),
      ).getByRole("button", { name: "Recusar e cancelar o pedido" }),
    );
    expect(responderSugestao).toHaveBeenCalledWith("a1", "recusar");
    await assentar();
  });

  it("período em andamento e contrato sem férias", async () => {
    obterFerias.mockResolvedValue({
      ...FERIAS,
      periodos: [
        { ...FERIAS.periodos[0]!, situacao: "em_aquisicao", fim: "2026-12-31" },
      ],
      historico: [],
    });
    const { unmount } = render(comPortal(<FeriasPortal />));
    expect(
      await screen.findByText("Período aquisitivo em andamento"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Seus primeiros 30 dias de férias chegam em/),
    ).toHaveTextContent("01/01/2027");
    expect(screen.getByText("Nenhum pedido ainda")).toBeInTheDocument();
    unmount();
    obterFerias.mockResolvedValue({ ...FERIAS, regraDeFerias: "sem_ferias" });
    render(comPortal(<FeriasPortal />));
    expect(
      await screen.findByText(/Seu tipo de contrato não tem férias/),
    ).toBeInTheDocument();
  });

  it("o pedido confere as regras ao vivo e bloqueia o envio", async () => {
    simularPedido.mockResolvedValue({
      dias: 3,
      diasUteis: 3,
      volta: "2027-01-14",
      saldoAntes: 30,
      saldoDepois: 27,
      maxVendaveis: 10,
      bloqueios: [{ regra: "clt", aviso: { regra: "minimo_5", dias: 3 } }],
    });
    render(comPortal(<FeriasPortal />));
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Solicitar férias ou ausência/,
      }),
    );
    const gaveta = await screen.findByRole("dialog");
    fireEvent.change(within(gaveta).getByLabelText("Início"), {
      target: { value: "11012027" },
    });
    fireEvent.change(within(gaveta).getByLabelText("Fim"), {
      target: { value: "13012027" },
    });
    expect(
      await within(gaveta).findByText(/pelo menos 5 dias \(este tem 3 dias\)/),
    ).toBeInTheDocument();
    expect(
      within(gaveta).getByText(/3 dias corridos · 3 dias úteis/),
    ).toBeInTheDocument();
    expect(
      within(gaveta).getByRole("button", { name: "Enviar pedido" }),
    ).toBeDisabled();
    expect(simularPedido).toHaveBeenCalledWith({
      tipo: "ferias",
      inicio: "2027-01-11",
      fim: "2027-01-13",
    });
  });

  it("sem bloqueio, envia; a recusa do servidor aparece", async () => {
    simularPedido.mockResolvedValue({
      dias: 1,
      diasUteis: 1,
      volta: null,
      saldoAntes: null,
      saldoDepois: null,
      maxVendaveis: null,
      bloqueios: [],
    });
    enviarPedido.mockRejectedValue(
      new api.ErroDoPortal(409, {
        erros: [{ campo: "inicio", motivo: "sobreposicao" }],
      }),
    );
    render(comPortal(<FeriasPortal />, contextoFalso()));
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Solicitar férias ou ausência/,
      }),
    );
    const gaveta = await screen.findByRole("dialog");
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Day off de aniversário" }),
    );
    fireEvent.change(within(gaveta).getByLabelText("Início"), {
      target: { value: "01022027" },
    });
    const enviar = within(gaveta).getByRole("button", {
      name: "Enviar pedido",
    });
    await waitFor(() => expect(enviar).toBeEnabled());
    fireEvent.click(enviar);
    expect(
      await within(gaveta).findByText("Você já tem uma ausência nessas datas."),
    ).toBeInTheDocument();
    expect(enviarPedido).toHaveBeenCalledWith({
      tipo: "day_off",
      inicio: "2027-02-01",
      fim: "2027-02-01",
    });
  });

  it("enviado, o êxito aparece no aviso flutuante", async () => {
    simularPedido.mockResolvedValue({
      dias: 1,
      diasUteis: 1,
      volta: null,
      saldoAntes: null,
      saldoDepois: null,
      maxVendaveis: null,
      bloqueios: [],
    });
    enviarPedido.mockResolvedValue(undefined as never);
    render(comPortal(<FeriasPortal />, contextoFalso()));
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Solicitar férias ou ausência/,
      }),
    );
    const gaveta = await screen.findByRole("dialog");
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Day off de aniversário" }),
    );
    fireEvent.change(within(gaveta).getByLabelText("Início"), {
      target: { value: "01022027" },
    });
    const enviar = within(gaveta).getByRole("button", {
      name: "Enviar pedido",
    });
    await waitFor(() => expect(enviar).toBeEnabled());
    fireEvent.click(enviar);
    // T247 (AJ-24): êxito no aviso flutuante.
    const aviso = (await screen.findByText("Pedido enviado.")).closest(
      ".aviso-flutuante",
    );
    expect(aviso).not.toBeNull();
    expect(aviso).toHaveTextContent(
      "Ele aparece em Seus pedidos e o RH responde por aqui.",
    );
  });

  it("outros tipos têm a folga compensatória", async () => {
    render(comPortal(<FeriasPortal />));
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Solicitar férias ou ausência/,
      }),
    );
    const gaveta = await screen.findByRole("dialog");
    expect(
      within(gaveta).queryByRole("button", { name: "Folga compensatória" }),
    ).toBeNull();
    fireEvent.click(
      within(gaveta).getByRole("button", { name: /Outros tipos/ }),
    );
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Folga compensatória" }),
    );
    expect(
      within(gaveta).getByRole("button", { name: "Folga compensatória" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("calendário embutido: clicar no início e no fim preenche as datas", async () => {
    simularPedido.mockResolvedValue({
      dias: 3,
      diasUteis: 3,
      volta: null,
      saldoAntes: 30,
      saldoDepois: 27,
      maxVendaveis: 10,
      bloqueios: [],
    });
    render(comPortal(<FeriasPortal />));
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Solicitar férias ou ausência/,
      }),
    );
    const gaveta = await screen.findByRole("dialog");
    const calendario = within(gaveta).getByRole("group", {
      name: /Escolha as datas no calendário/,
    });
    fireEvent.click(
      within(calendario).getByRole("button", { name: "Próximo mês" }),
    );
    const dias = within(calendario).getAllByRole("button", {
      name: /^\d+ de /,
    });
    fireEvent.click(dias[9]!);
    fireEvent.click(dias[11]!);
    const inicio = (within(gaveta).getByLabelText("Início") as HTMLInputElement)
      .value;
    const fim = (within(gaveta).getByLabelText("Fim") as HTMLInputElement)
      .value;
    expect(inicio).toMatch(/^10\//);
    expect(fim).toMatch(/^12\//);
    expect(dias[10]).toHaveAttribute("data-no-intervalo", "true");
  });

  it("P-29: título do mês com inicial maiúscula", () => {
    expect(tituloDoMes("2026-12")).toBe("Dezembro de 2026");
  });

  it("regra do clique no intervalo", () => {
    expect(escolherNoIntervalo("", "", "2027-01-10")).toEqual({
      inicio: "2027-01-10",
      fim: "",
    });
    expect(escolherNoIntervalo("2027-01-10", "", "2027-01-12")).toEqual({
      inicio: "2027-01-10",
      fim: "2027-01-12",
    });
    expect(escolherNoIntervalo("2027-01-10", "", "2027-01-05")).toEqual({
      inicio: "2027-01-05",
      fim: "",
    });
    expect(
      escolherNoIntervalo("2027-01-10", "2027-01-12", "2027-01-20"),
    ).toEqual({ inicio: "2027-01-20", fim: "" });
  });

  it("as mensagens das regras falam em português", () => {
    expect(mensagemDoBloqueio({ regra: "inicio_no_passado" })).toBe(
      "Escolha um início a partir de amanhã.",
    );
    expect(
      mensagemDoBloqueio({
        regra: "politica",
        violacao: { regra: "antecedencia_minima", dias: 1, minimo: 30 },
      }),
    ).toBe(
      "A empresa pede o pedido com pelo menos 30 dias de antecedência (falta 1 dia para o início).",
    );
  });
});

describe("T224 — Férias a 375 px", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    obterFerias.mockResolvedValue(FERIAS);
  });

  it("saldo em cartão simples acima dos pedidos; pedidos sem o ícone", async () => {
    render(comPortal(<FeriasPortal />, contextoFalso({ celular: true })));
    const saldo = await screen.findByRole("region", {
      name: "Saldo de férias",
    });
    const pedidos = screen.getByRole("region", { name: "Seus pedidos" });
    // Saldo vem antes dos pedidos no documento.
    expect(
      saldo.compareDocumentPosition(pedidos) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Cartão simples: o número e a frase, sem a lista de períodos.
    expect(within(saldo).getByText("30 dias")).toBeInTheDocument();
    expect(within(saldo).queryByRole("list")).toBeNull();
    // Pedido compacto: sem o quadro do ícone.
    expect(pedidos.querySelector(".portal-icone-quadro")).toBeNull();
    expect(
      pedidos.querySelectorAll(".ferias-portal__pedido--compacto").length,
    ).toBe(2);
  });

  it("filtros numa linha só (CSS do celular)", () => {
    const css = readFileSync(
      "src/screens/portal/FeriasPortal.css",
      "utf8",
    ).replace(/\r\n/g, "\n");
    expect(css).toMatch(/\.ferias-portal__filtros \{[^}]*flex-wrap: nowrap;/);
  });
});

describe("T224 — Férias no computador", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    obterFerias.mockResolvedValue(FERIAS);
  });

  it("Saldo largo e Planeje no topo; Seus pedidos embaixo, filtros ao lado do título e data em coluna", async () => {
    render(comPortal(<FeriasPortal />, contextoFalso({ celular: false })));
    const saldo = await screen.findByRole("region", {
      name: "Saldo de férias",
    });
    const planeje = screen.getByRole("region", {
      name: "Planeje com antecedência",
    });
    const pedidos = screen.getByRole("region", { name: "Seus pedidos" });
    // Topo: saldo e planeje lado a lado, antes dos pedidos.
    const topo = saldo.closest(".ferias-portal__topo");
    expect(topo).not.toBeNull();
    expect(topo).toContainElement(planeje);
    expect(topo).not.toContainElement(pedidos);
    expect(
      planeje.compareDocumentPosition(pedidos) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Filtros no cabeçalho do cartão, à direita do título.
    const filtros = within(pedidos).getByRole("group", {
      name: "Filtrar pedidos",
    });
    expect(filtros.closest(".portal-cartao__acao")).not.toBeNull();
    // A data numa coluna própria.
    const datas = pedidos.querySelectorAll(".ferias-portal__data");
    expect(datas).toHaveLength(2);
    expect(datas[1]).toHaveTextContent("01/07/2025 a 15/07/2025");
  });
});
