import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../api/portalClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../test/registroDeExportacao";

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  listarEmailsDoTime: vi.fn(),
  conferirEmailsDoTime: vi.fn(),
  gravarEmailsDoTime: vi.fn(),
}));
const baixar = vi.hoisted(() => vi.fn());
vi.mock("../dashboard/exportacao", async (original) => ({
  ...(await original<typeof import("../dashboard/exportacao")>()),
  baixarArquivo: baixar,
}));
const ler = vi.hoisted(() => vi.fn());
vi.mock("./planilhaDeEmails", async (original) => ({
  ...(await original<typeof import("./planilhaDeEmails")>()),
  lerPlanilhaDeEmails: ler,
}));

import { AtualizarEmails } from "./AtualizarEmails";

const ID = "11111111-1111-4111-8111-111111111111";
const LINHAS = [{ linha: 2, colaboradorId: ID, email: "ana@example.test" }];

/** T224 — D-20: "Atualizar e-mails" (dados sintéticos). */
describe("AtualizarEmails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listarEmailsDoTime).mockResolvedValue([
      {
        colaboradorId: ID,
        nome: "Ana Sintética",
        matricula: "001",
        email: null,
      },
    ]);
    ler.mockResolvedValue({ linhas: LINHAS });
  });

  function abrir(onConcluido = vi.fn()) {
    render(<AtualizarEmails onConcluido={onConcluido} />);
    fireEvent.click(screen.getByRole("button", { name: "Atualizar e-mails" }));
    return onConcluido;
  }

  function enviarArquivo() {
    const campo = screen.getByLabelText("Planilha de e-mails");
    fireEvent.change(campo, {
      target: { files: [new File(["x"], "emails.xlsx")] },
    });
  }

  it("baixa o modelo com as pessoas ativas", async () => {
    abrir();
    fireEvent.click(
      await screen.findByRole("button", { name: "Baixar o modelo" }),
    );
    await waitFor(() => expect(baixar).toHaveBeenCalled());
    esperarRegistroAntesDe(baixar, "colaboradores");
    expect(baixar.mock.calls[0]![1]).toBe("emails-do-time.xlsx");
  });

  it("sem registro na trilha: o modelo com as pessoas não sai e a falha aparece (R-227)", async () => {
    falharORegistroDaExportacao();
    abrir();
    fireEvent.click(
      await screen.findByRole("button", { name: "Baixar o modelo" }),
    );
    expect(
      await screen.findByText(
        "Não foi possível montar o modelo agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(baixar).not.toHaveBeenCalled();
  });

  it("prévia antes de gravar; erros por linha; confirmar grava e avisa", async () => {
    vi.mocked(api.conferirEmailsDoTime).mockResolvedValue({
      novos: 1,
      alterados: 0,
      iguais: 0,
      vazios: 0,
      erros: [{ linha: 5, motivo: "em_uso" }],
    });
    vi.mocked(api.gravarEmailsDoTime).mockResolvedValue({
      gravados: 1,
      erros: [{ linha: 5, motivo: "em_uso" }],
    });
    const onConcluido = abrir();
    enviarArquivo();
    expect(
      await screen.findByText("1 e-mail novo, 0 alterados, 1 com erro"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Linha 5: já é o e-mail de outra pessoa da empresa"),
    ).toBeInTheDocument();
    expect(api.gravarEmailsDoTime).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Gravar 1 e-mail" }));
    await waitFor(() =>
      expect(api.gravarEmailsDoTime).toHaveBeenCalledWith(LINHAS),
    );
    expect(await screen.findByText("1 e-mail gravado.")).toBeInTheDocument();
    expect(onConcluido).toHaveBeenCalled();
  });

  it("nada a gravar: o botão de gravar fica desligado", async () => {
    vi.mocked(api.conferirEmailsDoTime).mockResolvedValue({
      novos: 0,
      alterados: 0,
      iguais: 1,
      vazios: 0,
      erros: [],
    });
    abrir();
    enviarArquivo();
    await screen.findByText("0 e-mails novos, 0 alterados, 0 com erro");
    expect(
      screen.getByRole("button", { name: "Nada a gravar" }),
    ).toBeDisabled();
  });

  it("planilha recusada na leitura: explica, sem chamar o servidor", async () => {
    ler.mockResolvedValue({ erro: "Envie o modelo preenchido, em .xlsx." });
    abrir();
    enviarArquivo();
    expect(
      await screen.findByText("Envie o modelo preenchido, em .xlsx."),
    ).toBeInTheDocument();
    expect(api.conferirEmailsDoTime).not.toHaveBeenCalled();
  });

  it("F-23: ação discreta (link) e a janela fecha pelo X, como as outras", async () => {
    render(<AtualizarEmails onConcluido={vi.fn()} />);
    const acao = screen.getByRole("button", { name: "Atualizar e-mails" });
    expect(acao).toHaveClass("portal-rh__link");
    fireEvent.click(acao);
    const janela = await screen.findByRole("dialog", {
      name: "Atualizar e-mails do time",
    });
    // O "Fechar" do cabeçalho é o X (só ícone), não um botão de texto.
    const fechar = within(janela).getAllByRole("button", { name: "Fechar" });
    expect(fechar).toHaveLength(1);
    expect(fechar[0]!.textContent?.trim()).toBe("");
  });
});
