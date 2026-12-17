import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ComentarioDoMural } from "../../api/muralClient";
import { clienteDeTeste, publicacaoDeTeste } from "./clienteDeTeste";
import { MuralDoPortal } from "./MuralDoPortal";

/** T225 — Mural do Portal (RH e colaborador). Dados sintéticos. */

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

describe("T225 — Mural do Portal", () => {
  it("colaborador: lê, curte e registra a visualização; sem compositor nem menu", async () => {
    const curtir = vi.fn().mockResolvedValue({ total: 1, euCurti: true });
    const visualizar = vi.fn().mockResolvedValue(undefined);
    const cliente = clienteDeTeste(
      "colaborador",
      { itens: [publicacaoDeTeste()] },
      { curtir, visualizar },
    );
    render(<MuralDoPortal lado="colaborador" cliente={cliente} />);
    const cartao = await screen.findByRole("article");
    expect(within(cartao).getByText("time").tagName).toBe("STRONG");
    expect(within(cartao).getByText("Empresa")).toBeInTheDocument();
    expect(screen.queryByText("Compartilhe algo com o time…")).toBeNull();
    expect(
      within(cartao).queryByRole("button", { name: "Opções da publicação" }),
    ).toBeNull();
    expect(visualizar).toHaveBeenCalledWith(["p1"]);
    fireEvent.click(within(cartao).getByRole("button", { name: "Curtir" }));
    expect(await within(cartao).findByText("Você")).toBeInTheDocument();
    expect(curtir).toHaveBeenCalledWith("p1");
    expect(screen.getByText("Você está em dia")).toBeInTheDocument();
  });

  it("colaborador, mural vazio: o que dá para fazer", async () => {
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste("colaborador")}
      />,
    );
    expect(
      await screen.findByText("O mural ainda está vazio"),
    ).toBeInTheDocument();
    expect(screen.getByText("Você comenta")).toBeInTheDocument();
  });

  it("filtro sem publicações: vazio do tipo", async () => {
    const listar = vi
      .fn()
      .mockResolvedValueOnce({
        empresa: { nome: "Empresa Sintética" },
        itens: [publicacaoDeTeste()],
        pagina: 1,
        temMais: false,
      })
      .mockResolvedValue({
        empresa: { nome: "Empresa Sintética" },
        itens: [],
        pagina: 1,
        temMais: false,
      });
    render(
      <MuralDoPortal
        lado="rh"
        cliente={clienteDeTeste("rh", {}, { listar })}
      />,
    );
    await screen.findByRole("article");
    fireEvent.click(screen.getByRole("tab", { name: "Enquetes" }));
    expect(
      await screen.findByText(
        "Quando você publicar uma enquete, ela aparece aqui.",
      ),
    ).toBeInTheDocument();
    expect(listar).toHaveBeenLastCalledWith("enquete", 1);
  });

  it("RH: compositor com motivo no Publicar e enquete de 2 a 7 opções", async () => {
    render(<MuralDoPortal lado="rh" cliente={clienteDeTeste("rh")} />);
    expect(
      await screen.findByText("Seu mural ainda está vazio"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Compartilhe algo com o time…"));
    const publicar = screen.getByRole("button", { name: "Publicar" });
    expect(publicar).toBeDisabled();
    expect(publicar).toHaveAttribute(
      "title",
      "Escreva o comunicado ou anexe um arquivo.",
    );
    expect(
      await screen.findByText(
        "2 pessoas com conta no Portal recebem a prévia por e-mail.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Enquete" }));
    expect(screen.getByLabelText("Opção 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Opção 2")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remover opção 1" }),
    ).toBeNull();
    for (let i = 0; i < 5; i += 1) {
      fireEvent.click(screen.getByRole("button", { name: /Adicionar opção/ }));
    }
    expect(screen.getByLabelText("Opção 7")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Adicionar opção/ }),
    ).toBeNull();
    // A marca "importante" saiu do compositor.
    expect(screen.queryByText(/importante/i)).toBeNull();
  });

  it("RH: publica com o aviso desligado e não avisa ninguém", async () => {
    const publicar = vi.fn().mockResolvedValue({
      publicacao: publicacaoDeTeste(),
      avisados: 0,
    });
    render(
      <MuralDoPortal
        lado="rh"
        cliente={clienteDeTeste("rh", {}, { publicar })}
      />,
    );
    await screen.findByText("Seu mural ainda está vazio");
    fireEvent.click(screen.getByText("Compartilhe algo com o time…"));
    fireEvent.change(screen.getByLabelText("Texto da publicação"), {
      target: { value: "Aviso **geral**" },
    });
    fireEvent.click(
      screen.getByRole("switch", { name: /Avisar o time por e-mail/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Comunicado publicado!")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
    expect(publicar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "comunicado",
        texto: "Aviso **geral**",
        avisar: false,
      }),
    );
  });

  it("enquete: o colaborador vota; o resultado aparece depois", async () => {
    const enquete = {
      multipla: false,
      anonima: true,
      encerraEm: null,
      encerrada: false,
      votantes: 0,
      meusVotos: [],
      podeVotar: true,
      opcoes: [
        { id: "o1", texto: "Café", votos: null },
        { id: "o2", texto: "Chá", votos: null },
      ],
    };
    const votar = vi.fn().mockResolvedValue(
      publicacaoDeTeste({
        tipo: "enquete",
        titulo: "Café ou chá?",
        enquete: {
          ...enquete,
          votantes: 1,
          meusVotos: ["o2"],
          opcoes: [
            { id: "o1", texto: "Café", votos: 0 },
            { id: "o2", texto: "Chá", votos: 1 },
          ],
        },
      }),
    );
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste(
          "colaborador",
          {
            itens: [
              publicacaoDeTeste({
                tipo: "enquete",
                titulo: "Café ou chá?",
                texto: null,
                enquete,
              }),
            ],
          },
          { votar },
        )}
      />,
    );
    const cartao = await screen.findByRole("article");
    expect(
      within(cartao).getByText("Ninguém votou ainda.", { exact: false }),
    ).toBeInTheDocument();
    fireEvent.click(within(cartao).getByLabelText("Chá"));
    fireEvent.click(within(cartao).getByRole("button", { name: "Votar" }));
    expect(await within(cartao).findByText("100% · 1")).toBeInTheDocument();
    expect(votar).toHaveBeenCalledWith("p1", ["o2"]);
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      screen.getByText("Voto registrado!").closest(".aviso-flutuante"),
    ).not.toBeNull();
    expect(within(cartao).getByText(/1 pessoa votou/)).toBeInTheDocument();
    expect(
      within(cartao).getByRole("button", { name: "Mudar voto" }),
    ).toBeInTheDocument();
  });

  it("evento: responder presença e desmarcar clicando de novo", async () => {
    const evento = {
      inicio: new Date(Date.now() + 86400000).toISOString(),
      fim: null,
      formato: "online" as const,
      local: null,
      aconteceu: false,
      respostas: { vou: 0, talvez: 0, nao_vou: 0 },
      minhaResposta: "vou" as const,
    };
    const responderPresenca = vi.fn().mockResolvedValue(
      publicacaoDeTeste({
        tipo: "evento",
        evento: { ...evento, minhaResposta: null },
      }),
    );
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste(
          "colaborador",
          { itens: [publicacaoDeTeste({ tipo: "evento", evento })] },
          { responderPresenca },
        )}
      />,
    );
    const vou = await screen.findByRole("button", { name: "Vou participar" });
    expect(vou).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(vou);
    await waitFor(() =>
      expect(responderPresenca).toHaveBeenCalledWith("p1", null),
    );
    expect(screen.getByText("Online")).toBeInTheDocument();
  });

  it("comentários: editar só o próprio; o RH só exclui", async () => {
    const comentarios = vi.fn().mockResolvedValue([
      comentario({
        id: "c1",
        meu: true,
        podeEditar: true,
        podeExcluir: true,
      }),
      comentario({ id: "c2", texto: "De outra pessoa" }),
    ]);
    const abrirMenus = async () => {
      const menus = screen.queryAllByRole("button", {
        name: "Opções do comentário",
      });
      return menus;
    };
    const { unmount } = render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste(
          "colaborador",
          { itens: [publicacaoDeTeste({ comentarios: 2 })] },
          { comentarios },
        )}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver os 2 comentários" }),
    );
    expect(await screen.findByText("De outra pessoa")).toBeInTheDocument();
    // Só o próprio comentário tem o menu.
    const menus = await abrirMenus();
    expect(menus).toHaveLength(1);
    fireEvent.pointerDown(menus[0]!, { button: 0, ctrlKey: false });
    expect(
      await screen.findByRole("menuitem", { name: "Editar" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Excluir" }),
    ).toBeInTheDocument();
    unmount();

    const doRh = vi.fn().mockResolvedValue([
      comentario({
        id: "c3",
        texto: "Comentário do time",
        podeExcluir: true,
      }),
    ]);
    render(
      <MuralDoPortal
        lado="rh"
        cliente={clienteDeTeste(
          "rh",
          { itens: [publicacaoDeTeste({ comentarios: 1 })] },
          { comentarios: doRh },
        )}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver o comentário" }),
    );
    expect(await screen.findByText("Comentário do time")).toBeInTheDocument();
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Opções do comentário" }),
      { button: 0, ctrlKey: false },
    );
    expect(
      await screen.findByRole("menuitem", { name: "Excluir" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Editar" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Opções da publicação" }),
    ).toBeInTheDocument();
  });

  it("comentário acima de 1.000 caracteres não é enviado", async () => {
    render(
      <MuralDoPortal
        lado="colaborador"
        cliente={clienteDeTeste("colaborador", {
          itens: [publicacaoDeTeste()],
        })}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Comentar" }));
    fireEvent.change(await screen.findByLabelText("Escreva um comentário"), {
      target: { value: "x".repeat(1001) },
    });
    expect(
      screen.getByText("O comentário passa de 1000 caracteres."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enviar comentário" }),
    ).toBeDisabled();
  });
});
