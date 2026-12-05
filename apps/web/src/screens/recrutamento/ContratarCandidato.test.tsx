/**
 * T229 — R-16: contratar abre a Nova admissão já existente, preenchida com
 * os dados da candidatura, e liga a candidatura ao colaborador que o
 * servidor criou. A falha da ligação não perde o colaborador: há "Registrar
 * de novo"; "já contratada" conta como feito. Só candidatura em Aprovados.
 * A Nova admissão em si tem os próprios testes: aqui ela é um dublê.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type FichaDoCandidato,
} from "../../api/recrutamentoClient";
import type { NovaAdmissaoScreenProps } from "../pessoas/NovaAdmissaoScreen";
import { GarantirAvisos } from "../pesquisas/avisos";
import { ContratarCandidato } from "./ContratarCandidato";

const recebidas: NovaAdmissaoScreenProps[] = [];
vi.mock("../pessoas/NovaAdmissaoScreen", () => ({
  NovaAdmissaoScreen: (props: NovaAdmissaoScreenProps) => {
    recebidas.push(props);
    return (
      <button type="button" onClick={() => props.onAdmitido?.("colab-1")}>
        Dublê: admitir
      </button>
    );
  },
}));

const VAGA = "11111111-1111-4111-8111-111111111111";
const CAND = "22222222-2222-4222-8222-222222222222";

function ficha(
  p: Partial<FichaDoCandidato["candidatura"]> = {},
): FichaDoCandidato {
  return {
    candidatura: {
      id: CAND,
      talentoId: "t1",
      nome: "Pessoa",
      sobrenome: "Candidata Sintética",
      email: "candidata@exemplo.test",
      telefone: "31999990000",
      cidade: null,
      uf: null,
      experiencia: null,
      etapa: "aprovados",
      etapaDesde: "2026-11-01T12:00:00.000Z",
      origem: "formulario",
      criadoEm: "2026-11-01T12:00:00.000Z",
      colaboradorId: null,
      contratadaEm: null,
      reprovadaEm: null,
      motivoReprovacao: null,
      motivoNome: null,
      temCurriculo: true,
      vagaId: VAGA,
      cpf: "52998224725",
      cep: null,
      bairro: null,
      mensagem: null,
      comentarioReprovacao: null,
      etapaAntesDaReprovacao: null,
      vaga: { id: VAGA, titulo: "Analista Sintético", situacao: "publicada" },
      ...p,
    },
  } as FichaDoCandidato;
}

function montar(
  f: FichaDoCandidato,
  registrar = vi.fn().mockResolvedValue({ ok: true }),
) {
  recebidas.length = 0;
  const cliente = {
    ficha: vi.fn().mockResolvedValue(f),
    registrarContratacao: registrar,
  } as unknown as ClienteDoRecrutamento;
  const onNavegar = vi.fn();
  render(
    <GarantirAvisos>
      <ContratarCandidato
        cliente={cliente}
        vagaId={VAGA}
        candidaturaId={CAND}
        papel="rh"
        onAbrirAdmitido={vi.fn()}
        onNavegar={onNavegar}
      />
    </GarantirAvisos>,
  );
  return { registrar, onNavegar };
}

describe("T229 — Contratar pela Nova admissão", () => {
  it("abre a Nova admissão preenchida com os dados da candidatura", async () => {
    montar(ficha());
    await screen.findByRole("button", { name: "Dublê: admitir" });
    expect(recebidas.at(-1)?.preenchimento).toEqual({
      nome: "Pessoa Candidata Sintética",
      email: "candidata@exemplo.test",
      telefone: "31999990000",
      cpf: "52998224725",
    });
    expect(recebidas.at(-1)?.papelDoAtor).toBe("rh");
  });

  it("o colaborador criado liga a candidatura (id da candidatura e do colaborador)", async () => {
    const { registrar } = montar(ficha());
    fireEvent.click(
      await screen.findByRole("button", { name: "Dublê: admitir" }),
    );
    await waitFor(() =>
      expect(registrar).toHaveBeenCalledWith(CAND, "colab-1"),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falha na ligação: avisa e permite registrar de novo, sem nova admissão", async () => {
    const registrar = vi
      .fn()
      .mockRejectedValueOnce(new ErroDoRecrutamento(503, {}))
      .mockResolvedValueOnce({ ok: true });
    montar(ficha(), registrar);
    fireEvent.click(
      await screen.findByRole("button", { name: "Dublê: admitir" }),
    );
    const novo = await screen.findByRole("button", {
      name: "Registrar de novo",
    });
    fireEvent.click(novo);
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(2));
    expect(registrar).toHaveBeenLastCalledWith(CAND, "colab-1");
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Registrar de novo" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("'já contratada' conta como feito", async () => {
    const registrar = vi
      .fn()
      .mockRejectedValue(
        new ErroDoRecrutamento(409, { codigo: "ja_contratada" }),
      );
    montar(ficha(), registrar);
    fireEvent.click(
      await screen.findByRole("button", { name: "Dublê: admitir" }),
    );
    await waitFor(() => expect(registrar).toHaveBeenCalled());
    expect(
      screen.queryByRole("button", { name: "Registrar de novo" }),
    ).not.toBeInTheDocument();
  });

  it("fora de Aprovados não abre a Nova admissão", async () => {
    montar(ficha({ etapa: "entrevista" }));
    expect(
      await screen.findByText(
        "Pessoa Candidata Sintética ainda não está em Aprovados",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Dublê: admitir" }),
    ).not.toBeInTheDocument();
  });

  it("candidatura já ligada a colaborador não contrata de novo", async () => {
    montar(ficha({ colaboradorId: "colab-0" }));
    expect(
      await screen.findByText("Pessoa Candidata Sintética já é colaborador"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Dublê: admitir" }),
    ).not.toBeInTheDocument();
  });
});
