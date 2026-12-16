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
  | "ja_na_folha"
  | "colunas_mudaram"
  | "coluna_repetida"
  | "nome_reservado"
  | "coluna_sempre_na_folha"
  | "coluna_sem_incidencia"
  | "coluna_nao_excluivel"
  | "coluna_em_outro_grupo"
  | "celula_bloqueada"
  | "sugestao_mudou"
  // Entrega 7 — holerites.
  | "holerite_sem_arquivo"
  | "holerite_grande"
  | "holerite_nao_e_pdf"
  | "holerite_ja_tem"
  | "holerite_reprovado";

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
  colunas_mudaram: HttpStatus.CONFLICT,
  coluna_repetida: HttpStatus.CONFLICT,
  nome_reservado: HttpStatus.UNPROCESSABLE_ENTITY,
  coluna_sempre_na_folha: HttpStatus.UNPROCESSABLE_ENTITY,
  coluna_sem_incidencia: HttpStatus.UNPROCESSABLE_ENTITY,
  coluna_nao_excluivel: HttpStatus.UNPROCESSABLE_ENTITY,
  coluna_em_outro_grupo: HttpStatus.CONFLICT,
  celula_bloqueada: HttpStatus.UNPROCESSABLE_ENTITY,
  sugestao_mudou: HttpStatus.CONFLICT,
  holerite_sem_arquivo: HttpStatus.CONFLICT,
  holerite_grande: HttpStatus.PAYLOAD_TOO_LARGE,
  holerite_nao_e_pdf: HttpStatus.UNPROCESSABLE_ENTITY,
  holerite_ja_tem: HttpStatus.CONFLICT,
  holerite_reprovado: HttpStatus.UNPROCESSABLE_ENTITY,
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
  colunas_mudaram:
    "As colunas mudaram em outra tela. Recarregue e tente de novo; nada foi alterado.",
  coluna_repetida: "Já existe uma coluna com esse nome.",
  nome_reservado:
    "Esse nome é de uma coluna do sistema (salário, INSS, IRRF, FGTS ou benefício).",
  coluna_sempre_na_folha: "Salário base, INSS e IRRF aparecem sempre na folha.",
  coluna_sem_incidencia: "Essa coluna não entra no INSS, no IRRF nem no FGTS.",
  coluna_nao_excluivel:
    "Só as colunas criadas pelo RH podem ser excluídas. As outras podem ser escondidas.",
  coluna_em_outro_grupo:
    "Uma coluna excluída com esse nome era de outro tipo (ganho, desconto ou custo). Use outro nome.",
  sugestao_mudou:
    "A escala, o salário ou as colunas mudaram. Confira a sugestão de novo.",
  celula_bloqueada:
    "Este valor não se muda na planilha. Ajuste na tela da pessoa, com o porquê.",
  holerite_sem_arquivo:
    "O arquivo deste holerite não está mais guardado. Envie o PDF de novo.",
  holerite_grande: "O holerite de uma pessoa pode ter até 10 MB.",
  holerite_nao_e_pdf: "O arquivo não é um PDF. Envie o holerite em PDF.",
  holerite_ja_tem:
    "Esta pessoa já tem um holerite deste tipo em conferência neste mês.",
  holerite_reprovado:
    "O antivírus recusou este arquivo. Peça um PDF novo à contabilidade.",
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
