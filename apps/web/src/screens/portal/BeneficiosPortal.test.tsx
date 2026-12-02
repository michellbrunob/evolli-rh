import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BeneficiosDoPortal } from "../../api/portalClient";
import { diaCivilDeHoje } from "../../format/data";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";
import {
  BeneficiosPortal,
  competenciasRecentes,
  resumoDosBeneficios,
} from "./BeneficiosPortal";
import { somarMes } from "./CalendarioPortal";
import { NoPortal, contextoDeTeste } from "./portalDeTeste";
import { haQuanto } from "./BeneficiosPortal";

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

  it("cartão-resumo, cartões e o detalhe mês a mês", async () => {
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
    // Um só cartão-resumo: os 3 valores e a barra.
    const resumo = await screen.findByRole("region", { name: "Resumo do mês" });
    expect(within(resumo).getByText("R$ 160,00")).toBeInTheDocument();
    expect(within(resumo).getByText("1 de 2")).toBeInTheDocument();
    expect(within(resumo).getByText("R$ 740,00")).toBeInTheDocument();
    // A legenda da barra mostra o desconto da pessoa, não o valor total.
    const legenda = within(resumo).getByRole("list", {
      name: "Composição do mês",
    });
    expect(legenda).toHaveTextContent("Vale-refeição sintético");
    expect(legenda).toHaveTextContent("R$ 60,00");
    expect(legenda).not.toHaveTextContent("R$ 600,00");
    expect(document.querySelectorAll(".portal-indicadores")).toHaveLength(0);
    // Os benefícios em grade de cartões.
    expect(screen.getByText("2 benefícios")).toBeInTheDocument();
    const grade = document.querySelector(".portal-beneficios__grade")!;
    expect(grade.querySelectorAll(".portal-beneficios__cartao")).toHaveLength(
      2,
    );
    expect(screen.getByText("Pausado")).toBeInTheDocument();
    expectSemIsoVisivel(document.body);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver detalhes de Vale-refeição sintético",
      }),
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Vale-refeição sintético",
      }),
    ).toBeInTheDocument();
    expect(obterBeneficio).toHaveBeenCalledWith("b1", MES);
    expect(screen.getByText("01/01/2026")).toBeInTheDocument();
    expect(screen.getByText(/^há /)).toBeInTheDocument();
    expect(screen.getByText("Atual")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expectSemIsoVisivel(document.body);
    fireEvent.click(
      screen.getByRole("button", { name: /Voltar para benefícios/ }),
    );
    expect(await screen.findByText("2 benefícios")).toBeInTheDocument();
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
  });
});
