import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { GestorModule } from "../gestor/gestor.module";
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import {
  ARMAZENAMENTO_DE_DOCUMENTOS,
  escolherArmazenamentoDeDocumentos,
} from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  escolherVerificadorDeArquivos,
  VerificadorComConfiguracaoDaTela,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import {
  PdiModelosController,
  PdisController,
  PdisDoColaboradorController,
} from "./pdi.controller";
import { PdiLembreteService } from "./pdi-lembrete.service";
import { PdiAvisosService } from "./pdi-avisos.service";
import { PdiService } from "./pdi.service";
import { PdiAcessoService } from "./pdi-acesso.service";
import { PdiAnexosService } from "./pdi-anexos.service";
import { PdiModelosService } from "./pdi-modelos.service";
import {
  ReunioesController,
  ReunioesDoColaboradorController,
} from "./reunioes/reunioes.controller";
import { ReunioesService } from "./reunioes/reunioes.service";
import { ReunioesLembreteService } from "./reunioes/reunioes-lembrete.service";

/**
 * T218 — Desenvolvimento (PDI): a aba da ficha, a página do PDI, a lista
 * do módulo e os modelos. Mesmos guards de sessão, CSRF e autorização; o
 * escopo do gestor vem do Gestor consultivo; os anexos usam o mesmo
 * armazenamento privado e o mesmo antivírus dos documentos (ADR 0021).
 */
@Module({
  imports: [AuthModule, AuditModule, GestorModule],
  controllers: [
    PdiModelosController,
    PdisController,
    PdisDoColaboradorController,
    // T222 — Reuniões 1:1.
    ReunioesController,
    ReunioesDoColaboradorController,
  ],
  providers: [
    PdiService,
    // T221 — lembrete do PDI por e-mail.
    PdiLembreteService,
    // T226 — D9: avisos e lembrete automático do PDI.
    PdiAvisosService,
    PdiAcessoService,
    PdiAnexosService,
    PdiModelosService,
    ReunioesService,
    ReunioesLembreteService,
    PessoasAuditoriaService,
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
export class DesenvolvimentoModule {}
