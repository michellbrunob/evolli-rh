import { PortalAvisosService } from "../portal/portal-avisos.service";
import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { PessoasAuditoriaService } from "./pessoas-auditoria.service";
import { ColaboradorController } from "./colaborador/colaborador.controller";
import { ColaboradorService } from "./colaborador/colaborador.service";
import { ContratoColaboradorController } from "./colaborador/contrato-colaborador.controller";
import { ContratoColaboradorService } from "./colaborador/contrato-colaborador.service";
import { OrganogramaController } from "./organograma/organograma.controller";
import { OrganogramaService } from "./organograma/organograma.service";
import { DesativacaoColaboradorController } from "./colaborador/desativacao-colaborador.controller";
import { DesativacaoColaboradorService } from "./colaborador/desativacao-colaborador.service";
import {
  AusenciasController,
  FeriasDoColaboradorController,
} from "./ausencias/ausencias.controller";
import { AusenciasService } from "./ausencias/ausencias.service";
import { AvisosDeFeriasService } from "./ausencias/avisos-de-ferias.service";
import { PoliticasFeriasService } from "./ausencias/politicas-ferias.service";
import { PoliticasFeriasController } from "./ausencias/politicas-ferias.controller";
import {
  BeneficiosController,
  BeneficiosDoColaboradorController,
} from "./beneficios/beneficios.controller";
import { BeneficiosService } from "./beneficios/beneficios.service";
import { DependentesService } from "./beneficios/dependentes.service";
import { AnexoAusenciaController } from "./ausencias/anexo-ausencia.controller";
import { AnexoAusenciaService } from "./ausencias/anexo-ausencia.service";
import { HistoricoSalarialController } from "./salarios/historico-salarial.controller";
import { EscalaColaboradorController } from "./escala/escala-colaborador.controller";
import { EscalaColaboradorService } from "./escala/escala-colaborador.service";
import { QuadroEscalaController } from "./escala/quadro-escala.controller";
import { EscalaDiaController } from "./escala/escala-dia.controller";
import { EscalaDiaService } from "./escala/escala-dia.service";
import { EscalaPublicacaoService } from "./escala/escala-publicacao.service";
import { EscalaRegrasController } from "./escala/escala-regras.controller";
import { EscalaRegrasService } from "./escala/escala-regras.service";
import { EscalaVisoesController } from "./escala/escala-visoes.controller";
import { EscalaVisoesService } from "./escala/escala-visoes.service";
import { QuadroEscalaService } from "./escala/quadro-escala.service";
import { HistoricoSalarialService } from "./salarios/historico-salarial.service";
import { VinculoController } from "./vinculo/vinculo.controller";
import { VinculoService } from "./vinculo/vinculo.service";
import { MovimentacaoController } from "./movimentacao/movimentacao.controller";
import { MovimentacaoService } from "./movimentacao/movimentacao.service";
import { ContatoColaboradorController } from "./contatos/contato-colaborador.controller";
import { ContatoColaboradorService } from "./contatos/contato-colaborador.service";
import { DadosPessoaisColaboradorController } from "./dados-pessoais/dados-pessoais.controller";
import { DadosPessoaisColaboradorService } from "./dados-pessoais/dados-pessoais.service";

/**
 * Etapa 1 — Fatia 2: Colaboradores e Vida Funcional (ADR 0007, Baseline V1).
 *
 * Importa `AuthModule` (sessão, CSRF, autorização) e `AuditModule`
 * (`AuditService`, ponto único de escrita da trilha). Não redefine nem
 * contorna nenhum dos dois: a autorização continua sendo avaliada pelo mesmo
 * `evaluatePermission`, e a auditoria escrita pelo mesmo `AuditService`.
 *
 * Não há controller nem service de dado restrito ou de aprovação — as duas
 * capacidades ficaram fora desta fatia (Baseline V1, itens 5 e 7).
 */
import { RascunhoAdmissaoController } from "./rascunho-admissao/rascunho-admissao.controller";
import { RascunhoAdmissaoService } from "./rascunho-admissao/rascunho-admissao.service";

import { FotoColaboradorController } from "./foto-colaborador/foto-colaborador.controller";
import { FotoColaboradorService } from "./foto-colaborador/foto-colaborador.service";
import { ARMAZENAMENTO_DE_FOTOS } from "./foto-colaborador/armazenamento-de-objetos";
import { escolherArmazenamentoDeFotos } from "./foto-colaborador/escolher-armazenamento";
import { DocumentoColaboradorController } from "./documentos-colaborador/documento-colaborador.controller";
import { AvisoDeHoleriteService } from "./documentos-colaborador/aviso-de-holerite.service";
import { DocumentoColaboradorService } from "./documentos-colaborador/documento-colaborador.service";
import { TipoDocumentoPersonalizadoController } from "./documentos-colaborador/tipo-documento-personalizado.controller";
import { TipoDocumentoPersonalizadoService } from "./documentos-colaborador/tipo-documento-personalizado.service";
import {
  ARMAZENAMENTO_DE_DOCUMENTOS,
  escolherArmazenamentoDeDocumentos,
} from "./documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  escolherVerificadorDeArquivos,
  VerificadorComConfiguracaoDaTela,
} from "./documentos-colaborador/verificador-de-arquivos";

import { ComentarioColaboradorController } from "./comentarios/comentario-colaborador.controller";
import { ComentarioColaboradorService } from "./comentarios/comentario-colaborador.service";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [
    // T219 — Comentários da ficha.
    ComentarioColaboradorController,
    PoliticasFeriasController,
    ColaboradorController,
    VinculoController,
    MovimentacaoController,
    // T169 — contatos do colaborador, agregado e rotas próprios.
    ContatoColaboradorController,
    // T177 — dados pessoais e endereço, agregados e rotas próprios.
    DadosPessoaisColaboradorController,
    // T209 — rascunho da Nova admissão.
    RascunhoAdmissaoController,
    // T209 — foto do colaborador (ADR 0020).
    FotoColaboradorController,
    // T213 — documentos do colaborador (ADR 0021).
    DocumentoColaboradorController,
    TipoDocumentoPersonalizadoController,
    // T215 — contrato do vínculo na edição do colaborador.
    ContratoColaboradorController,
    // T230 — o organograma da empresa ativa.
    OrganogramaController,
    DesativacaoColaboradorController,
    // T215 — Férias e ausências.
    AusenciasController,
    BeneficiosController,
    BeneficiosDoColaboradorController,
    AnexoAusenciaController,
    HistoricoSalarialController,
    EscalaColaboradorController,
    QuadroEscalaController,
    EscalaDiaController,
    EscalaRegrasController,
    EscalaVisoesController,
    FeriasDoColaboradorController,
  ],
  providers: [
    // T224 — avisos por e-mail do Portal (só Prisma e a fila global da
    // T221): aqui para as decisões de ausência; o PortalModule reusa.
    PortalAvisosService,
    PessoasAuditoriaService,
    ComentarioColaboradorService,
    ColaboradorService,
    VinculoService,
    MovimentacaoService,
    ContatoColaboradorService,
    DadosPessoaisColaboradorService,
    RascunhoAdmissaoService,
    FotoColaboradorService,
    AvisoDeHoleriteService,
    DocumentoColaboradorService,
    TipoDocumentoPersonalizadoService,
    ContratoColaboradorService,
    OrganogramaService,
    DesativacaoColaboradorService,
    AusenciasService,
    AvisosDeFeriasService,
    BeneficiosService,
    DependentesService,
    PoliticasFeriasService,
    AnexoAusenciaService,
    HistoricoSalarialService,
    EscalaColaboradorService,
    QuadroEscalaService,
    EscalaDiaService,
    EscalaPublicacaoService,
    EscalaRegrasService,
    EscalaVisoesService,
    // Produção: Cloudflare R2 privado. Testes trocam por ArmazenamentoEmMemoria.
    {
      provide: ARMAZENAMENTO_DE_FOTOS,
      useFactory: () => escolherArmazenamentoDeFotos(),
    },
    // T213 — R2 privado dos documentos e o antivírus (ClamAV). Sem ClamAV
    // configurado, nada é aprovado (fail-closed).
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
  // T224 — o Portal do colaborador reaproveita as regras destes serviços,
  // sempre com a pessoa e a empresa resolvidas pelo `PortalGuard`.
  exports: [
    PortalAvisosService,
    AusenciasService,
    BeneficiosService,
    DependentesService,
    DocumentoColaboradorService,
    HistoricoSalarialService,
    DadosPessoaisColaboradorService,
    ContatoColaboradorService,
  ],
})
export class PessoasModule {}
