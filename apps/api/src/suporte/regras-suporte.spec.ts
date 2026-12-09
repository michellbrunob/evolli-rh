import {
  CamposDoSuporteRecusados,
  RecusaDoSuporte,
  aguardandoDesdeAntesDe,
  assuntoDoChamado,
  concluido,
  conferirAbertura,
  conferirAvaliacao,
  conferirContato,
  conferirMomentoDaAvaliacao,
  conferirResposta,
  conferirTrocaDeSituacao,
  efeitosDaSituacao,
  encerramentoVencido,
  linkDoWhatsapp,
  situacaoDepoisDaMensagem,
  telefoneNormalizado,
  temNovidade,
} from "./regras-suporte";

const AGORA = new Date("2026-12-08T12:00:00.000Z");
const HORA = 60 * 60 * 1000;

function campos(f: () => unknown): Record<string, string> {
  try {
    f();
  } catch (e) {
    if (e instanceof CamposDoSuporteRecusados) return { ...e.campos };
    throw e;
  }
  throw new Error("não recusou");
}

function motivo(f: () => unknown): string {
  try {
    f();
  } catch (e) {
    if (e instanceof RecusaDoSuporte) return e.motivo;
    throw e;
  }
  throw new Error("não recusou");
}

describe("T238 — regras do Suporte", () => {
  describe("abertura (R-180)", () => {
    const valido = {
      tipo: "duvida",
      area: "colaboradores",
      relato: "  Não sei onde troco o cargo.  ",
    };

    it("aceita o mínimo e corta espaços do relato", () => {
      const p = conferirAbertura(valido);
      expect(p).toEqual({
        tipo: "duvida",
        area: "colaboradores",
        relato: "Não sei onde troco o cargo.",
        telefone: null,
        anexoIds: [],
      });
    });

    it("exige tipo, área e relato de 10 a 2.000 caracteres", () => {
      expect(campos(() => conferirAbertura({}))).toEqual({
        tipo: "tipo_obrigatorio",
        area: "area_obrigatoria",
        relato: "relato_curto",
      });
      expect(
        campos(() => conferirAbertura({ ...valido, relato: "123456789" })),
      ).toEqual({ relato: "relato_curto" });
      expect(conferirAbertura({ ...valido, relato: "1234567890" }).relato).toBe(
        "1234567890",
      );
      expect(
        campos(() => conferirAbertura({ ...valido, relato: "x".repeat(2001) })),
      ).toEqual({ relato: "relato_longo" });
      expect(
        conferirAbertura({ ...valido, relato: "x".repeat(2000) }).relato,
      ).toHaveLength(2000);
    });

    it("recusa tipo e área fora da lista", () => {
      expect(
        campos(() =>
          conferirAbertura({ ...valido, tipo: "bug", area: "folha" }),
        ),
      ).toEqual({ tipo: "tipo_obrigatorio", area: "area_obrigatoria" });
      expect(
        campos(() => conferirAbertura({ ...valido, area: "toString" })),
      ).toEqual({ area: "area_obrigatoria" });
    });

    it("telefone opcional com 10 ou 11 dígitos (aceita +55)", () => {
      expect(
        conferirAbertura({ ...valido, telefone: "(11) 98765-4321" }).telefone,
      ).toBe("11987654321");
      expect(telefoneNormalizado("+55 11 3456-7890")).toBe("1134567890");
      expect(telefoneNormalizado("")).toBeNull();
      expect(
        campos(() => conferirAbertura({ ...valido, telefone: "1234" })),
      ).toEqual({ telefone: "telefone_invalido" });
    });

    it("até 5 anexos, sem repetição", () => {
      expect(
        conferirAbertura({ ...valido, anexoIds: ["a", "a", "b"] }).anexoIds,
      ).toEqual(["a", "b"]);
      expect(
        campos(() =>
          conferirAbertura({
            ...valido,
            anexoIds: ["1", "2", "3", "4", "5", "6"],
          }),
        ),
      ).toEqual({ anexos: "anexos_demais" });
      expect(
        campos(() => conferirAbertura({ ...valido, anexoIds: "a" })),
      ).toEqual({ anexos: "anexos_invalidos" });
    });
  });

  describe("resposta (R-185)", () => {
    it("pede texto ou anexo", () => {
      expect(campos(() => conferirResposta({ texto: "   " }))).toEqual({
        texto: "texto_obrigatorio",
      });
      expect(conferirResposta({ anexoIds: ["a"] })).toEqual({
        texto: "",
        anexoIds: ["a"],
        situacao: null,
      });
      expect(
        campos(() => conferirResposta({ texto: "x".repeat(5001) })),
      ).toEqual({ texto: "texto_longo" });
    });

    it("situação escolhida nunca é 'recebido'", () => {
      expect(
        conferirResposta({ texto: "ok", situacao: "em_correcao" }).situacao,
      ).toBe("em_correcao");
      expect(
        campos(() => conferirResposta({ texto: "ok", situacao: "recebido" })),
      ).toEqual({ situacao: "situacao_invalida" });
    });

    it("usuário: aguardando e resolvido voltam para a equipe", () => {
      expect(
        situacaoDepoisDaMensagem("usuario", "aguardando_usuario", null),
      ).toBe("com_a_equipe");
      expect(situacaoDepoisDaMensagem("usuario", "resolvido", null)).toBe(
        "com_a_equipe",
      );
      expect(situacaoDepoisDaMensagem("usuario", "recebido", null)).toBe(
        "recebido",
      );
      expect(situacaoDepoisDaMensagem("usuario", "em_correcao", null)).toBe(
        "em_correcao",
      );
    });

    it("equipe: a escolhida ou aguardando resposta", () => {
      expect(situacaoDepoisDaMensagem("equipe", "recebido", null)).toBe(
        "aguardando_usuario",
      );
      expect(
        situacaoDepoisDaMensagem("equipe", "com_a_equipe", "resolvido"),
      ).toBe("resolvido");
    });

    it("encerrado não aceita resposta de ninguém", () => {
      expect(
        motivo(() => situacaoDepoisDaMensagem("usuario", "encerrado", null)),
      ).toBe("chamado_encerrado");
      expect(
        motivo(() =>
          situacaoDepoisDaMensagem("equipe", "encerrado", "com_a_equipe"),
        ),
      ).toBe("chamado_encerrado");
    });
  });

  it("assunto 'Tipo em Área' (R-181)", () => {
    expect(assuntoDoChamado("duvida", "colaboradores")).toBe(
      "Dúvida em Colaboradores",
    );
    expect(assuntoDoChamado("feedback", "portal")).toBe(
      "Elogio ou crítica em Portal do colaborador",
    );
    expect(assuntoDoChamado("x", "y")).toBe("Chamado em Outro");
  });

  it("concluído = resolvido ou encerrado (R-176)", () => {
    expect(concluido("resolvido")).toBe(true);
    expect(concluido("encerrado")).toBe(true);
    for (const s of [
      "recebido",
      "com_a_equipe",
      "em_correcao",
      "aguardando_usuario",
    ] as const) {
      expect(concluido(s)).toBe(false);
    }
  });

  describe("troca de situação (R-191)", () => {
    it("datas e pedido de avaliação acompanham a situação", () => {
      expect(efeitosDaSituacao("aguardando_usuario", AGORA)).toEqual({
        situacao: "aguardando_usuario",
        aguardandoDesde: AGORA,
        resolvidoEm: undefined,
        encerradoEm: undefined,
        pedirAvaliacao: false,
      });
      const resolvido = efeitosDaSituacao("resolvido", AGORA);
      expect(resolvido.resolvidoEm).toBe(AGORA);
      expect(resolvido.aguardandoDesde).toBeNull();
      expect(resolvido.pedirAvaliacao).toBe(true);
      expect(efeitosDaSituacao("encerrado", AGORA).encerradoEm).toBe(AGORA);
    });

    it("nunca para recebido nem para a mesma", () => {
      expect(conferirTrocaDeSituacao("com_a_equipe", "em_correcao")).toBe(
        "em_correcao",
      );
      expect(conferirTrocaDeSituacao("encerrado", "com_a_equipe")).toBe(
        "com_a_equipe",
      );
      expect(
        campos(() => conferirTrocaDeSituacao("com_a_equipe", "recebido")),
      ).toEqual({ situacao: "situacao_invalida" });
      expect(
        motivo(() => conferirTrocaDeSituacao("em_correcao", "em_correcao")),
      ).toBe("situacao_igual");
    });
  });

  describe("encerramento automático (R-192)", () => {
    it("vence com 2 dias aguardando o usuário", () => {
      const desde = new Date(AGORA.getTime() - 48 * HORA);
      expect(
        encerramentoVencido(
          { situacao: "aguardando_usuario", aguardandoDesde: desde },
          AGORA,
        ),
      ).toBe(true);
      expect(
        encerramentoVencido(
          {
            situacao: "aguardando_usuario",
            aguardandoDesde: new Date(desde.getTime() + 1),
          },
          AGORA,
        ),
      ).toBe(false);
      expect(
        encerramentoVencido(
          { situacao: "com_a_equipe", aguardandoDesde: desde },
          AGORA,
        ),
      ).toBe(false);
      expect(aguardandoDesdeAntesDe(AGORA)).toEqual(desde);
    });
  });

  describe("avaliação (R-188, R-189)", () => {
    it("nota inteira de 1 a 5, comentário até 1.000", () => {
      expect(conferirAvaliacao({ nota: 5 })).toEqual({
        nota: 5,
        comentario: undefined,
      });
      expect(conferirAvaliacao({ nota: 1, comentario: "  bom  " })).toEqual({
        nota: 1,
        comentario: "bom",
      });
      for (const nota of [0, 6, 2.5, "3", null]) {
        expect(campos(() => conferirAvaliacao({ nota }))).toEqual({
          nota: "nota_invalida",
        });
      }
      expect(
        campos(() =>
          conferirAvaliacao({ nota: 3, comentario: "x".repeat(1001) }),
        ),
      ).toEqual({ comentario: "comentario_longo" });
    });

    it("só resolvido com pedido; link do e-mail vale 30 dias", () => {
      const pedida = new Date(AGORA.getTime() - 30 * 24 * HORA);
      expect(() =>
        conferirMomentoDaAvaliacao(
          { situacao: "resolvido", avaliacaoPedidaEm: pedida },
          AGORA,
          true,
        ),
      ).not.toThrow();
      expect(
        motivo(() =>
          conferirMomentoDaAvaliacao(
            {
              situacao: "resolvido",
              avaliacaoPedidaEm: new Date(pedida.getTime() - 1),
            },
            AGORA,
            true,
          ),
        ),
      ).toBe("expirado");
      expect(() =>
        conferirMomentoDaAvaliacao(
          {
            situacao: "resolvido",
            avaliacaoPedidaEm: new Date(pedida.getTime() - 1),
          },
          AGORA,
          false,
        ),
      ).not.toThrow();
      expect(
        motivo(() =>
          conferirMomentoDaAvaliacao(
            { situacao: "encerrado", avaliacaoPedidaEm: pedida },
            AGORA,
            false,
          ),
        ),
      ).toBe("sem_pedido");
      expect(
        motivo(() =>
          conferirMomentoDaAvaliacao(
            { situacao: "resolvido", avaliacaoPedidaEm: null },
            AGORA,
            false,
          ),
        ),
      ).toBe("sem_pedido");
    });
  });

  describe("resposta nova (R-179)", () => {
    const base = {
      ultimaMensagemAutor: "equipe",
      ultimaMensagemEm: AGORA,
      lidoPeloSolicitanteEm: null as Date | null,
      lidoPelaEquipeEm: null as Date | null,
    };

    it("usuário vê novidade quando a equipe respondeu depois da leitura", () => {
      expect(temNovidade("usuario", base)).toBe(true);
      expect(
        temNovidade("usuario", {
          ...base,
          lidoPeloSolicitanteEm: new Date(AGORA.getTime() - 1),
        }),
      ).toBe(true);
      expect(
        temNovidade("usuario", { ...base, lidoPeloSolicitanteEm: AGORA }),
      ).toBe(false);
      expect(temNovidade("equipe", base)).toBe(false);
    });

    it("equipe vê novidade em mensagem do usuário", () => {
      const doUsuario = { ...base, ultimaMensagemAutor: "usuario" };
      expect(temNovidade("equipe", doUsuario)).toBe(true);
      expect(temNovidade("usuario", doUsuario)).toBe(false);
    });
  });

  describe("contato do suporte (R-194, R-187)", () => {
    it("aceita vazios como nulos", () => {
      expect(conferirContato({ whatsapp: " ", tutoriaisUrl: "" })).toEqual({
        whatsapp: null,
        tutoriaisUrl: null,
      });
    });

    it("WhatsApp só dígitos (10 a 13) e link http(s)", () => {
      expect(
        conferirContato({
          whatsapp: "(11) 99999-0000",
          tutoriaisUrl: "https://videos.example.test/canal",
        }),
      ).toEqual({
        whatsapp: "11999990000",
        tutoriaisUrl: "https://videos.example.test/canal",
      });
      expect(
        campos(() =>
          conferirContato({ whatsapp: "123", tutoriaisUrl: "javascript:x" }),
        ),
      ).toEqual({
        whatsapp: "whatsapp_invalido",
        tutoriaisUrl: "link_invalido",
      });
    });

    it("link do WhatsApp com 55 quando faltar", () => {
      expect(linkDoWhatsapp("11999990000")).toBe("https://wa.me/5511999990000");
      expect(linkDoWhatsapp("5511999990000")).toBe(
        "https://wa.me/5511999990000",
      );
    });
  });
});
