import { readFileSync } from "node:fs";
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

  it("Próximos: título fora do cartão, cartão estreito com pontos coloridos", async () => {
    montar();
    const proximos = await screen.findByRole("region", { name: "Próximos" });
    expect(
      await within(proximos).findByText("Feriado do mês seguinte"),
    ).toBeInTheDocument();
    expect(
      within(proximos).getByText("Aniversário · Bruno Sintético"),
    ).toBeInTheDocument();
    // O título fica fora do cartão.
    const titulo = within(proximos).getByRole("heading", { name: "Próximos" });
    expect(titulo.closest(".portal-cartao")).toBeNull();
    // Pontos coloridos por tipo (não o ícone em quadro).
    expect(proximos.querySelectorAll(".portal-calendario__icone")).toHaveLength(
      0,
    );
    expect(
      proximos.querySelectorAll(".portal-calendario__ponto--feriado"),
    ).toHaveLength(1);
    expect(
      proximos.querySelectorAll(".portal-calendario__ponto--aniversario"),
    ).toHaveLength(1);
  });

  it("Anterior, Hoje e Próximo à direita, com Mês/Lista num controle segmentado", async () => {
    montar();
    await screen.findAllByText("Feriado sintético");
    const acoes = document.querySelector(".portal-calendario__acoes")!;
    expect(acoes).not.toBeNull();
    for (const nome of ["Mês anterior", "Hoje", "Próximo mês"]) {
      expect(
        within(acoes as HTMLElement).getByRole("button", { name: nome }),
      ).toBeInTheDocument();
    }
    const vistas = within(acoes as HTMLElement).getByRole("group", {
      name: "Forma de ver",
    });
    expect(vistas).toHaveClass("portal-segmentado");
    expect(within(vistas).getByRole("button", { name: "Mês" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("feriado: o nome ao lado do número e a célula hachurada", async () => {
    montar();
    await screen.findAllByText("Feriado sintético");
    const celula = document.querySelector(
      ".portal-calendario__celula--feriado",
    )!;
    expect(celula).not.toBeNull();
    const topo = celula.querySelector(".portal-calendario__celula-topo")!;
    expect(topo.querySelector(".portal-calendario__numero")).toHaveTextContent(
      "28",
    );
    expect(
      topo.querySelector(".portal-calendario__feriado-nome"),
    ).toHaveTextContent("Feriado sintético");
    // O feriado não se repete na lista de marcas do dia.
    expect(
      celula.querySelectorAll(".portal-calendario__marca--feriado"),
    ).toHaveLength(0);
    const css = readFileSync(
      "src/screens/portal/CalendarioPortal.css",
      "utf8",
    ).replace(/\r\n/g, "\n");
    expect(css).toMatch(
      /\.portal-calendario__celula--feriado \{[^}]*repeating-linear-gradient/,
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
