/**
 * T232 — regras do funil da vaga, como na referência (R-13, R-14, R-16):
 * busca por nome, e-mail, cargo ou cidade; filtros da janela "Filtrar
 * candidatos" (novos, com currículo e cidades) e a contagem do botão; o
 * "novo" (até 48 horas e ainda em Inscritos); a linha do cartão (cargo ·
 * cidade); o tempo desde a inscrição; os rótulos das janelas de reprovar e
 * aprovar e o desfazer de uma mudança feita em lote. Sem IA (sem nota).
 */
import type { CandidaturaDoFunil, Etapa } from "../../api/recrutamentoClient";
import { plural } from "../../format/plural";
import { nomeCompleto, semAcento } from "./regrasDoRecrutamento";

/** Cartões por coluna do quadro antes do "Mostrar mais". */
export const POR_COLUNA = 40;
/** Linhas da lista antes do "Mostrar mais". */
export const POR_PAGINA_DA_LISTA = 50;
/** Quantas cidades a janela de filtros lista (as mais frequentes). */
export const CIDADES_NO_FILTRO = 12;
const NOVO_MS = 48 * 3_600_000;

export interface FiltrosDoFunil {
  readonly novos: boolean;
  readonly comCurriculo: boolean;
  readonly cidades: readonly string[];
}

export const SEM_FILTRO: FiltrosDoFunil = {
  novos: false,
  comCurriculo: false,
  cidades: [],
};

/** Quantos filtros estão ligados (o número no botão "Filtrar"). */
export function quantosFiltrosDoFunil(f: FiltrosDoFunil): number {
  return (
    (f.novos ? 1 : 0) + (f.comCurriculo ? 1 : 0) + (f.cidades.length ? 1 : 0)
  );
}

/** Novo: chegou nas últimas 48 horas e ainda está em Inscritos. */
export function ehNovo(
  c: Pick<CandidaturaDoFunil, "criadoEm" | "etapa">,
  agora: Date = new Date(),
): boolean {
  return (
    c.etapa === "inscritos" &&
    agora.getTime() - new Date(c.criadoEm).getTime() <= NOVO_MS
  );
}

/** A busca do funil: nome, e-mail, cargo ou cidade (sem acento). */
export function atendeABusca(c: CandidaturaDoFunil, busca: string): boolean {
  const termo = semAcento(busca.trim());
  if (!termo) return true;
  return [nomeCompleto(c), c.email, c.cargoDesejado ?? "", c.cidade ?? ""].some(
    (campo) => campo && semAcento(campo).includes(termo),
  );
}

export function atendeAosFiltros(
  c: CandidaturaDoFunil,
  f: FiltrosDoFunil,
  agora: Date = new Date(),
): boolean {
  if (f.novos && !ehNovo(c, agora)) return false;
  if (f.comCurriculo && !c.temCurriculo) return false;
  if (f.cidades.length && !f.cidades.includes(c.cidade ?? "")) return false;
  return true;
}

export function filtrarDoFunil(
  lista: readonly CandidaturaDoFunil[],
  busca: string,
  f: FiltrosDoFunil,
  etapa: Etapa | null,
  agora: Date = new Date(),
): CandidaturaDoFunil[] {
  return lista.filter(
    (c) =>
      (!etapa || c.etapa === etapa) &&
      atendeABusca(c, busca) &&
      atendeAosFiltros(c, f, agora),
  );
}

/** As cidades da janela de filtros: as mais frequentes, com a contagem. */
export function cidadesDoFiltro(
  lista: readonly CandidaturaDoFunil[],
): { cidade: string; total: number }[] {
  const contagem = new Map<string, number>();
  for (const c of lista) {
    if (c.cidade) contagem.set(c.cidade, (contagem.get(c.cidade) ?? 0) + 1);
  }
  return [...contagem]
    .map(([cidade, total]) => ({ cidade, total }))
    .sort(
      (a, b) => b.total - a.total || a.cidade.localeCompare(b.cidade, "pt-BR"),
    )
    .slice(0, CIDADES_NO_FILTRO);
}

/** A segunda linha do cartão: "cargo · cidade" (ou a UF, sem cidade). */
export function linhaDoCandidato(
  c: Pick<CandidaturaDoFunil, "cargoDesejado" | "cidade" | "uf">,
): string {
  const lugar = c.cidade?.trim() || c.uf?.trim() || null;
  return [c.cargoDesejado?.trim() || null, lugar].filter(Boolean).join(" · ");
}

/** O tempo desde a inscrição: "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias". */
export function haQuanto(iso: string, agora: Date = new Date()): string {
  const minutos = Math.floor(
    (agora.getTime() - new Date(iso).getTime()) / 60_000,
  );
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  if (horas < 48) return "ontem";
  const diasPassados = Math.floor(horas / 24);
  if (diasPassados < 30) return `há ${diasPassados} dias`;
  const meses = Math.floor(diasPassados / 30);
  if (meses < 12) return meses === 1 ? "há 1 mês" : `há ${meses} meses`;
  const anos = Math.floor(meses / 12);
  return anos === 1 ? "há 1 ano" : `há ${anos} anos`;
}

/** "Ana", "Ana e Bia", "Ana, Bia e mais 3". */
export function resumoDosNomes(nomes: readonly string[], ate = 2): string {
  if (nomes.length <= 1) return nomes[0] ?? "";
  if (nomes.length <= ate)
    return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
  return `${nomes.slice(0, ate).join(", ")} e mais ${nomes.length - ate}`;
}

/** O botão da janela de reprovar. */
export function rotuloDoReprovar(n: number, avisar: boolean): string {
  if (avisar)
    return n > 1 ? `Reprovar ${n} e enviar e-mail` : "Reprovar e enviar e-mail";
  return n > 1 ? `Reprovar ${n}` : "Reprovar";
}

export type DemaisCandidatos =
  "deixar" | "reprovar_avisando" | "reprovar_sem_aviso";

/**
 * "Encerrar a vaga também" só faz sentido se a vaga está aberta e não sobra
 * ninguém em andamento: ou não há outros, ou eles vão para Reprovados.
 */
export function podeEncerrarAoAprovar(
  vagaPublicada: boolean,
  emAndamento: number,
  demais: DemaisCandidatos,
): boolean {
  return vagaPublicada && (emAndamento === 0 || demais !== "deixar");
}

/** O botão da janela de aprovar. */
export function rotuloDoAprovar(
  contratar: boolean,
  emAndamento: number,
  demais: DemaisCandidatos,
): string {
  const reprova = emAndamento > 0 && demais !== "deixar";
  if (contratar)
    return reprova
      ? `Reprovar ${emAndamento} e continuar`
      : "Continuar para a admissão";
  return reprova ? `Mover e reprovar ${emAndamento}` : "Mover para Aprovados";
}

/**
 * Desfazer uma mudança em lote: cada pessoa volta para a etapa de onde
 * saiu (agrupadas por etapa, uma chamada por grupo).
 */
export function gruposParaDesfazer(
  antes: ReadonlyMap<string, Etapa>,
): { etapa: Etapa; ids: string[] }[] {
  const grupos = new Map<Etapa, string[]>();
  for (const [id, etapa] of antes)
    grupos.set(etapa, [...(grupos.get(etapa) ?? []), id]);
  return [...grupos].map(([etapa, ids]) => ({ etapa, ids }));
}

/** "1 selecionado", "3 selecionados". */
export const selecionados = (n: number) =>
  plural(n, "selecionado", "selecionados");

/** Acima disto, o gráfico de candidaturas soma por semana. */
export const DIAS_ATE_SOMAR_POR_SEMANA = 62;

/**
 * As candidaturas do gráfico de atração: dia a dia, ou somadas de 7 em 7
 * dias (a partir do primeiro) quando o período passa de 62 dias.
 */
export function serieDaAtracao(
  porDia: readonly { dia: string; total: number }[],
): {
  semanal: boolean;
  pontos: { dia: string; total: number }[];
} {
  if (porDia.length <= DIAS_ATE_SOMAR_POR_SEMANA)
    return { semanal: false, pontos: porDia.map((p) => ({ ...p })) };
  const pontos: { dia: string; total: number }[] = [];
  for (let i = 0; i < porDia.length; i += 7) {
    const semana = porDia.slice(i, i + 7);
    pontos.push({
      dia: semana[0]!.dia,
      total: semana.reduce((a, p) => a + p.total, 0),
    });
  }
  return { semanal: true, pontos };
}

/** A meta para fechar: quantos dias já foram (até o total) e o texto. */
export function andamentoDaMeta(meta: {
  metaDias: number;
  restantes: number;
}): {
  passados: number;
  texto: string;
  atrasada: boolean;
} {
  const passados = Math.min(
    meta.metaDias,
    Math.max(0, meta.metaDias - meta.restantes),
  );
  if (meta.restantes < 0)
    return {
      passados,
      atrasada: true,
      texto: plural(-meta.restantes, "dia de atraso", "dias de atraso"),
    };
  return {
    passados,
    atrasada: false,
    texto: plural(meta.restantes, "dia restante", "dias restantes"),
  };
}
