/**
 * T209 (Bloco C) — página de importação de colaboradores por planilha CSV:
 * modelo e arquivo, conferência, confirmação, envio sequencial (uma admissão
 * por linha, com chave de idempotência própria), resultado e "tentar de novo
 * só as que não entraram", com a guarda de saída da T200.
 */
import {
  act,
  fireEvent,
  render as renderSemGuarda,
  screen,
  waitFor,
  within,
  type RenderOptions,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { assentar, it } from "../../../test/itAssentado";
import { ComGuardaDeSaida } from "../../../test/ComGuardaDeSaida";
import {
  ApiError,
  enviarAdmissao,
  type AdmissaoEnviada,
  type AdmissaoRegistradaApi,
} from "../../../api/colaboradoresClient";
import {
  ApiError as OrgApiError,
  criarDepartamento,
  listarAreas,
  listarCentrosCusto,
  listarDepartamentos,
  listarEmpresasMulti,
  listarUnidades,
} from "../../../api/organizacaoClient";
import { criarCargo, listarCargos } from "../../../api/cargoClient";
import {
  consultarOrganograma,
  localizarGestorPorCpf,
} from "../../../api/organogramaClient";
import {
  IMPORTAR_COLABORADORES_TITULO_ID,
  ImportarColaboradoresScreen,
} from "./ImportarColaboradoresScreen";
import {
  COLUNAS_DO_MODELO,
  ROTULOS_DO_CABECALHO,
  type Coluna,
} from "./planilhaColaboradores";
import { ABA_COLABORADORES, montarXlsx } from "./planilhaXlsx";

vi.mock("../../../api/colaboradoresClient", async (original) => ({
  ...(await original<typeof import("../../../api/colaboradoresClient")>()),
  enviarAdmissao: vi.fn(),
}));
vi.mock("../../../api/organizacaoClient", async (original) => ({
  ...(await original<typeof import("../../../api/organizacaoClient")>()),
  listarEmpresasMulti: vi.fn(),
  listarDepartamentos: vi.fn(),
  criarDepartamento: vi.fn(),
  listarUnidades: vi.fn(),
  listarAreas: vi.fn(),
  listarCentrosCusto: vi.fn(),
}));
vi.mock("../../../api/organogramaClient", async (original) => ({
  ...(await original<typeof import("../../../api/organogramaClient")>()),
  consultarOrganograma: vi.fn(),
  localizarGestorPorCpf: vi.fn(),
}));
vi.mock("../../../api/cargoClient", async (original) => ({
  ...(await original<typeof import("../../../api/cargoClient")>()),
  listarCargos: vi.fn(),
  criarCargo: vi.fn(),
}));

const CABECALHO =
  "nome;tipo_vinculo;data_admissao;data_nascimento;departamento_codigo;cargo_codigo;salario;matricula;unidade_codigo";
const ANA = "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;1.621,00;;";
const BIA =
  "Bia Lima;aprendiz;01/12/2026;20/03/2008;ADM;ANALISTA;1.621,00;M-2;";
const RUIM =
  "Zuleica Teste;estatutario;01/12/2026;15/05/1990;ADM;ANALISTA;1.621,00;;";

function paginado<T>(itens: T[], total = itens.length) {
  return { itens, pagina: 1, tamanhoPagina: 100, total };
}

function dep(id: string, codigo: string) {
  return {
    id,
    codigo,
    nome: codigo,
    empresaId: "emp-1",
    status: "ativo",
    criadoEm: "",
    atualizadoEm: "",
  };
}

function admitida(nome: string): AdmissaoEnviada {
  return {
    admissao: { id: `col-${nome}`, nome } as unknown as AdmissaoRegistradaApi,
    reenvio: false,
  };
}

function render(ui: ReactElement, opcoes?: RenderOptions) {
  return renderSemGuarda(ui, { wrapper: ComGuardaDeSaida, ...opcoes });
}

const onSair = vi.fn();

function montar() {
  return render(<ImportarColaboradoresScreen onSair={onSair} />);
}

async function escolherArquivo(texto: string, nome = "pessoas.csv") {
  const campo = await screen.findByLabelText(ROTULO_DO_ARQUIVO);
  const arquivo = new File([texto], nome, { type: "text/csv" });
  await act(async () => {
    fireEvent.change(campo, { target: { files: [arquivo] } });
  });
}

/** T212 — o rótulo do campo de arquivo (aceita .xlsx e .csv). */
const ROTULO_DO_ARQUIVO = "Arquivo da planilha (.xlsx ou .csv)";

/** A mesma planilha, como `.xlsx` (aba Colaboradores). */
function planilhaXlsx(...linhas: string[]): Uint8Array {
  return montarXlsx([
    {
      nome: ABA_COLABORADORES,
      linhas: [CABECALHO, ...linhas].map((linha) => linha.split(";")),
    },
  ]);
}

async function escolherXlsx(bytes: Uint8Array, nome = "pessoas.xlsx") {
  const campo = await screen.findByLabelText(ROTULO_DO_ARQUIVO);
  const arquivo = new File([bytes as unknown as BlobPart], nome, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  await act(async () => {
    fireEvent.change(campo, { target: { files: [arquivo] } });
  });
}

function planilha(...linhas: string[]) {
  return [CABECALHO, ...linhas].join("\r\n");
}

async function ateConferencia(...linhas: string[]) {
  montar();
  await escolherArquivo(planilha(...linhas));
  return screen.findByRole("heading", { level: 2, name: "Conferência" });
}

async function confirmarImportacao(n: number) {
  fireEvent.click(
    screen.getByRole("button", {
      name: `Importar ${n} ${n === 1 ? "colaborador" : "colaboradores"}`,
    }),
  );
  const janela = await screen.findByRole("dialog", {
    name: `Importar ${n} ${n === 1 ? "colaborador" : "colaboradores"}?`,
  });
  fireEvent.click(
    within(janela).getByRole("button", { name: "Confirmar importação" }),
  );
  await assentar();
}

beforeEach(() => {
  onSair.mockReset();
  vi.mocked(enviarAdmissao).mockReset();
  vi.mocked(listarEmpresasMulti).mockReset();
  vi.mocked(listarDepartamentos).mockReset();
  vi.mocked(listarCargos).mockReset();
  vi.mocked(listarUnidades).mockReset();
  vi.mocked(listarEmpresasMulti).mockResolvedValue(
    paginado([
      { id: "emp-1", codigo: "ALFA", nome: "Empresa Alfa", status: "ativo" },
    ]),
  );
  vi.mocked(listarDepartamentos).mockResolvedValue(
    paginado([dep("dep-adm", "ADM")]),
  );
  vi.mocked(listarCargos).mockResolvedValue(
    paginado([dep("car-analista", "ANALISTA")]),
  );
  vi.mocked(listarUnidades).mockResolvedValue(
    paginado([] as ReturnType<typeof dep>[]) as never,
  );
  // T220 — a conferência também lê Área e Centro de custo.
  vi.mocked(listarAreas).mockReset();
  vi.mocked(listarCentrosCusto).mockReset();
  vi.mocked(listarAreas).mockResolvedValue(paginado([]) as never);
  vi.mocked(listarCentrosCusto).mockResolvedValue(paginado([]) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("passo 1 — modelo e arquivo", () => {
  it("título, passos, colunas aceitas (em blocos) e a data de nascimento obrigatória", async () => {
    montar();
    const titulo = screen.getByRole("heading", {
      level: 1,
      name: "Importar planilha de colaboradores",
    });
    expect(titulo).toHaveAttribute("id", IMPORTAR_COLABORADORES_TITULO_ID);
    const passos = screen.getByRole("list", { name: "Passos da importação" });
    expect(
      within(passos)
        .getAllByRole("listitem")
        .map((p) => p.textContent),
    ).toEqual(["1Modelo e arquivo", "2Conferência", "3Resultado"]);
    expect(within(passos).getAllByRole("listitem")[0]).toHaveAttribute(
      "aria-current",
      "step",
    );
    const colunas = screen.getByRole("table", { name: "Colunas da planilha" });
    expect(
      within(colunas).getByRole("row", { name: /^Data de nascimento/ }),
    ).toHaveTextContent("PessoaObrigatória");
    expect(
      within(colunas).getByRole("row", { name: /^CPF/ }),
    ).toHaveTextContent("Obrigatória");
    expect(
      within(colunas).getByRole("row", { name: /^Unidade/ }),
    ).toHaveTextContent("LotaçãoOpcional");
    // Nenhuma coluna de empresa: a importação usa a empresa selecionada.
    expect(colunas).not.toHaveTextContent(/CNPJ|Empresa/);
    expect(await screen.findByText(/Empresa Alfa/)).toBeInTheDocument();
  });

  it("T212 — 'Baixar modelo (.xlsx)' é o principal; o CSV segue como alternativa, ambos no navegador", () => {
    const blobs: Blob[] = [];
    const criar = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:modelo";
    });
    Object.assign(URL, { createObjectURL: criar, revokeObjectURL: vi.fn() });
    const nomes: string[] = [];
    const clicar = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        nomes.push(this.download);
      });
    montar();
    fireEvent.click(
      screen.getByRole("button", { name: "Baixar modelo (.xlsx)" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Baixar modelo em CSV" }),
    );
    expect(criar).toHaveBeenCalledTimes(2);
    expect(clicar).toHaveBeenCalledTimes(2);
    expect(nomes).toEqual([
      "modelo-importacao-colaboradores.xlsx",
      "modelo-importacao-colaboradores.csv",
    ]);
    expect(blobs[0]!.type).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(enviarAdmissao).not.toHaveBeenCalled();
  });

  it("arquivo acima de 1 MB é recusado sem ser lido nem consultar catálogos", async () => {
    montar();
    const campo = await screen.findByLabelText(ROTULO_DO_ARQUIVO);
    const grande = new File(["x"], "grande.csv", { type: "text/csv" });
    Object.defineProperty(grande, "size", { value: 1024 * 1024 + 1 });
    await act(async () => {
      fireEvent.change(campo, { target: { files: [grande] } });
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/1 MB/);
    expect(listarDepartamentos).not.toHaveBeenCalled();
  });

  it("coluna fora do modelo (ex.: CNPJ da empresa) recusa o arquivo inteiro", async () => {
    montar();
    await escolherArquivo(
      [`${CABECALHO};cnpj_empresa`, `${ANA};123`].join("\n"),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A planilha tem colunas que não fazem parte do modelo: cnpj_empresa.",
    );
    expect(
      screen.queryByRole("heading", { level: 2, name: "Conferência" }),
    ).toBeNull();
  });
});

describe("passo 2 — conferência", () => {
  it("resume prontas e com erro; o erro diz linha, campo e motivo, sem o valor", async () => {
    await ateConferencia(ANA, RUIM, BIA);
    expect(
      screen.getByText("3 linhas lidas: 2 prontas para importar, 1 com erro."),
    ).toBeInTheDocument();
    const erros = screen.getByRole("table", { name: "Linhas com erro" });
    expect(within(erros).getByRole("row", { name: /^3/ })).toHaveTextContent(
      "Tipo de vínculo",
    );
    expect(erros).not.toHaveTextContent("estatutario");
    const prontas = screen.getByRole("table", {
      name: "Prontas para importar",
    });
    expect(prontas).toHaveTextContent("Ana Souza");
    expect(prontas).toHaveTextContent("Aprendiz");
    expect(prontas).not.toHaveTextContent("Zuleica");
  });

  it("lê todas as páginas dos catálogos ativos (sem teto de 100)", async () => {
    vi.mocked(listarDepartamentos).mockImplementation(async (query = {}) =>
      query.pagina === 2
        ? { ...paginado([dep("dep-oper", "OPER")], 101), pagina: 2 }
        : paginado(
            Array.from({ length: 100 }, (_, i) => dep(`d${i}`, `D${i}`)),
            101,
          ),
    );
    await ateConferencia(
      "Ana Souza;clt;01/12/2026;15/05/1990;OPER;ANALISTA;1.621,00;;",
    );
    expect(listarDepartamentos).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "ativo",
        pagina: 2,
        tamanhoPagina: 100,
      }),
    );
    expect(
      screen.getByText(
        "1 linha lida: 1 pronta para importar, nenhuma com erro.",
      ),
    ).toBeInTheDocument();
  });

  it("sem nenhuma linha pronta, não há o que importar", async () => {
    await ateConferencia(RUIM);
    expect(screen.queryByRole("button", { name: /^Importar \d/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Baixar relatório de erros" }),
    ).toBeInTheDocument();
  });

  it("'Escolher outro arquivo' volta ao passo 1, sem nada guardado", async () => {
    await ateConferencia(ANA);
    fireEvent.click(
      screen.getByRole("button", { name: "Escolher outro arquivo" }),
    );
    expect(
      screen.queryByRole("heading", { level: 2, name: "Conferência" }),
    ).toBeNull();
    expect(screen.queryByText("Ana Souza")).toBeNull();
    expect(screen.getByLabelText(ROTULO_DO_ARQUIVO)).toBeInTheDocument();
  });

  it("a confirmação diz quantas e em qual empresa; 'Voltar' não envia nada", async () => {
    await ateConferencia(ANA, BIA);
    fireEvent.click(
      screen.getByRole("button", { name: "Importar 2 colaboradores" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Importar 2 colaboradores?",
    });
    expect(janela).toHaveTextContent("Empresa Alfa");
    fireEvent.click(within(janela).getByRole("button", { name: "Voltar" }));
    expect(enviarAdmissao).not.toHaveBeenCalled();
  });
});

describe("passo 3 — envio e resultado", () => {
  it("uma admissão por linha, em sequência, cada uma com a sua chave; resultado com as admitidas", async () => {
    const ordem: string[] = [];
    vi.mocked(enviarAdmissao).mockImplementation(async (dto) => {
      ordem.push(dto.nome);
      return admitida(dto.nome);
    });
    await ateConferencia(ANA, BIA);
    await confirmarImportacao(2);
    expect(
      await screen.findByRole("heading", { level: 2, name: "Resultado" }),
    ).toBeInTheDocument();
    expect(ordem).toEqual(["Ana Souza", "Bia Lima"]);
    type Chamada = [
      Parameters<typeof enviarAdmissao>[0],
      { chaveIdempotencia: string },
    ];
    const chamadas = vi.mocked(enviarAdmissao).mock.calls as Chamada[];
    expect(chamadas).toHaveLength(2);
    const [corpoAna, opcoesAna] = chamadas[0]!;
    const [corpoBia, opcoesBia] = chamadas[1]!;
    expect(corpoAna).toMatchObject({
      empresaId: "emp-1",
      motivoCodigo: "admissao_inicial",
      departamentoId: "dep-adm",
      cargoId: "car-analista",
      perfilPessoal: expect.objectContaining({ dataNascimento: "1990-05-15" }),
    });
    expect(corpoBia).toMatchObject({ tipo: "aprendiz", matricula: "M-2" });
    expect(opcoesAna.chaveIdempotencia).toMatch(/^[0-9a-f-]{36}$/);
    expect(opcoesBia.chaveIdempotencia).not.toBe(opcoesAna.chaveIdempotencia);
    expect(
      screen.getByText("2 admitidas, nenhuma pendente."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver colaboradores" }));
    expect(onSair).toHaveBeenCalledTimes(1);
  });

  it("recusa do servidor fica na linha; 'tentar de novo' reenvia só ela, com a MESMA chave", async () => {
    vi.mocked(enviarAdmissao)
      .mockResolvedValueOnce(admitida("Ana Souza"))
      .mockRejectedValueOnce(
        new ApiError(409, "Matrícula já usada nesta empresa.", {}),
      );
    await ateConferencia(ANA, BIA);
    await confirmarImportacao(2);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    expect(
      screen.getByText("1 admitida, 1 pendente: 1 recusada."),
    ).toBeInTheDocument();
    const pendentes = screen.getByRole("table", { name: "Não entraram" });
    expect(pendentes).toHaveTextContent("Bia Lima");
    expect(pendentes).toHaveTextContent("Recusada");
    expect(pendentes).toHaveTextContent("Matrícula já usada nesta empresa.");
    const chaveDaBia =
      vi.mocked(enviarAdmissao).mock.calls[1]![1]!.chaveIdempotencia;

    vi.mocked(enviarAdmissao).mockResolvedValueOnce(admitida("Bia Lima"));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Tentar de novo as que não entraram (1)",
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByText("2 admitidas, nenhuma pendente."),
      ).toBeInTheDocument(),
    );
    expect(enviarAdmissao).toHaveBeenCalledTimes(3);
    expect(vi.mocked(enviarAdmissao).mock.calls[2]![0].nome).toBe("Bia Lima");
    expect(vi.mocked(enviarAdmissao).mock.calls[2]![1]!.chaveIdempotencia).toBe(
      chaveDaBia,
    );
  });

  it("falha de rede vira 'não confirmada' (reenvio seguro) e a importação segue", async () => {
    vi.mocked(enviarAdmissao)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(admitida("Bia Lima"));
    await ateConferencia(ANA, BIA);
    await confirmarImportacao(2);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    expect(
      screen.getByText("1 admitida, 1 pendente: 1 não confirmada."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("table", { name: "Não entraram" }),
    ).toHaveTextContent("Não confirmada");
  });

  it("sessão expirada (401) para a importação: a linha e as seguintes ficam 'não enviada'", async () => {
    vi.mocked(enviarAdmissao).mockRejectedValueOnce(
      new ApiError(401, "Sessão expirada", {}),
    );
    await ateConferencia(ANA, BIA);
    await confirmarImportacao(2);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    expect(enviarAdmissao).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText("Nenhuma admitida, 2 pendentes: 2 não enviadas."),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Sua sessão expirou. Entre de novo e tente as que faltaram.",
    );
  });

  it("o progresso é anunciado e, ao fim, o foco vai ao resultado", async () => {
    let soltar: (v: AdmissaoEnviada) => void = () => undefined;
    vi.mocked(enviarAdmissao)
      .mockImplementationOnce(
        () => new Promise((resolver) => (soltar = resolver)),
      )
      .mockResolvedValueOnce(admitida("Bia Lima"));
    await ateConferencia(ANA, BIA);
    await confirmarImportacao(2);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Importando 1 de 2…",
    );
    await act(async () => soltar(admitida("Ana Souza")));
    const resultado = await screen.findByRole("heading", {
      level: 2,
      name: "Resultado",
    });
    await waitFor(() => expect(resultado).toHaveFocus());
  });
});

describe("guarda de saída", () => {
  it("sem arquivo, 'Voltar para Colaboradores' sai direto", async () => {
    montar();
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar para Colaboradores" }),
    );
    expect(onSair).toHaveBeenCalledTimes(1);
    await assentar();
  });

  it("com planilha conferida e não importada, sair pergunta", async () => {
    await ateConferencia(ANA);
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar para Colaboradores" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Sair sem salvar?" }),
    ).toBeInTheDocument();
    expect(onSair).not.toHaveBeenCalled();
  });

  it("durante o envio, a saída fica bloqueada até terminar", async () => {
    vi.mocked(enviarAdmissao).mockImplementation(
      () => new Promise(() => undefined),
    );
    await ateConferencia(ANA);
    await confirmarImportacao(1);
    await screen.findByText("Importando 1 de 1…");
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar para Colaboradores" }),
    );
    expect(
      await screen.findByRole("heading", {
        name: "Aguarde o salvamento terminar",
      }),
    ).toBeInTheDocument();
    expect(onSair).not.toHaveBeenCalled();
  });
});

describe("reimportar não duplica (chave determinística por pessoa e empresa)", () => {
  /**
   * Servidor falso com a regra real (`IdempotenciaAdmissao`): a chave vale
   * por empresa, sem prazo; mesma chave e mesmo conteúdo devolvem a admissão
   * já gravada (reenvio); mesma chave com outro conteúdo, 422 divergente.
   */
  function servidorFalso() {
    const gravadas = new Map<string, string>();
    const criadas: string[] = [];
    vi.mocked(enviarAdmissao).mockImplementation(async (dto, opcoes) => {
      const lugar = `${dto.empresaId}|${opcoes?.chaveIdempotencia}`;
      const conteudo = JSON.stringify(dto);
      const anterior = gravadas.get(lugar);
      if (anterior !== undefined) {
        if (anterior !== conteudo) {
          throw new ApiError(422, "Conteúdo divergente.", {
            codigo: "idempotencia_conteudo_divergente",
          });
        }
        return { ...admitida(dto.nome), reenvio: true };
      }
      gravadas.set(lugar, conteudo);
      criadas.push(`${dto.empresaId}:${dto.nome}`);
      return admitida(dto.nome);
    });
    return criadas;
  }

  async function importarArquivo(...linhas: string[]) {
    await escolherArquivo(planilha(...linhas));
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    const n = linhas.length;
    await confirmarImportacao(n);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
  }

  it("primeira importação: cada pessoa criada uma vez", async () => {
    const criadas = servidorFalso();
    montar();
    await importarArquivo(ANA, BIA);
    expect(criadas).toEqual(["emp-1:Ana Souza", "emp-1:Bia Lima"]);
    expect(
      screen.getByText("2 admitidas, nenhuma pendente."),
    ).toBeInTheDocument();
  });

  it("reimportação do mesmo arquivo concluído: nada novo, e a tela diz que já estavam importadas", async () => {
    const criadas = servidorFalso();
    montar();
    await importarArquivo(ANA, BIA);
    fireEvent.click(
      screen.getByRole("button", { name: "Importar outra planilha" }),
    );
    await importarArquivo(ANA, BIA);
    expect(criadas).toHaveLength(2);
    expect(
      screen.getByText(
        "Nenhuma admitida, 2 já importadas antes, nenhuma pendente.",
      ),
    ).toBeInTheDocument();
  });

  it("tentativa parcial: só a pendente é reenviada, com a mesma chave; reimportar depois não duplica", async () => {
    const criadas = servidorFalso();
    const real = vi.mocked(enviarAdmissao).getMockImplementation()!;
    vi.mocked(enviarAdmissao)
      .mockImplementationOnce(real)
      .mockImplementationOnce(async () => {
        throw new TypeError("Failed to fetch");
      });
    montar();
    await importarArquivo(ANA, BIA);
    expect(criadas).toEqual(["emp-1:Ana Souza"]);
    const chaveDaBia =
      vi.mocked(enviarAdmissao).mock.calls[1]![1]!.chaveIdempotencia;
    fireEvent.click(
      screen.getByRole("button", {
        name: "Tentar de novo as que não entraram (1)",
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByText("2 admitidas, nenhuma pendente."),
      ).toBeInTheDocument(),
    );
    expect(vi.mocked(enviarAdmissao).mock.calls[2]![1]!.chaveIdempotencia).toBe(
      chaveDaBia,
    );
    expect(criadas).toEqual(["emp-1:Ana Souza", "emp-1:Bia Lima"]);

    fireEvent.click(
      screen.getByRole("button", { name: "Importar outra planilha" }),
    );
    await importarArquivo(ANA, BIA);
    expect(criadas).toHaveLength(2);
  });

  it("a mesma pessoa com outros dados é recusada (não vira outra admissão)", async () => {
    const criadas = servidorFalso();
    montar();
    await importarArquivo(ANA);
    fireEvent.click(
      screen.getByRole("button", { name: "Importar outra planilha" }),
    );
    await importarArquivo(
      "Ana Souza;pj;05/12/2026;15/05/1990;ADM;ANALISTA;1.621,00;;",
    );
    expect(criadas).toEqual(["emp-1:Ana Souza"]);
    expect(
      screen.getByRole("table", { name: "Não entraram" }),
    ).toHaveTextContent(
      "Esta pessoa já foi importada antes com outros dados. Confira e corrija pela ficha.",
    );
  });

  it("troca de empresa: o mesmo arquivo em outra empresa usa outras chaves e admite lá", async () => {
    const criadas = servidorFalso();
    const { unmount } = montar();
    await importarArquivo(ANA);
    const chaveNaAlfa =
      vi.mocked(enviarAdmissao).mock.calls[0]![1]!.chaveIdempotencia;
    unmount();

    vi.mocked(listarEmpresasMulti).mockResolvedValue(
      paginado([
        { id: "emp-2", codigo: "BETA", nome: "Empresa Beta", status: "ativo" },
      ]),
    );
    montar();
    await screen.findByText(/Empresa Beta/);
    await importarArquivo(ANA);
    expect(
      vi.mocked(enviarAdmissao).mock.calls[1]![1]!.chaveIdempotencia,
    ).not.toBe(chaveNaAlfa);
    expect(criadas).toEqual(["emp-1:Ana Souza", "emp-2:Ana Souza"]);
  });
});

describe("T212 — planilha .xlsx", () => {
  it("o campo aceita .xlsx e .csv, e o texto diz que o modelo é .xlsx e o CSV continua aceito", async () => {
    montar();
    const campo = await screen.findByLabelText(ROTULO_DO_ARQUIVO);
    expect(campo.getAttribute("accept")).toMatch(/\.xlsx/);
    expect(campo.getAttribute("accept")).toMatch(/\.csv/);
    expect(
      screen.getByText(/O modelo é uma planilha \.xlsx/),
    ).toHaveTextContent(/\.csv em UTF-8 continua aceito/);
  });

  it("um .xlsx chega à mesma conferência do CSV", async () => {
    montar();
    await escolherXlsx(planilhaXlsx(ANA, RUIM, BIA));
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    expect(
      screen.getByText("3 linhas lidas: 2 prontas para importar, 1 com erro."),
    ).toBeInTheDocument();
    const erros = screen.getByRole("table", { name: "Linhas com erro" });
    expect(within(erros).getByRole("row", { name: /^3/ })).toHaveTextContent(
      "Tipo de vínculo",
    );
    expect(erros).not.toHaveTextContent("estatutario");
    expect(screen.getByText(/pessoas\.xlsx/)).toBeInTheDocument();
  });

  it("cabeçalho alterado no .xlsx recusa o arquivo inteiro, sem conferência", async () => {
    montar();
    const bytes = montarXlsx([
      {
        nome: ABA_COLABORADORES,
        linhas: [
          CABECALHO.replace("nome;", "nome_completo;").split(";"),
          ANA.split(";"),
        ],
      },
    ]);
    await escolherXlsx(bytes);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /cabeçalho da aba Colaboradores foi alterado/,
    );
    expect(
      screen.queryByRole("heading", { level: 2, name: "Conferência" }),
    ).toBeNull();
    expect(listarDepartamentos).not.toHaveBeenCalled();
  });

  it("arquivo protegido por senha (ou .xls) é recusado com a orientação", async () => {
    montar();
    const cfb = new Uint8Array(512);
    cfb.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await escolherXlsx(cfb, "protegido.xlsx");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /protegido por senha/,
    );
  });

  it(".xlsx e .csv com as mesmas pessoas enviam o mesmo corpo e a mesma chave (reimportar não duplica)", async () => {
    vi.mocked(enviarAdmissao).mockImplementation(async (dto) =>
      admitida(dto.nome),
    );
    montar();
    await escolherArquivo(planilha(ANA, BIA));
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    await confirmarImportacao(2);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    const doCsv = vi
      .mocked(enviarAdmissao)
      .mock.calls.map(([dto, opcoes]) => [dto, opcoes?.chaveIdempotencia]);

    vi.mocked(enviarAdmissao).mockClear();
    fireEvent.click(
      screen.getByRole("button", { name: "Importar outra planilha" }),
    );
    await escolherXlsx(planilhaXlsx(ANA, BIA));
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    await confirmarImportacao(2);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    const doXlsx = vi
      .mocked(enviarAdmissao)
      .mock.calls.map(([dto, opcoes]) => [dto, opcoes?.chaveIdempotencia]);
    expect(doXlsx).toEqual(doCsv);
  });

  it("reenvio do .xlsx já importado: o servidor devolve o que já existia, nada é criado de novo", async () => {
    vi.mocked(enviarAdmissao).mockImplementation(async (dto) => ({
      ...admitida(dto.nome),
      reenvio: true,
    }));
    montar();
    await escolherXlsx(planilhaXlsx(ANA, BIA));
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    await confirmarImportacao(2);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    expect(
      screen.getByText(
        "Nenhuma admitida, 2 já importadas antes, nenhuma pendente.",
      ),
    ).toBeInTheDocument();
  });

  it("arquivo escolhido no painel (arquivo inicial) já abre na conferência", async () => {
    const lido = vi.fn();
    const arquivo = new File(
      [planilhaXlsx(ANA) as unknown as BlobPart],
      "do-painel.xlsx",
      {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    );
    render(
      <ImportarColaboradoresScreen
        onSair={onSair}
        arquivoInicial={arquivo}
        onArquivoInicialLido={lido}
      />,
    );
    expect(
      await screen.findByRole("heading", { level: 2, name: "Conferência" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/do-painel\.xlsx/)).toBeInTheDocument();
    expect(lido).toHaveBeenCalledTimes(1);
  });
});

describe("T220 — modelo atual (em blocos)", () => {
  /** Uma pessoa com os campos novos, na ordem das colunas do modelo. */
  const COMPLETA: Partial<Record<Coluna, string>> = {
    nome: "Pessoa Sintética Tela",
    cpf: "600.000.006-55",
    data_nascimento: "15/05/1990",
    email_pessoal: "pessoa.tela@exemplo.invalid",
    celular: "(11) 91234-5678",
    tipo_vinculo: "CLT",
    data_admissao: "01/12/2026",
    departamento_codigo: "ADM",
    area_codigo: "PESSOAS",
    cargo_codigo: "ANALISTA",
    centro_custo_codigo: "CC-ADM",
    salario: "2.000,00",
    escala: "6x1",
    cep: "01001-000",
    uf: "SP",
  };

  function modeloPreenchido(
    ...pessoas: Array<Partial<Record<Coluna, string>>>
  ): Uint8Array {
    return montarXlsx([
      {
        nome: ABA_COLABORADORES,
        linhas: [
          ["Importação de colaboradores"],
          ["Campos com * são obrigatórios."],
          [],
          ["Pessoa"],
          [...ROTULOS_DO_CABECALHO],
          ...pessoas.map((p) => COLUNAS_DO_MODELO.map((c) => p[c] ?? "")),
        ],
      },
    ]);
  }

  beforeEach(() => {
    vi.mocked(listarAreas).mockResolvedValue(
      paginado([
        { ...dep("area-pessoas", "PESSOAS"), departamentoId: "dep-adm" },
      ]) as never,
    );
    vi.mocked(listarCentrosCusto).mockResolvedValue(
      paginado([dep("cc-adm", "CC-ADM")]) as never,
    );
  });

  it("a conferência lê Área e Centro de custo ativos da empresa e envia o corpo completo", async () => {
    vi.mocked(enviarAdmissao).mockResolvedValue(
      admitida("Pessoa Sintética Tela"),
    );
    montar();
    await escolherXlsx(modeloPreenchido(COMPLETA));
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    expect(listarAreas).toHaveBeenCalledWith(
      expect.objectContaining({ status: "ativo" }),
    );
    expect(listarCentrosCusto).toHaveBeenCalledWith(
      expect.objectContaining({ status: "ativo" }),
    );
    expect(
      screen.getByText(
        "1 linha lida: 1 pronta para importar, nenhuma com erro.",
      ),
    ).toBeInTheDocument();
    await confirmarImportacao(1);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    const [corpo] = vi.mocked(enviarAdmissao).mock.calls[0]!;
    expect(corpo).toMatchObject({
      empresaId: "emp-1",
      departamentoId: "dep-adm",
      areaId: "area-pessoas",
      cargoId: "car-analista",
      centroCustoId: "cc-adm",
      perfilPessoal: { cpf: "60000000655", dataNascimento: "1990-05-15" },
      contatos: {
        emailPessoal: "pessoa.tela@exemplo.invalid",
        celular: "+5511912345678",
      },
      endereco: { pais: "Brasil", cep: "01001000", estado: "SP" },
      contrato: { salarioBruto: "2000.00", escala: "6x1" },
    });
  });

  it("CPF já cadastrado na empresa (409) vira motivo legível na linha, sem o valor", async () => {
    vi.mocked(enviarAdmissao).mockRejectedValueOnce(
      new ApiError(409, "Conflict", {
        erros: [
          { campo: "perfilPessoal.cpf", motivo: "em_uso" },
          { campo: "contatos.emailPessoal", motivo: "em_uso" },
        ],
      }),
    );
    montar();
    await escolherXlsx(modeloPreenchido(COMPLETA));
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    await confirmarImportacao(1);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    const pendentes = screen.getByRole("table", { name: "Não entraram" });
    expect(pendentes).toHaveTextContent(
      "CPF já cadastrado nesta empresa. E-mail pessoal já usado nesta empresa.",
    );
    expect(pendentes).not.toHaveTextContent("600.000.006-55");
    expect(pendentes).not.toHaveTextContent("pessoa.tela@");
  });

  it("CPF inválido ou área de outro departamento ficam na conferência, com campo e motivo", async () => {
    montar();
    await escolherXlsx(
      modeloPreenchido(
        { ...COMPLETA, cpf: "600.000.006-56" },
        {
          ...COMPLETA,
          nome: "Pessoa Sintética Dois",
          cpf: "700.000.007-44",
          email_pessoal: "",
          area_codigo: "OUTRA",
        },
      ),
    );
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    const erros = screen.getByRole("table", { name: "Linhas com erro" });
    expect(within(erros).getByRole("row", { name: /^6/ })).toHaveTextContent(
      "CPFnão é um CPF válido",
    );
    expect(within(erros).getByRole("row", { name: /^7/ })).toHaveTextContent(
      "Áreanão há área ativa com esse código ou nome no departamento informado",
    );
    expect(erros).not.toHaveTextContent("600.000.006-56");
    expect(enviarAdmissao).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// T230 — coluna "Gestor direto"
// ---------------------------------------------------------------------------
describe("T230 — gestor direto na importação", () => {
  const COM_GESTOR = `${CABECALHO};gestor_direto`;

  it("resolve pela planilha e pela empresa, envia o gestor antes e avisa o que fica em branco", async () => {
    vi.mocked(consultarOrganograma).mockResolvedValue({
      empresaId: "emp-1",
      gestorForaDoOrganograma: 0,
      pessoas: [
        {
          id: "id-rita",
          nome: "Rita Antiga",
          cargo: null,
          departamento: null,
          foto: null,
          gestorId: null,
          posicao: null,
          ocultarSeloGestor: false,
        },
      ],
    });
    vi.mocked(localizarGestorPorCpf).mockResolvedValue(null);
    const ordem: string[] = [];
    vi.mocked(enviarAdmissao).mockImplementation(async (dto) => {
      ordem.push(dto.nome);
      return admitida(dto.nome);
    });
    montar();
    await escolherArquivo(
      [
        COM_GESTOR,
        // Bia é subordinada de Ana, que vem depois na planilha.
        "Bia Lima;clt;01/12/2026;20/03/1990;ADM;ANALISTA;1.621,00;;;Ana Souza",
        "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;1.621,00;;;rita antiga",
        "Caio Reis;clt;01/12/2026;15/05/1991;ADM;ANALISTA;1.621,00;;;Ninguém Existe",
        "Davi Melo;clt;01/12/2026;15/05/1992;ADM;ANALISTA;1.621,00;;;529.982.247-25",
      ].join("\r\n"),
    );
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    const avisos = screen.getByRole("table", {
      name: "Avisos do gestor direto",
    });
    expect(
      within(avisos).getByText(/“Ninguém Existe” não foi encontrado/),
    ).toBeInTheDocument();
    expect(within(avisos).getByText(/CPF 529.982.247-25/)).toBeInTheDocument();
    expect(localizarGestorPorCpf).toHaveBeenCalledWith("52998224725");

    await confirmarImportacao(4);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    expect(ordem).toEqual(["Ana Souza", "Bia Lima", "Caio Reis", "Davi Melo"]);
    const corpos = vi
      .mocked(enviarAdmissao)
      .mock.calls.map(([dto]) => [dto.nome, dto.contrato?.gestorDiretoId]);
    expect(corpos).toEqual([
      ["Ana Souza", "id-rita"],
      ["Bia Lima", "col-Ana Souza"],
      ["Caio Reis", undefined],
      ["Davi Melo", undefined],
    ]);
  });

  it("reimportar a linha só para incluir o gestor avisa que ele não foi aplicado", async () => {
    vi.mocked(consultarOrganograma).mockResolvedValue({
      empresaId: "emp-1",
      gestorForaDoOrganograma: 0,
      pessoas: [
        {
          id: "id-rita",
          nome: "Rita Antiga",
          cargo: null,
          departamento: null,
          foto: null,
          gestorId: null,
          posicao: null,
          ocultarSeloGestor: false,
        },
      ],
    });
    vi.mocked(enviarAdmissao).mockImplementation(async (dto) => ({
      ...admitida(dto.nome),
      reenvio: true,
    }));
    montar();
    await escolherArquivo(
      [
        COM_GESTOR,
        "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;1.621,00;;;Rita Antiga",
      ].join("\r\n"),
    );
    await screen.findByRole("heading", { level: 2, name: "Conferência" });
    await confirmarImportacao(1);
    await screen.findByRole("heading", { level: 2, name: "Resultado" });
    const avisos = screen.getByRole("table", {
      name: "Gestor direto a conferir no organograma",
    });
    expect(
      within(avisos).getByText(
        /já tinha sido importada e o gestor da planilha não foi aplicado/,
      ),
    ).toBeInTheDocument();
  });

  it("sem nenhuma linha com gestor, nada do organograma é consultado", async () => {
    vi.mocked(enviarAdmissao).mockImplementation(async (dto) =>
      admitida(dto.nome),
    );
    await ateConferencia(ANA);
    expect(consultarOrganograma).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("table", { name: "Avisos do gestor direto" }),
    ).toBeNull();
  });
});

describe("T247 (AJ-01) — departamentos e cargos que ainda não existem", () => {
  const COM_NOVOS =
    "Ana Souza;clt;01/12/2026;15/05/1990;TRIBUTARIO;ANALISTA_TRIBUTARIO_JR;1.621,00;;";
  const PELO_NOME =
    "Bia Lima;clt;01/12/2026;20/03/1990;Administrativo;Vendedor;1.621,00;;";

  beforeEach(() => {
    vi.mocked(criarDepartamento).mockReset();
    vi.mocked(criarCargo).mockReset();
    vi.mocked(listarDepartamentos).mockResolvedValue(
      paginado([{ ...dep("dep-adm", "ADM"), nome: "Administrativo" }]),
    );
  });

  it("aceita o nome no lugar do código e lista o que falta, com nome editável", async () => {
    await ateConferencia(COM_NOVOS, PELO_NOME);
    const faltam = screen.getByRole("region", {
      name: "Departamentos e cargos que ainda não existem",
    });
    expect(faltam).toHaveTextContent(
      "A planilha usa 1 departamento e 2 cargos que ainda não existem em Empresa Alfa.",
    );
    expect(faltam).toHaveTextContent("Tributario");
    expect(faltam).toHaveTextContent("Analista tributario jr");
    expect(faltam).toHaveTextContent("Vendedor");
    // O departamento pelo nome ("Administrativo") já existe: não falta.
    expect(faltam).not.toHaveTextContent("Administrativo");
  });

  it("cria os que faltam com o nome conferido e confere a planilha de novo", async () => {
    vi.mocked(criarDepartamento).mockImplementation(async (dto) => {
      vi.mocked(listarDepartamentos).mockResolvedValue(
        paginado([
          { ...dep("dep-adm", "ADM"), nome: "Administrativo" },
          { ...dep("dep-trib", "TRIBUTARIO"), nome: dto.nome },
        ]),
      );
      return dep("dep-trib", "TRIBUTARIO") as never;
    });
    const criados: string[] = [];
    vi.mocked(criarCargo).mockImplementation(async (dto) => {
      criados.push(dto.codigo ?? "");
      vi.mocked(listarCargos).mockResolvedValue(
        paginado(
          ["ANALISTA", ...criados].map((codigo) =>
            dep(`car-${codigo}`, codigo),
          ),
        ),
      );
      return dep(`car-${dto.codigo}`, dto.codigo ?? "") as never;
    });
    await ateConferencia(COM_NOVOS, PELO_NOME);
    expect(
      screen.getByText("2 linhas lidas: 0 prontas para importar, 2 com erro."),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Criar 1 departamento e 2 cargos" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Criar 1 departamento e 2 cargos?",
    });
    const nome = within(janela).getByRole("textbox", {
      name: "Nome do departamento TRIBUTARIO",
    });
    expect(nome).toHaveValue("Tributario");
    fireEvent.change(nome, { target: { value: "Tributário" } });
    await act(async () => {
      fireEvent.click(
        within(janela).getByRole("button", {
          name: "Criar e conferir de novo",
        }),
      );
    });
    expect(criarDepartamento).toHaveBeenCalledWith({
      codigo: "TRIBUTARIO",
      nome: "Tributário",
      empresaId: "emp-1",
    });
    expect(criarCargo).toHaveBeenNthCalledWith(1, {
      codigo: "ANALISTA_TRIBUTARIO_JR",
      nome: "Analista tributario jr",
      empresaId: "emp-1",
    });
    expect(criarCargo).toHaveBeenNthCalledWith(2, {
      codigo: "VENDEDOR",
      nome: "Vendedor",
      empresaId: "emp-1",
    });
    expect(
      await screen.findByText(
        "2 linhas lidas: 2 prontas para importar, nenhuma com erro.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", {
        name: "Departamentos e cargos que ainda não existem",
      }),
    ).toBeNull();
    expect(enviarAdmissao).not.toHaveBeenCalled();
  });

  it("nome vazio não deixa criar", async () => {
    await ateConferencia(COM_NOVOS);
    fireEvent.click(
      screen.getByRole("button", { name: "Criar 1 departamento e 1 cargo" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Criar 1 departamento e 1 cargo?",
    });
    fireEvent.change(
      within(janela).getByRole("textbox", {
        name: "Nome do cargo ANALISTA_TRIBUTARIO_JR",
      }),
      { target: { value: "  " } },
    );
    await act(async () => {
      fireEvent.click(
        within(janela).getByRole("button", {
          name: "Criar e conferir de novo",
        }),
      );
    });
    expect(within(janela).getByRole("alert")).toHaveTextContent(
      "Informe o nome de cada item.",
    );
    expect(criarDepartamento).not.toHaveBeenCalled();
    expect(criarCargo).not.toHaveBeenCalled();
  });

  it("falha ao criar: diz qual item e o motivo, e os já criados não se repetem", async () => {
    vi.mocked(criarDepartamento).mockResolvedValue(
      dep("dep-trib", "TRIBUTARIO") as never,
    );
    vi.mocked(criarCargo).mockRejectedValueOnce(
      new ApiError(403, "Sem permissão para criar cargos."),
    );
    await ateConferencia(COM_NOVOS);
    fireEvent.click(
      screen.getByRole("button", { name: "Criar 1 departamento e 1 cargo" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Criar 1 departamento e 1 cargo?",
    });
    await act(async () => {
      fireEvent.click(
        within(janela).getByRole("button", {
          name: "Criar e conferir de novo",
        }),
      );
    });
    expect(within(janela).getByRole("alert")).toHaveTextContent(
      "Não foi possível criar o cargo Analista tributario jr: Sem permissão para criar cargos.",
    );
    vi.mocked(criarCargo).mockResolvedValueOnce(
      dep("car-x", "ANALISTA_TRIBUTARIO_JR") as never,
    );
    await act(async () => {
      fireEvent.click(
        within(janela).getByRole("button", {
          name: "Criar e conferir de novo",
        }),
      );
    });
    expect(criarDepartamento).toHaveBeenCalledTimes(1);
    expect(criarCargo).toHaveBeenCalledTimes(2);
    // A nova conferência termina antes do teste seguinte começar.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("T247 (AJ-03) — servidor instável ao consultar os cadastros", () => {
  it("falha passageira: tenta de novo sozinha e chega à conferência", async () => {
    vi.mocked(listarDepartamentos)
      .mockRejectedValueOnce(new OrgApiError(500, "Erro interno."))
      .mockResolvedValue(paginado([dep("dep-adm", "ADM")]));
    await ateConferencia(ANA);
    expect(
      screen.getByText(
        "1 linha lida: 1 pronta para importar, nenhuma com erro.",
      ),
    ).toBeInTheDocument();
    expect(listarDepartamentos).toHaveBeenCalledTimes(2);
  });

  it("servidor fora do ar: depois das novas tentativas, diz que o servidor não respondeu", async () => {
    vi.mocked(listarDepartamentos).mockRejectedValue(
      new OrgApiError(503, "Indisponível."),
    );
    montar();
    await escolherArquivo(planilha(ANA));
    expect(
      await screen.findByRole("alert", {}, { timeout: 5000 }),
    ).toHaveTextContent(
      "O servidor não respondeu ao consultar os cadastros da empresa. A planilha não foi alterada: aguarde um instante e tente de novo.",
    );
    expect(listarDepartamentos).toHaveBeenCalledTimes(3);
  });

  it("recusa do servidor (ex.: 403) não se repete e mantém a mensagem geral", async () => {
    vi.mocked(listarDepartamentos).mockRejectedValue(
      new OrgApiError(403, "Sem permissão."),
    );
    montar();
    await escolherArquivo(planilha(ANA));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível ler o arquivo ou consultar os cadastros da empresa agora. Tente de novo.",
    );
    expect(listarDepartamentos).toHaveBeenCalledTimes(1);
  });
});
