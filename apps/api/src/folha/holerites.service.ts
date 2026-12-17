import { createHash } from "node:crypto";
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  Prisma,
  type AuditAction,
  type SituacaoHolerite,
  type TipoHolerite,
} from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { PrismaService } from "../database/prisma.service";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import { AvisoDeHoleriteService } from "../pessoas/documentos-colaborador/aviso-de-holerite.service";
import { nomeOriginalDoCabecalho } from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import { DocumentoColaboradorService } from "../pessoas/documentos-colaborador/documento-colaborador.service";
import {
  VERIFICADOR_DE_ARQUIVOS,
  semAntivirusEmUso,
  type VerificadorDeArquivos,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import type { ArmazenamentoDeObjetos } from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import { PortalConvitesService } from "../portal/portal-convites.service";
import type { SituacaoNoPortal } from "../portal/regras-portal";
import { FolhaService } from "./folha.service";
import {
  RecusaDaFolhaException,
  recusarCamposDaFolha,
} from "./recusa-da-folha";
import { inicioDaCompetencia, type Competencia } from "./regras-folha";
import {
  ARQUIVOS_POR_ENVIO,
  HOLERITE_LIMITE_BYTES,
  ITENS_POR_PEDIDO,
  PUBLICACOES_POR_PEDIDO,
  TIPOS_DE_HOLERITE,
  chaveDoHolerite,
  PAGINA_DE_VARIAS_PESSOAS,
  type TotaisComparados,
  diferencaParaAFolha,
  leituraValida,
  nomeDoArquivoDeHolerite,
  pareceUmPdf,
  recebeHolerite,
  type LeituraDoHolerite,
} from "./regras-holerites";

type Ctx = PessoasAuditContext;
type Db = Prisma.TransactionClient;
type Corpo = Record<string, unknown>;

const TRANSACAO = { timeout: 60_000, maxWait: 10_000 } as const;
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Um envio interrompido há mais tempo que isto é limpo no próximo. */
const ENVIO_PARADO_MS = 15 * 60_000;
const EM_CONFERENCIA: SituacaoHolerite[] = ["em_conferencia", "conferido"];

export interface HoleriteApi {
  id: string;
  colaboradorId: string | null;
  tipo: TipoHolerite;
  origem: "contabilidade" | "individual";
  situacao: SituacaoHolerite;
  versao: number | null;
  arquivoOrigem: string;
  paginas: number[];
  leitura: LeituraDoHolerite;
  /** O líquido do PDF difere do da folha (só o mensal). */
  diferenca: boolean;
  conferidoComDiferenca: boolean;
  conferidoEm: string | null;
  publicadoEm: string | null;
  pedirConfirmacao: boolean;
  vistoEm: string | null;
  confirmadoEm: string | null;
  encerradoEm: string | null;
  motivo: string | null;
  enviadoEm: string;
}

export interface PessoaDosHoleritesApi {
  colaboradorId: string;
  nome: string;
  matricula: string | null;
  /** Nulo: fora da folha deste mês. */
  folhaPessoaId: string | null;
  tipoVinculo: string | null;
  recebe: boolean;
  proventos: number | null;
  descontos: number | null;
  liquido: number | null;
  portal: SituacaoNoPortal | "indisponivel";
}

export interface HoleritesDaFolhaApi {
  competencia: Competencia;
  permissoes: { operar: boolean };
  pessoas: PessoaDosHoleritesApi[];
  holerites: HoleriteApi[];
  /** Enviados pela ficha (Documentos), fora deste fluxo. */
  pelaFicha: { colaboradorId: string; tipo: TipoHolerite; em: string }[];
  envios: {
    id: string;
    em: string;
    tipo: TipoHolerite;
    origem: string;
    paginas: number;
    arquivos: { nome: string; impressao: string }[];
  }[];
}

export interface CadastroParaLeituraApi {
  competencia: Competencia;
  cnpj: string | null;
  pessoas: {
    colaboradorId: string;
    nome: string;
    cpf: string | null;
    matriculas: string[];
    naFolha: boolean;
  }[];
}

interface ArquivoDoEnvio {
  nome: string;
  paginas: number;
  tamanho: number;
  impressao: string;
}

/**
 * T258 (entrega 7) — holerites da competência (P-47 a P-52). O navegador do
 * RH lê e separa o PDF da contabilidade; aqui chega um PDF por pessoa, com a
 * leitura resumida. Nada chega à pessoa antes da conferência e da
 * publicação, que copia o PDF para o documento dela (o mesmo da ficha e do
 * Portal). O Evolli não gera holerite.
 *
 * RH, DP e o master técnico operam e abrem os PDFs; o financeiro vê só a
 * situação e os valores que a folha já mostra. A trilha leva só ids.
 */
@Injectable()
export class HoleritesService {
  private readonly logger = new Logger("Holerites");

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly folha: FolhaService,
    private readonly documentos: DocumentoColaboradorService,
    private readonly avisos: AvisoDeHoleriteService,
    private readonly convites: PortalConvitesService,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
    @Inject(VERIFICADOR_DE_ARQUIVOS)
    private readonly verificador: VerificadorDeArquivos,
  ) {}

  // ---------------------------------------------------------- contexto

  private empresa(ctx: Ctx): string {
    if (ctx.actor.companyId === null) throw new NotFoundException();
    return ctx.actor.companyId;
  }

  private podeOperar(ctx: Ctx): boolean {
    return ["rh", "dp", "master_tecnico"].includes(ctx.actor.role);
  }

  private async trilha(
    db: Db | null,
    ctx: Ctx,
    empresaId: string,
    action: AuditAction,
    resourceId: string | null,
  ): Promise<void> {
    const evento = {
      actorType: "user" as const,
      actorUserId: ctx.actor.id,
      actorRole: ctx.actor.role,
      companyId: empresaId,
      action,
      resource: "folha_holerite" as const,
      resourceId,
      ip: ctx.metadata.ip,
      userAgent: ctx.metadata.userAgent,
      result: "success" as const,
      requestId: ctx.metadata.requestId,
    };
    if (db) await this.audit.record(evento, db);
    else await this.audit.recordOrThrow(evento);
  }

  /** Uma mudança por vez na competência (versões e um por pessoa). */
  private async travar(tx: Db, empresaId: string, c: Competencia) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`holerites:${empresaId}:${c}`}))`;
  }

  private ids(v: unknown, maximo = ITENS_POR_PEDIDO): string[] {
    if (
      !Array.isArray(v) ||
      v.length === 0 ||
      v.length > maximo ||
      !v.every((x) => typeof x === "string" && UUID_V4.test(x))
    ) {
      recusarCamposDaFolha([{ campo: "ids", motivo: "invalido" }]);
    }
    return [...new Set(v as string[])];
  }

  private motivo(v: unknown, obrigatorio: boolean): string | null {
    if (v !== undefined && v !== null && typeof v !== "string")
      recusarCamposDaFolha([{ campo: "motivo", motivo: "invalido" }]);
    const t = ((v as string | null | undefined) ?? "").trim();
    if (t === "") {
      if (obrigatorio)
        recusarCamposDaFolha([{ campo: "motivo", motivo: "obrigatorio" }]);
      return null;
    }
    if (t.length > 300)
      recusarCamposDaFolha([{ campo: "motivo", motivo: "fora_do_limite" }]);
    return t;
  }

  // ---------------------------------------------------------- leitura

  async lista(folhaId: string, ctx: Ctx): Promise<HoleritesDaFolhaApi> {
    const empresaId = this.empresa(ctx);
    const { c, pessoas: naFolha } = await this.folha.pessoasDosHolerites(
      folhaId,
      ctx,
    );
    const competencia = inicioDaCompetencia(c);
    const [linhas, envios, docs] = await Promise.all([
      this.prisma.holerite.findMany({
        where: {
          empresaId,
          competencia,
          guardado: true,
          // O removido só aparece no histórico de versões da pessoa.
          OR: [
            { situacao: { not: "descartado" } },
            { colaboradorId: { not: null } },
          ],
        },
        include: {
          acoes: { orderBy: { em: "asc" }, select: { acao: true, em: true } },
          colaborador: {
            select: {
              nome: true,
              vinculos: {
                where: { empresaId },
                select: { matricula: true },
                orderBy: { dataAdmissao: "desc" },
                take: 1,
              },
            },
          },
        },
        orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      }),
      this.prisma.holeriteEnvio.findMany({
        // O envio que não guardou nada não conta nem vira "já enviado".
        where: {
          empresaId,
          competencia,
          holerites: { some: { guardado: true } },
        },
        orderBy: { criadoEm: "desc" },
        take: 200,
      }),
      this.prisma.documentoColaborador.findMany({
        where: {
          empresaId,
          competencia,
          categoria: "holerite",
          removidoEm: null,
          holerites: { none: {} },
        },
        select: {
          colaboradorId: true,
          tipoHolerite: true,
          criadoEm: true,
          colaborador: { select: { nome: true } },
        },
      }),
    ]);

    const pessoas = new Map<string, PessoaDosHoleritesApi>();
    for (const p of naFolha) {
      const ja = pessoas.get(p.colaboradorId);
      // Dois vínculos na mesma folha: cada um tem o seu líquido e o PDF não
      // diz de qual é. Sem comparação automática.
      pessoas.set(p.colaboradorId, {
        colaboradorId: p.colaboradorId,
        nome: p.nome,
        matricula: ja?.matricula ?? p.matricula,
        folhaPessoaId: ja?.folhaPessoaId ?? p.folhaPessoaId,
        tipoVinculo: ja?.tipoVinculo ?? p.tipoVinculo,
        recebe: (ja?.recebe ?? false) || recebeHolerite(p.tipoVinculo),
        proventos: ja ? null : p.totais.proventos,
        descontos: ja ? null : p.totais.descontos,
        liquido: ja ? null : p.totais.liquido,
        portal: "indisponivel",
      });
    }
    const deFora = (id: string, nome: string, matricula: string | null) => {
      if (pessoas.has(id)) return;
      pessoas.set(id, {
        colaboradorId: id,
        nome,
        matricula,
        folhaPessoaId: null,
        tipoVinculo: null,
        recebe: true,
        proventos: null,
        descontos: null,
        liquido: null,
        portal: "indisponivel",
      });
    };
    for (const h of linhas) {
      if (!h.colaboradorId || !h.colaborador) continue;
      deFora(
        h.colaboradorId,
        h.colaborador.nome,
        h.colaborador.vinculos[0]?.matricula ?? null,
      );
    }
    for (const d of docs) deFora(d.colaboradorId, d.colaborador.nome, null);
    const situacoes = await this.convites.situacoesDe(empresaId, [
      ...pessoas.keys(),
    ]);
    for (const p of pessoas.values())
      p.portal = situacoes.get(p.colaboradorId) ?? "indisponivel";

    await this.trilha(
      null,
      ctx,
      empresaId,
      "folha_holerite_consultado",
      folhaId,
    );
    return {
      competencia: c,
      permissoes: { operar: this.podeOperar(ctx) },
      pessoas: [...pessoas.values()].sort((a, b) =>
        a.nome.localeCompare(b.nome, "pt-BR"),
      ),
      holerites: linhas.map((h) => {
        const leitura = h.leitura as unknown as LeituraDoHolerite;
        const daFolha = h.colaboradorId
          ? (pessoas.get(h.colaboradorId) ?? null)
          : null;
        const quando = (acao: "abriu" | "confirmou") =>
          h.acoes.find((a) => a.acao === acao)?.em.toISOString() ?? null;
        return {
          id: h.id,
          colaboradorId: h.colaboradorId,
          tipo: h.tipo,
          origem: h.origem,
          situacao: h.situacao,
          versao: h.versao,
          arquivoOrigem: h.arquivoOrigem,
          paginas: h.paginas,
          leitura,
          diferenca: diferencaParaAFolha(h.tipo, leitura, daFolha),
          conferidoComDiferenca: h.conferidoComDiferenca,
          conferidoEm: h.conferidoEm?.toISOString() ?? null,
          publicadoEm: h.publicadoEm?.toISOString() ?? null,
          pedirConfirmacao: h.pedirConfirmacao,
          vistoEm: quando("abriu"),
          confirmadoEm: quando("confirmou"),
          encerradoEm: h.encerradoEm?.toISOString() ?? null,
          motivo: h.motivo,
          enviadoEm: h.criadoEm.toISOString(),
        };
      }),
      pelaFicha: docs.map((d) => ({
        colaboradorId: d.colaboradorId,
        tipo: d.tipoHolerite ?? "mensal",
        em: d.criadoEm.toISOString(),
      })),
      envios: envios.map((e) => ({
        id: e.id,
        em: e.criadoEm.toISOString(),
        tipo: e.tipo,
        origem: e.origem,
        paginas: e.paginasTotal,
        arquivos: (e.arquivos as unknown as ArquivoDoEnvio[]).map((a) => ({
          nome: a.nome,
          impressao: a.impressao,
        })),
      })),
    };
  }

  /**
   * O cadastro para o navegador reconhecer de quem é cada página (nome, CPF
   * e matrícula). Só quem opera; a consulta fica na trilha.
   */
  async cadastro(folhaId: string, ctx: Ctx): Promise<CadastroParaLeituraApi> {
    const { empresaId } = await this.daFolha(folhaId, ctx);
    const { c, pessoas: naFolha } = await this.folha.pessoasDosHolerites(
      folhaId,
      ctx,
    );
    const [empresa, vinculos, perfis] = await Promise.all([
      this.prisma.empresa.findUniqueOrThrow({
        where: { id: empresaId },
        select: { cnpj: true },
      }),
      this.prisma.vinculoFuncional.findMany({
        where: { empresaId, situacao: { in: ["ativo", "encerrado"] } },
        select: {
          colaboradorId: true,
          matricula: true,
          colaborador: { select: { nome: true } },
        },
      }),
      this.prisma.perfilPessoalColaborador.findMany({
        where: { empresaId, cpf: { not: null } },
        select: { colaboradorId: true, cpf: true },
      }),
    ]);
    const cpfs = new Map(perfis.map((p) => [p.colaboradorId, p.cpf]));
    const dentro = new Set(naFolha.map((p) => p.colaboradorId));
    const mapa = new Map<string, CadastroParaLeituraApi["pessoas"][number]>();
    for (const v of vinculos) {
      const p = mapa.get(v.colaboradorId) ?? {
        colaboradorId: v.colaboradorId,
        nome: v.colaborador.nome,
        cpf: cpfs.get(v.colaboradorId) ?? null,
        matriculas: [],
        naFolha: dentro.has(v.colaboradorId),
      };
      if (v.matricula && !p.matriculas.includes(v.matricula))
        p.matriculas.push(v.matricula);
      mapa.set(v.colaboradorId, p);
    }
    await this.trilha(
      null,
      ctx,
      empresaId,
      "folha_holerite_consultado",
      folhaId,
    );
    return { competencia: c, cnpj: empresa.cnpj, pessoas: [...mapa.values()] };
  }

  async arquivo(
    folhaId: string,
    holeriteId: string,
    ctx: Ctx,
  ): Promise<{ nome: string; bytes: Buffer }> {
    const { empresaId, c } = await this.daFolha(folhaId, ctx);
    const h = await this.prisma.holerite.findFirst({
      where: {
        id: holeriteId,
        empresaId,
        competencia: inicioDaCompetencia(c),
        guardado: true,
      },
    });
    if (!h) throw new NotFoundException();
    const bytes = await this.ler(h.chave);
    if (!bytes) throw new RecusaDaFolhaException("holerite_sem_arquivo");
    await this.trilha(null, ctx, empresaId, "folha_holerite_consultado", h.id);
    return { nome: nomeDoArquivoDeHolerite(h.tipo, c), bytes };
  }

  // ------------------------------------------------------------ envio

  async iniciarEnvio(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ envioId: string }> {
    const { empresaId, c } = await this.daFolha(folhaId, ctx);
    const tipo = corpo.tipo as TipoHolerite;
    const origem = corpo.origem;
    const arquivos = corpo.arquivos;
    if (!TIPOS_DE_HOLERITE.includes(tipo))
      recusarCamposDaFolha([{ campo: "tipo", motivo: "invalido" }]);
    if (origem !== "contabilidade" && origem !== "individual")
      recusarCamposDaFolha([{ campo: "origem", motivo: "invalido" }]);
    if (
      !Array.isArray(arquivos) ||
      arquivos.length === 0 ||
      arquivos.length > ARQUIVOS_POR_ENVIO
    )
      recusarCamposDaFolha([{ campo: "arquivos", motivo: "invalido" }]);
    const lista = (arquivos as unknown[]).map((bruto): ArquivoDoEnvio => {
      const a = (
        typeof bruto === "object" && bruto !== null ? bruto : {}
      ) as Corpo;
      const nome = this.nomeDeArquivo(a.nome);
      const inteiro = (v: unknown, maximo: number) =>
        Number.isInteger(v) && (v as number) >= 1 && (v as number) <= maximo;
      if (
        !nome ||
        !inteiro(a.paginas, 5000) ||
        !inteiro(a.tamanho, Number.MAX_SAFE_INTEGER) ||
        typeof a.impressao !== "string" ||
        !/^[0-9a-f]{24}$/.test(a.impressao)
      )
        recusarCamposDaFolha([{ campo: "arquivos", motivo: "invalido" }]);
      return {
        nome,
        paginas: a.paginas as number,
        tamanho: a.tamanho as number,
        impressao: a.impressao,
      };
    });
    await this.limparParados(empresaId);
    const envio = await this.prisma.holeriteEnvio.create({
      data: {
        empresaId,
        competencia: inicioDaCompetencia(c),
        origem,
        tipo,
        arquivos: lista as unknown as Prisma.InputJsonValue,
        paginasTotal: lista.reduce((s, a) => s + a.paginas, 0),
        criadoPorId: ctx.actor.id,
      },
      select: { id: true },
    });
    return { envioId: envio.id };
  }

  /**
   * Um PDF já separado. O id vem do navegador: repetir o pedido (conexão que
   * caiu) devolve o mesmo holerite, sem duplicar. A linha nasce antes do
   * arquivo; o que parar no meio é limpo no próximo envio.
   */
  async receber(
    folhaId: string,
    envioId: string,
    holeriteId: string,
    bytes: Buffer,
    dados: unknown,
    ctx: Ctx,
  ): Promise<{ holeriteId: string }> {
    const { empresaId, c } = await this.daFolha(folhaId, ctx);
    const competencia = inicioDaCompetencia(c);
    const envio = await this.prisma.holeriteEnvio.findFirst({
      where: { id: envioId, empresaId, competencia },
    });
    if (!envio) throw new NotFoundException();
    const item = this.itemDoEnvio(dados);
    if (bytes.length > HOLERITE_LIMITE_BYTES)
      throw new RecusaDaFolhaException("holerite_grande");
    if (!pareceUmPdf(bytes))
      throw new RecusaDaFolhaException("holerite_nao_e_pdf");
    const dono = item.colaboradorId;
    if (dono !== null) await this.conferirPessoa(dono, empresaId);
    const hashSha256 = createHash("sha256").update(bytes).digest("hex");

    const ja = await this.prisma.holerite.findUnique({
      where: { id: holeriteId },
    });
    if (ja) {
      if (
        ja.empresaId !== empresaId ||
        ja.envioId !== envioId ||
        ja.hashSha256 !== hashSha256
      )
        throw new NotFoundException();
      if (ja.guardado) return { holeriteId };
    }
    await this.conferirAntivirus(bytes);

    const chave = chaveDoHolerite(empresaId, envioId, holeriteId);
    if (!ja)
      await this.prisma.holerite.create({
        data: {
          id: holeriteId,
          empresaId,
          competencia,
          envioId,
          // O dono entra só com o arquivo guardado, junto da versão.
          colaboradorId: null,
          tipo: envio.tipo,
          origem: envio.origem,
          chave,
          tamanhoBytes: bytes.length,
          hashSha256,
          arquivoOrigem: item.arquivo,
          paginas: item.paginas,
          leitura: item.leitura as unknown as Prisma.InputJsonValue,
          criadoPorId: ctx.actor.id,
        },
      });
    try {
      await this.armazenamento.gravar(chave, bytes, "application/pdf");
    } catch {
      throw this.armazenamentoFora();
    }
    await this.prisma.$transaction(async (tx) => {
      await this.travar(tx, empresaId, c);
      const n = await tx.holerite.updateMany({
        where: { id: holeriteId, empresaId, guardado: false },
        data: { guardado: true },
      });
      if (n.count === 0) return;
      // Páginas juntadas: as partes saem e o PDF novo fica no lugar.
      if (item.troca.length > 0)
        await this.encerrar(tx, ctx, {
          where: {
            id: { in: item.troca },
            empresaId,
            competencia,
            situacao: { in: EM_CONFERENCIA },
          },
          situacao: "descartado",
          motivo: "Página juntada pelo RH",
        });
      if (dono !== null)
        await this.darDono(
          tx,
          ctx,
          { id: holeriteId, tipo: envio.tipo },
          dono,
          empresaId,
          competencia,
        );
      await this.trilha(
        tx,
        ctx,
        empresaId,
        "folha_holerite_enviado",
        holeriteId,
      );
    }, TRANSACAO);
    return { holeriteId };
  }

  private nomeDeArquivo(v: unknown): string | null {
    if (typeof v !== "string" || v.length > 1000) return null;
    try {
      return nomeOriginalDoCabecalho(encodeURIComponent(v));
    } catch {
      return null;
    }
  }

  private itemDoEnvio(dados: unknown) {
    const d = (
      typeof dados === "object" && dados !== null ? dados : {}
    ) as Corpo;
    const leitura = leituraValida(d.leitura);
    const arquivo = this.nomeDeArquivo(d.arquivo);
    const colaboradorId = d.colaboradorId ?? null;
    const troca = d.troca ?? [];
    const paginas = d.paginas;
    const uuid = (v: unknown): v is string =>
      typeof v === "string" && UUID_V4.test(v);
    if (
      !leitura ||
      !arquivo ||
      (colaboradorId !== null && !uuid(colaboradorId)) ||
      !Array.isArray(paginas) ||
      paginas.length === 0 ||
      paginas.length > 500 ||
      !paginas.every((p) => Number.isInteger(p) && p >= 1 && p <= 5000) ||
      !Array.isArray(troca) ||
      troca.length > 2 ||
      !troca.every(uuid)
    )
      recusarCamposDaFolha([{ campo: "holerite", motivo: "invalido" }]);
    return {
      leitura,
      arquivo,
      colaboradorId: colaboradorId as string | null,
      paginas: paginas as number[],
      troca: troca as string[],
    };
  }

  // ------------------------------------------------------- conferência

  async mudarSituacao(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ alterados: number; comDiferenca: string[] }> {
    const { empresaId, c } = await this.daFolha(folhaId, ctx);
    const ids = this.ids(corpo.ids);
    const acao = corpo.acao;
    if (acao !== "conferir" && acao !== "desconferir" && acao !== "descartar")
      recusarCamposDaFolha([{ campo: "acao", motivo: "invalido" }]);
    if (
      corpo.comDiferenca !== undefined &&
      typeof corpo.comDiferenca !== "boolean"
    )
      recusarCamposDaFolha([{ campo: "comDiferenca", motivo: "invalido" }]);
    const motivo = this.motivo(corpo.motivo, false);
    const competencia = inicioDaCompetencia(c);
    const totais =
      acao === "conferir" ? await this.totaisDaFolha(folhaId, ctx) : null;
    return this.prisma.$transaction(async (tx) => {
      await this.travar(tx, empresaId, c);
      const where = {
        id: { in: ids },
        empresaId,
        competencia,
        guardado: true,
      };
      if (acao === "descartar") {
        const n = await this.encerrar(tx, ctx, {
          where: { ...where, situacao: { in: EM_CONFERENCIA } },
          situacao: "descartado",
          motivo: motivo ?? "Removido pelo RH",
        });
        return { alterados: n, comDiferenca: [] };
      }
      if (acao === "desconferir") {
        const alvo = await tx.holerite.findMany({
          where: { ...where, situacao: "conferido" },
          select: { id: true },
        });
        for (const h of alvo) {
          await tx.holerite.update({
            where: { id: h.id },
            data: {
              situacao: "em_conferencia",
              conferidoEm: null,
              conferidoPorId: null,
              conferidoComDiferenca: false,
            },
          });
          await this.trilha(
            tx,
            ctx,
            empresaId,
            "folha_holerite_desconferido",
            h.id,
          );
        }
        return { alterados: alvo.length, comDiferenca: [] };
      }
      const alvo = await tx.holerite.findMany({
        where: {
          ...where,
          situacao: "em_conferencia",
          colaboradorId: { not: null },
        },
      });
      const comDiferenca: string[] = [];
      let alterados = 0;
      for (const h of alvo) {
        const diferente = diferencaParaAFolha(
          h.tipo,
          h.leitura as unknown as LeituraDoHolerite,
          totais?.get(h.colaboradorId as string) ?? null,
        );
        if (diferente && corpo.comDiferenca !== true) {
          comDiferenca.push(h.id);
          continue;
        }
        await tx.holerite.update({
          where: { id: h.id },
          data: {
            situacao: "conferido",
            conferidoEm: new Date(),
            conferidoPorId: ctx.actor.id,
            conferidoComDiferenca: diferente,
          },
        });
        await this.trilha(tx, ctx, empresaId, "folha_holerite_conferido", h.id);
        alterados += 1;
      }
      return { alterados, comDiferenca };
    }, TRANSACAO);
  }

  /** Liga uma página (ou um holerite trocado) à pessoa certa (P-49). */
  async ligar(
    folhaId: string,
    holeriteId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ ligado: true }> {
    const { empresaId, c } = await this.daFolha(folhaId, ctx);
    const colaboradorId = corpo.colaboradorId;
    if (typeof colaboradorId !== "string" || !UUID_V4.test(colaboradorId))
      recusarCamposDaFolha([{ campo: "colaboradorId", motivo: "invalido" }]);
    if (
      corpo.substituirAtual !== undefined &&
      typeof corpo.substituirAtual !== "boolean"
    )
      recusarCamposDaFolha([{ campo: "substituirAtual", motivo: "invalido" }]);
    await this.conferirPessoa(colaboradorId, empresaId);
    const competencia = inicioDaCompetencia(c);
    await this.prisma.$transaction(async (tx) => {
      await this.travar(tx, empresaId, c);
      const h = await tx.holerite.findFirst({
        where: {
          id: holeriteId,
          empresaId,
          competencia,
          guardado: true,
          situacao: { in: EM_CONFERENCIA },
        },
      });
      if (!h) throw new NotFoundException();
      // Salário de colegas na mesma página: ninguém pode recebê-la.
      if (
        PAGINA_DE_VARIAS_PESSOAS.has(
          (h.leitura as unknown as LeituraDoHolerite).motivoSemDono,
        )
      )
        throw new RecusaDaFolhaException("holerite_de_varias_pessoas");
      const atual = await tx.holerite.count({
        where: {
          empresaId,
          competencia,
          tipo: h.tipo,
          colaboradorId,
          situacao: { in: EM_CONFERENCIA },
          id: { not: h.id },
        },
      });
      if (atual > 0 && corpo.substituirAtual !== true)
        throw new RecusaDaFolhaException("holerite_ja_tem");
      await this.darDono(tx, ctx, h, colaboradorId, empresaId, competencia);
      await tx.holerite.update({
        where: { id: h.id },
        data: {
          // Outro dono: a conferência de antes não vale.
          situacao: "em_conferencia",
          conferidoEm: null,
          conferidoPorId: null,
          conferidoComDiferenca: false,
          leitura: {
            ...(h.leitura as unknown as LeituraDoHolerite),
            via: "rh",
            motivoSemDono: null,
            sugestoes: [],
          } as unknown as Prisma.InputJsonValue,
        },
      });
      await this.trilha(tx, ctx, empresaId, "folha_holerite_ligado", h.id);
    }, TRANSACAO);
    return { ligado: true };
  }

  // -------------------------------------------------------- publicação

  /**
   * Só o conferido vai ao Portal. Cada PDF é copiado para o documento da
   * pessoa; o que estava no Portal (mesmo tipo e mês) vira versão anterior.
   * Uma falha não impede as outras: quem falhou continua conferido.
   */
  async publicar(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{
    publicados: string[];
    falhas: string[];
    avisados: number;
    convidados: number;
    semAviso: number;
  }> {
    const { empresaId, c } = await this.daFolha(folhaId, ctx);
    const ids = this.ids(corpo.ids, PUBLICACOES_POR_PEDIDO);
    for (const k of ["avisar", "convidar", "pedirConfirmacao"] as const)
      if (typeof corpo[k] !== "boolean")
        recusarCamposDaFolha([{ campo: k, motivo: "obrigatorio" }]);
    const motivo = this.motivo(corpo.motivo, false);
    const competencia = inicioDaCompetencia(c);
    const alvo = await this.prisma.holerite.findMany({
      where: {
        id: { in: ids },
        empresaId,
        competencia,
        situacao: "conferido",
      },
      orderBy: { criadoEm: "asc" },
    });
    const publicados: { id: string; colaboradorId: string; troca: boolean }[] =
      [];
    const falhas: string[] = [];
    for (const h of alvo) {
      const colaboradorId = h.colaboradorId as string;
      try {
        const bytes = await this.ler(h.chave);
        if (!bytes) throw new RecusaDaFolhaException("holerite_sem_arquivo");
        const feito = await this.documentos.publicarHolerite(
          { colaboradorId, empresaId },
          {
            bytes,
            competencia,
            tipo: h.tipo,
            nomeArquivo: nomeDoArquivoDeHolerite(h.tipo, c),
          },
          ctx,
          {
            antes: async (tx) => {
              await this.travar(tx, empresaId, c);
              const vale = await tx.holerite.count({
                where: { id: h.id, situacao: "conferido", colaboradorId },
              });
              return vale > 0;
            },
            depois: async (tx, v) => {
              await tx.holerite.updateMany({
                where: {
                  empresaId,
                  competencia,
                  tipo: h.tipo,
                  colaboradorId,
                  situacao: "no_portal",
                },
                data: {
                  situacao: "substituido",
                  encerradoEm: new Date(),
                  encerradoPorId: ctx.actor.id,
                  motivo: motivo ?? "Trocado por uma versão nova",
                },
              });
              await tx.holerite.update({
                where: { id: h.id },
                data: {
                  situacao: "no_portal",
                  publicadoEm: new Date(),
                  publicadoPorId: ctx.actor.id,
                  pedirConfirmacao: corpo.pedirConfirmacao as boolean,
                  documentoId: v.documentoId,
                  versaoDocumentoId: v.versaoId,
                },
              });
              await this.trilha(
                tx,
                ctx,
                empresaId,
                "folha_holerite_publicado",
                h.id,
              );
            },
          },
        );
        if (feito === null) {
          // Outro pedido já publicou? Não é falha. Desmarcado ou trocado, é.
          const jaFoi = await this.prisma.holerite.count({
            where: { id: h.id, situacao: { in: ["no_portal", "substituido"] } },
          });
          if (jaFoi === 0) falhas.push(h.id);
        } else
          publicados.push({
            id: h.id,
            colaboradorId,
            troca: feito.numero > 1,
          });
      } catch (erro) {
        this.logger.warn(
          `Holerite ${h.id} não foi publicado: ${(erro as Error).name} ${(erro as { code?: string }).code ?? ""}`.trim(),
        );
        falhas.push(h.id);
      }
    }

    let avisados = 0;
    let convidados = 0;
    if (corpo.avisar === true)
      for (const h of publicados)
        if (
          (await this.avisos.avisarPublicacao(h.id, {
            trocado: h.troca,
            motivo: h.troca ? motivo : null,
          })) > 0
        )
          avisados += 1;
    if (corpo.convidar === true && publicados.length > 0) {
      const donos = [...new Set(publicados.map((h) => h.colaboradorId))];
      const situacoes = await this.convites.situacoesDe(empresaId, donos);
      const semConta = donos.filter((id) =>
        ["nao_convidado", "expirado"].includes(situacoes.get(id) ?? ""),
      );
      if (semConta.length > 0)
        convidados = (await this.convites.enviar(semConta, ctx)).enviados;
    }
    return {
      publicados: publicados.map((h) => h.id),
      falhas,
      avisados,
      convidados,
      semAviso: Math.max(0, publicados.length - avisados - convidados),
    };
  }

  /** Sai do Portal; o arquivo e quem abriu ficam no histórico do RH. */
  async retirar(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ retirados: number }> {
    const { empresaId, c } = await this.daFolha(folhaId, ctx);
    const ids = this.ids(corpo.ids);
    const motivo = this.motivo(corpo.motivo, true);
    const competencia = inicioDaCompetencia(c);
    return this.prisma.$transaction(async (tx) => {
      await this.travar(tx, empresaId, c);
      const alvo = await tx.holerite.findMany({
        where: {
          id: { in: ids },
          empresaId,
          competencia,
          situacao: "no_portal",
        },
        select: { id: true, documentoId: true },
      });
      const agora = new Date();
      await tx.documentoColaborador.updateMany({
        where: {
          id: { in: alvo.map((h) => h.documentoId as string) },
          empresaId,
          removidoEm: null,
        },
        data: { removidoEm: agora, removidoPorId: ctx.actor.id },
      });
      await tx.holerite.updateMany({
        where: { id: { in: alvo.map((h) => h.id) } },
        data: {
          situacao: "retirado",
          encerradoEm: agora,
          encerradoPorId: ctx.actor.id,
          motivo,
        },
      });
      for (const h of alvo)
        await this.trilha(tx, ctx, empresaId, "folha_holerite_retirado", h.id);
      return { retirados: alvo.length };
    }, TRANSACAO);
  }

  /** E-mail para quem tem acesso ao Portal e ainda não abriu (P-51). */
  async lembrar(
    folhaId: string,
    corpo: Corpo,
    ctx: Ctx,
  ): Promise<{ lembrados: number; semAcesso: number }> {
    const { empresaId, c } = await this.daFolha(folhaId, ctx);
    const tipo = corpo.tipo as TipoHolerite;
    if (!TIPOS_DE_HOLERITE.includes(tipo))
      recusarCamposDaFolha([{ campo: "tipo", motivo: "invalido" }]);
    const alvo = await this.prisma.holerite.findMany({
      where: {
        empresaId,
        competencia: inicioDaCompetencia(c),
        tipo,
        situacao: "no_portal",
        // Quem confirmou o recebimento não precisa de lembrete.
        acoes: { none: { acao: { in: ["abriu", "confirmou"] } } },
      },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    let lembrados = 0;
    for (const h of alvo) {
      if ((await this.avisos.lembrar(h.id)) === 0) continue;
      lembrados += 1;
      await this.trilha(null, ctx, empresaId, "folha_holerite_lembrado", h.id);
    }
    return { lembrados, semAcesso: alvo.length - lembrados };
  }

  // ------------------------------------------------------------ apoio

  private async daFolha(folhaId: string, ctx: Ctx) {
    const empresaId = this.empresa(ctx);
    const c = await this.folha.competenciaDaFolha(folhaId, ctx);
    return { empresaId, c };
  }

  private async totaisDaFolha(
    folhaId: string,
    ctx: Ctx,
  ): Promise<Map<string, TotaisComparados | null>> {
    const { pessoas } = await this.folha.pessoasDosHolerites(folhaId, ctx);
    const mapa = new Map<string, TotaisComparados | null>();
    for (const p of pessoas)
      mapa.set(p.colaboradorId, mapa.has(p.colaboradorId) ? null : p.totais);
    return mapa;
  }

  private async conferirPessoa(colaboradorId: string, empresaId: string) {
    const v = await this.prisma.vinculoFuncional.findFirst({
      where: { colaboradorId, empresaId },
      select: { id: true },
    });
    if (!v) throw new NotFoundException();
  }

  /** O novo dono, com a versão seguinte; o que estava em conferência sai. */
  private async darDono(
    tx: Db,
    ctx: Ctx,
    h: { id: string; tipo: TipoHolerite },
    colaboradorId: string,
    empresaId: string,
    competencia: Date,
  ) {
    const daPessoa = {
      empresaId,
      competencia,
      tipo: h.tipo,
      colaboradorId,
      id: { not: h.id },
    };
    await this.encerrar(tx, ctx, {
      where: { ...daPessoa, situacao: { in: EM_CONFERENCIA } },
      situacao: "substituido",
      motivo: "Trocado por um envio mais novo",
    });
    const maior = await tx.holerite.aggregate({
      where: daPessoa,
      _max: { versao: true },
    });
    await tx.holerite.update({
      where: { id: h.id },
      data: { colaboradorId, versao: (maior._max.versao ?? 0) + 1 },
    });
  }

  private async encerrar(
    tx: Db,
    ctx: Ctx,
    p: {
      where: Prisma.HoleriteWhereInput;
      situacao: "descartado" | "substituido";
      motivo: string;
    },
  ): Promise<number> {
    const alvo = await tx.holerite.findMany({
      where: p.where,
      select: { id: true, empresaId: true },
    });
    await tx.holerite.updateMany({
      where: { id: { in: alvo.map((h) => h.id) } },
      data: {
        situacao: p.situacao,
        encerradoEm: new Date(),
        encerradoPorId: ctx.actor.id,
        motivo: p.motivo,
      },
    });
    for (const h of alvo)
      await this.trilha(
        tx,
        ctx,
        h.empresaId,
        "folha_holerite_descartado",
        h.id,
      );
    return alvo.length;
  }

  private armazenamentoFora() {
    return new ServiceUnavailableException({
      message: "Armazenamento indisponível.",
      codigo: "documento_armazenamento_indisponivel",
    });
  }

  private async ler(chave: string): Promise<Buffer | null> {
    try {
      return await this.armazenamento.ler(chave);
    } catch {
      throw this.armazenamentoFora();
    }
  }

  /** Antes de guardar, como na ficha: sem antivírus em uso, segue (T237). */
  private async conferirAntivirus(bytes: Buffer) {
    let resultado: "aprovado" | "reprovado";
    try {
      resultado = await this.verificador.verificar(bytes);
    } catch (erro) {
      if (semAntivirusEmUso(erro)) return;
      throw new ServiceUnavailableException({
        message: "Verificação indisponível.",
        codigo: "documento_verificacao_indisponivel",
      });
    }
    if (resultado !== "aprovado")
      throw new RecusaDaFolhaException("holerite_reprovado");
  }

  /** Envios que pararam antes de guardar o arquivo: apaga o que sobrou. */
  private async limparParados(empresaId: string) {
    try {
      const parados = await this.prisma.holerite.findMany({
        where: {
          empresaId,
          guardado: false,
          criadoEm: { lt: new Date(Date.now() - ENVIO_PARADO_MS) },
        },
        select: { id: true, chave: true },
        take: 50,
      });
      for (const h of parados) {
        await this.armazenamento.apagar(h.chave);
        await this.prisma.holerite.deleteMany({
          where: { id: h.id, guardado: false },
        });
      }
    } catch {
      // De passagem: não impede o envio novo.
    }
  }
}
