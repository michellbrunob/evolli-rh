import {
  conteudoDoAviso,
  linkComClique,
  pendenciaDosPapeis,
  situacaoDoConvite,
} from "./notificador-de-pesquisas";

describe("T221 — notificador das pesquisas", () => {
  it("o desfecho do e-mail vira a situação do convite", () => {
    expect(situacaoDoConvite({ situacao: "enviado" })).toBe("enviado");
    expect(situacaoDoConvite({ situacao: "falhou" })).toBe("falhou");
    expect(situacaoDoConvite({ situacao: "expirado" })).toBe("falhou");
    expect(situacaoDoConvite({ situacao: "bloqueado_teste" })).toBe(
      "bloqueado_teste",
    );
    expect(situacaoDoConvite({ situacao: "pendente" })).toBeNull();
  });

  it("D5: o link leva só o identificador do clique", () => {
    expect(linkComClique("#/p/abc", "e1")).toBe("#/p/abc?c=e1");
    expect(linkComClique("#/p/abc?rodada=30", "e1")).toBe(
      "#/p/abc?rodada=30&c=e1",
    );
    expect(linkComClique("#/p/abc")).toBe("#/p/abc");
  });
});

describe("T221 — conteúdo do convite e do lembrete", () => {
  const base = {
    empresa: "Empresa Sintética",
    pesquisa: "Clima 2026",
    pessoa: "Ana Maria Souza",
    prazo: "Ela fica aberta até 10/12/2026.",
    caminho: "#/p/abc?c=e1",
  };

  it("padrão: saudação, convite, prazo e botão", () => {
    const { assunto, conteudo } = conteudoDoAviso({ ...base, tipo: "convite" });
    expect(assunto).toBe("Convite: Clima 2026");
    expect(conteudo.paragrafos[0]).toBe("Olá, Ana.");
    expect(conteudo.paragrafos).toContain(base.prazo);
    expect(conteudo.acao?.caminho).toBe("#/p/abc?c=e1");
  });

  it("lembrete tem assunto próprio", () => {
    expect(conteudoDoAviso({ ...base, tipo: "lembrete" }).assunto).toBe(
      "Lembrete: Clima 2026",
    );
  });

  it("onboarding personalizado: as cores do modelo entram no e-mail", () => {
    const { conteudo } = conteudoDoAviso({
      ...base,
      tipo: "convite",
      proprio: {
        modelo: "personalizado",
        corPrincipal: "#0f766e",
        corFundo: "#f0fdfa",
      },
    });
    expect(conteudo.cores).toEqual({ principal: "#0f766e", fundo: "#f0fdfa" });
    expect(
      conteudoDoAviso({
        ...base,
        tipo: "convite",
        proprio: { modelo: "padrao", corPrincipal: "#0f766e" },
      }).conteudo.cores,
    ).toBeUndefined();
  });

  it("onboarding: o texto da etapa E-mail substitui o padrão", () => {
    const { assunto, conteudo } = conteudoDoAviso({
      ...base,
      tipo: "convite",
      proprio: {
        assunto: "Como foi o seu começo?",
        titulo: "Queremos ouvir você",
        mensagem: "Primeiro parágrafo.\n\nSegundo parágrafo.",
      },
    });
    expect(assunto).toBe("Como foi o seu começo?");
    expect(conteudo.cores).toBeUndefined();
    expect(conteudo.titulo).toBe("Queremos ouvir você");
    expect(conteudo.paragrafos).toEqual([
      "Olá, Ana.",
      "Primeiro parágrafo.",
      "Segundo parágrafo.",
      base.prazo,
    ]);
  });
});

describe("T226 — D10: lembrete da avaliação 90°/180° pelo que falta", () => {
  it("a pendência sai dos papéis em aberto de quem avalia", () => {
    expect(pendenciaDosPapeis(["autoavaliacao"])).toBe("autoavaliacao");
    expect(pendenciaDosPapeis(["gestor", "gestor"])).toBe("time");
    expect(pendenciaDosPapeis(["gestor", "autoavaliacao"])).toBe("ambos");
    expect(pendenciaDosPapeis([])).toBeUndefined();
  });

  it("assunto próprio para cada caso; o convite não muda", () => {
    const base = {
      empresa: "Empresa X",
      pesquisa: "Avaliação 2026",
      pessoa: "Ana Souza",
      prazo: null,
      caminho: "#/p/t",
    };
    const assunto = (p?: "autoavaliacao" | "time" | "ambos") =>
      conteudoDoAviso({
        ...base,
        tipo: "lembrete",
        ...(p ? { pendencia: p } : {}),
      }).assunto;
    expect(assunto("autoavaliacao")).toBe(
      "Lembrete: sua autoavaliação em Avaliação 2026 está esperando",
    );
    expect(assunto("time")).toBe(
      "Lembrete: a avaliação do seu time em Avaliação 2026 está esperando",
    );
    expect(assunto("ambos")).toBe(
      "Lembrete: sua autoavaliação e a do seu time em Avaliação 2026 estão esperando",
    );
    expect(assunto()).toBe("Lembrete: Avaliação 2026");
    expect(
      conteudoDoAviso({ ...base, tipo: "convite", pendencia: "time" }).assunto,
    ).toBe("Convite: Avaliação 2026");
  });
});
