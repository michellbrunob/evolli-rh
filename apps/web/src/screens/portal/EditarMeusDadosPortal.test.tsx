import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

vi.mock("../../api/portalClient", async (original) => ({
  ...(await original<typeof import("../../api/portalClient")>()),
  obterDados: vi.fn(),
  pedirAlteracao: vi.fn(),
}));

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
    obterDados.mockResolvedValue(DADOS_SINTETICOS);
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
    expect(
      await screen.findByText("Pedido enviado ao RH."),
    ).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(contexto.navegar).toHaveBeenCalledWith("dados"),
    );
    expect(registro.obter().pendentes).toEqual([]);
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
});
