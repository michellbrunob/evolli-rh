import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesenvolvimentoDoPortal } from "../../api/portalClient";
import { NoPortal } from "./portalDeTeste";

const api = vi.hoisted(() => ({ obterDesenvolvimento: vi.fn() }));
vi.mock("../../api/portalClient", () => api);

import { DesenvolvimentoPortal, textoDoHtml } from "./DesenvolvimentoPortal";

const DADOS: DesenvolvimentoDoPortal = {
  pdis: [
    {
      id: "pdi1",
      titulo: "Crescer em análise",
      descricao: null,
      foco: "crescer_no_cargo",
      inicio: "2026-01-01",
      fim: "2026-12-31",
      estado: "em_andamento",
      concluidoEm: null,
      gestor: "Gestora Sintética",
      categorias: [
        {
          id: "c1",
          nome: "Técnico",
          pontos: [
            {
              id: "pt1",
              titulo: "Dominar relatórios",
              descricao: null,
              prazo: "2026-06-30",
              resultado: null,
              entregaveis: [
                {
                  id: "e1",
                  titulo: "Curso de planilhas",
                  estado: "concluido",
                  peso: 100,
                },
              ],
            },
          ],
        },
      ],
      conversas: [
        {
          id: "cv1",
          dataPrevista: null,
          realizadaEm: "2026-03-01",
          andamento: "no_ritmo",
          texto: "Boa evolução.",
        },
      ],
    },
  ],
  reunioes: [
    {
      id: "r1",
      data: "2026-11-20",
      horario: "10:00",
      gestor: "Gestora Sintética",
      comentarios:
        "<p>Primeiro ponto</p><ul><li>Item <strong>forte</strong></li></ul><script>x()</script>",
      entregaveis: [
        {
          id: "re1",
          titulo: "Enviar relatório",
          responsavel: "colaborador",
          prazo: null,
          concluido: false,
        },
      ],
    },
  ],
};

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  api.obterDesenvolvimento.mockReset().mockResolvedValue(DADOS);
});

describe("T224 — Meu desenvolvimento", () => {
  it("PDI só leitura: estado, foco, período, pontos, entregáveis e conversa", async () => {
    render(
      <NoPortal>
        <DesenvolvimentoPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByRole("heading", { name: "Crescer em análise" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Em andamento")).toBeInTheDocument();
    expect(screen.getByText("Crescer no cargo")).toBeInTheDocument();
    expect(screen.getByText("01/01/2026 a 31/12/2026")).toBeInTheDocument();
    expect(screen.getByText(/Prazo: 30\/06\/2026/)).toBeInTheDocument();
    expect(screen.getByText("Curso de planilhas")).toBeInTheDocument();
    expect(
      screen.getByText(/Realizada em 01\/03\/2026 · No ritmo/),
    ).toBeInTheDocument();
    // Sem IA e sem edição: só leitura.
    expect(
      screen.queryByRole("button", { name: /quiz|IA|editar/i }),
    ).toBeNull();
  });

  it("1:1: comentários viram texto (nada de HTML) e entregáveis", async () => {
    render(
      <NoPortal>
        <DesenvolvimentoPortal />
      </NoPortal>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Reuniões 1:1" }));
    expect(screen.getByText("1 reunião registrada")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "1:1 de 20/11/2026 às 10:00" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Primeiro ponto")).toBeInTheDocument();
    expect(screen.getByText("Item forte")).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText("Enviar relatório")).toBeInTheDocument();
    expect(screen.getByText("Em aberto")).toBeInTheDocument();
  });

  it("vazios", async () => {
    api.obterDesenvolvimento.mockResolvedValue({ pdis: [], reunioes: [] });
    render(
      <NoPortal>
        <DesenvolvimentoPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByText("Você ainda não tem um PDI"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Reuniões 1:1" }));
    expect(screen.getByText("Nenhuma reunião 1:1 ainda")).toBeInTheDocument();
    // P-33 — o vazio da 1:1 tem ícone (com halo) e o texto da tabela L.2.
    expect(document.querySelector(".portal-vazio__icone--halo")).not.toBeNull();
    expect(
      screen.getByText(
        "A 1:1 aparece aqui quando o seu gestor ou o RH registrar a conversa, com o que foi conversado e os entregáveis combinados.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("O seu PDI e as reuniões 1:1 com o seu gestor."),
    ).toBeInTheDocument();
  });

  it("textoDoHtml: separa parágrafos e descarta marcação", () => {
    expect(textoDoHtml("<p>a</p><p>b<br>c</p>")).toEqual(["a", "b", "c"]);
    expect(textoDoHtml(null)).toEqual([]);
  });
});

describe("T224 — aba 1:1 no endereço", () => {
  beforeEach(() => {
    api.obterDesenvolvimento.mockResolvedValue(DADOS);
  });

  it("?aba=reunioes abre a 1:1; trocar de aba muda o endereço", async () => {
    window.history.replaceState(
      null,
      "",
      "/#/portal/desenvolvimento?aba=reunioes",
    );
    render(
      <NoPortal>
        <DesenvolvimentoPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByRole("tab", { name: "Reuniões 1:1" }),
    ).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "PDI" }));
    expect(window.location.hash).toBe("#/portal/desenvolvimento");
    fireEvent.click(screen.getByRole("tab", { name: "Reuniões 1:1" }));
    expect(window.location.hash).toBe("#/portal/desenvolvimento?aba=reunioes");
    // Voltar/Avançar (ou endereço digitado) mandam na aba.
    window.history.replaceState(null, "", "/#/portal/desenvolvimento");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(await screen.findByRole("tab", { name: "PDI" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    window.history.replaceState(null, "", "/");
  });
});
