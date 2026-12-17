/**
 * T219 — ficha › aba Comentários: compositor, lista, edição na linha (só o
 * autor), exclusão com confirmação, estado vazio, falhas e o conteúdo
 * sempre por lista branca. Dados sintéticos.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../../api/colaboradoresClient";
import type {
  Comentario,
  ListaDeComentarios,
  ServicoDeComentarios,
} from "../../../../api/comentariosClient";
import { AbaComentarios, mensagemDaFalha } from "./AbaComentarios";
import { normalizarEndereco } from "./EditorDeComentario";

const COLAB = "c-1";
const EU = { nome: "Ana Sintética", iniciais: "AS", fotoVersao: null };

function comentario(parcial: Partial<Comentario> = {}): Comentario {
  return {
    id: "k-1",
    conteudo: "<p>Combinado <strong>home office</strong> às sextas</p>",
    autor: EU,
    criadoEm: "2026-11-30T13:05:00.000Z",
    editadoEm: null,
    doAutor: true,
    podeEditar: true,
    podeExcluir: true,
    ...parcial,
  };
}

function lista(itens: Comentario[], total = itens.length): ListaDeComentarios {
  return { itens, total, pagina: 1, porPagina: 30, autorAtual: EU };
}

function servico(
  inicial: ListaDeComentarios,
  extra: Partial<ServicoDeComentarios> = {},
): ServicoDeComentarios {
  return {
    listar: vi.fn().mockResolvedValue(inicial),
    criar: vi.fn(),
    editar: vi.fn(),
    excluir: vi.fn().mockResolvedValue(undefined),
    ...extra,
  };
}

function montar(s: ServicoDeComentarios) {
  return render(
    <AbaComentarios colaboradorId={COLAB} primeiroNome="Maria" servico={s} />,
  );
}

/** Digita no editor (contentEditable) como o navegador faria. */
function digitar(editor: HTMLElement, html: string) {
  editor.innerHTML = html;
  fireEvent.input(editor);
}

const abrirMenu = (nome: string | RegExp) =>
  fireEvent.pointerDown(screen.getByRole("button", { name: nome }), {
    button: 0,
    ctrlKey: false,
  });

describe("T219 — aba Comentários: vazio e compositor", () => {
  it("estado vazio com o nome da pessoa e quem vê", async () => {
    montar(servico(lista([])));
    expect(
      await screen.findByRole("heading", { name: "Nenhum comentário ainda" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/observações sobre Maria\. Só o RH e o DP veem/),
    ).toBeInTheDocument();
    const editor = screen.getByRole("textbox", { name: "Novo comentário" });
    expect(editor).toHaveAttribute("contenteditable", "true");
    expect(
      screen.getByText("Escreva um comentário sobre Maria…"),
    ).toBeInTheDocument();
    expect(screen.getByText("Só o RH e o DP veem")).toBeInTheDocument();
    for (const nome of [
      "Negrito (Ctrl+B)",
      "Itálico (Ctrl+I)",
      "Sublinhado (Ctrl+U)",
      "Inserir link",
    ]) {
      expect(screen.getByRole("button", { name: nome })).toBeInTheDocument();
    }
  });

  it("Comentar fica desabilitado vazio ou só com espaços e habilita ao digitar", async () => {
    montar(servico(lista([])));
    const editor = await screen.findByRole("textbox", {
      name: "Novo comentário",
    });
    const comentar = screen.getByRole("button", { name: "Comentar" });
    expect(comentar).toBeDisabled();
    digitar(editor, "<p>&nbsp; </p>");
    expect(comentar).toBeDisabled();
    digitar(editor, "Olá");
    expect(comentar).toBeEnabled();
  });

  it("publica pelo botão: item no topo, editor limpo e focado, vazio some", async () => {
    const novo = comentario({ id: "k-novo", conteudo: "<p>Feito</p>" });
    const s = servico(lista([]), {
      criar: vi.fn().mockResolvedValue(novo),
    });
    montar(s);
    const editor = await screen.findByRole("textbox", {
      name: "Novo comentário",
    });
    digitar(editor, "<p>Feito</p>");
    fireEvent.click(screen.getByRole("button", { name: "Comentar" }));
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Comentário publicado.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
    expect(s.criar).toHaveBeenCalledWith(COLAB, "<p>Feito</p>");
    expect(screen.queryByText("Nenhum comentário ainda")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(editor).toBeEmptyDOMElement();
    expect(editor).toHaveFocus();
  });

  it("P-01: o foco volta ao editor só depois de ele voltar a ser editável", async () => {
    const s = servico(lista([]), {
      criar: vi.fn().mockResolvedValue(comentario({ id: "k-novo" })),
    });
    montar(s);
    const editor = await screen.findByRole("textbox", {
      name: "Novo comentário",
    });
    const editavelNoFoco: (string | null)[] = [];
    editor.addEventListener("focus", () =>
      editavelNoFoco.push(editor.getAttribute("contenteditable")),
    );
    editor.blur();
    digitar(editor, "<p>Feito</p>");
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    await screen.findByText("Comentário publicado.");
    await waitFor(() => expect(editor).toHaveFocus());
    expect(editavelNoFoco).toEqual(["true"]);
  });

  it("Ctrl+Enter e Cmd+Enter publicam; Enter sozinho não", async () => {
    const s = servico(lista([]), {
      criar: vi
        .fn()
        .mockResolvedValueOnce(comentario({ id: "a" }))
        .mockResolvedValueOnce(comentario({ id: "b" })),
    });
    montar(s);
    const editor = await screen.findByRole("textbox", {
      name: "Novo comentário",
    });
    digitar(editor, "um");
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(s.criar).not.toHaveBeenCalled();
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(s.criar).toHaveBeenCalledTimes(1));
    digitar(editor, "dois");
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    await waitFor(() => expect(s.criar).toHaveBeenCalledTimes(2));
  });

  it("falha ao publicar: mensagem ligada à caixa e o texto fica", async () => {
    const s = servico(lista([]), {
      criar: vi.fn().mockRejectedValue(new ApiError(500, "x")),
    });
    montar(s);
    const editor = await screen.findByRole("textbox", {
      name: "Novo comentário",
    });
    digitar(editor, "Texto");
    fireEvent.click(screen.getByRole("button", { name: "Comentar" }));
    expect(
      await screen.findByText(
        "Não foi possível publicar o comentário. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(editor).toHaveAttribute("aria-invalid", "true");
    expect(editor).toHaveTextContent("Texto");
  });

  it("contador perto do limite e envio bloqueado acima de 5.000", async () => {
    montar(servico(lista([])));
    const editor = await screen.findByRole("textbox", {
      name: "Novo comentário",
    });
    digitar(editor, "a".repeat(4500));
    expect(screen.getByText("4.500 de 5.000 caracteres")).toBeInTheDocument();
    digitar(editor, "a".repeat(5001));
    expect(screen.getByText("5.001 de 5.000 caracteres")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Comentar" })).toBeDisabled();
  });

  it("colar entra como texto simples", async () => {
    montar(servico(lista([])));
    const editor = await screen.findByRole("textbox", {
      name: "Novo comentário",
    });
    editor.focus();
    const r = document.createRange();
    r.selectNodeContents(editor);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(r);
    fireEvent.paste(editor, {
      clipboardData: {
        getData: (tipo: string) =>
          tipo === "text/plain" ? "<b>colado</b>" : "<b>colado</b>",
      },
    });
    expect(editor.innerHTML).toBe("&lt;b&gt;colado&lt;/b&gt;");
    expect(editor.querySelector("b")).toBeNull();
  });
});

describe("T219 — aba Comentários: link por janela própria", () => {
  it("normaliza o endereço e recusa esquema perigoso", () => {
    expect(normalizarEndereco("exemplo.test/a")).toBe("https://exemplo.test/a");
    expect(normalizarEndereco("http://exemplo.test")).toBe(
      "http://exemplo.test",
    );
    expect(normalizarEndereco("rh@exemplo.test")).toBe(
      "mailto:rh@exemplo.test",
    );
    expect(normalizarEndereco("javascript:alert(1)")).toBeNull();
    expect(normalizarEndereco("   ")).toBeNull();
  });

  it("transforma a seleção em link com nova aba e rel seguro", async () => {
    montar(servico(lista([])));
    const editor = await screen.findByRole("textbox", {
      name: "Novo comentário",
    });
    digitar(editor, "ver painel");
    const r = document.createRange();
    r.selectNodeContents(editor.firstChild!);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(r);
    fireEvent.click(screen.getByRole("button", { name: "Inserir link" }));
    const janela = await screen.findByRole("dialog", { name: "Inserir link" });
    const campo = within(janela).getByLabelText("Endereço");
    fireEvent.change(campo, { target: { value: "javascript:x" } });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Inserir link" }),
    );
    expect(
      within(janela).getByText(/comece com http:\/\/, https:\/\/ ou um e-mail/),
    ).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "exemplo.test/painel" } });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Inserir link" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const a = editor.querySelector("a")!;
    expect(a).toHaveAttribute("href", "https://exemplo.test/painel");
    expect(a).toHaveAttribute("target", "_blank");
    expect(a).toHaveAttribute("rel", "noopener noreferrer");
    expect(a).toHaveTextContent("ver painel");
  });
});

describe("T219 — aba Comentários: lista", () => {
  it("autor, data e hora de Brasília, marca editado e conteúdo formatado", async () => {
    montar(
      servico(
        lista([
          comentario({
            editadoEm: "2026-11-30T14:00:00.000Z",
            conteudo:
              '<p>Oi <em>Maria</em><script>alert(1)</script> <a href="javascript:alert(1)">x</a> <a href="https://exemplo.test" onclick="y()">site</a></p>',
          }),
        ]),
      ),
    );
    const item = await screen.findByRole("listitem");
    expect(within(item).getByText("Ana Sintética")).toBeInTheDocument();
    expect(within(item).getByText("30/11/2026 às 10:05")).toBeInTheDocument();
    expect(within(item).getByText("editado")).toBeInTheDocument();
    expect(within(item).getByText("Maria").tagName).toBe("EM");
    expect(item.querySelector("script")).toBeNull();
    expect(item).not.toHaveTextContent("alert(1)");
    const links = item.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://exemplo.test");
    expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
    expect(links[0]).not.toHaveAttribute("onclick");
  });

  it("mais recente primeiro, como vem do servidor; menu só com o permitido", async () => {
    montar(
      servico(
        lista([
          comentario({
            id: "novo",
            autor: { nome: "Bruno Teste", iniciais: "BT", fotoVersao: null },
            doAutor: false,
            podeEditar: false,
            podeExcluir: true,
          }),
          comentario({
            id: "velho",
            autor: { nome: "Carla Teste", iniciais: "CT", fotoVersao: null },
            doAutor: false,
            podeEditar: false,
            podeExcluir: false,
          }),
        ]),
      ),
    );
    const itens = await screen.findAllByRole("listitem");
    expect(itens[0]).toHaveTextContent("Bruno Teste");
    expect(itens[1]).toHaveTextContent("Carla Teste");
    expect(
      within(itens[1]!).queryByRole("button", { name: /Ações do comentário/ }),
    ).toBeNull();
    abrirMenu(/Ações do comentário de Bruno/);
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Excluir",
    ]);
  });

  it("mostrar mais: busca a próxima página sem repetir", async () => {
    const s = servico(lista([comentario({ id: "a" })], 2), {
      listar: vi
        .fn()
        .mockResolvedValueOnce(lista([comentario({ id: "a" })], 2))
        .mockResolvedValueOnce({
          ...lista([comentario({ id: "a" }), comentario({ id: "b" })], 2),
          pagina: 2,
        }),
    });
    montar(s);
    fireEvent.click(
      await screen.findByRole("button", { name: "Mostrar mais comentários" }),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(2),
    );
    expect(s.listar).toHaveBeenLastCalledWith(COLAB, 2);
    expect(
      screen.queryByRole("button", { name: "Mostrar mais comentários" }),
    ).toBeNull();
  });

  it("falha ao carregar: aviso e Tentar de novo", async () => {
    const s = servico(lista([]), {
      listar: vi
        .fn()
        .mockRejectedValueOnce(new ApiError(500, "x"))
        .mockResolvedValueOnce(lista([])),
    });
    montar(s);
    fireEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Nenhum comentário ainda" }),
    ).toBeInTheDocument();
  });

  it("sem acesso (403/404): só o aviso de quem vê", async () => {
    montar(
      servico(lista([]), {
        listar: vi.fn().mockRejectedValue(new ApiError(403, "x")),
      }),
    );
    expect(
      await screen.findByText(
        "Os comentários ficam visíveis só para o RH e o DP.",
      ),
    ).toBeInTheDocument();
  });
});

describe("T219 — aba Comentários: editar e excluir", () => {
  it("edita na linha: já com o conteúdo, salva no lugar e mostra editado", async () => {
    const salvo = comentario({
      conteudo: "<p>Novo texto</p>",
      editadoEm: "2026-11-30T15:00:00.000Z",
    });
    const s = servico(lista([comentario()]), {
      editar: vi.fn().mockResolvedValue(salvo),
    });
    montar(s);
    await screen.findByRole("listitem");
    abrirMenu(/Ações do comentário/);
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    const editor = await screen.findByRole("textbox", {
      name: "Editar comentário",
    });
    expect(editor.querySelector("strong")).toHaveTextContent("home office");
    digitar(editor, "<p>Novo texto</p>");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByText("Comentário salvo.");
    expect(s.editar).toHaveBeenCalledWith(COLAB, "k-1", "<p>Novo texto</p>");
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("Novo texto");
    expect(within(item).getByText("editado")).toBeInTheDocument();
  });

  it("editar vazio mostra o erro no campo e não envia; Esc cancela", async () => {
    const s = servico(lista([comentario()]));
    montar(s);
    await screen.findByRole("listitem");
    abrirMenu(/Ações do comentário/);
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    const editor = await screen.findByRole("textbox", {
      name: "Editar comentário",
    });
    digitar(editor, "<p> </p>");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      screen.getByText("Escreva o comentário antes de salvar."),
    ).toBeInTheDocument();
    expect(editor).toHaveAttribute("aria-invalid", "true");
    expect(s.editar).not.toHaveBeenCalled();
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(
      screen.queryByRole("textbox", { name: "Editar comentário" }),
    ).toBeNull();
    expect(screen.getByRole("listitem")).toHaveTextContent("home office");
  });

  it("excluir: confirmação destrutiva; ao tirar o último, volta o vazio", async () => {
    const s = servico(lista([comentario()]));
    montar(s);
    await screen.findByRole("listitem");
    abrirMenu(/Ações do comentário/);
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const janela = await screen.findByRole("alertdialog", {
      name: "Excluir este comentário?",
    });
    expect(
      within(janela).getByText(/não dá para desfazer/),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(janela).getByRole("button", { name: "Excluir" }));
    });
    expect(s.excluir).toHaveBeenCalledWith(COLAB, "k-1");
    expect(
      await screen.findByRole("heading", { name: "Nenhum comentário ainda" }),
    ).toBeInTheDocument();
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      screen.getByText("Comentário excluído.").closest(".aviso-flutuante"),
    ).not.toBeNull();
  });

  it("P-03: após excluir, o foco vai ao próximo comentário, ao anterior ou ao editor", async () => {
    const s = servico(
      lista([
        comentario({ id: "a", criadoEm: "2026-11-30T13:03:00.000Z" }),
        comentario({ id: "b", criadoEm: "2026-11-30T13:02:00.000Z" }),
        comentario({ id: "c", criadoEm: "2026-11-30T13:01:00.000Z" }),
      ]),
    );
    montar(s);
    await screen.findAllByRole("listitem");
    const acoes = (id: string) =>
      document.querySelector<HTMLElement>(`[data-acoes-do-comentario="${id}"]`);
    const excluirItem = async (id: string) => {
      fireEvent.pointerDown(acoes(id)!, { button: 0, ctrlKey: false });
      fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
      const janela = await screen.findByRole("alertdialog");
      await act(async () => {
        fireEvent.click(
          within(janela).getByRole("button", { name: "Excluir" }),
        );
      });
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    };
    // Do meio: vai ao seguinte.
    await excluirItem("b");
    await waitFor(() => expect(acoes("c")).toHaveFocus());
    // O último: vai ao anterior.
    await excluirItem("c");
    await waitFor(() => expect(acoes("a")).toHaveFocus());
    // A lista esvazia: vai ao editor do compositor.
    await excluirItem("a");
    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: "Novo comentário" }),
      ).toHaveFocus(),
    );
  });

  it("falha ao excluir: a janela fica com a mensagem", async () => {
    const s = servico(lista([comentario()]), {
      excluir: vi.fn().mockRejectedValue(new ApiError(500, "x")),
    });
    montar(s);
    await screen.findByRole("listitem");
    abrirMenu(/Ações do comentário/);
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const janela = await screen.findByRole("alertdialog");
    fireEvent.click(within(janela).getByRole("button", { name: "Excluir" }));
    expect(
      await within(janela).findByText(
        "Não foi possível excluir o comentário. Tente de novo.",
      ),
    ).toBeInTheDocument();
    // A janela continua aberta (o resto da página fica oculto ao leitor).
    expect(screen.getByRole("listitem", { hidden: true })).toBeInTheDocument();
  });
});

describe("T219 — mensagemDaFalha", () => {
  it("motivos do campo, permissão, sumiço e falha geral", () => {
    const campo = (motivo: string) =>
      ({ status: 422, erros: [{ campo: "conteudo", motivo }] }) as never;
    expect(mensagemDaFalha(campo("obrigatorio"), "salvar")).toBe(
      "Escreva o comentário antes de salvar.",
    );
    expect(mensagemDaFalha(campo("limite"), "publicar")).toBe(
      "O comentário passou do limite de 5.000 caracteres.",
    );
    expect(mensagemDaFalha({ status: 403 }, "excluir")).toBe(
      "Você não pode excluir este comentário.",
    );
    expect(mensagemDaFalha({ status: 404 }, "salvar")).toBe(
      "Este comentário não existe mais. A lista foi atualizada.",
    );
    expect(mensagemDaFalha(new Error("x"), "publicar")).toBe(
      "Não foi possível publicar o comentário. Tente de novo.",
    );
  });
});
