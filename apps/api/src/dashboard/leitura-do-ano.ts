import type { ModeloPesquisa, Prisma } from "@prisma/client";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import {
  STATUS_QUE_OCUPAM,
  dataDoDia,
  diaDe,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import { montarResultados } from "../pesquisas/calculo-resultados";
import type { Secao, ValorRespondido } from "../pesquisas/pesquisas.types";
import {
  escolaridadeDoCadastro,
  type FormacaoDoCadastro,
} from "./escolaridade-do-cadastro";
import { generoDoCadastro } from "./genero-do-cadastro";
import {
  calcularIndicadoresDoAno,
  type OpcoesDosIndicadores,
  type AusenciaDoAno,
  type BeneficioDoAno,
  type FamiliaDePesquisa,
  type Grupo,
  type IndicadoresDoAno,
  type MovimentoDoAno,
  type PeriodoDoRelatorio,
  type PesquisaDoAno,
  type ReinicioDoAno,
  type VinculoDoAno,
} from "./indicadores-do-ano";

/**
 * T223 — a leitura do banco para a fonte única (`indicadoresDoAno`): tudo
 * da EMPRESA ATIVA, só os campos que os cálculos usam (nenhum nome de
 * pessoa sai daqui: só ids, datas, contagens e os nomes dos grupos). Quem
 * tem desativação vigente na empresa (cadastro na lixeira) fica de fora.
 */

type Db = Prisma.TransactionClient;

/** O modelo da pesquisa em cada família do relatório. */
const FAMILIA_DO_MODELO: Partial<Record<ModeloPesquisa, FamiliaDePesquisa>> = {
  clima: "clima",
  pulso_clima: "clima",
  enps: "enps",
  copsoq: "nr1",
  isfb: "saude_financeira",
};

function grupo(
  g: { id: string; nome: string } | null | undefined,
): Grupo | null {
  return g ? { id: g.id, nome: g.nome } : null;
}

/** T264 — as formações da ficha de cada pessoa (as removidas, não). */
export async function formacoesPorColaborador(
  db: Db,
  empresaId: string,
  colaboradores: readonly string[],
): Promise<ReadonlyMap<string, readonly FormacaoDoCadastro[]>> {
  const linhas = await db.formacaoColaborador.findMany({
    where: {
      empresaId,
      colaboradorId: { in: [...colaboradores] },
      removidoEm: null,
    },
    select: { colaboradorId: true, tipo: true, inicio: true, conclusao: true },
  });
  const mapa = new Map<string, FormacaoDoCadastro[]>();
  for (const l of linhas) {
    mapa.set(l.colaboradorId, [
      ...(mapa.get(l.colaboradorId) ?? []),
      {
        tipo: l.tipo,
        inicio: l.inicio ? diaDe(l.inicio) : null,
        conclusao: l.conclusao ? diaDe(l.conclusao) : null,
      },
    ]);
  }
  return mapa;
}

export async function lerDadosDoAno(
  db: Db,
  empresaId: string,
  periodo: PeriodoDoRelatorio,
): Promise<
  Omit<Parameters<typeof calcularIndicadoresDoAno>[0], "periodo" | "hoje">
> {
  const fim = dataDoDia(periodo.fim);
  const inicio = dataDoDia(periodo.inicio);

  // Vínculos efetivados que podem estar ativos em algum dia do período.
  const linhas = await db.vinculoFuncional.findMany({
    where: {
      empresaId,
      situacao: { in: ["ativo", "encerrado"] },
      dataAdmissao: { lte: fim },
      OR: [{ situacao: "ativo" }, { dataDesligamento: { gte: inicio } }],
      colaborador: semDesativacaoVigente(empresaId),
    },
    select: {
      id: true,
      colaboradorId: true,
      tipo: true,
      situacao: true,
      dataAdmissao: true,
      dataDesligamento: true,
      contrato: {
        select: {
          nivel: true,
          gestorDiretoColaboradorId: true,
          salarioBruto: true,
        },
      },
      alocacoes: {
        orderBy: { vigenteDe: "desc" },
        select: {
          vigenteDe: true,
          departamento: { select: { id: true, nome: true } },
          unidadeOrganizacional: { select: { id: true, nome: true } },
          centroCusto: { select: { id: true, nome: true } },
          area: { select: { id: true, nome: true } },
          cargo: { select: { id: true, nome: true } },
        },
      },
      alteracoesSalariais: {
        where: { removidaEm: null },
        orderBy: { vigenciaInicio: "desc" },
        select: { vigenciaInicio: true, salarioBruto: true },
      },
    },
    orderBy: { id: "asc" },
  });
  // Encerrado sem data de desligamento não tem como entrar na conta.
  const validos = linhas.filter(
    (v) => v.situacao === "ativo" || v.dataDesligamento !== null,
  );
  const colaboradores = [...new Set(validos.map((v) => v.colaboradorId))];
  const perfis = await db.perfilPessoalColaborador.findMany({
    where: { empresaId, colaboradorId: { in: colaboradores } },
    select: {
      colaboradorId: true,
      dataNascimento: true,
      genero: true,
      sexo: true,
      escolaridade: true,
    },
  });
  const perfilDe = new Map(perfis.map((p) => [p.colaboradorId, p]));
  const formacoesDe = await formacoesPorColaborador(
    db,
    empresaId,
    colaboradores,
  );

  const vinculos: VinculoDoAno[] = validos.map((v) => {
    const desligamento =
      v.situacao === "encerrado" && v.dataDesligamento
        ? diaDe(v.dataDesligamento)
        : null;
    // A lotação e o salário do fim do período (ou da saída, para quem saiu).
    const referencia =
      desligamento !== null && desligamento < periodo.fim
        ? desligamento
        : periodo.fim;
    const lotacao =
      v.alocacoes.find((a) => diaDe(a.vigenteDe) <= referencia) ??
      v.alocacoes[v.alocacoes.length - 1] ??
      null;
    const linhaSalarial = v.alteracoesSalariais.find(
      (s) => diaDe(s.vigenciaInicio) <= referencia,
    );
    const salario = linhaSalarial
      ? Number(linhaSalarial.salarioBruto)
      : v.alteracoesSalariais.length === 0 && v.contrato?.salarioBruto
        ? Number(v.contrato.salarioBruto)
        : null;
    const perfil = perfilDe.get(v.colaboradorId);
    return {
      id: v.id,
      colaboradorId: v.colaboradorId,
      tipo: v.tipo,
      admissao: diaDe(v.dataAdmissao),
      desligamento,
      departamento: grupo(lotacao?.departamento),
      unidade: grupo(lotacao?.unidadeOrganizacional),
      centroDeCusto: grupo(lotacao?.centroCusto),
      area: grupo(lotacao?.area),
      cargo: grupo(lotacao?.cargo),
      nivel: v.contrato?.nivel ?? null,
      gestorColaboradorId: v.contrato?.gestorDiretoColaboradorId ?? null,
      salario,
      nascimento: perfil?.dataNascimento ? diaDe(perfil.dataNascimento) : null,
      sexo: generoDoCadastro(perfil),
      escolaridade: escolaridadeDoCadastro(
        formacoesDe.get(v.colaboradorId) ?? [],
        perfil?.escolaridade,
        periodo.fim,
      ),
    };
  });
  const ids = vinculos.map((v) => v.id);

  const movimentacoes = await db.movimentacaoFuncional.findMany({
    where: {
      empresaId,
      status: "efetivada",
      tipo: { in: ["transferencia_organizacional", "mudanca_cargo"] },
      vigenciaInicio: { gte: inicio, lte: fim },
      vinculoId: { in: ids },
    },
    select: { tipo: true, motivoCodigo: true, vigenciaInicio: true },
  });
  const movimentos: MovimentoDoAno[] = movimentacoes.map((m) => ({
    tipo: m.tipo as MovimentoDoAno["tipo"],
    promocao: m.motivoCodigo === "promocao",
    vigencia: diaDe(m.vigenciaInicio),
  }));

  const linhasDeAusencia = await db.ausencia.findMany({
    where: {
      empresaId,
      vinculoId: { in: ids },
      excluidaEm: null,
      status: { in: [...STATUS_QUE_OCUPAM] },
    },
    select: {
      vinculoId: true,
      tipo: true,
      status: true,
      inicio: true,
      fim: true,
      diasVendidos: true,
      periodoAquisitivoInicio: true,
    },
  });
  const ausencias: AusenciaDoAno[] = linhasDeAusencia.map((a) => ({
    vinculoId: a.vinculoId,
    tipo: a.tipo,
    status: a.status,
    inicio: diaDe(a.inicio),
    fim: a.fim ? diaDe(a.fim) : null,
    diasVendidos: a.diasVendidos,
    periodoAquisitivoInicio: a.periodoAquisitivoInicio
      ? diaDe(a.periodoAquisitivoInicio)
      : null,
  }));

  const linhasDeReinicio = await db.reinicioPeriodoAquisitivo.findMany({
    where: { empresaId, vinculoId: { in: ids }, removidoEm: null },
    select: {
      vinculoId: true,
      inicio: true,
      motivo: true,
      diasPeriodoAnterior: true,
    },
  });
  const reinicios: ReinicioDoAno[] = linhasDeReinicio.map((r) => ({
    vinculoId: r.vinculoId,
    inicio: diaDe(r.inicio),
    motivo: r.motivo,
    dias: r.diasPeriodoAnterior,
  }));

  // Benefícios vigentes no fim do período, com as pessoas ativas nele.
  const ativosNoFim = new Set(
    vinculos
      .filter(
        (v) =>
          v.admissao <= periodo.fim &&
          (v.desligamento === null || v.desligamento > periodo.fim),
      )
      .map((v) => v.colaboradorId),
  );
  const linhasDeBeneficio = await db.beneficio.findMany({
    where: {
      empresaId,
      excluidoEm: null,
      inicio: { lte: fim },
      OR: [{ fim: null }, { fim: { gte: fim } }],
      // No ano corrente, o encerrado não está mais ativo.
      ...(periodo.ateHoje ? { situacao: { not: "encerrado" as const } } : {}),
    },
    select: {
      nome: true,
      categoria: true,
      pessoas: {
        where: {
          removidoEm: null,
          aPartirDe: { lte: fim },
          OR: [{ ate: null }, { ate: { gte: fim } }],
        },
        select: { colaboradorId: true },
      },
    },
    orderBy: { nome: "asc" },
  });
  const beneficios: BeneficioDoAno[] = linhasDeBeneficio.map((b) => ({
    nome: b.nome,
    categoria: b.categoria,
    pessoas: new Set(
      b.pessoas.map((p) => p.colaboradorId).filter((c) => ativosNoFim.has(c)),
    ).size,
  }));

  const pesquisas = await lerPesquisasDoAno(db, empresaId, periodo);
  return {
    vinculos,
    movimentos,
    ausencias,
    reinicios,
    beneficios,
    pesquisas,
  };
}

/**
 * As pesquisas de clima, eNPS, NR-1 e saúde financeira publicadas no
 * período, com o resultado agregado já com o mínimo de respostas aplicado
 * (sem o mínimo, nenhum número sai — vale para qualquer identificação).
 */
async function lerPesquisasDoAno(
  db: Db,
  empresaId: string,
  periodo: PeriodoDoRelatorio,
): Promise<PesquisaDoAno[]> {
  const ateOFim = new Date(
    dataDoDia(periodo.fim).getTime() + 86_400_000 + 3 * 3_600_000,
  );
  const desde = new Date(dataDoDia(periodo.inicio).getTime() + 3 * 3_600_000);
  const linhas = await db.pesquisa.findMany({
    where: {
      empresaId,
      excluidaEm: null,
      status: { in: ["ativa", "pausada", "finalizada"] },
      modelo: { in: Object.keys(FAMILIA_DO_MODELO) as ModeloPesquisa[] },
      publicadaEm: { gte: desde, lt: ateOFim },
    },
    orderBy: [{ publicadaEm: "desc" }, { id: "asc" }],
    select: {
      id: true,
      modelo: true,
      status: true,
      identificacao: true,
      secoes: true,
      minimoPorGrupo: true,
      _count: { select: { participantes: true } },
      respostas: { select: { valores: true, respondidaEm: true } },
    },
  });
  return linhas.map((p) => {
    const minimo = Math.max(3, p.minimoPorGrupo);
    const r = montarResultados({
      pesquisaId: p.id,
      secoes: p.secoes as unknown as Secao[],
      respostas: p.respostas.map((x) => ({
        valores: x.valores as unknown as ValorRespondido[],
        autor: null,
        grupos: {},
        respondidaEm: x.respondidaEm,
      })),
      participantes: null,
      nomesDosGrupos: new Map(),
      minimoPorGrupo: minimo,
      filtro: null,
      recortes: [],
      identificada: false,
      // O relatório nunca mostra número abaixo do mínimo.
      minimoNaVisaoGeral: true,
    });
    return {
      familia: FAMILIA_DO_MODELO[p.modelo]!,
      status: p.status,
      respostas: p.respostas.length,
      participantes:
        p.identificacao === "anonima" ? null : p._count.participantes,
      minimo,
      enps: r.indicadores.enps?.indice ?? null,
      mediaGeral: r.indicadores.mediaGeral,
    };
  });
}

/** A fonte única: os indicadores do ano da empresa (D4). */
export async function indicadoresDoAno(
  db: Db,
  empresaId: string,
  periodo: PeriodoDoRelatorio,
  hoje: Dia,
  opcoes: OpcoesDosIndicadores = {},
): Promise<IndicadoresDoAno> {
  const dados = await lerDadosDoAno(db, empresaId, periodo);
  return calcularIndicadoresDoAno({ periodo, hoje, ...dados }, opcoes);
}
