import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PessoaDoConvite } from "../../api/portalClient";

const api = vi.hoisted(() => ({
  obterConvites: vi.fn(),
  enviarConvites: vi.fn(),
  revogarConvite: vi.fn(),
  previaDoConvite: vi.fn(),
}));
vi.mock("../../api/portalClient", () => api);

import {
  ConviteDoPortalJanela,
  textoDoConvidarMais,
} from "./ConviteDoPortalJanela";

const pessoa = (
  id: string,
  nome: string,
  situacao: PessoaDoConvite["situacao"],
): PessoaDoConvite => ({
  colaboradorId: id,
  nome,
  cargo: null,
  departamento: null,
  email: situacao === "sem_email" ? null : `${id}@example.test`,
  situacao,
  convidadoEm: null,
  expiraEm: null,
});

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset();
  api.obterConvites.mockResolvedValue({
    resumo: {
      ativos: 5,
      comEmail: 4,
      semEmail: 1,
      noPortal: 1,
      prontos: 3,
      convidados: 0,
    },
    pessoas: [
      pessoa("a", "Ana Sintética", "nao_convidado"),
      pessoa("b", "Bruno Sintético", "nao_convidado"),
      pessoa("c", "Carla Sintética", "expirado"),
      pessoa("d", "Davi Sintético", "sem_email"),
      pessoa("e", "Eva Sintética", "no_portal"),
    ],
  });
});

describe("T224 — janela do convite (ficha)", () => {
  it("destino com avatar da pessoa e 'Ver e-mail'; textos neutros", async () => {
    render(
      <ConviteDoPortalJanela
        aberto
        colaboradorId="a"
        nome="Ana Sintética"
        onFechar={() => {}}
      />,
    );
    const destino = (await screen.findByText(/O convite vai para/)).closest(
      ".portal-rh-convite__destino",
    )!;
    expect(destino.querySelector(".portal-rh__avatar")).toHaveTextContent("AS");
    expect(
      within(destino as HTMLElement).getByRole("button", {
        name: "Ver e-mail",
      }),
    ).toBeInTheDocument();
    // D-28 — sem pronome de gênero.
    const janela = screen.getByRole("dialog");
    expect(janela.textContent).not.toMatch(/\b(dela|dele|ela|ele)\b/);
  });

  it("texto do bloco com plural e concordância", () => {
    expect(textoDoConvidarMais(3, 2)).toBe(
      "3 ainda não acessaram; 2 têm e-mail e podem receber agora.",
    );
    expect(textoDoConvidarMais(1, 1)).toBe(
      "1 ainda não acessou; 1 tem e-mail e pode receber agora.",
    );
    expect(textoDoConvidarMais(2, 0)).toBe(
      "2 ainda não acessaram; nenhuma pode receber agora.",
    );
  });

  it("convidar mais: selo por pessoa e o texto do bloco", async () => {
    render(
      <ConviteDoPortalJanela
        aberto
        colaboradorId="a"
        nome="Ana Sintética"
        onFechar={() => {}}
      />,
    );
    const lista = await screen.findByRole("list", {
      name: "Pessoas para convidar",
    });
    const bruno = within(lista).getByText("Bruno Sintético").closest("li")!;
    expect(bruno).toHaveTextContent("Não convidado(a)");
    const carla = within(lista).getByText("Carla Sintética").closest("li")!;
    expect(carla).toHaveTextContent("Convite vencido");
    // D-27 — quem não tem e-mail aparece com a caixa bloqueada e o selo.
    const davi = within(lista).getByText("Davi Sintético").closest("li")!;
    expect(davi).toHaveTextContent("Sem e-mail");
    expect(within(davi).getByRole("checkbox")).toBeDisabled();
    expect(within(davi).getByRole("checkbox")).not.toBeChecked();
    expect(within(bruno).getByRole("checkbox")).toBeEnabled();
    expect(within(bruno).getByRole("checkbox")).toBeChecked();
    // Fora a própria Ana: Bruno, Carla e Davi ainda não acessaram; 2 podem receber.
    expect(
      screen.getByText(
        "3 ainda não acessaram; 2 têm e-mail e podem receber agora.",
      ),
    ).toBeInTheDocument();
  });
});
