/**
 * T229 — as rotas do Recrutamento: cada tela tem endereço próprio, ida e
 * volta (fragmento ⇄ rota), e o que não é do módulo ou é inválido não vira
 * tela. As páginas públicas decidem pelo código, não pelos textos.
 */
import { describe, expect, it } from "vitest";
import {
  atalhoDaCarreira,
  destinoDaRotaDeRecrutamento,
  ehDestinoDoRecrutamento,
  enderecoDaCarreira,
  enderecoDaVaga,
  enderecoDoCadastro,
  fragmentoDaRotaDeRecrutamento,
  rotaDeRecrutamentoDoFragmento,
  rotaDoDestinoDoRecrutamento,
  rotaPublicaDeRecrutamento,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";

const VAGA = "11111111-1111-4111-8111-111111111111";
const CAND = "22222222-2222-4222-8222-222222222222";
const TAL = "33333333-3333-4333-8333-333333333333";

describe("T229 — rotas do RH (#/recrutamento…)", () => {
  const rotas: readonly RotaDeRecrutamento[] = [
    { tela: "lista", aba: "abertas" },
    { tela: "lista", aba: "rascunhos" },
    { tela: "lista", aba: "encerradas" },
    { tela: "novaVaga" },
    { tela: "publicada", vagaId: VAGA },
    { tela: "vaga", vagaId: VAGA, aba: "candidatos", vista: "quadro" },
    { tela: "vaga", vagaId: VAGA, aba: "sobre", vista: "lista" },
    { tela: "editar", vagaId: VAGA, secao: 3 },
    { tela: "candidato", vagaId: VAGA, candidaturaId: CAND },
    { tela: "contratar", vagaId: VAGA, candidaturaId: CAND },
    { tela: "banco" },
    { tela: "talento", talentoId: TAL },
    // T231
    { tela: "vaga", vagaId: VAGA, aba: "indicadores", vista: "quadro" },
    { tela: "carreiras" },
    { tela: "importar", vagaId: null },
    { tela: "importar", vagaId: VAGA },
    // T232 — a seção da ficha na URL.
    { tela: "candidato", vagaId: VAGA, candidaturaId: CAND, aba: "roteiro" },
    { tela: "candidato", vagaId: VAGA, candidaturaId: CAND, aba: "dados" },
    // T232 — R-25: a aba do perfil do talento na URL.
    { tela: "talento", talentoId: TAL, aba: "vagas" },
    { tela: "talento", talentoId: TAL, aba: "anotacoes" },
  ];

  it("T232 — perfil do talento: aba na URL; Resumo e aba inválida somem", () => {
    expect(
      fragmentoDaRotaDeRecrutamento({
        tela: "talento",
        talentoId: TAL,
        aba: "curriculo",
      }),
    ).toBe(`#/recrutamento/banco-de-talentos/${TAL}?aba=curriculo`);
    expect(
      fragmentoDaRotaDeRecrutamento({
        tela: "talento",
        talentoId: TAL,
        aba: "resumo",
      }),
    ).toBe(`#/recrutamento/banco-de-talentos/${TAL}`);
    expect(
      rotaDeRecrutamentoDoFragmento(
        `#/recrutamento/banco-de-talentos/${TAL}?aba=documentos`,
      ),
    ).toEqual({ tela: "talento", talentoId: TAL });
    expect(
      rotaDeRecrutamentoDoFragmento(
        `#/recrutamento/banco-de-talentos/${TAL}?aba=resumo`,
      ),
    ).toEqual({ tela: "talento", talentoId: TAL });
  });

  it("T232 — ficha: seção na URL (?aba=); seção inválida cai no padrão", () => {
    expect(
      fragmentoDaRotaDeRecrutamento({
        tela: "candidato",
        vagaId: VAGA,
        candidaturaId: CAND,
        aba: "documentos",
      }),
    ).toBe(`#/recrutamento/vaga/${VAGA}/candidato/${CAND}?aba=documentos`);
    expect(
      rotaDeRecrutamentoDoFragmento(
        `#/recrutamento/vaga/${VAGA}/candidato/${CAND}?aba=avaliacao`,
      ),
    ).toEqual({ tela: "candidato", vagaId: VAGA, candidaturaId: CAND });
  });

  it.each(rotas.map((r) => [fragmentoDaRotaDeRecrutamento(r), r] as const))(
    "%s vai e volta sem perda",
    (fragmento, rota) => {
      expect(rotaDeRecrutamentoDoFragmento(fragmento)).toEqual(rota);
    },
  );

  it("a lista é o endereço curto; a aba padrão não aparece", () => {
    expect(
      fragmentoDaRotaDeRecrutamento({ tela: "lista", aba: "abertas" }),
    ).toBe("#/recrutamento");
    expect(rotaDeRecrutamentoDoFragmento("#/recrutamento?aba=xyz")).toEqual({
      tela: "lista",
      aba: "abertas",
    });
  });

  it.each([
    "#/recrutamentos",
    "#/colaboradores",
    "#/recrutamento/vaga/nao-e-uuid",
    "#/recrutamento/vaga-publicada?vaga=abc",
    `#/recrutamento/vaga/${VAGA}/candidato/xyz`,
    `#/recrutamento/vaga/${VAGA}/candidato/${CAND}/outra`,
    "#/recrutamento/banco-de-talentos/123",
    "#/recrutamento/qualquer",
  ])("%s não é tela do módulo", (fragmento) => {
    expect(rotaDeRecrutamentoDoFragmento(fragmento)).toBeNull();
  });

  it("seção da edição fora de 1..5 volta para a 1", () => {
    expect(
      rotaDeRecrutamentoDoFragmento(
        `#/recrutamento/vaga/${VAGA}/editar?secao=9`,
      ),
    ).toEqual({ tela: "editar", vagaId: VAGA, secao: 1 });
  });

  it("Banco e perfil marcam o item Banco de talentos; o resto, Vagas", () => {
    expect(destinoDaRotaDeRecrutamento({ tela: "banco" })).toBe(
      "banco-de-talentos",
    );
    expect(
      destinoDaRotaDeRecrutamento({ tela: "talento", talentoId: TAL }),
    ).toBe("banco-de-talentos");
    expect(destinoDaRotaDeRecrutamento({ tela: "novaVaga" })).toBe(
      "recrutamento",
    );
    expect(
      destinoDaRotaDeRecrutamento({
        tela: "candidato",
        vagaId: VAGA,
        candidaturaId: CAND,
      }),
    ).toBe("recrutamento");
  });
});

describe("T229 — rotas públicas (sem login)", () => {
  it("carreiras, cadastro e vaga: o código decide", () => {
    expect(
      rotaPublicaDeRecrutamento(enderecoDaCarreira("1234", "empresa-teste")),
    ).toEqual({
      tela: "carreiras",
      codigo: "1234",
    });
    expect(
      rotaPublicaDeRecrutamento(enderecoDoCadastro("1234", "empresa-teste")),
    ).toEqual({
      tela: "cadastro",
      codigo: "1234",
    });
    expect(
      rotaPublicaDeRecrutamento(
        enderecoDaVaga("empresa-teste", "ab12cd", "analista"),
      ),
    ).toEqual({ tela: "vaga", codigoVaga: "ab12cd", candidatura: false });
    expect(
      rotaPublicaDeRecrutamento(
        enderecoDaVaga("empresa-teste", "ab12cd", "analista", true),
      ),
    ).toEqual({ tela: "vaga", codigoVaga: "ab12cd", candidatura: true });
  });

  it.each([
    "#/carreiras/ab/empresa",
    "#/carreiras/1234/empresa/outra-coisa",
    "#/vaga/empresa/AB12CD/analista",
    "#/vaga/empresa/ab12/analista",
    "#/recrutamento",
    "#/inicio",
  ])("%s não é página pública do Recrutamento", (hash) => {
    expect(rotaPublicaDeRecrutamento(hash)).toBeNull();
  });
});

describe("T231 — rotas novas", () => {
  it("importar fica no item Banco de talentos", () => {
    expect(
      destinoDaRotaDeRecrutamento({ tela: "importar", vagaId: null }),
    ).toBe("banco-de-talentos");
  });

  it("importar com vaga inválida vale para o banco", () => {
    expect(
      rotaDeRecrutamentoDoFragmento(
        "#/recrutamento/banco-de-talentos/importar?vaga=xyz",
      ),
    ).toEqual({ tela: "importar", vagaId: null });
  });

  it("o atalho com o endereço da empresa e a pesquisa do candidato", () => {
    expect(
      rotaPublicaDeRecrutamento(atalhoDaCarreira("empresa-teste")),
    ).toEqual({ tela: "endereco", slug: "empresa-teste" });
    expect(
      rotaPublicaDeRecrutamento("#/pesquisa-candidato/" + "a".repeat(32)),
    ).toEqual({ tela: "pesquisa", token: "a".repeat(32) });
  });

  it("R-103/R-115/R-126: ordem, etapa e meta na URL (padrões omitidos)", () => {
    const r: RotaDeRecrutamento = {
      tela: "vaga",
      vagaId: VAGA,
      aba: "candidatos",
      vista: "lista",
      ordem: "nome",
      etapa: "triagem",
    };
    const f = fragmentoDaRotaDeRecrutamento(r);
    expect(f).toBe(
      `#/recrutamento/vaga/${VAGA}?vista=lista&ordem=nome&etapa=triagem`,
    );
    expect(rotaDeRecrutamentoDoFragmento(f)).toEqual(r);
    expect(
      rotaDeRecrutamentoDoFragmento(
        `#/recrutamento/vaga/${VAGA}?ordem=recentes&etapa=xyz&ordem2=1`,
      ),
    ).toEqual({
      tela: "vaga",
      vagaId: VAGA,
      aba: "candidatos",
      vista: "quadro",
    });
    const comMeta = rotaDeRecrutamentoDoFragmento(
      `#/recrutamento/vaga/${VAGA}?aba=sobre&meta=1`,
    );
    expect(comMeta).toEqual({
      tela: "vaga",
      vagaId: VAGA,
      aba: "sobre",
      vista: "quadro",
      meta: true,
    });
    expect(fragmentoDaRotaDeRecrutamento(comMeta!)).toBe(
      `#/recrutamento/vaga/${VAGA}?aba=sobre&meta=1`,
    );
  });

  it("R-126: vaga/<id>/indicadores leva à aba Indicadores", () => {
    const r = rotaDeRecrutamentoDoFragmento(
      `#/recrutamento/vaga/${VAGA}/indicadores`,
    );
    expect(r).toEqual({
      tela: "vaga",
      vagaId: VAGA,
      aba: "indicadores",
      vista: "quadro",
    });
    expect(fragmentoDaRotaDeRecrutamento(r!)).toBe(
      `#/recrutamento/vaga/${VAGA}?aba=indicadores`,
    );
  });

  it.each([
    "#/carreiras/12345678901",
    "#/carreiras/ab",
    "#/carreiras/Empresa",
    "#/carreiras/empresa/mais",
    "#/pesquisa-candidato/curto",
    "#/pesquisa-candidato/" + "a".repeat(32) + "/x",
  ])("%s não é atalho nem pesquisa", (hash) => {
    const r = rotaPublicaDeRecrutamento(hash);
    expect(r?.tela === "endereco" || r?.tela === "pesquisa").toBe(false);
  });
});

describe("T232 — Página de carreiras no menu do Recrutamento", () => {
  it("a tela de carreiras acende o item próprio do menu", () => {
    expect(destinoDaRotaDeRecrutamento({ tela: "carreiras" })).toBe(
      "pagina-de-carreiras",
    );
  });

  it("cada item do menu abre a sua tela", () => {
    expect(rotaDoDestinoDoRecrutamento("pagina-de-carreiras")).toEqual({
      tela: "carreiras",
    });
    expect(rotaDoDestinoDoRecrutamento("banco-de-talentos")).toEqual({
      tela: "banco",
    });
    expect(rotaDoDestinoDoRecrutamento("recrutamento").tela).toBe("lista");
  });

  it("os três itens são do módulo; outros não", () => {
    expect(ehDestinoDoRecrutamento("pagina-de-carreiras")).toBe(true);
    expect(ehDestinoDoRecrutamento("recrutamento")).toBe(true);
    expect(ehDestinoDoRecrutamento("banco-de-talentos")).toBe(true);
    expect(ehDestinoDoRecrutamento("pesquisas")).toBe(false);
  });
});

describe("T232 — página de exemplo das carreiras", () => {
  it("o endereço de exemplo é público e não se confunde com um atalho", () => {
    expect(rotaPublicaDeRecrutamento("#/carreiras-exemplo")).toEqual({
      tela: "exemplo",
    });
    expect(rotaPublicaDeRecrutamento("#/carreiras-exemplo/x")).toBeNull();
  });
});
