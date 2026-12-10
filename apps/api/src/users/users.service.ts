import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { TemaDeAparencia } from "./dto/atualizar-aparencia.dto";
import { AccessRole, AccessUser, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { PasswordHashService } from "../auth/password/password-hash.service";
import {
  exigirSenhaValida,
  PasswordPolicyService,
} from "../auth/password/password-policy.service";
import {
  EMAIL_NOTIFIER,
  VALIDADE_DO_CONVITE_DE_CONTA_MS,
  type EmailNotifier,
} from "../auth/email/email-notifier.interface";
import {
  generateOpaqueToken,
  hashOpaqueToken,
} from "../auth/crypto/opaque-token.util";
import {
  SessionRequestMetadata,
  SessionService,
} from "../auth/session/session.service";
import { normalizeEmail } from "../auth/normalize-email.util";
import { toSafeUser, SafeAccessUser } from "../auth/safe-user.util";
import { AuditService } from "../audit/audit.service";
import { RateLimitService } from "../auth/rate-limit/rate-limit.service";
import { RecusaDeNegocioException } from "../common/erros/recusa-por-campo";
import {
  ARMAZENAMENTO_DE_FOTOS,
  type ArmazenamentoDeObjetos,
} from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import { ListarUsuariosQueryDto } from "./dto/listar-usuarios-query.dto";
import {
  codificarCursorListagemUsuarios,
  decodificarCursorListagemUsuarios,
  empresaParaAuditoriaListagem,
  filtroEmpresaListagemUsuarios,
  LISTAR_USUARIOS_LIMITE_PADRAO,
  resolverEscopoListagemUsuarios,
} from "./listar-usuarios.util";

/** T245 (R-01, R-02) — a linha da lista: último acesso e convite pendente. */
export interface ContaNaLista extends SafeAccessUser {
  ultimoAcessoEm: string | null;
  convitePendente: boolean;
}

export interface ListarUsuariosResultado {
  items: ContaNaLista[];
  nextCursor: string | null;
}

export interface CreateUserInput {
  email: string;
  /** T226 — D6: sem senha, a conta é convidada por e-mail. */
  password?: string | undefined;
  /** T244 — D2: o nome de exibição (já normalizado), opcional. */
  nome?: string | null | undefined;
  role: AccessRole;
  companyId?: string;
  unitId?: string;
  teamId?: string;
}

/** Ator + contexto de requisição para a trilha de auditoria (ADR 0004). */
export interface AuditActorContext {
  actor: AccessUser;
  metadata: SessionRequestMetadata;
}

/** T208 — o que a própria pessoa grava em Meu perfil, já normalizado. */
export interface PerfilProprioInput {
  /** `null` limpa o nome: a interface volta ao e-mail. */
  nomeExibicao: string | null;
  /** A versão que a tela leu (`null`: o perfil nunca foi salvo). */
  perfilAtualizadoEmLido: Date | null;
}

/** T208 — o perfil gravado, como volta para a tela. */
export interface PerfilProprio {
  nomeExibicao: string | null;
  perfilAtualizadoEm: Date | null;
}

/** T226 — D6: o papel como aparece no convite. */
const PAPEL_NO_CONVITE: Record<AccessRole, string> = {
  admin_tecnico: "Administração técnica",
  master_tecnico: "Administração técnica",
  rh: "RH",
  dp: "DP",
  gestor: "Gestor",
  financeiro: "Financeiro",
  colaborador: "Colaborador",
  auditor: "Auditoria",
  dpo: "Encarregado de dados (DPO)",
};

/**
 * T239 (ADR 0022) — a chave da foto de perfil no R2 privado: fixa por conta,
 * sem nome, e-mail ou empresa. Enviar de novo sobrescreve o mesmo objeto.
 */
export function chaveDaFotoDaConta(userId: string): string {
  return `v1/contas/${userId}/foto-perfil.jpg`;
}

/** Quantas fotos antigas a varredura leva ao R2 por lote. */
const LOTE_DA_MIGRACAO_DE_FOTOS = 50;

/**
 * Na prévia local (`EVOLLI_FOTO_ARMAZENAMENTO=memoria`) o armazenamento some ao
 * reiniciar: as fotos antigas ficam no banco, sem migrar, para não se perderem.
 */
const armazenamentoDuravel = () =>
  process.env.EVOLLI_FOTO_ARMAZENAMENTO?.trim() !== "memoria";

const ARMAZENAMENTO_FORA = () =>
  new ServiceUnavailableException({
    message: "Armazenamento indisponível.",
    codigo: "foto_armazenamento_indisponivel",
  });

@Injectable()
export class UsersService implements OnApplicationBootstrap {
  private readonly logger = new Logger("UsersService");

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHashService: PasswordHashService,
    private readonly passwordPolicyService: PasswordPolicyService,
    private readonly sessionService: SessionService,
    private readonly auditService: AuditService,
    private readonly rateLimitService: RateLimitService,
    @Inject(EMAIL_NOTIFIER) private readonly emailNotifier: EmailNotifier,
    @Inject(ARMAZENAMENTO_DE_FOTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
  ) {}

  /**
   * T239 (R-198) — ao subir, leva ao R2 as fotos de perfil que ainda estão em
   * bytes no banco. Em segundo plano: nunca atrasa nem derruba a subida.
   */
  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === "test") return;
    setImmediate(() => {
      this.migrarFotosAntigasDasContas().catch(() =>
        this.logger.warn("Migração das fotos de perfil para o R2 adiada."),
      );
    });
  }

  async createUser(
    input: CreateUserInput,
    auditCtx: AuditActorContext,
  ): Promise<SafeAccessUser & { convite?: true }> {
    // Autorização já aplicada pelo AuthorizationGuard (RequirePermission
    // "user_role"/"create") antes deste método rodar.
    const convidar = input.password === undefined;
    // T243 — a regra única; a recusa diz o que faltou.
    if (!convidar) this.passwordPolicyService.exigir(input.password!);

    // T226 — D6: no convite, a senha guardada é aleatória e ninguém a
    // conhece; a pessoa cria a dela pelo link (7 dias, uso único).
    const passwordHash = await this.passwordHashService.hash(
      convidar ? generateOpaqueToken() : input.password!,
    );
    const tokenDoConvite = convidar ? generateOpaqueToken() : null;

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.accessUser.create({
        data: {
          email: normalizeEmail(input.email),
          passwordHash,
          nomeExibicao: input.nome ?? null,
          role: input.role,
          companyId: input.companyId ?? null,
          unitId: input.unitId ?? null,
          teamId: input.teamId ?? null,
        },
      });

      // Ação sensível bem-sucedida: alteração e evento de auditoria na
      // mesma transação (ADR 0004 §2).
      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: auditCtx.actor.id,
          actorRole: auditCtx.actor.role,
          companyId: auditCtx.actor.companyId,
          action: "user_created",
          resource: "access_user",
          resourceId: created.id,
          ip: auditCtx.metadata.ip,
          userAgent: auditCtx.metadata.userAgent,
          result: "success",
          requestId: auditCtx.metadata.requestId,
        },
        tx,
      );

      if (tokenDoConvite) {
        await tx.accessPasswordResetToken.create({
          data: {
            userId: created.id,
            tokenHash: hashOpaqueToken(tokenDoConvite),
            expiresAt: new Date(Date.now() + VALIDADE_DO_CONVITE_DE_CONTA_MS),
          },
        });
        await this.auditService.record(
          {
            actorType: "user",
            actorUserId: auditCtx.actor.id,
            actorRole: auditCtx.actor.role,
            companyId: auditCtx.actor.companyId,
            action: "conta_convite_enviado",
            resource: "access_user",
            resourceId: created.id,
            ip: auditCtx.metadata.ip,
            userAgent: auditCtx.metadata.userAgent,
            result: "success",
            requestId: auditCtx.metadata.requestId,
          },
          tx,
        );
      }

      return created;
    });

    await this.enviarBoasVindas(user, tokenDoConvite);

    return tokenDoConvite
      ? { ...toSafeUser(user), convite: true }
      : toSafeUser(user);
  }

  /**
   * Depois do commit: a falha da fila não desfaz a conta (o RH pode pedir
   * "Esqueci minha senha" pela pessoa, ou ela mesma). T244 — D3: a conta
   * criada com senha também recebe as boas-vindas, sem link.
   */
  private async enviarBoasVindas(
    user: AccessUser,
    tokenDoConvite: string | null,
  ): Promise<void> {
    try {
      const empresa = user.companyId
        ? await this.prisma.empresa.findUnique({
            where: { id: user.companyId },
            select: { nome: true },
          })
        : null;
      const dados = {
        empresa: empresa?.nome ?? null,
        papel: PAPEL_NO_CONVITE[user.role],
        nome: user.nomeExibicao ?? null,
      };
      if (tokenDoConvite) {
        await this.emailNotifier.notifyAccountInvitation(
          user.email,
          tokenDoConvite,
          dados,
        );
      } else {
        await this.emailNotifier.notifyAccountCreated(user.email, dados);
      }
    } catch (erro) {
      this.logger.warn(
        `Boas-vindas da conta ${user.id} não entraram na fila: ${(erro as Error).name}.`,
      );
    }
  }

  /**
   * T242 (R-222) — lê a conta-alvo com a empresa dela travada. Desativações
   * e trocas de papel da mesma empresa entram em fila (trava da transação),
   * então a contagem de RH ativos feita depois nunca é de um retrato velho.
   */
  private async contaComEmpresaTravada(
    tx: Prisma.TransactionClient,
    targetUserId: string,
  ): Promise<AccessUser> {
    const { companyId } = await tx.accessUser.findUniqueOrThrow({
      where: { id: targetUserId },
      select: { companyId: true },
    });
    if (companyId !== null) {
      const trava = `evolli.contas.responsavel:${companyId}`;
      await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${trava}))) AS trava`;
    }
    return tx.accessUser.findUniqueOrThrow({ where: { id: targetUserId } });
  }

  /**
   * T242 (R-222) — a empresa nunca fica sem uma conta de RH ativa: recusa
   * tirar (desativar ou rebaixar) a última. Chamar com a empresa travada.
   */
  private async garantirOutroRhAtivo(
    tx: Prisma.TransactionClient,
    alvo: AccessUser,
  ): Promise<void> {
    if (
      alvo.role !== "rh" ||
      alvo.status !== "active" ||
      alvo.companyId === null
    ) {
      return;
    }
    const outros = await tx.accessUser.count({
      where: {
        companyId: alvo.companyId,
        role: "rh",
        status: "active",
        id: { not: alvo.id },
      },
    });
    if (outros === 0) {
      throw new RecusaDeNegocioException("conta_ultimo_responsavel");
    }
  }

  /**
   * T242 (R-223) — reativa uma conta desativada. Autorização já aplicada
   * (`user_role`/`create` com o papel atual do alvo): quem reativa pode
   * atribuir esse papel, nunca à própria conta.
   *
   * - Com senha: a conta volta com a senha inicial informada.
   * - Sem senha: a senha antiga deixa de valer e a pessoa recebe o convite
   *   para criar outra (7 dias, uso único), como na criação.
   * - Links de senha ainda abertos da conta deixam de valer; as sessões já
   *   foram encerradas na desativação.
   * - Conta que não está desativada: 422, nada muda.
   */
  async reativar(
    targetUserId: string,
    password: string | undefined,
    auditCtx: AuditActorContext,
  ): Promise<SafeAccessUser & { convite?: true }> {
    const convidar = password === undefined;
    // T243 — a regra única de senha vale para todo papel.
    if (!convidar) this.passwordPolicyService.exigir(password!);
    const passwordHash = await this.passwordHashService.hash(
      convidar ? generateOpaqueToken() : password!,
    );
    const tokenDoConvite = convidar ? generateOpaqueToken() : null;

    const user = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.accessUser.updateMany({
        where: { id: targetUserId, status: "disabled" },
        data: { status: "active", passwordHash },
      });
      if (count === 0) {
        throw new RecusaDeNegocioException("conta_nao_esta_desativada");
      }
      await tx.accessPasswordResetToken.updateMany({
        where: { userId: targetUserId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await this.auditService.record(
        this.eventoDaConta(auditCtx, "conta_reativada", targetUserId),
        tx,
      );
      if (tokenDoConvite) {
        await tx.accessPasswordResetToken.create({
          data: {
            userId: targetUserId,
            tokenHash: hashOpaqueToken(tokenDoConvite),
            expiresAt: new Date(Date.now() + VALIDADE_DO_CONVITE_DE_CONTA_MS),
          },
        });
        await this.auditService.record(
          this.eventoDaConta(auditCtx, "conta_convite_enviado", targetUserId),
          tx,
        );
      }
      return tx.accessUser.findUniqueOrThrow({ where: { id: targetUserId } });
    });

    // Reativada sem senha: o convite para criar outra (nunca as boas-vindas).
    if (tokenDoConvite) await this.enviarBoasVindas(user, tokenDoConvite);
    return tokenDoConvite
      ? { ...toSafeUser(user), convite: true }
      : toSafeUser(user);
  }

  /**
   * T245 (R-03, R-05) — reenvia o convite de uma conta pendente (ativa e que
   * nunca entrou). Autorização já aplicada (`user_role`/`create` com o papel
   * atual do alvo, como na reativação). Link novo de 7 dias, de uso único; os
   * links abertos da conta deixam de valer. A senha atual não muda.
   */
  async reenviarConvite(
    targetUserId: string,
    auditCtx: AuditActorContext,
  ): Promise<SafeAccessUser & { convite: true }> {
    const tokenDoConvite = generateOpaqueToken();
    const user = await this.prisma.$transaction(async (tx) => {
      const alvo = await tx.accessUser.findUniqueOrThrow({
        where: { id: targetUserId },
      });
      const sessao = await tx.accessSession.findFirst({
        where: { userId: targetUserId },
        select: { id: true },
      });
      if (alvo.status !== "active") {
        throw new RecusaDeNegocioException("conta_nao_esta_ativa");
      }
      if (sessao !== null) {
        throw new RecusaDeNegocioException("conta_ja_acessou");
      }
      await tx.accessPasswordResetToken.updateMany({
        where: { userId: targetUserId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.accessPasswordResetToken.create({
        data: {
          userId: targetUserId,
          tokenHash: hashOpaqueToken(tokenDoConvite),
          expiresAt: new Date(Date.now() + VALIDADE_DO_CONVITE_DE_CONTA_MS),
        },
      });
      await this.auditService.record(
        this.eventoDaConta(auditCtx, "conta_convite_reenviado", targetUserId),
        tx,
      );
      return alvo;
    });
    await this.enviarBoasVindas(user, tokenDoConvite);
    return { ...toSafeUser(user), convite: true };
  }

  /**
   * T242 (R-225) — a própria pessoa troca a senha no painel. Confere a senha
   * atual (com limite de tentativas), aplica a regra de senha do papel e
   * encerra as outras sessões da conta; esta continua.
   */
  async alterarSenhaPropria(
    actor: AccessUser,
    sessaoId: string,
    senhaAtual: string,
    novaSenha: string,
    metadata: SessionRequestMetadata,
  ): Promise<void> {
    const chave = `pwchange:${actor.id}`;
    await this.rateLimitService.assertNotRateLimited(
      chave,
      metadata.ip,
      metadata.requestId,
    );
    const conta = await this.prisma.accessUser.findUniqueOrThrow({
      where: { id: actor.id },
      select: { passwordHash: true },
    });
    if (
      !(await this.passwordHashService.verify(conta.passwordHash, senhaAtual))
    ) {
      await this.rateLimitService.recordAttempt(chave, metadata.ip, false);
      throw new RecusaDeNegocioException("conta_senha_atual_incorreta");
    }
    // T243 — regra única de senha; a nova precisa ser diferente da atual.
    exigirSenhaValida(novaSenha, { atual: senhaAtual });
    await this.rateLimitService.recordAttempt(chave, metadata.ip, true);

    const passwordHash = await this.passwordHashService.hash(novaSenha);
    await this.prisma.$transaction(async (tx) => {
      await tx.accessUser.update({
        where: { id: actor.id },
        data: { passwordHash },
      });
      await this.sessionService.revokeAllForUser(
        actor.id,
        "password_changed",
        sessaoId,
        tx,
      );
      await this.auditService.record(
        this.eventoDaConta(
          { actor, metadata },
          "conta_senha_alterada",
          actor.id,
        ),
        tx,
      );
    });
  }

  async updateRole(
    targetUserId: string,
    role: AccessRole,
    auditCtx: AuditActorContext,
  ): Promise<SafeAccessUser & { convite?: true }> {
    // Autorização já aplicada pelo AuthorizationGuard (RequirePermission
    // "user_role"/"alter") antes deste método rodar.
    //
    // Escopo IMUTÁVEL (T029): a atualização toca apenas `role`. `companyId`,
    // `unitId` e `teamId` nunca são escritos aqui — o usuário permanece na
    // empresa em que foi criado. Isso impede que um RH/DP transfira, remova ou
    // reatribua o escopo de outra empresa a partir desta rota, mesmo que algo
    // escapasse da validação de entrada (defesa em profundidade). Transferência
    // entre empresas não existe na V1.
    const user = await this.prisma.$transaction(async (tx) => {
      // T242 (R-222) — rebaixar a última conta de RH ativa é recusado.
      const antes = await this.contaComEmpresaTravada(tx, targetUserId);
      if (role !== "rh") {
        await this.garantirOutroRhAtivo(tx, antes);
      }
      const updated = await tx.accessUser.update({
        where: { id: targetUserId },
        data: {
          role,
        },
      });

      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: auditCtx.actor.id,
          actorRole: auditCtx.actor.role,
          companyId: auditCtx.actor.companyId,
          action: "user_role_changed",
          resource: "access_user",
          resourceId: targetUserId,
          ip: auditCtx.metadata.ip,
          userAgent: auditCtx.metadata.userAgent,
          result: "success",
          requestId: auditCtx.metadata.requestId,
        },
        tx,
      );

      // T242 (R-224) — papel novo, sessões novas: o que a conta via com o
      // papel antigo não continua aberto em nenhuma aba.
      if (antes.role !== role) {
        await this.sessionService.revokeAllForUser(
          targetUserId,
          "role_changed",
          undefined,
          tx,
        );
        await this.auditService.record(
          {
            actorType: "user",
            actorUserId: auditCtx.actor.id,
            actorRole: auditCtx.actor.role,
            companyId: auditCtx.actor.companyId,
            action: "session_revoked",
            resource: "access_session",
            resourceId: targetUserId,
            ip: auditCtx.metadata.ip,
            userAgent: auditCtx.metadata.userAgent,
            result: "success",
            requestId: auditCtx.metadata.requestId,
          },
          tx,
        );
      }

      return updated;
    });

    return toSafeUser(user);
  }

  /**
   * T208 — a própria pessoa salva o próprio perfil (Configurações › Meu
   * perfil). Autorização já aplicada (`own_account`/`manage`).
   *
   * - **Alvo é sempre a conta da sessão** (`auditCtx.actor.id`); não existe
   *   id vindo da requisição.
   * - **Só o nome de exibição** é escrito, mais a data da última alteração do
   *   perfil. Papel, e-mail, empresa, unidade, equipe e situação nunca são
   *   tocados aqui.
   * - **Concorrência otimista:** a escrita só acontece se o perfil ainda está
   *   na versão que a tela leu. Se outra sessão salvou antes, nada é gravado
   *   e a resposta é 409 — a edição concorrente não é sobrescrita. A condição
   *   vai no próprio `UPDATE`, então duas gravações simultâneas não passam
   *   as duas.
   * - **Auditoria** na mesma transação (ADR 0004 §2), sem o conteúdo do nome.
   */
  /**
   * T210 — grava o tema da própria conta. Sem auditoria (preferência visual)
   * e sem concorrência otimista: a última escolha vale.
   */
  async gravarTemaProprio(
    userId: string,
    tema: TemaDeAparencia,
  ): Promise<TemaDeAparencia> {
    const gravado = await this.prisma.accessUser.update({
      where: { id: userId },
      data: { temaAparencia: tema },
      select: { temaAparencia: true },
    });
    return gravado.temaAparencia as TemaDeAparencia;
  }

  /** T235 — grava a preferência do resumo diário da própria conta. */
  async gravarResumoDiario(userId: string, receber: boolean): Promise<boolean> {
    const gravado = await this.prisma.accessUser.update({
      where: { id: userId },
      data: { receberResumoDiario: receber },
      select: { receberResumoDiario: true },
    });
    return gravado.receberResumoDiario;
  }

  async atualizarPerfilProprio(
    input: PerfilProprioInput,
    auditCtx: AuditActorContext,
  ): Promise<PerfilProprio> {
    const agora = new Date();
    return this.prisma.$transaction(async (tx) => {
      const gravados = await tx.accessUser.updateMany({
        where: {
          id: auditCtx.actor.id,
          perfilAtualizadoEm: input.perfilAtualizadoEmLido,
        },
        data: {
          nomeExibicao: input.nomeExibicao,
          perfilAtualizadoEm: agora,
        },
      });
      if (gravados.count !== 1) {
        throw new ConflictException();
      }

      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: auditCtx.actor.id,
          actorRole: auditCtx.actor.role,
          companyId: auditCtx.actor.companyId,
          action: "conta_perfil_atualizado",
          resource: "access_user",
          resourceId: auditCtx.actor.id,
          ip: auditCtx.metadata.ip,
          userAgent: auditCtx.metadata.userAgent,
          result: "success",
          requestId: auditCtx.metadata.requestId,
        },
        tx,
      );

      return { nomeExibicao: input.nomeExibicao, perfilAtualizadoEm: agora };
    });
  }

  /**
   * T208 — a própria pessoa grava (envia ou substitui) a própria foto (ADR
   * 0018). `foto` já é a imagem REGRAVADA pelo servidor; o arquivo enviado
   * nunca chega aqui. A gravação entra na versão do perfil: versão
   * desatualizada responde 409 e nada é sobrescrito. Auditoria na mesma
   * transação, sem nenhum dado da imagem.
   */
  async gravarFotoPropria(
    foto: Buffer,
    perfilAtualizadoEmLido: Date | null,
    auditCtx: AuditActorContext,
  ): Promise<{ perfilAtualizadoEm: Date }> {
    const agora = new Date();
    return this.prisma.$transaction(async (tx) => {
      const versao = await tx.accessUser.updateMany({
        where: {
          id: auditCtx.actor.id,
          perfilAtualizadoEm: perfilAtualizadoEmLido,
        },
        data: { perfilAtualizadoEm: agora },
      });
      if (versao.count !== 1) throw new ConflictException();

      // T239 (R-197) — a linha primeiro (trava a foto da conta), depois o R2:
      // se o R2 falhar, a transação desfaz tudo e a foto anterior fica.
      const chave = chaveDaFotoDaConta(auditCtx.actor.id);
      await tx.accessUserFoto.upsert({
        where: { userId: auditCtx.actor.id },
        create: {
          userId: auditCtx.actor.id,
          chave,
          conteudo: null,
          gravadaEm: agora,
        },
        update: { chave, conteudo: null, gravadaEm: agora },
      });
      try {
        await this.armazenamento.gravar(chave, foto, "image/jpeg");
      } catch {
        throw ARMAZENAMENTO_FORA();
      }

      await this.auditService.record(
        this.eventoDaConta(auditCtx, "conta_foto_enviada", auditCtx.actor.id),
        tx,
      );
      return { perfilAtualizadoEm: agora };
    });
  }

  /**
   * T208 — a própria pessoa remove a própria foto: os bytes são apagados na
   * hora (sem lixeira). Versão desatualizada responde 409; sem foto, 404 — e
   * a versão não muda (a transação é desfeita).
   */
  async removerFotoPropria(
    perfilAtualizadoEmLido: Date | null,
    auditCtx: AuditActorContext,
  ): Promise<{ perfilAtualizadoEm: Date }> {
    const agora = new Date();
    return this.prisma.$transaction(async (tx) => {
      const versao = await tx.accessUser.updateMany({
        where: {
          id: auditCtx.actor.id,
          perfilAtualizadoEm: perfilAtualizadoEmLido,
        },
        data: { perfilAtualizadoEm: agora },
      });
      if (versao.count !== 1) throw new ConflictException();

      const removidas = await tx.accessUserFoto.deleteMany({
        where: { userId: auditCtx.actor.id },
      });
      if (removidas.count === 0) throw new NotFoundException();
      // T239 (R-197) — apaga o objeto antes de confirmar: se o R2 falhar, a
      // remoção é desfeita e nada fica pela metade.
      try {
        await this.armazenamento.apagar(chaveDaFotoDaConta(auditCtx.actor.id));
      } catch {
        throw ARMAZENAMENTO_FORA();
      }

      await this.auditService.record(
        this.eventoDaConta(auditCtx, "conta_foto_removida", auditCtx.actor.id),
        tx,
      );
      return { perfilAtualizadoEm: agora };
    });
  }

  /**
   * T208 — os bytes da própria foto, ou `null` se não houver. T239: lidos do
   * R2; foto antiga ainda em bytes no banco é levada ao R2 nesta leitura (se
   * o R2 falhar, a foto é servida do banco e a migração fica para depois).
   */
  async lerFotoPropria(userId: string): Promise<Buffer | null> {
    const foto = await this.prisma.accessUserFoto.findUnique({
      where: { userId },
      select: { chave: true, conteudo: true },
    });
    if (foto === null) return null;
    if (foto.chave !== null) {
      try {
        return await this.armazenamento.ler(foto.chave);
      } catch {
        throw ARMAZENAMENTO_FORA();
      }
    }
    if (foto.conteudo === null) return null;
    const bytes = Buffer.from(foto.conteudo);
    if (!armazenamentoDuravel()) return bytes;
    try {
      await this.levarFotoAntigaAoArmazenamento(userId);
    } catch {
      this.logger.warn("Foto de perfil antiga mantida no banco por ora.");
    }
    return bytes;
  }

  /**
   * T239 (R-198) — leva ao R2 as fotos de perfil ainda em bytes no banco, em
   * lotes. Para no primeiro erro do R2 (tenta de novo na próxima subida ou
   * leitura). Devolve quantas foram levadas.
   */
  async migrarFotosAntigasDasContas(): Promise<number> {
    if (!armazenamentoDuravel()) return 0;
    let levadas = 0;
    for (;;) {
      const lote = await this.prisma.accessUserFoto.findMany({
        where: { chave: null, conteudo: { not: null } },
        select: { userId: true },
        orderBy: { userId: "asc" },
        take: LOTE_DA_MIGRACAO_DE_FOTOS,
      });
      if (lote.length === 0) return levadas;
      const antes = levadas;
      for (const { userId } of lote) {
        try {
          if (await this.levarFotoAntigaAoArmazenamento(userId)) levadas += 1;
        } catch {
          this.logger.warn("Migração das fotos de perfil para o R2 adiada.");
          return levadas;
        }
      }
      // Lote sem nenhum avanço: nada mais a levar agora.
      if (levadas === antes) return levadas;
    }
  }

  /**
   * Uma foto antiga para o R2, com a linha travada: um envio ou remoção ao
   * mesmo tempo espera, e nunca é sobrescrito pela foto antiga. Lança se o R2
   * falhar (a linha fica como estava).
   */
  private async levarFotoAntigaAoArmazenamento(
    userId: string,
  ): Promise<boolean> {
    const chave = chaveDaFotoDaConta(userId);
    return this.prisma.$transaction(async (tx) => {
      const linhas = await tx.$queryRaw<{ conteudo: Uint8Array }[]>`
        SELECT "conteudo" FROM "access_user_foto"
        WHERE "user_id" = ${userId}
          AND "chave" IS NULL
          AND "conteudo" IS NOT NULL
        FOR UPDATE`;
      const bytes = linhas[0]?.conteudo;
      if (!bytes) return false;
      await this.armazenamento.gravar(chave, Buffer.from(bytes), "image/jpeg");
      await tx.accessUserFoto.update({
        where: { userId },
        data: { chave, conteudo: null },
      });
      return true;
    });
  }

  /** T208 — a versão da foto (instante da gravação), sem ler os bytes. */
  async versaoDaFotoPropria(userId: string): Promise<Date | null> {
    const foto = await this.prisma.accessUserFoto.findUnique({
      where: { userId },
      select: { gravadaEm: true },
    });
    return foto?.gravadaEm ?? null;
  }

  /** Evento de auditoria de ação sobre uma conta, sem conteúdo. */
  private eventoDaConta(
    auditCtx: AuditActorContext,
    action:
      | "conta_foto_enviada"
      | "conta_foto_removida"
      | "conta_reativada"
      | "conta_convite_enviado"
      | "conta_convite_reenviado"
      | "conta_senha_alterada",
    resourceId: string,
  ) {
    return {
      actorType: "user" as const,
      actorUserId: auditCtx.actor.id,
      actorRole: auditCtx.actor.role,
      companyId: auditCtx.actor.companyId,
      action,
      resource: "access_user" as const,
      resourceId,
      ip: auditCtx.metadata.ip,
      userAgent: auditCtx.metadata.userAgent,
      result: "success" as const,
      requestId: auditCtx.metadata.requestId,
    };
  }

  async disable(
    targetUserId: string,
    auditCtx: AuditActorContext,
  ): Promise<void> {
    // Mudança de status, revogação de TODAS as sessões ativas e os dois
    // eventos correspondentes (user_disabled, session_revoked) na mesma
    // transação (ADR 0004 §2) — ou tudo persiste, ou nada.
    let tinhaFoto = false;
    await this.prisma.$transaction(async (tx) => {
      // T242 (R-222) — a última conta de RH ativa da empresa não sai.
      await this.garantirOutroRhAtivo(
        tx,
        await this.contaComEmpresaTravada(tx, targetUserId),
      );
      await tx.accessUser.update({
        where: { id: targetUserId },
        data: { status: "disabled" },
      });
      // T245 (R-04) — os links de senha abertos deixam de valer (cancelar
      // convite é desativar a conta pendente).
      await tx.accessPasswordResetToken.updateMany({
        where: { userId: targetUserId, usedAt: null },
        data: { usedAt: new Date() },
      });

      // T208 (ADR 0018, FP-4) — desativar a conta apaga a foto na mesma
      // transação; o evento de remoção sai só se havia foto.
      const fotosRemovidas = await tx.accessUserFoto.deleteMany({
        where: { userId: targetUserId },
      });
      tinhaFoto = fotosRemovidas.count > 0;
      if (fotosRemovidas.count > 0) {
        await this.auditService.record(
          this.eventoDaConta(auditCtx, "conta_foto_removida", targetUserId),
          tx,
        );
      }

      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: auditCtx.actor.id,
          actorRole: auditCtx.actor.role,
          companyId: auditCtx.actor.companyId,
          action: "user_disabled",
          resource: "access_user",
          resourceId: targetUserId,
          ip: auditCtx.metadata.ip,
          userAgent: auditCtx.metadata.userAgent,
          result: "success",
          requestId: auditCtx.metadata.requestId,
        },
        tx,
      );

      await this.sessionService.revokeAllForUser(
        targetUserId,
        "account_disabled",
        undefined,
        tx,
      );
      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: auditCtx.actor.id,
          actorRole: auditCtx.actor.role,
          companyId: auditCtx.actor.companyId,
          action: "session_revoked",
          resource: "access_session",
          resourceId: targetUserId,
          ip: auditCtx.metadata.ip,
          userAgent: auditCtx.metadata.userAgent,
          result: "success",
          requestId: auditCtx.metadata.requestId,
        },
        tx,
      );
    });
    // T239 (R-197) — o objeto sai do R2 depois da desativação confirmada. Se
    // o R2 falhar, a desativação vale; o objeto fica na chave fixa da conta e
    // sai na próxima remoção ou é sobrescrito no próximo envio.
    if (tinhaFoto) {
      try {
        await this.armazenamento.apagar(chaveDaFotoDaConta(targetUserId));
      } catch {
        this.logger.warn("Foto de perfil da conta desativada ficou no R2.");
      }
    }
  }

  /**
   * Listagem paginada de contas de acesso (T120 — `GET /v1/users`).
   *
   * Autorização já aplicada pelo `AuthorizationGuard` (`RequirePermission`
   * "other_account"/"read") antes deste método rodar — a checagem de escopo
   * aqui (`resolverEscopoListagemUsuarios`) é defesa em profundidade, mesmo
   * critério de `resolverEscopoLeituraPonto`.
   *
   * Paginação **keyset** determinística por `(createdAt DESC, id DESC)` —
   * nunca offset: evita duplicar ou pular linha quando contas são criadas
   * entre duas páginas. `query.companyId` só é lido pelo resolver de escopo
   * quando o ator é `master_tecnico`; para `rh`/`dp` a empresa vem sempre da
   * sessão (`actor.companyId`), nunca da requisição.
   */
  async listar(
    query: ListarUsuariosQueryDto,
    auditCtx: AuditActorContext,
  ): Promise<ListarUsuariosResultado> {
    const escopo = resolverEscopoListagemUsuarios(
      auditCtx.actor,
      query.companyId,
    );
    const limite = query.limit ?? LISTAR_USUARIOS_LIMITE_PADRAO;
    const cursor =
      query.cursor !== undefined
        ? decodificarCursorListagemUsuarios(query.cursor)
        : undefined;

    const where: Prisma.AccessUserWhereInput = {
      ...filtroEmpresaListagemUsuarios(escopo),
      ...(query.status !== undefined && { status: query.status }),
      ...(query.role !== undefined && { role: query.role }),
      // T221 — contas `master_tecnico` são internas: só outro master as vê.
      ...(auditCtx.actor.role !== "master_tecnico" && {
        AND: [{ role: { not: "master_tecnico" } }],
      }),
      ...(cursor !== undefined && {
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ],
      }),
    };

    // `take: limite + 1` — a linha extra (se vier) só serve para saber se há
    // próxima página; nunca é devolvida ao cliente.
    // T245 (R-01, R-02) — a sessão mais recente dá o último acesso; conta
    // ativa sem nenhuma sessão é "convite pendente".
    const linhas = await this.prisma.accessUser.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limite + 1,
      include: {
        sessions: {
          orderBy: { lastSeenAt: "desc" },
          take: 1,
          select: { lastSeenAt: true },
        },
      },
    });

    const temProximaPagina = linhas.length > limite;
    const pagina = temProximaPagina ? linhas.slice(0, limite) : linhas;
    const ultimaLinha = pagina[pagina.length - 1];
    const nextCursor =
      temProximaPagina && ultimaLinha !== undefined
        ? codificarCursorListagemUsuarios({
            createdAt: ultimaLinha.createdAt,
            id: ultimaLinha.id,
          })
        : null;

    // Regime fail-safe (mesmo critério de `ponto_consultado`): a leitura já
    // autorizada nunca é bloqueada por falha ao gravar o evento. Nenhum
    // e-mail, senha, hash ou token entra na trilha — só ator, papel, empresa
    // de escopo (quando aplicável) e metadado da requisição.
    await this.auditService.record({
      actorType: "user",
      actorUserId: auditCtx.actor.id,
      actorRole: auditCtx.actor.role,
      companyId: empresaParaAuditoriaListagem(escopo),
      action: "users_listed",
      resource: "access_user",
      resourceId: null,
      ip: auditCtx.metadata.ip,
      userAgent: auditCtx.metadata.userAgent,
      result: "success",
      requestId: auditCtx.metadata.requestId,
    });

    return {
      items: pagina.map(({ sessions, ...u }) => ({
        ...toSafeUser(u),
        ultimoAcessoEm: sessions[0]?.lastSeenAt.toISOString() ?? null,
        convitePendente: u.status === "active" && sessions.length === 0,
      })),
      nextCursor,
    };
  }
}
