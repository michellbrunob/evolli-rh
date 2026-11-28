import { Injectable, NotFoundException } from "@nestjs/common";
import type {
  GrupoDocumentoColaborador,
  TipoDocumentoPersonalizado,
  TipoVinculo,
} from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import {
  CamposRecusadosException,
  ConflitoDeCamposException,
} from "../../common/erros/recusa-por-campo";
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
  readonly arquivado: boolean;
  readonly arquivadoEm: string | null;
  readonly criadoEm: string;
}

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
      ...entrada,
    });
    if (atual.arquivadoEm === null) {
      await this.conferirNomeLivre(empresaId, conferido.nome, id);
    }
    const alterado = await this.prisma.$transaction(async (tx) => {
      const tipo = await tx.tipoDocumentoPersonalizado.update({
        where: { id },
        data: conferido,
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
    return dto(alterado);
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
