import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import { AuditService } from "../audit/audit.service";
import { extractRequestMetadata } from "../auth/request-metadata.util";

/** T221 — o único papel da Administração do Sistema. */
export const PAPEL_DA_ADMINISTRACAO_DO_SISTEMA = "master_tecnico";

export function podeAdministrarOSistema(papel: string | undefined): boolean {
  return papel === PAPEL_DA_ADMINISTRACAO_DO_SISTEMA;
}

/**
 * T221 — a guarda de TODAS as rotas da Administração do Sistema: só o
 * `master_tecnico`. Os demais (inclusive `admin_tecnico`, RH e DP) recebem
 * 403, e a negação vai para a trilha (sem dado nenhum além do papel).
 * Vem depois do `SessionGuard` (que resolve `authUser`).
 */
@Injectable()
export class SomenteMasterTecnicoGuard implements CanActivate {
  constructor(private readonly auditoria: AuditService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const user = req.authUser;
    if (!user) throw new ForbiddenException();
    if (podeAdministrarOSistema(user.role)) return true;
    const metadata = extractRequestMetadata(req);
    await this.auditoria.record({
      actorType: "user",
      actorUserId: user.id,
      actorRole: user.role,
      companyId: user.companyId,
      action: "authorization_denied",
      resource: "administracao_sistema",
      resourceId: null,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      result: "denied",
      requestId: metadata.requestId,
    });
    throw new ForbiddenException();
  }
}
