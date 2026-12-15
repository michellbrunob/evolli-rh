/**
 * T209 — o padrão compartilhado de cadastro em etapas: etapas à esquerda,
 * cabeçalho da etapa com o selo "Etapa N de M", rodapé com progresso e ações;
 * com `paineis`, todas as etapas ficam montadas (só a atual visível), para
 * nada do que foi digitado sair do documento.
 */
import { readFileSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  CadastroEmEtapas,
  CaixaComIcone,
  textoDaIdade,
  LinhaDoCadastro,
  SecaoDoCadastro,
} from "./CadastroEmEtapas";

const ETAPAS = [
  { titulo: "Primeira", subtitulo: "Sub um", descricao: "Descrição um." },
  { titulo: "Segunda", subtitulo: "Sub dois", descricao: "Descrição dois." },
];

function montar(props: Partial<Parameters<typeof CadastroEmEtapas>[0]> = {}) {
  const onSubmit = vi.fn((e: { preventDefault: () => void }) =>
    e.preventDefault(),
  );
  const onIrParaEtapa = vi.fn();
  const onVoltarDaPagina = vi.fn();
  render(
    <CadastroEmEtapas
      tituloId="titulo-teste"
      titulo="Cadastro de teste"
      descricao="Em duas etapas."
      rotuloVoltar="Voltar para a lista"
      onVoltarDaPagina={onVoltarDaPagina}
      etapas={ETAPAS}
      atual={0}
      alcancada={0}
      onIrParaEtapa={onIrParaEtapa}
      onSubmit={onSubmit}
      rotuloConcluir="Concluir"
      {...props}
    >
      <p>Conteúdo único</p>
    </CadastroEmEtapas>,
  );
  return { onSubmit, onIrParaEtapa, onVoltarDaPagina };
}

describe("T209 — CadastroEmEtapas", () => {
  it("cabeçalho, etapas com estado em texto, selo, progresso e Cancelar na primeira", () => {
    const { onVoltarDaPagina } = montar();
    expect(
      screen.getByRole("heading", { level: 1, name: "Cadastro de teste" }),
    ).toHaveAttribute("id", "titulo-teste");
    const etapas = screen.getByRole("navigation", {
      name: "Etapas do cadastro",
    });
    expect(etapas).toHaveTextContent("Etapa 1: Primeira, etapa atual");
    expect(etapas).toHaveTextContent("Etapa 2: Segunda, não iniciada");
    expect(screen.getByText("Etapa 1 de 2")).toBeInTheDocument();
    expect(screen.getByText("50% concluído")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onVoltarDaPagina).toHaveBeenCalledTimes(1);
  });

  it("com painéis, todos montados e só o atual visível; o título de cada um tem o id pedido", () => {
    montar({
      atual: 1,
      alcancada: 1,
      paineis: [<p key="a">Painel A</p>, <p key="b">Painel B</p>],
      idDoTituloDaEtapa: (i) => `etapa-${i}`,
    });
    const a = screen.getByText("Painel A").closest("section")!;
    const b = screen.getByText("Painel B").closest("section")!;
    expect(a).not.toBeVisible();
    expect(b).toBeVisible();
    expect(a).toHaveAttribute("aria-labelledby", "etapa-0");
    expect(document.getElementById("etapa-1")).toHaveTextContent("Segunda");
    expect(screen.queryByText("Conteúdo único")).toBeNull();
  });

  it("na última: rótulo de concluir, id e travamento do botão principal; Voltar vai à anterior", () => {
    const { onIrParaEtapa } = montar({
      atual: 1,
      alcancada: 1,
      idBotaoPrincipal: "botao-principal",
      principalDesabilitado: true,
    });
    const principal = screen.getByRole("button", { name: "Concluir" });
    expect(principal).toHaveAttribute("id", "botao-principal");
    expect(principal).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onIrParaEtapa).toHaveBeenCalledWith(0);
  });

  it("conteúdo entre o cabeçalho e o formulário, e no topo da coluna; classe extra na raiz; nome do formulário", () => {
    montar({
      aposCabecalho: <p>Faixa do rascunho</p>,
      antesDoConteudo: <p>Contexto da empresa</p>,
      className: "tela-extra",
      rotuloDoFormulario: "Formulário de teste",
    });
    const raiz = document.querySelector(".cadastro-etapas")!;
    expect(raiz).toHaveClass("tela-extra");
    const form = screen.getByRole("form", { name: "Formulário de teste" });
    expect(within(form).getByText("Contexto da empresa")).toBeInTheDocument();
    expect(within(form).queryByText("Faixa do rascunho")).toBeNull();
    expect(screen.getByText("Faixa do rascunho")).toBeInTheDocument();
  });

  it("linha com dica e com grupo desligado (o campo já tem nome próprio)", () => {
    render(
      <SecaoDoCadastro titulo="Seção" descricao="Desc." id="secao-teste">
        <LinhaDoCadastro rotulo="Com dica" dica={<span>?</span>}>
          <input aria-label="Campo A" />
        </LinhaDoCadastro>
        <LinhaDoCadastro rotulo="Sem grupo" grupo={false}>
          <input aria-label="Campo B" />
        </LinhaDoCadastro>
      </SecaoDoCadastro>,
    );
    expect(screen.getByRole("region", { name: "Seção" })).toHaveAttribute(
      "aria-labelledby",
      "secao-teste",
    );
    expect(screen.getByRole("group", { name: "Com dica" })).toHaveTextContent(
      "?",
    );
    expect(screen.queryByRole("group", { name: "Sem grupo" })).toBeNull();
  });
});

describe("T232 — LinhaDoCadastro obrigatória", () => {
  it("marca o rótulo com o asterisco visual e o aviso para leitor de tela", () => {
    render(
      <div>
        <LinhaDoCadastro rotulo="Título" paraId="campo-titulo" obrigatorio>
          <input id="campo-titulo" />
        </LinhaDoCadastro>
        <LinhaDoCadastro rotulo="Formação" paraId="campo-formacao">
          <input id="campo-formacao" />
        </LinhaDoCadastro>
      </div>,
    );
    expect(screen.getByLabelText(/^Título \* \(obrigatório\)$/)).toBeTruthy();
    expect(screen.getByLabelText("Formação")).toBeTruthy();
    expect(
      screen.getByText("*", { exact: false }).getAttribute("aria-hidden"),
    ).toBe("true");
  });
});

describe("T247 (AJ-12) — CaixaComIcone e idade, como na referência", () => {
  it("ícone decorativo à esquerda, o campo dentro da caixa e o sufixo à direita", () => {
    render(
      <CaixaComIcone icone="email" sufixo="36 anos">
        <input aria-label="E-mail" />
      </CaixaComIcone>,
    );
    const campo = screen.getByRole("textbox", { name: "E-mail" });
    const caixa = campo.parentElement!;
    expect(caixa).toHaveClass("cadastro-etapas__com-prefixo");
    expect(caixa).toHaveClass("cadastro-etapas__com-icone");
    const icone = caixa.firstElementChild!;
    expect(icone).toHaveAttribute("aria-hidden", "true");
    expect(icone.querySelector("svg")).not.toBeNull();
    expect(caixa.lastElementChild).toHaveTextContent("36 anos");
  });

  it("idade em anos completos, no singular e no plural; vazia sem data válida", () => {
    const hoje = new Date(2026, 11, 11);
    expect(textoDaIdade("1990-03-15", hoje)).toBe("36 anos");
    expect(textoDaIdade("1990-12-12", hoje)).toBe("35 anos");
    expect(textoDaIdade("2025-12-11", hoje)).toBe("1 ano");
    expect(textoDaIdade("2026-06-01", hoje)).toBe("Menos de 1 ano");
    expect(textoDaIdade("2027-01-01", hoje)).toBe("");
    expect(textoDaIdade("", hoje)).toBe("");
    expect(textoDaIdade("1990-02-30", hoje)).toBe("");
  });
});

describe("T247 (AJ-15) — o calendário abre ao clicar na data", () => {
  function montarData(props: { readOnly?: boolean } = {}) {
    const abrir = vi.fn();
    render(
      <CaixaComIcone icone="data">
        <input
          type="date"
          aria-label="Data de nascimento"
          readOnly={props.readOnly}
        />
      </CaixaComIcone>,
    );
    const campo = screen.getByLabelText(
      "Data de nascimento",
    ) as HTMLInputElement;
    Object.defineProperty(campo, "showPicker", { value: abrir });
    return { campo, abrir };
  }

  it("clicar no ícone ou no campo abre o calendário (e o ícone foca o campo)", () => {
    const { campo, abrir } = montarData();
    const icone = campo.parentElement!.querySelector(
      ".cadastro-etapas__icone-do-campo",
    )!;
    fireEvent.click(icone);
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(campo);
    fireEvent.click(campo);
    expect(abrir).toHaveBeenCalledTimes(2);
  });

  it("data só de leitura não abre o calendário", () => {
    const { campo, abrir } = montarData({ readOnly: true });
    fireEvent.click(campo);
    expect(abrir).not.toHaveBeenCalled();
  });

  it("navegador sem showPicker (ou que recusa): nada quebra", () => {
    render(
      <CaixaComIcone icone="data">
        <input type="date" aria-label="Data simples" />
      </CaixaComIcone>,
    );
    const campo = screen.getByLabelText("Data simples");
    Object.defineProperty(campo, "showPicker", {
      value: () => {
        throw new Error("recusado");
      },
    });
    expect(() => fireEvent.click(campo)).not.toThrow();
  });
});

describe("T247 (AJ-17) — espaçamentos da referência (CSS)", () => {
  const css = readFileSync(
    "src/components/cadastro/CadastroEmEtapas.css",
    "utf8",
  ).replace(/\r\n/g, "\n");
  const blocoAj17 = css.slice(css.indexOf("T247 (AJ-17)"));

  it("48px da linha da lateral até o conteúdo; a lateral encosta na linha", () => {
    expect(blocoAj17).toMatch(/\.cadastro-etapas__corpo \{[^}]*column-gap: 0;/);
    expect(blocoAj17).toMatch(
      /\.cadastro-etapas__etapas \{[^}]*padding-right: 1\.5rem;/,
    );
    expect(blocoAj17).toMatch(
      /\.cadastro-etapas__conteudo \{[^}]*padding-left: 3rem;[^}]*max-width: none;/,
    );
  });

  it("cabeçalho da etapa com a linha de ponta a ponta e o selo à direita; seções a 40px", () => {
    expect(blocoAj17).toMatch(
      /\.cadastro-etapas__etapa-cabecalho \{[^}]*margin-left: -3rem;[^}]*padding: 0 0 1\.5rem 3rem;/,
    );
    expect(blocoAj17).toMatch(
      /\.cadastro-etapas__etapa > :not\(\.cadastro-etapas__etapa-cabecalho\) \{[^}]*max-width: 808px;/,
    );
    expect(blocoAj17).toMatch(
      /\.cadastro-etapas__secao \{[^}]*padding-top: 2\.5rem;/,
    );
    expect(blocoAj17).toMatch(
      /\.cadastro-etapas__secao-cabecalho \{[^}]*padding-bottom: 0\.5rem;/,
    );
  });
});
