import { HttpException, HttpStatus } from "@nestjs/common";
import { CamposDoSuporteRecusados, RecusaDoSuporte } from "./regras-suporte";

/** T238 — os códigos fixos das recusas do Suporte. */
export type CodigoDoSuporte =
  | "campos_recusados"
  | "chamado_encerrado"
  | "situacao_igual"
  | "sem_pedido"
  | "expirado"
  | "link_invalido"
  | "equipe_nao_abre_chamado"
  | "anexo_vazio"
  | "anexo_grande_demais"
  | "anexo_formato_invalido"
  | "anexo_malformado"
  | "anexo_com_macro"
  | "anexo_reprovado_antivirus";

/**
 * T238 — recusa do Suporte: 422 com um código fixo e, quando houver, os
 * campos recusados (nome e motivo, de listas fechadas das regras). Nunca o
 * valor enviado.
 */
export class RecusaDoSuporteException extends HttpException {
  constructor(
    readonly codigo: CodigoDoSuporte,
    readonly campos: Readonly<Record<string, string>> = {},
  ) {
    super(codigo, HttpStatus.UNPROCESSABLE_ENTITY);
    this.name = "RecusaDoSuporteException";
  }
}

/** Roda a conferência pura e traduz as recusas dela para a resposta. */
export function conferir<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof CamposDoSuporteRecusados) {
      throw new RecusaDoSuporteException("campos_recusados", e.campos);
    }
    if (e instanceof RecusaDoSuporte) {
      throw new RecusaDoSuporteException(e.motivo as CodigoDoSuporte);
    }
    throw e;
  }
}
