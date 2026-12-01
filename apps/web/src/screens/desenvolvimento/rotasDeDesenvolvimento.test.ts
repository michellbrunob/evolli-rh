/**
 * T218 — as rotas do módulo Desenvolvimento: leitura do fragmento e a forma
 * canônica de cada tela (ida e volta).
 */
import { describe, expect, it } from "vitest";
import {
  fragmentoDaRotaDeDesenvolvimento,
  rotaDeDesenvolvimentoDoFragmento,
  type RotaDeDesenvolvimento,
} from "./rotasDeDesenvolvimento";

const ID = "5d1f0a10-7e2b-4c3a-9a10-000000000001";
const PESSOA = "0b6c1f7e-1111-4c3a-9a10-0000000000aa";

describe("rotas do módulo Desenvolvimento", () => {
  it.each<[string, RotaDeDesenvolvimento]>([
    ["#/desenvolvimento", { tela: "lista" }],
    ["#/desenvolvimento/modelos", { tela: "modelos", origem: "sistema" }],
    [
      "#/desenvolvimento/modelos?origem=empresa",
      { tela: "modelos", origem: "empresa" },
    ],
    ["#/desenvolvimento/modelos/novo", { tela: "novoModelo" }],
    [`#/desenvolvimento/modelos/${ID}`, { tela: "modelo", id: ID }],
    [
      `#/desenvolvimento/modelos/${ID}/editar`,
      { tela: "editarModelo", id: ID },
    ],
    ["#/desenvolvimento/pdis/novo", { tela: "novoPdi" }],
    ["#/desenvolvimento/indicadores", { tela: "indicadores" }],
    [
      `#/desenvolvimento/pdis/novo?copia=${ID}`,
      { tela: "novoPdi", copiaDeId: ID },
    ],
    [
      "#/desenvolvimento/pdis/novo?comecar=zero",
      { tela: "novoPdi", comecar: "zero" },
    ],
    [
      `#/desenvolvimento/pdis/novo?colaborador=${PESSOA}&comecar=zero`,
      { tela: "novoPdi", colaboradorId: PESSOA, comecar: "zero" },
    ],
    [
      `#/desenvolvimento/pdis/novo?colaborador=${PESSOA}&modelo=${ID}`,
      { tela: "novoPdi", colaboradorId: PESSOA, modeloId: ID },
    ],
    [
      `#/desenvolvimento/pdis/novo?colaborador=${PESSOA}&anterior=${ID}`,
      { tela: "novoPdi", colaboradorId: PESSOA, anteriorId: ID },
    ],
    [
      `#/desenvolvimento/modelos?colaborador=${PESSOA}`,
      { tela: "modelos", origem: "sistema", colaboradorId: PESSOA },
    ],
    [
      `#/desenvolvimento/modelos?origem=empresa&colaborador=${PESSOA}`,
      { tela: "modelos", origem: "empresa", colaboradorId: PESSOA },
    ],
    [
      `#/desenvolvimento/modelos/${ID}?colaborador=${PESSOA}`,
      { tela: "modelo", id: ID, colaboradorId: PESSOA },
    ],
    [`#/desenvolvimento/pdis/${ID}`, { tela: "pdi", id: ID }],
    [`#/desenvolvimento/pdis/${ID}/rascunho`, { tela: "rascunho", id: ID }],
  ])("%s", (fragmento, rota) => {
    expect(rotaDeDesenvolvimentoDoFragmento(fragmento)).toEqual(rota);
    expect(fragmentoDaRotaDeDesenvolvimento(rota)).toBe(fragmento);
  });

  it("aceita a busca sem caminho e a barra final", () => {
    expect(rotaDeDesenvolvimentoDoFragmento("#/desenvolvimento/")).toEqual({
      tela: "lista",
    });
    expect(rotaDeDesenvolvimentoDoFragmento("#/desenvolvimento?x=1")).toEqual({
      tela: "lista",
    });
  });

  it("origem desconhecida dos modelos cai na do sistema", () => {
    expect(
      rotaDeDesenvolvimentoDoFragmento("#/desenvolvimento/modelos?origem=x"),
    ).toEqual({ tela: "modelos", origem: "sistema" });
  });

  it.each([
    "#/desenvolvimentos",
    "#/pesquisas",
    "#/desenvolvimento/outra",
    "#/desenvolvimento/pdis",
    `#/desenvolvimento/pdis/${ID}/outra`,
    `#/desenvolvimento/modelos/${ID}/editar/mais`,
    "#/desenvolvimento/pdis/%E0%A4%A",
  ])("não é rota do módulo: %s", (fragmento) => {
    expect(rotaDeDesenvolvimentoDoFragmento(fragmento)).toBeNull();
  });

  // T222 — Reuniões 1:1.
  it.each([
    ["#/desenvolvimento/1a1", { tela: "reunioes" }],
    ["#/desenvolvimento/1a1/nova", { tela: "novaReuniao" }],
    [
      `#/desenvolvimento/1a1/nova?colaborador=${ID}`,
      { tela: "novaReuniao", colaboradorId: ID },
    ],
    ["#/desenvolvimento/1a1/lembrete", { tela: "lembrete1a1" }],
    [`#/desenvolvimento/1a1/${ID}`, { tela: "reuniao", id: ID }],
    [
      `#/desenvolvimento/1a1/pessoas/${ID}`,
      { tela: "historico1a1", colaboradorId: ID },
    ],
  ] as const)("1:1 — %s", (fragmento, rota) => {
    expect(rotaDeDesenvolvimentoDoFragmento(fragmento)).toEqual(rota);
    expect(fragmentoDaRotaDeDesenvolvimento(rota)).toBe(fragmento);
  });

  it("1:1 — caminhos que não existem", () => {
    expect(
      rotaDeDesenvolvimentoDoFragmento("#/desenvolvimento/1a1/pessoas"),
    ).toBeNull();
    expect(
      rotaDeDesenvolvimentoDoFragmento(`#/desenvolvimento/1a1/${ID}/x/y`),
    ).toBeNull();
  });
});
