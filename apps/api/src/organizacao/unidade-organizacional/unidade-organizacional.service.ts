import { Injectable } from "@nestjs/common";
import {
  Prisma,
  StatusOrganizacional,
  UnidadeOrganizacional,
} from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { OrganizacaoAuditoriaService } from "../organizacao-auditoria.service";
import {
  OrganizacaoAuditContext,
  ResultadoPaginado,
} from "../organizacao.types";
import {
  EscopoOrganizacional,
  filtroEmpresa,
  intersectarEmpresaSolicitada,
  resolverEscopo,
} from "../escopo.util";
import { podeAcessar } from "../autorizacao.util";
import { traduzirErroPrisma } from "../prisma-erro.util";
import {
  inativarEquipesJunto,
  lerEquipesAtivas,
} from "../equipe/inativar-equipes-junto";
import { criarComCodigoAutomatico } from "../criacao-automatica";
import {
  assertAindaAtivo,
  assertAindaInativo,
  assertPaisAtivosParaReativar,
  assertSemFilhosAtivos,
  contarDependentesFuncionaisAtivos,
  deslocamento,
  resolverEmpresaPai,
} from "../validacao.util";
import {
  AtualizarNoOrganizacionalDto,
  CriarUnidadeOrganizacionalDto,
  ListarReferenciasQueryDto,
} from "../dto/organizacao.dto";
import { filtroDeBuscaPorCodigoOuNome } from "../busca-referencias.util";

/** UnidadeOrganizacional — estabelecimento/filial/local de uma empresa (§3.2). */
@Injectable()
export class UnidadeOrganizacionalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: OrganizacaoAuditoriaService,
  ) {}

  async criar(
    dto: CriarUnidadeOrganizacionalDto,
    ctx: OrganizacaoAuditContext,
  ): Promise<UnidadeOrganizacional> {
    const escopo = resolverEscopo(ctx.actor);
    const empresa = await resolverEmpresaPai(
      this.prisma,
      escopo,
      dto.empresaId,
    );
    if (!empresa) {
      return this.auditoria.negarAcesso(
        ctx,
        "unidade_organizacional",
        null,
        dto.empresaId,
      );
    }
    if (
      !podeAcessar(ctx.actor, "unidade_organizacional", "create", empresa.id)
    ) {
      return this.auditoria.negarAcesso(
        ctx,
        "unidade_organizacional",
        null,
        empresa.id,
      );
    }

    // T197 — sem código: criação inline da Nova admissão, com o código gerado
    // aqui e nome repetido recusado (`criacao-automatica.ts`).
    if (dto.codigo === undefined) {
      return criarComCodigoAutomatico({
        prisma: this.prisma,
        tipo: "unidade_organizacional",
        prefixo: "UNI",
        empresaId: empresa.id,
        nome: dto.nome,
        porNome: (tx, filtro) =>
          tx.unidadeOrganizacional.findMany({ where: filtro }),
        codigosUsados: (tx, empresaId, codigos) =>
          tx.unidadeOrganizacional.findMany({
            where: { empresaId, codigo: { in: codigos } },
            select: { codigo: true },
          }),
        criar: (tx, dados) => tx.unidadeOrganizacional.create({ data: dados }),
        auditar: (tx, criada) =>
          this.auditoria.registrarMutacao(
            tx,
            ctx,
            "organizacao_unidade_organizacional_criada",
            "unidade_organizacional",
            criada.id,
            criada.empresaId,
          ),
      });
    }
    const codigo = dto.codigo;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const criada = await tx.unidadeOrganizacional.create({
          data: { empresaId: empresa.id, codigo, nome: dto.nome },
        });

        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "organizacao_unidade_organizacional_criada",
          "unidade_organizacional",
          criada.id,
          criada.empresaId,
        );

        return criada;
      });
    } catch (error) {
      traduzirErroPrisma(error);
    }
  }

  async listar(
    query: ListarReferenciasQueryDto,
    ctx: OrganizacaoAuditContext,
  ): Promise<ResultadoPaginado<UnidadeOrganizacional>> {
    const escopo = resolverEscopo(ctx.actor);
    const filtro = intersectarEmpresaSolicitada(escopo, query.empresaId);

    if (filtro === null) {
      // Empresa pedida fora do escopo: página vazia, nunca erro — erro
      // confirmaria a existência da empresa alheia.
      return {
        itens: [],
        pagina: query.pagina,
        tamanhoPagina: query.tamanhoPagina,
        total: 0,
      };
    }

    const where: Prisma.UnidadeOrganizacionalWhereInput = {
      ...filtro,
      ...(query.status ? { status: query.status } : {}),
      // T196 — busca por código ou nome, antes da paginação.
      ...filtroDeBuscaPorCodigoOuNome(query.busca),
    };

    const [itens, total] = await Promise.all([
      this.prisma.unidadeOrganizacional.findMany({
        where,
        orderBy: { codigo: "asc" },
        skip: deslocamento(query.pagina, query.tamanhoPagina),
        take: query.tamanhoPagina,
      }),
      this.prisma.unidadeOrganizacional.count({ where }),
    ]);

    await this.auditoria.registrarConsultaAmpla(
      escopo,
      ctx,
      "unidade_organizacional",
      null,
      filtro.empresaId ?? null,
    );

    return {
      itens,
      pagina: query.pagina,
      tamanhoPagina: query.tamanhoPagina,
      total,
    };
  }

  async detalhar(
    unidadeId: string,
    ctx: OrganizacaoAuditContext,
  ): Promise<UnidadeOrganizacional> {
    const escopo = resolverEscopo(ctx.actor);
    const unidade = await this.carregarNoEscopo(unidadeId, ctx, escopo, "read");

    await this.auditoria.registrarConsultaAmpla(
      escopo,
      ctx,
      "unidade_organizacional",
      unidade.id,
      unidade.empresaId,
    );

    return unidade;
  }

  async atualizar(
    unidadeId: string,
    dto: AtualizarNoOrganizacionalDto,
    ctx: OrganizacaoAuditContext,
  ): Promise<UnidadeOrganizacional> {
    const escopo = resolverEscopo(ctx.actor);
    const unidade = await this.carregarNoEscopo(
      unidadeId,
      ctx,
      escopo,
      "alter",
    );

    return this.prisma.$transaction(async (tx) => {
      const atualizada = await tx.unidadeOrganizacional.update({
        where: { id: unidade.id },
        data: { nome: dto.nome },
      });

      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "organizacao_unidade_organizacional_atualizada",
        "unidade_organizacional",
        atualizada.id,
        atualizada.empresaId,
      );

      return atualizada;
    });
  }

  async inativar(
    unidadeId: string,
    ctx: OrganizacaoAuditContext,
  ): Promise<UnidadeOrganizacional> {
    const escopo = resolverEscopo(ctx.actor);
    const unidade = await this.carregarNoEscopo(
      unidadeId,
      ctx,
      escopo,
      "manage",
    );
    assertAindaAtivo(unidade.status);

    // Equipes ativas vinculadas saem junto (T233, D2): a tela não tem mais
    // onde inativá-las.
    const equipes = await lerEquipesAtivas(this.prisma, {
      unidadeOrganizacionalId: unidade.id,
    });
    // RI-O1 (Fatia 2): alocacao vigente de vinculo ativo tambem bloqueia,
    // inclusive nas equipes que sairiam junto. A recusa nao revela o
    // dependente.
    assertSemFilhosAtivos(
      await contarDependentesFuncionaisAtivos(
        this.prisma,
        equipes.length === 0
          ? { unidadeOrganizacionalId: unidade.id }
          : {
              OR: [
                { unidadeOrganizacionalId: unidade.id },
                { equipeId: { in: equipes.map((e) => e.id) } },
              ],
            },
      ),
    );

    return this.prisma.$transaction(async (tx) => {
      await inativarEquipesJunto(tx, this.auditoria, ctx, equipes);
      const inativada = await tx.unidadeOrganizacional.update({
        where: { id: unidade.id },
        data: { status: StatusOrganizacional.inativo },
      });

      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "organizacao_unidade_organizacional_inativada",
        "unidade_organizacional",
        inativada.id,
        inativada.empresaId,
      );

      return inativada;
    });
  }

  /**
   * R-INA-5: reativação explícita e auditada, condicionada a a empresa pai
   * estar ativa — reativar sob pai inativo recriaria pela porta dos fundos o
   * estado que R-INA-3 proíbe na criação.
   */
  async reativar(
    unidadeId: string,
    ctx: OrganizacaoAuditContext,
  ): Promise<UnidadeOrganizacional> {
    const escopo = resolverEscopo(ctx.actor);
    const unidade = await this.carregarNoEscopo(
      unidadeId,
      ctx,
      escopo,
      "manage",
    );
    assertAindaInativo(unidade.status);

    const empresa = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: unidade.empresaId },
      select: { status: true },
    });
    assertPaisAtivosParaReativar([empresa.status]);

    return this.prisma.$transaction(async (tx) => {
      const reativada = await tx.unidadeOrganizacional.update({
        where: { id: unidade.id },
        data: { status: StatusOrganizacional.ativo },
      });

      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "organizacao_unidade_organizacional_reativada",
        "unidade_organizacional",
        reativada.id,
        reativada.empresaId,
      );

      return reativada;
    });
  }

  private async carregarNoEscopo(
    unidadeId: string,
    ctx: OrganizacaoAuditContext,
    escopo: EscopoOrganizacional,
    action: "read" | "alter" | "manage",
  ): Promise<UnidadeOrganizacional> {
    const unidade = await this.prisma.unidadeOrganizacional.findFirst({
      where: { id: unidadeId, ...filtroEmpresa(escopo) },
    });

    if (!unidade) {
      // Inexistente e fora do escopo respondem igual (404), mas a tentativa
      // fica registrada como `denied` na trilha (spec §9/§10).
      return this.auditoria.negarAcesso(
        ctx,
        "unidade_organizacional",
        unidadeId,
        null,
      );
    }

    if (
      !podeAcessar(
        ctx.actor,
        "unidade_organizacional",
        action,
        unidade.empresaId,
      )
    ) {
      return this.auditoria.negarAcesso(
        ctx,
        "unidade_organizacional",
        unidade.id,
        unidade.empresaId,
      );
    }

    return unidade;
  }
}
