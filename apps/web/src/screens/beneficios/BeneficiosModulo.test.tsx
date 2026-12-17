/**
 * T215 — módulo Benefícios (como a referência): lista por competência,
 * assistente de 4 etapas, detalhe com os valores do mês e "Adicionar
 * pessoas". O servidor é simulado; dados sintéticos.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  BeneficioApi,
  CalculoApi,
  DetalheDoBeneficioApi,
  PessoaDoBeneficioApi,
  PreviaApi,
} from "../../api/beneficiosClient";
import { MENSAGEM_EXPORTACAO_NAO_REGISTRADA } from "../../api/exportacoesClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../test/registroDeExportacao";
import { baixarArquivo } from "../dashboard/exportacao";
import { lerAbasXlsx } from "../pessoas/importacao/planilhaXlsx";
import { BeneficiosModulo } from "./BeneficiosModulo";
import { faixaNaCompetencia, situacaoNoMes } from "./textosDosBeneficios";
import type { ServicoDeBeneficios } from "./servicoDeBeneficios";

// T247 (AJ-24): êxito no aviso flutuante.
async function noAvisoFlutuante(texto: string | RegExp) {
  const titulo = await screen.findByText(texto);
  expect(titulo.closest(".aviso-flutuante")).not.toBeNull();
}

vi.mock("../dashboard/exportacao", async (original) => {
  const actual = await original<typeof import("../dashboard/exportacao")>();
  return { ...actual, baixarArquivo: vi.fn() };
});

const CALC: CalculoApi = {
  dias: 19,
  origemDias: "uteis",
  valorDia: 3000,
  faixa: null,
  dependentesNoPlano: 0,
  valor: 57000,
  empresa: 45600,
  desconto: 11400,
  adicional: 0,
  parteColaborador: 0,
  pendencia: null,
  observacao: null,
};

const pessoa = (
  id: string,
  nome: string,
  extra: Partial<PessoaDoBeneficioApi> = {},
): PessoaDoBeneficioApi => ({
  ...CALC,
  colaboradorId: id,
  nome,
  cpf: null,
  cargo: "Analista",
  departamento: "Operações",
  departamentoId: "dep-1",
  contrato: "clt",
  escala: "5x2",
  planoId: null,
  valorIndividual: null,
  ajustado: false,
  coparticipacao: null,
  antecipado: null,
  valorMes: null,
  dependentesCadastrados: 0,
  desligado: false,
  ...extra,
});

const ANA = pessoa("c-1", "Ana Teste", { cpf: "11144477735" });
const BIA = pessoa("c-2", "Bia Teste", {
  cpf: "52998224725",
  origemDias: "escala",
  contrato: "estagio",
  empresa: 57000,
  desconto: 0,
  observacao: "estagio_sem_desconto",
});

const BENEFICIO: BeneficioApi = {
  id: "b-1",
  nome: "VR teste",
  categoria: "alimentacao",
  folha: "desconto",
  tipoValor: "dia_util",
  inicio: "2026-11-01",
  fim: null,
  observacao: null,
  regras: {
    categoria: "alimentacao",
    folha: "desconto",
    tipoValor: "dia_util",
    valorMensal: null,
    valorDia: 30,
    diasModo: "uteis",
    individualModo: "livre",
    planos: [],
    faixas: [],
    colaboradorPaga: { calculo: "percentual", titular: 0, dependente: 0 },
    coparticipacao: false,
    quemPaga: { modo: "empresa_parte", calculo: "percentual", empresa: 80 },
    vt: { percentualSalario: 6, empresaCusteiaTudo: false },
    antecipacao: null,
  },
  situacao: "ativo",
  suspensoAPartirDe: null,
  criadoEm: "2026-11-26T15:00:00Z",
  atualizadoEm: "2026-11-26T15:00:00Z",
};

const DETALHE: DetalheDoBeneficioApi = {
  beneficio: BENEFICIO,
  competencia: "2026-11",
  diasUteis: 19,
  totais: {
    pessoas: 2,
    comPendencia: 0,
    dependentes: 0,
    valor: 114000,
    empresa: 102600,
    desconto: 11400,
    adicional: 0,
  },
  pessoas: [ANA, BIA],
  historico: 1,
};

const PREVIA: PreviaApi = {
  competencia: "2026-11",
  diasUteis: 19,
  exemplo: { ...CALC },
  exemplosVt: [],
  ans: null,
  pat: { percentualColaborador: 20, dentro: true },
  pessoas: [ANA, BIA],
  totais: DETALHE.totais,
};

function servico(
  over: Partial<Record<keyof ServicoDeBeneficios, unknown>> = {},
) {
  const s = {
    listarBeneficios: vi.fn(async () => ({
      competencia: "2026-11",
      beneficios: [
        {
          id: "b-1",
          nome: "VR teste",
          categoria: "alimentacao",
          situacao: "ativo",
          suspensoAPartirDe: null,
          pessoas: 2,
          dependentes: 0,
          empresa: 102600,
          desconto: 11400,
        },
        {
          id: "b-3",
          nome: "Saúde teste",
          categoria: "saude",
          situacao: "ativo",
          suspensoAPartirDe: null,
          pessoas: 1,
          dependentes: 1,
          empresa: 21400,
          desconto: 6600,
        },
        {
          id: "b-2",
          nome: "Academia teste",
          categoria: "bem_estar",
          situacao: "pausado",
          suspensoAPartirDe: "2026-10",
          pessoas: 1,
          dependentes: 0,
          empresa: 0,
          desconto: 0,
        },
      ],
      resumo: {
        pessoas: 2,
        comDesconto: 1,
        empresa: 124000,
        desconto: 18000,
        beneficiosAtivos: 2,
        ativos: 5,
        semBeneficio: [
          { colaboradorId: "c-7", nome: "Davi Teste", cargo: "Vendedor" },
          { colaboradorId: "c-8", nome: "Eva Teste", cargo: null },
          { colaboradorId: "c-9", nome: "Fabi Teste", cargo: "Estagiária" },
        ],
      },
    })),
    previaDoBeneficio: vi.fn(async () => PREVIA),
    criarBeneficio: vi.fn(async () => ({ ...BENEFICIO })),
    obterBeneficio: vi.fn(async () => DETALHE),
    alterarBeneficio: vi.fn(async () => BENEFICIO),
    historicoDoBeneficio: vi.fn(async () => ({
      itens: [
        {
          id: "h-1",
          tipo: "criado",
          aPartirDe: "2026-11",
          descricao: "Benefício criado com 2 pessoas.",
          criadoEm: "2026-11-26T15:00:00Z",
        },
      ],
    })),
    candidatosDoBeneficio: vi.fn(async () => ({
      competencia: "2026-11",
      pessoas: [
        pessoa("c-3", "Caio Teste", { cpf: "39053344705" }),
        pessoa("c-4", "Dani Teste", { cpf: "52998224725" }),
      ],
    })),
    adicionarPessoasAoBeneficio: vi.fn(async () => ({ adicionadas: 1 })),
    removerPessoaDoBeneficio: vi.fn(async () => ({ removida: true as const })),
    salvarValoresDoBeneficio: vi.fn(async () => ({ alteradas: 1 })),
    conferirImportacaoDoBeneficio: vi.fn(async () => ({
      competencia: "2026-11",
      colunas: ["dias", "valorDia"],
      linhas: [],
    })),
    simularValoresDoBeneficio: vi.fn(async () => ({
      competencia: "2026-11",
      antes: DETALHE.totais,
      depois: { ...DETALHE.totais, desconto: 9000 },
    })),
    simularDependentesNoPlano: vi.fn(async () => ({
      competencia: "2026-11",
      antes: { valor: 18000, empresa: 14400, desconto: 3600 },
      depois: { valor: 28000, empresa: 21400, desconto: 6600 },
    })),
    alterarValoresEmLote: vi.fn(async () => ({ alteradas: 2 })),
    dependentesDaPessoaNoBeneficio: vi.fn(async () => ({ dependentes: [] })),
    salvarDependentesNoPlano: vi.fn(async () => ({ noPlano: 0 })),
    pausarBeneficio: vi.fn(async () => BENEFICIO),
    encerrarBeneficio: vi.fn(async () => BENEFICIO),
    reativarBeneficio: vi.fn(async () => BENEFICIO),
    excluirBeneficio: vi.fn(async () => ({ excluido: true as const })),
    duplicarBeneficio: vi.fn(async () => ({
      ...BENEFICIO,
      id: "b-9",
      nome: "VR teste (cópia)",
    })),
    ...over,
  };
  return s as typeof s & ServicoDeBeneficios;
}

const montar = (s = servico(), podeEditar = true) => {
  const onAbrirFicha = vi.fn();
  render(
    <BeneficiosModulo
      servico={s}
      podeEditar={podeEditar}
      onAbrirFicha={onAbrirFicha}
    />,
  );
  return { s, onAbrirFicha };
};

const abrirMenu = (nome: string) =>
  fireEvent.pointerDown(screen.getByRole("button", { name: nome }), {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  // Relógio fixo em novembro/2026, o mês dos dados sintéticos: a
  // competência atual não depende do dia em que a suíte roda.
  vi.setSystemTime(new Date("2026-11-26T12:00:00-03:00"));
  window.localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Benefícios (T215) — lista", () => {
  it("vazio: o convite e os 3 passos", async () => {
    montar(
      servico({
        listarBeneficios: vi.fn(async () => ({
          competencia: "2026-11",
          beneficios: [],
          resumo: {
            pessoas: 0,
            comDesconto: 0,
            empresa: 0,
            desconto: 0,
            beneficiosAtivos: 0,
            ativos: 3,
            semBeneficio: [],
          },
        })),
      }),
    );
    expect(
      await screen.findByText("Nenhum benefício cadastrado ainda"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Cadastrar primeiro benefício/ }),
    ).toBeInTheDocument();
    for (const t of [
      "Escolha o benefício",
      "Defina quem paga o quê",
      "Vincule as pessoas",
    ]) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
  });

  it("abas por situação, custos da competência e o menu ⋯", async () => {
    const { s } = montar();
    const tabela = await screen.findByRole("table", { name: "Benefícios" });
    // Cabeçalho, 2 benefícios ativos e o total da competência.
    expect(within(tabela).getAllByRole("row")).toHaveLength(4);
    const linha = within(tabela).getAllByRole("row")[1]!;
    expect(linha).toHaveTextContent("VR teste");
    expect(linha).toHaveTextContent("Alimentação");
    expect(linha).toHaveTextContent("R$ 1.026,00");
    expect(linha).toHaveTextContent("R$ 114,00");
    expect(screen.getByRole("tab", { name: "Pausados 1" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Pausados 1" }));
    expect(
      screen.getByText(/pausado a partir de 10\/2026/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Ativos 2" }));
    abrirMenu("Ações de VR teste");
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual([
      "Ver valores e pessoas",
      "Editar configuração",
      "Duplicar benefício",
      "Pausar",
      "Encerrar",
      "Excluir",
    ]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Pausar" }));
    const janela = screen.getByRole("dialog", { name: "Pausar VR teste?" });
    expect(janela).toHaveTextContent(
      "2 pessoas deixam de ter o benefício e o desconto em folha (R$ 114,00 por mês, somando todos)",
    );
    await act(async () => {
      fireEvent.click(
        within(janela).getByRole("button", { name: "Pausar benefício" }),
      );
    });
    expect(s.pausarBeneficio).toHaveBeenCalledWith(
      "b-1",
      expect.stringMatching(/^\d{4}-\d{2}$/),
    );
    await noAvisoFlutuante(/VR teste pausado a partir de/);
  });

  it("pessoas com dependentes, total da competência e colunas de número à direita", async () => {
    montar();
    const tabela = await screen.findByRole("table", { name: "Benefícios" });
    const linhas = within(tabela).getAllByRole("row");
    expect(linhas[2]).toHaveTextContent("Saúde teste");
    expect(within(linhas[2]!).getByText("+ 1 dep.")).toBeInTheDocument();
    const total = linhas[3]!;
    expect(total).toHaveTextContent("Total da competência");
    expect(total).toHaveTextContent("2 benefícios ativos · 2 pessoas");
    expect(total).toHaveTextContent("R$ 1.240,00");
    expect(total).toHaveTextContent("R$ 180,00");
    for (const nome of ["Pessoas", "Custo da empresa", "Desconto em folha"]) {
      expect(
        within(tabela).getByRole("columnheader", { name: nome }),
      ).toHaveClass("beneficios__numero");
    }
  });

  it("resumo: investimento, descontado e cobertura; Ver quem lista quem está sem benefício", async () => {
    const { onAbrirFicha } = montar();
    const resumo = await screen.findByRole("region", {
      name: "Resumo da competência",
    });
    expect(resumo).toHaveTextContent("Investimento da empresaR$ 1.240,00/mês");
    expect(resumo).toHaveTextContent(
      "Competência 11/2026 · 2 benefícios ativos",
    );
    expect(resumo).toHaveTextContent("Descontado em folhaR$ 180,00");
    expect(resumo).toHaveTextContent(
      "Parte paga pelos colaboradores · 1 pessoa",
    );
    expect(resumo).toHaveTextContent("Cobertura do time");
    expect(resumo).toHaveTextContent("2de 5 ativos");
    expect(resumo).toHaveTextContent("3 sem nenhum benefício");
    expect(within(resumo).getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "40",
    );
    fireEvent.click(within(resumo).getByRole("button", { name: "Ver quem" }));
    const gaveta = screen.getByRole("dialog", { name: "Sem nenhum benefício" });
    expect(gaveta).toHaveTextContent("3 pessoas ativas em 11/2026");
    expect(gaveta).toHaveTextContent("Davi TesteVendedor");
    fireEvent.click(within(gaveta).getByRole("button", { name: /Eva Teste/ }));
    expect(onAbrirFicha).toHaveBeenCalledWith("c-8");
  });

  it("pausa marcada para um mês seguinte: no mês aberto ainda é ativo", () => {
    expect(
      situacaoNoMes(
        { situacao: "pausado", suspensoAPartirDe: "2026-12" },
        "2026-11",
      ),
    ).toBe("ativo");
    expect(
      situacaoNoMes(
        { situacao: "pausado", suspensoAPartirDe: "2026-12" },
        "2026-12",
      ),
    ).toBe("pausado");
    expect(
      situacaoNoMes(
        { situacao: "encerrado", suspensoAPartirDe: "2026-10" },
        "2026-11",
      ),
    ).toBe("encerrado");
  });

  it("abas vazias com o texto de cada situação", async () => {
    montar();
    await screen.findByRole("table", { name: "Benefícios" });
    fireEvent.click(screen.getByRole("tab", { name: "Encerrados 0" }));
    expect(screen.getByText("Nenhum benefício encerrado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Benefícios encerrados ficam aqui com todo o histórico de valores.",
      ),
    ).toBeInTheDocument();
    // O resumo continua.
    expect(
      screen.getByRole("region", { name: "Resumo da competência" }),
    ).toBeInTheDocument();
  });

  it("Exportar: Excel com os custos e descontos; PDF com o relatório", async () => {
    vi.mocked(baixarArquivo).mockClear();
    montar();
    await screen.findByRole("table", { name: "Benefícios" });
    abrirMenu("Exportar");
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent("Exportar em PDFRelatório da competência");
    expect(menu).toHaveTextContent(
      "Exportar em ExcelPlanilha com custos e descontos",
    );
    expect(menu).toHaveTextContent("Competência 11/2026.");
    await act(async () => {
      fireEvent.click(
        within(menu).getByRole("menuitem", { name: /Exportar em Excel/ }),
      );
    });
    expect(baixarArquivo).toHaveBeenCalledTimes(1);
    const [bytes, nome] = vi.mocked(baixarArquivo).mock.calls[0]!;
    expect(nome).toBe("beneficios-2026-11.xlsx");
    const abas = await lerAbasXlsx(bytes as Uint8Array);
    expect(abas["Benefícios"]![0]).toEqual([
      "Benefício",
      "Categoria",
      "Situação",
      "Pessoas",
      "Dependentes",
      "Custo da empresa",
      "Desconto em folha",
    ]);
    expect(abas["Benefícios"]![1]).toEqual([
      "VR teste",
      "Alimentação",
      "Ativo",
      "2",
      "0",
      "1026",
      "114",
    ]);
    expect(abas["Benefícios"]!.at(-1)).toEqual([
      "Total da competência",
      "",
      "",
      "2",
      "",
      "1240",
      "180",
    ]);
    expect(abas["Sem benefício"]![1]).toEqual(["Davi Teste", "Vendedor"]);

    abrirMenu("Exportar");
    const menuAberto = await screen.findByRole("menu");
    await act(async () => {
      fireEvent.click(
        within(menuAberto).getByRole("menuitem", {
          name: /Exportar em PDF/,
        }),
      );
    });
    const [pdf, nomePdf, tipo] = vi.mocked(baixarArquivo).mock.calls[1]!;
    expect(nomePdf).toBe("beneficios-2026-11.pdf");
    expect(tipo).toBe("application/pdf");
    expect(new TextDecoder().decode((pdf as Uint8Array).slice(0, 5))).toBe(
      "%PDF-",
    );
  });

  it("Exportar registra na trilha antes do arquivo (R-227)", async () => {
    vi.mocked(baixarArquivo).mockClear();
    montar();
    await screen.findByRole("table", { name: "Benefícios" });
    abrirMenu("Exportar");
    const menuAberto = await screen.findByRole("menu");
    await act(async () => {
      fireEvent.click(
        within(menuAberto).getByRole("menuitem", {
          name: /Exportar em Excel/,
        }),
      );
    });
    expect(baixarArquivo).toHaveBeenCalledTimes(1);
    esperarRegistroAntesDe(baixarArquivo, "beneficios");
  });

  it("Exportar sem registro na trilha: nada sai e a tela avisa (R-227)", async () => {
    vi.mocked(baixarArquivo).mockClear();
    falharORegistroDaExportacao();
    montar();
    await screen.findByRole("table", { name: "Benefícios" });
    abrirMenu("Exportar");
    const menuAberto = await screen.findByRole("menu");
    await act(async () => {
      fireEvent.click(
        within(menuAberto).getByRole("menuitem", {
          name: /Exportar em PDF/,
        }),
      );
    });
    expect(
      await screen.findByText(MENSAGEM_EXPORTACAO_NAO_REGISTRADA),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
  });

  it("sem permissão: sem Novo benefício nem ⋯", async () => {
    montar(servico(), false);
    await screen.findByRole("table", { name: "Benefícios" });
    expect(screen.queryByRole("button", { name: /Novo benefício/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Ações de VR teste" }),
    ).toBeNull();
  });
});

describe("Benefícios (T215) — assistente", () => {
  async function abrirNovo(s = servico()) {
    montar(s);
    fireEvent.click(
      await screen.findByRole("button", { name: /Novo benefício/ }),
    );
    return s;
  }

  it("dados básicos: o que falta, a regra da categoria e a folha padrão", async () => {
    await abrirNovo();
    fireEvent.click(screen.getByRole("button", { name: /Próxima etapa/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Faltam 2 informações para continuar",
    );
    expect(screen.getByText("Escolha a categoria.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Benefício *"), {
      target: { value: "Seguro teste" },
    });
    fireEvent.click(screen.getByRole("combobox", { name: "Categoria" }));
    fireEvent.click(screen.getByRole("option", { name: /^Seguro de vida/ }));
    expect(
      screen.getByText(
        "Seguro de vida em grupo costuma ser pago pela empresa e não entrar na folha.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /^Não entra na folha/ }),
    ).toHaveAttribute("aria-checked", "true");
    // Planos e seguros pedem o término.
    fireEvent.click(screen.getByRole("button", { name: /Próxima etapa/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Falta 1 informação para continuar",
    );
    expect(
      screen.getByText(
        "Informe o término do contrato: obrigatório para planos de saúde e seguros.",
      ),
    ).toBeInTheDocument();
  });

  it("valores: o tipo já vem marcado; a prévia do servidor traz o resumo e o PAT", async () => {
    const s = servico({
      previaDoBeneficio: vi.fn(async () => ({
        ...PREVIA,
        exemplo: {
          ...CALC,
          valor: 60000,
          empresa: 0,
          desconto: 60000,
          dias: null,
          valorDia: null,
        },
        pat: { percentualColaborador: 100, dentro: false },
      })),
    });
    await abrirNovo(s);
    fireEvent.change(screen.getByLabelText("Benefício *"), {
      target: { value: "VR teste" },
    });
    fireEvent.click(screen.getByRole("combobox", { name: "Categoria" }));
    fireEvent.click(screen.getByRole("option", { name: /^Alimentação/ }));
    fireEvent.click(screen.getByRole("button", { name: /Próxima etapa/ }));
    expect(
      screen.getByRole("radio", { name: /^Valor fixo mensal/ }),
    ).toHaveAttribute("aria-checked", "true");
    fireEvent.change(screen.getByLabelText("Valor do benefício"), {
      target: { value: "600" },
    });
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    await waitFor(() => expect(s.previaDoBeneficio).toHaveBeenCalled());
    const resumo = await screen.findByRole("region", {
      name: "Resumo por pessoa",
    });
    expect(resumo).toHaveTextContent("Acima do limite");
    expect(resumo).toHaveTextContent(
      "Com a empresa pagando 80%, o desconto cai para R$ 120,00.",
    );
    fireEvent.click(
      within(resumo).getByRole("button", { name: "Ajustar para 80%" }),
    );
    expect(screen.getByLabelText("Empresa paga (% do valor)")).toHaveValue(
      "80",
    );
    const ultimo = vi.mocked(s.previaDoBeneficio).mock.calls.at(-1)?.[0] as
      { regras: { valorMensal: number } } | undefined;
    expect(ultimo?.regras.valorMensal).toBe(600);
  });

  it("colaboradores e revisão: marca, soma e salva com as pessoas", async () => {
    const s = await abrirNovo();
    fireEvent.change(screen.getByLabelText("Benefício *"), {
      target: { value: "VR teste" },
    });
    fireEvent.click(screen.getByRole("combobox", { name: "Categoria" }));
    fireEvent.click(screen.getByRole("option", { name: /^Alimentação/ }));
    fireEvent.click(screen.getByRole("button", { name: /Próxima etapa/ }));
    fireEvent.click(screen.getByRole("radio", { name: /^Por dia útil/ }));
    fireEvent.change(screen.getByLabelText("Valor por dia"), {
      target: { value: "30" },
    });
    fireEvent.change(screen.getByLabelText("Empresa paga (% do valor)"), {
      target: { value: "80" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Próxima etapa/ }));
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    const tabela = await screen.findByRole("table", { name: "Quem recebe" });
    fireEvent.click(
      within(tabela).getByRole("checkbox", { name: "Marcar Ana Teste" }),
    );
    fireEvent.click(
      within(tabela).getByRole("checkbox", { name: "Marcar Bia Teste" }),
    );
    expect(screen.getByText("2 pessoas marcadas")).toBeInTheDocument();
    expect(
      within(tabela).getByText("Estágio: sem desconto"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Empresa R\$ 1\.026,00 · Descontos R\$ 114,00 por mês/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Próxima etapa/ }));
    expect(
      screen.getByRole("region", { name: "O benefício" }),
    ).toHaveTextContent("Alimentação (VA/VR) · segue as regras do PAT");
    expect(
      screen.getByRole("region", { name: "Como o valor é calculado" }),
    ).toHaveTextContent("R$ 30,00 por dia trabalhado");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar benefício" }));
    });
    expect(s.criarBeneficio).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: "VR teste",
        categoria: "alimentacao",
        folha: "desconto",
        tipoValor: "dia_util",
        regras: expect.objectContaining({
          valorDia: 30,
          quemPaga: {
            modo: "empresa_parte",
            calculo: "percentual",
            empresa: 80,
          },
        }),
        pessoas: [
          { colaboradorId: "c-1", planoId: null, valorIndividual: null },
          { colaboradorId: "c-2", planoId: null, valorIndividual: null },
        ],
      }),
    );
    // Depois de salvar, abre o detalhe com o aviso.
    await noAvisoFlutuante(
      /VR teste cadastrado\. 2 pessoas recebem a partir de/,
    );
    expect(window.localStorage.getItem("evolli-beneficio-rascunho")).toBeNull();
  });

  it("sair sem concluir: o rascunho fica no navegador", async () => {
    await abrirNovo();
    fireEvent.change(screen.getByLabelText("Benefício *"), {
      target: { value: "Rascunho teste" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    await noAvisoFlutuante("Rascunho salvo neste navegador.");
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar para Benefícios" }),
    );
    const janela = screen.getByRole("dialog", {
      name: "Sair sem concluir o benefício?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Sair e manter rascunho" }),
    );
    expect(
      JSON.parse(window.localStorage.getItem("evolli-beneficio-rascunho")!),
    ).toMatchObject({ nome: "Rascunho teste" });
    fireEvent.click(
      await screen.findByRole("button", { name: /Novo benefício/ }),
    );
    expect(screen.getByLabelText("Benefício *")).toHaveValue("Rascunho teste");
  });
});

describe("Benefícios (T215) — detalhe", () => {
  async function abrirDetalhe(s = servico()) {
    montar(s);
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver mais sobre VR teste" }),
    );
    await screen.findByRole("table", { name: "Pessoas do benefício" });
    return s;
  }

  it("números da competência, estágio e valores do mês salvos", async () => {
    const s = await abrirDetalhe();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "VR teste",
    );
    expect(screen.getByText("R$ 1.026,00")).toBeInTheDocument();
    expect(screen.getByText("Estágio: sem desconto")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Dias de Ana Teste"), {
      target: { value: "15" },
    });
    const barra = screen.getByRole("region", { name: "Alterações não salvas" });
    expect(barra).toHaveTextContent("1 alteração não salva em 11/2026");
    // Os descontos antes e depois, sem gravar.
    await waitFor(() =>
      expect(barra).toHaveTextContent("Descontos: R$ 114,00 → R$ 90,00"),
    );
    expect(s.simularValoresDoBeneficio).toHaveBeenCalledWith("b-1", "2026-11", [
      { colaboradorId: "c-1", dias: 15 },
    ]);
    await act(async () => {
      fireEvent.click(
        within(barra).getByRole("button", { name: "Salvar valores" }),
      );
    });
    expect(s.salvarValoresDoBeneficio).toHaveBeenCalledWith("b-1", "2026-11", [
      { colaboradorId: "c-1", dias: 15 },
    ]);
    await noAvisoFlutuante("Valores de 11/2026 salvos para 1 pessoa.");
  });

  it("busca por nome ou CPF, origem dos dias e paginação", async () => {
    await abrirDetalhe();
    const tabela = screen.getByRole("table", { name: "Pessoas do benefício" });
    expect(screen.getByText("Mostrando 1–2 de 2")).toBeInTheDocument();
    expect(
      within(tabela).getByRole("img", { name: "Escala publicada" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar colaborador"), {
      target: { value: "529.982" },
    });
    expect(within(tabela).queryByText("Ana Teste")).toBeNull();
    expect(within(tabela).getByText("Bia Teste")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar colaborador"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("combobox", { name: "Origem dos dias" }));
    fireEvent.click(screen.getByRole("option", { name: "Escala publicada" }));
    expect(within(tabela).queryByText("Ana Teste")).toBeNull();
    expect(screen.getByText("Mostrando 1–1 de 1")).toBeInTheDocument();
  });

  it("Exportar Excel do mês no ⋯", async () => {
    vi.mocked(baixarArquivo).mockClear();
    await abrirDetalhe();
    abrirMenu("Mais ações do benefício");
    const itemDoMenu = await screen.findByRole("menuitem", {
      name: "Exportar Excel de 11/2026",
    });
    await act(async () => {
      fireEvent.click(itemDoMenu);
    });
    const [bytes, nome] = vi.mocked(baixarArquivo).mock.calls[0]!;
    expect(nome).toBe("vr-teste-2026-11.xlsx");
    const abas = await lerAbasXlsx(bytes as Uint8Array);
    const aba = abas["11-2026"]!;
    expect(aba[0]![0]).toBe("Colaborador");
    expect(aba[1]!.slice(0, 2)).toEqual(["Ana Teste", "111.444.777-35"]);
    expect(aba.at(-1)![0]).toBe("Total");
  });

  it("Exportar Excel do mês registra o benefício na trilha antes (R-227)", async () => {
    vi.mocked(baixarArquivo).mockClear();
    await abrirDetalhe();
    abrirMenu("Mais ações do benefício");
    const itemDoMenu = await screen.findByRole("menuitem", {
      name: "Exportar Excel de 11/2026",
    });
    await act(async () => {
      fireEvent.click(itemDoMenu);
    });
    expect(baixarArquivo).toHaveBeenCalledTimes(1);
    esperarRegistroAntesDe(baixarArquivo, "beneficios", "b-1");
  });

  it("Exportar Excel do mês sem registro: nada sai e a tela avisa (R-227)", async () => {
    vi.mocked(baixarArquivo).mockClear();
    falharORegistroDaExportacao();
    await abrirDetalhe();
    abrirMenu("Mais ações do benefício");
    const itemDoMenu = await screen.findByRole("menuitem", {
      name: "Exportar Excel de 11/2026",
    });
    await act(async () => {
      fireEvent.click(itemDoMenu);
    });
    expect(
      await screen.findByText(MENSAGEM_EXPORTACAO_NAO_REGISTRADA),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
  });

  it("importar valores: modelo, planilha, revisão, corrigir, ignorar e importar", async () => {
    vi.mocked(baixarArquivo).mockClear();
    const s = servico({
      conferirImportacaoDoBeneficio: vi.fn(async () => ({
        competencia: "2026-11",
        colunas: ["dias", "valorDia"],
        linhas: [
          {
            linha: 2,
            cpf: "11144477735",
            colaboradorId: "c-1",
            nome: "Ana Teste",
            situacao: "pronta",
            problemas: [],
            valores: { dias: 15 },
            atuais: { dias: 19, valorDia: 30 },
            antes: { valor: 57000, empresa: 45600, desconto: 11400 },
            depois: { valor: 45000, empresa: 36000, desconto: 9000 },
          },
          {
            linha: 3,
            cpf: "39053344705",
            colaboradorId: null,
            nome: null,
            situacao: "pendencia",
            problemas: [{ campo: "cpf", motivo: "nao_encontrado" }],
            valores: { dias: 10 },
            atuais: null,
            antes: null,
            depois: null,
          },
        ],
      })),
    });
    await abrirDetalhe(s);
    fireEvent.click(screen.getByRole("button", { name: /Importar valores/ }));
    const gaveta = screen.getByRole("dialog", { name: "Importar valores" });
    expect(gaveta).toHaveTextContent(
      "VR teste · atualiza dias no mês e valor por dia por CPF.",
    );
    expect(gaveta).toHaveTextContent("Valores de novembro/2026");
    // T242 (R-227) — o modelo sai com CPF e nome: sem registro, não sai.
    falharORegistroDaExportacao();
    fireEvent.click(
      within(gaveta).getByRole("button", {
        name: /Baixar modelo com 2 pessoas/,
      }),
    );
    expect(await within(gaveta).findByRole("alert")).toHaveTextContent(
      MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
    );
    expect(baixarArquivo).not.toHaveBeenCalled();
    fireEvent.click(
      within(gaveta).getByRole("button", {
        name: /Baixar modelo com 2 pessoas/,
      }),
    );
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalledTimes(1));
    esperarRegistroAntesDe(baixarArquivo, "beneficios");
    expect(within(gaveta).queryByRole("alert")).toBeNull();
    const [modelo, nomeModelo] = vi.mocked(baixarArquivo).mock.calls[0]!;
    expect(nomeModelo).toBe("valores-vr-teste-2026-11.xlsx");
    expect((await lerAbasXlsx(modelo as Uint8Array))["Valores"]![1]).toEqual([
      "111.444.777-35",
      "Ana Teste",
      "5x2",
      "19",
      "30",
    ]);
    const revisar = within(gaveta).getByRole("button", {
      name: "Revisar planilha",
    });
    expect(revisar).toBeDisabled();
    const csv = new File(
      [
        "CPF;Colaborador;Dias no mês\n111.444.777-35;Ana;15\n390.533.447-05;Caio Planilha;10\n",
      ],
      "valores.csv",
      { type: "text/csv" },
    );
    fireEvent.change(within(gaveta).getByLabelText("Planilha de valores"), {
      target: { files: [csv] },
    });
    await act(async () => {
      fireEvent.click(revisar);
    });
    await waitFor(() =>
      expect(s.conferirImportacaoDoBeneficio).toHaveBeenCalled(),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Importar valores" }),
    ).toBeInTheDocument();
    expect(s.conferirImportacaoDoBeneficio).toHaveBeenCalledWith(
      "b-1",
      "2026-11",
      [
        { linha: 2, cpf: "111.444.777-35", valores: { dias: "15" } },
        { linha: 3, cpf: "390.533.447-05", valores: { dias: "10" } },
      ],
    );
    expect(
      await screen.findByRole("heading", {
        name: "1 de 2 linhas prontas para importar",
      }),
    ).toBeInTheDocument();
    const tabela = screen.getByRole("table", { name: "Linhas da planilha" });
    expect(tabela).toHaveTextContent("CPF não encontrado");
    expect(tabela).toHaveTextContent("Ninguém ativo com esse CPF na empresa");
    fireEvent.click(within(tabela).getByRole("button", { name: "Corrigir" }));
    const corrigir = screen.getByRole("dialog", { name: "Caio Planilha" });
    expect(corrigir).toHaveTextContent(
      "Pendência 1 de 1 · linha 3 da planilha",
    );
    expect(within(corrigir).getByLabelText("CPF")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    fireEvent.click(
      within(corrigir).getByRole("button", { name: "Ignorar esta linha" }),
    );
    fireEvent.click(screen.getByRole("tab", { name: /Todos/ }));
    expect(
      screen.getByRole("table", { name: "Linhas da planilha" }),
    ).toHaveTextContent("Ignorada");
    fireEvent.click(screen.getByRole("tab", { name: /Prontas/ }));
    const prontas = screen.getByRole("table", { name: "Linhas da planilha" });
    expect(prontas).toHaveTextContent("Dias no mês: 19 → 15");
    expect(prontas).not.toHaveTextContent("Valor por dia");
    expect(prontas).toHaveTextContent("R$ 114,00 → R$ 90,00");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importar 1 linha" }));
    });
    expect(s.salvarValoresDoBeneficio).toHaveBeenCalledWith(
      "b-1",
      "2026-11",
      [{ colaboradorId: "c-1", dias: 15 }],
      "importacao",
    );
    const resultado = await screen.findByRole("region", { name: "Resultado" });
    expect(resultado).toHaveTextContent("1 valor importado");
    expect(resultado).toHaveTextContent("atualizado1");
    expect(resultado).toHaveTextContent("com pendência0");
    // A linha ignorada não volta como pendência.
    expect(resultado).not.toHaveTextContent("ficou de fora");
    fireEvent.click(
      within(resultado).getByRole("button", { name: "Ver o benefício" }),
    );
    await noAvisoFlutuante("Valores de 11/2026 importados para 1 pessoa.");
  });

  it("importar com pendência: o que ficou de fora, baixar a lista e corrigir agora", async () => {
    vi.mocked(baixarArquivo).mockClear();
    const conferir = vi.fn(async () => ({
      competencia: "2026-11",
      colunas: ["dias", "valorDia"] as const,
      linhas: [
        {
          linha: 2,
          cpf: "11144477735",
          colaboradorId: "c-1",
          nome: "Ana Teste",
          situacao: "pronta" as const,
          problemas: [],
          valores: { dias: 15 },
          atuais: { dias: 19, valorDia: 30 },
          antes: { valor: 57000, empresa: 45600, desconto: 11400 },
          depois: { valor: 45000, empresa: 36000, desconto: 9000 },
        },
        {
          linha: 3,
          cpf: "123",
          colaboradorId: null,
          nome: null,
          situacao: "pendencia" as const,
          problemas: [{ campo: "cpf" as const, motivo: "invalido" as const }],
          valores: { dias: 10 },
          atuais: null,
          antes: null,
          depois: null,
        },
      ],
    }));
    const s = servico({ conferirImportacaoDoBeneficio: conferir });
    await abrirDetalhe(s);
    fireEvent.click(screen.getByRole("button", { name: /Importar valores/ }));
    const gaveta = screen.getByRole("dialog", { name: "Importar valores" });
    fireEvent.change(within(gaveta).getByLabelText("Planilha de valores"), {
      target: {
        files: [
          new File(
            [
              "CPF;Colaborador;Dias no mês\n111.444.777-35;Ana;15\n123;Linha Planilha;10\n",
            ],
            "valores.csv",
          ),
        ],
      },
    });
    await act(async () => {
      fireEvent.click(
        within(gaveta).getByRole("button", { name: "Revisar planilha" }),
      );
    });
    await screen.findByRole("heading", {
      name: "1 de 2 linhas prontas para importar",
    });
    expect(
      screen.getByRole("table", { name: "Linhas da planilha" }),
    ).toHaveTextContent("Linha Planilha");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importar 1 linha" }));
    });
    const resultado = await screen.findByRole("region", { name: "Resultado" });
    expect(resultado).toHaveTextContent("1 linha ficou de fora");
    expect(resultado).toHaveTextContent(
      "CPF inválido. Corrija aqui ou baixe a lista, ajuste e envie de novo.",
    );
    fireEvent.click(
      within(resultado).getByRole("button", { name: /Baixar pendências/ }),
    );
    const [bytes, nome] = vi.mocked(baixarArquivo).mock.calls[0]!;
    expect(nome).toBe("pendencias-vr-teste-2026-11.xlsx");
    expect((await lerAbasXlsx(bytes as Uint8Array))["Pendências"]).toEqual([
      [
        "Linha",
        "CPF",
        "Colaborador",
        "Dias no mês",
        "Valor por dia",
        "Problema",
        "Detalhe",
      ],
      [
        "3",
        "123",
        "Linha Planilha",
        "10",
        "",
        "CPF inválido",
        "Confira os números do CPF",
      ],
    ]);
    await act(async () => {
      fireEvent.click(
        within(resultado).getByRole("button", { name: "Corrigir agora" }),
      );
    });
    expect(conferir).toHaveBeenLastCalledWith("b-1", "2026-11", [
      { linha: 3, cpf: "123", valores: { dias: "10" } },
    ]);
  });

  it("editar: os valores mudam a partir da competência escolhida", async () => {
    const s = await abrirDetalhe();
    fireEvent.click(
      screen.getByRole("button", { name: /Editar configuração/ }),
    );
    fireEvent.click(await screen.findByRole("button", { name: /Valores/ }));
    const vale = await screen.findByRole("combobox", {
      name: "Vale a partir de",
    });
    fireEvent.click(vale);
    const opcoes = screen.getAllByRole("option");
    expect(opcoes).toHaveLength(3);
    fireEvent.click(opcoes[1]!);
    fireEvent.click(screen.getByRole("button", { name: /Revisão/ }));
    expect(
      await screen.findByText(
        /os meses anteriores ficam com os valores de antes/,
      ),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
    });
    const [, dto] = vi.mocked(s.alterarBeneficio).mock.calls[0]! as unknown as [
      string,
      { aPartirDe: string },
    ];
    const proximo = new Date();
    proximo.setDate(1);
    proximo.setMonth(proximo.getMonth() + 1);
    expect(dto.aPartirDe).toBe(
      `${proximo.getFullYear()}-${String(proximo.getMonth() + 1).padStart(2, "0")}`,
    );
    // As regras daquele mês foram carregadas no formulário.
    expect(s.obterBeneficio).toHaveBeenCalledWith("b-1", dto.aPartirDe);
    expect(
      await screen.findByText(/Mudanças nos valores valem a partir de/),
    ).toBeInTheDocument();
  });

  it("dependentes no plano: faixa de cada um e o impacto antes e depois", async () => {
    const SAUDE = {
      ...BENEFICIO,
      id: "b-3",
      nome: "Saúde teste",
      categoria: "saude" as const,
      tipoValor: "faixa_etaria" as const,
      regras: {
        ...BENEFICIO.regras,
        categoria: "saude" as const,
        tipoValor: "faixa_etaria" as const,
        faixas: [100, 120, 140, 160, 180, 200, 230, 260, 300, 529],
        colaboradorPaga: {
          calculo: "percentual" as const,
          titular: 20,
          dependente: 30,
        },
      },
    };
    const s = servico({
      obterBeneficio: vi.fn(async () => ({
        ...DETALHE,
        beneficio: SAUDE,
        pessoas: [
          pessoa("c-1", "Ana Teste", {
            faixa: "34 a 38",
            valor: 18000,
            empresa: 14400,
            desconto: 3600,
            dependentesCadastrados: 1,
          }),
        ],
      })),
      dependentesDaPessoaNoBeneficio: vi.fn(async () => ({
        dependentes: [
          {
            id: "d-1",
            nome: "Filho Teste",
            parentesco: "filho",
            dataNascimento: "2018-05-10",
            noPlano: false,
          },
        ],
      })),
    });
    montar(s);
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver mais sobre VR teste" }),
    );
    await screen.findByRole("table", { name: "Pessoas do benefício" });
    abrirMenu("Ações de Ana Teste");
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Dependentes no plano" }),
    );
    const gaveta = screen.getByRole("dialog", { name: "Dependentes no plano" });
    expect(
      await within(gaveta).findByText(/nasceu em 10\/05\/2018 · faixa 0 a 18/),
    ).toBeInTheDocument();
    fireEvent.click(within(gaveta).getByRole("checkbox"));
    await waitFor(() =>
      expect(s.simularDependentesNoPlano).toHaveBeenLastCalledWith(
        "b-3",
        "c-1",
        ["d-1"],
        "2026-11",
      ),
    );
    const impacto = await within(gaveta).findByRole("region", {
      name: "Impacto em novembro/2026",
    });
    expect(impacto).toHaveTextContent("MensalidadeR$ 180,00R$ 280,00");
    expect(impacto).toHaveTextContent("Desconto em folhaR$ 36,00R$ 66,00");
  });

  it("faixa da ANS: muda no mês seguinte ao aniversário", () => {
    expect(faixaNaCompetencia("2007-11-15", "2026-11")).toBe("0 a 18 anos");
    expect(faixaNaCompetencia("2007-11-15", "2026-12")).toBe("19 a 23 anos");
    expect(faixaNaCompetencia("2007-11-01", "2026-12")).toBe("19 a 23 anos");
    expect(faixaNaCompetencia("2007-12-01", "2026-12")).toBe("0 a 18 anos");
    expect(faixaNaCompetencia("1950-01-01", "2026-11")).toBe("59 anos ou mais");
  });

  it("alterar valor por dia: reajuste só no mês", async () => {
    const s = await abrirDetalhe();
    fireEvent.click(
      screen.getByRole("button", { name: /Alterar valor por dia/ }),
    );
    const gaveta = screen.getByRole("dialog", {
      name: "Alterar valor por dia",
    });
    fireEvent.click(
      within(gaveta).getByRole("radio", { name: "Reajuste em %" }),
    );
    fireEvent.change(within(gaveta).getByLabelText("Reajuste em %"), {
      target: { value: "10" },
    });
    await act(async () => {
      fireEvent.click(
        within(gaveta).getByRole("button", { name: /Aplicar em 2 pessoas/ }),
      );
    });
    expect(s.alterarValoresEmLote).toHaveBeenCalledWith("b-1", {
      competencia: "2026-11",
      para: "todos",
      reajustePercentual: 10,
      duracao: "mes",
    });
  });

  it("histórico e Ver colaborador", async () => {
    const s = servico();
    const { onAbrirFicha } = montar(s);
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver mais sobre VR teste" }),
    );
    await screen.findByRole("table", { name: "Pessoas do benefício" });
    abrirMenu("Ações de Ana Teste");
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Ver colaborador" }),
    );
    expect(onAbrirFicha).toHaveBeenCalledWith("c-1");
    fireEvent.click(
      screen.getByRole("tab", { name: /Histórico de alterações/ }),
    );
    const lista = await screen.findByRole("list", {
      name: "Histórico de alterações",
    });
    expect(lista).toHaveTextContent("Benefício criado");
    expect(lista).toHaveTextContent("a partir de 11/2026");
  });

  it("adicionar pessoas: colar lista de CPFs marca quem foi encontrado", async () => {
    await abrirDetalhe();
    fireEvent.click(screen.getByRole("button", { name: /Adicionar pessoas/ }));
    await screen.findByRole("table", { name: "Pessoas que ainda não recebem" });
    fireEvent.change(screen.getByLabelText("Buscar colaborador"), {
      target: { value: "529.98" },
    });
    expect(
      screen.queryByRole("checkbox", { name: "Marcar Caio Teste" }),
    ).toBeNull();
    fireEvent.change(screen.getByLabelText("Buscar colaborador"), {
      target: { value: "" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Colar lista de CPFs/ }),
    );
    const janela = screen.getByRole("dialog", { name: "Colar lista de CPFs" });
    const marcar = within(janela).getByRole("button", {
      name: "Marcar pessoas",
    });
    expect(marcar).toBeDisabled();
    fireEvent.change(within(janela).getByLabelText("CPFs"), {
      target: { value: "390.533.447-05\n111.444.777-35; 390.533.447-05" },
    });
    expect(janela).toHaveTextContent("2 CPFs reconhecidos");
    fireEvent.click(marcar);
    expect(
      screen.getByRole("checkbox", { name: "Marcar Caio Teste" }),
    ).toBeChecked();
    expect(
      screen.getByText(
        "1 pessoa marcada. 1 CPF não está entre quem ainda não recebe.",
      ),
    ).toBeInTheDocument();
  });

  it("adicionar pessoas: marca e adiciona a partir do mês", async () => {
    const s = await abrirDetalhe();
    fireEvent.click(screen.getByRole("button", { name: /Adicionar pessoas/ }));
    const tabela = await screen.findByRole("table", {
      name: "Pessoas que ainda não recebem",
    });
    fireEvent.click(
      within(tabela).getByRole("checkbox", { name: "Marcar Caio Teste" }),
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Adicionar 1 pessoa" }),
      );
    });
    expect(s.adicionarPessoasAoBeneficio).toHaveBeenCalledWith(
      "b-1",
      expect.stringMatching(/^\d{4}-\d{2}$/),
      [{ colaboradorId: "c-3" }],
    );
    await noAvisoFlutuante(/1 pessoa adicionada a partir de/);
  });
});
