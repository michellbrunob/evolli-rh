import { HttpException, HttpStatus } from "@nestjs/common";
import type { ErroDoCampo } from "./regras-recrutamento";

/**
 * T229 — recusas do Recrutamento com código estável (lista fechada), para a
 * tela dizer o que fazer. Nunca levam o valor enviado, nome, e-mail ou CPF:
 * só o código e, quando há, os campos recusados (nome e motivo).
 */
export type CodigoDoRecrutamento =
  | "dados_invalidos"
  | "titulo_obrigatorio"
  | "vaga_incompleta"
  | "transicao_invalida"
  | "confirmacao_necessaria"
  | "vaga_fechada"
  | "vaga_nao_aberta"
  | "candidatura_duplicada"
  | "envio_invalido"
  | "envio_expirado"
  | "muitos_envios"
  | "banco_fechado"
  | "etapa_invalida"
  | "motivo_obrigatorio"
  | "motivo_invalido"
  | "reprovacao_inexistente"
  | "nome_nao_confere"
  | "candidatura_nao_aprovada"
  | "ja_contratada"
  | "contratacao_invalida"
  | "cpf_em_uso_na_vaga"
  | "curriculo_vazio"
  | "curriculo_grande_demais"
  | "curriculo_formato_invalido"
  | "curriculo_malformado"
  | "curriculo_com_macro"
  | "curriculo_reprovado_antivirus"
  | "curriculo_em_verificacao"
  | "curriculo_armazenamento_indisponivel"
  // T231 — fatia 2.
  | "endereco_em_uso"
  | "pagina_inexistente"
  | "imagem_invalida"
  | "imagem_pequena"
  | "imagem_grande_demais"
  | "cpf_ausente"
  | "pesquisa_indisponivel";

const STATUS: Record<CodigoDoRecrutamento, HttpStatus> = {
  dados_invalidos: HttpStatus.UNPROCESSABLE_ENTITY,
  titulo_obrigatorio: HttpStatus.UNPROCESSABLE_ENTITY,
  vaga_incompleta: HttpStatus.UNPROCESSABLE_ENTITY,
  transicao_invalida: HttpStatus.CONFLICT,
  confirmacao_necessaria: HttpStatus.UNPROCESSABLE_ENTITY,
  vaga_fechada: HttpStatus.CONFLICT,
  vaga_nao_aberta: HttpStatus.CONFLICT,
  candidatura_duplicada: HttpStatus.CONFLICT,
  envio_invalido: HttpStatus.NOT_FOUND,
  envio_expirado: HttpStatus.GONE,
  muitos_envios: HttpStatus.TOO_MANY_REQUESTS,
  banco_fechado: HttpStatus.CONFLICT,
  etapa_invalida: HttpStatus.UNPROCESSABLE_ENTITY,
  motivo_obrigatorio: HttpStatus.UNPROCESSABLE_ENTITY,
  motivo_invalido: HttpStatus.UNPROCESSABLE_ENTITY,
  reprovacao_inexistente: HttpStatus.CONFLICT,
  nome_nao_confere: HttpStatus.UNPROCESSABLE_ENTITY,
  candidatura_nao_aprovada: HttpStatus.CONFLICT,
  ja_contratada: HttpStatus.CONFLICT,
  contratacao_invalida: HttpStatus.UNPROCESSABLE_ENTITY,
  cpf_em_uso_na_vaga: HttpStatus.CONFLICT,
  curriculo_vazio: HttpStatus.UNPROCESSABLE_ENTITY,
  curriculo_grande_demais: HttpStatus.PAYLOAD_TOO_LARGE,
  curriculo_formato_invalido: HttpStatus.UNPROCESSABLE_ENTITY,
  curriculo_malformado: HttpStatus.UNPROCESSABLE_ENTITY,
  curriculo_com_macro: HttpStatus.UNPROCESSABLE_ENTITY,
  curriculo_reprovado_antivirus: HttpStatus.UNPROCESSABLE_ENTITY,
  curriculo_em_verificacao: HttpStatus.CONFLICT,
  curriculo_armazenamento_indisponivel: HttpStatus.SERVICE_UNAVAILABLE,
  endereco_em_uso: HttpStatus.CONFLICT,
  pagina_inexistente: HttpStatus.CONFLICT,
  imagem_invalida: HttpStatus.UNPROCESSABLE_ENTITY,
  imagem_pequena: HttpStatus.UNPROCESSABLE_ENTITY,
  imagem_grande_demais: HttpStatus.PAYLOAD_TOO_LARGE,
  cpf_ausente: HttpStatus.CONFLICT,
  pesquisa_indisponivel: HttpStatus.CONFLICT,
};

export class RecusaDoRecrutamentoException extends HttpException {
  constructor(
    readonly codigo: CodigoDoRecrutamento,
    readonly campos: readonly ErroDoCampo[] = [],
  ) {
    super(codigo, STATUS[codigo]);
    this.name = "RecusaDoRecrutamentoException";
  }
}

/** Recusa com os campos, se houver erro de forma. */
export function recusarSeHouverErros(erros: readonly ErroDoCampo[]): void {
  if (erros.length > 0) {
    throw new RecusaDoRecrutamentoException("dados_invalidos", erros);
  }
}
