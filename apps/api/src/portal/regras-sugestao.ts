/**
 * T224 — resposta da pessoa à "sugestão de outras datas" (T215), pelo Portal.
 *
 * Regra: só o pedido que a própria pessoa fez, em "Ajuste sugerido" e com o
 * período sugerido gravado, aceita resposta.
 * - Aceitar: o pedido passa a usar as datas sugeridas, a sugestão sai e ele
 *   volta à fila do RH ("aguardando_rh"), que executa a decisão — quem
 *   sugeriu (gestor ou RH) já concordou com o período.
 * - Recusar: o pedido é cancelado (o saldo volta); a sugestão e a mensagem
 *   ficam no registro. Para outras datas, a pessoa faz um pedido novo.
 */
export type RespostaASugestao = "aceitar" | "recusar";

export interface PedidoComSugestao {
  readonly status: string;
  readonly sugestaoInicio: string | null;
  readonly sugestaoFim: string | null;
  readonly pedidoPelaPessoa: boolean;
}

export type DestinoDaResposta =
  | {
      readonly status: "aguardando_rh";
      readonly inicio: string;
      readonly fim: string;
    }
  | { readonly status: "cancelada" };

/** O destino do pedido, ou `null` quando não há sugestão a responder. */
export function destinoDaResposta(
  pedido: PedidoComSugestao,
  resposta: RespostaASugestao,
): DestinoDaResposta | null {
  if (
    !pedido.pedidoPelaPessoa ||
    pedido.status !== "ajuste_sugerido" ||
    !pedido.sugestaoInicio ||
    !pedido.sugestaoFim
  ) {
    return null;
  }
  return resposta === "aceitar"
    ? {
        status: "aguardando_rh",
        inicio: pedido.sugestaoInicio,
        fim: pedido.sugestaoFim,
      }
    : { status: "cancelada" };
}
