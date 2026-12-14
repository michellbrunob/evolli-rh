/**
 * T215 — a ficha do colaborador no desenho da referência: cabeçalho (foto,
 * nome, status, contrato, cargo, ⋯ Mais ações, Exportar ficha, Editar
 * colaborador), a faixa de E-mail, Telefone, Tempo de casa e Carga horária,
 * o Portal do colaborador, as nove abas e a aba "Dados do colaborador" com
 * os quatro cartões.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pesquisasDoColaborador } from "../../../api/pesquisasClient";
import { pdisDoColaborador } from "../../../api/pdiClient";
import { servicoDeComentariosDoServidor } from "../../../api/comentariosClient";
import { MENSAGEM_EXPORTACAO_NAO_REGISTRADA } from "../../../api/exportacoesClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../../test/registroDeExportacao";
import { FichaDoColaborador } from "./FichaDoColaborador";
import {
  buscarColaborador,
  listarDocumentosDoColaborador,
  listarVinculosDoColaborador,
} from "../../../api/colaboradoresClient";
import {
  consultarContratoDoColaborador,
  desativarColaborador,
} from "../../../api/edicaoColaboradorClient";
import { consultarDadosPessoaisDoColaborador } from "../../../api/dadosPessoaisClient";
import { consultarContatosDoColaborador } from "../../../api/contatosColaboradorClient";
import { listarAlocacoesVinculo } from "../../../api/vinculoContratualClient";
import { buscarCargo } from "../../../api/cargoClient";
import {
  buscarDepartamento,
  listarAreas,
  listarCentrosCusto,
  listarUnidades,
} from "../../../api/organizacaoClient";
import { consultarEscalas } from "../../../api/escalaClient";
import {
  cancelarMovimentacao,
  efetivarMovimentacao,
  listarMovimentacoes,
  registrarMovimentacao,
} from "../../../api/movimentacaoClient";

vi.mock("../../../api/colaboradoresClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../../api/colaboradoresClient")
  >("../../../api/colaboradoresClient");
  return {
    ...actual,
    buscarColaborador: vi.fn(),
    listarVinculosDoColaborador: vi.fn(),
    listarDocumentosDoColaborador: vi.fn(),
  };
});
vi.mock("../../../api/edicaoColaboradorClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../../api/edicaoColaboradorClient")
  >("../../../api/edicaoColaboradorClient");
  return {
    ...actual,
    consultarContratoDoColaborador: vi.fn(),
    desativarColaborador: vi.fn(),
    reativarColaborador: vi.fn(),
  };
});
vi.mock("../../../api/dadosPessoaisClient");
vi.mock("../../../api/contatosColaboradorClient");
vi.mock("../../../api/vinculoContratualClient");
vi.mock("../../../api/cargoClient");
vi.mock("../../../api/organizacaoClient");
vi.mock("../../../api/movimentacaoClient");
vi.mock("../../../api/escalaClient");
vi.mock("../../../api/pesquisasClient");
vi.mock("../../../api/pdiClient");
// T224 — a situação no Portal e o convite.
const portal = vi.hoisted(() => ({
  obterConviteDaPessoa: vi.fn(),
  obterConvites: vi.fn(),
  enviarConvites: vi.fn(),
  revogarConvite: vi.fn(),
  previaDoConvite: vi.fn(),
}));
vi.mock("../../../api/portalClient", () => portal);
vi.mock("../../../api/comentariosClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../../api/comentariosClient")
  >("../../../api/comentariosClient");
  return {
    ...actual,
    servicoDeComentariosDoServidor: {
      listar: vi.fn(),
      criar: vi.fn(),
      editar: vi.fn(),
      excluir: vi.fn(),
    },
  };
});

const ID = "8f0c2a4e-1b2c-4d3e-8f4a-5b6c7d8e9f01";
const GESTORA = "3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a99";
const EMPRESA = "0d9f8e7c-6b5a-4f3e-8d2c-1b0a9f8e7d6c";
const HOJE = "2026-11-23";

function prepararServidor({
  comEmail = true,
}: { readonly comEmail?: boolean } = {}) {
  vi.mocked(buscarColaborador).mockImplementation(async (id) => ({
    id,
    nome: id === GESTORA ? "Gestora Teste" : "Maria Teste Santos",
    situacao: "ativo",
    criadoEm: "2024-01-10T12:00:00.000Z",
    atualizadoEm: "2026-11-01T12:00:00.000Z",
    foto: null,
  }));
  vi.mocked(listarVinculosDoColaborador).mockResolvedValue([
    {
      id: "v-1",
      colaboradorId: ID,
      empresaId: EMPRESA,
      matricula: "0042",
      tipo: "clt",
      situacao: "ativo",
      dataAdmissao: "2024-01-10",
      dataDesligamento: null,
      criadoEm: "2024-01-10T12:00:00.000Z",
      atualizadoEm: "2024-01-10T12:00:00.000Z",
    },
  ]);
  vi.mocked(consultarContratoDoColaborador).mockResolvedValue({
    colaboradorId: ID,
    empresaId: EMPRESA,
    vinculo: {
      id: "v-1",
      matricula: "0042",
      tipo: "clt",
      situacao: "ativo",
      dataAdmissao: "2024-01-10",
      dataDesligamento: null,
    },
    contrato: {
      nivel: "pleno",
      gestorDiretoId: GESTORA,
      jornadaSemanalHoras: 44,
      escala: "5x2",
      salarioBruto: "5000.00",
      conselhoProfissional: null,
      registroProfissional: null,
      dependentesIrrf: null,
      pensaoAlimenticiaPercentual: null,
      auxilioMobilidade: null,
      auxilioEducacao: null,
      auxilioAlimentacao: null,
      auxilioHomeOffice: null,
    },
    atualizadoEm: null,
    desativado: false,
    desativadoEm: null,
  });
  vi.mocked(consultarDadosPessoaisDoColaborador).mockResolvedValue({
    colaboradorId: ID,
    empresaId: EMPRESA,
    situacao: "registrado",
    perfilPessoal: {
      dataNascimento: "1990-05-10",
      cpf: "52998224725",
      rg: "12.345.678-9",
      genero: "feminino",
      contatoEmergenciaNome: "João Teste",
      contatoEmergenciaTelefone: "+5511988887777",
      sexo: null,
      saudacao: null,
      estadoCivil: "Casado(a)",
      nacionalidade: null,
      naturalidade: null,
      escolaridade: null,
      curso: null,
      nomePai: null,
      nomeMae: null,
      atualizadoEm: "2026-11-01T12:00:00.000Z",
    },
    endereco: {
      pais: "Brasil",
      cep: "01310100",
      logradouro: "Av. Teste",
      numero: "1000",
      complemento: "Sala 501",
      bairro: "Bela Vista",
      cidade: "São Paulo",
      estado: "SP",
      atualizadoEm: "2026-11-01T12:00:00.000Z",
    },
  });
  vi.mocked(consultarContatosDoColaborador).mockResolvedValue({
    colaboradorId: ID,
    empresaId: EMPRESA,
    situacao: comEmail ? "registrado" : "sem_registro",
    contatos: comEmail
      ? {
          emailPessoal: "maria.teste@example.test",
          celular: "+5511999998888",
          telefone: null,
          atualizadoEm: "2026-11-01T12:00:00.000Z",
        }
      : null,
  });
  vi.mocked(listarAlocacoesVinculo).mockResolvedValue([
    {
      id: "al-1",
      vinculoId: "v-1",
      empresaId: EMPRESA,
      unidadeOrganizacionalId: "u-1",
      departamentoId: "d-1",
      areaId: null,
      equipeId: null,
      cargoId: "c-1",
      centroCustoId: "cc-1",
      vigenteDe: "2024-01-10",
      vigenteAte: null,
      movimentacaoOrigemId: "m-1",
      criadoEm: "2024-01-10T12:00:00.000Z",
    },
  ]);
  vi.mocked(buscarCargo).mockResolvedValue({
    id: "c-1",
    nome: "Analista de RH",
  } as never);
  vi.mocked(buscarDepartamento).mockResolvedValue({
    id: "d-1",
    nome: "Pessoas",
  } as never);
  vi.mocked(listarAreas).mockResolvedValue({ itens: [] } as never);
  vi.mocked(listarCentrosCusto).mockResolvedValue({
    itens: [{ id: "cc-1", nome: "Administrativo", status: "ativo" }],
  } as never);
  vi.mocked(listarUnidades).mockResolvedValue({
    itens: [{ id: "u-1", nome: "Matriz", status: "ativo" }],
  } as never);
  vi.mocked(registrarMovimentacao).mockResolvedValue({ id: "mov-1" } as never);
  vi.mocked(efetivarMovimentacao).mockResolvedValue({ id: "mov-1" } as never);
  vi.mocked(desativarColaborador).mockResolvedValue({
    colaboradorId: ID,
    empresaId: EMPRESA,
    desativado: true,
    desativadoEm: "2026-11-23T12:00:00.000Z",
  });
}

beforeEach(() => {
  // T224 — sem resposta do Portal, a faixa usa o e-mail do cadastro.
  for (const f of Object.values(portal)) f.mockReset();
  portal.obterConviteDaPessoa.mockRejectedValue(new Error("sem portal"));
  vi.mocked(listarDocumentosDoColaborador).mockRejectedValue(
    new Error("sem documentos neste teste"),
  );
  vi.clearAllMocks();
  prepararServidor();
});

function montar(props: Partial<Parameters<typeof FichaDoColaborador>[0]> = {}) {
  const onEditar = vi.fn();
  const onTrocarAba = vi.fn();
  render(
    <FichaDoColaborador
      colaboradorId={ID}
      aba="dados"
      onTrocarAba={onTrocarAba}
      onVoltar={vi.fn()}
      podeEditar
      onEditar={onEditar}
      hoje={HOJE}
      {...props}
    />,
  );
  return { onEditar, onTrocarAba };
}

const cartao = (titulo: string) => screen.getByRole("region", { name: titulo });

async function abrirMenu() {
  const botao = await screen.findByRole("button", { name: "Mais ações" });
  fireEvent.keyDown(botao, { key: "Enter" });
  return screen.findByRole("menu");
}

describe("T215 — ficha: cabeçalho, faixa e Portal", () => {
  it("foto, nome, status, contrato, cargo e as ações do topo", async () => {
    montar();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Maria Teste Santos",
      }),
    ).toBeInTheDocument();
    const topo = screen.getByRole("region", { name: "Maria Teste Santos" });
    expect(within(topo).getByText("Ativo")).toBeInTheDocument();
    expect(within(topo).getByText("CLT")).toBeInTheDocument();
    expect(await within(topo).findByText("Analista de RH")).toBeInTheDocument();
    for (const nome of ["Mais ações", "Exportar ficha", "Editar colaborador"]) {
      expect(
        within(topo).getByRole("button", { name: nome }),
      ).toBeInTheDocument();
    }
  });

  it("Exportar ficha: registra na trilha antes de abrir a impressão (R-227)", async () => {
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
    montar();
    const botao = await screen.findByRole("button", { name: "Exportar ficha" });
    await waitFor(() => expect(botao).toBeEnabled());
    fireEvent.click(botao);
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    esperarRegistroAntesDe(imprimir, "ficha_do_colaborador", ID);
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    imprimir.mockRestore();
  });

  it("Exportar ficha sem registro na trilha: não imprime e avisa (R-227)", async () => {
    falharORegistroDaExportacao();
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
    montar();
    const botao = await screen.findByRole("button", { name: "Exportar ficha" });
    await waitFor(() => expect(botao).toBeEnabled());
    fireEvent.click(botao);
    expect(
      await screen.findByText(MENSAGEM_EXPORTACAO_NAO_REGISTRADA),
    ).toBeInTheDocument();
    expect(imprimir).not.toHaveBeenCalled();
    imprimir.mockRestore();
  });

  it("E-mail, Telefone, Tempo de casa e Carga horária e escala", async () => {
    montar();
    const faixa = await screen.findByRole("list", {
      name: "Resumo do colaborador",
    });
    await waitFor(() =>
      expect(faixa).toHaveTextContent("maria.teste@example.test"),
    );
    expect(faixa).toHaveTextContent("(11) 99999-8888");
    expect(faixa).toHaveTextContent("Tempo de casa2 anos e 10 meses");
    expect(faixa).toHaveTextContent("Carga horária e escala44h semanais · 5x2");
    // E-mail longo fica numa linha, com o endereço inteiro na dica.
    expect(within(faixa).getByText("maria.teste@example.test")).toHaveAttribute(
      "title",
      "maria.teste@example.test",
    );
  });

  it("Portal: com e-mail, não convidada; o convite abre a janela e envia", async () => {
    const maria = {
      colaboradorId: ID,
      nome: "Maria Teste Santos",
      cargo: "Analista de RH",
      departamento: null,
      email: "maria.teste@example.test",
      situacao: "nao_convidado" as const,
      convidadoEm: null,
      expiraEm: null,
    };
    portal.obterConviteDaPessoa.mockResolvedValue(maria);
    portal.obterConvites.mockResolvedValue({
      resumo: {
        ativos: 2,
        comEmail: 2,
        semEmail: 0,
        noPortal: 0,
        prontos: 2,
        convidados: 0,
      },
      pessoas: [
        maria,
        {
          ...maria,
          colaboradorId: "outra",
          nome: "Outra Pessoa",
          email: "outra@example.test",
        },
      ],
    });
    portal.enviarConvites.mockResolvedValue({ enviados: 2, resultados: [] });
    montar();
    const regiaoPortal = await screen.findByRole("region", {
      name: "Portal do colaborador",
    });
    // T216 — o selo do portal é o status padrão (neutro).
    expect(
      (await within(regiaoPortal).findByText("Não convidada")).closest(
        ".evolli-badge",
      ),
    ).toHaveClass("evolli-badge--neutral");
    expect(
      within(regiaoPortal).getByText(
        "A Maria ainda não tem acesso. Envie o convite para ela criar a conta.",
      ),
    ).toBeInTheDocument();
    const botao = within(regiaoPortal).getByRole("button", {
      name: "Enviar convite",
    });
    expect(botao).not.toHaveAttribute("aria-disabled");
    fireEvent.click(botao);
    const janela = await screen.findByRole("dialog", {
      name: "Convidar Maria para o Portal",
    });
    expect(
      await within(janela).findByText("maria.teste@example.test"),
    ).toBeInTheDocument();
    expect(
      within(janela).getByText("Aproveitar e convidar mais 1 pessoa"),
    ).toBeInTheDocument();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Enviar 2 convites" }),
    );
    await waitFor(() =>
      expect(portal.enviarConvites).toHaveBeenCalledWith([ID, "outra"]),
    );
  });

  it("Portal: já no Portal, sem convite", async () => {
    portal.obterConviteDaPessoa.mockResolvedValue({
      colaboradorId: ID,
      nome: "Maria Teste Santos",
      cargo: null,
      departamento: null,
      email: "maria.teste@example.test",
      situacao: "no_portal",
      convidadoEm: null,
      expiraEm: null,
      contaCriadaEm: "2026-11-30T13:00:00Z",
      ultimoAcessoEm: null,
    });
    montar();
    const regiao = await screen.findByRole("region", {
      name: "Portal do colaborador",
    });
    expect(await within(regiao).findByText("Conta ativa")).toBeInTheDocument();
    expect(
      within(regiao).getByText(
        "Criou a conta em 30/11/2026 · ainda sem acesso",
      ),
    ).toBeInTheDocument();
    expect(
      within(regiao).queryByRole("button", { name: /convite/ }),
    ).toBeNull();
    // Já no Portal: o grupo "Portal do colaborador" some do menu ⋯.
    const menu = await abrirMenu();
    expect(menu).not.toHaveTextContent("Portal do colaborador");
    expect(
      within(menu).queryByRole("menuitem", { name: /convite do portal/ }),
    ).toBeNull();
  });

  it("Portal: convite enviado, com data, e-mail e prazo (faixa e menu)", async () => {
    const expiraEm = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 - 60_000);
    portal.obterConviteDaPessoa.mockResolvedValue({
      colaboradorId: ID,
      nome: "Maria Teste Santos",
      cargo: null,
      departamento: null,
      email: "maria.teste@example.test",
      situacao: "convidado",
      convidadoEm: "2026-11-28T12:00:00Z",
      expiraEm: expiraEm.toISOString(),
    });
    montar();
    const regiao = await screen.findByRole("region", {
      name: "Portal do colaborador",
    });
    expect(
      await within(regiao).findByText(
        "Enviado em 28/11/2026 para maria.teste@example.test · expira em 3 dias",
      ),
    ).toBeInTheDocument();
    // D-31 — selo "Convite enviado", na variante de atenção.
    expect(
      within(regiao).getByText("Convite enviado").closest(".evolli-badge"),
    ).toHaveClass("evolli-badge--warning");
    const menu = await abrirMenu();
    // D-32 — "Reenviar convite", com o prazo na ajuda.
    const item = within(menu).getByRole("menuitem", {
      name: /Reenviar convite/,
    });
    expect(item).toHaveTextContent("Expira em 3 dias");
    expect(item).not.toHaveTextContent("Reenviar convite do portal");
  });

  it("Portal: sem e-mail, Adicionar e-mail leva à edição", async () => {
    prepararServidor({ comEmail: false });
    const { onEditar } = montar();
    const regiaoPortal = await screen.findByRole("region", {
      name: "Portal do colaborador",
    });
    expect(
      (await within(regiaoPortal).findByText("Sem e-mail")).closest(
        ".evolli-badge",
      ),
    ).toHaveClass("evolli-badge--danger");
    expect(
      within(regiaoPortal).getByText(
        "Cadastre um e-mail para poder enviar o convite do portal.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      within(regiaoPortal).getByRole("button", { name: "Adicionar e-mail" }),
    );
    expect(onEditar).toHaveBeenCalledWith("dados-basicos");
  });

  it("as nove abas, na ordem da referência", async () => {
    const { onTrocarAba } = montar();
    const abas = within(
      await screen.findByRole("tablist", { name: "Seções da ficha" }),
    ).getAllByRole("tab");
    expect(abas.map((a) => a.textContent)).toEqual([
      "Dados do colaborador",
      "Salários",
      "Férias e ausências",
      "Escala",
      "Benefícios",
      "Pesquisas",
      "Documentos",
      "Desenvolvimento",
      "Comentários",
    ]);
    expect(abas[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.click(abas[6]!);
    expect(onTrocarAba).toHaveBeenCalledWith("documentos");
  });
});

describe("T215 — ficha: aba Dados do colaborador", () => {
  it("os quatro cartões, com os dados gravados", async () => {
    montar();
    await waitFor(() =>
      expect(cartao("Dados profissionais")).toHaveTextContent("Pessoas"),
    );
    const prof = cartao("Dados profissionais");
    expect(prof).toHaveTextContent("Área, nível e liderança");
    expect(prof).toHaveTextContent("DepartamentoPessoas");
    expect(prof).toHaveTextContent("NívelPleno");
    await waitFor(() =>
      expect(prof).toHaveTextContent("Gestor diretoGestora Teste"),
    );
    expect(prof).toHaveTextContent("UnidadeMatriz");
    expect(prof).toHaveTextContent("Centro de custoAdministrativo");

    const pessoais = cartao("Dados pessoais");
    expect(pessoais).toHaveTextContent("Documentos e informações civis");
    expect(pessoais).toHaveTextContent("Nome completoMaria Teste Santos");
    expect(pessoais).toHaveTextContent("CPF529.982.247-25");
    expect(pessoais).toHaveTextContent("RG12.345.678-9");
    expect(pessoais).toHaveTextContent("Nascimento10/05/199036 anos");
    expect(pessoais).toHaveTextContent("GêneroFeminino");
    expect(pessoais).toHaveTextContent("Estado civilCasado(a)");

    const endereco = cartao("Endereço");
    expect(endereco).toHaveTextContent("Residência para correspondências");
    expect(endereco).toHaveTextContent("LogradouroAv. Teste, 1000");
    expect(endereco).toHaveTextContent("ComplementoSala 501");
    expect(endereco).toHaveTextContent("CEP01310-100");
    expect(endereco).toHaveTextContent("Cidade/UFSão Paulo - SP");

    const emergencia = cartao("Contato de emergência");
    expect(emergencia).toHaveTextContent("Acionado em caso de urgência");
    expect(emergencia).toHaveTextContent("NomeJoão Teste");
    expect(emergencia).toHaveTextContent("Telefone(11) 98888-7777");
  });

  it("campo vazio: o traço fica apagado, sem o peso do valor", async () => {
    const atual = await vi.mocked(consultarDadosPessoaisDoColaborador)(ID);
    vi.mocked(consultarDadosPessoaisDoColaborador).mockResolvedValue({
      ...atual,
      perfilPessoal: { ...atual.perfilPessoal!, rg: null },
    } as never);
    montar();
    const pessoais = await screen.findByRole("region", {
      name: "Dados pessoais",
    });
    await waitFor(() => expect(pessoais).toHaveTextContent("RG—"));
    expect(within(pessoais).getByText("—")).toHaveClass(
      "ficha-ref__campo-valor--vazio",
    );
    expect(within(pessoais).getByText("Maria Teste Santos")).not.toHaveClass(
      "ficha-ref__campo-valor--vazio",
    );
  });

  it("cada Editar leva à seção certa; sem permissão, nenhum Editar", async () => {
    const { onEditar } = montar();
    await waitFor(() =>
      expect(cartao("Dados profissionais")).toHaveTextContent("Pessoas"),
    );
    const esperado = [
      ["Dados profissionais", "dados-profissionais"],
      ["Dados pessoais", "dados-basicos"],
      ["Endereço", "endereco"],
      ["Contato de emergência", "dados-basicos"],
    ] as const;
    for (const [titulo, secao] of esperado) {
      fireEvent.click(
        within(cartao(titulo)).getByRole("button", { name: "Editar" }),
      );
      expect(onEditar).toHaveBeenLastCalledWith(secao);
    }
  });

  it("quem só lê não vê Editar nem Editar colaborador", async () => {
    montar({ podeEditar: false });
    await screen.findByRole("heading", {
      level: 1,
      name: "Maria Teste Santos",
    });
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Editar colaborador" }),
    ).toBeNull();
  });
});

describe("T215 — ficha: Mais ações", () => {
  it("grupos Portal do colaborador e Colaborador", async () => {
    montar();
    await screen.findByText("Analista de RH");
    const menu = await abrirMenu();
    expect(menu).toHaveTextContent("Portal do colaborador");
    expect(menu).toHaveTextContent("Colaborador");
    const itens = within(menu)
      .getAllByRole("menuitem")
      .map((i) => i.textContent);
    expect(itens).toEqual([
      "Enviar convite do portalEla ainda não tem acesso",
      "Registrar ausência",
      "Alterar statusAtivo, férias, afastado…",
      "Desligar colaborador",
      "Desativar colaborador",
    ]);
  });

  it("Desligar: pergunta a data e registra o desligamento", async () => {
    montar();
    await screen.findByText("Analista de RH");
    const menu = await abrirMenu();
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Desligar colaborador" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Desligar Maria Teste Santos?",
    });
    expect(
      within(janela).getByText(
        "Ela sai da lista de ativos. O histórico continua guardado na aba Desligados.",
      ),
    ).toBeInTheDocument();
    expect(within(janela).getByLabelText("Data do desligamento")).toHaveValue(
      HOJE,
    );
    fireEvent.click(
      within(janela).getByRole("button", { name: "Desligar colaborador" }),
    );
    await waitFor(() =>
      expect(registrarMovimentacao).toHaveBeenCalledWith({
        vinculoId: "v-1",
        tipo: "desligamento",
        motivoCodigo: "encerramento_de_vinculo",
        vigenciaInicio: HOJE,
      }),
    );
    await waitFor(() =>
      expect(efetivarMovimentacao).toHaveBeenCalledWith("mov-1"),
    );
  });

  it("Desligar: a ficha passa a Desligado na hora, com o último cargo e os dados bloqueados", async () => {
    montar();
    await screen.findByText("Analista de RH");
    const vinculos = await listarVinculosDoColaborador(ID);
    const alocacoes = await listarAlocacoesVinculo("v-1");
    const menu = await abrirMenu();
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Desligar colaborador" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Desligar Maria Teste Santos?",
    });
    // O servidor encerra o vínculo, fecha a lotação e bloqueia os dados.
    vi.mocked(listarVinculosDoColaborador).mockResolvedValue(
      vinculos.map((v) => ({
        ...v,
        situacao: "encerrado",
        dataDesligamento: HOJE,
      })) as never,
    );
    vi.mocked(listarAlocacoesVinculo).mockResolvedValue(
      alocacoes.map((a) => ({ ...a, vigenteAte: HOJE })) as never,
    );
    vi.mocked(consultarDadosPessoaisDoColaborador).mockResolvedValue({
      colaboradorId: ID,
      empresaId: EMPRESA,
      situacao: "bloqueado",
      perfilPessoal: null,
      endereco: null,
    } as never);
    fireEvent.click(
      within(janela).getByRole("button", { name: "Desligar colaborador" }),
    );
    expect(await screen.findByText("Desligado")).toBeInTheDocument();
    expect(screen.queryByText("Ativo")).toBeNull();
    expect(screen.getAllByText("Analista de RH").length).toBeGreaterThan(0);
    expect(
      await screen.findByText(/bloqueados depois do desligamento/),
    ).toBeInTheDocument();
  });

  it("Em admissão: o aviso e Efetivar admissão (também por Alterar status › Ativo)", async () => {
    const contrato = await consultarContratoDoColaborador(ID);
    vi.mocked(consultarContratoDoColaborador).mockResolvedValue({
      ...contrato,
      vinculo: {
        ...contrato.vinculo!,
        situacao: "previsto",
        dataAdmissao: "2026-11-03",
      },
    } as never);
    const vinculos = await listarVinculosDoColaborador(ID);
    vi.mocked(listarVinculosDoColaborador).mockResolvedValue(
      vinculos.map((v) => ({
        ...v,
        situacao: "previsto",
        dataAdmissao: "2026-11-03",
      })) as never,
    );
    vi.mocked(listarMovimentacoes).mockResolvedValue({
      itens: [
        {
          id: "adm-1",
          tipo: "admissao",
          status: "solicitada",
          vinculoId: "v-1",
        },
      ],
    } as never);
    montar();
    const aviso = await screen.findByRole("region", {
      name: "Admissão aguardando efetivação",
    });
    expect(aviso).toHaveTextContent(
      "A admissão foi registrada com início em 03/11/2026. Efetive quando a pessoa começar: o status passa a Ativo e o cadastro entra nas listas, na escala e nos benefícios.",
    );
    fireEvent.click(
      within(aviso).getByRole("button", { name: "Efetivar admissão" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Efetivar a admissão de Maria Teste Santos?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Efetivar admissão" }),
    );
    await waitFor(() =>
      expect(listarMovimentacoes).toHaveBeenCalledWith({
        vinculoId: "v-1",
        tipo: "admissao",
      }),
    );
    await waitFor(() =>
      expect(efetivarMovimentacao).toHaveBeenCalledWith("adm-1"),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Admissão efetivada.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
    // A ficha relê o vínculo e a lotação (sem recarregar a página).
    await waitFor(() =>
      expect(
        vi.mocked(listarAlocacoesVinculo).mock.calls.length,
      ).toBeGreaterThan(1),
    );
    expect(
      vi.mocked(listarVinculosDoColaborador).mock.calls.length,
    ).toBeGreaterThan(1);
  });

  it("Desligar: se a efetivação falhar, a movimentação é cancelada; data futura não", async () => {
    vi.mocked(efetivarMovimentacao).mockRejectedValueOnce(new Error("409"));
    montar();
    await screen.findByText("Analista de RH");
    const menu = await abrirMenu();
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Desligar colaborador" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Desligar Maria Teste Santos?",
    });
    fireEvent.change(within(janela).getByLabelText("Data do desligamento"), {
      target: { value: "2026-12-10" },
    });
    expect(
      within(janela).getByRole("button", { name: "Desligar colaborador" }),
    ).toBeDisabled();
    fireEvent.change(within(janela).getByLabelText("Data do desligamento"), {
      target: { value: HOJE },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Desligar colaborador" }),
    );
    await waitFor(() =>
      expect(cancelarMovimentacao).toHaveBeenCalledWith("mov-1"),
    );
    expect(
      await screen.findByText(/Não foi possível desligar/),
    ).toBeInTheDocument();
  });

  it("desligado: dados bloqueados explicados, sem editar dados pessoais nem adicionar e-mail", async () => {
    const contrato = await consultarContratoDoColaborador(ID);
    vi.mocked(consultarContratoDoColaborador).mockResolvedValue({
      ...contrato,
      vinculo: {
        ...contrato.vinculo!,
        situacao: "encerrado",
        dataDesligamento: "2026-10-31",
      },
    } as never);
    const vinculos = await listarVinculosDoColaborador(ID);
    vi.mocked(listarVinculosDoColaborador).mockResolvedValue(
      vinculos.map((v) => ({
        ...v,
        situacao: "encerrado",
        dataDesligamento: "2026-10-31",
      })) as never,
    );
    vi.mocked(consultarDadosPessoaisDoColaborador).mockResolvedValue({
      colaboradorId: ID,
      empresaId: EMPRESA,
      situacao: "bloqueado",
      perfilPessoal: null,
      endereco: null,
    } as never);
    vi.mocked(consultarContatosDoColaborador).mockResolvedValue({
      colaboradorId: ID,
      empresaId: EMPRESA,
      situacao: "bloqueado",
      contatos: null,
    } as never);
    montar();
    const pessoais = await screen.findByRole("region", {
      name: "Dados pessoais",
    });
    expect(await within(pessoais).findByRole("note")).toHaveTextContent(
      "bloqueados depois do desligamento",
    );
    expect(
      within(pessoais).queryByRole("button", { name: /Editar/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Adicionar e-mail/ }),
    ).toBeNull();
    // Depois da saída não há ausência nova a registrar.
    const menu = await abrirMenu();
    expect(
      within(menu).getByRole("menuitem", { name: "Registrar ausência" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("Desativar: confirma e desativa (nada é apagado)", async () => {
    montar();
    await screen.findByText("Analista de RH");
    const menu = await abrirMenu();
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Desativar colaborador" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Desativar Maria Teste Santos?",
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(desativarColaborador).toHaveBeenCalledWith(ID));
    expect(
      await screen.findByText("Inativo", { selector: "span" }),
    ).toBeInTheDocument();
  });
});

describe("T215 — desligado: abas só leitura", () => {
  it("Escala sem Definir escala", async () => {
    const vinculos = await listarVinculosDoColaborador(ID);
    vi.mocked(listarVinculosDoColaborador).mockResolvedValue(
      vinculos.map((v) => ({
        ...v,
        situacao: "encerrado",
        dataDesligamento: "2026-10-31",
      })) as never,
    );
    vi.mocked(consultarEscalas).mockResolvedValue({
      colaboradorId: ID,
      empresaId: EMPRESA,
      vinculo: { dataAdmissao: "2024-01-01", situacao: "encerrado" },
      escalaDoCadastro: null,
      escalas: [],
    } as never);
    montar({ aba: "escala", podeOperarEscala: true } as never);
    expect(await screen.findByText(/ainda não tem escala/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Definir escala" })).toBeNull();
  });
});

describe("T215 — cabeçalho com a escala da ficha", () => {
  it("a escala vigente definida na ficha vale no lugar da do contrato", async () => {
    vi.mocked(consultarEscalas).mockResolvedValue({
      colaboradorId: ID,
      empresaId: EMPRESA,
      vinculo: { dataAdmissao: "2024-01-01", situacao: "ativo" },
      escalaDoCadastro: "5x2",
      escalas: [
        {
          id: "e1",
          modelo: "6x1",
          turno: null,
          turnoNoite: null,
          folgaSemanal: 7,
          diasTrabalho: [],
          inicioCiclo: null,
          vigenciaInicio: "2024-02-01",
          vigenciaFim: null,
          definidaEm: "2024-02-01T12:00:00.000Z",
          definidaPor: null,
        },
      ],
    });
    montar();
    const faixa = await screen.findByRole("list", {
      name: "Resumo do colaborador",
    });
    await waitFor(() =>
      expect(faixa).toHaveTextContent(
        "Carga horária e escala44h semanais · 6x1",
      ),
    );
    expect(consultarEscalas).toHaveBeenCalledWith(ID);
  });

  it("sem escala na ficha (ou sem acesso a ela), fica a do contrato", async () => {
    vi.mocked(consultarEscalas).mockRejectedValue(new Error("403"));
    montar();
    const faixa = await screen.findByRole("list", {
      name: "Resumo do colaborador",
    });
    await waitFor(() =>
      expect(faixa).toHaveTextContent(
        "Carga horária e escala44h semanais · 5x2",
      ),
    );
  });
});

describe("T216 — ficha: aba Pesquisas", () => {
  it("RH e DP veem as pesquisas respondidas da pessoa", async () => {
    vi.mocked(pesquisasDoColaborador).mockResolvedValue([]);
    montar({ aba: "pesquisas" });
    expect(
      await screen.findByRole("heading", { name: "Pesquisas respondidas" }),
    ).toBeInTheDocument();
    expect(pesquisasDoColaborador).toHaveBeenCalledWith(ID);
    expect(screen.queryByText(/próximas versões/)).toBeNull();
  });

  it("quem só lê a ficha não consulta as respostas", async () => {
    montar({ aba: "pesquisas", podeEditar: false });
    expect(
      await screen.findByText(
        "As respostas de pesquisas ficam visíveis só para o RH e o DP.",
      ),
    ).toBeInTheDocument();
    expect(pesquisasDoColaborador).not.toHaveBeenCalled();
  });
});

describe("T218 — ficha: aba Desenvolvimento", () => {
  it("mostra o PDI da pessoa no lugar do aviso de próximas versões", async () => {
    vi.mocked(pdisDoColaborador).mockResolvedValue({
      colaborador: {
        id: ID,
        nome: "Pessoa",
        primeiroNome: "Pessoa",
        ativo: true,
      },
      atual: null,
      ultimoTerminoEm: null,
      historico: [],
      podeCriar: true,
    });
    montar({ aba: "desenvolvimento" });
    expect(
      await screen.findByRole("heading", { name: /não tem PDI em andamento/ }),
    ).toBeInTheDocument();
    expect(pdisDoColaborador).toHaveBeenCalledWith(ID);
    expect(screen.queryByText(/próximas versões/)).toBeNull();
  });

  const fichaComPdi = (estado: "em_andamento" | "concluido" | null) =>
    ({
      colaborador: {
        id: ID,
        nome: "Pessoa",
        primeiroNome: "Pessoa",
        ativo: true,
      },
      atual: estado ? { id: "pdi-1", estado, titulo: "Plano" } : null,
      ultimoTerminoEm: null,
      historico: [],
      podeCriar: true,
    }) as never;

  async function abrirDesligar() {
    const botao = await screen.findByRole("button", { name: "Mais ações" });
    fireEvent.keyDown(botao, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Desligar colaborador" }),
    );
    return screen.findByRole("dialog", { name: /^Desligar / });
  }

  it("P3-06: a janela de desligar avisa que o PDI em andamento será cancelado", async () => {
    vi.mocked(pdisDoColaborador).mockResolvedValue(fichaComPdi("em_andamento"));
    montar();
    await screen.findByText("Analista de RH");
    const janela = await abrirDesligar();
    expect(
      await within(janela).findByText(
        /O PDI em andamento será cancelado e fica no histórico/,
      ),
    ).toBeInTheDocument();
  });

  it("P3-06: sem PDI em andamento, a janela não fala de PDI", async () => {
    vi.mocked(pdisDoColaborador).mockResolvedValue(fichaComPdi(null));
    montar();
    await screen.findByText("Analista de RH");
    const janela = await abrirDesligar();
    await waitFor(() => expect(pdisDoColaborador).toHaveBeenCalled());
    expect(within(janela).queryByText(/PDI em andamento/)).toBeNull();
  });

  it("P3-05: desligar com a aba aberta recarrega os PDIs", async () => {
    vi.mocked(pdisDoColaborador).mockResolvedValue(fichaComPdi(null));
    montar({ aba: "desenvolvimento" });
    await screen.findByRole("heading", { name: /não tem PDI em andamento/ });
    const vinculos = await listarVinculosDoColaborador(ID);
    const janela = await abrirDesligar();
    vi.mocked(listarVinculosDoColaborador).mockResolvedValue(
      vinculos.map((v) => ({
        ...v,
        situacao: "encerrado",
        dataDesligamento: HOJE,
      })) as never,
    );
    vi.mocked(pdisDoColaborador).mockClear();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Desligar colaborador" }),
    );
    expect(await screen.findByText("Desligado")).toBeInTheDocument();
    await waitFor(() => expect(pdisDoColaborador).toHaveBeenCalledWith(ID));
  });

  it("outra aba não consulta os PDIs", async () => {
    montar({ aba: "dados" });
    await screen.findAllByText(/Dados/);
    expect(pdisDoColaborador).not.toHaveBeenCalled();
  });
});

describe("T217 — ficha: aba Documentos", () => {
  const documento = (id: string, enviadoEm: string) => ({
    id,
    categoria: "rg" as const,
    nome: null,
    nomeArquivo: `${id}.pdf`,
    enviadoPor: { nome: "Ana Souza", papel: "rh" },
    estado: "aprovado" as const,
    formato: "pdf" as const,
    tamanhoBytes: 1024,
    versao: 1,
    enviadoEm,
    verificadoEm: enviadoEm,
  });

  it("a aba mostra o contador de documentos, mesmo antes de ser aberta (R3-06)", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      documento("a", "2026-11-20T10:00:00.000Z"),
      documento("b", "2026-11-21T10:00:00.000Z"),
    ]);
    montar();
    const aba = await screen.findByRole("tab", { name: /Documentos/ });
    await waitFor(() =>
      expect(aba).toHaveTextContent("Documentos2 documentos"),
    );
    expect(aba).not.toHaveTextContent(/arquivos?/);
    expect(within(aba).getByText("2")).toHaveClass("ficha-ref__aba-contagem");
  });

  it("R3-06: um só documento, no singular", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      documento("a", "2026-11-20T10:00:00.000Z"),
    ]);
    montar();
    const aba = await screen.findByRole("tab", { name: /Documentos/ });
    await waitFor(() => expect(aba).toHaveTextContent("Documentos1 documento"));
    expect(aba).not.toHaveTextContent(/documentos$/);
  });

  it("R3-06: o nome acessível da aba diz quantos documentos", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      documento("a", "2026-11-20T10:00:00.000Z"),
      documento("b", "2026-11-21T10:00:00.000Z"),
      documento("c", "2026-11-22T10:00:00.000Z"),
    ]);
    montar();
    expect(
      await screen.findByRole("tab", { name: /^Documentos\s*3\s+documentos$/ }),
    ).toBeInTheDocument();
  });

  it("sem arquivos (ou sem acesso à lista): sem contador", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([]);
    montar();
    const aba = await screen.findByRole("tab", { name: /Documentos/ });
    await waitFor(() =>
      expect(listarDocumentosDoColaborador).toHaveBeenCalled(),
    );
    expect(aba.textContent).toBe("Documentos");
  });

  it("a aba é a tabela do que foi enviado; Enviar documento abre a edição na seção Documentos", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      documento("a", "2026-11-20T10:00:00.000Z"),
    ]);
    const { onEditar } = montar({ aba: "documentos" });
    expect(
      await screen.findByRole("table", { name: "Documentos enviados" }),
    ).toBeInTheDocument();
    expect(screen.getByText("a.pdf")).toBeInTheDocument();
    expect(screen.queryByText(/de 5 anexados/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Enviar documento" }));
    expect(onEditar).toHaveBeenCalledWith("documentos");
  });

  it("colaborador desligado: documentos continuam editáveis", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      documento("a", "2026-11-20T10:00:00.000Z"),
    ]);
    const vinculos = await listarVinculosDoColaborador(ID);
    vi.mocked(listarVinculosDoColaborador).mockResolvedValue(
      vinculos.map((v) => ({
        ...v,
        situacao: "encerrado",
        dataDesligamento: "2026-10-31",
      })) as never,
    );
    montar({ aba: "documentos" });
    expect(await screen.findByText("Desligado")).toBeInTheDocument();
    await screen.findByText("a.pdf");
    expect(
      screen.getByRole("button", { name: "Enviar documento" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Baixar RG" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Mais ações: RG" }),
    ).toBeInTheDocument();
  });
});

describe("T219 — ficha: aba Comentários", () => {
  it("RH e DP veem a aba com o compositor; quem não é só o aviso", async () => {
    vi.mocked(servicoDeComentariosDoServidor.listar).mockResolvedValue({
      itens: [],
      total: 0,
      pagina: 1,
      porPagina: 30,
      autorAtual: { nome: "Ana Sintética", iniciais: "AS", fotoVersao: null },
    });
    montar({ aba: "comentarios" });
    expect(
      await screen.findByRole("textbox", { name: "Novo comentário" }),
    ).toBeInTheDocument();
    expect(servicoDeComentariosDoServidor.listar).toHaveBeenCalledWith(ID);
    expect(screen.queryByText(/próximas versões/)).toBeNull();
  });

  it("sem perfil de RH ou DP, nada é consultado", async () => {
    montar({ aba: "comentarios", podeEditar: false });
    expect(
      await screen.findByText(
        "Os comentários ficam visíveis só para o RH e o DP.",
      ),
    ).toBeInTheDocument();
    expect(servicoDeComentariosDoServidor.listar).not.toHaveBeenCalled();
  });
});

describe("T219 — barra de abas em telas estreitas (notebook e celular)", () => {
  /** Simula a faixa com 600 px visíveis e 1.000 px de abas. */
  function faixaQueNaoCabe(lista: HTMLElement) {
    Object.defineProperty(lista, "clientWidth", {
      configurable: true,
      value: 600,
    });
    Object.defineProperty(lista, "scrollWidth", {
      configurable: true,
      value: 1000,
    });
  }

  it("com abas fora da vista, seta e esmaecido do lado delas; rolar mostra a outra seta", async () => {
    montar();
    const lista = await screen.findByRole("tablist", {
      name: "Seções da ficha",
    });
    expect(
      screen.queryByRole("button", { name: "Ver próximas abas" }),
    ).toBeNull();
    faixaQueNaoCabe(lista);
    fireEvent(window, new Event("resize"));
    const proximas = await screen.findByRole("button", {
      name: "Ver próximas abas",
    });
    expect(lista.parentElement).toHaveClass("ficha-ref__abas-faixa--depois");
    expect(
      screen.queryByRole("button", { name: "Ver abas anteriores" }),
    ).toBeNull();
    fireEvent.click(proximas);
    expect(lista.scrollLeft).toBeGreaterThan(0);
    lista.scrollLeft = 400;
    fireEvent.scroll(lista);
    expect(
      await screen.findByRole("button", { name: "Ver abas anteriores" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Ver próximas abas" }),
    ).toBeNull();
    expect(lista.parentElement).toHaveClass("ficha-ref__abas-faixa--antes");
  });

  it("a aba atual é rolada para a área visível (a última, Comentários)", async () => {
    vi.mocked(servicoDeComentariosDoServidor.listar).mockReturnValue(
      new Promise(() => {}),
    );
    const largura = vi
      .spyOn(HTMLElement.prototype, "offsetWidth", "get")
      .mockReturnValue(120);
    const esquerda = vi
      .spyOn(HTMLElement.prototype, "offsetLeft", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.getAttribute("aria-selected") === "true" ? 880 : 0;
      });
    const cliente = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(600);
    try {
      montar({ aba: "comentarios" });
      const lista = await screen.findByRole("tablist", {
        name: "Seções da ficha",
      });
      // 880 + 120 + 72 de folga (além da seta e do esmaecido) - 600 visíveis.
      expect(lista.scrollLeft).toBe(472);
    } finally {
      largura.mockRestore();
      esquerda.mockRestore();
      cliente.mockRestore();
    }
  });

  it("teclado: setas, Home e End trocam de aba e levam o foco", async () => {
    const { onTrocarAba } = montar();
    const lista = await screen.findByRole("tablist", {
      name: "Seções da ficha",
    });
    const abas = within(lista).getAllByRole("tab");
    fireEvent.keyDown(abas[0]!, { key: "ArrowRight" });
    expect(onTrocarAba).toHaveBeenLastCalledWith("salarios");
    expect(abas[1]).toHaveFocus();
    fireEvent.keyDown(abas[0]!, { key: "End" });
    expect(onTrocarAba).toHaveBeenLastCalledWith("comentarios");
    expect(abas[8]).toHaveFocus();
    fireEvent.keyDown(abas[0]!, { key: "ArrowLeft" });
    expect(onTrocarAba).toHaveBeenLastCalledWith("comentarios");
  });
});

describe("T219 — barra de abas: CSS por espaço disponível (P-02, P-04)", () => {
  const css = readFileSync(
    "src/screens/pessoas/ficha/FichaDoColaborador.css",
    "utf8",
  ).replace(/\r\n/g, "\n");
  /** Corpo de um bloco `@container`/`@media` pelo cabeçalho exato. */
  function bloco(cabecalho: string): string {
    const i = css.indexOf(cabecalho);
    if (i < 0) return "";
    let nivel = 0;
    for (let j = css.indexOf("{", i); j < css.length; j++) {
      if (css[j] === "{") nivel++;
      if (css[j] === "}" && --nivel === 0) return css.slice(i, j + 1);
    }
    return "";
  }

  it("a faixa é um contêiner de largura; a compactação segue o espaço, não a tela", () => {
    expect(css).toMatch(
      /\.ficha-ref__abas-faixa \{[^}]*container: abas-da-ficha \/ inline-size;/,
    );
    expect(css).not.toMatch(/@media \(max-width: 96rem\)/);
  });

  it("1ª faixa (até 74rem): espaço e fonte menores, ícones mantidos", () => {
    const b = bloco("@container abas-da-ficha (max-width: 74rem)");
    expect(b).toMatch(/\.ficha-ref__abas \{[^}]*gap: var\(--space-xs\)/);
    expect(b).toMatch(
      /\.ficha-ref__aba \{[^}]*gap: var\(--space-xxs\);[^}]*font-size: var\(--text-caption\)/,
    );
    expect(b).not.toMatch(/display: none/);
  });

  it("2ª faixa (até 65.5rem): sem os ícones das abas, que são decorativos", () => {
    const b = bloco("@container abas-da-ficha (max-width: 65.5rem)");
    expect(b).toMatch(/\.ficha-ref__aba > svg \{[^}]*display: none/);
  });

  it("P-04: no celular, as setas têm alvo de toque de 44 px", () => {
    const b = bloco("@media (max-width: 47.99rem)");
    expect(b).toMatch(
      /\.ficha-ref__abas-seta \{[^}]*width: var\(--touch-target\);[^}]*height: var\(--touch-target\)/,
    );
  });
});
