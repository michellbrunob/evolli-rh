/**
 * T258 (entrega 7) — PDFs sintéticos para os testes: texto por posição e um
 * PDF com senha (RC4 de 40 bits, o padrão mais antigo). Nenhum dado real.
 */
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts } from "pdf-lib";

export interface TextoNaPagina {
  readonly t: string;
  readonly x: number;
  /** A partir do topo. */
  readonly y: number;
  readonly corpo?: number;
}

/** Uma página A4 por lista de textos; página vazia fica em branco. */
export async function pdfDeTeste(
  paginas: readonly (readonly TextoNaPagina[])[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  for (const textos of paginas) {
    const p = doc.addPage([595, 842]);
    for (const { t, x, y, corpo = 10 } of textos)
      p.drawText(t, { x, y: 842 - y, size: corpo, font: fonte });
  }
  return doc.save();
}

const PREENCHIMENTO = Buffer.from(
  "28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a",
  "hex",
);

function rc4(chave: Buffer, dados: Buffer): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i += 1) {
    j = (j + s[i]! + chave[i % chave.length]!) & 255;
    [s[i], s[j]] = [s[j]!, s[i]!];
  }
  const saida = Buffer.alloc(dados.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < dados.length; k += 1) {
    i = (i + 1) & 255;
    j = (j + s[i]!) & 255;
    [s[i], s[j]] = [s[j]!, s[i]!];
    saida[k] = dados[k]! ^ s[(s[i]! + s[j]!) & 255]!;
  }
  return saida;
}

const md5 = (b: Buffer) => createHash("md5").update(b).digest();

/** Uma página com um texto, protegida pela senha. */
export function pdfComSenha(texto: string, senha: string): Uint8Array {
  const s = Buffer.concat([Buffer.from(senha, "latin1"), PREENCHIMENTO]);
  const entrada = s.subarray(0, 32);
  const id = Buffer.from("0123456789abcdef0123456789abcdef", "hex");
  const o = rc4(md5(entrada).subarray(0, 5), entrada);
  const permissoes = Buffer.alloc(4);
  permissoes.writeInt32LE(-4);
  const chave = md5(Buffer.concat([entrada, o, permissoes, id])).subarray(0, 5);
  const u = rc4(chave, PREENCHIMENTO);
  const cifrar = (n: number, dados: Buffer) =>
    rc4(
      md5(Buffer.concat([chave, Buffer.from([n, 0, 0, 0, 0])])).subarray(0, 10),
      dados,
    );
  const conteudo = cifrar(
    5,
    Buffer.from(`BT /F1 12 Tf 50 780 Td (${texto}) Tj ET`, "latin1"),
  );
  const objetos: Buffer[] = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    Buffer.from(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>",
    ),
    Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
    Buffer.concat([
      Buffer.from(`<< /Length ${conteudo.length} >>\nstream\n`),
      conteudo,
      Buffer.from("\nendstream"),
    ]),
    Buffer.from(
      `<< /Filter /Standard /V 1 /R 2 /O <${o.toString("hex")}> /U <${u.toString("hex")}> /P -4 >>`,
    ),
  ];
  const partes: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  const posicoes: number[] = [];
  let tamanho = partes[0]!.length;
  objetos.forEach((ob, i) => {
    posicoes.push(tamanho);
    const parte = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`),
      ob,
      Buffer.from("\nendobj\n"),
    ]);
    partes.push(parte);
    tamanho += parte.length;
  });
  partes.push(
    Buffer.from(
      `xref\n0 7\n0000000000 65535 f \n${posicoes
        .map((p) => `${String(p).padStart(10, "0")} 00000 n \n`)
        .join(
          "",
        )}trailer\n<< /Size 7 /Root 1 0 R /Encrypt 6 0 R /ID [<${id.toString("hex")}> <${id.toString("hex")}>] >>\nstartxref\n${tamanho}\n%%EOF\n`,
    ),
  );
  return new Uint8Array(Buffer.concat(partes));
}
