import { ForbiddenException, Injectable } from "@nestjs/common";
import type { AccessUser } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { CamposRecusadosException } from "../common/erros/recusa-por-campo";
import { PrismaService } from "../database/prisma.service";
import { hojeEmSaoPaulo } from "../pessoas/ausencias/calculo-ausencias";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import {
  periodoDoRelatorio,
  type IndicadoresDoAno,
  type PeriodoDoRelatorio,
  type Selo,
} from "./indicadores-do-ano";
import { indicadoresDoAno } from "./leitura-do-ano";
import type { CustoDaFolha } from "./custo-da-folha";
import { custoDaFolhaNoAno } from "./leitura-do-custo";
import { quemFalta, type PessoaComDadoEmBranco } from "./quem-falta";
import {
  complementosDoDashboard,
  type ComplementosDoDashboard,
} from "./leitura-complementos";
import {
  montarRelatorioAnual,
  textoDoSelo,
  type RelatorioMontado,
} from "./relatorio-anual.pdf";
import { cnpjFormatado } from "./textos-do-relatorio";

/** O que a janela do Dashboard mostra antes de gerar (R-02 a R-04). */
export interface PreviaDoRelatorio {
  readonly ano: number;
  readonly periodo: {
    readonly inicio: string;
    readonly fim: string;
    readonly ateHoje: boolean;
  };
  readonly empresa: { readonly nome: string; readonly cnpj: string | null };
  readonly capitulos: readonly {
    readonly numero: string;
    readonly titulo: string;
    readonly selo: Selo & { readonly texto: string };
    readonly paginaInicial: number;
    readonly paginaFinal: number;
  }[];
  readonly paginas: number;
  readonly nomeDoArquivo: string;
  /** Estimativa de geração, em segundos (arredondada para cima). */
  readonly segundosEstimados: number;
}

/**
 * T247 (AJ-22) — os indicadores do ano para as abas do Dashboard: os mesmos
 * números do relatório em PDF (uma fonte só), sem o mapa diário de ausências
 * (por dia, não serve à tela e é o dado mais fino).
 */
export interface IndicadoresDoDashboard {
  readonly ano: number;
  readonly periodo: PeriodoDoRelatorio;
  /** Instante da leitura (ISO 8601). */
  readonly lidoEm: string;
  readonly indicadores: Omit<IndicadoresDoAno, "ausencias"> & {
    readonly ausencias: Omit<IndicadoresDoAno["ausencias"], "mapa">;
  };
  /** T247 (AJ-22) — recrutamento, clima por tema e eNPS por departamento. */
  readonly complementos: ComplementosDoDashboard;
  /** T266 — o custo de pessoas pelas folhas fechadas do ano. */
  readonly custo: CustoDaFolha;
}

const ROTULO_DO_PAPEL: Partial<Record<AccessUser["role"], string>> = {
  rh: "RH",
  dp: "DP",
  master_tecnico: "Administração do sistema",
};

/** "01/12/2026 às 11:16" no horário de São Paulo. */
export function instanteDoRelatorio(agora: Date): string {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(agora);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  return `${v("day")}/${v("month")}/${v("year")} às ${v("hour")}:${v("minute")}`;
}

/**
 * T223 — o relatório do ano em PDF do Dashboard. Só RH, DP e o master
 * técnico, sempre na EMPRESA ATIVA (o master precisa ter escolhido uma);
 * os demais papéis já caem no guard (403). A exportação fica na trilha só
 * com ids (a empresa), em regime fail-safe: sem trilha, sem arquivo.
 */
@Injectable()
export class RelatorioAnualService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private empresaDaSessao(ctx: PessoasAuditContext): string {
    const papel = ctx.actor.role;
    const permitido =
      papel === "rh" || papel === "dp" || papel === "master_tecnico";
    if (!permitido || ctx.actor.companyId === null) {
      throw new ForbiddenException();
    }
    return ctx.actor.companyId;
  }

  private async montar(
    ano: number,
    ctx: PessoasAuditContext,
    agora: Date,
  ): Promise<{
    relatorio: RelatorioMontado;
    empresaId: string;
    empresa: { nome: string; cnpj: string | null };
  }> {
    const empresaId = this.empresaDaSessao(ctx);
    const hoje = hojeEmSaoPaulo(agora);
    const periodo = periodoDoRelatorio(ano, hoje);
    if (periodo === null) {
      throw new CamposRecusadosException([{ campo: "ano", motivo: "futura" }]);
    }
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { nome: true, cnpj: true },
    });
    if (!empresa) throw new ForbiddenException();
    const indicadores = await indicadoresDoAno(
      this.prisma,
      empresaId,
      periodo,
      hoje,
    );
    const relatorio = montarRelatorioAnual(indicadores, {
      empresa,
      geradoEm: instanteDoRelatorio(agora),
      autor:
        ctx.actor.nomeExibicao?.trim() ||
        ROTULO_DO_PAPEL[ctx.actor.role] ||
        "Evolli",
    });
    return { relatorio, empresaId, empresa };
  }

  /** T247 (AJ-22) — os indicadores do ano, em JSON, para o Dashboard. */
  async indicadores(
    ano: number,
    ctx: PessoasAuditContext,
    agora = new Date(),
  ): Promise<IndicadoresDoDashboard> {
    const empresaId = this.empresaDaSessao(ctx);
    const hoje = hojeEmSaoPaulo(agora);
    const periodo = periodoDoRelatorio(ano, hoje);
    if (periodo === null) {
      throw new CamposRecusadosException([{ campo: "ano", motivo: "futura" }]);
    }
    const [i, complementos, custo] = await Promise.all([
      indicadoresDoAno(this.prisma, empresaId, periodo, hoje),
      complementosDoDashboard(this.prisma, empresaId, periodo, hoje),
      custoDaFolhaNoAno(this.prisma, empresaId, periodo),
    ]);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { mapa, ...ausencias } = i.ausencias;
    return {
      ano,
      periodo,
      lidoEm: agora.toISOString(),
      indicadores: { ...i, ausencias },
      complementos,
      custo,
    };
  }

  /** T264 — quem está sem data de nascimento ou gênero no cadastro. */
  async quemFalta(
    ano: number,
    ctx: PessoasAuditContext,
    agora = new Date(),
  ): Promise<{
    readonly ano: number;
    readonly pessoas: readonly PessoaComDadoEmBranco[];
  }> {
    const empresaId = this.empresaDaSessao(ctx);
    const periodo = periodoDoRelatorio(ano, hojeEmSaoPaulo(agora));
    if (periodo === null) {
      throw new CamposRecusadosException([{ campo: "ano", motivo: "futura" }]);
    }
    return { ano, pessoas: await quemFalta(this.prisma, empresaId, periodo) };
  }

  /** R-02 a R-04: selos, páginas reais (paginação a seco) e o arquivo. */
  async previa(
    ano: number,
    ctx: PessoasAuditContext,
    agora = new Date(),
  ): Promise<PreviaDoRelatorio> {
    const { relatorio, empresa } = await this.montar(ano, ctx, agora);
    const periodo = periodoDoRelatorio(ano, hojeEmSaoPaulo(agora))!;
    return {
      ano,
      periodo: {
        inicio: periodo.inicio,
        fim: periodo.fim,
        ateHoje: periodo.ateHoje,
      },
      empresa: { nome: empresa.nome, cnpj: cnpjFormatado(empresa.cnpj) },
      capitulos: relatorio.capitulos.map((c) => ({
        numero: c.numero,
        titulo: c.titulo,
        selo: { ...c.selo, texto: textoDoSelo(c.selo) },
        paginaInicial: c.paginaInicial,
        paginaFinal: c.paginaFinal,
      })),
      paginas: relatorio.paginas,
      nomeDoArquivo: relatorio.nome,
      segundosEstimados: Math.max(2, Math.ceil(relatorio.paginas / 8)),
    };
  }

  /** O PDF; a exportação vai para a trilha (só ids) antes de sair. */
  async pdf(
    ano: number,
    ctx: PessoasAuditContext,
    agora = new Date(),
  ): Promise<{ nome: string; bytes: Uint8Array; paginas: number }> {
    const { relatorio, empresaId } = await this.montar(ano, ctx, agora);
    const bytes = relatorio.documento.bytes();
    await this.audit.recordOrThrow({
      actorType: "user",
      actorUserId: ctx.actor.id,
      actorRole: ctx.actor.role,
      companyId: empresaId,
      action: "dashboard_relatorio_anual_exportado",
      resource: "relatorio_anual",
      resourceId: empresaId,
      ip: ctx.metadata.ip,
      userAgent: ctx.metadata.userAgent,
      result: "success",
      requestId: ctx.metadata.requestId,
    });
    return { nome: relatorio.nome, bytes, paginas: relatorio.paginas };
  }
}
