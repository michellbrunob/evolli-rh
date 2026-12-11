/**
 * T250 — Segurança › Registros de auditoria (só o master técnico):
 *
 *   GET /v1/audit/acoes            ações fechadas com rótulo (filtro)
 *   GET /v1/audit/events           consulta paginada e filtrada
 *   GET /v1/audit/events/export    CSV com os mesmos filtros (até 10.000)
 *
 * Toda consulta e toda exportação vão, elas mesmas, para a trilha (no
 * servidor). O período sai em dias civis de Brasília: "de" desde 00:00 e
 * "até" até 23:59:59 do dia.
 */
import { clearCsrfToken } from "./csrfClient";

export type ResultadoDaAuditoria = "success" | "failure" | "denied";

export interface EventoDeAuditoriaApi {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorType: "user" | "system";
  readonly actorUserId: string | null;
  readonly actorSystemId: string | null;
  readonly actorRole: string | null;
  readonly actorNome: string | null;
  readonly companyId: string | null;
  readonly empresaNome: string | null;
  readonly action: string;
  readonly resource: string;
  readonly resourceId: string | null;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly result: ResultadoDaAuditoria;
  readonly requestId: string;
  readonly correlationId: string | null;
}

export interface PaginaDeEventosApi {
  readonly items: readonly EventoDeAuditoriaApi[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

export interface AcaoDeAuditoriaApi {
  readonly codigo: string;
  readonly rotulo: string;
}

export interface FiltrosDeAuditoria {
  /** Dia civil `AAAA-MM-DD`. */
  readonly de?: string;
  /** Dia civil `AAAA-MM-DD`. */
  readonly ate?: string;
  readonly actorUserId?: string;
  readonly action?: string;
  readonly companyId?: string;
  readonly colaboradorId?: string;
  readonly result?: ResultadoDaAuditoria;
}

export class AuditoriaApiError extends Error {
  constructor(readonly status: number) {
    super("Erro na requisição.");
    this.name = "AuditoriaApiError";
  }
}

/** Brasília não tem horário de verão desde 2019: sempre -03:00. */
const DESLOCAMENTO_DE_BRASILIA = "-03:00";

export function parametrosDosFiltros(
  filtros: FiltrosDeAuditoria,
): URLSearchParams {
  const params = new URLSearchParams();
  if (filtros.de) {
    params.set(
      "occurredFrom",
      `${filtros.de}T00:00:00${DESLOCAMENTO_DE_BRASILIA}`,
    );
  }
  if (filtros.ate) {
    params.set(
      "occurredTo",
      `${filtros.ate}T23:59:59.999${DESLOCAMENTO_DE_BRASILIA}`,
    );
  }
  if (filtros.actorUserId) params.set("actorUserId", filtros.actorUserId);
  if (filtros.action) params.set("action", filtros.action);
  if (filtros.companyId) params.set("companyId", filtros.companyId);
  if (filtros.colaboradorId) params.set("colaboradorId", filtros.colaboradorId);
  if (filtros.result) params.set("result", filtros.result);
  return params;
}

async function obter(caminho: string, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(caminho, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) throw new AuditoriaApiError(res.status);
  return res;
}

export async function listarAcoesDeAuditoria(
  signal?: AbortSignal,
): Promise<AcaoDeAuditoriaApi[]> {
  const res = await obter("/v1/audit/acoes", signal);
  return (await res.json()) as AcaoDeAuditoriaApi[];
}

export async function listarEventosDeAuditoria(
  filtros: FiltrosDeAuditoria,
  pagina: number,
  tamanhoPagina: number,
  signal?: AbortSignal,
): Promise<PaginaDeEventosApi> {
  const params = parametrosDosFiltros(filtros);
  params.set("page", String(pagina));
  params.set("pageSize", String(tamanhoPagina));
  const res = await obter(`/v1/audit/events?${params.toString()}`, signal);
  return (await res.json()) as PaginaDeEventosApi;
}

export async function exportarEventosDeAuditoria(
  filtros: FiltrosDeAuditoria,
): Promise<Blob> {
  const qs = parametrosDosFiltros(filtros).toString();
  const res = await fetch(`/v1/audit/events/export${qs ? `?${qs}` : ""}`, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "text/csv" },
  });
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) throw new AuditoriaApiError(res.status);
  return res.blob();
}
