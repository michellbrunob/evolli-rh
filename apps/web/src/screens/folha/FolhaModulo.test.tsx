/**
 * T258 — a tela da Folha de Pagamento com um cliente falso (dados
 * sintéticos): ano, competência, conferência e fechamento, prévia
 * individual, configuração, rotas e exportação registrada antes do arquivo.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  type Mock,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  type ClienteDaFolha,
  type FolhaDaCompetencia,
  type MesDoAno,
  type PreviaDaPessoa,
  ErroDaFolha,
} from "../../api/folhaClient";
import { registrarExportacao } from "../../api/exportacoesClient";
import { baixarArquivo } from "../dashboard/exportacao";
import { FolhaModulo } from "./FolhaModulo";
import { fragmentoDaRotaDaFolha, rotaDaFolhaDoFragmento } from "./rotasDaFolha";
import { valorParaApi } from "./textosDaFolha";
import { avisoDaPlanilha } from "./exportarFolha";

vi.mock("../../api/exportacoesClient", async () => {
  const real = await vi.importActual<
    typeof import("../../api/exportacoesClient")
  >("../../api/exportacoesClient");
  return { ...real, registrarExportacao: vi.fn() };
});
vi.mock("../dashboard/exportacao", async () => {
  const real = await vi.importActual<typeof import("../dashboard/exportacao")>(
    "../dashboard/exportacao",
  );
  return { ...real, baixarArquivo: vi.fn() };
});

const FOLHA_ID = "11111111-1111-4111-8111-111111111111";
const PESSOA_1 = "22222222-2222-4222-8222-222222222222";
const PESSOA_2 = "33333333-3333-4333-8333-333333333333";

const totais = (proventos: number, descontos: number, informativos = 0) => ({
  proventos,
  descontos,
  informativos,
  liquido: proventos - descontos,
});

function mesesDe2026(): MesDoAno[] {
  return Array.from({ length: 12 }, (_, i) => {
    const competencia = `2026-${String(i + 1).padStart(2, "0")}`;
    const aberta = competencia === "2026-11";
    return {
      competencia,
      folhaId: aberta ? FOLHA_ID : null,
      situacao: aberta ? "aberta" : null,
      pessoas: aberta ? 2 : 0,
      totais: aberta ? totais(500000, 30000) : null,
      dataFechamento: aberta ? "2026-11-25" : null,
      dataPagamento: aberta ? "2026-12-05" : null,
      pagamentoForaDoPrazo: false,
      baseFolhaId: competencia > "2026-11" ? FOLHA_ID : null,
    };
  });
}

function folhaSintetica(
  mudar: Partial<FolhaDaCompetencia> = {},
): FolhaDaCompetencia {
  return {
    id: FOLHA_ID,
    competencia: "2026-11",
    situacao: "aberta",
    versao: 3,
    dataFechamento: "2026-11-25",
    dataPagamento: "2026-12-05",
    responsavel: "equipe_interna",
    responsavelNome: null,
    abertaEm: "2026-11-02T12:00:00.000Z",
    abertaPor: "RH",
    enviadaConferenciaEm: null,
    enviadaConferenciaPor: null,
    fechadaEm: null,
    fechadaPor: null,
    reaberturas: 0,
    totais: totais(500000, 30000),
    pessoas: [
      {
        folhaPessoaId: PESSOA_1,
        vinculoId: "v1",
        colaboradorId: "c1",
        nome: "Pessoa Sintética Um",
        matricula: "M1",
        tipoVinculo: "clt",
        cargo: "Analista",
        departamento: "Operações",
        dataAdmissao: "2025-01-10",
        dataDesligamento: null,
        salarioBase: 200000,
        totais: totais(200000, 0),
        inconsistencias: [
          { codigo: "encargos_nao_informados", nivel: "alerta" },
        ],
        ocorrencias: [],
        editadosManualmente: 0,
      },
      {
        folhaPessoaId: PESSOA_2,
        vinculoId: "v2",
        colaboradorId: "c2",
        nome: "Pessoa Sintética Dois",
        matricula: "M2",
        tipoVinculo: "estagio",
        cargo: null,
        departamento: null,
        dataAdmissao: "2025-03-01",
        dataDesligamento: null,
        salarioBase: 300000,
        totais: totais(300000, 30000),
        inconsistencias: [],
        ocorrencias: [],
        editadosManualmente: 0,
      },
    ],
    fora: [
      {
        vinculoId: "v3",
        colaboradorId: "c3",
        nome: "Pessoa Sintética Três",
        tipoVinculo: "clt",
        motivo: "removida",
        podeIncluir: true,
      },
    ],
    porRubrica: [
      {
        rubricaId: "r1",
        codigo: "SALARIO_BASE",
        nome: "Salário base",
        natureza: "provento",
        pessoas: 2,
        centavos: 500000,
      },
    ],
    conferencia: {
      bloqueios: 0,
      alertas: 2,
      porCodigo: { encargos_nao_informados: 1, ativo_fora_da_folha: 1 },
      resultado: "falta_ciencia",
    },
    permissoes: { editar: true, conduzir: true, reabrir: true, excluir: true },
    ...mudar,
  };
}

function previaSintetica(): PreviaDaPessoa {
  const f = folhaSintetica();
  return {
    folhaId: FOLHA_ID,
    competencia: "2026-11",
    situacao: "aberta",
    versao: 3,
    pessoa: f.pessoas[0]!,
    lancamentos: [
      {
        id: "l1",
        rubricaId: "r1",
        codigo: "SALARIO_BASE",
        rubrica: "Salário base",
        natureza: "provento",
        descricao: null,
        quantidade: null,
        centavos: 200000,
        origem: "cadastro",
        memoria: "Salário da linha do tempo salarial.",
        editadoManualmente: false,
        historico: [
          {
            acao: "criado",
            origem: "cadastro",
            valorAnterior: null,
            valorNovo: 200000,
            justificativa: null,
            por: "RH",
            em: "2026-11-02T12:00:00.000Z",
          },
        ],
      },
    ],
    memoria: ["Proventos: R$ 2.000,00", "Líquido: R$ 2.000,00"],
    mesAnterior: null,
    anterior: null,
    proxima: PESSOA_2,
    permissoes: { editar: true },
  };
}

type ClienteFalso = { [K in keyof ClienteDaFolha]: Mock };

const CONFIG_VAZIA = {
  configurada: false,
  diaFechamento: null,
  diaPagamento: null,
  pagamentoMesSeguinte: null,
  responsavel: null,
  responsavelNome: null,
  observacao: null,
  anosComFolha: [],
  permissoes: { editar: true },
  integracoes: [],
};

function clienteFalso(): ClienteFalso {
  return {
    configuracao: vi.fn().mockResolvedValue({
      configurada: true,
      diaFechamento: 25,
      diaPagamento: 5,
      pagamentoMesSeguinte: true,
      responsavel: "equipe_interna",
      responsavelNome: null,
      observacao: null,
      anosComFolha: [2026],
      permissoes: { editar: true },
      integracoes: [
        { id: "ponto", situacao: "aguardando_decisao" },
        { id: "esocial", situacao: "aguardando_decisao" },
        { id: "contabilidade", situacao: "aguardando_decisao" },
      ],
    }),
    salvarConfiguracao: vi.fn(),
    rubricas: vi.fn().mockResolvedValue([
      {
        id: "r1",
        codigo: "SALARIO_BASE",
        nome: "Salário base",
        natureza: "provento",
        sistema: true,
        somenteInformada: false,
        automatica: true,
        ativa: true,
      },
      {
        id: "r2",
        codigo: "INSS",
        nome: "INSS",
        natureza: "desconto",
        sistema: true,
        somenteInformada: true,
        automatica: false,
        ativa: true,
      },
    ]),
    criarRubrica: vi.fn(),
    alterarRubrica: vi.fn(),
    ano: vi.fn().mockResolvedValue(mesesDe2026()),
    abrir: vi.fn().mockResolvedValue({ folhaId: FOLHA_ID, criada: true }),
    previaDaAbertura: vi.fn().mockResolvedValue({
      competencia: "2026-12",
      pessoas: 3,
      salarios: 620000,
      semSalario: 1,
      dataFechamento: "2026-12-25",
      dataPagamento: "2027-01-05",
      pagamentoForaDoPrazo: false,
    }),
    excluir: vi.fn().mockResolvedValue({ excluida: true }),
    folha: vi.fn().mockResolvedValue(folhaSintetica()),
    historico: vi.fn().mockResolvedValue([
      {
        tipo: "aberta",
        justificativa: null,
        quantidade: 2,
        por: "RH",
        em: "2026-11-02T12:00:00.000Z",
      },
    ]),
    holerites: vi.fn().mockResolvedValue([
      {
        folhaPessoaId: PESSOA_1,
        colaboradorId: "c1",
        nome: "Pessoa Sintética Um",
        enviados: 0,
      },
    ]),
    sincronizar: vi.fn().mockResolvedValue({ mudancas: 0 }),
    incluirPessoas: vi.fn().mockResolvedValue({ incluidas: 1 }),
    pessoa: vi.fn().mockResolvedValue(previaSintetica()),
    removerPessoa: vi.fn().mockResolvedValue(undefined),
    lancar: vi.fn().mockResolvedValue({ lancamentoId: "l9" }),
    alterarLancamento: vi.fn().mockResolvedValue(undefined),
    removerLancamento: vi.fn().mockResolvedValue(undefined),
    enviarParaConferencia: vi
      .fn()
      .mockResolvedValue({ situacao: "em_conferencia" }),
    devolverParaAjustes: vi.fn().mockResolvedValue({ situacao: "aberta" }),
    fechar: vi.fn().mockResolvedValue({ situacao: "fechada" }),
    reabrir: vi.fn().mockResolvedValue({ situacao: "aberta" }),
  };
}

let cliente: ReturnType<typeof clienteFalso>;

function montar(hash: string) {
  window.location.hash = hash;
  return render(
    <FolhaModulo
      cliente={cliente as unknown as ClienteDaFolha}
      onAbrirFicha={vi.fn()}
      hoje="2026-12"
    />,
  );
}

beforeEach(() => {
  cliente = clienteFalso();
  vi.mocked(registrarExportacao).mockReset();
  vi.mocked(baixarArquivo).mockReset();
});

afterEach(() => {
  window.location.hash = "";
});

describe("T258 — rotas e valores", () => {
  it("lê e escreve as cinco páginas", () => {
    expect(rotaDaFolhaDoFragmento("#/folha")).toEqual({
      tela: "ano",
      ano: null,
    });
    expect(rotaDaFolhaDoFragmento("#/folha?ano=2025")).toEqual({
      tela: "ano",
      ano: 2025,
    });
    expect(rotaDaFolhaDoFragmento("#/folha?ano=99")).toEqual({
      tela: "ano",
      ano: null,
    });
    expect(rotaDaFolhaDoFragmento("#/folha/configuracao")).toEqual({
      tela: "configuracao",
    });
    expect(rotaDaFolhaDoFragmento("#/folha/primeira")).toEqual({
      tela: "primeira",
    });
    expect(fragmentoDaRotaDaFolha({ tela: "primeira" })).toBe(
      "#/folha/primeira",
    );
    expect(rotaDaFolhaDoFragmento(`#/folha/${FOLHA_ID}`)).toEqual({
      tela: "folha",
      folhaId: FOLHA_ID,
    });
    expect(
      rotaDaFolhaDoFragmento(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`),
    ).toEqual({
      tela: "pessoa",
      folhaId: FOLHA_ID,
      folhaPessoaId: PESSOA_1,
    });
    expect(rotaDaFolhaDoFragmento("#/folha/nao-e-id")).toBeNull();
    expect(rotaDaFolhaDoFragmento("#/beneficios")).toBeNull();
    expect(fragmentoDaRotaDaFolha({ tela: "ano", ano: 2025 })).toBe(
      "#/folha?ano=2025",
    );
    expect(
      fragmentoDaRotaDaFolha({
        tela: "pessoa",
        folhaId: FOLHA_ID,
        folhaPessoaId: PESSOA_1,
      }),
    ).toBe(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
  });

  it("converte o valor digitado para a API, sem arredondar nada", () => {
    expect(valorParaApi("1.234,56")).toBe("1234.56");
    expect(valorParaApi("1234,5")).toBe("1234.50");
    expect(valorParaApi("R$ 10")).toBe("10.00");
    expect(valorParaApi("1.000")).toBe("1000.00");
    expect(valorParaApi("12.5")).toBe("12.50");
    expect(valorParaApi("1,234")).toBeNull();
    expect(valorParaApi("-5")).toBeNull();
    expect(valorParaApi("")).toBeNull();
  });
});

describe("T258 — competências do ano", () => {
  it("lista os 12 meses; abre uma competência e vai para ela", async () => {
    montar("#/folha");
    const tabela = await screen.findByRole("table", {
      name: "Competências de 2026",
    });
    // Cabeçalho, 12 meses (dezembro primeiro) e o total do ano.
    const linhas = within(tabela).getAllByRole("row");
    expect(linhas).toHaveLength(14);
    expect(
      within(linhas[1]!).getByText("Dezembro de 2026"),
    ).toBeInTheDocument();
    expect(within(tabela).getByText("Em preparação")).toBeInTheDocument();
    expect(
      screen.getByText(/não calcula INSS, IRRF nem FGTS/),
    ).toBeInTheDocument();
    // Dezembro parte da folha de novembro (a base).
    fireEvent.click(
      screen.getByRole("button", {
        name: "Criar a folha de dezembro de 2026 a partir de novembro de 2026",
      }),
    );
    await waitFor(() =>
      expect(cliente.abrir).toHaveBeenCalledWith("2026-12", FOLHA_ID),
    );
    await waitFor(() =>
      expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}`),
    );
  });

  it("sem nenhuma folha: os três passos e a primeira folha", async () => {
    cliente.configuracao.mockResolvedValue(CONFIG_VAZIA);
    montar("#/folha");
    expect(
      await screen.findByText("Nenhuma folha criada ainda"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Criar a primeira folha" }),
    );
    await waitFor(() => expect(window.location.hash).toBe("#/folha/primeira"));
  });

  it("números do ano e filtros com contagem", async () => {
    montar("#/folha");
    const tabela = await screen.findByRole("table", {
      name: "Competências de 2026",
    });
    expect(
      screen.getByRole("heading", { name: "Fechado no ano" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("0 folhas fechadas de 1 criada"),
    ).toBeInTheDocument();
    expect(screen.getByText("1 folha ainda em aberto")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Em aberto (1)" }));
    expect(within(tabela).getAllByRole("row")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Não criadas (11)" }));
    expect(within(tabela).getAllByRole("row")).toHaveLength(13);
  });

  it("alerta de pagamento depois do 5º dia útil", async () => {
    cliente.ano.mockResolvedValue(
      mesesDe2026().map((m) =>
        m.competencia === "2026-11" ? { ...m, pagamentoForaDoPrazo: true } : m,
      ),
    );
    montar("#/folha");
    expect(
      await screen.findByText("Depois do 5º dia útil"),
    ).toBeInTheDocument();
  });

  it("excluir pede confirmação e manda a versão atual", async () => {
    montar("#/folha");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Excluir a folha de novembro de 2026",
      }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Excluir a folha de novembro de 2026?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Excluir a folha" }),
    );
    await waitFor(() =>
      expect(cliente.excluir).toHaveBeenCalledWith(FOLHA_ID, 3),
    );
    await waitFor(() => expect(cliente.ano).toHaveBeenCalledTimes(2));
  });

  it("só leitura (financeiro): ver e exportar, sem criar, configurar nem excluir", async () => {
    cliente.configuracao.mockResolvedValue({
      ...(await cliente.configuracao()),
      permissoes: { editar: false },
    });
    montar("#/folha");
    expect(
      await screen.findByRole("button", {
        name: "Ver a folha de novembro de 2026",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Exportar a folha de novembro de 2026",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Criar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Excluir/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Configurar" })).toBeNull();
  });

  it("exporta o ano numa planilha, depois de registrar na trilha", async () => {
    vi.mocked(registrarExportacao).mockResolvedValue(undefined);
    montar("#/folha");
    fireEvent.click(
      await screen.findByRole("button", { name: "Exportar o ano" }),
    );
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalled());
    expect(registrarExportacao).toHaveBeenCalledWith("folha_de_pagamento");
    expect(vi.mocked(baixarArquivo).mock.calls[0]![1]).toBe("folha-2026.xlsx");
  });
});

describe("T258 — primeira folha", () => {
  it("resumo ao vivo; valida o dia; salva e cria a competência", async () => {
    cliente.configuracao.mockResolvedValue(CONFIG_VAZIA);
    cliente.salvarConfiguracao.mockResolvedValue({});
    montar("#/folha/primeira");
    await screen.findByRole("heading", { name: "Primeira folha" });
    await waitFor(() =>
      expect(cliente.previaDaAbertura).toHaveBeenCalledWith("2026-12", {
        diaFechamento: 25,
        diaPagamento: 5,
        pagamentoMesSeguinte: true,
      }),
    );
    const resumo = screen.getByRole("complementary", {
      name: "Resumo da folha",
    });
    expect(await within(resumo).findByText("3 pessoas")).toBeInTheDocument();
    expect(
      within(resumo).getByText("1 pessoa sem salário no cadastro"),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /Paga no dia/ }), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar a folha" }));
    expect(
      await screen.findByText(/No mês seguinte, use um dia de 1 a 15/),
    ).toBeInTheDocument();
    expect(cliente.abrir).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: /Paga no dia/ }), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar a folha" }));
    await waitFor(() => expect(cliente.abrir).toHaveBeenCalledWith("2026-12"));
    expect(cliente.salvarConfiguracao).toHaveBeenCalledWith({
      diaFechamento: 25,
      diaPagamento: 5,
      pagamentoMesSeguinte: true,
      responsavel: "equipe_interna",
      responsavelNome: null,
      observacao: null,
    });
    await waitFor(() =>
      expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}`),
    );
  });
});

describe("T258 — folha da competência", () => {
  it("mostra prévia, pessoas, conferência e quem ficou fora", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Folha de novembro de 2026/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Prévia para conferência/)).toBeInTheDocument();
    const pessoas = screen.getByRole("table", { name: "Pessoas da folha" });
    expect(
      within(pessoas).getByText("Pessoa Sintética Um"),
    ).toBeInTheDocument();
    expect(within(pessoas).getByText("1 alerta")).toBeInTheDocument();
    expect(screen.getByText("INSS ou IRRF não informados")).toBeInTheDocument();
    expect(screen.getByText("Ativo fora da folha")).toBeInTheDocument();
    expect(screen.getByText(/Tirada desta competência/)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Incluir Pessoa Sintética Três" }),
    );
    await waitFor(() =>
      expect(cliente.incluirPessoas).toHaveBeenCalledWith(FOLHA_ID, 3, ["v3"]),
    );
  });

  it("filtra por alerta e por busca", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("table", { name: "Pessoas da folha" });
    fireEvent.click(screen.getByRole("button", { name: "Com alerta (1)" }));
    let tabela = screen.getByRole("table", { name: "Pessoas da folha" });
    expect(within(tabela).queryByText("Pessoa Sintética Dois")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Todas (2)" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar pessoa" }), {
      target: { value: "dois" },
    });
    tabela = screen.getByRole("table", { name: "Pessoas da folha" });
    expect(within(tabela).queryByText("Pessoa Sintética Um")).toBeNull();
    expect(
      within(tabela).getByText("Pessoa Sintética Dois"),
    ).toBeInTheDocument();
  });

  it("fechar pede ciência dos alertas e manda a versão", async () => {
    cliente.folha.mockResolvedValue(
      folhaSintetica({ situacao: "em_conferencia" }),
    );
    montar(`#/folha/${FOLHA_ID}`);
    expect(
      await screen.findByText(/Em conferência a folha fica só para leitura/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Atualizar com o cadastro/ }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fechar folha" }));
    const janela = await screen.findByRole("dialog", {
      name: "Fechar a folha de novembro de 2026",
    });
    const confirmar = within(janela).getByRole("button", {
      name: "Fechar folha",
    });
    expect(confirmar).toBeDisabled();
    expect(
      within(janela).getByText(/Não envia nada ao governo/),
    ).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole("checkbox"));
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(cliente.fechar).toHaveBeenCalledWith(FOLHA_ID, 3, true),
    );
  });

  it("com bloqueio, o fechamento fica travado", async () => {
    cliente.folha.mockResolvedValue(
      folhaSintetica({
        situacao: "em_conferencia",
        conferencia: {
          bloqueios: 1,
          alertas: 0,
          porCodigo: { liquido_negativo: 1 },
          resultado: "bloqueado",
        },
      }),
    );
    montar(`#/folha/${FOLHA_ID}`);
    fireEvent.click(
      await screen.findByRole("button", { name: "Fechar folha" }),
    );
    const janela = await screen.findByRole("dialog");
    expect(within(janela).getByRole("alert")).toHaveTextContent(
      "Há 1 bloqueio",
    );
    expect(
      within(janela).getByRole("button", { name: "Fechar folha" }),
    ).toBeDisabled();
  });

  it("reabrir exige justificativa de 10 caracteres", async () => {
    cliente.folha.mockResolvedValue(
      folhaSintetica({
        situacao: "fechada",
        fechadaEm: "2026-11-26T12:00:00.000Z",
        fechadaPor: "RH",
      }),
    );
    montar(`#/folha/${FOLHA_ID}`);
    expect(
      await screen.findByText(/não substitui a folha oficial/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    const janela = await screen.findByRole("dialog", {
      name: /Reabrir a folha/,
    });
    const campo = within(janela).getByRole("textbox", {
      name: /Motivo da reabertura/,
    });
    fireEvent.change(campo, { target: { value: "curta" } });
    fireEvent.click(within(janela).getByRole("button", { name: "Reabrir" }));
    expect(
      await within(janela).findByText(/pelo menos 10 caracteres/),
    ).toBeInTheDocument();
    expect(cliente.reabrir).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: "Correção sintética do mês" } });
    fireEvent.click(within(janela).getByRole("button", { name: "Reabrir" }));
    await waitFor(() =>
      expect(cliente.reabrir).toHaveBeenCalledWith(
        FOLHA_ID,
        3,
        "Correção sintética do mês",
      ),
    );
  });

  it("sem permissão de reabrir (DP), o botão não aparece", async () => {
    cliente.folha.mockResolvedValue(
      folhaSintetica({
        situacao: "fechada",
        fechadaEm: "2026-11-26T12:00:00.000Z",
        permissoes: {
          editar: true,
          conduzir: true,
          reabrir: false,
          excluir: false,
        },
      }),
    );
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("button", { name: "Reabrir" })).toBeNull();
  });

  it("outra aba mudou a folha: recarrega e avisa", async () => {
    cliente.sincronizar.mockRejectedValue(
      new ErroDaFolha(409, { codigo: "folha_mudou" }),
    );
    montar(`#/folha/${FOLHA_ID}`);
    fireEvent.click(
      await screen.findByRole("button", { name: /Atualizar com o cadastro/ }),
    );
    expect(
      await screen.findByText(/A folha mudou em outra aba/),
    ).toBeInTheDocument();
    expect(cliente.folha).toHaveBeenCalledTimes(2);
  });

  it("exporta só depois de registrar na trilha; sem registro, não baixa", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    const exportar = await screen.findByRole("button", {
      name: "Exportar planilha",
    });
    vi.mocked(registrarExportacao).mockRejectedValueOnce(new Error("x"));
    fireEvent.click(exportar);
    expect(
      await screen.findByText(
        "Não foi possível exportar agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
    vi.mocked(registrarExportacao).mockResolvedValueOnce(undefined);
    fireEvent.click(exportar);
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalledTimes(1));
    expect(registrarExportacao).toHaveBeenLastCalledWith(
      "folha_de_pagamento",
      FOLHA_ID,
    );
    expect(vi.mocked(baixarArquivo).mock.calls[0]![1]).toBe(
      "folha-2026-11.xlsx",
    );
    expect(avisoDaPlanilha(folhaSintetica())).toMatch(
      /^Prévia de novembro de 2026/,
    );
  });
});

describe("T258 — prévia individual", () => {
  it("mostra lançamentos com origem, memória e histórico", async () => {
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Pessoa Sintética Um/,
      }),
    ).toBeInTheDocument();
    const tabela = screen.getByRole("table", { name: "Lançamentos da pessoa" });
    expect(within(tabela).getByText("Cadastro")).toBeInTheDocument();
    expect(
      within(tabela).getByText("Salário da linha do tempo salarial."),
    ).toBeInTheDocument();
    expect(screen.getByText("Proventos: R$ 2.000,00")).toBeInTheDocument();
    expect(
      screen.getByText(/Sem férias nem ausências aprovadas/),
    ).toBeInTheDocument();
  });

  it("lança o INSS informado pela contabilidade", async () => {
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    fireEvent.click(
      await screen.findByRole("button", { name: "Novo lançamento" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Novo lançamento",
    });
    const rubrica = within(janela).getByRole("combobox", { name: /Rubrica/ });
    // Rubricas automáticas não aparecem para lançamento novo.
    expect(within(rubrica).queryByText(/Salário base/)).toBeNull();
    fireEvent.change(rubrica, { target: { value: "r2" } });
    expect(
      within(janela).getByText(/Lance o que a contabilidade informou/),
    ).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole("button", { name: "Lançar" }));
    expect(
      await within(janela).findByText("Informe o valor."),
    ).toBeInTheDocument();
    fireEvent.change(within(janela).getByRole("textbox", { name: /Valor/ }), {
      target: { value: "180,50" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Lançar" }));
    await waitFor(() =>
      expect(cliente.lancar).toHaveBeenCalledWith(FOLHA_ID, PESSOA_1, 3, {
        rubricaId: "r2",
        valor: "180.50",
        quantidade: null,
        descricao: null,
      }),
    );
  });

  it("ajustar o salário do cadastro exige justificativa", async () => {
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    fireEvent.click(
      await screen.findByRole("button", { name: "Ajustar Salário base" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Ajustar Salário base",
    });
    fireEvent.change(within(janela).getByRole("textbox", { name: /Valor/ }), {
      target: { value: "2100,00" },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Salvar ajuste" }),
    );
    expect(
      await within(janela).findByText("Explique o motivo do ajuste."),
    ).toBeInTheDocument();
    fireEvent.change(
      within(janela).getByRole("textbox", { name: /Justificativa/ }),
      {
        target: { value: "Diferença sintética combinada" },
      },
    );
    fireEvent.click(
      within(janela).getByRole("button", { name: "Salvar ajuste" }),
    );
    await waitFor(() =>
      expect(cliente.alterarLancamento).toHaveBeenCalledWith(
        FOLHA_ID,
        "l1",
        3,
        {
          valor: "2100.00",
          quantidade: null,
          descricao: null,
          justificativa: "Diferença sintética combinada",
        },
      ),
    );
  });

  it("em conferência, a prévia é só leitura", async () => {
    cliente.pessoa.mockResolvedValue({
      ...previaSintetica(),
      situacao: "em_conferencia",
    });
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    await screen.findByRole("heading", { level: 1 });
    expect(
      screen.queryByRole("button", { name: "Novo lançamento" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /Ajustar/ })).toBeNull();
  });
});

describe("T258 — configuração", () => {
  it("escritório externo exige o nome; integrações aguardam decisão", async () => {
    cliente.salvarConfiguracao.mockImplementation(async (c: object) => ({
      configurada: true,
      integracoes: [],
      anosComFolha: [2026],
      permissoes: { editar: true },
      ...c,
    }));
    montar("#/folha/configuracao");
    expect(
      await screen.findByText("Ponto e banco de horas"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Não conectada · aguardando decisão"),
    ).toHaveLength(3);
    fireEvent.click(
      screen.getByRole("radio", { name: /Escritório de contabilidade/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Preencha este campo.")).toBeInTheDocument();
    expect(cliente.salvarConfiguracao).not.toHaveBeenCalled();
    fireEvent.change(
      screen.getByRole("textbox", { name: /Nome do escritório/ }),
      {
        target: { value: "Escritório Sintético" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(cliente.salvarConfiguracao).toHaveBeenCalledWith({
        diaFechamento: 25,
        diaPagamento: 5,
        pagamentoMesSeguinte: true,
        responsavel: "escritorio_externo",
        responsavelNome: "Escritório Sintético",
        observacao: null,
      }),
    );
  });
});
