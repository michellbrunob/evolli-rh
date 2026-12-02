import { fireEvent, render, screen, within } from "@testing-library/react";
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
  empresa: { nome: "Empresa Sintética", codigo: "SIN", cnpj: null },
  temEscala: false,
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
    proximos: [
      {
        dia: `${somarMes(mes, 1)}-02`,
        nome: "Feriado do mês seguinte",
        tipo: "feriado",
      },
      {
        dia: `${somarMes(mes, 1)}-05`,
        nome: "Bruno Sintético",
        tipo: "aniversario",
        voce: false,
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

  it("Próximos: até 4 itens do servidor, atravessando o mês, com ícone em quadro", async () => {
    montar();
    const proximos = await screen.findByRole("region", { name: "Próximos" });
    expect(
      await within(proximos).findByText("Feriado do mês seguinte"),
    ).toBeInTheDocument();
    expect(
      within(proximos).getByText("Aniversário · Bruno Sintético"),
    ).toBeInTheDocument();
    expect(proximos.querySelectorAll(".portal-calendario__icone").length).toBe(
      2,
    );
  });

  it("dias de outros meses aparecem em cinza na grade", async () => {
    montar();
    await screen.findAllByText("Feriado sintético");
    const fora = document.querySelectorAll(".portal-calendario__celula--fora");
    const total = fora.length + diasDoMes(MES).length;
    expect(total % 7).toBe(0);
    for (const c of fora) expect(c.textContent).toMatch(/^\d{1,2}$/);
  });

  it("no celular, a faixa da semana com setas e a lista dos dias", async () => {
    montar(true);
    const faixa = await screen.findByRole("group", { name: /Semana de/ });
    expect(within(faixa).getAllByRole("button")).toHaveLength(7);
    expect(faixa.querySelector("[aria-current='date']")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Próxima semana" }));
    fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
    expect(screen.queryByRole("button", { name: "Mês" })).toBeNull();
    expectSemIsoVisivel(document.body);
  });
});
