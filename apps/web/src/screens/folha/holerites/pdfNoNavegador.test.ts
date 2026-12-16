import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { pdfComSenha, pdfDeTeste } from "./pdfDeTeste";
import {
  MontadorDeHolerites,
  PdfComSenha,
  PdfIlegivel,
  abrirPdf,
  juntarPdfs,
  lerPaginas,
  usarPdfjs,
} from "./pdfNoNavegador";

beforeAll(() => {
  usarPdfjs(
    import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as Promise<
      typeof import("pdfjs-dist")
    >,
  );
});

const textos = async (bytes: Uint8Array) => {
  const pdf = await abrirPdf(bytes);
  const paginas = await lerPaginas(pdf);
  pdf.fechar();
  return paginas.map((p) => p.itens.map((i) => i.texto));
};
const parte = (pagina: number, arquivo = 0) => ({
  arquivo,
  pagina,
  recorte: null,
});

describe("T258 — PDF no navegador", () => {
  it("lê o texto com a posição a partir do topo; página em branco, vazia", async () => {
    const pdf = await abrirPdf(
      await pdfDeTeste([[{ t: "Ana Teste", x: 50, y: 100 }], []]),
    );
    expect(pdf.paginas).toBe(2);
    const [um, dois] = await lerPaginas(pdf);
    expect(um!.itens[0]).toMatchObject({ texto: "Ana Teste", x: 50, y: 100 });
    expect(dois).toMatchObject({ itens: [], temImagem: false });
  });

  it("PDF com senha: pede, recusa a errada e sai sem proteção", async () => {
    const bytes = pdfComSenha("Ana Teste", "abc123");
    await expect(abrirPdf(bytes)).rejects.toMatchObject({ incorreta: false });
    await expect(abrirPdf(bytes, "outra")).rejects.toBeInstanceOf(PdfComSenha);
    const pdf = await abrirPdf(bytes, "abc123");
    expect(pdf.paginas).toBe(1);
    const separado = await new MontadorDeHolerites([pdf]).montar({
      partes: [parte(1)],
    });
    expect(await textos(separado)).toEqual([["Ana Teste"]]);
  });

  it("arquivo que não abre é ilegível", async () => {
    await expect(
      abrirPdf(new TextEncoder().encode("%PDF-1.4 quebrado")),
    ).rejects.toBeInstanceOf(PdfIlegivel);
  });

  it("separa por pessoa e junta partes de dois arquivos", async () => {
    const a = await abrirPdf(
      await pdfDeTeste([
        [{ t: "Ana 1", x: 50, y: 100 }],
        [{ t: "Bia", x: 50, y: 100 }],
      ]),
    );
    const b = await abrirPdf(
      await pdfDeTeste([[{ t: "Ana 2", x: 50, y: 100 }]]),
    );
    const m = new MontadorDeHolerites([a, b]);
    const ana = await m.montar({ partes: [parte(1), parte(1, 1)] });
    const bia = await m.montar({ partes: [parte(2)] });
    expect(await textos(ana)).toEqual([["Ana 1"], ["Ana 2"]]);
    expect(await textos(bia)).toEqual([["Bia"]]);
    expect(await textos(await juntarPdfs([bia, ana]))).toHaveLength(3);
  });

  it("o PDF de uma pessoa não leva recurso nem link de outra página", async () => {
    // Uma lista de formulários só, dividida pelas duas páginas.
    const doc = await PDFDocument.create();
    const fonte = await doc.embedFont(StandardFonts.Helvetica);
    const solto = async (t: string) => {
      const d = await PDFDocument.create();
      d.addPage([200, 50]).drawText(t, {
        font: await d.embedFont(StandardFonts.Helvetica),
      });
      const [f] = await doc.embedPdf(await d.save());
      return f!;
    };
    const ana = await solto("SEGREDO-DA-ANA");
    const bia = await solto("SEGREDO-DA-BIA");
    const p1 = doc.addPage([595, 842]);
    const p2 = doc.addPage([595, 842]);
    p1.drawPage(ana, { x: 10, y: 10 });
    p2.drawPage(bia, { x: 10, y: 10 });
    p2.drawText("PAGINA-DA-BIA", { x: 10, y: 400, font: fonte });
    await doc.flush();
    const lista = doc.context.obj({});
    for (const p of [p1, p2]) {
      const x = p.node.Resources()!.lookup(PDFName.of("XObject"));
      for (const [k, v] of (x as typeof lista).entries()) lista.set(k, v);
    }
    for (const p of [p1, p2])
      p.node.Resources()!.set(PDFName.of("XObject"), lista);
    p1.node.set(
      PDFName.of("Annots"),
      doc.context.obj([
        {
          Type: "Annot",
          Subtype: "Link",
          Rect: [0, 0, 10, 10],
          Dest: [p2.ref, "Fit"],
        },
      ]),
    );
    const pdf = await abrirPdf(await doc.save());
    const separado = await new MontadorDeHolerites([pdf]).montar({
      partes: [parte(1)],
    });
    const aberto = await PDFDocument.load(separado);
    const tudo = (
      await Promise.all(
        aberto.context
          .enumerateIndirectObjects()
          .map(async ([, o]) => conteudoDe(o)),
      )
    ).join("\n");
    expect(tudo).toContain(hexa("SEGREDO-DA-ANA"));
    expect(tudo).not.toContain(hexa("SEGREDO-DA-BIA"));
    expect(tudo).not.toContain(hexa("PAGINA-DA-BIA"));
  });
});

const hexa = (t: string) =>
  [...t]
    .map((c) => c.charCodeAt(0).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();

async function conteudoDe(o: unknown): Promise<string> {
  const { PDFRawStream, arrayAsString, decodePDFRawStream } =
    await import("pdf-lib");
  if (!(o instanceof PDFRawStream)) return String(o);
  try {
    return arrayAsString(decodePDFRawStream(o).decode());
  } catch {
    return "";
  }
}
