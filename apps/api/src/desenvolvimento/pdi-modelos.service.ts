import { ForbiddenException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { CamposRecusadosException } from "../common/erros/recusa-por-campo";
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import {
  MODELOS_DO_SISTEMA,
  modeloDoSistema,
  type CategoriaDoModelo,
  type ConteudoDoModelo,
} from "./modelos-do-sistema";
import { conferirModelo, contagensDoModelo } from "./modelos-pdi.regras";
import type { CadenciaPdi, FocoPdi } from "./pdi.tipos";

type Db = Prisma.TransactionClient;

export interface ModeloResumo {
  id: string;
  origem: "sistema" | "empresa";
  nome: string;
  descricao: string | null;
  foco: FocoPdi | null;
  publico: string | null;
  duracaoMeses: number;
  cadencia: CadenciaPdi;
  pontos: number;
  entregaveis: number;
  categorias: number;
  /** As chaves das categorias com pontos ("propria" para a da empresa). */
  chavesDasCategorias: string[];
  /** Quantos PDIs da empresa nasceram deste modelo. */
  usos: number;
  editavel: boolean;
}

export interface ModeloDetalhe extends ModeloResumo {
  tituloSugerido: string | null;
  plano: CategoriaDoModelo[];
  /** "Onde foi usado": os PDIs da empresa criados a partir dele. */
  usadoEm: {
    pdiId: string;
    titulo: string | null;
    colaborador: string;
    estado: string;
  }[];
}

/**
 * T218 — modelos de PDI: os 2 do sistema (só leitura; duplicar para a
 * empresa para mudar) e os da empresa (criar, alterar, excluir — lógico —
 * e duplicar). Usar um modelo copia o conteúdo para o PDI, sem vínculo.
 */
@Injectable()
export class PdiModelosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PessoasAuditoriaService,
  ) {}

  private empresa(ctx: PessoasAuditContext): string {
    if (!ctx.actor.companyId) throw new ForbiddenException();
    return ctx.actor.companyId;
  }

  /** O conteúdo do modelo (do sistema ou da empresa), ou `null`. */
  async conteudo(
    db: Db,
    id: string,
    empresaId: string,
  ): Promise<ConteudoDoModelo | null> {
    const sistema = modeloDoSistema(id);
    if (sistema) return sistema;
    const linha = await db.pdiModelo.findFirst({
      where: { id, empresaId, excluidoEm: null },
    });
    return linha ? this.conteudoDaLinha(linha) : null;
  }

  private conteudoDaLinha(
    l: Prisma.PdiModeloGetPayload<object>,
  ): ConteudoDoModelo {
    return {
      nome: l.nome,
      descricao: l.descricao,
      tituloSugerido: l.tituloSugerido,
      foco: l.foco,
      publico: l.publico,
      duracaoMeses: l.duracaoMeses,
      cadencia: l.cadencia,
      categorias: l.plano as unknown as CategoriaDoModelo[],
    };
  }

  private resumo(
    id: string,
    origem: "sistema" | "empresa",
    c: ConteudoDoModelo,
    usos: number,
  ): ModeloResumo {
    return {
      id,
      origem,
      nome: c.nome,
      descricao: c.descricao,
      foco: c.foco,
      publico: c.publico,
      duracaoMeses: c.duracaoMeses,
      cadencia: c.cadencia,
      ...contagensDoModelo(c.categorias),
      usos,
      editavel: origem === "empresa",
    };
  }

  private async usos(empresaId: string): Promise<Map<string, number>> {
    const g = await this.prisma.pdi.groupBy({
      by: ["modeloOrigemId"],
      where: { empresaId, modeloOrigemId: { not: null } },
      _count: { _all: true },
    });
    return new Map(g.map((x) => [x.modeloOrigemId as string, x._count._all]));
  }

  async listar(
    origem: "todos" | "sistema" | "empresa" | undefined,
    ctx: PessoasAuditContext,
  ): Promise<ModeloResumo[]> {
    const empresaId = this.empresa(ctx);
    const usos = await this.usos(empresaId);
    const itens: ModeloResumo[] = [];
    if (origem !== "empresa") {
      itens.push(
        ...MODELOS_DO_SISTEMA.map((m) =>
          this.resumo(m.id, "sistema", m, usos.get(m.id) ?? 0),
        ),
      );
    }
    if (origem !== "sistema") {
      const linhas = await this.prisma.pdiModelo.findMany({
        where: { empresaId, excluidoEm: null },
        orderBy: [{ nome: "asc" }, { id: "asc" }],
      });
      itens.push(
        ...linhas.map((l) =>
          this.resumo(
            l.id,
            "empresa",
            this.conteudoDaLinha(l),
            usos.get(l.id) ?? 0,
          ),
        ),
      );
    }
    return itens;
  }

  async obter(id: string, ctx: PessoasAuditContext): Promise<ModeloDetalhe> {
    const empresaId = this.empresa(ctx);
    const conteudo = await this.conteudo(this.prisma, id, empresaId);
    if (!conteudo) {
      return this.auditoria.negarAcesso(ctx, "modelo_pdi", id, empresaId);
    }
    const origem = modeloDoSistema(id) ? "sistema" : "empresa";
    const usados = await this.prisma.pdi.findMany({
      where: { empresaId, modeloOrigemId: id },
      orderBy: [{ criadoEm: "desc" }, { id: "asc" }],
      select: {
        id: true,
        titulo: true,
        estado: true,
        colaborador: { select: { nome: true } },
      },
    });
    return {
      ...this.resumo(id, origem, conteudo, usados.length),
      tituloSugerido: conteudo.tituloSugerido,
      plano: conteudo.categorias,
      usadoEm: usados.map((u) => ({
        pdiId: u.id,
        titulo: u.titulo,
        colaborador: u.colaborador.nome,
        estado: u.estado,
      })),
    };
  }

  private conferir(corpo: Record<string, unknown>): ConteudoDoModelo {
    const r = conferirModelo(corpo);
    if (!r.ok) {
      throw new CamposRecusadosException(
        r.erros as unknown as ConstructorParameters<
          typeof CamposRecusadosException
        >[0],
      );
    }
    return r.valor;
  }

  private dadosDaLinha(c: ConteudoDoModelo) {
    return {
      nome: c.nome,
      descricao: c.descricao,
      tituloSugerido: c.tituloSugerido,
      foco: c.foco,
      publico: c.publico,
      duracaoMeses: c.duracaoMeses,
      cadencia: c.cadencia,
      plano: c.categorias as unknown as Prisma.InputJsonValue,
    };
  }

  async criar(
    corpo: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ): Promise<ModeloDetalhe> {
    const empresaId = this.empresa(ctx);
    const c = this.conferir(corpo);
    const id = await this.prisma.$transaction(async (tx) => {
      const novo = await tx.pdiModelo.create({
        data: { ...this.dadosDaLinha(c), empresaId, criadoPorId: ctx.actor.id },
        select: { id: true },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_modelo_criado",
        "modelo_pdi",
        novo.id,
        empresaId,
      );
      return novo.id;
    });
    return this.obter(id, ctx);
  }

  async alterar(
    id: string,
    corpo: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ): Promise<ModeloDetalhe> {
    const empresaId = this.empresa(ctx);
    if (modeloDoSistema(id)) throw new ForbiddenException();
    const c = this.conferir(corpo);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.pdiModelo.updateMany({
        where: { id, empresaId, excluidoEm: null },
        data: this.dadosDaLinha(c),
      });
      if (r.count === 0) {
        return this.auditoria.negarAcesso(ctx, "modelo_pdi", id, empresaId);
      }
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_modelo_alterado",
        "modelo_pdi",
        id,
        empresaId,
      );
    });
    return this.obter(id, ctx);
  }

  async excluir(id: string, ctx: PessoasAuditContext): Promise<void> {
    const empresaId = this.empresa(ctx);
    if (modeloDoSistema(id)) throw new ForbiddenException();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.pdiModelo.updateMany({
        where: { id, empresaId, excluidoEm: null },
        data: { excluidoEm: new Date(), excluidoPorId: ctx.actor.id },
      });
      if (r.count === 0) {
        return this.auditoria.negarAcesso(ctx, "modelo_pdi", id, empresaId);
      }
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_modelo_excluido",
        "modelo_pdi",
        id,
        empresaId,
      );
    });
  }

  /** Duplicar (do sistema ou da empresa) para os modelos da empresa. */
  async duplicar(id: string, ctx: PessoasAuditContext): Promise<ModeloDetalhe> {
    const empresaId = this.empresa(ctx);
    const c = await this.conteudo(this.prisma, id, empresaId);
    if (!c) {
      return this.auditoria.negarAcesso(ctx, "modelo_pdi", id, empresaId);
    }
    const nome = `${c.nome} (cópia)`.slice(0, 120);
    const novoId = await this.prisma.$transaction(async (tx) => {
      const novo = await tx.pdiModelo.create({
        data: {
          ...this.dadosDaLinha({ ...c, nome }),
          empresaId,
          criadoPorId: ctx.actor.id,
        },
        select: { id: true },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_modelo_criado",
        "modelo_pdi",
        novo.id,
        empresaId,
      );
      return novo.id;
    });
    return this.obter(novoId, ctx);
  }
}
