/**
 * T218 — as chamadas do módulo Desenvolvimento (o shell liga o cliente real;
 * os testes, um falso).
 */
import * as lista from "../../api/listaDePdisClient";
import { enviarLembreteDoPdi, pausarPdi } from "../../api/pdiClient";
import * as modelos from "../../api/modelosDePdiClient";
import { pdfDosPdis } from "../../api/pdfDesenvolvimentoClient";
import { listarColaboradores } from "../../api/colaboradoresClient";
import { listarDepartamentos } from "../../api/organizacaoClient";

export interface OpcaoSimples {
  readonly id: string;
  readonly nome: string;
}

export interface ServicoDeDesenvolvimento {
  readonly listarPdis: typeof lista.listarPdis;
  readonly duplicarPdi: typeof lista.duplicarPdi;
  readonly arquivarPdi: typeof lista.arquivarPdi;
  /** Revisão T222 — desarquivar e retomar pelo ⋯ da linha. */
  readonly desarquivarPdi?: typeof lista.desarquivarPdi;
  readonly retomarPdi?: typeof lista.retomarPdiDaLista;
  /** Pausar em massa pela barra da seleção (motivo único para todos). */
  readonly pausarPdi: (
    pdiId: string,
    entrada: { motivo: string; retomadaPrevista: string | null },
  ) => Promise<unknown>;
  readonly excluirPdi: typeof lista.excluirPdi;
  /** P2-04: o "Excel da lista" (PDIs, pontos e entregáveis filtrados). */
  readonly exportarPdis: typeof lista.exportarPdis;
  /** P2-07: cancelar o PDI da linha (o rascunho também). */
  readonly cancelarPdi: typeof lista.cancelarPdiDaLista;
  readonly listarModelos: typeof modelos.listarModelosDePdi;
  readonly obterModelo: typeof modelos.obterModeloDePdi;
  readonly criarModelo: typeof modelos.criarModeloDePdi;
  readonly alterarModelo: typeof modelos.alterarModeloDePdi;
  readonly arquivarModelo: typeof modelos.arquivarModeloDePdi;
  readonly duplicarModelo: typeof modelos.duplicarModeloDePdi;
  /** Departamentos ativos da empresa (filtro da lista). */
  readonly listarDepartamentos: () => Promise<readonly OpcaoSimples[]>;
  /** Pessoas com vínculo ativo, pela busca (duplicar para outra pessoa). */
  readonly buscarAtivos: (busca: string) => Promise<readonly OpcaoSimples[]>;
  /** T221 — R-10: lembrete por e-mail (sem ele, o cliente real). */
  readonly enviarLembrete?: typeof enviarLembreteDoPdi;
  /** T222 — PDF dos PDIs (sem ele, o cliente real). */
  readonly pdfDosPdis?: typeof pdfDosPdis;
}

export const servicoDeDesenvolvimentoDoServidor: ServicoDeDesenvolvimento = {
  listarPdis: lista.listarPdis,
  duplicarPdi: lista.duplicarPdi,
  arquivarPdi: lista.arquivarPdi,
  desarquivarPdi: lista.desarquivarPdi,
  retomarPdi: lista.retomarPdiDaLista,
  pausarPdi: (pdiId, entrada) => pausarPdi(pdiId, entrada),
  enviarLembrete: enviarLembreteDoPdi,
  pdfDosPdis,
  excluirPdi: lista.excluirPdi,
  exportarPdis: lista.exportarPdis,
  cancelarPdi: lista.cancelarPdiDaLista,
  listarModelos: modelos.listarModelosDePdi,
  obterModelo: modelos.obterModeloDePdi,
  criarModelo: modelos.criarModeloDePdi,
  alterarModelo: modelos.alterarModeloDePdi,
  arquivarModelo: modelos.arquivarModeloDePdi,
  duplicarModelo: modelos.duplicarModeloDePdi,
  listarDepartamentos: async () => {
    const r = await listarDepartamentos({
      tamanhoPagina: 100,
      status: "ativo",
    });
    return r.itens
      .map((d) => ({ id: d.id, nome: d.nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  },
  buscarAtivos: async (busca) => {
    const r = await listarColaboradores({
      situacao: "ativo",
      situacaoVinculo: "ativo",
      busca,
      tamanhoPagina: 20,
    });
    return r.itens.map((c) => ({ id: c.id, nome: c.nome }));
  },
};
