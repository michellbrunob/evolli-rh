/**
 * T231 — R-18: a aba Indicadores mostra o que o servidor calculou, com o
 * aviso de poucos dados, troca o período e abre o candidato parado. Dados
 * sintéticos.
 *
 * T232 — cartões do topo, destaques (gargalo e para triar), exportar com
 * três saídas, poucos candidatos (cartões de candidatos, tempo e meta) e o
 * período sem candidatura.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  ClienteDoRecrutamento,
  IndicadoresDaVaga as Indicadores,
} from "../../api/recrutamentoClient";
import { MENSAGEM_EXPORTACAO_NAO_REGISTRADA } from "../../api/exportacoesClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../test/registroDeExportacao";
import { baixarArquivo } from "../dashboard/exportacao";
import { ProvedorDeAvisos } from "../pesquisas/avisos";
import { IndicadoresDaVaga } from "./IndicadoresDaVaga";

vi.mock("../dashboard/exportacao", async (original) => {
  const actual = await original<typeof import("../dashboard/exportacao")>();
  return { ...actual, baixarArquivo: vi.fn() };
});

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
  porDia: Array.from({ length: 14 }, (_, i) => ({
    dia: `2026-11-${String(i + 1).padStart(2, "0")}`,
    total: i === 13 ? 2 : i === 2 ? 2 : 0,
  })),
  emAndamento: 1,
  semTriagem: 1,
  paraTriar: { total: 1, id: "c1", dias: 12 },
  aprovados: 1,
  taxaAprovacao: 25,
  tempoAteDecidir: 3,
  gargalo: { etapa: "triagem", dias: 4 },
  melhorDia: { dia: "2026-11-14", total: 2 },
  diasSemCandidatura: 0,
  funil: [
    {
      etapa: "inscritos",
      chegaram: 2,
      seguiram: 50,
      diasMedios: 1,
      maisLenta: false,
    },
    {
      etapa: "triagem",
      chegaram: 1,
      seguiram: 100,
      diasMedios: 4,
      maisLenta: true,
    },
    {
      etapa: "entrevista",
      chegaram: 1,
      seguiram: 100,
      diasMedios: 1,
      maisLenta: false,
    },
    {
      etapa: "aprovados",
      chegaram: 1,
      seguiram: null,
      diasMedios: null,
      maisLenta: false,
    },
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
  it("cartões do topo, destaques e troca do período", async () => {
    const indicadores = vi.fn().mockResolvedValue(DADOS);
    const onAbrirCandidato = vi.fn();
    const onVerEtapa = vi.fn();
    render(
      <IndicadoresDaVaga
        cliente={{ indicadores } as unknown as ClienteDoRecrutamento}
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={onAbrirCandidato}
        onVerEtapa={onVerEtapa}
      />,
    );
    const taxa = await screen.findByRole("region", {
      name: "Taxa de aprovação",
    });
    expect(taxa).toHaveTextContent("25%");
    expect(taxa).toHaveTextContent("1 aprovado de 4");
    expect(
      screen.getByRole("region", { name: "Candidatos" }),
    ).toHaveTextContent("+1 nos últimos 7 dias");
    expect(
      screen.getByRole("region", { name: "Em andamento" }),
    ).toHaveTextContent("1 ainda sem triagem");
    expect(
      screen.getByRole("region", { name: "Tempo até decidir" }),
    ).toHaveTextContent("da inscrição à decisão");
    expect(indicadores).toHaveBeenLastCalledWith("v1", "tudo");

    // Gargalo: leva à lista só com a etapa.
    expect(
      screen.getByText("Triagem é a etapa mais lenta"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Ver quem está em Triagem" }),
    );
    expect(onVerEtapa).toHaveBeenCalledWith("triagem");
    // Para triar: abre quem espera há mais tempo.
    expect(
      screen.getByText("O mais antigo se inscreveu há 12 dias."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Triar agora" }));
    expect(onAbrirCandidato).toHaveBeenLastCalledWith("c1");
    // A etapa mais lenta marcada no funil; atração com dias sem candidatura.
    expect(screen.getByText("Etapa mais lenta")).toBeInTheDocument();
    expect(screen.getByText("0 de 14")).toBeInTheDocument();
    expect(
      screen.getByText("Candidaturas por dia", { selector: "h3" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Ana Teste/ }));
    expect(onAbrirCandidato).toHaveBeenLastCalledWith("c1");

    fireEvent.click(screen.getByRole("button", { name: "Últimos 7 dias" }));
    await waitFor(() =>
      expect(indicadores).toHaveBeenLastCalledWith("v1", "7"),
    );
  });

  it("sem gargalo nem fila de triagem, sem destaques; sem decisão, o aviso no cartão", async () => {
    render(
      <IndicadoresDaVaga
        cliente={
          {
            indicadores: vi.fn().mockResolvedValue({
              ...DADOS,
              gargalo: null,
              paraTriar: null,
              tempoAteDecidir: null,
              ultimos7: 0,
              emAndamento: 0,
            }),
          } as unknown as ClienteDoRecrutamento
        }
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={vi.fn()}
      />,
    );
    expect(
      await screen.findByText(
        "Aparece quando alguém for aprovado ou reprovado",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Nenhum nos últimos 7 dias")).toBeInTheDocument();
    expect(screen.getByText("Ninguém em andamento")).toBeInTheDocument();
    expect(screen.queryByText(/é a etapa mais lenta$/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Triar agora" }),
    ).not.toBeInTheDocument();
  });

  it("exportar: candidatos, indicadores e o relatório em PDF", async () => {
    const onExportarCandidatos = vi.fn();
    render(
      <IndicadoresDaVaga
        cliente={
          {
            indicadores: vi.fn().mockResolvedValue(DADOS),
          } as unknown as ClienteDoRecrutamento
        }
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={vi.fn()}
        onExportarCandidatos={onExportarCandidatos}
      />,
    );
    await screen.findByRole("region", { name: "Taxa de aprovação" });
    const gatilho = screen.getByRole("button", { name: /Exportar/ });
    fireEvent.pointerDown(gatilho, {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    expect(
      await screen.findByRole("menuitem", { name: /Indicadores \(\.xlsx\)/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", {
        name: /Relatório de indicadores \(PDF\)/,
      }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Candidatos da vaga \(\.xlsx\)/ }),
    );
    expect(onExportarCandidatos).toHaveBeenCalledTimes(1);
  });

  describe("T242 — indicadores exportados só depois do registro (R-227)", () => {
    async function exportarPor(item: RegExp) {
      vi.mocked(baixarArquivo).mockClear();
      render(
        <ProvedorDeAvisos>
          <IndicadoresDaVaga
            cliente={
              {
                indicadores: vi.fn().mockResolvedValue(DADOS),
              } as unknown as ClienteDoRecrutamento
            }
            vagaId="v1"
            titulo="Vaga Teste"
            empresaNome="Empresa Teste"
            onAbrirCandidato={vi.fn()}
            onExportarCandidatos={vi.fn()}
          />
        </ProvedorDeAvisos>,
      );
      await screen.findByRole("region", { name: "Taxa de aprovação" });
      fireEvent.pointerDown(screen.getByRole("button", { name: /Exportar/ }), {
        button: 0,
        ctrlKey: false,
        pointerType: "mouse",
      });
      const opcao = await screen.findByRole("menuitem", { name: item });
      await act(async () => {
        fireEvent.click(opcao);
      });
    }

    it.each([[/Indicadores \(\.xlsx\)/], [/Relatório de indicadores \(PDF\)/]])(
      "%s: registra a vaga antes de baixar",
      async (item) => {
        await exportarPor(item);
        await waitFor(() => expect(baixarArquivo).toHaveBeenCalledTimes(1));
        esperarRegistroAntesDe(baixarArquivo, "indicadores_da_vaga", "v1");
      },
    );

    it.each([[/Indicadores \(\.xlsx\)/], [/Relatório de indicadores \(PDF\)/]])(
      "%s sem registro: nada sai e o aviso de erro aparece",
      async (item) => {
        falharORegistroDaExportacao();
        await exportarPor(item);
        expect(
          await screen.findByText(MENSAGEM_EXPORTACAO_NAO_REGISTRADA),
        ).toBeInTheDocument();
        expect(baixarArquivo).not.toHaveBeenCalled();
      },
    );
  });

  it("com menos de 3 candidatos na vaga: candidatos, tempo e a meta (sem gráficos)", async () => {
    const onDefinirMeta = vi.fn();
    const { unmount } = render(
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
        publicadaEm="2026-11-01T12:00:00.000Z"
        onAbrirCandidato={vi.fn()}
        onDefinirMeta={onDefinirMeta}
      />,
    );
    expect(
      await screen.findByText("Os gráficos aparecem conforme a vaga anda"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Desde a abertura em 01\/11\/2026/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Tempo no processo" }),
    ).toHaveTextContent("13 dias");
    expect(screen.queryByText("Taxa de aprovação")).not.toBeInTheDocument();
    expect(screen.queryByText("Funil de conversão")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Últimos 7 dias" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Definir meta" }));
    expect(onDefinirMeta).toHaveBeenCalledTimes(1);
    unmount();

    render(
      <IndicadoresDaVaga
        cliente={
          {
            indicadores: vi.fn().mockResolvedValue({
              ...DADOS,
              poucos: true,
              total: 1,
              meta: { metaDias: 30, restantes: -2 },
            }),
          } as unknown as ClienteDoRecrutamento
        }
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={vi.fn()}
      />,
    );
    const meta = await screen.findByRole("region", {
      name: "Meta para fechar",
    });
    expect(meta).toHaveTextContent("2 dias de atraso");
    expect(meta).toHaveTextContent("30 de 30 dias");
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

  it("período sem candidatura: o aviso, Ver desde a abertura e a situação de hoje", async () => {
    const indicadores = vi
      .fn()
      .mockResolvedValueOnce(DADOS)
      .mockResolvedValueOnce({ ...DADOS, periodo: "7", total: 0 })
      .mockResolvedValue(DADOS);
    render(
      <IndicadoresDaVaga
        cliente={{ indicadores } as unknown as ClienteDoRecrutamento}
        vagaId="v1"
        titulo="Vaga Teste"
        empresaNome="Empresa Teste"
        onAbrirCandidato={vi.fn()}
      />,
    );
    await screen.findByRole("region", { name: "Taxa de aprovação" });
    fireEvent.click(screen.getByRole("button", { name: "Últimos 7 dias" }));
    expect(
      await screen.findByText("Nenhuma candidatura nos últimos 7 dias"),
    ).toBeInTheDocument();
    expect(screen.getByText("Situação de hoje")).toBeInTheDocument();
    expect(
      screen.getByText("Ainda não há vagas fechadas para comparar."),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Ver desde a abertura" }),
    );
    await waitFor(() =>
      expect(indicadores).toHaveBeenLastCalledWith("v1", "tudo"),
    );
  });
});
