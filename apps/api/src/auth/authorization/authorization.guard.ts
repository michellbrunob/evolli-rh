import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Request } from "express";
import type { RequestComEscritaDoMaster } from "./escrita-do-master.interceptor";
import { AccessRole } from "@prisma/client";
import "../session/session-request.types";
import { PrismaService } from "../../database/prisma.service";
import { evaluatePermission } from "./rbac.evaluator";
import { empresaDoRegistro } from "./empresa-do-registro";
import {
  AuthorizationResource,
  AuthorizationTarget,
  isDocumentosResource,
  isOrganizationalResource,
  isSolicitacoesPessoasResource,
  isContatosResource,
  isDadosPessoaisResource,
  isContratoResource,
  isOrganogramaResource,
  isAusenciaResource,
  isEscalaResource,
  isBeneficioResource,
  isPesquisaResource,
  isPdiResource,
  isComentarioResource,
  isDashboardResource,
  isPortalResource,
  isRecrutamentoResource,
  isSessoesSistemaResource,
  isCalendarioResource,
  isDocumentosColaboradorResource,
} from "./permission.types";
import { AuditResource } from "../../audit/audit.types";
import {
  PERMISSION_METADATA_KEY,
  RequiredPermission,
} from "./require-permission.decorator";
import { AuditService } from "../../audit/audit.service";
import { extractRequestMetadata } from "../request-metadata.util";

declare module "express" {
  interface Request {
    /** Populado pelo guard quando a permissão exige alvo (`:id` de rota). */
    authorizationTargetUser?: import("@prisma/client").AccessUser;
  }
}

/**
 * Etiqueta do recurso no evento `authorization_denied`. Os dois casos da
 * Etapa 0 permanecem exatamente como estavam; recursos organizacionais
 * (Etapa 1) passam a se auto-identificar, em vez de serem registrados como
 * `access_user` — o que produziria trilha enganosa.
 */
function toAuditResource(resource: AuthorizationResource): AuditResource {
  if (resource === "access_log") {
    return "audit_event";
  }
  if (isOrganizationalResource(resource)) {
    return resource;
  }
  // Recursos de documentos se auto-identificam na trilha pelo rótulo TÉCNICO do
  // tipo de recurso (`documento_metadado` etc.) — nunca o rótulo/tipo
  // documental (ADR 0011, decisão 10; DP-2E-12). Sem isso, uma negação de
  // capacidade seria registrada como `access_user`, produzindo trilha enganosa.
  if (isDocumentosResource(resource)) {
    return resource;
  }
  // Mesma razão para a Central de Solicitações de Pessoas (T139): sem isto, a
  // negação de capacidade viraria `access_user` na trilha. O rótulo é o tipo
  // TÉCNICO do recurso — nunca o tipo da solicitação, que revelaria categoria
  // sensível por inferência (`atestado` é dado de saúde).
  if (isSolicitacoesPessoasResource(resource)) {
    return resource;
  }
  // T169 — mesma razão: a negação de capacidade em contatos não pode virar
  // `access_user` na trilha.
  if (isContatosResource(resource)) {
    return resource;
  }
  // T181 — mesma razão para dados pessoais e endereço: a recusa da edição
  // (master técnico, gestor, colaborador…) aparece na trilha pelo recurso
  // certo, nunca como `access_user`.
  if (isDadosPessoaisResource(resource)) {
    return resource;
  }
  // T215 — o contrato do vinculo, pelo mesmo motivo.
  if (isContratoResource(resource)) {
    return resource;
  }
  // T230 — o organograma, pelo mesmo motivo.
  if (isOrganogramaResource(resource)) {
    return resource;
  }
  // T215 — Férias e ausências.
  if (isAusenciaResource(resource)) {
    return resource;
  }
  // T215 — a escala do colaborador.
  if (isEscalaResource(resource)) {
    return resource;
  }
  // T215 — Benefícios e dependentes.
  if (isBeneficioResource(resource)) {
    return resource === "dependente" ? "dependente_colaborador" : resource;
  }
  // T216 — Pesquisas e as respostas individuais.
  if (isPesquisaResource(resource)) {
    return resource;
  }
  // T218 — a negação de condução e de nota privada fica no próprio PDI.
  if (isPdiResource(resource)) {
    if (resource === "lembrete_1a1") return resource;
    if (resource === "reuniao_1a1" || resource === "nota_privada_1a1")
      return "reuniao_1a1";
    if (resource === "modelo_pdi" || resource === "anexo_pdi") return resource;
    return "pdi";
  }
  // T219 — comentários da ficha.
  if (isComentarioResource(resource)) {
    return resource;
  }
  // T223 — o relatório do ano do Dashboard.
  if (isDashboardResource(resource)) {
    return resource;
  }
  // T224 — Portal do colaborador (convites e aprovação de dados).
  if (isPortalResource(resource)) {
    return resource;
  }
  // T229 — Recrutamento (e o download do currículo).
  if (isRecrutamentoResource(resource)) {
    return resource;
  }
  // T253 — Sessões no sistema: a recusa aparece como sessão de acesso.
  if (isSessoesSistemaResource(resource)) {
    return "access_session";
  }
  if (isCalendarioResource(resource)) {
    return resource;
  }
  // T221 — documentos do colaborador (leitura sensível do master).
  if (isDocumentosColaboradorResource(resource)) {
    return resource === "tipo_documento_personalizado"
      ? resource
      : "documento_colaborador";
  }
  return "access_user";
}

/**
 * Anti-enumeração (Constituição, Princípio II): um usuário-alvo de OUTRA
 * empresa não pode ser distinguível de um inexistente. Verdadeiro quando o
 * ator não alcança a empresa do alvo — nesse caso a negação responde 404
 * (idêntico a "não existe"), nunca 403, que confirmaria a existência do alvo,
 * sua empresa ou seu papel. `master_tecnico` (T030) tem alcance de instância
 * inteira — enxerga qualquer empresa — e por isso nunca cai neste caso: para
 * ele não há existência a esconder. `admin_tecnico` deixou de ser global
 * (CG-RBAC-01, ADR 0012): uma negação sua sobre alvo de outra empresa vira 404
 * anti-enumeração, como para qualquer papel não-global. Sem alvo carregado
 * (ex.: criação, cujo escopo vem do corpo) também não é caso de enumeração.
 */
function targetUserForaDoEscopo(
  subject: { role: AccessRole; companyId: string | null },
  targetUser: { companyId: string | null } | undefined,
): boolean {
  if (!targetUser) {
    return false;
  }
  if (subject.role === "master_tecnico") {
    return false;
  }
  return targetUser.companyId !== subject.companyId;
}

/**
 * Resolve o alvo (usuário referenciado por `:id`, quando existir) e chama o
 * avaliador RBAC/ABAC (spec §5). Sempre nega por padrão — sem metadata de
 * permissão declarada, a rota é bloqueada, não liberada.
 */
@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.get<RequiredPermission | undefined>(
      PERMISSION_METADATA_KEY,
      context.getHandler(),
    );

    if (!required) {
      return false;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const subjectUser = request.authUser;
    if (!subjectUser) {
      throw new ForbiddenException();
    }

    const target: AuthorizationTarget = {
      resource: required.resource,
      action: required.action,
    };

    const rawTargetId = request.params?.id;
    const targetId = typeof rawTargetId === "string" ? rawTargetId : undefined;
    if (targetId) {
      const targetUser = await this.prisma.accessUser.findUnique({
        where: { id: targetId },
      });
      if (!targetUser) {
        throw new NotFoundException();
      }
      // T221 — contas `master_tecnico` são internas e ocultas: para quem não
      // é `master_tecnico`, elas não existem (404, nunca 403).
      if (
        targetUser.role === "master_tecnico" &&
        subjectUser.role !== "master_tecnico"
      ) {
        throw new NotFoundException();
      }
      request.authorizationTargetUser = targetUser;
      target.targetUserId = targetUser.id;
      target.targetCompanyId = targetUser.companyId;
      target.targetRole = targetUser.role;
    }

    if (required.resource === "user_role") {
      const body = request.body as { role?: unknown; companyId?: unknown };
      if (typeof body?.role === "string") {
        target.targetNewRole = body.role as AccessRole;
      } else if (request.authorizationTargetUser) {
        // T242 (R-223) — reativar devolve à conta o papel que ela já tem:
        // quem reativa precisa poder atribuir esse papel.
        target.targetNewRole = request.authorizationTargetUser.role;
      }
      if (
        required.action === "create" &&
        !request.authorizationTargetUser &&
        typeof body?.companyId === "string"
      ) {
        // Criação não tem :id de rota — escopo vem do corpo da requisição.
        target.targetCompanyId = body.companyId;
      }
    }

    const allowed = evaluatePermission(
      {
        userId: subjectUser.id,
        role: subjectUser.role,
        companyId: subjectUser.companyId,
      },
      target,
    );

    if (!allowed) {
      // Best-effort (ADR 0004 §2): falha ao gravar o evento nunca reverte
      // ou atrasa a negação já decidida.
      const metadata = extractRequestMetadata(request);
      await this.auditService.record({
        actorType: "user",
        actorUserId: subjectUser.id,
        actorRole: subjectUser.role,
        companyId: subjectUser.companyId,
        action: "authorization_denied",
        resource: toAuditResource(required.resource),
        resourceId: target.targetUserId ?? null,
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        result: "denied",
        requestId: metadata.requestId,
      });
      // Recurso de outra empresa → 404 anti-enumeração (indistinguível de
      // inexistente); demais negações (ex.: autoelevação na própria empresa,
      // falta de capacidade dentro do escopo) permanecem 403.
      if (
        targetUserForaDoEscopo(subjectUser, request.authorizationTargetUser)
      ) {
        throw new NotFoundException();
      }
      throw new ForbiddenException();
    }

    // T221 — escrita do `master_tecnico` (acesso total): sem empresa ativa,
    // ela acontece na empresa do próprio registro (em vez de 404 por falta de
    // escopo); e toda escrita dele vai para a trilha, só com ids.
    if (subjectUser.role === "master_tecnico" && required.action !== "read") {
      const params = (request.params ?? {}) as Record<string, string>;
      if (subjectUser.companyId === null) {
        const empresa = await empresaDoRegistro(
          this.prisma,
          params,
          request.body,
        );
        if (empresa) request.authUser = { ...subjectUser, companyId: empresa };
      }
      // Registrada pelo `EscritaDoMasterInterceptor` depois do handler, com
      // o desfecho real (escrita recusada fica como `failure`).
      const metadata = extractRequestMetadata(request);
      (request as RequestComEscritaDoMaster).escritaDoMaster = {
        actorType: "user",
        actorUserId: subjectUser.id,
        actorRole: subjectUser.role,
        companyId: request.authUser?.companyId ?? null,
        action: "master_escrita",
        resource: toAuditResource(required.resource),
        resourceId: idDoRecurso(params),
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        result: "success",
        requestId: metadata.requestId,
      };
    }

    // T221 — toda leitura de dado sensível (documentos, salários e contrato,
    // dados pessoais, contatos, ausências) pelo `master_tecnico` vai para a
    // trilha: só o tipo do recurso e o id do colaborador (ou do recurso).
    if (
      subjectUser.role === "master_tecnico" &&
      required.action === "read" &&
      leituraSensivel(required.resource)
    ) {
      const metadata = extractRequestMetadata(request);
      const params = (request.params ?? {}) as Record<string, string>;
      await this.auditService.record({
        actorType: "user",
        actorUserId: subjectUser.id,
        actorRole: subjectUser.role,
        companyId: subjectUser.companyId,
        action: "master_leitura_sensivel",
        resource: toAuditResource(required.resource),
        resourceId: idDoRecurso(params),
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        result: "success",
        requestId: metadata.requestId,
      });
    }

    return true;
  }
}

/** T221 — o id que identifica o registro na trilha (o mais específico). */
function idDoRecurso(params: Record<string, string>): string | null {
  return (
    params.colaboradorId ??
    params.pdiId ??
    params.reuniaoId ??
    params.pesquisaId ??
    params.documentoId ??
    params.ausenciaId ??
    params.beneficioId ??
    params.pontoId ??
    // T229 — Recrutamento.
    params.candidaturaId ??
    params.talentoId ??
    params.vagaId ??
    params.id ??
    null
  );
}

/** T221 — os recursos cuja leitura pelo `master_tecnico` é auditada. */
export function leituraSensivel(resource: AuthorizationResource): boolean {
  return (
    isDocumentosColaboradorResource(resource) ||
    isDadosPessoaisResource(resource) ||
    isContratoResource(resource) ||
    isContatosResource(resource) ||
    isAusenciaResource(resource) ||
    // T229 — dados de candidatos e currículos.
    isRecrutamentoResource(resource) ||
    // T234 — o calendário mostra quem está fora e o tipo da ausência.
    isCalendarioResource(resource)
  );
}
