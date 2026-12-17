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
import {
  ProvedorDeEdicoes,
  RegistroDeEdicoes,
} from "../../app/edicoesPendentes";
import { ProvedorDeGuarda } from "../../app/guardaDeSaida";
import { registrarExportacao } from "../../api/exportacoesClient";
import type { ClienteDosHolerites } from "../../api/holeritesClient";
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
      versao: aberta ? 3 : null,
      seguinteLivre: aberta,
    };
  });
}

function folhaSintetica(
  mudar: Partial<FolhaDaCompetencia> = {},
): FolhaDaCompetencia {
  return {
    id: FOLHA_ID,
    competencia: "2026-11",
    empresa: "Empresa Sintética",
    situacao: "aberta",
    versao: 3,
    dataFechamento: "2026-11-25",
    dataPagamento: "2026-12-05",
    responsavel: "equipe_interna",
    responsavelNome: null,
    observacao: null,
    limiteDoPagamento: "2026-12-05",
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
        centroDeCusto: null,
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
        centroDeCusto: null,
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
        foraDoPeriodo: false,
        cargo: null,
        departamento: null,
        dataAdmissao: "2026-01-05",
        dataDesligamento: null,
        salario: 120000,
      },
    ],
    porRubrica: [
      {
        rubricaId: "r1",
        codigo: "SALARIO_BASE",
        nome: "Salário base",
        natureza: "provento",
        grupo: "ganhos",
        formato: "moeda",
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
    dataPagamento: "2026-12-05",
    colunas: colunasSinteticas().colunas.filter(
      (c) => c.ativa,
    ) as unknown as PreviaDaPessoa["colunas"],
    celulas: {
      r1: {
        ...celulaFalsa(200000, false, "automatica"),
        origem: "cadastro",
      },
      r5: celulaFalsa(0, true),
      r2: celulaFalsa(0, true),
      r3: celulaFalsa(0, false, "coluna"),
    } as unknown as PreviaDaPessoa["celulas"],
    comparacao: {
      folhaId: "f-ant",
      competencia: "2026-10",
      liquido: 190000,
      valores: { r1: 190000 },
    },
    ultimosMeses: [
      {
        folhaId: FOLHA_ID,
        competencia: "2026-11",
        situacao: "aberta",
        liquido: 200000,
      },
      {
        folhaId: "f-ant",
        competencia: "2026-10",
        situacao: "fechada",
        liquido: 190000,
      },
    ],
    lista: [
      {
        folhaPessoaId: PESSOA_1,
        nome: "Pessoa Sintética Um",
        liquido: 200000,
        alerta: null,
      },
      {
        folhaPessoaId: PESSOA_2,
        nome: "Pessoa Sintética Dois",
        liquido: 270000,
        alerta: "digitado",
      },
    ],
    salarioCadastro: 200000,
    proporcional: null,
    observacao: null,
    fechadaEm: null,
  };
}

type ClienteFalso = { [K in keyof ClienteDaFolha]: Mock };

function celulaFalsa(
  centavos: number,
  editavel: boolean,
  bloqueio: string | null = null,
) {
  return {
    centavos,
    quantos: centavos ? 1 : 0,
    origem: null,
    editavel,
    bloqueio: editavel ? null : bloqueio,
    por: null,
    em: null,
  };
}

function planilhaSintetica(editar = true) {
  const f = folhaSintetica();
  const colunas = colunasSinteticas().colunas.filter(
    (c) =>
      c.ativa &&
      ["r1", "r5", "r2"].includes((c as unknown as { id: string }).id),
  );
  return {
    folhaId: FOLHA_ID,
    competencia: "2026-11",
    situacao: "aberta",
    versao: 3,
    empresa: "Empresa Sintética",
    permissoes: { editar },
    colunas,
    linhas: f.pessoas.map((p) => ({
      folhaPessoaId: p.folhaPessoaId,
      colaboradorId: p.colaboradorId,
      nome: p.nome,
      matricula: p.matricula,
      cargo: p.cargo,
      departamento: p.departamento,
      centroDeCusto: p.centroDeCusto,
      codigos: p.inconsistencias.map((i) => i.codigo),
      tipoVinculo: p.tipoVinculo,
      admitidoNoMes: false,
      bloqueios: 0,
      alertas: p.inconsistencias.length,
      editados: false,
      totais: p.totais,
      celulas: {
        r1: celulaFalsa(
          p.salarioBase ?? 0,
          false,
          editar ? "automatica" : "somente_leitura",
        ),
        r5: celulaFalsa(0, editar, "somente_leitura"),
        r2: celulaFalsa(p.totais.descontos, editar, "somente_leitura"),
      },
    })),
  };
}

function coluna(p: Record<string, unknown>) {
  return {
    sistema: true,
    somenteInformada: false,
    automatica: false,
    ativa: true,
    formato: "moeda",
    origem: "padrao",
    editavel: true,
    incideInss: null,
    incideIrrf: null,
    incideFgts: null,
    incidencia: { inss: true, irrf: true, fgts: true },
    sugestao: { inss: true, irrf: true, fgts: true },
    ...p,
  };
}

function colunasSinteticas(editar = true) {
  return {
    versao: 3,
    permissoes: { editar },
    colunas: [
      coluna({
        id: "r1",
        codigo: "SALARIO_BASE",
        nome: "Salário base",
        natureza: "provento",
        grupo: "ganhos",
        origem: "cadastro",
        ordem: 1,
        automatica: true,
      }),
      coluna({
        id: "r5",
        codigo: "HORAS_EXTRAS",
        nome: "Horas extras",
        natureza: "provento",
        grupo: "adicionais",
        ordem: 1,
      }),
      coluna({
        id: "r6",
        codigo: "BONUS",
        nome: "Bônus",
        natureza: "provento",
        grupo: "adicionais",
        ordem: 2,
        ativa: false,
      }),
      coluna({
        id: "r7",
        codigo: "AJUDA_SINTETICA",
        nome: "Ajuda sintética",
        natureza: "provento",
        grupo: "adicionais",
        ordem: 3,
        origem: "rh",
        sistema: false,
        incidencia: { inss: false, irrf: true, fgts: false },
        sugestao: { inss: false, irrf: true, fgts: false },
      }),
      coluna({
        id: "r2",
        codigo: "INSS",
        nome: "INSS",
        natureza: "desconto",
        grupo: "descontos",
        origem: "lei",
        ordem: 1,
        somenteInformada: true,
        incidencia: { inss: false, irrf: false, fgts: false },
        sugestao: { inss: false, irrf: false, fgts: false },
      }),
      coluna({
        id: "r3",
        codigo: "FGTS",
        nome: "FGTS",
        natureza: "informativa",
        grupo: "empresa",
        origem: "lei",
        ordem: 1,
        somenteInformada: true,
        incidencia: { inss: false, irrf: false, fgts: false },
        sugestao: { inss: false, irrf: false, fgts: false },
      }),
    ],
  };
}

const CONFIG_VAZIA = {
  configurada: false,
  diaFechamento: null,
  diaPagamento: null,
  pagamentoMesSeguinte: null,
  responsavel: null,
  responsavelNome: null,
  observacao: null,
  anosComFolha: [],
  folhasPorAno: {},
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
      folhasPorAno: { "2026": 1 },
      permissoes: { editar: true },
      integracoes: [
        { id: "ponto", situacao: "aguardando_decisao" },
        { id: "esocial", situacao: "aguardando_decisao" },
        { id: "contabilidade", situacao: "aguardando_decisao" },
      ],
    }),
    salvarConfiguracao: vi.fn(),
    rubricas: vi.fn().mockResolvedValue(colunasSinteticas().colunas),
    criarRubrica: vi.fn(),
    alterarRubrica: vi.fn(),
    colunas: vi.fn().mockResolvedValue(colunasSinteticas()),
    planilha: vi.fn().mockResolvedValue(planilhaSintetica()),
    calcular: vi.fn(),
    observacao: vi.fn(),
    pdfDaPessoa: vi.fn(),
    pdfDoResumo: vi.fn(),
    gravarCelulas: vi.fn(),
    salvarColunas: vi
      .fn()
      .mockResolvedValue({ ...colunasSinteticas(), versao: 4, aplicados: 0 }),
    ano: vi.fn().mockResolvedValue(mesesDe2026()),
    atual: vi.fn().mockResolvedValue({
      atual: { mes: mesesDe2026()[10]!, anterior: null },
    }),
    pessoasPorCpf: vi
      .fn()
      .mockResolvedValue({ folhaPessoaIds: [], colaboradorIds: [] }),
    removerPessoas: vi.fn().mockResolvedValue({ removidas: 1 }),
    abrir: vi.fn().mockResolvedValue({ folhaId: FOLHA_ID, criada: true }),
    previaDaAbertura: vi.fn().mockResolvedValue({
      competencia: "2026-12",
      empresa: "Empresa Sintética",
      folhaId: null,
      pessoas: 3,
      nomes: [
        "Pessoa Sintética Dois",
        "Pessoa Sintética Quatro",
        "Pessoa Sintética Um",
      ],
      fora: [{ nome: "Pessoa Sintética Três", motivo: "admissao_depois" }],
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
    sincronizar: vi.fn().mockResolvedValue({ mudancas: 0 }),
    incluirPessoas: vi.fn().mockResolvedValue({ incluidas: 1 }),
    pessoa: vi.fn().mockResolvedValue(previaSintetica()),
    escalaDaPessoa: vi.fn().mockResolvedValue({ escala: null }),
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
    alterarDatas: vi.fn().mockResolvedValue({ versao: 4 }),
  };
}

let cliente: ReturnType<typeof clienteFalso>;
/** A tela dos holerites tem teste próprio (`holerites/`). */
const holerites = { lista: vi.fn(() => new Promise<never>(() => undefined)) };

/** Com a guarda de saída de verdade: salvar e sair não pode ser barrado. */
function montar(hash: string) {
  window.location.hash = hash;
  return render(
    <ProvedorDeEdicoes registro={new RegistroDeEdicoes()}>
      <ProvedorDeGuarda>
        <FolhaModulo
          cliente={cliente as unknown as ClienteDaFolha}
          holerites={holerites as unknown as ClienteDosHolerites}
          onAbrirFicha={vi.fn()}
          hoje="2026-12"
        />
      </ProvedorDeGuarda>
    </ProvedorDeEdicoes>,
  );
}

/** Os menus abrem pelo teclado (no jsdom não há evento de ponteiro). */
async function abrirMenu(nome: string | RegExp) {
  fireEvent.keyDown(await screen.findByRole("button", { name: nome }), {
    key: "Enter",
  });
  return screen.findByRole("menu");
}

async function escolher(menu: string | RegExp, item: RegExp) {
  const aberto = await abrirMenu(menu);
  fireEvent.click(within(aberto).getByRole("menuitem", { name: item }));
}

beforeEach(() => {
  localStorage.clear();
  cliente = clienteFalso();
  vi.mocked(registrarExportacao).mockReset();
  vi.mocked(baixarArquivo).mockReset();
});

afterEach(() => {
  window.location.hash = "";
});

describe("T258 — rotas e valores", () => {
  it("lê e escreve as páginas", () => {
    expect(rotaDaFolhaDoFragmento("#/folha/colunas")).toEqual({
      tela: "colunas",
      folhaId: null,
    });
    expect(rotaDaFolhaDoFragmento(`#/folha/${FOLHA_ID}/colunas`)).toEqual({
      tela: "colunas",
      folhaId: FOLHA_ID,
    });
    expect(fragmentoDaRotaDaFolha({ tela: "colunas", folhaId: FOLHA_ID })).toBe(
      `#/folha/${FOLHA_ID}/colunas`,
    );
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
  it("sem empresa ativa: pede a escolha e não consulta nada", () => {
    window.location.hash = "#/folha";
    render(
      <FolhaModulo
        semEmpresa
        cliente={cliente as unknown as ClienteDaFolha}
        holerites={holerites as unknown as ClienteDosHolerites}
        onAbrirFicha={vi.fn()}
        hoje="2026-12"
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Escolha uma empresa ativa no menu para ver a folha.",
    );
    expect(cliente.configuracao).not.toHaveBeenCalled();
  });

  it("lista os 12 meses; abre uma competência e vai para ela", async () => {
    montar("#/folha");
    const tabela = await screen.findByRole("table", {
      name: "Competências de 2026",
    });
    // Cabeçalho e 12 meses (dezembro primeiro); o total vem embaixo.
    const linhas = within(tabela).getAllByRole("row");
    expect(linhas).toHaveLength(13);
    expect(screen.getByText("Total fechado em 2026")).toBeInTheDocument();
    expect(
      within(linhas[1]!).getByText("Dezembro de 2026"),
    ).toBeInTheDocument();
    expect(within(tabela).getByText("Em preparação")).toBeInTheDocument();
    expect(
      screen.getByText(/a folha oficial é a da contabilidade/),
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
      await screen.findByRole("heading", {
        name: "Vamos montar a primeira folha",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Confira os valores")).toBeInTheDocument();
    // Só o começo: sem exportar, configurar, cartões nem tabela.
    expect(screen.queryByRole("button", { name: "Exportar o ano" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Configurar" })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Configurar a primeira folha" }),
    );
    await waitFor(() => expect(window.location.hash).toBe("#/folha/primeira"));
  });

  it("números do ano e a folha em destaque", async () => {
    montar("#/folha");
    await screen.findByRole("table", { name: "Competências de 2026" });
    expect(
      screen.getByRole("heading", { name: "Fechado em 2026" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nenhuma folha fechada em 2026"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Novembro de 2026 ainda não foi fechada"),
    ).toBeInTheDocument();
    // Dezembro não existe: o destaque é a folha em aberto mais recente.
    fireEvent.click(screen.getByRole("button", { name: "Abrir a planilha" }));
    expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}`);
  });

  it("filtra os meses", async () => {
    montar("#/folha");
    const tabela = await screen.findByRole("table", {
      name: "Competências de 2026",
    });
    fireEvent.click(screen.getByRole("button", { name: "Em aberto (1)" }));
    expect(within(tabela).getAllByRole("row")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Não criadas (11)" }));
    expect(within(tabela).getAllByRole("row")).toHaveLength(12);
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
    await abrirMenu("Ações da folha de novembro de 2026");
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir a folha" }));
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
    await abrirMenu("Ações da folha de novembro de 2026");
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Abrir a planilhaValores de cada pessoa",
      "Exportar o mêsPlanilha .xlsx",
    ]);
    expect(screen.queryByRole("button", { name: /^Criar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Configurar" })).toBeNull();
  });

  it("usa uma folha como base para o mês seguinte", async () => {
    montar("#/folha");
    await abrirMenu("Ações da folha de novembro de 2026");
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Usar como base para dezembro" }),
    );
    await waitFor(() =>
      expect(cliente.abrir).toHaveBeenCalledWith("2026-12", FOLHA_ID),
    );
  });

  it("folha fechada: o cartão cria o mês seguinte, mesmo em outro ano", async () => {
    const dezembro: MesDoAno = {
      ...mesesDe2026()[10]!,
      competencia: "2026-12",
      situacao: "fechada",
    };
    cliente.ano.mockResolvedValue([...mesesDe2026().slice(0, 11), dezembro]);
    cliente.atual.mockResolvedValue({
      atual: {
        mes: dezembro,
        anterior: { competencia: "2026-11", liquido: 235000 },
      },
    });
    montar("#/folha");
    const cartao = await screen.findByRole("article", {
      name: "Folha atual: Dezembro de 2026",
    });
    expect(within(cartao).getByText("↑ 100% vs nov")).toBeInTheDocument();
    fireEvent.click(
      within(cartao).getByRole("button", {
        name: "Criar a folha de janeiro de 2027",
      }),
    );
    await waitFor(() =>
      expect(cliente.abrir).toHaveBeenCalledWith("2027-01", FOLHA_ID),
    );
  });

  it("trocar de ano não apaga a tela; só a última busca vale", async () => {
    montar("#/folha");
    await screen.findByRole("table", { name: "Competências de 2026" });
    let chegar: (m: MesDoAno[]) => void = () => undefined;
    cliente.ano.mockReturnValue(
      new Promise<MesDoAno[]>((r) => {
        chegar = r;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "2027, 0 folhas" }));
    expect(window.location.hash).toBe("#/folha?ano=2027");
    expect(
      screen.getByRole("table", { name: "Competências de 2026" }),
    ).toBeInTheDocument();
    chegar(
      mesesDe2026().map((m) => ({
        ...m,
        competencia: m.competencia.replace("2026", "2027"),
        folhaId: null,
        situacao: null,
        totais: null,
        baseFolhaId: FOLHA_ID,
      })),
    );
    const tabela = await screen.findByRole("table", {
      name: "Competências de 2027",
    });
    expect(
      within(tabela).getByText("Pode ser criada a partir de janeiro"),
    ).toBeInTheDocument();
    expect(within(tabela).getAllByRole("button")).toHaveLength(1);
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
  const abrirFormulario = async () => {
    cliente.configuracao.mockResolvedValue(CONFIG_VAZIA);
    cliente.salvarConfiguracao.mockResolvedValue({});
    cliente.calcular.mockResolvedValue({
      versao: 4,
      calculados: 2,
      mantidos: 0,
      divergentes: 0,
      semTabela: false,
    });
    montar("#/folha/primeira");
    await screen.findByRole("heading", { name: "Primeira folha" });
    await screen.findByText("3 pessoas");
  };
  const escolherQuemFaz = () =>
    fireEvent.click(
      screen.getByRole("radio", { name: /Equipe interna|empresa/ }),
    );
  const gerar = () =>
    fireEvent.click(screen.getByRole("button", { name: "Gerar folha" }));

  it("resumo ao vivo: quem entra, quem fica de fora e a soma", async () => {
    await abrirFormulario();
    expect(cliente.previaDaAbertura).toHaveBeenCalledWith("2026-12", {
      diaFechamento: 25,
      diaPagamento: 5,
      pagamentoMesSeguinte: true,
    });
    const resumo = screen.getByRole("complementary", {
      name: "Resumo da folha",
    });
    expect(within(resumo).getByText("1 fica de fora")).toBeInTheDocument();
    expect(
      within(resumo).getByText(
        /Pessoa Sintética Três \(admissão depois do mês\)\. Dá para incluir/,
      ),
    ).toBeInTheDocument();
    expect(
      within(resumo).getByText("1 pessoa sem salário no cadastro"),
    ).toBeInTheDocument();
    expect(within(resumo).getByText("R$ 6.200,00")).toBeInTheDocument();
    expect(within(resumo).getByText("05/01/2027")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: /Paga no dia/ }), {
      target: { value: "10-s" },
    });
    await waitFor(() =>
      expect(cliente.previaDaAbertura).toHaveBeenLastCalledWith("2026-12", {
        diaFechamento: 25,
        diaPagamento: 10,
        pagamentoMesSeguinte: true,
      }),
    );
  });

  it("quem faz é obrigatório; gerar mostra o andamento e o êxito", async () => {
    await abrirFormulario();
    gerar();
    expect(
      await screen.findByText("Revise 1 campo para gerar a folha"),
    ).toBeInTheDocument();
    expect(cliente.salvarConfiguracao).not.toHaveBeenCalled();
    escolherQuemFaz();
    expect(screen.queryByText(/^Revise 1 campo/)).toBeNull();
    gerar();
    expect(
      await screen.findByRole("heading", {
        name: "Gerando a folha de dezembro de 2026",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Andamento" })).toBeInTheDocument();
    expect(
      await screen.findByRole(
        "heading",
        { name: "Folha de dezembro de 2026 criada" },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
    expect(cliente.salvarConfiguracao).toHaveBeenCalledWith({
      diaFechamento: 25,
      diaPagamento: 5,
      pagamentoMesSeguinte: true,
      responsavel: "equipe_interna",
      responsavelNome: null,
      observacao: null,
    });
    expect(cliente.abrir).toHaveBeenCalledWith("2026-12");
    expect(cliente.calcular).toHaveBeenCalledWith(FOLHA_ID, { versao: 3 });
    expect(screen.getByText("na folha")).toBeInTheDocument();
    expect(screen.getByText("ficou de fora")).toBeInTheDocument();
    // A folha só abre quando se pede.
    expect(window.location.hash).toBe("#/folha/primeira");
    fireEvent.click(screen.getByRole("button", { name: "Abrir planilha" }));
    expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}`);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("do êxito direto para quem ficou de fora; cálculo que falha avisa", async () => {
    await abrirFormulario();
    cliente.calcular.mockRejectedValue(new Error("x"));
    escolherQuemFaz();
    gerar();
    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: "Ver quem ficou de fora" },
        { timeout: 4000 },
      ),
    );
    expect(
      await screen.findByRole("dialog", { name: "Incluir colaboradores" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}`);
  });

  it("falha antes de criar volta ao formulário, com o que foi preenchido", async () => {
    await abrirFormulario();
    cliente.abrir.mockRejectedValue(new Error("x"));
    escolherQuemFaz();
    gerar();
    expect(
      await screen.findByRole(
        "button",
        { name: "Gerar folha" },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Equipe interna|empresa/ }),
    ).toBeChecked();
    expect(
      screen.getByText("Não foi possível gerar a folha."),
    ).toBeInTheDocument();
  });

  it("mês que já tem folha: não gera e leva até ela", async () => {
    cliente.previaDaAbertura.mockResolvedValue({
      ...(await cliente.previaDaAbertura()),
      folhaId: FOLHA_ID,
    });
    await abrirFormulario();
    escolherQuemFaz();
    gerar();
    expect(
      await screen.findByText("Já existe uma folha de dezembro de 2026."),
    ).toBeInTheDocument();
    expect(cliente.abrir).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Abrir folha de dezembro de 2026" }),
    );
    expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}`);
  });
});

describe("T258 — folha da competência", () => {
  it("mostra prévia, pessoas, conferência e quem ficou fora", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Novembro de 2026",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Empresa Sintética · Fecha em 25/11/2026 · Paga em 05/12/2026",
      ),
    ).toBeInTheDocument();
    const pessoas = await screen.findByRole("grid", {
      name: "Pessoas × colunas",
    });
    expect(
      within(pessoas).getByText("Pessoa Sintética Um"),
    ).toBeInTheDocument();
    expect(within(pessoas).getByText("1 alerta")).toBeInTheDocument();
    await escolher("Mais ações da folha", /^Conferência/);
    let painel = await screen.findByRole("dialog", { name: "Conferência" });
    expect(
      within(painel).getByText("INSS ou IRRF não lançados"),
    ).toBeInTheDocument();
    expect(within(painel).getByText("Ativo fora da folha")).toBeInTheDocument();
    // Da conferência direto para quem ficou de fora.
    fireEvent.click(
      within(painel).getByRole("button", {
        name: "Ver pessoas: Ativo fora da folha",
      }),
    );
    painel = await screen.findByRole("dialog", {
      name: "Incluir colaboradores",
    });
    expect(
      within(painel).getByText(/Tirada desta competência/),
    ).toBeInTheDocument();
    expect(within(painel).getByText("R$ 1.200,00")).toBeInTheDocument();
    expect(
      within(painel).getByRole("button", { name: "Incluir" }),
    ).toBeDisabled();
    fireEvent.click(
      within(painel).getByRole("checkbox", {
        name: "Incluir Pessoa Sintética Três",
      }),
    );
    fireEvent.click(
      within(painel).getByRole("button", { name: "Incluir 1 pessoa" }),
    );
    await waitFor(() =>
      expect(cliente.incluirPessoas).toHaveBeenCalledWith(
        FOLHA_ID,
        3,
        ["v3"],
        false,
      ),
    );
  });

  it("filtra por alerta e por busca", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(screen.getByRole("button", { name: "Com alerta (1)" }));
    let tabela = screen.getByRole("grid", { name: "Pessoas × colunas" });
    expect(within(tabela).queryByText("Pessoa Sintética Dois")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Todos (2)" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar pessoa" }), {
      target: { value: "dois" },
    });
    tabela = screen.getByRole("grid", { name: "Pessoas × colunas" });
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
      screen.queryByRole("button", { name: "Calcular INSS/IRRF" }),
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
    fireEvent.click(screen.getByRole("button", { name: "Reabrir folha" }));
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
    expect(screen.queryByRole("button", { name: "Reabrir folha" })).toBeNull();
    const menu = await abrirMenu("Situação: Fechada");
    expect(
      within(menu).getByRole("menuitem", { name: /Em preparação/ }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("outra aba mudou a folha: recarrega e avisa", async () => {
    cliente.sincronizar.mockRejectedValue(
      new ErroDaFolha(409, { codigo: "folha_mudou" }),
    );
    montar(`#/folha/${FOLHA_ID}`);
    await escolher("Mais ações da folha", /^Atualizar com o cadastro/);
    expect(
      await screen.findByText(/A folha mudou em outra aba/),
    ).toBeInTheDocument();
    expect(cliente.folha).toHaveBeenCalledTimes(2);
  });

  it("exporta só depois de registrar na trilha; sem registro, não baixa", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    const exportar = () => escolher("Exportar", /^Planilha do mês/);
    vi.mocked(registrarExportacao).mockRejectedValueOnce(new Error("x"));
    await exportar();
    expect(
      await screen.findByText(
        "Não foi possível exportar agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
    vi.mocked(registrarExportacao).mockResolvedValueOnce(undefined);
    await exportar();
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalledTimes(1));
    expect(registrarExportacao).toHaveBeenLastCalledWith(
      "folha_de_pagamento",
      FOLHA_ID,
    );
    expect(vi.mocked(baixarArquivo).mock.calls[0]![1]).toBe(
      "folha-2026-11.xlsx",
    );
    expect(
      await screen.findByText("Planilha de novembro de 2026 baixada"),
    ).toBeInTheDocument();
    expect(avisoDaPlanilha(folhaSintetica())).toMatch(
      /^Prévia de novembro de 2026/,
    );
  });

  it("exporta o ano e o resumo em PDF para a contabilidade", async () => {
    vi.mocked(registrarExportacao).mockResolvedValue(undefined);
    cliente.pdfDoResumo.mockResolvedValue({
      blob: new Blob(["%PDF"]),
      nome: "resumo-da-folha-2026-11.pdf",
    });
    montar(`#/folha/${FOLHA_ID}`);
    await escolher("Exportar", /^Planilha de 2026/);
    await waitFor(() =>
      expect(vi.mocked(baixarArquivo).mock.calls.at(-1)?.[1]).toBe(
        "folha-2026.xlsx",
      ),
    );
    await escolher("Exportar", /^Resumo para a contabilidade/);
    await waitFor(() =>
      expect(baixarArquivo).toHaveBeenLastCalledWith(
        expect.any(Blob),
        "resumo-da-folha-2026-11.pdf",
        "application/pdf",
      ),
    );
    expect(cliente.pdfDoResumo).toHaveBeenCalledWith(FOLHA_ID);
  });

  it("situação pelo menu: enviar mostra a revisão; fechar só depois", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    const menu = await abrirMenu("Situação: Em preparação");
    expect(
      within(menu).getByRole("menuitem", { name: /^Fechada/ }),
    ).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: /^Em conferência/ }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Enviar para conferência",
    });
    expect(within(janela).getByText("R$ 4.700,00")).toBeInTheDocument();
    expect(
      within(janela).getByRole("list", { name: "Itens da conferência" }),
    ).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole("button", { name: "Enviar" }));
    await waitFor(() =>
      expect(cliente.enviarParaConferencia).toHaveBeenCalledWith(FOLHA_ID, 3),
    );
  });

  it("datas e responsável: valida e salva só desta folha", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    await escolher("Mais ações da folha", /^Datas e responsável/);
    const painel = await screen.findByRole("dialog", {
      name: "Datas e responsável",
    });
    const salvar = within(painel).getByRole("button", { name: "Salvar" });
    expect(salvar).toBeDisabled();
    fireEvent.change(within(painel).getByLabelText(/Paga em/), {
      target: { value: "2026-11-20" },
    });
    fireEvent.click(
      within(painel).getByRole("radio", {
        name: /Escritório de contabilidade/,
      }),
    );
    fireEvent.click(salvar);
    expect(
      within(painel).getByText("Preencha este campo."),
    ).toBeInTheDocument();
    expect(cliente.alterarDatas).not.toHaveBeenCalled();
    fireEvent.change(within(painel).getByLabelText(/Paga em/), {
      target: { value: "2026-12-07" },
    });
    fireEvent.change(
      within(painel).getByRole("textbox", { name: /Nome do escritório/ }),
      { target: { value: "Escritório Sintético" } },
    );
    fireEvent.change(
      within(painel).getByRole("textbox", { name: /Observações/ }),
      { target: { value: "Adiantado por causa do feriado" } },
    );
    // Depois do 5º dia útil: alerta, sem impedir.
    expect(
      within(painel).getByText(/Pagamento depois do 5º dia útil/),
    ).toBeInTheDocument();
    fireEvent.click(salvar);
    await waitFor(() =>
      expect(cliente.alterarDatas).toHaveBeenCalledWith(FOLHA_ID, 3, {
        dataFechamento: "2026-11-25",
        dataPagamento: "2026-12-07",
        responsavel: "escritorio_externo",
        responsavelNome: "Escritório Sintético",
        observacao: "Adiantado por causa do feriado",
      }),
    );
  });

  it("totais e histórico abrem em painel; holerites, em tela própria", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    await escolher("Mais ações da folha", /^Totais por coluna/);
    let painel = await screen.findByRole("dialog", {
      name: "Totais por coluna",
    });
    expect(
      within(painel).getByRole("table", { name: "Totais por coluna" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(painel, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await escolher("Mais ações da folha", /^Histórico/);
    painel = await screen.findByRole("dialog", { name: "Histórico" });
    expect(within(painel).getByText(/2 pessoas/)).toBeInTheDocument();
    fireEvent.keyDown(painel, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Holerites" }));
    expect(
      await screen.findByRole("heading", { name: "Holerites", level: 1 }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}/holerites`);
    expect(holerites.lista).toHaveBeenCalledWith(FOLHA_ID);
  });

  it("excluir confirma, manda a versão e volta ao ano", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    await escolher("Mais ações da folha", /^Excluir folha/);
    const janela = await screen.findByRole("dialog", {
      name: "Excluir a folha de novembro de 2026?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Excluir folha" }),
    );
    await waitFor(() =>
      expect(cliente.excluir).toHaveBeenCalledWith(FOLHA_ID, 3),
    );
    await waitFor(() => expect(window.location.hash).toBe("#/folha?ano=2026"));
  });

  it("aviso de quem ficou de fora: leva ao painel e, dispensado, não volta", async () => {
    const { unmount } = montar(`#/folha/${FOLHA_ID}`);
    expect(
      await screen.findByText("1 colaborador ativo não está nesta folha"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver e incluir" }));
    const painel = await screen.findByRole("dialog", {
      name: "Incluir colaboradores",
    });
    fireEvent.click(within(painel).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Dispensar aviso" }));
    expect(
      screen.queryByText("1 colaborador ativo não está nesta folha"),
    ).toBeNull();
    unmount();
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("heading", { level: 1, name: "Novembro de 2026" });
    expect(
      screen.queryByText("1 colaborador ativo não está nesta folha"),
    ).toBeNull();
  });

  it("faixa de meses: o próximo se cria a partir da última; o resto espera", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    const meses = await screen.findByRole("navigation", {
      name: "Folhas do ano",
    });
    expect(
      within(meses).getByRole("button", { name: /^Folha de novembro de 2026/ }),
    ).toHaveAttribute("aria-current", "page");
    fireEvent.click(
      within(meses).getByRole("button", {
        name: "Criar a folha de dezembro de 2026",
      }),
    );
    await waitFor(() =>
      expect(cliente.abrir).toHaveBeenCalledWith("2026-12", FOLHA_ID),
    );
  });

  it("financeiro: só leitura, sem mudar situação, incluir nem calcular", async () => {
    cliente.folha.mockResolvedValue(
      folhaSintetica({
        permissoes: {
          editar: false,
          conduzir: false,
          reabrir: false,
          excluir: false,
        },
      }),
    );
    cliente.planilha.mockResolvedValue(planilhaSintetica(false));
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    expect(screen.getByText("Somente leitura")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Situação/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Enviar para conferência" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Calcular INSS/IRRF" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^Criar a folha/ })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /^Marcar/ })).toBeNull();
    const menu = await abrirMenu("Mais ações da folha");
    const itens = within(menu)
      .getAllByRole("menuitem")
      .map((i) => i.textContent);
    expect(itens).toHaveLength(4);
    expect(itens.join()).not.toMatch(/Incluir|Datas|Atualizar|Excluir/);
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
    const tabela = screen.getByRole("table", { name: "Ganhos" });
    expect(within(tabela).getByText(/^Cadastro · /)).toBeInTheDocument();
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
      await screen.findByRole("button", { name: /Incluir desconto/ }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Novo lançamento",
    });
    const rubrica = within(janela).getByRole("combobox", { name: /Coluna/ });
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
    expect(screen.queryByRole("button", { name: /Incluir/ })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /Valor de/ })).toBeNull();
    expect(screen.getByText("Em conferência · só leitura")).toBeInTheDocument();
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

describe("T258 — colunas da folha (entrega 2)", () => {
  it("mostrar uma coluna escondida e salvar numa operação só", async () => {
    montar("#/folha/colunas");
    const mostrar = await screen.findByRole("checkbox", {
      name: "Bônus aparece na folha",
    });
    // Sem alteração, o rodapé não cobre a lista.
    expect(
      screen.queryByRole("region", { name: "Salvar as colunas" }),
    ).toBeNull();
    expect(screen.getByText("2 de 3 na planilha")).toBeInTheDocument();
    // Salário base, INSS e FGTS aparecem sempre (sem caixa de marcar).
    expect(
      screen.queryByRole("checkbox", { name: "Salário base aparece na folha" }),
    ).toBeNull();
    expect(
      screen.queryByRole("checkbox", { name: "INSS aparece na folha" }),
    ).toBeNull();
    fireEvent.click(mostrar);
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
    expect(screen.getByText(/Bônus aparece/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(cliente.salvarColunas).toHaveBeenCalledWith({
        versao: 3,
        mudancas: [{ id: "r6", ativa: true }],
        novas: [],
        excluir: [],
      }),
    );
    expect(await screen.findByText("Colunas salvas")).toBeInTheDocument();
  });

  it("incidência diferente da tabela mostra a sugestão; mudar a ordem conta como alteração", async () => {
    montar("#/folha/colunas");
    const inss = await screen.findByRole("checkbox", {
      name: "INSS em Horas extras",
    });
    expect(inss).toBeChecked();
    fireEvent.click(inss);
    expect(
      screen.getByText("A tabela de incidências sugere INSS, IRRF e FGTS."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usar a sugestão" }));
    expect(screen.queryByText(/A tabela de incidências sugere/)).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Descer Horas extras" }),
    );
    expect(screen.getByText(/Nova ordem em Adicionais/)).toBeInTheDocument();
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
    // Não cabe incidência em descontos.
    expect(screen.queryByRole("checkbox", { name: /em INSS$/ })).toBeNull();
  });

  it("nova coluna vem da folha: pré-marca pela sugestão e leva o mesmo valor para todos", async () => {
    cliente.salvarColunas.mockResolvedValue({
      ...colunasSinteticas(),
      versao: 4,
      aplicados: 2,
    });
    montar(`#/folha/${FOLHA_ID}/colunas`);
    const secao = await screen.findByRole("region", { name: "Adicionais" });
    fireEvent.click(within(secao).getByRole("button", { name: "Nova coluna" }));
    const janela = await screen.findByRole("dialog", {
      name: "Nova coluna em Adicionais",
    });
    fireEvent.change(
      within(janela).getByRole("textbox", { name: /Nome da coluna/ }),
      { target: { value: "Prêmio de produção" } },
    );
    expect(
      within(janela).getByRole("checkbox", { name: "INSS" }),
    ).not.toBeChecked();
    expect(
      within(janela).getByRole("checkbox", { name: "IRRF" }),
    ).toBeChecked();
    fireEvent.change(
      within(janela).getByRole("textbox", { name: /Mesmo valor para todos/ }),
      { target: { value: "100,00" } },
    );
    expect(
      within(janela).getByText(/R\$\s100,00 vai para/),
    ).toBeInTheDocument();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Adicionar coluna" }),
    );
    expect(
      await screen.findByText("Nova · criada pelo RH"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Salvar e voltar para a folha" }),
    );
    await waitFor(() =>
      expect(cliente.salvarColunas).toHaveBeenCalledWith({
        versao: 3,
        mudancas: [],
        novas: [
          {
            nome: "Prêmio de produção",
            grupo: "adicionais",
            formato: "moeda",
            incideInss: false,
            incideIrrf: true,
            incideFgts: false,
            valorParaTodos: 10000,
          },
        ],
        excluir: [],
        folha: { id: FOLHA_ID, versao: folhaSintetica().versao },
      }),
    );
    await waitFor(() =>
      expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}`),
    );
  });

  it("nome repetido ou do sistema é recusado na janela", async () => {
    montar("#/folha/colunas");
    const secao = await screen.findByRole("region", { name: "Adicionais" });
    fireEvent.click(within(secao).getByRole("button", { name: "Nova coluna" }));
    const janela = await screen.findByRole("dialog");
    const nome = within(janela).getByRole("textbox", {
      name: /Nome da coluna/,
    });
    fireEvent.change(nome, { target: { value: "bonus" } });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Adicionar coluna" }),
    );
    expect(
      await within(janela).findByText(
        "Já existe uma coluna com esse nome em Adicionais.",
      ),
    ).toBeInTheDocument();
    fireEvent.change(nome, { target: { value: "IRRF" } });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Adicionar coluna" }),
    );
    expect(
      await within(janela).findByText(/Esse nome é de uma coluna do sistema/),
    ).toBeInTheDocument();
    // Sem folha aberta, não há "mesmo valor para todos".
    expect(
      within(janela).queryByRole("textbox", { name: /Mesmo valor para todos/ }),
    ).toBeNull();
  });

  it("excluir só a criada pelo RH, oferecendo só esconder", async () => {
    montar("#/folha/colunas");
    expect(
      await screen.findByRole("button", { name: "Excluir Ajuda sintética" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir Bônus" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Excluir Ajuda sintética" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Excluir a coluna Ajuda sintética?",
    });
    expect(within(janela).getByText(/eles voltam/)).toBeInTheDocument();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Só esconder" }),
    );
    expect(
      screen.getByRole("checkbox", {
        name: "Ajuda sintética aparece na folha",
      }),
    ).not.toBeChecked();
    fireEvent.click(
      screen.getByRole("button", { name: "Excluir Ajuda sintética" }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", {
          name: "Excluir a coluna Ajuda sintética?",
        }),
      ).getByRole("button", { name: "Excluir coluna" }),
    );
    expect(screen.getByText(/Ajuda sintética excluída/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(cliente.salvarColunas).toHaveBeenCalledWith(
        expect.objectContaining({ excluir: ["r7"], mudancas: [] }),
      ),
    );
  });

  it("só leitura: sem nova coluna e sem salvar", async () => {
    cliente.colunas.mockResolvedValue(colunasSinteticas(false));
    montar("#/folha/colunas");
    expect(
      await screen.findByText(
        "Você pode consultar. Só RH e DP mudam as colunas.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nova coluna" })).toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "Bônus aparece na folha" }),
    ).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
  });

  it("a nova coluna anda, muda de incidência e pode nascer escondida antes de salvar", async () => {
    montar("#/folha/colunas");
    const secao = await screen.findByRole("region", { name: "Adicionais" });
    fireEvent.click(within(secao).getByRole("button", { name: "Nova coluna" }));
    const janela = await screen.findByRole("dialog");
    fireEvent.change(
      within(janela).getByRole("textbox", { name: /Nome da coluna/ }),
      { target: { value: "Salário base do mês" } },
    );
    expect(
      within(janela).getByRole("columnheader", { name: "Salário base do mês" }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Adicionar coluna" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Subir Salário base do mês" }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "FGTS em Salário base do mês" }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Salário base do mês aparece na folha",
      }),
    );
    expect(
      screen.getByText(
        /Nova coluna Salário base do mês em Adicionais, escondida/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/nova ordem/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(cliente.salvarColunas).toHaveBeenCalledWith(
        expect.objectContaining({
          mudancas: [{ id: "r7", ordem: 4 }],
          novas: [
            expect.objectContaining({
              nome: "Salário base do mês",
              ordem: 3,
              ativa: false,
              incideFgts: false,
              incideInss: true,
            }),
          ],
        }),
      ),
    );
  });

  it("outra pessoa salvou antes: só segue recarregando", async () => {
    cliente.salvarColunas.mockRejectedValue(
      new ErroDaFolha(409, {
        codigo: "colunas_mudaram",
        mensagem: "As colunas mudaram em outra tela.",
      }),
    );
    montar("#/folha/colunas");
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Bônus aparece na folha" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Recarregar as colunas" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Salvar as colunas" }),
      ).toBeNull(),
    );
    expect(cliente.colunas).toHaveBeenCalledTimes(2);
  });

  it("a configuração resume as colunas e leva à tela delas; a folha também", async () => {
    montar("#/folha/configuracao");
    expect(await screen.findByText("Salário base")).toBeInTheDocument();
    expect(screen.getByText("1 escondida")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Gerenciar colunas" }));
    await waitFor(() => expect(window.location.hash).toBe("#/folha/colunas"));
  });

  it("a folha leva às colunas dela", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Colunas" }));
    await waitFor(() =>
      expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}/colunas`),
    );
  });
});

describe("planilha da folha (entrega 3)", () => {
  beforeEach(() => sessionStorage.clear());

  const celula = (nome: string, colunaNome: string) =>
    screen.getByRole("gridcell", {
      name: new RegExp(`^${nome} · ${colunaNome}:`),
    });

  it("mostra grupos, totais da folha inteira e o salário só na tela da pessoa", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    const grade = await screen.findByRole("grid", {
      name: "Pessoas × colunas",
    });
    expect(within(grade).getByText("Total ganhos")).toBeInTheDocument();
    expect(within(grade).getByText("Totais · 2 pessoas")).toBeInTheDocument();
    expect(within(grade).getByText("1 alerta")).toBeInTheDocument();
    fireEvent.click(celula("Pessoa Sintética Um", "Salário base"));
    expect(screen.queryByRole("textbox", { name: /Valor de/ })).toBeNull();
    expect(screen.getByText(/ajuste na tela da pessoa/)).toBeInTheDocument();
  });

  it("digita, confirma com Enter e grava a célula com o valor visto", async () => {
    cliente.gravarCelulas.mockResolvedValue({
      ok: true,
      conflitos: [],
      gravadas: 1,
      versao: 4,
      linhas: [],
    });
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(celula("Pessoa Sintética Um", "Horas extras"));
    const campo = screen.getByRole("textbox", {
      name: "Valor de Horas extras para Pessoa Sintética Um",
    });
    fireEvent.change(campo, { target: { value: "150,50" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    await waitFor(() =>
      expect(cliente.gravarCelulas).toHaveBeenCalledWith(FOLHA_ID, {
        celulas: [
          { folhaPessoaId: PESSOA_1, rubricaId: "r5", de: 0, para: 15050 },
        ],
      }),
    );
    expect(await screen.findByText("Salvo agora")).toBeInTheDocument();
  });

  it("conflito: nada grava e pergunta; gravar o meu valor reenvia com o atual", async () => {
    cliente.gravarCelulas
      .mockResolvedValueOnce({
        ok: false,
        conflitos: [
          {
            folhaPessoaId: PESSOA_1,
            rubricaId: "r5",
            motivo: "mudou",
            atual: 700,
          },
        ],
        gravadas: 0,
        versao: null,
        linhas: [],
      })
      .mockResolvedValue({
        ok: true,
        conflitos: [],
        gravadas: 1,
        versao: 5,
        linhas: [],
      });
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(celula("Pessoa Sintética Um", "Horas extras"));
    const campo = screen.getByRole("textbox", {
      name: /Valor de Horas extras/,
    });
    fireEvent.change(campo, { target: { value: "10" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(
      await screen.findByText(/Alguém mudou estes valores/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Gravar o meu valor" }));
    await waitFor(() =>
      expect(cliente.gravarCelulas).toHaveBeenLastCalledWith(FOLHA_ID, {
        celulas: [
          { folhaPessoaId: PESSOA_1, rubricaId: "r5", de: 700, para: 1000 },
        ],
      }),
    );
  });

  it("célula que não aceita mais valor: só ela sai, com o porquê", async () => {
    cliente.gravarCelulas.mockResolvedValue({
      ok: false,
      conflitos: [
        {
          folhaPessoaId: PESSOA_1,
          rubricaId: "r5",
          motivo: "bloqueada",
          atual: 0,
        },
      ],
      gravadas: 0,
      versao: 4,
      linhas: [],
    });
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(celula("Pessoa Sintética Um", "Horas extras"));
    const campo = screen.getByRole("textbox", {
      name: /Valor de Horas extras/,
    });
    fireEvent.change(campo, { target: { value: "10" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(
      await screen.findByText(
        /Pessoa Sintética Um · Horas extras: a célula não aceita mais valor digitado/,
      ),
    ).toBeInTheDocument();
    expect(cliente.gravarCelulas).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Alguém mudou estes valores/)).toBeNull();
  });

  it("acima do limite o editor fica aberto, com o motivo", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(celula("Pessoa Sintética Um", "Horas extras"));
    const campo = screen.getByRole("textbox", {
      name: /Valor de Horas extras/,
    });
    fireEvent.change(campo, { target: { value: "1.000.000,00" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(
      screen.getByText("O limite por célula é 999.999,99."),
    ).toBeInTheDocument();
    expect(campo).toBeInTheDocument();
    expect(cliente.gravarCelulas).not.toHaveBeenCalled();
  });

  it("desfazer um INSS que estava vazio volta a deixar vazio", async () => {
    cliente.gravarCelulas.mockResolvedValue({
      ok: true,
      conflitos: [],
      gravadas: 1,
      versao: 4,
      linhas: [],
    });
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(celula("Pessoa Sintética Um", "INSS"));
    const campo = screen.getByRole("textbox", { name: /Valor de INSS/ });
    fireEvent.change(campo, { target: { value: "0" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    // Zero no INSS é valor: vai mesmo com a célula vazia.
    await waitFor(() =>
      expect(cliente.gravarCelulas).toHaveBeenCalledWith(FOLHA_ID, {
        celulas: [{ folhaPessoaId: PESSOA_1, rubricaId: "r2", de: 0, para: 0 }],
      }),
    );
  });

  it("da conferência, mostra só quem tem aquele item", async () => {
    const p = planilhaSintetica();
    cliente.planilha.mockResolvedValue({
      ...p,
      linhas: p.linhas.map((l) => ({
        ...l,
        codigos:
          l.folhaPessoaId === PESSOA_1 ? ["encargos_nao_informados"] : [],
      })),
    });
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    await escolher("Mais ações da folha", /^Conferência/);
    const painel = await screen.findByRole("dialog", { name: "Conferência" });
    fireEvent.click(
      within(painel).getByRole("button", {
        name: "Ver pessoas: INSS ou IRRF não lançados",
      }),
    );
    expect(
      await screen.findByText(/Mostrando 1 pessoa com/),
    ).toBeInTheDocument();
    const grade = screen.getByRole("grid", { name: "Pessoas × colunas" });
    expect(within(grade).queryByText("Pessoa Sintética Dois")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar todos" }));
    expect(
      within(grade).getByText("Pessoa Sintética Dois"),
    ).toBeInTheDocument();
  });

  it("somente leitura: o clique não abre o editor", async () => {
    cliente.planilha.mockResolvedValue(planilhaSintetica(false));
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(celula("Pessoa Sintética Dois", "Horas extras"));
    expect(screen.queryByRole("textbox", { name: /Valor de/ })).toBeNull();
    expect(cliente.gravarCelulas).not.toHaveBeenCalled();
  });

  it("marca pessoas e aplica o mesmo valor numa coluna", async () => {
    cliente.gravarCelulas.mockResolvedValue({
      ok: true,
      conflitos: [],
      gravadas: 2,
      versao: 4,
      linhas: [],
    });
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Marcar todos desta página" }),
    );
    const barra = screen.getByRole("region", { name: "Pessoas marcadas" });
    expect(within(barra).getByText("2 selecionados")).toBeInTheDocument();
    fireEvent.click(
      within(barra).getByRole("button", { name: "Aplicar valor numa coluna" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Aplicar valor numa coluna",
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Aplicar" }));
    expect(
      await within(janela).findByText("Escolha a coluna."),
    ).toBeInTheDocument();
    // Coluna do cadastro não aceita valor digitado.
    expect(
      within(janela).queryByRole("option", { name: "Salário base" }),
    ).toBeNull();
    fireEvent.change(within(janela).getByRole("combobox"), {
      target: { value: "r5" },
    });
    fireEvent.change(within(janela).getByRole("textbox", { name: /Valor/ }), {
      target: { value: "80,00" },
    });
    expect(
      within(janela).getByText(
        /Horas extras passa a R\$\s80,00 para 2 pessoas/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole("button", { name: "Aplicar" }));
    await waitFor(() =>
      expect(cliente.gravarCelulas).toHaveBeenCalledWith(FOLHA_ID, {
        celulas: [
          { folhaPessoaId: PESSOA_1, rubricaId: "r5", de: 0, para: 8000 },
          { folhaPessoaId: PESSOA_2, rubricaId: "r5", de: 0, para: 8000 },
        ],
      }),
    );
    expect(
      screen.queryByRole("region", { name: "Pessoas marcadas" }),
    ).toBeNull();
  });

  it("remove as marcadas de uma vez", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Marcar todos desta página" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remover da folha" }));
    const janela = await screen.findByRole("dialog", {
      name: "Remover 2 pessoas desta folha?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Remover da folha" }),
    );
    await waitFor(() =>
      expect(cliente.removerPessoas).toHaveBeenCalledWith(
        FOLHA_ID,
        3,
        [PESSOA_1, PESSOA_2],
        null,
      ),
    );
    expect(cliente.removerPessoa).not.toHaveBeenCalled();
    expect(
      await screen.findByText("2 pessoas tiradas desta folha"),
    ).toBeInTheDocument();
  });

  it("menu da linha: abre a pessoa e recalcula só ela", async () => {
    cliente.calcular.mockResolvedValue({
      versao: 4,
      calculados: 1,
      mantidos: 0,
      divergentes: 0,
      semTabela: false,
    });
    montar(`#/folha/${FOLHA_ID}`);
    await escolher("Ações de Pessoa Sintética Um", /^Recalcular INSS e IRRF/);
    await waitFor(() =>
      expect(cliente.calcular).toHaveBeenCalledWith(FOLHA_ID, {
        versao: 3,
        folhaPessoaIds: [PESSOA_1],
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Ações de Pessoa Sintética Dois" }),
      ).toBeEnabled(),
    );
    await escolher("Ações de Pessoa Sintética Dois", /^Abrir folha da pessoa/);
    expect(window.location.hash).toBe(
      `#/folha/${FOLHA_ID}/pessoas/${PESSOA_2}`,
    );
  });

  it("filtros em gaveta: departamento e limpar", async () => {
    montar(`#/folha/${FOLHA_ID}`);
    const grade = await screen.findByRole("grid", {
      name: "Pessoas × colunas",
    });
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const gaveta = await screen.findByRole("dialog", { name: "Filtros" });
    fireEvent.click(
      within(gaveta).getByRole("checkbox", { name: "Operações" }),
    );
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Mostrar 1 pessoa" }),
    );
    expect(within(grade).queryByText("Pessoa Sintética Dois")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Filtrar, 1 filtro ativo" }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Filtros" })).getByRole(
        "button",
        { name: "Limpar filtros" },
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Mostrar 2 pessoas" }));
    expect(
      within(grade).getByText("Pessoa Sintética Dois"),
    ).toBeInTheDocument();
  });
});

describe("cálculo de INSS e IRRF (entrega 4)", () => {
  beforeEach(() => sessionStorage.clear());

  const item = (p: Record<string, unknown>) => ({
    rubricaId: "r2",
    calculado: 15569,
    lancado: null,
    origem: null,
    estado: "vazio",
    memoria: ["Base do INSS: R$ 2.000,00 (Salário base).", "INSS: R$ 155,69."],
    ...p,
  });

  it("pede confirmação, manda a versão e avisa o resultado", async () => {
    cliente.calcular.mockResolvedValue({
      versao: 4,
      calculados: 2,
      mantidos: 1,
      divergentes: 1,
      semTabela: false,
    });
    montar(`#/folha/${FOLHA_ID}`);
    fireEvent.click(
      await screen.findByRole("button", { name: "Calcular INSS/IRRF" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Calcular INSS e IRRF",
    });
    expect(
      within(janela).getByText(/O valor oficial é\s+o da contabilidade/),
    ).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole("button", { name: "Calcular" }));
    await waitFor(() =>
      expect(cliente.calcular).toHaveBeenCalledWith(FOLHA_ID, { versao: 3 }),
    );
    expect(
      await screen.findByText(
        "INSS e IRRF: 2 valores calculados · 1 valor lançado mantido (1 diferente do cálculo)",
      ),
    ).toBeInTheDocument();
  });

  it("planilha: divergência mostra o cálculo e usar o cálculo pede só aquela célula", async () => {
    const base = planilhaSintetica();
    cliente.planilha.mockResolvedValue({
      ...base,
      linhas: base.linhas.map((l, i) =>
        i === 0
          ? {
              ...l,
              celulas: {
                ...l.celulas,
                r2: {
                  ...l.celulas.r2,
                  centavos: 50000,
                  quantos: 1,
                  origem: "contabilidade",
                  calculado: 15569,
                  divergente: true,
                },
              },
            }
          : l,
      ),
    });
    cliente.calcular.mockResolvedValue({
      versao: 4,
      calculados: 1,
      mantidos: 0,
      divergentes: 0,
      semTabela: false,
    });
    montar(`#/folha/${FOLHA_ID}`);
    await screen.findByRole("grid", { name: "Pessoas × colunas" });
    const cel = screen.getByRole("gridcell", {
      name: /^Pessoa Sintética Um · INSS/,
    });
    expect(cel).toHaveClass("folha__celula--divergente");
    fireEvent.click(cel);
    fireEvent.keyDown(screen.getByRole("textbox", { name: /Valor de INSS/ }), {
      key: "Escape",
    });
    expect(
      screen.getByText("Cálculo: R$ 155,69 · diferença de R$ 344,31"),
    ).toBeInTheDocument();
    expect(screen.getByText("Mais de 5% longe do cálculo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usar o cálculo" }));
    await waitFor(() =>
      expect(cliente.calcular).toHaveBeenCalledWith(FOLHA_ID, {
        versao: 3,
        folhaPessoaIds: [PESSOA_1],
        usar: [{ folhaPessoaId: PESSOA_1, rubricaId: "r2" }],
      }),
    );
  });

  it("T262 — tabela prevista: o aviso do cálculo e a tela da pessoa dizem que é previsão", async () => {
    cliente.calcular.mockResolvedValue({
      versao: 4,
      calculados: 2,
      mantidos: 0,
      divergentes: 0,
      semTabela: false,
      tabelaPrevista: true,
    });
    const p = previaSintetica();
    cliente.pessoa.mockResolvedValue({
      ...p,
      pessoa: {
        ...p.pessoa,
        calculo: {
          inss: item({ estado: "calculado", lancado: 15569 }),
          irrf: null,
          semTabela: [],
          tabelaPrevista: true,
        },
      },
    });
    const tela = montar(`#/folha/${FOLHA_ID}`);
    fireEvent.click(
      await screen.findByRole("button", { name: "Calcular INSS/IRRF" }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", { name: "Calcular INSS e IRRF" }),
      ).getByRole("button", { name: "Calcular" }),
    );
    expect(
      await screen.findByText(
        "INSS e IRRF: 2 valores calculados · previsão: a tabela oficial do INSS ainda não saiu",
      ),
    ).toBeInTheDocument();
    tela.unmount();
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    expect(
      await screen.findByText(
        /^Previsão: a tabela oficial do INSS deste ano ainda não saiu/,
      ),
    ).toBeInTheDocument();
  });

  it("tela da pessoa mostra como o INSS e o IRRF foram calculados", async () => {
    const p = previaSintetica();
    cliente.pessoa.mockResolvedValue({
      ...p,
      pessoa: {
        ...p.pessoa,
        calculo: {
          inss: item({ estado: "divergente", lancado: 50000 }),
          irrf: item({
            rubricaId: "r3",
            calculado: 0,
            estado: "calculado",
            lancado: 0,
            memoria: ["Isento pela tabela.", "IRRF: R$ 0,00."],
          }),
          semTabela: [],
        },
      },
    });
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    expect(
      await screen.findByRole("heading", {
        name: "Como o INSS e o IRRF foram calculados",
      }),
    ).toBeInTheDocument();
    const inss = screen.getByRole("list", { name: "Cálculo do INSS" });
    expect(within(inss).getByText("INSS: R$ 155,69.")).toBeInTheDocument();
    expect(screen.getByText("Mais de 5% longe do cálculo")).toBeInTheDocument();
    expect(screen.getByText("Lançado: R$ 500,00")).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Cálculo do IRRF" })).getByText(
        "Isento pela tabela.",
      ),
    ).toBeInTheDocument();
  });
});

describe("tela da pessoa (entrega 5)", () => {
  const abrir = async () => {
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    await screen.findByRole("heading", { level: 1 });
  };

  it("edita na linha com o líquido ao vivo, salva e desfaz", async () => {
    cliente.gravarCelulas.mockResolvedValue({
      ok: true,
      conflitos: [],
      gravadas: 1,
      versao: 4,
      linhas: [],
    });
    await abrir();
    const campo = screen.getByRole("textbox", {
      name: "Valor de Horas extras",
    });
    fireEvent.focus(campo);
    fireEvent.change(campo, { target: { value: "100,00" } });
    expect(screen.getByText("R$ 2.100,00")).toBeInTheDocument();
    expect(
      screen.getByText(
        "↑ R$ 100,00 com a mudança que você está fazendo agora.",
      ),
    ).toBeInTheDocument();
    fireEvent.blur(campo);
    await waitFor(() =>
      expect(cliente.gravarCelulas).toHaveBeenCalledWith(FOLHA_ID, {
        celulas: [
          { folhaPessoaId: PESSOA_1, rubricaId: "r5", de: 0, para: 10000 },
        ],
      }),
    );
    expect(await screen.findByText("Salvo: Horas extras")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() =>
      expect(cliente.gravarCelulas).toHaveBeenLastCalledWith(FOLHA_ID, {
        celulas: [
          { folhaPessoaId: PESSOA_1, rubricaId: "r5", de: 10000, para: 0 },
        ],
      }),
    );
  });

  it("Esc desfaz a digitação; conflito avisa e recarrega", async () => {
    cliente.gravarCelulas.mockResolvedValue({
      ok: false,
      conflitos: [{}],
      gravadas: 0,
      versao: null,
      linhas: [],
    });
    await abrir();
    const campo = screen.getByRole("textbox", {
      name: "Valor de Horas extras",
    });
    fireEvent.focus(campo);
    fireEvent.change(campo, { target: { value: "50" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(cliente.gravarCelulas).not.toHaveBeenCalled();
    fireEvent.focus(campo);
    fireEvent.change(campo, { target: { value: "50" } });
    fireEvent.blur(campo);
    expect(
      await screen.findByText(/O valor mudou em outra aba/),
    ).toBeInTheDocument();
  });

  it("compara com o mês anterior, mostra cadastro e últimos meses", async () => {
    await abrir();
    expect(
      screen.getByText("↑ R$ 100,00 a mais que em outubro de 2026."),
    ).toBeInTheDocument();
    const ganhos = screen.getByRole("table", { name: "Ganhos" });
    expect(
      within(ganhos).getByRole("columnheader", { name: "out/2026" }),
    ).toBeInTheDocument();
    expect(within(ganhos).getByText("Vem do cadastro")).toBeInTheDocument();
    expect(within(ganhos).getByText("+ R$ 100,00")).toBeInTheDocument();
    expect(screen.getByText("Salário no cadastro")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "outubro de 2026" }));
    expect(window.location.hash).toBe("#/folha/f-ant");
  });

  it("navega com busca e só com alerta", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "1 de 2" }));
    const painel = screen.getByRole("dialog", { name: "Pessoas desta folha" });
    fireEvent.change(
      within(painel).getByRole("searchbox", {
        name: "Buscar pessoa nesta folha",
      }),
      { target: { value: "dois" } },
    );
    expect(within(painel).getByText("1 pessoa")).toBeInTheDocument();
    fireEvent.click(
      within(painel).getByRole("button", { name: "Só com alerta" }),
    );
    expect(within(painel).getByText("Ninguém encontrado")).toBeInTheDocument();
    fireEvent.click(
      within(painel).getByRole("button", { name: "Mostrar todas" }),
    );
    fireEvent.click(
      within(painel).getByRole("button", { name: /Pessoa Sintética Dois/ }),
    );
    expect(window.location.hash).toBe(
      `#/folha/${FOLHA_ID}/pessoas/${PESSOA_2}`,
    );
  });

  it("líquido negativo e divergência têm ação", async () => {
    const p = previaSintetica();
    cliente.pessoa.mockResolvedValue({
      ...p,
      pessoa: {
        ...p.pessoa,
        totais: { ...p.pessoa.totais, descontos: 250000, liquido: -50000 },
        calculo: {
          inss: {
            rubricaId: "r2",
            calculado: 15569,
            lancado: 250000,
            origem: "contabilidade",
            estado: "divergente",
            memoria: ["INSS: R$ 155,69."],
          },
          irrf: null,
          semTabela: [],
        },
      },
      celulas: {
        ...p.celulas,
        r2: { ...p.celulas.r2!, centavos: 250000, quantos: 1 },
      },
    });
    cliente.calcular.mockResolvedValue({
      versao: 4,
      calculados: 1,
      mantidos: 0,
      divergentes: 0,
      semTabela: false,
    });
    await abrir();
    expect(screen.getByText("O líquido ficou negativo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Corrigir INSS" }));
    expect(
      screen.getByRole("textbox", { name: "Valor de INSS" }),
    ).toHaveFocus();
    expect(
      screen.getByText("Ninguém pode receber um valor negativo."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usar R$ 155,69" }));
    await waitFor(() =>
      expect(cliente.calcular).toHaveBeenCalledWith(FOLHA_ID, {
        versao: 3,
        folhaPessoaIds: [PESSOA_1],
        usar: [{ folhaPessoaId: PESSOA_1, rubricaId: "r2" }],
      }),
    );
  });

  it("admissão no mês: pagar o mês cheio abre o ajuste com o valor", async () => {
    const p = previaSintetica();
    cliente.pessoa.mockResolvedValue({
      ...p,
      proporcional: { dia: 16, dias: 15, cheio: 400000, sugerido: 200000 },
    });
    await abrir();
    expect(
      screen.getByText("Entrou em 16/11: salário de 15 dias"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pagar o mês cheio" }));
    const janela = await screen.findByRole("dialog", {
      name: "Ajustar Salário base",
    });
    expect(within(janela).getByRole("textbox", { name: /Valor/ })).toHaveValue(
      "4000,00",
    );
  });

  it("observação salva ao sair; PDF e Excel pelo menu", async () => {
    cliente.observacao.mockResolvedValue({ observacao: "Nota sintética" });
    cliente.pdfDaPessoa.mockResolvedValue({
      blob: new Blob(["%PDF"]),
      nome: "previa-2026-11-M1.pdf",
    });
    vi.mocked(registrarExportacao).mockResolvedValue(undefined);
    await abrir();
    const nota = screen.getByRole("textbox", {
      name: "Observação para a contabilidade",
    });
    fireEvent.change(nota, { target: { value: "Nota sintética" } });
    fireEvent.blur(nota);
    await waitFor(() =>
      expect(cliente.observacao).toHaveBeenCalledWith(
        FOLHA_ID,
        PESSOA_1,
        "Nota sintética",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Baixar prévia em PDF/ }),
    );
    await waitFor(() =>
      expect(baixarArquivo).toHaveBeenCalledWith(
        expect.any(Blob),
        "previa-2026-11-M1.pdf",
        "application/pdf",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Baixar prévia em Excel/ }),
    );
    await waitFor(() =>
      expect(vi.mocked(baixarArquivo).mock.calls.at(-1)![1]).toBe(
        "previa-2026-11-M1.xlsx",
      ),
    );
  });
});

describe("sugestões da escala (P-41)", () => {
  const escala = (sugestoes: object[]) => ({
    escala: {
      publicadaEm: "2026-11-01T12:00:00.000Z",
      diasPublicados: 30,
      cobreOMes: true,
      sugestoes: [
        {
          id: "dias",
          rotulo: "Dias trabalhados",
          quantidade: "20",
          detalhe: "Pela escala publicada, sem férias e ausências",
          centavos: null,
          coluna: null,
        },
        ...sugestoes,
      ],
    },
  });
  const noturno = (extra: object = {}) => ({
    id: "noturno",
    rotulo: "Adicional noturno",
    quantidade: "7h",
    detalhe: "Entre 22h e 5h",
    centavos: 1600,
    coluna: { rubricaId: "r5", nome: "Horas extras" },
    ...extra,
  });
  const abrir = () => montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);

  it("usar grava na coluna, dizendo de onde veio; sem coluna, copia o número", async () => {
    const copiar = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: copiar },
    });
    cliente.escalaDaPessoa.mockResolvedValue(
      escala([
        noturno(),
        noturno({
          id: "sobreaviso",
          rotulo: "Sobreaviso",
          centavos: 1000,
          coluna: null,
        }),
      ]),
    );
    cliente.gravarCelulas.mockResolvedValue({ ok: true, conflitos: [] });
    abrir();
    const cartao = await screen.findByRole("region", {
      name: "Da escala de novembro de 2026",
    });
    expect(within(cartao).getAllByRole("listitem")).toHaveLength(3);
    expect(
      within(cartao).getByText(/Publicada em 01\/11\/2026 · são sugestões/),
    ).toBeInTheDocument();
    fireEvent.click(within(cartao).getByRole("button", { name: /^Copiar/ }));
    await waitFor(() => expect(copiar).toHaveBeenCalledWith("10,00"));
    fireEvent.click(within(cartao).getByRole("button", { name: /^Usar/ }));
    await waitFor(() =>
      expect(cliente.gravarCelulas).toHaveBeenCalledWith(FOLHA_ID, {
        celulas: [
          {
            folhaPessoaId: PESSOA_1,
            rubricaId: "r5",
            de: 0,
            para: 1600,
            sugestao: "noturno",
          },
        ],
      }),
    );
  });

  it("já lançada ou com outro valor não oferece usar; só leitura, nenhuma ação", async () => {
    const p = previaSintetica();
    const comValor = (centavos: number, editar = true) => ({
      ...p,
      permissoes: { editar },
      celulas: { ...p.celulas, r5: { ...p.celulas.r5!, centavos } },
    });
    cliente.escalaDaPessoa.mockResolvedValue(escala([noturno()]));
    cliente.pessoa.mockResolvedValue(comValor(1600));
    const { unmount } = abrir();
    expect(await screen.findByText("Lançado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Usar R/ })).toBeNull();
    unmount();
    cliente.pessoa.mockResolvedValue(comValor(5000));
    const outra = abrir();
    expect(await screen.findByText("Já tem outro valor")).toBeInTheDocument();
    outra.unmount();
    cliente.pessoa.mockResolvedValue(comValor(0, false));
    abrir();
    expect(await screen.findByText("Adicional noturno")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^(Usar|Copiar) / }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Abrir a escala de trabalho" }),
    ).toBeNull();
  });

  it("sem escala publicada, sem cartão; erro oferece tentar de novo", async () => {
    const { unmount } = abrir();
    await screen.findByRole("heading", { name: "Dados do cadastro" });
    expect(screen.queryByText(/Da escala de/)).toBeNull();
    unmount();
    cliente.escalaDaPessoa.mockRejectedValueOnce(new Error("x"));
    abrir();
    const antes = await screen.findByText(
      "Não foi possível ler a escala publicada.",
    );
    cliente.escalaDaPessoa.mockResolvedValue(escala([]));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Dias trabalhados")).toBeInTheDocument();
    expect(antes).not.toBeInTheDocument();
  });
});

describe("tela da pessoa — pente fino", () => {
  const abrir = async () => {
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    await screen.findByRole("heading", { level: 1 });
  };
  const digitar = (nome: string, valor: string) => {
    const campo = screen.getByRole("textbox", { name: `Valor de ${nome}` });
    fireEvent.focus(campo);
    fireEvent.change(campo, { target: { value: valor } });
    fireEvent.blur(campo);
  };
  const gravou = {
    ok: true,
    conflitos: [],
    gravadas: 1,
    versao: 4,
    linhas: [],
  };

  it("sem conexão: o valor fica na tela e dá para tentar de novo", async () => {
    cliente.gravarCelulas
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue(gravou);
    await abrir();
    digitar("Horas extras", "100,00");
    expect(
      await screen.findByText(/1 valor não foi salvo: sem conexão/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Valor de Horas extras" }),
    ).toHaveValue("100,00");
    expect(screen.getByText("R$ 2.100,00")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(cliente.gravarCelulas).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Salvo: Horas extras")).toBeInTheDocument();
  });

  it("acima do limite não grava e explica", async () => {
    await abrir();
    digitar("Horas extras", "1.000.000,00");
    expect(
      screen.getByText("O limite por célula é 999.999,99. Nada mudou."),
    ).toBeInTheDocument();
    expect(cliente.gravarCelulas).not.toHaveBeenCalled();
  });

  it("tirar a pessoa da folha segue para a próxima, sem a guarda segurar", async () => {
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: /^Mais ações/ }));
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /^Tirar desta competência/ }),
    );
    const janela = await screen.findByRole("dialog", { name: /^Tirar / });
    fireEvent.change(within(janela).getByRole("textbox"), {
      target: { value: "Motivo sintético do teste" },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Tirar da folha" }),
    );
    await waitFor(() =>
      expect(window.location.hash).toBe(
        `#/folha/${FOLHA_ID}/pessoas/${PESSOA_2}`,
      ),
    );
    expect(
      screen.queryByText("Aguarde o salvamento terminar"),
    ).not.toBeInTheDocument();
  });

  it("pessoa que saiu da folha: avisa e volta para a folha", async () => {
    cliente.pessoa.mockRejectedValue(new ErroDaFolha(404, {}));
    montar(`#/folha/${FOLHA_ID}/pessoas/${PESSOA_1}`);
    expect(
      await screen.findByText("Esta pessoa não está mais nesta folha"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(window.location.hash).toBe(`#/folha/${FOLHA_ID}`),
    );
  });

  it("sem salário na folha: lança com justificativa, só nesta competência", async () => {
    const p = previaSintetica();
    cliente.pessoa.mockResolvedValue({
      ...p,
      lancamentos: p.lancamentos.filter((l) => l.codigo !== "SALARIO_BASE"),
    });
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Lançar o salário" }));
    const janela = await screen.findByRole("dialog", {
      name: "Lançar o salário",
    });
    fireEvent.change(within(janela).getByRole("textbox", { name: /Valor/ }), {
      target: { value: "1.500,00" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Lançar" }));
    expect(
      within(janela).getByText("Explique o motivo do ajuste."),
    ).toBeInTheDocument();
    fireEvent.change(
      within(janela).getByRole("textbox", { name: /Justificativa/ }),
      { target: { value: "Salário informado pelo RH" } },
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Lançar" }));
    await waitFor(() =>
      expect(cliente.lancar).toHaveBeenCalledWith(
        FOLHA_ID,
        PESSOA_1,
        3,
        expect.objectContaining({
          valor: "1500.00",
          justificativa: "Salário informado pelo RH",
        }),
      ),
    );
  });
});
