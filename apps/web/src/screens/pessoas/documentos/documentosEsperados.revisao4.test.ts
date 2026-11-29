import { describe, expect, it } from "vitest";
import type { DocumentoEsperadoApi } from "../../../api/colaboradoresClient";
import {
  sugerirItemPeloNome,
  sugerirLadoPeloNome,
} from "./documentosEsperados";

/**
 * T217 (R4-05) — a sugestão pelo nome do arquivo para os tipos da empresa:
 * basta a 1ª palavra significativa do nome do tipo ou a maioria das
 * palavras (sem acento); o lado sai da pista "frente"/"verso".
 */
const item = (
  chave: string,
  rotulo: string,
  sobre: Partial<DocumentoEsperadoApi> = {},
): DocumentoEsperadoApi => ({
  chave,
  categoria: (chave.startsWith("personalizado:")
    ? "personalizado"
    : chave) as DocumentoEsperadoApi["categoria"],
  tipoPersonalizadoId: chave.startsWith("personalizado:")
    ? chave.slice("personalizado:".length)
    : null,
  rotulo,
  grupo: "empresa",
  exigencia: "obrigatorio",
  dica: null,
  norma: null,
  ...sobre,
});

const LISTA = [
  item("carteira_trabalho", "Carteira de Trabalho"),
  item("personalizado:nr35", "Certificado de NR-35"),
  item("personalizado:crm", "Carteira do conselho", { frenteVerso: true }),
  item("personalizado:sus", "Cartão do SUS"),
  item("personalizado:epi", "Termo de entrega de EPI e uniforme"),
];

describe("sugerirItemPeloNome (R4-05) — tipos da empresa", () => {
  it.each([
    // A 1ª palavra significativa basta.
    ["certificado.pdf", "personalizado:nr35"],
    ["CARTÃO.pdf", "personalizado:sus"],
    ["cartao_digitalizado.jpg", "personalizado:sus"],
    // A maioria das palavras (sem acento, em qualquer ordem).
    ["nr 35 treinamento.pdf", "personalizado:nr35"],
    ["epi-uniforme-entrega.pdf", "personalizado:epi"],
    ["Cartão SUS frente.png", "personalizado:sus"],
    // O nome inteiro continua valendo.
    ["certificado-nr-35.pdf", "personalizado:nr35"],
  ])("%s → %s", (nome, chave) => {
    expect(sugerirItemPeloNome(nome, LISTA)?.chave).toBe(chave);
  });

  it("uma palavra que não é a 1ª nem a maioria não sugere", () => {
    expect(sugerirItemPeloNome("35.pdf", LISTA)).toBeNull();
    expect(sugerirItemPeloNome("conselho.pdf", LISTA)).toBeNull();
    expect(sugerirItemPeloNome("uniforme.pdf", LISTA)).toBeNull();
  });

  it("metade das palavras (sem a 1ª) não é maioria", () => {
    expect(sugerirItemPeloNome("entrega epi.pdf", LISTA)).toBeNull();
  });

  it("a pista mais longa do sistema ganha da 1ª palavra de um tipo da empresa", () => {
    expect(sugerirItemPeloNome("carteira de trabalho.pdf", LISTA)?.chave).toBe(
      "carteira_trabalho",
    );
  });

  it("o nome com mais palavras do tipo ganha de quem só tem a 1ª", () => {
    expect(
      sugerirItemPeloNome("carteira conselho verso.pdf", LISTA)?.chave,
    ).toBe("personalizado:crm");
  });

  it("o peso é o das palavras encontradas, não o do nome inteiro do tipo", () => {
    const lista = [...LISTA, item("personalizado:aditivo", "Termo aditivo")];
    // "Termo de entrega de EPI e uniforme" só tem a 1ª palavra no arquivo.
    expect(sugerirItemPeloNome("termo aditivo.pdf", lista)?.chave).toBe(
      "personalizado:aditivo",
    );
  });

  it("não confunde palavra dentro de outra", () => {
    expect(sugerirItemPeloNome("certificados.pdf", LISTA)).toBeNull();
  });
});

describe("sugerirLadoPeloNome (R4-05)", () => {
  it.each([
    ["rg-verso.jpg", "verso"],
    ["RG_VERSO.png", "verso"],
    ["Carteira conselho (verso).pdf", "verso"],
    ["rg-frente.jpg", "frente"],
    ["rg.jpg", "frente"],
    ["conversor.pdf", "frente"],
    ["versos-do-poema.pdf", "frente"],
  ] as const)("%s → %s", (nome, lado) => {
    expect(sugerirLadoPeloNome(nome)).toBe(lado);
  });
});
