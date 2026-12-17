/**
 * T242 (R-227) — as exportações geradas no navegador (planilha, PDF, CSV ou
 * impressão). Lista fechada: o tipo vira a etiqueta do recurso na trilha
 * (`exportacao_<tipo>`), nunca texto livre.
 */
export const TIPOS_DE_EXPORTACAO = [
  "beneficios",
  "calendario",
  "colaboradores",
  "dashboard",
  "dashboard_time",
  "escala",
  "ficha_do_candidato",
  "ficha_do_colaborador",
  // T258 — a planilha da folha (prévia ou fechada) da competência.
  "folha_de_pagamento",
  "indicadores_da_vaga",
  "indicadores_de_pdi",
  "lista_de_1a1",
  "lista_de_pdis",
  "plano_nr1",
  "quadro_de_colaboradores",
  "resultados_da_avaliacao",
  "resultados_de_pesquisa",
] as const;

export type TipoDeExportacao = (typeof TIPOS_DE_EXPORTACAO)[number];

/** As exportações geradas no servidor, registradas pela própria rota. */
export type ExportacaoDoServidor = "pdi_pdf" | "pdis_pdf" | "reuniao_1a1_pdf";

export type ExportacaoAuditResource = `exportacao_${
  TipoDeExportacao | ExportacaoDoServidor}`;
