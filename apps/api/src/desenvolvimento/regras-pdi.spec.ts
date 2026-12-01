import {
  acaoPermitida,
  acoesPermitidas,
  caminhoDoPlano,
  conferirLinha,
  conferirPlano,
  conferirTextoRico,
  agendaPelaCadencia,
  datasDasConversas,
  primeiraConversaSugerida,
  quantidadeDeConversas,
  diaValido,
  distribuir,
  dividirIgualmente,
  dividirPesos,
  duracaoEmMeses,
  fimPelaDuracao,
  idsDesconhecidos,
  lembretesDaConversa,
  linkValido,
  mediaSimples,
  mesDoPdi,
  pendenciasParaAtivar,
  planoDoProximoPdi,
  tituloDoProximoPdi,
  prazoRelativo,
  progressoDoPonto,
  proximoEstadoDoEntregavel,
  rebalancearPesos,
  situacaoDoPrazo,
  sugerirResultado,
  type DadosParaAtivar,
} from "./regras-pdi";

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

describe("T218 — regras do PDI", () => {
  describe("pesos", () => {
    it("divide 100 em partes iguais, com o resto nas primeiras", () => {
      expect(dividirPesos(1)).toEqual([100]);
      expect(dividirPesos(2)).toEqual([50, 50]);
      expect(dividirPesos(3)).toEqual([34, 33, 33]);
      expect(dividirPesos(6)).toEqual([17, 17, 17, 17, 16, 16]);
      expect(dividirPesos(0)).toEqual([]);
    });

    it("toda divisão soma exatamente o total", () => {
      for (let n = 1; n <= 20; n += 1) {
        expect(dividirPesos(n).reduce((a, b) => a + b, 0)).toBe(100);
      }
      expect(distribuir(37, 4)).toEqual([10, 9, 9, 9]);
      expect(distribuir(7, 7)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    });

    it("rebalancear: o editado fica à mão e os demais dividem o resto", () => {
      const r = rebalancearPesos(dividirIgualmente(3), 0, 60);
      expect(r).toEqual([
        { peso: 60, pesoManual: true },
        { peso: 20, pesoManual: false },
        { peso: 20, pesoManual: false },
      ]);
      const r2 = rebalancearPesos(dividirIgualmente(3), 2, 51);
      expect(r2.map((p) => p.peso)).toEqual([25, 24, 51]);
      expect(r2[2]!.pesoManual).toBe(true);
    });

    it("rebalancear: limita para deixar ao menos 1 para cada um", () => {
      expect(
        rebalancearPesos(dividirIgualmente(3), 1, 100).map((p) => p.peso),
      ).toEqual([1, 98, 1]);
      expect(
        rebalancearPesos(dividirIgualmente(2), 0, 0).map((p) => p.peso),
      ).toEqual([1, 99]);
      expect(rebalancearPesos(dividirIgualmente(1), 0, 30)).toEqual([
        { peso: 100, pesoManual: false },
      ]);
    });

    it("rebalancear com índice fora: nada muda", () => {
      const atuais = dividirIgualmente(2);
      expect(rebalancearPesos(atuais, 5, 10)).toEqual(atuais);
      expect(rebalancearPesos(atuais, -1, 10)).toEqual(atuais);
      expect(rebalancearPesos([], 0, 10)).toEqual([]);
    });
  });

  describe("progresso (D10)", () => {
    it("ponto = soma dos pesos concluídos", () => {
      expect(progressoDoPonto([])).toBe(0);
      expect(
        progressoDoPonto([
          { peso: 34, estado: "concluido" },
          { peso: 33, estado: "pendente" },
          { peso: 33, estado: "para_conferir" },
        ]),
      ).toBe(34);
      expect(
        progressoDoPonto([
          { peso: 50, estado: "concluido" },
          { peso: 50, estado: "concluido" },
        ]),
      ).toBe(100);
      expect(progressoDoPonto([{ peso: 100, estado: "nao_entregue" }])).toBe(0);
    });

    it("média simples arredondada; vazio = 0", () => {
      expect(mediaSimples([])).toBe(0);
      expect(mediaSimples([100, 0, 0, 0, 0])).toBe(20);
      expect(mediaSimples([50, 0, 0])).toBe(17);
      expect(mediaSimples([100, 100])).toBe(100);
    });

    it("situação do prazo: vencido, no prazo, concluído e sem prazo", () => {
      expect(situacaoDoPrazo("2026-11-20", 50, "2026-11-29")).toEqual({
        estado: "vencido",
        dias: 9,
      });
      expect(situacaoDoPrazo("2026-12-04", 0, "2026-11-29")).toEqual({
        estado: "no_prazo",
        dias: 5,
      });
      expect(situacaoDoPrazo("2026-11-29", 0, "2026-11-29")).toEqual({
        estado: "no_prazo",
        dias: 0,
      });
      expect(situacaoDoPrazo("2026-01-01", 100, "2026-11-29").estado).toBe(
        "concluido",
      );
      expect(situacaoDoPrazo(null, 10, "2026-11-29").estado).toBe("sem_prazo");
    });

    it("sugestão do resultado", () => {
      expect(sugerirResultado(100)).toBe("atingido");
      expect(sugerirResultado(99)).toBe("parcial");
      expect(sugerirResultado(1)).toBe("parcial");
      expect(sugerirResultado(0)).toBe("nao_atingido");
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

    it("duração em meses (para cima), coerente com o fim pela duração", () => {
      expect(duracaoEmMeses("2026-11-30", "2027-02-28")).toBe(3);
      expect(duracaoEmMeses("2026-12-01", "2027-03-01")).toBe(3);
      expect(duracaoEmMeses("2026-12-01", "2027-06-01")).toBe(6);
      expect(duracaoEmMeses("2026-12-01", "2027-03-02")).toBe(4);
      expect(duracaoEmMeses("2026-12-01", "2027-01-14")).toBe(2);
      expect(duracaoEmMeses("2026-12-01", "2026-12-10")).toBe(1);
      for (const m of [1, 3, 6, 9, 12, 24])
        expect(
          duracaoEmMeses("2026-11-30", fimPelaDuracao("2026-11-30", m)),
        ).toBe(m);
    });

    it("mês atual do PDI", () => {
      expect(mesDoPdi("2026-12-01", "2027-03-01", "2026-11-30")).toEqual({
        mesAtual: 0,
        meses: 3,
      });
      expect(mesDoPdi("2026-12-01", "2027-03-01", "2026-12-01").mesAtual).toBe(
        1,
      );
      expect(mesDoPdi("2026-12-01", "2027-03-01", "2027-01-01").mesAtual).toBe(
        2,
      );
      expect(mesDoPdi("2026-12-01", "2027-03-01", "2027-06-01").mesAtual).toBe(
        3,
      );
    });

    it("prazo relativo: o dia antes de início + N meses", () => {
      expect(prazoRelativo("2026-12-01", 1)).toBe("2026-12-31");
      expect(prazoRelativo("2026-12-01", 3)).toBe("2027-02-28");
      expect(prazoRelativo("2027-01-31", 1)).toBe("2027-02-27");
    });
  });

  describe("datas das conversas (P2-02: ancoradas no fim)", () => {
    // 30/11/2026 (segunda) → 28/02/2027 (domingo): 3 meses.
    const tres = { inicio: "2026-11-30", fim: "2027-02-28" } as const;

    it("quantidade = duração ÷ intervalo", () => {
      expect(quantidadeDeConversas(tres.inicio, tres.fim, "quinzenal")).toBe(6);
      expect(quantidadeDeConversas(tres.inicio, tres.fim, "mensal")).toBe(3);
      expect(quantidadeDeConversas(tres.inicio, tres.fim, "bimestral")).toBe(1);
      expect(
        quantidadeDeConversas("2026-11-30", "2027-05-30", "quinzenal"),
      ).toBe(12);
      expect(
        quantidadeDeConversas("2026-12-01", "2026-12-20", "bimestral"),
      ).toBe(1);
      expect(quantidadeDeConversas("2026-12-20", "2026-12-01", "mensal")).toBe(
        0,
      );
    });

    it("3 meses mensal: 3 conversas, a última recua do domingo para sexta", () => {
      expect(datasDasConversas({ ...tres, cadencia: "mensal" })).toEqual([
        "2026-12-28",
        "2027-01-28",
        "2027-02-26",
      ]);
    });

    it("3 meses quinzenal: 6 conversas de 15 em 15 dias, a 1ª em 15/12", () => {
      expect(datasDasConversas({ ...tres, cadencia: "quinzenal" })).toEqual([
        "2026-12-15",
        "2026-12-30",
        "2027-01-14",
        "2027-01-29",
        "2027-02-12",
        "2027-02-26",
      ]);
      expect(primeiraConversaSugerida(tres.inicio, tres.fim, "quinzenal")).toBe(
        "2026-12-15",
      );
    });

    it("3 meses bimestral: 1 conversa, em 26/02", () => {
      expect(datasDasConversas({ ...tres, cadencia: "bimestral" })).toEqual([
        "2027-02-26",
      ]);
      expect(primeiraConversaSugerida(tres.inicio, tres.fim, "bimestral")).toBe(
        "2027-02-26",
      );
    });

    it("6 meses quinzenal: 12 conversas, a última na sexta antes do fim", () => {
      const datas = agendaPelaCadencia({
        inicio: "2026-11-30",
        fim: "2027-05-30",
        cadencia: "quinzenal",
      });
      expect(datas).toHaveLength(12);
      expect(datas[0]).toBe("2026-12-16");
      expect(datas[11]).toBe("2027-05-28");
    });

    it("feriado recua para o dia útil anterior", () => {
      expect(
        datasDasConversas({
          ...tres,
          cadencia: "mensal",
          feriados: new Set(["2027-02-26", "2027-01-28"]),
        }),
      ).toEqual(["2026-12-28", "2027-01-27", "2027-02-25"]);
    });

    it("o recuo que passa do início avança para o próximo útil", () => {
      // 13/12 (domingo) recuaria para sexta 11/12, antes do início.
      expect(
        datasDasConversas({
          inicio: "2026-12-13",
          fim: "2026-12-28",
          cadencia: "quinzenal",
        }),
      ).toEqual(["2026-12-14", "2026-12-28"]);
      expect(
        datasDasConversas({
          inicio: "2027-01-10",
          fim: "2027-01-05",
          cadencia: "mensal",
        }),
      ).toEqual([]);
    });

    it("a 1ª escolhida à mão abre a agenda e seguem as ancoradas", () => {
      expect(
        datasDasConversas({
          ...tres,
          primeira: "2026-12-30",
          cadencia: "mensal",
        }),
      ).toEqual(["2026-12-30", "2027-01-28", "2027-02-26"]);
      // Sábado recua para sexta.
      expect(
        datasDasConversas({
          ...tres,
          primeira: "2027-01-09",
          cadencia: "mensal",
        }),
      ).toEqual(["2027-01-08", "2027-01-28", "2027-02-26"]);
      // A 1ª sugerida dá a mesma agenda da cadência.
      expect(
        datasDasConversas({
          ...tres,
          primeira: "2026-12-15",
          cadencia: "quinzenal",
        }),
      ).toEqual(datasDasConversas({ ...tres, cadencia: "quinzenal" }));
      // Sem início, a 1ª faz as vezes dele.
      expect(
        datasDasConversas({
          primeira: "2026-12-28",
          fim: "2027-02-28",
          cadencia: "mensal",
        }),
      ).toEqual(["2026-12-28", "2027-01-28", "2027-02-26"]);
    });
  });

  describe("título do próximo PDI", () => {
    it("acrescenta a 2ª etapa e incrementa a que já existe", () => {
      expect(tituloDoProximoPdi("Inglês para reuniões")).toBe(
        "Inglês para reuniões · 2ª etapa",
      );
      expect(tituloDoProximoPdi("Inglês · 2ª etapa")).toBe("Inglês · 3ª etapa");
      expect(tituloDoProximoPdi("Inglês · 9ª etapa")).toBe(
        "Inglês · 10ª etapa",
      );
    });

    it("respeita o limite do título e trata vazio", () => {
      const longo = "x".repeat(120);
      const r = tituloDoProximoPdi(longo);
      expect(r.length).toBeLessThanOrEqual(120);
      expect(r.endsWith(" · 2ª etapa")).toBe(true);
      expect(tituloDoProximoPdi(null)).toBe("PDI · 2ª etapa");
      expect(tituloDoProximoPdi("  ")).toBe("PDI · 2ª etapa");
    });
  });

  describe("estados", () => {
    it("ações por estado", () => {
      expect(acaoPermitida("rascunho", false, "ativar")).toBe(true);
      expect(acaoPermitida("em_andamento", false, "ativar")).toBe(false);
      expect(acaoPermitida("em_andamento", false, "pausar")).toBe(true);
      expect(acaoPermitida("pausado", false, "pausar")).toBe(false);
      expect(acaoPermitida("pausado", false, "retomar")).toBe(true);
      expect(acaoPermitida("pausado", false, "conduzir")).toBe(true);
      expect(acaoPermitida("pausado", false, "concluir")).toBe(true);
      expect(acaoPermitida("concluido", false, "arquivar")).toBe(true);
      expect(acaoPermitida("em_andamento", false, "arquivar")).toBe(false);
      expect(acaoPermitida("concluido", false, "editar_plano")).toBe(false);
      expect(acaoPermitida("em_andamento", false, "excluir")).toBe(false);
      expect(acaoPermitida("rascunho", false, "excluir")).toBe(true);
    });

    it("arquivado só permite desarquivar (revisão T222)", () => {
      expect(acoesPermitidas("concluido", true)).toEqual(["desarquivar"]);
      expect(acaoPermitida("cancelado", true, "desarquivar")).toBe(true);
      expect(acaoPermitida("cancelado", false, "desarquivar")).toBe(false);
      expect(acaoPermitida("em_andamento", true, "desarquivar")).toBe(false);
      expect(acaoPermitida("cancelado", true, "arquivar")).toBe(false);
      expect(acoesPermitidas("cancelado", false)).toEqual(["arquivar"]);
    });

    it("entregável: concluir, reabrir e pedir ajuste", () => {
      expect(proximoEstadoDoEntregavel("pendente", "concluir")).toBe(
        "concluido",
      );
      expect(proximoEstadoDoEntregavel("para_conferir", "concluir")).toBe(
        "concluido",
      );
      expect(proximoEstadoDoEntregavel("concluido", "concluir")).toBeNull();
      expect(proximoEstadoDoEntregavel("concluido", "reabrir")).toBe(
        "pendente",
      );
      expect(proximoEstadoDoEntregavel("pendente", "reabrir")).toBeNull();
      expect(proximoEstadoDoEntregavel("para_conferir", "pedir_ajuste")).toBe(
        "pendente",
      );
      expect(proximoEstadoDoEntregavel("concluido", "pedir_ajuste")).toBe(
        "pendente",
      );
      expect(
        proximoEstadoDoEntregavel("nao_entregue", "pedir_ajuste"),
      ).toBeNull();
    });
  });

  describe("textos", () => {
    it("datas e links", () => {
      expect(diaValido("2026-02-29")).toBe(false);
      expect(diaValido("2028-02-29")).toBe(true);
      expect(diaValido("2026-1-01")).toBe(false);
      expect(linkValido("https://exemplo.test/curso")).toBe(true);
      expect(linkValido("javascript:alert(1)")).toBe(false);
      expect(linkValido("ftp://exemplo.test")).toBe(false);
      expect(linkValido(`https://exemplo.test/${"a".repeat(2001)}`)).toBe(
        false,
      );
    });

    it("linha: aparada, obrigatória e sem controle", () => {
      expect(conferirLinha("  Olá   mundo ", 20, true)).toEqual({
        ok: true,
        valor: "Olá mundo",
      });
      expect(conferirLinha("   ", 20, true)).toEqual({
        ok: false,
        motivo: "obrigatorio",
      });
      expect(conferirLinha(null, 20, false)).toEqual({ ok: true, valor: null });
      expect(conferirLinha("a".repeat(21), 20, true)).toEqual({
        ok: false,
        motivo: "invalido",
      });
      expect(conferirLinha(5, 20, true)).toEqual({
        ok: false,
        motivo: "invalido",
      });
    });

    it("texto rico: links só http(s) ou mailto, sem controle", () => {
      expect(
        conferirTextoRico("**Curso** [aula](https://exemplo.test/a)", 100),
      ).toEqual({
        ok: true,
        valor: "**Curso** [aula](https://exemplo.test/a)",
      });
      expect(conferirTextoRico("[x](javascript:alert(1))", 100).ok).toBe(false);
      expect(conferirTextoRico("[x](mailto:rh@exemplo.test)", 100).ok).toBe(
        true,
      );
      expect(conferirTextoRico("linha\nnova", 100)).toEqual({
        ok: true,
        valor: "linha\nnova",
      });
      expect(conferirTextoRico("a\u0007b", 100).ok).toBe(false);
      expect(conferirTextoRico("", 100, true)).toEqual({
        ok: false,
        motivo: "obrigatorio",
      });
    });
  });

  describe("plano", () => {
    const ponto = (extra: Record<string, unknown> = {}) => ({
      titulo: "Dominar a ferramenta",
      prazo: "2027-01-31",
      entregaveis: [
        { titulo: "Curso", peso: 50 },
        { titulo: "Projeto", peso: 50 },
      ],
      ...extra,
    });

    it("acrescenta as 7 padrão na ordem e as próprias no fim", () => {
      const r = conferirPlano({
        categorias: [
          { nome: "Idiomas", pontos: [ponto()] },
          { chave: "lideranca", pontos: [ponto()] },
        ],
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.valor.categorias.map((c) => c.chave ?? c.nome)).toEqual([
        "habilidades_tecnicas",
        "habilidades_interpessoais",
        "responsabilidades",
        "comportamentais",
        "organizacionais",
        "resultados",
        "lideranca",
        "Idiomas",
      ]);
      expect(r.valor.categorias[6]!.pontos).toHaveLength(1);
      expect(r.valor.categorias[7]!.pontos[0]!.entregaveis[0]).toEqual({
        id: null,
        titulo: "Curso",
        peso: 50,
        pesoManual: false,
      });
    });

    it("pesos precisam somar 100 e ponto sem entregável é recusado", () => {
      const r = conferirPlano({
        categorias: [
          {
            chave: "resultados",
            pontos: [
              ponto({
                entregaveis: [
                  { titulo: "A", peso: 60 },
                  { titulo: "B", peso: 30 },
                ],
              }),
              ponto({ entregaveis: [] }),
              ponto({ entregaveis: [{ titulo: "A", peso: 0 }] }),
            ],
          },
        ],
      });
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.erros).toEqual([
        {
          campo: "plano.categorias[0].pontos[0].entregaveis",
          motivo: "soma_diferente_de_100",
        },
        {
          campo: "plano.categorias[0].pontos[1].entregaveis",
          motivo: "sem_entregaveis",
        },
        {
          campo: "plano.categorias[0].pontos[2].entregaveis[0].peso",
          motivo: "invalido",
        },
      ]);
    });

    it("título do ponto até 80 e categoria própria até 40, sem repetir", () => {
      const r = conferirPlano({
        categorias: [
          { nome: "a".repeat(41), pontos: [] },
          { nome: "Liderança", pontos: [] },
          { nome: "Idiomas" },
          { nome: "idiomas" },
          { chave: "inexistente" },
          { chave: "resultados", pontos: [ponto({ titulo: "b".repeat(81) })] },
        ],
      });
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.erros).toEqual([
        { campo: "plano.categorias[0].nome", motivo: "invalido" },
        { campo: "plano.categorias[1].nome", motivo: "repetida" },
        { campo: "plano.categorias[3].nome", motivo: "repetida" },
        { campo: "plano.categorias[4].chave", motivo: "invalido" },
        { campo: "plano.categorias[5].pontos[0].titulo", motivo: "invalido" },
      ]);
    });

    it("prazo inválido, prazo relativo fora da faixa e ids inválidos", () => {
      const r = conferirPlano({
        categorias: [
          {
            id: "x",
            chave: "resultados",
            pontos: [
              ponto({ prazo: "2027-02-30", prazoRelativoMes: 0, id: "y" }),
            ],
          },
        ],
      });
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.erros.map((e) => e.campo)).toEqual([
        "plano.categorias[0].id",
        "plano.categorias[0].pontos[0].id",
        "plano.categorias[0].pontos[0].prazo",
        "plano.categorias[0].pontos[0].prazoRelativoMes",
      ]);
    });

    it("limites: próprias, pontos e entregáveis", () => {
      const proprias = Array.from({ length: 11 }, (_, i) => ({
        nome: `Cat ${i}`,
      }));
      const r1 = conferirPlano({ categorias: proprias });
      expect(r1.ok ? [] : r1.erros).toEqual([
        { campo: "plano.categorias", motivo: "limite" },
      ]);
      const r2 = conferirPlano({
        categorias: [
          {
            chave: "resultados",
            pontos: Array.from({ length: 41 }, () => ponto()),
          },
        ],
      });
      expect(r2.ok ? [] : r2.erros).toEqual([
        { campo: "plano.categorias", motivo: "limite" },
      ]);
      const r3 = conferirPlano({
        categorias: [
          {
            chave: "resultados",
            pontos: [
              ponto({
                entregaveis: Array.from({ length: 21 }, (_, i) => ({
                  titulo: `E${i}`,
                  peso: 1,
                })),
              }),
            ],
          },
        ],
      });
      expect(r3.ok ? [] : r3.erros).toEqual([
        {
          campo: "plano.categorias[0].pontos[0].entregaveis",
          motivo: "limite",
        },
      ]);
    });

    it("forma inválida e ids repetidos", () => {
      expect(conferirPlano(null)).toEqual({
        ok: false,
        erros: [{ campo: "plano.categorias", motivo: "invalido" }],
      });
      expect(conferirPlano({ categorias: "x" }).ok).toBe(false);
      const r = conferirPlano({
        categorias: [
          {
            chave: "resultados",
            id: UUID_A,
            pontos: [ponto({ id: UUID_B }), ponto({ id: UUID_B })],
          },
        ],
      });
      expect(r.ok ? [] : r.erros).toEqual([
        { campo: "plano.categorias[0].pontos[1].id", motivo: "repetida" },
      ]);
      const r2 = conferirPlano({
        categorias: [
          { chave: "resultados", id: UUID_A, pontos: [ponto({ id: UUID_A })] },
        ],
      });
      expect(r2.ok ? [] : r2.erros).toEqual([
        { campo: "plano.categorias[0].pontos[0].id", motivo: "repetida" },
      ]);
      expect(caminhoDoPlano("categorias", 0, "pontos", 2)).toBe(
        "plano.categorias[0].pontos[2]",
      );
    });
  });

  describe("pendências para ativar", () => {
    const completo: DadosParaAtivar = {
      titulo: "Crescer como analista",
      foco: "crescer_no_cargo",
      cargoAlvoId: null,
      inicio: "2026-12-01",
      fim: "2027-02-28",
      cadencia: "mensal",
      primeiraConversa: "2026-12-01",
      pontos: [{ prazo: "2027-01-31", entregaveis: 2 }],
    };

    it("completo: nenhuma pendência (datas no passado aceitas)", () => {
      expect(pendenciasParaAtivar(completo)).toEqual([]);
      expect(
        pendenciasParaAtivar({
          ...completo,
          inicio: "2020-01-01",
          fim: "2020-06-30",
          primeiraConversa: "2020-01-02",
        }),
      ).toEqual([]);
    });

    it("cargo-alvo exigido nos focos de outro cargo, novo no cargo e sucessão", () => {
      for (const foco of [
        "preparar_outro_cargo",
        "novo_no_cargo",
        "sucessao",
      ] as const) {
        expect(pendenciasParaAtivar({ ...completo, foco })).toEqual([
          { campo: "cargoAlvoId", motivo: "obrigatorio" },
        ]);
      }
      expect(
        pendenciasParaAtivar({
          ...completo,
          foco: "sucessao",
          cargoAlvoId: UUID_A,
        }),
      ).toEqual([]);
    });

    it("tudo vazio", () => {
      expect(
        pendenciasParaAtivar({
          titulo: null,
          foco: null,
          cargoAlvoId: null,
          inicio: null,
          fim: null,
          cadencia: null,
          primeiraConversa: null,
          pontos: [],
        }),
      ).toEqual([
        { campo: "titulo", motivo: "obrigatorio" },
        { campo: "foco", motivo: "obrigatorio" },
        { campo: "inicio", motivo: "obrigatorio" },
        { campo: "fim", motivo: "obrigatorio" },
        { campo: "cadencia", motivo: "obrigatorio" },
        { campo: "primeiraConversa", motivo: "obrigatorio" },
        { campo: "plano", motivo: "sem_pontos" },
      ]);
    });

    it("P3-01: sem gestor responsável, sem conversas — cadência e 1ª conversa não pesam", () => {
      expect(
        pendenciasParaAtivar({
          ...completo,
          semGestor: true,
          cadencia: null,
          primeiraConversa: null,
        }),
      ).toEqual([]);
      expect(
        pendenciasParaAtivar({
          ...completo,
          semGestor: true,
          primeiraConversa: "2027-03-01",
        }),
      ).toEqual([]);
      // Com gestor, continuam exigidas.
      expect(
        pendenciasParaAtivar({
          ...completo,
          cadencia: null,
          primeiraConversa: null,
        }),
      ).toEqual([
        { campo: "cadencia", motivo: "obrigatorio" },
        { campo: "primeiraConversa", motivo: "obrigatorio" },
      ]);
    });

    it("período: fim antes, mais de 24 meses e 1ª conversa fora", () => {
      expect(pendenciasParaAtivar({ ...completo, fim: "2026-12-01" })).toEqual([
        { campo: "fim", motivo: "fim_antes_do_inicio" },
      ]);
      expect(pendenciasParaAtivar({ ...completo, fim: "2029-01-01" })).toEqual([
        { campo: "fim", motivo: "invalido" },
      ]);
      expect(
        pendenciasParaAtivar({ ...completo, primeiraConversa: "2027-03-01" }),
      ).toEqual([{ campo: "primeiraConversa", motivo: "fora_do_periodo" }]);
      expect(
        pendenciasParaAtivar({ ...completo, primeiraConversa: "2026-11-30" }),
      ).toEqual([{ campo: "primeiraConversa", motivo: "fora_do_periodo" }]);
    });

    it("P3-04: ponto sem prazo ativa; ponto sem entregável, não", () => {
      expect(
        pendenciasParaAtivar({
          ...completo,
          pontos: [{ prazo: null, entregaveis: 1 }],
        }),
      ).toEqual([]);
      expect(
        pendenciasParaAtivar({
          ...completo,
          pontos: [{ prazo: "2027-01-01", entregaveis: 0 }],
        }),
      ).toEqual([{ campo: "plano", motivo: "sem_entregaveis" }]);
    });
  });

  describe("próximo PDI", () => {
    it("leva só parciais e não atingidos, com os entregáveis que faltaram", () => {
      const plano = planoDoProximoPdi([
        {
          categoriaChave: "resultados",
          categoriaNome: "Resultados",
          titulo: "Atingido",
          descricao: null,
          resultado: "atingido",
          entregaveis: [{ titulo: "A", estado: "concluido" }],
        },
        {
          categoriaChave: "resultados",
          categoriaNome: "Resultados",
          titulo: "Parcial",
          descricao: "texto",
          resultado: "parcial",
          entregaveis: [
            { titulo: "Feito", estado: "concluido" },
            { titulo: "Falta 1", estado: "nao_entregue" },
            { titulo: "Falta 2", estado: "pendente" },
            { titulo: "Falta 3", estado: "para_conferir" },
          ],
        },
        {
          categoriaChave: null,
          categoriaNome: "Idiomas",
          titulo: "Inglês",
          descricao: null,
          resultado: "nao_atingido",
          entregaveis: [{ titulo: "Curso", estado: "concluido" }],
        },
      ]);
      const resultados = plano.categorias.find(
        (c) => c.chave === "resultados",
      )!;
      expect(resultados.pontos.map((p) => p.titulo)).toEqual(["Parcial"]);
      expect(
        resultados.pontos[0]!.entregaveis.map((e) => [e.titulo, e.peso]),
      ).toEqual([
        ["Falta 1", 34],
        ["Falta 2", 33],
        ["Falta 3", 33],
      ]);
      expect(resultados.pontos[0]!.prazo).toBeNull();
      const idiomas = plano.categorias[7]!;
      expect(idiomas.nome).toBe("Idiomas");
      // Nenhum faltou: todos vão.
      expect(idiomas.pontos[0]!.entregaveis).toEqual([
        { id: null, titulo: "Curso", peso: 100, pesoManual: false },
      ]);
      expect(plano.categorias).toHaveLength(8);
    });

    it("nada a levar: só as categorias padrão vazias", () => {
      const plano = planoDoProximoPdi([]);
      expect(plano.categorias).toHaveLength(7);
      expect(plano.categorias.every((c) => c.pontos.length === 0)).toBe(true);
      const sem = planoDoProximoPdi([
        {
          categoriaChave: "lideranca",
          categoriaNome: "Liderança",
          titulo: "X",
          descricao: null,
          resultado: null,
          entregaveis: [{ titulo: "A", estado: "pendente" }],
        },
      ]);
      expect(sem.categorias.every((c) => c.pontos.length === 0)).toBe(true);
    });
  });

  describe("lembretes (D9)", () => {
    it("2 dias antes para os escolhidos; RH também 7 dias depois", () => {
      expect(
        lembretesDaConversa("2027-01-04", {
          gestor: true,
          colaborador: true,
          rh: false,
        }),
      ).toEqual([
        {
          tipo: "antes_da_conversa",
          data: "2027-01-02",
          destinatarios: ["gestor", "colaborador"],
        },
      ]);
      expect(
        lembretesDaConversa("2027-01-04", {
          gestor: false,
          colaborador: false,
          rh: true,
        }),
      ).toEqual([
        {
          tipo: "antes_da_conversa",
          data: "2027-01-02",
          destinatarios: ["rh"],
        },
        { tipo: "sem_registro", data: "2027-01-11", destinatarios: ["rh"] },
      ]);
      expect(
        lembretesDaConversa("2027-01-04", {
          gestor: false,
          colaborador: false,
          rh: false,
        }),
      ).toEqual([]);
    });
  });

  describe("ids do plano na edição", () => {
    const k = {
      categoriasProprias: new Set([UUID_A]),
      pontos: new Set([UUID_B]),
      entregaveis: new Map([["33333333-3333-4333-8333-333333333333", UUID_B]]),
    };
    const E = "33333333-3333-4333-8333-333333333333";

    it("conhecidos passam; categoria padrão ignora o id", () => {
      expect(
        idsDesconhecidos(
          {
            categorias: [
              {
                chave: "resultados",
                id: "44444444-4444-4444-8444-444444444444",
              },
              {
                id: UUID_A,
                nome: "Própria",
                pontos: [{ id: UUID_B, entregaveis: [{ id: E }] }],
              },
            ],
          },
          k,
        ),
      ).toEqual([]);
    });

    it("desconhecidos e entregável trocado de ponto são recusados", () => {
      expect(
        idsDesconhecidos(
          {
            categorias: [
              {
                id: UUID_B,
                nome: "X",
                pontos: [
                  { id: UUID_A, entregaveis: [{ id: E }] },
                  { entregaveis: [{ id: E }] },
                ],
              },
            ],
          },
          k,
        ),
      ).toEqual([
        { campo: "plano.categorias[0].id", motivo: "invalido" },
        { campo: "plano.categorias[0].pontos[0].id", motivo: "invalido" },
        {
          campo: "plano.categorias[0].pontos[0].entregaveis[0].id",
          motivo: "invalido",
        },
        {
          campo: "plano.categorias[0].pontos[1].entregaveis[0].id",
          motivo: "invalido",
        },
      ]);
    });

    it("forma estranha não quebra", () => {
      expect(idsDesconhecidos(null, k)).toEqual([]);
      expect(idsDesconhecidos({ categorias: [1, { pontos: [2] }] }, k)).toEqual(
        [],
      );
    });
  });

  describe("provas adicionais", () => {
    it("vencido só com prazo estritamente antes de hoje", () => {
      expect(situacaoDoPrazo("2026-12-01", 0, "2026-12-01").estado).toBe(
        "no_prazo",
      );
      expect(situacaoDoPrazo("2026-11-30", 0, "2026-12-01").estado).toBe(
        "vencido",
      );
    });

    it("conduzir (entregáveis) em andamento e pausado (P2-08)", () => {
      expect(acaoPermitida("pausado", false, "conduzir")).toBe(true);
      expect(acaoPermitida("rascunho", false, "conduzir")).toBe(false);
      expect(acaoPermitida("em_andamento", false, "conduzir")).toBe(true);
      expect(acaoPermitida("cancelado", false, "conduzir")).toBe(false);
      expect(acaoPermitida("pausado", true, "conduzir")).toBe(false);
      // Conversas também continuam no pausado (P1-08).
      expect(acaoPermitida("pausado", false, "conversar")).toBe(true);
      expect(acaoPermitida("em_andamento", false, "conversar")).toBe(true);
      expect(acaoPermitida("rascunho", false, "conversar")).toBe(false);
      expect(acaoPermitida("concluido", false, "conversar")).toBe(false);
      expect(acaoPermitida("pausado", true, "conversar")).toBe(false);
    });

    it("lembrete 'sem registro' só quando o RH foi escolhido", () => {
      const sem = lembretesDaConversa("2027-01-04", {
        gestor: true,
        colaborador: true,
        rh: false,
      });
      expect(sem.map((l) => l.tipo)).toEqual(["antes_da_conversa"]);
      const com = lembretesDaConversa("2027-01-04", {
        gestor: true,
        colaborador: true,
        rh: true,
      });
      expect(com.map((l) => l.tipo)).toEqual([
        "antes_da_conversa",
        "sem_registro",
      ]);
    });

    it("próximo PDI ignora os pontos atingidos", () => {
      const plano = planoDoProximoPdi([
        {
          categoriaChave: "resultados",
          categoriaNome: "Resultados",
          titulo: "Atingido",
          descricao: null,
          resultado: "atingido",
          entregaveis: [{ titulo: "A", estado: "pendente" }],
        },
      ]);
      expect(plano.categorias.flatMap((c) => c.pontos)).toEqual([]);
    });
  });
});
