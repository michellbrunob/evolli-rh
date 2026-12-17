/**
 * T232 — as janelas do funil: reprovar (motivo obrigatório com erro ao
 * confirmar, usados recentemente, criar motivo próprio, aviso por e-mail
 * com o destinatário) e aprovar (contratar ou só mover, os outros
 * candidatos e "encerrar também" só sem ninguém sobrando). Cliente falso,
 * dados sintéticos.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, vi } from "vitest";
import { it } from "../../test/itAssentado";
import type { ClienteDoRecrutamento } from "../../api/recrutamentoClient";
import { JanelaDeAprovar, JanelaDeReprovar } from "./JanelasDoFunil";

const MOTIVOS = {
  padrao: [
    {
      grupo: "Perfil",
      motivos: [
        { codigo: "experiencia", nome: "Experiência insuficiente" },
        { codigo: "salario", nome: "Pretensão salarial" },
      ],
    },
  ],
  proprios: [{ id: "p1", nome: "Motivo local" }],
  recentes: [{ codigo: "salario", nome: "Pretensão salarial", vezes: 2 }],
};

describe("T232 — reprovar", () => {
  it("sem motivo, o erro; com o motivo recente, reprova e avisa", async () => {
    const reprovar = vi.fn().mockResolvedValue({ reprovadas: 1, avisos: 1 });
    const onFeito = vi.fn();
    render(
      <JanelaDeReprovar
        cliente={
          {
            motivos: vi.fn().mockResolvedValue(MOTIVOS),
            reprovar,
          } as unknown as ClienteDoRecrutamento
        }
        vagaId="v1"
        vagaTitulo="Vaga Teste"
        alvos={[
          {
            id: "c1",
            nome: "Ana Teste",
            email: "ana@exemplo.test",
            etapa: "triagem",
            criadoEm: "2026-11-10T12:00:00.000Z",
          },
        ]}
        onFechar={vi.fn()}
        onFeito={onFeito}
      />,
    );
    expect(screen.getByText("Reprovar candidatura")).toBeInTheDocument();
    expect(screen.getByText("ana@exemplo.test")).toBeInTheDocument();
    expect(
      screen.getByText(/Vaga Teste · inscrição em 10\/11/),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Reprovar e enviar e-mail" }),
    );
    expect(
      screen.getByText(/Escolha um motivo para reprovar/),
    ).toBeInTheDocument();
    expect(reprovar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Motivo/ }));
    expect(await screen.findByText("Usados recentemente")).toBeInTheDocument();
    expect(screen.getByText("2 vezes")).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole("option", { name: /Pretensão salarial/ })[0]!,
    );
    // O campo mostra o grupo do motivo escolhido.
    expect(screen.getByText("Perfil")).toBeInTheDocument();
    expect(screen.queryByText(/Escolha um motivo para reprovar/)).toBeNull();

    // Desligar o aviso troca o botão.
    fireEvent.click(screen.getByRole("switch"));
    expect(
      screen.getByRole("button", { name: "Reprovar" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch"));

    fireEvent.click(
      screen.getByRole("button", { name: "Reprovar e enviar e-mail" }),
    );
    await waitFor(() =>
      expect(reprovar).toHaveBeenCalledWith(
        ["c1"],
        { codigo: "salario" },
        "",
        true,
      ),
    );
    expect(onFeito).toHaveBeenCalledWith({ reprovadas: 1, avisos: 1 });
  });

  it("em lote: título com a quantidade e motivo escrito na hora", async () => {
    const reprovar = vi.fn().mockResolvedValue({ reprovadas: 3, avisos: 0 });
    render(
      <JanelaDeReprovar
        cliente={
          {
            motivos: vi.fn().mockResolvedValue(MOTIVOS),
            reprovar,
          } as unknown as ClienteDoRecrutamento
        }
        vagaId="v1"
        alvos={[
          { id: "c1", nome: "Ana Teste" },
          { id: "c2", nome: "Bia Teste" },
          { id: "c3", nome: "Cid Teste" },
        ]}
        onFechar={vi.fn()}
        onFeito={vi.fn()}
      />,
    );
    expect(screen.getByText("Reprovar 3 candidatos")).toBeInTheDocument();
    expect(
      screen.getByText("Ana Teste, Bia Teste e mais 1"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Motivo/ }));
    const busca = await screen.findByPlaceholderText(
      "Buscar ou escrever o motivo",
    );
    fireEvent.change(busca, { target: { value: "q" } });
    expect(screen.getByText(/pelo menos 2 letras/)).toBeInTheDocument();
    fireEvent.change(busca, { target: { value: "Fora da região" } });
    expect(screen.queryByText("Usados recentemente")).toBeNull();
    fireEvent.click(
      screen.getByRole("option", { name: /Usar “Fora da região”/ }),
    );
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Reprovar 3" }));
    await waitFor(() =>
      expect(reprovar).toHaveBeenCalledWith(
        ["c1", "c2", "c3"],
        { novo: "Fora da região" },
        "",
        false,
      ),
    );
  });
});

describe("T232 — reprovar: e-mail", () => {
  const cliente = (extra: object = {}) =>
    ({
      motivos: vi.fn().mockResolvedValue(MOTIVOS),
      reprovar: vi.fn(),
      ...extra,
    }) as unknown as ClienteDoRecrutamento;

  it("sem e-mail na candidatura, o aviso fica desligado e travado", () => {
    render(
      <JanelaDeReprovar
        cliente={cliente()}
        vagaId="v1"
        alvos={[{ id: "c1", nome: "Ana Teste", email: "" }]}
        onFechar={vi.fn()}
        onFeito={vi.fn()}
      />,
    );
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(/Ninguém é avisado/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reprovar" }),
    ).toBeInTheDocument();
  });

  it("Ver e-mail abre a prévia com o destinatário e o primeiro nome", async () => {
    const previaDoEmail = vi.fn().mockResolvedValue({
      assunto: "Sobre a vaga",
      texto: "Olá, (primeiro nome). Obrigado.",
    });
    render(
      <JanelaDeReprovar
        cliente={cliente({ previaDoEmail })}
        vagaId="v1"
        alvos={[{ id: "c1", nome: "Ana Teste", email: "ana@exemplo.test" }]}
        onFechar={vi.fn()}
        onFeito={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ver e-mail" }));
    expect(await screen.findByText("Prévia do e-mail")).toBeInTheDocument();
    expect(previaDoEmail).toHaveBeenCalledWith("reprovacao", "v1");
    expect(
      screen.getByText("Ana Teste <ana@exemplo.test>"),
    ).toBeInTheDocument();
    expect(screen.getByText("Olá, Ana. Obrigado.")).toBeInTheDocument();
  });
});

describe("T232 — aprovar", () => {
  const alvo = { id: "c1", nome: "Ana Teste" };
  function montar(p: { emAndamento: number; vagaPublicada?: boolean }) {
    const aprovar = vi
      .fn()
      .mockResolvedValue({ reprovadas: 0, avisos: 0, vagaEncerrada: false });
    const onFeito = vi.fn();
    render(
      <JanelaDeAprovar
        cliente={{ aprovar } as unknown as ClienteDoRecrutamento}
        vagaId="v1"
        alvo={alvo}
        emAndamento={p.emAndamento}
        vagaPublicada={p.vagaPublicada ?? true}
        jaContratado={false}
        onFechar={vi.fn()}
        onFeito={onFeito}
      />,
    );
    return { aprovar, onFeito };
  }

  it("com outros em andamento: encerrar só aparece se eles forem reprovados", async () => {
    const { aprovar, onFeito } = montar({ emAndamento: 2 });
    expect(screen.getByText("Recomendado")).toBeInTheDocument();
    expect(screen.queryByText("Encerrar a vaga também")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /sem avisar/ }));
    expect(screen.getByText("Encerrar a vaga também")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Encerrar a vaga/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Reprovar 2 e continuar" }),
    );
    await waitFor(() =>
      expect(aprovar).toHaveBeenCalledWith("c1", "reprovar_sem_aviso", true),
    );
    expect(onFeito).toHaveBeenCalledWith(
      expect.objectContaining({ contratar: true }),
    );
  });

  it("sem outros e vaga encerrada: sem a opção de encerrar; só mover", async () => {
    const { aprovar } = montar({ emAndamento: 0, vagaPublicada: false });
    expect(screen.queryByText("Encerrar a vaga também")).toBeNull();
    expect(screen.queryByText("E os outros candidatos da vaga?")).toBeNull();
    fireEvent.click(screen.getByText("Só mover para Aprovados"));
    fireEvent.click(
      screen.getByRole("button", { name: "Mover para Aprovados" }),
    );
    await waitFor(() =>
      expect(aprovar).toHaveBeenCalledWith("c1", "deixar", false),
    );
  });
});
