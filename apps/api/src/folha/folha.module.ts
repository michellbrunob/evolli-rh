import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { PessoasModule } from "../pessoas/pessoas.module";
import { FolhaController } from "./folha.controller";
import { FolhaService } from "./folha.service";

/**
 * T258 — Folha de Pagamento (Remuneração › Folha de Pagamento): competência,
 * pessoas, lançamentos com origem e histórico, prévia, conferência,
 * fechamento e reabertura com justificativa. Benefícios vêm do serviço de
 * Benefícios (mesmo cálculo da tela).
 */
@Module({
  imports: [AuthModule, AuditModule, PessoasModule],
  controllers: [FolhaController],
  providers: [FolhaService],
})
export class FolhaModule {}
