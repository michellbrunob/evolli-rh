import {
  FORMATOS_DA_IMAGEM_FIXADA,
  chaveDoAnexo,
  conferirAnexo,
  faixaPedida,
  formatoPeloConteudo,
  nomeDoAnexo,
} from "./anexo-mural.arquivo";
import { RecusaDoMural } from "./regras-mural";

const MB = 1024 * 1024;

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);
const JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(32),
]);
const GIF = Buffer.concat([Buffer.from("GIF89a", "latin1"), Buffer.alloc(32)]);
const PDF = Buffer.concat([
  Buffer.from("%PDF-1.7\n", "latin1"),
  Buffer.alloc(32),
]);
const MP4 = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from("ftypisom", "latin1"),
  Buffer.alloc(32),
]);
const MOV = Buffer.concat([
  Buffer.from([0, 0, 0, 0x14]),
  Buffer.from("ftypqt  ", "latin1"),
  Buffer.alloc(32),
]);
const WEBM = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.alloc(32),
]);

/** Um arquivo do formato, do tamanho pedido. */
function doTamanho(cabeca: Buffer, bytes: number): Buffer {
  const b = Buffer.alloc(bytes);
  cabeca.copy(b, 0, 0, Math.min(cabeca.length, bytes));
  return b;
}

function motivo(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof RecusaDoMural) return e.codigo;
    throw e;
  }
}

describe("T225 — anexo do mural (D3, R-04)", () => {
  it("reconhece o formato pelo conteúdo", () => {
    expect(formatoPeloConteudo(PNG)).toBe("png");
    expect(formatoPeloConteudo(JPG)).toBe("jpg");
    expect(formatoPeloConteudo(GIF)).toBe("gif");
    expect(formatoPeloConteudo(PDF)).toBe("pdf");
    expect(formatoPeloConteudo(MP4)).toBe("mp4");
    expect(formatoPeloConteudo(MOV)).toBe("mov");
    expect(formatoPeloConteudo(WEBM)).toBe("webm");
    expect(formatoPeloConteudo(Buffer.from("texto"))).toBeNull();
  });

  it("foto até 10 MB; 10 MB + 1 byte, não", () => {
    const ok = conferirAnexo({
      bytes: doTamanho(PNG, 10 * MB),
      extensao: "png",
      tipoDeclarado: "image/png",
    });
    expect(ok).toMatchObject({ tipo: "imagem", formato: "png" });
    expect(
      motivo(() =>
        conferirAnexo({
          bytes: doTamanho(PNG, 10 * MB + 1),
          extensao: "png",
          tipoDeclarado: "image/png",
        }),
      ),
    ).toBe("mural_anexo_grande_demais");
  });

  it("vídeo até 100 MB; 100 MB + 1 byte, não", () => {
    expect(
      conferirAnexo({
        bytes: doTamanho(MP4, 100 * MB),
        extensao: "mp4",
        tipoDeclarado: "video/mp4",
      }).tipo,
    ).toBe("video");
    expect(
      motivo(() =>
        conferirAnexo({
          bytes: doTamanho(MP4, 100 * MB + 1),
          extensao: "mp4",
          tipoDeclarado: "video/mp4",
        }),
      ),
    ).toBe("mural_anexo_grande_demais");
  });

  it("PDF até 20 MB; 20 MB + 1 byte, não (o limite é do tipo, não da foto)", () => {
    expect(
      conferirAnexo({
        bytes: doTamanho(PDF, 20 * MB),
        extensao: "pdf",
        tipoDeclarado: "application/pdf",
      }).tipo,
    ).toBe("pdf");
    expect(
      motivo(() =>
        conferirAnexo({
          bytes: doTamanho(PDF, 20 * MB + 1),
          extensao: "pdf",
          tipoDeclarado: "application/pdf",
        }),
      ),
    ).toBe("mural_anexo_grande_demais");
  });

  it("extensão, tipo e conteúdo precisam bater", () => {
    expect(
      motivo(() =>
        conferirAnexo({
          bytes: PNG,
          extensao: "jpg",
          tipoDeclarado: "image/jpeg",
        }),
      ),
    ).toBe("mural_anexo_formato_invalido");
    expect(
      motivo(() =>
        conferirAnexo({
          bytes: PDF,
          extensao: "pdf",
          tipoDeclarado: "image/png",
        }),
      ),
    ).toBe("mural_anexo_formato_invalido");
    expect(
      motivo(() =>
        conferirAnexo({
          bytes: Buffer.from("MZ executável"),
          extensao: "pdf",
          tipoDeclarado: "application/pdf",
        }),
      ),
    ).toBe("mural_anexo_formato_invalido");
    expect(
      motivo(() =>
        conferirAnexo({
          bytes: Buffer.alloc(0),
          extensao: "png",
          tipoDeclarado: "",
        }),
      ),
    ).toBe("mural_anexo_vazio");
  });

  it("MOV e MP4 dividem o contêiner; tipo vazio é aceito", () => {
    expect(
      conferirAnexo({ bytes: MOV, extensao: "mov", tipoDeclarado: "" }).formato,
    ).toBe("mov");
    expect(
      conferirAnexo({
        bytes: MP4,
        extensao: "mov",
        tipoDeclarado: "video/quicktime",
      }).formato,
    ).toBe("mov");
  });

  it("imagem fixada: só PNG, JPG e WEBP", () => {
    expect(
      motivo(() =>
        conferirAnexo(
          { bytes: GIF, extensao: "gif", tipoDeclarado: "image/gif" },
          FORMATOS_DA_IMAGEM_FIXADA,
        ),
      ),
    ).toBe("mural_anexo_formato_invalido");
    expect(
      conferirAnexo(
        { bytes: JPG, extensao: "jpeg", tipoDeclarado: "image/jpeg" },
        FORMATOS_DA_IMAGEM_FIXADA,
      ).formato,
    ).toBe("jpg");
  });

  it("nome sem caminho e com a extensão do formato; chave só com ids", () => {
    expect(
      nomeDoAnexo(encodeURIComponent("C:\\x\\Festa <final>.PNG"), "png"),
    ).toBe("Festa final.png");
    expect(nomeDoAnexo(undefined, "pdf")).toBe("arquivo.pdf");
    expect(chaveDoAnexo("e1", "a1")).toBe("v1/empresas/e1/mural/anexos/a1");
  });

  it("faixa do vídeo (Range)", () => {
    expect(faixaPedida(undefined, 100)).toBeNull();
    expect(faixaPedida("bytes=0-9", 100)).toEqual({ inicio: 0, fim: 9 });
    expect(faixaPedida("bytes=90-", 100)).toEqual({ inicio: 90, fim: 99 });
    expect(faixaPedida("bytes=-10", 100)).toEqual({ inicio: 90, fim: 99 });
    expect(faixaPedida("bytes=100-", 100)).toBe("invalido");
  });
});
