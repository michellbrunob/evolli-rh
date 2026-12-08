import { randomUUID } from "node:crypto";
import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  FormatoDocumentoColaborador,
  GrupoDocumentoColaborador,
  RespostaTipoDocumento,
  TipoDocumentoPersonalizado,
  TipoVinculo,
} from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import {
  CamposRecusadosException,
  ConflitoDeCamposException,
  IndisponibilidadeException,
  RecusaDeNegocioException,
} from "../../common/erros/recusa-por-campo";
import type { ArmazenamentoDeObjetos } from "../foto-colaborador/armazenamento-de-objetos";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "./armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  semAntivirusEmUso,
  type VerificadorDeArquivos,
} from "./verificador-de-arquivos";
import {
  DocumentoRecusado,
  TIPO_DO_FORMATO,
  conferirArquivoDoDocumento,
  type ArquivoDoDocumento,
} from "./documento-colaborador.arquivo";
import { RespostaRecusada, conferirFormatoDoModelo } from "./resposta-do-tipo";
import type { AuthorizationAction } from "../../auth/authorization/permission.types";
import { PessoasAuditoriaService } from "../pessoas-auditoria.service";
import type { PessoasAuditContext } from "../pessoas.types";
import { podeAcessarPessoas } from "../escopo-pessoas.util";
import { resolverEscopoContatos } from "../contatos/escopo-contatos.util";
import {
  TipoRecusado,
  conferirTipoPersonalizado,
  nomeComparavel,
  type TipoConferido,
} from "./tipo-documento-personalizado.regras";
import {
  documentosEsperados,
  type DocumentoEsperado,
} from "./documentos-esperados";

export interface TipoDocumentoPersonalizadoDto {
  readonly id: string;
  readonly nome: string;
  readonly orientacao: string | null;
  readonly grupo: GrupoDocumentoColaborador;
  readonly vinculos: TipoVinculo[];
  readonly obrigatorio: boolean;
  /** T217 (R1-06) — como a pessoa responde e o arquivo-modelo. */
  readonly resposta: RespostaTipoDocumento;
  readonly formatos: FormatoDocumentoColaborador[];
  readonly frenteVerso: boolean;
  readonly modelo: ModeloDoTipoDto | null;
  readonly arquivado: boolean;
  readonly arquivadoEm: string | null;
  readonly criadoEm: string;
}

/** T217 (R1-06) — o arquivo-modelo do tipo (sem a chave do armazenamento). */
export interface ModeloDoTipoDto {
  readonly nomeArquivo: string | null;
  readonly formato: FormatoDocumentoColaborador;
  readonly tamanhoBytes: number;
  readonly enviadoEm: string;
}

/** O modelo baixado: bytes, tipo e nome. */
export interface ModeloBaixado {
  readonly bytes: Buffer;
  readonly tipo: string;
  /** Nome neutro (ASCII), de reserva. */
  readonly nome: string;
  /** T217 (R2-08) — o nome original guardado no envio do modelo. */
  readonly nomeOriginal: string | null;
}

/** Chave do modelo: só ids internos (como a dos documentos). */
export function chaveDoModelo(
  empresaId: string,
  tipoId: string,
  objetoId: string,
): string {
  return `v1/empresas/${empresaId}/tipos-documento/${tipoId}/modelo/${objetoId}`;
}

const SEM_MODELO = {
  modeloChave: null,
  modeloFormato: null,
  modeloTamanhoBytes: null,
  modeloHashSha256: null,
  modeloNomeOriginal: null,
  modeloEnviadoEm: null,
  modeloEnviadoPorId: null,
} as const;

export interface ListaEsperadaDto {
  readonly tipoVinculo: TipoVinculo | null;
  readonly itens: DocumentoEsperado[];
}

const dto = (t: TipoDocumentoPersonalizado): TipoDocumentoPersonalizadoDto => ({
  id: t.id,
  nome: t.nome,
  orientacao: t.orientacao,
  grupo: t.grupo,
  vinculos: t.vinculos,
  obrigatorio: t.obrigatorio,
  resposta: t.resposta,
  formatos: t.formatos,
  frenteVerso: t.frenteVerso,
  modelo:
    t.modeloChave &&
    t.modeloFormato &&
    t.modeloTamanhoBytes &&
    t.modeloEnviadoEm
      ? {
          nomeArquivo: t.modeloNomeOriginal,
          formato: t.modeloFormato,
          tamanhoBytes: t.modeloTamanhoBytes,
          enviadoEm: t.modeloEnviadoEm.toISOString(),
        }
      : null,
  arquivado: t.arquivadoEm !== null,
  arquivadoEm: t.arquivadoEm?.toISOString() ?? null,
  criadoEm: t.criadoEm.toISOString(),
});

/**
 * T217 — catálogo de tipos de documento próprios da empresa ATIVA (decisão
 * da proprietária de 2026-11-28, item 4): criar, editar, arquivar e
 * reativar. RH e DP operam; o `master_tecnico` só lê, com empresa ativa;
 * os demais papéis são negados. Nada se apaga: arquivar tira o tipo das
 * listas, e os documentos já enviados continuam com o nome dele.
 *
 * Auditoria sem nome nem orientação: só o id do tipo e a empresa.
 */
@Injectable()
export class TipoDocumentoPersonalizadoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PessoasAuditoriaService,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
    @Inject(VERIFICADOR_DE_ARQUIVOS)
    private readonly verificador: VerificadorDeArquivos,
  ) {}

  /** A empresa ativa de quem pede, ou a negação auditada. */
  private async empresaDe(
    action: AuthorizationAction,
    ctx: PessoasAuditContext,
    resourceId: string | null = null,
  ): Promise<string> {
    const escopo = resolverEscopoContatos(ctx.actor);
    if (
      escopo.global ||
      !podeAcessarPessoas(
        ctx.actor,
        "tipo_documento_personalizado",
        action,
        escopo.empresaId,
      )
    ) {
      return this.auditoria.negarAcesso(
        ctx,
        "tipo_documento_personalizado",
        resourceId,
        escopo.global ? null : escopo.empresaId,
      );
    }
    return escopo.empresaId;
  }

  /** Os tipos (ativos e arquivados) de uma empresa, sem conferir acesso. */
  tiposDaEmpresa(empresaId: string): Promise<TipoDocumentoPersonalizado[]> {
    return this.prisma.tipoDocumentoPersonalizado.findMany({
      where: { empresaId },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    });
  }

  async listar(
    incluirArquivados: boolean,
    ctx: PessoasAuditContext,
  ): Promise<TipoDocumentoPersonalizadoDto[]> {
    const empresaId = await this.empresaDe("read", ctx);
    const tipos = await this.tiposDaEmpresa(empresaId);
    return tipos
      .filter((t) => incluirArquivados || t.arquivadoEm === null)
      .map(dto);
  }

  /** A lista esperada de um vínculo (etapa 4 do Novo colaborador). */
  async esperadosDoVinculo(
    tipoBruto: string | undefined,
    ctx: PessoasAuditContext,
  ): Promise<ListaEsperadaDto> {
    const tipo = this.tipoDeVinculo(tipoBruto);
    // A mesma permissão da lista de documentos do colaborador.
    const escopo = resolverEscopoContatos(ctx.actor);
    if (
      escopo.global ||
      !podeAcessarPessoas(
        ctx.actor,
        "documento_colaborador",
        "read",
        escopo.empresaId,
      )
    ) {
      return this.auditoria.negarAcesso(
        ctx,
        "documento_colaborador",
        null,
        escopo.global ? null : escopo.empresaId,
      );
    }
    const tipos = await this.tiposDaEmpresa(escopo.empresaId);
    return { tipoVinculo: tipo, itens: documentosEsperados(tipo, tipos) };
  }

  async criar(
    entrada: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ): Promise<TipoDocumentoPersonalizadoDto> {
    const empresaId = await this.empresaDe("create", ctx);
    const conferido = this.conferir(entrada);
    await this.conferirNomeLivre(empresaId, conferido.nome, null);
    const criado = await this.prisma.$transaction(async (tx) => {
      const tipo = await tx.tipoDocumentoPersonalizado.create({
        data: { ...conferido, empresaId, criadoPorId: ctx.actor.id },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_tipo_documento_personalizado_criado",
        "tipo_documento_personalizado",
        tipo.id,
        empresaId,
      );
      return tipo;
    });
    return dto(criado);
  }

  async alterar(
    id: string,
    entrada: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ): Promise<TipoDocumentoPersonalizadoDto> {
    const empresaId = await this.empresaDe("alter", ctx, id);
    const atual = await this.doEscopo(id, empresaId);
    const conferido = this.conferir({
      nome: atual.nome,
      orientacao: atual.orientacao,
      grupo: atual.grupo,
      vinculos: atual.vinculos,
      obrigatorio: atual.obrigatorio,
      resposta: atual.resposta,
      formatos: atual.formatos,
      frenteVerso: atual.frenteVerso,
      ...entrada,
    });
    // R1-06 — texto não tem modelo: ao virar texto, o modelo sai.
    const tirarModelo =
      conferido.resposta === "texto" && atual.modeloChave !== null;
    if (atual.arquivadoEm === null) {
      await this.conferirNomeLivre(empresaId, conferido.nome, id);
    }
    const alterado = await this.prisma.$transaction(async (tx) => {
      const tipo = await tx.tipoDocumentoPersonalizado.update({
        where: { id },
        data: { ...conferido, ...(tirarModelo ? SEM_MODELO : {}) },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_tipo_documento_personalizado_alterado",
        "tipo_documento_personalizado",
        id,
        empresaId,
      );
      return tipo;
    });
    if (tirarModelo && atual.modeloChave) {
      await this.apagarObjeto(atual.modeloChave);
    }
    return dto(alterado);
  }

  // ------------------------------------------------------------ modelo

  /**
   * T217 (R1-06) — envia (ou troca) o arquivo-modelo do tipo: PDF, DOC ou
   * DOCX, até 10 MB, com a mesma conferência de conteúdo dos documentos e o
   * antivírus ANTES de gravar. Reprovado não é gravado (422); antivírus
   * fora do ar é 503 e nada é gravado. Só no tipo de resposta "arquivo".
   */
  async enviarModelo(
    id: string,
    arquivo: ArquivoDoDocumento,
    nomeOriginal: string | null,
    ctx: PessoasAuditContext,
  ): Promise<TipoDocumentoPersonalizadoDto> {
    const empresaId = await this.empresaDe("alter", ctx, id);
    const atual = await this.doEscopo(id, empresaId);
    if (atual.resposta !== "arquivo") {
      throw new RecusaDeNegocioException("documento_tipo_pede_texto");
    }
    let conferido: ReturnType<typeof conferirArquivoDoDocumento>;
    try {
      conferido = conferirArquivoDoDocumento(arquivo);
      conferirFormatoDoModelo(conferido.formato);
    } catch (erro) {
      if (erro instanceof DocumentoRecusado) {
        throw new RecusaDeNegocioException(erro.motivo);
      }
      if (erro instanceof RespostaRecusada) {
        throw new RecusaDeNegocioException(erro.codigo);
      }
      throw erro;
    }
    let resultado: "aprovado" | "reprovado";
    try {
      resultado = await this.verificador.verificar(arquivo.bytes);
    } catch (e) {
      // T237 — sem antivírus em uso: passa sem verificação.
      if (!semAntivirusEmUso(e)) {
        throw new IndisponibilidadeException(
          "documento_verificacao_indisponivel",
        );
      }
      resultado = "aprovado";
    }
    if (resultado !== "aprovado") {
      throw new RecusaDeNegocioException(
        "documento_modelo_reprovado_antivirus",
      );
    }
    const chave = chaveDoModelo(empresaId, id, randomUUID());
    try {
      await this.armazenamento.gravar(
        chave,
        arquivo.bytes,
        TIPO_DO_FORMATO[conferido.formato],
      );
    } catch {
      throw new ServiceUnavailableException({
        message: "Armazenamento indisponível.",
        codigo: "documento_armazenamento_indisponivel",
      });
    }
    let alterado: TipoDocumentoPersonalizado;
    try {
      alterado = await this.prisma.$transaction(async (tx) => {
        const tipo = await tx.tipoDocumentoPersonalizado.update({
          where: { id },
          data: {
            modeloChave: chave,
            modeloFormato: conferido.formato,
            modeloTamanhoBytes: conferido.tamanhoBytes,
            modeloHashSha256: conferido.hashSha256,
            modeloNomeOriginal: nomeOriginal,
            modeloEnviadoEm: new Date(),
            modeloEnviadoPorId: ctx.actor.id,
          },
        });
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "pessoas_tipo_documento_personalizado_alterado",
          "tipo_documento_personalizado",
          id,
          empresaId,
        );
        return tipo;
      });
    } catch (erro) {
      await this.apagarObjeto(chave);
      throw erro;
    }
    // O modelo anterior deixa de ser usado.
    if (atual.modeloChave) await this.apagarObjeto(atual.modeloChave);
    return dto(alterado);
  }

  /** T217 (R1-06) — tira o arquivo-modelo do tipo. */
  async removerModelo(
    id: string,
    ctx: PessoasAuditContext,
  ): Promise<TipoDocumentoPersonalizadoDto> {
    const empresaId = await this.empresaDe("alter", ctx, id);
    const atual = await this.doEscopo(id, empresaId);
    if (!atual.modeloChave) return dto(atual);
    const alterado = await this.prisma.$transaction(async (tx) => {
      const tipo = await tx.tipoDocumentoPersonalizado.update({
        where: { id },
        data: SEM_MODELO,
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_tipo_documento_personalizado_alterado",
        "tipo_documento_personalizado",
        id,
        empresaId,
      );
      return tipo;
    });
    await this.apagarObjeto(atual.modeloChave);
    return dto(alterado);
  }

  /**
   * T217 (R1-06) — baixa o arquivo-modelo (quem lê os tipos da empresa). O
   * modelo é da empresa, não da pessoa: sem trilha de download.
   */
  async baixarModelo(
    id: string,
    ctx: PessoasAuditContext,
  ): Promise<ModeloBaixado> {
    const empresaId = await this.empresaDe("read", ctx, id);
    const atual = await this.doEscopo(id, empresaId);
    if (!atual.modeloChave || !atual.modeloFormato) {
      throw new RecusaDeNegocioException("documento_modelo_indisponivel");
    }
    let bytes: Buffer | null;
    try {
      bytes = await this.armazenamento.ler(atual.modeloChave);
    } catch {
      throw new ServiceUnavailableException({
        message: "Armazenamento indisponível.",
        codigo: "documento_armazenamento_indisponivel",
      });
    }
    if (!bytes) {
      throw new RecusaDeNegocioException("documento_modelo_indisponivel");
    }
    return {
      bytes,
      tipo: TIPO_DO_FORMATO[atual.modeloFormato],
      nome: `modelo.${atual.modeloFormato}`,
      nomeOriginal: atual.modeloNomeOriginal,
    };
  }

  /** Apaga um objeto que deixou de ser usado; falhar aqui não derruba nada. */
  private async apagarObjeto(chave: string): Promise<void> {
    try {
      await this.armazenamento.apagar(chave);
    } catch {
      // O objeto fica órfão no armazenamento privado, sem registro.
    }
  }

  async arquivar(
    id: string,
    ctx: PessoasAuditContext,
  ): Promise<TipoDocumentoPersonalizadoDto> {
    const empresaId = await this.empresaDe("alter", ctx, id);
    const atual = await this.doEscopo(id, empresaId);
    if (atual.arquivadoEm !== null) return dto(atual);
    const arquivado = await this.prisma.$transaction(async (tx) => {
      const tipo = await tx.tipoDocumentoPersonalizado.update({
        where: { id },
        data: { arquivadoEm: new Date(), arquivadoPorId: ctx.actor.id },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_tipo_documento_personalizado_arquivado",
        "tipo_documento_personalizado",
        id,
        empresaId,
      );
      return tipo;
    });
    return dto(arquivado);
  }

  async reativar(
    id: string,
    ctx: PessoasAuditContext,
  ): Promise<TipoDocumentoPersonalizadoDto> {
    const empresaId = await this.empresaDe("alter", ctx, id);
    const atual = await this.doEscopo(id, empresaId);
    if (atual.arquivadoEm === null) return dto(atual);
    await this.conferirNomeLivre(empresaId, atual.nome, id);
    const reativado = await this.prisma.$transaction(async (tx) => {
      const tipo = await tx.tipoDocumentoPersonalizado.update({
        where: { id },
        data: { arquivadoEm: null, arquivadoPorId: null },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_tipo_documento_personalizado_reativado",
        "tipo_documento_personalizado",
        id,
        empresaId,
      );
      return tipo;
    });
    return dto(reativado);
  }

  // ------------------------------------------------------------ internos

  private tipoDeVinculo(bruto: string | undefined): TipoVinculo | null {
    if (bruto === undefined || bruto === "") return null;
    const permitidos: readonly string[] = [
      "clt",
      "estagio",
      "aprendiz",
      "pj",
      "temporario",
      "outro_controlado",
      "part_time",
      "freelancer",
      "trainee",
    ];
    if (!permitidos.includes(bruto)) {
      throw new CamposRecusadosException([
        { campo: "tipo", motivo: "invalido" },
      ]);
    }
    return bruto as TipoVinculo;
  }

  private conferir(entrada: Record<string, unknown>): TipoConferido {
    try {
      return conferirTipoPersonalizado(entrada);
    } catch (erro) {
      if (erro instanceof TipoRecusado) {
        throw new CamposRecusadosException([
          {
            campo: erro.campo,
            motivo: erro.motivo,
          },
        ]);
      }
      throw erro;
    }
  }

  /** Fora da empresa ativa e inexistente respondem igual (404). */
  private async doEscopo(
    id: string,
    empresaId: string,
  ): Promise<TipoDocumentoPersonalizado> {
    const tipo = await this.prisma.tipoDocumentoPersonalizado.findFirst({
      where: { id, empresaId },
    });
    if (!tipo) throw new NotFoundException();
    return tipo;
  }

  /** Nome único entre os tipos ATIVOS da empresa (409 `nome`/`em_uso`). */
  private async conferirNomeLivre(
    empresaId: string,
    nome: string,
    excetoId: string | null,
  ): Promise<void> {
    const ativos = await this.prisma.tipoDocumentoPersonalizado.findMany({
      where: {
        empresaId,
        arquivadoEm: null,
        ...(excetoId ? { id: { not: excetoId } } : {}),
      },
      select: { nome: true },
    });
    const alvo = nomeComparavel(nome);
    if (ativos.some((t) => nomeComparavel(t.nome) === alvo)) {
      throw new ConflitoDeCamposException([
        { campo: "nome", motivo: "em_uso" },
      ]);
    }
  }
}
