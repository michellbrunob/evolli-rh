import { describe, expect, it } from "vitest";
import {
  conferirEtapa1,
  dataCurta,
  diaDaSemana,
  entregaveisParaEnviar,
  textoDaContagem,
  textoDoAviso,
  textoDoLembrete,
  textoHaDias,
} from "./regrasDas1a1";

/** T222 — regras da tela das Reuniões 1:1 (dados sintéticos). */
describe("regras das 1:1", () => {
  it("plural correto no 'há N dias' e na contagem", () => {
    expect(textoHaDias(null)).toBe("Nunca");
    expect(textoHaDias(0)).toBe("hoje");
    expect(textoHaDias(1)).toBe("há 1 dia");
    expect(textoHaDias(12)).toBe("há 12 dias");
    expect(textoDaContagem(1, 0, 0)).toBe("0 pessoas");
    expect(textoDaContagem(1, 1, 1)).toBe("Mostrando 1–1 de 1 pessoa");
    expect(textoDaContagem(2, 5, 25)).toBe("Mostrando 21–25 de 25 pessoas");
  });

  it("data futura bloqueada; vazia obrigatória; hoje aceita (R-11)", () => {
    const hoje = "2026-12-01";
    const base = { colaboradorId: "p1", horario: "" };
    expect(conferirEtapa1({ ...base, data: "" }, hoje).data).toBe(
      "Informe a data da 1:1.",
    );
    expect(conferirEtapa1({ ...base, data: "2026-12-02" }, hoje).data).toMatch(
      /não pode ser no futuro/,
    );
    expect(conferirEtapa1({ ...base, data: hoje }, hoje)).toEqual({});
    expect(
      conferirEtapa1(
        { colaboradorId: null, data: hoje, horario: "25:00" },
        hoje,
      ),
    ).toEqual({
      colaborador: "Escolha o colaborador.",
      horario: "Informe o horário no formato 00:00.",
    });
  });

  it("entregável sem título é ignorado (R-16)", () => {
    expect(
      entregaveisParaEnviar([
        {
          titulo: "  ",
          responsavel: "gestor",
          prazo: null,
          levarProxima: true,
        },
        {
          titulo: " Ler ",
          responsavel: "colaborador",
          prazo: "2020-01-01",
          levarProxima: false,
        },
      ]),
    ).toEqual([
      {
        titulo: "Ler",
        responsavel: "colaborador",
        prazo: "2020-01-01",
        levarProxima: false,
      },
    ]);
  });

  it("datas", () => {
    expect(diaDaSemana("2026-12-01")).toBe("terça-feira");
    expect(dataCurta("2026-12-01")).toBe("01/12/2026");
    expect(dataCurta(null)).toBe("—");
  });

  it("avisos por e-mail e resultado do lembrete", () => {
    expect(textoDoAviso(null)).toBeNull();
    expect(textoDoAviso("sem_configuracao")).toMatch(/não está configurado/);
    expect(
      textoDoLembrete({
        situacao: "enviado",
        enfileirados: 1,
        semEmail: 2,
        bloqueados: 0,
      }),
    ).toBe("1 gestor vai receber o lembrete; 2 sem e-mail.");
    expect(
      textoDoLembrete({
        situacao: "enviado",
        enfileirados: 3,
        semEmail: 0,
        bloqueados: 1,
      }),
    ).toBe("3 gestores vão receber o lembrete; 1 retido pelo modo de teste.");
    expect(
      textoDoLembrete({
        situacao: "agendado",
        enfileirados: 0,
        semEmail: 0,
        bloqueados: 0,
      }),
    ).toBe("Lembrete agendado.");
  });
});
