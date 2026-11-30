import { ForbiddenException } from "@nestjs/common";
import { AccessUser } from "@prisma/client";
import {
  atorOperaEmEscopoGlobal,
  papelTemPoliticaGlobal,
} from "../auth/session/contexto-empresarial";
import { evaluatePermission } from "../auth/authorization/rbac.evaluator";
import {
  AuthorizationAction,
  AuthorizationResource,
} from "../auth/authorization/permission.types";

export type { AuthorizationAction, AuthorizationResource };

/**
 * Escopo do módulo de documentos (metadados).
 *
 * Igual ao de pessoas e por decisão idêntica: **não existe variante global**
 * (ADR 0011, decisão 5). Nenhum papel opera este domínio fora de uma empresa —
 * a exceção de acesso amplo do `admin_tecnico` (Emenda 1 da ADR 0005) foi
 * concedida sobre estrutura sem dado pessoal e não se estende a documento de
 * colaborador (ADR 0011, decisão 6). O tipo ser um objeto simples, não uma
 * união com `{ global: true }`, torna "esqueci de tratar o caso global"
 * impossível — o caso não existe no domínio de tipos.
 */
export interface EscopoDocumentos {
  empresaId: string;
}

/**
 * Deriva o escopo **da sessão autenticada**, nunca do corpo ou da query. O
 * `AuthorizationGuard` já nega os papéis sem capacidade antes de o service
 * rodar; esta função é defesa em profundidade, para que ausência de escopo
 * jamais degrade para "sem filtro".
 *
 * Aceita `rh` e `dp` (ambos operam o domínio); a restrição de que só `rh` cria
 * ou altera o catálogo é aplicada pelo avaliador RBAC/ABAC (fase 1, no guard) e
 * reavaliada por `podeAcessarDocumentos` (fase 2), não aqui.
 */
export function resolverEscopoDocumentos(actor: AccessUser): EscopoDocumentos {
  if (
    actor.role !== "rh" &&
    actor.role !== "dp" &&
    actor.role !== "master_tecnico"
  ) {
    // Inclui `admin_tecnico`: não MUTA documentos. T221 — o `master_tecnico` (acesso total) também muta, sempre escopado.
    throw new ForbiddenException();
  }

  if (actor.companyId === null) {
    throw new ForbiddenException();
  }

  return { empresaId: actor.companyId };
}

/**
 * Escopo de **LEITURA** de documentos (T030). Variante global exclusiva do
 * `master_tecnico` (perfil global controlado; Constituição, Princípio II);
 * rh/dp seguem presos à própria empresa. Leitura global auditada (fail-safe).
 */
export type EscopoLeituraDocumentos =
  { global: true } | { global: false; empresaId: string };

export function resolverEscopoLeituraDocumentos(
  actor: AccessUser,
): EscopoLeituraDocumentos {
  // T163 — global é condição de CONTEXTO, não de papel.
  //
  // Antes desta tarefa a condição era `actor.role === "master_tecnico"`, e o
  // E2E da T163 mediu o efeito: o Master selecionava a empresa D e continuava
  // enxergando as duas, porque o ramo global curto-circuitava o contexto. Com
  // empresa ativa, o Master opera DENTRO dela — sem seleção, `companyId` é
  // nulo e o comportamento é idêntico ao anterior.
  if (atorOperaEmEscopoGlobal(actor)) {
    return { global: true };
  }
  // T163 — o papel de politica global (Master) continua passando aqui quando
  // esta ESCOPADO por contexto. Sem esta clausula, selecionar uma empresa
  // transformaria o acesso global dele em 403: ele deixaria de ser global sem
  // passar a ser escopado, isto e, perderia a leitura por completo. Com
  // empresa ativa ele le DENTRO dela, que e a regra de negocio aprovada.
  if (
    !papelTemPoliticaGlobal(actor.role) &&
    actor.role !== "rh" &&
    actor.role !== "dp"
  ) {
    throw new ForbiddenException();
  }
  if (actor.companyId === null) {
    throw new ForbiddenException();
  }
  return { global: false, empresaId: actor.companyId };
}

/** Filtro por `empresa_id` para leitura. Global (Master): sem filtro. */
export function filtroEmpresaLeituraDocumentos(
  escopo: EscopoLeituraDocumentos,
): { empresaId?: string } {
  return escopo.global ? {} : { empresaId: escopo.empresaId };
}

/**
 * Reavaliação de LEITURA global-aware (fase 2). Escopado: empresa como
 * fronteira. Global (Master): capacidade sem empresa-alvo — leitura concedida,
 * mutação (criar/substituir/alterar) negada.
 */
export function podeConsultarDocumentos(
  actor: AccessUser,
  resource: AuthorizationResource,
  action: AuthorizationAction,
  escopo: EscopoLeituraDocumentos,
): boolean {
  return evaluatePermission(
    { userId: actor.id, role: actor.role, companyId: actor.companyId },
    escopo.global
      ? { resource, action }
      : { resource, action, targetCompanyId: escopo.empresaId },
  );
}

/**
 * Fase 2 da avaliação: reavalia a permissão com a empresa do documento já
 * resolvida. Retorna booleano em vez de lançar, porque quem nega precisa
 * registrar o evento `denied` antes de responder 404 (ADR 0011, decisão 5).
 */
export function podeAcessarDocumentos(
  actor: AccessUser,
  resource: AuthorizationResource,
  action: AuthorizationAction,
  targetCompanyId: string,
): boolean {
  return evaluatePermission(
    { userId: actor.id, role: actor.role, companyId: actor.companyId },
    { resource, action, targetCompanyId },
  );
}

/**
 * Intersecção entre o filtro pedido pelo cliente e o escopo do ator. Um ator
 * que peça outra empresa recebe **página vazia**, nunca erro — erro confirmaria
 * a existência da empresa (anti-enumeração).
 */
export function intersectarLeituraDocumentos(
  escopo: EscopoLeituraDocumentos,
  empresaIdSolicitada: string | undefined,
): { empresaId?: string } | null {
  if (empresaIdSolicitada === undefined) {
    return filtroEmpresaLeituraDocumentos(escopo);
  }
  if (escopo.global) {
    return { empresaId: empresaIdSolicitada };
  }
  return escopo.empresaId === empresaIdSolicitada
    ? { empresaId: escopo.empresaId }
    : null;
}

/** Deslocamento de paginação, com página 1-indexada. */
export function deslocamento(pagina: number, tamanhoPagina: number): number {
  return (pagina - 1) * tamanhoPagina;
}
