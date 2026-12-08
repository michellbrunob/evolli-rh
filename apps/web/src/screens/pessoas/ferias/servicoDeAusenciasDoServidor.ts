/**
 * T215 — as chamadas reais da aba Férias e ausências: o cliente
 * `ausenciasClient` e, para escolher quem se ausenta, a listagem de
 * Colaboradores (só quem está ativo, pela busca de sempre).
 */
import {
  alterarAusencia,
  aprovarAusencia,
  cancelarAusencia,
  enviarAnexoDaAusencia,
  excluirAusencia,
  listarAusencias,
  obterAusencia,
  obterAnexoDaAusencia,
  removerAnexoDaAusencia,
  recusarAusencia,
  registrarAusencia,
  registrarReinicio,
  removerReinicio,
  simularAusencia,
  simularReinicio,
  sugerirAusencia,
} from "../../../api/ausenciasClient";
import { listarColaboradores } from "../../../api/colaboradoresClient";
import type { ServicoDeAusencias } from "./tiposAusencia";

export const servicoDeAusenciasDoServidor: ServicoDeAusencias = {
  listar: (consulta) => listarAusencias(consulta),
  obter: (id) => obterAusencia(id),
  registrar: (nova) => registrarAusencia(nova),
  simular: (consulta) => simularAusencia(consulta),
  aprovar: (id, mensagem, comunicar) =>
    aprovarAusencia(id, mensagem, comunicar),
  sugerir: (id, sugestao) => sugerirAusencia(id, sugestao),
  recusar: (id, motivo, comunicar) => recusarAusencia(id, motivo, comunicar),
  cancelar: (id) => cancelarAusencia(id),
  alterar: (id, alteracao) => alterarAusencia(id, alteracao),
  excluir: (id) => excluirAusencia(id),
  simularReinicio: (colaboradorId, proposta) =>
    simularReinicio(colaboradorId, proposta),
  registrarReinicio: (colaboradorId, dto) =>
    registrarReinicio(colaboradorId, dto),
  removerReinicio: (colaboradorId, reinicioId) =>
    removerReinicio(colaboradorId, reinicioId),
  enviarAnexo: async (id, arquivo) => {
    await enviarAnexoDaAusencia(id, arquivo);
  },
  removerAnexo: (id) => removerAnexoDaAusencia(id),
  baixarAnexo: (id) => obterAnexoDaAusencia(id),
  buscarPessoas: async (termo, opcoes) => {
    const resp = await listarColaboradores(
      {
        pagina: 1,
        tamanhoPagina: 20,
        grupo: "ativos",
        ...(termo ? { busca: termo } : {}),
      },
      opcoes?.signal ? { signal: opcoes.signal } : undefined,
    );
    return resp.itens.map((c) => ({
      id: c.id,
      nome: c.nome,
      cargo:
        c.vinculos.find((v) => v.situacao === "ativo")?.lotacaoVigente?.cargo
          ?.nome ?? null,
    }));
  },
};
