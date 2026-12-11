import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { LoggerModule } from "./common/logger/logger.module";
import { PrismaModule } from "./database/prisma.module";
import { HealthModule } from "./health/health.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { AuditModule } from "./audit/audit.module";
import { OrganizacaoModule } from "./organizacao/organizacao.module";
import { PessoasModule } from "./pessoas/pessoas.module";
import { PontoModule } from "./ponto/ponto.module";
import { DocumentosModule } from "./documentos/documentos.module";
import { HorariosModule } from "./horarios/horarios.module";
import { GestorModule } from "./gestor/gestor.module";
import { SolicitacoesPessoasModule } from "./solicitacoes-pessoas/solicitacoes-pessoas.module";
import { validateEnv } from "./config/env.validation";
import { CepModule } from "./cep/cep.module";
import { PesquisasModule } from "./pesquisas/pesquisas.module";
import { DesenvolvimentoModule } from "./desenvolvimento/desenvolvimento.module";
import { EmailModule } from "./email/email.module";
import { SistemaModule } from "./sistema/sistema.module";
import { SessoesSistemaModule } from "./sessoes-sistema/sessoes-sistema.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { PortalModule } from "./portal/portal.module";
import { RecrutamentoModule } from "./recrutamento/recrutamento.module";
import { VersaoModule } from "./versao/versao.module";
import { CalendarioModule } from "./calendario/calendario.module";
import { SuporteModule } from "./suporte/suporte.module";
import { RoadmapModule } from "./roadmap/roadmap.module";
import { ExportacoesModule } from "./exportacoes/exportacoes.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      // T239 — com a validação repassando todas as variáveis (R-196), o .env
      // da máquina mudaria o comportamento dos testes. Nos testes vale só o
      // ambiente do processo, igual à CI (que não tem .env).
      ignoreEnvFile: process.env.NODE_ENV === "test",
    }),
    LoggerModule,
    PrismaModule,
    // T221 — e-mail do sistema (fila, configuração e transporte).
    EmailModule,
    HealthModule,
    AuthModule,
    UsersModule,
    AuditModule,
    OrganizacaoModule,
    PessoasModule,
    PontoModule,
    DocumentosModule,
    HorariosModule,
    SolicitacoesPessoasModule,
    GestorModule,
    // T178 — consulta de CEP para o preenchimento assistido de endereço.
    CepModule,
    // T216 — Pesquisas (menu, aba da ficha e a página pública).
    PesquisasModule,
    // T218 — Desenvolvimento (PDI): aba da ficha, página, lista e modelos.
    DesenvolvimentoModule,
    // T221 — Administração do Sistema (só o master técnico).
    SistemaModule,
    SessoesSistemaModule,
    // T223 — Dashboard: o relatório do ano em PDF.
    DashboardModule,
    // T224 — Portal do colaborador.
    PortalModule,
    RecrutamentoModule,
    // T234 — Calendário do RH.
    CalendarioModule,
    // T238 — Suporte: chamados atendidos pelo master técnico.
    SuporteModule,
    // T241 — Roadmap: quadro do produto; o master técnico cura.
    RoadmapModule,
    ExportacoesModule,
    // T227 — a release em execução, para o aviso de versão nova.
    VersaoModule,
  ],
})
export class AppModule {}
