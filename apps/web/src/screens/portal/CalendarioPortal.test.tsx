import { readFileSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, vi } from "vitest";
import { assentar, it } from "../../test/itAssentado";
import type {
  CalendarioDoPortal,
  PerfilDoPortal,
} from "../../api/portalClient";
import { diaCivilDeHoje } from "../../format/data";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";
import {
  CalendarioPortal,
  diaCurtoComSemana,
  diaDaSemanaENumero,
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
    proximos: {
      evento: {
        id: "e9",
        titulo: "Encontro sintético",
        dia: `${somarMes(mes, 1)}-03`,
        inicio: `${somarMes(mes, 1)}-03T13:00:00.000Z`,
        fim: null,
        formato: "local",
        local: "Sala 1",
        presenca: "vou",
      },
      ferias: {
        inicio: `${somarMes(mes, 1)}-07`,
        fim: `${somarMes(mes, 1)}-17`,
        dias: 11,
        volta: `${somarMes(mes, 1)}-20`,
      },
      datas: [
        {
          dia: `${somarMes(mes, 1)}-02`,
          nome: "Feriado do mês seguinte",
          tipo: "feriado",
          voce: false,
        },
        {
          dia: `${somarMes(mes, 1)}-05`,
          nome: "Bruno Sintético",
          tipo: "aniversario",
          voce: false,
        },
      ],
    },
  };
}

function montar(celular = false) {
  const navegar = vi.fn();
  const ctx: ContextoDoPortal = {
    perfil: PERFIL,
    recarregarPerfil: vi.fn(),
    navegar,
    abrirAlterarSenha: vi.fn(),
    sair: vi.fn(),
    celular,
  };
  render(
    <ProvedorDoPortal value={ctx}>
      <CalendarioPortal />
    </ProvedorDoPortal>,
  );
  return { navegar };
}

describe("T224 — Calendário do Portal", () => {
  beforeEach(() => {
    vi.mocked(obterCalendario).mockReset();
    vi.mocked(obterCalendario).mockImplementation(async (m) => calendario(m));
  });

  it("T225 — evento do mural entra no dia, com o horário e o local", () => {
    const mapa = eventosDoMes({
      ...calendario(MES),
      eventos: [
        {
          id: "e1",
          titulo: "Café com o RH",
          dia: `${MES}-10`,
          inicio: `${MES}-10T13:00:00.000Z`,
          fim: `${MES}-10T14:00:00.000Z`,
          formato: "local",
          local: "Sala 2",
        },
      ],
    });
    expect(mapa.get(`${MES}-10`)).toEqual([
      {
        tipo: "evento",
        dia: `${MES}-10`,
        titulo: "Café com o RH",
        detalhe: "Sala 2",
        quando: "10:00 – 11:00",
      },
    ]);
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
    await assentar();
  });

  it("Próximos: título fora do cartão, cartão estreito com pontos coloridos", async () => {
    montar();
    const proximos = await screen.findByRole("region", { name: "Próximos" });
    expect(
      await within(proximos).findByText("Feriado do mês seguinte"),
    ).toBeInTheDocument();
    // P-21 — o nome é o título; "Aniversário" só no detalhe, com o dia curto.
    expect(within(proximos).getByText("Bruno Sintético")).toBeInTheDocument();
    expect(
      within(proximos).getByText(
        `Aniversário · ${diaCurtoComSemana(`${somarMes(MES, 1)}-05`)}`,
      ),
    ).toBeInTheDocument();
    expect(within(proximos).queryByText(/Aniversário · Bruno/)).toBeNull();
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

  it("R-20 — Próximos: o próximo evento com a presença e as próximas férias com a volta", async () => {
    const { navegar } = montar();
    const proximos = await screen.findByRole("region", { name: "Próximos" });
    const seguinte = somarMes(MES, 1);
    expect(
      await within(proximos).findByText("Encontro sintético"),
    ).toBeInTheDocument();
    expect(
      within(proximos).getByText(
        `${diaCurtoComSemana(`${seguinte}-03`)} · 10:00 · Sala 1`,
      ),
    ).toBeInTheDocument();
    expect(within(proximos).getByText("Sua presença: Você vai")).toBeVisible();
    expect(
      within(proximos).getByText(
        `11 dias · você volta em ${diaCurtoComSemana(`${seguinte}-20`)}`,
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      within(proximos).getByRole("button", { name: "Férias e ausências" }),
    );
    expect(navegar).toHaveBeenCalledWith("ferias");
  });

  it("R-20 — Próximos sem evento nem férias: só as datas", async () => {
    vi.mocked(obterCalendario).mockImplementation(async (m) => ({
      ...calendario(m),
      proximos: { ...calendario(m).proximos, evento: null, ferias: null },
    }));
    montar();
    const proximos = await screen.findByRole("region", { name: "Próximos" });
    expect(
      await within(proximos).findByText("Feriado do mês seguinte"),
    ).toBeInTheDocument();
    expect(within(proximos).queryByText(/Sua presença/)).toBeNull();
    expect(within(proximos).queryByText(/você volta em/)).toBeNull();
  });

  it("R-20 — ordem no dia: feriado, minhas ausências, eventos por horário, aniversários", () => {
    const dia = `${MES}-10`;
    const mapa = eventosDoMes({
      ...calendario(MES),
      feriados: [{ dia, nome: "Feriado sintético" }],
      aniversarios: [
        { nome: "Bruno Sintético", dia, voce: false },
        { nome: "Carla Sintética", dia, voce: false },
        { nome: "Dora Sintética", dia: `${MES}-11`, voce: false },
      ],
      ausencias: [
        {
          id: "a1",
          tipo: "day_off",
          inicio: dia,
          fim: dia,
          status: "aprovada",
        },
      ],
      eventos: [
        {
          id: "e2",
          titulo: "Tarde",
          dia,
          inicio: `${dia}T18:00:00.000Z`,
          fim: null,
          formato: "local",
          local: null,
        },
        {
          id: "e1",
          titulo: "Manhã",
          dia,
          inicio: `${dia}T12:00:00.000Z`,
          fim: null,
          formato: "online",
          local: null,
        },
      ],
    });
    expect(mapa.get(dia)!.map((e) => e.tipo)).toEqual([
      "feriado",
      "ausencia",
      "evento",
      "evento",
      "aniversario",
    ]);
    expect(
      mapa
        .get(dia)!
        .map((e) => e.titulo)
        .slice(2),
    ).toEqual(["Manhã", "Tarde", "2 aniversariantes"]);
    expect(mapa.get(dia)!.at(-1)!.detalhe).toBe(
      "Bruno Sintético e Carla Sintética",
    );
    // Um só no dia: o nome.
    expect(mapa.get(`${MES}-11`)!.map((e) => e.titulo)).toEqual([
      "Dora Sintética",
    ]);
  });

  it("T234 — ponto facultativo: rotulado como tal no dia, na lista e nos Próximos", async () => {
    const seguinte = somarMes(MES, 1);
    vi.mocked(obterCalendario).mockImplementation(async (m) => ({
      ...calendario(m),
      feriados: [
        { dia: `${m}-28`, nome: "Feriado sintético", fecha: true },
        { dia: `${m}-26`, nome: "Ponto sintético", fecha: false },
      ],
      proximos: {
        ...calendario(m).proximos,
        datas: [
          {
            dia: `${seguinte}-02`,
            nome: "Ponto do mês seguinte",
            tipo: "feriado",
            voce: false,
            fecha: false,
          },
        ],
      },
    }));
    const mapa = eventosDoMes({
      ...calendario(MES),
      feriados: [{ dia: `${MES}-26`, nome: "Ponto sintético", fecha: false }],
    });
    expect(mapa.get(`${MES}-26`)![0]!.detalhe).toBe("Ponto facultativo");
    montar();
    const proximos = await screen.findByRole("region", { name: "Próximos" });
    expect(
      await within(proximos).findByText(
        `Ponto facultativo · ${diaCurtoComSemana(`${seguinte}-02`)}`,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    const lista = await screen.findByText("Ponto sintético", {
      selector: ".portal-calendario__lista .portal-lista__titulo",
    });
    expect(
      lista
        .closest(".portal-lista__texto")!
        .querySelector(".portal-lista__sub"),
    ).toHaveTextContent("Ponto facultativo");
  });

  it("R-20 — legenda com as quatro cores", async () => {
    montar();
    await screen.findAllByText("Feriado sintético");
    const itens = within(
      screen.getByRole("list", { name: "Legenda" }),
    ).getAllByRole("listitem");
    expect(itens.map((i) => i.textContent)).toEqual([
      "Eventos da empresa",
      "Feriados",
      "Aniversários",
      "Minhas férias e ausências",
    ]);
    expect(
      itens.map(
        (i) =>
          i
            .querySelector(".portal-calendario__ponto")!
            .className.split("--")[1],
      ),
    ).toEqual(["evento", "feriado", "aniversario", "ausencia"]);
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

  it("dia curto e grupo da lista: 'Qui, 10/12' e 'Sexta 25'", () => {
    expect(diaCurtoComSemana("2026-12-10")).toBe("Qui, 10/12");
    expect(diaDaSemanaENumero("2026-12-25")).toBe("Sexta 25");
    expect(diaDaSemanaENumero("2027-01-01")).toBe("Sexta 1");
  });

  it("P-20/P-22 — Próximos vem antes da grade; Hoje sempre ativo; aniversário só com o nome na célula", async () => {
    montar();
    await screen.findAllByText("Feriado sintético");
    const proximos = screen.getByRole("region", { name: "Próximos" });
    const grade = document.querySelector(".portal-calendario__quadro")!;
    expect(
      proximos.compareDocumentPosition(grade) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hoje" })).toBeEnabled();
    const marca = document.querySelector(
      ".portal-calendario__marca--aniversario",
    )!;
    expect(marca).toHaveTextContent("Bruno Sintético");
    expect(marca.textContent).not.toMatch(/Aniversário/);
    // T225 (C-06) — os eventos da empresa abrem a legenda.
    const legenda = screen.getByRole("list", { name: "Legenda" });
    expect(within(legenda).getAllByRole("listitem")[0]).toHaveTextContent(
      "Eventos da empresa",
    );
    expect(
      screen.getByText(
        "Eventos da Empresa Sintética, feriados, aniversários e as suas férias e ausências.",
      ),
    ).toBeInTheDocument();
  });

  it("P-23 — Lista: 'A partir de hoje', segue além do mês, 'Dia todo' e ícone por tipo", async () => {
    montar();
    await screen.findAllByText("Feriado sintético");
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    expect(
      await screen.findByRole("heading", { name: "A partir de hoje" }),
    ).toBeInTheDocument();
    // O mês seguinte também entra na lista.
    expect(obterCalendario).toHaveBeenCalledWith(somarMes(MES, 1));
    const seguinte = `${somarMes(MES, 1)}-28`;
    expect(
      await screen.findByText(diaDaSemanaENumero(seguinte)),
    ).toBeInTheDocument();
    const lista = document.querySelector(".portal-calendario__lista")!;
    expect(
      within(lista as HTMLElement).getAllByText("Dia todo").length,
    ).toBeGreaterThan(0);
    expect(
      lista.querySelectorAll(".portal-calendario__icone--feriado").length,
    ).toBeGreaterThan(0);
    expect(
      lista.querySelectorAll(".portal-calendario__icone--aniversario").length,
    ).toBeGreaterThan(0);
    expectSemIsoVisivel(document.body);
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

  it("R-20 — no celular, uma bolinha por tipo em cada dia da faixa", async () => {
    // Hoje: feriado, dois aniversários e as férias — três bolinhas.
    const hoje = diaCivilDeHoje();
    vi.mocked(obterCalendario).mockImplementation(async (m) => ({
      ...calendario(m),
      feriados: [{ dia: hoje, nome: "Feriado sintético" }],
      aniversarios: [
        { nome: "Bruno Sintético", dia: hoje, voce: false },
        { nome: "Carla Sintética", dia: hoje, voce: false },
      ],
      ausencias: [
        {
          id: "a1",
          tipo: "ferias",
          inicio: hoje,
          fim: hoje,
          status: "aprovada",
        },
      ],
    }));
    montar(true);
    const faixa = await screen.findByRole("group", { name: /Semana de/ });
    const botaoDeHoje = await within(faixa).findByRole("button", {
      name: /com feriado, férias e ausências, aniversários$/,
    });
    expect(
      [...botaoDeHoje.querySelectorAll(".portal-calendario__dia-ponto")].map(
        (p) => p.className.split("--")[1],
      ),
    ).toEqual(["feriado", "ausencia", "aniversario"]);
  });
});
