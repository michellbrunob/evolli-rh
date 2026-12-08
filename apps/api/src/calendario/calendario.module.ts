import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import { PortalModule } from "../portal/portal.module";
import { CalendarioController } from "./calendario.controller";
import { CalendarioEscritaService } from "./calendario-escrita.service";
import { CalendarioLeituraService } from "./calendario-leitura.service";
import { ResumoDePrazosService } from "./resumo-de-prazos.service";

/**
 * T234 — Calendário do RH (Pessoas › Calendário): a agenda da equipe, quem
 * está fora, os prazos, aniversários, obrigações do DP, feriados e datas.
 * "Toda a empresa" publica pelo serviço do Mural (T225).
 */
@Module({
  imports: [AuthModule, AuditModule, PortalModule],
  controllers: [CalendarioController],
  providers: [
    CalendarioLeituraService,
    CalendarioEscritaService,
    PessoasAuditoriaService,
    // T235 — o resumo diário de prazos por e-mail.
    ResumoDePrazosService,
  ],
})
export class CalendarioModule {}
