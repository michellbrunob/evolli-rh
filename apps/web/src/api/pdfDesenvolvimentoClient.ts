/**
 * T222 — o PDF do PDI e da 1:1, gerado no servidor (sem a nota privada):
 *
 *   GET /pdis/:id/pdf            um PDI
 *   GET /pdis/pdf?ids=a,b        os PDIs selecionados (um por página)
 *   GET /reunioes-1a1/:id/pdf    uma 1:1
 *
 * O arquivo vem em memória e o navegador baixa (`baixarArquivo`).
 */
import { ApiError } from "./colaboradoresClient";
import { clearCsrfToken } from "./csrfClient";

export interface ArquivoPdf {
  readonly blob: Blob;
  readonly nome: string;
}

export async function baixarPdf(
  rota: string,
  padrao: string,
): Promise<ArquivoPdf> {
  const res = await fetch(`/v1${rota}`, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/pdf" },
  });
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) {
    const erro: unknown = await res.json().catch(() => ({}));
    throw new ApiError(res.status, "Erro na requisição.", erro);
  }
  const nome =
    /filename="([^"]+)"/.exec(
      res.headers.get("content-disposition") ?? "",
    )?.[1] ?? padrao;
  return { blob: await res.blob(), nome };
}

const id = encodeURIComponent;

export const pdfDoPdi = (pdiId: string) =>
  baixarPdf(`/pdis/${id(pdiId)}/pdf`, "pdi.pdf");

export const pdfDosPdis = (ids: readonly string[]) =>
  baixarPdf(`/pdis/pdf?ids=${ids.map(id).join(",")}`, "pdis.pdf");

export const pdfDaReuniao = (reuniaoId: string) =>
  baixarPdf(`/reunioes-1a1/${id(reuniaoId)}/pdf`, "reuniao-1a1.pdf");
