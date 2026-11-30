import { ForbiddenException, Injectable } from "@nestjs/common";
import { GestorConsultaService } from "../gestor/gestor-consulta.service";
import { evaluatePermission } from "../auth/authorization/rbac.evaluator";
import type {
  AuthorizationAction,
  AuthorizationResource,
} from "../auth/authorization/permission.types";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import type { PermissoesNoPdi } from "./projecao-pdi";

/**
 * T218 — quem vê e o que pode no PDI (D3), resolvido da SESSÃO:
 *
 * - `rh` e `dp`: todos os PDIs da empresa ativa; editam e conduzem;
 * - `gestor`: só os PDIs das pessoas do time (o escopo do gestor
 *   consultivo, ADR 0015 — ligação conta-pessoa, atribuições e exceções
 *   vigentes) e os PDIs em que é o gestor responsável; conduz, não edita;
 * - `master_tecnico`: lê, com empresa ativa; não conduz nem baixa anexo;
 * - nota privada: só `rh` e `gestor`.
 *
 * Fora do alcance, a resposta é 404 (nunca 403), como o resto de Pessoas.
 */
export interface AcessoAoPdi {
  empresaId: string;
  papel: string;
  permissoes: PermissoesNoPdi;
  /** Só para o gestor: o alcance; `null` = sem limite de pessoa. */
  alcance: {
    gestorColaboradorId: string | null;
    colaboradorIds: ReadonlySet<string>;
  } | null;
}

@Injectable()
export class PdiAcessoService {
  constructor(private readonly gestor: GestorConsultaService) {}

  async acesso(ctx: PessoasAuditContext): Promise<AcessoAoPdi> {
    const papel = ctx.actor.role;
    const empresaId = ctx.actor.companyId;
    if (!empresaId) throw new ForbiddenException();
    // A matriz do avaliador (D3) é a única fonte do que o ator pode.
    const pode = (
      resource: AuthorizationResource,
      action: AuthorizationAction,
    ) =>
      evaluatePermission(
        { userId: ctx.actor.id, role: papel, companyId: empresaId },
        { resource, action, targetCompanyId: empresaId },
      );
    if (!pode("pdi", "read")) throw new ForbiddenException();
    let alcance: AcessoAoPdi["alcance"] = null;
    if (papel === "gestor") {
      const a = await this.gestor.alcanceDoGestor(ctx);
      alcance = {
        gestorColaboradorId: a.gestorColaboradorId,
        colaboradorIds: new Set(a.colaboradorIds),
      };
    }
    return {
      empresaId,
      papel,
      permissoes: {
        editar: pode("pdi", "alter"),
        conduzir: pode("conducao_pdi", "alter"),
        verNotaPrivada: pode("nota_privada_pdi", "read"),
        baixarAnexos: pode("anexo_pdi", "read"),
      },
      alcance,
    };
  }

  /** O ator alcança este PDI (pela pessoa ou como gestor responsável)? */
  alcanca(
    acesso: AcessoAoPdi,
    pdi: { colaboradorId: string; gestorResponsavelId: string | null },
  ): boolean {
    if (!acesso.alcance) return true;
    const { gestorColaboradorId, colaboradorIds } = acesso.alcance;
    if (colaboradorIds.has(pdi.colaboradorId)) return true;
    return (
      gestorColaboradorId !== null &&
      pdi.gestorResponsavelId === gestorColaboradorId &&
      // O gestor não conduz o próprio PDI por ser "responsável" dele.
      pdi.colaboradorId !== gestorColaboradorId
    );
  }
}
