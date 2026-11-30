import {
  ANEXO_PDI_LIMITE_BYTES,
  AnexoRecusado,
  chaveDoAnexo,
  conferirArquivoDoAnexo,
  disposicaoDoAnexo,
  formatoDoAnexoPeloConteudo,
  nomeDoAnexo,
} from "./anexo-pdi.arquivo";

/** Arquivos sintéticos mínimos (conteúdo fictício). */
const PDF_MINIMO = Buffer.from(
  "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n",
);
const PNG_MINIMO = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(8, 0),
  Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]),
]);
const JPG_MINIMO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0xff, 0xd9]);
function ooxml(parte: string, extra = ""): Buffer {
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from(`[Content_Types].xml ${parte} ${extra}`, "latin1"),
    Buffer.from([0x50, 0x4b, 0x05, 0x06]),
    Buffer.alloc(18, 0),
  ]);
}

const conferir = (bytes: Buffer, extensao: string, tipo: string) =>
  conferirArquivoDoAnexo({ bytes, extensao, tipoDeclarado: tipo });

const motivo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as AnexoRecusado).motivo;
  }
  return null;
};

describe("T218 — arquivo do anexo do PDI", () => {
  it("aceita PDF, imagem e Office com extensão, tipo e conteúdo iguais", () => {
    expect(conferir(PDF_MINIMO, "pdf", "application/pdf").formato).toBe("pdf");
    expect(conferir(PNG_MINIMO, ".PNG", "image/png").formato).toBe("png");
    expect(conferir(JPG_MINIMO, "jpeg", "image/jpg").formato).toBe("jpg");
    expect(
      conferir(
        ooxml("word/document.xml"),
        "docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ).formato,
    ).toBe("docx");
    expect(
      conferir(
        ooxml("xl/workbook.xml"),
        "xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ).formato,
    ).toBe("xlsx");
    const pptx = conferir(
      ooxml("ppt/presentation.xml"),
      "pptx",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    expect(pptx.formato).toBe("pptx");
    expect(pptx.hashSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("recusa formato divergente entre extensão, tipo e conteúdo", () => {
    expect(motivo(() => conferir(PDF_MINIMO, "png", "application/pdf"))).toBe(
      "pdi_anexo_formato_invalido",
    );
    expect(motivo(() => conferir(PDF_MINIMO, "pdf", "image/png"))).toBe(
      "pdi_anexo_formato_invalido",
    );
    expect(
      motivo(() => conferir(Buffer.from("texto"), "txt", "text/plain")),
    ).toBe("pdi_anexo_formato_invalido");
    // ZIP com duas partes principais: ambíguo.
    expect(
      formatoDoAnexoPeloConteudo(ooxml("word/document.xml xl/workbook.xml")),
    ).toBeNull();
  });

  it("recusa vazio, grande demais, cortado e com macro", () => {
    expect(
      motivo(() => conferir(Buffer.alloc(0), "pdf", "application/pdf")),
    ).toBe("pdi_anexo_vazio");
    expect(
      motivo(() =>
        conferir(
          Buffer.concat([PDF_MINIMO, Buffer.alloc(ANEXO_PDI_LIMITE_BYTES)]),
          "pdf",
          "application/pdf",
        ),
      ),
    ).toBe("pdi_anexo_grande_demais");
    expect(
      motivo(() =>
        conferir(Buffer.from("%PDF-1.4\nsem fim"), "pdf", "application/pdf"),
      ),
    ).toBe("pdi_anexo_malformado");
    expect(
      motivo(() =>
        conferir(
          ooxml("xl/workbook.xml", "vbaProject.bin"),
          "xlsx",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ),
      ),
    ).toBe("pdi_anexo_com_macro");
  });

  it("nome mostrado, chave e disposição do download", () => {
    expect(
      nomeDoAnexo(
        encodeURIComponent("C:\\pasta\\Certificado final.PDF"),
        "pdf",
      ),
    ).toBe("Certificado final.pdf");
    expect(nomeDoAnexo(undefined, "png")).toBe("anexo.png");
    expect(nomeDoAnexo("%E0%A4%A", "png")).toBe("anexo.png");
    expect(
      nomeDoAnexo(encodeURIComponent(`${"a".repeat(200)}.docx`), "docx"),
    ).toHaveLength(120);
    expect(chaveDoAnexo("e", "p", "a")).toBe("v1/empresas/e/pdis/p/anexos/a");
    expect(disposicaoDoAnexo("Ação (1).pdf")).toBe(
      "attachment; filename=\"Acao (1).pdf\"; filename*=UTF-8''A%C3%A7%C3%A3o%20%281%29.pdf",
    );
  });
});
