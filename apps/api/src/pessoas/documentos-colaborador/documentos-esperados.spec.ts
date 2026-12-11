import type { TipoVinculo } from "@prisma/client";
import {
  CATEGORIAS_DO_CATALOGO,
  ROTULO_DA_CATEGORIA,
  documentosEsperados,
  perfilDoVinculo,
  type TipoPersonalizadoDaLista,
} from "./documentos-esperados";

const TODOS_OS_VINCULOS: readonly TipoVinculo[] = [
  "clt",
  "estagio",
  "aprendiz",
  "pj",
  "temporario",
  "outro_controlado",
  "part_time",
  "freelancer",
  "trainee",
];

const chaves = (tipo: TipoVinculo | null) =>
  documentosEsperados(tipo, []).map((i) => i.chave);
const item = (tipo: TipoVinculo, chave: string) =>
  documentosEsperados(tipo, []).find((i) => i.chave === chave);

describe("documentosEsperados (T217) — lista por vínculo", () => {
  it("CLT: identidade, CPF e Carteira de Trabalho exigidos por lei e obrigatórios", () => {
    for (const chave of ["rg", "cpf", "carteira_trabalho"]) {
      expect(item("clt", chave)).toMatchObject({
        grupo: "lei",
        exigencia: "obrigatorio",
      });
    }
    expect(item("clt", "reservista")).toMatchObject({
      grupo: "lei",
      exigencia: "se_aplicar",
    });
  });

  it("CLT: comprovante de endereço pedido pela empresa e obrigatório; título e foto opcionais", () => {
    expect(item("clt", "comprovante_endereco")).toMatchObject({
      grupo: "empresa",
      exigencia: "obrigatorio",
    });
    expect(item("clt", "titulo_eleitor")?.exigencia).toBe("opcional");
    expect(item("clt", "foto_3x4")?.exigencia).toBe("opcional");
  });

  it("T247 (AJ-14) — CLT: quitação eleitoral e certidão de nascimento, casamento ou união estável, obrigatórias e pedidas pela empresa", () => {
    const daEmpresa = documentosEsperados("clt", []).filter(
      (i) => i.grupo === "empresa",
    );
    expect(daEmpresa.map((i) => [i.chave, i.exigencia])).toEqual([
      ["comprovante_endereco", "obrigatorio"],
      ["certidao_casamento", "obrigatorio"],
      ["quitacao_eleitoral", "obrigatorio"],
      ["comprovante_escolaridade", "opcional"],
      ["titulo_eleitor", "opcional"],
      ["foto_3x4", "opcional"],
    ]);
    expect(item("clt", "certidao_casamento")?.rotulo).toBe(
      "Certidão de nascimento, casamento ou união estável",
    );
    expect(item("clt", "quitacao_eleitoral")?.rotulo).toBe(
      "Certidão de quitação eleitoral",
    );
    for (const tipo of ["aprendiz", "temporario", "trainee"] as const) {
      expect(item(tipo, "quitacao_eleitoral")?.exigencia).toBe("obrigatorio");
      expect(item(tipo, "certidao_casamento")?.exigencia).toBe("obrigatorio");
    }
    for (const tipo of ["pj", "estagio", "freelancer"] as const) {
      expect(chaves(tipo)).not.toContain("quitacao_eleitoral");
    }
  });

  it("CLT: o grupo 'se tiver' é todo 'se aplicar'", () => {
    const seTiver = documentosEsperados("clt", []).filter(
      (i) => i.grupo === "se_tiver",
    );
    expect(seTiver.map((i) => i.chave)).toEqual([
      "certidao_nascimento_filhos",
      "vacinacao_filhos",
      "declaracao_vale_transporte",
    ]);
    expect(seTiver.every((i) => i.exigencia === "se_aplicar")).toBe(true);
  });

  it.each(["pj", "estagio", "freelancer"] as const)(
    "%s: nunca cobra a Carteira de Trabalho",
    (tipo) => {
      expect(chaves(tipo)).not.toContain("carteira_trabalho");
    },
  );

  it.each([
    "clt",
    "temporario",
    "outro_controlado",
    "part_time",
    "trainee",
    "aprendiz",
  ] as const)("%s: cobra a Carteira de Trabalho como obrigatória", (tipo) => {
    expect(item(tipo, "carteira_trabalho")?.exigencia).toBe("obrigatorio");
  });

  it("PJ: contrato, cartão CNPJ, contrato social e documento do responsável obrigatórios; sem CPF da pessoa", () => {
    for (const chave of [
      "contrato_prestacao_servicos",
      "cartao_cnpj",
      "contrato_social",
      "documento_responsavel",
      "comprovante_endereco_empresa",
    ]) {
      expect(item("pj", chave)?.exigencia).toBe("obrigatorio");
    }
    expect(item("pj", "certidoes_negativas")?.exigencia).toBe("opcional");
    expect(chaves("pj")).not.toContain("cpf");
  });

  it("PJ (R2-05): os necessários para o contrato vêm no 1º grupo; o resto, pedidos pela empresa", () => {
    const necessarios = [
      "contrato_prestacao_servicos",
      "cartao_cnpj",
      "contrato_social",
      "documento_responsavel",
    ];
    for (const chave of necessarios) {
      expect(item("pj", chave)?.grupo).toBe("lei");
    }
    for (const chave of [
      "comprovante_endereco_empresa",
      "certidoes_negativas",
      "inscricao_municipal",
    ]) {
      expect(item("pj", chave)?.grupo).toBe("empresa");
    }
    expect(chaves("pj").slice(0, 4)).toEqual(necessarios);
    expect(chaves("pj")).not.toContain("exame_admissional");
  });

  it("Estágio: termo de compromisso e matrícula exigidos por lei; exame médico opcional", () => {
    expect(item("estagio", "termo_compromisso_estagio")).toMatchObject({
      grupo: "lei",
      exigencia: "obrigatorio",
    });
    expect(item("estagio", "comprovante_matricula")).toMatchObject({
      grupo: "lei",
      exigencia: "obrigatorio",
    });
    expect(item("estagio", "exame_medico")?.exigencia).toBe("opcional");
    expect(chaves("estagio")).not.toContain("exame_admissional");
  });

  it("Aprendiz: lista da CLT com o comprovante de matrícula 'se aplicar'", () => {
    expect(item("aprendiz", "comprovante_matricula")?.exigencia).toBe(
      "se_aplicar",
    );
    expect(item("aprendiz", "exame_admissional")).toMatchObject({
      exigencia: "opcional",
      soRh: true,
    });
  });

  it("R1-05 — exame admissional: na lista da lei, não obrigatório, só o RH anexa (não gera pendência)", () => {
    for (const tipo of ["clt", "temporario", "aprendiz"] as const) {
      expect(item(tipo, "exame_admissional")).toMatchObject({
        grupo: "lei",
        exigencia: "opcional",
        soRh: true,
        norma: "NR-7",
      });
    }
    expect(item("clt", "exame_admissional")?.dica).toMatch(/RH anexa/);
    // Os demais itens são enviados pela pessoa (quando houver portal).
    expect(
      documentosEsperados("clt", [])
        .filter((i) => i.soRh)
        .map((i) => i.chave),
    ).toEqual(["exame_admissional"]);
  });

  it("sem vínculo conhecido: usa a lista da CLT", () => {
    expect(chaves(null)).toEqual(chaves("clt"));
  });

  it("todo vínculo tem perfil e a lista vem em ordem de grupo (lei, empresa, se tiver)", () => {
    const ordem = { lei: 0, empresa: 1, se_tiver: 2 } as const;
    for (const tipo of TODOS_OS_VINCULOS) {
      expect(perfilDoVinculo(tipo)).toBeDefined();
      const grupos = documentosEsperados(tipo, []).map((i) => ordem[i.grupo]);
      expect(grupos).toEqual([...grupos].sort((a, b) => a - b));
    }
  });

  it("nenhuma lista repete chave e todo item tem rótulo", () => {
    for (const tipo of TODOS_OS_VINCULOS) {
      const lista = chaves(tipo);
      expect(new Set(lista).size).toBe(lista.length);
      for (const i of documentosEsperados(tipo, [])) {
        expect(i.rotulo.trim()).not.toBe("");
      }
    }
  });

  it("o catálogo cobre toda categoria de código (sem outros nem personalizado) com rótulo", () => {
    expect(CATEGORIAS_DO_CATALOGO).not.toContain("outros");
    expect(CATEGORIAS_DO_CATALOGO).not.toContain("personalizado");
    for (const c of CATEGORIAS_DO_CATALOGO) {
      expect(ROTULO_DA_CATEGORIA[c]).toBeTruthy();
    }
  });
});

describe("documentosEsperados (T217) — tipos próprios da empresa", () => {
  const tipo = (
    sobre: Partial<TipoPersonalizadoDaLista> = {},
  ): TipoPersonalizadoDaLista => ({
    id: "11111111-1111-4111-8111-111111111111",
    nome: "Certificado de NR-35",
    orientacao: "Válido nos últimos 2 anos.",
    grupo: "empresa",
    vinculos: ["clt"],
    obrigatorio: true,
    arquivadoEm: null,
    ...sobre,
  });

  it("entra no grupo e no vínculo escolhidos, com a chave própria", () => {
    const lista = documentosEsperados("clt", [tipo()]);
    const proprio = lista.find((i) => i.tipoPersonalizadoId !== null);
    expect(proprio).toMatchObject({
      chave: "personalizado:11111111-1111-4111-8111-111111111111",
      categoria: "personalizado",
      rotulo: "Certificado de NR-35",
      dica: "Válido nos últimos 2 anos.",
      grupo: "empresa",
      exigencia: "obrigatorio",
    });
    // Depois dos itens de código do mesmo grupo.
    const ultimoDaEmpresa = lista.filter((i) => i.grupo === "empresa").at(-1);
    expect(ultimoDaEmpresa?.tipoPersonalizadoId).toBe(tipo().id);
  });

  it("não entra em outro vínculo", () => {
    expect(
      documentosEsperados("pj", [tipo()]).some(
        (i) => i.tipoPersonalizadoId !== null,
      ),
    ).toBe(false);
  });

  it("arquivado sai da lista", () => {
    expect(
      documentosEsperados("clt", [tipo({ arquivadoEm: new Date() })]).some(
        (i) => i.tipoPersonalizadoId !== null,
      ),
    ).toBe(false);
  });

  it("não obrigatório vira opcional; no grupo 'se tiver' vira 'se aplicar'", () => {
    const opcional = documentosEsperados("clt", [
      tipo({ obrigatorio: false }),
    ]).find((i) => i.tipoPersonalizadoId);
    expect(opcional?.exigencia).toBe("opcional");
    const seTiver = documentosEsperados("clt", [
      tipo({ grupo: "se_tiver", obrigatorio: true }),
    ]).find((i) => i.tipoPersonalizadoId);
    expect(seTiver?.exigencia).toBe("se_aplicar");
  });
});

describe("documentosEsperados (T217, R1-06) — opções do tipo próprio no item", () => {
  const base: TipoPersonalizadoDaLista = {
    id: "22222222-2222-4222-8222-222222222222",
    nome: "Cartão do SUS",
    orientacao: null,
    grupo: "empresa",
    vinculos: ["clt"],
    obrigatorio: false,
    arquivadoEm: null,
  };
  const proprio = (sobre: Partial<TipoPersonalizadoDaLista>) =>
    documentosEsperados("clt", [{ ...base, ...sobre }]).find(
      (i) => i.tipoPersonalizadoId !== null,
    );

  it("texto: resposta texto, sem frente e verso nem modelo", () => {
    expect(proprio({ resposta: "texto" })).toMatchObject({
      resposta: "texto",
      frenteVerso: false,
      temModelo: false,
    });
  });

  it("arquivo: os formatos do tipo, frente e verso e se há modelo", () => {
    expect(
      proprio({
        resposta: "arquivo",
        formatos: ["pdf", "png"],
        frenteVerso: true,
        modeloChave: "v1/empresas/x/tipos-documento/y/modelo/z",
      }),
    ).toMatchObject({
      resposta: "arquivo",
      formatos: ["pdf", "png"],
      frenteVerso: true,
      temModelo: true,
    });
  });

  it("itens de código: arquivo nos formatos do sistema (null), sem lados e sem modelo", () => {
    for (const item of documentosEsperados("clt", [])) {
      expect(item).toMatchObject({
        resposta: "arquivo",
        formatos: null,
        frenteVerso: false,
        temModelo: false,
      });
    }
  });
});
