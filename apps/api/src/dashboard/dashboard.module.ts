import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { DashboardController } from "./dashboard.controller";
import { RelatorioAnualService } from "./relatorio-anual.service";

/**
 * T223 — Dashboard: a fonte única dos indicadores do ano
 * (`indicadoresDoAno`) e o relatório do ano em PDF.
 */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [DashboardController],
  providers: [RelatorioAnualService],
})
export class DashboardModule {}
