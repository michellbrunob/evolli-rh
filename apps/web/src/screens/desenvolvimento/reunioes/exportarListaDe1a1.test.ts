/** T222 — R-07: o Excel da lista de 1:1 (dados sintéticos). */
import { describe, expect, it } from "vitest";
import { lerAbasXlsx } from "../../pessoas/importacao/planilhaXlsx";
import {
  CABECALHO_DO_EXCEL_DE_1A1,
  planilhaDas1a1,
} from "./exportarListaDe1a1";
import { LINHA_EM_DIA, LINHA_SEM } from "./dadosDeTesteDas1a1";

describe("Excel da lista de 1:1", () => {
  it("uma aba com o cabeçalho e uma linha por pessoa", async () => {
    const abas = await lerAbasXlsx(planilhaDas1a1([LINHA_EM_DIA, LINHA_SEM]));
    const aba = abas["Reuniões 1:1"]!;
    expect(aba[0]).toEqual([...CABECALHO_DO_EXCEL_DE_1A1]);
    expect(aba).toHaveLength(3);
    expect(aba[1]![0]).toBe("Ana Sintética");
    expect(aba[1]![8]).toBe("Em dia");
    expect(aba[2]![3]).toBe("Sem gestor");
    expect(aba[2]![8]).toBe("Sem 1:1");
  });
});
