import { afterEach, describe, expect, it } from "vitest";
import type { LinhaDaPlanilha, RubricaDaFolha } from "../../api/folhaClient";
import {
  comoEstava,
  confirmarEnviados,
  cpfDaBusca,
  empilhar,
  enfileirar,
  SEM_FILTROS,
  erroDaCelula,
  proximoEnvio,
  semEstas,
  filtrarLinhas,
  formatarQuantidade,
  guardarFila,
  lerFila,
  lerValorDaCelula,
  rebasear,
  textoDoCampo,
  textoParaEditar,
  totaisDaLinha,
} from "./regrasDaPlanilha";

const item = (para: number, de = 0) => ({
  folhaPessoaId: "p1",
  rubricaId: "r1",
  de,
  para,
});

afterEach(() => sessionStorage.clear());

describe("T258 — planilha (regras)", () => {
  it("lê o digitado: vazio é zero, texto inválido é descartado", () => {
    expect(lerValorDaCelula("")).toBe(0);
    expect(lerValorDaCelula("1.234,56")).toBe(123456);
    expect(lerValorDaCelula("10")).toBe(1000);
    expect(lerValorDaCelula("12,5")).toBe(1250);
    expect(lerValorDaCelula("abc")).toBeNull();
    expect(lerValorDaCelula("-5")).toBeNull();
    expect(textoParaEditar(123456)).toBe("1234,56");
    expect(textoParaEditar(0)).toBe("");
    expect(textoDoCampo(780000)).toBe("7.800,00");
    expect(textoDoCampo(123456789)).toBe("1.234.567,89");
    expect(textoDoCampo(50000)).toBe("500,00");
    expect(textoDoCampo(0)).toBe("");
    expect(formatarQuantidade(1250)).toBe("12,5");
  });

  it("fila: guarda o visto, junta edições e some ao voltar ao visto", () => {
    let f = enfileirar(new Map(), item(500, 100));
    f = enfileirar(f, item(700, 500));
    expect([...f.values()]).toEqual([item(700, 100)]);
    expect(enfileirar(f, item(100, 700)).size).toBe(0);
  });

  it("zero num INSS vazio vai assim mesmo; vazio e zero não se confundem", () => {
    const f = enfileirar(new Map(), item(0, 0), true);
    expect([...f.values()]).toEqual([item(0, 0)]);
    const vazio = enfileirar(f, { ...item(0, 0), vazio: true }, true);
    expect(confirmarEnviados(vazio, [item(0, 0)]).size).toBe(1);
    const inss = { sistema: true, codigo: "INSS" } as RubricaDaFolha;
    const cel = (quantos: number, origem: string | null) =>
      ({ quantos, origem }) as LinhaDaPlanilha["celulas"][string];
    expect(comoEstava(inss, cel(0, null), undefined)).toBe("vazio");
    expect(comoEstava(inss, cel(1, "calculo"), undefined)).toBe("calculado");
    expect(comoEstava(inss, cel(1, "contabilidade"), undefined)).toBe("valor");
    expect(comoEstava(inss, cel(0, null), item(0, 0))).toBe("valor");
  });

  it("envia até 500 por vez, sem as em conflito; descarta só as presas", () => {
    let f: ReturnType<typeof lerFila> = new Map();
    for (let i = 0; i < 620; i++)
      f = enfileirar(f, { ...item(100), folhaPessoaId: `p${i}` });
    const presa = {
      folhaPessoaId: "p0",
      rubricaId: "r1",
      motivo: "mudou" as const,
      atual: 5,
    };
    const envio = proximoEnvio(f, [presa]);
    expect(envio).toHaveLength(500);
    expect(envio[0]!.folhaPessoaId).toBe("p1");
    expect(semEstas(f, [presa]).size).toBe(619);
  });

  it("limite de 999.999,99 e CPF inteiro na busca", () => {
    expect(erroDaCelula("999.999,99")).toBeNull();
    expect(erroDaCelula("1.000.000,00")).toMatch(/limite/);
    expect(erroDaCelula("abc")).toMatch(/Digite/);
    expect(cpfDaBusca("529.982.247-25")).toBe("52998224725");
    expect(cpfDaBusca("529.982")).toBeNull();
  });

  it("confirma o enviado; se mudou no caminho, o visto vira o gravado", () => {
    const f = enfileirar(new Map(), item(700, 100));
    expect(confirmarEnviados(f, [item(700, 100)]).size).toBe(0);
    const depois = enfileirar(f, item(900, 700));
    expect([...confirmarEnviados(depois, [item(700, 100)]).values()]).toEqual([
      item(900, 700),
    ]);
  });

  it("gravar o meu valor: o visto passa a ser o do servidor; removido sai", () => {
    const f = enfileirar(new Map(), item(700, 100));
    expect([
      ...rebasear(f, [
        { folhaPessoaId: "p1", rubricaId: "r1", motivo: "mudou", atual: 300 },
      ]).values(),
    ]).toEqual([item(700, 300)]);
    expect(
      rebasear(f, [
        {
          folhaPessoaId: "p1",
          rubricaId: "r1",
          motivo: "removido",
          atual: null,
        },
      ]).size,
    ).toBe(0);
  });

  it("fila guardada na aba vale 7 dias", () => {
    const f = enfileirar(new Map(), item(700, 100));
    guardarFila("f1", f, 1000);
    expect(lerFila("f1", 2000).size).toBe(1);
    expect(lerFila("f1", 1000 + 8 * 24 * 3600 * 1000).size).toBe(0);
    guardarFila("f1", new Map());
    expect(lerFila("f1").size).toBe(0);
  });

  it("totais: ganhos + adicionais − descontos; quantidade e custo da empresa não mudam o líquido", () => {
    const c = (id: string, grupo: string, formato = "moeda") =>
      ({ id, grupo, formato }) as unknown as RubricaDaFolha;
    const v: Record<string, number> = {
      a: 1000,
      b: 200,
      c: 300,
      d: 50,
      e: 999,
    };
    const t = totaisDaLinha(
      [
        c("a", "ganhos"),
        c("b", "adicionais"),
        c("c", "descontos"),
        c("d", "empresa"),
        c("e", "adicionais", "quantidade"),
      ],
      (id) => v[id] ?? 0,
    );
    expect(t).toEqual({
      porGrupo: { ganhos: 1000, adicionais: 200, descontos: 300, empresa: 50 },
      liquido: 900,
    });
  });

  it("filtra por atalho, departamento e busca sem acento; desfazer guarda 30", () => {
    const l = (p: Partial<LinhaDaPlanilha>) =>
      ({
        nome: "X",
        cargo: null,
        departamento: null,
        bloqueios: 0,
        alertas: 0,
        editados: false,
        ...p,
      }) as LinhaDaPlanilha;
    const linhas = [
      l({ nome: "Ana Sintética", alertas: 1, departamento: "RH" }),
      l({ nome: "Bia", cargo: "Analista Fiscal", editados: true }),
    ];
    expect(
      filtrarLinhas(linhas, {
        atalho: "alerta",
        filtros: SEM_FILTROS,
        busca: "",
      }),
    ).toHaveLength(1);
    expect(
      filtrarLinhas(linhas, {
        atalho: "editados",
        filtros: SEM_FILTROS,
        busca: "",
      })[0]!.nome,
    ).toBe("Bia");
    expect(
      filtrarLinhas(linhas, {
        atalho: "todos",
        filtros: { ...SEM_FILTROS, departamentos: ["RH"] },
        busca: "",
      }),
    ).toHaveLength(1);
    expect(
      filtrarLinhas(linhas, {
        atalho: "todos",
        filtros: SEM_FILTROS,
        busca: "sintetica",
      }),
    ).toHaveLength(1);
    expect(
      filtrarLinhas(linhas, {
        atalho: "todos",
        filtros: SEM_FILTROS,
        busca: "fiscal",
      })[0]!.nome,
    ).toBe("Bia");
    let pilha = [] as ReturnType<typeof empilhar>;
    for (let i = 0; i < 35; i++)
      pilha = empilhar(pilha, {
        folhaPessoaId: "p",
        rubricaId: "r",
        antes: i,
        como: "valor",
      });
    expect(pilha).toHaveLength(30);
    expect(pilha[0]!.antes).toBe(5);
  });
});
