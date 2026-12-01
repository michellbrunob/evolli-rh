/**
 * T222 — as chamadas das Reuniões 1:1 (a tela usa o cliente real; os
 * testes, um falso).
 */
import * as api from "../../../api/reunioes1a1Client";
import { pdfDaReuniao } from "../../../api/pdfDesenvolvimentoClient";

export interface ServicoDas1a1 {
  readonly listar: typeof api.listarReunioes;
  readonly exportar: typeof api.exportarReunioes;
  readonly pessoas: typeof api.pessoasParaRegistrar;
  readonly preparo: typeof api.preparoDa1a1;
  readonly registrar: typeof api.registrarReuniao;
  readonly obter: typeof api.obterReuniao;
  readonly alterar: typeof api.alterarReuniao;
  readonly salvarNota: typeof api.salvarNotaPrivada;
  readonly excluir: typeof api.excluirReuniao;
  readonly concluirEntregavel: typeof api.concluirEntregavel;
  readonly reabrirEntregavel: typeof api.reabrirEntregavel;
  readonly alterarEntregavel: typeof api.alterarEntregavel;
  readonly excluirEntregavel: typeof api.excluirEntregavel;
  readonly comentarEntregavel: typeof api.comentarEntregavel;
  readonly historico: typeof api.historicoDe1a1;
  readonly gestores: typeof api.gestoresParaLembrar;
  readonly previa: typeof api.previaDoLembrete;
  readonly teste: typeof api.testeDoLembrete;
  readonly lembrar: typeof api.criarLembrete;
  /** T222 — o PDF da 1:1 (sem a nota privada). */
  readonly pdf: typeof pdfDaReuniao;
}

export const servicoDas1a1DoServidor: ServicoDas1a1 = {
  listar: api.listarReunioes,
  exportar: api.exportarReunioes,
  pessoas: api.pessoasParaRegistrar,
  preparo: api.preparoDa1a1,
  registrar: api.registrarReuniao,
  obter: api.obterReuniao,
  alterar: api.alterarReuniao,
  salvarNota: api.salvarNotaPrivada,
  excluir: api.excluirReuniao,
  concluirEntregavel: api.concluirEntregavel,
  reabrirEntregavel: api.reabrirEntregavel,
  alterarEntregavel: api.alterarEntregavel,
  excluirEntregavel: api.excluirEntregavel,
  comentarEntregavel: api.comentarEntregavel,
  historico: api.historicoDe1a1,
  gestores: api.gestoresParaLembrar,
  previa: api.previaDoLembrete,
  teste: api.testeDoLembrete,
  lembrar: api.criarLembrete,
  pdf: pdfDaReuniao,
};
