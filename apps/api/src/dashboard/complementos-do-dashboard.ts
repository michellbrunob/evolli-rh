import type { Indicador } from "./indicadores-do-ano";

/**
 * T247 (AJ-22) — o que o Dashboard lê além dos indicadores do ano:
 * recrutamento (funil dos últimos 90 dias e tempo até contratar) e o eNPS
 * por departamento. Funções puras; a leitura fica no serviço.
 */

const MINIMO = 3;
const DIA = 86_400_000;

type Etapa =
  "inscritos" | "triagem" | "entrevista" | "aprovados" | "reprovados";
const ORDEM: Readonly<Record<Exclude<Etapa, "reprovados">, number>> = {
  inscritos: 0,
  triagem: 1,
  entrevista: 2,
  aprovados: 3,
};

export interface VagaDoDashboard {
  readonly area: string | null;
  /** `AAAA-MM-DD`. */
  readonly publicadaEm: string | null;
  readonly primeiraContratacaoEm: string | null;
  readonly candidaturas: readonly {
    readonly etapa: Etapa;
    readonly etapaAntesDaReprovacao: Etapa | null;
  }[];
}

export interface RecrutamentoDoDashboard {
  /** Vagas publicadas nos últimos 90 dias e até onde cada pessoa chegou. */
  readonly funil: {
    readonly vagas: number;
    readonly inscritos: number;
    readonly triagem: number;
    readonly entrevista: number;
    readonly aprovados: number;
  };
  /** Vagas com a primeira contratação nos últimos 12 meses. */
  readonly vagasFechadas: number;
  /** Mediana dos dias entre publicar e contratar. */
  readonly tempoAteContratar: Indicador;
  readonly porArea: readonly {
    readonly rotulo: string;
    readonly vagas: number;
    readonly dias: number;
  }[];
}

const dia = (d: string) => new Date(`${d}T00:00:00Z`).getTime();

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
}

/** A etapa mais alta que a candidatura alcançou (0 a 3). */
function alcance(c: VagaDoDashboard["candidaturas"][number]): number {
  const e = c.etapa === "reprovados" ? c.etapaAntesDaReprovacao : c.etapa;
  if (e === null || e === "reprovados") return 0;
  return ORDEM[e];
}

export function calcularRecrutamento(
  vagas: readonly VagaDoDashboard[],
  hoje: string,
): RecrutamentoDoDashboard {
  const agora = dia(hoje);
  const recentes = vagas.filter(
    (v) => v.publicadaEm !== null && agora - dia(v.publicadaEm) <= 90 * DIA,
  );
  const alcances = recentes.flatMap((v) => v.candidaturas.map(alcance));
  const chegaram = (n: number) => alcances.filter((a) => a >= n).length;

  const fechadas = vagas
    .filter(
      (v) =>
        v.publicadaEm !== null &&
        v.primeiraContratacaoEm !== null &&
        agora - dia(v.primeiraContratacaoEm) <= 365 * DIA,
    )
    .map((v) => ({
      area: v.area?.trim() || "Sem área",
      dias: Math.max(
        0,
        Math.round((dia(v.primeiraContratacaoEm!) - dia(v.publicadaEm!)) / DIA),
      ),
    }));
  const areas = new Map<string, number[]>();
  for (const f of fechadas)
    areas.set(f.area, [...(areas.get(f.area) ?? []), f.dias]);

  return {
    funil: {
      vagas: recentes.length,
      inscritos: chegaram(0),
      triagem: chegaram(1),
      entrevista: chegaram(2),
      aprovados: chegaram(3),
    },
    vagasFechadas: fechadas.length,
    tempoAteContratar:
      fechadas.length > 0
        ? {
            valor: Math.round(mediana(fechadas.map((f) => f.dias))),
            motivo: null,
          }
        : { valor: null, motivo: "sem vagas fechadas" },
    porArea: [...areas.entries()]
      .map(([rotulo, d]) => ({
        rotulo,
        vagas: d.length,
        dias: Math.round(mediana(d)),
      }))
      .sort(
        (a, b) =>
          Number(a.rotulo === "Sem área") - Number(b.rotulo === "Sem área") ||
          b.vagas - a.vagas ||
          a.rotulo.localeCompare(b.rotulo),
      ),
  };
}

export interface EnpsPorGrupo {
  readonly itens: readonly {
    readonly rotulo: string;
    readonly respostas: number;
    readonly enps: number;
  }[];
  /** Grupos com menos respostas que o mínimo (não aparecem). */
  readonly escondidos: number;
}

/** eNPS = % promotores (9–10) − % detratores (0–6), por grupo com o mínimo. */
export function enpsPorGrupo(
  notas: readonly { readonly grupo: string | null; readonly nota: number }[],
  minimo: number,
): EnpsPorGrupo {
  const grupos = new Map<string, number[]>();
  for (const n of notas) {
    const g = n.grupo?.trim() || "Sem departamento";
    grupos.set(g, [...(grupos.get(g) ?? []), n.nota]);
  }
  const corte = Math.max(MINIMO, minimo);
  const visiveis = [...grupos.entries()].filter(([, l]) => l.length >= corte);
  return {
    itens: visiveis
      .map(([rotulo, l]) => ({
        rotulo,
        respostas: l.length,
        enps:
          Math.round(
            ((l.filter((x) => x >= 9).length - l.filter((x) => x <= 6).length) /
              l.length) *
              100,
          ) || 0,
      }))
      .sort((a, b) => b.enps - a.enps || a.rotulo.localeCompare(b.rotulo)),
    escondidos: grupos.size - visiveis.length,
  };
}
