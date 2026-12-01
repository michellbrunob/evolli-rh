/**
 * T223 — o relatório do ano em PDF do Dashboard, gerado no servidor:
 *
 *   GET /dashboard/relatorio-anual/previa?ano=   selos, páginas e o nome
 *   GET /dashboard/relatorio-anual.pdf?ano=      o arquivo (A4 deitado)
 *
 * Só RH, DP e o master técnico, na empresa ativa. Sem cache.
 */
import { ApiError } from "./colaboradoresClient";
import { clearCsrfToken } from "./csrfClient";

export type SeloDoCapitulo =
  | { readonly tipo: "completo"; readonly texto: string }
  | { readonly tipo: "parcial"; readonly texto: string }
  | { readonly tipo: "aguardando"; readonly texto: string }
  | {
      readonly tipo: "pesquisas";
      readonly aFazer: number;
      readonly texto: string;
    };

export interface PreviaDoRelatorioApi {
  readonly ano: number;
  readonly periodo: {
    readonly inicio: string;
    readonly fim: string;
    readonly ateHoje: boolean;
  };
  readonly empresa: { readonly nome: string; readonly cnpj: string | null };
  readonly capitulos: readonly {
    readonly numero: string;
    readonly titulo: string;
    readonly selo: SeloDoCapitulo;
    readonly paginaInicial: number;
    readonly paginaFinal: number;
  }[];
  readonly paginas: number;
  readonly nomeDoArquivo: string;
  readonly segundosEstimados: number;
}

export interface RelatorioBaixado {
  readonly blob: Blob;
  readonly nome: string;
  readonly paginas: number | null;
}

async function falha(res: Response): Promise<never> {
  if (res.status === 401) clearCsrfToken();
  const erro: unknown = await res.json().catch(() => ({}));
  throw new ApiError(res.status, "Erro na requisição.", erro);
}

export async function obterPreviaDoRelatorioAnual(
  ano: number,
  signal?: AbortSignal,
): Promise<PreviaDoRelatorioApi> {
  const res = await fetch(
    `/v1/dashboard/relatorio-anual/previa?ano=${encodeURIComponent(String(ano))}`,
    {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
      ...(signal ? { signal } : {}),
    },
  );
  if (!res.ok) return falha(res);
  return (await res.json()) as PreviaDoRelatorioApi;
}

/** O nome do arquivo pelo `Content-Disposition` (o UTF-8, se vier). */
function nomeDoDownload(disposicao: string | null, padrao: string): string {
  const original = /filename\*=UTF-8''([^;]+)/i.exec(disposicao ?? "")?.[1];
  if (original) {
    try {
      return decodeURIComponent(original.trim());
    } catch {
      // Malformado: fica o nome simples.
    }
  }
  return /filename="([^"]+)"/.exec(disposicao ?? "")?.[1] ?? padrao;
}

export async function baixarRelatorioAnual(
  ano: number,
  signal?: AbortSignal,
): Promise<RelatorioBaixado> {
  const res = await fetch(
    `/v1/dashboard/relatorio-anual.pdf?ano=${encodeURIComponent(String(ano))}`,
    {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/pdf" },
      ...(signal ? { signal } : {}),
    },
  );
  if (!res.ok) return falha(res);
  const paginas = Number(res.headers.get("x-evolli-paginas"));
  return {
    blob: await res.blob(),
    nome: nomeDoDownload(
      res.headers.get("content-disposition"),
      `relatorio-do-time-${ano}.pdf`,
    ),
    paginas: Number.isInteger(paginas) && paginas > 0 ? paginas : null,
  };
}
