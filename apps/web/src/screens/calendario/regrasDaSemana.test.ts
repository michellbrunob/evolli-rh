/**
 * T234 — regras da visão Semana (R-06): grade de 06h às 22h, eventos
 * posicionados com até 3 níveis de sobreposição, arrastar para criar em
 * passos de 30 min, a linha de "agora" e o fim de semana automático.
 */
import { describe, expect, it } from "vitest";
import { evento } from "./calendarioDeTeste";
import {
  colunasDaSemana,
  faixaDoArraste,
  horasDaGrade,
  intervaloDoArraste,
  minutoDoPonto,
  posicaoDoAgoraNaGrade,
  posicionarEventos,
  ROLAGEM_INICIAL,
} from "./regrasDaSemana";

const ev = (id: string, inicio: string | null, fim: string | null) =>
  evento({ id, chave: id, inicio, fim, titulo: id });

describe("T234 — grade da Semana", () => {
  it("rótulos de 06h às 21h; a grade vai até 22h; rola para 08h", () => {
    const horas = horasDaGrade();
    expect(horas[0]).toBe("06:00");
    expect(horas.at(-1)).toBe("21:00");
    expect(horas).toHaveLength(16);
    expect(ROLAGEM_INICIAL).toBe(2 / 16);
  });

  it("um evento: posição e altura em fração da grade (06h–22h)", () => {
    const [p] = posicionarEventos([ev("a", "08:00", "10:00")]);
    expect(p).toMatchObject({ nivel: 0, niveis: 1 });
    expect(p!.topo).toBeCloseTo(2 / 16);
    expect(p!.altura).toBeCloseTo(2 / 16);
  });

  it("sem fim vale 1 h; fora da grade fica preso nas bordas com 30 min", () => {
    const [cedo, semFim, tarde] = posicionarEventos([
      ev("semfim", "09:00", null),
      ev("cedo", "05:00", "05:30"),
      ev("tarde", "22:30", "23:00"),
    ]).sort((x, y) => x.evento.id.localeCompare(y.evento.id));
    expect(cedo!.topo).toBe(0);
    expect(cedo!.altura).toBeCloseTo(0.5 / 16);
    expect(semFim!.altura).toBeCloseTo(1 / 16);
    expect(tarde!.topo).toBeCloseTo(15.5 / 16);
    expect(tarde!.altura).toBeCloseTo(0.5 / 16);
  });

  it("dia inteiro fica fora da grade de horas", () => {
    expect(posicionarEventos([ev("d", null, null)])).toEqual([]);
  });

  it("sobrepostos dividem a largura; quem não sobrepõe usa a largura toda", () => {
    const r = posicionarEventos([
      ev("a", "09:00", "11:00"),
      ev("b", "09:30", "10:00"),
      ev("c", "10:00", "10:30"),
      ev("d", "14:00", "15:00"),
    ]);
    const por = Object.fromEntries(r.map((p) => [p.evento.id, p]));
    expect(por.a).toMatchObject({ nivel: 0, niveis: 2 });
    expect(por.b).toMatchObject({ nivel: 1, niveis: 2 });
    // "c" começa quando "b" acaba: reaproveita o nível 1.
    expect(por.c).toMatchObject({ nivel: 1, niveis: 2 });
    expect(por.d).toMatchObject({ nivel: 0, niveis: 1 });
  });

  it("no máximo 3 níveis: o 4º sobreposto entra no nível que acaba primeiro", () => {
    const r = posicionarEventos([
      ev("a", "09:00", "12:00"),
      ev("b", "09:00", "10:00"),
      ev("c", "09:00", "11:00"),
      ev("d", "09:30", "10:30"),
    ]);
    const por = Object.fromEntries(r.map((p) => [p.evento.id, p]));
    expect(r.every((p) => p.niveis === 3)).toBe(true);
    expect(por.a!.nivel).toBe(0);
    expect(por.c!.nivel).toBe(1);
    expect(por.b!.nivel).toBe(2);
    expect(por.d!.nivel).toBe(2);
  });

  it("empate no início: o mais longo vem primeiro (nível 0)", () => {
    const r = posicionarEventos([
      ev("curto", "09:00", "09:30"),
      ev("longo", "09:00", "11:00"),
    ]);
    expect(r.find((p) => p.evento.id === "longo")!.nivel).toBe(0);
  });
});

describe("T234 — arrastar para criar (passos de 30 min)", () => {
  it("o ponto vira o passo de 30 min de baixo, dentro da grade", () => {
    // 960 px = 16 h → 60 px por hora.
    expect(minutoDoPonto(0, 960)).toBe(360);
    expect(minutoDoPonto(29, 960)).toBe(360);
    expect(minutoDoPonto(30, 960)).toBe(390);
    expect(minutoDoPonto(89, 960)).toBe(420);
    expect(minutoDoPonto(90, 960)).toBe(450);
    expect(minutoDoPonto(-20, 960)).toBe(360);
    expect(minutoDoPonto(5000, 960)).toBe(1290);
  });

  it("clique sem arrastar: 1 h a partir do passo", () => {
    expect(intervaloDoArraste(540, 540)).toEqual({
      inicio: "09:00",
      fim: "10:00",
    });
    expect(intervaloDoArraste(1290, 1290)).toEqual({
      inicio: "21:30",
      fim: "22:30",
    });
  });

  it("arrastando: do primeiro ao último passo tocado, nos dois sentidos", () => {
    expect(intervaloDoArraste(540, 630)).toEqual({
      inicio: "09:00",
      fim: "11:00",
    });
    expect(intervaloDoArraste(630, 540)).toEqual({
      inicio: "09:00",
      fim: "11:00",
    });
    expect(intervaloDoArraste(540, 570)).toEqual({
      inicio: "09:00",
      fim: "10:00",
    });
  });
});

describe("T234 — prévia do arraste", () => {
  it("a faixa mostra o mesmo horário que vai ser criado, presa às 22h", () => {
    const f = faixaDoArraste(540, 630);
    expect(f.topo).toBeCloseTo(3 / 16);
    expect(f.altura).toBeCloseTo(2 / 16);
    expect(faixaDoArraste(540, 540).altura).toBeCloseTo(1 / 16);
    expect(faixaDoArraste(1290, 1290).altura).toBeCloseTo(0.5 / 16);
  });
});

describe("T234 — linha de agora e fim de semana", () => {
  it("agora na grade, em fração; fora das 06h–22h, sem linha", () => {
    expect(posicaoDoAgoraNaGrade("08:00")).toBeCloseTo(2 / 16);
    expect(posicaoDoAgoraNaGrade("06:00")).toBe(0);
    expect(posicaoDoAgoraNaGrade("22:00")).toBe(1);
    expect(posicaoDoAgoraNaGrade("05:59")).toBeNull();
    expect(posicaoDoAgoraNaGrade("22:01")).toBeNull();
  });

  const SEMANA = [
    "2026-12-06",
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-12",
  ];

  it("automático: sábado e domingo estreitos quando não têm nada com horário", () => {
    const comHorario = new Set(["2026-12-12"]);
    const r = colunasDaSemana(
      SEMANA,
      "auto",
      (d) => comHorario.has(d),
      new Set(),
    );
    expect(r.filter((c) => c.estreita).map((c) => c.dia)).toEqual([
      "2026-12-06",
    ]);
    expect(r).toHaveLength(7);
  });

  it("automático: o dia aberto com um clique fica largo", () => {
    const r = colunasDaSemana(
      SEMANA,
      "auto",
      () => false,
      new Set(["2026-12-06"]),
    );
    expect(r.filter((c) => c.estreita).map((c) => c.dia)).toEqual([
      "2026-12-12",
    ]);
  });

  it("sempre: todos largos; esconder: sem sábado e domingo", () => {
    expect(
      colunasDaSemana(SEMANA, "sempre", () => false, new Set()).some(
        (c) => c.estreita,
      ),
    ).toBe(false);
    expect(
      colunasDaSemana(SEMANA, "esconder", () => false, new Set()).map(
        (c) => c.dia,
      ),
    ).toEqual(SEMANA.slice(1, 6));
  });
});
