import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, vi } from "vitest";
import { assentar, it } from "../../test/itAssentado";
import type { ComentarioDoMural } from "../../api/muralClient";
import { clienteDeTeste, publicacaoDeTeste } from "./clienteDeTeste";
import { MuralDoPortal } from "./MuralDoPortal";
import { iniciaisDaEmpresa } from "./CartaoDaPublicacao";
import { mensagemDoErro, proximosAniversariantes } from "./regrasDoMural";

/**
 * T225 — conferência ao vivo (V-01..V-23): o que a tela precisa mostrar
 * igual à referência. Dados sintéticos.
 */

const comentario = (extra: Partial<ComentarioDoMural>): ComentarioDoMural => ({
  id: "c1",
  texto: "Que bom!",
  criadoEm: new Date().toISOString(),
  editado: false,
  autor: { nome: "Ana Sintética", papel: "Colaborador" },
  meu: false,
  podeEditar: false,
  podeExcluir: false,
  ...extra,
});

async function abrirCompositor(tipo?: "Evento" | "Enquete") {
  render(<MuralDoPortal lado="rh" cliente={clienteDeTeste("rh")} />);
  await screen.findByText("Seu mural ainda está vazio");
  fireEvent.click(screen.getByText("Compartilhe algo com o time…"));
  if (tipo) fireEvent.click(screen.getByRole("radio", { name: tipo }));
  await assentar();
}

afterEach(() => vi.useRealTimers());

describe("T225 — conferência ao vivo", () => {
  it("V-01/V-22: anexo em 3 botões no rodapé; Publicar com o motivo descrito", async () => {
    await abrirCompositor();
    const rodape = screen
      .getByRole("button", { name: "Publicar" })
      .closest(".mural-compositor__rodape") as HTMLElement;
    for (const nome of ["Foto", "Vídeo", "PDF"]) {
      expect(within(rodape).getByRole("button", { name: nome })).toBeVisible();
    }
    expect(screen.queryByText(/Anexar foto, vídeo ou PDF/)).toBeNull();
    const publicar = screen.getByRole("button", { name: "Publicar" });
    expect(publicar).toHaveAccessibleDescription(
      "Escreva o comunicado ou anexe um arquivo.",
    );
    // V-02 — o título sem rótulo visível, com o nome acessível.
    expect(
      screen.getByPlaceholderText("Título (opcional)"),
    ).toHaveAccessibleName("Título (opcional)");
  });

  it("V-04/V-05: evento com o texto no topo, campos com nome e o formato com rótulo", async () => {
    await abrirCompositor("Evento");
    const texto = screen.getByPlaceholderText(
      "Conte do que se trata o evento (opcional)",
    );
    const nome = screen.getByPlaceholderText("Treinamento de boas práticas");
    expect(
      texto.compareDocumentPosition(nome) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByLabelText("Início")).toBeInTheDocument();
    expect(screen.getByLabelText("Término")).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Formato" })).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "Online" }));
    expect(screen.getByPlaceholderText("link no dia")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Publicar" }),
    ).toHaveAccessibleDescription("Dê um nome ao evento.");
  });

  it("V-06/V-07: enquete sem campo extra, marcador ○ e no máximo 7 opções mesmo com cliques rápidos", async () => {
    await abrirCompositor("Enquete");
    expect(screen.queryByPlaceholderText(/Explique a enquete/)).toBeNull();
    expect(screen.getByLabelText("Pergunta da enquete").tagName).toBe(
      "TEXTAREA",
    );
    const adicionar = screen.getByRole("button", { name: /Adicionar opção/ });
    for (let i = 0; i < 9; i += 1) fireEvent.click(adicionar);
    expect(screen.getAllByLabelText(/^Opção \d$/)).toHaveLength(7);
    expect(
      screen.queryByRole("button", { name: /Adicionar opção/ }),
    ).toBeNull();
    expect(document.querySelectorAll(".mural-opcoes__marcador")).toHaveLength(
      7,
    );
  });

  it("C-02: as iniciais saem da função comum (primeira e última palavra)", () => {
    expect(iniciaisDaEmpresa("Pessoa Demo Alfa Turno B")).toBe("PB");
    expect(iniciaisDaEmpresa("Empresa")).toBe("E");
    expect(iniciaisDaEmpresa("")).toBe("E");
  });

  it("C-05: mural vazio do colaborador com ilustração própria", async () => {
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste("colaborador")}
      />,
    );
    await screen.findByText("O mural ainda está vazio");
    expect(document.querySelector("svg.mural-vazio__arte")).not.toBeNull();
    expect(document.querySelectorAll(".mural-vazio__item-icone")).toHaveLength(
      3,
    );
  });

  it("V-10: mural vazio sem as abas de filtro", async () => {
    render(<MuralDoPortal lado="rh" cliente={clienteDeTeste("rh")} />);
    await screen.findByText("Seu mural ainda está vazio");
    expect(screen.queryByRole("tablist", { name: "Filtrar mural" })).toBeNull();
  });

  it("V-12: o Excluir da janela usa a variante destrutiva", async () => {
    render(
      <MuralDoPortal
        lado="rh"
        cliente={clienteDeTeste("rh", { itens: [publicacaoDeTeste()] })}
      />,
    );
    fireEvent.pointerDown(
      await screen.findByRole("button", { name: "Opções da publicação" }),
      { button: 0, ctrlKey: false },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    const janela = await screen.findByRole("alertdialog");
    expect(janela).toHaveTextContent("respostas de presença");
    expect(
      within(janela).getByRole("button", { name: "Excluir" }),
    ).toHaveAttribute("data-variant", "danger");
  });

  it("V-13/V-14: avatares de quem curtiu, prévia do comentário e 'Ver os N comentários'", async () => {
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste("colaborador", {
          itens: [
            publicacaoDeTeste({
              comentarios: 3,
              curtidas: {
                total: 2,
                euCurti: true,
                recentes: [{ nome: "Ana Sintética" }, { nome: "Bruno Teste" }],
              },
              comentarioEmDestaque: {
                autor: { nome: "Bruno Teste", papel: "Colaborador" },
                texto: "Ótimo aviso",
              },
            }),
          ],
        })}
      />,
    );
    const cartao = await screen.findByRole("article");
    expect(within(cartao).getByText("Ótimo aviso")).toBeInTheDocument();
    expect(
      within(cartao).getByRole("button", { name: "Ver os 3 comentários" }),
    ).toBeInTheDocument();
    expect(cartao.querySelectorAll(".mural-curtidas__avatar")).toHaveLength(2);
    expect(within(cartao).getByText("Você e mais 1")).toBeInTheDocument();
  });

  it("V-14: menu 'Opções do comentário' e exclusão com Desfazer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const excluirComentario = vi.fn().mockResolvedValue(undefined);
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste(
          "colaborador",
          { itens: [publicacaoDeTeste({ comentarios: 1 })] },
          {
            comentarios: vi.fn().mockResolvedValue([
              comentario({
                id: "c1",
                texto: "Meu texto",
                meu: true,
                podeEditar: true,
                podeExcluir: true,
              }),
            ]),
            excluirComentario,
          },
        )}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /comentário/ }));
    await screen.findByText("Meu texto");
    const opcoes = screen.getByRole("button", { name: "Opções do comentário" });
    fireEvent.pointerDown(opcoes, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    expect(screen.queryByText("Meu texto")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(await screen.findByText("Meu texto")).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });
    expect(excluirComentario).not.toHaveBeenCalled();

    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Opções do comentário" }),
      { button: 0, ctrlKey: false },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });
    await waitFor(() => expect(excluirComentario).toHaveBeenCalledWith("c1"));
  });

  it("V-14: comentário publicado com Desfazer", async () => {
    const excluirComentario = vi.fn().mockResolvedValue(undefined);
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste(
          "colaborador",
          { itens: [publicacaoDeTeste()] },
          {
            comentar: vi
              .fn()
              .mockResolvedValue(
                comentario({ id: "n1", texto: "Novo", meu: true }),
              ),
            excluirComentario,
          },
        )}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Comentar" }));
    fireEvent.change(await screen.findByLabelText("Escreva um comentário"), {
      target: { value: "Novo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar comentário" }));
    expect(await screen.findByText("Comentário publicado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(excluirComentario).toHaveBeenCalledWith("n1"));
  });

  it("V-15/V-16: 'Sua presença', 'Responderam presença', quem votou e opção sem voto", async () => {
    const evento = publicacaoDeTeste({
      id: "ev",
      tipo: "evento",
      evento: {
        inicio: new Date(Date.now() + 86400000).toISOString(),
        fim: null,
        formato: "local",
        local: "Sala 2",
        aconteceu: false,
        respostas: { vou: 2, talvez: 1, nao_vou: 0 },
        minhaResposta: null,
      },
    });
    const enquete = publicacaoDeTeste({
      id: "en",
      tipo: "enquete",
      titulo: "Café ou chá?",
      texto: null,
      enquete: {
        multipla: false,
        anonima: false,
        encerraEm: null,
        encerrada: false,
        votantes: 1,
        meusVotos: [],
        podeVotar: false,
        opcoes: [
          { id: "o1", texto: "Café", votos: 1 },
          { id: "o2", texto: "Chá", votos: 0 },
        ],
      },
    });
    const interacoes = vi
      .fn()
      .mockResolvedValue({ anonima: false, pessoas: [] });
    render(
      <MuralDoPortal
        lado="rh"
        cliente={clienteDeTeste(
          "rh",
          { itens: [evento, enquete] },
          { interacoes },
        )}
      />,
    );
    expect(
      await screen.findByText("3 responderam presença"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ninguém escolheu esta opção."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver quem votou" }));
    const gaveta = await screen.findByRole("dialog", {
      name: "Quem interagiu",
    });
    // V-17 — abas conforme o tipo: enquete tem Votos, não presença.
    expect(within(gaveta).getByRole("tab", { name: "Votos" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      within(gaveta).queryByRole("tab", { name: "Responderam presença" }),
    ).toBeNull();
  });

  it("V-15: o colaborador vê 'Sua presença'", async () => {
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste("colaborador", {
          itens: [
            publicacaoDeTeste({
              tipo: "evento",
              evento: {
                inicio: new Date(Date.now() + 86400000).toISOString(),
                fim: null,
                formato: "local",
                local: null,
                aconteceu: false,
                respostas: { vou: 0, talvez: 0, nao_vou: 0 },
                minhaResposta: null,
              },
            }),
          ],
        })}
      />,
    );
    expect(
      await screen.findByRole("group", { name: "Sua presença" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sua presença")).toBeVisible();
  });

  it("V-18: a mídia tem espaço reservado antes de carregar", async () => {
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste("colaborador", {
          itens: [
            publicacaoDeTeste({
              anexo: {
                id: "a1",
                tipo: "imagem",
                formato: "png",
                nome: "foto.png",
                tamanhoBytes: 10,
              },
            }),
          ],
        })}
      />,
    );
    const img = await screen.findByAltText("Imagem da publicação");
    expect(img.closest(".mural-midia")).toHaveClass("mural-midia--imagem");
  });

  it("V-23: limite do anexo vindo do servidor com o número do tipo", () => {
    expect(
      mensagemDoErro(
        { status: 422, codigo: "mural_anexo_grande_demais" },
        "x",
        "video",
      ),
    ).toBe("Arquivo maior que o limite de 100 MB.");
    expect(mensagemDoErro({ status: 413 }, "x", "pdf")).toBe(
      "Arquivo maior que o limite de 20 MB.",
    );
  });

  it("V-21: aniversariantes só dos próximos 30 dias, até 4", () => {
    const lista = [
      "12-03",
      "12-10",
      "12-20",
      "12-28",
      "12-30",
      "01-15",
      "04-01",
    ].map((mesDia, i) => ({ colaboradorId: `c${i}`, nome: `P${i}`, mesDia }));
    expect(
      proximosAniversariantes(lista, "2026-12-03").map((p) => p.mesDia),
    ).toEqual(["12-03", "12-10", "12-20", "12-28"]);
    expect(
      proximosAniversariantes(
        [{ colaboradorId: "x", nome: "X", mesDia: "01-01" }],
        "2026-12-20",
      ),
    ).toHaveLength(1);
  });
});
