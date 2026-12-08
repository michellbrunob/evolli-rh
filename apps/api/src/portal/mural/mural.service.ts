import { randomUUID } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import {
  IndisponibilidadeException,
  RecusaDeNegocioException,
} from "../../common/erros/recusa-por-campo";
import { PessoasAuditoriaService } from "../../pessoas/pessoas-auditoria.service";
import type { PessoasAuditContext } from "../../pessoas/pessoas.types";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  semAntivirusEmUso,
  type VerificadorDeArquivos,
} from "../../pessoas/documentos-colaborador/verificador-de-arquivos";
import type { ArmazenamentoDeObjetos } from "../../pessoas/foto-colaborador/armazenamento-de-objetos";
import { hojeEmSaoPaulo } from "../../pessoas/ausencias/calculo-ausencias";
import { semDesativacaoVigente } from "../../pessoas/colaborador/desativacao";
import { FilaDeEmail } from "../../email/fila-de-email.service";
import { ConfiguracaoEmailService } from "../../email/configuracao-email.service";
import { montarEmail } from "../../email/modelo-email";
import { ligacaoVigente } from "../portal.guard";
import {
  FORMATOS_DA_IMAGEM_FIXADA,
  faixaPedida,
  TIPO_DO_FORMATO,
  chaveDaImagemFixada,
  chaveDoAnexo,
  conferirAnexo,
  nomeDoAnexo,
  type FormatoDoMural,
} from "./anexo-mural.arquivo";
import {
  LIMITES_DO_MURAL,
  RecusaDoMural,
  avisaPorEmail,
  conferirComentario,
  conferirEdicao,
  conferirLink,
  conferirPublicacao,
  conferirVoto,
  foraDaCota,
  enqueteAberta,
  eventoAconteceu,
  podeEditarComentario,
  podeExcluirComentario,
  trechoParaEmail,
  type FormatoDoEvento,
  type PedidoDePublicacao,
  type RespostaDePresenca,
  type TipoDaPublicacao,
} from "./regras-mural";

/**
 * Quem lê o mural. O RH (`moderador`) vem da empresa ativa; o colaborador
 * (`votante`), do `PortalGuard`. Nunca do navegador.
 */
export interface LeitorDoMural {
  readonly usuarioId: string;
  readonly empresaId: string;
  readonly moderador: boolean;
  readonly votante: boolean;
}

export interface ArquivoEnviado {
  bytes: Buffer;
  tipoDeclarado: string;
  extensao: string;
  nome: string | undefined;
}

const ORIGEM_DO_EMAIL = "portal_mural";

/** O anexo não publicado é limpo depois disto (R-04). */
export const ORFAO_DEPOIS_DE_MS = 24 * 60 * 60 * 1000;

/** O arquivo (ou o pedaço pedido) para entregar ao navegador. */
export interface ArquivoParaEntregar {
  readonly tipo: string;
  readonly nome?: string;
  readonly total: number;
  /** `null`: o arquivo inteiro; `"invalido"`: faixa fora do arquivo (416). */
  readonly faixa: { inicio: number; fim: number } | "invalido" | null;
  readonly bytes: Buffer;
}

/** Corrida perdida num índice único (ex.: dois votos ao mesmo tempo). */
function ehUnicidade(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
  );
}

/** Converte a recusa pura no 422 com código. */
function recusar<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof RecusaDoMural)
      throw new RecusaDeNegocioException(e.codigo);
    throw e;
  }
}

const INCLUIR = {
  anexo: {
    select: {
      id: true,
      tipo: true,
      formato: true,
      nome: true,
      tamanhoBytes: true,
    },
  },
  opcoes: {
    orderBy: { ordem: "asc" },
    select: { id: true, texto: true },
  },
  _count: {
    select: {
      curtidas: true,
      visualizacoes: true,
      comentarios: { where: { excluidoEm: null } },
    },
  },
} satisfies Prisma.MuralPublicacaoInclude;

type PublicacaoCarregada = Prisma.MuralPublicacaoGetPayload<{
  include: typeof INCLUIR;
}>;

/**
 * T225 — o Mural do Portal (D1..D5): publicar (RH), ler, curtir, comentar,
 * votar e responder presença (colaborador), imagem fixada e próximos
 * eventos. Toda consulta parte da empresa do leitor (R-20): publicação,
 * comentário ou arquivo de outra empresa responde 404.
 */
@Injectable()
export class MuralService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("MuralService");
  private timer: ReturnType<typeof setInterval> | null = null;
  private limpando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PessoasAuditoriaService,
    private readonly fila: FilaDeEmail,
    private readonly configuracaoEmail: ConfiguracaoEmailService,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
    @Inject(VERIFICADOR_DE_ARQUIVOS)
    private readonly verificador: VerificadorDeArquivos,
  ) {}

  /**
   * A limpeza dos anexos órfãos, a cada `MURAL_LIMPEZA_INTERVALO_MS`
   * (padrão 1 h; 0 nos testes), como os demais agendadores do sistema.
   */
  onModuleInit(): void {
    const bruto = process.env.MURAL_LIMPEZA_INTERVALO_MS;
    const ms =
      bruto !== undefined && /^\d+$/.test(bruto)
        ? Number(bruto)
        : process.env.NODE_ENV === "test"
          ? 0
          : 60 * 60_000;
    if (ms === 0) return;
    this.timer = setInterval(() => void this.limparSemFalhar(), ms);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async limparSemFalhar(): Promise<void> {
    try {
      await this.limparAnexosOrfaos();
    } catch (e) {
      this.logger.error(`Falha na limpeza do mural: ${(e as Error).name}`);
    }
  }

  /**
   * R-04 — anexo enviado e não publicado há mais de 24 h: marca
   * `removidoEm` e apaga o objeto. Cada linha é travada (`FOR UPDATE`) e
   * conferida de novo antes de marcar, na mesma ordem de trava da
   * publicação: um anexo publicado no meio da limpeza não é removido. Uma
   * rodada por vez nesta instância; entre instâncias, a trava da linha.
   */
  async limparAnexosOrfaos(agora: Date = new Date()): Promise<number> {
    if (this.limpando) return 0;
    this.limpando = true;
    try {
      const limite = new Date(agora.getTime() - ORFAO_DEPOIS_DE_MS);
      const candidatos = await this.prisma.muralAnexo.findMany({
        where: { removidoEm: null, publicacao: null, criadoEm: { lt: limite } },
        select: { id: true },
        orderBy: { criadoEm: "asc" },
        take: 200,
      });
      let n = 0;
      for (const { id } of candidatos) {
        const chave = await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM mural_anexo WHERE id = ${id} FOR UPDATE`;
          const ainda = await tx.muralAnexo.findFirst({
            where: { id, removidoEm: null, publicacao: null },
            select: { chave: true },
          });
          if (!ainda) return null;
          await tx.muralAnexo.update({
            where: { id },
            data: { removidoEm: agora },
          });
          return ainda.chave;
        });
        if (chave) {
          n += 1;
          await this.apagarSemFalhar(chave);
        }
      }
      if (n > 0) this.logger.log(`Limpeza do mural: ${n} anexos órfãos.`);
      return n;
    } finally {
      this.limpando = false;
    }
  }

  // ------------------------------------------------------------- leitura

  async listar(
    leitor: LeitorDoMural,
    tipo: TipoDaPublicacao | undefined,
    pagina: number,
  ) {
    const porPagina = LIMITES_DO_MURAL.porPagina;
    const pular = (Math.max(1, pagina) - 1) * porPagina;
    const [empresa, linhas] = await Promise.all([
      this.prisma.empresa.findUnique({
        where: { id: leitor.empresaId },
        select: { nome: true },
      }),
      this.prisma.muralPublicacao.findMany({
        where: {
          empresaId: leitor.empresaId,
          excluidaEm: null,
          ...(tipo ? { tipo } : {}),
        },
        orderBy: [
          { fixadaEm: { sort: "desc", nulls: "last" } },
          { criadoEm: "desc" },
          { id: "desc" },
        ],
        skip: pular,
        take: porPagina + 1,
        include: INCLUIR,
      }),
    ]);
    const itens = await this.projetar(leitor, linhas.slice(0, porPagina));
    return {
      empresa: { nome: empresa?.nome ?? "" },
      itens,
      pagina: Math.max(1, pagina),
      temMais: linhas.length > porPagina,
    };
  }

  /** Uma publicação da empresa do leitor (404 fora dela ou excluída). */
  async uma(leitor: LeitorDoMural, publicacaoId: string) {
    const linha = await this.prisma.muralPublicacao.findFirst({
      where: {
        id: publicacaoId,
        empresaId: leitor.empresaId,
        excluidaEm: null,
      },
      include: INCLUIR,
    });
    if (!linha) throw new NotFoundException();
    return (await this.projetar(leitor, [linha]))[0]!;
  }

  private async projetar(leitor: LeitorDoMural, linhas: PublicacaoCarregada[]) {
    if (linhas.length === 0) return [];
    const ids = linhas.map((l) => l.id);
    const agora = new Date();
    const [minhasCurtidas, votos, meusVotos, presencas, minhasPresencas] =
      await Promise.all([
        this.prisma.muralCurtida.findMany({
          where: { publicacaoId: { in: ids }, usuarioId: leitor.usuarioId },
          select: { publicacaoId: true },
        }),
        this.prisma.muralVoto.findMany({
          where: { publicacaoId: { in: ids } },
          select: { publicacaoId: true, opcaoId: true, usuarioId: true },
        }),
        this.prisma.muralVoto.findMany({
          where: { publicacaoId: { in: ids }, usuarioId: leitor.usuarioId },
          select: { opcaoId: true },
        }),
        this.prisma.muralPresenca.groupBy({
          by: ["publicacaoId", "resposta"],
          where: { publicacaoId: { in: ids } },
          _count: { _all: true },
        }),
        this.prisma.muralPresenca.findMany({
          where: { publicacaoId: { in: ids }, usuarioId: leitor.usuarioId },
          select: { publicacaoId: true, resposta: true },
        }),
      ]);
    const curti = new Set(minhasCurtidas.map((c) => c.publicacaoId));
    // M-16 — confirmação de leitura: a própria e, para o RH, N de M.
    const comLeitura = linhas.filter((l) => l.pedirLeitura).map((l) => l.id);
    const [minhasLeituras, contagemDeLeituras, publico] = comLeitura.length
      ? await Promise.all([
          this.prisma.muralLeitura.findMany({
            where: {
              publicacaoId: { in: comLeitura },
              usuarioId: leitor.usuarioId,
            },
            select: { publicacaoId: true, confirmadaEm: true },
          }),
          leitor.moderador
            ? this.prisma.muralLeitura.groupBy({
                by: ["publicacaoId"],
                where: { publicacaoId: { in: comLeitura } },
                _count: { _all: true },
              })
            : Promise.resolve([]),
          leitor.moderador
            ? this.contasDoPortal(leitor.empresaId).then((c) => c.length)
            : Promise.resolve(null),
        ])
      : [[], [], null];
    const meus = new Set(meusVotos.map((v) => v.opcaoId));
    // V-13/V-14 — quem curtiu por último (até 3) e o comentário mais recente.
    const [ultimasCurtidas, destaques] = await Promise.all([
      this.prisma.muralCurtida.findMany({
        where: { publicacaoId: { in: ids } },
        orderBy: { criadoEm: "desc" },
        take: 120,
        select: { publicacaoId: true, usuarioId: true },
      }),
      this.prisma.muralComentario.findMany({
        where: { publicacaoId: { in: ids }, excluidoEm: null },
        orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
        distinct: ["publicacaoId"],
        select: { publicacaoId: true, autorId: true, texto: true },
      }),
    ]);
    const recentes = new Map<string, string[]>();
    for (const c of ultimasCurtidas) {
      const lista = recentes.get(c.publicacaoId) ?? [];
      if (lista.length < 3) lista.push(c.usuarioId);
      recentes.set(c.publicacaoId, lista);
    }
    const nomes = await this.nomesDasContas([
      ...[...recentes.values()].flat(),
      ...destaques.map((d) => d.autorId),
    ]);
    return linhas.map((l) => {
      let evento = null;
      if (l.tipo === "evento" && l.eventoInicio) {
        const respostas = { vou: 0, talvez: 0, nao_vou: 0 };
        for (const p of presencas) {
          if (p.publicacaoId === l.id) respostas[p.resposta] = p._count._all;
        }
        evento = {
          inicio: l.eventoInicio.toISOString(),
          fim: l.eventoFim?.toISOString() ?? null,
          formato: l.eventoFormato ?? "local",
          local: l.eventoLocal,
          aconteceu: eventoAconteceu(l.eventoInicio, l.eventoFim, agora),
          respostas,
          minhaResposta:
            minhasPresencas.find((p) => p.publicacaoId === l.id)?.resposta ??
            null,
        };
      }
      let enquete = null;
      if (l.tipo === "enquete") {
        const daqui = votos.filter((v) => v.publicacaoId === l.id);
        const votantes = new Set(daqui.map((v) => v.usuarioId)).size;
        const meusAqui = l.opcoes
          .filter((o) => meus.has(o.id))
          .map((o) => o.id);
        const aberta = enqueteAberta(l, agora);
        // R-11 — o resultado aparece depois de votar, com a enquete
        // encerrada ou para o RH.
        const verResultado = leitor.moderador || meusAqui.length > 0 || !aberta;
        enquete = {
          multipla: l.enqueteMultipla,
          anonima: l.enqueteAnonima,
          encerraEm: l.enqueteEncerraEm?.toISOString() ?? null,
          encerrada: !aberta,
          votantes,
          meusVotos: meusAqui,
          podeVotar: leitor.votante && aberta,
          opcoes: l.opcoes.map((o) => ({
            id: o.id,
            texto: o.texto,
            votos: verResultado
              ? daqui.filter((v) => v.opcaoId === o.id).length
              : null,
          })),
        };
      }
      return {
        id: l.id,
        tipo: l.tipo,
        titulo: l.titulo,
        texto: l.texto,
        leitura: l.pedirLeitura
          ? {
              pedida: true,
              prazo: l.leituraPrazo?.toISOString().slice(0, 10) ?? null,
              confirmadaEm:
                minhasLeituras
                  .find((m) => m.publicacaoId === l.id)
                  ?.confirmadaEm.toISOString() ?? null,
              confirmados: leitor.moderador
                ? (contagemDeLeituras.find((c) => c.publicacaoId === l.id)
                    ?._count._all ?? 0)
                : null,
              publico,
            }
          : null,
        fixada: l.fixadaEm !== null,
        criadoEm: l.criadoEm.toISOString(),
        editadoEm: l.editadoEm?.toISOString() ?? null,
        anexo: l.anexo,
        evento,
        enquete,
        curtidas: {
          total: l._count.curtidas,
          euCurti: curti.has(l.id),
          recentes: (recentes.get(l.id) ?? []).map((u) => ({
            nome: nomes.get(u)?.nome ?? "Pessoa",
          })),
        },
        comentarioEmDestaque: (() => {
          const d = destaques.find((x) => x.publicacaoId === l.id);
          if (!d) return null;
          const autor = nomes.get(d.autorId);
          return {
            texto: d.texto,
            autor: { nome: autor?.nome ?? "Pessoa", papel: autor?.papel ?? "" },
          };
        })(),
        comentarios: l._count.comentarios,
        visualizacoes: l._count.visualizacoes,
      };
    });
  }

  // ------------------------------------------------------------- publicar

  /**
   * Quem tem conta ativa no Portal na empresa, hoje: recebe o aviso por
   * e-mail e é o público da confirmação de leitura (M de "N de M").
   */
  private async contasDoPortal(empresaId: string) {
    const ligacoes = await this.prisma.accessUserColaborador.findMany({
      where: {
        empresaId,
        ...ligacaoVigente(hojeEmSaoPaulo()),
        user: { role: "colaborador", status: "active", companyId: empresaId },
        colaborador: {
          ...semDesativacaoVigente(empresaId),
          vinculos: { some: { empresaId, situacao: "ativo" } },
        },
      },
      select: { userId: true, user: { select: { email: true } } },
    });
    const vistos = new Map<string, string>();
    for (const l of ligacoes) vistos.set(l.userId, l.user.email);
    return [...vistos.entries()].map(([userId, email]) => ({ userId, email }));
  }

  /** Legenda do compositor: quantas pessoas têm conta no Portal. */
  async alcance(empresaId: string) {
    const [contas, cfg, numeros] = await Promise.all([
      this.contasDoPortal(empresaId),
      this.configuracaoEmail.efetiva(),
      this.fila.numeros(),
    ]);
    // M-09 — as vagas que sobram na janela de 24 h (os pendentes já ocupam).
    const vagas = Math.max(
      0,
      cfg.limite24h - numeros.usados24h - numeros.pendentes,
    );
    return {
      comConta: contas.length,
      vagas,
      foraDaCota: foraDaCota(contas.length, vagas),
    };
  }

  /**
   * T234 (D6) — `limiteDeEventosFuturos`: o Calendário do RH publica com o
   * teto dele (20), contado sob a mesma trava da empresa.
   */
  async publicar(
    dto: PedidoDePublicacao,
    ctx: PessoasAuditContext,
    opcoes: {
      limiteDeEventosFuturos?: number;
      /**
       * T234 — o que precisa acontecer junto com a publicação (o evento da
       * equipe que sai do calendário): na mesma transação, ou nada fica.
       */
      naMesmaTransacao?: (tx: Prisma.TransactionClient) => Promise<void>;
    } = {},
  ) {
    const empresaId = this.empresaDe(ctx);
    const agora = new Date();
    const dados = recusar(() => conferirPublicacao(dto, agora));
    const criada = await this.prisma.$transaction(async (tx) => {
      if (dados.anexoId) {
        // A mesma trava da limpeza dos órfãos (a linha do anexo).
        await tx.$queryRaw`SELECT id FROM mural_anexo WHERE id = ${dados.anexoId} FOR UPDATE`;
        const anexo = await tx.muralAnexo.findFirst({
          where: {
            id: dados.anexoId,
            empresaId,
            removidoEm: null,
            publicacao: null,
          },
          select: { id: true },
        });
        if (!anexo) {
          throw new RecusaDeNegocioException("mural_anexo_indisponivel");
        }
      }
      if (dados.tipo === "evento") {
        // Dois eventos ao mesmo tempo não passam do limite: a contagem e a
        // criação ficam sob uma trava da empresa, até o fim da transação.
        const trava = `mural_eventos:${empresaId}`;
        await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${trava}))) AS t`;
        const futuros = await tx.muralPublicacao.count({
          where: {
            empresaId,
            tipo: "evento",
            excluidaEm: null,
            eventoInicio: { gt: agora },
          },
        });
        const teto = Math.min(
          LIMITES_DO_MURAL.eventosFuturos,
          opcoes.limiteDeEventosFuturos ?? LIMITES_DO_MURAL.eventosFuturos,
        );
        if (futuros >= teto) {
          throw new RecusaDeNegocioException("mural_evento_limite");
        }
      }
      const pub = await tx.muralPublicacao.create({
        data: {
          empresaId,
          tipo: dados.tipo,
          titulo: dados.titulo,
          texto: dados.texto,
          avisarPorEmail: dados.avisar,
          pedirLeitura: dados.pedirLeitura,
          leituraPrazo: dados.leituraPrazo,
          anexoId: dados.anexoId,
          eventoInicio: dados.eventoInicio,
          eventoFim: dados.eventoFim,
          eventoFormato: dados.eventoFormato,
          eventoLocal: dados.eventoLocal,
          enqueteMultipla: dados.enqueteMultipla,
          enqueteAnonima: dados.enqueteAnonima,
          enqueteEncerraEm: dados.enqueteEncerraEm,
          criadoPorId: ctx.actor.id,
          opcoes: {
            create: dados.opcoes.map((texto, ordem) => ({ texto, ordem })),
          },
        },
        select: { id: true },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "portal_mural_publicada",
        "portal_mural",
        pub.id,
        empresaId,
      );
      if (opcoes.naMesmaTransacao) await opcoes.naMesmaTransacao(tx);
      return pub;
    });
    let avisados = 0;
    if (avisaPorEmail(dados)) {
      // A publicação já está gravada: falha no aviso nunca a desfaz (nem
      // leva o RH a publicar de novo).
      try {
        avisados = await this.avisarPorEmail(criada.id, empresaId, ctx);
      } catch (e) {
        this.logger.error(
          `Mural ${criada.id}: aviso por e-mail falhou (${(e as Error).name}).`,
        );
      }
    }
    const leitor = this.leitorDoRh(ctx);
    return { publicacao: await this.uma(leitor, criada.id), avisados };
  }

  /**
   * D5 (M-09) — com a chave "Avisar o time por e-mail", a prévia da
   * publicação vai a cada pessoa com conta ativa no Portal, pela fila da
   * T221 (cota de 24 h e lista permitida fora da produção). Nunca espera o
   * SMTP. Quem já tem e-mail desta publicação não recebe de novo;
   * `avisados` conta só os pendentes de envio. A publicação guarda quando e
   * quantos; a trilha registra o aviso (só ids).
   */
  async avisarPorEmail(
    publicacaoId: string,
    empresaId: string,
    ctx?: PessoasAuditContext,
  ): Promise<number> {
    const [empresa, pub, contas, jaNaFila] = await Promise.all([
      this.prisma.empresa.findUnique({
        where: { id: empresaId },
        select: { nome: true },
      }),
      this.prisma.muralPublicacao.findFirst({
        where: { id: publicacaoId, empresaId, excluidaEm: null },
        select: {
          tipo: true,
          titulo: true,
          texto: true,
          eventoInicio: true,
          eventoLocal: true,
          eventoFormato: true,
          avisoEmailQuantos: true,
        },
      }),
      this.contasDoPortal(empresaId),
      this.prisma.emailEnvio.findMany({
        where: { origem: ORIGEM_DO_EMAIL, origemId: publicacaoId },
        select: { destinatario: true },
      }),
    ]);
    if (!pub) return 0;
    const enviados = new Set(
      jaNaFila.map((e) => e.destinatario.trim().toLowerCase()),
    );
    const emails = contas
      .map((c) => c.email)
      .filter((e) => !enviados.has(e.trim().toLowerCase()));
    const nome = empresa?.nome ?? "Evolli";
    const previa = previaDoEmail(pub, nome);
    const conteudo = montarEmail({
      empresa: nome,
      titulo: previa.titulo,
      paragrafos: previa.paragrafos,
      acao: { rotulo: "Ver no Portal", caminho: "#/portal/inicio" },
    });
    let n = 0;
    let falhas = 0;
    for (const destinatario of emails) {
      try {
        const r = await this.fila.enfileirar({
          categoria: "aviso",
          destinatario,
          assunto: previa.assunto,
          conteudo,
          empresaId,
          origem: ORIGEM_DO_EMAIL,
          origemId: publicacaoId,
        });
        if (r?.situacao === "pendente") n += 1;
      } catch {
        falhas += 1;
      }
    }
    if (falhas > 0) {
      this.logger.warn(
        `Mural ${publicacaoId}: ${falhas} avisos não enfileirados.`,
      );
    }
    if (emails.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.muralPublicacao.update({
          where: { id: publicacaoId },
          data: {
            avisoEmailEm: new Date(),
            avisoEmailQuantos: (pub.avisoEmailQuantos ?? 0) + n,
          },
        });
        if (ctx) {
          await this.auditoria.registrarMutacao(
            tx,
            ctx,
            "portal_mural_aviso_enviado",
            "portal_mural",
            publicacaoId,
            empresaId,
          );
        }
      });
    }
    this.logger.log(`Mural ${publicacaoId}: ${n} e-mails na fila.`);
    return n;
  }

  async enviarAnexo(arquivo: ArquivoEnviado, ctx: PessoasAuditContext) {
    const empresaId = this.empresaDe(ctx);
    const conferido = recusar(() => conferirAnexo(arquivo));
    await this.verificar(arquivo.bytes);
    const id = randomUUID();
    const chave = chaveDoAnexo(empresaId, id);
    await this.gravar(chave, arquivo.bytes, conferido.formato);
    try {
      return await this.prisma.muralAnexo.create({
        data: {
          id,
          empresaId,
          tipo: conferido.tipo,
          formato: conferido.formato,
          nome: nomeDoAnexo(arquivo.nome, conferido.formato),
          chave,
          tamanhoBytes: conferido.tamanhoBytes,
          hashSha256: conferido.hashSha256,
          enviadoPorId: ctx.actor.id,
        },
        select: {
          id: true,
          tipo: true,
          formato: true,
          nome: true,
          tamanhoBytes: true,
        },
      });
    } catch (e) {
      await this.apagarSemFalhar(chave);
      throw e;
    }
  }

  /** "Remover anexo" antes de publicar: só o que ainda não foi usado. */
  async descartarAnexo(anexoId: string, ctx: PessoasAuditContext) {
    const empresaId = this.empresaDe(ctx);
    const anexo = await this.prisma.muralAnexo.findFirst({
      where: { id: anexoId, empresaId, removidoEm: null, publicacao: null },
      select: { id: true, chave: true },
    });
    if (!anexo) throw new NotFoundException();
    await this.prisma.muralAnexo.update({
      where: { id: anexo.id },
      data: { removidoEm: new Date() },
    });
    await this.apagarSemFalhar(anexo.chave);
  }

  /** O arquivo do anexo de uma publicação da empresa do leitor. */
  async arquivoDoAnexo(
    leitor: LeitorDoMural,
    anexoId: string,
    range?: string,
  ): Promise<ArquivoParaEntregar> {
    const anexo = await this.prisma.muralAnexo.findFirst({
      where: {
        id: anexoId,
        empresaId: leitor.empresaId,
        removidoEm: null,
        publicacao: { excluidaEm: null },
      },
      select: { chave: true, formato: true, nome: true, tamanhoBytes: true },
    });
    if (!anexo) throw new NotFoundException();
    return {
      ...(await this.lerParaEntregar(anexo.chave, anexo.tamanhoBytes, range)),
      tipo: TIPO_DO_FORMATO[anexo.formato as FormatoDoMural],
      nome: anexo.nome,
    };
  }

  /**
   * Lê só o que vai ser entregue: com faixa (`Range`), só aquele pedaço no
   * armazenamento; sem faixa, o arquivo inteiro.
   */
  private async lerParaEntregar(
    chave: string,
    total: number,
    range: string | undefined,
  ): Promise<Omit<ArquivoParaEntregar, "tipo" | "nome">> {
    const faixa = faixaPedida(range, total);
    if (faixa === "invalido") {
      return { total, faixa, bytes: Buffer.alloc(0) };
    }
    if (!faixa) return { total, faixa, bytes: await this.ler(chave) };
    let bytes: Buffer | null;
    try {
      bytes = this.armazenamento.lerFaixa
        ? await this.armazenamento.lerFaixa(chave, faixa.inicio, faixa.fim)
        : ((await this.armazenamento.ler(chave))?.subarray(
            faixa.inicio,
            faixa.fim + 1,
          ) ?? null);
    } catch {
      throw new IndisponibilidadeException(
        "mural_anexo_armazenamento_indisponivel",
      );
    }
    if (!bytes) throw new NotFoundException();
    return { total, faixa, bytes };
  }

  // --------------------------------------------------------- gestão (RH)

  private async daEmpresa(
    tx: Prisma.TransactionClient,
    publicacaoId: string,
    empresaId: string,
  ) {
    const pub = await tx.muralPublicacao.findFirst({
      where: { id: publicacaoId, empresaId, excluidaEm: null },
    });
    if (!pub) throw new NotFoundException();
    return pub;
  }

  async editar(
    publicacaoId: string,
    dto: { titulo?: unknown; texto?: unknown },
    ctx: PessoasAuditContext,
  ) {
    const empresaId = this.empresaDe(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pub = await this.daEmpresa(tx, publicacaoId, empresaId);
      const novo = recusar(() => conferirEdicao(pub, dto));
      await tx.muralPublicacao.update({
        where: { id: pub.id },
        data: {
          ...(pub.tipo === "comunicado" ? { titulo: novo.titulo } : {}),
          texto: novo.texto,
          editadoEm: new Date(),
        },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "portal_mural_editada",
        "portal_mural",
        pub.id,
        empresaId,
      );
    });
    return this.uma(this.leitorDoRh(ctx), publicacaoId);
  }

  /**
   * T234 (D6) — o Calendário do RH edita o evento do Mural por inteiro:
   * nome, início, término, formato, local e texto (já conferidos pelo
   * calendário). Levar um evento passado para o futuro respeita o teto de
   * eventos futuros, sob a mesma trava da publicação.
   */
  async editarEvento(
    publicacaoId: string,
    dados: {
      titulo: string;
      eventoInicio: Date;
      eventoFim: Date | null;
      eventoFormato: FormatoDoEvento;
      eventoLocal: string | null;
      texto: string | null;
    },
    ctx: PessoasAuditContext,
    limiteDeEventosFuturos: number = LIMITES_DO_MURAL.eventosFuturos,
  ): Promise<void> {
    const empresaId = this.empresaDe(ctx);
    const agora = new Date();
    await this.prisma.$transaction(async (tx) => {
      const pub = await this.daEmpresa(tx, publicacaoId, empresaId);
      if (pub.tipo !== "evento") {
        throw new RecusaDeNegocioException("mural_nao_e_evento");
      }
      const futuroAntes = pub.eventoInicio !== null && pub.eventoInicio > agora;
      if (!futuroAntes && dados.eventoInicio > agora) {
        const trava = `mural_eventos:${empresaId}`;
        await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${trava}))) AS t`;
        const futuros = await tx.muralPublicacao.count({
          where: {
            empresaId,
            tipo: "evento",
            excluidaEm: null,
            eventoInicio: { gt: agora },
          },
        });
        if (
          futuros >=
          Math.min(LIMITES_DO_MURAL.eventosFuturos, limiteDeEventosFuturos)
        ) {
          throw new RecusaDeNegocioException("mural_evento_limite");
        }
      }
      await tx.muralPublicacao.update({
        where: { id: pub.id },
        data: {
          titulo: dados.titulo,
          texto: dados.texto,
          eventoInicio: dados.eventoInicio,
          eventoFim: dados.eventoFim,
          eventoFormato: dados.eventoFormato,
          eventoLocal: dados.eventoLocal,
          editadoEm: agora,
        },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "portal_mural_editada",
        "portal_mural",
        pub.id,
        empresaId,
      );
    });
  }

  async fixar(publicacaoId: string, fixada: boolean, ctx: PessoasAuditContext) {
    const empresaId = this.empresaDe(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pub = await this.daEmpresa(tx, publicacaoId, empresaId);
      await tx.muralPublicacao.update({
        where: { id: pub.id },
        data: { fixadaEm: fixada ? new Date() : null },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        fixada ? "portal_mural_fixada" : "portal_mural_desafixada",
        "portal_mural",
        pub.id,
        empresaId,
      );
    });
    return this.uma(this.leitorDoRh(ctx), publicacaoId);
  }

  async encerrarEnquete(
    publicacaoId: string,
    encerrada: boolean,
    ctx: PessoasAuditContext,
  ) {
    const empresaId = this.empresaDe(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pub = await this.daEmpresa(tx, publicacaoId, empresaId);
      if (pub.tipo !== "enquete") {
        throw new RecusaDeNegocioException("mural_nao_e_enquete");
      }
      const agora = new Date();
      await tx.muralPublicacao.update({
        where: { id: pub.id },
        data: encerrada
          ? { enqueteEncerradaEm: agora }
          : {
              enqueteEncerradaEm: null,
              // Reaberta depois do prazo: fica sem prazo.
              ...(pub.enqueteEncerraEm && pub.enqueteEncerraEm <= agora
                ? { enqueteEncerraEm: null }
                : {}),
            },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        encerrada
          ? "portal_mural_enquete_encerrada"
          : "portal_mural_enquete_reaberta",
        "portal_mural",
        pub.id,
        empresaId,
      );
    });
    return this.uma(this.leitorDoRh(ctx), publicacaoId);
  }

  /**
   * R-12 — sai do mural para todo mundo, com curtidas, comentários,
   * respostas, votos, visualizações e o arquivo. Não dá para desfazer.
   */
  async excluir(publicacaoId: string, ctx: PessoasAuditContext) {
    const empresaId = this.empresaDe(ctx);
    const agora = new Date();
    const chave = await this.prisma.$transaction(async (tx) => {
      const pub = await this.daEmpresa(tx, publicacaoId, empresaId);
      await tx.muralPublicacao.update({
        where: { id: pub.id },
        data: {
          excluidaEm: agora,
          excluidaPorId: ctx.actor.id,
          fixadaEm: null,
        },
      });
      const onde = { publicacaoId: pub.id };
      await tx.muralCurtida.deleteMany({ where: onde });
      await tx.muralVoto.deleteMany({ where: onde });
      await tx.muralPresenca.deleteMany({ where: onde });
      await tx.muralVisualizacao.deleteMany({ where: onde });
      await tx.muralComentario.updateMany({
        where: { ...onde, excluidoEm: null },
        data: { excluidoEm: agora, excluidoPorId: ctx.actor.id },
      });
      let chave: string | null = null;
      if (pub.anexoId) {
        const anexo = await tx.muralAnexo.update({
          where: { id: pub.anexoId },
          data: { removidoEm: agora },
          select: { chave: true },
        });
        chave = anexo.chave;
      }
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "portal_mural_excluida",
        "portal_mural",
        pub.id,
        empresaId,
      );
      return chave;
    });
    if (chave) await this.apagarSemFalhar(chave);
  }

  /** R-13 — quem interagiu (RH): curtiu, comentou, visualizou, presença, voto. */
  async interacoes(publicacaoId: string, ctx: PessoasAuditContext) {
    const empresaId = this.empresaDe(ctx);
    const pub = await this.daEmpresa(this.prisma, publicacaoId, empresaId);
    const onde = { publicacaoId: pub.id };
    const [curtidas, comentarios, visualizacoes, presencas, votos, leituras] =
      await Promise.all([
        this.prisma.muralCurtida.findMany({ where: onde }),
        this.prisma.muralComentario.findMany({
          where: { ...onde, excluidoEm: null },
          select: { autorId: true },
        }),
        this.prisma.muralVisualizacao.findMany({ where: onde }),
        this.prisma.muralPresenca.findMany({ where: onde }),
        pub.tipo === "enquete" && !pub.enqueteAnonima
          ? this.prisma.muralVoto.findMany({
              where: onde,
              select: { usuarioId: true, opcao: { select: { texto: true } } },
            })
          : Promise.resolve([]),
        pub.pedirLeitura
          ? this.prisma.muralLeitura.findMany({ where: onde })
          : Promise.resolve([]),
      ]);
    const ids = new Set<string>([
      ...curtidas.map((c) => c.usuarioId),
      ...comentarios.map((c) => c.autorId),
      ...visualizacoes.map((v) => v.usuarioId),
      ...presencas.map((p) => p.usuarioId),
      ...votos.map((v) => v.usuarioId),
      ...leituras.map((l) => l.usuarioId),
    ]);
    // M-16 — quem do público (conta ativa no Portal hoje) ainda não leu.
    const faltam = pub.pedirLeitura
      ? (await this.contasDoPortal(empresaId))
          .map((c) => c.userId)
          .filter((u) => !leituras.some((l) => l.usuarioId === u))
      : [];
    const nomes = await this.nomesDasContas([...ids, ...faltam]);
    const pessoas = [...ids].map((id) => ({
      ...nomes.get(id)!,
      curtiu: curtidas.some((c) => c.usuarioId === id),
      comentou: comentarios.some((c) => c.autorId === id),
      visualizou: visualizacoes.some((v) => v.usuarioId === id),
      presenca: presencas.find((p) => p.usuarioId === id)?.resposta ?? null,
      votos: votos.filter((v) => v.usuarioId === id).map((v) => v.opcao.texto),
      leituraEm:
        leituras.find((l) => l.usuarioId === id)?.confirmadaEm.toISOString() ??
        null,
    }));
    pessoas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return {
      anonima: pub.tipo === "enquete" ? pub.enqueteAnonima : null,
      pessoas: pessoas.map(({ usuarioId: _u, ...resto }) => resto),
      leitura: pub.pedirLeitura,
      naoConfirmaram: faltam
        .map((u) => ({ nome: nomes.get(u)?.nome ?? "Pessoa" }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
  }

  // --------------------------------------------------------- interações

  private async visivel(leitor: LeitorDoMural, publicacaoId: string) {
    return this.daEmpresa(this.prisma, publicacaoId, leitor.empresaId);
  }

  /**
   * M-16 — "Li e estou ciente": uma vez por pessoa (chave primária
   * composta; repetir ou a corrida não duplicam) e não se desfaz. Só onde o
   * RH pediu a confirmação; a trilha registra a primeira (só ids).
   */
  async confirmarLeitura(
    leitor: LeitorDoMural,
    publicacaoId: string,
    ctx: PessoasAuditContext,
  ) {
    if (!leitor.votante) throw new ForbiddenException();
    const pub = await this.visivel(leitor, publicacaoId);
    if (!pub.pedirLeitura) {
      throw new RecusaDeNegocioException("mural_leitura_nao_pedida");
    }
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.muralLeitura.createMany({
        data: [{ publicacaoId: pub.id, usuarioId: leitor.usuarioId }],
        skipDuplicates: true,
      });
      if (r.count === 1) {
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "portal_mural_leitura_confirmada",
          "portal_mural",
          pub.id,
          leitor.empresaId,
        );
      }
    });
    return this.uma(leitor, publicacaoId);
  }

  async curtir(leitor: LeitorDoMural, publicacaoId: string) {
    const pub = await this.visivel(leitor, publicacaoId);
    const chave = {
      publicacaoId_usuarioId: {
        publicacaoId: pub.id,
        usuarioId: leitor.usuarioId,
      },
    };
    const existe = await this.prisma.muralCurtida.findUnique({ where: chave });
    if (existe) {
      await this.prisma.muralCurtida.deleteMany({
        where: { publicacaoId: pub.id, usuarioId: leitor.usuarioId },
      });
    } else {
      await this.prisma.muralCurtida.createMany({
        data: [{ publicacaoId: pub.id, usuarioId: leitor.usuarioId }],
        skipDuplicates: true,
      });
    }
    const total = await this.prisma.muralCurtida.count({
      where: { publicacaoId: pub.id },
    });
    const ultimas = await this.prisma.muralCurtida.findMany({
      where: { publicacaoId: pub.id },
      orderBy: { criadoEm: "desc" },
      take: 3,
      select: { usuarioId: true },
    });
    const nomes = await this.nomesDasContas(ultimas.map((u) => u.usuarioId));
    return {
      total,
      euCurti: !existe,
      recentes: ultimas.map((u) => ({
        nome: nomes.get(u.usuarioId)?.nome ?? "Pessoa",
      })),
    };
  }

  async comentarios(leitor: LeitorDoMural, publicacaoId: string) {
    const pub = await this.visivel(leitor, publicacaoId);
    const linhas = await this.prisma.muralComentario.findMany({
      where: { publicacaoId: pub.id, excluidoEm: null },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      take: 500,
    });
    const nomes = await this.nomesDasContas(linhas.map((l) => l.autorId));
    return linhas.map((l) => this.comentarioProjetado(leitor, l, nomes));
  }

  private comentarioProjetado(
    leitor: LeitorDoMural,
    l: {
      id: string;
      autorId: string;
      texto: string;
      criadoEm: Date;
      editadoEm: Date | null;
    },
    nomes: Map<string, { nome: string; papel: string }>,
  ) {
    const autor = nomes.get(l.autorId);
    return {
      id: l.id,
      texto: l.texto,
      criadoEm: l.criadoEm.toISOString(),
      editado: l.editadoEm !== null,
      autor: { nome: autor?.nome ?? "Pessoa", papel: autor?.papel ?? "" },
      meu: l.autorId === leitor.usuarioId,
      podeEditar: podeEditarComentario(l, leitor.usuarioId),
      podeExcluir: podeExcluirComentario(l, leitor.usuarioId, leitor.moderador),
    };
  }

  async comentar(leitor: LeitorDoMural, publicacaoId: string, texto: unknown) {
    const pub = await this.visivel(leitor, publicacaoId);
    const conferido = recusar(() => conferirComentario(texto));
    const criado = await this.prisma.muralComentario.create({
      data: {
        publicacaoId: pub.id,
        autorId: leitor.usuarioId,
        texto: conferido,
      },
    });
    const nomes = await this.nomesDasContas([leitor.usuarioId]);
    return this.comentarioProjetado(leitor, criado, nomes);
  }

  private async comentarioVisivel(leitor: LeitorDoMural, comentarioId: string) {
    const c = await this.prisma.muralComentario.findFirst({
      where: {
        id: comentarioId,
        excluidoEm: null,
        publicacao: { empresaId: leitor.empresaId, excluidaEm: null },
      },
    });
    if (!c) throw new NotFoundException();
    return c;
  }

  async editarComentario(
    leitor: LeitorDoMural,
    comentarioId: string,
    texto: unknown,
  ) {
    const c = await this.comentarioVisivel(leitor, comentarioId);
    // D4 — só quem escreveu edita (nem o RH edita o de outra pessoa).
    if (!podeEditarComentario(c, leitor.usuarioId)) {
      throw new ForbiddenException();
    }
    const conferido = recusar(() => conferirComentario(texto));
    const novo = await this.prisma.muralComentario.update({
      where: { id: c.id },
      data: { texto: conferido, editadoEm: new Date() },
    });
    const nomes = await this.nomesDasContas([c.autorId]);
    return this.comentarioProjetado(leitor, novo, nomes);
  }

  async excluirComentario(
    leitor: LeitorDoMural,
    comentarioId: string,
    ctx: PessoasAuditContext,
  ) {
    const c = await this.comentarioVisivel(leitor, comentarioId);
    if (!podeExcluirComentario(c, leitor.usuarioId, leitor.moderador)) {
      throw new ForbiddenException();
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.muralComentario.update({
        where: { id: c.id },
        data: { excluidoEm: new Date(), excluidoPorId: leitor.usuarioId },
      });
      // D4 — a moderação (comentário de outra pessoa) fica na trilha.
      if (c.autorId !== leitor.usuarioId) {
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "portal_mural_comentario_moderado",
          "portal_mural",
          c.id,
          leitor.empresaId,
        );
      }
    });
  }

  async votar(leitor: LeitorDoMural, publicacaoId: string, opcaoIds: unknown) {
    if (!leitor.votante) throw new ForbiddenException();
    try {
      await this.votarNaTransacao(leitor, publicacaoId, opcaoIds);
    } catch (e) {
      // Corrida que escapou da trava (não deveria): recusa, nunca 500.
      if (ehUnicidade(e)) throw new ConflictException();
      throw e;
    }
    return this.uma(leitor, publicacaoId);
  }

  private async votarNaTransacao(
    leitor: LeitorDoMural,
    publicacaoId: string,
    opcaoIds: unknown,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Dois votos ao mesmo tempo saem um depois do outro: a linha da
      // publicação fica travada até o fim da transação.
      await tx.$queryRaw`SELECT id FROM mural_publicacao WHERE id = ${publicacaoId} FOR UPDATE`;
      const pub = await tx.muralPublicacao.findFirst({
        where: {
          id: publicacaoId,
          empresaId: leitor.empresaId,
          excluidaEm: null,
        },
        include: { opcoes: { select: { id: true } } },
      });
      if (!pub) throw new NotFoundException();
      if (pub.tipo !== "enquete") {
        throw new RecusaDeNegocioException("mural_nao_e_enquete");
      }
      const escolhidas = recusar(() =>
        conferirVoto(
          { ...pub, opcaoIds: pub.opcoes.map((o) => o.id) },
          opcaoIds,
          new Date(),
        ),
      );
      await tx.muralVoto.deleteMany({
        where: { publicacaoId: pub.id, usuarioId: leitor.usuarioId },
      });
      if (escolhidas.length > 0) {
        await tx.muralVoto.createMany({
          data: escolhidas.map((opcaoId) => ({
            publicacaoId: pub.id,
            opcaoId,
            usuarioId: leitor.usuarioId,
          })),
        });
      }
    });
  }

  async responderPresenca(
    leitor: LeitorDoMural,
    publicacaoId: string,
    resposta: RespostaDePresenca | null,
  ) {
    if (!leitor.votante) throw new ForbiddenException();
    const pub = await this.visivel(leitor, publicacaoId);
    if (pub.tipo !== "evento" || !pub.eventoInicio) {
      throw new RecusaDeNegocioException("mural_nao_e_evento");
    }
    if (eventoAconteceu(pub.eventoInicio, pub.eventoFim, new Date())) {
      throw new RecusaDeNegocioException("mural_evento_aconteceu");
    }
    if (resposta === null) {
      await this.prisma.muralPresenca.deleteMany({
        where: { publicacaoId: pub.id, usuarioId: leitor.usuarioId },
      });
    } else {
      await this.prisma.muralPresenca.upsert({
        where: {
          publicacaoId_usuarioId: {
            publicacaoId: pub.id,
            usuarioId: leitor.usuarioId,
          },
        },
        create: { publicacaoId: pub.id, usuarioId: leitor.usuarioId, resposta },
        update: { resposta, respondidoEm: new Date() },
      });
    }
    return this.uma(leitor, publicacaoId);
  }

  /** R-16 — uma visualização por conta, só nas publicações da empresa. */
  async visualizar(leitor: LeitorDoMural, ids: readonly string[]) {
    const validos = await this.prisma.muralPublicacao.findMany({
      where: {
        id: { in: [...new Set(ids)].slice(0, 50) },
        empresaId: leitor.empresaId,
        excluidaEm: null,
      },
      select: { id: true },
    });
    if (validos.length === 0) return;
    await this.prisma.muralVisualizacao.createMany({
      data: validos.map((v) => ({
        publicacaoId: v.id,
        usuarioId: leitor.usuarioId,
      })),
      skipDuplicates: true,
    });
  }

  /** R-19 — publicações novas desde a última visita (até 99). */
  async novidades(leitor: LeitorDoMural) {
    const visita = await this.prisma.muralVisita.findUnique({
      where: {
        usuarioId_empresaId: {
          usuarioId: leitor.usuarioId,
          empresaId: leitor.empresaId,
        },
      },
    });
    const novas = await this.prisma.muralPublicacao.count({
      where: {
        empresaId: leitor.empresaId,
        excluidaEm: null,
        ...(visita ? { criadoEm: { gt: visita.vistoEm } } : {}),
      },
      take: 99,
    });
    return { novas };
  }

  async marcarVisita(leitor: LeitorDoMural) {
    const agora = new Date();
    await this.prisma.muralVisita.upsert({
      where: {
        usuarioId_empresaId: {
          usuarioId: leitor.usuarioId,
          empresaId: leitor.empresaId,
        },
      },
      create: {
        usuarioId: leitor.usuarioId,
        empresaId: leitor.empresaId,
        vistoEm: agora,
      },
      update: { vistoEm: agora },
    });
  }

  // ------------------------------------------------- eventos e calendário

  /** R-18 — os próximos eventos (de hoje em diante, ainda não acontecidos). */
  async proximosEventos(leitor: LeitorDoMural, limite = 4) {
    const agora = new Date();
    const linhas = await this.prisma.muralPublicacao.findMany({
      where: {
        empresaId: leitor.empresaId,
        tipo: "evento",
        excluidaEm: null,
        eventoInicio: { gte: new Date(agora.getTime() - 24 * 3600 * 1000) },
      },
      orderBy: [{ eventoInicio: "asc" }, { id: "asc" }],
      take: limite + 10,
      select: {
        id: true,
        titulo: true,
        eventoInicio: true,
        eventoFim: true,
        eventoFormato: true,
        eventoLocal: true,
        presencas: {
          where: { usuarioId: leitor.usuarioId },
          select: { resposta: true },
        },
      },
    });
    return linhas
      .filter((l) => !eventoAconteceu(l.eventoInicio!, l.eventoFim, agora))
      .slice(0, limite)
      .map((l) => ({
        id: l.id,
        titulo: l.titulo ?? "",
        inicio: l.eventoInicio!.toISOString(),
        fim: l.eventoFim?.toISOString() ?? null,
        formato: l.eventoFormato ?? "local",
        local: l.eventoLocal,
        vou: l.presencas[0]?.resposta === "vou",
      }));
  }

  /** Os eventos de um intervalo de instantes (calendário do Portal). */
  async eventosEntre(empresaId: string, de: Date, ate: Date) {
    const linhas = await this.prisma.muralPublicacao.findMany({
      where: {
        empresaId,
        tipo: "evento",
        excluidaEm: null,
        eventoInicio: { gte: de, lt: ate },
      },
      orderBy: [{ eventoInicio: "asc" }, { id: "asc" }],
      take: 100,
      select: {
        id: true,
        titulo: true,
        eventoInicio: true,
        eventoFim: true,
        eventoFormato: true,
        eventoLocal: true,
      },
    });
    return linhas.map((l) => ({
      id: l.id,
      titulo: l.titulo ?? "",
      inicio: l.eventoInicio!.toISOString(),
      fim: l.eventoFim?.toISOString() ?? null,
      formato: l.eventoFormato ?? "local",
      local: l.eventoLocal,
    }));
  }

  // ---------------------------------------------------- imagem fixada

  async imagemFixada(empresaId: string) {
    const i = await this.prisma.muralImagemFixada.findUnique({
      where: { empresaId },
      select: { link: true, atualizadoEm: true, formato: true },
    });
    return {
      imagem: i
        ? {
            link: i.link,
            atualizadoEm: i.atualizadoEm.toISOString(),
            formato: i.formato,
          }
        : null,
    };
  }

  async arquivoDaImagemFixada(
    empresaId: string,
    range?: string,
  ): Promise<ArquivoParaEntregar> {
    const i = await this.prisma.muralImagemFixada.findUnique({
      where: { empresaId },
      select: { chave: true, formato: true, tamanhoBytes: true },
    });
    if (!i) throw new NotFoundException();
    return {
      ...(await this.lerParaEntregar(i.chave, i.tamanhoBytes, range)),
      tipo: TIPO_DO_FORMATO[i.formato as FormatoDoMural],
    };
  }

  async enviarImagemFixada(arquivo: ArquivoEnviado, ctx: PessoasAuditContext) {
    const empresaId = this.empresaDe(ctx);
    const conferido = recusar(() =>
      conferirAnexo(arquivo, FORMATOS_DA_IMAGEM_FIXADA),
    );
    await this.verificar(arquivo.bytes);
    const chave = chaveDaImagemFixada(empresaId, randomUUID());
    await this.gravar(chave, arquivo.bytes, conferido.formato);
    let anterior: string | null = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        const atual = await tx.muralImagemFixada.findUnique({
          where: { empresaId },
          select: { chave: true },
        });
        anterior = atual?.chave ?? null;
        await tx.muralImagemFixada.upsert({
          where: { empresaId },
          create: {
            empresaId,
            chave,
            formato: conferido.formato,
            tamanhoBytes: conferido.tamanhoBytes,
            atualizadoPorId: ctx.actor.id,
          },
          update: {
            chave,
            formato: conferido.formato,
            tamanhoBytes: conferido.tamanhoBytes,
            atualizadoPorId: ctx.actor.id,
            atualizadoEm: new Date(),
          },
        });
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "portal_mural_imagem_alterada",
          "portal_mural",
          empresaId,
          empresaId,
        );
      });
    } catch (e) {
      await this.apagarSemFalhar(chave);
      throw e;
    }
    if (anterior) await this.apagarSemFalhar(anterior);
    return this.imagemFixada(empresaId);
  }

  async linkDaImagemFixada(link: unknown, ctx: PessoasAuditContext) {
    const empresaId = this.empresaDe(ctx);
    const conferido = recusar(() => conferirLink(link));
    await this.prisma.$transaction(async (tx) => {
      const atual = await tx.muralImagemFixada.findUnique({
        where: { empresaId },
        select: { empresaId: true },
      });
      if (!atual) throw new NotFoundException();
      await tx.muralImagemFixada.update({
        where: { empresaId },
        data: { link: conferido, atualizadoPorId: ctx.actor.id },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "portal_mural_imagem_alterada",
        "portal_mural",
        empresaId,
        empresaId,
      );
    });
    return this.imagemFixada(empresaId);
  }

  async removerImagemFixada(ctx: PessoasAuditContext) {
    const empresaId = this.empresaDe(ctx);
    const chave = await this.prisma.$transaction(async (tx) => {
      const atual = await tx.muralImagemFixada.findUnique({
        where: { empresaId },
        select: { chave: true },
      });
      if (!atual) throw new NotFoundException();
      await tx.muralImagemFixada.delete({ where: { empresaId } });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "portal_mural_imagem_removida",
        "portal_mural",
        empresaId,
        empresaId,
      );
      return atual.chave;
    });
    await this.apagarSemFalhar(chave);
  }

  // ------------------------------------------------------------- apoio

  leitorDoRh(ctx: PessoasAuditContext): LeitorDoMural {
    return {
      usuarioId: ctx.actor.id,
      empresaId: this.empresaDe(ctx),
      moderador: true,
      votante: false,
    };
  }

  private empresaDe(ctx: PessoasAuditContext): string {
    if (!ctx.actor.companyId) throw new ForbiddenException();
    return ctx.actor.companyId;
  }

  /** Nome e papel de cada conta, para comentários e "quem interagiu". */
  private async nomesDasContas(ids: string[]) {
    const unicos = [...new Set(ids)];
    const [contas, ligacoes] = await Promise.all([
      this.prisma.accessUser.findMany({
        where: { id: { in: unicos } },
        select: { id: true, role: true, nomeExibicao: true },
      }),
      this.prisma.accessUserColaborador.findMany({
        where: { userId: { in: unicos } },
        orderBy: { vigenciaInicio: "desc" },
        select: { userId: true, colaborador: { select: { nome: true } } },
      }),
    ]);
    const mapa = new Map<
      string,
      { usuarioId: string; nome: string; papel: string }
    >();
    for (const id of unicos) {
      const conta = contas.find((c) => c.id === id);
      const pessoa = ligacoes.find((l) => l.userId === id)?.colaborador.nome;
      const colaborador = conta?.role === "colaborador";
      mapa.set(id, {
        usuarioId: id,
        nome:
          (colaborador ? pessoa : (conta?.nomeExibicao ?? pessoa)) ??
          (colaborador ? "Colaborador" : "Equipe de RH"),
        papel: colaborador
          ? "Colaborador"
          : conta?.role === "gestor"
            ? "Gestor"
            : "Equipe de RH",
      });
    }
    return mapa;
  }

  private async verificar(bytes: Buffer): Promise<void> {
    let resultado: Awaited<ReturnType<VerificadorDeArquivos["verificar"]>>;
    try {
      resultado = await this.verificador.verificar(bytes);
    } catch (e) {
      // T237 — sem antivírus em uso: passa sem verificação.
      if (!semAntivirusEmUso(e)) {
        throw new IndisponibilidadeException(
          "mural_anexo_verificacao_indisponivel",
        );
      }
      resultado = "aprovado";
    }
    if (resultado !== "aprovado") {
      throw new RecusaDeNegocioException("mural_anexo_reprovado_antivirus");
    }
  }

  private async gravar(chave: string, bytes: Buffer, formato: FormatoDoMural) {
    try {
      await this.armazenamento.gravar(chave, bytes, TIPO_DO_FORMATO[formato]);
    } catch {
      await this.apagarSemFalhar(chave);
      throw new IndisponibilidadeException(
        "mural_anexo_armazenamento_indisponivel",
      );
    }
  }

  private async ler(chave: string): Promise<Buffer> {
    let bytes: Buffer | null;
    try {
      bytes = await this.armazenamento.ler(chave);
    } catch {
      throw new IndisponibilidadeException(
        "mural_anexo_armazenamento_indisponivel",
      );
    }
    if (!bytes) throw new NotFoundException();
    return bytes;
  }

  private async apagarSemFalhar(chave: string): Promise<void> {
    try {
      await this.armazenamento.apagar(chave);
    } catch {
      // A linha já está marcada como removida; o objeto fica no
      // armazenamento sem uso (a limpeza periódica cobre só os anexos
      // nunca publicados).
      this.logger.warn("Objeto do mural não apagado do armazenamento.");
    }
  }
}

/** A prévia do e-mail do mural (M-09): assunto, título e parágrafos. */
function previaDoEmail(
  pub: {
    tipo: TipoDaPublicacao;
    titulo: string | null;
    texto: string | null;
    eventoInicio: Date | null;
    eventoLocal: string | null;
    eventoFormato: string | null;
  },
  empresa: string,
): { assunto: string; titulo: string; paragrafos: string[] } {
  const trecho = trechoParaEmail(pub.texto);
  if (pub.tipo === "evento") {
    const titulo = pub.titulo ?? "Evento";
    const quando = pub.eventoInicio
      ? new Intl.DateTimeFormat("pt-BR", {
          timeZone: "America/Sao_Paulo",
          dateStyle: "full",
          timeStyle: "short",
        }).format(pub.eventoInicio)
      : null;
    const onde =
      pub.eventoFormato === "online"
        ? `Online${pub.eventoLocal ? ` · ${pub.eventoLocal}` : ""}`
        : pub.eventoLocal;
    return {
      assunto: `Novo evento: ${titulo}`,
      titulo,
      paragrafos: [
        `A ${empresa} publicou um evento no mural do Portal.`,
        ...(quando ? [`Quando: ${quando}.`] : []),
        ...(onde ? [`Onde: ${onde}.`] : []),
        ...(trecho ? [trecho] : []),
        "Responda sua presença pelo Portal.",
      ],
    };
  }
  if (pub.tipo === "enquete") {
    const titulo = pub.titulo ?? "Enquete";
    return {
      assunto: `Nova enquete: ${titulo}`,
      titulo,
      paragrafos: [
        `A ${empresa} quer ouvir o time no mural do Portal.`,
        ...(trecho ? [trecho] : []),
        "Vote pelo Portal.",
      ],
    };
  }
  const titulo = pub.titulo ?? "Novo comunicado";
  return {
    assunto: pub.titulo ? `Novo comunicado: ${pub.titulo}` : "Novo comunicado",
    titulo,
    paragrafos: [
      `A ${empresa} publicou um comunicado no mural do Portal.`,
      ...(trecho ? [trecho] : []),
    ],
  };
}
