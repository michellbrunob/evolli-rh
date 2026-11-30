/**
 * T218 (P2-04) — o "Excel da lista": três abas com os PDIs filtrados, os
 * pontos e os entregáveis. Dados sintéticos.
 */
import { describe, expect, it } from "vitest";
import { lerAbasXlsx } from "../pessoas/importacao/planilhaXlsx";
import { ITEM_ATIVO, ITEM_RASCUNHO, servicoFalso } from "./dadosDeTeste";
import { NOME_DO_EXCEL_DA_LISTA, planilhaDosPdis } from "./exportarListaDePdis";

describe("Excel da lista de PDIs (P2-04)", () => {
  it("abas PDIs, Pontos e Entregáveis com os cabeçalhos", async () => {
    const exp = await servicoFalso().exportarPdis();
    const abas = await lerAbasXlsx(planilhaDosPdis(exp));
    expect(Object.keys(abas)).toEqual(["PDIs", "Pontos", "Entregáveis"]);
    expect(abas["PDIs"]![0]).toEqual([
      "Colaborador",
      "Cargo",
      "Departamento",
      "PDI",
      "Foco",
      "Cargo-alvo",
      "Gestor",
      "Status",
      "Início",
      "Fim previsto",
      "Progresso",
      "Entregáveis concluídos",
      "Entregáveis",
      "Pontos",
      "Origem",
    ]);
    expect(abas["Pontos"]![0]![4]).toBe("Ponto");
    expect(abas["Entregáveis"]![0]![4]).toBe("Entregável");
  });

  it("as linhas trazem os rótulos, não os valores crus", async () => {
    const exp = await servicoFalso().exportarPdis();
    const abas = await lerAbasXlsx(planilhaDosPdis(exp));
    const pdi = abas["PDIs"]![1]!;
    expect(pdi[0]).toBe("Ana Teste Lima");
    expect(pdi[1]).toBe("Analista Teste");
    expect(pdi[4]).toBe("Crescer no cargo atual");
    expect(pdi[7]).toBe("Em andamento");
    expect(pdi[14]).toBe("Modelo Integração em novo cargo");
    expect(abas["Pontos"]![1]![3]).toBe("Habilidades técnicas");
    expect(abas["Entregáveis"]![1]![6]).toBe("Concluído");
  });

  it("rascunho sem título nem modelo: 'PDI sem título' e 'Do zero'", async () => {
    const abas = await lerAbasXlsx(
      planilhaDosPdis({
        pdis: [ITEM_RASCUNHO, { ...ITEM_ATIVO, arquivado: true }],
        pontos: [],
        entregaveis: [],
      }),
    );
    expect(abas["PDIs"]![1]![3]).toBe("PDI sem título");
    expect(abas["PDIs"]![1]![14]).toBe("Do zero");
    expect(abas["PDIs"]![2]![7]).toBe("Arquivado");
    expect(abas["Pontos"]).toHaveLength(1);
    expect(NOME_DO_EXCEL_DA_LISTA("2026-11-30")).toBe("pdis-2026-11-30.xlsx");
  });
});
