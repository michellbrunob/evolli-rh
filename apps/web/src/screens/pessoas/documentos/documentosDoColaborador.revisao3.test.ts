import { describe, expect, it } from "vitest";
import {
  CONTEUDO_NAO_CONFERE,
  conferirConteudoDoArquivo,
} from "./documentosDoColaborador";
import { arquivoSintetico } from "../../../test/arquivosSinteticos";

/**
 * T217 (R3-02) — o navegador lê os primeiros bytes do arquivo escolhido e
 * recusa na hora o conteúdo que não é o formato do nome (o servidor segue
 * como a guarda final).
 */

const falso = (nome: string, tipo = "") =>
  new File(["conteúdo fictício que não é documento"], nome, { type: tipo });

describe("conferirConteudoDoArquivo (R3-02)", () => {
  it.each([
    ["rg.pdf", "pdf"],
    ["foto.png", "png"],
    ["foto.jpg", "jpg"],
    ["foto.JPEG", "jpg"],
    ["foto.webp", "webp"],
    ["contrato.docx", "docx"],
    ["contrato.doc", "doc"],
  ] as const)("%s com a assinatura de %s: aceito", async (nome, formato) => {
    expect(
      await conferirConteudoDoArquivo(arquivoSintetico(nome, formato)),
    ).toBeNull();
  });

  it.each(["rg.pdf", "foto.png", "foto.jpg", "foto.webp", "a.docx", "a.doc"])(
    "%s com texto no lugar do conteúdo: recusado com a mensagem do servidor",
    async (nome) => {
      expect(await conferirConteudoDoArquivo(falso(nome))).toBe(
        CONTEUDO_NAO_CONFERE,
      );
    },
  );

  it("o conteúdo de outro formato (PNG chamado de .pdf) também é recusado", async () => {
    expect(
      await conferirConteudoDoArquivo(arquivoSintetico("rg.pdf", "png")),
    ).toBe(CONTEUDO_NAO_CONFERE);
    expect(
      await conferirConteudoDoArquivo(arquivoSintetico("foto.png", "jpg")),
    ).toBe(CONTEUDO_NAO_CONFERE);
    expect(
      await conferirConteudoDoArquivo(arquivoSintetico("a.doc", "docx")),
    ).toBe(CONTEUDO_NAO_CONFERE);
  });

  it("'%PDF' sem o hífen não basta (a mesma regra do servidor)", async () => {
    expect(await conferirConteudoDoArquivo(new File(["%PDF1"], "rg.pdf"))).toBe(
      CONTEUDO_NAO_CONFERE,
    );
  });

  it("a mensagem é a mesma da recusa do servidor", () => {
    expect(CONTEUDO_NAO_CONFERE).toBe(
      "O conteúdo do arquivo não corresponde a um PDF, DOC, DOCX, JPG, PNG ou WebP. Escolha outro arquivo.",
    );
  });
});
