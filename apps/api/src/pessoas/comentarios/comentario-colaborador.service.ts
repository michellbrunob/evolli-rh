import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { CamposRecusadosException } from "../../common/erros/recusa-por-campo";
import { PessoasAuditoriaService } from "../pessoas-auditoria.service";
import { resolverEscopoPessoas } from "../escopo-pessoas.util";
import { PessoasAuditContext } from "../pessoas.types";
import {
  AUTOR_DA_VERSAO,
  nomeDeQuemEnviou,
} from "../documentos-colaborador/documento-colaborador.projecao";
import { conferirConteudoDoComentario } from "./conteudo-comentario";

/** Comentários por página na aba (mais recentes primeiro). */
export const COMENTARIOS_POR_PAGINA = 30;

export interface AutorDoComentario {
  nome: string;
  iniciais: string;
  /** Só quando o autor é quem está vendo (a foto é da própria conta). */
  fotoVersao: string | null;
}

export interface ComentarioProjetado {
  id: string;
  conteudo: string;
  autor: AutorDoComentario;
  criadoEm: string;
  editadoEm: string | null;
  doAutor: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
}

export interface ListaDeComentarios {
  itens: ComentarioProjetado[];
  total: number;
  pagina: number;
  porPagina: number;
  autorAtual: AutorDoComentario;
}

const SELECAO_DO_AUTOR = {
  id: true,
  ...AUTOR_DA_VERSAO.select,
  foto: { select: { gravadaEm: true } },
} as const satisfies Prisma.AccessUserSelect;

type AutorCarregado = Prisma.AccessUserGetPayload<{
  select: typeof SELECAO_DO_AUTOR;
}>;

type LinhaComentario = Prisma.ColaboradorComentarioGetPayload<object>;

export function iniciaisDoNome(nome: string): string {
  const base = nome.includes("@") ? nome.split("@")[0]! : nome;
  const partes = base
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  const primeira = [...(partes[0] ?? "")][0] ?? "";
  const ultima =
    partes.length > 1 ? ([...partes[partes.length - 1]!][0] ?? "") : "";
  return `${primeira}${ultima}`.toUpperCase() || "?";
}

/**
 * Quem pode editar e excluir (D2): só o autor edita; o autor exclui os
 * próprios e o `rh` exclui qualquer um. O `dp` não exclui o de outra pessoa.
 */
export function permissoesNoComentario(
  ator: { id: string; role: string },
  autorId: string,
): { doAutor: boolean; podeEditar: boolean; podeExcluir: boolean } {
  const doAutor = ator.id === autorId;
  return {
    doAutor,
    podeEditar: doAutor,
    podeExcluir: doAutor || ator.role === "rh",
  };
}

/**
 * T219 — Comentários da ficha do colaborador (D1–D4 de
 * `docs/decisions/t219-comentarios-ficha.md`). Só `rh` e `dp`, na empresa
 * ativa; colaborador fora dela responde 404 (negação auditada). O conteúdo
 * é limpo aqui, por lista branca, antes de gravar; a trilha leva só o id.
 */
@Injectable()
export class ComentarioColaboradorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PessoasAuditoriaService,
  ) {}

  async listar(
    colaboradorId: string,
    pagina: number,
    ctx: PessoasAuditContext,
  ): Promise<ListaDeComentarios> {
    const { empresaId } = resolverEscopoPessoas(ctx.actor);
    await this.garantirColaborador(colaboradorId, empresaId, ctx);
    const onde = { colaboradorId, empresaId, removidoEm: null };
    const [total, linhas] = await Promise.all([
      this.prisma.colaboradorComentario.count({ where: onde }),
      this.prisma.colaboradorComentario.findMany({
        where: onde,
        orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
        skip: (pagina - 1) * COMENTARIOS_POR_PAGINA,
        take: COMENTARIOS_POR_PAGINA,
      }),
    ]);
    const autores = await this.autores([
      ctx.actor.id,
      ...linhas.map((l) => l.autorId),
    ]);
    return {
      itens: linhas.map((l) => this.projetar(l, autores, ctx)),
      total,
      pagina,
      porPagina: COMENTARIOS_POR_PAGINA,
      autorAtual: this.autor(ctx.actor.id, autores, ctx),
    };
  }

  async criar(
    colaboradorId: string,
    conteudo: unknown,
    ctx: PessoasAuditContext,
  ): Promise<ComentarioProjetado> {
    const { empresaId } = resolverEscopoPessoas(ctx.actor);
    await this.garantirColaborador(colaboradorId, empresaId, ctx);
    const html = this.conferir(conteudo);
    const linha = await this.prisma.$transaction(async (tx) => {
      const criado = await tx.colaboradorComentario.create({
        data: {
          empresaId,
          colaboradorId,
          autorId: ctx.actor.id,
          conteudo: html,
        },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_comentario_criado",
        "comentario_colaborador",
        criado.id,
        empresaId,
      );
      return criado;
    });
    return this.projetar(linha, await this.autores([ctx.actor.id]), ctx);
  }

  async editar(
    colaboradorId: string,
    comentarioId: string,
    conteudo: unknown,
    ctx: PessoasAuditContext,
  ): Promise<ComentarioProjetado> {
    const { empresaId } = resolverEscopoPessoas(ctx.actor);
    await this.garantirColaborador(colaboradorId, empresaId, ctx);
    const linha = await this.prisma.$transaction(async (tx) => {
      const atual = await this.comentarioVivo(
        tx,
        colaboradorId,
        comentarioId,
        empresaId,
      );
      if (!permissoesNoComentario(ctx.actor, atual.autorId).podeEditar) {
        throw new ForbiddenException();
      }
      const html = this.conferir(conteudo);
      if (html === atual.conteudo) return atual;
      await tx.colaboradorComentarioVersao.create({
        data: {
          comentarioId: atual.id,
          conteudo: atual.conteudo,
          substituidoPorId: ctx.actor.id,
        },
      });
      const editado = await tx.colaboradorComentario.update({
        where: { id: atual.id },
        data: { conteudo: html, editadoEm: new Date() },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_comentario_alterado",
        "comentario_colaborador",
        atual.id,
        empresaId,
      );
      return editado;
    });
    return this.projetar(linha, await this.autores([ctx.actor.id]), ctx);
  }

  async excluir(
    colaboradorId: string,
    comentarioId: string,
    ctx: PessoasAuditContext,
  ): Promise<void> {
    const { empresaId } = resolverEscopoPessoas(ctx.actor);
    await this.garantirColaborador(colaboradorId, empresaId, ctx);
    await this.prisma.$transaction(async (tx) => {
      const atual = await this.comentarioVivo(
        tx,
        colaboradorId,
        comentarioId,
        empresaId,
      );
      if (!permissoesNoComentario(ctx.actor, atual.autorId).podeExcluir) {
        throw new ForbiddenException();
      }
      await tx.colaboradorComentario.update({
        where: { id: atual.id },
        data: { removidoEm: new Date(), removidoPorId: ctx.actor.id },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_comentario_removido",
        "comentario_colaborador",
        atual.id,
        empresaId,
      );
    });
  }

  // -------------------------------------------------------------------------

  private conferir(conteudo: unknown): string {
    const r = conferirConteudoDoComentario(conteudo);
    if (!r.ok) {
      throw new CamposRecusadosException([
        { campo: "conteudo", motivo: r.motivo },
      ]);
    }
    return r.html;
  }

  /** O colaborador tem vínculo na empresa ativa? Senão, 404 auditado. */
  private async garantirColaborador(
    colaboradorId: string,
    empresaId: string,
    ctx: PessoasAuditContext,
  ): Promise<void> {
    const existe = await this.prisma.colaborador.findFirst({
      where: { id: colaboradorId, vinculos: { some: { empresaId } } },
      select: { id: true },
    });
    if (!existe) {
      await this.auditoria.negarAcesso(
        ctx,
        "comentario_colaborador",
        colaboradorId,
        empresaId,
      );
    }
  }

  private async comentarioVivo(
    tx: Prisma.TransactionClient,
    colaboradorId: string,
    comentarioId: string,
    empresaId: string,
  ): Promise<LinhaComentario> {
    // Trava a linha: edição e exclusão simultâneas não se atropelam.
    await tx.$queryRaw`SELECT id FROM colaborador_comentario WHERE id = ${comentarioId}::text FOR UPDATE`;
    const linha = await tx.colaboradorComentario.findFirst({
      where: { id: comentarioId, colaboradorId, empresaId, removidoEm: null },
    });
    if (!linha) throw new NotFoundException();
    return linha;
  }

  private async autores(
    ids: readonly string[],
  ): Promise<Map<string, AutorCarregado>> {
    const unicos = [...new Set(ids)];
    const contas = await this.prisma.accessUser.findMany({
      where: { id: { in: unicos } },
      select: SELECAO_DO_AUTOR,
    });
    return new Map(contas.map((c) => [c.id, c]));
  }

  private autor(
    autorId: string,
    autores: Map<string, AutorCarregado>,
    ctx: PessoasAuditContext,
  ): AutorDoComentario {
    const conta = autores.get(autorId);
    const nome = (conta && nomeDeQuemEnviou(conta)) || "Conta removida";
    return {
      nome,
      iniciais: iniciaisDoNome(nome),
      fotoVersao:
        autorId === ctx.actor.id && conta?.foto
          ? conta.foto.gravadaEm.toISOString()
          : null,
    };
  }

  private projetar(
    l: LinhaComentario,
    autores: Map<string, AutorCarregado>,
    ctx: PessoasAuditContext,
  ): ComentarioProjetado {
    return {
      id: l.id,
      conteudo: l.conteudo,
      autor: this.autor(l.autorId, autores, ctx),
      criadoEm: l.criadoEm.toISOString(),
      editadoEm: l.editadoEm ? l.editadoEm.toISOString() : null,
      ...permissoesNoComentario(ctx.actor, l.autorId),
    };
  }
}
