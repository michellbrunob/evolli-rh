/**
 * T231 — R-17: a pesquisa do candidato sem login. As chamadas vão para as
 * rotas do Recrutamento; o CPF confirma a pessoa (recusas pelo status) e o
 * passe abre a tela de resposta já identificada. Dados sintéticos.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  ClientePesquisaPublica,
  PesquisaPublica,
} from "../../api/pesquisaPublicaClient";
import { ErroPesquisaPublica } from "../../api/pesquisaPublicaClient";
import {
  criarClienteDoCandidato,
  PesquisaDoCandidato,
  rotaDoCandidato,
  textoDaRecusa,
} from "./PesquisaDoCandidato";

const TOKEN = "a".repeat(32);

const PESQUISA = {
  empresa: "Empresa Teste",
  nome: "Como foi o processo",
  boasVindas: null,
  modelo: "personalizada",
  identificacao: "identificada",
  totalPerguntas: 1,
  minutosEstimados: 1,
  secoes: [
    {
      id: "s1",
      titulo: "Geral",
      perguntas: [
        {
          id: "p1",
          tipo: "texto_curto",
          texto: "O que achou?",
          obrigatoria: false,
        },
      ],
    },
  ],
  grupos: [],
} as unknown as PesquisaPublica;

describe("T231 — pesquisa do candidato", () => {
  it("as chamadas vão para as rotas do Recrutamento", async () => {
    expect(rotaDoCandidato(`/v1/publico/pesquisas/${TOKEN}/identificar`)).toBe(
      `/v1/publico/recrutamento/pesquisas/${TOKEN}/identificar`,
    );
    expect(rotaDoCandidato("/v1/outra")).toBe("/v1/outra");
    const buscar = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ passe: "p", primeiroNome: "Ana" })),
      );
    const r = await criarClienteDoCandidato(buscar).identificar(TOKEN, {
      cpf: "12345678909",
      dataNascimento: "",
    });
    expect(r).toEqual({ passe: "p", primeiroNome: "Ana" });
    expect(buscar.mock.calls[0]![0]).toBe(
      `/v1/publico/recrutamento/pesquisas/${TOKEN}/identificar`,
    );
  });

  it("cada recusa tem o seu texto", () => {
    expect(textoDaRecusa(401)).toMatch(/não confere/);
    expect(textoDaRecusa(429)).toMatch(/15 minutos/);
    expect(textoDaRecusa(409)).toMatch(/já foi respondida/);
    expect(textoDaRecusa(410)).toMatch(/não aceita mais/);
    expect(textoDaRecusa(500)).toMatch(/Tente de novo/);
  });

  it("CPF errado mostra a recusa; o certo abre a resposta já identificada", async () => {
    const identificar = vi
      .fn()
      .mockRejectedValueOnce(new ErroPesquisaPublica(401))
      .mockResolvedValue({ passe: "passe", primeiroNome: "Ana" });
    const cliente: ClientePesquisaPublica = {
      abrir: vi.fn().mockResolvedValue(PESQUISA),
      identificar,
      enviarRespostas: vi.fn(),
    };
    render(<PesquisaDoCandidato token={TOKEN} cliente={cliente} />);
    const cpf = await screen.findByLabelText("CPF");
    fireEvent.change(cpf, { target: { value: "123" } });
    expect(cpf).toHaveValue("123");
    fireEvent.click(screen.getByRole("button", { name: "Começar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/11 dígitos/);
    expect(identificar).not.toHaveBeenCalled();

    fireEvent.change(cpf, { target: { value: "12345678909" } });
    expect(cpf).toHaveValue("123.456.789-09");
    fireEvent.click(screen.getByRole("button", { name: "Começar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/não confere/);
    expect(identificar).toHaveBeenLastCalledWith(TOKEN, {
      cpf: "12345678909",
      dataNascimento: "",
    });

    fireEvent.click(screen.getByRole("button", { name: "Começar" }));
    await waitFor(() =>
      expect(screen.queryByLabelText("CPF")).not.toBeInTheDocument(),
    );
    expect(
      await screen.findByRole("heading", { name: /Como foi o processo/ }),
    ).toBeInTheDocument();
    expect(identificar).toHaveBeenCalledTimes(2);
  });

  it("pesquisa encerrada não pede CPF", async () => {
    const cliente: ClientePesquisaPublica = {
      abrir: vi.fn().mockResolvedValue({ indisponivel: "encerrada" }),
      identificar: vi.fn(),
      enviarRespostas: vi.fn(),
    };
    render(<PesquisaDoCandidato token={TOKEN} cliente={cliente} />);
    expect(await screen.findByText("Pesquisa encerrada")).toBeInTheDocument();
    expect(screen.queryByLabelText("CPF")).not.toBeInTheDocument();
  });
});
