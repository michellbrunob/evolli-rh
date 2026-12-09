import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { ExportacoesController } from "./exportacoes.controller";

/** T242 (R-227) — registro das exportações na trilha. */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [ExportacoesController],
})
export class ExportacoesModule {}
