import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type AccessUser, type AuditAction } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import { podeAdministrarOSistema } from "../sistema/somente-master-tecnico.guard";
import {
  SITUACOES_DO_QUADRO,
  conferirRevisao,
  conferirSugestao,
} from "./regras-roadmap";
import { RecusaDoRoadmapException, conferir } from "./recusa-do-roadmap";

const SELECAO_DE_QUEM_SUGERIU = {
  email: true,
  nomeExibicao: true,
} as const;

type ItemComRelacoes = Prisma.ItemRoadmapGetPayload<{
  include: {
    sugeridoPor: { select: typeof SELECAO_DE_QUEM_SUGERIU };
    _count: { select: { curtidas: true } };
    curtidas: { select: { contaId: true } };
  };
}>;

function ehCuradoria(actor: AccessUser): boolean {
  return podeAdministrarOSistema(actor.role);
}

function nomeDaConta(c: { nomeExibicao: string | null; email: string }) {
  return c.nomeExibicao?.trim() || c.email.split("@")[0] || c.email;
}

/**
 * T241 — Roadmap (docs/decisions/t241-roadmap.md). Um quadro só, de todas
 * as empresas (R-210): quem usa o painel vê as quatro colunas, curte e
 * sugere; a sugestão entra pendente e só o master técnico a cura (D1).
 * Sem e-mails (D2) e sem IA (R-219).
 */
@Injectable()
export class RoadmapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditService,
  ) {}

  private async trilha(
    tx: Prisma.TransactionClient,
    ctx: PessoasAuditContext,
    action: AuditAction,
    itemId: string,
  ): Promise<void> {
    await this.auditoria.record(
      {
        actorType: "user",
        actorUserId: ctx.actor.id,
        actorRole: ctx.actor.role,
        companyId: ctx.actor.companyId,
        action,
        resource: "roadmap_item",
        resourceId: itemId,
        ip: ctx.metadata.ip,
        userAgent: ctx.metadata.userAgent,
        result: "success",
        requestId: ctx.metadata.requestId,
      },
      tx,
    );
  }

  private incluir(contaId: string) {
    return {
      sugeridoPor: { select: SELECAO_DE_QUEM_SUGERIU },
      _count: { select: { curtidas: true } },
      curtidas: { where: { contaId }, select: { contaId: true } },
    } as const;
  }

  private visao(
    item: ItemComRelacoes,
    curadoria: boolean,
    empresas: ReadonlyMap<string, string>,
  ) {
    return {
      numero: item.numero,
      titulo: item.titulo,
      descricao: item.descricao,
      situacao: item.situacao,
      destaque: item.destaque,
      curtidas: item._count.curtidas,
      curtidoPorMim: item.curtidas.length > 0,
      criadoEm: item.criadoEm.toISOString(),
      // R-217/R-218 — só a curadoria vê quem sugeriu e o texto original.
      ...(curadoria
        ? {
            textoOriginal: item.textoOriginal,
            sugeridoPor: item.sugeridoPor
              ? {
                  nome: nomeDaConta(item.sugeridoPor),
                  email: item.sugeridoPor.email,
                  empresa: item.empresaId
                    ? (empresas.get(item.empresaId) ?? null)
                    : null,
                }
              : null,
          }
        : {}),
    };
  }

  private async nomesDasEmpresas(
    itens: readonly { empresaId: string | null }[],
  ): Promise<Map<string, string>> {
    const ids = [
      ...new Set(itens.map((i) => i.empresaId).filter((x): x is string => !!x)),
    ];
    if (ids.length === 0) return new Map();
    const empresas = await this.prisma.empresa.findMany({
      where: { id: { in: ids } },
      select: { id: true, nome: true },
    });
    return new Map(empresas.map((e) => [e.id, e.nome]));
  }

  /**
   * R-212/R-216/R-217 — o quadro (só as quatro colunas) ou, para o master,
   * também as pendentes. Recusados ficam só na trilha. Mais novo primeiro.
   */
  async listar(ctx: PessoasAuditContext) {
    const curadoria = ehCuradoria(ctx.actor);
    const itens = await this.prisma.itemRoadmap.findMany({
      where: curadoria
        ? { situacao: { not: "recusado" } }
        : { situacao: { in: [...SITUACOES_DO_QUADRO] } },
      include: this.incluir(ctx.actor.id),
      orderBy: [{ criadoEm: "desc" }, { numero: "desc" }],
      take: 1000,
    });
    const empresas = curadoria
      ? await this.nomesDasEmpresas(itens)
      : new Map<string, string>();
    return {
      curadoria,
      itens: itens.map((i) => this.visao(i, curadoria, empresas)),
    };
  }

  /** R-215 — a sugestão entra pendente (a curadoria não sugere). */
  async sugerir(corpo: Record<string, unknown>, ctx: PessoasAuditContext) {
    if (ehCuradoria(ctx.actor)) {
      throw new RecusaDoRoadmapException("curadoria_nao_sugere");
    }
    const sugestao = conferir(() => conferirSugestao(corpo));
    const item = await this.prisma.$transaction(async (tx) => {
      const criado = await tx.itemRoadmap.create({
        data: {
          titulo: sugestao.titulo,
          descricao: sugestao.descricao,
          textoOriginal: sugestao.texto,
          situacao: "pendente",
          sugeridoPorId: ctx.actor.id,
          empresaId: ctx.actor.companyId,
        },
      });
      await this.trilha(tx, ctx, "roadmap_sugestao_enviada", criado.id);
      return criado;
    });
    return { numero: item.numero };
  }

  /**
   * R-214 — curtir alterna; uma curtida por conta e item; só itens do
   * quadro. Curtidas não entram na trilha (R-220).
   */
  async curtir(numero: number, ctx: PessoasAuditContext) {
    const item = await this.prisma.itemRoadmap.findUnique({
      where: { numero },
      select: { id: true, situacao: true },
    });
    if (
      !item ||
      !(SITUACOES_DO_QUADRO as readonly string[]).includes(item.situacao)
    ) {
      throw new NotFoundException();
    }
    const chave = { itemId: item.id, contaId: ctx.actor.id };
    const removidas = await this.prisma.curtidaRoadmap.deleteMany({
      where: chave,
    });
    let curtido = false;
    if (removidas.count === 0) {
      try {
        await this.prisma.curtidaRoadmap.create({ data: chave });
      } catch (e) {
        // Dois cliques ao mesmo tempo: a outra requisição já curtiu.
        if (
          !(e instanceof Prisma.PrismaClientKnownRequestError) ||
          e.code !== "P2002"
        ) {
          throw e;
        }
      }
      curtido = true;
    }
    const curtidas = await this.prisma.curtidaRoadmap.count({
      where: { itemId: item.id },
    });
    return { curtido, curtidas };
  }

  private async daCuradoria(numero: number, ctx: PessoasAuditContext) {
    if (!ehCuradoria(ctx.actor)) throw new ForbiddenException();
    const item = await this.prisma.itemRoadmap.findUnique({
      where: { numero },
      select: { id: true, situacao: true },
    });
    if (!item) throw new NotFoundException();
    return item;
  }

  private async umItem(id: string, ctx: PessoasAuditContext) {
    const item = await this.prisma.itemRoadmap.findUniqueOrThrow({
      where: { id },
      include: this.incluir(ctx.actor.id),
    });
    return this.visao(item, true, await this.nomesDasEmpresas([item]));
  }

  /** R-218 — o master revisa: título, descrição, situação e destaque. */
  async revisar(
    numero: number,
    corpo: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ) {
    const { id } = await this.daCuradoria(numero, ctx);
    const revisao = conferir(() => conferirRevisao(corpo));
    // Recusado pela Situação vale o mesmo que o botão Recusar: sem destaque
    // e a mesma ação na trilha.
    const recusa = revisao.situacao === "recusado";
    await this.prisma.$transaction(async (tx) => {
      await tx.itemRoadmap.update({
        where: { id },
        data: recusa ? { ...revisao, destaque: false } : revisao,
      });
      await this.trilha(
        tx,
        ctx,
        recusa ? "roadmap_item_recusado" : "roadmap_item_alterado",
        id,
      );
    });
    return this.umItem(id, ctx);
  }

  /** R-217/R-218 — recusar tira do quadro e da curadoria. */
  async recusar(numero: number, ctx: PessoasAuditContext) {
    const { id } = await this.daCuradoria(numero, ctx);
    await this.prisma.$transaction(async (tx) => {
      await tx.itemRoadmap.update({
        where: { id },
        data: { situacao: "recusado", destaque: false },
      });
      await this.trilha(tx, ctx, "roadmap_item_recusado", id);
    });
    return { numero, situacao: "recusado" as const };
  }

  /** R-218 — excluir apaga o item e as curtidas. */
  async excluir(numero: number, ctx: PessoasAuditContext) {
    const { id } = await this.daCuradoria(numero, ctx);
    await this.prisma.$transaction(async (tx) => {
      await tx.itemRoadmap.delete({ where: { id } });
      await this.trilha(tx, ctx, "roadmap_item_excluido", id);
    });
  }
}
