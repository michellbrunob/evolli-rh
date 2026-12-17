import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { assentar, it } from "../../test/itAssentado";
import * as api from "../../api/portalClient";
import * as usuarios from "../../api/usersClient";
import {
  indicadoresDoSalario,
  itensDoCadastro,
  MeusDadosPortal,
  variacao,
} from "./MeusDadosPortal";
import { consumirSecaoPedida } from "./navegacaoDeMeusDados";
import { abaDaRota, telaDaRota } from "./telasDoPortal";
import { comPortal, contextoFalso, DADOS_SINTETICOS } from "./testeDoPortalB";

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  obterDados: vi.fn(),
  cancelarAlteracao: vi.fn(),
  listarMeusPedidos: vi.fn(),
  listarDocumentos: vi.fn(),
  fazerPedido: vi.fn(),
  cancelarMeuPedido: vi.fn(),
  anexarDocumento: vi.fn(),
}));
vi.mock("../../api/usersClient", async (original) => ({
  ...(await original<typeof import("../../api/usersClient")>()),
  obterUsuarioAtual: vi.fn(),
}));

const obterDados = vi.mocked(api.obterDados);
const cancelarAlteracao = vi.mocked(api.cancelarAlteracao);
const listarMeusPedidos = vi.mocked(api.listarMeusPedidos);
const listarDocumentos = vi.mocked(api.listarDocumentos);
const fazerPedido = vi.mocked(api.fazerPedido);
const cancelarMeuPedido = vi.mocked(api.cancelarMeuPedido);
const anexarDocumento = vi.mocked(api.anexarDocumento);
const obterUsuarioAtual = vi.mocked(usuarios.obterUsuarioAtual);

const PEDIDO: api.PedidoAoRh = {
  id: "ped-1",
  tipo: "conta_bancaria",
  situacao: "pendente",
  conteudo: { banco: "Banco Sintético", tipo: "corrente" },
  colaborador: { id: "c1", nome: "Ana" },
  documentoId: null,
  pedidoEm: "2026-12-01T12:00:00.000Z",
  decididoEm: null,
  motivoRecusa: null,
};

function abrir(hash = "#/portal/dados", contexto = contextoFalso()) {
  window.history.replaceState(null, "", `/${hash}`);
  render(comPortal(<MeusDadosPortal />, contexto));
  return contexto;
}

/** T224 — Meus dados (pedidos ao RH; cargo, contrato e salário são do RH). */
describe("MeusDadosPortal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    obterDados.mockResolvedValue(DADOS_SINTETICOS);
    listarMeusPedidos.mockResolvedValue([]);
    listarDocumentos.mockResolvedValue([]);
    obterUsuarioAtual.mockResolvedValue({ fotoVersao: null } as never);
  });
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("mostra o perfil, nome completo, cargo, contratação e o contrato gerenciado pelo RH", async () => {
    abrir();
    // P-06 — sem título visível: a página começa no cartão do perfil (o h1
    // fica só para leitor de tela e para o foco).
    const titulo = screen.getByRole("heading", {
      level: 1,
      name: "Meus dados",
    });
    expect(titulo).toHaveClass("portal-so-leitor");
    expect(
      await screen.findByRole("heading", { level: 2, name: "Dados pessoais" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("529.982.247-25").length).toBeGreaterThan(0);
    expect(screen.getByText("Nome completo")).toBeInTheDocument();
    expect(screen.getAllByText("Ana Sintética Souza").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("Cargo")).toBeInTheDocument();
    // P-11 — Data de contratação e Carga horária ("44h semanais").
    expect(screen.getByText("Data de contratação")).toBeInTheDocument();
    expect(screen.getByText("Carga horária")).toBeInTheDocument();
    expect(screen.getByText("44h semanais")).toBeInTheDocument();
    expect(screen.queryByText("Matrícula")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Para corrigir algo aqui, fale com o RH da sua empresa.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Gerenciado pelo RH")).toBeInTheDocument();
    expect(
      screen.getByText("Analista · Empresa Sintética · desde mar/2024"),
    ).toBeInTheDocument();
    // P-07 — faixa: e-mail de acesso, telefone, CPF e tempo de casa.
    const faixa = document.querySelector(".meus-dados__faixa")!;
    expect(
      within(faixa as HTMLElement).getByText("Telefone"),
    ).toBeInTheDocument();
    // Textos da seção (L.2).
    expect(
      screen.getByText("Você pode atualizar estas informações quando quiser."),
    ).toBeInTheDocument();
    expect(screen.getByText("Telefone pessoal")).toBeInTheDocument();
    expect(
      screen.getByText("Quem avisar se algo acontecer durante o trabalho."),
    ).toBeInTheDocument();
    expect(screen.getByText("Estado")).toBeInTheDocument();
  });

  it("Jornada: o turno da escala (ou a jornada da ficha) vindo da API", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      contrato: {
        ...DADOS_SINTETICOS.contrato!,
        jornada: "Comercial 08h–17h",
      },
    });
    abrir();
    expect(await screen.findByText("Comercial 08h–17h")).toBeInTheDocument();
  });

  it("Editar meus dados navega para a edição", async () => {
    const contexto = abrir();
    fireEvent.click(screen.getByRole("button", { name: "Editar meus dados" }));
    expect(contexto.navegar).toHaveBeenCalledWith("editar-dados");
    await assentar();
  });

  it("pedido pendente de alteração: mostra de/para e cancela", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      pendente: {
        id: "alt-1",
        colaborador: { id: "c1", nome: "Ana" },
        situacao: "pendente",
        mudancas: [{ campo: "estado", rotulo: "UF", de: "SP", para: "RJ" }],
        pedidoEm: "2026-12-01T12:00:00.000Z",
        decididoEm: null,
        motivoRecusa: null,
      },
    });
    cancelarAlteracao.mockResolvedValue(undefined);
    abrir();
    const cartao = (
      await screen.findByText("Alteração aguardando o RH")
    ).closest("section")!;
    expect(within(cartao).getByText("RJ")).toBeInTheDocument();
    fireEvent.click(
      within(cartao).getByRole("button", { name: "Cancelar pedido" }),
    );
    expect(cancelarAlteracao).toHaveBeenCalledWith("alt-1");
    await assentar();
  });

  it("recusa anterior aparece com o motivo", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      ultimaDecidida: {
        id: "alt-2",
        colaborador: { id: "c1", nome: "Ana" },
        situacao: "recusada",
        mudancas: [],
        pedidoEm: "2026-11-01T12:00:00.000Z",
        decididoEm: "2026-11-02T12:00:00.000Z",
        motivoRecusa: "Envie o comprovante.",
      },
    });
    abrir();
    expect(
      await screen.findByText(/foi recusado: Envie o comprovante\./),
    ).toBeInTheDocument();
  });

  it("a aba vem do endereço e vai para ele; contador nas abas", async () => {
    expect(telaDaRota("#/portal/dados?aba=bancarios")).toBe("dados");
    expect(abaDaRota("#/portal/dados?aba=bancarios")).toBe("bancarios");
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      dependentes: [
        {
          id: "d1",
          nome: "Filha Sintética",
          parentesco: "filho",
          dataNascimento: "2015-05-10",
          cpf: null,
        },
      ],
    });
    abrir("#/portal/dados?aba=bancarios");
    expect(
      await screen.findByRole("tab", { name: "Dados bancários" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("tab", { name: "Dependentes 1" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Dados acadêmicos" }));
    expect(window.location.hash).toBe("#/portal/dados?aba=formacao");
  });

  it("o endereço manda na aba: mudar a URL ou Voltar troca a aba", async () => {
    abrir("#/portal/dados?aba=pessoais");
    await screen.findByRole("tab", { name: "Dados pessoais" });
    // Clicar empilha no histórico (Voltar volta à aba anterior).
    fireEvent.click(screen.getByRole("tab", { name: "Salários" }));
    expect(window.location.hash).toBe("#/portal/dados?aba=salarios");
    // Voltar: o navegador muda a URL e avisa.
    act(() => {
      window.history.replaceState(null, "", "/#/portal/dados?aba=pessoais");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByRole("tab", { name: "Dados pessoais" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Mudar a URL à mão.
    act(() => {
      window.history.replaceState(null, "", "/#/portal/dados?aba=bancarios");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(
      screen.getByRole("tab", { name: "Dados bancários" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  it("Documentos é aba de Meus dados, com contador e ?aba=documentos", async () => {
    expect(telaDaRota("#/portal/documentos")).toBe("dados");
    expect(abaDaRota("#/portal/documentos")).toBe("documentos");
    listarDocumentos.mockResolvedValue([
      {
        id: "doc1",
        categoria: "rg",
        nome: null,
        origem: "portal",
        revisao: { situacao: "pendente" },
        nomeArquivo: "rg.pdf",
        formato: "pdf",
        estado: "aguardando_revisao",
        enviadoEm: "2026-11-30T12:00:00Z",
      },
    ]);
    abrir("#/portal/dados?aba=documentos");
    expect(
      await screen.findByRole("tab", { name: "Documentos 1" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      await screen.findByRole("button", { name: /Anexar documento/ }),
    ).toBeInTheDocument();
  });

  it("abas: na ordem certa, acima do conteúdo; Seu cadastro só em Dados pessoais", async () => {
    abrir("#/portal/dados?aba=pessoais");
    const lista = await screen.findByRole("tablist", {
      name: "Seções dos seus dados",
    });
    expect(
      within(lista)
        .getAllByRole("tab")
        .map((t) => t.textContent?.replace(/\d+$/, "")),
    ).toEqual([
      "Dados pessoais",
      "Salários",
      "Dependentes",
      "Dados bancários",
      "Documentos",
      "Dados acadêmicos",
    ]);
    // A barra de abas não fica dentro da coluna com "Seu cadastro".
    expect(lista.closest(".portal-grade")).toBeNull();
    expect(screen.getByText("Seu cadastro")).toBeInTheDocument();
    expect(screen.getByText("Algo errado?")).toBeInTheDocument();
    // Subtítulos curtos nas seções de Dados pessoais.
    expect(
      screen.getByText("Você pode atualizar estas informações quando quiser."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Dados bancários" }));
    expect(screen.queryByText("Seu cadastro")).not.toBeInTheDocument();
    expect(screen.queryByText("Algo errado?")).not.toBeInTheDocument();
  });

  it("Seu cadastro: 1 de 5 itens, 20%, pendentes levam à seção certa", async () => {
    const contexto = abrir();
    const cartao = (await screen.findByText("Seu cadastro")).closest(
      "section",
    )!;
    // "completos" concorda com "itens".
    expect(cartao).toHaveTextContent("1 de 5 itens completos");
    expect(cartao).toHaveTextContent("20%");
    expect(within(cartao).getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
    // Endereço feito: riscado.
    expect(within(cartao).getByText("Endereço").tagName).toBe("S");
    fireEvent.click(
      within(cartao).getByRole("button", { name: /Contato de emergência/ }),
    );
    expect(contexto.navegar).toHaveBeenCalledWith("editar-dados");
    expect(consumirSecaoPedida()).toBe("emergencia");
    fireEvent.click(
      within(cartao).getByRole("button", { name: /Comprovante de endereço/ }),
    );
    // O comprovante abre a aba Documentos (sem sair de Meus dados).
    expect(window.location.hash).toBe("#/portal/dados?aba=documentos");
    expect(screen.getByRole("tab", { name: /^Documentos/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Fora de Dados pessoais, o conteúdo ocupa a largura toda.
    expect(screen.queryByText("Algo errado?")).not.toBeInTheDocument();
    await assentar();
  });

  it("itens do cadastro contam foto e comprovante", () => {
    const itens = itensDoCadastro(
      {
        ...DADOS_SINTETICOS,
        pessoais: { ...DADOS_SINTETICOS.pessoais, estadoCivil: "Casado(a)" },
        emergencia: { nome: "Mãe", telefone: "+5511911112222" },
      },
      [{ id: "x", categoria: "comprovante_endereco" } as api.DocumentoDoPortal],
      true,
    );
    expect(itens.every((i) => i.feito)).toBe(true);
  });

  it("salários: indicadores (atual, reajuste e crescimento) e tabela", async () => {
    expect(variacao(1600, 2000)).toBe("+25%");
    expect(variacao(2000, 2050)).toBe("+2,5%");
    const linhas = [
      {
        id: "s2",
        vigenciaInicio: "2025-06-01",
        salarioBruto: "2000.00",
        cargo: "Analista",
        modeloContrato: null,
        origem: "reajuste",
        vigente: true,
      },
      {
        id: "s1",
        vigenciaInicio: "2024-03-10",
        salarioBruto: "1600.00",
        cargo: "Assistente",
        modeloContrato: null,
        origem: "admissao",
      },
    ];
    expect(indicadoresDoSalario(linhas).ultimoReajuste).toEqual({
      variacao: "+25%",
      desde: "2025-06-01",
    });
    obterDados.mockResolvedValue({ ...DADOS_SINTETICOS, salarios: linhas });
    abrir("#/portal/dados?aba=salarios");
    expect(await screen.findByText("Último reajuste")).toBeInTheDocument();
    expect(screen.getAllByText("+25%")).toHaveLength(2);
    expect(screen.getByText(/^2 registros/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tabela" }));
    expect(screen.getByRole("table")).toHaveTextContent("Assistente");
  });

  it("linha do tempo: o título é o cargo e o mais antigo é o salário inicial", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      salarios: [
        {
          id: "s2",
          vigenciaInicio: "2025-06-01",
          salarioBruto: "2000.00",
          cargo: "Analista",
          modeloContrato: null,
          origem: "alteracao",
        },
        {
          id: "s1",
          vigenciaInicio: "2024-03-10",
          salarioBruto: "1600.00",
          cargo: null,
          modeloContrato: null,
          origem: "alteracao",
        },
      ],
    });
    abrir("#/portal/dados?aba=salarios");
    const marcos = await screen.findAllByRole("listitem");
    const doTempo = marcos.filter((m) =>
      m.classList.contains("meus-dados__marco"),
    );
    expect(doTempo).toHaveLength(2);
    expect(doTempo[0]).toHaveTextContent("Analista");
    expect(doTempo[0]).toHaveTextContent("Alteração salarial");
    expect(doTempo[1]).toHaveTextContent(
      DADOS_SINTETICOS.contrato?.cargo ?? "Cargo não informado",
    );
    expect(doTempo[1]).toHaveTextContent("Salário inicial");
  });

  it("salário único: sem reajuste nem histórico para comparar", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      salarios: [
        {
          id: "s1",
          vigenciaInicio: "2024-03-10",
          salarioBruto: "1621.00",
          cargo: "Analista",
          modeloContrato: null,
          origem: "admissao",
        },
      ],
    });
    abrir("#/portal/dados?aba=salarios");
    expect(
      await screen.findByText("Nenhum reajuste registrado"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ainda sem histórico para comparar"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("R$ 1.621,00").length).toBeGreaterThan(0);
  });

  describe("dados bancários", () => {
    it("Adicionar conta: erros por campo e conta salva na hora (T226 — D2)", async () => {
      fazerPedido.mockResolvedValue(PEDIDO);
      abrir("#/portal/dados?aba=bancarios");
      expect(
        await screen.findByText("Nenhuma conta cadastrada"),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Adicionar conta" }));
      const gaveta = screen.getByRole("dialog", { name: "Adicionar conta" });
      expect(
        within(gaveta).getByRole("radio", { name: "Corrente" }),
      ).toHaveAttribute("aria-checked", "true");
      fireEvent.click(
        within(gaveta).getByRole("button", { name: "Adicionar conta" }),
      );
      expect(within(gaveta).getByText("Informe o banco.")).toBeInTheDocument();
      expect(
        within(gaveta).getByText("Confira a agência."),
      ).toBeInTheDocument();
      expect(
        within(gaveta).getByText("Confira o número da conta."),
      ).toBeInTheDocument();
      expect(within(gaveta).getByLabelText(/Banco/)).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(fazerPedido).not.toHaveBeenCalled();
      fireEvent.change(within(gaveta).getByLabelText(/Banco/), {
        target: { value: "Banco Sintético" },
      });
      fireEvent.click(within(gaveta).getByRole("radio", { name: "Poupança" }));
      fireEvent.change(within(gaveta).getByLabelText(/Agência/), {
        target: { value: "0001" },
      });
      fireEvent.change(within(gaveta).getByLabelText(/Conta com dígito/), {
        target: { value: "12345-6" },
      });
      fireEvent.click(
        within(gaveta).getByRole("button", { name: "Adicionar conta" }),
      );
      await waitFor(() =>
        expect(fazerPedido).toHaveBeenCalledWith("conta_bancaria", {
          banco: "Banco Sintético",
          tipo: "poupanca",
          agencia: "0001",
          conta: "12345-6",
          principal: true,
        }),
      );
      // T247 (AJ-24): êxito no aviso flutuante.
      const aviso = (await screen.findByText("Conta salva.")).closest(
        ".aviso-flutuante",
      );
      expect(aviso).not.toBeNull();
      expect(aviso).toHaveTextContent("Ela já vale no seu cadastro.");
      expect(
        screen.queryByText(/Enviado ao RH para aprovação/),
      ).not.toBeInTheDocument();
    });

    it("recusa do servidor marca o campo", async () => {
      fazerPedido.mockRejectedValue(
        new api.ErroDoPortal(422, {
          codigo: "dados_recusados",
          campos: [{ campo: "agencia", motivo: "invalido" }],
        }),
      );
      abrir("#/portal/dados?aba=bancarios");
      fireEvent.click(
        await screen.findByRole("button", { name: "Adicionar conta" }),
      );
      const gaveta = screen.getByRole("dialog", { name: "Adicionar conta" });
      fireEvent.change(within(gaveta).getByLabelText(/Banco/), {
        target: { value: "B" },
      });
      fireEvent.change(within(gaveta).getByLabelText(/Agência/), {
        target: { value: "1" },
      });
      fireEvent.change(within(gaveta).getByLabelText(/Conta com dígito/), {
        target: { value: "1-1" },
      });
      fireEvent.click(
        within(gaveta).getByRole("button", { name: "Adicionar conta" }),
      );
      expect(
        await within(gaveta).findByText("Confira a agência."),
      ).toBeInTheDocument();
    });

    it("pedido em aberto aparece com o selo e cancela", async () => {
      listarMeusPedidos.mockResolvedValue([PEDIDO]);
      cancelarMeuPedido.mockResolvedValue(undefined);
      abrir("#/portal/dados?aba=bancarios");
      expect(await screen.findByText("Aguardando o RH")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(cancelarMeuPedido).toHaveBeenCalledWith("ped-1");
      await assentar();
    });
  });

  describe("P-12/P-14/P-16 — abas de pedidos ao RH", () => {
    it("Dependentes e Bancários: título fora do cartão e vazio ilustrado", async () => {
      abrir("#/portal/dados?aba=dependentes");
      const titulo = await screen.findByRole("heading", {
        level: 2,
        name: "Seus dependentes",
      });
      expect(titulo.closest(".portal-cartao")).toBeNull();
      const vazio = screen
        .getByText("Nenhum dependente cadastrado")
        .closest(".portal-vazio")!;
      expect(vazio.querySelector("svg.meus-dados__ilustracao")).not.toBeNull();
      expect(
        within(vazio as HTMLElement).getByRole("button", {
          name: "Adicionar dependente",
        }),
      ).toHaveClass("evolli-button--secondary");
      fireEvent.click(screen.getByRole("tab", { name: "Dados bancários" }));
      const tituloConta = await screen.findByRole("heading", {
        level: 2,
        name: "Seus dados bancários",
      });
      expect(tituloConta.closest(".portal-cartao")).toBeNull();
      expect(
        screen
          .getByText("Nenhuma conta cadastrada")
          .closest(".portal-vazio")!
          .querySelector("svg.meus-dados__ilustracao"),
      ).not.toBeNull();
    });

    it("conta: agência e conta lado a lado; a 1ª conta é a principal (nota)", async () => {
      abrir("#/portal/dados?aba=bancarios");
      fireEvent.click(
        await screen.findByRole("button", { name: "Adicionar conta" }),
      );
      const gaveta = screen.getByRole("dialog", { name: "Adicionar conta" });
      const agencia = within(gaveta).getByLabelText(/Agência/);
      const conta = within(gaveta).getByLabelText(/Conta com dígito/);
      expect(agencia.closest(".meus-dados__duas")).toBe(
        conta.closest(".meus-dados__duas"),
      );
      expect(
        within(gaveta).getByText(
          "Esta é a sua conta principal, usada para o pagamento.",
        ),
      ).toBeInTheDocument();
      expect(within(gaveta).queryByRole("checkbox")).not.toBeInTheDocument();
      expect(within(gaveta).getByLabelText(/Banco/)).toHaveAttribute(
        "placeholder",
        "Ex.: nome do banco",
      );
      // Rodapé: Cancelar à esquerda, primário à direita (afastados).
      const cancelar = within(gaveta).getByRole("button", { name: "Cancelar" });
      expect(cancelar.closest(".meus-dados__rodape-gaveta")).not.toBeNull();
    });

    it("formação: botão no topo, vazio com capelo e sem botão", async () => {
      abrir("#/portal/dados?aba=formacao");
      const titulo = await screen.findByRole("heading", {
        level: 2,
        name: "Sua formação",
      });
      expect(titulo.closest(".portal-cartao")).toBeNull();
      const vazio = screen
        .getByText("Nenhuma formação cadastrada")
        .closest(".portal-vazio")! as HTMLElement;
      expect(within(vazio).queryByRole("button")).not.toBeInTheDocument();
      expect(vazio.querySelector(".portal-vazio__icone")).not.toBeNull();
      const botao = screen.getByRole("button", { name: "Adicionar formação" });
      expect(botao).toHaveClass("evolli-button--primary");
      fireEvent.click(botao);
      const form = screen.getByRole("form", { name: "Nova formação" });
      expect(form.querySelector(".meus-dados__form-icone")).not.toBeNull();
      expect(within(form).getByLabelText(/Instituição/)).toHaveAttribute(
        "placeholder",
        "Ex.: nome da instituição",
      );
    });
  });

  describe("dados acadêmicos", () => {
    it("Adicionar formação: erros por campo e datas no formato", async () => {
      abrir("#/portal/dados?aba=formacao");
      fireEvent.click(
        await screen.findByRole("button", { name: "Adicionar formação" }),
      );
      const form = screen.getByRole("form", { name: "Nova formação" });
      fireEvent.change(within(form).getByLabelText(/Início/), {
        target: { value: "31022020" },
      });
      fireEvent.click(
        within(form).getByRole("button", { name: "Enviar para aprovação" }),
      );
      expect(within(form).getByText("Escolha o tipo.")).toBeInTheDocument();
      expect(
        within(form).getByText("Informe a instituição."),
      ).toBeInTheDocument();
      expect(
        within(form).getByText("Informe o nome do curso."),
      ).toBeInTheDocument();
      expect(
        within(form).getByText("Use o formato dd/mm/aaaa."),
      ).toBeInTheDocument();
      expect(fazerPedido).not.toHaveBeenCalled();
    });

    it("com certificado: anexa o documento e manda o pedido com ele", async () => {
      anexarDocumento.mockResolvedValue({
        id: "doc-9",
      } as api.DocumentoDoPortal);
      fazerPedido.mockResolvedValue({ ...PEDIDO, tipo: "formacao" });
      abrir("#/portal/dados?aba=formacao");
      fireEvent.click(
        await screen.findByRole("button", { name: "Adicionar formação" }),
      );
      const form = screen.getByRole("form", { name: "Nova formação" });
      fireEvent.click(within(form).getByRole("combobox", { name: "Tipo" }));
      expect(screen.getAllByRole("option")).toHaveLength(11);
      fireEvent.click(screen.getByRole("option", { name: "Graduação" }));
      fireEvent.change(within(form).getByLabelText(/Instituição/), {
        target: { value: "Faculdade Sintética" },
      });
      fireEvent.change(within(form).getByLabelText(/Curso/), {
        target: { value: "Administração" },
      });
      fireEvent.change(within(form).getByLabelText(/Carga horária/), {
        target: { value: "3000" },
      });
      fireEvent.change(within(form).getByLabelText(/Conclusão/), {
        target: { value: "01122019" },
      });
      const arquivo = new File(["%PDF-1.4"], "diploma.pdf", {
        type: "application/pdf",
      });
      fireEvent.change(within(form).getByLabelText(/Certificado/), {
        target: { files: [arquivo] },
      });
      fireEvent.click(
        within(form).getByRole("button", { name: "Enviar para aprovação" }),
      );
      await waitFor(() =>
        expect(fazerPedido).toHaveBeenCalledWith(
          "formacao",
          {
            tipo: "graduacao",
            instituicao: "Faculdade Sintética",
            curso: "Administração",
            cargaHoraria: 3000,
            conclusao: "2019-12-01",
          },
          "doc-9",
        ),
      );
      expect(anexarDocumento).toHaveBeenCalledWith({
        categoria: "diploma_certificado",
        nome: "Administração",
        arquivo,
      });
      // T247 (AJ-24): êxito no aviso flutuante.
      const aviso = (
        await screen.findByText("Enviado ao RH para aprovação.")
      ).closest(".aviso-flutuante");
      expect(aviso).not.toBeNull();
      expect(aviso).toHaveTextContent("Você acompanha o pedido aqui.");
    });
  });

  describe("dependentes", () => {
    it("Adicionar dependente: erros por campo e pedido com nascimento e CPF", async () => {
      fazerPedido.mockResolvedValue({ ...PEDIDO, tipo: "dependente" });
      abrir("#/portal/dados?aba=dependentes");
      expect(
        await screen.findByText("Nenhum dependente cadastrado"),
      ).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: "Adicionar dependente" }),
      );
      const gaveta = screen.getByRole("dialog", {
        name: "Adicionar dependente",
      });
      fireEvent.click(
        within(gaveta).getByRole("button", { name: "Adicionar dependente" }),
      );
      expect(
        within(gaveta).getByText("Informe o nome completo."),
      ).toBeInTheDocument();
      expect(
        within(gaveta).getByText("Escolha o parentesco."),
      ).toBeInTheDocument();
      // P-13 — nascimento (campo de data com ícone) e CPF lado a lado;
      // "Contato" como título após o filete.
      const nasc = within(gaveta).getByLabelText(/Data de nascimento/);
      expect(nasc.closest(".meus-dados__duas")).toBe(
        within(gaveta).getByLabelText(/CPF/).closest(".meus-dados__duas"),
      );
      expect(nasc.closest(".portal-campo-data")).not.toBeNull();
      expect(
        within(gaveta).getByRole("heading", { level: 3, name: "Contato" }),
      ).toBeInTheDocument();
      // R-150 — "Pai / Mãe" é uma pílula só; nenhuma vem marcada.
      expect(
        within(gaveta).getByRole("radio", {
          name: "Pai / Mãe",
          checked: false,
        }),
      ).toBeInTheDocument();
      expect(
        within(gaveta).getByText("Informe a data de nascimento."),
      ).toBeInTheDocument();
      fireEvent.change(within(gaveta).getByLabelText(/Nome completo/), {
        target: { value: "Filha Sintética" },
      });
      fireEvent.click(within(gaveta).getByRole("radio", { name: "Filho(a)" }));
      // Nascimento no futuro: recusa com mensagem própria.
      fireEvent.change(within(gaveta).getByLabelText(/Data de nascimento/), {
        target: { value: "01012999" },
      });
      fireEvent.click(
        within(gaveta).getByRole("button", { name: "Adicionar dependente" }),
      );
      expect(
        within(gaveta).getByText("A data não pode ser no futuro."),
      ).toBeInTheDocument();
      expect(fazerPedido).not.toHaveBeenCalled();
      fireEvent.change(within(gaveta).getByLabelText(/Data de nascimento/), {
        target: { value: "10052015" },
      });
      fireEvent.change(within(gaveta).getByLabelText(/CPF/), {
        target: { value: "52998224725" },
      });
      expect(within(gaveta).getByLabelText(/CPF/)).toHaveValue(
        "529.982.247-25",
      );
      fireEvent.click(
        within(gaveta).getByRole("button", { name: "Adicionar dependente" }),
      );
      await waitFor(() =>
        expect(fazerPedido).toHaveBeenCalledWith("dependente", {
          nome: "Filha Sintética",
          parentesco: "filho",
          dataNascimento: "2015-05-10",
          cpf: "52998224725",
        }),
      );
      // T247 (AJ-24): êxito no aviso flutuante.
      expect(
        (await screen.findByText("Enviado ao RH para aprovação.")).closest(
          ".aviso-flutuante",
        ),
      ).not.toBeNull();
    });
  });
});
