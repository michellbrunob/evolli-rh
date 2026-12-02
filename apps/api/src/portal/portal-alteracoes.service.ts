import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AccessUser, Prisma, type AuditAction } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { SessionRequestMetadata } from "../auth/session/session.service";
import { ContatoColaboradorService } from "../pessoas/contatos/contato-colaborador.service";
import { DadosPessoaisColaboradorService } from "../pessoas/dados-pessoais/dados-pessoais.service";
import type {
  EnderecoDto,
  PerfilPessoalDto,
} from "../pessoas/dados-pessoais/dados-pessoais.dto";
import type { RegistrarContatosColaboradorDto } from "../pessoas/contatos/contato-colaborador.dto";
import { PortalAvisosService } from "./portal-avisos.service";
import type { AlvoDoPortal } from "./portal.guard";
import { RecusaDoPortalException } from "./recusa-do-portal";
import {
  CAMPOS_EDITAVEIS,
  conferirMudancas,
  LISTA_DE_CAMPOS,
  type CampoEditavel,
  type Mudancas,
  type ValoresEditaveis,
} from "./regras-portal";

type Db = Prisma.TransactionClient;

interface Contexto {
  actor: AccessUser;
  metadata: SessionRequestMetadata;
}

export interface AlteracaoApi {
  id: string;
  colaborador: { id: string; nome: string };
  situacao: "pendente" | "aprovada" | "recusada" | "cancelada";
  mudancas: {
    campo: CampoEditavel;
    rotulo: string;
    de: string | null;
    para: string | null;
  }[];
  pedidoEm: string;
  decididoEm: string | null;
  motivoRecusa: string | null;
}

function diaCivil(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function paraApi(l: {
  id: string;
  colaboradorId: string;
  colaborador: { nome: string };
  situacao: string;
  mudancas: Prisma.JsonValue;
  criadoEm: Date;
  decididoEm: Date | null;
  motivoRecusa: string | null;
}): AlteracaoApi {
  const m = (l.mudancas ?? {}) as Mudancas;
  return {
    id: l.id,
    colaborador: { id: l.colaboradorId, nome: l.colaborador.nome },
    situacao: l.situacao as AlteracaoApi["situacao"],
    mudancas: LISTA_DE_CAMPOS.filter((c) => m[c] !== undefined).map((c) => ({
      campo: c,
      rotulo: CAMPOS_EDITAVEIS[c].rotulo,
      de: m[c]!.de,
      para: m[c]!.para,
    })),
    pedidoEm: l.criadoEm.toISOString(),
    decididoEm: l.decididoEm?.toISOString() ?? null,
    motivoRecusa: l.motivoRecusa,
  };
}

const SELECAO = {
  id: true,
  colaboradorId: true,
  colaborador: { select: { nome: true } },
  situacao: true,
  mudancas: true,
  criadoEm: true,
  decididoEm: true,
  motivoRecusa: true,
} as const;

/**
 * T224 — "Editar meus dados" (D5, D8): a pessoa pede, o RH aprova ou recusa.
 * Só os campos da lista fechada (`CAMPOS_EDITAVEIS`); uma pendente por vez.
 * Aprovar grava pelos serviços de sempre do cadastro (contatos, dados
 * pessoais e endereço), com o RH como autor e as trilhas deles; a decisão
 * fica na trilha do Portal (só ids).
 */
@Injectable()
export class PortalAlteracoesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly contatos: ContatoColaboradorService,
    private readonly dadosPessoais: DadosPessoaisColaboradorService,
    private readonly avisos: PortalAvisosService,
  ) {}

  private async auditar(
    db: Db,
    ctx: Contexto,
    action: AuditAction,
    resourceId: string,
    empresaId: string,
    result: "success" | "denied" = "success",
  ): Promise<void> {
    await this.auditService.record(
      {
        actorType: "user",
        actorUserId: ctx.actor.id,
        actorRole: ctx.actor.role,
        companyId: empresaId,
        action,
        resource: "portal_alteracao_dados",
        resourceId,
        ip: ctx.metadata.ip,
        userAgent: ctx.metadata.userAgent,
        result,
        requestId: ctx.metadata.requestId,
      },
      db,
    );
  }

  /** Os valores atuais dos campos editáveis (cadastro da empresa). */
  async valoresAtuais(
    db: Db,
    alvo: { colaboradorId: string; empresaId: string },
  ): Promise<ValoresEditaveis> {
    const chave = {
      colaboradorId_empresaId: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
      },
    };
    const [contato, perfil, endereco] = await Promise.all([
      db.contatoColaborador.findUnique({
        where: chave,
        select: { emailPessoal: true, celular: true },
      }),
      db.perfilPessoalColaborador.findUnique({
        where: chave,
        select: {
          genero: true,
          estadoCivil: true,
          contatoEmergenciaNome: true,
          contatoEmergenciaTelefone: true,
        },
      }),
      db.enderecoColaborador.findUnique({
        where: chave,
        select: {
          cep: true,
          logradouro: true,
          numero: true,
          complemento: true,
          bairro: true,
          cidade: true,
          estado: true,
        },
      }),
    ]);
    return {
      emailPessoal: contato?.emailPessoal ?? null,
      celular: contato?.celular ?? null,
      genero: perfil?.genero ?? null,
      estadoCivil: perfil?.estadoCivil ?? null,
      contatoEmergenciaNome: perfil?.contatoEmergenciaNome ?? null,
      contatoEmergenciaTelefone: perfil?.contatoEmergenciaTelefone ?? null,
      cep: endereco?.cep ?? null,
      logradouro: endereco?.logradouro ?? null,
      numero: endereco?.numero ?? null,
      complemento: endereco?.complemento ?? null,
      bairro: endereco?.bairro ?? null,
      cidade: endereco?.cidade ?? null,
      estado: endereco?.estado ?? null,
    };
  }

  // ------------------------------------------------------------ Portal

  async daPessoa(alvo: AlvoDoPortal): Promise<{
    pendente: AlteracaoApi | null;
    ultimaDecidida: AlteracaoApi | null;
  }> {
    const linhas = await this.prisma.portalAlteracaoDados.findMany({
      where: { colaboradorId: alvo.colaboradorId, empresaId: alvo.empresaId },
      orderBy: { criadoEm: "desc" },
      take: 5,
      select: SELECAO,
    });
    const pendente = linhas.find((l) => l.situacao === "pendente") ?? null;
    const decidida =
      linhas.find(
        (l) => l.situacao === "aprovada" || l.situacao === "recusada",
      ) ?? null;
    return {
      pendente: pendente ? paraApi(pendente) : null,
      ultimaDecidida: decidida ? paraApi(decidida) : null,
    };
  }

  /** Todas as da pessoa (para "Minhas solicitações"). */
  async todasDaPessoa(alvo: AlvoDoPortal): Promise<AlteracaoApi[]> {
    const linhas = await this.prisma.portalAlteracaoDados.findMany({
      where: { colaboradorId: alvo.colaboradorId, empresaId: alvo.empresaId },
      orderBy: { criadoEm: "desc" },
      take: 50,
      select: SELECAO,
    });
    return linhas.map(paraApi);
  }

  async pedir(
    alvo: AlvoDoPortal,
    pedido: Readonly<Record<string, unknown>>,
    ctx: Contexto,
  ): Promise<AlteracaoApi> {
    const atuais = await this.valoresAtuais(this.prisma, alvo);
    const { mudancas, recusas } = conferirMudancas(pedido, atuais);
    // E-mail pessoal é único na empresa: o de outra pessoa não serve.
    const email = mudancas.emailPessoal?.para;
    if (email) {
      const outro = await this.prisma.contatoColaborador.findFirst({
        where: {
          empresaId: alvo.empresaId,
          emailPessoal: email,
          colaboradorId: { not: alvo.colaboradorId },
        },
        select: { id: true },
      });
      if (outro) recusas.push({ campo: "emailPessoal", motivo: "invalido" });
    }
    if (recusas.length > 0) {
      throw new RecusaDoPortalException("dados_recusados", { campos: recusas });
    }
    let criadaApi: AlteracaoApi;
    try {
      criadaApi = await this.prisma.$transaction(async (tx) => {
        const criada = await tx.portalAlteracaoDados.create({
          data: {
            empresaId: alvo.empresaId,
            colaboradorId: alvo.colaboradorId,
            mudancas: mudancas as Prisma.InputJsonValue,
            pedidoPorId: ctx.actor.id,
          },
          select: SELECAO,
        });
        await this.auditar(
          tx,
          ctx,
          "portal_dados_alteracao_pedida",
          criada.id,
          alvo.empresaId,
        );
        return paraApi(criada);
      });
    } catch (erro) {
      // O índice parcial: já existe uma pendente.
      if (
        erro instanceof Prisma.PrismaClientKnownRequestError &&
        erro.code === "P2002"
      ) {
        throw new RecusaDoPortalException("alteracao_pendente");
      }
      throw erro;
    }
    // Depois do commit: o aviso ao RH (falha não derruba o pedido).
    await this.avisos.avisarRh(alvo.empresaId, "alteracao_dados", criadaApi.id);
    return criadaApi;
  }

  async cancelar(
    alvo: AlvoDoPortal,
    alteracaoId: string,
    ctx: Contexto,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existe = await tx.portalAlteracaoDados.findFirst({
        where: {
          id: alteracaoId,
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
        },
        select: { id: true },
      });
      if (!existe) {
        await this.auditar(
          this.prisma,
          ctx,
          "authorization_denied",
          alteracaoId,
          alvo.empresaId,
          "denied",
        );
        throw new NotFoundException();
      }
      const r = await tx.portalAlteracaoDados.updateMany({
        where: { id: alteracaoId, situacao: "pendente" },
        data: { situacao: "cancelada" },
      });
      if (r.count === 0)
        throw new RecusaDoPortalException("alteracao_decidida");
      await this.auditar(
        tx,
        ctx,
        "portal_dados_alteracao_cancelada",
        alteracaoId,
        alvo.empresaId,
      );
    });
  }

  // ------------------------------------------------------------ RH

  private empresaDoRh(ctx: Contexto): string {
    if (ctx.actor.companyId === null) throw new ForbiddenException();
    return ctx.actor.companyId;
  }

  async listar(
    situacao: "pendente" | "decididas" | undefined,
    ctx: Contexto,
  ): Promise<{ itens: AlteracaoApi[]; pendentes: number }> {
    const empresaId = this.empresaDoRh(ctx);
    const [linhas, pendentes] = await Promise.all([
      this.prisma.portalAlteracaoDados.findMany({
        where: {
          empresaId,
          ...(situacao === "decididas"
            ? { situacao: { in: ["aprovada", "recusada"] } }
            : { situacao: "pendente" }),
        },
        orderBy: { criadoEm: situacao === "decididas" ? "desc" : "asc" },
        take: 200,
        select: SELECAO,
      }),
      this.prisma.portalAlteracaoDados.count({
        where: { empresaId, situacao: "pendente" },
      }),
    ]);
    return { itens: linhas.map(paraApi), pendentes };
  }

  /** Reserva a decisão: só uma pendente da empresa muda de situação. */
  private async reservar(
    alteracaoId: string,
    empresaId: string,
    para: "aprovada" | "recusada",
    motivo: string | null,
    ctx: Contexto,
    db: Db = this.prisma,
  ) {
    const linha = await this.prisma.portalAlteracaoDados.findFirst({
      where: { id: alteracaoId, empresaId },
      select: { id: true, colaboradorId: true, mudancas: true },
    });
    if (!linha) {
      await this.auditar(
        this.prisma,
        ctx,
        "authorization_denied",
        alteracaoId,
        empresaId,
        "denied",
      );
      throw new NotFoundException();
    }
    const r = await db.portalAlteracaoDados.updateMany({
      where: { id: alteracaoId, empresaId, situacao: "pendente" },
      data: {
        situacao: para,
        decididoPorId: ctx.actor.id,
        decididoEm: new Date(),
        motivoRecusa: motivo,
      },
    });
    if (r.count === 0) throw new RecusaDoPortalException("alteracao_decidida");
    return linha;
  }

  async aprovar(alteracaoId: string, ctx: Contexto): Promise<AlteracaoApi> {
    const empresaId = this.empresaDoRh(ctx);
    // Uma transação só: a decisão, contatos, dados pessoais, endereço e a
    // trilha. Qualquer falha no meio desfaz tudo — a alteração segue
    // pendente e nada fica gravado pela metade.
    const colaboradorId = await this.prisma.$transaction(async (tx) => {
      const linha = await this.reservar(
        alteracaoId,
        empresaId,
        "aprovada",
        null,
        ctx,
        tx,
      );
      await this.aplicar(
        { colaboradorId: linha.colaboradorId, empresaId },
        (linha.mudancas ?? {}) as Mudancas,
        ctx,
        tx,
      );
      await this.auditar(
        tx,
        ctx,
        "portal_dados_alteracao_aprovada",
        alteracaoId,
        empresaId,
      );
      return linha.colaboradorId;
    });
    await this.avisos.avisarPessoa(
      empresaId,
      colaboradorId,
      "alteracao_dados",
      true,
      alteracaoId,
    );
    return paraApi(
      await this.prisma.portalAlteracaoDados.findUniqueOrThrow({
        where: { id: alteracaoId },
        select: SELECAO,
      }),
    );
  }

  async recusar(
    alteracaoId: string,
    motivo: string,
    ctx: Contexto,
  ): Promise<AlteracaoApi> {
    const empresaId = this.empresaDoRh(ctx);
    const texto = motivo.trim().replace(/\s+/g, " ").slice(0, 500);
    const linha = await this.reservar(
      alteracaoId,
      empresaId,
      "recusada",
      texto || null,
      ctx,
    );
    await this.auditar(
      this.prisma,
      ctx,
      "portal_dados_alteracao_recusada",
      alteracaoId,
      empresaId,
    );
    await this.avisos.avisarPessoa(
      empresaId,
      linha.colaboradorId,
      "alteracao_dados",
      false,
      alteracaoId,
    );
    return paraApi(
      await this.prisma.portalAlteracaoDados.findUniqueOrThrow({
        where: { id: alteracaoId },
        select: SELECAO,
      }),
    );
  }

  /**
   * Grava pelos serviços do cadastro, com o RH como autor. Perfil e endereço
   * são substituídos inteiros (é o contrato deles): o que não mudou vai com
   * o valor atual.
   */
  private async aplicar(
    alvo: { colaboradorId: string; empresaId: string },
    mudancas: Mudancas,
    ctx: Contexto,
    tx: Db,
  ): Promise<void> {
    const grupo = (g: "contato" | "perfil" | "endereco") =>
      LISTA_DE_CAMPOS.filter(
        (c) => CAMPOS_EDITAVEIS[c].grupo === g && mudancas[c] !== undefined,
      );
    const chave = {
      colaboradorId_empresaId: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
      },
    };

    const contato = grupo("contato");
    if (contato.length > 0) {
      const dto: Record<string, string | null> = {};
      for (const c of contato) dto[c] = mudancas[c]!.para;
      await this.contatos.registrar(
        alvo.colaboradorId,
        dto as RegistrarContatosColaboradorDto,
        ctx,
        tx,
      );
    }

    const perfilCampos = grupo("perfil");
    const enderecoCampos = grupo("endereco");
    if (perfilCampos.length === 0 && enderecoCampos.length === 0) return;
    const [perfil, endereco] = await Promise.all([
      tx.perfilPessoalColaborador.findUnique({ where: chave }),
      tx.enderecoColaborador.findUnique({ where: chave }),
    ]);
    const dto: { perfilPessoal?: PerfilPessoalDto; endereco?: EnderecoDto } =
      {};
    if (perfilCampos.length > 0) {
      const atual: Record<string, string | null> = {
        dataNascimento: perfil?.dataNascimento
          ? diaCivil(perfil.dataNascimento)
          : null,
        cpf: perfil?.cpf ?? null,
        rg: perfil?.rg ?? null,
        genero: perfil?.genero ?? null,
        contatoEmergenciaNome: perfil?.contatoEmergenciaNome ?? null,
        contatoEmergenciaTelefone: perfil?.contatoEmergenciaTelefone ?? null,
        sexo: perfil?.sexo ?? null,
        saudacao: perfil?.saudacao ?? null,
        estadoCivil: perfil?.estadoCivil ?? null,
        nacionalidade: perfil?.nacionalidade ?? null,
        naturalidade: perfil?.naturalidade ?? null,
        escolaridade: perfil?.escolaridade ?? null,
        curso: perfil?.curso ?? null,
        nomePai: perfil?.nomePai ?? null,
        nomeMae: perfil?.nomeMae ?? null,
      };
      for (const c of perfilCampos) atual[c] = mudancas[c]!.para;
      dto.perfilPessoal = atual as unknown as PerfilPessoalDto;
    }
    if (enderecoCampos.length > 0) {
      const atual: Record<string, string | null> = {
        pais: endereco?.pais ?? "Brasil",
        cep: endereco?.cep ?? null,
        logradouro: endereco?.logradouro ?? null,
        numero: endereco?.numero ?? null,
        complemento: endereco?.complemento ?? null,
        bairro: endereco?.bairro ?? null,
        cidade: endereco?.cidade ?? null,
        estado: endereco?.estado ?? null,
      };
      for (const c of enderecoCampos) atual[c] = mudancas[c]!.para;
      dto.endereco = atual as unknown as EnderecoDto;
    }
    await this.dadosPessoais.registrar(alvo.colaboradorId, dto, ctx, tx);
  }
}
