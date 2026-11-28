/**
 * T217 (R3-02) — arquivos SINTÉTICOS para os testes de documentos: só os
 * primeiros bytes de cada formato (a assinatura), com conteúdo fictício.
 * O navegador confere a assinatura ao escolher; o servidor segue como a
 * guarda final (estrutura completa, macro, antivírus).
 */

const texto = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

const ASSINATURAS = {
  pdf: texto("%PDF-1.4\n%%EOF\n"),
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0],
  jpg: [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9],
  webp: [...texto("RIFF"), 4, 0, 0, 0, ...texto("WEBP")],
  docx: [0x50, 0x4b, 0x03, 0x04, ...texto("[Content_Types].xml")],
  doc: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0],
} as const;

export type FormatoSintetico = keyof typeof ASSINATURAS;

/** Um arquivo com a assinatura do formato pedido (nome e tipo à parte). */
export function arquivoSintetico(
  nome: string,
  formato: FormatoSintetico,
  tipo = "",
): File {
  return new File([new Uint8Array(ASSINATURAS[formato])], nome, { type: tipo });
}
