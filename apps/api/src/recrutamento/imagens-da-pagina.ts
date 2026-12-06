import sharp from "sharp";
import { formatoPeloConteudo } from "../users/perfil/foto-perfil.processamento";
import { LIMITES_DA_PAGINA } from "./carreiras-recrutamento";

/**
 * T231 — D-32: logo e capa da página de carreiras. Aceita PNG, JPG ou WebP
 * pelo CONTEÚDO (a extensão e o tipo declarado não decidem; SVG nunca),
 * confere o cabeçalho antes de decodificar e regrava a imagem: sem
 * metadados, sem animação e com tamanho limitado. A logo vira PNG (mantém a
 * transparência), até 512 px no maior lado; a capa vira JPG de até 1600 ×
 * 400 px (recorte central).
 */

export type TipoDeImagem = "logo" | "capa";
export type MotivoDaImagem =
  "imagem_invalida" | "imagem_pequena" | "imagem_grande_demais";

export class ImagemRecusada extends Error {
  constructor(readonly motivo: MotivoDaImagem) {
    super(motivo);
    this.name = "ImagemRecusada";
  }
}

const PIXELS_MAXIMO = 40_000_000;
const MINIMO: Readonly<Record<TipoDeImagem, number>> = { logo: 32, capa: 400 };

export function limiteDaImagem(tipo: TipoDeImagem): number {
  return tipo === "logo"
    ? LIMITES_DA_PAGINA.logoBytes
    : LIMITES_DA_PAGINA.capaBytes;
}

export const TIPO_GRAVADO: Readonly<Record<TipoDeImagem, string>> = {
  logo: "image/png",
  capa: "image/jpeg",
};

export async function normalizarImagemDaPagina(
  bytes: Buffer,
  tipo: TipoDeImagem,
): Promise<Buffer> {
  if (bytes.length > limiteDaImagem(tipo)) {
    throw new ImagemRecusada("imagem_grande_demais");
  }
  const formato = formatoPeloConteudo(bytes);
  if (formato === null) throw new ImagemRecusada("imagem_invalida");
  const opcoes = {
    limitInputPixels: PIXELS_MAXIMO,
    failOn: "warning" as const,
    animated: false,
  };
  let largura: number;
  let altura: number;
  try {
    const meta = await sharp(bytes, {
      ...opcoes,
      limitInputPixels: false,
    }).metadata();
    if (meta.format !== formato || !meta.width || !meta.height) {
      throw new ImagemRecusada("imagem_invalida");
    }
    largura = meta.width;
    altura = meta.height;
  } catch (e) {
    if (e instanceof ImagemRecusada) throw e;
    throw new ImagemRecusada("imagem_invalida");
  }
  if (largura * altura > PIXELS_MAXIMO) {
    throw new ImagemRecusada("imagem_grande_demais");
  }
  if (Math.max(largura, altura) < MINIMO[tipo]) {
    throw new ImagemRecusada("imagem_pequena");
  }
  try {
    const base = sharp(bytes, opcoes).rotate();
    if (tipo === "logo") {
      return await base
        .resize(512, 512, { fit: "inside", withoutEnlargement: true })
        .png({ compressionLevel: 9 })
        .toBuffer();
    }
    return await base
      .resize(1600, 400, { fit: "cover", position: "centre" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new ImagemRecusada("imagem_invalida");
  }
}
