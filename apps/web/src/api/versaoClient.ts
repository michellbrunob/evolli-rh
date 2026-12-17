/**
 * T227/T261 — `versao.json`: a release publicada no servidor. O build grava o
 * arquivo com o mesmo valor que põe no código, então publicar já basta: nada
 * a configurar e nada a reiniciar.
 *
 * Nunca lança e nunca mostra erro: falha de rede, status diferente de 200 ou
 * resposta fora da forma viram `null`, e o aviso de versão nova simplesmente
 * não aparece. `no-store` para o cache do navegador não esconder uma
 * publicação nova. Sem corpo, sem query e sem CSRF (é leitura pública).
 */
export interface ReleaseDoServidor {
  readonly versao: string | null;
  readonly releaseId: string | null;
  readonly publicadaEm: string | null;
}

function textoOuNulo(valor: unknown): string | null | undefined {
  if (valor === null) return null;
  return typeof valor === "string" && valor.length <= 64 ? valor : undefined;
}

/** A resposta só vale com as três chaves como texto curto ou `null`. */
export function lerReleaseDoServidor(corpo: unknown): ReleaseDoServidor | null {
  if (typeof corpo !== "object" || corpo === null) return null;
  const bruto = corpo as Record<string, unknown>;
  const versao = textoOuNulo(bruto["versao"]);
  const releaseId = textoOuNulo(bruto["releaseId"]);
  const publicadaEm = textoOuNulo(bruto["publicadaEm"]);
  if (
    versao === undefined ||
    releaseId === undefined ||
    publicadaEm === undefined
  ) {
    return null;
  }
  return { versao, releaseId, publicadaEm };
}

export async function buscarReleaseDoServidor(): Promise<ReleaseDoServidor | null> {
  try {
    const res = await fetch("/versao.json", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    if (res.status !== 200) return null;
    return lerReleaseDoServidor(await res.json());
  } catch {
    return null;
  }
}
