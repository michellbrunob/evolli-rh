import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { NoPortal } from "./portalDeTeste";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { diaCivilDeHoje } from "../../format/data";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";
import {
  horariosDoDia,
  MinhaEscalaPortal,
  somarDiasCivis,
} from "./MinhaEscalaPortal";

vi.mock("../../api/portalClient", async () => {
  const real = await vi.importActual<typeof import("../../api/portalClient")>(
    "../../api/portalClient",
  );
  return {
    ErroDoPortal: real.ErroDoPortal,
    obterEscala: vi.fn(),
    obterPonto: vi.fn(),
    listarMeusPedidos: vi.fn(async () => []),
    fazerPedido: vi.fn(),
    cancelarMeuPedido: vi.fn(),
  };
});
import {
  cancelarMeuPedido,
  ErroDoPortal,
  fazerPedido,
  listarMeusPedidos,
  obterEscala,
  obterPonto,
} from "../../api/portalClient";

/** T224 — Minha escala e ponto. Dados sintéticos. */
describe("T224 — Minha escala e ponto", () => {
  beforeEach(() => {
    vi.mocked(obterEscala).mockReset();
    vi.mocked(obterPonto).mockReset();
  });

  it("contas e horários", () => {
    expect(somarDiasCivis("2026-12-30", 3)).toBe("2027-01-02");
    expect(somarDiasCivis("2026-03-01", -1)).toBe("2026-02-28");
    expect(
      horariosDoDia([
        { inicio: "08:00", fim: "12:00" },
        { inicio: "13:00", fim: "17:00" },
      ]),
    ).toBe("08:00 às 12:00 · 13:00 às 17:00");
    expect(horariosDoDia("x")).toBeNull();
  });

  it("sem escala publicada: o aviso; pede 4 semanas a partir de hoje", async () => {
    vi.mocked(obterEscala).mockResolvedValue({
      padrao: {
        modelo: "5x2",
        diasTrabalho: [1, 2, 3, 4, 5],
        turno: "Comercial",
      },
      empresaPublica: false,
      dias: [],
    });
    render(
      <NoPortal>
        <MinhaEscalaPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByText("Sua escala ainda não foi publicada"),
    ).toBeInTheDocument();
    // P-01 — o padrão vai dentro do vazio, em texto.
    expect(
      screen.getByText("Seu padrão hoje é 5x2 · Comercial."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Padrão atual/)).toBeNull();
    // O vazio avisa que chega um e-mail; sem escala publicada, sem "Pedir troca".
    expect(
      screen.getByText(
        "Assim que o RH publicar, ela aparece aqui e você recebe um aviso por e-mail.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pedir troca" })).toBeNull();
    // Vazio: sem a navegação de período (nada para navegar).
    expect(
      screen.queryByRole("button", { name: "Quatro semanas antes" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Hoje" })).toBeNull();
    expect(document.querySelector(".portal-escala__barra")).toBeNull();
    const hoje = diaCivilDeHoje();
    expect(obterEscala).toHaveBeenCalledWith(hoje, somarDiasCivis(hoje, 27));
  });

  it("P-01: nunca mostra o valor cru do banco (semana_espanhola)", async () => {
    vi.mocked(obterEscala).mockResolvedValue({
      padrao: {
        modelo: "semana_espanhola",
        diasTrabalho: [1, 2, 3, 4, 5],
        turno: "Comercial 44h",
      },
      empresaPublica: false,
      dias: [],
    });
    render(
      <NoPortal>
        <MinhaEscalaPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByText(
        "Seu padrão hoje é Semana espanhola · Comercial 44h.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/semana_espanhola/)).toBeNull();
  });

  it("dias publicados com tipo, turno e horário; aba Ponto com as marcações", async () => {
    const hoje = diaCivilDeHoje();
    vi.mocked(obterEscala).mockResolvedValue({
      padrao: null,
      empresaPublica: true,
      dias: [
        {
          dia: hoje,
          tipo: "trabalho",
          turno: "Manhã",
          periodos: [{ inicio: "08:00", fim: "12:00" }],
          intervaloMinutos: 0,
          observacao: null,
        },
        {
          dia: somarDiasCivis(hoje, 1),
          tipo: "folga",
          turno: null,
          periodos: [],
          intervaloMinutos: 0,
          observacao: null,
        },
      ],
    });
    vi.mocked(obterPonto).mockImplementation(async (mes) => ({
      mes,
      dias: [
        {
          dia: hoje,
          marcacoes: [
            { hora: "08:02", tipo: "entrada" },
            { hora: "12:00", tipo: "saida" },
          ],
        },
      ],
    }));
    render(
      <NoPortal>
        <MinhaEscalaPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByText("Trabalho · Manhã · 08:00 às 12:00"),
    ).toBeInTheDocument();
    expect(screen.getByText("Folga")).toBeInTheDocument();
    expectSemIsoVisivel(document.body);
    fireEvent.click(screen.getByRole("tab", { name: "Ponto" }));
    expect(await screen.findByText("1 dia com marcação")).toBeInTheDocument();
    expect(screen.getByText("08:02")).toBeInTheDocument();
    expect(screen.getByText(/Entrada/)).toBeInTheDocument();
    // O mês que vem ainda não tem ponto: não dá para avançar.
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeDisabled();
    expectSemIsoVisivel(document.body);
  });
});

describe("T224 — Pedir troca na escala", () => {
  const AMANHA = somarDiasCivis(diaCivilDeHoje(), 1);
  const pedido = (extra: Record<string, unknown> = {}) => ({
    id: "t1",
    tipo: "troca_escala" as const,
    situacao: "aguardando_gestor" as const,
    conteudo: { tipo: "folga", dia: AMANHA, mensagem: "Consulta sintética" },
    colaborador: { id: "c1", nome: "Pessoa" },
    documentoId: null,
    pedidoEm: "2026-12-01T12:00:00.000Z",
    decididoEm: null,
    motivoRecusa: null,
    ...extra,
  });

  beforeEach(() => {
    // "Pedir troca" só existe com escala publicada.
    vi.mocked(obterEscala).mockResolvedValue({
      padrao: { modelo: "5x2", diasTrabalho: [1, 2, 3, 4, 5], turno: null },
      empresaPublica: true,
      dias: [
        {
          dia: diaCivilDeHoje(),
          tipo: "trabalho",
          turno: null,
          periodos: [{ inicio: "08:00", fim: "17:00" }],
          intervaloMinutos: 60,
          observacao: null,
        },
      ],
    });
    vi.mocked(listarMeusPedidos).mockReset();
    vi.mocked(listarMeusPedidos).mockResolvedValue([]);
    vi.mocked(fazerPedido).mockReset();
    vi.mocked(cancelarMeuPedido).mockReset();
  });

  it("mostra os pedidos de troca com o selo e cancela o aberto", async () => {
    vi.mocked(listarMeusPedidos).mockResolvedValue([
      pedido(),
      pedido({
        id: "t2",
        situacao: "recusada",
        motivoRecusa: "Equipe completa.",
      }),
      pedido({ id: "x", tipo: "conta_bancaria" }),
    ]);
    vi.mocked(cancelarMeuPedido).mockResolvedValue();
    render(
      <NoPortal>
        <MinhaEscalaPortal />
      </NoPortal>,
    );
    const lista = await screen.findByRole("region", {
      name: "Seus pedidos de troca",
    });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(2);
    expect(within(lista).getByText("Aguardando o gestor")).toBeInTheDocument();
    expect(within(lista).getByText("Recusada")).toBeInTheDocument();
    expect(within(lista).getByText(/Equipe completa\./)).toBeInTheDocument();
    fireEvent.click(within(lista).getByRole("button", { name: /Cancelar/ }));
    await waitFor(() => expect(cancelarMeuPedido).toHaveBeenCalledWith("t1"));
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Pedido de troca cancelado.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });

  it("gaveta: erros por campo e envio", async () => {
    vi.mocked(fazerPedido).mockResolvedValue(pedido({ situacao: "pendente" }));
    render(
      <NoPortal>
        <MinhaEscalaPortal />
      </NoPortal>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Pedir troca" }));
    const enviar = await screen.findByRole("button", { name: "Enviar pedido" });
    fireEvent.click(enviar);
    expect(await screen.findByText("Escolha o dia.")).toBeInTheDocument();
    expect(screen.getByText("Conte ao RH o motivo.")).toBeInTheDocument();
    expect(fazerPedido).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Folga" }));
    // P-02 — campo de data próprio (dd/mm/aaaa), não o date nativo.
    fireEvent.change(
      screen.getByRole("textbox", { name: /^Dia(?! desejado)/ }),
      {
        target: { value: AMANHA.split("-").reverse().join("") },
      },
    );
    fireEvent.change(screen.getByLabelText(/Mensagem/), {
      target: { value: "Consulta sintética" },
    });
    expect(screen.getByText("18/500")).toBeInTheDocument();
    fireEvent.click(enviar);
    await waitFor(() =>
      expect(fazerPedido).toHaveBeenCalledWith("troca_escala", {
        tipo: "folga",
        dia: AMANHA,
        mensagem: "Consulta sintética",
      }),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Pedido enviado ao RH.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });

  it("recusa do servidor vira erro no campo", async () => {
    vi.mocked(fazerPedido).mockRejectedValue(
      new ErroDoPortal(422, {
        codigo: "dados_recusados",
        campos: [{ campo: "dia", motivo: "invalido" }],
      }),
    );
    render(
      <NoPortal>
        <MinhaEscalaPortal />
      </NoPortal>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Pedir troca" }));
    // P-02 — campo de data próprio (dd/mm/aaaa), não o date nativo.
    fireEvent.change(
      screen.getByRole("textbox", { name: /^Dia(?! desejado)/ }),
      {
        target: { value: AMANHA.split("-").reverse().join("") },
      },
    );
    fireEvent.change(screen.getByLabelText(/Mensagem/), {
      target: { value: "x" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    expect(
      await screen.findByText("Escolha um dia a partir de amanhã."),
    ).toBeInTheDocument();
  });
});

describe("T224 — Minha escala a 375 px", () => {
  it("esconde o subtítulo e a faixa do pé no celular (CSS)", () => {
    const css = readFileSync(
      "src/screens/portal/MinhaEscalaPortal.css",
      "utf8",
    ).replace(/\r\n/g, "\n");
    const celular = /@media \(max-width: 767px\) \{([\s\S]*?)\n\}/.exec(css);
    expect(celular).not.toBeNull();
    expect(celular![1]).toMatch(
      /\.portal-escala \.portal-cabecalho__subtitulo,\s*\.portal-faixa\.portal-escala__pe \{\s*display: none;/,
    );
  });

  it("a faixa do pé tem a classe que o celular esconde", async () => {
    vi.mocked(obterEscala).mockResolvedValue({
      padrao: null,
      empresaPublica: false,
      dias: [],
    });
    const { container } = render(
      <NoPortal>
        <MinhaEscalaPortal />
      </NoPortal>,
    );
    await screen.findByText("Sua escala ainda não foi publicada");
    expect(container.querySelector(".portal-escala__pe")).not.toBeNull();
  });
});
