import { Profiler } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, vi } from "vitest";
import { it } from "../../test/itAssentado";
import * as api from "../../api/portalClient";
import {
  ProvedorDeEdicoes,
  RegistroDeEdicoes,
} from "../../app/edicoesPendentes";
import {
  EditarMeusDadosPortal,
  mudancasDe,
  valoresIniciais,
} from "./EditarMeusDadosPortal";
import { comPortal, contextoFalso, DADOS_SINTETICOS } from "./testeDoPortalB";
import * as usuarios from "../../api/usersClient";
import { conferirFoto, ufDoCep } from "./EditarMeusDadosPortal";
import { consumirAbaPedida, pedirSecaoDaEdicao } from "./navegacaoDeMeusDados";

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  obterDados: vi.fn(),
  pedirAlteracao: vi.fn(),
  consultarCep: vi.fn(),
}));
vi.mock("../../api/usersClient", async (original) => ({
  ...(await original<typeof import("../../api/usersClient")>()),
  obterUsuarioAtual: vi.fn(),
  enviarFotoPropria: vi.fn(),
  removerFotoPropria: vi.fn(),
}));
const consultarCep = vi.mocked(api.consultarCep);
const obterUsuarioAtual = vi.mocked(usuarios.obterUsuarioAtual);
const enviarFotoPropria = vi.mocked(usuarios.enviarFotoPropria);

const obterDados = vi.mocked(api.obterDados);
const pedirAlteracao = vi.mocked(api.pedirAlteracao);

function montar(contexto = contextoFalso()) {
  const registro = new RegistroDeEdicoes();
  render(
    <ProvedorDeEdicoes registro={registro}>
      {comPortal(<EditarMeusDadosPortal />, contexto)}
    </ProvedorDeEdicoes>,
  );
  return { registro, contexto };
}

/** T224 — Editar meus dados: pedido ao RH, só o que mudou, com a guarda. */
describe("EditarMeusDadosPortal", () => {
  beforeEach(() => {
    obterDados.mockReset();
    pedirAlteracao.mockReset();
    consultarCep.mockReset();
    enviarFotoPropria.mockReset();
    obterDados.mockResolvedValue(DADOS_SINTETICOS);
    obterUsuarioAtual.mockResolvedValue({
      fotoVersao: null,
      perfilAtualizadoEm: "2026-11-01T00:00:00.000Z",
    } as never);
  });

  it("só os campos alterados entram no pedido (máscara não conta)", () => {
    const inicial = valoresIniciais(DADOS_SINTETICOS);
    expect(mudancasDe(inicial, inicial)).toEqual({});
    expect(
      mudancasDe(inicial, { ...inicial, celular: "11900000000", bairro: "" }),
    ).toEqual({ bairro: null });
    expect(mudancasDe(inicial, { ...inicial, numero: "20" })).toEqual({
      numero: "20",
    });
  });

  it("alterar marca a pendência na guarda; enviar manda só o que mudou", async () => {
    pedirAlteracao.mockResolvedValue({} as never);
    const { registro, contexto } = montar();
    const numero = await screen.findByLabelText("Número");
    expect(screen.getByText("Nenhuma alteração")).toBeInTheDocument();
    fireEvent.change(numero, { target: { value: "20" } });
    expect(registro.obter().pendentes).toEqual(["Editar meus dados"]);
    expect(
      screen.getByText(/Você tem alterações não salvas \(1 campo\)/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Enviar para aprovação" }),
    );
    expect(pedirAlteracao).toHaveBeenCalledWith({ numero: "20" });
    // T247 (AJ-24): êxito no aviso flutuante (sobrevive à volta a Meus dados).
    expect(
      (await screen.findByText("Pedido enviado ao RH.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
    await waitFor(() => expect(contexto.navegar).toHaveBeenCalledWith("dados"));
    expect(registro.obter().pendentes).toEqual([]);
  });

  it("T247: o que se digita assim que o formulário aparece não se perde", async () => {
    const registro = new RegistroDeEdicoes();
    // O Profiler avisa dentro do commit: o formulário já está na tela e os
    // efeitos da montagem ainda não rodaram. É o instante mais cedo possível.
    let digitou = false;
    const digitarNaHora = () => {
      const campo = screen.queryByLabelText<HTMLInputElement>("Número");
      if (!campo || digitou) return;
      digitou = true;
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(campo, "20");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    };
    render(
      <Profiler id="editar" onRender={digitarNaHora}>
        <ProvedorDeEdicoes registro={registro}>
          {comPortal(<EditarMeusDadosPortal />, contextoFalso())}
        </ProvedorDeEdicoes>
      </Profiler>,
    );
    const numero = await screen.findByLabelText("Número");
    await act(async () => {});
    expect(digitou).toBe(true);
    expect(numero).toHaveValue("20");
    expect(registro.obter().pendentes).toEqual(["Editar meus dados"]);
  });

  it("Descartar volta ao cadastro e tira a pendência", async () => {
    const { registro } = montar();
    const bairro = await screen.findByLabelText("Bairro");
    fireEvent.change(bairro, { target: { value: "Centrox" } });
    expect(registro.obter().pendentes).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(bairro).toHaveValue("Centro");
    expect(registro.obter().pendentes).toEqual([]);
  });

  it("recusa por campo vem do servidor e marca o campo", async () => {
    pedirAlteracao.mockRejectedValue(
      new api.ErroDoPortal(422, {
        codigo: "dados_recusados",
        campos: [{ campo: "emailPessoal", motivo: "invalido" }],
      }),
    );
    montar();
    const email = await screen.findByLabelText("E-mail pessoal");
    fireEvent.change(email, { target: { value: "outra@example.test" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Enviar para aprovação" }),
    );
    expect(await screen.findByText(/Confira o e-mail/)).toBeInTheDocument();
    expect(email).toHaveAttribute("aria-invalid", "true");
  });

  it("com pedido pendente, mostra o pedido e não deixa enviar outro", async () => {
    obterDados.mockResolvedValue({
      ...DADOS_SINTETICOS,
      pendente: {
        id: "alt-1",
        colaborador: { id: "c1", nome: "Ana" },
        situacao: "pendente",
        mudancas: [
          { campo: "bairro", rotulo: "Bairro", de: "Centro", para: "Sé" },
        ],
        pedidoEm: "2026-12-01T12:00:00.000Z",
        decididoEm: null,
        motivoRecusa: null,
      },
    });
    montar();
    expect(
      await screen.findByText("Você já tem um pedido aguardando o RH"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Bairro")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Enviar para aprovação" }),
    ).toBeDisabled();
  });

  it("navegação por seções: ponto na seção alterada", async () => {
    montar();
    const nav = await screen.findByRole("navigation", {
      name: "Seções da edição",
    });
    expect(
      within(nav)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([
      "Dados pessoais",
      "Endereço",
      "Contato de emergência",
      "Formação",
    ]);
    fireEvent.change(screen.getByLabelText("Bairro"), {
      target: { value: "Sé" },
    });
    expect(
      within(nav).getByRole("button", { name: /Endereço/ }),
    ).toHaveTextContent("(alterada)");
    expect(
      within(nav).getByRole("button", { name: /Dados pessoais/ }),
    ).not.toHaveTextContent("(alterada)");
  });

  it("a seção pedida por Seu cadastro recebe o foco", async () => {
    pedirSecaoDaEdicao("emergencia");
    montar();
    const titulo = await screen.findByRole("heading", {
      name: "Contato de emergência",
    });
    await waitFor(() => expect(titulo).toHaveFocus());
  });

  it("a UF do CEP vem como sigla", () => {
    expect(ufDoCep({ uf: "sp", estado: "São Paulo" })).toBe("SP");
    expect(ufDoCep({ uf: null, estado: "RJ" })).toBe("RJ");
    expect(ufDoCep({ uf: null, estado: "Rio de Janeiro" })).toBeNull();
    expect(ufDoCep({ uf: "XX", estado: null })).toBeNull();
  });

  it("ajudas: da seção e dos campos de contato", async () => {
    montar();
    expect(
      await screen.findByText("Como a empresa fala com você fora do trabalho."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Quem avisar se algo acontecer com você no trabalho."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail pessoal")).toHaveAccessibleDescription(
      "Diferente do e-mail da empresa.",
    );
    expect(
      screen.getByLabelText("Telefone pessoal"),
    ).toHaveAccessibleDescription("Com DDD.");
  });

  it("CEP completo preenche o endereço; CEP inexistente avisa", async () => {
    consultarCep.mockResolvedValueOnce({
      cep: "20040002",
      logradouro: "Rua Sintética Nova",
      bairro: "Centro",
      cidade: "Rio de Janeiro",
      uf: "RJ",
      estado: "Rio de Janeiro",
    });
    montar();
    const cep = await screen.findByLabelText("CEP");
    fireEvent.change(cep, { target: { value: "20040002" } });
    expect(cep).toHaveValue("20040-002");
    await waitFor(() =>
      expect(screen.getByLabelText("Cidade")).toHaveValue("Rio de Janeiro"),
    );
    expect(consultarCep).toHaveBeenCalledWith("20040002");
    expect(screen.getByLabelText("Rua")).toHaveValue("Rua Sintética Nova");
    expect(
      screen.getByText(/Endereço preenchido pelo CEP/),
    ).toBeInTheDocument();
    consultarCep.mockRejectedValueOnce(new api.ErroDoPortal(404, {}));
    fireEvent.change(cep, { target: { value: "99999999" } });
    expect(await screen.findByText(/CEP não encontrado/)).toBeInTheDocument();
    consultarCep.mockRejectedValueOnce(new api.ErroDoPortal(503, {}));
    fireEvent.change(cep, { target: { value: "88888888" } });
    expect(
      await screen.findByText("Busca indisponível, preencha à mão."),
    ).toBeInTheDocument();
  });

  it("R-153: CEP incompleto avisa ao sair; selos Encontrado e Não encontrado", async () => {
    consultarCep.mockResolvedValueOnce({
      cep: "20040002",
      logradouro: "Rua Sintética Nova",
      bairro: "Centro",
      cidade: "Rio de Janeiro",
      uf: "RJ",
      estado: null,
    });
    montar();
    const cep = await screen.findByLabelText("CEP");
    fireEvent.change(cep, { target: { value: "2004000" } });
    fireEvent.blur(cep);
    expect(await screen.findByText("O CEP tem 8 números.")).toBeInTheDocument();
    fireEvent.change(cep, { target: { value: "20040002" } });
    expect(await screen.findByText("Encontrado")).toBeInTheDocument();
    consultarCep.mockRejectedValueOnce(new api.ErroDoPortal(404, {}));
    fireEvent.change(cep, { target: { value: "00000000" } });
    expect(await screen.findByText("Não encontrado")).toBeInTheDocument();
    // O resto do endereço não é apagado.
    expect(screen.getByLabelText("Cidade")).toHaveValue("Rio de Janeiro");
  });

  it("foto: só PNG ou JPG até 5 MB; troca direto, sem aprovação", async () => {
    expect(conferirFoto(new File(["x"], "a.gif", { type: "image/gif" }))).toBe(
      "Escolha uma imagem PNG ou JPG.",
    );
    const grande = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "a.png", {
      type: "image/png",
    });
    expect(conferirFoto(grande)).toBe("A foto pode ter até 5 MB.");
    enviarFotoPropria.mockResolvedValue({} as never);
    montar();
    expect(
      await screen.findByText(/muda na hora, sem passar pelo RH/),
    ).toBeInTheDocument();
    const arquivo = new File(["png"], "eu.png", { type: "image/png" });
    const entrada =
      document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(entrada, { target: { files: [arquivo] } });
    await waitFor(() =>
      expect(enviarFotoPropria).toHaveBeenCalledWith(
        arquivo,
        "2026-11-01T00:00:00.000Z",
      ),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Foto atualizada.")).closest(".aviso-flutuante"),
    ).not.toBeNull();
  });

  it("Formação acadêmica leva ao formulário de Dados acadêmicos", async () => {
    const { contexto } = montar();
    fireEvent.click(
      await screen.findByRole("button", { name: "Adicionar formação" }),
    );
    expect(contexto.navegar).toHaveBeenCalledWith("dados");
    expect(consumirAbaPedida()).toEqual({
      aba: "formacao",
      abrirFormacao: true,
    });
  });
});

describe("Editar meus dados — pente fino (P-17..P-19)", () => {
  beforeEach(() => {
    obterDados.mockResolvedValue(DADOS_SINTETICOS);
    obterUsuarioAtual.mockResolvedValue({
      fotoVersao: null,
      perfilAtualizadoEm: null,
    } as never);
  });

  it("4 seções planas, sem cartão; a seção pedida antiga (contato) vai a Dados pessoais", async () => {
    pedirSecaoDaEdicao("contato");
    montar();
    const titulo = await screen.findByRole("heading", {
      level: 2,
      name: "Dados pessoais",
    });
    await waitFor(() => expect(titulo).toHaveFocus());
    const secoes = document.querySelectorAll("section.editar-dados__secao");
    expect(secoes).toHaveLength(4);
    for (const s of secoes) expect(s).not.toHaveClass("portal-cartao");
    // Foto, e-mail, telefone, gênero e estado civil na mesma seção.
    expect(titulo.closest("section")).toHaveTextContent("Trocar foto");
    expect(titulo.closest("section")).toHaveTextContent(
      "Gênero e estado civil",
    );
  });

  it("pares na mesma linha, CEP com placeholder e ícones nos campos", async () => {
    montar();
    await screen.findByLabelText("CEP");
    for (const par of [
      "Gênero e estado civil",
      "Rua e número",
      "Complemento e bairro",
      "Cidade e estado",
    ]) {
      const linha = screen.getByText(par).closest(".editar-dados__linha")!;
      expect(linha.querySelectorAll(".evolli-field")).toHaveLength(2);
    }
    expect(screen.getByLabelText("CEP")).toHaveAttribute(
      "placeholder",
      "00000-000",
    );
    expect(screen.getByLabelText("Complemento")).toHaveAttribute(
      "placeholder",
      "Apto, bloco…",
    );
    for (const rotulo of ["E-mail pessoal", "Telefone pessoal", "Telefone"]) {
      expect(
        screen
          .getByLabelText(rotulo)
          .closest(".editar-dados__com-icone")
          ?.querySelector("svg"),
      ).toBeTruthy();
    }
    expect(
      screen.getByText(/Aparece no seu perfil do Portal/),
    ).toBeInTheDocument();
  });

  it("rodapé fixo na largura da área de conteúdo", async () => {
    montar();
    await screen.findByLabelText("CEP");
    const rodape = screen.getByText("Nenhuma alteração").closest("div")!;
    expect(rodape).toHaveClass("editar-dados__rodape");
    expect(rodape.parentElement).toHaveClass("editar-dados");
  });
});

describe("Editar meus dados — conferência visual (T224)", () => {
  beforeEach(() => {
    obterDados.mockResolvedValue(DADOS_SINTETICOS);
    obterUsuarioAtual.mockResolvedValue({
      fotoVersao: null,
      perfilAtualizadoEm: null,
    } as never);
  });

  it("carrega os dados e a foto em paralelo (sem cascata)", async () => {
    let soltar: (d: typeof DADOS_SINTETICOS) => void = () => {};
    obterDados.mockReturnValue(
      new Promise((r) => {
        soltar = r;
      }),
    );
    montar();
    // Ainda carregando os dados, e a foto já foi pedida.
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
    expect(obterUsuarioAtual).toHaveBeenCalled();
    soltar(DADOS_SINTETICOS);
    expect(
      await screen.findByRole("button", { name: "Voltar para Meus dados" }),
    ).toBeInTheDocument();
  });

  it("voltar quadrado junto ao título e o aviso do cadeado no cabeçalho", async () => {
    const { contexto } = montar();
    const voltar = await screen.findByRole("button", {
      name: "Voltar para Meus dados",
    });
    expect(voltar).toHaveClass("editar-dados__voltar");
    expect(voltar.textContent?.trim()).toBe("");
    const cabecalho = screen
      .getByRole("heading", { level: 1, name: "Editar meus dados" })
      .closest("header")!;
    expect(cabecalho).toHaveTextContent(/só o RH altera/);
    fireEvent.click(voltar);
    expect(contexto.navegar).toHaveBeenCalledWith("dados");
  });

  it("navegação lateral marca a seção ativa (scroll-spy)", async () => {
    const observados: Element[] = [];
    let avisar: (e: Partial<IntersectionObserverEntry>[]) => void = () => {};
    class ObservadorFalso {
      constructor(cb: (e: IntersectionObserverEntry[]) => void) {
        avisar = (e) => cb(e as IntersectionObserverEntry[]);
      }
      observe(el: Element) {
        observados.push(el);
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal("IntersectionObserver", ObservadorFalso);
    try {
      montar();
      const nav = await screen.findByRole("navigation", {
        name: "Seções da edição",
      });
      expect(
        within(nav).getByRole("button", { name: /Dados pessoais/ }),
      ).toHaveAttribute("aria-current", "true");
      const endereco = observados.find(
        (el) => el.getAttribute("aria-labelledby") === "editar-dados-endereco",
      )!;
      expect(endereco).toBeTruthy();
      // Rolou a página (no topo, a primeira seção fica marcada).
      Object.defineProperty(window, "scrollY", {
        value: 400,
        configurable: true,
      });
      act(() => {
        avisar(
          observados.map((el) => ({
            target: el,
            isIntersecting: el === endereco,
          })),
        );
      });
      expect(
        within(nav).getByRole("button", { name: /Endereço/ }),
      ).toHaveAttribute("aria-current", "true");
      expect(
        within(nav).getByRole("button", { name: /Dados pessoais/ }),
      ).not.toHaveAttribute("aria-current");
    } finally {
      Object.defineProperty(window, "scrollY", {
        value: 0,
        configurable: true,
      });
      vi.unstubAllGlobals();
    }
  });
});
