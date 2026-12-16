/**
 * T227/T261 — a release deste build. Usado só pelo `vite.config.ts`.
 *
 * O mesmo valor vai para dois lugares: dentro do código (`define`) e no
 * arquivo público `versao.json`. Uma página aberta compara o que tem com o
 * arquivo e sabe que saiu uma publicação nova, sem nada a configurar no
 * servidor e sem que código e arquivo possam discordar.
 *
 * - versão: a do `package.json`;
 * - identificador: `EVOLLI_RELEASE_ID` ou `v<versão>+<SHA curto>`. Sem git no
 *   servidor do build, a hora do build: dois deploys nunca ficam com o mesmo
 *   identificador, e o aviso sai em todos;
 * - data: `EVOLLI_RELEASE_DATE`, a da versão em Novidades ou, fora de lá, o
 *   dia do build.
 *
 * Valor fora da forma derruba o build: melhor falhar aqui que publicar um
 * aviso errado.
 */
import type { Plugin } from "vite";
import { NOVIDADES } from "./src/versao/novidades";
import type { ReleaseDoBundle } from "./src/versao/release";

const FORMA_DO_IDENTIFICADOR = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;
const FORMA_DA_DATA = /^\d{4}-\d{2}-\d{2}$/;

export function releaseDoBuild(
  ambiente: Readonly<Record<string, string | undefined>>,
  base: {
    readonly versao: string;
    readonly sha: string | null;
    /** O momento do build. */
    readonly agora: Date;
  },
): ReleaseDoBundle {
  const { versao } = base;
  const momento = base.agora.toISOString();
  const releaseId =
    ambiente["EVOLLI_RELEASE_ID"]?.trim() ||
    `v${versao}+${base.sha ?? momento.slice(0, 19).replace(/\D/g, "")}`;
  const publicadaEm =
    ambiente["EVOLLI_RELEASE_DATE"]?.trim() ||
    (NOVIDADES.find((n) => n.versao === versao)?.data ?? momento.slice(0, 10));
  if (!FORMA_DO_IDENTIFICADOR.test(releaseId)) {
    throw new Error(
      "EVOLLI_RELEASE_ID fora da forma (letras, dígitos e .+_-).",
    );
  }
  if (!FORMA_DA_DATA.test(publicadaEm)) {
    throw new Error("EVOLLI_RELEASE_DATE fora da forma AAAA-MM-DD.");
  }
  return { versao, releaseId, publicadaEm };
}

/** Publica `versao.json` ao lado do `index.html`. Só no build. */
export function arquivoDaVersao(release: ReleaseDoBundle): Plugin {
  return {
    name: "evolli-arquivo-da-versao",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "versao.json",
        source: JSON.stringify(release),
      });
    },
  };
}
