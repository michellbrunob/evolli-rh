import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import type { AccessUser, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { AuditAction } from "@prisma/client";
import type { AuditResource } from "../audit/audit.types";
import { IndisponibilidadeException } from "../common/erros/recusa-por-campo";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  semAntivirusEmUso,
  type VerificadorDeArquivos,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import type { ArmazenamentoDeObjetos } from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import {
  AnexoRecusado,
  TIPO_DO_FORMATO_DO_ANEXO,
  conferirArquivoDoAnexo,
  nomeDoAnexo,
  type FormatoDoAnexo,
} from "../desenvolvimento/anexo-pdi.arquivo";
import { FilaDeEmail } from "../email/fila-de-email.service";
import { primeiroNome } from "../email/destinatarios";
import {
  AREAS_DO_SUPORTE,
  NOME_DO_TIPO,
  aguardandoDesdeAntesDe,
  assuntoDoChamado,
  conferirAbertura,
  conferirAvaliacao,
  conferirContato,
  conferirMomentoDaAvaliacao,
  conferirResposta,
  conferirTrocaDeSituacao,
  efeitosDaSituacao,
  linkDoWhatsapp,
  situacaoDepoisDaMensagem,
  temNovidade,
  type AutorDaMensagem,
  type SituacaoDoChamado,
} from "./regras-suporte";
import {
  ORIGEM_DO_SUPORTE,
  emailDeChamadoAberto,
  emailDeEncerrado,
  emailDeResolvido,
  emailDeResposta,
  emailParaAEquipe,
  type EmailDoSuporte,
} from "./emails-suporte";
import {
  RecusaDoSuporteException,
  conferir,
  type CodigoDoSuporte,
} from "./recusa-do-suporte";

export interface ArquivoDoSuporte {
  bytes: Buffer;
  tipoDeclarado: string;
  extensao: string;
  nome: string | undefined;
}

export const ID_DA_CONFIGURACAO_DO_SUPORTE = "sistema";

/** Anexo enviado e não usado em 24 h é limpo. */
export const ANEXO_ORFAO_DEPOIS_DE_MS = 24 * 60 * 60 * 1000;

const ROTULO_DA_EQUIPE = "Equipe de suporte";
const ATOR_DO_SISTEMA = "suporte:encerramento-automatico";

type ChamadoComRelacoes = Prisma.ChamadoSuporteGetPayload<{
  include: { solicitante: { select: typeof SELECAO_DO_SOLICITANTE } };
}>;

const SELECAO_DO_SOLICITANTE = {
  id: true,
  email: true,
  nomeExibicao: true,
} as const;

function ehEquipe(actor: AccessUser): boolean {
  return actor.role === "master_tecnico";
}

function nomeDaConta(c: { nomeExibicao: string | null; email: string }) {
  return c.nomeExibicao?.trim() || c.email.split("@")[0] || c.email;
}

function hashDoToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Intervalo da rotina (encerramento e limpeza): padrão 1 h; 0 desliga. */
export function intervaloDoSuporte(env: NodeJS.ProcessEnv): number {
  const bruto = env.SUPORTE_ROTINA_INTERVALO_MS;
  if (bruto !== undefined && /^\d+$/.test(bruto)) return Number(bruto);
  return env.NODE_ENV === "test" ? 0 : 60 * 60_000;
}

/**
 * T238 — módulo Suporte (docs/decisions/t238-suporte.md): chamados das contas
 * do painel, atendidos pelo master técnico (D1), conversa pelo painel com
 * aviso por e-mail (D2), anexos (D3), contato (D4). Sem IA (D5).
 */
@Injectable()
export class SuporteService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("SuporteService");
  private timer: ReturnType<typeof setInterval> | null = null;
  private rodando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditService,
    private readonly fila: FilaDeEmail,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
    @Inject(VERIFICADOR_DE_ARQUIVOS)
    private readonly verificador: VerificadorDeArquivos,
  ) {}

  onModuleInit(): void {
    const ms = intervaloDoSuporte(process.env);
    if (ms === 0) return;
    this.timer = setInterval(() => void this.rotinaSemFalhar(), ms);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async rotinaSemFalhar(): Promise<void> {
    if (this.rodando) return;
    this.rodando = true;
    try {
      await this.encerrarSemRetorno();
      await this.limparAnexosOrfaos();
    } catch {
      this.logger.warn("Rotina do Suporte falhou; tenta de novo depois.");
    } finally {
      this.rodando = false;
    }
  }

  // ------------------------------------------------------------ trilha

  private async trilha(
    tx: Prisma.TransactionClient,
    ctx: PessoasAuditContext,
    action: AuditAction,
    resource: AuditResource,
    resourceId: string,
    empresaId: string | null,
  ): Promise<void> {
    await this.auditoria.record(
      {
        actorType: "user",
        actorUserId: ctx.actor.id,
        actorRole: ctx.actor.role,
        companyId: empresaId,
        action,
        resource,
        resourceId,
        ip: ctx.metadata.ip,
        userAgent: ctx.metadata.userAgent,
        result: "success",
        requestId: ctx.metadata.requestId,
      },
      tx,
    );
  }

  // ----------------------------------------------------------- contato

  /** R-174/R-187 — WhatsApp e tutoriais para os botões (qualquer conta). */
  async contato() {
    const linha = await this.prisma.configuracaoSuporte.findUnique({
      where: { id: ID_DA_CONFIGURACAO_DO_SUPORTE },
    });
    const whatsapp = linha?.whatsapp ?? null;
    return {
      whatsapp,
      whatsappLink: whatsapp ? linkDoWhatsapp(whatsapp) : null,
      tutoriaisUrl: linha?.tutoriaisUrl ?? null,
    };
  }

  /** R-194 — o master grava o contato (vazio apaga). */
  async salvarContato(
    corpo: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ) {
    if (!ehEquipe(ctx.actor)) throw new ForbiddenException();
    const contato = conferir(() => conferirContato(corpo));
    await this.prisma.$transaction(async (tx) => {
      await tx.configuracaoSuporte.upsert({
        where: { id: ID_DA_CONFIGURACAO_DO_SUPORTE },
        create: {
          id: ID_DA_CONFIGURACAO_DO_SUPORTE,
          ...contato,
          atualizadoPorId: ctx.actor.id,
        },
        update: { ...contato, atualizadoPorId: ctx.actor.id },
      });
      await this.trilha(
        tx,
        ctx,
        "suporte_configuracao_alterada",
        "configuracao_suporte",
        ID_DA_CONFIGURACAO_DO_SUPORTE,
        null,
      );
    });
    return this.contato();
  }

  // ----------------------------------------------------------- listas

  /**
   * R-176/R-177 — os chamados de quem pede (só os próprios) ou, para o
   * master, a caixa com todos (R-191).
   */
  async listar(ctx: PessoasAuditContext) {
    const equipe = ehEquipe(ctx.actor);
    const linhas = await this.prisma.chamadoSuporte.findMany({
      where: equipe ? {} : { solicitanteId: ctx.actor.id },
      include: { solicitante: { select: SELECAO_DO_SOLICITANTE } },
      orderBy: { ultimaMensagemEm: "desc" },
      take: 500,
    });
    const empresas = equipe ? await this.nomesDasEmpresas(linhas) : new Map();
    // R-180 — o telefone do último chamado com telefone pré-preenche o novo.
    const ultimoComTelefone = equipe
      ? null
      : await this.prisma.chamadoSuporte.findFirst({
          where: { solicitanteId: ctx.actor.id, telefone: { not: null } },
          orderBy: { criadoEm: "desc" },
          select: { telefone: true },
        });
    return {
      equipe,
      // R-180 — o e-mail da conta (só leitura no formulário).
      email: ctx.actor.email,
      telefoneSugerido: ultimoComTelefone?.telefone ?? null,
      chamados: linhas.map((c) => ({
        ...this.resumo(c, equipe ? "equipe" : "usuario"),
        ...(equipe
          ? {
              solicitante: nomeDaConta(c.solicitante),
              empresa: c.empresaId ? (empresas.get(c.empresaId) ?? null) : null,
            }
          : {}),
      })),
    };
  }

  private async nomesDasEmpresas(
    linhas: readonly { empresaId: string | null }[],
  ): Promise<Map<string, string>> {
    const ids = [
      ...new Set(
        linhas.map((l) => l.empresaId).filter((x): x is string => !!x),
      ),
    ];
    if (ids.length === 0) return new Map();
    const empresas = await this.prisma.empresa.findMany({
      where: { id: { in: ids } },
      select: { id: true, nome: true },
    });
    return new Map(empresas.map((e) => [e.id, e.nome]));
  }

  private resumo(c: ChamadoComRelacoes, leitor: AutorDaMensagem) {
    return {
      numero: c.numero,
      assunto: assuntoDoChamado(c.tipo, c.area),
      tipo: c.tipo,
      area: c.area,
      relato: c.relato,
      situacao: c.situacao,
      criadoEm: c.criadoEm.toISOString(),
      ultimaMensagemEm: c.ultimaMensagemEm.toISOString(),
      ultimaMensagemAutor: c.ultimaMensagemAutor,
      resolvidoEm: c.resolvidoEm?.toISOString() ?? null,
      encerradoEm: c.encerradoEm?.toISOString() ?? null,
      avaliacaoPedida: c.avaliacaoPedidaEm !== null,
      avaliacaoNota: c.avaliacaoNota,
      respostaNova: temNovidade(leitor, c),
    };
  }

  // ---------------------------------------------------------- detalhe

  private async visivel(
    db: Prisma.TransactionClient | PrismaService,
    numero: number,
    actor: AccessUser,
  ): Promise<ChamadoComRelacoes> {
    const c = await db.chamadoSuporte.findUnique({
      where: { numero },
      include: { solicitante: { select: SELECAO_DO_SOLICITANTE } },
    });
    if (!c || (!ehEquipe(actor) && c.solicitanteId !== actor.id)) {
      throw new NotFoundException();
    }
    return c;
  }

  /** R-183/R-186 — o chamado, a conversa e os anexos; marca a leitura. */
  async detalhe(numero: number, ctx: PessoasAuditContext) {
    const equipe = ehEquipe(ctx.actor);
    const c = await this.visivel(this.prisma, numero, ctx.actor);
    const agora = new Date();
    await this.prisma.chamadoSuporte.update({
      where: { id: c.id },
      data: equipe
        ? { lidoPelaEquipeEm: agora }
        : { lidoPeloSolicitanteEm: agora },
    });
    const mensagens = await this.prisma.mensagemSuporte.findMany({
      where: { chamadoId: c.id },
      orderBy: { criadaEm: "asc" },
      include: {
        anexos: {
          where: { removidoEm: null },
          orderBy: { criadoEm: "asc" },
          select: { id: true, nome: true, formato: true, tamanhoBytes: true },
        },
      },
    });
    const empresa =
      equipe && c.empresaId
        ? ((await this.nomesDasEmpresas([c])).get(c.empresaId) ?? null)
        : null;
    const nomeDoSolicitante = nomeDaConta(c.solicitante);
    return {
      ...this.resumo(c, equipe ? "equipe" : "usuario"),
      respostaNova: false,
      tipoNome: NOME_DO_TIPO[c.tipo as keyof typeof NOME_DO_TIPO] ?? "Outro",
      areaNome:
        AREAS_DO_SUPORTE[c.area as keyof typeof AREAS_DO_SUPORTE] ?? "Outro",
      email: c.email,
      telefone: c.telefone,
      avaliacaoComentario: c.avaliacaoComentario,
      equipe,
      ...(equipe
        ? { solicitante: { nome: nomeDoSolicitante, email: c.email }, empresa }
        : {}),
      mensagens: mensagens.map((m) => ({
        id: m.id,
        autor: m.autor,
        autorNome:
          m.autor === "equipe"
            ? ROTULO_DA_EQUIPE
            : equipe
              ? nomeDoSolicitante
              : "Você",
        texto: m.texto,
        criadaEm: m.criadaEm.toISOString(),
        anexos: m.anexos,
      })),
    };
  }

  // ---------------------------------------------------------- anexos

  /** R-182 — envia o arquivo antes da mensagem (até 10 MB). */
  async enviarAnexo(arquivo: ArquivoDoSuporte, ctx: PessoasAuditContext) {
    let conferido: ReturnType<typeof conferirArquivoDoAnexo>;
    try {
      conferido = conferirArquivoDoAnexo(arquivo);
    } catch (e) {
      if (e instanceof AnexoRecusado) {
        throw new RecusaDoSuporteException(
          e.motivo.replace(/^pdi_/, "") as CodigoDoSuporte,
        );
      }
      throw e;
    }
    let resultado: Awaited<ReturnType<VerificadorDeArquivos["verificar"]>>;
    try {
      resultado = await this.verificador.verificar(arquivo.bytes);
    } catch (e) {
      // T237 — sem antivírus em uso: passa sem verificação.
      if (!semAntivirusEmUso(e)) {
        throw new IndisponibilidadeException("anexo_verificacao_indisponivel");
      }
      resultado = "aprovado";
    }
    if (resultado !== "aprovado") {
      throw new RecusaDoSuporteException("anexo_reprovado_antivirus");
    }
    const id = randomUUID();
    const chave = `v1/suporte/anexos/${id}`;
    try {
      await this.armazenamento.gravar(
        chave,
        arquivo.bytes,
        TIPO_DO_FORMATO_DO_ANEXO[conferido.formato],
      );
    } catch {
      await this.apagarSemFalhar(chave);
      throw new IndisponibilidadeException("anexo_armazenamento_indisponivel");
    }
    try {
      return await this.prisma.anexoSuporte.create({
        data: {
          id,
          nome: nomeDoAnexo(arquivo.nome, conferido.formato),
          formato: conferido.formato,
          chave,
          tamanhoBytes: conferido.tamanhoBytes,
          hashSha256: conferido.hashSha256,
          enviadoPorId: ctx.actor.id,
        },
        select: { id: true, nome: true, formato: true, tamanhoBytes: true },
      });
    } catch (e) {
      await this.apagarSemFalhar(chave);
      throw e;
    }
  }

  /** Remove um anexo enviado e ainda não usado (antes de mandar). */
  async descartarAnexo(anexoId: string, ctx: PessoasAuditContext) {
    const anexo = await this.prisma.anexoSuporte.findFirst({
      where: {
        id: anexoId,
        enviadoPorId: ctx.actor.id,
        mensagemId: null,
        removidoEm: null,
      },
      select: { id: true, chave: true },
    });
    if (!anexo) throw new NotFoundException();
    await this.prisma.anexoSuporte.update({
      where: { id: anexo.id },
      data: { removidoEm: new Date() },
    });
    await this.apagarSemFalhar(anexo.chave);
  }

  /** R-182 — só o dono do chamado e o master baixam (auditado). */
  async baixarAnexo(anexoId: string, ctx: PessoasAuditContext) {
    const anexo = await this.prisma.anexoSuporte.findFirst({
      where: { id: anexoId, removidoEm: null, chamadoId: { not: null } },
      include: {
        chamado: { select: { solicitanteId: true, empresaId: true } },
      },
    });
    if (
      !anexo?.chamado ||
      (!ehEquipe(ctx.actor) && anexo.chamado.solicitanteId !== ctx.actor.id)
    ) {
      throw new NotFoundException();
    }
    let bytes: Buffer | null;
    try {
      bytes = await this.armazenamento.ler(anexo.chave);
    } catch {
      throw new IndisponibilidadeException("anexo_armazenamento_indisponivel");
    }
    if (!bytes) throw new NotFoundException();
    await this.prisma.$transaction((tx) =>
      this.trilha(
        tx,
        ctx,
        "suporte_anexo_baixado",
        "suporte_anexo",
        anexo.id,
        anexo.chamado?.empresaId ?? null,
      ),
    );
    return {
      bytes,
      nome: anexo.nome,
      tipo: TIPO_DO_FORMATO_DO_ANEXO[anexo.formato as FormatoDoAnexo],
    };
  }

  /** Liga os anexos enviados pelo ator à mensagem (todos ou nenhum). */
  private async usarAnexos(
    tx: Prisma.TransactionClient,
    ids: readonly string[],
    actor: AccessUser,
    chamadoId: string,
    mensagemId: string,
  ): Promise<void> {
    if (ids.length === 0) return;
    const { count } = await tx.anexoSuporte.updateMany({
      where: {
        id: { in: [...ids] },
        enviadoPorId: actor.id,
        mensagemId: null,
        removidoEm: null,
      },
      data: { chamadoId, mensagemId },
    });
    if (count !== ids.length) {
      throw new RecusaDoSuporteException("campos_recusados", {
        anexos: "anexos_invalidos",
      });
    }
  }

  // ----------------------------------------------------------- abrir

  /** R-180/R-181 — abre o chamado; o relato é a primeira mensagem. */
  async abrir(corpo: Record<string, unknown>, ctx: PessoasAuditContext) {
    if (ehEquipe(ctx.actor)) {
      throw new RecusaDoSuporteException("equipe_nao_abre_chamado");
    }
    const pedido = conferir(() => conferirAbertura(corpo));
    const agora = new Date();
    const chamado = await this.prisma.$transaction(async (tx) => {
      const criado = await tx.chamadoSuporte.create({
        data: {
          solicitanteId: ctx.actor.id,
          empresaId: ctx.actor.companyId,
          tipo: pedido.tipo,
          area: pedido.area,
          relato: pedido.relato,
          email: ctx.actor.email,
          telefone: pedido.telefone,
          criadoEm: agora,
          ultimaMensagemEm: agora,
          ultimaMensagemAutor: "usuario",
          lidoPeloSolicitanteEm: agora,
        },
      });
      const mensagem = await tx.mensagemSuporte.create({
        data: {
          chamadoId: criado.id,
          autor: "usuario",
          autorId: ctx.actor.id,
          texto: pedido.relato,
          criadaEm: agora,
        },
      });
      await this.usarAnexos(
        tx,
        pedido.anexoIds,
        ctx.actor,
        criado.id,
        mensagem.id,
      );
      await this.trilha(
        tx,
        ctx,
        "suporte_chamado_aberto",
        "suporte_chamado",
        criado.id,
        criado.empresaId,
      );
      return criado;
    });
    const doEmail = {
      numero: chamado.numero,
      assunto: assuntoDoChamado(chamado.tipo, chamado.area),
    };
    await this.avisar(
      chamado.email,
      emailDeChamadoAberto(doEmail, primeiroNome(nomeDaConta(ctx.actor))),
      chamado.id,
      chamado.empresaId,
    );
    await this.avisarEquipe(doEmail, "novo", chamado.id, chamado.empresaId);
    return { numero: chamado.numero };
  }

  // -------------------------------------------------------- responder

  /** R-185 (usuário) e R-191 (master) — nova mensagem na conversa. */
  async responder(
    numero: number,
    corpo: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ) {
    const equipe = ehEquipe(ctx.actor);
    const pedido = conferir(() => conferirResposta(corpo));
    const autor: AutorDaMensagem = equipe ? "equipe" : "usuario";
    const agora = new Date();
    const { antes, depois } = await this.prisma.$transaction(async (tx) => {
      const c = await this.visivel(tx, numero, ctx.actor);
      const situacao = conferir(() =>
        situacaoDepoisDaMensagem(
          autor,
          c.situacao,
          equipe ? pedido.situacao : null,
        ),
      );
      const mensagem = await tx.mensagemSuporte.create({
        data: {
          chamadoId: c.id,
          autor,
          autorId: ctx.actor.id,
          texto: pedido.texto,
          criadaEm: agora,
        },
      });
      await this.usarAnexos(tx, pedido.anexoIds, ctx.actor, c.id, mensagem.id);
      const mudou = situacao !== c.situacao;
      const atualizado = await tx.chamadoSuporte.update({
        where: { id: c.id },
        data: {
          ultimaMensagemEm: agora,
          ultimaMensagemAutor: autor,
          ...(equipe
            ? { lidoPelaEquipeEm: agora }
            : { lidoPeloSolicitanteEm: agora }),
          ...(mudou ? this.dadosDaSituacao(situacao, agora) : {}),
        },
      });
      await this.trilha(
        tx,
        ctx,
        "suporte_mensagem_enviada",
        "suporte_chamado",
        c.id,
        c.empresaId,
      );
      if (mudou) {
        await this.trilha(
          tx,
          ctx,
          "suporte_situacao_alterada",
          "suporte_chamado",
          c.id,
          c.empresaId,
        );
      }
      return { antes: c, depois: atualizado };
    });
    await this.avisarDepoisDaMensagem(antes, depois, autor);
    return this.detalhe(numero, ctx);
  }

  /** Campos do chamado para a situação nova (datas, pedido de avaliação). */
  private dadosDaSituacao(
    para: SituacaoDoChamado,
    agora: Date,
  ): Prisma.ChamadoSuporteUpdateInput & { avaliacaoTokenHash?: string } {
    const efeitos = efeitosDaSituacao(para, agora);
    return {
      situacao: efeitos.situacao,
      aguardandoDesde: efeitos.aguardandoDesde,
      ...(efeitos.resolvidoEm ? { resolvidoEm: efeitos.resolvidoEm } : {}),
      ...(efeitos.encerradoEm ? { encerradoEm: efeitos.encerradoEm } : {}),
      ...(para !== "resolvido" && para !== "encerrado"
        ? { resolvidoEm: null, encerradoEm: null }
        : {}),
      ...(efeitos.pedirAvaliacao ? { avaliacaoPedidaEm: agora } : {}),
    };
  }

  /** R-191 — o master troca a situação sem escrever. */
  async alterarSituacao(
    numero: number,
    corpo: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ) {
    if (!ehEquipe(ctx.actor)) throw new ForbiddenException();
    const agora = new Date();
    const { antes, depois } = await this.prisma.$transaction(async (tx) => {
      const c = await this.visivel(tx, numero, ctx.actor);
      const para = conferir(() =>
        conferirTrocaDeSituacao(c.situacao, corpo.situacao),
      );
      const atualizado = await tx.chamadoSuporte.update({
        where: { id: c.id },
        data: this.dadosDaSituacao(para, agora),
      });
      await this.trilha(
        tx,
        ctx,
        "suporte_situacao_alterada",
        "suporte_chamado",
        c.id,
        c.empresaId,
      );
      return { antes: c, depois: atualizado };
    });
    await this.avisarTroca(antes, depois);
    return this.detalhe(numero, ctx);
  }

  // ---------------------------------------------------------- avaliar

  /** R-188 — o dono avalia pelo painel. */
  async avaliar(
    numero: number,
    corpo: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ) {
    if (ehEquipe(ctx.actor)) throw new ForbiddenException();
    const pedido = conferir(() => conferirAvaliacao(corpo));
    const agora = new Date();
    await this.prisma.$transaction(async (tx) => {
      const c = await this.visivel(tx, numero, ctx.actor);
      conferir(() => conferirMomentoDaAvaliacao(c, agora, false));
      await tx.chamadoSuporte.update({
        where: { id: c.id },
        data: {
          avaliacaoNota: pedido.nota,
          ...(pedido.comentario !== undefined
            ? { avaliacaoComentario: pedido.comentario }
            : {}),
          avaliadoEm: agora,
        },
      });
      await this.trilha(
        tx,
        ctx,
        "suporte_chamado_avaliado",
        "suporte_chamado",
        c.id,
        c.empresaId,
      );
    });
    return this.detalhe(numero, ctx);
  }

  /** R-189 — pela página pública, com o token do e-mail (sem sessão). */
  async avaliarPeloLink(token: string, corpo: Record<string, unknown>) {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) {
      throw new RecusaDoSuporteException("link_invalido");
    }
    const agora = new Date();
    const c = await this.prisma.chamadoSuporte.findUnique({
      where: { avaliacaoTokenHash: hashDoToken(token) },
      include: { solicitante: { select: SELECAO_DO_SOLICITANTE } },
    });
    if (!c) throw new RecusaDoSuporteException("link_invalido");
    conferir(() => conferirMomentoDaAvaliacao(c, agora, true));
    const temNota = corpo.nota !== undefined && corpo.nota !== null;
    let nota = c.avaliacaoNota;
    let comentario = c.avaliacaoComentario;
    if (temNota) {
      const pedido = conferir(() => conferirAvaliacao(corpo));
      nota = pedido.nota;
      if (pedido.comentario !== undefined) comentario = pedido.comentario;
      await this.prisma.$transaction(async (tx) => {
        await tx.chamadoSuporte.update({
          where: { id: c.id },
          data: {
            avaliacaoNota: pedido.nota,
            ...(pedido.comentario !== undefined
              ? { avaliacaoComentario: pedido.comentario }
              : {}),
            avaliadoEm: agora,
          },
        });
        await this.auditoria.record(
          {
            actorType: "system",
            actorSystemId: "suporte:avaliacao-pelo-link",
            companyId: c.empresaId,
            action: "suporte_chamado_avaliado",
            resource: "suporte_chamado",
            resourceId: c.id,
            ip: null,
            userAgent: null,
            result: "success",
            requestId: randomUUID(),
          },
          tx,
        );
      });
    }
    return {
      numero: c.numero,
      primeiroNome: primeiroNome(nomeDaConta(c.solicitante)),
      nota,
      comentario,
    };
  }

  // ------------------------------------------------- rotina automática

  /** R-192 — aguardando o usuário há 2 dias: encerra e avisa. */
  async encerrarSemRetorno(agora: Date = new Date()): Promise<number> {
    const vencidos = await this.prisma.chamadoSuporte.findMany({
      where: {
        situacao: "aguardando_usuario",
        aguardandoDesde: { lte: aguardandoDesdeAntesDe(agora) },
      },
      include: { solicitante: { select: SELECAO_DO_SOLICITANTE } },
    });
    let n = 0;
    for (const c of vencidos) {
      const encerrou = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.chamadoSuporte.updateMany({
          where: { id: c.id, situacao: "aguardando_usuario" },
          data: {
            situacao: "encerrado",
            encerradoEm: agora,
            aguardandoDesde: null,
          },
        });
        if (count === 0) return false;
        await this.auditoria.record(
          {
            actorType: "system",
            actorSystemId: ATOR_DO_SISTEMA,
            companyId: c.empresaId,
            action: "suporte_chamado_encerrado_automaticamente",
            resource: "suporte_chamado",
            resourceId: c.id,
            ip: null,
            userAgent: null,
            result: "success",
            requestId: randomUUID(),
          },
          tx,
        );
        return true;
      });
      if (!encerrou) continue;
      n += 1;
      await this.avisar(
        c.email,
        emailDeEncerrado(
          { numero: c.numero, assunto: assuntoDoChamado(c.tipo, c.area) },
          primeiroNome(nomeDaConta(c.solicitante)),
          true,
        ),
        c.id,
        c.empresaId,
      );
    }
    return n;
  }

  /** Anexos enviados e não usados há mais de 24 h. */
  async limparAnexosOrfaos(agora: Date = new Date()): Promise<number> {
    const orfaos = await this.prisma.anexoSuporte.findMany({
      where: {
        mensagemId: null,
        removidoEm: null,
        criadoEm: { lt: new Date(agora.getTime() - ANEXO_ORFAO_DEPOIS_DE_MS) },
      },
      select: { id: true, chave: true },
      take: 200,
    });
    for (const a of orfaos) {
      await this.prisma.anexoSuporte.update({
        where: { id: a.id },
        data: { removidoEm: agora },
      });
      await this.apagarSemFalhar(a.chave);
    }
    return orfaos.length;
  }

  // ----------------------------------------------------------- avisos

  private async avisar(
    destinatario: string,
    email: EmailDoSuporte,
    chamadoId: string,
    empresaId: string | null,
  ): Promise<void> {
    try {
      await this.fila.enfileirar({
        categoria: "aviso",
        destinatario,
        assunto: email.assunto,
        conteudo: email.conteudo,
        empresaId,
        origem: ORIGEM_DO_SUPORTE,
        origemId: chamadoId,
      });
    } catch {
      this.logger.warn(`Aviso do chamado ${chamadoId} não entrou na fila.`);
    }
  }

  private async avisarEquipe(
    c: { numero: number; assunto: string },
    motivo: "novo" | "resposta",
    chamadoId: string,
    empresaId: string | null,
  ): Promise<void> {
    const equipe = await this.prisma.accessUser.findMany({
      where: { role: "master_tecnico", status: "active" },
      select: { email: true },
    });
    const nomeDaEmpresa = empresaId
      ? ((await this.nomesDasEmpresas([{ empresaId }])).get(empresaId) ?? null)
      : null;
    for (const m of equipe) {
      await this.avisar(
        m.email,
        emailParaAEquipe(c, motivo, nomeDaEmpresa),
        chamadoId,
        empresaId,
      );
    }
  }

  private async avisarDepoisDaMensagem(
    antes: ChamadoComRelacoes,
    depois: { situacao: SituacaoDoChamado },
    autor: AutorDaMensagem,
  ): Promise<void> {
    const doEmail = {
      numero: antes.numero,
      assunto: assuntoDoChamado(antes.tipo, antes.area),
    };
    if (autor === "usuario") {
      await this.avisarEquipe(doEmail, "resposta", antes.id, antes.empresaId);
      return;
    }
    if (depois.situacao === "resolvido" || depois.situacao === "encerrado") {
      await this.avisarTroca(antes, depois);
      return;
    }
    await this.avisar(
      antes.email,
      emailDeResposta(
        doEmail,
        primeiroNome(nomeDaConta(antes.solicitante)),
        depois.situacao === "aguardando_usuario",
      ),
      antes.id,
      antes.empresaId,
    );
  }

  /**
   * Resolvido: e-mail com o link de avaliação (token novo, só o hash fica
   * gravado). Encerrado pela equipe: aviso de encerramento.
   */
  private async avisarTroca(
    antes: ChamadoComRelacoes,
    depois: { situacao: SituacaoDoChamado },
  ): Promise<void> {
    const doEmail = {
      numero: antes.numero,
      assunto: assuntoDoChamado(antes.tipo, antes.area),
    };
    const nome = primeiroNome(nomeDaConta(antes.solicitante));
    if (depois.situacao === "resolvido") {
      const token = randomBytes(24).toString("base64url");
      await this.prisma.chamadoSuporte.update({
        where: { id: antes.id },
        data: { avaliacaoTokenHash: hashDoToken(token) },
      });
      await this.avisar(
        antes.email,
        emailDeResolvido(doEmail, nome, token),
        antes.id,
        antes.empresaId,
      );
    } else if (depois.situacao === "encerrado") {
      await this.avisar(
        antes.email,
        emailDeEncerrado(doEmail, nome, false),
        antes.id,
        antes.empresaId,
      );
    } else if (depois.situacao === "aguardando_usuario") {
      await this.avisar(
        antes.email,
        emailDeResposta(doEmail, nome, true),
        antes.id,
        antes.empresaId,
      );
    }
  }

  private async apagarSemFalhar(chave: string): Promise<void> {
    try {
      await this.armazenamento.apagar(chave);
    } catch {
      this.logger.warn("Objeto do anexo do Suporte não foi apagado.");
    }
  }
}
