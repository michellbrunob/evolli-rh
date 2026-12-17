/**
 * T218 — ficha › aba Desenvolvimento: os estados (nunca teve, já teve,
 * PDI atual com resumo por categoria), o histórico clicável, o desligado só
 * leitura e as falhas.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, vi } from "vitest";
import { it } from "../../../../test/itAssentado";
import { ErroDoPdi } from "../../../../api/pdiClient";
import {
  COLABORADOR_ID,
  HOJE,
  PDI_ID,
  detalhe,
  pdisDaFicha,
  resumo,
} from "../../../desenvolvimento/pdi/dadosDeTesteDoPdi";
import { AbaDesenvolvimento } from "./AbaDesenvolvimento";

function montar(dados: ReturnType<typeof pdisDaFicha> | Error) {
  const navegar = vi.fn();
  const carregar = vi.fn(() =>
    dados instanceof Error ? Promise.reject(dados) : Promise.resolve(dados),
  );
  render(
    <AbaDesenvolvimento
      colaboradorId={COLABORADOR_ID}
      carregar={carregar}
      navegar={navegar}
      hoje={HOJE}
    />,
  );
  return { navegar, carregar };
}

describe("AbaDesenvolvimento (T218)", () => {
  it("nunca teve PDI: dois caminhos e nenhum histórico", async () => {
    const { navegar } = montar(pdisDaFicha());
    expect(
      await screen.findByRole("heading", {
        name: "Pessoa não tem PDI em andamento",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Escolha como começar.")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Histórico de PDIs" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Do zero/ }));
    expect(navegar).toHaveBeenLastCalledWith(
      `#/desenvolvimento/pdis/novo?colaborador=${COLABORADOR_ID}&comecar=zero`,
    );
    // "Usar um modelo" abre a galeria de modelos já com a pessoa (P1-15).
    fireEvent.click(screen.getByRole("button", { name: /Usar um modelo/ }));
    expect(navegar).toHaveBeenLastCalledWith(
      `#/desenvolvimento/modelos?colaborador=${COLABORADOR_ID}`,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("já teve: diz quando o último terminou e mostra o histórico", async () => {
    const { navegar } = montar(
      pdisDaFicha({
        ultimoTerminoEm: "2026-11-30T02:00:00.000Z",
        historico: [
          resumo({
            estado: "concluido",
            progresso: 10,
            entregaveis: {
              total: 12,
              concluidos: 1,
              paraConferir: 0,
              pendentes: 0,
              naoEntregues: 11,
            },
            pontos: 5,
            proximaConversa: null,
            mesAtual: null,
          }),
        ],
      }),
    );
    expect(
      await screen.findByText(
        "O último PDI terminou em 29/11/2026. Escolha como começar o próximo.",
      ),
    ).toBeInTheDocument();
    const tabela = screen.getByRole("table", { name: "Histórico de PDIs" });
    const linha = within(tabela).getAllByRole("row")[1]!;
    expect(within(linha).getByText("Integração na função")).toBeInTheDocument();
    expect(
      within(linha).getByText("10% · 1 de 12 entregáveis"),
    ).toBeInTheDocument();
    expect(within(linha).getByText("5 pontos")).toBeInTheDocument();
    expect(within(linha).getByText("Concluído")).toBeInTheDocument();
    fireEvent.click(
      within(linha).getByRole("button", { name: /Abrir Integração na função/ }),
    );
    expect(navegar).toHaveBeenLastCalledWith(
      `#/desenvolvimento/pdis/${PDI_ID}`,
    );
  });

  it("rascunho no histórico abre o assistente; arquivado diz quando", async () => {
    const { navegar } = montar(
      pdisDaFicha({
        historico: [
          resumo({
            id: "r-1",
            estado: "rascunho",
            titulo: null,
            inicio: null,
            fim: null,
            modeloOrigem: null,
          }),
          resumo({
            id: "a-1",
            estado: "cancelado",
            arquivado: true,
            arquivadoEm: "2026-11-25T12:00:00.000Z",
          }),
        ],
      }),
    );
    const linhas = within(await screen.findByRole("table")).getAllByRole("row");
    expect(within(linhas[1]!).getByText("PDI sem título")).toBeInTheDocument();
    expect(within(linhas[1]!).getByText("Rascunho")).toBeInTheDocument();
    // Rascunho: a origem no subtítulo e quantos pontos já tem (P1-15).
    expect(within(linhas[1]!).getByText(/do zero/)).toBeInTheDocument();
    expect(within(linhas[1]!).getByText("2 pontos")).toBeInTheDocument();
    // P2-11: o arquivado mostra o resultado e quando foi arquivado; a
    // origem aparece em todos ("do zero" ou o modelo).
    expect(
      within(linhas[2]!).getByText(/^\d+% · \d+ de \d+ entregáve/),
    ).toBeInTheDocument();
    expect(
      within(linhas[2]!).getByText("Arquivado em 25/11/2026"),
    ).toBeInTheDocument();
    expect(within(linhas[2]!).getByText(/modelo|do zero/)).toBeInTheDocument();
    fireEvent.click(within(linhas[1]!).getByRole("button"));
    expect(navegar).toHaveBeenLastCalledWith(
      "#/desenvolvimento/pdis/r-1/rascunho",
    );
  });

  it("com PDI atual: cartão, alertas, período, conversas e resumo por categoria", async () => {
    const d = detalhe({
      alertas: {
        pontoVencido: true,
        pontosVencidos: 1,
        semAcompanhamento: false,
        prazoVencido: false,
        semPontos: false,
      },
    });
    const { navegar } = montar(
      pdisDaFicha({
        atual: {
          ...resumo({ alertas: d.alertas }),
          pausaMotivo: null,
          resumoPorCategoria: d.resumoPorCategoria,
        },
        historico: [resumo()],
      }),
    );
    const atual = await screen.findByRole("region", { name: "PDI atual" });
    expect(within(atual).getByText("Em andamento")).toBeInTheDocument();
    expect(within(atual).getByText("Ponto vencido")).toBeInTheDocument();
    expect(within(atual).getByText("Integração na função")).toBeInTheDocument();
    expect(within(atual).getByText(/Gestora Exemplo/)).toBeInTheDocument();
    expect(
      within(atual).getByText("10/11/2026 → 09/02/2027"),
    ).toBeInTheDocument();
    expect(within(atual).getByText("3 meses")).toBeInTheDocument();
    expect(within(atual).getByText("Mensal · 3 conversas")).toBeInTheDocument();
    expect(within(atual).getByText("0 realizadas")).toBeInTheDocument();
    expect(within(atual).getByText("1 de 4 entregáveis")).toBeInTheDocument();
    expect(
      within(atual).getByText(/10\/12 · quinta-feira/),
    ).toBeInTheDocument();
    expect(
      within(atual).getByRole("img", { name: "Progresso do PDI: 25%" }),
    ).toBeInTheDocument();
    fireEvent.click(within(atual).getByRole("button", { name: "Abrir PDI" }));
    expect(navegar).toHaveBeenLastCalledWith(
      `#/desenvolvimento/pdis/${PDI_ID}`,
    );

    const resumoCat = screen.getByRole("region", {
      name: "Resumo por categoria",
    });
    expect(
      within(resumoCat).getByText("2 pontos em 2 categorias"),
    ).toBeInTheDocument();
    expect(within(resumoCat).getByText("venceu 20/11")).toBeInTheDocument();
    expect(within(resumoCat).getByText("até 20/12")).toBeInTheDocument();
    expect(within(resumoCat).getAllByRole("progressbar")).toHaveLength(2);
    // Cada categoria com o seu ícone (P1-15).
    expect(
      resumoCat.querySelectorAll(".pdi-categorias__item .pdi-cat__icone"),
    ).toHaveLength(2);
    // Com atual, não oferece criar outro.
    expect(screen.queryByRole("button", { name: /Do zero/ })).toBeNull();
  });

  it("pausado mostra o motivo", async () => {
    montar(
      pdisDaFicha({
        atual: {
          ...resumo({ estado: "pausado" }),
          pausaMotivo: "Licença programada",
          resumoPorCategoria: [],
        },
      }),
    );
    const atual = await screen.findByRole("region", { name: "PDI atual" });
    expect(within(atual).getByText("Pausado")).toBeInTheDocument();
    expect(
      within(atual).getByText("Pausado: Licença programada"),
    ).toBeInTheDocument();
  });

  it("sem permissão de criar: sem os dois caminhos", async () => {
    montar(pdisDaFicha({ podeCriar: false }));
    await screen.findByRole("heading", {
      name: "Pessoa não tem PDI em andamento",
    });
    expect(screen.queryByRole("button", { name: /Do zero/ })).toBeNull();
    expect(screen.getByText("Só o RH e o DP criam PDI.")).toBeInTheDocument();
  });

  it("desligado: histórico só leitura, sem criar", async () => {
    montar(
      pdisDaFicha({
        colaborador: {
          id: COLABORADOR_ID,
          nome: "Pessoa Exemplo Silva",
          primeiroNome: "Pessoa",
          ativo: false,
        },
        podeCriar: false,
        historico: [
          resumo({ estado: "cancelado", canceladoPorDesligamento: true }),
        ],
      }),
    );
    expect(
      await screen.findByText(
        "Pessoa não tem vínculo ativo. O histórico de PDIs fica disponível só para leitura.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Do zero/ })).toBeNull();
    expect(screen.getByText("Cancelado no desligamento")).toBeInTheDocument();
  });

  it("falhas: sem acesso e erro com tentar de novo", async () => {
    const { carregar } = montar(new ErroDoPdi(403, {}));
    expect(
      await screen.findByText("Você não tem acesso aos PDIs desta pessoa."),
    ).toBeInTheDocument();
    expect(carregar).toHaveBeenCalledTimes(1);
  });

  it("erro inesperado oferece tentar de novo", async () => {
    const { carregar } = montar(new ErroDoPdi(500, {}));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os PDIs.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(carregar).toHaveBeenCalledTimes(2);
  });
});
