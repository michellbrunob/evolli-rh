import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CalendarioDoPortal,
  PerfilDoPortal,
} from "../../api/portalClient";
import { diaCivilDeHoje } from "../../format/data";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";
import {
  CalendarioPortal,
  diasDoMes,
  eventosDoMes,
  somarMes,
} from "./CalendarioPortal";
import { ProvedorDoPortal, type ContextoDoPortal } from "./contextoDoPortal";

vi.mock("../../api/portalClient", () => ({ obterCalendario: vi.fn() }));
import { obterCalendario } from "../../api/portalClient";

/** T224 — Calendário do Portal. Dados sintéticos. */
const PERFIL = {
  nome: "Ana Sintética",
  emailLogin: "ana@example.test",
  empresa: { nome: "Empresa Sintética", codigo: "SIN" },
  cargo: null,
  departamento: null,
  tipoVinculo: "clt",
  admissao: null,
  matricula: null,
  pendencias: { pesquisas: 0, pedidosEmAberto: 0, alteracaoPendente: false },
} satisfies PerfilDoPortal;

const MES = diaCivilDeHoje().slice(0, 7);

function calendario(mes: string): CalendarioDoPortal {
  return {
    mes,
    feriados: [{ dia: `${mes}-28`, nome: "Feriado sintético" }],
    aniversarios: [{ nome: "Bruno Sintético", dia: `${mes}-28`, voce: false }],
    ausencias: [
      {
        id: "a1",
        tipo: "ferias",
        inicio: `${mes}-27`,
        fim: `${mes}-28`,
        status: "aprovada",
      },
    ],
  };
}

function montar(celular = false) {
  const ctx: ContextoDoPortal = {
    perfil: PERFIL,
    recarregarPerfil: vi.fn(),
    navegar: vi.fn(),
    abrirAlterarSenha: vi.fn(),
    sair: vi.fn(),
    celular,
  };
  render(
    <ProvedorDoPortal value={ctx}>
      <CalendarioPortal />
    </ProvedorDoPortal>,
  );
}

describe("T224 — Calendário do Portal", () => {
  beforeEach(() => {
    vi.mocked(obterCalendario).mockReset();
    vi.mocked(obterCalendario).mockImplementation(async (m) => calendario(m));
  });

  it("contas de mês: virada de ano e dias do mês", () => {
    expect(somarMes("2026-12", 1)).toBe("2027-01");
    expect(somarMes("2026-01", -1)).toBe("2025-12");
    expect(diasDoMes("2028-02")).toHaveLength(29);
    const mapa = eventosDoMes(calendario("2026-12"));
    expect(mapa.get("2026-12-27")!.map((e) => e.tipo)).toEqual(["ausencia"]);
    expect(
      mapa
        .get("2026-12-28")!
        .map((e) => e.tipo)
        .sort(),
    ).toEqual(["aniversario", "ausencia", "feriado"]);
  });

  it("grade do mês com hoje marcado e navegação entre meses", async () => {
    montar();
    expect(await screen.findAllByText("Feriado sintético")).not.toHaveLength(0);
    const hoje = document.querySelector("[aria-current='date']");
    expect(hoje).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(obterCalendario).toHaveBeenLastCalledWith(somarMes(MES, 1));
    fireEvent.click(screen.getByRole("button", { name: "Hoje" }));
    expect(obterCalendario).toHaveBeenLastCalledWith(MES);
    expectSemIsoVisivel(document.body);
  });

  it("no celular, a lista vem primeiro, agrupada por dia", async () => {
    montar(true);
    expect(
      await screen.findByRole("button", { name: "Lista" }),
    ).toHaveAttribute("aria-pressed", "true");
    // No mês seguinte, tudo vem na lista (no atual, só a partir de hoje).
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(
      await screen.findAllByText("Aniversário · Bruno Sintético"),
    ).not.toHaveLength(0);
    expect(screen.getAllByText(/^Dia todo/).length).toBeGreaterThan(0);
    expectSemIsoVisivel(document.body);
  });
});
