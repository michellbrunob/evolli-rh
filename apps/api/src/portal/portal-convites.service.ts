import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { exigirSenhaValida } from "../auth/password/password-policy.service";
import { AccessUser, Prisma, type AuditAction } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import { FilaDeEmail } from "../email/fila-de-email.service";
import { ConfiguracaoEmailService } from "../email/configuracao-email.service";
import { comEnderecoDoSistema, montarEmail } from "../email/modelo-email";
import { primeiroNome } from "../email/destinatarios";
import {
  generateOpaqueToken,
  hashOpaqueToken,
} from "../auth/crypto/opaque-token.util";
import { normalizeEmail } from "../auth/normalize-email.util";
import { PasswordHashService } from "../auth/password/password-hash.service";
import { RateLimitService } from "../auth/rate-limit/rate-limit.service";
import {
  IssuedSession,
  SessionRequestMetadata,
  SessionService,
} from "../auth/session/session.service";
import { hojeEmSaoPaulo } from "../pessoas/ausencias/calculo-ausencias";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import { cargosVigentes } from "../desenvolvimento/cargo-vigente";
import { lotacoesVigentes } from "../pesquisas/pessoas-da-pesquisa";
import {
  normalizarEmailPessoal,
  normalizarTelefone,
  TELEFONE_NORMALIZADO,
} from "../pessoas/contatos/normalizacao-contatos.util";
import { assuntoDoConvite, montarEmailDoConvite } from "./email-do-convite";
import {
  proximosAniversariantes,
  type Aniversariante,
} from "./aniversariantes";
import { ligacaoVigente } from "./portal.guard";
import { RecusaDoPortalException } from "./recusa-do-portal";
import {
  cpfConfere,
  estadoDoConvite,
  podeGerarLinkNovo,
  podeReceberConvite,
  situacaoNoPortal,
  TENTATIVAS_DE_CPF,
  VALIDADE_DO_CONVITE_MS,
  type SituacaoNoPortal,
} from "./regras-portal";

type Db = Prisma.TransactionClient;

export interface ContextoDoRh {
  actor: AccessUser;
  metadata: SessionRequestMetadata;
}

export interface PessoaDoConvite {
  colaboradorId: string;
  nome: string;
  cargo: string | null;
  departamento: string | null;
  email: string | null;
  situacao: SituacaoNoPortal;
  convidadoEm: string | null;
  expiraEm: string | null;
}

/** A situação na ficha: com a conta e o último acesso de quem está no Portal. */
export interface PessoaDaFicha extends PessoaDoConvite {
  contaCriadaEm: string | null;
  ultimoAcessoEm: string | null;
}

export interface ResumoDosConvites {
  resumo: {
    ativos: number;
    /**
     * "Com e-mail" do indicador: quem pode receber o convite AGORA (com
     * e-mail, sem conta e sem convite valendo). Os já convidados vão na nota
     * ("Mais N já convidados").
     */
    comEmail: number;
    /** Todos com e-mail no cadastro (cobertura), inclusive quem já entrou. */
    comEmailNoCadastro: number;
    semEmail: number;
    noPortal: number;
    /** Com e-mail e sem convite valendo: o "Convidar N" (R-05). */
    prontos: number;
    /** Com convite enviado e valendo (entram no lote da gaveta: reenvio). */
    convidados: number;
  };
  pessoas: PessoaDoConvite[];
}

export type ResultadoDoConvite =
  | "enviado"
  | "sem_email"
  | "no_portal"
  | "outra_conta"
  | "indisponivel"
  /** Convite enviado há menos de 5 minutos: o reenvio espera (cota). */
  | "recente"
  /** A fila de e-mail recusou (cota de 24 h ou lista permitida). */
  | "nao_enfileirado";

const ORIGEM_DO_EMAIL = "portal_convite";
/** Limite do "Primeiro acesso" só por IP (a chave é fixa; o IP separa). */
const CHAVE_DO_PRIMEIRO_ACESSO_POR_IP = "portal-primeiro-por-ip";

/**
 * T224 — convites do Portal (D2) e a ativação do acesso (D3).
 *
 * Lado do RH: a situação de cada pessoa ativa, o envio individual e em lote
 * (só quem tem e-mail e ainda não tem conta), a revogação e a prévia do
 * e-mail. Lado público: abrir o link, conferir o CPF, criar a conta e o
 * "Primeiro acesso" (reenvio neutro do link a quem o RH já convidou).
 *
 * Token: 256 bits aleatórios; só o hash SHA-256 fica gravado; uso único;
 * 7 dias. Os logs levam só ids — nunca e-mail, CPF ou token.
 */
@Injectable()
export class PortalConvitesService {
  private readonly logger = new Logger("PortalConvites");

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly fila: FilaDeEmail,
    private readonly configuracao: ConfiguracaoEmailService,
    private readonly sessoes: SessionService,
    private readonly hash: PasswordHashService,
    private readonly limite: RateLimitService,
  ) {}

  // ================================================================ RH

  private empresaDoRh(ctx: ContextoDoRh): string {
    if (ctx.actor.companyId === null) throw new ForbiddenException();
    return ctx.actor.companyId;
  }

  private async auditar(
    db: Db,
    ctx: { actor: AccessUser | null; metadata: SessionRequestMetadata },
    action: AuditAction,
    resource: "portal_convite" | "portal_alteracao_dados",
    resourceId: string | null,
    empresaId: string | null,
    result: "success" | "failure" | "denied" = "success",
  ): Promise<void> {
    const base = {
      companyId: empresaId,
      action,
      resource,
      resourceId,
      ip: ctx.metadata.ip,
      userAgent: ctx.metadata.userAgent,
      result,
      requestId: ctx.metadata.requestId,
    };
    await this.auditService.record(
      ctx.actor
        ? {
            ...base,
            actorType: "user",
            actorUserId: ctx.actor.id,
            actorRole: ctx.actor.role,
          }
        : { ...base, actorType: "system", actorSystemId: "portal:ativacao" },
      db,
    );
  }

  /** A situação de cada pessoa (ativa, não desativada) da empresa. */
  private async situacoes(
    db: Db,
    empresaId: string,
    apenas?: readonly string[],
  ): Promise<PessoaDoConvite[]> {
    const vinculos = await db.vinculoFuncional.findMany({
      where: {
        empresaId,
        situacao: "ativo",
        ...(apenas ? { colaboradorId: { in: [...apenas] } } : {}),
        colaborador: semDesativacaoVigente(empresaId),
      },
      select: { colaboradorId: true, colaborador: { select: { nome: true } } },
      orderBy: { colaborador: { nome: "asc" } },
    });
    const nomes = new Map<string, string>();
    for (const v of vinculos) nomes.set(v.colaboradorId, v.colaborador.nome);
    const ids = [...nomes.keys()];
    if (ids.length === 0) return [];
    const hoje = hojeEmSaoPaulo();
    const [contatos, ligacoes, convites, cargos, lotacoes] = await Promise.all([
      db.contatoColaborador.findMany({
        where: {
          empresaId,
          colaboradorId: { in: ids },
          ativo: true,
          emailPessoal: { not: null },
        },
        select: { colaboradorId: true, emailPessoal: true },
      }),
      db.accessUserColaborador.findMany({
        where: {
          empresaId,
          colaboradorId: { in: ids },
          ...ligacaoVigente(hoje),
        },
        select: { colaboradorId: true, user: { select: { role: true } } },
      }),
      db.portalConvite.findMany({
        where: { empresaId, colaboradorId: { in: ids } },
        orderBy: { criadoEm: "desc" },
        select: {
          colaboradorId: true,
          expiraEm: true,
          usadoEm: true,
          revogadoEm: true,
          criadoEm: true,
        },
      }),
      cargosVigentes(db, empresaId, ids),
      lotacoesVigentes(db, empresaId, ids),
    ]);
    const emails = new Map(
      contatos.map((c) => [c.colaboradorId, c.emailPessoal as string]),
    );
    // E-mail que já é login de outra conta não vira outra conta.
    const emUso = new Set(
      (
        await db.accessUser.findMany({
          where: { email: { in: [...new Set(emails.values())] } },
          select: { email: true },
        })
      ).map((u) => u.email),
    );
    const conta = new Map<string, "portal" | "outra">();
    for (const l of ligacoes) {
      conta.set(
        l.colaboradorId,
        l.user.role === "colaborador" ? "portal" : "outra",
      );
    }
    const ultimo = new Map<string, (typeof convites)[number]>();
    for (const c of convites) {
      if (!ultimo.has(c.colaboradorId)) ultimo.set(c.colaboradorId, c);
    }
    const agora = new Date();
    return ids.map((id) => {
      const email = emails.get(id) ?? null;
      const c = ultimo.get(id) ?? null;
      const situacao = situacaoNoPortal(
        {
          temEmail: email !== null,
          conta:
            conta.get(id) ??
            (email !== null && emUso.has(email) ? "outra" : null),
          ultimoConvite: c,
        },
        agora,
      );
      const valendo = c !== null && estadoDoConvite(c, agora) === "aberto";
      const vencido = c !== null && estadoDoConvite(c, agora) === "expirado";
      return {
        colaboradorId: id,
        nome: nomes.get(id)!,
        cargo: cargos.get(id)?.nome ?? null,
        departamento: lotacoes.get(id)?.departamento?.nome ?? null,
        email,
        situacao,
        convidadoEm: valendo || vencido ? c!.criadoEm.toISOString() : null,
        expiraEm: valendo || vencido ? c!.expiraEm.toISOString() : null,
      };
    });
  }

  /** T258 — a situação no Portal de cada pessoa ativa (Holerites). */
  async situacoesDe(
    empresaId: string,
    colaboradorIds: readonly string[],
  ): Promise<Map<string, SituacaoNoPortal>> {
    if (colaboradorIds.length === 0) return new Map();
    const pessoas = await this.situacoes(
      this.prisma,
      empresaId,
      colaboradorIds,
    );
    return new Map(pessoas.map((p) => [p.colaboradorId, p.situacao]));
  }

  async resumo(ctx: ContextoDoRh): Promise<ResumoDosConvites> {
    const empresaId = this.empresaDoRh(ctx);
    const pessoas = await this.situacoes(this.prisma, empresaId);
    const conta = (s: SituacaoNoPortal[]) =>
      pessoas.filter((p) => s.includes(p.situacao)).length;
    return {
      resumo: {
        ativos: pessoas.length,
        comEmail: conta(["nao_convidado", "expirado"]),
        comEmailNoCadastro: pessoas.filter((p) => p.email !== null).length,
        semEmail: pessoas.filter((p) => p.email === null).length,
        noPortal: conta(["no_portal"]),
        prontos: conta(["nao_convidado", "expirado"]),
        convidados: conta(["convidado"]),
      },
      pessoas,
    };
  }

  /**
   * A faixa "Portal do colaborador" da ficha. De outra empresa: 404. Quem já
   * está no Portal leva também quando criou a conta e o último acesso (a
   * atividade mais recente de uma sessão da conta). Só leitura.
   */
  async daPessoa(
    colaboradorId: string,
    ctx: ContextoDoRh,
  ): Promise<PessoaDaFicha> {
    const empresaId = this.empresaDoRh(ctx);
    const [pessoa] = await this.situacoes(this.prisma, empresaId, [
      colaboradorId,
    ]);
    if (!pessoa) return this.negar(ctx, colaboradorId, empresaId);
    if (pessoa.situacao !== "no_portal") {
      return { ...pessoa, contaCriadaEm: null, ultimoAcessoEm: null };
    }
    const ligacao = await this.prisma.accessUserColaborador.findFirst({
      where: {
        empresaId,
        colaboradorId,
        ...ligacaoVigente(hojeEmSaoPaulo()),
        user: { role: "colaborador" },
      },
      orderBy: { criadoEm: "desc" },
      select: { userId: true, user: { select: { createdAt: true } } },
    });
    if (!ligacao) {
      return { ...pessoa, contaCriadaEm: null, ultimoAcessoEm: null };
    }
    const ultima = await this.prisma.accessSession.findFirst({
      where: { userId: ligacao.userId },
      orderBy: { lastSeenAt: "desc" },
      select: { lastSeenAt: true },
    });
    return {
      ...pessoa,
      contaCriadaEm: ligacao.user.createdAt.toISOString(),
      ultimoAcessoEm: ultima?.lastSeenAt.toISOString() ?? null,
    };
  }

  private async negar(
    ctx: ContextoDoRh,
    resourceId: string,
    empresaId: string,
  ): Promise<never> {
    await this.auditar(
      this.prisma,
      ctx,
      "authorization_denied",
      "portal_convite",
      resourceId,
      empresaId,
      "denied",
    );
    throw new NotFoundException();
  }

  /** Cria o convite (revogando o aberto) e põe o e-mail na fila. */
  private async criarConvite(
    db: Db,
    dados: {
      empresaId: string;
      colaboradorId: string;
      email: string;
      criadoPorId: string;
    },
  ): Promise<{ id: string; token: string }> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`portal-convite:${dados.colaboradorId}:${dados.empresaId}`}))`;
    await db.portalConvite.updateMany({
      where: {
        colaboradorId: dados.colaboradorId,
        empresaId: dados.empresaId,
        usadoEm: null,
        revogadoEm: null,
      },
      data: { revogadoEm: new Date() },
    });
    const token = generateOpaqueToken();
    const criado = await db.portalConvite.create({
      data: {
        empresaId: dados.empresaId,
        colaboradorId: dados.colaboradorId,
        email: dados.email,
        tokenHash: hashOpaqueToken(token),
        expiraEm: new Date(Date.now() + VALIDADE_DO_CONVITE_MS),
        criadoPorId: dados.criadoPorId,
      },
      select: { id: true, expiraEm: true },
    });
    return { id: criado.id, token };
  }

  private async enfileirar(
    conviteId: string,
    token: string,
    dados: { empresaId: string; email: string; nome: string; empresa: string },
  ): Promise<boolean> {
    const pn = primeiroNome(dados.nome);
    const r = await this.fila.enfileirar({
      categoria: "convite",
      destinatario: dados.email,
      assunto: assuntoDoConvite(pn, dados.empresa),
      conteudo: montarEmailDoConvite({
        primeiroNome: pn,
        empresa: dados.empresa,
        token,
      }),
      empresaId: dados.empresaId,
      origem: ORIGEM_DO_EMAIL,
      origemId: conviteId,
      expiraEm: new Date(Date.now() + VALIDADE_DO_CONVITE_MS),
    });
    this.logger.log(
      `Convite ${conviteId} na fila: ${r ? r.situacao : "recusado"}.`,
    );
    return r !== null;
  }

  /** Envio individual ou em lote (D2). */
  async enviar(
    colaboradorIds: readonly string[],
    ctx: ContextoDoRh,
  ): Promise<{
    enviados: number;
    resultados: { colaboradorId: string; resultado: ResultadoDoConvite }[];
  }> {
    const empresaId = this.empresaDoRh(ctx);
    const ids = [...new Set(colaboradorIds)];
    const empresa = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      select: { nome: true },
    });
    const pessoas = new Map(
      (await this.situacoes(this.prisma, empresaId, ids)).map((p) => [
        p.colaboradorId,
        p,
      ]),
    );
    const resultados: {
      colaboradorId: string;
      resultado: ResultadoDoConvite;
    }[] = [];
    for (const id of ids) {
      const p = pessoas.get(id);
      if (!p) {
        resultados.push({ colaboradorId: id, resultado: "indisponivel" });
        continue;
      }
      if (!podeReceberConvite(p.situacao)) {
        resultados.push({
          colaboradorId: id,
          resultado:
            p.situacao === "sem_email"
              ? "sem_email"
              : p.situacao === "no_portal"
                ? "no_portal"
                : "outra_conta",
        });
        continue;
      }
      // Reenvio (convite valendo): só depois do intervalo mínimo, para não
      // gastar a cota de e-mails com cliques repetidos.
      if (
        p.situacao === "convidado" &&
        p.convidadoEm !== null &&
        !podeGerarLinkNovo({ criadoEm: new Date(p.convidadoEm) }, new Date())
      ) {
        resultados.push({ colaboradorId: id, resultado: "recente" });
        continue;
      }
      const convite = await this.prisma.$transaction(async (tx) => {
        const c = await this.criarConvite(tx, {
          empresaId,
          colaboradorId: id,
          email: p.email!,
          criadoPorId: ctx.actor.id,
        });
        await this.auditar(
          tx,
          ctx,
          "portal_convite_enviado",
          "portal_convite",
          c.id,
          empresaId,
        );
        return c;
      });
      const naFila = await this.enfileirar(convite.id, convite.token, {
        empresaId,
        email: p.email!,
        nome: p.nome,
        empresa: empresa.nome,
      });
      if (!naFila) {
        await this.prisma.portalConvite.update({
          where: { id: convite.id },
          data: { revogadoEm: new Date() },
        });
        resultados.push({ colaboradorId: id, resultado: "nao_enfileirado" });
        continue;
      }
      resultados.push({ colaboradorId: id, resultado: "enviado" });
    }
    return {
      enviados: resultados.filter((r) => r.resultado === "enviado").length,
      resultados,
    };
  }

  async revogar(
    colaboradorId: string,
    ctx: ContextoDoRh,
  ): Promise<{ revogados: number }> {
    const empresaId = this.empresaDoRh(ctx);
    const existe = await this.prisma.vinculoFuncional.findFirst({
      where: { colaboradorId, empresaId },
      select: { id: true },
    });
    if (!existe) return this.negar(ctx, colaboradorId, empresaId);
    return this.prisma.$transaction(async (tx) => {
      const abertos = await tx.portalConvite.findMany({
        where: { colaboradorId, empresaId, usadoEm: null, revogadoEm: null },
        select: { id: true },
      });
      for (const c of abertos) {
        await tx.portalConvite.update({
          where: { id: c.id },
          data: { revogadoEm: new Date() },
        });
        await this.auditar(
          tx,
          ctx,
          "portal_convite_revogado",
          "portal_convite",
          c.id,
          empresaId,
        );
      }
      return { revogados: abertos.length };
    });
  }

  /** A prévia do e-mail (R-31), com um link de exemplo que não ativa nada. */
  async previa(
    colaboradorId: string | undefined,
    ctx: ContextoDoRh,
  ): Promise<{
    assunto: string;
    /** O remetente configurado (T221), para o "De:" da prévia. */
    de: string | null;
    para: string | null;
    html: string;
  }> {
    const empresaId = this.empresaDoRh(ctx);
    const empresa = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      select: { nome: true },
    });
    let nome = "Colaborador";
    let para: string | null = null;
    if (colaboradorId) {
      const p = (
        await this.situacoes(this.prisma, empresaId, [colaboradorId])
      )[0];
      if (!p) return this.negar(ctx, colaboradorId, empresaId);
      nome = p.nome;
      para = p.email;
    } else {
      // F-27 — sem pessoa escolhida: a 1ª (em ordem de nome) que pode receber
      // agora (com e-mail, sem conta e sem convite valendo); senão, a 1ª com
      // convite enviado; só sem ninguém, o texto genérico.
      const todas = await this.situacoes(this.prisma, empresaId);
      const alvo =
        todas.find(
          (p) => p.situacao === "nao_convidado" || p.situacao === "expirado",
        ) ?? todas.find((p) => p.situacao === "convidado");
      if (alvo) {
        nome = alvo.nome;
        para = alvo.email;
      }
    }
    const pn = primeiroNome(nome);
    const cfg = await this.configuracao.efetiva();
    const email = montarEmailDoConvite({
      primeiroNome: pn,
      empresa: empresa.nome,
      token: "exemplo",
    });
    const smtp = cfg.smtp;
    return {
      assunto: assuntoDoConvite(pn, empresa.nome),
      de: smtp
        ? smtp.remetenteNome
          ? `${smtp.remetenteNome} <${smtp.remetenteEndereco}>`
          : smtp.remetenteEndereco
        : null,
      para,
      html: comEnderecoDoSistema(email.html, cfg.urlDoSistema ?? "", "html"),
    };
  }

  /**
   * D-06 — os próximos aniversariantes ativos da empresa do RH (cartão do
   * Portal). Só id, nome e dia/mês: o ano de nascimento nunca sai.
   */
  async aniversariantes(
    ctx: ContextoDoRh,
    limite = 5,
  ): Promise<{ aniversariantes: Aniversariante[] }> {
    const empresaId = this.empresaDoRh(ctx);
    const perfis = await this.prisma.perfilPessoalColaborador.findMany({
      where: {
        empresaId,
        dataNascimento: { not: null },
        colaborador: {
          ...semDesativacaoVigente(empresaId),
          vinculos: { some: { empresaId, situacao: "ativo" } },
        },
      },
      select: {
        colaboradorId: true,
        dataNascimento: true,
        colaborador: { select: { nome: true } },
      },
    });
    return {
      aniversariantes: proximosAniversariantes(
        perfis.map((p) => ({
          colaboradorId: p.colaboradorId,
          nome: p.colaborador.nome,
          mesDia: p.dataNascimento!.toISOString().slice(5, 10),
        })),
        hojeEmSaoPaulo(),
        limite,
      ),
    };
  }

  // ================================================================ público

  /** O convite aberto do token; qualquer outro estado vira recusa. */
  private async conviteAberto(token: string, metadata: SessionRequestMetadata) {
    const chave = `portal-ativacao:${metadata.ip ?? "desconhecido"}`;
    await this.limite.assertNotRateLimited(
      chave,
      metadata.ip,
      metadata.requestId,
    );
    const convite =
      token.length > 0 && token.length <= 200
        ? await this.prisma.portalConvite.findUnique({
            where: { tokenHash: hashOpaqueToken(token) },
            include: {
              colaborador: { select: { nome: true } },
              empresa: { select: { nome: true } },
            },
          })
        : null;
    if (!convite) {
      await this.limite.recordAttempt(chave, metadata.ip, false);
      throw new RecusaDoPortalException("convite_invalido");
    }
    const estado = estadoDoConvite(convite, new Date());
    if (estado === "usado") throw new RecusaDoPortalException("convite_usado");
    if (estado === "expirado") {
      throw new RecusaDoPortalException("convite_expirado");
    }
    if (estado === "revogado") {
      throw new RecusaDoPortalException("convite_invalido");
    }
    // A pessoa ainda pode entrar? (vínculo ativo, sem outra conta.)
    const [pessoa] = await this.situacoes(this.prisma, convite.empresaId, [
      convite.colaboradorId,
    ]);
    if (!pessoa || !podeReceberConvite(pessoa.situacao)) {
      throw new RecusaDoPortalException("convite_invalido");
    }
    return convite;
  }

  async abrir(
    token: string,
    metadata: SessionRequestMetadata,
  ): Promise<{ primeiroNome: string; empresa: string }> {
    const c = await this.conviteAberto(token, metadata);
    return {
      primeiroNome: primeiroNome(c.colaborador.nome),
      empresa: c.empresa.nome,
    };
  }

  /** Confere o CPF; 5 erros revogam o link. */
  private async conferirCpf(
    convite: Awaited<ReturnType<PortalConvitesService["conviteAberto"]>>,
    cpf: string,
    metadata: SessionRequestMetadata,
  ): Promise<void> {
    const perfil = await this.prisma.perfilPessoalColaborador.findUnique({
      where: {
        colaboradorId_empresaId: {
          colaboradorId: convite.colaboradorId,
          empresaId: convite.empresaId,
        },
      },
      select: { cpf: true },
    });
    if (!perfil?.cpf) throw new RecusaDoPortalException("cpf_ausente");
    if (cpfConfere(cpf, perfil.cpf)) return;
    const atualizado = await this.prisma.portalConvite.update({
      where: { id: convite.id },
      data: { tentativasCpf: { increment: 1 } },
      select: { tentativasCpf: true },
    });
    const restantes = Math.max(0, TENTATIVAS_DE_CPF - atualizado.tentativasCpf);
    if (restantes === 0) {
      await this.prisma.portalConvite.updateMany({
        where: { id: convite.id, usadoEm: null, revogadoEm: null },
        data: { revogadoEm: new Date() },
      });
    }
    await this.auditar(
      this.prisma,
      { actor: null, metadata },
      "portal_ativacao_recusada",
      "portal_convite",
      convite.id,
      convite.empresaId,
      "failure",
    );
    throw new RecusaDoPortalException("cpf_nao_confere", { restantes });
  }

  async confirmar(
    token: string,
    cpf: string,
    metadata: SessionRequestMetadata,
  ): Promise<{ emailLogin: string; telefone: string | null }> {
    const c = await this.conviteAberto(token, metadata);
    await this.conferirCpf(c, cpf, metadata);
    const contato = await this.prisma.contatoColaborador.findUnique({
      where: {
        colaboradorId_empresaId: {
          colaboradorId: c.colaboradorId,
          empresaId: c.empresaId,
        },
      },
      select: { celular: true },
    });
    return { emailLogin: c.email, telefone: contato?.celular ?? null };
  }

  /**
   * Cria a conta e entra (D3). Tudo numa transação: a conta, a ligação com a
   * pessoa, o consumo do convite (o predicado garante o uso único), o pedido
   * de alteração dos contatos (se mudaram) e a sessão.
   */
  async concluir(
    dados: {
      token: string;
      cpf: string;
      senha: string;
      emailAvisos?: string;
      telefone?: string;
    },
    metadata: SessionRequestMetadata,
  ): Promise<IssuedSession> {
    const c = await this.conviteAberto(dados.token, metadata);
    await this.conferirCpf(c, dados.cpf, metadata);
    // T243 — a regra única de todas as contas, com o que faltou.
    exigirSenhaValida(dados.senha);
    const emailAvisos =
      dados.emailAvisos === undefined
        ? undefined
        : normalizarEmailPessoal(dados.emailAvisos);
    const telefone =
      dados.telefone === undefined
        ? undefined
        : normalizarTelefone(dados.telefone);
    const recusas: { campo: string; motivo: "invalido" }[] = [];
    if (
      emailAvisos !== undefined &&
      emailAvisos !== null &&
      (typeof emailAvisos !== "string" ||
        !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailAvisos))
    ) {
      recusas.push({ campo: "emailAvisos", motivo: "invalido" });
    }
    if (
      telefone !== undefined &&
      telefone !== null &&
      (typeof telefone !== "string" || !TELEFONE_NORMALIZADO.test(telefone))
    ) {
      recusas.push({ campo: "telefone", motivo: "invalido" });
    }
    if (recusas.length > 0) {
      throw new RecusaDoPortalException("dados_recusados", { campos: recusas });
    }
    const login = normalizeEmail(c.email);
    if (await this.prisma.accessUser.findUnique({ where: { email: login } })) {
      throw new RecusaDoPortalException("email_em_uso");
    }
    const passwordHash = await this.hash.hash(dados.senha);
    const hoje = hojeEmSaoPaulo();
    const contato = await this.prisma.contatoColaborador.findUnique({
      where: {
        colaboradorId_empresaId: {
          colaboradorId: c.colaboradorId,
          empresaId: c.empresaId,
        },
      },
      select: { emailPessoal: true, celular: true },
    });

    try {
      return await this.prisma.$transaction(async (tx) => {
        const conta = await tx.accessUser.create({
          data: {
            email: login,
            passwordHash,
            role: "colaborador",
            companyId: c.empresaId,
            status: "active",
          },
        });
        const consumidos = await tx.portalConvite.updateMany({
          where: {
            id: c.id,
            usadoEm: null,
            revogadoEm: null,
            expiraEm: { gt: new Date() },
          },
          data: {
            usadoEm: new Date(),
            termosAceitosEm: new Date(),
            contaId: conta.id,
          },
        });
        if (consumidos.count !== 1) {
          throw new RecusaDoPortalException("convite_usado");
        }
        await tx.accessUserColaborador.create({
          data: {
            userId: conta.id,
            colaboradorId: c.colaboradorId,
            empresaId: c.empresaId,
            vigenciaInicio: new Date(`${hoje}T00:00:00.000Z`),
            criadoPorUserId: c.criadoPorId,
          },
        });
        // Contatos conferidos na ativação: o que mudou vai ao RH aprovar.
        const mudancas: Record<
          string,
          { de: string | null; para: string | null }
        > = {};
        if (
          typeof emailAvisos === "string" &&
          emailAvisos !== (contato?.emailPessoal ?? null)
        ) {
          mudancas.emailPessoal = {
            de: contato?.emailPessoal ?? null,
            para: emailAvisos,
          };
        }
        if (
          typeof telefone === "string" &&
          telefone !== (contato?.celular ?? null)
        ) {
          mudancas.celular = { de: contato?.celular ?? null, para: telefone };
        }
        if (Object.keys(mudancas).length > 0) {
          const pendente = await tx.portalAlteracaoDados.findFirst({
            where: {
              colaboradorId: c.colaboradorId,
              empresaId: c.empresaId,
              situacao: "pendente",
            },
            select: { id: true },
          });
          if (!pendente) {
            const alt = await tx.portalAlteracaoDados.create({
              data: {
                empresaId: c.empresaId,
                colaboradorId: c.colaboradorId,
                mudancas,
                pedidoPorId: conta.id,
              },
              select: { id: true },
            });
            await this.auditar(
              tx,
              { actor: conta, metadata },
              "portal_dados_alteracao_pedida",
              "portal_alteracao_dados",
              alt.id,
              c.empresaId,
            );
          }
        }
        await this.auditar(
          tx,
          { actor: conta, metadata },
          "portal_acesso_ativado",
          "portal_convite",
          c.id,
          c.empresaId,
        );
        const sessao = await this.sessoes.issue(conta.id, metadata, tx);
        await this.auditService.record(
          {
            actorType: "user",
            actorUserId: conta.id,
            actorRole: conta.role,
            companyId: conta.companyId,
            action: "login_succeeded",
            resource: "access_session",
            resourceId: sessao.session.id,
            ip: metadata.ip,
            userAgent: metadata.userAgent,
            result: "success",
            requestId: metadata.requestId,
          },
          tx,
        );
        return sessao;
      });
    } catch (erro) {
      if (
        erro instanceof Prisma.PrismaClientKnownRequestError &&
        erro.code === "P2002"
      ) {
        throw new RecusaDoPortalException("email_em_uso");
      }
      throw erro;
    }
  }

  /**
   * "Não é <nome>? Avise o RH": quem abriu o link diz que o convite não é
   * dele. O link é cancelado na hora, a trilha registra (só ids) e o RH da
   * empresa recebe um aviso por e-mail para conferir o cadastro.
   */
  async contestar(
    token: string,
    metadata: SessionRequestMetadata,
  ): Promise<void> {
    const c = await this.conviteAberto(token, metadata);
    await this.prisma.$transaction(async (tx) => {
      await tx.portalConvite.updateMany({
        where: { id: c.id, usadoEm: null, revogadoEm: null },
        data: { revogadoEm: new Date() },
      });
      await this.auditar(
        tx,
        { actor: null, metadata },
        "portal_ativacao_contestada",
        "portal_convite",
        c.id,
        c.empresaId,
      );
    });
    const rh = await this.prisma.accessUser.findMany({
      where: { companyId: c.empresaId, role: "rh", status: "active" },
      select: { email: true },
      take: 20,
    });
    for (const conta of rh) {
      await this.fila.enfileirar({
        categoria: "aviso",
        destinatario: conta.email,
        assunto: "Convite do Portal cancelado: confira o cadastro",
        conteudo: montarEmail({
          empresa: c.empresa.nome,
          titulo: "Convite do Portal contestado",
          paragrafos: [
            `Quem abriu o convite do Portal enviado para ${c.colaborador.nome} informou que não é essa pessoa.`,
            "O link foi cancelado. Confira o e-mail cadastrado na ficha e, se estiver certo, envie um convite novo.",
          ],
        }),
        empresaId: c.empresaId,
        origem: "portal_contestacao",
        origemId: c.id,
      });
    }
  }

  /**
   * "Primeiro acesso" (D3): resposta sempre neutra. Se o e-mail é de alguém
   * que o RH já convidou e ainda não ativou, um link novo vai para ele (o
   * anterior é revogado). Quem nunca foi convidado não recebe nada: a
   * liberação é do RH.
   */
  async primeiroAcesso(
    email: string,
    metadata: SessionRequestMetadata,
  ): Promise<void> {
    const normalizado = normalizeEmail(email);
    const chave = `portal-primeiro:${normalizado}`;
    // Dois limites: por e-mail + IP e só por IP (quem troca de e-mail a cada
    // pedido também para). Os dois contam todo pedido, com ou sem envio.
    for (const k of [chave, CHAVE_DO_PRIMEIRO_ACESSO_POR_IP]) {
      await this.limite.assertRequestRateNotExceeded(
        k,
        metadata.ip,
        metadata.requestId,
      );
    }
    for (const k of [chave, CHAVE_DO_PRIMEIRO_ACESSO_POR_IP]) {
      await this.limite.recordAttempt(k, metadata.ip, true);
    }
    const contatos = await this.prisma.contatoColaborador.findMany({
      where: { emailPessoal: normalizado, ativo: true },
      select: {
        colaboradorId: true,
        empresaId: true,
        colaborador: { select: { nome: true } },
        empresa: { select: { nome: true } },
      },
    });
    for (const ct of contatos) {
      const [pessoa] = await this.situacoes(this.prisma, ct.empresaId, [
        ct.colaboradorId,
      ]);
      if (!pessoa || !podeReceberConvite(pessoa.situacao)) continue;
      const anterior = await this.prisma.portalConvite.findFirst({
        where: { colaboradorId: ct.colaboradorId, empresaId: ct.empresaId },
        orderBy: { criadoEm: "desc" },
        select: {
          criadoPorId: true,
          criadoEm: true,
          usadoEm: true,
          revogadoEm: true,
          expiraEm: true,
        },
      });
      if (!anterior) continue;
      // Link aberto recente: não gera outro (protege a cota de 24 h).
      const agora = new Date();
      if (
        estadoDoConvite(anterior, agora) === "aberto" &&
        !podeGerarLinkNovo(anterior, agora)
      ) {
        continue;
      }
      const convite = await this.prisma.$transaction(async (tx) => {
        const novo = await this.criarConvite(tx, {
          empresaId: ct.empresaId,
          colaboradorId: ct.colaboradorId,
          email: normalizado,
          criadoPorId: anterior.criadoPorId,
        });
        await this.auditar(
          tx,
          { actor: null, metadata },
          "portal_primeiro_acesso_pedido",
          "portal_convite",
          novo.id,
          ct.empresaId,
        );
        return novo;
      });
      await this.enfileirar(convite.id, convite.token, {
        empresaId: ct.empresaId,
        email: normalizado,
        nome: ct.colaborador.nome,
        empresa: ct.empresa.nome,
      });
    }
  }
}
