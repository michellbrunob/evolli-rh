/**
 * T218 — o módulo Desenvolvimento no shell (Colaboradores › Desenvolvimento):
 * cada tela tem endereço próprio (`#/desenvolvimento…`). A rota da URL
 * chega ao módulo; navegar dentro dele empilha (ou troca no lugar) a URL;
 * voltar do navegador devolve a tela; o menu abre na lista; quem não opera
 * Pessoas não abre o módulo pela URL. O módulo é trocado por um substituto
 * que só mostra o que recebeu.
 */
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { it } from "../test/itAssentado";
import { renderComMenuAberto as render } from "../test/menuLateral";
import { ComGuardaDeSaida } from "../test/ComGuardaDeSaida";
import { App } from "./App";
import { destinoDaRota, rotaDoDestino } from "./rotasDoShell";

vi.mock("../screens/desenvolvimento/DesenvolvimentoModulo", () => ({
  DESENVOLVIMENTO_TITULO_ID: "desenvolvimento-titulo",
  DesenvolvimentoModulo: (props: {
    rota: unknown;
    podeEditar: boolean;
    semEmpresa?: boolean;
    onNavegar: (r: unknown, o?: { substituir?: boolean }) => void;
  }) => (
    <div>
      <h1 id="desenvolvimento-titulo" tabIndex={-1}>
        Desenvolvimento
      </h1>
      <output aria-label="Rota recebida">{JSON.stringify(props.rota)}</output>
      <output aria-label="Pode editar">{String(props.podeEditar)}</output>
      <output aria-label="Sem empresa">{String(props.semEmpresa)}</output>
      <button
        type="button"
        onClick={() => props.onNavegar({ tela: "modelo", id: "m-1" })}
      >
        Abrir modelo
      </button>
      <button
        type="button"
        onClick={() =>
          props.onNavegar(
            { tela: "modelos", origem: "empresa" },
            { substituir: true },
          )
        }
      >
        Trocar no lugar
      </button>
    </div>
  ),
}));

vi.mock("../api/contextoEmpresarialClient", async () => {
  const actual = await vi.importActual<
    typeof import("../api/contextoEmpresarialClient")
  >("../api/contextoEmpresarialClient");
  return {
    ...actual,
    listarEmpresasDoContexto: vi.fn().mockResolvedValue([]),
    trocarEmpresaDoContexto: vi.fn(),
  };
});

const EMPRESA = { nome: "Empresa Alfa", codigo: "ALFA" };

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
});

function montar(
  rota: string,
  papel = "rh",
  empresa: typeof EMPRESA | null = EMPRESA,
) {
  window.history.replaceState(null, "", `/${rota}`);
  return render(
    <ComGuardaDeSaida>
      <App papelDoAtor={papel} empresaAtiva={empresa} />
    </ComGuardaDeSaida>,
  );
}

const rotaRecebida = () =>
  JSON.parse(screen.getByLabelText("Rota recebida").textContent ?? "null");

describe("T218 — rotas de Desenvolvimento no shell", () => {
  it("toda tela do módulo é do destino Desenvolvimento", () => {
    for (const fragmento of [
      "#/desenvolvimento",
      "#/desenvolvimento/modelos?origem=empresa",
      "#/desenvolvimento/modelos/novo",
      "#/desenvolvimento/pdis/novo?colaborador=c-1",
      "#/desenvolvimento/pdis/p-1",
    ])
      expect(destinoDaRota(fragmento)).toBe("desenvolvimento");
    expect(rotaDoDestino("desenvolvimento")).toBe("#/desenvolvimento");
    expect(destinoDaRota("#/desenvolvimento/outra")).toBeNull();
  });

  it("recarregar numa tela interna abre a mesma tela", () => {
    montar("#/desenvolvimento/modelos?origem=empresa");
    expect(rotaRecebida()).toEqual({ tela: "modelos", origem: "empresa" });
    expect(window.location.hash).toBe(
      "#/desenvolvimento/modelos?origem=empresa",
    );
    expect(screen.getByLabelText("Pode editar")).toHaveTextContent("true");
  });

  it("navegar empilha; voltar do navegador devolve a tela anterior", () => {
    montar("#/desenvolvimento");
    expect(rotaRecebida()).toEqual({ tela: "lista" });
    const antes = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: "Abrir modelo" }));
    expect(window.location.hash).toBe("#/desenvolvimento/modelos/m-1");
    expect(window.history.length).toBe(antes + 1);
    act(() => {
      window.history.replaceState(null, "", "/#/desenvolvimento");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(rotaRecebida()).toEqual({ tela: "lista" });
  });

  it("troca no lugar não cria entrada no histórico", () => {
    montar("#/desenvolvimento/modelos");
    const antes = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: "Trocar no lugar" }));
    expect(window.location.hash).toBe(
      "#/desenvolvimento/modelos?origem=empresa",
    );
    expect(window.history.length).toBe(antes);
  });

  it("o menu abre o módulo na lista e marca o item como atual", () => {
    montar("#/desenvolvimento/modelos/m-1");
    const nav = screen.getByRole("navigation", { name: "Navegação do painel" });
    const item = within(nav).getByRole("button", { name: /^Desenvolvimento/ });
    expect(item).toHaveAttribute("aria-current", "page");
    fireEvent.click(item);
    expect(rotaRecebida()).toEqual({ tela: "lista" });
    expect(window.location.hash).toBe("#/desenvolvimento");
  });

  it("DP opera (pode editar)", () => {
    montar("#/desenvolvimento", "dp");
    expect(screen.getByLabelText("Pode editar")).toHaveTextContent("true");
  });

  it("master técnico opera como RH e DP (T221)", () => {
    montar("#/desenvolvimento", "master_tecnico");
    expect(rotaRecebida()).toEqual({ tela: "lista" });
    expect(screen.getByLabelText("Pode editar")).toHaveTextContent("true");
  });

  it("colaborador não abre o módulo pela URL", () => {
    montar("#/desenvolvimento", "colaborador");
    expect(screen.queryByLabelText("Rota recebida")).not.toBeInTheDocument();
  });

  it("sem empresa ativa, o módulo recebe semEmpresa", () => {
    montar("#/desenvolvimento", "master_tecnico", null);
    expect(screen.getByLabelText("Sem empresa")).toHaveTextContent("true");
  });
});
