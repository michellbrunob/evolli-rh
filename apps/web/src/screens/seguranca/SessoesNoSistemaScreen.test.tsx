import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessoesNoSistemaScreen } from "./SessoesNoSistemaScreen";
import {
  SessoesNoSistemaApiError,
  encerrarSessaoNoSistema,
  listarSessoesNoSistema,
  type PaginaDeSessoesApi,
  type SessaoNoSistemaApi,
} from "../../api/sessoesNoSistemaClient";

vi.mock("../../api/sessoesNoSistemaClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/sessoesNoSistemaClient")
  >("../../api/sessoesNoSistemaClient");
  return {
    ...actual,
    listarSessoesNoSistema: vi.fn(),
    encerrarSessaoNoSistema: vi.fn(),
  };
});

const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function sessao(parcial: Partial<SessaoNoSistemaApi> = {}): SessaoNoSistemaApi {
  return {
    id: "s-rh",
    conta: {
      id: "u-rh",
      nome: "Ana Sintética",
      email: "ana@example.test",
      perfil: "rh",
    },
    empresa: { id: "e-1", nome: "Empresa A" },
    iniciadaEm: "2026-12-11T12:00:00.000Z",
    ultimaAtividadeEm: "2026-12-11T14:59:00.000Z",
    expiraEm: "2026-12-11T20:00:00.000Z",
    inativaHaSegundos: 60,
    online: true,
    ip: "203.0.113.5",
    navegador: CHROME_WINDOWS,
    atual: false,
    ...parcial,
  };
}

const MASTER = sessao({
  id: "s-master",
  conta: {
    id: "u-m",
    nome: "Master Sintético",
    email: "master@example.test",
    perfil: "master_tecnico",
  },
  empresa: null,
  inativaHaSegundos: 0,
  atual: true,
});
const AUSENTE = sessao({
  id: "s-dp",
  conta: {
    id: "u-dp",
    nome: "Bruno Sintético",
    email: "bruno@example.test",
    perfil: "dp",
  },
  inativaHaSegundos: 12 * 60,
  online: false,
  navegador: null,
});

function pagina(
  items: SessaoNoSistemaApi[],
  extra: Partial<PaginaDeSessoesApi> = {},
): PaginaDeSessoesApi {
  return {
    items,
    total: items.length,
    online: items.filter((s) => s.online).length,
    page: 1,
    pageSize: 25,
    ...extra,
  };
}

function linhaDe(nome: string): HTMLElement {
  return screen.getByText(nome).closest("tr") as HTMLElement;
}

function definirVisibilidade(estado: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => estado,
  });
}

describe("SessoesNoSistemaScreen (T253)", () => {
  beforeEach(() => {
    vi.mocked(listarSessoesNoSistema).mockReset();
    vi.mocked(encerrarSessaoNoSistema).mockReset();
    vi.mocked(listarSessoesNoSistema).mockResolvedValue(
      pagina([MASTER, sessao(), AUSENTE]),
    );
    definirVisibilidade("visible");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("mostra quem está conectado: pessoa, perfil, empresa, situação, IP e navegador", async () => {
    render(<SessoesNoSistemaScreen />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Sessões no sistema" }),
    ).toBeInTheDocument();
    const linha = await waitFor(() => linhaDe("Ana Sintética"));
    const celulas = within(linha);
    expect(celulas.getByText("ana@example.test")).toBeInTheDocument();
    expect(celulas.getByText("RH")).toBeInTheDocument();
    expect(celulas.getByText("Empresa A")).toBeInTheDocument();
    expect(celulas.getByText("Online")).toBeInTheDocument();
    expect(celulas.getByText("há 1 min")).toBeInTheDocument();
    expect(celulas.getByText("203.0.113.5")).toBeInTheDocument();
    const navegador = celulas.getByText("Chrome no Windows");
    expect(navegador).toHaveAttribute("title", CHROME_WINDOWS);
  });

  it("ausente mostra o tempo parado; sem navegador, Não informado", async () => {
    render(<SessoesNoSistemaScreen />);
    const linha = await waitFor(() => linhaDe("Bruno Sintético"));
    expect(within(linha).getByText("Ausente")).toBeInTheDocument();
    expect(within(linha).getByText("há 12 min")).toBeInTheDocument();
    expect(within(linha).getByText("Não informado")).toBeInTheDocument();
  });

  it("resume online e total com plural", async () => {
    render(<SessoesNoSistemaScreen />);
    expect(await screen.findByText("2 online · 3 sessões")).toBeInTheDocument();
  });

  it("uma sessão só: singular", async () => {
    vi.mocked(listarSessoesNoSistema).mockResolvedValue(pagina([MASTER]));
    render(<SessoesNoSistemaScreen />);
    expect(await screen.findByText("1 online · 1 sessão")).toBeInTheDocument();
  });

  it("a sessão em uso vem marcada e não tem Encerrar", async () => {
    render(<SessoesNoSistemaScreen />);
    const linha = await waitFor(() => linhaDe("Master Sintético"));
    expect(within(linha).getByText("Você")).toBeInTheDocument();
    expect(within(linha).getByText("Todas as empresas")).toBeInTheDocument();
    expect(
      within(linha).queryByRole("button", { name: /encerrar/i }),
    ).not.toBeInTheDocument();
  });

  it("encerra a sessão de outra pessoa depois de confirmar e recarrega a lista", async () => {
    vi.mocked(encerrarSessaoNoSistema).mockResolvedValue();
    render(<SessoesNoSistemaScreen />);
    const linha = await waitFor(() => linhaDe("Ana Sintética"));

    fireEvent.click(
      within(linha).getByRole("button", {
        name: "Encerrar sessão de Ana Sintética",
      }),
    );
    const janela = await screen.findByRole("alertdialog", {
      name: "Encerrar sessão?",
    });
    expect(within(janela).getByText("ana@example.test")).toBeInTheDocument();
    expect(encerrarSessaoNoSistema).not.toHaveBeenCalled();

    vi.mocked(listarSessoesNoSistema).mockResolvedValue(
      pagina([MASTER, AUSENTE]),
    );
    fireEvent.click(
      within(janela).getByRole("button", { name: "Encerrar sessão" }),
    );

    await waitFor(() =>
      expect(encerrarSessaoNoSistema).toHaveBeenCalledWith("s-rh"),
    );
    await waitFor(() =>
      expect(screen.queryByText("Ana Sintética")).not.toBeInTheDocument(),
    );
    expect(await screen.findByText("Sessão encerrada")).toBeInTheDocument();
  });

  it("Cancelar não encerra nada", async () => {
    render(<SessoesNoSistemaScreen />);
    const linha = await waitFor(() => linhaDe("Ana Sintética"));
    fireEvent.click(
      within(linha).getByRole("button", {
        name: "Encerrar sessão de Ana Sintética",
      }),
    );
    const janela = await screen.findByRole("alertdialog");
    fireEvent.click(within(janela).getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(encerrarSessaoNoSistema).not.toHaveBeenCalled();
  });

  it("sessão que já tinha terminado: avisa na janela", async () => {
    vi.mocked(encerrarSessaoNoSistema).mockRejectedValue(
      new SessoesNoSistemaApiError(404),
    );
    render(<SessoesNoSistemaScreen />);
    const linha = await waitFor(() => linhaDe("Ana Sintética"));
    fireEvent.click(
      within(linha).getByRole("button", {
        name: "Encerrar sessão de Ana Sintética",
      }),
    );
    const janela = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(janela).getByRole("button", { name: "Encerrar sessão" }),
    );
    expect(
      await within(janela).findByText(
        "Esta sessão já tinha terminado. A lista foi atualizada.",
      ),
    ).toBeInTheDocument();
  });

  it("Atualizar busca de novo", async () => {
    render(<SessoesNoSistemaScreen />);
    await waitFor(() => linhaDe("Ana Sintética"));
    expect(listarSessoesNoSistema).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() =>
      expect(listarSessoesNoSistema).toHaveBeenCalledTimes(2),
    );
  });

  it("atualiza sozinha a cada 30 s com a aba visível, e para em segundo plano", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<SessoesNoSistemaScreen />);
    await waitFor(() =>
      expect(listarSessoesNoSistema).toHaveBeenCalledTimes(1),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_000);
    });
    expect(listarSessoesNoSistema).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(listarSessoesNoSistema).toHaveBeenCalledTimes(2);

    definirVisibilidade("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });
    expect(listarSessoesNoSistema).toHaveBeenCalledTimes(2);

    definirVisibilidade("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() =>
      expect(listarSessoesNoSistema).toHaveBeenCalledTimes(3),
    );
  });

  it("falha ao carregar: aviso e Tentar de novo", async () => {
    vi.mocked(listarSessoesNoSistema).mockRejectedValueOnce(
      new SessoesNoSistemaApiError(500),
    );
    render(<SessoesNoSistemaScreen />);
    expect(
      await screen.findByText("Não foi possível carregar as sessões."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Ana Sintética")).toBeInTheDocument();
  });

  it("pagina de 25 em 25", async () => {
    vi.mocked(listarSessoesNoSistema).mockResolvedValue(
      pagina([MASTER], { total: 30, online: 1 }),
    );
    render(<SessoesNoSistemaScreen />);
    expect(await screen.findByText("Página 1 de 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Próxima página" }));
    await waitFor(() =>
      expect(listarSessoesNoSistema).toHaveBeenLastCalledWith(
        2,
        25,
        expect.anything(),
      ),
    );
  });
});
