import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from "@nestjs/common";
import type { Request } from "express";
import { catchError, from, mergeMap, type Observable, throwError } from "rxjs";
import { AuditService } from "../../audit/audit.service";
import type { RecordAuditEventInput } from "../../audit/audit.types";

/** O evento preparado pelo `AuthorizationGuard` para a escrita do master. */
export type RequestComEscritaDoMaster = Request & {
  escritaDoMaster?: RecordAuditEventInput;
};

/**
 * T221 — toda escrita do `master_tecnico` vai para a trilha (só ids), com o
 * desfecho real: depois do handler, `success`; se ele falhar, `failure`. O
 * registro termina antes da resposta, então a trilha nunca chega atrasada.
 */
@Injectable()
export class EscritaDoMasterInterceptor implements NestInterceptor {
  constructor(private readonly auditoria: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestComEscritaDoMaster>();
    const evento = req.escritaDoMaster;
    if (!evento) return next.handle();
    return next.handle().pipe(
      mergeMap((valor) =>
        from(this.auditoria.record({ ...evento, result: "success" })).pipe(
          mergeMap(() => [valor]),
        ),
      ),
      catchError((erro: unknown) =>
        from(this.auditoria.record({ ...evento, result: "failure" })).pipe(
          mergeMap(() => throwError(() => erro)),
        ),
      ),
    );
  }
}
