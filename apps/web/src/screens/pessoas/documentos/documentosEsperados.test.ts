import { describe, expect, it } from "vitest";
import type {
  DocumentoColaboradorApi,
  DocumentoEsperadoApi,
} from "../../../api/colaboradoresClient";
import {
  chaveDoDocumento,
  documentosForaDaLista,
  itensPorGrupo,
  obrigatoriosAtendidos,
  pendenciasDaLista,
  resumoDoLote,
  situacaoDaRevisao,
  sugerirItemPeloNome,
} from "./documentosEsperados";

/** T217 — a lista do vínculo no checklist: pendência, grupos e sugestão. */

const item = (
  chave: string,
  sobre: Partial<DocumentoEsperadoApi> = {},
): DocumentoEsperadoApi => ({
  chave,
  categoria: (chave.startsWith("personalizado:")
    ? "personalizado"
    : chave) as DocumentoEsperadoApi["categoria"],
  tipoPersonalizadoId: chave.startsWith("personalizado:")
    ? chave.slice("personalizado:".length)
    : null,
  rotulo: chave,
  grupo: "lei",
  exigencia: "obrigatorio",
  dica: null,
  norma: null,
  ...sobre,
});

const doc = (
  id: string,
  categoria: DocumentoColaboradorApi["categoria"],
  sobre: Partial<DocumentoColaboradorApi> = {},
): DocumentoColaboradorApi => ({
  id,
  categoria,
  nome: null,
  estado: "aprovado",
  formato: "pdf",
  tamanhoBytes: 10,
  versao: 1,
  enviadoEm: "2026-11-28T12:00:00.000Z",
  verificadoEm: "2026-11-28T12:00:01.000Z",
  ...sobre,
});

const LISTA = [
  item("rg"),
  item("cpf"),
  item("reservista", { exigencia: "se_aplicar" }),
  item("comprovante_endereco", { grupo: "empresa" }),
  item("titulo_eleitor", { grupo: "empresa", exigencia: "opcional" }),
  item("personalizado:t1", { grupo: "empresa", rotulo: "NR-35" }),
  item("certidao_casamento", { grupo: "se_tiver", exigencia: "se_aplicar" }),
];

describe("chaveDoDocumento", () => {
  it("categoria de código: a própria categoria", () => {
    expect(chaveDoDocumento(doc("a", "rg"))).toBe("rg");
  });
  it("tipo próprio: personalizado:<id>", () => {
    expect(
      chaveDoDocumento(
        doc("a", "personalizado", { tipoPersonalizadoId: "t1" }),
      ),
    ).toBe("personalizado:t1");
  });
  it("outros: sempre fora da lista", () => {
    expect(chaveDoDocumento(doc("a", "outros", { nome: "rg" }))).toBe("outros");
  });
});

describe("pendenciasDaLista", () => {
  it("conta só os obrigatórios sem arquivo aceito", () => {
    expect(pendenciasDaLista(LISTA, [])).toBe(4);
    expect(pendenciasDaLista(LISTA, [doc("a", "rg"), doc("b", "cpf")])).toBe(2);
  });

  it("opcional e 'se aplicar' nunca contam", () => {
    expect(
      pendenciasDaLista(
        [
          item("reservista", { exigencia: "se_aplicar" }),
          item("titulo_eleitor", { exigencia: "opcional" }),
        ],
        [],
      ),
    ).toBe(0);
  });

  it("arquivo reprovado pelo antivírus, reprovado na revisão, com correção pedida ou aguardando revisão continua pendente", () => {
    for (const sobre of [
      { estado: "reprovado" as const },
      {
        revisao: {
          situacao: "reprovado" as const,
          motivo: "x",
          revisadoEm: null,
        },
      },
      {
        revisao: {
          situacao: "correcao_pedida" as const,
          motivo: "x",
          revisadoEm: null,
        },
      },
      {
        revisao: {
          situacao: "aguardando_revisao" as const,
          motivo: null,
          revisadoEm: null,
        },
      },
    ]) {
      expect(pendenciasDaLista([item("rg")], [doc("a", "rg", sobre)])).toBe(1);
    }
  });

  it("em verificação conta como enviado; o tipo próprio conta pelo id", () => {
    expect(
      pendenciasDaLista(
        [item("rg"), item("personalizado:t1")],
        [
          doc("a", "rg", { estado: "em_verificacao" }),
          doc("b", "personalizado", { tipoPersonalizadoId: "t1" }),
        ],
      ),
    ).toBe(0);
  });

  it("obrigatoriosAtendidos: atendidos e total de obrigatórios", () => {
    expect(obrigatoriosAtendidos(LISTA, [doc("a", "rg")])).toEqual({
      atendidos: 1,
      total: 4,
    });
  });
});

describe("itensPorGrupo", () => {
  it("lei, empresa e se tiver, na ordem, sem grupo vazio", () => {
    const grupos = itensPorGrupo(LISTA);
    expect(grupos.map((g) => g.grupo)).toEqual(["lei", "empresa", "se_tiver"]);
    expect(grupos[1]!.itens.map((i) => i.chave)).toEqual([
      "comprovante_endereco",
      "titulo_eleitor",
      "personalizado:t1",
    ]);
    expect(
      itensPorGrupo([item("cartao_cnpj", { grupo: "empresa" })]).map(
        (g) => g.grupo,
      ),
    ).toEqual(["empresa"]);
  });
});

describe("itensPorGrupo (R2-05) — PJ", () => {
  const lista = [
    item("cartao_cnpj", { grupo: "lei" }),
    item("certidoes_negativas", { grupo: "empresa" }),
  ];

  it("no PJ, o 1º grupo se chama 'Necessários para o contrato', com texto próprio", () => {
    const [primeiro, segundo] = itensPorGrupo(lista, "pj");
    expect(primeiro).toMatchObject({
      grupo: "lei",
      titulo: "Necessários para o contrato",
    });
    expect(primeiro!.texto).not.toMatch(/legisla/);
    expect(segundo!.titulo).toBe("Pedidos pela empresa");
  });

  it.each(["clt", "estagio", null, undefined] as const)(
    "fora do PJ (%s), o 1º grupo segue 'Exigidos por lei'",
    (vinculo) => {
      expect(itensPorGrupo(lista, vinculo)[0]!.titulo).toBe("Exigidos por lei");
    },
  );
});

describe("documentosForaDaLista", () => {
  it("outros e categorias que o vínculo não pede ficam em Outros documentos", () => {
    const fora = documentosForaDaLista(LISTA, [
      doc("a", "rg"),
      doc("b", "outros", { nome: "Contrato" }),
      doc("c", "carteira_trabalho"),
      doc("d", "personalizado", { tipoPersonalizadoId: "arquivado" }),
    ]);
    expect(fora.map((d) => d.id)).toEqual(["b", "c", "d"]);
  });
});

describe("situacaoDaRevisao", () => {
  it("sem revisão (resposta antiga) é aprovado", () => {
    expect(situacaoDaRevisao(doc("a", "rg"))).toBe("aprovado");
  });
  it("lê a situação quando vem", () => {
    expect(
      situacaoDaRevisao(
        doc("a", "rg", {
          revisao: {
            situacao: "correcao_pedida",
            motivo: "x",
            revisadoEm: null,
          },
        }),
      ),
    ).toBe("correcao_pedida");
  });
});

describe("sugerirItemPeloNome", () => {
  const CLT = [
    item("rg", { rotulo: "RG" }),
    item("cpf", { rotulo: "CPF" }),
    item("carteira_trabalho", { rotulo: "Carteira de Trabalho" }),
    item("comprovante_endereco", { rotulo: "Comprovante de endereço" }),
    item("foto_3x4", { rotulo: "Foto 3x4" }),
    item("titulo_eleitor", { rotulo: "Título de eleitor" }),
    item("exame_admissional", { rotulo: "Exame admissional (ASO)" }),
    item("personalizado:t1", { rotulo: "Certificado de NR-35" }),
  ];

  it.each([
    ["rg-frente.pdf", "rg"],
    ["RG_verso.JPG", "rg"],
    ["cnh.png", "rg"],
    ["CPF.pdf", "cpf"],
    ["ctps digital.pdf", "carteira_trabalho"],
    ["carteira-de-trabalho.pdf", "carteira_trabalho"],
    ["comprovante_residencia.pdf", "comprovante_endereco"],
    ["conta de luz.pdf", "comprovante_endereco"],
    ["foto.jpg", "foto_3x4"],
    ["titulo-eleitor.pdf", "titulo_eleitor"],
    ["ASO.pdf", "exame_admissional"],
    ["certificado nr-35.pdf", "personalizado:t1"],
  ])("%s → %s", (nome, chave) => {
    expect(sugerirItemPeloNome(nome, CLT)?.chave).toBe(chave);
  });

  it("sem pista: nenhuma sugestão", () => {
    expect(sugerirItemPeloNome("documento.pdf", CLT)).toBeNull();
    expect(sugerirItemPeloNome("scan001.pdf", CLT)).toBeNull();
  });

  it("só sugere o que está na lista do vínculo", () => {
    expect(
      sugerirItemPeloNome("ctps.pdf", [item("rg", { rotulo: "RG" })]),
    ).toBeNull();
  });

  it("não confunde palavra dentro de outra (cargo ≠ rg)", () => {
    expect(sugerirItemPeloNome("cargo.pdf", CLT)).toBeNull();
  });
});

describe("resumoDoLote", () => {
  it("conta arquivos, sem tipo e com problema; pronto só sem pendência", () => {
    expect(
      resumoDoLote([
        { chave: "rg", erro: null },
        { chave: null, erro: null },
        { chave: "cpf", erro: "Formato" },
      ]),
    ).toEqual({ arquivos: 3, semTipo: 1, comProblema: 1, pronto: false });
    expect(resumoDoLote([{ chave: "rg", erro: null }]).pronto).toBe(true);
    expect(resumoDoLote([]).pronto).toBe(false);
  });
});

describe("T247 (AJ-14) — sugestão pelo nome: quitação eleitoral e certidão civil", () => {
  const LISTA_AJ14 = [
    item("certidao_casamento", { grupo: "empresa" }),
    item("quitacao_eleitoral", { grupo: "empresa" }),
    item("titulo_eleitor", { grupo: "empresa", exigencia: "opcional" }),
    item("certidao_nascimento_filhos", {
      grupo: "se_tiver",
      exigencia: "se_aplicar",
    }),
  ];
  it.each([
    ["certidao-quitacao-eleitoral.pdf", "quitacao_eleitoral"],
    ["quitação eleitoral.pdf", "quitacao_eleitoral"],
    ["titulo-eleitor.pdf", "titulo_eleitor"],
    ["certidao de nascimento.pdf", "certidao_casamento"],
    ["certidao-casamento.pdf", "certidao_casamento"],
    ["união estável.pdf", "certidao_casamento"],
    ["certidao nascimento filhos.pdf", "certidao_nascimento_filhos"],
    ["nascimento do filho.pdf", "certidao_nascimento_filhos"],
  ])("%s → %s", (nome, chave) => {
    expect(sugerirItemPeloNome(nome, LISTA_AJ14)?.chave).toBe(chave);
  });
});
