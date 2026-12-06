/**
 * T231 — correções da vaga com cliente falso e dados sintéticos: guarda de
 * saída própria (R-116), cidade da empresa (R-117), reordenar itens
 * (R-118), detalhe do benefício (R-119), "Editar" no topo da revisão
 * (R-120), quem recebe o aviso de encerramento (R-122) e levar candidatos
 * a outra vaga (R-104).
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ClienteDoRecrutamento } from "../../api/recrutamentoClient";
import { NovaVaga } from "./NovaVaga";
import { JanelaDeEncerrar, frasesSemEmail } from "./JanelasDaVaga";
import { JanelaDeOutraVaga, resumoDaOutraVaga } from "./JanelaDeOutraVaga";
import { niveisDaTrilha } from "./RecrutamentoModulo";

const VAGA = {
  id: "v1",
  situacao: "publicada",
  etapaAlcancada: 5,
  titulo: "Analista de testes",
  area: null,
  nivel: null,
  modeloTrabalho: "presencial",
  modeloTrabalhoOutro: null,
  cidade: "Campinas",
  uf: "SP",
  regime: "clt",
  regimeOutro: null,
  descricao: "Cuidar da qualidade.",
  responsabilidades: ["Escrever casos", "Rodar testes"],
  requisitosObrigatorios: ["Atenção"],
  requisitosDesejaveis: [],
  formacaoMinima: null,
  salarioMinimo: null,
  salarioMaximo: null,
  mostrarSalario: false,
  beneficios: [],
  perfilDesejado: null,
  competencias: [],
};

function clienteDaVaga(extra: Record<string, unknown> = {}) {
  return {
    beneficiosDisponiveis: vi
      .fn()
      .mockResolvedValue([
        { id: "b1", nome: "Vale-refeição", detalhe: "R$ 30,00 por dia útil" },
      ]),
    vaga: vi.fn().mockResolvedValue({ vaga: VAGA, candidatos: { total: 2 } }),
    localDaEmpresa: vi.fn().mockResolvedValue({ cidade: "Sorocaba", uf: "SP" }),
    ...extra,
  } as unknown as ClienteDoRecrutamento;
}

describe("T231 — nova vaga e edição", () => {
  it("R-117: a vaga nova começa com a cidade da empresa, sem contar como alteração", async () => {
    const onNavegar = vi.fn();
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-teste-117"
        empresaNome="Empresa Teste"
        onNavegar={onNavegar}
      />,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Cidade")).toHaveValue("Sorocaba"),
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: "Voltar para as vagas" })[0]!,
    );
    expect(onNavegar).toHaveBeenCalledWith({ tela: "lista", aba: "abertas" });
  });

  it("R-116 e R-118: reordenar conta como mudança e a saída lista o que mudou", async () => {
    const onNavegar = vi.fn();
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-teste"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={2}
        onNavegar={onNavegar}
      />,
    );
    const primeira = await screen.findByLabelText("Responsabilidade 1");
    expect(primeira).toHaveValue("Escrever casos");
    expect(
      screen.getByRole("button", { name: "Subir responsabilidade 1" }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Descer responsabilidade 1" }),
    );
    expect(screen.getByLabelText("Responsabilidade 1")).toHaveValue(
      "Rodar testes",
    );
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();

    fireEvent.click(
      screen.getAllByRole("button", { name: "Voltar para a vaga" })[0]!,
    );
    expect(
      await screen.findByText("Sair sem salvar as alterações?"),
    ).toBeInTheDocument();
    expect(screen.getByText(/— Mudou a ordem/)).toBeInTheDocument();
    expect(onNavegar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sair sem salvar" }));
    expect(onNavegar).toHaveBeenCalledWith({
      tela: "vaga",
      vagaId: "v1",
      aba: "sobre",
      vista: "quadro",
    });
  });

  it("R-119: o benefício do módulo mostra o detalhe do valor", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-teste"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={3}
        onNavegar={vi.fn()}
      />,
    );
    expect(
      await screen.findByText("R$ 30,00 por dia útil"),
    ).toBeInTheDocument();
  });

  it("R-120: o cartão do topo da revisão leva à etapa Sobre a vaga", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-teste"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={5}
        onNavegar={vi.fn()}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Editar sobre a vaga" }),
    );
    expect(await screen.findByLabelText("Cidade")).toHaveValue("Campinas");
  });
});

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
          { id: "v1", titulo: "Atual", situacao: "publicada", area: null },
          { id: "v2", titulo: "Suporte", situacao: "publicada", area: null },
          { id: "v3", titulo: "Antiga", situacao: "encerrada", area: null },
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
    expect(screen.queryByRole("radio", { name: /Atual/ })).toBeNull();
    expect(screen.queryByRole("radio", { name: /Antiga/ })).toBeNull();
    fireEvent.click(destino);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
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
    ).toEqual(["Vagas", "Analista de testes", "Candidato"]);
    expect(niveisDaTrilha(rota, vi.fn())?.[1]?.rotulo).toBe("Vaga");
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
