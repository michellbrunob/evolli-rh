import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PesquisasDoPortal } from "../../api/portalClient";
import { contextoDeTeste, NoPortal } from "./portalDeTeste";

const api = vi.hoisted(() => ({
  listarPesquisas: vi.fn(),
  abrirPesquisa: vi.fn(),
}));
vi.mock("../../api/portalClient", () => api);
// A tela de resposta é a do link público: aqui, só o que ela recebe.
vi.mock("../publico/ResponderPesquisa", () => ({
  ResponderPesquisa: (p: {
    token: string;
    passeInicial?: { passe: string; primeiroNome: string };
    noPortal?: boolean;
  }) => (
    <p>
      {`Respondendo ${p.token} ${p.passeInicial ? `com passe ${p.passeInicial.passe}` : "sem passe"}${p.noPortal ? " no Portal" : ""}`}
    </p>
  ),
}));

import { PesquisasPortal } from "./PesquisasPortal";

const DADOS: PesquisasDoPortal = {
  paraResponder: [
    {
      id: "p1",
      nome: "Pulso sintético",
      descricao: "Leva poucos minutos.",
      modelo: "pulso",
      identificacao: "identificada",
      enviadaEm: "2026-11-30T12:00:00.000Z",
      encerraEm: null,
      perguntas: 1,
      minutosEstimados: 1,
    },
    {
      id: "p2",
      nome: "Clima sintético",
      descricao: null,
      modelo: "clima",
      identificacao: "anonima",
      enviadaEm: null,
      encerraEm: null,
      perguntas: 12,
      minutosEstimados: 4,
    },
  ],
  respondidas: [
    {
      id: "p3",
      nome: "eNPS antigo",
      modelo: "enps",
      identificacao: "confidencial",
      respondidaEm: "2026-10-01",
    },
  ],
};

beforeEach(() => {
  api.listarPesquisas.mockReset().mockResolvedValue(DADOS);
  api.abrirPesquisa.mockReset();
});

describe("T224 — Pesquisas no Portal", () => {
  it("abas com contagem, cartão com modo, perguntas e privacidade", async () => {
    render(
      <NoPortal>
        <PesquisasPortal />
      </NoPortal>,
    );
    const aba = await screen.findByRole("tab", { name: "Para responder · 2" });
    expect(aba).toHaveAttribute("aria-selected", "true");
    const cartao = screen.getByRole("article", { name: "Pulso sintético" });
    expect(within(cartao).getByText("1 pergunta")).toBeInTheDocument();
    expect(within(cartao).getByText("Identificada")).toBeInTheDocument();
    expect(
      within(cartao).getByText("Enviada em 30/11/2026"),
    ).toBeInTheDocument();
    expect(
      within(cartao).getByText("O RH vê suas respostas com o seu nome."),
    ).toBeInTheDocument();
    const anonima = screen.getByRole("article", { name: "Clima sintético" });
    expect(within(anonima).getByText("12 perguntas")).toBeInTheDocument();
    // T224 — tempo estimado no cartão: a MESMA função da introdução da
    // resposta (minutos fixos do modelo ou a regra), não o número da lista.
    expect(
      within(anonima).getByText("Cerca de 15 minutos"),
    ).toBeInTheDocument();
    expect(within(cartao).getByText("Cerca de 2 minutos")).toBeInTheDocument();
    expect(within(cartao).queryByText("Cerca de 1 minuto")).toBeNull();
    expect(
      within(anonima).getByText("Ninguém consegue ligar a resposta a você."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Respondidas · 1" }));
    expect(screen.getByText("eNPS antigo")).toBeInTheDocument();
    expect(screen.getByText(/Respondida em 01\/10\/2026/)).toBeInTheDocument();
  });

  it("Responder agora abre a resposta já identificada e Voltar relê tudo", async () => {
    api.abrirPesquisa.mockResolvedValue({
      token: "tok",
      passe: "passe-1",
      primeiroNome: "Pessoa",
    });
    const contexto = contextoDeTeste();
    render(
      <NoPortal contexto={contexto}>
        <PesquisasPortal />
      </NoPortal>,
    );
    const cartao = await screen.findByRole("article", {
      name: "Pulso sintético",
    });
    fireEvent.click(
      within(cartao).getByRole("button", { name: "Responder agora" }),
    );
    expect(
      await screen.findByText("Respondendo tok com passe passe-1 no Portal"),
    ).toBeInTheDocument();
    // Tela cheia: fora da tela do Portal (direto no body).
    const cheia = screen.getByRole("dialog", { name: "Responder pesquisa" });
    expect(cheia.parentElement).toBe(document.body);
    expect(api.abrirPesquisa).toHaveBeenCalledWith("p1");
    const voltar = screen.getByRole("button", {
      name: "Voltar para pesquisas",
    });
    expect(voltar).toHaveFocus();
    fireEvent.click(voltar);
    await screen.findByRole("tab", { name: "Para responder · 2" });
    expect(api.listarPesquisas).toHaveBeenCalledTimes(2);
    expect(contexto.recarregarPerfil).toHaveBeenCalled();
  });

  it("anônima: abre sem passe", async () => {
    api.abrirPesquisa.mockResolvedValue({
      token: "tok2",
      passe: null,
      primeiroNome: null,
    });
    render(
      <NoPortal>
        <PesquisasPortal />
      </NoPortal>,
    );
    const cartao = await screen.findByRole("article", {
      name: "Clima sintético",
    });
    fireEvent.click(
      within(cartao).getByRole("button", { name: "Responder agora" }),
    );
    expect(
      await screen.findByText("Respondendo tok2 sem passe no Portal"),
    ).toBeInTheDocument();
  });

  it("pesquisa indisponível: avisa", async () => {
    api.abrirPesquisa.mockRejectedValue(new Error("409"));
    render(
      <NoPortal>
        <PesquisasPortal />
      </NoPortal>,
    );
    const cartao = await screen.findByRole("article", {
      name: "Pulso sintético",
    });
    fireEvent.click(
      within(cartao).getByRole("button", { name: "Responder agora" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "não está disponível agora",
    );
  });

  it("vazios: nada para responder e nada respondido", async () => {
    api.listarPesquisas.mockResolvedValue({
      paraResponder: [],
      respondidas: [],
    });
    render(
      <NoPortal>
        <PesquisasPortal />
      </NoPortal>,
    );
    expect(
      await screen.findByText("Nenhuma pesquisa para responder"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Respondidas · 0" }));
    expect(
      screen.getByText("Você ainda não respondeu pesquisas"),
    ).toBeInTheDocument();
  });
});
