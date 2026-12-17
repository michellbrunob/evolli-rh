/**
 * T242 (R-227) — toda exportação gerada no navegador (planilha, PDF, CSV ou
 * impressão) é registrada na trilha ANTES de o arquivo sair. Sem o registro,
 * a tela não exporta e avisa.
 */
import { clearCsrfToken, getCsrfToken, refreshCsrfToken } from "./csrfClient";

/** A mesma lista fechada da API (`TIPOS_DE_EXPORTACAO`). */
export type TipoDeExportacao =
  | "beneficios"
  | "calendario"
  | "colaboradores"
  | "dashboard"
  | "dashboard_time"
  | "escala"
  | "ficha_do_candidato"
  | "ficha_do_colaborador"
  | "folha_de_pagamento"
  | "indicadores_da_vaga"
  | "indicadores_de_pdi"
  | "lista_de_1a1"
  | "lista_de_pdis"
  | "plano_nr1"
  | "quadro_de_colaboradores"
  | "resultados_da_avaliacao"
  | "resultados_de_pesquisa";

export class ExportacaoNaoRegistrada extends Error {
  constructor(readonly status: number) {
    super("A exportação não pôde ser registrada.");
    this.name = "ExportacaoNaoRegistrada";
  }
}

export async function registrarExportacao(
  tipo: TipoDeExportacao,
  recursoId?: string,
): Promise<void> {
  const token = getCsrfToken() ?? (await refreshCsrfToken());
  const res = await fetch("/v1/exportacoes", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "x-csrf-token": token,
    },
    body: JSON.stringify(recursoId ? { tipo, recursoId } : { tipo }),
  });
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) throw new ExportacaoNaoRegistrada(res.status);
}

/** A mensagem padrão quando a exportação não pôde ser registrada. */
export const MENSAGEM_EXPORTACAO_NAO_REGISTRADA =
  "Não foi possível exportar agora. Tente de novo.";
