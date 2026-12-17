/**
 * T227 — a release deste bundle: versão, identificador (versão + SHA curto)
 * e data de publicação, injetados no BUILD pelo `define` do Vite
 * (`vite.config.ts`). Não vêm de nada que o navegador possa editar — nem
 * URL, nem armazenamento, nem cookie.
 *
 * É com o identificador daqui que o aviso de versão nova compara o do
 * `versao.json` publicado (T261).
 */
import { formatarDiaCivil } from "../format/data";

export interface ReleaseDoBundle {
  readonly versao: string;
  readonly releaseId: string;
  /** `AAAA-MM-DD`. */
  readonly publicadaEm: string | null;
}

declare const __EVOLLI_RELEASE__: ReleaseDoBundle;

export const RELEASE_DO_BUNDLE: ReleaseDoBundle = __EVOLLI_RELEASE__;

/** `1.0.0` → `v1.0.0`. */
export function rotuloDaVersao(versao: string): string {
  return `v${versao}`;
}

/** `AAAA-MM-DD` → `DD/MM/AAAA`; sem data válida, `—`. */
export function dataDaRelease(publicadaEm: string | null): string {
  return formatarDiaCivil(publicadaEm);
}
