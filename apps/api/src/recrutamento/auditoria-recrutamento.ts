import { ForbiddenException, Injectable } from "@nestjs/common";
import type { AuditAction, Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import type { AuditResource } from "../audit/audit.types";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";

/** T229 — a pessoa do RH na requisição (conta e metadados). */
export type ContextoDoRh = PessoasAuditContext;

/** A empresa ativa (D-05): sem ela, nada do Recrutamento abre. */
export function empresaDoRh(ctx: ContextoDoRh): string {
  if (!ctx.actor.companyId) throw new ForbiddenException();
  return ctx.actor.companyId;
}

/**
 * T229 — a trilha do Recrutamento (D-25). Só ids e a empresa: nunca nome,
 * e-mail, CPF, motivo escolhido, comentário ou texto de anotação.
 */
@Injectable()
export class AuditoriaDoRecrutamento {
  constructor(private readonly audit: AuditService) {}

  /** Mutação do RH, dentro da transação (ou a alteração e o evento, ou nada). */
  registrar(
    tx: Prisma.TransactionClient,
    ctx: ContextoDoRh,
    action: AuditAction,
    resource: AuditResource,
    resourceId: string,
    empresaId: string,
  ): Promise<void> {
    return this.audit.record(
      {
        actorType: "user",
        actorUserId: ctx.actor.id,
        actorRole: ctx.actor.role,
        companyId: empresaId,
        action,
        resource,
        resourceId,
        ip: ctx.metadata.ip,
        userAgent: ctx.metadata.userAgent,
        result: "success",
        requestId: ctx.metadata.requestId,
      },
      tx,
    );
  }

  /** Leitura sensível (download do currículo): sem trilha, sem arquivo. */
  registrarLeitura(
    ctx: ContextoDoRh,
    action: AuditAction,
    resource: AuditResource,
    resourceId: string,
    empresaId: string,
  ): Promise<void> {
    return this.audit.recordOrThrow({
      actorType: "user",
      actorUserId: ctx.actor.id,
      actorRole: ctx.actor.role,
      companyId: empresaId,
      action,
      resource,
      resourceId,
      ip: ctx.metadata.ip,
      userAgent: ctx.metadata.userAgent,
      result: "success",
      requestId: ctx.metadata.requestId,
    });
  }

  /** Evento do sistema (envio público, limpeza da cópia de segurança). */
  registrarSistema(
    origem: string,
    action: AuditAction,
    resource: AuditResource,
    resourceId: string,
    empresaId: string,
    requestId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    return this.audit.record(
      {
        actorType: "system",
        actorSystemId: origem,
        companyId: empresaId,
        action,
        resource,
        resourceId,
        ip: null,
        userAgent: null,
        result: "success",
        requestId,
      },
      tx,
    );
  }
}
