import {
  LIMITES_DO_MURAL,
  RecusaDoMural,
  avisaPorEmail,
  conferirComentario,
  conferirEdicao,
  conferirLink,
  conferirPublicacao,
  conferirVoto,
  enqueteAberta,
  foraDaCota,
  eventoAconteceu,
  instanteEmSaoPaulo,
  podeEditarComentario,
  podeExcluirComentario,
  trechoParaEmail,
  type CodigoDoMural,
  type PedidoDePublicacao,
} from "./regras-mural";

const AGORA = new Date("2026-12-02T15:00:00.000Z");

function recusa(fn: () => unknown): CodigoDoMural | null {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof RecusaDoMural) return e.codigo;
    throw e;
  }
}

const enquete = (opcoes: unknown[], extra: PedidoDePublicacao = {}) =>
  conferirPublicacao(
    { tipo: "enquete", pergunta: "Qual o melhor dia?", opcoes, ...extra },
    AGORA,
  );

describe("T225 — regras do mural", () => {
  describe("comunicado (R-03)", () => {
    it("texto ou anexo; só título não basta", () => {
      expect(
        recusa(() =>
          conferirPublicacao({ tipo: "comunicado", titulo: "Aviso" }, AGORA),
        ),
      ).toBe("mural_sem_conteudo");
      expect(
        conferirPublicacao({ tipo: "comunicado", texto: "Olá" }, AGORA).texto,
      ).toBe("Olá");
      expect(
        conferirPublicacao({ tipo: "comunicado", anexoId: "a1" }, AGORA)
          .anexoId,
      ).toBe("a1");
    });

    it("título até 120 e texto até 5.000", () => {
      const ok = conferirPublicacao(
        {
          tipo: "comunicado",
          titulo: "t".repeat(120),
          texto: "x".repeat(5000),
        },
        AGORA,
      );
      expect(ok.titulo).toHaveLength(120);
      expect(
        recusa(() =>
          conferirPublicacao(
            { tipo: "comunicado", titulo: "t".repeat(121), texto: "x" },
            AGORA,
          ),
        ),
      ).toBe("mural_titulo_longo");
      expect(
        recusa(() =>
          conferirPublicacao(
            { tipo: "comunicado", texto: "x".repeat(5001) },
            AGORA,
          ),
        ),
      ).toBe("mural_texto_longo");
    });

    it("tipo desconhecido é recusado", () => {
      expect(
        recusa(() => conferirPublicacao({ tipo: "aviso", texto: "x" }, AGORA)),
      ).toBe("mural_tipo_invalido");
    });
  });

  describe("aviso por e-mail pela chave (D5, M-09)", () => {
    it("com a chave ligada, os três tipos avisam; desligada, nenhum", () => {
      for (const p of [
        { tipo: "comunicado", texto: "x" },
        { tipo: "evento", nome: "Treino", data: "2026-12-10", inicio: "09:00" },
        { tipo: "enquete", pergunta: "?", opcoes: ["A", "B"] },
      ] as PedidoDePublicacao[]) {
        expect(
          avisaPorEmail(conferirPublicacao({ ...p, avisar: true }, AGORA)),
        ).toBe(true);
        expect(
          avisaPorEmail(conferirPublicacao({ ...p, avisar: false }, AGORA)),
        ).toBe(false);
        expect(avisaPorEmail(conferirPublicacao(p, AGORA))).toBe(false);
      }
    });

    it("só `true` liga a chave", () => {
      for (const v of ["true", 1, "sim", null]) {
        expect(
          conferirPublicacao(
            { tipo: "comunicado", texto: "x", avisar: v },
            AGORA,
          ).avisar,
        ).toBe(false);
      }
    });

    it("cota: quantos ficam de fora quando as vagas não bastam", () => {
      expect(foraDaCota(10, 100)).toBe(0);
      expect(foraDaCota(120, 100)).toBe(20);
      expect(foraDaCota(5, 0)).toBe(5);
    });
  });

  describe("confirmação de leitura (M-08)", () => {
    it("só no comunicado; prazo opcional e válido", () => {
      const c = conferirPublicacao(
        {
          tipo: "comunicado",
          texto: "x",
          pedirLeitura: true,
          prazoLeitura: "2026-12-20",
        },
        AGORA,
      );
      expect(c.pedirLeitura).toBe(true);
      expect(c.leituraPrazo?.toISOString().slice(0, 10)).toBe("2026-12-20");
      expect(
        conferirPublicacao(
          {
            tipo: "evento",
            nome: "T",
            data: "2026-12-10",
            inicio: "09:00",
            pedirLeitura: true,
          },
          AGORA,
        ).pedirLeitura,
      ).toBe(false);
      expect(
        recusa(() =>
          conferirPublicacao(
            {
              tipo: "comunicado",
              texto: "x",
              pedirLeitura: true,
              prazoLeitura: "2026-02-31",
            },
            AGORA,
          ),
        ),
      ).toBe("mural_leitura_prazo_invalido");
      // Sem pedir leitura, o prazo é ignorado.
      expect(
        conferirPublicacao(
          { tipo: "comunicado", texto: "x", prazoLeitura: "2026-12-20" },
          AGORA,
        ).leituraPrazo,
      ).toBeNull();
    });
  });

  describe("evento (R-06)", () => {
    const base = {
      tipo: "evento",
      nome: "Treinamento",
      data: "2026-12-10",
      inicio: "09:00",
    } as const;

    it("nome, data e início obrigatórios; horário de São Paulo", () => {
      const e = conferirPublicacao({ ...base, termino: "11:30" }, AGORA);
      expect(e.eventoInicio?.toISOString()).toBe("2026-12-10T12:00:00.000Z");
      expect(e.eventoFim?.toISOString()).toBe("2026-12-10T14:30:00.000Z");
      expect(e.titulo).toBe("Treinamento");
      expect(
        recusa(() => conferirPublicacao({ ...base, nome: " " }, AGORA)),
      ).toBe("mural_evento_sem_nome");
      expect(
        recusa(() =>
          conferirPublicacao({ ...base, nome: "n".repeat(81) }, AGORA),
        ),
      ).toBe("mural_evento_nome_longo");
      expect(
        recusa(() =>
          conferirPublicacao({ ...base, data: "2026-02-31" }, AGORA),
        ),
      ).toBe("mural_evento_sem_data");
      expect(
        recusa(() => conferirPublicacao({ ...base, inicio: "24:00" }, AGORA)),
      ).toBe("mural_evento_sem_data");
    });

    it("término igual ou antes do início vira sem término", () => {
      expect(
        conferirPublicacao({ ...base, termino: "09:00" }, AGORA).eventoFim,
      ).toBeNull();
      expect(
        conferirPublicacao({ ...base, termino: "08:00" }, AGORA).eventoFim,
      ).toBeNull();
    });

    it("formato local ou online; local até 120; sem anexo", () => {
      expect(
        conferirPublicacao({ ...base, formato: "online" }, AGORA).eventoFormato,
      ).toBe("online");
      expect(
        recusa(() =>
          conferirPublicacao({ ...base, formato: "híbrido" }, AGORA),
        ),
      ).toBe("mural_evento_formato_invalido");
      expect(
        recusa(() =>
          conferirPublicacao({ ...base, local: "l".repeat(121) }, AGORA),
        ),
      ).toBe("mural_evento_local_longo");
      expect(
        recusa(() => conferirPublicacao({ ...base, anexoId: "a" }, AGORA)),
      ).toBe("mural_anexo_so_comunicado");
    });

    it("aconteceu depois do término, ou do início + 2 h", () => {
      const inicio = new Date("2026-12-02T12:00:00.000Z");
      expect(
        eventoAconteceu(inicio, null, new Date("2026-12-02T14:00:00Z")),
      ).toBe(false);
      expect(
        eventoAconteceu(inicio, null, new Date("2026-12-02T14:00:01Z")),
      ).toBe(true);
      const fim = new Date("2026-12-02T13:00:00.000Z");
      expect(
        eventoAconteceu(inicio, fim, new Date("2026-12-02T13:00:01Z")),
      ).toBe(true);
    });
  });

  describe("enquete (R-07): 2 a 7 opções", () => {
    it("2 e 7 opções passam", () => {
      expect(enquete(["A", "B"]).opcoes).toEqual(["A", "B"]);
      expect(enquete(["1", "2", "3", "4", "5", "6", "7"]).opcoes).toHaveLength(
        LIMITES_DO_MURAL.opcoesMaximo,
      );
    });

    it("menos de 2 preenchidas ou mais de 7 são recusadas", () => {
      expect(recusa(() => enquete(["A"]))).toBe("mural_enquete_poucas_opcoes");
      expect(recusa(() => enquete(["A", "  "]))).toBe(
        "mural_enquete_poucas_opcoes",
      );
      expect(
        recusa(() => enquete(["1", "2", "3", "4", "5", "6", "7", "8"])),
      ).toBe("mural_enquete_opcoes_demais");
    });

    it("opção até 80; pergunta obrigatória até 200", () => {
      expect(recusa(() => enquete(["A", "b".repeat(81)]))).toBe(
        "mural_enquete_opcao_longa",
      );
      expect(recusa(() => enquete(["A", "B"], { pergunta: "" }))).toBe(
        "mural_enquete_sem_pergunta",
      );
      expect(
        recusa(() => enquete(["A", "B"], { pergunta: "p".repeat(201) })),
      ).toBe("mural_enquete_pergunta_longa");
    });

    it("padrões: anônima, uma resposta, encerra em 3 dias", () => {
      const e = enquete(["A", "B"]);
      expect(e.enqueteAnonima).toBe(true);
      expect(e.enqueteMultipla).toBe(false);
      expect(e.enqueteEncerraEm?.toISOString()).toBe(
        "2026-12-05T15:00:00.000Z",
      );
      expect(
        enquete(["A", "B"], { encerraEm: "sem" }).enqueteEncerraEm,
      ).toBeNull();
      expect(recusa(() => enquete(["A", "B"], { encerraEm: "30" }))).toBe(
        "mural_enquete_prazo_invalido",
      );
    });

    it("voto: opção da enquete, uma só (ou várias), aberta", () => {
      const e = {
        enqueteMultipla: false,
        enqueteEncerraEm: null,
        enqueteEncerradaEm: null,
        opcaoIds: ["o1", "o2"],
      };
      expect(conferirVoto(e, ["o1"], AGORA)).toEqual(["o1"]);
      expect(conferirVoto(e, [], AGORA)).toEqual([]);
      expect(recusa(() => conferirVoto(e, ["o1", "o2"], AGORA))).toBe(
        "mural_enquete_voto_invalido",
      );
      expect(
        conferirVoto({ ...e, enqueteMultipla: true }, ["o1", "o2"], AGORA),
      ).toEqual(["o1", "o2"]);
      expect(recusa(() => conferirVoto(e, ["outra"], AGORA))).toBe(
        "mural_enquete_voto_invalido",
      );
      expect(recusa(() => conferirVoto(e, ["o1", "o1"], AGORA))).toBe(
        "mural_enquete_voto_invalido",
      );
      expect(
        recusa(() =>
          conferirVoto({ ...e, enqueteEncerradaEm: AGORA }, ["o1"], AGORA),
        ),
      ).toBe("mural_enquete_encerrada");
      expect(
        recusa(() =>
          conferirVoto({ ...e, enqueteEncerraEm: AGORA }, ["o1"], AGORA),
        ),
      ).toBe("mural_enquete_encerrada");
    });

    it("aberta até o prazo, fechada à mão", () => {
      const depois = new Date(AGORA.getTime() + 1000);
      expect(
        enqueteAberta(
          { enqueteEncerraEm: depois, enqueteEncerradaEm: null },
          AGORA,
        ),
      ).toBe(true);
      expect(
        enqueteAberta(
          { enqueteEncerraEm: null, enqueteEncerradaEm: AGORA },
          AGORA,
        ),
      ).toBe(false);
    });
  });

  describe("comentários (D4, R-15)", () => {
    it("1 a 1.000 caracteres", () => {
      expect(conferirComentario("x".repeat(1000))).toHaveLength(1000);
      expect(recusa(() => conferirComentario("x".repeat(1001)))).toBe(
        "mural_comentario_longo",
      );
      expect(recusa(() => conferirComentario("   "))).toBe(
        "mural_comentario_vazio",
      );
    });

    it("editar só o autor; excluir o autor ou o RH", () => {
      const c = { autorId: "u1" };
      expect(podeEditarComentario(c, "u1")).toBe(true);
      expect(podeEditarComentario(c, "u2")).toBe(false);
      expect(podeExcluirComentario(c, "u1", false)).toBe(true);
      expect(podeExcluirComentario(c, "u2", false)).toBe(false);
      expect(podeExcluirComentario(c, "u2", true)).toBe(true);
    });
  });

  describe("edição do texto (R-12)", () => {
    it("comunicado precisa de texto ou anexo", () => {
      expect(
        recusa(() =>
          conferirEdicao({ tipo: "comunicado", anexoId: null }, { texto: "" }),
        ),
      ).toBe("mural_sem_conteudo");
      expect(
        conferirEdicao({ tipo: "comunicado", anexoId: "a" }, { texto: "" }),
      ).toEqual({ titulo: null, texto: null });
      expect(
        conferirEdicao({ tipo: "enquete", anexoId: null }, { texto: "" }),
      ).toEqual({ titulo: null, texto: null });
    });
  });

  describe("link da imagem fixada (R-17)", () => {
    it("http(s), sem esquema vira https", () => {
      expect(conferirLink("empresa.com.br/vagas")).toBe(
        "https://empresa.com.br/vagas",
      );
      expect(conferirLink("")).toBeNull();
      for (const ruim of [
        "javascript:alert(1)",
        "ftp://x.com",
        "nada",
        "https://u:s@x.com",
      ]) {
        expect(recusa(() => conferirLink(ruim))).toBe("mural_link_invalido");
      }
    });
  });

  it("instante: dia inexistente e hora inválida dão nulo", () => {
    expect(instanteEmSaoPaulo("2026-13-01", "10:00")).toBeNull();
    expect(instanteEmSaoPaulo("2026-12-01", "9:00")).toBeNull();
  });

  it("trecho do e-mail sem marcação e com limite", () => {
    expect(trechoParaEmail("**Atenção** time")).toBe("Atenção time");
    expect([...trechoParaEmail("a".repeat(700))]).toHaveLength(598);
  });
});
