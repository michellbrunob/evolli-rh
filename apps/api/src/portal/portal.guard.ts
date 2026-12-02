import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Request } from "express";
import "../auth/session/session-request.types";
import { PrismaService } from "../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { hojeEmSaoPaulo } from "../pessoas/ausencias/calculo-ausencias";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import {
  RecusaDoPortalException,
  type CodigoDoPortal,
} from "./recusa-do-portal";

/**
 * T224 — D4: quem a sessão do Portal é. Resolvido SÓ pelo servidor, a cada
 * requisição: conta `colaborador` → ligação vigente conta ↔ pessoa (DP-23)
 * na empresa da conta → vínculo ATIVO nessa empresa. Nenhuma rota do Portal
 * aceita id de pessoa ou de empresa vindo do navegador: toda consulta parte
 * deste alvo.
 */
export interface AlvoDoPortal {
  readonly userId: string;
  readonly colaboradorId: string;
  readonly empresaId: string;
}

declare module "express" {
  interface Request {
    portal?: AlvoDoPortal;
  }
}

/** A ligação conta ↔ pessoa vigente hoje (mesma regra do gestor). */
export function ligacaoVigente(hoje: string) {
  const dia = new Date(`${hoje}T00:00:00.000Z`);
  return {
    vigenciaInicio: { lte: dia },
    OR: [{ vigenciaFim: null }, { vigenciaFim: { gt: dia } }],
  };
}

@Injectable()
export class PortalGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const conta = req.authUser;
    if (!conta) throw new UnauthorizedException();

    const negar = async (codigo?: CodigoDoPortal): Promise<never> => {
      const m = extractRequestMetadata(req);
      await this.auditService.record({
        actorType: "user",
        actorUserId: conta.id,
        actorRole: conta.role,
        companyId: conta.companyId,
        action: "authorization_denied",
        resource: "portal_convite",
        resourceId: null,
        ip: m.ip,
        userAgent: m.userAgent,
        result: "denied",
        requestId: m.requestId,
      });
      // Só a própria conta colaborador recebe o motivo (dela, sem dado de
      // ninguém); as demais contas recebem o 403 de sempre.
      if (codigo) throw new RecusaDoPortalException(codigo);
      throw new ForbiddenException();
    };

    if (conta.role !== "colaborador" || conta.companyId === null) {
      return negar();
    }
    const ligacao = await this.prisma.accessUserColaborador.findFirst({
      where: {
        userId: conta.id,
        empresaId: conta.companyId,
        ...ligacaoVigente(hojeEmSaoPaulo()),
      },
      select: { colaboradorId: true, empresaId: true },
    });
    if (!ligacao) return negar("sem_cadastro");
    const ativo = await this.prisma.vinculoFuncional.findFirst({
      where: {
        colaboradorId: ligacao.colaboradorId,
        empresaId: ligacao.empresaId,
        situacao: "ativo",
        // Desativado na empresa (lixeira do cadastro) não entra, mesmo com o
        // vínculo ainda ativo.
        colaborador: semDesativacaoVigente(ligacao.empresaId),
      },
      select: { id: true },
    });
    if (!ativo) return negar("sem_vinculo_ativo");

    req.portal = {
      userId: conta.id,
      colaboradorId: ligacao.colaboradorId,
      empresaId: ligacao.empresaId,
    };
    return true;
  }
}

/** O alvo resolvido pelo `PortalGuard` (nunca do corpo ou da URL). */
export const AlvoPortal = createParamDecorator(
  (_d: unknown, ctx: ExecutionContext): AlvoDoPortal => {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!req.portal) throw new ForbiddenException();
    return req.portal;
  },
);
