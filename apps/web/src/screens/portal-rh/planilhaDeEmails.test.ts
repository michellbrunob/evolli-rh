import { describe, expect, it } from "vitest";
import { lerAbasXlsx } from "../pessoas/importacao/planilhaXlsx";
import {
  ABA_DE_EMAILS,
  linhasDaTabela,
  montarModeloDeEmails,
  textoDaPrevia,
  textoDoMotivo,
} from "./planilhaDeEmails";

/** T224 — D-20: a planilha de e-mails do time (dados sintéticos). */
describe("planilha de e-mails do Portal", () => {
  const pessoas = [
    {
      colaboradorId: "11111111-1111-4111-8111-111111111111",
      nome: "Ana Sintética",
      matricula: "001",
      email: null,
    },
    {
      colaboradorId: "22222222-2222-4222-8222-222222222222",
      nome: "Bruno Sintético",
      matricula: null,
      email: "bruno@example.test",
    },
  ];

  it("o modelo: Nome, Matrícula, E-mail e o ID, com o e-mail atual", async () => {
    const abas = await lerAbasXlsx(montarModeloDeEmails(pessoas));
    const tabela = abas[ABA_DE_EMAILS]!;
    expect(tabela[0]).toEqual([
      "Nome",
      "Matrícula",
      "E-mail",
      "ID (não altere)",
    ]);
    expect(tabela[1]).toEqual([
      "Ana Sintética",
      "001",
      "",
      pessoas[0]!.colaboradorId,
    ]);
    expect(tabela[2]?.[2]).toBe("bruno@example.test");
  });

  it("lê as linhas pelo cabeçalho (a ordem das colunas pode mudar)", () => {
    const r = linhasDaTabela([
      ["ID (não altere)", "E-mail", "Nome"],
      [pessoas[0]!.colaboradorId, " ana@example.test ", "Ana"],
      ["", "", ""],
      [pessoas[1]!.colaboradorId, "", "Bruno"],
    ]);
    expect(r).toEqual({
      linhas: [
        {
          linha: 2,
          colaboradorId: pessoas[0]!.colaboradorId,
          email: "ana@example.test",
        },
        { linha: 4, colaboradorId: pessoas[1]!.colaboradorId, email: null },
      ],
    });
  });

  it("sem as colunas ou sem linhas: explica", () => {
    expect(linhasDaTabela([["Nome", "E-mail"]])).toEqual({
      erro: "A planilha precisa das colunas E-mail e ID (não altere). Use o modelo.",
    });
    expect(linhasDaTabela([["E-mail", "ID (não altere)"]])).toEqual({
      erro: "A planilha não tem nenhuma linha preenchida.",
    });
    expect(
      linhasDaTabela([
        ["E-mail", "ID (não altere)"],
        ["a@example.test", "id-mexido"],
      ]),
    ).toEqual({
      erro: "A linha 2 está com o ID alterado. Baixe o modelo de novo.",
    });
  });

  it("a prévia com plural e os motivos", () => {
    expect(
      textoDaPrevia({
        novos: 1,
        alterados: 2,
        iguais: 0,
        vazios: 3,
        erros: [],
      }),
    ).toBe("1 e-mail novo, 2 alterados, 0 com erro");
    expect(
      textoDaPrevia({
        novos: 0,
        alterados: 1,
        iguais: 0,
        vazios: 0,
        erros: [{ linha: 3, motivo: "formato" }],
      }),
    ).toBe("0 e-mails novos, 1 alterado, 1 com erro");
    expect(textoDoMotivo("em_uso")).toBe(
      "já é o e-mail de outra pessoa da empresa",
    );
  });
});
