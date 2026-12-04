/**
 * T227 — os metadados PÚBLICOS da release em execução: versão, identificador
 * (versão + SHA curto) e data de publicação. É tudo o que `GET /v1/versao`
 * devolve, e o navegador compara só o identificador com o do bundle aberto.
 *
 * As fontes são variáveis de ambiente do processo, definidas pelo deploy.
 * Cada valor passa por uma forma fechada: fora dela vira `null`, nunca é
 * repassado. Sem identificador, o navegador não avisa nada — configuração
 * incompleta não pode gerar aviso falso de versão nova.
 *
 * Recebe só as três chaves e devolve só as três chaves: nenhuma outra
 * variável do ambiente (segredos, conexão do banco) passa por aqui.
 */
export interface ReleaseAtual {
  readonly versao: string | null;
  readonly releaseId: string | null;
  /** Data da publicação, `AAAA-MM-DD`. */
  readonly publicadaEm: string | null;
}

export interface FontesDaRelease {
  readonly APP_VERSION?: string | undefined;
  readonly EVOLLI_RELEASE_ID?: string | undefined;
  readonly EVOLLI_RELEASE_DATE?: string | undefined;
}

/** SemVer, com sufixo opcional de pré-lançamento (`1.0.0`, `1.1.0-rc.1`). */
const FORMA_DA_VERSAO = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[0-9A-Za-z.-]{1,32})?$/;
/** `v1.0.0+abc1234` e afins: letras, dígitos e `.+_-`, até 64 caracteres. */
const FORMA_DO_IDENTIFICADOR = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;
const FORMA_DA_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

function naForma(valor: string | undefined, forma: RegExp): string | null {
  if (typeof valor !== "string") return null;
  const limpo = valor.trim();
  return forma.test(limpo) ? limpo : null;
}

function dataValida(valor: string | undefined): string | null {
  const limpo = naForma(valor, FORMA_DA_DATA);
  if (limpo === null) return null;
  const data = new Date(`${limpo}T00:00:00Z`);
  // `2026-13-45` passa na forma, mas não é uma data do calendário.
  return !Number.isNaN(data.getTime()) &&
    data.toISOString().slice(0, 10) === limpo
    ? limpo
    : null;
}

export function releaseAtual(fontes: FontesDaRelease): ReleaseAtual {
  return {
    versao: naForma(fontes.APP_VERSION, FORMA_DA_VERSAO),
    releaseId: naForma(fontes.EVOLLI_RELEASE_ID, FORMA_DO_IDENTIFICADOR),
    publicadaEm: dataValida(fontes.EVOLLI_RELEASE_DATE),
  };
}
