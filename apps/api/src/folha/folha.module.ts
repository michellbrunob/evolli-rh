import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { PessoasModule } from "../pessoas/pessoas.module";
import { PortalModule } from "../portal/portal.module";
import {
  ARMAZENAMENTO_DE_DOCUMENTOS,
  escolherArmazenamentoDeDocumentos,
} from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  VerificadorComConfiguracaoDaTela,
  escolherVerificadorDeArquivos,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import { FolhaController } from "./folha.controller";
import { FolhaService } from "./folha.service";
import { HoleritesController } from "./holerites.controller";
import { HoleritesService } from "./holerites.service";

/**
 * T258 — Folha de Pagamento (Remuneração › Folha de Pagamento): competência,
 * pessoas, lançamentos com origem e histórico, prévia, conferência,
 * fechamento e reabertura com justificativa. Benefícios vêm do serviço de
 * Benefícios (mesmo cálculo da tela). Os holerites (entrega 7) são os PDFs da
 * contabilidade: ficam no armazenamento privado dos documentos e, conferidos,
 * vão ao Portal da pessoa.
 */
@Module({
  imports: [AuthModule, AuditModule, PessoasModule, PortalModule],
  controllers: [FolhaController, HoleritesController],
  providers: [
    FolhaService,
    HoleritesService,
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
})
export class FolhaModule {}
