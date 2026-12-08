/** T238 — R-189: avaliação do atendimento pelo link do e-mail (sem login). */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { type ClienteDoSuporte, ErroDoSuporte } from "../../api/suporteClient";
import { tokenDaAvaliacao } from "../../app/rotaPublica";
import { AvaliarAtendimento } from "./AvaliarAtendimento";

const TOKEN = "tok_sintetico_1234567890abc";

function cliente(nota: number | null = null) {
  let atual = nota;
  let comentario: string | null = null;
  return {
    avaliarPeloLink: vi.fn(
      async (
        _t: string,
        corpo: { nota?: number; comentario?: string } = {},
      ) => {
        if (corpo.nota !== undefined) atual = corpo.nota;
        if (corpo.comentario !== undefined) comentario = corpo.comentario;
        return { numero: 12, primeiroNome: "Ana", nota: atual, comentario };
      },
    ),
  } as unknown as ClienteDoSuporte;
}

describe("AvaliarAtendimento (R-189)", () => {
  it("rota pública: só o formato do token", () => {
    expect(tokenDaAvaliacao(`#/suporte/avaliar/${TOKEN}`)).toBe(TOKEN);
    expect(tokenDaAvaliacao("#/suporte/avaliar/curto")).toBeNull();
    expect(tokenDaAvaliacao("#/suporte/12")).toBeNull();
  });

  it("a nota é registrada na hora; agradece e aceita comentário", async () => {
    const c = cliente();
    render(<AvaliarAtendimento token={TOKEN} cliente={c} />);
    expect(
      await screen.findByRole("heading", {
        name: "Como foi o atendimento do chamado #12?",
      }),
    ).toBeInTheDocument();
    expect(c.avaliarPeloLink).toHaveBeenCalledWith(TOKEN);
    fireEvent.click(screen.getByRole("button", { name: "Excelente" }));
    expect(
      await screen.findByRole("heading", { name: "Obrigado, Ana!" }),
    ).toBeInTheDocument();
    expect(c.avaliarPeloLink).toHaveBeenLastCalledWith(TOKEN, { nota: 5 });
    expect(screen.getByRole("button", { name: "Excelente" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.change(screen.getByLabelText("Comentário (opcional)"), {
      target: { value: "Muito bom." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar comentário" }));
    await waitFor(() =>
      expect(c.avaliarPeloLink).toHaveBeenLastCalledWith(TOKEN, {
        nota: 5,
        comentario: "Muito bom.",
      }),
    );
    expect(
      await screen.findByText("Comentário enviado. Obrigado!"),
    ).toBeInTheDocument();
  });

  it.each([
    ["link_invalido", "Este link de avaliação não é válido."],
    ["expirado", "Este link de avaliação expirou. Ele vale por 30 dias."],
    ["sem_pedido", "Este chamado não está pronto para ser avaliado."],
  ])("erro %s tem mensagem própria", async (codigo, texto) => {
    const c = cliente();
    vi.mocked(c.avaliarPeloLink).mockRejectedValueOnce(
      new ErroDoSuporte(422, { codigo }),
    );
    render(<AvaliarAtendimento token={TOKEN} cliente={c} />);
    expect(await screen.findByText(texto)).toBeInTheDocument();
  });
});
