import { describe, expect, it } from "vitest";
import type { PessoaDoConvite } from "../../api/portalClient";
import {
  cargoEDepartamento,
  classeDoAvatar,
  comDiaDaSemanaCompleto,
  estadoDaLinha,
  loteDaGaveta,
  loteDosProntos,
  noFiltro,
  pessoasDaGaveta,
  prazoDoConvite,
  resumoDoEnvio,
  tomDoAvatar,
} from "./regrasDoPortalRh";

const p = (
  id: string,
  nome: string,
  situacao: PessoaDoConvite["situacao"],
  extra: Partial<PessoaDoConvite> = {},
): PessoaDoConvite => ({
  colaboradorId: id,
  nome,
  cargo: "Analista",
  departamento: "Operações",
  email: situacao === "sem_email" ? null : `${id}@example.test`,
  situacao,
  convidadoEm: null,
  expiraEm: null,
  ...extra,
});

const PESSOAS = [
  p("c", "Carla", "convidado", { convidadoEm: "2026-12-01T12:00:00.000Z" }),
  p("a", "Ana", "nao_convidado"),
  p("b", "Bruno", "expirado"),
  p("d", "Davi", "sem_email", { cargo: null, departamento: null }),
  p("e", "Eva", "no_portal"),
  p("f", "Fabi", "outra_conta"),
];

describe("gaveta do Portal no RH", () => {
  it("fora: no Portal e outra conta; ordem alfabética", () => {
    expect(pessoasDaGaveta(PESSOAS).map((x) => x.nome)).toEqual([
      "Ana",
      "Bruno",
      "Carla",
      "Davi",
    ]);
  });

  it("filtros: vencido conta como não convidado", () => {
    const conta = (f: Parameters<typeof noFiltro>[1]) =>
      PESSOAS.filter((x) => noFiltro(x, f)).length;
    expect(conta("todos")).toBe(4);
    expect(conta("nao_convidados")).toBe(2);
    expect(conta("convite_enviado")).toBe(1);
    expect(conta("sem_email")).toBe(1);
  });

  it("estado em texto e cargo · departamento", () => {
    expect(estadoDaLinha(PESSOAS[0]!)).toBe("Convite enviado em 01/12");
    expect(estadoDaLinha(PESSOAS[1]!)).toBe("Ainda não convidado");
    expect(estadoDaLinha(PESSOAS[2]!)).toBe("Ainda não convidado");
    expect(estadoDaLinha(PESSOAS[3]!)).toBe("Sem e-mail no cadastro");
    expect(cargoEDepartamento(PESSOAS[1]!)).toBe("Analista · Operações");
    expect(cargoEDepartamento(PESSOAS[3]!)).toBe("Não informado");
  });

  it("lotes: a gaveta reenvia aos convidados; os prontos, não", () => {
    expect(loteDaGaveta(PESSOAS)).toEqual(["a", "b", "c"]);
    expect(loteDosProntos(PESSOAS)).toEqual(["a", "b"]);
  });

  it("prazo do link, com plural", () => {
    const agora = new Date("2026-12-02T12:00:00.000Z");
    expect(prazoDoConvite("2026-12-08T12:00:00.000Z", agora)).toBe(
      "expira em 6 dias",
    );
    expect(prazoDoConvite("2026-12-03T12:00:00.000Z", agora)).toBe(
      "expira em 1 dia",
    );
    expect(prazoDoConvite("2026-12-01T12:00:00.000Z", agora)).toBe("vencido");
  });

  it("resumo do envio: enviados, recentes e fila, com plural", () => {
    expect(
      resumoDoEnvio(1, [
        { resultado: "enviado" },
        { resultado: "recente" },
        { resultado: "nao_enfileirado" },
        { resultado: "nao_enfileirado" },
      ]),
    ).toBe(
      "1 convite enviado. 1 pessoa recebeu o convite há menos de 5 minutos e fica para depois. 2 convites ficaram para depois: a fila de e-mails não aceitou agora (limite do dia ou endereço fora da lista permitida).",
    );
    expect(
      resumoDoEnvio(2, [{ resultado: "enviado" }, { resultado: "enviado" }]),
    ).toBe("2 convites enviados.");
  });

  it("dia da semana completo", () => {
    expect(comDiaDaSemanaCompleto("Quarta, 2 de dezembro")).toBe(
      "Quarta-feira, 2 de dezembro",
    );
    expect(comDiaDaSemanaCompleto("Sábado, 5 de dezembro")).toBe(
      "Sábado, 5 de dezembro",
    );
  });
});

describe("F-14 — tom do avatar por pessoa", () => {
  it("determinístico, de 1 a 6, e varia entre pessoas", () => {
    expect(tomDoAvatar("a")).toBe(tomDoAvatar("a"));
    const tons = new Set(
      ["a", "b", "c", "d", "e", "f", "g", "h"].map(tomDoAvatar),
    );
    for (const t of tons) {
      expect(t).toBeGreaterThanOrEqual(1);
      expect(t).toBeLessThanOrEqual(6);
    }
    expect(tons.size).toBeGreaterThan(1);
    expect(classeDoAvatar("a", "x")).toBe(
      `portal-rh__avatar portal-rh__avatar--tom-${tomDoAvatar("a")} x`,
    );
  });
});
