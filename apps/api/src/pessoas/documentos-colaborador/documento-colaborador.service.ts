import { randomUUID } from "node:crypto";
import { AvisoDeHoleriteService } from "./aviso-de-holerite.service";
import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  Prisma,
  type CategoriaDocumentoColaborador,
  type EstadoVerificacaoDocumento,
  type LadoDocumento,
  type TipoHolerite,
  type TipoVinculo,
} from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import {
  ConflitoDeDocumentoException,
  IndisponibilidadeException,
  RecusaDeNegocioException,
} from "../../common/erros/recusa-por-campo";
import type { AuthorizationResource } from "../../auth/authorization/permission.types";
import type { AuthorizationAction } from "../../auth/authorization/permission.types";
import { PessoasAuditoriaService } from "../pessoas-auditoria.service";
import type { PessoasAuditContext } from "../pessoas.types";
import {
  podeAcessarPessoas,
  resolverEscopoPessoas,
} from "../escopo-pessoas.util";
import { resolverEscopoContatos } from "../contatos/escopo-contatos.util";
import type { ArmazenamentoDeObjetos } from "../foto-colaborador/armazenamento-de-objetos";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "./armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  semAntivirusEmUso,
  type ResultadoDaVerificacao,
  type VerificadorDeArquivos,
} from "./verificador-de-arquivos";
import {
  DOCUMENTOS_POR_CATEGORIA,
  DOCUMENTOS_POR_COLABORADOR,
  DocumentoRecusado,
  TIPO_DO_FORMATO,
  aceitaVariosPorTipo,
  conferirArquivoDoDocumento,
  conferirCategoriaENome,
  nomeDoDownload,
  type ArquivoConferido,
  type ArquivoDoDocumento,
} from "./documento-colaborador.arquivo";
import {
  AUTOR_DA_VERSAO,
  projetarDocumento,
  type DocumentoColaboradorDto,
} from "./documento-colaborador.projecao";

export type { DocumentoColaboradorDto } from "./documento-colaborador.projecao";
import { escolherVinculoPrincipal } from "../colaborador/vinculo-principal";
import { documentosEsperados } from "./documentos-esperados";
import {
  RevisaoRecusada,
  conferirRevisao,
  situacaoInicialDaRevisao,
} from "./revisao-documento";
import type { ListaEsperadaDto } from "./tipo-documento-personalizado.service";
import {
  RespostaRecusada,
  conferirArquivoParaOTipo,
  conferirLado,
  conferirValorTexto,
  type OpcoesDoTipo,
} from "./resposta-do-tipo";

/** Chave do objeto: só ids internos (ADR 0021). */
export function chaveDoDocumento(
  empresaId: string,
  colaboradorId: string,
  documentoId: string,
  versaoId: string,
): string {
  return `v1/empresas/${empresaId}/colaboradores/${colaboradorId}/documentos/${documentoId}/${versaoId}`;
}

/**
 * Envio em andamento há mais que isto sem registro concluído vira lixo: só
 * então a limpeza o apaga (não atropela um envio que ainda está gravando).
 */
export const LIMPEZA_ENVIO_PARADO_MS = 15 * 60 * 1000;
const LIMPEZAS_POR_VEZ = 20;

export interface ResultadoDoEnvio {
  readonly documento: DocumentoColaboradorDto;
  readonly reenvio: boolean;
}

export interface ArquivoBaixado {
  readonly bytes: Buffer;
  readonly tipo: string;
  readonly nome: string;
}

interface Alvo {
  readonly colaboradorId: string;
  readonly empresaId: string;
}

type VersaoComDocumento = Prisma.VersaoDocumentoColaboradorGetPayload<{
  include: {
    documento: { include: { tipoPersonalizado: true } };
    enviadaPor: typeof AUTOR_DA_VERSAO;
  };
}>;

/** T217 — o documento sempre com o tipo próprio (para o nome). */
const COM_TIPO = { tipoPersonalizado: true } as const;
const DOCUMENTO_COM_TIPO = {
  documento: { include: COM_TIPO },
  enviadaPor: AUTOR_DA_VERSAO,
} as const;

/** T258 — a publicação não vale mais: a transação inteira volta atrás. */
class PublicacaoDesfeita extends Error {}

/** T258 — o que a Folha confere e grava junto da versão do documento. */
export interface PassosDaPublicacao {
  /** Antes de tudo, com a trava da Folha: `false` desfaz a publicação. */
  readonly antes: (tx: Prisma.TransactionClient) => Promise<boolean>;
  readonly depois: (
    tx: Prisma.TransactionClient,
    versao: { documentoId: string; versaoId: string; numero: number },
  ) => Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O que o antivírus respondeu, antes de qualquer gravação. */
interface VerificacaoFeita {
  /**
   * T221 — `em_verificacao`: o antivírus foi DESLIGADO na Administração do
   * Sistema; o arquivo entra sem verificação e fica "não verificado" (o
   * download segue bloqueado até ser verificado).
   */
  readonly resultado: ResultadoDaVerificacao | "em_verificacao";
  readonly verificadoEm: Date | null;
  /** T237 — sem antivírus em uso: entra aprovado, sem verificação. */
  readonly semVerificacao?: true;
}

/** T224 — a competência do holerite (`AAAA-MM`) como o dia 1 do mês. */
function competenciaDoHolerite(bruta: string | undefined): Date {
  const c = (bruta ?? "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c)) {
    throw new DocumentoRecusado("documento_competencia_invalida");
  }
  return new Date(`${c}-01T00:00:00.000Z`);
}

const recusar = (erro: unknown): never => {
  if (erro instanceof DocumentoRecusado) {
    throw new RecusaDeNegocioException(erro.motivo);
  }
  if (erro instanceof RespostaRecusada) {
    throw new RecusaDeNegocioException(erro.codigo);
  }
  throw erro;
};

/** T217 (R1-06) — o tipo próprio do envio, com as opções dele. */
interface TipoDoEnvio extends OpcoesDoTipo {
  readonly id: string;
}

/** Roda uma conferência pura e traduz a recusa para o 422 com código. */
const conferir = <T>(fn: () => T): T => {
  try {
    return fn();
  } catch (erro) {
    return recusar(erro);
  }
};

/**
 * T213 — documentos do colaborador com arquivo real (ADR 0021).
 *
 * - **Escrita** (enviar, trocar, remover, verificar de novo): RH e DP, só na
 *   empresa ativa e só para colaborador com vínculo nela. Fora do escopo e
 *   inexistente respondem igual (404).
 * - **Lista e estado:** RH, DP e `master_tecnico` COM empresa ativa; o nome
 *   livre de "outros" não vai ao `master_tecnico`.
 * - **Download:** só RH e DP, só de versão APROVADA pelo antivírus, e com a
 *   trilha gravada antes (sem registro, sem download).
 * - **Trava do antivírus:** o arquivo passa pelo antivírus ANTES de qualquer
 *   gravação. Sem verificador configurado e operante (ClamAV ausente, fora
 *   do ar ou sem resposta no tempo), o envio é recusado com 503 e nada é
 *   gravado — nem no R2, nem no banco.
 * - **Ordem segura do envio:** antivírus → limpeza pendente registrada →
 *   objeto gravado no R2 → documento e versão no banco, já com o resultado
 *   (e a trilha) → limpeza baixada. O que sobrar no R2 sem registro
 *   concluído é apagado depois.
 * - **Quarentena fail-closed:** só o aprovado é baixado; o reprovado fica
 *   guardado e bloqueado. Versão antiga ainda `em_verificacao` só muda pela
 *   nova tentativa do antivírus.
 * - **Auditoria:** sem conteúdo, nome, categoria, tamanho, hash ou chave.
 */
@Injectable()
export class DocumentoColaboradorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PessoasAuditoriaService,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
    @Inject(VERIFICADOR_DE_ARQUIVOS)
    private readonly verificador: VerificadorDeArquivos,
    private readonly avisoDeHolerite: AvisoDeHoleriteService,
  ) {}

  // ------------------------------------------------------------ escopo

  private async alvoDeEscrita(
    colaboradorId: string,
    action: "create" | "alter",
    ctx: PessoasAuditContext,
  ): Promise<Alvo> {
    const { empresaId } = resolverEscopoPessoas(ctx.actor);
    return this.conferirVinculo(
      colaboradorId,
      empresaId,
      "documento_colaborador",
      action,
      ctx,
    );
  }

  private async alvoDeLeitura(
    colaboradorId: string,
    resource: AuthorizationResource,
    ctx: PessoasAuditContext,
  ): Promise<Alvo> {
    const escopo = resolverEscopoContatos(ctx.actor);
    if (escopo.global) {
      // Sem empresa ativa não há em qual empresa ler: nada é buscado.
      return this.auditoria.negarAcesso(
        ctx,
        "documento_colaborador",
        colaboradorId,
        null,
      );
    }
    return this.conferirVinculo(
      colaboradorId,
      escopo.empresaId,
      resource,
      "read",
      ctx,
    );
  }

  private async conferirVinculo(
    colaboradorId: string,
    empresaId: string,
    resource: AuthorizationResource,
    action: AuthorizationAction,
    ctx: PessoasAuditContext,
  ): Promise<Alvo> {
    const vinculo = await this.prisma.vinculoFuncional.findFirst({
      where: { colaboradorId, empresaId },
      select: { id: true },
    });
    if (
      !vinculo ||
      !podeAcessarPessoas(ctx.actor, resource, action, empresaId)
    ) {
      return this.auditoria.negarAcesso(
        ctx,
        "documento_colaborador",
        colaboradorId,
        empresaId,
      );
    }
    return { colaboradorId, empresaId };
  }

  private async documentoAtivo(alvo: Alvo, documentoId: string) {
    const documento = await this.prisma.documentoColaborador.findFirst({
      where: {
        id: documentoId,
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        removidoEm: null,
      },
      include: {
        versoes: {
          orderBy: { numero: "desc" },
          take: 1,
          include: { enviadaPor: AUTOR_DA_VERSAO },
        },
        ...COM_TIPO,
      },
    });
    if (!documento || documento.versoes.length === 0) {
      throw new NotFoundException();
    }
    return { documento, atual: documento.versoes[0]! };
  }

  // ------------------------------------------------------------ leitura

  async listar(
    colaboradorId: string,
    ctx: PessoasAuditContext,
  ): Promise<DocumentoColaboradorDto[]> {
    const alvo = await this.alvoDeLeitura(
      colaboradorId,
      "documento_colaborador",
      ctx,
    );
    const documentos = await this.prisma.documentoColaborador.findMany({
      where: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        removidoEm: null,
      },
      include: {
        versoes: {
          orderBy: { numero: "desc" },
          take: 1,
          include: { enviadaPor: AUTOR_DA_VERSAO },
        },
        ...COM_TIPO,
      },
      orderBy: { criadoEm: "asc" },
    });
    // T221 — acesso total: o master vê o mesmo que o RH.
    const mostrarNome = true;
    return documentos
      .filter((d) => d.versoes.length > 0)
      .map((d) => this.dto(d, d.versoes[0]!, mostrarNome));
  }

  /**
   * T224 — os documentos da própria pessoa no Portal. Empresa e pessoa vêm
   * do `PortalGuard`; os nomes de quem enviou não saem (o RH aparece como
   * "RH").
   */
  async listarPeloPortal(alvo: Alvo): Promise<DocumentoColaboradorDto[]> {
    const documentos = await this.prisma.documentoColaborador.findMany({
      where: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        removidoEm: null,
        // O holerite tem tela própria no Portal.
        categoria: { not: "holerite" },
      },
      include: {
        versoes: {
          orderBy: { numero: "desc" },
          take: 1,
          include: { enviadaPor: AUTOR_DA_VERSAO },
        },
        ...COM_TIPO,
      },
      orderBy: { criadoEm: "asc" },
    });
    // Os próprios documentos: nome e arquivo saem; quem enviou, só pela
    // origem (RH ou a pessoa), nunca o nome de quem do RH.
    return documentos
      .filter((d) => d.versoes.length > 0)
      .map((d) => ({ ...this.dto(d, d.versoes[0]!, true), enviadoPor: null }));
  }

  /** T224 — os holerites da própria pessoa, do mês mais recente. */
  async holeritesPeloPortal(alvo: Alvo): Promise<
    {
      id: string;
      competencia: string;
      /** T258 — mensal, 13º, férias… */
      tipo: TipoHolerite;
      formato: string | null;
      disponivel: boolean;
      enviadoEm: string;
      /** T258 — a empresa pediu que a pessoa confirme o recebimento. */
      pedeConfirmacao: boolean;
      confirmadoEm: string | null;
    }[]
  > {
    const linhas = await this.prisma.documentoColaborador.findMany({
      where: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        removidoEm: null,
        categoria: "holerite",
      },
      orderBy: [{ competencia: "desc" }, { tipoHolerite: "asc" }],
      include: {
        versoes: {
          orderBy: { numero: "desc" },
          take: 1,
          include: {
            holerite: {
              select: {
                situacao: true,
                pedirConfirmacao: true,
                acoes: {
                  where: { acao: "confirmou" },
                  orderBy: { em: "asc" },
                  take: 1,
                  select: { em: true },
                },
              },
            },
          },
        },
      },
    });
    return linhas
      .filter((d) => d.versoes.length > 0 && d.competencia)
      .map((d) => {
        const v = d.versoes[0]!;
        const daFolha =
          v.holerite?.situacao === "no_portal" ? v.holerite : null;
        return {
          id: d.id,
          competencia: d.competencia!.toISOString().slice(0, 7),
          tipo: d.tipoHolerite ?? "mensal",
          formato: v.formato,
          disponivel: v.estado === "aprovado" && v.chave !== null,
          enviadoEm: v.criadoEm.toISOString(),
          pedeConfirmacao: daFolha?.pedirConfirmacao ?? false,
          confirmadoEm: daFolha?.acoes[0]?.em.toISOString() ?? null,
        };
      });
  }

  /**
   * T258 (entrega 7) — a pessoa confirma que recebeu o holerite. Só o que a
   * Folha publicou com esse pedido; repetir devolve a mesma data.
   */
  async confirmarHoleritePeloPortal(
    alvo: Alvo,
    documentoId: string,
    ctx: PessoasAuditContext,
  ): Promise<{ confirmadoEm: string }> {
    const { documento, atual } = await this.documentoAtivo(alvo, documentoId);
    const holerite =
      documento.categoria === "holerite"
        ? await this.prisma.holerite.findFirst({
            where: {
              versaoDocumentoId: atual.id,
              empresaId: alvo.empresaId,
              colaboradorId: alvo.colaboradorId,
              situacao: "no_portal",
              pedirConfirmacao: true,
            },
            select: { id: true },
          })
        : null;
    if (!holerite) throw new NotFoundException();
    const em = await this.prisma.$transaction(async (tx) => {
      const acao = await this.marcarNoHolerite(
        tx,
        alvo.empresaId,
        holerite.id,
        "confirmou",
      );
      if (acao.nova)
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "portal_holerite_confirmado",
          "folha_holerite",
          holerite.id,
          alvo.empresaId,
        );
      return acao.em;
    });
    return { confirmadoEm: em.toISOString() };
  }

  /** Só a primeira vez conta: abriu ou confirmou, uma linha de cada. */
  private async marcarNoHolerite(
    tx: Prisma.TransactionClient,
    empresaId: string,
    holeriteId: string,
    acao: "abriu" | "confirmou",
  ): Promise<{ nova: boolean; em: Date }> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`holerite-acao:${holeriteId}`}))`;
    const ja = await tx.holeriteAcao.findFirst({
      where: { holeriteId, acao },
      orderBy: { em: "asc" },
      select: { em: true },
    });
    if (ja) return { nova: false, em: ja.em };
    const criada = await tx.holeriteAcao.create({
      data: { holeriteId, empresaId, acao },
      select: { em: true },
    });
    return { nova: true, em: criada.em };
  }

  /**
   * T258 (entrega 7) — a Folha publica o PDF conferido no documento da
   * pessoa: o primeiro do mês e tipo cria o documento; os seguintes são
   * versões novas dele. Documento e situação do holerite mudam na MESMA
   * transação; se a conferência deixou de valer, nada fica (o objeto é
   * descartado) e volta `null`. Quem chama confere o acesso.
   */
  async publicarHolerite(
    alvo: Alvo,
    pedido: {
      readonly bytes: Buffer;
      readonly competencia: Date;
      readonly tipo: TipoHolerite;
      readonly nomeArquivo: string;
    },
    ctx: PessoasAuditContext,
    passos: PassosDaPublicacao,
  ): Promise<{ numero: number } | null> {
    await this.tentarLimpezasPendentes(alvo.empresaId);
    const conferido = conferir(() =>
      conferirArquivoDoDocumento({
        bytes: pedido.bytes,
        tipoDeclarado: "application/pdf",
        extensao: "pdf",
      }),
    );
    const verificacao = await this.verificarAntesDeGravar(pedido.bytes);
    if (verificacao.resultado === "reprovado")
      throw new RecusaDeNegocioException("documento_nao_disponivel");
    const versaoId = randomUUID();
    // O documento do mês só é achado dentro da trava; o objeto nasce antes,
    // com um id próprio no caminho (a versão guarda a chave inteira).
    const novoId = randomUUID();
    const chave = chaveDoDocumento(
      alvo.empresaId,
      alvo.colaboradorId,
      novoId,
      versaoId,
    );
    await this.gravarObjeto(alvo, chave, pedido.bytes, conferido);
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          if (!(await passos.antes(tx))) throw new PublicacaoDesfeita();
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`documento:${alvo.colaboradorId}:${alvo.empresaId}`}))`;
          const existente = await tx.documentoColaborador.findFirst({
            where: {
              colaboradorId: alvo.colaboradorId,
              empresaId: alvo.empresaId,
              removidoEm: null,
              categoria: "holerite",
              competencia: pedido.competencia,
              tipoHolerite: pedido.tipo,
            },
            include: { versoes: { orderBy: { numero: "desc" }, take: 1 } },
          });
          const documentoId = existente?.id ?? novoId;
          const numero = (existente?.versoes[0]?.numero ?? 0) + 1;
          if (!existente)
            await tx.documentoColaborador.create({
              data: {
                id: documentoId,
                empresaId: alvo.empresaId,
                colaboradorId: alvo.colaboradorId,
                categoria: "holerite",
                competencia: pedido.competencia,
                tipoHolerite: pedido.tipo,
                criadoPorId: ctx.actor.id,
              },
            });
          const criada = await this.criarVersao(tx, {
            versaoId,
            documentoId,
            numero,
            chave,
            conferido,
            verificacao,
            chaveIdempotencia: undefined,
            nomeOriginal: pedido.nomeArquivo,
            alvo,
            ctx,
          });
          await this.auditoria.registrarMutacao(
            tx,
            ctx,
            existente
              ? "pessoas_documento_colaborador_substituido"
              : "pessoas_documento_colaborador_enviado",
            "documento_colaborador",
            documentoId,
            alvo.empresaId,
          );
          await this.registrarResultado(tx, ctx, verificacao, criada);
          await passos.depois(tx, { documentoId, versaoId, numero });
          return { numero };
        },
        { timeout: 30_000, maxWait: 10_000 },
      );
    } catch (erro) {
      await this.descartarObjeto(alvo, chave);
      if (erro instanceof PublicacaoDesfeita) return null;
      throw erro;
    }
  }

  /** O que a Folha publicou só muda por ela (conferência e histórico). */
  private async conferirForaDaFolha(
    db: Prisma.TransactionClient | PrismaService,
    documentoId: string,
  ): Promise<void> {
    const daFolha = await db.holerite.count({
      where: { documentoId, situacao: "no_portal" },
    });
    if (daFolha > 0)
      throw new RecusaDeNegocioException("documento_holerite_da_folha");
  }

  /** T224 — baixa um documento da própria pessoa (de outra: 404). */
  async baixarPeloPortal(
    alvo: Alvo,
    documentoId: string,
    ctx: PessoasAuditContext,
  ): Promise<ArquivoBaixado> {
    return this.baixarNoAlvo(alvo, documentoId, ctx, true);
  }

  /**
   * T217 — a lista de documentos esperados pelo vínculo PRINCIPAL do
   * colaborador na empresa ativa, com os tipos próprios ativos da empresa.
   */
  async esperados(
    colaboradorId: string,
    ctx: PessoasAuditContext,
  ): Promise<ListaEsperadaDto> {
    const alvo = await this.alvoDeLeitura(
      colaboradorId,
      "documento_colaborador",
      ctx,
    );
    const [vinculos, tipos] = await Promise.all([
      this.prisma.vinculoFuncional.findMany({
        where: { colaboradorId: alvo.colaboradorId, empresaId: alvo.empresaId },
        select: {
          tipo: true,
          situacao: true,
          dataAdmissao: true,
          matricula: true,
        },
      }),
      this.prisma.tipoDocumentoPersonalizado.findMany({
        where: { empresaId: alvo.empresaId, arquivadoEm: null },
        orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      }),
    ]);
    const tipoVinculo: TipoVinculo | null =
      escolherVinculoPrincipal(vinculos)?.tipo ?? null;
    return { tipoVinculo, itens: documentosEsperados(tipoVinculo, tipos) };
  }

  async baixar(
    colaboradorId: string,
    documentoId: string,
    ctx: PessoasAuditContext,
  ): Promise<ArquivoBaixado> {
    const alvo = await this.alvoDeLeitura(
      colaboradorId,
      "conteudo_documento_colaborador",
      ctx,
    );
    return this.baixarNoAlvo(alvo, documentoId, ctx);
  }

  private async baixarNoAlvo(
    alvo: Alvo,
    documentoId: string,
    ctx: PessoasAuditContext,
    peloPortal = false,
  ): Promise<ArquivoBaixado> {
    const { documento, atual } = await this.documentoAtivo(alvo, documentoId);
    // Quarentena: só o aprovado sai. T217 (R1-06): valor em texto não tem
    // arquivo para baixar.
    if (atual.estado !== "aprovado" || !atual.chave || !atual.formato) {
      throw new RecusaDeNegocioException("documento_nao_disponivel");
    }
    const formato = atual.formato;
    const bytes = await this.lerObjeto(atual.chave);
    // T258 — quem abriu o holerite que a Folha publicou (só pelo Portal).
    const holerite =
      peloPortal && documento.categoria === "holerite"
        ? await this.prisma.holerite.findFirst({
            where: { versaoDocumentoId: atual.id, situacao: "no_portal" },
            select: { id: true },
          })
        : null;
    // Fail-safe: sem trilha gravada, nada é entregue.
    await this.prisma.$transaction(async (tx) => {
      await this.auditoria.registrarNaTransacao(tx, ctx, {
        action: "pessoas_documento_colaborador_baixado",
        resource: "documento_colaborador",
        resourceId: documento.id,
        empresaId: alvo.empresaId,
        result: "success",
      });
      if (holerite)
        await this.marcarNoHolerite(tx, alvo.empresaId, holerite.id, "abriu");
    });
    return {
      bytes,
      tipo: TIPO_DO_FORMATO[formato],
      nome: nomeDoDownload(documento.categoria, formato, atual.criadoEm),
    };
  }

  // ------------------------------------------------------------ escrita

  /** Novo documento (versão 1). */
  async enviar(
    colaboradorId: string,
    pedido: {
      readonly categoria: string | undefined;
      readonly nome: string | undefined;
      /** T217 — só em "personalizado": o id do tipo próprio. */
      readonly tipoPersonalizadoId?: string | undefined;
      readonly arquivo: ArquivoDoDocumento;
      /** T217 — nome original já saneado (só exibição). */
      readonly nomeOriginal?: string | null;
      /** T217 (R1-06) — o lado, no tipo próprio com frente e verso. */
      readonly lado?: string | undefined;
      /** T224 — no holerite, a competência `AAAA-MM`. */
      readonly competencia?: string | undefined;
    },
    chaveIdempotencia: string | undefined,
    ctx: PessoasAuditContext,
  ): Promise<ResultadoDoEnvio> {
    const alvo = await this.alvoDeEscrita(colaboradorId, "create", ctx);
    return this.enviarNoAlvo(alvo, pedido, chaveIdempotencia, ctx, "rh");
  }

  /**
   * T224 — a própria pessoa anexa um documento pelo Portal: a versão nasce
   * com origem `portal`, aguardando a revisão do RH (T217). Empresa e pessoa
   * vêm do `PortalGuard`.
   */
  async enviarPeloPortal(
    alvo: Alvo,
    pedido: {
      readonly categoria: string | undefined;
      readonly nome: string | undefined;
      readonly arquivo: ArquivoDoDocumento;
      readonly nomeOriginal?: string | null;
    },
    chaveIdempotencia: string | undefined,
    ctx: PessoasAuditContext,
  ): Promise<ResultadoDoEnvio> {
    return this.enviarNoAlvo(alvo, pedido, chaveIdempotencia, ctx, "portal");
  }

  private async enviarNoAlvo(
    alvo: Alvo,
    pedido: {
      readonly categoria: string | undefined;
      readonly nome: string | undefined;
      readonly tipoPersonalizadoId?: string | undefined;
      readonly arquivo: ArquivoDoDocumento;
      readonly nomeOriginal?: string | null;
      readonly lado?: string | undefined;
      readonly competencia?: string | undefined;
    },
    chaveIdempotencia: string | undefined,
    ctx: PessoasAuditContext,
    origem: "rh" | "portal",
  ): Promise<ResultadoDoEnvio> {
    await this.tentarLimpezasPendentes(alvo.empresaId);

    let identificacao: ReturnType<typeof conferirCategoriaENome>;
    let conferido: ArquivoConferido;
    let competencia: Date | null = null;
    try {
      identificacao = conferirCategoriaENome(
        pedido.categoria,
        pedido.nome,
        origem === "portal",
      );
      // T224 — holerite: só o RH envia, sempre com a competência.
      if (identificacao.categoria === "holerite") {
        if (origem !== "rh") {
          throw new DocumentoRecusado("documento_categoria_invalida");
        }
        competencia = competenciaDoHolerite(pedido.competencia);
      }
      conferido = conferirArquivoDoDocumento(pedido.arquivo);
    } catch (erro) {
      return recusar(erro);
    }
    const tipo = await this.tipoPersonalizadoDoEnvio(
      alvo,
      identificacao.categoria,
      pedido.tipoPersonalizadoId,
    );
    const tipoPersonalizadoId = tipo?.id ?? null;
    // R1-06 — o tipo próprio decide: arquivo ou texto, formatos e lado.
    if (tipo) conferir(() => conferirArquivoParaOTipo(tipo, conferido.formato));
    const lado = conferir(() =>
      conferirLado(pedido.lado, tipo?.frenteVerso ?? false),
    );

    const reenvio = await this.reenvio(
      alvo,
      chaveIdempotencia,
      ctx,
      (v) =>
        v.numero === 1 &&
        v.documento.categoria === identificacao.categoria &&
        v.documento.nomeOutros === identificacao.nomeOutros &&
        v.documento.tipoPersonalizadoId === tipoPersonalizadoId &&
        (v.documento.lado ?? null) === lado &&
        v.hashSha256 === conferido.hashSha256,
    );
    if (reenvio) return reenvio;

    await this.conferirLimites(
      this.prisma,
      alvo,
      identificacao.categoria,
      tipoPersonalizadoId,
    );
    // R1-01 — o tipo já tem documento: 409 com o id dele (a tela manda como
    // versão nova). Conferido antes do antivírus e de novo na transação.
    await this.conferirTipoLivre(
      this.prisma,
      alvo,
      identificacao.categoria,
      tipoPersonalizadoId,
      lado,
      competencia,
    );
    const verificacao = await this.verificarAntesDeGravar(pedido.arquivo.bytes);

    const documentoId = randomUUID();
    const versaoId = randomUUID();
    const chave = chaveDoDocumento(
      alvo.empresaId,
      alvo.colaboradorId,
      documentoId,
      versaoId,
    );
    await this.gravarObjeto(alvo, chave, pedido.arquivo.bytes, conferido);

    let versao: VersaoComDocumento;
    try {
      versao = await this.prisma.$transaction(async (tx) => {
        // Envios simultâneos do mesmo colaborador passam um por vez aqui.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`documento:${alvo.colaboradorId}:${alvo.empresaId}`}))`;
        await this.conferirLimites(
          tx,
          alvo,
          identificacao.categoria,
          tipoPersonalizadoId,
        );
        await this.conferirTipoLivre(
          tx,
          alvo,
          identificacao.categoria,
          tipoPersonalizadoId,
          lado,
          competencia,
        );
        await tx.documentoColaborador.create({
          data: {
            id: documentoId,
            empresaId: alvo.empresaId,
            colaboradorId: alvo.colaboradorId,
            categoria: identificacao.categoria,
            tipoPersonalizadoId,
            lado,
            competencia,
            // T258 — pela ficha entra o mensal; os outros tipos, pela Folha.
            tipoHolerite:
              identificacao.categoria === "holerite" ? "mensal" : null,
            // T224 — fora de "outros", o nome dado no Portal vai à parte
            // (o banco só aceita `nome_outros` em "outros").
            ...(identificacao.categoria !== "outros" &&
            identificacao.nomeOutros !== null
              ? { nomeExibicao: identificacao.nomeOutros }
              : {}),
            nomeOutros:
              identificacao.categoria === "outros"
                ? identificacao.nomeOutros
                : null,
            criadoPorId: ctx.actor.id,
          },
        });
        const criada = await this.criarVersao(tx, {
          origem,
          versaoId,
          documentoId,
          numero: 1,
          chave,
          conferido,
          verificacao,
          chaveIdempotencia,
          nomeOriginal: pedido.nomeOriginal ?? null,
          alvo,
          ctx,
        });
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "pessoas_documento_colaborador_enviado",
          "documento_colaborador",
          documentoId,
          alvo.empresaId,
        );
        await this.registrarResultado(tx, ctx, verificacao, criada);
        return criada;
      });
    } catch (erro) {
      await this.descartarObjeto(alvo, chave);
      const corrida = await this.corridaDeIdempotencia(
        erro,
        alvo,
        chaveIdempotencia,
        ctx,
      );
      if (corrida) return corrida;
      throw erro;
    }
    // T235 — R-08: holerite novo e já liberado avisa o colaborador.
    if (identificacao.categoria === "holerite") {
      await this.avisoDeHolerite.avisar(documentoId);
    }

    return {
      documento: this.dto(versao.documento, versao, true),
      reenvio: false,
    };
  }

  /** Troca: versão nova; a anterior fica preservada. */
  async trocar(
    colaboradorId: string,
    documentoId: string,
    arquivo: ArquivoDoDocumento,
    chaveIdempotencia: string | undefined,
    ctx: PessoasAuditContext,
    nomeOriginal: string | null = null,
  ): Promise<ResultadoDoEnvio> {
    const alvo = await this.alvoDeEscrita(colaboradorId, "alter", ctx);
    await this.tentarLimpezasPendentes(alvo.empresaId);
    const { documento, atual } = await this.documentoAtivo(alvo, documentoId);
    await this.conferirForaDaFolha(this.prisma, documentoId);

    let conferido: ArquivoConferido;
    try {
      conferido = conferirArquivoDoDocumento(arquivo);
    } catch (erro) {
      return recusar(erro);
    }
    // R1-06 — no tipo próprio, o arquivo novo segue as opções do tipo.
    const tipoDoDocumento = documento.tipoPersonalizado;
    if (tipoDoDocumento) {
      conferir(() =>
        conferirArquivoParaOTipo(tipoDoDocumento, conferido.formato),
      );
    }

    const reenvio = await this.reenvio(
      alvo,
      chaveIdempotencia,
      ctx,
      (v) =>
        v.documentoId === documentoId &&
        v.numero > 1 &&
        v.hashSha256 === conferido.hashSha256,
    );
    if (reenvio) return reenvio;
    const verificacao = await this.verificarAntesDeGravar(arquivo.bytes);

    const versaoId = randomUUID();
    const chave = chaveDoDocumento(
      alvo.empresaId,
      alvo.colaboradorId,
      documentoId,
      versaoId,
    );
    await this.gravarObjeto(alvo, chave, arquivo.bytes, conferido);

    let versao: VersaoComDocumento;
    try {
      versao = await this.prisma.$transaction(async (tx) => {
        const criada = await this.criarVersao(tx, {
          versaoId,
          documentoId,
          numero: atual.numero + 1,
          chave,
          conferido,
          verificacao,
          chaveIdempotencia,
          nomeOriginal,
          alvo,
          ctx,
        });
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "pessoas_documento_colaborador_substituido",
          "documento_colaborador",
          documentoId,
          alvo.empresaId,
        );
        await this.registrarResultado(tx, ctx, verificacao, criada);
        return criada;
      });
    } catch (erro) {
      await this.descartarObjeto(alvo, chave);
      const corrida = await this.corridaDeIdempotencia(
        erro,
        alvo,
        chaveIdempotencia,
        ctx,
      );
      if (corrida) return corrida;
      throw erro;
    }

    return {
      documento: this.dto(versao.documento, versao, true),
      reenvio: false,
    };
  }

  /**
   * T217 (R1-06) — a resposta de um tipo próprio de texto/número: um valor
   * curto, sem arquivo. O primeiro valor cria o documento; os seguintes são
   * versões novas dele (um documento por tipo). Entra aprovado, como todo
   * envio do RH; a trilha não leva o valor.
   */
  async responderEmTexto(
    colaboradorId: string,
    pedido: {
      readonly tipoPersonalizadoId?: unknown;
      readonly valor?: unknown;
    },
    ctx: PessoasAuditContext,
  ): Promise<{
    readonly documento: DocumentoColaboradorDto;
    readonly novo: boolean;
  }> {
    const alvo = await this.alvoDeEscrita(colaboradorId, "create", ctx);
    const tipo = await this.tipoPersonalizadoDoEnvio(
      alvo,
      "personalizado",
      typeof pedido.tipoPersonalizadoId === "string"
        ? pedido.tipoPersonalizadoId
        : undefined,
    );
    if (!tipo) throw new NotFoundException();
    const valor = conferir(() => conferirValorTexto(tipo, pedido.valor));
    const agora = new Date();
    const versao = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`documento:${alvo.colaboradorId}:${alvo.empresaId}`}))`;
      const existente = await tx.documentoColaborador.findFirst({
        where: {
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          removidoEm: null,
          categoria: "personalizado",
          tipoPersonalizadoId: tipo.id,
        },
        orderBy: { criadoEm: "asc" },
        include: { versoes: { orderBy: { numero: "desc" }, take: 1 } },
      });
      let documentoId: string;
      let numero = 1;
      if (existente) {
        documentoId = existente.id;
        numero = (existente.versoes[0]?.numero ?? 0) + 1;
      } else {
        await this.conferirLimites(tx, alvo, "personalizado", tipo.id);
        documentoId = randomUUID();
        await tx.documentoColaborador.create({
          data: {
            id: documentoId,
            empresaId: alvo.empresaId,
            colaboradorId: alvo.colaboradorId,
            categoria: "personalizado",
            nomeOutros: null,
            tipoPersonalizadoId: tipo.id,
            criadoPorId: ctx.actor.id,
          },
        });
      }
      const criada = await tx.versaoDocumentoColaborador.create({
        data: {
          documentoId,
          empresaId: alvo.empresaId,
          numero,
          chave: null,
          formato: null,
          tamanhoBytes: null,
          hashSha256: null,
          valorTexto: valor,
          // Sem arquivo, não há o que o antivírus conferir.
          estado: "aprovado",
          verificadoEm: agora,
          enviadaPorId: ctx.actor.id,
          origem: "rh",
          revisao: situacaoInicialDaRevisao("rh"),
          revisadoEm: agora,
          revisadoPorId: ctx.actor.id,
        },
        include: DOCUMENTO_COM_TIPO,
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        existente
          ? "pessoas_documento_colaborador_substituido"
          : "pessoas_documento_colaborador_enviado",
        "documento_colaborador",
        documentoId,
        alvo.empresaId,
      );
      return { criada, novo: !existente };
    });
    return {
      documento: this.dto(versao.criada.documento, versao.criada, true),
      novo: versao.novo,
    };
  }

  /** Remoção LÓGICA: some da lista e do download; o objeto fica no R2. */
  async remover(
    colaboradorId: string,
    documentoId: string,
    ctx: PessoasAuditContext,
  ): Promise<void> {
    const alvo = await this.alvoDeEscrita(colaboradorId, "alter", ctx);
    await this.prisma.$transaction(async (tx) => {
      const atualizados = await tx.documentoColaborador.updateMany({
        where: {
          id: documentoId,
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          removidoEm: null,
        },
        data: { removidoEm: new Date(), removidoPorId: ctx.actor.id },
      });
      if (atualizados.count === 0) throw new NotFoundException();
      await this.conferirForaDaFolha(tx, documentoId);
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "pessoas_documento_colaborador_removido",
        "documento_colaborador",
        documentoId,
        alvo.empresaId,
      );
    });
  }

  /** Nova tentativa do antivírus para a versão atual ainda em verificação. */
  async verificarDeNovo(
    colaboradorId: string,
    documentoId: string,
    ctx: PessoasAuditContext,
  ): Promise<DocumentoColaboradorDto> {
    const alvo = await this.alvoDeEscrita(colaboradorId, "alter", ctx);
    const { documento, atual } = await this.documentoAtivo(alvo, documentoId);
    if (atual.estado !== "em_verificacao" || !atual.chave) {
      return this.dto(documento, atual, true);
    }
    const bytes = await this.lerObjeto(atual.chave);
    const estado = await this.verificar({ ...atual, documento }, bytes, ctx);
    return this.dto(documento, { ...atual, ...estado }, true);
  }

  /**
   * T217 — revisão humana da versão atual: aprovar, reprovar ou pedir
   * correção, só quando ela está aguardando revisão (o que vier do portal).
   * A mudança é condicional (corrida: a segunda decisão é recusada) e a
   * trilha fica na mesma transação, sem o motivo.
   */
  async revisar(
    colaboradorId: string,
    documentoId: string,
    pedido: { readonly decisao?: unknown; readonly motivo?: unknown },
    ctx: PessoasAuditContext,
  ): Promise<DocumentoColaboradorDto> {
    const alvo = await this.alvoDeEscrita(colaboradorId, "alter", ctx);
    const { documento, atual } = await this.documentoAtivo(alvo, documentoId);
    let conferida: ReturnType<typeof conferirRevisao>;
    try {
      conferida = conferirRevisao(
        atual,
        typeof pedido.decisao === "string" ? pedido.decisao : undefined,
        typeof pedido.motivo === "string" ? pedido.motivo : undefined,
      );
    } catch (erro) {
      if (erro instanceof RevisaoRecusada) {
        throw new RecusaDeNegocioException(erro.codigo);
      }
      throw erro;
    }
    const revisadoEm = new Date();
    await this.prisma.$transaction(async (tx) => {
      const mudou = await tx.versaoDocumentoColaborador.updateMany({
        where: { id: atual.id, revisao: "aguardando_revisao" },
        data: {
          revisao: conferida.situacao,
          motivoRevisao: conferida.motivo,
          revisadoEm,
          revisadoPorId: ctx.actor.id,
        },
      });
      if (mudou.count === 0) {
        throw new RecusaDeNegocioException("documento_revisao_indisponivel");
      }
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        conferida.acao,
        "documento_colaborador",
        documento.id,
        alvo.empresaId,
      );
    });
    return this.dto(
      documento,
      {
        ...atual,
        revisao: conferida.situacao,
        motivoRevisao: conferida.motivo,
        revisadoEm,
      },
      true,
    );
  }

  // ------------------------------------------------------------ internos

  /**
   * T217 — em "personalizado", o id do tipo é obrigatório e precisa ser um
   * tipo ATIVO da empresa ativa; fora dele, o cabeçalho não é aceito.
   */
  private async tipoPersonalizadoDoEnvio(
    alvo: Alvo,
    categoria: CategoriaDocumentoColaborador,
    bruto: string | undefined,
  ): Promise<TipoDoEnvio | null> {
    const id = (bruto ?? "").trim();
    if (categoria !== "personalizado") {
      if (id !== "") {
        throw new RecusaDeNegocioException(
          "documento_tipo_personalizado_indisponivel",
        );
      }
      return null;
    }
    const tipo = UUID.test(id)
      ? await this.prisma.tipoDocumentoPersonalizado.findFirst({
          where: { id, empresaId: alvo.empresaId, arquivadoEm: null },
          select: {
            id: true,
            resposta: true,
            formatos: true,
            frenteVerso: true,
          },
        })
      : null;
    if (!tipo) {
      throw new RecusaDeNegocioException(
        "documento_tipo_personalizado_indisponivel",
      );
    }
    return tipo;
  }

  /**
   * T217 (R1-01) — um documento ativo por tipo (menos "outros"); no tipo
   * próprio, por tipo da empresa. Ocupado: 409 com o id do documento.
   */
  private async conferirTipoLivre(
    db: Prisma.TransactionClient | PrismaService,
    alvo: Alvo,
    categoria: CategoriaDocumentoColaborador,
    tipoPersonalizadoId: string | null,
    lado: LadoDocumento | null = null,
    competencia: Date | null = null,
  ): Promise<void> {
    // T224 — holerite: um por competência.
    if (categoria === "holerite") {
      const mesmo = await db.documentoColaborador.findFirst({
        where: {
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          removidoEm: null,
          categoria,
          competencia,
          tipoHolerite: "mensal",
        },
        select: { id: true },
      });
      if (mesmo) throw new ConflitoDeDocumentoException(mesmo.id);
      return;
    }
    if (aceitaVariosPorTipo(categoria)) return;
    const existente = await db.documentoColaborador.findFirst({
      where: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        removidoEm: null,
        categoria,
        ...(categoria === "personalizado" ? { tipoPersonalizadoId, lado } : {}),
      },
      orderBy: { criadoEm: "asc" },
      select: { id: true },
    });
    if (existente) throw new ConflitoDeDocumentoException(existente.id);
  }

  private async conferirLimites(
    db: Prisma.TransactionClient | PrismaService,
    alvo: Alvo,
    categoria: CategoriaDocumentoColaborador,
    tipoPersonalizadoId: string | null = null,
  ): Promise<void> {
    const base = {
      colaboradorId: alvo.colaboradorId,
      empresaId: alvo.empresaId,
      removidoEm: null,
    };
    // Em "personalizado", o limite vale por tipo próprio.
    const doTipo =
      categoria === "personalizado"
        ? { categoria, tipoPersonalizadoId }
        : { categoria };
    // T224 — holerite: um por mês, sem os limites dos demais tipos.
    if (categoria === "holerite") return;
    const [total, naCategoria] = await Promise.all([
      // Os holerites (um por mês) não ocupam o limite dos documentos.
      db.documentoColaborador.count({
        where: { ...base, categoria: { not: "holerite" } },
      }),
      db.documentoColaborador.count({ where: { ...base, ...doTipo } }),
    ]);
    if (naCategoria >= DOCUMENTOS_POR_CATEGORIA) {
      throw new RecusaDeNegocioException("documento_limite_categoria");
    }
    if (total >= DOCUMENTOS_POR_COLABORADOR) {
      throw new RecusaDeNegocioException("documento_limite_colaborador");
    }
  }

  private criarVersao(
    tx: Prisma.TransactionClient,
    dados: {
      /** T224 — `portal`: enviada pela própria pessoa, aguarda o RH. */
      origem?: "rh" | "portal";
      versaoId: string;
      documentoId: string;
      numero: number;
      chave: string;
      conferido: ArquivoConferido;
      verificacao: VerificacaoFeita;
      chaveIdempotencia: string | undefined;
      nomeOriginal: string | null;
      alvo: Alvo;
      ctx: PessoasAuditContext;
    },
  ): Promise<VersaoComDocumento> {
    return tx.versaoDocumentoColaborador
      .create({
        data: {
          id: dados.versaoId,
          documentoId: dados.documentoId,
          empresaId: dados.alvo.empresaId,
          numero: dados.numero,
          chave: dados.chave,
          formato: dados.conferido.formato,
          tamanhoBytes: dados.conferido.tamanhoBytes,
          hashSha256: dados.conferido.hashSha256,
          nomeOriginal: dados.nomeOriginal,
          // O antivírus já respondeu: a versão nasce com o resultado.
          estado: dados.verificacao.resultado,
          verificadoEm: dados.verificacao.verificadoEm,
          enviadaPorId: dados.ctx.actor.id,
          chaveIdempotencia: dados.chaveIdempotencia ?? null,
          // T217 — o RH envia por aqui: a versão já entra aprovada por ele.
          // T224 — pelo Portal, entra aguardando a revisão do RH.
          origem: dados.origem ?? "rh",
          revisao: situacaoInicialDaRevisao(dados.origem ?? "rh"),
          ...((dados.origem ?? "rh") === "rh"
            ? {
                revisadoEm: dados.verificacao.verificadoEm,
                revisadoPorId: dados.ctx.actor.id,
              }
            : {}),
        },
        include: DOCUMENTO_COM_TIPO,
      })
      .then(async (versao) => {
        // Registro concluído: o objeto deixa de ser candidato à limpeza.
        await tx.limpezaDocumentoColaboradorPendente.deleteMany({
          where: { chave: dados.chave },
        });
        return versao;
      });
  }

  /**
   * Reenvio com a mesma chave (mesma conta e empresa): devolve o que já foi
   * registrado; conteúdo diferente com a mesma chave é recusado.
   */
  private async reenvio(
    alvo: Alvo,
    chaveIdempotencia: string | undefined,
    ctx: PessoasAuditContext,
    mesmoPedido: (versao: VersaoComDocumento) => boolean,
  ): Promise<ResultadoDoEnvio | null> {
    if (!chaveIdempotencia) return null;
    const existente = await this.prisma.versaoDocumentoColaborador.findUnique({
      where: {
        enviadaPorId_empresaId_chaveIdempotencia: {
          enviadaPorId: ctx.actor.id,
          empresaId: alvo.empresaId,
          chaveIdempotencia,
        },
      },
      include: DOCUMENTO_COM_TIPO,
    });
    if (!existente) return null;
    if (
      existente.documento.colaboradorId !== alvo.colaboradorId ||
      !mesmoPedido(existente)
    ) {
      throw new RecusaDeNegocioException("idempotencia_conteudo_divergente");
    }
    const atual = await this.prisma.versaoDocumentoColaborador.findFirst({
      where: { documentoId: existente.documentoId },
      orderBy: { numero: "desc" },
      include: { enviadaPor: AUTOR_DA_VERSAO },
    });
    return {
      documento: this.dto(existente.documento, atual ?? existente, true),
      reenvio: true,
    };
  }

  /** Dois envios simultâneos com a mesma chave: o segundo vira reenvio. */
  private async corridaDeIdempotencia(
    erro: unknown,
    alvo: Alvo,
    chaveIdempotencia: string | undefined,
    ctx: PessoasAuditContext,
  ): Promise<ResultadoDoEnvio | null> {
    if (
      !chaveIdempotencia ||
      !(erro instanceof Prisma.PrismaClientKnownRequestError) ||
      erro.code !== "P2002"
    ) {
      return null;
    }
    return this.reenvio(alvo, chaveIdempotencia, ctx, () => true);
  }

  /**
   * Registra a limpeza ANTES de gravar: se o processo cair no meio, o objeto
   * não fica órfão sem rastro. Falha do R2 é 503 e não deixa registro.
   */
  private async gravarObjeto(
    alvo: Alvo,
    chave: string,
    bytes: Buffer,
    conferido: ArquivoConferido,
  ): Promise<void> {
    await this.prisma.limpezaDocumentoColaboradorPendente.create({
      data: {
        chave,
        motivo: "envio_em_andamento",
        empresaId: alvo.empresaId,
        colaboradorId: alvo.colaboradorId,
      },
    });
    try {
      await this.armazenamento.gravar(
        chave,
        bytes,
        TIPO_DO_FORMATO[conferido.formato],
      );
    } catch {
      await this.descartarObjeto(alvo, chave);
      throw new ServiceUnavailableException({
        message: "Armazenamento indisponível.",
        codigo: "documento_armazenamento_indisponivel",
      });
    }
  }

  /** O objeto não ganhou registro: apaga; se não der, fica pendente. */
  private async descartarObjeto(alvo: Alvo, chave: string): Promise<void> {
    try {
      await this.armazenamento.apagar(chave);
      await this.prisma.limpezaDocumentoColaboradorPendente.deleteMany({
        where: { chave },
      });
    } catch {
      await this.prisma.limpezaDocumentoColaboradorPendente
        .upsert({
          where: { chave },
          create: {
            chave,
            motivo: "falha_no_envio",
            empresaId: alvo.empresaId,
            colaboradorId: alvo.colaboradorId,
          },
          update: { motivo: "falha_no_envio" },
        })
        .catch(() => undefined);
    }
  }

  private async lerObjeto(chave: string): Promise<Buffer> {
    let bytes: Buffer | null;
    try {
      bytes = await this.armazenamento.ler(chave);
    } catch {
      throw new ServiceUnavailableException({
        message: "Armazenamento indisponível.",
        codigo: "documento_armazenamento_indisponivel",
      });
    }
    if (!bytes) throw new NotFoundException();
    return bytes;
  }

  /**
   * A trava: o arquivo passa pelo antivírus antes de qualquer gravação.
   * Configurado e fora do ar ou sem resposta no tempo: 503 com código fixo —
   * e nada é gravado no R2 nem no banco. T237 — sem antivírus em uso (não
   * configurado ou desligado pelo master): entra aprovado, sem verificação
   * (trilha "não verificado"; o banco exige a data, que fica a do envio) e
   * abre normalmente.
   */
  private async verificarAntesDeGravar(
    bytes: Buffer,
  ): Promise<VerificacaoFeita> {
    try {
      const resultado = await this.verificador.verificar(bytes);
      return { resultado, verificadoEm: new Date() };
    } catch (erro) {
      // T237 — sem antivírus em uso: entra sem verificação e abre.
      if (semAntivirusEmUso(erro)) {
        return {
          resultado: "aprovado",
          verificadoEm: new Date(),
          semVerificacao: true,
        };
      }
      throw new IndisponibilidadeException(
        "documento_verificacao_indisponivel",
      );
    }
  }

  /** A trilha do resultado da verificação, na mesma transação do registro. */
  private registrarResultado(
    tx: Prisma.TransactionClient,
    ctx: PessoasAuditContext,
    verificacao: VerificacaoFeita,
    versao: VersaoComDocumento,
  ) {
    return this.auditoria.registrarMutacao(
      tx,
      ctx,
      verificacao.semVerificacao
        ? "pessoas_documento_colaborador_nao_verificado"
        : verificacao.resultado === "aprovado"
          ? "pessoas_documento_colaborador_aprovado"
          : verificacao.resultado === "reprovado"
            ? "pessoas_documento_colaborador_reprovado"
            : "pessoas_documento_colaborador_nao_verificado",
      "documento_colaborador",
      versao.documentoId,
      versao.empresaId,
    );
  }

  /**
   * Nova tentativa para versão antiga ainda em verificação. Aprovado ou
   * reprovado muda o estado (com a trilha); falha mantém `em_verificacao` —
   * e o download bloqueado.
   */
  private async verificar(
    versao: VersaoComDocumento,
    bytes: Buffer,
    ctx: PessoasAuditContext,
  ): Promise<{
    estado: EstadoVerificacaoDocumento;
    verificadoEm: Date | null;
  }> {
    let resultado: "aprovado" | "reprovado";
    const verificadoEm = new Date();
    let semVerificacao = false;
    try {
      resultado = await this.verificador.verificar(bytes);
    } catch (erro) {
      // T237 — sem antivírus em uso: a versão que esperava é liberada.
      if (!semAntivirusEmUso(erro))
        return this.manterEmVerificacao(versao, ctx);
      resultado = "aprovado";
      semVerificacao = true;
    }
    await this.prisma.$transaction(async (tx) => {
      const mudou = await tx.versaoDocumentoColaborador.updateMany({
        where: { id: versao.id, estado: "em_verificacao" },
        data: { estado: resultado, verificadoEm },
      });
      if (mudou.count === 0) return;
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        semVerificacao
          ? "pessoas_documento_colaborador_nao_verificado"
          : resultado === "aprovado"
            ? "pessoas_documento_colaborador_aprovado"
            : "pessoas_documento_colaborador_reprovado",
        "documento_colaborador",
        versao.documentoId,
        versao.empresaId,
      );
    });
    // T235 — R-09: o holerite que esperava o antivírus avisa ao ser liberado.
    if (resultado === "aprovado" && versao.documento.categoria === "holerite") {
      await this.avisoDeHolerite.avisar(versao.documentoId);
    }
    return { estado: resultado, verificadoEm };
  }

  /** Falha do antivírus em uso: a versão continua em verificação. */
  private async manterEmVerificacao(
    versao: VersaoComDocumento,
    ctx: PessoasAuditContext,
  ): Promise<{ estado: EstadoVerificacaoDocumento; verificadoEm: null }> {
    await this.prisma
      .$transaction((tx) =>
        this.auditoria.registrarNaTransacao(tx, ctx, {
          action: "pessoas_documento_colaborador_nao_verificado",
          resource: "documento_colaborador",
          resourceId: versao.documentoId,
          empresaId: versao.empresaId,
          result: "failure",
        }),
      )
      .catch(() => undefined);
    return { estado: "em_verificacao", verificadoEm: null };
  }

  /**
   * Apaga do R2 os objetos sem registro concluído: falhas de envio e envios
   * parados há mais de 15 minutos. Se o objeto ganhou registro, só a
   * pendência sai. Nunca derruba a operação que a chamou.
   */
  async tentarLimpezasPendentes(
    empresaId: string,
    agora: Date = new Date(),
  ): Promise<number> {
    let apagadas = 0;
    try {
      const limite = new Date(agora.getTime() - LIMPEZA_ENVIO_PARADO_MS);
      const pendentes =
        await this.prisma.limpezaDocumentoColaboradorPendente.findMany({
          where: {
            empresaId,
            OR: [
              { motivo: "falha_no_envio" },
              { motivo: "envio_em_andamento", criadoEm: { lt: limite } },
            ],
          },
          orderBy: { criadoEm: "asc" },
          take: LIMPEZAS_POR_VEZ,
        });
      for (const pendente of pendentes) {
        const registrada =
          await this.prisma.versaoDocumentoColaborador.findUnique({
            where: { chave: pendente.chave },
            select: { id: true },
          });
        try {
          if (!registrada) await this.armazenamento.apagar(pendente.chave);
          await this.prisma.limpezaDocumentoColaboradorPendente.delete({
            where: { id: pendente.id },
          });
          apagadas += 1;
        } catch {
          await this.prisma.limpezaDocumentoColaboradorPendente.update({
            where: { id: pendente.id },
            data: {
              tentativas: { increment: 1 },
              ultimaTentativaEm: new Date(),
            },
          });
        }
      }
    } catch {
      // A limpeza é de passagem: falhar aqui não impede a operação.
    }
    return apagadas;
  }

  private dto(
    documento: Parameters<typeof projetarDocumento>[0],
    versao: Parameters<typeof projetarDocumento>[1],
    mostrarNomes: boolean,
  ): DocumentoColaboradorDto {
    return projetarDocumento(documento, versao, { mostrarNomes });
  }
}
