import { HttpException, HttpStatus } from "@nestjs/common";

/**
 * T258 — recusas da Folha de Pagamento com código estável (lista fechada) e
 * mensagem própria em português. Os campos levam só o nome e o motivo
 * (listas fechadas) — nunca o valor enviado, nome ou dado de outra pessoa.
 */
export type CodigoDaFolha =
  | "dados_invalidos"
  | "folha_mudou"
  | "folha_travada"
  | "situacao_invalida"
  | "fechamento_bloqueado"
  | "falta_ciencia"
  | "codigo_em_uso"
  | "rubrica_do_sistema"
  | "rubrica_automatica"
  | "ja_lancado"
  | "fora_da_competencia"
  | "ja_na_folha";

export type MotivoDoCampoDaFolha =
  | "obrigatorio"
  | "invalido"
  | "fora_do_limite"
  | "indisponivel"
  | "antes_do_fechamento";

export interface CampoDaFolha {
  campo: string;
  motivo: MotivoDoCampoDaFolha;
}

const STATUS: Record<CodigoDaFolha, HttpStatus> = {
  dados_invalidos: HttpStatus.UNPROCESSABLE_ENTITY,
  folha_mudou: HttpStatus.CONFLICT,
  folha_travada: HttpStatus.CONFLICT,
  situacao_invalida: HttpStatus.CONFLICT,
  fechamento_bloqueado: HttpStatus.CONFLICT,
  falta_ciencia: HttpStatus.UNPROCESSABLE_ENTITY,
  codigo_em_uso: HttpStatus.CONFLICT,
  rubrica_do_sistema: HttpStatus.CONFLICT,
  rubrica_automatica: HttpStatus.CONFLICT,
  ja_lancado: HttpStatus.CONFLICT,
  fora_da_competencia: HttpStatus.UNPROCESSABLE_ENTITY,
  ja_na_folha: HttpStatus.CONFLICT,
};

export const MENSAGEM_DA_FOLHA: Record<CodigoDaFolha, string> = {
  dados_invalidos: "Revise os campos destacados.",
  folha_mudou:
    "A folha mudou depois que você abriu esta tela. Recarregue e confira antes de continuar.",
  folha_travada:
    "A folha está em conferência ou fechada. Volte para ajustes ou reabra para corrigir.",
  situacao_invalida: "Esta ação não vale para a situação atual da folha.",
  fechamento_bloqueado:
    "Há pendências que impedem o fechamento. Corrija-as e tente de novo.",
  falta_ciencia: "Confirme que conferiu os alertas antes de fechar.",
  codigo_em_uso: "Já existe uma rubrica com este código.",
  rubrica_do_sistema: "As rubricas do sistema não podem ser alteradas.",
  rubrica_automatica:
    "Esta rubrica é preenchida pelo cadastro ou por Benefícios. Ajuste o lançamento que já existe.",
  ja_lancado:
    "Esta pessoa já tem um lançamento desta rubrica. Ajuste o que já existe.",
  fora_da_competencia: "A pessoa não estava ativa nesta competência.",
  ja_na_folha: "A pessoa já está na folha.",
};

export class RecusaDaFolhaException extends HttpException {
  readonly mensagem: string;

  constructor(
    readonly codigo: CodigoDaFolha,
    readonly campos: readonly CampoDaFolha[] = [],
  ) {
    super(codigo, STATUS[codigo]);
    this.name = "RecusaDaFolhaException";
    this.mensagem = MENSAGEM_DA_FOLHA[codigo];
  }
}

export function recusarCamposDaFolha(campos: CampoDaFolha[]): never {
  throw new RecusaDaFolhaException("dados_invalidos", campos);
}
