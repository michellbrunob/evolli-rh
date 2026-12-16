/**
 * T227 — o aviso de versão nova pelo caminho real da sessão: aparece no
 * shell do RH com "Ver novidades" (que abre Configurações › Novidades pela
 * rota), não recarrega sozinho, fica em silêncio sem servidor e não aparece
 * quando o servidor está na mesma release. A tela de falha mostra a versão.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutenticacaoApp } from "./AutenticacaoApp";
import { refreshCsrfToken } from "../api/csrfClient";
import { obterUsuarioAtual } from "../api/usersClient";
import { listarEmpresasDoContexto } from "../api/contextoEmpresarialClient";
import { esquecerReleasesAvisadas } from "../versao/conferenciaDeVersao";
import { RELEASE_DO_BUNDLE } from "../versao/release";
import { PAGINA } from "../versao/AvisoDeVersaoNova";

vi.mock("../api/authClient", async () => {
  const actual =
    await vi.importActual<typeof import("../api/authClient")>(
      "../api/authClient",
    );
  return { ...actual, login: vi.fn(), logout: vi.fn() };
});
vi.mock("../api/csrfClient", async () => {
  const actual =
    await vi.importActual<typeof import("../api/csrfClient")>(
      "../api/csrfClient",
    );
  return { ...actual, refreshCsrfToken: vi.fn() };
});
vi.mock("../api/usersClient", async () => {
  const actual =
    await vi.importActual<typeof import("../api/usersClient")>(
      "../api/usersClient",
    );
  return { ...actual, obterUsuarioAtual: vi.fn() };
});
vi.mock("../api/contextoEmpresarialClient", async () => {
  const actual = await vi.importActual<
    typeof import("../api/contextoEmpresarialClient")
  >("../api/contextoEmpresarialClient");
  return { ...actual, listarEmpresasDoContexto: vi.fn() };
});

const ALFA = { id: "empresa-sintetica", codigo: "ALFA", nome: "Empresa Alfa" };
const ATOR = {
  id: "ator-sintetico",
  email: "pessoa.teste@example.test",
  role: "rh",
  companyId: ALFA.id,
  unitId: null,
  teamId: null,
  status: "active",
  createdAt: "2026-01-10T15:00:00.000Z",
  mfaAvailable: false,
  podeTrocarEmpresa: false,
  empresaAtiva: ALFA,
};
const NOVA = {
  versao: "9.9.9",
  releaseId: "v9.9.9+fff9999",
  publicadaEm: "2026-12-20",
};

/** Toda requisição que não passa por um cliente mockado chega aqui. */
const rede = vi.fn();

function servidorEm(release: unknown) {
  rede.mockImplementation(async (url: string) =>
    String(url).endsWith("/versao.json")
      ? new Response(JSON.stringify(release), { status: 200 })
      : new Response("{}", { status: 404 }),
  );
}

let reload: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  esquecerReleasesAvisadas();
  vi.stubGlobal("fetch", rede);
  vi.mocked(refreshCsrfToken).mockResolvedValue("token-sintetico");
  vi.mocked(obterUsuarioAtual).mockResolvedValue(ATOR as never);
  vi.mocked(listarEmpresasDoContexto).mockResolvedValue([ALFA]);
  window.history.replaceState(null, "", "/#/configuracoes/meu-perfil");
  reload = vi.spyOn(PAGINA, "recarregar").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  reload.mockRestore();
  window.history.replaceState(null, "", "/");
});

describe("T227 — aviso de versão nova na sessão", () => {
  it("shell do RH: aviso com Ver novidades, sem recarregar sozinho", async () => {
    servidorEm(NOVA);
    render(<AutenticacaoApp />);
    const aviso = await screen.findByRole("region", {
      name: "Nova versão do Evolli disponível",
    });
    expect(
      within(aviso).getByText(/A versão v9\.9\.9 foi publicada/),
    ).toBeVisible();
    expect(
      within(aviso).getByRole("button", { name: "Ver novidades" }),
    ).toBeVisible();
    expect(reload).not.toHaveBeenCalled();
    // A conferência é pública e sem cache.
    expect(rede).toHaveBeenCalledWith("/versao.json", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
  });

  it("Ver novidades abre Configurações › Novidades pela rota; o aviso fica", async () => {
    servidorEm(NOVA);
    render(<AutenticacaoApp />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver novidades" }),
    );
    expect(
      await screen.findByRole("region", { name: "Novidades" }),
    ).toBeVisible();
    expect(window.location.hash).toBe("#/configuracoes/novidades");
    expect(
      screen.getByRole("region", { name: "Nova versão do Evolli disponível" }),
    ).toBeVisible();
    expect(reload).not.toHaveBeenCalled();
  });

  it("Atualizar agora sem pendência recarrega a página", async () => {
    servidorEm(NOVA);
    render(<AutenticacaoApp />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Atualizar agora" }),
    );
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("servidor na mesma release: nenhum aviso", async () => {
    servidorEm({ ...NOVA, releaseId: RELEASE_DO_BUNDLE.releaseId });
    render(<AutenticacaoApp />);
    await screen.findByRole("heading", { level: 1, name: "Configurações" });
    await vi.waitFor(() =>
      expect(
        rede.mock.calls.some((c) => String(c[0]).endsWith("/versao.json")),
      ).toBe(true),
    );
    expect(
      screen.queryByRole("region", {
        name: "Nova versão do Evolli disponível",
      }),
    ).toBeNull();
  });

  it("servidor fora do ar: nenhum aviso e nenhum erro", async () => {
    rede.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<AutenticacaoApp />);
    await screen.findByRole("heading", { level: 1, name: "Configurações" });
    await vi.waitFor(() => expect(rede).toHaveBeenCalled());
    expect(
      screen.queryByRole("button", { name: "Atualizar agora" }),
    ).toBeNull();
    expect(
      screen.queryByText(/versão/i, { selector: "[role=alert]" }),
    ).toBeNull();
  });

  it("falha ao carregar o acesso: a tela mostra a versão em uso", async () => {
    servidorEm({ versao: null, releaseId: null, publicadaEm: null });
    vi.mocked(obterUsuarioAtual).mockRejectedValue(new Error("500"));
    render(<AutenticacaoApp />);
    const falha = await screen.findByRole("alert");
    expect(falha).toHaveTextContent("Não foi possível carregar seu acesso.");
    expect(falha).toHaveTextContent(`Evolli v${RELEASE_DO_BUNDLE.versao}`);
  });
});
