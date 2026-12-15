import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, vi } from "vitest";
import { assentar, it } from "../../test/itAssentado";
import type { BeneficiosDoPortal } from "../../api/portalClient";
import { diaCivilDeHoje, formatarCompetenciaNumerica } from "../../format/data";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";
import {
  BeneficiosPortal,
  competenciasRecentes,
  resumoDosBeneficios,
} from "./BeneficiosPortal";
import { somarMes } from "./CalendarioPortal";
import { NoPortal, contextoDeTeste } from "./portalDeTeste";
import { haQuanto } from "./BeneficiosPortal";
import { beneficioDaRota, rotaDoBeneficio, telaDaRota } from "./telasDoPortal";

vi.mock("../../api/portalClient", () => ({
  listarBeneficios: vi.fn(),
  obterBeneficio: vi.fn(),
}));
import { listarBeneficios, obterBeneficio } from "../../api/portalClient";

/** T224 — Benefícios do Portal. Valores em centavos; dados sintéticos. */
const MES = diaCivilDeHoje().slice(0, 7);

const lista = (competencia: string): BeneficiosDoPortal => ({
  competencia,
  salarioBruto: 3000,
  beneficios: [
    {
      id: "b1",
      nome: "Vale-refeição sintético",
      categoria: "alimentacao",
      situacao: "ativo",
      valor: 60000,
      empresa: 54000,
      desconto: 6000,
      adicional: 0,
    },
    {
      id: "b2",
      nome: "Plano sintético",
      categoria: "saude",
      situacao: "pausado",
      valor: 30000,
      empresa: 20000,
      desconto: 10000,
      adicional: 0,
    },
  ],
});

describe("T224 — Benefícios do Portal", () => {
  beforeEach(() => {
    vi.mocked(listarBeneficios).mockReset();
    vi.mocked(obterBeneficio).mockReset();
    vi.mocked(listarBeneficios).mockImplementation(async (c) =>
      lista(c ?? MES),
    );
  });

  it("rota própria do detalhe", () => {
    expect(telaDaRota("#/portal/beneficios/b1")).toBe("beneficios");
    expect(beneficioDaRota("#/portal/beneficios/b1")).toBe("b1");
    expect(beneficioDaRota("#/portal/beneficios")).toBeNull();
    expect(rotaDoBeneficio("b1")).toBe("#/portal/beneficios/b1");
    expect(telaDaRota("#/portal/ferias/x")).toBeNull();
  });

  it("resumo e competências", () => {
    expect(resumoDosBeneficios(lista(MES).beneficios)).toEqual({
      desconto: 16000,
      empresa: 74000,
      ativos: 1,
      total: 2,
    });
    const c = competenciasRecentes(diaCivilDeHoje());
    expect(c).toHaveLength(12);
    expect(c[0]).toBe(MES);
    expect(c[11]).toBe(somarMes(MES, -11));
  });

  it("P-24/P-25 — resumo sem títulos, cartões em 2 colunas fora de cartão", async () => {
    window.history.replaceState(null, "", "/#/portal/beneficios");
    render(
      <NoPortal>
        <BeneficiosPortal />
      </NoPortal>,
    );
    // Um só cartão-resumo (sem título visível): os 3 valores e a barra.
    const resumo = await screen.findByRole("region", { name: "Resumo do mês" });
    expect(within(resumo).queryByRole("heading")).toBeNull();
    const texto = (resumo.textContent ?? "").replace(/\s+/g, " ");
    expect(texto).toContain("R$ 160,00");
    expect(texto).toContain("1 de 2");
    expect(texto).toContain("R$ 740,00");
    // A legenda da barra mostra o desconto da pessoa, não o valor total.
    const legenda = within(resumo).getByRole("list", {
      name: "Composição do mês",
    });
    expect(legenda).toHaveTextContent("Vale-refeição sintético");
    expect(legenda).toHaveTextContent("R$ 60,00");
    expect(legenda).not.toHaveTextContent("R$ 600,00");
    expect(screen.queryByText("Composição do mês")).toBeNull();
    // Competência como mm/aaaa.
    expect(
      screen.getAllByText(formatarCompetenciaNumerica(MES)).length,
    ).toBeGreaterThan(0);
    // Os benefícios em grade de 2 colunas, direto na página.
    const grade = document.querySelector(".portal-beneficios__grade")!;
    expect(grade.closest(".portal-cartao")).toBeNull();
    const cartoes = grade.querySelectorAll(".portal-beneficios__cartao");
    expect(cartoes).toHaveLength(2);
    // Faixa inferior: "Seu desconto" e o botão "Ver detalhes".
    const pe = cartoes[0]!.querySelector(".portal-beneficios__rodape")!;
    expect(pe).toHaveTextContent("Seu desconto");
    expect(pe).toHaveTextContent("R$ 60,00");
    expect(
      within(pe as HTMLElement).getByRole("button", {
        name: "Ver detalhes de Vale-refeição sintético",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pausado")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Para incluir um dependente em um benefício, fale com o RH\./,
      ),
    ).toBeInTheDocument();
    expectSemIsoVisivel(document.body);
  });

  it("P-26 — detalhe com rota própria, selos, um cartão de 3 colunas e a tabela", async () => {
    window.history.replaceState(null, "", "/#/portal/beneficios");
    vi.mocked(obterBeneficio).mockResolvedValue({
      id: "b1",
      nome: "Vale-refeição sintético",
      categoria: "alimentacao",
      situacao: "ativo",
      desde: "2026-01-01",
      meses: [
        {
          competencia: somarMes(MES, -1),
          desconto: 6000,
          empresa: 54000,
          adicional: 0,
        },
        { competencia: MES, desconto: 6000, empresa: 54000, adicional: 0 },
      ],
    });
    render(
      <NoPortal>
        <BeneficiosPortal />
      </NoPortal>,
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Ver detalhes de Vale-refeição sintético",
      }),
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Vale-refeição sintético",
      }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/portal/beneficios/b1");
    expect(obterBeneficio).toHaveBeenCalledWith("b1", MES);
    expect(screen.getByText("Ativo")).toBeInTheDocument();
    // Um cartão só com os 3 números (sem os indicadores soltos).
    const numeros = document.querySelector(".portal-beneficios__numeros")!;
    expect(numeros).toHaveTextContent("Seu desconto");
    expect(numeros).toHaveTextContent("Pago pela empresa");
    expect(numeros).toHaveTextContent("Disponível desde");
    expect(
      numeros.querySelector(".portal-beneficios__empresa"),
    ).toHaveTextContent("R$ 540,00");
    expect(screen.getByText("01/01/2026")).toBeInTheDocument();
    expect(screen.getByText(/^há /)).toBeInTheDocument();
    expect(
      screen.getByText("Valores descontados na folha de cada competência"),
    ).toBeInTheDocument();
    expect(screen.getByText("Atual")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.queryByText("Meses com o benefício")).toBeNull();
    expectSemIsoVisivel(document.body);
    fireEvent.click(
      screen.getByRole("button", { name: /Voltar para benefícios/ }),
    );
    expect(window.location.hash).toBe("#/portal/beneficios");
    expect(
      await screen.findByRole("region", { name: "Resumo do mês" }),
    ).toBeInTheDocument();
  });

  it("P-26 — recarregar no endereço do detalhe abre o detalhe", async () => {
    window.history.replaceState(null, "", "/#/portal/beneficios/b2");
    vi.mocked(obterBeneficio).mockResolvedValue({
      id: "b2",
      nome: "Plano sintético",
      categoria: "saude",
      situacao: "pausado",
      desde: "2026-01-01",
      meses: [],
    });
    render(
      <NoPortal>
        <BeneficiosPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Plano sintético" }),
    ).toBeInTheDocument();
    expect(obterBeneficio).toHaveBeenCalledWith("b2", MES);
    window.history.replaceState(null, "", "/");
  });

  it("sem benefícios no mês: estado vazio", async () => {
    vi.mocked(listarBeneficios).mockResolvedValue({
      competencia: MES,
      salarioBruto: null,
      beneficios: [],
    });
    render(
      <NoPortal>
        <BeneficiosPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByText("Nenhum benefício neste mês"),
    ).toBeInTheDocument();
  });
});

describe("T224 — Benefícios no celular e o tempo relativo", () => {
  it("há quanto tempo, com plural", () => {
    expect(haQuanto("2026-11-20", "2026-12-01")).toBe("há menos de um mês");
    expect(haQuanto("2026-10-20", "2026-12-01")).toBe("há 1 mês");
    expect(haQuanto("2026-05-01", "2026-12-01")).toBe("há 7 meses");
    expect(haQuanto("2025-11-01", "2026-12-01")).toBe("há 1 ano");
    expect(haQuanto("2023-01-01", "2026-12-01")).toBe("há 3 anos");
  });

  it("celular: linha inteira clicável e a dica", async () => {
    window.history.replaceState(null, "", "/#/portal/beneficios");
    vi.mocked(listarBeneficios).mockImplementation(async (c) =>
      lista(c ?? MES),
    );
    vi.mocked(obterBeneficio).mockResolvedValue({
      id: "b2",
      nome: "Plano sintético",
      categoria: "saude",
      situacao: "pausado",
      desde: "2026-01-01",
      meses: [],
    });
    render(
      <NoPortal contexto={contextoDeTeste({ celular: true })}>
        <BeneficiosPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByText(
        "Toque em um benefício para ver o histórico mês a mês.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Plano sintético/ }));
    expect(obterBeneficio).toHaveBeenCalledWith("b2", MES);
    await assentar();
  });
});
