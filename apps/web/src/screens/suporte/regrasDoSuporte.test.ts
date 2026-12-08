/** T238 — regras de exibição do Suporte (R-176, R-178, R-183). */
import { describe, expect, it } from "vitest";
import type {
  MensagemDoChamado,
  ResumoDoChamado,
} from "../../api/suporteClient";
import {
  casaComBusca,
  contagens,
  naAba,
  recorteDaConversa,
  rotuloDaSituacao,
  separadorDeData,
  tamanhoLegivel,
} from "./regrasDoSuporte";
import {
  fragmentoDoNovoChamado,
  rotaDeSuporteDoFragmento,
} from "./rotasDeSuporte";

const chamado = (p: Partial<ResumoDoChamado> = {}): ResumoDoChamado => ({
  numero: 12,
  assunto: "Dúvida em Colaboradores",
  tipo: "duvida",
  area: "colaboradores",
  relato: "Não acho a função de importação",
  situacao: "recebido",
  criadoEm: "2026-12-08T12:00:00.000Z",
  ultimaMensagemEm: "2026-12-08T12:00:00.000Z",
  ultimaMensagemAutor: "usuario",
  resolvidoEm: null,
  encerradoEm: null,
  avaliacaoPedida: false,
  avaliacaoNota: null,
  respostaNova: false,
  ...p,
});

describe("abas e busca (R-176)", () => {
  it("em andamento x resolvidos (resolvido e encerrado)", () => {
    const lista = [
      chamado({ situacao: "recebido" }),
      chamado({ situacao: "aguardando_usuario" }),
      chamado({ situacao: "resolvido" }),
      chamado({ situacao: "encerrado" }),
    ];
    expect(contagens(lista)).toEqual({ andamento: 2, resolvidos: 2, todos: 4 });
    expect(naAba(lista[2]!, "andamento")).toBe(false);
    expect(naAba(lista[3]!, "resolvidos")).toBe(true);
    expect(naAba(lista[1]!, "resolvidos")).toBe(false);
  });

  it("número com ou sem #, assunto e relato sem acento nem maiúscula", () => {
    const c = chamado();
    expect(casaComBusca(c, "#12")).toBe(true);
    expect(casaComBusca(c, "1")).toBe(true);
    expect(casaComBusca(c, "3")).toBe(false);
    expect(casaComBusca(c, "DUVIDA")).toBe(true);
    expect(casaComBusca(c, "importacao")).toBe(true);
    expect(casaComBusca(c, "férias")).toBe(false);
    expect(casaComBusca(c, "  ")).toBe(true);
  });

  it("a equipe busca também por solicitante e empresa (R-191)", () => {
    const c = chamado({
      solicitante: "Ana Sintética",
      empresa: "Empresa Teste",
    });
    expect(casaComBusca(c, "sintetica")).toBe(true);
    expect(casaComBusca(c, "empresa teste")).toBe(true);
  });
});

describe("situação (R-178, R-191)", () => {
  it("a equipe lê sem o 'sua'", () => {
    expect(rotuloDaSituacao("aguardando_usuario", false)).toBe(
      "Aguardando sua resposta",
    );
    expect(rotuloDaSituacao("aguardando_usuario", true)).toBe(
      "Aguardando resposta",
    );
  });
});

describe("conversa (R-183)", () => {
  const agora = new Date("2026-12-08T15:00:00.000Z");
  it("Hoje, Ontem, dia por extenso e o ano quando não é o atual", () => {
    expect(separadorDeData("2026-12-08T13:00:00.000Z", agora)).toBe("Hoje");
    expect(separadorDeData("2026-12-07T13:00:00.000Z", agora)).toBe("Ontem");
    expect(separadorDeData("2026-12-01T13:00:00.000Z", agora)).toBe(
      "1 de dezembro",
    );
    expect(separadorDeData("2025-03-09T13:00:00.000Z", agora)).toBe(
      "9 de março de 2025",
    );
    // 01:00 UTC do dia 8 ainda é dia 7 no fuso de negócio.
    expect(separadorDeData("2026-12-08T01:00:00.000Z", agora)).toBe("Ontem");
  });

  const msgs = (n: number): MensagemDoChamado[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `m${i}`,
      autor: "usuario" as const,
      autorNome: "Você",
      texto: `msg ${i}`,
      criadaEm: "2026-12-08T12:00:00.000Z",
      anexos: [],
    }));

  it("até 6 mensagens, todas; mais, a primeira e as 4 últimas", () => {
    expect(recorteDaConversa(msgs(6), false)).toMatchObject({ ocultas: 0 });
    const r = recorteDaConversa(msgs(9), false);
    expect(r.inicio.map((m) => m.id)).toEqual(["m0"]);
    expect(r.ocultas).toBe(4);
    expect(r.fim.map((m) => m.id)).toEqual(["m5", "m6", "m7", "m8"]);
    expect(recorteDaConversa(msgs(9), true).inicio).toHaveLength(9);
  });

  it("tamanho legível", () => {
    expect(tamanhoLegivel(500)).toBe("1 KB");
    expect(tamanhoLegivel(820 * 1024)).toBe("820 KB");
    expect(tamanhoLegivel(1.4 * 1024 * 1024)).toBe("1,4 MB");
  });
});

describe("rotas (R-180, R-183)", () => {
  it("lista, novo com preenchimento e chamado", () => {
    expect(rotaDeSuporteDoFragmento("#/suporte")).toEqual({ tela: "lista" });
    expect(rotaDeSuporteDoFragmento("#/suporte/")).toEqual({ tela: "lista" });
    expect(rotaDeSuporteDoFragmento("#/suporte/42")).toEqual({
      tela: "chamado",
      numero: 42,
    });
    expect(
      rotaDeSuporteDoFragmento(
        "#/suporte/novo?tipo=problema&area=xyz&mensagem=Erro%20ao%20salvar",
      ),
    ).toEqual({
      tela: "novo",
      preenchimento: { tipo: "problema", mensagem: "Erro ao salvar" },
    });
  });

  it("não é do módulo: avaliação pública, zero e lixo", () => {
    expect(rotaDeSuporteDoFragmento("#/suporte/avaliar/abc")).toBeNull();
    expect(rotaDeSuporteDoFragmento("#/suporte/0")).toBeNull();
    expect(rotaDeSuporteDoFragmento("#/suportes")).toBeNull();
  });

  it("o endereço do novo já preenchido volta igual", () => {
    const f = fragmentoDoNovoChamado({ tipo: "duvida", area: "dashboard" });
    expect(rotaDeSuporteDoFragmento(f)).toEqual({
      tela: "novo",
      preenchimento: { tipo: "duvida", area: "dashboard" },
    });
  });
});
