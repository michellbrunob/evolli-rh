import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { SomenteMasterTecnicoGuard } from "../sistema/somente-master-tecnico.guard";
import { RoadmapController } from "./roadmap.controller";
import { RoadmapService } from "./roadmap.service";

/**
 * T241 — Roadmap (rodapé do menu): quadro do produto para todas as
 * empresas, curtidas e sugestões; curadoria só do master técnico. Sem
 * e-mails e sem IA.
 */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [RoadmapController],
  providers: [RoadmapService, SomenteMasterTecnicoGuard],
})
export class RoadmapModule {}
