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
  it("P-30 — seções 'Para responder' e 'Respondidas', cartões com metadados e privacidade", async () => {
    render(
      <NoPortal>
        <PesquisasPortal />
      </NoPortal>,
    );
    // Seção com contador (sem pílulas de aba).
    const secao = await screen.findByRole("region", { name: /Para responder/ });
    expect(secao).toHaveTextContent("2");
    expect(screen.queryByRole("tab")).toBeNull();
    const cartao = within(secao).getByRole("article", {
      name: "Pulso sintético",
    });
    // Ícone acima do título; selo do tipo em contorno.
    const topo = cartao.querySelector(".portal-pesquisas__topo")!;
    expect(topo.firstElementChild).toHaveClass("portal-icone-quadro");
    expect(within(cartao).getByText("Pulso")).toHaveClass(
      "portal-pesquisas__selo",
    );
    // Metadados com ícone: tempo curto, modo e envio.
    const meta = within(cartao).getByRole("list", {
      name: "Sobre esta pesquisa",
    });
    expect(meta).toHaveTextContent("~2 min");
    expect(meta).toHaveTextContent("Identificada");
    expect(meta).toHaveTextContent("Enviada em 30/11/2026");
    expect(meta.querySelectorAll("svg").length).toBeGreaterThanOrEqual(3);
    expect(within(cartao).queryByText("1 pergunta")).toBeNull();
    // Rodapé: a frase de privacidade e "Responder agora".
    const rodape = cartao.querySelector(".portal-pesquisas__rodape")!;
    expect(rodape).toHaveTextContent("O RH vê suas respostas com o seu nome.");
    expect(
      within(rodape as HTMLElement).getByRole("button", {
        name: /Responder agora/,
      }),
    ).toBeInTheDocument();
    const anonima = within(secao).getByRole("article", {
      name: "Clima sintético",
    });
    // O mesmo cálculo do tempo da introdução (minutos do modelo).
    expect(anonima).toHaveTextContent("~15 min");
    expect(
      within(anonima).getByText("Ninguém consegue ligar a resposta a você."),
    ).toBeInTheDocument();
    // "Respondidas" é seção abaixo.
    const feitas = screen.getByRole("region", { name: /Respondidas/ });
    expect(within(feitas).getByText("eNPS antigo")).toBeInTheDocument();
    expect(
      within(feitas).getByText(/Respondida em 01\/10\/2026/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Sua opinião ajuda a empresa a melhorar\./),
    ).toBeInTheDocument();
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
    await screen.findByRole("region", { name: /Para responder/ });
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
    // Sem nenhuma respondida, a seção "Respondidas" não aparece.
    expect(screen.queryByRole("region", { name: /Respondidas/ })).toBeNull();
  });
});
