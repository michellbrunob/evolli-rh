import type { Response } from "express";
import { disposicaoDoAnexo } from "../../desenvolvimento/anexo-pdi.arquivo";

/**
 * T222/T223 — envia o PDF gerado: download privado, sem cache, sem
 * farejamento de tipo. Cabeçalhos extras (ex.: o número de páginas) vão
 * junto.
 */
export function enviarPdf(
  res: Response,
  nome: string,
  bytes: Uint8Array,
  extras: Readonly<Record<string, string>> = {},
): void {
  res.set({
    "Content-Type": "application/pdf",
    "Content-Length": String(bytes.length),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": disposicaoDoAnexo(nome),
    ...extras,
  });
  res.status(200).end(Buffer.from(bytes));
}
