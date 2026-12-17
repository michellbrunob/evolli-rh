import { describe, expect, it } from "vitest";
import type {
  CelulaDaPlanilha,
  PessoaNaNavegacao,
  RubricaDaFolha,
} from "../../api/folhaClient";
import {
  efeitoNoLiquido,
  filtrarNavegacao,
  fraseDoLiquido,
  iniciais,
  origemDaLinha,
  rotuloDaColuna,
  totalDoBloco,
} from "./regrasDaPessoa";

const col = (
  id: string,
  codigo: string,
  grupo: RubricaDaFolha["grupo"],
  formato: RubricaDaFolha["formato"] = "moeda",
) => ({ id, codigo, nome: codigo, grupo, formato }) as RubricaDaFolha;
const cel = (centavos: number, extra: Partial<CelulaDaPlanilha> = {}) =>
  ({
    centavos,
    quantos: 1,
    origem: "manual",
    por: null,
    ...extra,
  }) as CelulaDaPlanilha;

const colunas = [
  col("s", "SALARIO_BASE", "ganhos"),
  col("h", "HORAS_TRABALHADAS", "ganhos", "quantidade"),
  col("d", "PENSAO", "descontos"),
  col("f", "FGTS", "empresa"),
];
const celulas = { s: cel(300000), h: cel(1600), d: cel(50000), f: cel(24000) };

describe("regras da tela da pessoa", () => {
  it("faltas e DSR dizem de onde vêm", () => {
    expect(
      origemDaLinha(
        col("x", "AUSENCIA_FALTAS", "descontos"),
        cel(10000, { origem: "ausencia" }),
        null,
        "clt",
      ),
    ).toBe("Vem de Férias e ausências");
  });

  it("total do bloco ignora quantidade e usa o que se digita", () => {
    expect(totalDoBloco(colunas, celulas, "ganhos")).toBe(300000);
    expect(
      totalDoBloco(colunas, celulas, "descontos", {
        rubricaId: "d",
        centavos: 70000,
      }),
    ).toBe(70000);
  });

  it("efeito no líquido: desconto diminui, custo da empresa não muda", () => {
    const e = (rubricaId: string, centavos: number) =>
      efeitoNoLiquido(colunas, celulas, { rubricaId, centavos });
    expect(e("s", 310000)).toBe(10000);
    expect(e("d", 60000)).toBe(-10000);
    expect(e("f", 99999)).toBe(0);
    expect(e("h", 9999)).toBe(0);
    expect(efeitoNoLiquido(colunas, celulas, null)).toBe(0);
  });

  it("frase: negativo › mudança em curso › sem anterior › diferença", () => {
    const antes = {
      folhaId: "x",
      competencia: "2026-10",
      liquido: 200000,
      valores: {},
    };
    expect(fraseDoLiquido(-1, 0, antes).tom).toBe("erro");
    expect(fraseDoLiquido(210000, 10000, antes).texto).toMatch(
      /^↑ R\$ 100,00 com a mudança/,
    );
    expect(fraseDoLiquido(200000, 0, null).texto).toMatch(
      /sem mês para comparar/,
    );
    expect(fraseDoLiquido(200000, 0, antes).texto).toBe(
      "Igual a outubro de 2026.",
    );
    expect(fraseDoLiquido(150000, 0, antes)).toEqual({
      texto: "↓ R$ 500,00 a menos que em outubro de 2026.",
      tom: "atencao",
    });
  });

  it("rótulo e origem conforme o contrato", () => {
    const s = colunas[0]!;
    expect(rotuloDaColuna(s, "pj")).toBe("Valor do contrato");
    expect(rotuloDaColuna(s, "estagio")).toBe("Bolsa-auxílio");
    const inss = col("i", "INSS", "descontos");
    expect(rotuloDaColuna(inss, "pj")).toBe("INSS retido");
    expect(origemDaLinha(inss, cel(0, { quantos: 0 }), null, "estagio")).toBe(
      "Estágio não tem INSS",
    );
    expect(
      origemDaLinha(s, cel(1, { por: "Maria Sintética" }), undefined, "clt"),
    ).toBe("Digitado por Maria");
  });

  it("navegação: busca sem acento e só com alerta", () => {
    const l = [
      { folhaPessoaId: "1", nome: "Ângela Teste", liquido: 1, alerta: null },
      {
        folhaPessoaId: "2",
        nome: "Bruno Teste",
        liquido: -1,
        alerta: "negativo",
      },
      {
        folhaPessoaId: "3",
        nome: "Caio Teste",
        liquido: 1,
        alerta: "digitado",
      },
    ] as PessoaNaNavegacao[];
    expect(filtrarNavegacao(l, "angela", false)).toHaveLength(1);
    expect(filtrarNavegacao(l, "", true).map((p) => p.folhaPessoaId)).toEqual([
      "2",
    ]);
    expect(iniciais("Ângela Maria Teste")).toBe("ÂT");
  });
});
