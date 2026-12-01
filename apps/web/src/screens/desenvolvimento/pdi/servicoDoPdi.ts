/**
 * T218 — o que o assistente e a página do PDI pedem ao servidor, num objeto
 * só (os testes trocam por dublês). O padrão usa os clientes reais.
 */
import * as pdi from "../../../api/pdiClient";
import {
  arquivarPdi,
  desarquivarPdi,
  duplicarPdi,
  excluirPdi,
} from "../../../api/listaDePdisClient";
import {
  criarModeloDePdi,
  listarModelosDePdi,
} from "../../../api/modelosDePdiClient";
import { listarCargos } from "../../../api/cargoClient";
import {
  buscarColaborador,
  listarColaboradores,
} from "../../../api/colaboradoresClient";
import { consultarContratoDoColaborador } from "../../../api/edicaoColaboradorClient";
import { pdfDoPdi } from "../../../api/pdfDesenvolvimentoClient";

export interface PessoaDaLista {
  readonly id: string;
  readonly nome: string;
  /** P3-02: "cargo · departamento" da lotação vigente (pessoas). */
  readonly descricao?: string | null;
}

/** P3-02: quantos resultados cada busca traz (a busca alcança todos). */
export const TAMANHO_DA_BUSCA = 20;

export interface ServicoDoPdi {
  readonly obterPdi: typeof pdi.obterPdi;
  readonly criarPdi: typeof pdi.criarPdi;
  readonly alterarPdi: typeof pdi.alterarPdi;
  readonly gravarPlano: typeof pdi.gravarPlano;
  readonly ativarPdi: typeof pdi.ativarPdi;
  readonly excluirPdi: (pdiId: string) => Promise<void>;
  /** T222 — o PDF do PDI (sem a nota privada). */
  readonly pdfDoPdi?: typeof pdfDoPdi;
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
  /** Revisão T222: o arquivado volta ao estado anterior. */
  readonly desarquivarPdi?: (pdiId: string) => Promise<pdi.PdiDetalhe>;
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
  /**
   * P3-02: pessoas com vínculo ativo na empresa pela busca no servidor
   * (colaborador e gestor), com o cargo · departamento.
   */
  readonly buscarPessoasAtivas: (busca: string) => Promise<PessoaDaLista[]>;
  /** P3-02: cargos ativos da empresa pela busca no servidor (cargo-alvo). */
  readonly buscarCargosAtivos: (busca: string) => Promise<PessoaDaLista[]>;
  /** O gestor direto do cadastro da pessoa, se houver. */
  readonly gestorDireto: (
    colaboradorId: string,
  ) => Promise<PessoaDaLista | null>;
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
  desarquivarPdi: (pdiId) => desarquivarPdi(pdiId) as Promise<pdi.PdiDetalhe>,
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
  async buscarPessoasAtivas(busca) {
    const r = await listarColaboradores({
      grupo: "ativos",
      ...(busca ? { busca } : {}),
      tamanhoPagina: TAMANHO_DA_BUSCA,
    });
    return r.itens
      .map((c) => {
        const lotacao =
          c.vinculos.find((v) => v.situacao === "ativo")?.lotacaoVigente ??
          null;
        const partes = [lotacao?.cargo?.nome, lotacao?.departamento?.nome]
          .filter((x): x is string => Boolean(x))
          .join(" · ");
        return { id: c.id, nome: c.nome, descricao: partes || null };
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  },
  async buscarCargosAtivos(busca) {
    const r = await listarCargos({
      status: "ativo",
      ...(busca ? { busca } : {}),
      tamanhoPagina: TAMANHO_DA_BUSCA,
    });
    return r.itens
      .map((c) => ({ id: c.id, nome: c.nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  },
  async gestorDireto(colaboradorId) {
    try {
      const c = await consultarContratoDoColaborador(colaboradorId);
      const id = c.contrato.gestorDiretoId ?? null;
      if (!id) return null;
      const g = await buscarColaborador(id).catch(() => null);
      return { id, nome: g?.nome ?? "" };
    } catch {
      return null;
    }
  },
};
