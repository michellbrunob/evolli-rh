import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { SistemaController } from "./sistema.controller";
import { SistemaEmailService } from "./sistema-email.service";
import {
  SistemaArmazenamentoService,
  TESTADOR_DO_ARMAZENAMENTO,
  testadorPadrao,
} from "./sistema-armazenamento.service";
import {
  SistemaAntivirusService,
  TESTADOR_DO_ANTIVIRUS,
  testadorDoAntivirusPadrao,
} from "./sistema-antivirus.service";
import { SomenteMasterTecnicoGuard } from "./somente-master-tecnico.guard";

/** T221 — Administração do Sistema (só o `master_tecnico`). */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [SistemaController],
  providers: [
    SistemaEmailService,
    SistemaArmazenamentoService,
    { provide: TESTADOR_DO_ARMAZENAMENTO, useValue: testadorPadrao },
    SistemaAntivirusService,
    { provide: TESTADOR_DO_ANTIVIRUS, useValue: testadorDoAntivirusPadrao },
    SomenteMasterTecnicoGuard,
  ],
})
export class SistemaModule {}
