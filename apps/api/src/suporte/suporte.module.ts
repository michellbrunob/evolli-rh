import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import {
  ARMAZENAMENTO_DE_DOCUMENTOS,
  escolherArmazenamentoDeDocumentos,
} from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  VerificadorComConfiguracaoDaTela,
  escolherVerificadorDeArquivos,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import { SomenteMasterTecnicoGuard } from "../sistema/somente-master-tecnico.guard";
import {
  AvaliacaoPublicaDoSuporteController,
  ConfiguracaoDoSuporteController,
  SuporteController,
} from "./suporte.controller";
import { SuporteService } from "./suporte.service";

/**
 * T238 — Suporte (rodapé do menu): chamados das contas do painel, atendidos
 * pelo master técnico, com conversa, anexos, avisos por e-mail, avaliação e
 * encerramento automático. Sem IA.
 */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [
    SuporteController,
    ConfiguracaoDoSuporteController,
    AvaliacaoPublicaDoSuporteController,
  ],
  providers: [
    SuporteService,
    SomenteMasterTecnicoGuard,
    {
      provide: ARMAZENAMENTO_DE_DOCUMENTOS,
      useFactory: () => escolherArmazenamentoDeDocumentos(),
    },
    {
      provide: VERIFICADOR_DE_ARQUIVOS,
      // T221 — a configuração da Administração do Sistema vale sobre o ambiente.
      useFactory: () =>
        new VerificadorComConfiguracaoDaTela(escolherVerificadorDeArquivos()),
    },
  ],
})
export class SuporteModule {}
