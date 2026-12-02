import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  PessoaDoConvite,
  ResumoDosConvites,
} from "../../api/portalClient";

// A ação de e-mails por planilha tem teste próprio.
vi.mock("./AtualizarEmails", () => ({
  AtualizarEmails: () => <button type="button">Atualizar e-mails</button>,
}));

import { ConvidarOTime, notaDoComEmail, textoDaChamada } from "./ConvidarOTime";

const pessoa = (
  id: string,
  situacao: PessoaDoConvite["situacao"],
): PessoaDoConvite => ({
  colaboradorId: id,
  nome: `Pessoa ${id}`,
  cargo: null,
  departamento: null,
  email: situacao === "sem_email" ? null : `${id}@example.test`,
  situacao,
  convidadoEm: null,
  expiraEm: null,
});

function dados(
  resumo: Partial<ResumoDosConvites["resumo"]> = {},
  pessoas: PessoaDoConvite[] = [
    pessoa("a", "nao_convidado"),
    pessoa("b", "nao_convidado"),
    pessoa("c", "convidado"),
    pessoa("d", "sem_email"),
  ],
): ResumoDosConvites {
  return {
    resumo: {
      ativos: 5,
      comEmail: 2,
      comEmailNoCadastro: 4,
      semEmail: 1,
      noPortal: 1,
      prontos: 2,
      convidados: 1,
      ...resumo,
    },
    pessoas,
  };
}

function abrir(d = dados(), onConvidar = vi.fn()) {
  render(
    <ConvidarOTime
      dados={d}
      enviando={false}
      onConvidar={onConvidar}
      onVerPrevia={vi.fn()}
      onVoltar={vi.fn()}
      onRecarregar={vi.fn()}
    />,
  );
  return onConvidar;
}

describe("T224 — Convidar o time (pente fino)", () => {
  it("nota do Com e-mail: já convidados com plural; sem eles, recebe(m) agora", () => {
    expect(notaDoComEmail(2, 1)).toBe("Mais 1 já convidado");
    expect(notaDoComEmail(2, 3)).toBe("Mais 3 já convidados");
    expect(notaDoComEmail(1, 0)).toBe("Recebe o convite agora");
    expect(notaDoComEmail(2, 0)).toBe("Recebem o convite agora");
  });

  it("faixa final com plural dos sem e-mail", () => {
    expect(textoDaChamada(0)).toBe(
      "Cada pessoa recebe um e-mail com link válido por 7 dias.",
    );
    expect(textoDaChamada(1)).toBe(
      "Cada pessoa recebe um e-mail com link válido por 7 dias. A pessoa sem e-mail pode ser convidada depois.",
    );
    expect(textoDaChamada(84)).toBe(
      "Cada pessoa recebe um e-mail com link válido por 7 dias. As 84 pessoas sem e-mail podem ser convidadas depois.",
    );
  });

  it("4 passos em cartões com miniaturas e os textos alinhados", () => {
    abrir();
    const como = screen.getByRole("region", {
      name: "Como funciona o convite",
    });
    expect(
      within(como).getByText(
        "Em 4 passos, o time passa a acessar o Portal do colaborador.",
      ),
    ).toBeInTheDocument();
    const passos = within(como).getAllByRole("listitem");
    expect(passos).toHaveLength(4);
    expect(passos[0]).toHaveTextContent("Você envia o convite");
    expect(passos[1]).toHaveTextContent("O time recebe o e-mail");
    expect(passos[1]).toHaveTextContent(
      "Com o convite para o Portal do colaborador.",
    );
    expect(passos[2]).toHaveTextContent("Informa o CPF e cria a senha");
    expect(passos[2]).toHaveTextContent(
      "Leva menos de 2 minutos, pelo celular ou computador.",
    );
    expect(passos[3]).toHaveTextContent("Acessa o Portal");
    // Cada cartão tem uma miniatura (decorativa).
    for (const p of passos) {
      expect(
        p.querySelector(".convidar-passo__cena[aria-hidden='true']"),
      ).not.toBeNull();
    }
    // Nome fictício neutro na miniatura do e-mail e na tela de boas-vindas.
    expect(passos[1]).toHaveTextContent("AL");
    expect(passos[3]).toHaveTextContent("Olá, Alex");
    // Botão de convidar em tamanho real, com o número de quem pode receber.
    expect(passos[0]).toHaveTextContent("Convidar 2");
  });

  it("privacidade: título em linha própria, listas e 3 regras horizontais", () => {
    abrir();
    const priv = screen.getByRole("region", { name: "Privacidade e regras" });
    expect(
      within(priv).getByRole("heading", {
        level: 3,
        name: "Acesso individual e seguro",
      }),
    ).toBeInTheDocument();
    expect(
      within(priv).getByRole("heading", { name: "O colaborador vê" }),
    ).toHaveClass("convidar-ve__titulo--ve");
    expect(
      within(priv).getByRole("heading", { name: "O colaborador não vê" }),
    ).toHaveClass("convidar-ve__titulo--nao");
    expect(
      within(priv).getByText("Pela lista ou pela ficha de cada pessoa."),
    ).toBeInTheDocument();
  });

  it("Ver prévia do topo sem ícone; indicadores sem X de erro; No Portal", () => {
    abrir();
    const [doTopo] = screen.getAllByRole("button", {
      name: "Ver prévia do e-mail",
    });
    expect(doTopo!.querySelector("svg")).toBeNull();
    const numeros = screen.getByRole("list", { name: "Números do Portal" });
    expect(numeros).toHaveTextContent("Com e-mail2Mais 1 já convidado");
    expect(numeros).toHaveTextContent("No Portal1");
  });

  it("mantém a confirmação: Convidar N colaboradores chama o envio com os prontos", () => {
    const onConvidar = abrir();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Convidar 2 colaboradores" })[0]!,
    );
    expect(onConvidar).toHaveBeenCalledWith(["a", "b"]);
  });
});
