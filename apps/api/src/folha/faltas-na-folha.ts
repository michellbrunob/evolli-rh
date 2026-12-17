import { Prisma } from "@prisma/client";
import {
  dataDoDia,
  diaDe,
  somarDias,
} from "../pessoas/ausencias/calculo-ausencias";
import { carregarCalendarioDasFaltas } from "../pessoas/ausencias/carregar-calendario-das-faltas";
import {
  centavosPorDias,
  diasDeDescanso,
  diasDoDesconto,
  memoriaDasFaltas,
  memoriaDoDsr,
  segundaDaSemana,
  VINCULOS_COM_DESCONTO_DE_FALTA,
} from "../pessoas/ausencias/desconto-das-faltas";
import { STATUS_QUE_VALEM } from "../pessoas/escala/ausencias-que-valem";
import { salarioProporcional } from "./calculo-folha";
import {
  centavosDoDecimal,
  type Competencia,
  fimDaCompetencia,
  inicioDaCompetencia,
  reaisNoTexto,
} from "./regras-folha";

/**
 * T258 — as faltas sem justificativa do mês (Férias e ausências) viram dois
 * descontos na folha: "Faltas sem justificativa" e "DSR das faltas". A
 * regra é a de `desconto-das-faltas.ts`; a soma nunca passa do salário do
 * mês. Sem salário na linha do tempo, nada é calculado.
 */
export const RUBRICA_FALTAS = "AUSENCIA_FALTAS";
export const RUBRICA_DSR = "AUSENCIA_DSR";
/** As colunas de faltas e DSR: as do sistema e as que a empresa criou. */
export const FALTAS_OU_DSR = /^(FALTAS?|DSR|AUSENCIA_FALTAS|AUSENCIA_DSR)$/;

export interface PessoaComFaltas {
  readonly vinculoId: string;
  readonly tipo: string;
  readonly dataAdmissao: Date | null;
}

export interface DescontoDasFaltas {
  readonly faltas: { centavos: number; memoria: string } | null;
  readonly dsr: { centavos: number; memoria: string } | null;
  /** Dias descontados de cada ausência no mês. */
  readonly porFalta: ReadonlyMap<string, number>;
}

export async function descontosDasFaltas(
  db: Prisma.TransactionClient,
  empresaId: string,
  c: Competencia,
  pessoas: readonly PessoaComFaltas[],
): Promise<Map<string, DescontoDasFaltas>> {
  const resultado = new Map<string, DescontoDasFaltas>();
  const de = diaDe(inicioDaCompetencia(c));
  const ate = diaDe(fimDaCompetencia(c));
  // A semana que cruza o mês: a falta de antes diz em que mês o descanso cai.
  const desde = segundaDaSemana(de);
  const alvo = pessoas.filter((p) =>
    VINCULOS_COM_DESCONTO_DE_FALTA.has(p.tipo),
  );
  if (alvo.length === 0) return resultado;
  const faltas = await db.ausencia.findMany({
    where: {
      empresaId,
      vinculoId: { in: alvo.map((p) => p.vinculoId) },
      tipo: "falta_sem_justificativa",
      status: { in: [...STATUS_QUE_VALEM] },
      excluidaEm: null,
      descontarNaFolha: true,
      inicio: { lte: dataDoDia(ate) },
      fim: { gte: dataDoDia(desde) },
    },
    select: {
      id: true,
      vinculoId: true,
      inicio: true,
      fim: true,
      descontarDsr: true,
    },
    orderBy: { inicio: "asc" },
  });
  const comFalta = [...new Set(faltas.map((f) => f.vinculoId))];
  if (comFalta.length === 0) return resultado;
  const [calendarios, salarios] = await Promise.all([
    carregarCalendarioDasFaltas(
      db,
      empresaId,
      comFalta,
      desde,
      somarDias(ate, 6),
    ),
    db.alteracaoSalarial.findMany({
      where: {
        empresaId,
        vinculoId: { in: comFalta },
        removidaEm: null,
        vigenciaInicio: { lte: fimDaCompetencia(c) },
      },
      orderBy: [{ vigenciaInicio: "desc" }, { criadoEm: "desc" }],
      select: { vinculoId: true, salarioBruto: true },
    }),
  ]);
  for (const p of alvo) {
    const calendario = calendarios.get(p.vinculoId);
    const salario = centavosDoDecimal(
      salarios.find((s) => s.vinculoId === p.vinculoId)?.salarioBruto ?? null,
    );
    if (!calendario || !salario) continue;
    const dias = diasDoDesconto(
      de,
      ate,
      faltas
        .filter((f) => f.vinculoId === p.vinculoId && f.fim !== null)
        .map((f) => ({
          id: f.id,
          // Dias fora da janela carregada não têm escala: não contam aqui.
          inicio: diaDe(f.inicio) < desde ? desde : diaDe(f.inicio),
          fim: diaDe(f.fim!) > ate ? ate : diaDe(f.fim!),
          dsr: f.descontarDsr,
        })),
      calendario,
    );
    const admissao = p.dataAdmissao ? diaDe(p.dataAdmissao) : null;
    const doMes =
      admissao && admissao.startsWith(c)
        ? salarioProporcional(salario, Number(admissao.slice(8, 10))).centavos
        : salario;
    const vFaltas = centavosPorDias(salario, dias.dias.length, doMes);
    const vDsr = centavosPorDias(
      salario,
      diasDeDescanso(dias.descansos),
      doMes - vFaltas,
    );
    resultado.set(p.vinculoId, {
      porFalta: dias.porFalta,
      faltas:
        vFaltas > 0
          ? {
              centavos: vFaltas,
              memoria: memoriaDasFaltas(
                dias,
                reaisNoTexto(salario),
                reaisNoTexto(vFaltas),
              ),
            }
          : null,
      dsr:
        vDsr > 0
          ? {
              centavos: vDsr,
              memoria: memoriaDoDsr(
                dias,
                reaisNoTexto(salario),
                reaisNoTexto(vDsr),
              ),
            }
          : null,
    });
  }
  return resultado;
}
