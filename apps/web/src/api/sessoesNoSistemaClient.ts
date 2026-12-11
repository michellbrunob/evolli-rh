/**
 * T253 — Segurança › Sessões no sistema (só o master técnico):
 *
 *   GET    /v1/sistema/sessoes             sessões válidas, todas as empresas
 *   DELETE /v1/sistema/sessoes/:sessaoId   encerra a sessão de outra pessoa
 *
 * A primeira leitura de cada 5 min e todo encerramento vão para a trilha (no
 * servidor). Nunca há token, hash ou CSRF na resposta.
 */
import { clearCsrfToken, getCsrfToken, refreshCsrfToken } from "./csrfClient";

export interface SessaoNoSistemaApi {
  readonly id: string;
  readonly conta: {
    readonly id: string;
    readonly nome: string;
    readonly email: string;
    readonly perfil: string;
  };
  readonly empresa: { readonly id: string; readonly nome: string } | null;
  readonly iniciadaEm: string;
  readonly ultimaAtividadeEm: string;
  readonly expiraEm: string;
  readonly inativaHaSegundos: number;
  readonly online: boolean;
  readonly ip: string | null;
  readonly navegador: string | null;
  /** A sessão desta aba (não se encerra por esta tela). */
  readonly atual: boolean;
}

export interface PaginaDeSessoesApi {
  readonly items: readonly SessaoNoSistemaApi[];
  readonly total: number;
  readonly online: number;
  readonly page: number;
  readonly pageSize: number;
}

export class SessoesNoSistemaApiError extends Error {
  constructor(readonly status: number) {
    super("Erro na requisição.");
    this.name = "SessoesNoSistemaApiError";
  }
}

const BASE = "/v1/sistema/sessoes";

export async function listarSessoesNoSistema(
  pagina: number,
  tamanhoPagina: number,
  signal?: AbortSignal,
): Promise<PaginaDeSessoesApi> {
  const params = new URLSearchParams({
    page: String(pagina),
    pageSize: String(tamanhoPagina),
  });
  const res = await fetch(`${BASE}?${params.toString()}`, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) throw new SessoesNoSistemaApiError(res.status);
  return (await res.json()) as PaginaDeSessoesApi;
}

export async function encerrarSessaoNoSistema(sessaoId: string): Promise<void> {
  const token = getCsrfToken() ?? (await refreshCsrfToken());
  const res = await fetch(`${BASE}/${encodeURIComponent(sessaoId)}`, {
    method: "DELETE",
    credentials: "same-origin",
    headers: { Accept: "application/json", "x-csrf-token": token },
  });
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) throw new SessoesNoSistemaApiError(res.status);
}
