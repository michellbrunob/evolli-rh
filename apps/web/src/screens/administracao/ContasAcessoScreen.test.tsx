import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContasAcessoScreen } from "./ContasAcessoScreen";
import {
  ApiError,
  type SafeAccessUserApi,
  alterarPapel,
  criarConta,
  desativarConta,
  listarUsuarios,
  obterUsuarioAtual,
  reativarConta,
  reenviarConvite,
  resetarMfa,
} from "../../api/usersClient";
import { listarEmpresasMulti } from "../../api/organizacaoClient";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";

vi.mock("../../api/usersClient", async () => {
  const actual = await vi.importActual<typeof import("../../api/usersClient")>(
    "../../api/usersClient",
  );
  return {
    ...actual,
    obterUsuarioAtual: vi.fn(),
    listarUsuarios: vi.fn(),
    criarConta: vi.fn(),
    alterarPapel: vi.fn(),
    desativarConta: vi.fn(),
    reativarConta: vi.fn(),
    reenviarConvite: vi.fn(),
    resetarMfa: vi.fn(),
  };
});

vi.mock("../../api/organizacaoClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/organizacaoClient")
  >("../../api/organizacaoClient");
  return {
    ...actual,
    listarEmpresasMulti: vi.fn(),
  };
});

/** Rótulos dos papéis privilegiados — nunca oferecidos nas listas. */
const ROTULOS_PRIVILEGIADOS = [
  "Master técnico",
  "Admin técnico",
  "DPO",
  "Auditor",
];

function usuario(overrides: Partial<SafeAccessUserApi>): SafeAccessUserApi {
  return {
    id: "id-generico",
    email: "generico@example.test",
    role: "colaborador",
    companyId: "empresa-a",
    unitId: null,
    teamId: null,
    status: "active",
    createdAt: "2026-01-01T10:00:00.000Z",
    // T131 — por padrão os fixtures assumem MFA disponível no servidor, para
    // preservar a cobertura de "Redefinir MFA" (T126). Testes específicos
    // sobrescrevem para `false` (lançamento inicial, MFA desativado).
    mfaAvailable: true,
    ...overrides,
  };
}

const masterAtor = usuario({
  id: "master-1",
  email: "master@example.test",
  role: "master_tecnico",
  companyId: null,
});
const rhAtor = usuario({
  id: "rh-1",
  email: "rh@example.test",
  role: "rh",
  companyId: "empresa-a",
});
const dpAtor = usuario({
  id: "dp-1",
  email: "dp@example.test",
  role: "dp",
  companyId: "empresa-a",
});
const colaboradorAtor = usuario({
  id: "colab-1",
  email: "colaborador@example.test",
  role: "colaborador",
  companyId: "empresa-a",
});

const contaAtiva = usuario({
  id: "conta-1",
  email: "pessoa1@example.test",
  role: "colaborador",
  status: "active",
  createdAt: "2026-01-05T10:00:00.000Z",
});
const contaDesativada = usuario({
  id: "conta-2",
  email: "pessoa2@example.test",
  role: "gestor",
  status: "disabled",
  createdAt: "2026-01-04T10:00:00.000Z",
});

const UMA_EMPRESA = {
  itens: [{ id: "empresa-a", codigo: "A", nome: "Empresa A", status: "ativo" }],
  pagina: 1,
  tamanhoPagina: 100,
  total: 1,
};

const DUAS_EMPRESAS = {
  itens: [
    { id: "empresa-a", codigo: "A", nome: "Empresa A", status: "ativo" },
    { id: "empresa-b", codigo: "B", nome: "Empresa B", status: "ativo" },
  ],
  pagina: 1,
  tamanhoPagina: 100,
  total: 2,
};

function mockListaVazia() {
  vi.mocked(listarUsuarios).mockResolvedValue({ items: [], nextCursor: null });
}

function mockLista(...items: SafeAccessUserApi[]) {
  vi.mocked(listarUsuarios).mockResolvedValue({ items, nextCursor: null });
}

/** T240 — o botão "⋯" da linha, nomeado pelo e-mail da conta. */
function botaoDeAcoes(email: string) {
  return screen.getByRole("button", { name: `Ações: ${email}` });
}

/** T240 — os itens do menu "⋯" da linha, na ordem; fecha o menu depois. */
async function itensDaLinha(email: string): Promise<string[]> {
  fireEvent.keyDown(botaoDeAcoes(email), { key: "Enter" });
  const menu = await screen.findByRole("menu", { name: `Ações: ${email}` });
  const itens = within(menu)
    .getAllByRole("menuitem")
    .map((i) => i.textContent ?? "");
  fireEvent.keyDown(menu, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  return itens;
}

/** T240 — escolhe um item do menu "⋯" da linha. */
async function acaoDaLinha(email: string, item: string) {
  fireEvent.keyDown(botaoDeAcoes(email), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

/** T240 — escolhe uma opção numa lista de escolha (`ui/ListaDeEscolha`). */
function escolher(campo: string | RegExp, opcao: string) {
  fireEvent.click(screen.getByRole("combobox", { name: campo }));
  fireEvent.click(screen.getByRole("option", { name: opcao }));
}

/** T240 — as opções de uma lista de escolha; fecha a lista depois. */
function opcoesDe(campo: string | RegExp): string[] {
  const combo = screen.getByRole("combobox", { name: campo });
  fireEvent.click(combo);
  const opcoes = screen.getAllByRole("option").map((o) => o.textContent ?? "");
  fireEvent.keyDown(combo, { key: "Escape" });
  return opcoes;
}

async function abrirNovaConta() {
  fireEvent.click(screen.getByRole("button", { name: "Nova conta" }));
  return screen.findByRole("dialog", { name: "Nova conta de acesso" });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ContasAcessoScreen (T121)", () => {
  describe("carregamento, vazio, erro e retry", () => {
    it("mostra 'Carregando…' antes do /me resolver", async () => {
      let resolver: (v: SafeAccessUserApi) => void = () => undefined;
      vi.mocked(obterUsuarioAtual).mockReturnValueOnce(
        new Promise((resolve) => {
          resolver = resolve;
        }),
      );

      render(<ContasAcessoScreen />);

      expect(screen.getByText("Carregando…")).toBeInTheDocument();

      resolver(rhAtor);
      mockListaVazia();
      await screen.findByText("Nenhuma conta encontrada");
    });

    it("erro ao identificar o ator: mostra mensagem e permite tentar novamente", async () => {
      vi.mocked(obterUsuarioAtual)
        .mockRejectedValueOnce(new Error("falha de rede"))
        .mockResolvedValueOnce(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);

      const falha = await screen.findByRole("alert");
      expect(falha).toHaveTextContent("Não foi possível identificar sua conta");

      fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

      await screen.findByText("Nenhuma conta encontrada");
      expect(obterUsuarioAtual).toHaveBeenCalledTimes(2);
    });

    it("vazio: lista sem itens mostra EmptyState", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);

      expect(
        await screen.findByRole("heading", {
          name: "Nenhuma conta encontrada",
        }),
      ).toBeInTheDocument();
    });

    it("erro ao carregar a lista: mostra mensagem e permite tentar novamente", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      vi.mocked(listarUsuarios)
        .mockRejectedValueOnce(new Error("falha de rede"))
        .mockResolvedValueOnce({ items: [contaAtiva], nextCursor: null });

      render(<ContasAcessoScreen />);

      const falha = await screen.findByRole("alert");
      expect(falha).toHaveTextContent(
        "Não foi possível carregar as contas de acesso",
      );

      fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

      await screen.findByText("pessoa1@example.test");
    });
  });

  describe("diferença de interface por papel", () => {
    it("master_tecnico: vê 'Nova conta', 'Alterar papel' e 'Desativar conta'", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(masterAtor);
      mockLista(contaAtiva);
      vi.mocked(listarEmpresasMulti).mockResolvedValue(UMA_EMPRESA);

      render(<ContasAcessoScreen />);

      await screen.findByText("pessoa1@example.test");
      expect(
        screen.getByRole("button", { name: "Nova conta" }),
      ).toBeInTheDocument();
      const itens = await itensDaLinha("pessoa1@example.test");
      expect(itens).toContain("Alterar papel");
      expect(itens).toContain("Desativar conta");
    });

    it("rh: vê 'Nova conta', 'Alterar papel' e 'Desativar conta' dentro da própria empresa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);

      await screen.findByText("pessoa1@example.test");
      expect(
        screen.getByRole("button", { name: "Nova conta" }),
      ).toBeInTheDocument();
      expect(await itensDaLinha("pessoa1@example.test")).toEqual([
        "Alterar papel",
        "Redefinir MFA",
        "Desativar conta",
      ]);
      // rh nunca vê filtro/coluna de empresa (só existe a própria).
      expect(listarEmpresasMulti).not.toHaveBeenCalled();
    });

    it("dp: NÃO vê 'Nova conta' nem 'Alterar papel' — só 'Desativar conta'", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(dpAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);

      await screen.findByText("pessoa1@example.test");
      expect(
        screen.queryByRole("button", { name: "Nova conta" }),
      ).not.toBeInTheDocument();
      expect(await itensDaLinha("pessoa1@example.test")).toEqual([
        "Desativar conta",
      ]);
    });

    it("papel sem permissão (colaborador): mostra 'Sem permissão' e nunca chama GET /v1/users", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(colaboradorAtor);

      render(<ContasAcessoScreen />);

      await screen.findByRole("heading", { name: "Sem permissão" });
      expect(listarUsuarios).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("button", { name: "Nova conta" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("filtros e paginação keyset", () => {
    it("T240 — situação em pílulas: 'Todas' marcada no início; cada pílula consulta o status certo", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      const grupo = screen.getByRole("group", { name: "Situação das contas" });
      expect(
        within(grupo)
          .getAllByRole("button")
          .map((b) => b.textContent),
      ).toEqual(["Todas", "Ativas", "Desativadas", "Bloqueadas"]);
      expect(
        within(grupo).getByRole("button", { name: "Todas" }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(vi.mocked(listarUsuarios).mock.calls[0]![0]!.status).toBe(
        undefined,
      );

      fireEvent.click(
        within(grupo).getByRole("button", { name: "Desativadas" }),
      );
      await waitFor(() =>
        expect(listarUsuarios).toHaveBeenLastCalledWith(
          expect.objectContaining({ status: "disabled" }),
        ),
      );
      expect(
        within(grupo).getByRole("button", { name: "Desativadas" }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(
        within(grupo).getByRole("button", { name: "Todas" }),
      ).toHaveAttribute("aria-pressed", "false");

      await screen.findByText("pessoa1@example.test");
      fireEvent.click(
        within(grupo).getByRole("button", { name: "Bloqueadas" }),
      );
      await waitFor(() =>
        expect(listarUsuarios).toHaveBeenLastCalledWith(
          expect.objectContaining({ status: "locked" }),
        ),
      );

      await screen.findByText("pessoa1@example.test");
      fireEvent.click(within(grupo).getByRole("button", { name: "Todas" }));
      await waitFor(() =>
        expect(vi.mocked(listarUsuarios).mock.calls.at(-1)![0]!.status).toBe(
          undefined,
        ),
      );
    });

    it("filtro de papel (lista de escolha) dispara nova consulta com o parâmetro certo", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      expect(opcoesDe("Papel")).toEqual([
        "Todos os papéis",
        "RH",
        "DP",
        "Gestor",
        "Financeiro",
        "Colaborador",
      ]);
      escolher("Papel", "Gestor");

      await waitFor(() =>
        expect(listarUsuarios).toHaveBeenLastCalledWith(
          expect.objectContaining({ role: "gestor" }),
        ),
      );
    });

    it("próxima página usa o nextCursor recebido; página anterior volta ao cursor nulo", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      vi.mocked(listarUsuarios)
        .mockResolvedValueOnce({ items: [contaAtiva], nextCursor: "cursor-2" })
        .mockResolvedValueOnce({
          items: [contaDesativada],
          nextCursor: null,
        })
        .mockResolvedValueOnce({ items: [contaAtiva], nextCursor: "cursor-2" });

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      const anterior = screen.getByRole("button", { name: "Página anterior" });
      const proxima = screen.getByRole("button", { name: "Próxima página" });
      expect(anterior).toBeDisabled();
      expect(proxima).not.toBeDisabled();

      fireEvent.click(proxima);
      await screen.findByText("pessoa2@example.test");
      expect(listarUsuarios).toHaveBeenLastCalledWith(
        expect.objectContaining({ cursor: "cursor-2" }),
      );

      fireEvent.click(screen.getByRole("button", { name: "Página anterior" }));
      await screen.findByText("pessoa1@example.test");
      const ultimaChamada = vi.mocked(listarUsuarios).mock.calls.at(-1)![0]!;
      expect(ultimaChamada.cursor).toBeUndefined();
    });

    it("T240 — com uma página só, não há botões de página", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      expect(
        screen.queryByRole("button", { name: "Página anterior" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Próxima página" }),
      ).not.toBeInTheDocument();
    });

    it("T240 — contagem com concordância: '1 conta', '2 contas' e 'nesta página' quando há mais", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      vi.mocked(listarUsuarios)
        .mockResolvedValueOnce({ items: [contaAtiva], nextCursor: null })
        .mockResolvedValueOnce({
          items: [contaAtiva, contaDesativada],
          nextCursor: null,
        })
        .mockResolvedValueOnce({
          items: [contaAtiva, contaDesativada],
          nextCursor: "cursor-2",
        });

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      expect(screen.getByText("1 conta")).toBeInTheDocument();

      const grupo = screen.getByRole("group", { name: "Situação das contas" });
      fireEvent.click(within(grupo).getByRole("button", { name: "Ativas" }));
      expect(await screen.findByText("2 contas")).toBeInTheDocument();

      fireEvent.click(within(grupo).getByRole("button", { name: "Todas" }));
      expect(
        await screen.findByText("2 contas nesta página"),
      ).toBeInTheDocument();
    });

    it("master_tecnico pode filtrar por empresa quando há mais de uma", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(masterAtor);
      mockLista(contaAtiva);
      vi.mocked(listarEmpresasMulti).mockResolvedValue(DUAS_EMPRESAS);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      await screen.findByRole("combobox", { name: "Empresa" });
      expect(opcoesDe("Empresa")).toEqual([
        "Todas as empresas",
        "Empresa A",
        "Empresa B",
      ]);
      escolher("Empresa", "Empresa B");

      await waitFor(() =>
        expect(listarUsuarios).toHaveBeenLastCalledWith(
          expect.objectContaining({ companyId: "empresa-b" }),
        ),
      );
    });

    it("rh nunca envia companyId — mesmo sem campo de filtro de empresa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      expect(
        screen.queryByRole("combobox", { name: "Empresa" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("columnheader", { name: "Empresa" }),
      ).not.toBeInTheDocument();
      const chamada = vi.mocked(listarUsuarios).mock.calls[0]![0]!;
      expect(chamada.companyId).toBeUndefined();
    });

    it("T240 — vazio com filtro pede para mudar os filtros", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      expect(screen.queryByText(/Mude os filtros/)).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Bloqueadas" }));
      await waitFor(() =>
        expect(listarUsuarios).toHaveBeenLastCalledWith(
          expect.objectContaining({ status: "locked" }),
        ),
      );
      expect(await screen.findByText(/Mude os filtros/)).toBeInTheDocument();
    });
  });

  describe("lista (T240)", () => {
    it("colunas da conta, sem legenda visível e sem coluna Empresa para o RH", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      expect(
        screen.getAllByRole("columnheader").map((c) => c.textContent),
      ).toEqual([
        "Conta",
        "Papel",
        "Situação",
        "Último acesso",
        "Criada em",
        "Ações",
      ]);
      expect(
        screen.getByRole("table", { name: "Contas de acesso" }),
      ).toBeInTheDocument();
    });

    it("master: coluna Empresa com o nome da empresa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(masterAtor);
      mockLista(contaAtiva);
      vi.mocked(listarEmpresasMulti).mockResolvedValue(UMA_EMPRESA);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      expect(
        screen.getAllByRole("columnheader").map((c) => c.textContent),
      ).toEqual([
        "Conta",
        "Papel",
        "Empresa",
        "Situação",
        "Último acesso",
        "Criada em",
        "Ações",
      ]);
      const linha = screen.getByText("pessoa1@example.test").closest("tr")!;
      expect(await within(linha).findByText("Empresa A")).toBeInTheDocument();
    });

    it("situação em pílula com o rótulo em português", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva, contaDesativada);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      const ativa = screen.getByText("pessoa1@example.test").closest("tr")!;
      const desativada = screen
        .getByText("pessoa2@example.test")
        .closest("tr")!;
      expect(
        within(ativa).getByText("Ativa").closest(".evolli-badge"),
      ).toHaveClass("evolli-badge--success");
      expect(
        within(desativada).getByText("Desativada").closest(".evolli-badge"),
      ).toHaveClass("evolli-badge--neutral");
    });

    it("textos sem termos técnicos de servidor", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      const texto = (document.body.textContent ?? "").toLowerCase();
      for (const termo of ["backend", "gates", "break-glass", "rollout"]) {
        expect(texto).not.toContain(termo);
      }
    });
  });

  describe("criação de conta", () => {
    it("T240 — abre num painel lateral com o formulário e as ações no rodapé", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");

      const painel = await abrirNovaConta();
      expect(painel).toHaveAttribute("data-lado", "direita");
      const rodape = painel.querySelector("footer")!;
      expect(
        within(rodape)
          .getAllByRole("button")
          .map((b) => b.textContent),
      ).toEqual(["Cancelar", "Criar conta"]);
    });

    it("rh: formulário não pede empresa (implícita, da própria sessão)", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");

      await abrirNovaConta();
      expect(
        screen.queryByRole("combobox", { name: /Empresa/ }),
      ).not.toBeInTheDocument();
    });

    it("master_tecnico: formulário exige escolher a empresa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(masterAtor);
      mockListaVazia();
      vi.mocked(listarEmpresasMulti).mockResolvedValue(DUAS_EMPRESAS);

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");

      await abrirNovaConta();

      expect(
        await screen.findByRole("combobox", { name: /^Empresa da nova conta/ }),
      ).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });
      escolher(/^Papel da nova conta/, "Gestor");
      fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
      expect(
        await screen.findByText("Selecione a empresa."),
      ).toBeInTheDocument();
      expect(criarConta).not.toHaveBeenCalled();
    });

    it("lista de papel nunca oferece papel privilegiado", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      const opcoes = opcoesDe(/^Papel da nova conta/);
      expect(opcoes).toEqual([
        "RH",
        "DP",
        "Gestor",
        "Financeiro",
        "Colaborador",
      ]);
      for (const privilegiado of ROTULOS_PRIVILEGIADOS) {
        expect(opcoes).not.toContain(privilegiado);
      }
    });

    it("validação: senha curta bloqueia o envio, sem chamar a API", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });
      fireEvent.click(screen.getByLabelText(/Definir a senha agora/));
      fireEvent.change(screen.getByLabelText(/^Senha inicial/), {
        target: { value: "curta" },
      });
      escolher(/^Papel da nova conta/, "Colaborador");

      fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

      expect(
        await screen.findByText(
          "A senha precisa ter pelo menos 12 caracteres e um número.",
        ),
      ).toBeInTheDocument();
      expect(criarConta).not.toHaveBeenCalled();
    });

    it("validação: sem papel, avisa no campo e não chama a API", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

      expect(
        await screen.findByText("Selecione um papel."),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("combobox", { name: /^Papel da nova conta/ }),
      ).toHaveAttribute("aria-invalid", "true");
      expect(criarConta).not.toHaveBeenCalled();
    });

    it("envio válido (rh): usa a própria empresa e recarrega a lista ao suceder", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      vi.mocked(listarUsuarios)
        .mockResolvedValueOnce({ items: [], nextCursor: null })
        .mockResolvedValueOnce({ items: [contaAtiva], nextCursor: null });
      vi.mocked(criarConta).mockResolvedValue(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });
      fireEvent.click(screen.getByLabelText(/Definir a senha agora/));
      fireEvent.change(screen.getByLabelText(/^Senha inicial/), {
        target: { value: "senha-sintetica-bem-longa-2026" },
      });
      escolher(/^Papel da nova conta/, "Colaborador");

      fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

      await waitFor(() =>
        expect(criarConta).toHaveBeenCalledWith({
          email: "novo@example.test",
          password: "senha-sintetica-bem-longa-2026",
          role: "colaborador",
          companyId: "empresa-a",
        }),
      );
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Nova conta de acesso" }),
        ).not.toBeInTheDocument(),
      );
      expect(
        await screen.findByText("pessoa1@example.test"),
      ).toBeInTheDocument();
      const aviso = screen.getByRole("status", { name: "Conta criada" });
      expect(aviso).toHaveTextContent("A pessoa já pode entrar com a senha");
    });

    it("T226 — D6: por padrão, convite por e-mail — sem senha no corpo e aviso de convite enviado", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      vi.mocked(listarUsuarios)
        .mockResolvedValueOnce({ items: [], nextCursor: null })
        .mockResolvedValueOnce({ items: [contaAtiva], nextCursor: null });
      vi.mocked(criarConta).mockResolvedValue(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      expect(screen.getByLabelText(/Enviar convite por e-mail/)).toBeChecked();
      expect(screen.queryByLabelText(/^Senha inicial/)).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });
      escolher(/^Papel da nova conta/, "Gestor");
      fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

      await waitFor(() =>
        expect(criarConta).toHaveBeenCalledWith({
          email: "novo@example.test",
          role: "gestor",
          companyId: "empresa-a",
        }),
      );
      const aviso = await screen.findByRole("status", {
        name: "Convite enviado",
      });
      expect(aviso).toHaveTextContent(
        "A conta foi criada e o convite para criar a senha foi enviado para novo@example.test.",
      );
    });

    it("T244 — D2: Nome opcional logo depois do e-mail; vai aparado no corpo e não vai quando vazio", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      vi.mocked(listarUsuarios).mockResolvedValue({
        items: [],
        nextCursor: null,
      });
      vi.mocked(criarConta).mockResolvedValue(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      const nome = screen.getByLabelText(/^Nome/);
      expect(nome).not.toBeRequired();
      expect(nome).toHaveAttribute("maxLength", "80");
      const campos = screen
        .getByRole("form", { name: "Formulário de nova conta de acesso" })
        .querySelectorAll("input");
      expect(campos[0]).toBe(screen.getByLabelText(/^E-mail/));
      expect(campos[1]).toBe(nome);
      expect(
        screen.getByText(/usado na saudação do e-mail de boas-vindas/),
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });
      fireEvent.change(nome, { target: { value: "  Gil   Sintético " } });
      escolher(/^Papel da nova conta/, "RH");
      fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
      await waitFor(() =>
        expect(criarConta).toHaveBeenCalledWith({
          email: "novo@example.test",
          nome: "Gil Sintético",
          role: "rh",
          companyId: "empresa-a",
        }),
      );
    });

    it("T243 — a ajuda do campo é a regra única", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();
      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();
      fireEvent.click(screen.getByLabelText(/Definir a senha agora/));
      expect(
        screen.getByText(
          "Use pelo menos 12 caracteres, com letra e número. Evite senhas comuns.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/15 caracteres/)).not.toBeInTheDocument();
    });

    it("T243 — 12 caracteres sem número: avisa no campo e não chama a API", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();
      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();
      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });
      fireEvent.click(screen.getByLabelText(/Definir a senha agora/));
      fireEvent.change(screen.getByLabelText(/^Senha inicial/), {
        target: { value: "Sinteticaabc" },
      });
      escolher(/^Papel da nova conta/, "Colaborador");
      fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
      expect(
        await screen.findByText("A senha precisa ter um número."),
      ).toBeInTheDocument();
      expect(criarConta).not.toHaveBeenCalled();
    });

    it("erro 422 diz exatamente o que faltou na senha", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();
      vi.mocked(criarConta).mockRejectedValue(
        new ApiError(422, "...", "senha_fraca", ["common_password"]),
      );

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });
      fireEvent.click(screen.getByLabelText(/Definir a senha agora/));
      fireEvent.change(screen.getByLabelText(/^Senha inicial/), {
        target: { value: "senha-sintetica-bem-longa-2026" },
      });
      escolher(/^Papel da nova conta/, "Colaborador");
      fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Essa senha é comum demais. Escolha outra.",
      );
      expect(
        screen.getByRole("dialog", { name: "Nova conta de acesso" }),
      ).toBeInTheDocument();
    });

    it("cancelar fecha o formulário sem chamar a API", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Nova conta de acesso" }),
        ).not.toBeInTheDocument(),
      );
      expect(criarConta).not.toHaveBeenCalled();
    });

    it("T240 — cancelar com e-mail digitado pede confirmação antes de descartar", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();
      fireEvent.change(screen.getByLabelText(/^E-mail/), {
        target: { value: "novo@example.test" },
      });

      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

      expect(
        await screen.findByText(
          "Há alterações não salvas nesta janela. Descartar?",
        ),
      ).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: "Descartar alterações" }),
      );
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Nova conta de acesso" }),
        ).not.toBeInTheDocument(),
      );
      expect(criarConta).not.toHaveBeenCalled();
    });
  });

  describe("alteração de papel", () => {
    it("abre janela só com a lista de papel; salva chamando alterarPapel(id, novoPapel)", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);
      vi.mocked(alterarPapel).mockResolvedValue({
        ...contaAtiva,
        role: "gestor",
      });

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      await acaoDaLinha("pessoa1@example.test", "Alterar papel");

      const janela = await screen.findByRole("dialog", {
        name: "Alterar papel",
      });
      expect(janela).toHaveAttribute("data-lado", "centro");
      expect(janela).toHaveTextContent("pessoa1@example.test");

      // Só existe o campo de papel — nenhum campo de empresa/unidade/equipe.
      expect(within(janela).getAllByRole("combobox")).toHaveLength(1);
      expect(screen.queryByLabelText(/unidade/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/equipe/i)).not.toBeInTheDocument();
      expect(
        screen.getByRole("combobox", { name: /^Novo papel/ }),
      ).toHaveTextContent("Colaborador");

      escolher(/^Novo papel/, "Gestor");
      fireEvent.click(screen.getByRole("button", { name: "Salvar papel" }));

      await waitFor(() =>
        expect(alterarPapel).toHaveBeenCalledWith(contaAtiva.id, "gestor"),
      );
      expect(
        await screen.findByRole("status", { name: "Papel alterado" }),
      ).toHaveTextContent("pessoa1@example.test agora é Gestor.");
    });

    it("lista de novo papel nunca oferece papel privilegiado", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Alterar papel");
      await screen.findByRole("dialog", { name: "Alterar papel" });

      const opcoes = opcoesDe(/^Novo papel/);
      for (const privilegiado of ROTULOS_PRIVILEGIADOS) {
        expect(opcoes).not.toContain(privilegiado);
      }
    });

    it("erro 403 fica na janela, que continua aberta", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);
      vi.mocked(alterarPapel).mockRejectedValue(new ApiError(403, "Negado."));

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Alterar papel");
      await screen.findByRole("dialog", { name: "Alterar papel" });
      fireEvent.click(screen.getByRole("button", { name: "Salvar papel" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Você não tem permissão para alterar o papel desta conta.",
      );
      expect(
        screen.getByRole("dialog", { name: "Alterar papel" }),
      ).toBeInTheDocument();
    });

    it("T242 (R-224) — a janela avisa que as sessões da conta são encerradas", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Alterar papel");

      expect(
        await screen.findByRole("dialog", { name: "Alterar papel" }),
      ).toHaveTextContent(
        "A pessoa sai na hora de todas as sessões e entra de novo já com o papel novo.",
      );
    });

    it("T242 (R-222) — rebaixar a última conta de RH ativa: a janela explica", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(masterAtor);
      vi.mocked(listarEmpresasMulti).mockResolvedValue(UMA_EMPRESA);
      mockLista(
        usuario({ id: "rh-unico", email: "rh.unico@example.test", role: "rh" }),
      );
      vi.mocked(alterarPapel).mockRejectedValue(
        new ApiError(422, "x", "conta_ultimo_responsavel"),
      );

      render(<ContasAcessoScreen />);
      await screen.findByText("rh.unico@example.test");
      await acaoDaLinha("rh.unico@example.test", "Alterar papel");
      await screen.findByRole("dialog", { name: "Alterar papel" });
      escolher(/Novo papel/, "DP");
      fireEvent.click(screen.getByRole("button", { name: "Salvar papel" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Esta é a única conta de RH ativa da empresa. Antes de mudar o papel dela, dê o papel de RH a outra conta.",
      );
    });
  });

  describe("desativação", () => {
    it("exige confirmação explícita com aviso de revogação de sessões", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      await acaoDaLinha("pessoa1@example.test", "Desativar conta");

      const janela = await screen.findByRole("alertdialog", {
        name: "Desativar conta?",
      });
      expect(janela).toHaveTextContent("pessoa1@example.test");
      expect(janela).toHaveTextContent(/encerra na hora todas as sessões/i);
      expect(desativarConta).not.toHaveBeenCalled();
    });

    it("T240 — o foco abre na ação segura (Cancelar)", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Desativar conta");
      await screen.findByRole("alertdialog", { name: "Desativar conta?" });

      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus(),
      );
    });

    it("cancelar não desativa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Desativar conta");
      await screen.findByRole("alertdialog", { name: "Desativar conta?" });

      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

      expect(desativarConta).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
      );
    });

    it("confirmar desativa, recarrega a lista e avisa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      vi.mocked(listarUsuarios)
        .mockResolvedValueOnce({ items: [contaAtiva], nextCursor: null })
        .mockResolvedValueOnce({
          items: [{ ...contaAtiva, status: "disabled" }],
          nextCursor: null,
        });
      vi.mocked(desativarConta).mockResolvedValue(undefined);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Desativar conta");
      await screen.findByRole("alertdialog", { name: "Desativar conta?" });

      fireEvent.click(screen.getByRole("button", { name: "Desativar conta" }));

      await waitFor(() =>
        expect(desativarConta).toHaveBeenCalledWith(contaAtiva.id),
      );
      await waitFor(() => expect(listarUsuarios).toHaveBeenCalledTimes(2));
      expect(
        await screen.findByRole("status", { name: "Conta desativada" }),
      ).toHaveTextContent("pessoa1@example.test");
    });

    it("falha ao desativar fica na janela", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);
      vi.mocked(desativarConta).mockRejectedValue(new Error("falha"));

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Desativar conta");
      await screen.findByRole("alertdialog", { name: "Desativar conta?" });
      fireEvent.click(screen.getByRole("button", { name: "Desativar conta" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não foi possível desativar a conta. Tente novamente.",
      );
    });

    it("conta já desativada não oferece 'Desativar conta' de novo; oferece 'Reativar conta'", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaDesativada);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa2@example.test");

      const itens = await itensDaLinha("pessoa2@example.test");
      expect(itens).not.toContain("Desativar conta");
      expect(itens).toContain("Reativar conta");
    });

    it("T242 — a confirmação diz que a conta pode ser reativada depois", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Desativar conta");

      const janela = await screen.findByRole("alertdialog", {
        name: "Desativar conta?",
      });
      expect(janela).toHaveTextContent("Você pode reativá-la depois.");
      expect(janela).not.toHaveTextContent(/não é possível reativar/i);
    });

    it("T242 (R-222) — a última conta de RH ativa: a janela explica e nada muda", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(masterAtor);
      vi.mocked(listarEmpresasMulti).mockResolvedValue(UMA_EMPRESA);
      const rhUnico = usuario({
        id: "rh-unico",
        email: "rh.unico@example.test",
        role: "rh",
      });
      mockLista(rhUnico);
      vi.mocked(desativarConta).mockRejectedValue(
        new ApiError(422, "x", "conta_ultimo_responsavel"),
      );

      render(<ContasAcessoScreen />);
      await screen.findByText("rh.unico@example.test");
      await acaoDaLinha("rh.unico@example.test", "Desativar conta");
      await screen.findByRole("alertdialog", { name: "Desativar conta?" });
      fireEvent.click(screen.getByRole("button", { name: "Desativar conta" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Esta é a única conta de RH ativa da empresa. Antes de desativá-la, dê o papel de RH a outra conta.",
      );
      expect(
        screen.queryByRole("status", { name: "Conta desativada" }),
      ).not.toBeInTheDocument();
    });

    it("dp com conta desativada: nenhuma ação, nenhum menu vazio", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(dpAtor);
      mockLista(contaDesativada);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa2@example.test");

      expect(
        screen.queryByRole("button", { name: /^Ações: / }),
      ).not.toBeInTheDocument();
    });
  });

  describe("T242 — quem o DP desativa (R-221)", () => {
    it("dp: só contas de colaborador e de gestor têm o menu; RH, DP e financeiro não", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(dpAtor);
      const linhas = (
        [
          ["colaborador", "c"],
          ["gestor", "g"],
          ["rh", "r"],
          ["dp", "d"],
          ["financeiro", "f"],
        ] as const
      ).map(([role, letra]) =>
        usuario({
          id: `id-${letra}`,
          email: `${role}.alvo@example.test`,
          role,
        }),
      );
      mockLista(...linhas);

      render(<ContasAcessoScreen />);
      await screen.findByText("colaborador.alvo@example.test");

      expect(await itensDaLinha("colaborador.alvo@example.test")).toEqual([
        "Desativar conta",
      ]);
      expect(await itensDaLinha("gestor.alvo@example.test")).toEqual([
        "Desativar conta",
      ]);
      for (const role of ["rh", "dp", "financeiro"]) {
        expect(
          screen.queryByRole("button", {
            name: `Ações: ${role}.alvo@example.test`,
          }),
        ).not.toBeInTheDocument();
      }
    });
  });

  describe("T242 — reativar conta (R-223)", () => {
    async function abrirReativacao(ator = rhAtor) {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(ator);
      if (ator.role === "master_tecnico") {
        vi.mocked(listarEmpresasMulti).mockResolvedValue(UMA_EMPRESA);
      }
      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa2@example.test");
      await acaoDaLinha("pessoa2@example.test", "Reativar conta");
      return screen.findByRole("dialog", { name: "Reativar conta" });
    }

    it("abre a janela com o e-mail e o convite por e-mail já escolhido", async () => {
      mockLista(contaDesativada);
      const janela = await abrirReativacao();

      expect(janela).toHaveTextContent("pessoa2@example.test");
      expect(janela).toHaveTextContent(
        "A conta volta com o mesmo papel e a mesma empresa.",
      );
      expect(
        within(janela).getByRole("radio", {
          name: /Enviar convite por e-mail/,
        }),
      ).toBeChecked();
      expect(within(janela).queryByLabelText(/Senha inicial/)).toBeNull();
      expect(reativarConta).not.toHaveBeenCalled();
    });

    it("por convite: reativa sem senha, recarrega e avisa", async () => {
      vi.mocked(listarUsuarios)
        .mockResolvedValueOnce({ items: [contaDesativada], nextCursor: null })
        .mockResolvedValueOnce({
          items: [{ ...contaDesativada, status: "active" }],
          nextCursor: null,
        });
      vi.mocked(reativarConta).mockResolvedValue({
        ...contaDesativada,
        status: "active",
        convite: true,
      });
      const janela = await abrirReativacao();

      fireEvent.click(
        within(janela).getByRole("button", { name: "Reativar conta" }),
      );

      await waitFor(() =>
        expect(reativarConta).toHaveBeenCalledWith(contaDesativada.id, {}),
      );
      await waitFor(() => expect(listarUsuarios).toHaveBeenCalledTimes(2));
      expect(
        await screen.findByRole("status", { name: "Conta reativada" }),
      ).toHaveTextContent(
        "O convite para criar a senha foi enviado para pessoa2@example.test.",
      );
    });

    it("com senha: confere a regra única antes de enviar e reativa com a senha", async () => {
      mockLista(contaDesativada);
      vi.mocked(reativarConta).mockResolvedValue({
        ...contaDesativada,
        status: "active",
      });
      const janela = await abrirReativacao();

      fireEvent.click(
        within(janela).getByRole("radio", { name: /Definir a senha agora/ }),
      );
      const senha = within(janela).getByLabelText(/Senha inicial/);
      fireEvent.change(senha, { target: { value: "curta" } });
      fireEvent.click(
        within(janela).getByRole("button", { name: "Reativar conta" }),
      );
      expect(janela).toHaveTextContent(
        "Use pelo menos 12 caracteres, com letra e número. Evite senhas comuns.",
      );
      expect(await within(janela).findByRole("alert")).toHaveTextContent(
        "A senha precisa ter pelo menos 12 caracteres e um número.",
      );
      // 12+ sem número: a regra única recusa.
      fireEvent.change(senha, { target: { value: "SomenteLetrasAqui" } });
      fireEvent.click(
        within(janela).getByRole("button", { name: "Reativar conta" }),
      );
      expect(await within(janela).findByRole("alert")).toHaveTextContent(
        "A senha precisa ter um número.",
      );
      expect(reativarConta).not.toHaveBeenCalled();

      fireEvent.change(senha, { target: { value: "Senha!Inicial2026#Ok" } });
      fireEvent.click(
        within(janela).getByRole("button", { name: "Reativar conta" }),
      );
      await waitFor(() =>
        expect(reativarConta).toHaveBeenCalledWith(contaDesativada.id, {
          password: "Senha!Inicial2026#Ok",
        }),
      );
      expect(
        await screen.findByRole("status", { name: "Conta reativada" }),
      ).toHaveTextContent(
        "A pessoa já pode entrar com a senha que você definiu.",
      );
    });

    it("senha recusada pelo servidor: a janela diz exatamente o que faltou", async () => {
      mockLista(contaDesativada);
      vi.mocked(reativarConta).mockRejectedValue(
        new ApiError(422, "x", "senha_fraca", ["common_password"]),
      );
      const janela = await abrirReativacao();
      fireEvent.click(
        within(janela).getByRole("radio", { name: /Definir a senha agora/ }),
      );
      fireEvent.change(within(janela).getByLabelText(/Senha inicial/), {
        target: { value: "Senha!Inicial2026#Ok" },
      });
      fireEvent.click(
        within(janela).getByRole("button", { name: "Reativar conta" }),
      );
      expect(await within(janela).findByRole("alert")).toHaveTextContent(
        "Essa senha é comum demais. Escolha outra.",
      );
    });

    it("conta que já voltou a ficar ativa: a janela explica", async () => {
      mockLista(contaDesativada);
      vi.mocked(reativarConta).mockRejectedValue(
        new ApiError(422, "x", "conta_nao_esta_desativada"),
      );
      const janela = await abrirReativacao();
      fireEvent.click(
        within(janela).getByRole("button", { name: "Reativar conta" }),
      );
      expect(await within(janela).findByRole("alert")).toHaveTextContent(
        "Esta conta já está ativa. Atualize a lista.",
      );
    });

    it("dp: nunca vê 'Reativar conta'", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(dpAtor);
      mockLista({ ...contaDesativada, role: "colaborador" });

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa2@example.test");

      expect(
        screen.queryByRole("button", { name: "Ações: pessoa2@example.test" }),
      ).not.toBeInTheDocument();
    });

    it("conta ativa nunca oferece 'Reativar conta'", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      expect(await itensDaLinha("pessoa1@example.test")).not.toContain(
        "Reativar conta",
      );
    });
  });

  describe("redefinição de MFA (T126)", () => {
    it("master e RH veem 'Redefinir MFA'; DP não", async () => {
      for (const ator of [masterAtor, rhAtor]) {
        vi.mocked(obterUsuarioAtual).mockResolvedValue(ator);
        mockLista(contaAtiva);
        vi.mocked(listarEmpresasMulti).mockResolvedValue({
          itens: [],
          pagina: 1,
          tamanhoPagina: 100,
          total: 0,
        });
        const { unmount } = render(<ContasAcessoScreen />);
        await screen.findByText("pessoa1@example.test");
        expect(await itensDaLinha("pessoa1@example.test")).toContain(
          "Redefinir MFA",
        );
        unmount();
        vi.clearAllMocks();
      }

      vi.mocked(obterUsuarioAtual).mockResolvedValue(dpAtor);
      mockLista(contaAtiva);
      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      expect(await itensDaLinha("pessoa1@example.test")).not.toContain(
        "Redefinir MFA",
      );
    });

    it("MFA desativado no servidor (mfaAvailable=false): RH não vê 'Redefinir MFA' (T131)", async () => {
      // Mesmo papel autorizado (RH), mas o servidor informa MFA indisponível —
      // a ação some. O backend continua autoritativo (rota responde 404).
      vi.mocked(obterUsuarioAtual).mockResolvedValue(
        usuario({
          id: "rh-1",
          email: "rh@example.test",
          role: "rh",
          companyId: "empresa-a",
          mfaAvailable: false,
        }),
      );
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      expect(await itensDaLinha("pessoa1@example.test")).toEqual([
        "Alterar papel",
        "Desativar conta",
      ]);
    });

    it("a própria conta nunca oferece 'Redefinir MFA'", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(rhAtor, contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      expect(
        screen.queryByRole("button", { name: "Ações: rh@example.test" }),
      ).not.toBeInTheDocument();
    });

    it("exige confirmação explícita com aviso de revogação de fatores e sessões", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Redefinir MFA");

      const janela = await screen.findByRole("alertdialog", {
        name: "Redefinir MFA?",
      });
      expect(janela).toHaveTextContent(/remove a verificação em duas etapas/i);
      expect(janela).toHaveTextContent(/encerra na hora todas as sessões/i);
      expect(resetarMfa).not.toHaveBeenCalled();
    });

    it("confirmar chama resetarMfa com o id da linha e recarrega a lista", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);
      vi.mocked(resetarMfa).mockResolvedValue(undefined);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Redefinir MFA");
      await screen.findByRole("alertdialog", { name: "Redefinir MFA?" });

      fireEvent.click(screen.getByRole("button", { name: "Redefinir MFA" }));

      await waitFor(() =>
        expect(resetarMfa).toHaveBeenCalledWith(contaAtiva.id),
      );
      await waitFor(() => expect(listarUsuarios).toHaveBeenCalledTimes(2));
      expect(
        await screen.findByRole("status", { name: "MFA redefinido" }),
      ).toBeInTheDocument();
    });

    it("backend nega (403): mostra erro genérico, sem exibir/gerar segredo", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);
      vi.mocked(resetarMfa).mockRejectedValue(
        new ApiError(403, "Acesso negado."),
      );

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");
      await acaoDaLinha("pessoa1@example.test", "Redefinir MFA");
      await screen.findByRole("alertdialog", { name: "Redefinir MFA?" });
      fireEvent.click(screen.getByRole("button", { name: "Redefinir MFA" }));

      expect(
        await screen.findByText(/não tem permissão para redefinir o MFA/i),
      ).toBeInTheDocument();
      const texto = document.body.innerHTML.toLowerCase();
      expect(texto).not.toContain("secret");
      expect(texto).not.toContain("otpauth");
    });
  });

  describe("ausência de autoelevação, privilégio, reativação, exclusão e ID manual", () => {
    it("a própria linha do ator não mostra nenhuma ação administrativa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(rhAtor, contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      const linhaPropria = screen.getByText("rh@example.test").closest("tr")!;
      expect(within(linhaPropria).getByText("Sua conta")).toBeInTheDocument();
      expect(
        within(linhaPropria).queryByRole("button"),
      ).not.toBeInTheDocument();
    });

    it("nunca há botão ou item 'Excluir' em nenhuma linha", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(masterAtor);
      mockLista(contaAtiva, contaDesativada);
      vi.mocked(listarEmpresasMulti).mockResolvedValue(UMA_EMPRESA);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      expect(
        screen.queryByRole("button", { name: /excluir/i }),
      ).not.toBeInTheDocument();
      for (const email of ["pessoa1@example.test", "pessoa2@example.test"]) {
        expect((await itensDaLinha(email)).join(" ")).not.toMatch(/excluir/i);
      }
    });

    it("nenhum campo de texto livre para digitar um ID em toda a tela", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(masterAtor);
      mockLista(contaAtiva);
      vi.mocked(listarEmpresasMulti).mockResolvedValue(UMA_EMPRESA);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      await acaoDaLinha("pessoa1@example.test", "Alterar papel");
      await screen.findByRole("dialog", { name: "Alterar papel" });

      // Nenhum <input type="text"> em lugar nenhum (e-mail/senha são
      // e-mail/senha do FORMULÁRIO DE CRIAÇÃO, não campos de id).
      const inputsTexto = document.querySelectorAll('input[type="text"]');
      expect(inputsTexto.length).toBe(0);
    });
  });

  describe("sessão expirada (401)", () => {
    it("401 ao identificar o ator: chama onSessaoAtualEncerrada, nunca mostra 'Sem permissão'", async () => {
      const onSessaoAtualEncerrada = vi.fn();
      vi.mocked(obterUsuarioAtual).mockRejectedValue(
        new ApiError(401, "Não autorizado."),
      );

      render(
        <ContasAcessoScreen onSessaoAtualEncerrada={onSessaoAtualEncerrada} />,
      );

      await waitFor(() =>
        expect(onSessaoAtualEncerrada).toHaveBeenCalledTimes(1),
      );
      expect(screen.queryByText("Sem permissão")).not.toBeInTheDocument();
      expect(listarUsuarios).not.toHaveBeenCalled();
    });

    it("401 ao carregar a lista: chama onSessaoAtualEncerrada", async () => {
      const onSessaoAtualEncerrada = vi.fn();
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      vi.mocked(listarUsuarios).mockRejectedValue(
        new ApiError(401, "Não autorizado."),
      );

      render(
        <ContasAcessoScreen onSessaoAtualEncerrada={onSessaoAtualEncerrada} />,
      );

      await waitFor(() =>
        expect(onSessaoAtualEncerrada).toHaveBeenCalledTimes(1),
      );
    });
  });

  describe("segredo, storage e acessibilidade", () => {
    it("nunca grava em localStorage/sessionStorage ao longo do fluxo completo", async () => {
      const localStorageSpy = vi.spyOn(Storage.prototype, "setItem");
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);
      vi.mocked(alterarPapel).mockResolvedValue(contaAtiva);
      vi.mocked(desativarConta).mockResolvedValue(undefined);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      await acaoDaLinha("pessoa1@example.test", "Alterar papel");
      await screen.findByRole("dialog", { name: "Alterar papel" });
      fireEvent.click(screen.getByRole("button", { name: "Salvar papel" }));
      await waitFor(() => expect(alterarPapel).toHaveBeenCalled());

      expect(localStorageSpy).not.toHaveBeenCalled();
    });

    it("nenhum texto renderizado contém segredo técnico (hash/token/cookie)", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      const texto = document.body.innerHTML.toLowerCase();
      for (const termo of [
        "passwordhash",
        "csrftoken",
        "cookie",
        "sessionid",
      ]) {
        expect(texto).not.toContain(termo);
      }
    });

    it("campos do formulário de criação têm rótulo associado (acessível)", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");
      await abrirNovaConta();

      expect(screen.getByLabelText(/^E-mail/)).toBeInTheDocument();
      expect(
        screen.getByLabelText(/Enviar convite por e-mail/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByLabelText(/Definir a senha agora/));
      expect(screen.getByLabelText(/^Senha inicial/)).toBeInTheDocument();
      expect(
        screen.getByRole("combobox", { name: /^Papel da nova conta/ }),
      ).toBeInTheDocument();
    });

    it("T240 — nota de MFA em linguagem simples, sempre visível", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);

      expect(
        await screen.findByText(
          /verificação em duas etapas \(MFA\) é opcional por enquanto/i,
        ),
      ).toBeInTheDocument();
    });

    it("nunca declara conformidade legal", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockListaVazia();

      render(<ContasAcessoScreen />);
      await screen.findByText("Nenhuma conta encontrada");

      const texto = document.body.innerHTML.toLowerCase();
      for (const termo of ["lgpd", "conformidade", "compliance", "legal"]) {
        expect(texto).not.toContain(termo);
      }
    });
  });

  describe("apresentação de datas (T154)", () => {
    it("'Criada em' mostra o instante em America/Sao_Paulo, não o UTC cru", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(contaAtiva);

      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa1@example.test");

      // `createdAt` é `2026-01-05T10:00:00.000Z`. Em São Paulo (UTC-3, sem
      // horário de verão desde 2019) são 07:00 do dia 05. Antes da T154 a
      // tela fatiava o ISO e exibia "2026-01-05 10:00" — três horas a mais.
      expect(screen.getByText("05/01/2026 às 07:00")).toBeInTheDocument();
      expect(screen.queryByText("2026-01-05 10:00")).not.toBeInTheDocument();

      // Guarda de regressão: varre o texto visível inteiro da tela, não só a
      // célula acima — qualquer ISO que reapareça em outra coluna, badge ou
      // rodapé reprova aqui. O `value` de campo de formulário fica fora do
      // alcance por ser atributo: é contrato com a API, não apresentação.
      expectSemIsoVisivel(document.body);
    });
  });
  describe("T245 — convites pendentes", () => {
    const pendente = usuario({
      id: "conta-3",
      email: "pessoa3@example.test",
      role: "colaborador",
      status: "active",
      convitePendente: true,
      ultimoAcessoEm: null,
    });
    const jaEntrou = {
      ...contaAtiva,
      convitePendente: false,
      ultimoAcessoEm: "2026-12-09T13:30:00.000Z",
    };

    it("R-01/R-02: situação 'Convite pendente' e coluna 'Último acesso'", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(pendente, jaEntrou);
      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa3@example.test");

      expect(
        screen.getByRole("columnheader", { name: "Último acesso" }),
      ).toBeInTheDocument();
      const linhaPendente = screen
        .getByText("pessoa3@example.test")
        .closest("tr")!;
      expect(linhaPendente).toHaveTextContent("Convite pendente");
      expect(linhaPendente).toHaveTextContent("Nunca acessou");
      const linhaAtiva = screen
        .getByText("pessoa1@example.test")
        .closest("tr")!;
      expect(linhaAtiva).toHaveTextContent("Ativa");
      // 13:30 UTC = 10:30 em São Paulo.
      expect(linhaAtiva).toHaveTextContent("09/12/2026 às 10:30");
      expectSemIsoVisivel(document.body);
    });

    it("R-03/R-04: a conta pendente oferece reenviar e cancelar (não 'Desativar conta')", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(pendente, jaEntrou);
      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa3@example.test");

      const itens = await itensDaLinha("pessoa3@example.test");
      expect(itens).toContain("Reenviar convite");
      expect(itens).toContain("Cancelar convite");
      expect(itens).not.toContain("Desativar conta");
      const daAtiva = await itensDaLinha("pessoa1@example.test");
      expect(daAtiva).not.toContain("Reenviar convite");
      expect(daAtiva).toContain("Desativar conta");
    });

    it("R-03: reenviar confirma com o e-mail, chama a API, recarrega e avisa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(pendente);
      vi.mocked(reenviarConvite).mockResolvedValue({
        ...pendente,
        convite: true,
      });
      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa3@example.test");

      await acaoDaLinha("pessoa3@example.test", "Reenviar convite");
      const janela = await screen.findByRole("dialog", {
        name: "Reenviar convite?",
      });
      expect(janela).toHaveTextContent("pessoa3@example.test");
      expect(janela).toHaveTextContent(
        "Um novo link para criar a senha, válido por 7 dias, será enviado. O link anterior deixa de valer.",
      );
      expect(reenviarConvite).not.toHaveBeenCalled();
      fireEvent.click(
        within(janela).getByRole("button", { name: "Reenviar convite" }),
      );

      await waitFor(() =>
        expect(reenviarConvite).toHaveBeenCalledWith(pendente.id),
      );
      await waitFor(() => expect(listarUsuarios).toHaveBeenCalledTimes(2));
      expect(
        await screen.findByRole("status", { name: "Convite reenviado" }),
      ).toHaveTextContent(
        "Um novo convite para criar a senha foi enviado para pessoa3@example.test.",
      );
    });

    it("R-05: se a pessoa já entrou, a janela explica e não fecha", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(pendente);
      vi.mocked(reenviarConvite).mockRejectedValue(
        new ApiError(422, "x", "conta_ja_acessou"),
      );
      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa3@example.test");
      await acaoDaLinha("pessoa3@example.test", "Reenviar convite");
      const janela = await screen.findByRole("dialog", {
        name: "Reenviar convite?",
      });
      fireEvent.click(
        within(janela).getByRole("button", { name: "Reenviar convite" }),
      );
      expect(await within(janela).findByRole("alert")).toHaveTextContent(
        "Esta pessoa já entrou no sistema. Atualize a lista.",
      );
    });

    it("R-04: cancelar o convite desativa a conta e avisa", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(rhAtor);
      mockLista(pendente);
      vi.mocked(desativarConta).mockResolvedValue(undefined);
      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa3@example.test");

      await acaoDaLinha("pessoa3@example.test", "Cancelar convite");
      const janela = await screen.findByRole("alertdialog", {
        name: "Cancelar convite?",
      });
      expect(janela).toHaveTextContent("pessoa3@example.test");
      expect(janela).toHaveTextContent(
        "O link enviado deixa de valer e a conta fica desativada. Você pode reativá-la depois.",
      );
      fireEvent.click(
        within(janela).getByRole("button", { name: "Cancelar convite" }),
      );
      await waitFor(() =>
        expect(desativarConta).toHaveBeenCalledWith(pendente.id),
      );
      expect(
        await screen.findByRole("status", { name: "Convite cancelado" }),
      ).toHaveTextContent("O convite de pessoa3@example.test foi cancelado.");
    });

    it("R-05: o DP cancela convite de colaborador, mas não reenvia", async () => {
      vi.mocked(obterUsuarioAtual).mockResolvedValue(dpAtor);
      mockLista(pendente);
      render(<ContasAcessoScreen />);
      await screen.findByText("pessoa3@example.test");
      const itens = await itensDaLinha("pessoa3@example.test");
      expect(itens).toContain("Cancelar convite");
      expect(itens).not.toContain("Reenviar convite");
    });
  });
});
