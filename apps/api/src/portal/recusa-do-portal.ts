import { HttpException, HttpStatus } from "@nestjs/common";
import type { BloqueioDoPedido, RecusaDeCampo } from "./regras-portal";

/**
 * T224 — recusas do Portal com código estável (lista fechada), para a tela
 * dizer o que fazer. Nunca leva valor enviado, e-mail, CPF ou token: só o
 * código, a contagem de tentativas restantes, os campos recusados (nome e
 * motivo) ou as regras que bloqueiam o pedido.
 */
export type CodigoDoPortal =
  | "convite_invalido"
  | "convite_expirado"
  | "convite_usado"
  | "cpf_nao_confere"
  | "cpf_ausente"
  | "senha_fraca"
  | "senha_atual_incorreta"
  | "termos_obrigatorios"
  | "email_em_uso"
  | "dados_recusados"
  | "alteracao_pendente"
  | "alteracao_decidida"
  | "pedido_bloqueado"
  | "pedido_nao_cancelavel"
  | "pesquisa_indisponivel"
  | "sem_sugestao"
  | "sem_cadastro"
  | "sem_vinculo_ativo";

const STATUS: Record<CodigoDoPortal, HttpStatus> = {
  convite_invalido: HttpStatus.NOT_FOUND,
  convite_expirado: HttpStatus.GONE,
  convite_usado: HttpStatus.GONE,
  cpf_nao_confere: HttpStatus.UNPROCESSABLE_ENTITY,
  cpf_ausente: HttpStatus.UNPROCESSABLE_ENTITY,
  senha_fraca: HttpStatus.UNPROCESSABLE_ENTITY,
  senha_atual_incorreta: HttpStatus.UNPROCESSABLE_ENTITY,
  termos_obrigatorios: HttpStatus.UNPROCESSABLE_ENTITY,
  email_em_uso: HttpStatus.CONFLICT,
  dados_recusados: HttpStatus.UNPROCESSABLE_ENTITY,
  alteracao_pendente: HttpStatus.CONFLICT,
  alteracao_decidida: HttpStatus.CONFLICT,
  pedido_bloqueado: HttpStatus.UNPROCESSABLE_ENTITY,
  pedido_nao_cancelavel: HttpStatus.CONFLICT,
  pesquisa_indisponivel: HttpStatus.CONFLICT,
  // Sem sugestão de outras datas a responder (ou já respondida).
  sem_sugestao: HttpStatus.CONFLICT,
  // A conta colaborador sem cadastro ligado, ou com o cadastro sem vínculo
  // ativo (desligado ou desativado): a tela explica e só oferece Sair.
  sem_cadastro: HttpStatus.FORBIDDEN,
  sem_vinculo_ativo: HttpStatus.FORBIDDEN,
};

export class RecusaDoPortalException extends HttpException {
  constructor(
    readonly codigo: CodigoDoPortal,
    readonly detalhes: {
      readonly restantes?: number;
      readonly campos?: readonly RecusaDeCampo[];
      readonly bloqueios?: readonly BloqueioDoPedido[];
    } = {},
  ) {
    super(codigo, STATUS[codigo]);
  }
}
