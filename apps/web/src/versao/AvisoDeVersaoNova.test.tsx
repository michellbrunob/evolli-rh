/**
 * T227 — o aviso de versão nova: uma vez por sessão, nunca recarrega
 * sozinho, respeita a guarda de saída e fica em silêncio na falha de rede.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { ReleaseDoServidor } from "../api/versaoClient";
import {
  ProvedorDeEdicoes,
  RegistroDeEdicoes,
  useEdicaoEmAndamento,
} from "../app/edicoesPendentes";
import { ProvedorDeGuarda } from "../app/guardaDeSaida";
import { AvisoDeVersaoNova, ROTA_DAS_NOVIDADES } from "./AvisoDeVersaoNova";
import {
  esquecerReleasesAvisadas,
  sinalizarTrocaDeRota,
} from "./conferenciaDeVersao";
import type { ReleaseDoBundle } from "./release";

const BUNDLE: ReleaseDoBundle = {
  versao: "1.0.0",
  releaseId: "v1.0.0+aaa1111",
  publicadaEm: "2026-12-09",
};
const NOVA: ReleaseDoServidor = {
  versao: "1.0.1",
  releaseId: "v1.0.1+bbb2222",
  publicadaEm: "2026-12-10",
};

function Edicao({
  rotulo,
  pendente = true,
  salvando = false,
}: {
  rotulo: string;
  pendente?: boolean;
  salvando?: boolean;
}) {
  useEdicaoEmAndamento(rotulo, { pendente, salvando });
  return null;
}

function montar({
  buscar = vi.fn(async () => NOVA),
  recarregar = vi.fn(),
  mostrarNovidades = true,
  extra = null,
}: {
  buscar?: () => Promise<ReleaseDoServidor | null>;
  recarregar?: () => void;
  mostrarNovidades?: boolean;
  extra?: ReactNode;
} = {}) {
  const registro = new RegistroDeEdicoes();
  const arvore = (conteudo: ReactNode) => (
    <ProvedorDeEdicoes registro={registro}>
      <ProvedorDeGuarda>
        <main id="conteudo-principal" tabIndex={-1}>
          {conteudo}
        </main>
        <AvisoDeVersaoNova
          mostrarNovidades={mostrarNovidades}
          releaseDoBundle={BUNDLE}
          buscar={buscar}
          recarregar={recarregar}
        />
      </ProvedorDeGuarda>
    </ProvedorDeEdicoes>
  );
  const resultado = render(arvore(extra));
  return {
    buscar,
    recarregar,
    trocar: (conteudo: ReactNode) => resultado.rerender(arvore(conteudo)),
    unmount: resultado.unmount,
  };
}

const TITULO = "Nova versão do Evolli disponível";
const titulo = () => screen.findByRole("heading", { name: TITULO });

afterEach(() => {
  esquecerReleasesAvisadas();
  window.location.hash = "";
  vi.useRealTimers();
});

describe("AvisoDeVersaoNova", () => {
  it("release nova: abre o aviso com as três ações e anuncia, sem roubar o foco", async () => {
    montar();
    await titulo();
    expect(screen.getByText(/A versão v1\.0\.1 foi publicada/)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Atualizar agora" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Ver novidades" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Depois" })).toBeVisible();
    expect(
      screen.getByText("Nova versão do Evolli disponível: v1.0.1."),
    ).toHaveAttribute("role", "status");
    expect(document.activeElement).toBe(document.body);
  });

  it("T261: publicação na mesma versão fala em atualização, não em versão nova", async () => {
    montar({
      buscar: vi.fn(async () => ({
        ...NOVA,
        versao: "1.0.0",
        releaseId: "v1.0.0+ccc3333",
      })),
    });
    await screen.findByRole("heading", {
      name: "Atualização do Evolli disponível",
    });
    expect(
      screen.getByText(/Saiu uma atualização da v1\.0\.0\./),
    ).toBeVisible();
    expect(
      screen.getByText("Atualização do Evolli disponível: v1.0.0."),
    ).toHaveAttribute("role", "status");
    fireEvent.click(screen.getByRole("button", { name: "Depois" }));
    expect(
      screen.getByRole("button", { name: "Atualização disponível" }),
    ).toBeVisible();
  });

  it("mesma release do bundle: nada aparece", async () => {
    const buscar = vi.fn(async () => ({
      ...NOVA,
      releaseId: BUNDLE.releaseId,
    }));
    montar({ buscar });
    await waitFor(() => expect(buscar).toHaveBeenCalled());
    await act(async () => undefined);
    expect(
      screen.queryByRole("button", { name: "Atualizar agora" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Nova versão disponível" }),
    ).toBeNull();
  });

  it("falha de rede: nada aparece, nenhum erro na tela", async () => {
    const buscar = vi.fn(() => Promise.reject(new TypeError("offline")));
    montar({ buscar });
    await waitFor(() => expect(buscar).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Atualizar agora" }),
    ).toBeNull();
  });

  it("nunca recarrega sozinho", async () => {
    const { recarregar } = montar();
    await titulo();
    expect(recarregar).not.toHaveBeenCalled();
  });

  it("Atualizar agora sem pendência recarrega", async () => {
    const { recarregar } = montar();
    await titulo();
    fireEvent.click(screen.getByRole("button", { name: "Atualizar agora" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it("Atualizar agora com edição pendente não recarrega e explica", async () => {
    const { recarregar } = montar({
      extra: <Edicao rotulo="Editar colaborador" />,
    });
    await titulo();
    fireEvent.click(screen.getByRole("button", { name: "Atualizar agora" }));
    expect(recarregar).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Há alterações não salvas em Editar colaborador. Salve ou descarte antes de atualizar. Nada foi recarregado.",
      ),
    ).toBeVisible();
    // Não abre o diálogo de descarte: pelo aviso não há como descartar.
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("importação e envio de arquivo pendentes também seguram a atualização", async () => {
    const { recarregar, trocar } = montar({
      extra: (
        <>
          <Edicao rotulo="Importação de colaboradores" />
          <Edicao rotulo="Documentos" />
        </>
      ),
    });
    await titulo();
    fireEvent.click(screen.getByRole("button", { name: "Atualizar agora" }));
    expect(recarregar).not.toHaveBeenCalled();
    expect(
      screen.getByText(/em Importação de colaboradores e Documentos\./),
    ).toBeVisible();

    // Resolvida a pendência, a explicação some e atualizar recarrega.
    trocar(null);
    await waitFor(() =>
      expect(screen.queryByText(/Nada foi recarregado/)).toBeNull(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Atualizar agora" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it("salvamento em andamento: não recarrega e pede para esperar", async () => {
    const { recarregar } = montar({
      extra: <Edicao rotulo="Nova admissão" pendente={false} salvando />,
    });
    await titulo();
    fireEvent.click(screen.getByRole("button", { name: "Atualizar agora" }));
    expect(recarregar).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Há um salvamento em andamento em Nova admissão. Atualize quando ele terminar.",
      ),
    ).toBeVisible();
  });

  it("Depois esconde o aviso e deixa o acesso com o foco; reabrir volta ao título", async () => {
    montar();
    await titulo();
    fireEvent.click(screen.getByRole("button", { name: "Depois" }));
    expect(screen.queryByRole("heading", { name: TITULO })).toBeNull();
    const acesso = screen.getByRole("button", {
      name: "Nova versão disponível",
    });
    expect(acesso).toHaveFocus();
    fireEvent.click(acesso);
    expect(await titulo()).toHaveFocus();
  });

  it("uma vez por sessão: montar de novo mostra só o acesso discreto", async () => {
    const primeiro = montar();
    await titulo();
    primeiro.unmount();

    montar();
    expect(
      await screen.findByRole("button", { name: "Nova versão disponível" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: TITULO })).toBeNull();
    expect(
      screen.queryByText("Nova versão do Evolli disponível: v1.0.1."),
    ).toBeNull();
  });

  it("Ver novidades leva à rota de Novidades; sem a tela, não aparece", async () => {
    const primeiro = montar();
    await titulo();
    fireEvent.click(screen.getByRole("button", { name: "Ver novidades" }));
    expect(window.location.hash).toBe(ROTA_DAS_NOVIDADES);
    primeiro.unmount();
    esquecerReleasesAvisadas();

    montar({ mostrarNovidades: false });
    await titulo();
    expect(screen.queryByRole("button", { name: "Ver novidades" })).toBeNull();
  });

  it("confere no foco, na troca de rota e a cada 5 min, com intervalo mínimo", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const buscar = vi.fn(async () => null);
    montar({ buscar });
    expect(buscar).toHaveBeenCalledTimes(1);
    await act(async () => undefined);

    // Logo depois da abertura: o intervalo mínimo segura foco e rota.
    act(() => {
      window.dispatchEvent(new Event("focus"));
      sinalizarTrocaDeRota();
    });
    expect(buscar).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(5 * 60_000);
    });
    expect(buscar).toHaveBeenCalledTimes(2);

    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(buscar).toHaveBeenCalledTimes(3);
  });
});
