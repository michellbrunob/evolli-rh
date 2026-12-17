/**
 * T247 (AJ-03) — nova tentativa para consultas de leitura.
 *
 * Na homologação, o banco às vezes demora a responder e a API devolve 5xx.
 * Uma consulta só de leitura pode ser repetida sem risco: depois de cada
 * falha passageira (5xx, 429 ou falha de rede), espera um pouco e tenta de
 * novo; recusa do próprio pedido (4xx) não se repete.
 */

/** Esperas entre as tentativas, em ms (3 tentativas ao todo). */
export const ESPERAS_PADRAO: readonly number[] = [400, 1200];

/** 5xx, 429 ou falha de rede (`fetch` rejeita com `TypeError`). */
export function falhaPassageira(erro: unknown): boolean {
  if (erro instanceof TypeError) return true;
  const status = (erro as { status?: unknown } | null)?.status;
  return typeof status === "number" && (status >= 500 || status === 429);
}

const esperar = (ms: number) =>
  new Promise<void>((resolver) => setTimeout(resolver, ms));

export async function comNovaTentativa<T>(
  chamada: () => Promise<T>,
  esperas: readonly number[] = ESPERAS_PADRAO,
): Promise<T> {
  for (let tentativa = 0; ; tentativa += 1) {
    try {
      return await chamada();
    } catch (erro) {
      const espera = esperas[tentativa];
      if (espera === undefined || !falhaPassageira(erro)) throw erro;
      await esperar(espera);
    }
  }
}
