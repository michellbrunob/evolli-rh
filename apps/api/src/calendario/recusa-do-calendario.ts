import { HttpException, HttpStatus } from "@nestjs/common";
import type { ErroDoEvento } from "./regras-evento";

/**
 * T234 — recusas do Calendário do RH com código estável (lista fechada) e
 * uma mensagem própria em português, para a tela mostrar como está. Os
 * campos recusados levam o caminho e a mensagem fixa — nunca o valor
 * enviado, nome ou dado de outra pessoa.
 */
export type CodigoDoCalendario =
  | "dados_invalidos"
  | "periodo_invalido"
  | "so_o_autor"
  | "nao_se_repete"
  | "data_fora_da_serie"
  | "divisao_no_inicio"
  | "nao_e_tarefa"
  | "mural_limite"
  | "mural_desligado"
  | "nao_e_evento_do_mural";

const STATUS: Record<CodigoDoCalendario, HttpStatus> = {
  dados_invalidos: HttpStatus.UNPROCESSABLE_ENTITY,
  periodo_invalido: HttpStatus.UNPROCESSABLE_ENTITY,
  so_o_autor: HttpStatus.FORBIDDEN,
  nao_se_repete: HttpStatus.CONFLICT,
  data_fora_da_serie: HttpStatus.UNPROCESSABLE_ENTITY,
  divisao_no_inicio: HttpStatus.UNPROCESSABLE_ENTITY,
  nao_e_tarefa: HttpStatus.CONFLICT,
  mural_limite: HttpStatus.CONFLICT,
  mural_desligado: HttpStatus.CONFLICT,
  nao_e_evento_do_mural: HttpStatus.CONFLICT,
};

export const MENSAGEM_DO_CODIGO: Record<CodigoDoCalendario, string> = {
  dados_invalidos: "Revise os campos destacados.",
  periodo_invalido: "Escolha um período válido de até 62 dias.",
  so_o_autor: "Só quem criou o evento pode mudá-lo.",
  nao_se_repete: "Este evento não se repete.",
  data_fora_da_serie: "Esta data não faz parte da repetição.",
  divisao_no_inicio:
    "A partir da primeira data, edite a série toda em vez de dividir.",
  nao_e_tarefa: "Só tarefas podem ser concluídas.",
  mural_limite:
    "O Mural já tem 20 eventos futuros. Exclua um deles ou salve para a Equipe de RH.",
  mural_desligado: "O Mural do Portal não está disponível para esta empresa.",
  nao_e_evento_do_mural: "Esta publicação do Mural não é um evento.",
};

export class RecusaDoCalendarioException extends HttpException {
  readonly mensagem: string;

  constructor(
    readonly codigo: CodigoDoCalendario,
    readonly campos: readonly ErroDoEvento[] = [],
  ) {
    super(codigo, STATUS[codigo]);
    this.name = "RecusaDoCalendarioException";
    this.mensagem = MENSAGEM_DO_CODIGO[codigo];
  }
}

/** Recusa com os campos, se a conferência pura apontou algum. */
export function recusarCampos(erros: readonly ErroDoEvento[]): never {
  throw new RecusaDoCalendarioException("dados_invalidos", erros);
}
