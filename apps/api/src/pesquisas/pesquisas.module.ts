import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import {
  PesquisaPublicaController,
  PesquisasController,
  PesquisasDoColaboradorController,
} from "./pesquisas.controller";
import { PesquisasService } from "./pesquisas.service";
import {
  CliqueDoConviteController,
  EmailDasPesquisasController,
} from "./email-das-pesquisas.controller";
import { EmailDasPesquisasService } from "./email-das-pesquisas.service";
import { PesquisaPublicaService } from "./pesquisa-publica.service";
import {
  AvaliacoesDoColaboradorController,
  ModelosDePesquisasController,
  ModelosPublicosController,
} from "./modelos/modelos.controller";
import { AvaliacaoService } from "./modelos/avaliacao/avaliacao.service";
import { OnboardingService } from "./modelos/onboarding/onboarding.service";
import { ProcessadorDePesquisas } from "./modelos/processador-de-pesquisas";
import { AgendadorDePesquisas } from "./modelos/agendador-de-pesquisas";
import {
  NOTIFICADOR_DE_PESQUISAS,
  NotificadorPorEmail,
} from "./modelos/notificador-de-pesquisas";
import { AcompanhamentoController } from "./modelos/acompanhamento.controller";
import { AcompanhamentoService } from "./modelos/acompanhamento.service";
import {
  ARMAZENAMENTO_DE_DOCUMENTOS,
  escolherArmazenamentoDeDocumentos,
} from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  escolherVerificadorDeArquivos,
  VerificadorComConfiguracaoDaTela,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";

/**
 * T216 — Pesquisas (módulo do menu, aba da ficha e a página pública).
 * Mesmos guards de sessão, CSRF e autorização dos demais módulos; a
 * página pública fica num controller próprio, sem sessão.
 */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [
    // T216 — rotas fixas da avaliação e do onboarding antes de ":pesquisaId".
    ModelosDePesquisasController,
    // T221 — e-mail: teste do onboarding e convites das comuns.
    EmailDasPesquisasController,
    CliqueDoConviteController,
    AvaliacoesDoColaboradorController,
    ModelosPublicosController,
    PesquisasController,
    PesquisasDoColaboradorController,
    PesquisaPublicaController,
    AcompanhamentoController,
  ],
  providers: [
    PesquisasService,
    EmailDasPesquisasService,
    PesquisaPublicaService,
    AcompanhamentoService,
    PessoasAuditoriaService,
    AvaliacaoService,
    OnboardingService,
    ProcessadorDePesquisas,
    AgendadorDePesquisas,
    // T221 — convites e lembretes pela fila de e-mail.
    NotificadorPorEmail,
    { provide: NOTIFICADOR_DE_PESQUISAS, useExisting: NotificadorPorEmail },
    // T216 — evidências da NR-1: o mesmo armazenamento privado (R2) e o
    // mesmo antivírus dos documentos do colaborador (ADR 0021).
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
export class PesquisasModule {}
