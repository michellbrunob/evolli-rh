import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, vi } from "vitest";
import { assentar, it } from "../../test/itAssentado";
import { clienteDeTeste, publicacaoDeTeste } from "./clienteDeTeste";
import { MuralDoPortal } from "./MuralDoPortal";

/**
 * T225 — confirmação de leitura (M-08, M-16) e a chave "Avisar o time por
 * e-mail" (M-09) nos três tipos; sem a marca "importante". Dados sintéticos.
 */

async function abrirCompositor(extra = {}) {
  render(<MuralDoPortal lado="rh" cliente={clienteDeTeste("rh", {}, extra)} />);
  await screen.findByText("Seu mural ainda está vazio");
  fireEvent.click(screen.getByText("Compartilhe algo com o time…"));
  await assentar();
}

describe("T225 — leitura e aviso por e-mail", () => {
  it("comunicado: 'Pedir confirmação de leitura' (desligada) acima de 'Avisar o time por e-mail' (ligada)", async () => {
    await abrirCompositor();
    const leitura = screen.getByRole("switch", {
      name: /Pedir confirmação de leitura/,
    });
    const aviso = screen.getByRole("switch", {
      name: /Avisar o time por e-mail/,
    });
    expect(leitura).not.toBeChecked();
    expect(aviso).toBeChecked();
    expect(
      leitura.compareDocumentPosition(aviso) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Cada pessoa do público confirma com “Li e estou ciente”.",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "2 pessoas com conta no Portal recebem a prévia por e-mail.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/importante/i)).toBeNull();
  });

  it("evento e enquete: só o aviso por e-mail, ligado", async () => {
    await abrirCompositor();
    for (const tipo of ["Evento", "Enquete"]) {
      fireEvent.click(screen.getByRole("radio", { name: tipo }));
      expect(
        screen.getByRole("switch", { name: /Avisar o time por e-mail/ }),
      ).toBeChecked();
      expect(
        screen.queryByRole("switch", { name: /Pedir confirmação de leitura/ }),
      ).toBeNull();
    }
  });

  it("legenda: singular, ninguém com conta e quem fica fora da cota", async () => {
    await abrirCompositor({
      alcance: () => Promise.resolve({ comConta: 1, vagas: 0, foraDaCota: 1 }),
    });
    expect(
      await screen.findByText(
        "1 pessoa com conta no Portal recebe a prévia por e-mail.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "A cota de e-mails de hoje não alcança todos: 1 pessoa fica sem o aviso agora. A publicação sai mesmo assim.",
      ),
    ).toBeInTheDocument();
  });

  it("publica com as duas chaves", async () => {
    const publicar = vi.fn().mockResolvedValue({
      publicacao: publicacaoDeTeste(),
      avisados: 2,
    });
    await abrirCompositor({ publicar });
    fireEvent.change(screen.getByLabelText("Texto da publicação"), {
      target: { value: "Leiam o regulamento" },
    });
    fireEvent.click(
      screen.getByRole("switch", { name: /Pedir confirmação de leitura/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (
        await screen.findByText(
          "Comunicado publicado! 2 pessoas recebem a prévia por e-mail.",
        )
      ).closest(".aviso-flutuante"),
    ).not.toBeNull();
    expect(publicar).toHaveBeenCalledWith(
      expect.objectContaining({ avisar: true, pedirLeitura: true }),
    );
    expect(publicar.mock.calls[0]![0]).not.toHaveProperty("importante");
  });

  it("colaborador: 'Li e estou ciente' confirma e mostra a data; sem pedido, sem botão", async () => {
    const confirmarLeitura = vi.fn().mockResolvedValue(
      publicacaoDeTeste({
        leitura: {
          pedida: true,
          prazo: null,
          confirmadaEm: "2026-12-03T13:30:00.000Z",
          confirmados: null,
          publico: null,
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
                leitura: {
                  pedida: true,
                  prazo: "2026-12-10",
                  confirmadaEm: null,
                  confirmados: null,
                  publico: null,
                },
              }),
              publicacaoDeTeste({ id: "p2", titulo: "Sem pedido" }),
            ],
          },
          { confirmarLeitura },
        )}
      />,
    );
    const [comPedido, semPedido] = await screen.findAllByRole("article");
    expect(
      within(comPedido!).getByText("O RH pediu que todos confirmem a leitura"),
    ).toBeInTheDocument();
    expect(
      within(semPedido!).queryByRole("button", { name: "Li e estou ciente" }),
    ).toBeNull();
    fireEvent.click(
      within(comPedido!).getByRole("button", { name: "Li e estou ciente" }),
    );
    await waitFor(() => expect(confirmarLeitura).toHaveBeenCalledWith("p1"));
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Leitura confirmada. Obrigado!")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
    expect(
      await within(comPedido!).findByText(
        "Você confirmou a leitura em 03/12/2026 às 10:30",
      ),
    ).toBeInTheDocument();
    expect(
      within(comPedido!).queryByRole("button", { name: "Li e estou ciente" }),
    ).toBeNull();
  });

  it("RH: 'N de M já confirmaram' e 'Ver quem leu' com quem falta", async () => {
    const interacoes = vi.fn().mockResolvedValue({
      anonima: null,
      pessoas: [
        {
          nome: "Ana Sintética",
          papel: "Colaborador",
          curtiu: false,
          comentou: false,
          visualizou: true,
          presenca: null,
          votos: [],
          leituraEm: "2026-12-03T13:30:00.000Z",
        },
      ],
      naoConfirmaram: [{ nome: "Bruno Teste" }],
    });
    render(
      <MuralDoPortal
        lado="rh"
        cliente={clienteDeTeste(
          "rh",
          {
            itens: [
              publicacaoDeTeste({
                leitura: {
                  pedida: true,
                  prazo: "2026-12-10",
                  confirmadaEm: null,
                  confirmados: 1,
                  publico: 2,
                },
              }),
            ],
          },
          { interacoes },
        )}
      />,
    );
    expect(await screen.findByText("1 de 2 já confirmou")).toBeInTheDocument();
    expect(screen.getByText("Prazo: 10/12/2026")).toBeInTheDocument();
    expect(screen.queryByText("Importante")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver quem leu" }));
    const gaveta = await screen.findByRole("dialog", {
      name: "Quem interagiu",
    });
    expect(
      within(gaveta).getByRole("tab", { name: "Confirmaram leitura" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      await within(gaveta).findByText("Ana Sintética"),
    ).toBeInTheDocument();
    expect(within(gaveta).getByText(/Leu em 03\/12\/2026/)).toBeInTheDocument();
    expect(within(gaveta).getByText("Bruno Teste")).toBeInTheDocument();
    expect(
      within(gaveta).getByText("Ainda não confirmaram"),
    ).toBeInTheDocument();
  });
});
