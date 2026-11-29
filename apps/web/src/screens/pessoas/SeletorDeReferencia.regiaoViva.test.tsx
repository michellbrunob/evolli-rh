import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  type ListarReferencias,
  type ReferenciaEscolhida,
  SeletorDeReferencia,
} from "./SeletorDeReferencia";

/**
 * T217 (5ª revisão) — a região viva do seletor não guarda anúncio velho:
 * quando o foco sai do seletor (ex.: troca de etapa no cadastro), o texto é
 * limpo, e a etapa seguinte não carrega o aviso da anterior. Valores
 * sintéticos.
 */

const UMA: ReferenciaEscolhida = { id: "id-1", codigo: "R1", nome: "Única" };

const listar = vi.fn<ListarReferencias>(async ({ pagina }) => ({
  itens: [UMA],
  total: 1,
  pagina,
  tamanhoPagina: 20,
}));

function Montado() {
  const [escolhida, setEscolhida] = useState<ReferenciaEscolhida | null>(null);
  return (
    <form aria-label="Formulário" onSubmit={(e) => e.preventDefault()}>
      <SeletorDeReferencia
        id="campo-cargo"
        rotulo="Cargo"
        rotuloVisivel="Cargo"
        plural="cargos"
        nenhum="Nenhum"
        ativo="ativo"
        obrigatorio={false}
        escolhida={escolhida}
        onEscolher={setEscolhida}
        listar={listar}
      />
      <h2 tabIndex={-1}>Etapa seguinte</h2>
    </form>
  );
}

const campo = () => screen.getByRole("combobox", { name: /^Cargo/ });
const status = () => screen.getByRole("status");
const titulo = () => screen.getByRole("heading", { name: "Etapa seguinte" });

async function abrirComResultado() {
  render(<Montado />);
  fireEvent.keyDown(campo(), { key: "ArrowDown" });
  await waitFor(() => expect(status().textContent).toMatch(/1 resultado/));
}

describe("SeletorDeReferencia (T217) — região viva limpa ao sair", () => {
  it("o foco sai para fora do seletor: o anúncio da contagem é limpo", async () => {
    await abrirComResultado();
    fireEvent.blur(campo(), { relatedTarget: titulo() });
    expect(status().textContent).toBe("");
  });

  it("depois de escolher, sair do seletor também limpa o anúncio da escolha", async () => {
    await abrirComResultado();
    fireEvent.keyDown(campo(), { key: "ArrowDown" });
    fireEvent.keyDown(campo(), { key: "Enter" });
    expect(status().textContent).toMatch(/Cargo escolhido/);
    fireEvent.blur(campo(), { relatedTarget: titulo() });
    expect(status().textContent).toBe("");
  });

  it("o foco sem destino (ex.: o painel some) também limpa", async () => {
    await abrirComResultado();
    fireEvent.blur(campo(), { relatedTarget: null });
    expect(status().textContent).toBe("");
  });

  it("o foco que fica dentro do seletor não limpa o anúncio", async () => {
    await abrirComResultado();
    const opcao = document.querySelector<HTMLElement>('[role="option"]')!;
    fireEvent.blur(campo(), { relatedTarget: opcao });
    expect(status().textContent).toMatch(/1 resultado/);
  });
});
