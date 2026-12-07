/**
 * T232 — R-10: a tela "Vaga publicada" (divulgação). Link com "Copiar link"
 * que vira "Link copiado", os 4 destinos com a dica, QR Code com Copiar
 * imagem, Baixar PNG e Cartaz A4 na própria tela, texto pronto e o rodapé
 * "Próximo passo". Sem link: as partes dizem por quê, sem ficar carregando.
 * Cliente falso, dados sintéticos.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type DetalheDaVaga,
} from "../../api/recrutamentoClient";
import { VAGA_VAZIA } from "./regrasDoRecrutamento";
import { VagaPublicada } from "./VagaPublicada";

function detalhe(p: Partial<DetalheDaVaga["vaga"]> = {}, comPagina = true) {
  return {
    vaga: {
      ...VAGA_VAZIA,
      id: "v1",
      codigo: "ab12cd",
      slug: "analista-sintetico",
      situacao: "publicada",
      titulo: "Analista Sintético",
      cidade: "Cidade Teste",
      uf: "MG",
      etapaAlcancada: 5,
      metaDias: null,
      publicadaEm: "2026-11-01T12:00:00.000Z",
      encerradaEm: null,
      primeiraContratacaoEm: null,
      criadoEm: "2026-11-01T12:00:00.000Z",
      atualizadoEm: "2026-11-01T12:00:00.000Z",
      atualizadoPorNome: null,
      ...p,
    },
    faltas: [],
    candidatos: { total: 0, etapas: {} },
    carreiras: comPagina ? { codigo: "001", slug: "empresa-teste" } : null,
  } as unknown as DetalheDaVaga;
}

function montar(vaga = vi.fn().mockResolvedValue(detalhe())) {
  const onNavegar = vi.fn();
  render(
    <VagaPublicada
      cliente={{ vaga } as unknown as ClienteDoRecrutamento}
      vagaId="v1"
      empresaNome="Empresa Teste"
      onNavegar={onNavegar}
    />,
  );
  return { onNavegar };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("T232 — Vaga publicada", () => {
  it("copiar o link troca o botão por 'Link copiado' por alguns instantes", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    montar();
    const botao = await screen.findByRole("button", { name: "Copiar link" });
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(botao);
    });
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("#/vaga/empresa-teste/ab12cd/analista-sintetico"),
    );
    expect(
      screen.getByRole("button", { name: "Link copiado" }),
    ).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(
      screen.getByRole("button", { name: "Copiar link" }),
    ).toBeInTheDocument();
  });

  it("os 4 destinos com a dica visível; QR com as 3 ações na tela", async () => {
    montar();
    await screen.findByRole("heading", { name: "Vaga publicada" });
    const compartilhar = screen.getByRole("group", {
      name: "Compartilhar direto",
    });
    for (const [nome, dica] of [
      ["LinkedIn", "Post ou mensagem"],
      ["WhatsApp", "Conversa ou grupo"],
      ["Facebook", "Página ou grupo"],
      ["E-mail", "Abre seu e-mail"],
    ])
      expect(
        within(compartilhar).getByRole("link", {
          name: new RegExp(`^${nome} ${dica}`),
        }),
      ).toBeInTheDocument();
    const qr = screen.getByRole("region", { name: "QR Code da vaga" });
    for (const b of ["Copiar imagem", "Baixar PNG", "Cartaz A4 (PDF)"])
      expect(within(qr).getByRole("button", { name: b })).toBeInTheDocument();
    expect(
      within(qr).getByRole("img", {
        name: "QR Code da vaga Analista Sintético",
      }),
    ).toBeInTheDocument();
  });

  it("rodapé: próximo passo, Criar outra vaga e Ir para a vaga", async () => {
    const { onNavegar } = montar();
    fireEvent.click(
      await screen.findByRole("button", { name: "Ir para a vaga" }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "vaga",
      vagaId: "v1",
      aba: "candidatos",
      vista: "quadro",
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar outra vaga" }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "novaVaga" });
    expect(
      screen.getByText("Próximo passo: acompanhar os candidatos"),
    ).toBeInTheDocument();
  });

  it("vaga não publicada e sem link: 'Vaga salva' e as partes explicam, sem carregar para sempre", async () => {
    montar(
      vi
        .fn()
        .mockResolvedValue(
          detalhe({ situacao: "rascunho", codigo: null, slug: null }, false),
        ),
    );
    expect(
      await screen.findByRole("heading", { name: "Vaga salva" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /não está publicada, então o link ainda não recebe candidatos/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("O QR Code aparece quando a vaga tiver link."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Copiar link" }),
    ).not.toBeInTheDocument();
  });

  it("vaga que não existe: aviso e volta para as vagas", async () => {
    const { onNavegar } = montar(
      vi.fn().mockRejectedValue(new ErroDoRecrutamento(404, "nao_encontrada")),
    );
    expect(
      await screen.findByText("Não encontramos esta vaga"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ir para as vagas" }));
    expect(onNavegar).toHaveBeenCalledWith({ tela: "lista", aba: "abertas" });
  });
});
