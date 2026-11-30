/**
 * T218 — o que o assistente e a página do PDI pedem ao servidor, num objeto
 * só (os testes trocam por dublês). O padrão usa os clientes reais.
 */
import * as pdi from "../../../api/pdiClient";
import {
  arquivarPdi,
  duplicarPdi,
  excluirPdi,
} from "../../../api/listaDePdisClient";
import {
  criarModeloDePdi,
  listarModelosDePdi,
} from "../../../api/modelosDePdiClient";
import { listarCargos } from "../../../api/cargoClient";
import { listarColaboradores } from "../../../api/colaboradoresClient";
import { consultarContratoDoColaborador } from "../../../api/edicaoColaboradorClient";

export interface PessoaDaLista {
  readonly id: string;
  readonly nome: string;
}

export interface ServicoDoPdi {
  readonly obterPdi: typeof pdi.obterPdi;
  readonly criarPdi: typeof pdi.criarPdi;
  readonly alterarPdi: typeof pdi.alterarPdi;
  readonly gravarPlano: typeof pdi.gravarPlano;
  readonly ativarPdi: typeof pdi.ativarPdi;
  readonly excluirPdi: (pdiId: string) => Promise<void>;
  readonly agendaPrevia: typeof pdi.agendaPrevia;
  readonly pdisDoColaborador: typeof pdi.pdisDoColaborador;
  readonly listarModelosDePdi: () => Promise<pdi.ResumoDoModelo[]>;
  /** "Salvar como modelo" na revisão: um modelo da empresa com o plano. */
  readonly criarModeloDePdi: (
    corpo: Parameters<typeof criarModeloDePdi>[0],
  ) => Promise<{ id: string; nome: string }>;
  readonly pausarPdi: typeof pdi.pausarPdi;
  readonly retomarPdi: typeof pdi.retomarPdi;
  readonly concluirPdi: typeof pdi.concluirPdi;
  readonly cancelarPdi: typeof pdi.cancelarPdi;
  readonly arquivarPdi: (pdiId: string) => Promise<pdi.PdiDetalhe>;
  readonly duplicarPdi: (
    pdiId: string,
    colaboradorId: string,
  ) => Promise<{ id: string }>;
  readonly mudarEntregavel: typeof pdi.mudarEntregavel;
  readonly pedirAjuste: typeof pdi.pedirAjuste;
  readonly comentariosDoEntregavel: typeof pdi.comentariosDoEntregavel;
  readonly comentarEntregavel: typeof pdi.comentarEntregavel;
  readonly registrarConversa: typeof pdi.registrarConversa;
  readonly agendarConversa: typeof pdi.agendarConversa;
  readonly alterarConversa: typeof pdi.alterarConversa;
  readonly removerConversa: typeof pdi.removerConversa;
  readonly anexosDoPdi: typeof pdi.anexosDoPdi;
  readonly anexarArquivo: typeof pdi.anexarArquivo;
  readonly anexarLink: typeof pdi.anexarLink;
  readonly removerAnexo: typeof pdi.removerAnexo;
  readonly eventosDoPdi: typeof pdi.eventosDoPdi;
  /** Pessoas com vínculo ativo na empresa (colaborador e gestor). */
  readonly listarPessoasAtivas: () => Promise<PessoaDaLista[]>;
  /** Cargos ativos da empresa (cargo-alvo). */
  readonly listarCargosAtivos: () => Promise<PessoaDaLista[]>;
  /** O gestor direto do cadastro da pessoa, se houver. */
  readonly gestorDireto: (colaboradorId: string) => Promise<string | null>;
}

export const servicoDoPdiDoServidor: ServicoDoPdi = {
  obterPdi: pdi.obterPdi,
  criarPdi: pdi.criarPdi,
  alterarPdi: pdi.alterarPdi,
  gravarPlano: pdi.gravarPlano,
  ativarPdi: pdi.ativarPdi,
  excluirPdi,
  agendaPrevia: pdi.agendaPrevia,
  pdisDoColaborador: pdi.pdisDoColaborador,
  listarModelosDePdi: () => listarModelosDePdi("todos"),
  criarModeloDePdi,
  pausarPdi: pdi.pausarPdi,
  retomarPdi: pdi.retomarPdi,
  concluirPdi: pdi.concluirPdi,
  cancelarPdi: pdi.cancelarPdi,
  // A API devolve o detalhe do PDI arquivado (apêndice B.5).
  arquivarPdi: (pdiId) => arquivarPdi(pdiId) as Promise<pdi.PdiDetalhe>,
  duplicarPdi,
  mudarEntregavel: pdi.mudarEntregavel,
  pedirAjuste: pdi.pedirAjuste,
  comentariosDoEntregavel: pdi.comentariosDoEntregavel,
  comentarEntregavel: pdi.comentarEntregavel,
  registrarConversa: pdi.registrarConversa,
  agendarConversa: pdi.agendarConversa,
  alterarConversa: pdi.alterarConversa,
  removerConversa: pdi.removerConversa,
  anexosDoPdi: pdi.anexosDoPdi,
  anexarArquivo: pdi.anexarArquivo,
  anexarLink: pdi.anexarLink,
  removerAnexo: pdi.removerAnexo,
  eventosDoPdi: pdi.eventosDoPdi,
  async listarPessoasAtivas() {
    const r = await listarColaboradores({
      grupo: "ativos",
      tamanhoPagina: 100,
    });
    return r.itens
      .map((c) => ({ id: c.id, nome: c.nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  },
  async listarCargosAtivos() {
    const r = await listarCargos({ status: "ativo", tamanhoPagina: 100 });
    return r.itens
      .map((c) => ({ id: c.id, nome: c.nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  },
  async gestorDireto(colaboradorId) {
    try {
      const c = await consultarContratoDoColaborador(colaboradorId);
      return c.contrato.gestorDiretoId ?? null;
    } catch {
      return null;
    }
  },
};
