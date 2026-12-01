import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { PessoasModule } from "../pessoas/pessoas.module";
import {
  PortalEuController,
  PortalPublicoController,
  PortalRhController,
} from "./portal.controller";
import { PortalConvitesService } from "./portal-convites.service";
import { PortalAlteracoesService } from "./portal-alteracoes.service";
import { PortalEuService } from "./portal-eu.service";
import { PortalGuard } from "./portal.guard";

/**
 * T224 — Portal do colaborador: convites e aprovação (RH), ativação pública
 * e o autoatendimento da própria pessoa.
 */
@Module({
  imports: [AuthModule, AuditModule, PessoasModule],
  controllers: [
    PortalRhController,
    PortalPublicoController,
    PortalEuController,
  ],
  providers: [
    PortalConvitesService,
    PortalAlteracoesService,
    PortalEuService,
    PortalGuard,
  ],
})
export class PortalModule {}
