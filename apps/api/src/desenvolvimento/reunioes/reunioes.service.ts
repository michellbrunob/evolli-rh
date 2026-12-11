import { ForbiddenException, Injectable, Logger } from "@nestjs/common";
import type { AuditAction, Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import {
  CamposRecusadosException,
  type CampoPublico,
  type ErroDeCampo,
  type MotivoDoCampo,
} from "../../common/erros/recusa-por-campo";
import { evaluatePermission } from "../../auth/authorization/rbac.evaluator";
import type {
  AuthorizationAction,
  AuthorizationResource,
} from "../../auth/authorization/permission.types";
import { GestorConsultaService } from "../../gestor/gestor-consulta.service";
import { PessoasAuditoriaService } from "../../pessoas/pessoas-auditoria.service";
import type { PessoasAuditContext } from "../../pessoas/pessoas.types";
import {
  dataDoDia,
  diaDe,
  hojeEmSaoPaulo,
  type Dia,
} from "../../pessoas/ausencias/calculo-ausencias";
import {
  ativosDaEmpresa,
  lotacoesVigentes,
} from "../../pesquisas/pessoas-da-pesquisa";
import {
  AUTOR_DA_VERSAO,
  nomeDeQuemEnviou,
} from "../../pessoas/documentos-colaborador/documento-colaborador.projecao";
import { ConfiguracaoEmailService } from "../../email/configuracao-email.service";
import { FilaDeEmail } from "../../email/fila-de-email.service";
import {
  destinatariosDosColaboradores,
  primeiroNome,
} from "../../email/destinatarios";
import { montarEmail } from "../../email/modelo-email";
import { cargosVigentes } from "../cargo-vigente";
import { nomeDoArquivo, pdfDaReuniao } from "../pdf-desenvolvimento";
import {
  alcancaReuniao,
  conferirDataDaReuniao,
  conferirHorario,
  coberturaEmDias,
  diasDesde,
  entregaveisValidos,
  podeVerNotaPrivada,
  situacaoDaPessoa,
  type AlcanceDoGestor,
  type SituacaoDe1a1,
  ASSUNTO_DO_RESUMO_AO_GESTOR,
  resumoParaOGestor,
} from "./regras-reunioes";
import {
  conferirComentarioDeEntregavel,
  conferirTextoDa1a1,
} from "./texto-rico-1a1";
import type {
  AlterarEntregavelDto,
  AlterarReuniaoDto,
  FiltrosDe1a1Dto,
  ListarReunioesQueryDto,
  RegistrarReuniaoDto,
} from "./reunioes.dto";

type Db = Prisma.TransactionClient;
type Ref = { id: string; nome: string };

/** O que o ator pode nas 1:1, resolvido da sessão (R-32). */
export interface AcessoAs1a1 {
  empresaId: string;
  papel: string;
  /** Só para o gestor; `null` = sem limite de pessoa. */
  alcance: AlcanceDoGestor | null;
  /** A pessoa ligada à conta (o "meu time" do seletor), se houver. */
  colaboradorDoAtor: string | null;
  permissoes: {
    registrar: boolean;
    alterar: boolean;
    notaPrivada: boolean;
    lembrar: boolean;
  };
}

/** A linha de uma pessoa na lista (R-04). */
export interface LinhaDaPessoa {
  colaborador: Ref;
  cargo: Ref | null;
  departamento: Ref | null;
  gestor: Ref | null;
  ultima: Dia | null;
  diasDesde: number | null;
  total: number;
  primeira: Dia | null;
  entregaveisAbertos: number;
  situacao: SituacaoDe1a1;
  temPdi: boolean;
  meuTime: boolean;
}

const NENHUM = "nenhum";

/** Sem acento e em minúsculas, para a busca. */
export function normalizarBusca(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

/** R-07 — "mais tempo sem 1:1" (nunca primeiro, depois a mais antiga). */
export function ordenarLinhas(
  linhas: readonly LinhaDaPessoa[],
  ordenar: "tempo" | "nome",
): LinhaDaPessoa[] {
  const porNome = (a: LinhaDaPessoa, b: LinhaDaPessoa) =>
    a.colaborador.nome.localeCompare(b.colaborador.nome, "pt-BR");
  return [...linhas].sort((a, b) => {
    if (ordenar === "nome") return porNome(a, b);
    if (a.ultima !== b.ultima) {
      if (a.ultima === null) return -1;
      if (b.ultima === null) return 1;
      return a.ultima < b.ultima ? -1 : 1;
    }
    return porNome(a, b);
  });
}

type Grupo = "situacao" | "gestor" | "departamento";

function passa(
  l: LinhaDaPessoa,
  q: FiltrosDe1a1Dto,
  ignorar: Grupo | null,
): boolean {
  if (q.busca && q.busca.trim()) {
    const b = normalizarBusca(q.busca);
    const alvo = normalizarBusca(
      `${l.colaborador.nome} ${l.gestor?.nome ?? ""}`,
    );
    if (!alvo.includes(b)) return false;
  }
  if (ignorar !== "situacao" && q.situacao?.length) {
    if (!q.situacao.includes(l.situacao)) return false;
  }
  if (ignorar !== "gestor" && q.gestorId?.length) {
    if (!q.gestorId.includes(l.gestor?.id ?? NENHUM)) return false;
  }
  if (ignorar !== "departamento" && q.departamentoId?.length) {
    if (!q.departamentoId.includes(l.departamento?.id ?? NENHUM)) return false;
  }
  return true;
}

/** R-06 — filtra pela busca e pelos filtros. */
export function filtrarLinhas(
  linhas: readonly LinhaDaPessoa[],
  q: FiltrosDe1a1Dto,
): LinhaDaPessoa[] {
  return linhas.filter((l) => passa(l, q, null));
}

/** R-06 — a contagem de cada opção (com os OUTROS filtros aplicados). */
export function facetasDasLinhas(
  linhas: readonly LinhaDaPessoa[],
  q: FiltrosDe1a1Dto,
) {
  const conta = (grupo: Grupo, chave: (l: LinhaDaPessoa) => Ref | null) => {
    const mapa = new Map<string, { id: string; nome: string; total: number }>();
    for (const l of linhas) {
      if (!passa(l, q, grupo)) continue;
      const r = chave(l) ?? { id: NENHUM, nome: "" };
      const atual = mapa.get(r.id) ?? { ...r, total: 0 };
      atual.total += 1;
      mapa.set(r.id, atual);
    }
    return [...mapa.values()].sort((a, b) =>
      a.id === NENHUM ? 1 : b.id === NENHUM ? -1 : a.nome.localeCompare(b.nome),
    );
  };
  const situacao = { em_dia: 0, atencao: 0, sem: 0 };
  for (const l of linhas)
    if (passa(l, q, "situacao")) situacao[l.situacao] += 1;
  return {
    situacao,
    gestores: conta("gestor", (l) => l.gestor),
    departamentos: conta("departamento", (l) => l.departamento),
  };
}

const INCLUIR_DETALHE = {
  colaborador: { select: { id: true, nome: true } },
  gestor: { select: { id: true, nome: true } },
  entregaveis: {
    orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }],
    include: { comentarios: { orderBy: { criadoEm: "asc" } } },
  },
} satisfies Prisma.Reuniao1a1Include;

type ReuniaoCarregada = Prisma.Reuniao1a1GetPayload<{
  include: typeof INCLUIR_DETALHE;
}>;

/**
 * T222 — Reuniões 1:1 (R-01..R-27, R-32): a lista das pessoas com a
 * situação, o registro em 2 etapas, a página da 1:1, os entregáveis e o
 * histórico por pessoa. A nota privada só sai para o gestor da 1:1, o RH e
 * o master (R-14); nunca em e-mail ou exportação. Na trilha, só ids.
 */
@Injectable()
export class ReunioesService {
  private readonly logger = new Logger("Reunioes1a1");
  constructor(
    private readonly prisma: PrismaService,
    private readonly gestor: GestorConsultaService,
    private readonly auditoria: PessoasAuditoriaService,
    private readonly fila: FilaDeEmail,
    private readonly configuracaoEmail: ConfiguracaoEmailService,
  ) {}

  hoje(): Dia {
    return hojeEmSaoPaulo();
  }

  // -------------------------------------------------------------------------
  // Acesso

  async acesso(ctx: PessoasAuditContext): Promise<AcessoAs1a1> {
    const papel = ctx.actor.role;
    const empresaId = ctx.actor.companyId;
    if (!empresaId) throw new ForbiddenException();
    const pode = (r: AuthorizationResource, a: AuthorizationAction) =>
      evaluatePermission(
        { userId: ctx.actor.id, role: papel, companyId: empresaId },
        { resource: r, action: a, targetCompanyId: empresaId },
      );
    if (!pode("reuniao_1a1", "read")) throw new ForbiddenException();
    let alcance: AlcanceDoGestor | null = null;
    let colaboradorDoAtor: string | null = null;
    if (papel === "gestor") {
      const a = await this.gestor.alcanceDoGestor(ctx);
      alcance = {
        gestorColaboradorId: a.gestorColaboradorId,
        colaboradorIds: new Set(a.colaboradorIds),
      };
      colaboradorDoAtor = a.gestorColaboradorId;
    } else {
      const hoje = dataDoDia(this.hoje());
      const l = await this.prisma.accessUserColaborador.findFirst({
        where: {
          userId: ctx.actor.id,
          empresaId,
          vigenciaInicio: { lte: hoje },
          OR: [{ vigenciaFim: null }, { vigenciaFim: { gte: hoje } }],
        },
        select: { colaboradorId: true },
      });
      colaboradorDoAtor = l?.colaboradorId ?? null;
    }
    return {
      empresaId,
      papel,
      alcance,
      colaboradorDoAtor,
      permissoes: {
        registrar: pode("reuniao_1a1", "create"),
        alterar: pode("reuniao_1a1", "alter"),
        notaPrivada: pode("nota_privada_1a1", "read"),
        lembrar: pode("lembrete_1a1", "create"),
      },
    };
  }

  /** R-14 — este ator lê e edita a nota desta 1:1? */
  private veNota(acesso: AcessoAs1a1, r: { gestorId: string | null }) {
    return (
      acesso.permissoes.notaPrivada &&
      podeVerNotaPrivada(
        acesso.papel,
        acesso.alcance?.gestorColaboradorId ?? null,
        r,
      )
    );
  }

  private async emailDisponivel(): Promise<boolean> {
    try {
      return (await this.configuracaoEmail.efetiva()).configurado;
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Pessoas e situação

  /** O gestor do cadastro (contrato do vínculo ativo) de cada pessoa. */
  async gestoresDoCadastro(
    db: Db,
    empresaId: string,
    ids: readonly string[],
  ): Promise<Map<string, Ref | null>> {
    const mapa = new Map<string, Ref | null>();
    if (ids.length === 0) return mapa;
    const vinculos = await db.vinculoFuncional.findMany({
      where: { empresaId, colaboradorId: { in: [...ids] }, situacao: "ativo" },
      select: {
        colaboradorId: true,
        contrato: {
          select: { gestorDireto: { select: { id: true, nome: true } } },
        },
      },
    });
    for (const v of vinculos) {
      const g = v.contrato?.gestorDireto ?? null;
      mapa.set(v.colaboradorId, g && g.id !== v.colaboradorId ? g : null);
    }
    return mapa;
  }

  /**
   * As pessoas com vínculo ativo que o ator alcança (o gestor: só o time),
   * cada uma com a situação de 1:1. `todasDaEmpresa` ignora o alcance (o
   * lembrete aos gestores, só RH).
   */
  async linhas(
    acesso: AcessoAs1a1,
    todasDaEmpresa = false,
  ): Promise<LinhaDaPessoa[]> {
    const empresaId = acesso.empresaId;
    const hoje = this.hoje();
    let ids = await ativosDaEmpresa(this.prisma, empresaId);
    if (acesso.alcance && !todasDaEmpresa) {
      const time = acesso.alcance.colaboradorIds;
      ids = ids.filter((id) => time.has(id));
    }
    if (ids.length === 0) return [];
    const [pessoas, cargos, lotacoes, gestores, reunioes, abertos, pdis] =
      await Promise.all([
        this.prisma.colaborador.findMany({
          where: { id: { in: ids } },
          select: { id: true, nome: true },
        }),
        cargosVigentes(this.prisma, empresaId, ids),
        lotacoesVigentes(this.prisma, empresaId, ids),
        this.gestoresDoCadastro(this.prisma, empresaId, ids),
        this.prisma.reuniao1a1.groupBy({
          by: ["colaboradorId"],
          where: { empresaId, colaboradorId: { in: ids } },
          _max: { data: true },
          _min: { data: true },
          _count: { _all: true },
        }),
        this.prisma.reuniao1a1Entregavel.findMany({
          where: {
            empresaId,
            concluidoEm: null,
            reuniao: { colaboradorId: { in: ids } },
          },
          select: { reuniao: { select: { colaboradorId: true } } },
        }),
        this.prisma.pdi.findMany({
          where: {
            empresaId,
            estado: "em_andamento",
            arquivadoEm: null,
            colaboradorId: { in: ids },
          },
          select: { colaboradorId: true },
        }),
      ]);
    const porPessoa = new Map(reunioes.map((r) => [r.colaboradorId, r]));
    const abertosPorPessoa = new Map<string, number>();
    for (const e of abertos) {
      const c = e.reuniao.colaboradorId;
      abertosPorPessoa.set(c, (abertosPorPessoa.get(c) ?? 0) + 1);
    }
    const comPdi = new Set(pdis.map((p) => p.colaboradorId));
    return pessoas.map((p) => {
      const r = porPessoa.get(p.id);
      const ultima = r?._max.data ? diaDe(r._max.data) : null;
      const gestor = gestores.get(p.id) ?? null;
      return {
        colaborador: { id: p.id, nome: p.nome },
        cargo: cargos.get(p.id) ?? null,
        departamento: lotacoes.get(p.id)?.departamento ?? null,
        gestor,
        ultima,
        diasDesde: ultima ? diasDesde(ultima, hoje) : null,
        total: r?._count._all ?? 0,
        primeira: r?._min.data ? diaDe(r._min.data) : null,
        entregaveisAbertos: abertosPorPessoa.get(p.id) ?? 0,
        situacao: situacaoDaPessoa(ultima, hoje),
        temPdi: comPdi.has(p.id),
        meuTime:
          acesso.papel === "gestor" ||
          (acesso.colaboradorDoAtor !== null &&
            gestor?.id === acesso.colaboradorDoAtor),
      };
    });
  }

  /** Filtro das 1:1 pelo alcance (o gestor: time e as que conduziu). */
  private filtroDeAlcance(acesso: AcessoAs1a1): Prisma.Reuniao1a1WhereInput {
    const a = acesso.alcance;
    if (!a) return { empresaId: acesso.empresaId };
    return {
      empresaId: acesso.empresaId,
      OR: [
        { colaboradorId: { in: [...a.colaboradorIds] } },
        ...(a.gestorColaboradorId
          ? [
              {
                gestorId: a.gestorColaboradorId,
                colaboradorId: { not: a.gestorColaboradorId },
              },
            ]
          : []),
      ],
    };
  }

  // -------------------------------------------------------------------------
  // Lista (R-02..R-08)

  async listar(q: ListarReunioesQueryDto, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    const hoje = this.hoje();
    const todas = await this.linhas(acesso);
    const inicioDoMes = `${hoje.slice(0, 8)}01`;
    const [feitasNoMes, totalDeReunioes, emailDisponivel] = await Promise.all([
      this.prisma.reuniao1a1.count({
        where: {
          AND: [
            this.filtroDeAlcance(acesso),
            {
              data: { gte: dataDoDia(inicioDoMes), lte: dataDoDia(hoje) },
            },
          ],
        },
      }),
      this.prisma.reuniao1a1.count({ where: this.filtroDeAlcance(acesso) }),
      this.emailDisponivel(),
    ]);
    const filtradas = ordenarLinhas(
      filtrarLinhas(todas, q),
      q.ordenar ?? "tempo",
    );
    const pagina = q.pagina ?? 1;
    const tamanho = q.tamanhoPagina ?? 20;
    const gestoresComTime = new Set(
      todas.map((l) => l.gestor?.id).filter((g): g is string => !!g),
    ).size;
    return {
      itens: filtradas.slice((pagina - 1) * tamanho, pagina * tamanho),
      pagina,
      tamanhoPagina: tamanho,
      total: filtradas.length,
      indicadores: {
        cobertura: coberturaEmDias(
          todas.map((l) => l.ultima),
          hoje,
        ),
        feitasNoMes,
        semUm: todas.filter((l) => l.situacao === "sem").length,
        entregaveisAbertos: todas.reduce((s, l) => s + l.entregaveisAbertos, 0),
      },
      facetas: facetasDasLinhas(todas, q),
      totais: {
        ativos: todas.length,
        gestoresComTime,
        reunioes: totalDeReunioes,
      },
      podeRegistrar: acesso.permissoes.registrar,
      podeLembrar: acesso.permissoes.lembrar,
      emailDisponivel,
    };
  }

  /** R-07 — Excel da lista: as linhas com busca e filtros, sem nota. */
  async exportar(q: FiltrosDe1a1Dto, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    const todas = await this.linhas(acesso);
    return {
      linhas: ordenarLinhas(filtrarLinhas(todas, q), q.ordenar ?? "tempo"),
    };
  }

  /** R-08 — o seletor de quem registrar (com "meu time" e o PDI). */
  async pessoas(ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    if (!acesso.permissoes.registrar) throw new ForbiddenException();
    const todas = await this.linhas(acesso);
    return {
      itens: ordenarLinhas(todas, "nome"),
      temTime: todas.some((l) => l.meuTime),
      papel: acesso.papel,
    };
  }

  /** A pessoa ativa que o ator alcança, senão 404 (e a trilha `denied`). */
  private async pessoaAlcancavel(
    acesso: AcessoAs1a1,
    colaboradorId: string,
    ctx: PessoasAuditContext,
  ): Promise<Ref> {
    const p = await this.prisma.colaborador.findFirst({
      where: {
        id: colaboradorId,
        vinculos: { some: { empresaId: acesso.empresaId } },
      },
      select: { id: true, nome: true },
    });
    if (
      !p ||
      (acesso.alcance && !acesso.alcance.colaboradorIds.has(colaboradorId))
    ) {
      return this.auditoria.negarAcesso(
        ctx,
        "reuniao_1a1",
        null,
        acesso.empresaId,
      );
    }
    return p;
  }

  private async ativo(colaboradorId: string, empresaId: string) {
    return (await ativosDaEmpresa(this.prisma, empresaId)).includes(
      colaboradorId,
    );
  }

  /** R-10/R-17 — o gestor sugerido e os entregáveis abertos anteriores. */
  async preparo(colaboradorId: string, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    const pessoa = await this.pessoaAlcancavel(acesso, colaboradorId, ctx);
    const [gestores, abertos, pdi] = await Promise.all([
      this.gestoresDoCadastro(this.prisma, acesso.empresaId, [colaboradorId]),
      this.abertosAnteriores(acesso.empresaId, colaboradorId),
      this.prisma.pdi.count({
        where: {
          empresaId: acesso.empresaId,
          colaboradorId,
          estado: "em_andamento",
          arquivadoEm: null,
        },
      }),
    ]);
    let sugerido = gestores.get(colaboradorId) ?? null;
    // O gestor registra como ele mesmo.
    if (acesso.papel === "gestor" && acesso.alcance?.gestorColaboradorId) {
      const eu = await this.prisma.colaborador.findUnique({
        where: { id: acesso.alcance.gestorColaboradorId },
        select: { id: true, nome: true },
      });
      sugerido = eu;
    }
    return {
      colaborador: pessoa,
      gestorDoCadastro: gestores.get(colaboradorId) ?? null,
      gestorSugerido: sugerido,
      entregaveisAbertos: abertos,
      temPdi: pdi > 0,
      podeNotaPrivada:
        acesso.permissoes.notaPrivada &&
        (acesso.papel !== "gestor" ||
          acesso.alcance?.gestorColaboradorId != null),
      podeTrocarGestor: acesso.papel !== "gestor",
      // Revisão T222 (item 11): "Enviar lembrete de 1:1" ao gestor (RH e DP).
      podeLembrar: acesso.permissoes.lembrar,
      emailDisponivel: await this.emailDisponivel(),
    };
  }

  private async abertosAnteriores(empresaId: string, colaboradorId: string) {
    const lista = await this.prisma.reuniao1a1Entregavel.findMany({
      where: {
        empresaId,
        concluidoEm: null,
        levarProxima: true,
        reuniao: { colaboradorId },
      },
      orderBy: [{ reuniao: { data: "asc" } }, { ordem: "asc" }],
      select: {
        id: true,
        titulo: true,
        responsavel: true,
        prazo: true,
        reuniao: { select: { id: true, data: true } },
      },
    });
    return lista.map((e) => ({
      id: e.id,
      titulo: e.titulo,
      responsavel: e.responsavel,
      prazo: e.prazo ? diaDe(e.prazo) : null,
      origem: { reuniaoId: e.reuniao.id, data: diaDe(e.reuniao.data) },
    }));
  }

  // -------------------------------------------------------------------------
  // Registro (R-09..R-18)

  async registrar(dto: RegistrarReuniaoDto, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    if (!acesso.permissoes.registrar) throw new ForbiddenException();
    const empresaId = acesso.empresaId;
    await this.pessoaAlcancavel(acesso, dto.colaboradorId, ctx);
    const erros: ErroDeCampo[] = [];
    const erro = (campo: CampoPublico, motivo: MotivoDoCampo) =>
      erros.push({ campo, motivo });
    if (!(await this.ativo(dto.colaboradorId, empresaId)))
      erro("colaboradorId", "indisponivel");

    const gestorId = dto.gestorId ?? null;
    if (acesso.papel === "gestor") {
      // O gestor só registra a 1:1 que ele conduziu.
      const eu = acesso.alcance?.gestorColaboradorId ?? null;
      if (!eu || gestorId !== eu) erro("gestorId", "invalido");
    } else if (gestorId !== null) {
      if (gestorId === dto.colaboradorId) erro("gestorId", "invalido");
      else if (!(await this.ativo(gestorId, empresaId)))
        erro("gestorId", "indisponivel");
    }

    const hoje = this.hoje();
    const motivoData = conferirDataDaReuniao(
      typeof dto.data === "string" ? dto.data : dto.data ? "?" : undefined,
      hoje,
    );
    if (motivoData) erro("data", motivoData);
    if (conferirHorario(dto.horario)) erro("horario", "invalido");
    const comentarios = conferirTextoDa1a1(dto.comentarios);
    if (!comentarios.ok) erro("comentarios", comentarios.motivo);
    const nota = conferirTextoDa1a1(dto.notaPrivada);
    if (!nota.ok) erro("notaPrivada", nota.motivo);
    else if (nota.html !== null && !this.veNota(acesso, { gestorId }))
      erro("notaPrivada", "nao_se_aplica");
    const entregaveis = entregaveisValidos(dto.entregaveis ?? []);

    // Os anteriores marcados como feitos: só os abertos desta pessoa.
    const concluir = [...new Set(dto.concluirEntregaveis ?? [])];
    if (concluir.length > 0) {
      const achados = await this.prisma.reuniao1a1Entregavel.count({
        where: {
          id: { in: concluir },
          empresaId,
          concluidoEm: null,
          reuniao: { colaboradorId: dto.colaboradorId },
        },
      });
      if (achados !== concluir.length) erro("concluirEntregaveis", "invalido");
    }
    if (erros.length > 0) throw new CamposRecusadosException(erros);

    const criada = await this.prisma.$transaction(async (tx) => {
      const r = await tx.reuniao1a1.create({
        data: {
          empresaId,
          colaboradorId: dto.colaboradorId,
          gestorId,
          data: dataDoDia(dto.data as string),
          horario: dto.horario || null,
          comentarios: comentarios.ok ? comentarios.html : null,
          notaPrivada: nota.ok ? nota.html : null,
          notaAtualizadaEm: nota.ok && nota.html ? new Date() : null,
          registradaPorId: ctx.actor.id,
          entregaveis: {
            // A empresa vem da própria 1:1 (a FK é o par).
            create: entregaveis.map((e, i) => ({
              titulo: e.titulo,
              responsavel: e.responsavel,
              prazo: e.prazo ? dataDoDia(e.prazo) : null,
              levarProxima: e.levarProxima,
              ordem: i,
            })),
          },
        },
        select: { id: true },
      });
      if (concluir.length > 0) {
        await tx.reuniao1a1Entregavel.updateMany({
          where: { id: { in: concluir }, empresaId, concluidoEm: null },
          data: { concluidoEm: new Date(), concluidoPorId: ctx.actor.id },
        });
      }
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_reuniao_registrada",
        r.id,
        empresaId,
      );
      return r;
    });

    const aviso = dto.avisarColaborador
      ? await this.avisarColaborador(empresaId, dto.colaboradorId, {
          titulo: "Sua conversa 1:1 foi registrada",
          paragrafo: `A conversa 1:1 de ${dataPorExtenso(dto.data as string)} foi registrada${
            entregaveis.length > 0
              ? `, com ${entregaveis.length === 1 ? "1 entregável combinado" : `${entregaveis.length} entregáveis combinados`}`
              : ""
          }.`,
        })
      : null;
    return { id: criada.id, aviso };
  }

  /**
   * D2 — o aviso ao colaborador pela fila (categoria "aviso"). Sem
   * configuração de e-mail, nada é enfileirado.
   */
  private async avisarColaborador(
    empresaId: string,
    colaboradorId: string,
    c: { titulo: string; paragrafo: string },
  ): Promise<"enfileirado" | "sem_email" | "bloqueado" | "sem_configuracao"> {
    if (!(await this.emailDisponivel())) return "sem_configuracao";
    const [destinos, empresa] = await Promise.all([
      destinatariosDosColaboradores(this.prisma, empresaId, [colaboradorId]),
      this.prisma.empresa.findUnique({
        where: { id: empresaId },
        select: { nome: true },
      }),
    ]);
    const pessoa = destinos.get(colaboradorId);
    if (!pessoa) return "sem_email";
    const e = await this.fila.enfileirar({
      categoria: "aviso",
      destinatario: pessoa.email,
      empresaId,
      assunto: c.titulo,
      conteudo: montarEmail({
        empresa: empresa?.nome ?? "Evolli",
        titulo: c.titulo,
        paragrafos: [`Olá, ${primeiroNome(pessoa.nome)}.`, c.paragrafo],
        acao: { rotulo: "Abrir o Evolli", caminho: "#/" },
      }),
    });
    if (!e) return "sem_email";
    return e.situacao === "bloqueado_teste" ? "bloqueado" : "enfileirado";
  }

  private auditar(
    tx: Db,
    ctx: PessoasAuditContext,
    acao: AuditAction,
    id: string,
    empresaId: string,
  ) {
    return this.auditoria.registrarMutacao(
      tx,
      ctx,
      acao,
      acao === "desenvolvimento_reuniao_lembrete_criado"
        ? "lembrete_1a1"
        : "reuniao_1a1",
      id,
      empresaId,
    );
  }

  // -------------------------------------------------------------------------
  // Página da 1:1 (R-19..R-25)

  private async reuniaoVisivel(
    db: Db,
    id: string,
    acesso: AcessoAs1a1,
    ctx: PessoasAuditContext,
  ): Promise<ReuniaoCarregada> {
    const r = await db.reuniao1a1.findFirst({
      where: { id, empresaId: acesso.empresaId },
      include: INCLUIR_DETALHE,
    });
    if (!r || !alcancaReuniao(acesso.alcance, r)) {
      return this.auditoria.negarAcesso(
        ctx,
        "reuniao_1a1",
        id,
        acesso.empresaId,
      );
    }
    return r;
  }

  private async nomesDasContas(ids: readonly (string | null)[]) {
    const unicos = [...new Set(ids.filter((i): i is string => !!i))];
    const mapa = new Map<string, string | null>();
    if (unicos.length === 0) return mapa;
    const contas = await this.prisma.accessUser.findMany({
      where: { id: { in: unicos } },
      select: { id: true, ...AUTOR_DA_VERSAO.select },
    });
    for (const c of contas) mapa.set(c.id, nomeDeQuemEnviou(c));
    return mapa;
  }

  async detalhe(id: string, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    const r = await this.reuniaoVisivel(this.prisma, id, acesso, ctx);
    return this.projetar(r, acesso);
  }

  private async projetar(r: ReuniaoCarregada, acesso: AcessoAs1a1) {
    const hoje = this.hoje();
    const irmas = await this.prisma.reuniao1a1.findMany({
      where: { empresaId: r.empresaId, colaboradorId: r.colaboradorId },
      orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    const i = irmas.findIndex((x) => x.id === r.id);
    const nomes = await this.nomesDasContas([
      r.registradaPorId,
      ...r.entregaveis.map((e) => e.concluidoPorId),
      ...r.entregaveis.flatMap((e) => e.comentarios.map((c) => c.autorId)),
    ]);
    const [cargos, emailDisponivel] = await Promise.all([
      cargosVigentes(this.prisma, r.empresaId, [r.colaboradorId]),
      this.emailDisponivel(),
    ]);
    const veNota = this.veNota(acesso, r);
    const comentariosNoTotal = r.entregaveis.reduce(
      (s, e) => s + e.comentarios.length,
      0,
    );
    return {
      id: r.id,
      colaborador: {
        ...r.colaborador,
        cargo: cargos.get(r.colaboradorId) ?? null,
      },
      gestor: r.gestor,
      data: diaDe(r.data),
      horario: r.horario,
      comentarios: r.comentarios,
      // R-14: fora do alcance, a nota nem entra na resposta.
      ...(veNota
        ? {
            notaPrivada: r.notaPrivada,
            notaAtualizadaEm: r.notaAtualizadaEm?.toISOString() ?? null,
          }
        : {}),
      podeVerNota: veNota,
      registradaPor: { nome: nomes.get(r.registradaPorId) ?? null },
      registradaEm: r.criadoEm.toISOString(),
      anteriorId: i > 0 ? irmas[i - 1]!.id : null,
      proximaId: i >= 0 && i < irmas.length - 1 ? irmas[i + 1]!.id : null,
      posicao: { numero: i + 1, total: irmas.length },
      entregaveis: r.entregaveis.map((e) => {
        const prazo = e.prazo ? diaDe(e.prazo) : null;
        return {
          id: e.id,
          titulo: e.titulo,
          responsavel: e.responsavel,
          prazo,
          vencido: e.concluidoEm === null && prazo !== null && prazo < hoje,
          levarProxima: e.levarProxima,
          concluidoEm: e.concluidoEm?.toISOString() ?? null,
          concluidoPor: e.concluidoPorId
            ? { nome: nomes.get(e.concluidoPorId) ?? null }
            : null,
          comentarios: e.comentarios.map((c) => ({
            id: c.id,
            texto: c.texto,
            autor: { nome: nomes.get(c.autorId) ?? null },
            criadoEm: c.criadoEm.toISOString(),
          })),
        };
      }),
      contagens: {
        entregaveis: r.entregaveis.length,
        comentarios: comentariosNoTotal,
        temNota: r.notaPrivada !== null,
      },
      podeAlterar: acesso.permissoes.alterar,
      emailDisponivel,
    };
  }

  /** T222 — o PDF da 1:1 (o mesmo alcance da página; nunca a nota). */
  async pdf(
    id: string,
    ctx: PessoasAuditContext,
  ): Promise<{ nome: string; bytes: Uint8Array }> {
    const d = await this.detalhe(id, ctx);
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: (await this.acesso(ctx)).empresaId },
      select: { nome: true },
    });
    const bytes = pdfDaReuniao(empresa?.nome ?? "Evolli", {
      colaborador: d.colaborador,
      gestor: d.gestor,
      data: d.data,
      horario: d.horario,
      comentarios: d.comentarios,
      registradaPor: d.registradaPor,
      entregaveis: d.entregaveis,
    });
    // T242 (R-227) — toda exportação vai para a trilha.
    await this.auditoria.registrarLeitura(
      ctx,
      "exportacao_registrada",
      "exportacao_reuniao_1a1_pdf",
      id,
      (await this.acesso(ctx)).empresaId,
    );
    return {
      nome: nomeDoArquivo(`1a1 ${d.colaborador.nome} ${d.data}`),
      bytes,
    };
  }

  async alterar(id: string, dto: AlterarReuniaoDto, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    if (!acesso.permissoes.alterar) throw new ForbiddenException();
    const r = await this.reuniaoVisivel(this.prisma, id, acesso, ctx);
    const erros: ErroDeCampo[] = [];
    const dados: Prisma.Reuniao1a1UpdateInput = {};
    if (dto.data !== undefined) {
      const m = conferirDataDaReuniao(
        typeof dto.data === "string" ? dto.data : dto.data ? "?" : undefined,
        this.hoje(),
      );
      if (m) erros.push({ campo: "data", motivo: m });
      else dados.data = dataDoDia(dto.data as string);
    }
    if (dto.horario !== undefined) {
      if (conferirHorario(dto.horario))
        erros.push({ campo: "horario", motivo: "invalido" });
      else dados.horario = dto.horario || null;
    }
    if (dto.comentarios !== undefined) {
      const c = conferirTextoDa1a1(dto.comentarios);
      if (!c.ok) erros.push({ campo: "comentarios", motivo: c.motivo });
      else dados.comentarios = c.html;
    }
    if (erros.length > 0) throw new CamposRecusadosException(erros);
    await this.prisma.$transaction(async (tx) => {
      await tx.reuniao1a1.update({ where: { id: r.id }, data: dados });
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_reuniao_alterada",
        r.id,
        r.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  /** R-20 — a nota privada salva sozinha (só quem lê, edita). */
  async salvarNota(id: string, nota: unknown, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    const r = await this.reuniaoVisivel(this.prisma, id, acesso, ctx);
    if (!this.veNota(acesso, r)) throw new ForbiddenException();
    const c = conferirTextoDa1a1(nota);
    if (!c.ok)
      throw new CamposRecusadosException([
        { campo: "notaPrivada", motivo: c.motivo },
      ]);
    const agora = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.reuniao1a1.update({
        where: { id: r.id },
        data: { notaPrivada: c.html, notaAtualizadaEm: agora },
      });
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_reuniao_nota_alterada",
        r.id,
        r.empresaId,
      );
    });
    return { notaAtualizadaEm: agora.toISOString() };
  }

  /** R-25 — apaga a 1:1 com entregáveis, comentários e nota. */
  async excluir(id: string, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    if (!acesso.permissoes.alterar) throw new ForbiddenException();
    const r = await this.reuniaoVisivel(this.prisma, id, acesso, ctx);
    await this.prisma.$transaction(async (tx) => {
      await tx.reuniao1a1.delete({ where: { id: r.id } });
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_reuniao_excluida",
        r.id,
        r.empresaId,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Entregáveis salvos (R-21..R-23)

  private async entregavelDa(
    reuniaoId: string,
    entregavelId: string,
    ctx: PessoasAuditContext,
  ) {
    const acesso = await this.acesso(ctx);
    if (!acesso.permissoes.alterar) throw new ForbiddenException();
    const r = await this.reuniaoVisivel(this.prisma, reuniaoId, acesso, ctx);
    const e = r.entregaveis.find((x) => x.id === entregavelId);
    if (!e) {
      return this.auditoria.negarAcesso(
        ctx,
        "reuniao_1a1",
        reuniaoId,
        acesso.empresaId,
      );
    }
    return { acesso, r, e };
  }

  /**
   * T226 — D8: comentário ou entregável concluído por outra conta que não a
   * do gestor da 1:1 avisa o gestor; o que acontece numa janela de 30 min
   * (contada do primeiro) sai num e-mail só, com as contagens. Falha no
   * aviso não derruba a ação.
   */
  private async avisarGestorAgrupado(
    r: { empresaId: string; gestorId: string | null },
    ctx: PessoasAuditContext,
    /** O instante da ação (antes de gravar): o início de uma janela nova. */
    desde: Date,
  ): Promise<void> {
    const gestorId = r.gestorId;
    if (!gestorId) return;
    try {
      const contas = (
        await this.prisma.accessUserColaborador.findMany({
          where: { colaboradorId: gestorId },
          select: { userId: true },
        })
      ).map((x) => x.userId);
      // O próprio gestor não se avisa.
      if (contas.includes(ctx.actor.id)) return;
      const [destinos, empresa] = await Promise.all([
        // Revisão: o gestor desligado não recebe.
        destinatariosDosColaboradores(this.prisma, r.empresaId, [gestorId], {
          comVinculoAtivo: true,
        }),
        this.prisma.empresa.findUnique({
          where: { id: r.empresaId },
          select: { nome: true },
        }),
      ]);
      const gestor = destinos.get(gestorId);
      if (!gestor) return;
      await this.fila.enfileirarAgrupado(
        {
          categoria: "aviso",
          destinatario: gestor.email,
          empresaId: r.empresaId,
          origem: "reuniao_1a1_gestor",
          origemId: gestorId,
        },
        async (inicio) => {
          const reunioes = (
            await this.prisma.reuniao1a1.findMany({
              where: { gestorId, empresaId: r.empresaId },
              select: { id: true },
            })
          ).map((x) => x.id);
          const [comentarios, concluidos] = await Promise.all([
            this.prisma.reuniao1a1Comentario.count({
              where: {
                reuniaoId: { in: reunioes },
                criadoEm: { gte: inicio },
                autorId: { notIn: contas },
              },
            }),
            this.prisma.reuniao1a1Entregavel.count({
              where: {
                reuniaoId: { in: reunioes },
                concluidoEm: { gte: inicio },
                concluidoPorId: { notIn: contas },
              },
            }),
          ]);
          return {
            assunto: ASSUNTO_DO_RESUMO_AO_GESTOR,
            conteudo: montarEmail({
              empresa: empresa?.nome ?? "Evolli",
              titulo: ASSUNTO_DO_RESUMO_AO_GESTOR,
              paragrafos: [
                `Olá, ${primeiroNome(gestor.nome)}.`,
                resumoParaOGestor(comentarios, concluidos),
              ],
              acao: { rotulo: "Abrir o Evolli", caminho: "#/" },
            }),
          };
        },
        desde,
      );
    } catch (erro) {
      this.logger.warn(
        `Aviso agrupado ao gestor não entrou na fila: ${(erro as Error).name}.`,
      );
    }
  }

  private async mudarEntregavel(
    reuniaoId: string,
    entregavelId: string,
    ctx: PessoasAuditContext,
    dados: Prisma.Reuniao1a1EntregavelUpdateInput | "excluir",
  ) {
    const { r, e } = await this.entregavelDa(reuniaoId, entregavelId, ctx);
    await this.prisma.$transaction(async (tx) => {
      if (dados === "excluir") {
        await tx.reuniao1a1Entregavel.delete({ where: { id: e.id } });
      } else {
        await tx.reuniao1a1Entregavel.update({
          where: { id: e.id },
          data: dados,
        });
      }
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_reuniao_entregavel_alterado",
        r.id,
        r.empresaId,
      );
    });
    return this.detalhe(reuniaoId, ctx);
  }

  async concluirEntregavel(
    reuniaoId: string,
    entregavelId: string,
    ctx: PessoasAuditContext,
  ) {
    const desde = new Date();
    const detalhe = await this.mudarEntregavel(reuniaoId, entregavelId, ctx, {
      concluidoEm: desde,
      concluidoPorId: ctx.actor.id,
    });
    await this.avisarGestorAgrupado(
      await this.prisma.reuniao1a1.findUniqueOrThrow({
        where: { id: reuniaoId },
        select: { empresaId: true, gestorId: true },
      }),
      ctx,
      desde,
    );
    return detalhe;
  }

  async reabrirEntregavel(
    reuniaoId: string,
    entregavelId: string,
    ctx: PessoasAuditContext,
  ) {
    return this.mudarEntregavel(reuniaoId, entregavelId, ctx, {
      concluidoEm: null,
      concluidoPorId: null,
    });
  }

  async alterarEntregavel(
    reuniaoId: string,
    entregavelId: string,
    dto: AlterarEntregavelDto,
    ctx: PessoasAuditContext,
  ) {
    const dados: Prisma.Reuniao1a1EntregavelUpdateInput = {};
    if (dto.titulo !== undefined) {
      const t = dto.titulo.trim();
      // R-21: na edição, o título é obrigatório.
      if (t === "")
        throw new CamposRecusadosException([
          { campo: "titulo", motivo: "obrigatorio" },
        ]);
      dados.titulo = t;
    }
    if (dto.responsavel !== undefined) dados.responsavel = dto.responsavel;
    if (dto.prazo !== undefined)
      dados.prazo = dto.prazo ? dataDoDia(dto.prazo) : null;
    if (dto.levarProxima !== undefined) dados.levarProxima = dto.levarProxima;
    return this.mudarEntregavel(reuniaoId, entregavelId, ctx, dados);
  }

  async excluirEntregavel(
    reuniaoId: string,
    entregavelId: string,
    ctx: PessoasAuditContext,
  ) {
    return this.mudarEntregavel(reuniaoId, entregavelId, ctx, "excluir");
  }

  /** R-21/R-22 — comentário do entregável; avisa o colaborador (D2). */
  async comentarEntregavel(
    reuniaoId: string,
    entregavelId: string,
    dto: { texto: string; avisar?: boolean },
    ctx: PessoasAuditContext,
  ) {
    const c = conferirComentarioDeEntregavel(dto.texto);
    if (!c.ok)
      throw new CamposRecusadosException([
        { campo: "texto", motivo: "obrigatorio" },
      ]);
    const { r, e } = await this.entregavelDa(reuniaoId, entregavelId, ctx);
    const desde = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.reuniao1a1Comentario.create({
        data: {
          reuniaoId: r.id,
          empresaId: r.empresaId,
          entregavelId: e.id,
          autorId: ctx.actor.id,
          texto: c.texto,
          // T251 — o mesmo instante que abre ou recua a janela do aviso ao
          // gestor (relógio da API), para a contagem nunca deixá-lo de fora.
          criadoEm: desde,
        },
      });
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_reuniao_entregavel_alterado",
        r.id,
        r.empresaId,
      );
    });
    await this.avisarGestorAgrupado(r, ctx, desde);
    const aviso =
      dto.avisar === false
        ? null
        : await this.avisarColaborador(r.empresaId, r.colaboradorId, {
            titulo: "Novo comentário em um entregável",
            paragrafo: `Há um novo comentário no entregável "${e.titulo}", combinado na conversa 1:1 de ${dataPorExtenso(diaDe(r.data))}.`,
          });
    return { ...(await this.detalhe(reuniaoId, ctx)), aviso };
  }

  // -------------------------------------------------------------------------
  // Histórico por pessoa (R-26/R-27, D3)

  async historico(colaboradorId: string, ctx: PessoasAuditContext) {
    const acesso = await this.acesso(ctx);
    const pessoa = await this.pessoaAlcancavel(acesso, colaboradorId, ctx);
    const empresaId = acesso.empresaId;
    const hoje = this.hoje();
    const [reunioes, cargos, gestores, pdi, ativo] = await Promise.all([
      this.prisma.reuniao1a1.findMany({
        where: { empresaId, colaboradorId },
        orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
        select: {
          id: true,
          data: true,
          horario: true,
          comentarios: true,
          gestor: { select: { id: true, nome: true } },
          entregaveis: { select: { concluidoEm: true } },
        },
      }),
      cargosVigentes(this.prisma, empresaId, [colaboradorId]),
      this.gestoresDoCadastro(this.prisma, empresaId, [colaboradorId]),
      this.prisma.pdi.findFirst({
        where: {
          empresaId,
          colaboradorId,
          estado: "em_andamento",
          arquivadoEm: null,
        },
        select: { id: true, titulo: true },
      }),
      this.ativo(colaboradorId, empresaId),
    ]);
    const ultima = reunioes[0] ? diaDe(reunioes[0].data) : null;
    const primeira = reunioes.length
      ? diaDe(reunioes[reunioes.length - 1]!.data)
      : null;
    return {
      colaborador: { ...pessoa, cargo: cargos.get(colaboradorId) ?? null },
      gestor: gestores.get(colaboradorId) ?? null,
      ativo,
      situacao: situacaoDaPessoa(ultima, hoje),
      ultima,
      diasDesde: ultima ? diasDesde(ultima, hoje) : null,
      total: reunioes.length,
      primeira,
      entregaveisAbertos: reunioes.reduce(
        (s, r) => s + r.entregaveis.filter((e) => !e.concluidoEm).length,
        0,
      ),
      // D4: só informativo.
      pdi: pdi ? { id: pdi.id, titulo: pdi.titulo } : null,
      reunioes: reunioes.map((r) => ({
        id: r.id,
        data: diaDe(r.data),
        horario: r.horario,
        gestor: r.gestor,
        temComentarios: r.comentarios !== null,
        entregaveis: r.entregaveis.length,
        abertos: r.entregaveis.filter((e) => !e.concluidoEm).length,
      })),
      podeRegistrar: acesso.permissoes.registrar && ativo,
    };
  }
}

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "2026-12-01" → "1º de dezembro de 2026". */
export function dataPorExtenso(dia: Dia): string {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  return `${d === 1 ? "1º" : d} de ${MESES[m - 1]} de ${a}`;
}
