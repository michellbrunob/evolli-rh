/**
 * T231 — telas da fatia 2 com cliente falso e dados sintéticos: importar
 * currículos (T232: escolher → preencher → conferir, filtros e busca na
 * conferência, corrigir, descartar com desfazer, cadastrar pessoa) e a página de carreiras (T232: primeira vez com o endereço
 * conferido, prévia e passos; editor por seções, conferência antes de salvar,
 * contagem de mudanças, Ctrl+S, vagas e banco por interruptor).
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type PaginaDoEditor,
} from "../../api/recrutamentoClient";
import { ProvedorDeAvisos } from "../pesquisas/avisos";
import {
  avisoDoSalvamento,
  DADOS_VAZIOS,
  escolherArquivos,
  filtrarConferencia,
  grupoDaConferencia,
  ImportarCurriculos,
  JanelaDeCadastrarPessoa,
  resumoDaPessoa,
  rotuloDoProblema,
} from "./ImportarCurriculos";
import {
  contarMudancas,
  edicaoDe,
  errosDaEdicao,
  limparEndereco,
  ordenarVagasDoEditor,
  PaginaDeCarreiras,
} from "./PaginaDeCarreiras";

function arquivo(nome: string, bytes = 100): File {
  return new File([new Uint8Array(bytes)], nome, { type: "application/pdf" });
}

function escolher(arquivos: File[]) {
  const entrada = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  fireEvent.change(entrada, { target: { files: arquivos } });
}

describe("T232 — importar currículos (R-26)", () => {
  function montarImportacao(
    cliente: ClienteDoRecrutamento,
    onNavegar = vi.fn(),
  ) {
    render(
      <ProvedorDeAvisos>
        <ImportarCurriculos
          cliente={cliente}
          vagaId={null}
          onNavegar={onNavegar}
        />
      </ProvedorDeAvisos>,
    );
    return onNavegar;
  }

  it("escolher → preencher → conferir com filtros e busca → salvar só os prontos", async () => {
    const conferirImportacao = vi.fn().mockResolvedValue({
      itens: [
        { situacao: "pronto", talentoId: null, erros: [] },
        {
          situacao: "com_problema",
          talentoId: null,
          erros: [
            { campo: "email", motivo: "obrigatorio" },
            { campo: "cpf", motivo: "invalido" },
          ],
        },
      ],
    });
    const importarCurriculo = vi.fn().mockResolvedValue({
      talentoId: "t1",
      jaNoBanco: false,
      candidaturaId: null,
      curriculo: "aprovado",
    });
    const onNavegar = montarImportacao({
      conferirImportacao,
      importarCurriculo,
    } as unknown as ClienteDoRecrutamento);

    // Etapa 1: os de fora ficam na lista com o motivo.
    escolher([arquivo("um.pdf"), arquivo("dois.pdf"), arquivo("tres.exe")]);
    escolher([arquivo("um.pdf")]);
    expect(
      await screen.findByText("4 arquivos escolhidos"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Formato não aceito · não será importado"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Arquivo repetido na lista · não será importado"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Continuar com 2 currículos" }),
    );

    // Etapa 2: o nome vem do arquivo; o RH completa.
    expect(screen.getByLabelText("Nome * (um.pdf)")).toHaveValue("Um");
    fireEvent.change(screen.getByLabelText("E-mail * (um.pdf)"), {
      target: { value: "um@exemplo.test" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Conferir 2 currículos" }),
    );

    // Etapa 3: abre em "Com problema"; o selo mostra o 1º e "+1".
    const comProblema = await screen.findByRole("button", {
      name: "Com problema 1",
    });
    expect(comProblema).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Sem e-mail +1")).toBeInTheDocument();
    expect(screen.queryByText("um.pdf")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Todos 2" }));
    fireEvent.change(screen.getByPlaceholderText("Buscar nome ou arquivo"), {
      target: { value: "UM" },
    });
    expect(screen.getByText("um.pdf")).toBeInTheDocument();
    expect(screen.queryByText("dois.pdf")).toBeNull();
    expect(
      screen.getByText("um@exemplo.test · sem CPF · sem telefone"),
    ).toBeInTheDocument();

    const salvar = screen.getByRole("button", { name: "Salvar 1 no banco" });
    expect(salvar).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(salvar);
    await waitFor(() => expect(importarCurriculo).toHaveBeenCalledTimes(1));
    expect(importarCurriculo.mock.calls[0]![0]).toEqual({
      nome: "Um",
      email: "um@exemplo.test",
      consentimento: true,
    });
    expect(importarCurriculo.mock.calls[0]![2]).toBeNull();
    expect(
      await screen.findByText("1 pessoa salva no banco"),
    ).toBeInTheDocument();
    // Ainda há um com problema: fica na tela.
    expect(onNavegar).not.toHaveBeenCalled();
  });

  it("corrigir confere de novo; descartar tem desfazer", async () => {
    const conferirImportacao = vi
      .fn()
      .mockResolvedValueOnce({
        itens: [
          {
            situacao: "com_problema",
            talentoId: null,
            erros: [{ campo: "email", motivo: "obrigatorio" }],
          },
          { situacao: "ja_no_banco", talentoId: "t9", erros: [] },
        ],
      })
      .mockResolvedValue({
        itens: [
          { situacao: "pronto", talentoId: null, erros: [] },
          { situacao: "ja_no_banco", talentoId: "t9", erros: [] },
        ],
      });
    montarImportacao({
      conferirImportacao,
      importarCurriculo: vi.fn(),
    } as unknown as ClienteDoRecrutamento);
    escolher([arquivo("ana.pdf"), arquivo("bia.pdf")]);
    fireEvent.click(
      await screen.findByRole("button", { name: "Continuar com 2 currículos" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Conferir 2 currículos" }),
    );

    // T232 — o resumo destaca quantos estão prontos (número grande).
    await screen.findByRole("group", { name: "Mostrar" });
    expect(
      document.querySelector(".recrut-importar__total-numero"),
    ).toHaveTextContent(/^\d+$/);
    // Os filtros são um seletor segmentado dentro do cartão da lista.
    expect(screen.getByRole("group", { name: "Mostrar" })).toHaveClass(
      "recrut-importar__segmentos",
    );
    fireEvent.click(await screen.findByRole("button", { name: "Corrigir" }));
    // A correção abre no painel lateral, com o arquivo ao lado dos campos.
    expect(
      await screen.findByRole("dialog", { name: "Corrigir dados" }),
    ).toHaveClass("ev-janela--lateral");
    // T232 — CPF e telefone com máscara, também no que veio sem pontuação.
    fireEvent.change(screen.getByLabelText("CPF (correção)"), {
      target: { value: "52998224725" },
    });
    expect(screen.getByLabelText("CPF (correção)")).toHaveValue(
      "529.982.247-25",
    );
    fireEvent.change(screen.getByLabelText("Telefone com DDD (correção)"), {
      target: { value: "31999990000" },
    });
    expect(screen.getByLabelText("Telefone com DDD (correção)")).toHaveValue(
      "(31) 99999-0000",
    );
    fireEvent.change(await screen.findByLabelText("E-mail * (correção)"), {
      target: { value: "ana@exemplo.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar dados" }));
    await waitFor(() => expect(conferirImportacao).toHaveBeenCalledTimes(2));
    expect(conferirImportacao.mock.calls[1]![0][0]).toMatchObject({
      nome: "Ana",
      email: "ana@exemplo.test",
    });
    expect(
      await screen.findByText("Nenhum currículo com problema."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Já no banco 1" }));
    expect(screen.getByText("Completa o que faltava")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(await screen.findByText("bia.pdf descartado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Todos 1" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(
      await screen.findByRole("button", { name: "Todos 2" }),
    ).toBeInTheDocument();
  });
});

describe("T232 — regras da importação", () => {
  it("lista de arquivos: repetido, formato e o limite de 50", () => {
    let n = 0;
    const chave = () => ++n;
    const muitos = Array.from({ length: 51 }, (_, i) => arquivo(`p${i}.pdf`));
    const r = escolherArquivos(muitos, [], chave);
    expect(r).toHaveLength(51);
    expect(r.filter((x) => !x.fora)).toHaveLength(50);
    expect(r[50]!.fora).toBe("Passa de 50 arquivos por vez.");
    const outra = escolherArquivos(
      [
        arquivo("a.pdf"),
        arquivo("a.pdf"),
        arquivo("b.txt"),
        arquivo("c.pdf", 0),
      ],
      [],
      chave,
    );
    expect(outra.map((x) => x.fora)).toEqual([
      null,
      "Arquivo repetido na lista.",
      "Formato não aceito.",
      "O arquivo está vazio.",
    ]);
  });

  it("selo do problema, resumo da pessoa e aviso do fim", () => {
    expect(rotuloDoProblema({ campo: "email", motivo: "obrigatorio" })).toBe(
      "Sem e-mail",
    );
    expect(rotuloDoProblema({ campo: "cpf", motivo: "invalido" })).toBe(
      "CPF inválido",
    );
    expect(rotuloDoProblema({ campo: "email", motivo: "repetido" })).toBe(
      "E-mail repetido no lote",
    );
    expect(
      resumoDaPessoa({
        ...DADOS_VAZIOS,
        email: "a@exemplo.test",
        cpf: "111.444.777-35",
        telefone: "(41) 99999-0000",
      }),
    ).toBe("a@exemplo.test");
    expect(resumoDaPessoa(DADOS_VAZIOS)).toBe(
      "sem e-mail · sem CPF · sem telefone",
    );
    expect(
      avisoDoSalvamento([
        { tipo: "ok", jaNoBanco: false, emVerificacao: false },
        { tipo: "ok", jaNoBanco: true, emVerificacao: false },
        { tipo: "falha", texto: "x" },
      ]),
    ).toEqual({
      titulo: "2 pessoas salvas no banco",
      texto: "1 nova · 1 já estava no banco · 1 não salvou; tente de novo",
    });
  });

  it("filtro e busca da conferência (sem acento; falha de envio = problema)", () => {
    const itens = [
      {
        arquivo: { name: "joão.pdf" },
        dados: { nome: "João", sobrenome: "" },
        situacao: "pronto" as const,
        resultado: null,
      },
      {
        arquivo: { name: "b.pdf" },
        dados: { nome: "Bia", sobrenome: "" },
        situacao: "pronto" as const,
        resultado: { tipo: "falha" as const, texto: "x" },
      },
      {
        arquivo: { name: "c.pdf" },
        dados: { nome: "Caio", sobrenome: "Souza" },
        situacao: "ja_no_banco" as const,
        resultado: null,
      },
    ];
    expect(grupoDaConferencia(itens[1]!)).toBe("com_problema");
    expect(filtrarConferencia(itens, "pronto", "")).toHaveLength(1);
    expect(filtrarConferencia(itens, "com_problema", "")).toHaveLength(1);
    expect(filtrarConferencia(itens, "todos", "JOAO")).toHaveLength(1);
    expect(filtrarConferencia(itens, "todos", "JOÃO")).toHaveLength(1);
    expect(filtrarConferencia(itens, "todos", "souza")).toHaveLength(1);
    expect(filtrarConferencia(itens, "ja_no_banco", "joao")).toHaveLength(0);
  });
});

describe("T232 — cadastrar pessoa (R-24)", () => {
  function preencher() {
    fireEvent.change(screen.getByLabelText("Nome * (cadastro)"), {
      target: { value: "Ana" },
    });
    fireEvent.change(screen.getByLabelText("E-mail * (cadastro)"), {
      target: { value: "ana@exemplo.test" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
  }

  it("quem já está no banco não duplica; abre o cadastro existente", async () => {
    const cadastrarPessoa = vi
      .fn()
      .mockResolvedValueOnce({ id: "t9", jaNoBanco: true })
      .mockResolvedValueOnce({ id: "t2", jaNoBanco: false });
    const adicionarAVaga = vi
      .fn()
      .mockResolvedValue({ adicionados: 1, jaEstavam: 0 });
    const onAbrirExistente = vi.fn();
    const onFeito = vi.fn();
    render(
      <JanelaDeCadastrarPessoa
        cliente={
          {
            listarVagas: vi.fn().mockResolvedValue({
              vagas: [
                { id: "v1", titulo: "Vaga Teste", situacao: "publicada" },
              ],
            }),
            cadastrarPessoa,
            adicionarAVaga,
          } as unknown as ClienteDoRecrutamento
        }
        aberta
        onFechar={vi.fn()}
        onAbrirExistente={onAbrirExistente}
        onFeito={onFeito}
      />,
    );
    preencher();
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar" }));
    expect(
      await screen.findByText(
        "Esta pessoa já está no banco com este CPF ou e-mail.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cadastrar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Abrir cadastro" }));
    expect(onAbrirExistente).toHaveBeenCalledWith("t9");

    // Trocar o e-mail tira o aviso; com vaga, entra também nela.
    fireEvent.change(screen.getByLabelText("E-mail * (cadastro)"), {
      target: { value: "ana2@exemplo.test" },
    });
    expect(screen.queryByText(/já está no banco/)).toBeNull();
    fireEvent.click(
      screen.getByRole("combobox", { name: "Adicionar também a uma vaga" }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Vaga Teste" }));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar" }));
    await waitFor(() =>
      expect(adicionarAVaga).toHaveBeenCalledWith("t2", "v1"),
    );
    expect(onFeito).toHaveBeenCalledWith({
      id: "t2",
      nome: "Ana",
      vaga: true,
      falhaNaVaga: false,
    });
  });

  it("com currículo: confere e envia como cadastro do RH", async () => {
    const conferirImportacao = vi.fn().mockResolvedValue({
      itens: [{ situacao: "pronto", talentoId: null, erros: [] }],
    });
    const importarCurriculo = vi.fn().mockResolvedValue({
      talentoId: "t3",
      jaNoBanco: false,
      candidaturaId: null,
      curriculo: "aprovado",
    });
    const onFeito = vi.fn();
    render(
      <JanelaDeCadastrarPessoa
        cliente={
          {
            listarVagas: vi.fn().mockResolvedValue({ vagas: [] }),
            conferirImportacao,
            importarCurriculo,
          } as unknown as ClienteDoRecrutamento
        }
        aberta
        onFechar={vi.fn()}
        onAbrirExistente={vi.fn()}
        onFeito={onFeito}
      />,
    );
    preencher();
    escolher([arquivo("ana.pdf")]);
    expect(
      await screen.findByRole("button", { name: "Trocar" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar" }));
    await waitFor(() => expect(importarCurriculo).toHaveBeenCalledTimes(1));
    expect(importarCurriculo.mock.calls[0]![0]).toMatchObject({
      nome: "Ana",
      manual: true,
    });
    expect(importarCurriculo.mock.calls[0]![2]).toBeNull();
    expect(onFeito).toHaveBeenCalledWith({
      id: "t3",
      nome: "Ana",
      vaga: false,
      falhaNaVaga: false,
    });
  });
});

const EDITOR: PaginaDoEditor = {
  pagina: {
    codigo: "1234",
    slug: "empresa-teste",
    nomeNaPagina: null,
    frase: null,
    apresentacao: null,
    informacoes: [],
    corMarca: null,
    site: null,
    linkedin: null,
    instagram: null,
    youtube: null,
    contato: null,
    ordemVagas: "recentes",
    bancoAberto: true,
    textoConvite: null,
    logo: false,
    capa: false,
    versao: "v1",
  },
  sugestao: "empresa-teste",
  vagas: [],
};

const PAGINA = EDITOR.pagina!;

function montar(cliente: ClienteDoRecrutamento, onNavegar = vi.fn()) {
  render(
    <ProvedorDeAvisos>
      <PaginaDeCarreiras cliente={cliente} onNavegar={onNavegar} />
    </ProvedorDeAvisos>,
  );
  return onNavegar;
}

const VAGA = {
  id: "v1",
  titulo: "Analista de Testes",
  area: "ti",
  cidade: "Cidade Exemplo",
  uf: "SP",
  publicadaEm: "2026-11-01T12:00:00.000Z",
  ocultaNaCarreira: false,
  modeloTrabalho: "presencial",
  modeloNome: "Presencial",
  regimeNome: "CLT",
};

describe("T232 — página de carreiras: primeira vez", () => {
  it("convida com o endereço sugerido, confere, cria e avisa que está no ar", async () => {
    const criarPaginaDeCarreiras = vi
      .fn()
      .mockResolvedValue({ codigo: "1234", slug: "nova", criada: true });
    const paginaDeCarreiras = vi
      .fn()
      .mockResolvedValueOnce({
        ...EDITOR,
        pagina: null,
        sugestao: "nova",
        nomeEmpresa: "Empresa Teste",
      })
      .mockResolvedValue(EDITOR);
    const cliente = {
      paginaDeCarreiras,
      criarPaginaDeCarreiras,
      enderecoDisponivel: vi
        .fn()
        .mockResolvedValue({ slug: "nova", disponivel: true, motivo: null }),
    } as unknown as ClienteDoRecrutamento;
    montar(cliente);
    const criar = await screen.findByRole("button", {
      name: "Criar minha página",
    });
    expect(screen.getByLabelText("Seu endereço")).toHaveValue("nova");
    expect(screen.getByText("Empresa Teste")).toBeInTheDocument();
    expect(screen.getByText("O banco de talentos cresce")).toBeInTheDocument();
    // T232 — "Ver um exemplo" abre a página de exemplo numa aba nova.
    const exemplo = screen.getByRole("link", { name: /Ver um exemplo/ });
    expect(exemplo).toHaveAttribute("href", "#/carreiras-exemplo");
    expect(exemplo).toHaveAttribute("target", "_blank");
    expect(criar).toBeDisabled();
    expect(await screen.findByText("Disponível", {}, { timeout: 2000 }));
    await waitFor(() => expect(criar).toBeEnabled());
    fireEvent.click(criar);
    await waitFor(() =>
      expect(criarPaginaDeCarreiras).toHaveBeenCalledWith("nova"),
    );
    expect(
      await screen.findByText("Sua página está no ar"),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Salvar alterações" }),
    ).toBeDisabled();
  });

  it("endereço em uso trava a criação com o motivo", async () => {
    const cliente = {
      paginaDeCarreiras: vi
        .fn()
        .mockResolvedValue({ ...EDITOR, pagina: null, sugestao: "usada" }),
      enderecoDisponivel: vi.fn().mockResolvedValue({
        slug: "usada",
        disponivel: false,
        motivo: "em_uso",
      }),
    } as unknown as ClienteDoRecrutamento;
    montar(cliente);
    expect(
      await screen.findByText(
        "Já está em uso. Escolha outro.",
        {},
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Criar minha página" }),
    ).toBeDisabled();
  });

  it("limpa o endereço como a referência enquanto digita", () => {
    expect(limparEndereco("  Minha Empresa!! ")).toBe("minha-empresa-");
    expect(limparEndereco("Ação & Cia")).toBe("acao-cia");
    expect(limparEndereco("--a--b")).toBe("a-b");
  });
});

describe("T232 — página de carreiras: editor", () => {
  it("abre com o nome da empresa, o selo no ar e quem editou por último", async () => {
    const cliente = {
      paginaDeCarreiras: vi.fn().mockResolvedValue({
        ...EDITOR,
        nomeEmpresa: "Empresa Teste",
        pagina: {
          ...PAGINA,
          atualizadoEm: "2026-12-01T15:00:00.000Z",
          atualizadoPorNome: "Pessoa Teste",
        },
      }),
      enderecoDisponivel: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    montar(cliente);
    expect(await screen.findByLabelText("Nome na página")).toHaveValue(
      "Empresa Teste",
    );
    expect(screen.getByText("No ar")).toBeInTheDocument();
    expect(screen.getByText(/Editada em 01\/12 por Pessoa Teste/));
    expect(screen.getByText("Última alteração em 01/12/2026"));
    expect(screen.getByText("Endereço atual da página")).toBeInTheDocument();
    for (const secao of [
      "Identidade",
      "Sobre a empresa",
      "Site e redes",
      "Vagas e banco de talentos",
    ])
      expect(screen.getByRole("heading", { name: secao })).toBeInTheDocument();
  });

  it("confere antes de salvar, leva ao erro e salva depois de corrigido", async () => {
    const salvarPaginaDeCarreiras = vi.fn().mockResolvedValue({
      alterou: true,
      codigo: "1234",
      slug: "empresa-teste",
    });
    const cliente = {
      paginaDeCarreiras: vi
        .fn()
        .mockResolvedValue({ ...EDITOR, nomeEmpresa: "Empresa Teste" }),
      salvarPaginaDeCarreiras,
      enderecoDisponivel: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    montar(cliente);
    const salvar = await screen.findByRole("button", {
      name: "Salvar alterações",
    });
    expect(salvar).toBeDisabled();
    fireEvent.change(screen.getByLabelText("LinkedIn"), {
      target: { value: "exemplo.test/x" },
    });
    expect(screen.getByText("1 mudança não salva")).toBeInTheDocument();
    fireEvent.click(salvar);
    expect(
      await screen.findByText("Falta corrigir 1 campo"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Confira o endereço do LinkedIn.").length,
    ).toBeGreaterThan(0);
    expect(salvarPaginaDeCarreiras).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("LinkedIn"), {
      target: { value: "linkedin.com/company/x" },
    });
    fireEvent.change(screen.getByLabelText("Facebook"), {
      target: { value: "fb.com/x" },
    });
    expect(screen.getByText("2 mudanças não salvas")).toBeInTheDocument();
    fireEvent.click(salvar);
    await waitFor(() =>
      expect(salvarPaginaDeCarreiras).toHaveBeenCalledTimes(1),
    );
    const enviado = salvarPaginaDeCarreiras.mock.calls[0]![0];
    expect(enviado.linkedin).toBe("linkedin.com/company/x");
    expect(enviado.facebook).toBe("fb.com/x");
    expect(await screen.findByText("Página atualizada")).toBeInTheDocument();
  });

  it("mostra a recusa do servidor no campo", async () => {
    const salvarPaginaDeCarreiras = vi.fn().mockRejectedValue(
      new ErroDoRecrutamento(422, {
        codigo: "dados_invalidos",
        camposRecusados: [{ campo: "instagram", motivo: "invalido" }],
      }),
    );
    const cliente = {
      paginaDeCarreiras: vi
        .fn()
        .mockResolvedValue({ ...EDITOR, nomeEmpresa: "Empresa Teste" }),
      salvarPaginaDeCarreiras,
      enderecoDisponivel: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    montar(cliente);
    fireEvent.change(await screen.findByLabelText("Instagram"), {
      target: { value: "instagram.com/x" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("Confira este campo.")).toBeInTheDocument();
    expect(screen.getByText("Não foi possível salvar")).toBeInTheDocument();
  });

  it("descarta as mudanças e Ctrl+S salva", async () => {
    const salvarPaginaDeCarreiras = vi.fn().mockResolvedValue({
      alterou: true,
      codigo: "1234",
      slug: "empresa-teste",
    });
    const cliente = {
      paginaDeCarreiras: vi
        .fn()
        .mockResolvedValue({ ...EDITOR, nomeEmpresa: "Empresa Teste" }),
      salvarPaginaDeCarreiras,
      enderecoDisponivel: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    montar(cliente);
    const frase = await screen.findByLabelText("Frase curta");
    fireEvent.change(frase, { target: { value: "Fazemos testes" } });
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(frase).toHaveValue("");
    expect(screen.getByText("Mudanças descartadas")).toBeInTheDocument();
    fireEvent.change(frase, { target: { value: "Fazemos testes" } });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() =>
      expect(salvarPaginaDeCarreiras).toHaveBeenCalledTimes(1),
    );
    expect(salvarPaginaDeCarreiras.mock.calls[0]![0].frase).toBe(
      "Fazemos testes",
    );
  });

  it("liga e desliga cada vaga e o banco, com o convite travado quando fechado", async () => {
    const salvarPaginaDeCarreiras = vi.fn().mockResolvedValue({
      alterou: true,
      codigo: "1234",
      slug: "empresa-teste",
    });
    const cliente = {
      paginaDeCarreiras: vi.fn().mockResolvedValue({
        ...EDITOR,
        nomeEmpresa: "Empresa Teste",
        vagas: [VAGA],
      }),
      salvarPaginaDeCarreiras,
      enderecoDisponivel: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    montar(cliente);
    const vaga = await screen.findByRole("switch", {
      name: "Mostrar Analista de Testes na página",
    });
    expect(vaga).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByText("Cidade Exemplo · Presencial · CLT"),
    ).toBeInTheDocument();
    fireEvent.click(vaga);
    expect(vaga).toHaveAttribute("aria-checked", "false");
    const convite = screen.getByLabelText("Texto do convite");
    expect(convite).toBeEnabled();
    fireEvent.click(
      screen.getByRole("switch", {
        name: "Mostrar o convite do banco de talentos",
      }),
    );
    expect(convite).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Por área" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() =>
      expect(salvarPaginaDeCarreiras).toHaveBeenCalledTimes(1),
    );
    const enviado = salvarPaginaDeCarreiras.mock.calls[0]![0];
    expect(enviado.vagasOcultas).toEqual(["v1"]);
    expect(enviado.bancoAberto).toBe(false);
    expect(enviado.ordemVagas).toBe("area");
  });

  it("sem vagas: convida a criar uma", async () => {
    const cliente = {
      paginaDeCarreiras: vi
        .fn()
        .mockResolvedValue({ ...EDITOR, nomeEmpresa: "Empresa Teste" }),
      enderecoDisponivel: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    const onNavegar = montar(cliente);
    fireEvent.click(await screen.findByRole("button", { name: "Criar vaga" }));
    expect(onNavegar).toHaveBeenCalledWith({ tela: "novaVaga" });
  });
});

describe("T232 — regras do editor", () => {
  const base = { ...edicaoDe({ ...EDITOR, nomeEmpresa: "Empresa Teste" }) };

  it("nome obrigatório e limites da referência (80, 80, 240)", () => {
    expect(errosDaEdicao(base)).toEqual({});
    expect(errosDaEdicao({ ...base, nomeNaPagina: "  " })).toHaveProperty(
      "nomeNaPagina",
    );
    expect(errosDaEdicao({ ...base, nomeNaPagina: "a".repeat(80) })).toEqual(
      {},
    );
    expect(
      errosDaEdicao({ ...base, nomeNaPagina: "a".repeat(81) }),
    ).toHaveProperty("nomeNaPagina");
    expect(errosDaEdicao({ ...base, frase: "a".repeat(80) })).toEqual({});
    expect(errosDaEdicao({ ...base, frase: "a".repeat(81) })).toHaveProperty(
      "frase",
    );
    expect(errosDaEdicao({ ...base, textoConvite: "a".repeat(240) })).toEqual(
      {},
    );
    expect(
      errosDaEdicao({ ...base, textoConvite: "a".repeat(241) }),
    ).toHaveProperty("textoConvite");
  });

  it("links sem https são aceitos, de outro domínio não; contato é e-mail", () => {
    expect(errosDaEdicao({ ...base, site: "exemplo.com.br" })).toEqual({});
    expect(errosDaEdicao({ ...base, facebook: "fb.com/x" })).toEqual({});
    expect(
      errosDaEdicao({ ...base, facebook: "facebook.com.golpe.test/x" }),
    ).toHaveProperty("facebook");
    expect(
      errosDaEdicao({ ...base, site: "http://exemplo.com.br" }),
    ).toHaveProperty("site");
    expect(errosDaEdicao({ ...base, contato: "vagas@exemplo.test" })).toEqual(
      {},
    );
    expect(errosDaEdicao({ ...base, contato: "fale com o RH" })).toHaveProperty(
      "contato",
    );
    expect(errosDaEdicao({ ...base, corMarca: "#12345" })).toHaveProperty(
      "corMarca",
    );
  });

  it("conta as mudanças (as vagas ocultas valem uma)", () => {
    expect(contarMudancas(base, base)).toBe(0);
    expect(
      contarMudancas(
        { ...base, frase: "x", vagasOcultas: ["b", "a"] },
        { ...base, vagasOcultas: ["a", "b"] },
      ),
    ).toBe(1);
    expect(
      contarMudancas({ ...base, frase: "x", vagasOcultas: ["a"] }, base),
    ).toBe(2);
  });

  it("ordena as vagas do editor como a página pública", () => {
    const vagas = [
      { id: "1", area: "rh", cidade: "Beta", publicadaEm: "2026-11-02" },
      { id: "2", area: "comercial", cidade: "Alfa", publicadaEm: "2026-11-01" },
      { id: "3", area: null, cidade: null, publicadaEm: "2026-11-03" },
    ];
    expect(ordenarVagasDoEditor(vagas, "recentes").map((v) => v.id)).toEqual([
      "3",
      "1",
      "2",
    ]);
    expect(ordenarVagasDoEditor(vagas, "area").map((v) => v.id)).toEqual([
      "2",
      "1",
      "3",
    ]);
    expect(ordenarVagasDoEditor(vagas, "cidade").map((v) => v.id)).toEqual([
      "2",
      "1",
      "3",
    ]);
  });
});
