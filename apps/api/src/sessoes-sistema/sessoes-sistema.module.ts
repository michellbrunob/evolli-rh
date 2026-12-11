import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { SessoesSistemaController } from "./sessoes-sistema.controller";
import { SessoesSistemaService } from "./sessoes-sistema.service";

/** T253 — Segurança › Sessões no sistema (só o `master_tecnico`). */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [SessoesSistemaController],
  providers: [SessoesSistemaService],
})
export class SessoesSistemaModule {}
