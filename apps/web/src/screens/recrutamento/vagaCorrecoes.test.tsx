/**
 * T231 — correções da vaga com cliente falso e dados sintéticos: quem
 * recebe o aviso de encerramento (R-122) e levar candidatos a outra vaga
 * (R-104). Os testes da Nova vaga (R-116 a R-120) foram para
 * `NovaVaga.test.tsx` (T232).
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ClienteDoRecrutamento } from "../../api/recrutamentoClient";
import { JanelaDeEncerrar, frasesSemEmail } from "./JanelasDaVaga";
import { JanelaDeOutraVaga, resumoDaOutraVaga } from "./JanelaDeOutraVaga";
import { niveisDaTrilha } from "./RecrutamentoModulo";

describe("T231 — encerrar e outra vaga", () => {
  it("R-122: quem recebe por etapa, quem está sem e-mail e quem não recebe", async () => {
    const cliente = {
      previaDoEncerramento: vi.fn().mockResolvedValue({
        avisados: 3,
        porEtapa: [
          { etapa: "inscritos", recebem: 2, total: 3 },
          { etapa: "entrevista", recebem: 1, total: 1 },
        ],
        semEmail: ["Bia Teste"],
        aprovados: 1,
        reprovados: 2,
      }),
      previaDoEmail: vi.fn().mockResolvedValue({ assunto: "", texto: "" }),
    } as unknown as ClienteDoRecrutamento;
    render(
      <JanelaDeEncerrar
        cliente={cliente}
        vaga={{
          id: "v1",
          titulo: "Analista",
          situacao: "publicada",
          candidatos: { total: 7 },
        }}
        onFechar={vi.fn()}
        onFeito={vi.fn()}
      />,
    );
    expect(await screen.findByText("2 de 3")).toBeInTheDocument();
    expect(screen.getByText("1 de 1")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Bia Teste está sem e-mail válido e não recebe o aviso.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("1 foi aprovado")).toBeInTheDocument();
  });

  it("R-104: leva as pessoas a outra vaga aberta, sem a vaga atual", async () => {
    const adicionarDoBanco = vi
      .fn()
      .mockResolvedValue({ adicionados: 1, jaEstavam: 1 });
    const cliente = {
      listarVagas: vi.fn().mockResolvedValue({
        vagas: [
          {
            id: "v1",
            titulo: "Atual",
            situacao: "publicada",
            area: null,
            candidatos: { total: 0 },
          },
          {
            id: "v2",
            titulo: "Suporte",
            situacao: "publicada",
            area: null,
            candidatos: { total: 3 },
          },
          {
            id: "v3",
            titulo: "Antiga",
            situacao: "encerrada",
            area: null,
            candidatos: { total: 1 },
          },
        ],
      }),
      adicionarDoBanco,
    } as unknown as ClienteDoRecrutamento;
    const onFeito = vi.fn();
    render(
      <JanelaDeOutraVaga
        cliente={cliente}
        vagaAtualId="v1"
        talentoIds={["t1", "t2", "t1"]}
        onFechar={vi.fn()}
        onFeito={onFeito}
      />,
    );
    const destino = await screen.findByRole("radio", { name: /Suporte/ });
    // T232 — a vaga mostra quantos candidatos já tem; o botão pede a escolha.
    expect(destino.closest("label")).toHaveTextContent("3 candidatos");
    expect(
      screen.getByText(/2 candidatos entram em Inscritos na vaga escolhida/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Escolha a vaga" }),
    ).toBeDisabled();
    expect(screen.queryByRole("radio", { name: /Atual/ })).toBeNull();
    expect(screen.queryByRole("radio", { name: /Antiga/ })).toBeNull();
    fireEvent.click(destino);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar 2" }));
    await waitFor(() =>
      expect(adicionarDoBanco).toHaveBeenCalledWith("v2", ["t1", "t2"]),
    );
    const r = onFeito.mock.calls[0]![0];
    expect(resumoDaOutraVaga(r)).toEqual({
      titulo: "1 candidato entrou em Suporte",
      texto: "1 pessoa já estava nessa vaga e não foi duplicada.",
    });
  });
});

describe("T231 — trilha com o título da vaga (R-124)", () => {
  it('usa o título conhecido e "Vaga" enquanto carrega', () => {
    const rota = {
      tela: "candidato",
      vagaId: "v1",
      candidaturaId: "c1",
    } as const;
    expect(
      niveisDaTrilha(rota, vi.fn(), { v1: "Analista de testes" })?.map(
        (n) => n.rotulo,
      ),
    ).toEqual(["Analista de testes", "Candidato"]);
    expect(niveisDaTrilha(rota, vi.fn())?.[0]?.rotulo).toBe("Vaga");
  });
});

describe("T232 — a Página de carreiras é item do menu", () => {
  it("a trilha não repete o nome que o menu já pôs", () => {
    expect(niveisDaTrilha({ tela: "carreiras" }, vi.fn())).toBeNull();
  });
});

describe("R-122 — quem fica sem o aviso do encerramento", () => {
  it("lista até cinco nomes e resume o resto em e mais N", () => {
    expect(frasesSemEmail(["Ana"])).toBe(
      "Ana está sem e-mail válido e não recebe o aviso.",
    );
    expect(frasesSemEmail(["Ana", "Bia"])).toBe(
      "Ana e Bia estão sem e-mail válido e não recebem o aviso.",
    );
    expect(frasesSemEmail(["A", "B", "C", "D", "E", "F", "G"])).toBe(
      "A, B, C, D, E e mais 2 estão sem e-mail válido e não recebem o aviso.",
    );
  });
});
