import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegistrosDeAuditoriaScreen } from "./RegistrosDeAuditoriaScreen";
import {
  exportarEventosDeAuditoria,
  listarAcoesDeAuditoria,
  listarEventosDeAuditoria,
  type EventoDeAuditoriaApi,
} from "../../api/auditoriaClient";
import { listarUsuarios } from "../../api/usersClient";
import { listarEmpresasMulti } from "../../api/organizacaoClient";
import { listarColaboradores } from "../../api/colaboradoresClient";
import { baixarArquivo } from "../dashboard/exportacao";

vi.mock("../../api/auditoriaClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/auditoriaClient")
  >("../../api/auditoriaClient");
  return {
    ...actual,
    listarAcoesDeAuditoria: vi.fn(),
    listarEventosDeAuditoria: vi.fn(),
    exportarEventosDeAuditoria: vi.fn(),
  };
});
vi.mock("../../api/usersClient", async () => {
  const actual = await vi.importActual<typeof import("../../api/usersClient")>(
    "../../api/usersClient",
  );
  return { ...actual, listarUsuarios: vi.fn() };
});
vi.mock("../../api/organizacaoClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/organizacaoClient")
  >("../../api/organizacaoClient");
  return { ...actual, listarEmpresasMulti: vi.fn() };
});
vi.mock("../../api/colaboradoresClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/colaboradoresClient")
  >("../../api/colaboradoresClient");
  return { ...actual, listarColaboradores: vi.fn() };
});
vi.mock("../dashboard/exportacao", async () => {
  const actual = await vi.importActual<
    typeof import("../dashboard/exportacao")
  >("../dashboard/exportacao");
  return { ...actual, baixarArquivo: vi.fn() };
});

function evento(
  parcial: Partial<EventoDeAuditoriaApi> = {},
): EventoDeAuditoriaApi {
  return {
    id: "evt-1",
    occurredAt: "2026-12-11T15:04:00.000Z",
    actorType: "user",
    actorUserId: "u-1",
    actorSystemId: null,
    actorRole: "rh",
    actorNome: "Pessoa Sintética",
    companyId: "e-1",
    empresaNome: "Empresa A",
    action: "pessoas_salario_atualizado",
    resource: "alteracao_salarial",
    resourceId: "reg-1",
    ip: "203.0.113.5",
    userAgent: "Navegador de teste",
    result: "success",
    requestId: "req-1",
    correlationId: null,
    ...parcial,
  };
}

function ultimaConsulta() {
  const chamadas = vi.mocked(listarEventosDeAuditoria).mock.calls;
  return chamadas[chamadas.length - 1]!;
}

function escolher(campo: string, opcao: string | RegExp) {
  fireEvent.click(screen.getByRole("combobox", { name: campo }));
  fireEvent.click(screen.getByRole("option", { name: opcao }));
}

beforeEach(() => {
  vi.mocked(listarAcoesDeAuditoria)
    .mockReset()
    .mockResolvedValue([
      { codigo: "logout", rotulo: "Saída do sistema" },
      {
        codigo: "pessoas_salario_atualizado",
        rotulo: "Pessoas › salário atualizado",
      },
    ]);
  vi.mocked(listarEventosDeAuditoria)
    .mockReset()
    .mockResolvedValue({
      items: [
        evento(),
        evento({
          id: "evt-2",
          actorType: "system",
          actorUserId: null,
          actorSystemId: "auth-service:login",
          actorRole: null,
          actorNome: null,
          companyId: null,
          empresaNome: null,
          action: "logout",
          result: "denied",
        }),
      ],
      page: 1,
      pageSize: 25,
      total: 2,
    });
  vi.mocked(exportarEventosDeAuditoria).mockReset();
  vi.mocked(listarUsuarios)
    .mockReset()
    .mockResolvedValue({
      items: [
        {
          id: "u-1",
          email: "pessoa@empresa.test",
          role: "rh",
          companyId: "e-1",
          unitId: null,
          teamId: null,
          status: "active",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      nextCursor: null,
    });
  vi.mocked(listarEmpresasMulti)
    .mockReset()
    .mockResolvedValue({
      itens: [{ id: "e-1", codigo: "A", nome: "Empresa A", status: "ativo" }],
      pagina: 1,
      tamanhoPagina: 100,
      total: 1,
    });
  vi.mocked(listarColaboradores).mockReset();
  vi.mocked(baixarArquivo).mockReset();
});

describe("T250 — Registros de auditoria", () => {
  it("lista quem fez, perfil, empresa, ação, resultado e dia e horário de Brasília", async () => {
    render(<RegistrosDeAuditoriaScreen />);

    const tabela = await screen.findByRole("table", {
      name: "Registros de auditoria",
    });
    const linhas = within(tabela).getAllByRole("row");
    expect(linhas).toHaveLength(3);
    const primeira = within(linhas[1]!);
    expect(primeira.getByText("11/12/2026 às 12:04")).toBeInTheDocument();
    expect(primeira.getByText("Pessoa Sintética")).toBeInTheDocument();
    expect(primeira.getByText("RH")).toBeInTheDocument();
    expect(primeira.getByText("Empresa A")).toBeInTheDocument();
    expect(
      primeira.getByText("Pessoas › salário atualizado"),
    ).toBeInTheDocument();
    expect(primeira.getByText("Concluída")).toBeInTheDocument();

    const segunda = within(linhas[2]!);
    expect(segunda.getByText("auth-service:login")).toBeInTheDocument();
    expect(segunda.getByText("Sistema")).toBeInTheDocument();
    expect(segunda.getByText("Saída do sistema")).toBeInTheDocument();
    expect(segunda.getByText("Negada")).toBeInTheDocument();

    expect(screen.getByText("2 registros")).toBeInTheDocument();
    expect(ultimaConsulta().slice(0, 3)).toEqual([{}, 1, 25]);
  });

  it("um registro: concordância no singular", async () => {
    vi.mocked(listarEventosDeAuditoria).mockResolvedValue({
      items: [evento()],
      page: 1,
      pageSize: 25,
      total: 1,
    });
    render(<RegistrosDeAuditoriaScreen />);
    expect(await screen.findByText("1 registro")).toBeInTheDocument();
  });

  it("filtros de resultado, ação, pessoa e empresa refazem a consulta da página 1", async () => {
    render(<RegistrosDeAuditoriaScreen />);
    await screen.findByRole("table", { name: "Registros de auditoria" });

    escolher("Resultado", "Negada");
    await waitFor(() =>
      expect(ultimaConsulta()[0]).toEqual({ result: "denied" }),
    );

    escolher("Ação", "Saída do sistema");
    escolher("Quem fez", /^pessoa@empresa\.test/);
    escolher("Empresa", "Empresa A");
    await waitFor(() =>
      expect(ultimaConsulta()[0]).toEqual({
        result: "denied",
        action: "logout",
        actorUserId: "u-1",
        companyId: "e-1",
      }),
    );
    expect(ultimaConsulta()[1]).toBe(1);
  });

  it("período: de e até vão como dias civis", async () => {
    render(<RegistrosDeAuditoriaScreen />);
    await screen.findByRole("table", { name: "Registros de auditoria" });

    fireEvent.change(screen.getByLabelText("De"), {
      target: { value: "2026-12-01" },
    });
    fireEvent.change(screen.getByLabelText("Até"), {
      target: { value: "2026-12-11" },
    });
    await waitFor(() =>
      expect(ultimaConsulta()[0]).toEqual({
        de: "2026-12-01",
        ate: "2026-12-11",
      }),
    );
  });

  it("colaborador: busca pelo nome na empresa ativa, escolhe e pode remover", async () => {
    vi.mocked(listarColaboradores).mockResolvedValue({
      itens: [
        {
          id: "c-1",
          nome: "Colaboradora Sintética",
          situacao: "ativo",
          criadoEm: "2026-01-01T00:00:00.000Z",
          atualizadoEm: "2026-01-01T00:00:00.000Z",
          vinculos: [],
        },
      ],
      pagina: 1,
      tamanhoPagina: 8,
      total: 1,
    } as never);
    render(<RegistrosDeAuditoriaScreen />);
    await screen.findByRole("table", { name: "Registros de auditoria" });

    fireEvent.change(screen.getByLabelText("Colaborador"), {
      target: { value: "Colab" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar colaborador" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Colaboradora Sintética" }),
    );
    await waitFor(() =>
      expect(ultimaConsulta()[0]).toEqual({ colaboradorId: "c-1" }),
    );
    expect(vi.mocked(listarColaboradores).mock.calls[0]![0]).toMatchObject({
      busca: "Colab",
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Remover o filtro de Colaboradora Sintética",
      }),
    );
    await waitFor(() => expect(ultimaConsulta()[0]).toEqual({}));
  });

  it("paginação: página X de Y e próxima página", async () => {
    vi.mocked(listarEventosDeAuditoria).mockResolvedValue({
      items: [evento()],
      page: 1,
      pageSize: 25,
      total: 60,
    });
    render(<RegistrosDeAuditoriaScreen />);
    expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Página anterior" }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Próxima página" }));
    await waitFor(() => expect(ultimaConsulta()[1]).toBe(2));

    // Mudar um filtro volta à página 1.
    escolher("Resultado", "Negada");
    await waitFor(() =>
      expect(ultimaConsulta().slice(0, 2)).toEqual([{ result: "denied" }, 1]),
    );
  });

  it("detalhe do evento: registro, IP, navegador e request id", async () => {
    render(<RegistrosDeAuditoriaScreen />);
    await screen.findByRole("table", { name: "Registros de auditoria" });

    fireEvent.click(
      screen.getAllByRole("button", { name: /^Ver detalhes/ })[0]!,
    );
    const janela = await screen.findByRole("dialog");
    expect(within(janela).getByText("reg-1")).toBeInTheDocument();
    expect(within(janela).getByText("203.0.113.5")).toBeInTheDocument();
    expect(within(janela).getByText("Navegador de teste")).toBeInTheDocument();
    expect(within(janela).getByText("req-1")).toBeInTheDocument();
    expect(within(janela).getByText("alteracao_salarial")).toBeInTheDocument();
  });

  it("exportar baixa o CSV com os filtros atuais", async () => {
    vi.mocked(exportarEventosDeAuditoria).mockResolvedValue(
      new Blob(["csv"], { type: "text/csv" }),
    );
    render(<RegistrosDeAuditoriaScreen />);
    await screen.findByRole("table", { name: "Registros de auditoria" });
    escolher("Resultado", "Falhou");

    fireEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalledTimes(1));
    expect(vi.mocked(exportarEventosDeAuditoria).mock.calls[0]![0]).toEqual({
      result: "failure",
    });
    expect(vi.mocked(baixarArquivo).mock.calls[0]![1]).toMatch(
      /^registros-de-auditoria-\d{4}-\d{2}-\d{2}\.csv$/,
    );
  });

  it("falha da exportação avisa sem baixar nada", async () => {
    vi.mocked(exportarEventosDeAuditoria).mockRejectedValue(new Error("x"));
    render(<RegistrosDeAuditoriaScreen />);
    await screen.findByRole("table", { name: "Registros de auditoria" });

    fireEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
    expect(
      await screen.findByText(
        "Não foi possível exportar agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
  });

  it("sem registros: estado vazio; com filtro, sugere limpar", async () => {
    vi.mocked(listarEventosDeAuditoria).mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 25,
      total: 0,
    });
    render(<RegistrosDeAuditoriaScreen />);
    expect(
      await screen.findByText("Nenhum registro encontrado"),
    ).toBeInTheDocument();
    escolher("Resultado", "Negada");
    expect(
      await screen.findByRole("button", { name: "Limpar filtros" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(ultimaConsulta()[0]).toEqual({}));
  });

  it("falha ao carregar: mensagem e tentar de novo", async () => {
    vi.mocked(listarEventosDeAuditoria)
      .mockRejectedValueOnce(new Error("x"))
      .mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0 });
    render(<RegistrosDeAuditoriaScreen />);
    expect(
      await screen.findByText("Não foi possível carregar os registros."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(
      await screen.findByText("Nenhum registro encontrado"),
    ).toBeInTheDocument();
  });
});
