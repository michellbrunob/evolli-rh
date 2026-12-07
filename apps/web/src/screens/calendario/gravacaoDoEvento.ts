/**
 * T234 (R-10 a R-14) — leva cada pedido da tela à chamada certa do
 * servidor e diz o aviso de sucesso. A decisão do que pedir fica em
 * `regrasDoEvento` (pura); aqui só o envio.
 */
import type { ClienteDoCalendario } from "../../api/calendarioClient";
import type { PedidoDoCalendario } from "./regrasDoEvento";

export async function executarPedido(
  cliente: ClienteDoCalendario,
  pedido: PedidoDoCalendario,
): Promise<void> {
  switch (pedido.acao) {
    case "criar":
      await cliente.criarEvento(pedido.corpo);
      return;
    case "editar-serie":
      await cliente.editarEvento(pedido.id, pedido.corpo);
      return;
    case "ocorrencia":
      await cliente.salvarOcorrencia(
        pedido.id,
        pedido.dataOcorrencia,
        pedido.corpo,
      );
      return;
    case "dividir":
      await cliente.dividirSerie(pedido.id, pedido.corpo);
      return;
    case "excluir":
      await cliente.excluirEvento(pedido.id);
      return;
    case "publicar":
      await cliente.publicarNoMural(pedido.corpo);
      return;
    case "editar-mural":
      await cliente.editarNoMural(pedido.publicacaoId, pedido.corpo);
      return;
    case "excluir-do-mural":
      await cliente.excluirDoMural(pedido.publicacaoId);
      return;
  }
}

/** O título do aviso de sucesso de cada pedido. */
export function avisoDoPedido(pedido: PedidoDoCalendario): string {
  switch (pedido.acao) {
    case "criar":
      return pedido.corpo.tipo === "tarefa"
        ? "Tarefa criada."
        : "Evento criado.";
    case "publicar":
      return "Evento publicado no Mural do Portal.";
    case "editar-mural":
      return "Evento do Mural salvo.";
    case "excluir-do-mural":
      return "Evento excluído do Mural.";
    case "excluir":
      return "Evento excluído.";
    case "dividir":
      return "Mudança salva desta data em diante.";
    case "ocorrencia":
      if (pedido.corpo.cancelada) return "Data excluída da série.";
      if (pedido.corpo.concluida !== undefined) {
        return pedido.corpo.concluida
          ? "Tarefa concluída nesta data."
          : "Tarefa reaberta nesta data.";
      }
      return "Mudança salva só nesta data.";
    case "editar-serie":
      if (pedido.corpo.concluida !== undefined) {
        return pedido.corpo.concluida
          ? "Tarefa concluída."
          : "Tarefa reaberta.";
      }
      if (pedido.corpo.titulo === undefined && pedido.corpo.recorrencia) {
        return "Datas excluídas desta em diante.";
      }
      return "Evento salvo.";
  }
}
