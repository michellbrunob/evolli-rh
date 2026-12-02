import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { PessoasModule } from "../pessoas/pessoas.module";
import { CepModule } from "../cep/cep.module";
import { PortalPedidosService } from "./portal-pedidos.service";
import {
  PortalEuController,
  PortalPublicoController,
  PortalRhController,
} from "./portal.controller";
import { PortalConvitesService } from "./portal-convites.service";
import { PortalAlteracoesService } from "./portal-alteracoes.service";
import { PortalEuService } from "./portal-eu.service";
import { PortalGuard } from "./portal.guard";
import { PortalEmailsController } from "./portal-emails.controller";
import { PortalEmailsService } from "./portal-emails.service";

/**
 * T224 — Portal do colaborador: convites e aprovação (RH), ativação pública
 * e o autoatendimento da própria pessoa.
 */
@Module({
  imports: [AuthModule, AuditModule, PessoasModule, CepModule],
  controllers: [
    PortalRhController,
    PortalPublicoController,
    PortalEuController,
    PortalEmailsController,
  ],
  providers: [
    PortalConvitesService,
    PortalAlteracoesService,
    PortalEuService,
    PortalPedidosService,
    PortalGuard,
    PortalEmailsService,
  ],
})
export class PortalModule {}
