/**
 * T180 — o modal do cadastro rápido de Departamento, Cargo e Unidade.
 *
 * Prende o que a decisão de 2026-10-23 exige do modal em si — desde a T247
 * (AJ-06), só o nome (o código é gerado no servidor) —: validação local antes
 * de enviar, a empresa ativa no corpo, toda recusa DENTRO do modal (sem
 * fechá-lo) e a trava contra duplo envio. O que acontece na admissão em volta
 * (seletor, foco de volta, dados preservados) está em
 * `NovaAdmissaoScreen.test.tsx`.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, vi } from "vitest";
import { it } from "../../test/itAssentado";
import {
  ModalReferenciaRapida,
  type TipoReferenciaRapida,
} from "./ModalReferenciaRapida";
import { criarDepartamento, criarUnidade } from "../../api/organizacaoClient";
import { criarCargo } from "../../api/cargoClient";
import { CsrfSessionExpiredError } from "../../api/csrfClient";
import {
  ProvedorDeEdicoes,
  RegistroDeEdicoes,
} from "../../app/edicoesPendentes";

vi.mock("../../api/organizacaoClient");
vi.mock("../../api/cargoClient");

const EMPRESA_ID = "44444444-4444-4444-4444-444444444444";

/** O que o servidor devolve no 201 (dados sintéticos). */
function criada(codigo: string, nome: string) {
  return {
    id: "99999999-9999-4999-8999-999999999999",
    codigo,
    nome,
    empresaId: EMPRESA_ID,
    status: "ativo",
    criadoEm: "2026-10-23T12:00:00.000Z",
    atualizadoEm: "2026-10-23T12:00:00.000Z",
  };
}

/** Recusa lida por forma, como o `ApiError` real (o automock não a monta). */
function recusa(status: number, codigo?: string) {
  return Object.assign(new Error("recusado"), {
    status,
    ...(codigo ? { codigo } : {}),
  });
}

const CLIENTES = {
  departamento: criarDepartamento,
  cargo: criarCargo,
  unidade: criarUnidade,
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(criarDepartamento).mockResolvedValue(
    criada("DEP_NOVO", "Departamento Sintético"),
  );
  vi.mocked(criarCargo).mockResolvedValue(
    criada("CAR_NOVO", "Cargo Sintético"),
  );
  vi.mocked(criarUnidade).mockResolvedValue(
    criada("UNI_NOVA", "Unidade Sintética"),
  );
});

function montar(
  tipo: TipoReferenciaRapida | null = "departamento",
  recarga: () => Promise<boolean> = () => Promise.resolve(true),
) {
  const onFechar = vi.fn();
  const onCriada = vi.fn();
  const onRecarregar = vi.fn(recarga);
  const resultado = render(
    <ModalReferenciaRapida
      tipo={tipo}
      empresaId={EMPRESA_ID}
      onFechar={onFechar}
      onCriada={onCriada}
      onRecarregar={onRecarregar}
    />,
  );
  return { onFechar, onCriada, onRecarregar, ...resultado };
}

const dialogo = () => screen.getByRole("dialog");
const nome = () => within(dialogo()).getByLabelText(/^Nome/);
const cadastrar = () =>
  within(dialogo()).getByRole("button", { name: /^(Cadastrar|Cadastrando…)$/ });

function preencher(valorNome: string) {
  fireEvent.change(nome(), { target: { value: valorNome } });
}

describe("T180 — modal de cadastro rápido", () => {
  it.each([
    ["departamento", "Cadastrar departamento"],
    ["cargo", "Cadastrar cargo"],
    ["unidade", "Cadastrar unidade"],
  ] as const)("%s: diálogo com o título próprio", (tipo, titulo) => {
    montar(tipo);
    expect(screen.getByRole("dialog", { name: titulo })).toBeInTheDocument();
  });

  it("fechado, não mostra nada", () => {
    montar(null);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("T247 (AJ-06) — só o Nome, obrigatório e com o foco inicial; sem Código", () => {
    montar();
    const campos = within(dialogo()).getAllByRole("textbox");
    expect(campos).toHaveLength(1);
    expect(nome()).toHaveFocus();
    expect(nome()).toHaveAttribute("aria-required", "true");
    expect(within(dialogo()).queryByLabelText(/Código/)).toBeNull();
    expect(dialogo()).toHaveAccessibleDescription(
      "Só o nome, na empresa ativa. A admissão em edição continua como está.",
    );
    // Nada de CBO, salário, descrição, hierarquia ou responsáveis.
    for (const proibido of [
      /CBO/i,
      /Salário/i,
      /Descrição/i,
      /Atividades/i,
      /Responsável/i,
      /Superior/i,
    ]) {
      expect(within(dialogo()).queryByLabelText(proibido)).toBeNull();
    }
  });

  it("Escape e Cancelar fecham sem chamar o servidor", () => {
    const { onFechar } = montar();
    preencher("Algum nome");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onFechar).toHaveBeenCalledTimes(1);
    fireEvent.click(
      within(dialogo()).getByRole("button", { name: "Cancelar" }),
    );
    expect(onFechar).toHaveBeenCalledTimes(2);
    expect(criarDepartamento).not.toHaveBeenCalled();
  });

  it.each([
    ["", "Nome é obrigatório."],
    ["   ", "Nome é obrigatório."],
    ["n".repeat(161), "Nome deve ter no máximo 160 caracteres."],
  ] as const)(
    "nome %j inválido: nenhuma chamada, erro no campo e foco nele",
    (valorNome, mensagem) => {
      const { onFechar } = montar();
      preencher(valorNome);
      fireEvent.click(cadastrar());
      expect(criarDepartamento).not.toHaveBeenCalled();
      expect(nome()).toHaveAttribute("aria-invalid", "true");
      expect(nome()).toHaveAccessibleDescription(
        expect.stringContaining(mensagem),
      );
      expect(nome()).toHaveFocus();
      expect(onFechar).not.toHaveBeenCalled();
    },
  );

  it.each(["departamento", "cargo", "unidade"] as const)(
    "%s: envia só o nome aparado com a empresa ativa (sem código) e devolve o criado",
    async (tipo) => {
      const { onCriada, onFechar } = montar(tipo);
      preencher("  Referência Sintética  ");
      fireEvent.click(cadastrar());
      await waitFor(() => expect(onCriada).toHaveBeenCalledTimes(1));
      expect(CLIENTES[tipo]).toHaveBeenCalledWith({
        nome: "Referência Sintética",
        empresaId: EMPRESA_ID,
      });
      expect(onCriada.mock.calls[0]![0]).toBe(tipo);
      expect(onCriada.mock.calls[0]![1]).toMatchObject({ status: "ativo" });
      expect(onFechar).not.toHaveBeenCalled();
    },
  );

  it("trava contra duplo envio e mostra Cadastrando…", async () => {
    let resolver: (v: ReturnType<typeof criada>) => void = () => undefined;
    vi.mocked(criarDepartamento).mockReturnValue(
      new Promise((r) => {
        resolver = r;
      }),
    );
    const { onCriada, onFechar } = montar();
    preencher("Departamento Sintético");
    fireEvent.click(cadastrar());
    fireEvent.click(cadastrar());
    expect(criarDepartamento).toHaveBeenCalledTimes(1);
    expect(cadastrar()).toHaveTextContent("Cadastrando…");
    expect(cadastrar()).toHaveAttribute("aria-disabled", "true");
    // Durante o envio, nem Escape nem Cancelar fecham.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      within(dialogo()).getByRole("button", { name: "Cancelar" }),
    ).toBeDisabled();
    expect(onFechar).not.toHaveBeenCalled();
    await act(async () => {
      resolver(criada("DEP_NOVO", "Departamento Sintético"));
    });
    expect(onCriada).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "departamento",
      "nome_em_uso",
      "Já existe um departamento ativo com este nome. Escolha o existente no seletor.",
    ],
    [
      "unidade",
      "nome_em_uso",
      "Já existe uma unidade ativa com este nome. Escolha a existente no seletor.",
    ],
    [
      "cargo",
      "nome_inativo",
      "Já existe um cargo inativo com este nome, e nada foi criado. A reativação é feita na Estrutura.",
    ],
    [
      "departamento",
      "codigo_indisponivel",
      "Não há código automático livre para este nome, e nada foi criado. Use outro nome.",
    ],
  ] as const)(
    "T247 (AJ-06) — %s, 409 %s: erro no Nome, foco nele, modal aberto e nome mantido",
    async (tipo, motivo, mensagem) => {
      vi.mocked(CLIENTES[tipo]).mockRejectedValue(recusa(409, motivo));
      const { onFechar, onCriada, onRecarregar } = montar(tipo);
      preencher("Referência Repetida");
      fireEvent.click(cadastrar());
      await waitFor(() =>
        expect(nome()).toHaveAccessibleDescription(
          expect.stringContaining(mensagem),
        ),
      );
      expect(nome()).toHaveAttribute("aria-invalid", "true");
      expect(nome()).toHaveFocus();
      expect(nome()).toHaveValue("Referência Repetida");
      expect(dialogo()).toBeInTheDocument();
      expect(onFechar).not.toHaveBeenCalled();
      expect(onCriada).not.toHaveBeenCalled();
      expect(onRecarregar).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["400", () => recusa(400), "O servidor recusou os dados. Revise o nome."],
    [
      "403 csrf_invalido",
      () => recusa(403, "csrf_invalido"),
      "Esta página ficou desatualizada. Cadastre novamente; seus dados foram mantidos.",
    ],
    [
      "403 sem código",
      () => recusa(403),
      "Seu perfil não tem permissão para cadastrar departamentos.",
    ],
    [
      "401",
      () => recusa(401),
      "Sua sessão expirou. Entre de novo para continuar; os dados digitados foram mantidos nesta página.",
    ],
    [
      "sessão expirada ao renovar o token",
      () => new CsrfSessionExpiredError(),
      "Sua sessão expirou. Entre de novo para continuar; os dados digitados foram mantidos nesta página.",
    ],
    [
      "404",
      () => recusa(404),
      "A empresa ativa não pôde ser confirmada. Feche este cadastro e abra a página de novo.",
    ],
  ])(
    "%s: mensagem geral, modal aberto, sem recarregar a lista",
    async (_caso, erro, mensagem) => {
      vi.mocked(criarDepartamento).mockRejectedValue(erro());
      const { onFechar, onRecarregar } = montar();
      preencher("Departamento Sintético");
      fireEvent.click(cadastrar());
      const alerta = await within(dialogo()).findByRole("alert");
      expect(alerta).toHaveTextContent(mensagem);
      expect(dialogo()).toBeInTheDocument();
      expect(nome()).toHaveValue("Departamento Sintético");
      expect(onFechar).not.toHaveBeenCalled();
      expect(onRecarregar).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["cargo", "Seu perfil não tem permissão para cadastrar cargos."],
    ["unidade", "Seu perfil não tem permissão para cadastrar unidades."],
  ] as const)(
    "403 em %s: a mensagem nomeia a referência",
    async (tipo, msg) => {
      vi.mocked(CLIENTES[tipo]).mockRejectedValue(recusa(403));
      montar(tipo);
      preencher("Referência Sintética");
      fireEvent.click(cadastrar());
      expect(await within(dialogo()).findByRole("alert")).toHaveTextContent(
        msg,
      );
    },
  );

  it.each([
    ["rede", () => new TypeError("Failed to fetch")],
    ["500", () => recusa(500)],
    ["503", () => recusa(503)],
  ])(
    "%s: não afirma nem nega o cadastro e pede a recarga da lista",
    async (_caso, erro) => {
      vi.mocked(criarCargo).mockRejectedValue(erro());
      const { onFechar, onRecarregar } = montar("cargo");
      preencher("Cargo Sintético");
      fireEvent.click(cadastrar());
      await waitFor(() =>
        expect(within(dialogo()).getByRole("alert")).toHaveTextContent(
          "Não foi possível confirmar se o cadastro foi feito. A lista foi atualizada: confira se a referência já aparece antes de tentar de novo.",
        ),
      );
      expect(onRecarregar).toHaveBeenCalledWith("cargo");
      expect(onFechar).not.toHaveBeenCalled();
      // O que foi digitado fica.
      expect(nome()).toHaveValue("Cargo Sintético");
    },
  );

  // T180 (revisão) — a mensagem só diz que a lista foi atualizada depois que
  // a recarga terminou, e nunca quando ela falhou.
  it("rede: enquanto a recarga não termina, não diz que a lista foi atualizada", async () => {
    vi.mocked(criarCargo).mockRejectedValue(new TypeError("Failed to fetch"));
    let concluir: (atualizada: boolean) => void = () => undefined;
    montar(
      "cargo",
      () =>
        new Promise<boolean>((r) => {
          concluir = r;
        }),
    );
    preencher("Cargo Sintético");
    fireEvent.click(cadastrar());
    const alerta = await within(dialogo()).findByRole("alert");
    expect(alerta).toHaveTextContent(
      "Não foi possível confirmar se o cadastro foi feito. Atualizando a lista para você conferir…",
    );
    expect(alerta).not.toHaveTextContent(/foi atualizada/);
    await act(async () => concluir(true));
    expect(within(dialogo()).getByRole("alert")).toHaveTextContent(
      "A lista foi atualizada: confira se a referência já aparece antes de tentar de novo.",
    );
  });

  it.each([
    ["a leitura falhou", () => Promise.resolve(false)],
    ["a recarga rejeitou", () => Promise.reject(new Error("falhou"))],
  ])(
    "rede e %s: diz que a lista não pôde ser atualizada, sem fechar",
    async (_caso, recarga) => {
      vi.mocked(criarUnidade).mockRejectedValue(recusa(503));
      const { onFechar } = montar("unidade", recarga);
      preencher("Unidade Sintética");
      fireEvent.click(cadastrar());
      await waitFor(() =>
        expect(within(dialogo()).getByRole("alert")).toHaveTextContent(
          "Não foi possível confirmar se o cadastro foi feito, e a lista não pôde ser atualizada. Confira o seletor antes de tentar de novo: se o nome já estiver em uso, o aviso aparece no campo.",
        ),
      );
      expect(within(dialogo()).getByRole("alert")).not.toHaveTextContent(
        /foi atualizada/,
      );
      expect(onFechar).not.toHaveBeenCalled();
      expect(nome()).toHaveValue("Unidade Sintética");
    },
  );

  it("o resultado de uma recarga antiga não muda a mensagem de uma tentativa nova", async () => {
    vi.mocked(criarDepartamento)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(recusa(409, "nome_em_uso"));
    let concluir: (atualizada: boolean) => void = () => undefined;
    montar(
      "departamento",
      () =>
        new Promise<boolean>((r) => {
          concluir = r;
        }),
    );
    preencher("Departamento Sintético");
    fireEvent.click(cadastrar());
    await within(dialogo()).findByRole("alert");
    // Nova tentativa: o servidor já tinha gravado e responde 409.
    fireEvent.click(cadastrar());
    await waitFor(() =>
      expect(nome()).toHaveAccessibleDescription(
        /Já existe um departamento ativo com este nome\./,
      ),
    );
    await act(async () => concluir(false));
    // Só o erro do campo (que também é alerta); nada sobre a lista.
    expect(dialogo()).not.toHaveTextContent(/lista/);
    expect(nome()).toHaveAccessibleDescription(
      /Já existe um departamento ativo com este nome\./,
    );
  });

  it("fechar e abrir de novo não herda o aviso de uma recarga anterior", async () => {
    vi.mocked(criarCargo).mockRejectedValue(new TypeError("Failed to fetch"));
    let concluir: (atualizada: boolean) => void = () => undefined;
    const recarga = () =>
      new Promise<boolean>((r) => {
        concluir = r;
      });
    const { rerender, onFechar, onCriada } = montar("cargo", recarga);
    preencher("Cargo Sintético");
    fireEvent.click(cadastrar());
    await within(dialogo()).findByRole("alert");
    fireEvent.click(
      within(dialogo()).getByRole("button", { name: "Cancelar" }),
    );
    expect(onFechar).toHaveBeenCalledTimes(1);
    const props = {
      empresaId: EMPRESA_ID,
      onFechar,
      onCriada,
      onRecarregar: vi.fn(recarga),
    };
    rerender(<ModalReferenciaRapida tipo={null} {...props} />);
    rerender(<ModalReferenciaRapida tipo="cargo" {...props} />);
    await act(async () => concluir(true));
    expect(within(dialogo()).queryByRole("alert")).toBeNull();
    expect(dialogo()).not.toHaveTextContent(/lista/);
    expect(nome()).toHaveValue("");
  });

  it("depois de uma recusa, corrigir o nome limpa o erro do campo", async () => {
    vi.mocked(criarDepartamento).mockRejectedValueOnce(
      recusa(409, "nome_em_uso"),
    );
    montar();
    preencher("Departamento Repetido");
    fireEvent.click(cadastrar());
    await waitFor(() => expect(nome()).toHaveAttribute("aria-invalid", "true"));
    fireEvent.change(nome(), { target: { value: "Departamento Outro" } });
    expect(nome()).not.toHaveAttribute("aria-invalid");
  });
});

// ---------------------------------------------------------------------------
// T189 (B1) — o que foi digitado aqui é edição pendente. Sem isto, uma troca
// de empresa feita em outra aba descartava o nome sem perguntar.
// ---------------------------------------------------------------------------

describe("T189 (B1) — o nome digitado é edição pendente", () => {
  function montarComRegistro(
    tipo: TipoReferenciaRapida | null = "departamento",
  ) {
    const registro = new RegistroDeEdicoes();
    const props = {
      empresaId: EMPRESA_ID,
      onFechar: vi.fn(),
      onCriada: vi.fn(),
      onRecarregar: vi.fn(() => Promise.resolve(true)),
    };
    const resultado = render(
      <ProvedorDeEdicoes registro={registro}>
        <ModalReferenciaRapida tipo={tipo} {...props} />
      </ProvedorDeEdicoes>,
    );
    return {
      registro,
      fechar: () =>
        resultado.rerender(
          <ProvedorDeEdicoes registro={registro}>
            <ModalReferenciaRapida tipo={null} {...props} />
          </ProvedorDeEdicoes>,
        ),
    };
  }
  const nome = () => screen.getByLabelText(/^Nome/);

  it("aberto e vazio: nenhuma pendência", () => {
    const { registro } = montarComRegistro();
    expect(registro.obter().pendentes).toEqual([]);
  });

  it("nome preenchido: pendente; apagado, deixa de ser", () => {
    const { registro } = montarComRegistro("unidade");
    fireEvent.change(nome(), { target: { value: "Unidade Sintética" } });
    expect(registro.obter().pendentes).toEqual(["Cadastrar unidade"]);
    fireEvent.change(nome(), { target: { value: "" } });
    expect(registro.obter().pendentes).toEqual([]);
  });

  it("só o nome do cargo preenchido: pendente", () => {
    const { registro } = montarComRegistro("cargo");
    fireEvent.change(nome(), { target: { value: "Cargo Sintético" } });
    expect(registro.obter().pendentes).toEqual(["Cadastrar cargo"]);
  });

  it("fechado, sai do registro", () => {
    const { registro, fechar } = montarComRegistro();
    fireEvent.change(nome(), { target: { value: "Departamento X" } });
    fechar();
    expect(registro.obter().pendentes).toEqual([]);
  });
});
