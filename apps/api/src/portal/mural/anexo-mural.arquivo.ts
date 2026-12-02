import { createHash } from "node:crypto";
import {
  LIMITE_DO_ANEXO,
  RecusaDoMural,
  type TipoDoAnexo,
} from "./regras-mural";

/**
 * T225 — conferência do anexo do mural (D3, R-04), ANTES do antivírus e de
 * qualquer gravação:
 *
 * - foto PNG, JPG, WEBP ou GIF (até 10 MB); vídeo MP4, WEBM ou MOV (até
 *   100 MB); PDF (até 20 MB);
 * - o formato vem do CONTEÚDO; a extensão (e o tipo declarado, quando vem)
 *   precisam apontar o mesmo formato.
 *
 * A imagem fixada (R-17) aceita só PNG, JPG e WEBP.
 */
export type FormatoDoMural =
  "png" | "jpg" | "webp" | "gif" | "mp4" | "webm" | "mov" | "pdf";

export const TIPO_DO_FORMATO: Readonly<Record<FormatoDoMural, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  pdf: "application/pdf",
};

export const FAMILIA_DO_FORMATO: Readonly<Record<FormatoDoMural, TipoDoAnexo>> =
  {
    png: "imagem",
    jpg: "imagem",
    webp: "imagem",
    gif: "imagem",
    mp4: "video",
    webm: "video",
    mov: "video",
    pdf: "pdf",
  };

const EXTENSOES: Readonly<Record<string, FormatoDoMural>> = {
  png: "png",
  jpg: "jpg",
  jpeg: "jpg",
  webp: "webp",
  gif: "gif",
  mp4: "mp4",
  m4v: "mp4",
  webm: "webm",
  mov: "mov",
  pdf: "pdf",
};

const TIPOS: Readonly<Record<string, FormatoDoMural>> = {
  ...Object.fromEntries(
    Object.entries(TIPO_DO_FORMATO).map(([f, t]) => [t, f]),
  ),
  "image/jpg": "jpg",
} as Record<string, FormatoDoMural>;

const ASSINATURA_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const ASSINATURA_WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

/**
 * A família pelo conteúdo. MP4 e MOV têm o mesmo contêiner (`ftyp`): os dois
 * valem um pelo outro, e quem decide entre eles é a extensão.
 */
export function formatoPeloConteudo(bytes: Buffer): FormatoDoMural | null {
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (
    bytes.length >= ASSINATURA_PNG.length &&
    bytes.subarray(0, 8).equals(ASSINATURA_PNG)
  ) {
    return "png";
  }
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
  const seis = bytes.subarray(0, 6).toString("latin1");
  if (seis === "GIF87a" || seis === "GIF89a") return "gif";
  if (bytes.length >= 4 && bytes.subarray(0, 4).equals(ASSINATURA_WEBM)) {
    return "webm";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(4, 8).toString("latin1") === "ftyp"
  ) {
    return bytes.subarray(8, 12).toString("latin1") === "qt  " ? "mov" : "mp4";
  }
  return null;
}

const mesmoContainer = (a: FormatoDoMural, b: FormatoDoMural) =>
  a === b || ((a === "mp4" || a === "mov") && (b === "mp4" || b === "mov"));

export interface AnexoEnviado {
  readonly bytes: Buffer;
  readonly extensao: string;
  readonly tipoDeclarado: string;
}

export interface AnexoConferido {
  readonly tipo: TipoDoAnexo;
  readonly formato: FormatoDoMural;
  readonly tamanhoBytes: number;
  readonly hashSha256: string;
}

/** R-04 — confere o anexo; lança `RecusaDoMural` com o motivo. */
export function conferirAnexo(
  arquivo: AnexoEnviado,
  aceitos: readonly FormatoDoMural[] = Object.keys(
    TIPO_DO_FORMATO,
  ) as FormatoDoMural[],
): AnexoConferido {
  const { bytes } = arquivo;
  if (bytes.length === 0) throw new RecusaDoMural("mural_anexo_vazio");
  const pelaExtensao =
    EXTENSOES[arquivo.extensao.trim().replace(/^\./, "").toLowerCase()];
  const declarado = arquivo.tipoDeclarado.trim().toLowerCase();
  const peloTipo =
    declarado === "" || declarado === "application/octet-stream"
      ? undefined
      : (TIPOS[declarado] ?? null);
  const peloConteudo = formatoPeloConteudo(bytes);
  if (
    !peloConteudo ||
    !pelaExtensao ||
    !mesmoContainer(pelaExtensao, peloConteudo) ||
    peloTipo === null ||
    (peloTipo !== undefined && !mesmoContainer(peloTipo, peloConteudo)) ||
    !aceitos.includes(pelaExtensao)
  ) {
    throw new RecusaDoMural("mural_anexo_formato_invalido");
  }
  const formato = pelaExtensao;
  const tipo = FAMILIA_DO_FORMATO[formato];
  if (bytes.length > LIMITE_DO_ANEXO[tipo]) {
    throw new RecusaDoMural("mural_anexo_grande_demais");
  }
  return {
    tipo,
    formato,
    tamanhoBytes: bytes.length,
    hashSha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

/** Os formatos da imagem fixada (R-17). */
export const FORMATOS_DA_IMAGEM_FIXADA: readonly FormatoDoMural[] = [
  "png",
  "jpg",
  "webp",
];

const INVISIVEIS = /[\p{Cc}\p{Cf}]/gu;

/** Nome mostrado: sem caminho nem controle, até 120, com a extensão certa. */
export function nomeDoAnexo(
  bruto: string | undefined,
  formato: FormatoDoMural,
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
  return `${corpo || "arquivo"}.${formato}`;
}

/** A chave do objeto: só ids internos. */
export function chaveDoAnexo(empresaId: string, anexoId: string): string {
  return `v1/empresas/${empresaId}/mural/anexos/${anexoId}`;
}

export function chaveDaImagemFixada(empresaId: string, versao: string): string {
  return `v1/empresas/${empresaId}/mural/imagem-fixada/${versao}`;
}

/**
 * O pedaço pedido em `Range: bytes=a-b` (vídeo), ou `null` para o arquivo
 * inteiro. Fora do arquivo: `"invalido"` (416).
 */
export function faixaPedida(
  cabecalho: string | undefined,
  total: number,
): { inicio: number; fim: number } | "invalido" | null {
  if (!cabecalho) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecalho.trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let inicio: number;
  let fim: number;
  if (m[1] === "") {
    const sufixo = Number(m[2]);
    if (sufixo === 0) return "invalido";
    inicio = Math.max(0, total - sufixo);
    fim = total - 1;
  } else {
    inicio = Number(m[1]);
    fim = m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1);
  }
  if (inicio >= total || fim < inicio) return "invalido";
  return { inicio, fim };
}
