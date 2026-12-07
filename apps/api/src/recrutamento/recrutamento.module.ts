import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { CepModule } from "../cep/cep.module";
import {
  ARMAZENAMENTO_DE_DOCUMENTOS,
  escolherArmazenamentoDeDocumentos,
} from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  VerificadorComConfiguracaoDaTela,
  escolherVerificadorDeArquivos,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import { AuditoriaDoRecrutamento } from "./auditoria-recrutamento";
import { AvisosAoCandidato } from "./avisos-ao-candidato.service";
import { CandidaturasService } from "./candidaturas.service";
import { CarreirasService } from "./carreiras.service";
import { FerramentasDoRecrutamentoController } from "./ferramentas-do-recrutamento.controller";
import { FichaDoCandidatoController } from "./ficha-do-candidato.controller";
import { FichaDoCandidatoService } from "./ficha-do-candidato.service";
import { ImportacaoService } from "./importacao.service";
import { IndicadoresService } from "./indicadores.service";
import { PesquisasDoCandidatoService } from "./pesquisas-do-candidato.service";
import { CurriculosService } from "./curriculos.service";
import { PublicoService } from "./publico.service";
import { RecrutamentoPublicoController } from "./recrutamento-publico.controller";
import { RecrutamentoController } from "./recrutamento.controller";
import { TalentosService } from "./talentos.service";
import { VagasService } from "./vagas.service";

/**
 * T229 — Recrutamento (fatia 1): vagas, funil, ficha do candidato, banco de
 * talentos e o lado público (carreiras, vaga, candidatura e cadastro).
 * T231 — fatia 2: indicadores, página de carreiras editável, importação,
 * planilhas e pesquisa ao candidato. Os
 * currículos usam o mesmo armazenamento privado e o mesmo antivírus dos
 * documentos do colaborador; os e-mails, a fila do sistema (T221/T226).
 */
@Module({
  imports: [AuthModule, AuditModule, CepModule],
  controllers: [
    RecrutamentoController,
    FerramentasDoRecrutamentoController,
    // T232 — ficha do candidato (roteiro, documentos, anotação, aviso).
    FichaDoCandidatoController,
    RecrutamentoPublicoController,
  ],
  providers: [
    AuditoriaDoRecrutamento,
    AvisosAoCandidato,
    CurriculosService,
    VagasService,
    CandidaturasService,
    TalentosService,
    PublicoService,
    // T231 — fatia 2.
    CarreirasService,
    IndicadoresService,
    ImportacaoService,
    PesquisasDoCandidatoService,
    FichaDoCandidatoService,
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
export class RecrutamentoModule {}
