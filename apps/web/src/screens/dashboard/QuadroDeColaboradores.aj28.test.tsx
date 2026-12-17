/**
 * T247 (AJ-28) — o Quadro de colaboradores com a linha das pessoas ativas e
 * as mini barras de entradas (para cima) e saídas (para baixo).
 * Dados sintéticos.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  QuadroDeColaboradores,
  type HistoricoDoQuadro,
} from "./QuadroDeColaboradores";

const PERIODO = {
  ano: 2026,
  inicio: "2026-01-01",
  fim: "2026-12-31",
  meses: 12,
  ateHoje: false,
};

const ENTRADAS = Array.from({ length: 12 }, (_, m) => (m === 1 ? 2 : 0));
const SAIDAS = Array.from({ length: 12 }, (_, m) => (m === 6 ? 1 : 0));

const HISTORICO: HistoricoDoQuadro = {
  ativosNoInicio: 10,
  ativosNoFim: Array.from({ length: 12 }, (_, m) =>
    m < 1 ? 10 : m < 6 ? 12 : 11,
  ),
  turnover: Array.from({ length: 12 }, (_, m) => (m === 6 ? 8.7 : 0)),
  crescimento: 10,
};

function Quadro({
  historico = HISTORICO,
  entradas = ENTRADAS,
  saidas = SAIDAS,
}: {
  readonly historico?: HistoricoDoQuadro | null;
  readonly entradas?: readonly number[];
  readonly saidas?: readonly number[];
}) {
  return (
    <QuadroDeColaboradores
      idTitulo="quadro"
      empresa="Empresa Teste"
      periodo={PERIODO}
      quando="em 2026"
      ativosHoje={11}
      dados={{ entradas, saidas }}
      semDados={null}
      vista="grafico"
      onTrocarVista={() => {}}
      onAnunciar={() => {}}
      historico={historico}
    />
  );
}

const quadro = () => screen.getByRole("region", { name: /Quadro/ });

describe("T247 (AJ-28) — Quadro de colaboradores", () => {
  it("linha das pessoas ativas: área, linha e os pontos do início e do fim", () => {
    render(<Quadro />);
    const linha = quadro().querySelector(".dashboard__linha-ativos");
    expect(linha).not.toBeNull();
    expect(linha).toHaveAttribute("aria-hidden", "true");
    expect(
      linha!.querySelector(".dashboard__linha-ativos-area"),
    ).not.toBeNull();
    expect(
      linha!.querySelector(".dashboard__linha-ativos-traco"),
    ).not.toBeNull();
    const inicio = quadro().querySelector(".dashboard__ponto-ativos--inicio");
    const fim = quadro().querySelector(".dashboard__ponto-ativos--fim");
    expect(inicio).not.toBeNull();
    expect(fim).not.toBeNull();
    expect(
      quadro().querySelector(".dashboard__ponto-ativos-valor"),
    ).toHaveTextContent("10");
    // Eixo das pessoas: 0, o meio e o topo.
    expect(
      [...quadro().querySelectorAll(".dashboard__eixo-ativos li")].map(
        (l) => l.textContent,
      ),
    ).toEqual(["16", "8", "0"]);
  });

  it("mini barras: entradas para cima, saídas para baixo, com o eixo +N / 0 / −N", () => {
    render(<Quadro />);
    expect(quadro()).toHaveTextContent("Entradas e saídas por mês");
    const colunas = quadro().querySelectorAll(".dashboard__coluna");
    expect(colunas).toHaveLength(12);
    const fev = colunas[1]!;
    expect(
      fev.querySelector(
        ".dashboard__barras-cima .dashboard__barra-mes--admissao",
      ),
    ).toHaveStyle({ height: "100%" });
    const jul = colunas[6]!;
    expect(
      jul.querySelector(
        ".dashboard__barras-baixo .dashboard__barra-mes--desligamento",
      ),
    ).toHaveStyle({ height: "50%" });
    expect(
      [...quadro().querySelectorAll(".dashboard__eixo-barras li")].map(
        (l) => l.textContent,
      ),
    ).toEqual(["+2", "0", "−2"]);
  });

  it("o mês aberto mostra ativos no fim e turnover, além de entradas e saídas", () => {
    render(<Quadro />);
    const julho = screen.getByRole("button", { name: "Julho de 2026" });
    fireEvent.focus(julho);
    const dica = screen.getByRole("tooltip");
    expect(dica).toHaveTextContent("Julho de 2026");
    expect(dica).toHaveTextContent("Ativos no fim do mês11");
    expect(dica).toHaveTextContent("Turnover do mês8,7%");
    expect(dica).toHaveTextContent("Saídas1");
  });

  it("totais: o período, a proporção entre entradas e saídas e o saldo com a seta", () => {
    render(<Quadro />);
    const q = quadro();
    expect(q.querySelector(".dashboard__totais-periodo")).toHaveTextContent(
      "2026 · jan a dez",
    );
    const partes = q.querySelectorAll(".dashboard__proporcao-parte");
    expect(partes).toHaveLength(2);
    expect(partes[0]).toHaveStyle({ flexGrow: "2" });
    expect(partes[1]).toHaveStyle({ flexGrow: "1" });
    const saldo = q.querySelector(".dashboard__saldo");
    expect(saldo).toHaveClass("dashboard__saldo--alta");
    expect(saldo).toHaveTextContent("+1↑");
    expect(q).toHaveTextContent("67% das movimentações foram entradas");
  });

  it("sem entradas nem saídas, a linha das pessoas ativas continua aparecendo", () => {
    render(
      <Quadro
        entradas={Array.from({ length: 12 }, () => 0)}
        saidas={Array.from({ length: 12 }, () => 0)}
      />,
    );
    expect(quadro().querySelector(".dashboard__linha-ativos")).not.toBeNull();
    expect(quadro()).not.toHaveTextContent("Nenhuma entrada ou saída");
  });

  it("sem os indicadores do ano: sem a linha (nunca zero no lugar)", () => {
    render(<Quadro historico={null} />);
    expect(quadro().querySelector(".dashboard__linha-ativos")).toBeNull();
    expect(
      within(quadro()).getByRole("group", { name: /Entradas e saídas/ }),
    ).toBeInTheDocument();
  });
});
