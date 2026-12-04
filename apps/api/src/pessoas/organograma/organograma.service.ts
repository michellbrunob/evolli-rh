import { ConflictException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import { CamposRecusadosException } from "../../common/erros/recusa-por-campo";
import { resolverEscopoContatos } from "../contatos/escopo-contatos.util";
import { podeAcessarPessoas } from "../escopo-pessoas.util";
import { PessoasAuditoriaService } from "../pessoas-auditoria.service";
import { PessoasAuditContext } from "../pessoas.types";
import { semDesativacaoVigente } from "../colaborador/desativacao";
import { escolherVinculoPrincipal } from "../colaborador/vinculo-principal";
import {
  estaAtivaNaEmpresa,
  travarHierarquia,
  validarGestorDireto,
} from "./gestor-direto";

/** Uma pessoa do organograma (só o que o cartão mostra). */
export interface PessoaDoOrganograma {
  id: string;
  nome: string;
  /** Da lotação vigente do vínculo ativo; `null` sem lotação. */
  cargo: string | null;
  departamento: string | null;
  /** Versão da foto na empresa (a tela monta a rota autenticada). */
  foto: { versao: number } | null;
  /**
   * O gestor direto, SÓ quando ele também está no organograma. Gestor sem
   * vínculo ativo (desligado, desativado, de outra empresa) vira `null`.
   */
  gestorId: string | null;
  /** Posição manual do cartão; `null` = layout automático. */
  posicao: { x: number; y: number } | null;
  ocultarSeloGestor: boolean;
}

export interface OrganogramaDaEmpresa {
  /** `null` = master técnico sem empresa ativa (nada a mostrar). */
  empresaId: string | null;
  /** Em ordem alfabética. */
  pessoas: PessoaDoOrganograma[];
  /** Quantas pessoas têm gestor gravado que está fora do organograma. */
  gestorForaDoOrganograma: number;
}

/**
 * T230 — o organograma da empresa ativa: a árvore pelo gestor direto do
 * contrato (o mesmo campo de Dados profissionais), com quem tem vínculo
 * ATIVO e não está desativado na empresa — inclusive de férias ou afastado.
 *
 * A empresa vem sempre da sessão. RH e DP leem e editam; o master técnico,
 * com empresa ativa, também (T221); sem empresa ativa, a leitura volta vazia.
 * Toda mudança é auditada sem nome, cargo ou posição.
 */
@Injectable()
export class OrganogramaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PessoasAuditoriaService,
  ) {}

  async consultar(ctx: PessoasAuditContext): Promise<OrganogramaDaEmpresa> {
    const escopo = resolverEscopoContatos(ctx.actor);
    if (escopo.global) {
      return { empresaId: null, pessoas: [], gestorForaDoOrganograma: 0 };
    }
    const { empresaId } = escopo;
    if (!podeAcessarPessoas(ctx.actor, "organograma", "read", empresaId)) {
      return this.auditoria.negarAcesso(ctx, "organograma", null, empresaId);
    }

    const [vinculos, extras, fotos] = await Promise.all([
      this.prisma.vinculoFuncional.findMany({
        where: {
          empresaId,
          colaborador: semDesativacaoVigente(empresaId),
        },
        select: {
          id: true,
          colaboradorId: true,
          situacao: true,
          dataAdmissao: true,
          matricula: true,
          colaborador: { select: { nome: true } },
          contrato: { select: { gestorDiretoColaboradorId: true } },
          alocacoes: {
            where: { vigenteAte: null },
            take: 1,
            select: {
              cargo: { select: { nome: true } },
              departamento: { select: { nome: true } },
            },
          },
        },
      }),
      this.prisma.organogramaColaborador.findMany({
        where: { empresaId },
        select: {
          colaboradorId: true,
          posicaoX: true,
          posicaoY: true,
          ocultarSeloGestor: true,
        },
      }),
      podeAcessarPessoas(
        ctx.actor,
        "dados_pessoais_colaborador",
        "read",
        empresaId,
      )
        ? this.prisma.fotoColaborador.findMany({
            where: { empresaId },
            select: { colaboradorId: true, versao: true },
          })
        : Promise.resolve([]),
    ]);

    const porPessoa = new Map<string, typeof vinculos>();
    for (const v of vinculos) {
      const lista = porPessoa.get(v.colaboradorId) ?? [];
      lista.push(v);
      porPessoa.set(v.colaboradorId, lista);
    }
    const principais = [...porPessoa.values()]
      .map((lista) => escolherVinculoPrincipal(lista)!)
      .filter((v) => v.situacao === "ativo");
    const presentes = new Set(principais.map((v) => v.colaboradorId));
    const extraDe = new Map(extras.map((e) => [e.colaboradorId, e]));
    const fotoDe = new Map(fotos.map((f) => [f.colaboradorId, f.versao]));

    let gestorForaDoOrganograma = 0;
    const pessoas = principais.map((v): PessoaDoOrganograma => {
      const gravado = v.contrato?.gestorDiretoColaboradorId ?? null;
      const gestorId =
        gravado !== null &&
        gravado !== v.colaboradorId &&
        presentes.has(gravado)
          ? gravado
          : null;
      if (gravado !== null && gestorId === null) gestorForaDoOrganograma += 1;
      const extra = extraDe.get(v.colaboradorId);
      const versao = fotoDe.get(v.colaboradorId);
      return {
        id: v.colaboradorId,
        nome: v.colaborador.nome,
        cargo: v.alocacoes[0]?.cargo?.nome ?? null,
        departamento: v.alocacoes[0]?.departamento?.nome ?? null,
        foto: versao !== undefined ? { versao } : null,
        gestorId,
        posicao:
          extra && extra.posicaoX !== null && extra.posicaoY !== null
            ? { x: extra.posicaoX, y: extra.posicaoY }
            : null,
        ocultarSeloGestor: extra?.ocultarSeloGestor ?? false,
      };
    });
    pessoas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return { empresaId, pessoas, gestorForaDoOrganograma };
  }

  /**
   * Grava (ou tira, com `null`) o gestor direto da pessoa: o mesmo campo do
   * contrato do vínculo principal. Recusa a própria pessoa, gestor sem
   * vínculo ativo na empresa e ciclo (422 com o motivo no campo `gestorId`).
   */
  async definirGestor(
    colaboradorId: string,
    gestorId: string | null,
    ctx: PessoasAuditContext,
  ): Promise<{ colaboradorId: string; gestorId: string | null }> {
    const empresaId = await this.empresaParaAlterar(colaboradorId, ctx);
    return this.prisma.$transaction(async (tx) => {
      await travarHierarquia(tx, empresaId);
      const vinculos = await tx.vinculoFuncional.findMany({
        where: { colaboradorId, empresaId },
        select: {
          id: true,
          situacao: true,
          dataAdmissao: true,
          matricula: true,
        },
      });
      const principal = escolherVinculoPrincipal(vinculos);
      if (principal === null || principal.situacao !== "ativo") {
        throw new ConflictException();
      }
      if (gestorId !== null) {
        const recusa = await validarGestorDireto(tx, {
          empresaId,
          colaboradorId,
          gestorId,
        });
        if (recusa !== null) {
          throw new CamposRecusadosException([
            { campo: "gestorId", motivo: recusa },
          ]);
        }
      }
      await tx.contratoVinculo.upsert({
        where: { vinculoId: principal.id },
        update: { gestorDiretoColaboradorId: gestorId },
        create: {
          vinculoId: principal.id,
          empresaId,
          gestorDiretoColaboradorId: gestorId,
        },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_colaborador_atualizado",
        "contrato_vinculo",
        principal.id,
        empresaId,
      );
      return { colaboradorId, gestorId };
    });
  }

  /** Grava a posição manual do cartão (só pessoas do organograma). */
  async definirPosicao(
    colaboradorId: string,
    posicao: { x: number; y: number },
    ctx: PessoasAuditContext,
  ): Promise<{ colaboradorId: string; posicao: { x: number; y: number } }> {
    const empresaId = await this.empresaParaAlterar(colaboradorId, ctx);
    await this.exigirNoOrganograma(colaboradorId, empresaId);
    await this.prisma.$transaction(async (tx) => {
      await tx.organogramaColaborador.upsert({
        where: { empresaId_colaboradorId: { empresaId, colaboradorId } },
        update: { posicaoX: posicao.x, posicaoY: posicao.y },
        create: {
          empresaId,
          colaboradorId,
          posicaoX: posicao.x,
          posicaoY: posicao.y,
        },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_colaborador_atualizado",
        "organograma_colaborador",
        colaboradorId,
        empresaId,
      );
    });
    return { colaboradorId, posicao };
  }

  /** Esconde ou mostra o selo "Gestor" do cartão (a hierarquia não muda). */
  async definirSeloGestor(
    colaboradorId: string,
    ocultar: boolean,
    ctx: PessoasAuditContext,
  ): Promise<{ colaboradorId: string; ocultarSeloGestor: boolean }> {
    const empresaId = await this.empresaParaAlterar(colaboradorId, ctx);
    await this.exigirNoOrganograma(colaboradorId, empresaId);
    await this.prisma.$transaction(async (tx) => {
      await tx.organogramaColaborador.upsert({
        where: { empresaId_colaboradorId: { empresaId, colaboradorId } },
        update: { ocultarSeloGestor: ocultar },
        create: { empresaId, colaboradorId, ocultarSeloGestor: ocultar },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_colaborador_atualizado",
        "organograma_colaborador",
        colaboradorId,
        empresaId,
      );
    });
    return { colaboradorId, ocultarSeloGestor: ocultar };
  }

  /** "Reorganizar automaticamente": apaga as posições manuais da empresa. */
  async reorganizar(ctx: PessoasAuditContext): Promise<{ posicoes: number }> {
    const empresaId = this.empresaDaSessao(ctx);
    if (!podeAcessarPessoas(ctx.actor, "organograma", "alter", empresaId)) {
      return this.auditoria.negarAcesso(ctx, "organograma", null, empresaId);
    }
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.organogramaColaborador.updateMany({
        where: {
          empresaId,
          OR: [{ posicaoX: { not: null } }, { posicaoY: { not: null } }],
        },
        data: { posicaoX: null, posicaoY: null },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_colaborador_atualizado",
        "organograma_colaborador",
        empresaId,
        empresaId,
      );
      return { posicoes: count };
    });
  }

  /**
   * T230 — a coluna "Gestor direto" da importação: quem pode ser gestor na
   * empresa ativa (vínculo ativo ou em admissão, sem desativação) com este
   * CPF. Só o id: nome e CPF não voltam. `POST`, para o CPF ir no corpo.
   */
  async gestorPorCpf(
    cpf: string,
    ctx: PessoasAuditContext,
  ): Promise<{ colaboradorId: string | null }> {
    const empresaId = this.empresaDaSessao(ctx);
    if (!podeAcessarPessoas(ctx.actor, "organograma", "read", empresaId)) {
      return this.auditoria.negarAcesso(ctx, "organograma", null, empresaId);
    }
    const achados = await this.prisma.colaborador.findMany({
      where: {
        perfisPessoais: { some: { empresaId, cpf } },
        vinculos: {
          some: { empresaId, situacao: { in: ["ativo", "previsto"] } },
        },
        ...semDesativacaoVigente(empresaId),
      },
      select: { id: true },
      take: 2,
    });
    return { colaboradorId: achados.length === 1 ? achados[0]!.id : null };
  }

  /** A empresa ativa da sessão; o master sem empresa não grava nada. */
  private empresaDaSessao(ctx: PessoasAuditContext): string {
    const escopo = resolverEscopoContatos(ctx.actor);
    if (escopo.global) {
      throw new ConflictException();
    }
    return escopo.empresaId;
  }

  /**
   * A empresa da sessão, com a permissão de editar e a pessoa com vínculo
   * nela. Inexistente e de outra empresa respondem igual (404 auditado).
   */
  private async empresaParaAlterar(
    colaboradorId: string,
    ctx: PessoasAuditContext,
  ): Promise<string> {
    const empresaId = this.empresaDaSessao(ctx);
    if (!podeAcessarPessoas(ctx.actor, "organograma", "alter", empresaId)) {
      return this.auditoria.negarAcesso(
        ctx,
        "organograma",
        colaboradorId,
        empresaId,
      );
    }
    const vinculo = await this.prisma.vinculoFuncional.findFirst({
      where: { colaboradorId, empresaId },
      select: { id: true },
    });
    if (vinculo === null) {
      return this.auditoria.negarAcesso(
        ctx,
        "organograma",
        colaboradorId,
        empresaId,
      );
    }
    return empresaId;
  }

  /** Posição e selo só para quem aparece no organograma. */
  private async exigirNoOrganograma(
    colaboradorId: string,
    empresaId: string,
  ): Promise<void> {
    if (!(await estaAtivaNaEmpresa(this.prisma, colaboradorId, empresaId))) {
      throw new ConflictException();
    }
  }
}
