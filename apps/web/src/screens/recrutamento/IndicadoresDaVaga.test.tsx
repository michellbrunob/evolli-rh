/**
 * T231 — R-18: a aba Indicadores mostra o que o servidor calculou, com o
 * aviso de poucos dados, troca o período e abre o candidato parado. Dados
 * sintéticos.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  ClienteDoRecrutamento,
  IndicadoresDaVaga as Indicadores,
} from "../../api/recrutamentoClient";
import { IndicadoresDaVaga } from "./IndicadoresDaVaga";

const faixas = { ate2: 0, de3a5: 0, de6a10: 0, mais10: 1 };

const DADOS: Indicadores = {
  periodo: "tudo",
  poucos: false,
  total: 4,
  ultimos7: 1,
  serie14: Array.from({ length: 14 }, (_, i) => ({
    dia: `2026-11-${String(i + 1).padStart(2, "0")}`,
    total: i === 13 ? 2 : 0,
  })),
  emAndamento: 1,
  semTriagem: 1,
  taxaAprovacao: 50,
  tempoAteDecidir: 3,
  gargalo: { etapa: "triagem", dias: 4 },
  melhorDia: { dia: "2026-11-14", total: 2 },
  diasSemCandidatura: 0,
  funil: [
    { etapa: "inscritos", chegaram: 2, seguiram: 50, diasMedios: 1 },
    { etapa: "triagem", chegaram: 1, seguiram: 100, diasMedios: 4 },
    { etapa: "entrevista", chegaram: 1, seguiram: 100, diasMedios: 1 },
    { etapa: "aprovados", chegaram: 1, seguiram: null, diasMedios: null },
  ],
  ondeEstao: {
    inscritos: 1,
    triagem: 0,
    entrevista: 0,
    aprovados: 1,
    reprovados: 0,
  },
  tempoAberta: {
    dias: 13,
    mediaEmpresa: null,
    mediaArea: null,
    maisRapida: null,
  },
  meta: null,
  experiencia: { nao_informada: 2 },
  parados: {
    inscritos: faixas,
    triagem: { ...faixas, mais10: 0 },
    entrevista: { ...faixas, mais10: 0 },
  },
  esperando: [{ id: "c1", nome: "Ana Teste", etapa: "inscritos", dias: 12 }],
  reprovacoes: {
    total: 0,
    porMotivo: [],
    porEtapa: { inscritos: 0, triagem: 0, entrevista: 0, aprovados: 0 },
    retornoPorEmail: null,
    lista: [],
  },
};

describe("T231 — aba Indicadores", () => {
  it("mostra os números e troca o período", async () => {
    const indicadores = vi.fn().mockResolvedValue(DADOS);
    const onAbrirCandidato = vi.fn();
    render(
      <IndicadoresDaVaga
        cliente={{ indicadores } as unknown as ClienteDoRecrutamento}
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={onAbrirCandidato}
      />,
    );
    expect(
      (await screen.findByText("taxa de aprovação")).previousSibling,
    ).toHaveTextContent("50%");
    expect(
      screen.getByText(/Etapa mais lenta: Triagem \(4 dias\)/),
    ).toBeInTheDocument();
    expect(indicadores).toHaveBeenLastCalledWith("v1", "tudo");

    fireEvent.click(screen.getByRole("button", { name: /Ana Teste/ }));
    expect(onAbrirCandidato).toHaveBeenCalledWith("c1");

    fireEvent.click(screen.getByRole("button", { name: "Últimos 7 dias" }));
    await waitFor(() =>
      expect(indicadores).toHaveBeenLastCalledWith("v1", "7"),
    );
  });

  it("R-109 — com menos de 3 candidatos, só o aviso; Triar agora leva ao funil", async () => {
    const onTriar = vi.fn();
    render(
      <IndicadoresDaVaga
        cliente={
          {
            indicadores: vi
              .fn()
              .mockResolvedValue({ ...DADOS, poucos: true, total: 2 }),
          } as unknown as ClienteDoRecrutamento
        }
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={vi.fn()}
        onTriar={onTriar}
      />,
    );
    expect(
      await screen.findByText("Os gráficos chegam com a vaga andando"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Há 2 candidatos no período/)).toBeInTheDocument();
    expect(screen.queryByText("taxa de aprovação")).not.toBeInTheDocument();
    expect(screen.queryByText("Funil")).not.toBeInTheDocument();
    expect(
      screen.getByText("1 candidato esperando a triagem"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Triar agora" }));
    expect(onTriar).toHaveBeenCalledTimes(1);
  });

  it("R-108 — tabela de reprovações com busca e paginação", async () => {
    const lista = Array.from({ length: 12 }, (_, i) => ({
      id: `r${i + 1}`,
      nome: i === 11 ? "Bruna Exemplo" : `Pessoa ${i + 1}`,
      motivo: i === 11 ? "Pretensão salarial" : "Perfil técnico",
      comentario: null,
      etapa: "triagem" as const,
      data: "2026-11-10T12:00:00.000Z",
    }));
    const onAbrirCandidato = vi.fn();
    render(
      <IndicadoresDaVaga
        cliente={
          {
            indicadores: vi.fn().mockResolvedValue({
              ...DADOS,
              reprovacoes: {
                ...DADOS.reprovacoes,
                total: 12,
                porMotivo: [{ nome: "Perfil técnico", total: 11 }],
                lista,
              },
            }),
          } as unknown as ClienteDoRecrutamento
        }
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={onAbrirCandidato}
      />,
    );
    expect(await screen.findByText("Mostrando 1–10 de 12")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(screen.getByText("Mostrando 11–12 de 12")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Buscar por nome ou motivo"), {
      target: { value: "pretensao" },
    });
    expect(screen.getByText("Mostrando 1–1 de 1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bruna Exemplo" }));
    expect(onAbrirCandidato).toHaveBeenCalledWith("r12");
  });

  it("sem candidatos no período, o estado vazio", async () => {
    render(
      <IndicadoresDaVaga
        cliente={
          {
            indicadores: vi.fn().mockResolvedValue({ ...DADOS, total: 0 }),
          } as unknown as ClienteDoRecrutamento
        }
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={vi.fn()}
      />,
    );
    expect(
      await screen.findByText("Nenhum candidato no período"),
    ).toBeInTheDocument();
  });
});
