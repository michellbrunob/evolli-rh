import { ForbiddenException, Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { ContatoColaboradorService } from "../pessoas/contatos/contato-colaborador.service";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import {
  conferirEmails,
  type ConferenciaDosEmails,
  type LinhaDeEmail,
} from "./emails-por-planilha";

export interface PessoaDaPlanilha {
  colaboradorId: string;
  nome: string;
  matricula: string | null;
  email: string | null;
}

/**
 * T224 — D-20: "Atualizar e-mails" do Portal (RH). A planilha é montada no
 * navegador a partir de `listar` (pessoas ativas da empresa do RH, com o
 * e-mail atual) e volta como linhas `{ colaboradorId, email }`. `conferir`
 * só lê (a prévia); `gravar` confere de novo e grava, numa transação, só o
 * e-mail pessoal de quem muda — pelo mesmo serviço de contatos da ficha, com
 * a mesma unicidade por empresa e a mesma trilha (um evento por pessoa,
 * nomes de campo, nunca o valor).
 */
@Injectable()
export class PortalEmailsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contatos: ContatoColaboradorService,
  ) {}

  private empresaDoRh(ctx: PessoasAuditContext): string {
    if (ctx.actor.companyId === null) throw new ForbiddenException();
    return ctx.actor.companyId;
  }

  async listar(ctx: PessoasAuditContext): Promise<PessoaDaPlanilha[]> {
    const empresaId = this.empresaDoRh(ctx);
    const vinculos = await this.prisma.vinculoFuncional.findMany({
      where: {
        empresaId,
        situacao: "ativo",
        colaborador: semDesativacaoVigente(empresaId),
      },
      select: {
        colaboradorId: true,
        matricula: true,
        colaborador: { select: { nome: true } },
      },
      orderBy: [{ colaborador: { nome: "asc" } }, { dataAdmissao: "asc" }],
    });
    const pessoas = new Map<string, PessoaDaPlanilha>();
    for (const v of vinculos) {
      if (pessoas.has(v.colaboradorId)) continue;
      pessoas.set(v.colaboradorId, {
        colaboradorId: v.colaboradorId,
        nome: v.colaborador.nome,
        matricula: v.matricula ?? null,
        email: null,
      });
    }
    if (pessoas.size === 0) return [];
    const contatos = await this.prisma.contatoColaborador.findMany({
      where: {
        empresaId,
        colaboradorId: { in: [...pessoas.keys()] },
        ativo: true,
        emailPessoal: { not: null },
      },
      select: { colaboradorId: true, emailPessoal: true },
    });
    for (const c of contatos) {
      const p = pessoas.get(c.colaboradorId);
      if (p) p.email = c.emailPessoal;
    }
    return [...pessoas.values()];
  }

  private async conferirNaEmpresa(
    empresaId: string,
    linhas: readonly LinhaDeEmail[],
    ctx: PessoasAuditContext,
  ): Promise<ConferenciaDosEmails> {
    const [ativos, emails] = await Promise.all([
      this.listar(ctx),
      this.prisma.contatoColaborador.findMany({
        where: { empresaId, emailPessoal: { not: null } },
        select: { colaboradorId: true, emailPessoal: true },
      }),
    ]);
    return conferirEmails(
      linhas,
      new Map(ativos.map((p) => [p.colaboradorId, p.email])),
      new Map(emails.map((e) => [e.emailPessoal as string, e.colaboradorId])),
    );
  }

  /** A prévia: novos, alterados, iguais, vazios e as linhas com erro. */
  async conferir(
    linhas: readonly LinhaDeEmail[],
    ctx: PessoasAuditContext,
  ): Promise<Omit<ConferenciaDosEmails, "mudancas">> {
    const empresaId = this.empresaDoRh(ctx);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { mudancas, ...previa } = await this.conferirNaEmpresa(
      empresaId,
      linhas,
      ctx,
    );
    return previa;
  }

  /**
   * Grava só as linhas válidas que mudam algo, numa transação: se uma falhar
   * (ex.: outro RH gravou o mesmo e-mail ao mesmo tempo), nada fica gravado.
   */
  async gravar(
    linhas: readonly LinhaDeEmail[],
    ctx: PessoasAuditContext,
  ): Promise<{
    gravados: number;
    erros: ConferenciaDosEmails["erros"];
  }> {
    const empresaId = this.empresaDoRh(ctx);
    const conferencia = await this.conferirNaEmpresa(empresaId, linhas, ctx);
    if (conferencia.mudancas.length > 0) {
      await this.prisma.$transaction(
        async (tx) => {
          for (const m of conferencia.mudancas) {
            await this.contatos.registrar(
              m.colaboradorId,
              { emailPessoal: m.email },
              ctx,
              tx,
            );
          }
        },
        { timeout: 60_000 },
      );
    }
    return {
      gravados: conferencia.mudancas.length,
      erros: conferencia.erros,
    };
  }
}
