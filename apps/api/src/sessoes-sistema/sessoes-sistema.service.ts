import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { AccessRole, AccessUser } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SessionService } from "../auth/session/session.service";
import type { SessionRequestMetadata } from "../auth/session/session.service";
import {
  JANELA_ONLINE_MS,
  filtroDeSessoesValidas,
  precisaAuditarLeitura,
  situacaoDaSessao,
} from "./sessoes-sistema.regras";

export const SESSOES_POR_PAGINA_PADRAO = 25;
export const SESSOES_POR_PAGINA_MAXIMO = 100;

/** S2 — o que a tela mostra de cada sessão. Nunca token, hash ou CSRF. */
export interface SessaoNoSistema {
  id: string;
  conta: { id: string; nome: string; email: string; perfil: AccessRole };
  empresa: { id: string; nome: string } | null;
  iniciadaEm: string;
  ultimaAtividadeEm: string;
  expiraEm: string;
  inativaHaSegundos: number;
  online: boolean;
  ip: string | null;
  navegador: string | null;
  /** A sessão em uso por quem consulta (não se encerra por esta tela). */
  atual: boolean;
}

export interface PaginaDeSessoes {
  items: SessaoNoSistema[];
  total: number;
  /** Quantas das sessões válidas estão online (todas as páginas). */
  online: number;
  page: number;
  pageSize: number;
}

/**
 * T253 — Segurança › Sessões no sistema (docs/decisions/t253-sessoes-no-sistema.md).
 * A autorização (só `master_tecnico`) é do `AuthorizationGuard`; aqui ficam a
 * consulta, a auditoria da leitura (S3) e o encerramento (S4).
 */
@Injectable()
export class SessoesSistemaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly sessionService: SessionService,
  ) {}

  async listar(
    ator: AccessUser,
    sessaoAtualId: string,
    paginacao: { page: number; pageSize: number },
    metadata: SessionRequestMetadata,
    agora = new Date(),
  ): Promise<PaginaDeSessoes> {
    const where = filtroDeSessoesValidas(agora);
    const [total, online, linhas] = await Promise.all([
      this.prisma.accessSession.count({ where }),
      this.prisma.accessSession.count({
        where: {
          ...where,
          lastSeenAt: { gte: new Date(agora.getTime() - JANELA_ONLINE_MS) },
        },
      }),
      this.prisma.accessSession.findMany({
        where,
        orderBy: [{ lastSeenAt: "desc" }, { id: "asc" }],
        skip: (paginacao.page - 1) * paginacao.pageSize,
        take: paginacao.pageSize,
        select: {
          id: true,
          createdAt: true,
          lastSeenAt: true,
          expiresAt: true,
          ip: true,
          userAgent: true,
          empresaAtivaId: true,
          user: {
            select: {
              id: true,
              email: true,
              nomeExibicao: true,
              role: true,
              companyId: true,
            },
          },
        },
      }),
    ]);

    const empresaIds = [
      ...new Set(
        linhas
          .map((s) => s.empresaAtivaId ?? s.user.companyId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const empresas =
      empresaIds.length === 0
        ? []
        : await this.prisma.empresa.findMany({
            where: { id: { in: empresaIds } },
            select: { id: true, nome: true },
          });
    const nomeDaEmpresa = new Map(empresas.map((e) => [e.id, e.nome]));

    const items = linhas.map((s): SessaoNoSistema => {
      const empresaId = s.empresaAtivaId ?? s.user.companyId;
      const nomeEmpresa = empresaId ? nomeDaEmpresa.get(empresaId) : undefined;
      return {
        id: s.id,
        conta: {
          id: s.user.id,
          nome: s.user.nomeExibicao ?? s.user.email,
          email: s.user.email,
          perfil: s.user.role,
        },
        empresa:
          empresaId && nomeEmpresa !== undefined
            ? { id: empresaId, nome: nomeEmpresa }
            : null,
        iniciadaEm: s.createdAt.toISOString(),
        ultimaAtividadeEm: s.lastSeenAt.toISOString(),
        expiraEm: s.expiresAt.toISOString(),
        ...situacaoDaSessao(s.lastSeenAt, agora),
        ip: s.ip,
        navegador: s.userAgent,
        atual: s.id === sessaoAtualId,
      };
    });

    await this.auditarLeitura(ator, metadata, agora);

    return {
      items,
      total,
      online,
      page: paginacao.page,
      pageSize: paginacao.pageSize,
    };
  }

  /**
   * S3 — a primeira leitura de cada janela de 5 min é gravada antes de
   * responder; se não puder ser gravada, a lista não sai (fail-closed, como a
   * consulta da trilha). As atualizações automáticas dentro da janela não
   * geram evento novo.
   */
  private async auditarLeitura(
    ator: AccessUser,
    metadata: SessionRequestMetadata,
    agora: Date,
  ): Promise<void> {
    const ultima = await this.prisma.auditEvent.findFirst({
      where: { actorUserId: ator.id, action: "acesso_sessoes_consultadas" },
      orderBy: { occurredAt: "desc" },
      select: { occurredAt: true },
    });
    if (!precisaAuditarLeitura(ultima?.occurredAt ?? null, agora)) return;
    await this.auditService.recordOrThrow({
      actorType: "user",
      actorUserId: ator.id,
      actorRole: ator.role,
      companyId: ator.companyId,
      action: "acesso_sessoes_consultadas",
      resource: "access_session",
      resourceId: null,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      result: "success",
      requestId: metadata.requestId,
    });
  }

  /**
   * S4 — encerra a sessão válida de outra pessoa. A própria sessão em uso é
   * 409 (para sair há "Sair"); inexistente ou que já não vale, 404. Revogação
   * e evento `session_revoked` na mesma transação (ADR 0004 §2).
   */
  async encerrar(
    sessaoId: string,
    ator: AccessUser,
    sessaoAtualId: string,
    metadata: SessionRequestMetadata,
    agora = new Date(),
  ): Promise<void> {
    if (sessaoId === sessaoAtualId) {
      throw new ConflictException(
        "Esta é a sessão em uso. Para sair, use Sair.",
      );
    }
    const alvo = await this.prisma.accessSession.findFirst({
      where: { id: sessaoId, ...filtroDeSessoesValidas(agora) },
      select: { id: true, user: { select: { companyId: true } } },
    });
    if (!alvo) {
      throw new NotFoundException();
    }

    await this.prisma.$transaction(async (tx) => {
      await this.sessionService.revokeById(alvo.id, "revoked_by_admin", tx);
      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: ator.id,
          actorRole: ator.role,
          companyId: alvo.user.companyId,
          action: "session_revoked",
          resource: "access_session",
          resourceId: alvo.id,
          ip: metadata.ip,
          userAgent: metadata.userAgent,
          result: "success",
          requestId: metadata.requestId,
        },
        tx,
      );
    });
  }
}
