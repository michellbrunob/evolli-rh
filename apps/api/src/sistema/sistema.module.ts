import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { SistemaController } from "./sistema.controller";
import { SistemaEmailService } from "./sistema-email.service";
import { SomenteMasterTecnicoGuard } from "./somente-master-tecnico.guard";

/** T221 — Administração do Sistema (só o `master_tecnico`). */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [SistemaController],
  providers: [SistemaEmailService, SomenteMasterTecnicoGuard],
})
export class SistemaModule {}
