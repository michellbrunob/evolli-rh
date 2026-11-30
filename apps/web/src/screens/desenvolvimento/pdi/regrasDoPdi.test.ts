/**
 * T218 — regras puras da tela do PDI: pesos (a mesma regra do servidor),
 * período, prazos, textos e a conversão do plano para o corpo da API.
 */
import { describe, expect, it } from "vitest";
import {
  CATEGORIAS_PADRAO,
  dividirIgualmente,
  dividirPesos,
  duracaoDoIntervalo,
  fimPelaDuracao,
  prazoRelativo,
  primeiraConversaPadrao,
  agendaPelaCadencia,
  tituloDoProximoPdi,
  iniciais,
  pendenciasDaEtapaUm,
  planoParaEntrada,
  rebalancearPesos,
  somarDias,
  textoDoPrazo,
  textoDoTamanho,
  textoEmDias,
  textoDaOrigem,
} from "./regrasDoPdi";
import type { CategoriaDoPdi } from "../../../api/pdiClient";

describe("pesos dos entregáveis", () => {
  it("divide 100 igualmente, o resto nas primeiras", () => {
    expect(dividirPesos(1)).toEqual([100]);
    expect(dividirPesos(2)).toEqual([50, 50]);
    expect(dividirPesos(3)).toEqual([34, 33, 33]);
    expect(dividirPesos(6)).toEqual([17, 17, 17, 17, 16, 16]);
    expect(dividirPesos(0)).toEqual([]);
  });

  it("editar à mão: o editado fica, os demais dividem o resto", () => {
    const r = rebalancearPesos(dividirIgualmente(3), 0, 50);
    expect(r).toEqual([
      { peso: 50, pesoManual: true },
      { peso: 25, pesoManual: false },
      { peso: 25, pesoManual: false },
    ]);
    expect(r.reduce((t, p) => t + p.peso, 0)).toBe(100);
  });

  it("o editado é limitado para deixar 1 a cada um dos demais", () => {
    const r = rebalancearPesos(dividirIgualmente(3), 1, 150);
    expect(r.map((p) => p.peso)).toEqual([1, 98, 1]);
    const baixo = rebalancearPesos(dividirIgualmente(2), 0, 0);
    expect(baixo.map((p) => p.peso)).toEqual([1, 99]);
  });

  it("um entregável só fica sempre com 100, sem a marca", () => {
    expect(rebalancearPesos(dividirIgualmente(1), 0, 30)).toEqual([
      { peso: 100, pesoManual: false },
    ]);
  });

  it("índice fora da lista não muda nada", () => {
    const atuais = dividirIgualmente(2);
    expect(rebalancearPesos(atuais, 5, 10)).toEqual(atuais);
  });
});

describe("período", () => {
  it("fim pela duração: o mesmo dia N meses depois (fim de mês ajustado)", () => {
    expect(fimPelaDuracao("2026-11-30", 3)).toBe("2027-02-28");
    expect(fimPelaDuracao("2026-11-10", 3)).toBe("2027-02-10");
    expect(fimPelaDuracao("2026-01-31", 1)).toBe("2026-02-28");
    expect(fimPelaDuracao("2027-12-31", 2)).toBe("2028-02-29");
    expect(fimPelaDuracao("2026-01-01", 12)).toBe("2027-01-01");
  });

  it("duração do intervalo em meses (arredonda para cima)", () => {
    expect(duracaoDoIntervalo("2026-11-10", "2027-02-10")).toBe(3);
    expect(duracaoDoIntervalo("2026-11-10", "2027-02-11")).toBe(4);
    expect(duracaoDoIntervalo("2026-11-30", "2027-02-28")).toBe(3);
    expect(duracaoDoIntervalo("2026-01-01", "2026-01-10")).toBe(1);
    expect(duracaoDoIntervalo("2026-01-01", "2027-01-01")).toBe(12);
    for (const m of [3, 6, 9, 12])
      expect(
        duracaoDoIntervalo("2026-11-30", fimPelaDuracao("2026-11-30", m)),
      ).toBe(m);
  });

  it("1ª conversa padrão: a 1ª da agenda ancorada no fim (P2-02)", () => {
    // 30/11/2026 → 28/02/2027 (domingo).
    const fim = "2027-02-28";
    expect(primeiraConversaPadrao("2026-11-30", fim, "mensal")).toBe(
      "2026-12-28",
    );
    expect(primeiraConversaPadrao("2026-11-30", fim, "quinzenal")).toBe(
      "2026-12-15",
    );
    expect(primeiraConversaPadrao("2026-11-30", fim, "bimestral")).toBe(
      "2027-02-26",
    );
  });

  it("agenda ancorada no fim: quantidade e recuo do fim de semana", () => {
    const tres = { inicio: "2026-11-30", fim: "2027-02-28" };
    expect(agendaPelaCadencia({ ...tres, cadencia: "quinzenal" })).toEqual([
      "2026-12-15",
      "2026-12-30",
      "2027-01-14",
      "2027-01-29",
      "2027-02-12",
      "2027-02-26",
    ]);
    expect(agendaPelaCadencia({ ...tres, cadencia: "mensal" })).toHaveLength(3);
    expect(agendaPelaCadencia({ ...tres, cadencia: "bimestral" })).toEqual([
      "2027-02-26",
    ]);
    expect(
      agendaPelaCadencia({
        inicio: "2026-11-30",
        fim: "2027-05-30",
        cadencia: "quinzenal",
      }),
    ).toHaveLength(12);
    // O recuo que passa do início avança para o próximo útil.
    expect(
      agendaPelaCadencia({
        inicio: "2026-12-13",
        fim: "2026-12-28",
        cadencia: "quinzenal",
      }),
    ).toEqual(["2026-12-14", "2026-12-28"]);
    expect(
      agendaPelaCadencia({
        inicio: "2027-01-10",
        fim: "2027-01-05",
        cadencia: "mensal",
      }),
    ).toEqual([]);
  });

  it("prazo relativo: o dia antes de início + N meses (igual ao servidor)", () => {
    expect(prazoRelativo("2026-12-01", 1)).toBe("2026-12-31");
    expect(prazoRelativo("2026-12-01", 3)).toBe("2027-02-28");
    expect(prazoRelativo("2027-01-31", 1)).toBe("2027-02-27");
  });

  it("somar dias atravessa o mês e o ano", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("textos", () => {
  it("prazo do ponto", () => {
    expect(textoDoPrazo({ estado: "vencido", dias: 3 })).toBe(
      "venceu há 3 dias",
    );
    expect(textoDoPrazo({ estado: "vencido", dias: 1 })).toBe(
      "venceu há 1 dia",
    );
    expect(textoDoPrazo({ estado: "no_prazo", dias: 0 })).toBe("vence hoje");
    expect(textoDoPrazo({ estado: "no_prazo", dias: 12 })).toBe(
      "vence em 12 dias",
    );
    expect(textoDoPrazo({ estado: "concluido", dias: null })).toBeNull();
    expect(textoDoPrazo({ estado: "sem_prazo", dias: null })).toBeNull();
  });

  it("em N dias / há N dias / hoje", () => {
    expect(textoEmDias("2026-11-29", "2026-12-29")).toBe("em 30 dias");
    expect(textoEmDias("2026-11-29", "2026-11-30")).toBe("amanhã");
    expect(textoEmDias("2026-11-29", "2026-11-29")).toBe("hoje");
    expect(textoEmDias("2026-11-29", "2026-11-27")).toBe("há 2 dias");
  });

  it("iniciais do nome e tamanho do arquivo", () => {
    expect(iniciais("Pessoa teste Desenvolvimento")).toBe("PD");
    // P3-12: palavras sem letra não viram inicial.
    expect(iniciais("Teste T209 Alfa Aprendiz 02")).toBe("TA");
    expect(iniciais("Ana 2")).toBe("A");
    expect(iniciais("Ana")).toBe("A");
    expect(iniciais("  ")).toBe("?");
    expect(textoDoTamanho(512)).toBe("512 B");
    expect(textoDoTamanho(2048)).toBe("2 KB");
    expect(textoDoTamanho(3.5 * 1024 * 1024)).toBe("3,5 MB");
    expect(textoDoTamanho(null)).toBe("");
  });
});

describe("etapa 1 do assistente", () => {
  const base = {
    colaboradorId: "c",
    foco: "crescer_no_cargo" as const,
    cargoAlvoId: "",
    titulo: "Plano",
  };

  it("completa: sem pendência", () => {
    expect(pendenciasDaEtapaUm(base)).toEqual({});
  });

  it("pede colaborador, foco e título", () => {
    expect(
      pendenciasDaEtapaUm({
        colaboradorId: "",
        foco: null,
        cargoAlvoId: "",
        titulo: " ",
      }),
    ).toEqual({
      colaboradorId: "Escolha o colaborador.",
      foco: "Escolha o foco do PDI.",
      titulo: "Dê um título ao PDI.",
    });
  });

  it("focos com cargo-alvo pedem o cargo", () => {
    for (const foco of [
      "preparar_outro_cargo",
      "novo_no_cargo",
      "sucessao",
    ] as const) {
      expect(pendenciasDaEtapaUm({ ...base, foco }).cargoAlvoId).toBe(
        "Informe o cargo.",
      );
    }
    expect(
      pendenciasDaEtapaUm({ ...base, foco: "sucessao", cargoAlvoId: "x" }),
    ).toEqual({});
  });
});

describe("plano para o corpo da API", () => {
  const categorias: CategoriaDoPdi[] = [
    {
      id: "cat-1",
      chave: "habilidades_tecnicas",
      nome: "Habilidades técnicas",
      ordem: 0,
      progresso: 0,
      pontos: [
        {
          id: "p1",
          numero: 1,
          titulo: "Ferramentas",
          descricao: null,
          prazo: "2027-01-28",
          prazoRelativoMes: 2,
          situacaoPrazo: { estado: "no_prazo", dias: 60 },
          progresso: 0,
          resultado: null,
          resultadoSugerido: "nao_atingido",
          entregaveisConcluidos: 0,
          entregaveisTotal: 1,
          entregaveis: [
            {
              id: "e1",
              titulo: "Treinar",
              peso: 100,
              pesoManual: false,
              estado: "pendente",
              entregueEm: null,
              concluidoEm: null,
              concluidoPor: null,
              comentarios: 0,
            },
          ],
          anexos: [],
        },
      ],
    },
    {
      id: "cat-2",
      chave: null,
      nome: "Idiomas",
      ordem: 7,
      progresso: 0,
      pontos: [],
    },
  ];

  it("padrão pela chave, própria pelo id e nome, com ids preservados", () => {
    expect(planoParaEntrada(categorias)).toEqual({
      categorias: [
        {
          chave: "habilidades_tecnicas",
          pontos: [
            {
              id: "p1",
              titulo: "Ferramentas",
              descricao: null,
              prazo: "2027-01-28",
              prazoRelativoMes: 2,
              entregaveis: [
                { id: "e1", titulo: "Treinar", peso: 100, pesoManual: false },
              ],
            },
          ],
        },
        { id: "cat-2", nome: "Idiomas", pontos: [] },
      ],
    });
  });

  it("as 7 categorias padrão, na ordem do contrato", () => {
    expect(CATEGORIAS_PADRAO.map((c) => c.chave)).toEqual([
      "habilidades_tecnicas",
      "habilidades_interpessoais",
      "responsabilidades",
      "comportamentais",
      "organizacionais",
      "resultados",
      "lideranca",
    ]);
  });
});

describe("título do próximo PDI (igual ao servidor)", () => {
  it("acrescenta a 2ª etapa e incrementa a que já existe", () => {
    expect(tituloDoProximoPdi("Inglês")).toBe("Inglês · 2ª etapa");
    expect(tituloDoProximoPdi("Inglês · 2ª etapa")).toBe("Inglês · 3ª etapa");
    expect(tituloDoProximoPdi("Inglês · 9ª etapa")).toBe("Inglês · 10ª etapa");
  });

  it("cabe no limite do título e trata vazio", () => {
    const r = tituloDoProximoPdi("x".repeat(120));
    expect(r.length).toBeLessThanOrEqual(120);
    expect(r.endsWith(" · 2ª etapa")).toBe(true);
    expect(tituloDoProximoPdi(null)).toBe("PDI · 2ª etapa");
  });
});

describe("origem do PDI (P3-11)", () => {
  it("cópia, modelo ou do zero", () => {
    expect(
      textoDaOrigem({
        modeloOrigem: { nome: "Integração" },
        copiaDe: { titulo: "Plano da Ana" },
      }),
    ).toBe("cópia de “Plano da Ana”");
    expect(textoDaOrigem({ modeloOrigem: { nome: "Integração" } })).toBe(
      "modelo Integração",
    );
    expect(textoDaOrigem({ modeloOrigem: null, copiaDe: null })).toBe(
      "do zero",
    );
    expect(
      textoDaOrigem({ modeloOrigem: null, copiaDe: { titulo: null } }),
    ).toBe("cópia de “PDI sem título”");
  });
});
