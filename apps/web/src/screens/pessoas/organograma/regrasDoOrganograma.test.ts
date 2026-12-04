/**
 * T230 — regras do organograma: tipo do cartão, cor do departamento,
 * iniciais, subordinados, ciclo, layout automático e busca do seletor.
 */
import { describe, expect, it } from "vitest";
import type { PessoaDoOrganogramaApi } from "../../../api/organogramaClient";
import {
  CORES_DE_DEPARTAMENTO,
  corDoDepartamento,
  correspondeABusca,
  formariaCiclo,
  iniciaisDoNome,
  layoutAutomatico,
  montarQuadro,
  nivelDoCartao,
  subordinadosDe,
  TAMANHO_DO_CARTAO,
} from "./regrasDoOrganograma";

function pessoa(
  id: string,
  gestorId: string | null,
  extra: Partial<PessoaDoOrganogramaApi> = {},
): PessoaDoOrganogramaApi {
  return {
    id,
    nome: `Pessoa ${id}`,
    cargo: null,
    departamento: null,
    foto: null,
    gestorId,
    posicao: null,
    ocultarSeloGestor: false,
    ...extra,
  };
}

// a → b → c ; a → d ; e solta
const ARVORE = [
  pessoa("a", null),
  pessoa("b", "a"),
  pessoa("c", "b"),
  pessoa("d", "a"),
  pessoa("e", null),
];

describe("nivelDoCartao", () => {
  it("topo: sem gestor e com subordinados (o selo não se tira)", () => {
    expect(
      nivelDoCartao({ gestorId: null, ocultarSeloGestor: false }, true),
    ).toBe("topo");
    expect(
      nivelDoCartao({ gestorId: null, ocultarSeloGestor: true }, true),
    ).toBe("topo");
  });
  it("gestor: com gestor e subordinados, a menos que o selo tenha sido tirado", () => {
    expect(
      nivelDoCartao({ gestorId: "x", ocultarSeloGestor: false }, true),
    ).toBe("gestor");
    expect(
      nivelDoCartao({ gestorId: "x", ocultarSeloGestor: true }, true),
    ).toBe("membro");
  });
  it("membro: sem subordinados, com ou sem gestor", () => {
    expect(
      nivelDoCartao({ gestorId: null, ocultarSeloGestor: false }, false),
    ).toBe("membro");
    expect(
      nivelDoCartao({ gestorId: "x", ocultarSeloGestor: false }, false),
    ).toBe("membro");
  });
});

describe("corDoDepartamento e iniciais", () => {
  it("o mesmo departamento tem sempre a mesma cor; sem departamento, neutra", () => {
    const cor = corDoDepartamento("Financeiro");
    expect(CORES_DE_DEPARTAMENTO).toContain(cor);
    expect(corDoDepartamento("Financeiro")).toBe(cor);
    expect(corDoDepartamento(null)).toBe("cinza");
    expect(corDoDepartamento("   ")).toBe("cinza");
  });
  it("iniciais das duas primeiras palavras", () => {
    expect(iniciaisDoNome("ana lima souza")).toBe("AL");
    expect(iniciaisDoNome("  Érica  ")).toBe("É");
  });
});

describe("hierarquia", () => {
  it("subordinados diretos e indiretos", () => {
    expect([...subordinadosDe(ARVORE, "a")].sort()).toEqual(["b", "c", "d"]);
    expect([...subordinadosDe(ARVORE, "c")]).toEqual([]);
  });
  it("ciclo: o subordinado (em qualquer profundidade) não pode ser gestor", () => {
    expect(formariaCiclo(ARVORE, "a", "c")).toBe(true);
    expect(formariaCiclo(ARVORE, "a", "a")).toBe(true);
    expect(formariaCiclo(ARVORE, "c", "d")).toBe(false);
    expect(formariaCiclo(ARVORE, "e", "c")).toBe(false);
  });
  it("gestor fora do quadro não vira ligação", () => {
    const { ligacoes, cartoes } = montarQuadro([pessoa("x", "fora")]);
    expect(ligacoes).toEqual([]);
    expect(cartoes[0]!.nivel).toBe("membro");
  });
});

describe("montarQuadro e layout", () => {
  it("ligações gestor → subordinado e tipo de cada cartão", () => {
    const { cartoes, ligacoes } = montarQuadro(ARVORE);
    expect(ligacoes.map((l) => l.id).sort()).toEqual(["a->b", "a->d", "b->c"]);
    const nivel = Object.fromEntries(
      cartoes.map((c) => [c.pessoa.id, c.nivel]),
    );
    expect(nivel).toEqual({
      a: "topo",
      b: "gestor",
      c: "membro",
      d: "membro",
      e: "membro",
    });
  });
  it("de cima para baixo: o subordinado fica abaixo do gestor", () => {
    const pos = layoutAutomatico(ARVORE);
    expect(pos.get("b")!.y).toBeGreaterThan(pos.get("a")!.y);
    expect(pos.get("c")!.y).toBeGreaterThan(pos.get("b")!.y);
  });
  it("a posição gravada vale sobre a automática", () => {
    const { cartoes } = montarQuadro([
      pessoa("a", null, { posicao: { x: 900, y: -40 } }),
      pessoa("b", "a"),
    ]);
    expect(cartoes.find((c) => c.pessoa.id === "a")!.posicao).toEqual({
      x: 900,
      y: -40,
    });
  });
  it("tamanhos por tipo", () => {
    expect(TAMANHO_DO_CARTAO.topo.largura).toBeGreaterThan(
      TAMANHO_DO_CARTAO.membro.largura,
    );
  });
});

describe("correspondeABusca", () => {
  it("nome ou cargo, sem acento e sem caixa", () => {
    const p = { nome: "João Araújo", cargo: "Analista Sênior" };
    expect(correspondeABusca(p, "joao")).toBe(true);
    expect(correspondeABusca(p, "SENIOR")).toBe(true);
    expect(correspondeABusca(p, "maria")).toBe(false);
    expect(correspondeABusca(p, "  ")).toBe(true);
  });
});
