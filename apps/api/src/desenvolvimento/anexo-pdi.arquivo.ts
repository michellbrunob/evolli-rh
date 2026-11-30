import { createHash } from "node:crypto";

/**
 * T218 — conferência do arquivo anexado a um ponto do PDI, ANTES de qualquer
 * gravação, no padrão dos documentos do colaborador (T213, ADR 0021):
 *
 * - formatos: PDF, imagem (JPG, PNG, WebP), Word (DOC, DOCX), Excel (XLSX) e
 *   PowerPoint (PPTX);
 * - extensão, tipo declarado e conteúdo real apontam o mesmo formato;
 * - estrutura mínima inteira (fim do arquivo); Office com macro é recusado;
 * - até 10 MB.
 *
 * O antivírus (o mesmo dos documentos) roda depois desta conferência.
 */
export type FormatoDoAnexo =
  "pdf" | "jpg" | "png" | "webp" | "doc" | "docx" | "xlsx" | "pptx";

export const ANEXO_PDI_LIMITE_BYTES = 10 * 1024 * 1024;

export const TIPO_DO_FORMATO_DO_ANEXO: Readonly<
  Record<FormatoDoAnexo, string>
> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const EXTENSOES: Readonly<Record<string, FormatoDoAnexo>> = {
  pdf: "pdf",
  jpg: "jpg",
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  doc: "doc",
  docx: "docx",
  xlsx: "xlsx",
  pptx: "pptx",
};

const TIPOS: Readonly<Record<string, FormatoDoAnexo>> = {
  ...Object.fromEntries(
    Object.entries(TIPO_DO_FORMATO_DO_ANEXO).map(([f, t]) => [t, f]),
  ),
  "image/jpg": "jpg",
} as Record<string, FormatoDoAnexo>;

export type MotivoDaRecusaDoAnexo =
  | "pdi_anexo_vazio"
  | "pdi_anexo_grande_demais"
  | "pdi_anexo_formato_invalido"
  | "pdi_anexo_malformado"
  | "pdi_anexo_com_macro";

export class AnexoRecusado extends Error {
  constructor(readonly motivo: MotivoDaRecusaDoAnexo) {
    super(motivo);
    this.name = "AnexoRecusado";
  }
}

const ASSINATURA_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const FIM_PNG = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
const ASSINATURA_OLE = Buffer.from([
  0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1,
]);
const FLUXO_WORD = Buffer.from("WordDocument", "utf16le");
const MACROS_OLE = [
  Buffer.from("_VBA_PROJECT", "utf16le"),
  Buffer.from("Macros", "utf16le"),
  Buffer.from("VBA", "utf16le"),
];
const ASSINATURA_ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const FIM_ZIP = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const INDICE_OOXML = Buffer.from("[Content_Types].xml", "latin1");
const PARTE_PRINCIPAL: ReadonlyArray<[FormatoDoAnexo, Buffer]> = [
  ["docx", Buffer.from("word/document.xml", "latin1")],
  ["xlsx", Buffer.from("xl/workbook.xml", "latin1")],
  ["pptx", Buffer.from("ppt/presentation.xml", "latin1")],
];
const MACRO_OOXML = Buffer.from("vbaProject.bin", "latin1");
const BUSCA_DO_FIM_ZIP = 22 + 0xffff;
const SETOR_OLE = 512;

const comeca = (bytes: Buffer, assinatura: Buffer) =>
  bytes.length >= assinatura.length &&
  bytes.subarray(0, assinatura.length).equals(assinatura);

/** O formato pelo CONTEÚDO, ou `null` se não for nenhum dos aceitos. */
export function formatoDoAnexoPeloConteudo(
  bytes: Buffer,
): FormatoDoAnexo | null {
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (comeca(bytes, ASSINATURA_PNG)) return "png";
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpg";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "webp";
  }
  if (comeca(bytes, ASSINATURA_OLE))
    return bytes.includes(FLUXO_WORD) ? "doc" : null;
  if (comeca(bytes, ASSINATURA_ZIP) && bytes.includes(INDICE_OOXML)) {
    const achados = PARTE_PRINCIPAL.filter(([, parte]) =>
      bytes.includes(parte),
    );
    return achados.length === 1 ? achados[0]![0] : null;
  }
  return null;
}

function estruturaCompleta(bytes: Buffer, formato: FormatoDoAnexo): boolean {
  switch (formato) {
    case "pdf":
      return bytes
        .subarray(Math.max(0, bytes.length - 1024))
        .includes(Buffer.from("%%EOF"));
    case "png":
      return (
        bytes.length >= 16 && bytes.subarray(bytes.length - 8).equals(FIM_PNG)
      );
    case "jpg": {
      const fim = bytes.subarray(Math.max(0, bytes.length - 32));
      for (let i = fim.length - 2; i >= 0; i -= 1) {
        if (fim[i] === 0xff && fim[i + 1] === 0xd9) return true;
      }
      return false;
    }
    case "webp":
      return bytes.readUInt32LE(4) + 8 === bytes.length;
    case "doc":
      return bytes.length >= 3 * SETOR_OLE && bytes.length % SETOR_OLE === 0;
    case "docx":
    case "xlsx":
    case "pptx":
      return bytes
        .subarray(Math.max(0, bytes.length - BUSCA_DO_FIM_ZIP))
        .includes(FIM_ZIP);
  }
}

function temMacro(bytes: Buffer, formato: FormatoDoAnexo): boolean {
  if (formato === "doc") return MACROS_OLE.some((m) => bytes.includes(m));
  if (formato === "docx" || formato === "xlsx" || formato === "pptx") {
    return bytes.includes(MACRO_OOXML);
  }
  return false;
}

export interface AnexoEnviado {
  readonly bytes: Buffer;
  readonly extensao: string;
  readonly tipoDeclarado: string;
}

export interface AnexoConferido {
  readonly formato: FormatoDoAnexo;
  readonly tamanhoBytes: number;
  readonly hashSha256: string;
}

export function conferirArquivoDoAnexo(arquivo: AnexoEnviado): AnexoConferido {
  const { bytes } = arquivo;
  if (bytes.length === 0) throw new AnexoRecusado("pdi_anexo_vazio");
  if (bytes.length > ANEXO_PDI_LIMITE_BYTES) {
    throw new AnexoRecusado("pdi_anexo_grande_demais");
  }
  const pelaExtensao =
    EXTENSOES[arquivo.extensao.trim().replace(/^\./, "").toLowerCase()];
  const peloTipo = TIPOS[arquivo.tipoDeclarado.trim().toLowerCase()];
  const peloConteudo = formatoDoAnexoPeloConteudo(bytes);
  if (
    !peloConteudo ||
    pelaExtensao !== peloConteudo ||
    peloTipo !== peloConteudo
  ) {
    throw new AnexoRecusado("pdi_anexo_formato_invalido");
  }
  if (!estruturaCompleta(bytes, peloConteudo)) {
    throw new AnexoRecusado("pdi_anexo_malformado");
  }
  if (temMacro(bytes, peloConteudo))
    throw new AnexoRecusado("pdi_anexo_com_macro");
  return {
    formato: peloConteudo,
    tamanhoBytes: bytes.length,
    hashSha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

const INVISIVEIS = /[\p{Cc}\p{Cf}]/gu;

/**
 * Nome mostrado do anexo: o nome enviado (codificado para URL no cabeçalho),
 * sem caminho, controle ou aspas, até 120 caracteres; a extensão é sempre a
 * do formato conferido. Vazio ou malformado vira "anexo.<ext>".
 */
export function nomeDoAnexo(
  bruto: string | undefined,
  formato: FormatoDoAnexo,
): string {
  let nome = "";
  try {
    nome = decodeURIComponent(bruto ?? "");
  } catch {
    nome = "";
  }
  const base = (nome.normalize("NFC").split(/[\\/]/).pop() ?? "")
    .replace(INVISIVEIS, "")
    .replace(/["<>|*?:]/g, "")
    .replace(/\.[^.]*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  const corpo = [...base]
    .slice(0, 120 - formato.length - 1)
    .join("")
    .trim();
  return `${corpo || "anexo"}.${formato}`;
}

/** A chave do objeto: só ids internos. */
export function chaveDoAnexo(
  empresaId: string,
  pdiId: string,
  anexoId: string,
): string {
  return `v1/empresas/${empresaId}/pdis/${pdiId}/anexos/${anexoId}`;
}

/** "Content-Disposition" do download: nome ASCII de reserva e o UTF-8. */
export function disposicaoDoAnexo(nome: string): string {
  const ascii =
    nome
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/["\\]/g, "_") || "anexo";
  const codificado = encodeURIComponent(nome).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${codificado}`;
}
