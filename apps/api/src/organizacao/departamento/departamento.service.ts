import { Injectable } from "@nestjs/common";
import { Departamento, Prisma, StatusOrganizacional } from "@prisma/client";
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
  CriarDepartamentoDto,
  ListarReferenciasQueryDto,
} from "../dto/organizacao.dto";
import { filtroDeBuscaPorCodigoOuNome } from "../busca-referencias.util";

/**
 * Departamento — nível organizacional principal, pertencente à **empresa** e
 * atravessando unidades (Baseline V1, item 1).
 *
 * É estrutura, **não** fronteira de autorização (item 2): nenhuma checagem de
 * acesso usa `departamentoId`, e ele não existe em `access_user` nem em
 * `audit_event`.
 */
@Injectable()
export class DepartamentoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: OrganizacaoAuditoriaService,
  ) {}

  async criar(
    dto: CriarDepartamentoDto,
    ctx: OrganizacaoAuditContext,
  ): Promise<Departamento> {
    const escopo = resolverEscopo(ctx.actor);
    const empresa = await resolverEmpresaPai(
      this.prisma,
      escopo,
      dto.empresaId,
    );
    if (!empresa) {
      return this.auditoria.negarAcesso(
        ctx,
        "departamento",
        null,
        dto.empresaId,
      );
    }
    if (!podeAcessar(ctx.actor, "departamento", "create", empresa.id)) {
      return this.auditoria.negarAcesso(ctx, "departamento", null, empresa.id);
    }

    // T197 — sem código: criação inline da Nova admissão, com o código gerado
    // aqui e nome repetido recusado (`criacao-automatica.ts`).
    if (dto.codigo === undefined) {
      return criarComCodigoAutomatico({
        prisma: this.prisma,
        tipo: "departamento",
        prefixo: "DEP",
        empresaId: empresa.id,
        nome: dto.nome,
        porNome: (tx, filtro) => tx.departamento.findMany({ where: filtro }),
        codigosUsados: (tx, empresaId, codigos) =>
          tx.departamento.findMany({
            where: { empresaId, codigo: { in: codigos } },
            select: { codigo: true },
          }),
        criar: (tx, dados) => tx.departamento.create({ data: dados }),
        auditar: (tx, criado) =>
          this.auditoria.registrarMutacao(
            tx,
            ctx,
            "organizacao_departamento_criado",
            "departamento",
            criado.id,
            criado.empresaId,
          ),
      });
    }
    const codigo = dto.codigo;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const criado = await tx.departamento.create({
          data: { empresaId: empresa.id, codigo, nome: dto.nome },
        });

        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "organizacao_departamento_criado",
          "departamento",
          criado.id,
          criado.empresaId,
        );

        return criado;
      });
    } catch (error) {
      traduzirErroPrisma(error);
    }
  }

  async listar(
    query: ListarReferenciasQueryDto,
    ctx: OrganizacaoAuditContext,
  ): Promise<ResultadoPaginado<Departamento>> {
    const escopo = resolverEscopo(ctx.actor);
    const filtro = intersectarEmpresaSolicitada(escopo, query.empresaId);

    if (filtro === null) {
      return {
        itens: [],
        pagina: query.pagina,
        tamanhoPagina: query.tamanhoPagina,
        total: 0,
      };
    }

    const where: Prisma.DepartamentoWhereInput = {
      ...filtro,
      ...(query.status ? { status: query.status } : {}),
      // T196 — busca por código ou nome, antes da paginação.
      ...filtroDeBuscaPorCodigoOuNome(query.busca),
    };

    const [itens, total] = await Promise.all([
      this.prisma.departamento.findMany({
        where,
        orderBy: { codigo: "asc" },
        skip: deslocamento(query.pagina, query.tamanhoPagina),
        take: query.tamanhoPagina,
      }),
      this.prisma.departamento.count({ where }),
    ]);

    await this.auditoria.registrarConsultaAmpla(
      escopo,
      ctx,
      "departamento",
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
    departamentoId: string,
    ctx: OrganizacaoAuditContext,
  ): Promise<Departamento> {
    const escopo = resolverEscopo(ctx.actor);
    const departamento = await this.carregarNoEscopo(
      departamentoId,
      ctx,
      escopo,
      "read",
    );

    await this.auditoria.registrarConsultaAmpla(
      escopo,
      ctx,
      "departamento",
      departamento.id,
      departamento.empresaId,
    );

    return departamento;
  }

  async atualizar(
    departamentoId: string,
    dto: AtualizarNoOrganizacionalDto,
    ctx: OrganizacaoAuditContext,
  ): Promise<Departamento> {
    const escopo = resolverEscopo(ctx.actor);
    const departamento = await this.carregarNoEscopo(
      departamentoId,
      ctx,
      escopo,
      "alter",
    );

    return this.prisma.$transaction(async (tx) => {
      const atualizado = await tx.departamento.update({
        where: { id: departamento.id },
        data: { nome: dto.nome },
      });

      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "organizacao_departamento_atualizado",
        "departamento",
        atualizado.id,
        atualizado.empresaId,
      );

      return atualizado;
    });
  }

  async inativar(
    departamentoId: string,
    ctx: OrganizacaoAuditContext,
  ): Promise<Departamento> {
    const escopo = resolverEscopo(ctx.actor);
    const departamento = await this.carregarNoEscopo(
      departamentoId,
      ctx,
      escopo,
      "manage",
    );
    assertAindaAtivo(departamento.status);

    // Áreas ativas bloqueiam — sem cascata (R-INA-2). Equipes ativas saem
    // junto (T233, D2): a tela não tem mais onde inativá-las.
    const [areasAtivas, equipes] = await Promise.all([
      this.prisma.area.count({
        where: {
          departamentoId: departamento.id,
          status: StatusOrganizacional.ativo,
        },
      }),
      lerEquipesAtivas(this.prisma, { departamentoId: departamento.id }),
    ]);
    assertSemFilhosAtivos(areasAtivas);
    // RI-O1 (Fatia 2): alocacao vigente de vinculo ativo tambem bloqueia,
    // inclusive nas equipes que sairiam junto. A recusa nao revela o
    // dependente.
    assertSemFilhosAtivos(
      await contarDependentesFuncionaisAtivos(
        this.prisma,
        equipes.length === 0
          ? { departamentoId: departamento.id }
          : {
              OR: [
                { departamentoId: departamento.id },
                { equipeId: { in: equipes.map((e) => e.id) } },
              ],
            },
      ),
    );

    return this.prisma.$transaction(async (tx) => {
      await inativarEquipesJunto(tx, this.auditoria, ctx, equipes);
      const inativado = await tx.departamento.update({
        where: { id: departamento.id },
        data: { status: StatusOrganizacional.inativo },
      });

      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "organizacao_departamento_inativado",
        "departamento",
        inativado.id,
        inativado.empresaId,
      );

      return inativado;
    });
  }

  /**
   * R-INA-5: reativação explícita e auditada, condicionada a a empresa pai
   * estar ativa (ver `assertPaisAtivosParaReativar`).
   */
  async reativar(
    departamentoId: string,
    ctx: OrganizacaoAuditContext,
  ): Promise<Departamento> {
    const escopo = resolverEscopo(ctx.actor);
    const departamento = await this.carregarNoEscopo(
      departamentoId,
      ctx,
      escopo,
      "manage",
    );
    assertAindaInativo(departamento.status);

    const empresa = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: departamento.empresaId },
      select: { status: true },
    });
    assertPaisAtivosParaReativar([empresa.status]);

    return this.prisma.$transaction(async (tx) => {
      const reativado = await tx.departamento.update({
        where: { id: departamento.id },
        data: { status: StatusOrganizacional.ativo },
      });

      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "organizacao_departamento_reativado",
        "departamento",
        reativado.id,
        reativado.empresaId,
      );

      return reativado;
    });
  }

  private async carregarNoEscopo(
    departamentoId: string,
    ctx: OrganizacaoAuditContext,
    escopo: EscopoOrganizacional,
    action: "read" | "alter" | "manage",
  ): Promise<Departamento> {
    const departamento = await this.prisma.departamento.findFirst({
      where: { id: departamentoId, ...filtroEmpresa(escopo) },
    });

    if (!departamento) {
      // Inexistente e fora do escopo respondem igual (404), mas a tentativa
      // fica registrada como `denied` na trilha (spec §9/§10).
      return this.auditoria.negarAcesso(
        ctx,
        "departamento",
        departamentoId,
        null,
      );
    }

    if (
      !podeAcessar(ctx.actor, "departamento", action, departamento.empresaId)
    ) {
      return this.auditoria.negarAcesso(
        ctx,
        "departamento",
        departamento.id,
        departamento.empresaId,
      );
    }

    return departamento;
  }
}
