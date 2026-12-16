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
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import {
  ARMAZENAMENTO_DE_DOCUMENTOS,
  escolherArmazenamentoDeDocumentos,
} from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  VerificadorComConfiguracaoDaTela,
  escolherVerificadorDeArquivos,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import { MuralEuController, MuralRhController } from "./mural/mural.controller";
import { MuralService } from "./mural/mural.service";

/**
 * T224 — Portal do colaborador: convites e aprovação (RH), ativação pública
 * e o autoatendimento da própria pessoa.
 *
 * T225 — o Mural do Portal: o RH publica e modera; o colaborador lê, curte,
 * comenta, vota e responde presença. Os anexos usam o mesmo armazenamento
 * privado e o mesmo antivírus dos documentos.
 */
@Module({
  imports: [AuthModule, AuditModule, PessoasModule, CepModule],
  controllers: [
    PortalRhController,
    PortalPublicoController,
    PortalEuController,
    PortalEmailsController,
    MuralRhController,
    MuralEuController,
  ],
  providers: [
    PortalConvitesService,
    PortalAlteracoesService,
    PortalEuService,
    PortalPedidosService,
    PortalGuard,
    PortalEmailsService,
    MuralService,
    PessoasAuditoriaService,
    {
      provide: ARMAZENAMENTO_DE_DOCUMENTOS,
      useFactory: () => escolherArmazenamentoDeDocumentos(),
    },
    {
      provide: VERIFICADOR_DE_ARQUIVOS,
      useFactory: () =>
        new VerificadorComConfiguracaoDaTela(escolherVerificadorDeArquivos()),
    },
  ],
  exports: [MuralService, PortalConvitesService],
})
export class PortalModule {}
