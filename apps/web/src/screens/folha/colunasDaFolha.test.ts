import { describe, expect, it } from "vitest";
import type { RubricaDaFolha } from "../../api/folhaClient";
import {
  aceitaIncidencia,
  mudancasDoRascunho,
  nomeComparavel,
  paraSalvarColunas,
  resumoDoRascunho,
  sugestaoDeIncidencia,
  textoDaIncidencia,
  verbaIndividual,
} from "./colunasDaFolha";

const coluna = (p: Partial<RubricaDaFolha>): RubricaDaFolha => ({
  id: "c1",
  codigo: "BONUS",
  nome: "Bônus",
  natureza: "provento",
  sistema: true,
  somenteInformada: false,
  automatica: false,
  ativa: false,
  grupo: "adicionais",
  formato: "moeda",
  origem: "padrao",
  ordem: 2,
  editavel: true,
  incideInss: null,
  incideIrrf: null,
  incideFgts: null,
  incidencia: { inss: true, irrf: true, fgts: true },
  sugestao: { inss: true, irrf: true, fgts: true },
  ...p,
});

describe("T258 — colunas da folha (tela)", () => {
  it("sugestão pelo nome igual à do servidor", () => {
    expect(sugestaoDeIncidencia("Prêmio", "adicionais", "moeda")).toEqual({
      inss: false,
      irrf: true,
      fgts: false,
    });
    expect(sugestaoDeIncidencia("Auxílio-creche", "ganhos", "moeda")).toEqual({
      inss: false,
      irrf: false,
      fgts: false,
    });
    expect(sugestaoDeIncidencia("Insalubridade", "ganhos", "moeda")).toEqual({
      inss: true,
      irrf: true,
      fgts: true,
    });
    expect(textoDaIncidencia({ inss: true, irrf: false, fgts: true })).toBe(
      "INSS e FGTS",
    );
  });

  it("verba de cada pessoa e onde cabe incidência", () => {
    expect(verbaIndividual("Empréstimo consignado")).toBe(true);
    expect(verbaIndividual("Auxílio-creche")).toBe(false);
    expect(aceitaIncidencia({ grupo: "descontos", formato: "moeda" })).toBe(
      false,
    );
    expect(
      aceitaIncidencia({
        grupo: "ganhos",
        formato: "moeda",
        origem: "cadastro",
      }),
    ).toBe(false);
    expect(nomeComparavel(" Prêmio  de-produção ")).toBe("premiodeproducao");
  });

  it("rascunho: só o que mudou, com resumo e a folha quando há valor para todos", () => {
    const o = [coluna({}), coluna({ id: "c2", nome: "Comissão", ordem: 3 })];
    const r = {
      colunas: [
        coluna({ ativa: true }),
        coluna({ id: "c2", nome: "Comissão", ordem: 3 }),
      ],
      novas: [
        {
          chaveLocal: "n1",
          nome: "Auxílio-creche",
          grupo: "ganhos" as const,
          formato: "moeda" as const,
          incideInss: false,
          incideIrrf: false,
          incideFgts: false,
          valorParaTodos: 10000,
        },
      ],
      excluir: [],
    };
    expect(mudancasDoRascunho(o, r)).toEqual([{ id: "c1", ativa: true }]);
    expect(resumoDoRascunho(o, r)).toEqual({
      quantas: 2,
      frases: ["nova coluna Auxílio-creche em Ganhos", "Bônus aparece"],
    });
    const corpo = paraSalvarColunas(4, o, r, { id: "f1", versao: 9 });
    expect(corpo).toMatchObject({
      versao: 4,
      excluir: [],
      folha: { id: "f1", versao: 9 },
    });
    expect(corpo.novas[0]).not.toHaveProperty("chaveLocal");
  });

  it("marcar o que a tabela já marcava não é mudança; o efeito é que conta", () => {
    const o = [coluna({ ativa: true })];
    const com = (p: Partial<RubricaDaFolha>) => ({
      colunas: [coluna({ ativa: true, ...p })],
      novas: [],
      excluir: [],
    });
    expect(
      mudancasDoRascunho(
        o,
        com({ incideInss: true, incideIrrf: true, incideFgts: true }),
      ),
    ).toEqual([]);
    const r = com({ incideInss: false, incideFgts: false });
    expect(mudancasDoRascunho(o, r)).toEqual([
      { id: "c1", incideInss: false, incideFgts: false },
    ]);
    expect(resumoDoRascunho(o, r).frases).toEqual([
      "Bônus entra no cálculo de IRRF",
    ]);
  });

  it("a tabela cobre as mesmas variações de nome do servidor", () => {
    const i = (nome: string) =>
      textoDaIncidencia(sugestaoDeIncidencia(nome, "ganhos", "moeda"));
    expect(i("Aviso indenizável")).toBe("só FGTS");
    expect(i("Complementação de auxílio-doença")).toBe("só IRRF");
    expect(i("Reembolsos")).toBe("nenhum dos três");
    expect(i("Salário-família")).toBe("nenhum dos três");
    expect(i("Adicional Babaçu")).toBe("INSS, IRRF e FGTS");
  });
});
