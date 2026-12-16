/**
 * T258 (paridade, entrega 2) — regras da tela de colunas: rótulos dos
 * grupos e das origens, a sugestão de incidência pelo nome (a mesma tabela
 * do servidor, para pré-marcar a coluna nova) e o que mudou no rascunho.
 */
import type {
  ColunasParaSalvar,
  FormatoDaColuna,
  GrupoDaColuna,
  Incidencia,
  MudancaDeColuna,
  NovaColuna,
  OrigemDaColuna,
  RubricaDaFolha,
} from "../../api/folhaClient";

export const GRUPOS_DA_COLUNA: readonly {
  readonly id: GrupoDaColuna;
  readonly rotulo: string;
  readonly texto: string;
}[] = [
  { id: "ganhos", rotulo: "Ganhos", texto: "O que a pessoa recebe todo mês." },
  {
    id: "adicionais",
    rotulo: "Adicionais",
    texto: "Extras do mês, como horas extras e comissão.",
  },
  {
    id: "descontos",
    rotulo: "Descontos",
    texto: "Saem do valor que a pessoa recebe.",
  },
  {
    id: "empresa",
    rotulo: "Custo da empresa",
    texto: "Pagos pela empresa. Não mudam o líquido.",
  },
];

export const ORIGEM_DA_COLUNA: Readonly<Record<OrigemDaColuna, string>> = {
  cadastro: "Vem do cadastro",
  lei: "Informada pela contabilidade",
  beneficios: "Vem de Benefícios",
  ausencias: "Vem de Férias e ausências",
  padrao: "Padrão",
  rh: "Criada pelo RH",
};

const sem = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** O nome como o servidor compara (sem acento, espaço ou pontuação). */
export function nomeComparavel(nome: string): string {
  return sem(nome).replace(/[^a-z0-9]+/g, "");
}

const NADA: Incidencia = { inss: false, irrf: false, fgts: false };

/** Tabela de incidências pelo nome (a mesma do servidor). */
export function sugestaoDeIncidencia(
  nome: string,
  grupo: GrupoDaColuna,
  formato: FormatoDaColuna,
): Incidencia {
  if (formato === "quantidade" || grupo === "descontos" || grupo === "empresa")
    return NADA;
  const n = sem(nome);
  if (/aviso.*indeniz/.test(n)) return { inss: false, irrf: false, fgts: true };
  if (/abono pecuni/.test(n)) return NADA;
  if (/dinheiro|especie|na conta/.test(n))
    return { inss: true, irrf: true, fgts: true };
  if (/premio|abono|ajuda de custo|complement.*(auxilio|beneficio)/.test(n))
    return { inss: false, irrf: true, fgts: false };
  if (
    /transporte|refeic|alim|cesta|benef|plano de saude|assistencia medica|odonto|seguro de vida|reembols|diaria|creche|\bbaba\b|salario[- ]?familia|indenizad|\b(vr|va|vt)\b/.test(
      n,
    )
  )
    return NADA;
  return { inss: true, irrf: true, fgts: true };
}

/** "INSS, IRRF e FGTS", "só IRRF", "nenhum dos três". */
export function textoDaIncidencia(i: Incidencia): string {
  const l = [i.inss && "INSS", i.irrf && "IRRF", i.fgts && "FGTS"].filter(
    Boolean,
  ) as string[];
  if (l.length === 0) return "nenhum dos três";
  if (l.length === 1) return `só ${l[0]}`;
  return `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`;
}

/** Verbas que costumam ser de cada pessoa: "mesmo valor para todos" não serve. */
export function verbaIndividual(nome: string): boolean {
  return /consignad|emprestimo|pensao|adiantamento|falta|atraso|penhora|coparticipacao|comissao|hora extra|horas extras|adicional noturno|multa/.test(
    sem(nome),
  );
}

/** A coluna aceita marcar INSS, IRRF e FGTS? */
export function aceitaIncidencia(c: {
  grupo: GrupoDaColuna;
  formato: FormatoDaColuna;
  origem?: OrigemDaColuna;
}): boolean {
  return (
    (c.grupo === "ganhos" || c.grupo === "adicionais") &&
    c.formato === "moeda" &&
    c.origem !== "cadastro" &&
    c.origem !== "lei"
  );
}

/** Pode esconder (salário, INSS, IRRF e FGTS ficam sempre). */
export function podeEsconder(c: { origem: OrigemDaColuna }): boolean {
  return c.origem !== "cadastro" && c.origem !== "lei";
}

export type ColunaNova = NovaColuna & { readonly chaveLocal: string };

export interface RascunhoDasColunas {
  /** As colunas existentes, com as mudanças locais. */
  readonly colunas: readonly RubricaDaFolha[];
  readonly novas: readonly ColunaNova[];
  readonly excluir: readonly string[];
}

/** Uma linha da tela: a coluna que já existe ou a que ainda vai nascer. */
export type LinhaDeColuna =
  | {
      readonly tipo: "existente";
      readonly id: string;
      readonly c: RubricaDaFolha;
    }
  | { readonly tipo: "nova"; readonly id: string; readonly c: ColunaNova };

/** As linhas do grupo na ordem do rascunho; a nova sem posição vai ao fim. */
export function linhasDoGrupo(
  r: RascunhoDasColunas,
  grupo: GrupoDaColuna,
): LinhaDeColuna[] {
  const ordem = (l: LinhaDeColuna) => l.c.ordem ?? Number.MAX_SAFE_INTEGER;
  return [
    ...r.colunas
      .filter((c) => c.grupo === grupo && !r.excluir.includes(c.id))
      .map((c) => ({ tipo: "existente" as const, id: c.id, c })),
    ...r.novas
      .filter((c) => c.grupo === grupo)
      .map((c) => ({ tipo: "nova" as const, id: c.chaveLocal, c })),
  ].sort((a, b) => ordem(a) - ordem(b));
}

/** Troca a linha de lugar com a vizinha (as novas também andam). */
export function moverColuna(
  r: RascunhoDasColunas,
  grupo: GrupoDaColuna,
  id: string,
  passo: -1 | 1,
): RascunhoDasColunas {
  const linhas = linhasDoGrupo(r, grupo);
  const i = linhas.findIndex((l) => l.id === id);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= linhas.length) return r;
  [linhas[i], linhas[j]] = [linhas[j]!, linhas[i]!];
  const ordem = new Map(linhas.map((l, k) => [l.id, k + 1]));
  return {
    ...r,
    colunas: r.colunas.map((c) =>
      ordem.has(c.id) ? { ...c, ordem: ordem.get(c.id)! } : c,
    ),
    novas: r.novas.map((n) =>
      ordem.has(n.chaveLocal) ? { ...n, ordem: ordem.get(n.chaveLocal)! } : n,
    ),
  };
}

const INCIDENCIAS = ["incideInss", "incideIrrf", "incideFgts"] as const;

/** A sequência das colunas que já existiam continua a mesma? */
function ordemMudou(
  originais: readonly RubricaDaFolha[],
  r: RascunhoDasColunas,
  grupo: GrupoDaColuna,
): boolean {
  const linhas = linhasDoGrupo(r, grupo);
  const antes = originais
    .filter((c) => c.grupo === grupo && !r.excluir.includes(c.id))
    .sort((a, b) => a.ordem - b.ordem)
    .map((c) => c.id);
  // A nova no fim não mexe com ninguém; no meio, empurra as de baixo.
  return antes.some((id, i) => linhas[i]?.id !== id);
}

/** O que mudou em relação ao que veio do servidor. */
export function mudancasDoRascunho(
  originais: readonly RubricaDaFolha[],
  r: RascunhoDasColunas,
): MudancaDeColuna[] {
  const lista: MudancaDeColuna[] = [];
  const reordenados = new Set(
    GRUPOS_DA_COLUNA.map((g) => g.id).filter((g) =>
      ordemMudou(originais, r, g),
    ),
  );
  for (const c of r.colunas) {
    if (r.excluir.includes(c.id)) continue;
    const o = originais.find((x) => x.id === c.id);
    if (!o) continue;
    const m: Record<string, unknown> = {};
    if (c.ativa !== o.ativa) m["ativa"] = c.ativa;
    if (reordenados.has(c.grupo) && c.ordem !== o.ordem) m["ordem"] = c.ordem;
    // Vale o efeito: marcar o que a tabela já marcava não é mudança.
    const antes = incidenciaDoRascunho(o);
    const agora = incidenciaDoRascunho(c);
    if (
      antes.inss !== agora.inss ||
      antes.irrf !== agora.irrf ||
      antes.fgts !== agora.fgts
    )
      for (const k of INCIDENCIAS) if (c[k] !== o[k]) m[k] = c[k];
    if (Object.keys(m).length > 0) lista.push({ id: c.id, ...m });
  }
  return lista;
}

/** Só entrou uma nova no meio: as antigas seguem na mesma sequência. */
function mesmaSequencia(
  originais: readonly RubricaDaFolha[],
  r: RascunhoDasColunas,
  grupo: GrupoDaColuna,
): boolean {
  const agora = linhasDoGrupo(r, grupo).flatMap((l) =>
    l.tipo === "existente" ? [l.id] : [],
  );
  return !ordemMudou(
    originais,
    {
      ...r,
      novas: [],
      colunas: r.colunas.map((c) =>
        c.grupo === grupo ? { ...c, ordem: agora.indexOf(c.id) + 1 } : c,
      ),
    },
    grupo,
  );
}

/** Quantas alterações e o resumo em palavras ("nova coluna X em Ganhos"). */
export function resumoDoRascunho(
  originais: readonly RubricaDaFolha[],
  r: RascunhoDasColunas,
): { quantas: number; frases: string[] } {
  const frases: string[] = [];
  const rotulo = (g: GrupoDaColuna) =>
    GRUPOS_DA_COLUNA.find((x) => x.id === g)?.rotulo ?? g;
  for (const n of r.novas)
    frases.push(
      `nova coluna ${n.nome} em ${rotulo(n.grupo)}${n.ativa === false ? ", escondida" : ""}`,
    );
  for (const id of r.excluir) {
    const o = originais.find((x) => x.id === id);
    if (o) frases.push(`${o.nome} excluída`);
  }
  for (const m of mudancasDoRascunho(originais, r)) {
    const c = r.colunas.find((x) => x.id === m.id);
    if (!c) continue;
    if (m.ativa !== undefined)
      frases.push(m.ativa ? `${c.nome} aparece` : `${c.nome} escondida`);
    if (INCIDENCIAS.some((k) => m[k] !== undefined)) {
      const i = incidenciaDoRascunho(c);
      frases.push(
        i.inss || i.irrf || i.fgts
          ? `${c.nome} entra no cálculo de ${textoDaIncidencia(i).replace(/^só /, "")}`
          : `${c.nome} fora de INSS, IRRF e FGTS`,
      );
    }
  }
  // Trocar duas de lugar é uma mudança só, do grupo.
  for (const g of GRUPOS_DA_COLUNA)
    if (
      ordemMudou(originais, r, g.id) &&
      !(
        r.novas.some((n) => n.grupo === g.id) &&
        mesmaSequencia(originais, r, g.id)
      )
    )
      frases.push(`nova ordem em ${g.rotulo}`);
  return { quantas: frases.length, frases };
}

export function paraSalvarColunas(
  versao: number,
  originais: readonly RubricaDaFolha[],
  r: RascunhoDasColunas,
  folha: { id: string; versao: number } | null,
): ColunasParaSalvar {
  const novas = r.novas.map(({ chaveLocal: _, ...n }) => n);
  return {
    versao,
    mudancas: mudancasDoRascunho(originais, r),
    novas,
    excluir: r.excluir,
    ...(folha && novas.some((n) => n.valorParaTodos !== undefined)
      ? { folha }
      : {}),
  };
}

/** A incidência que vale no rascunho (a mesma regra do servidor). */
export function incidenciaDoRascunho(c: {
  nome: string;
  grupo: GrupoDaColuna;
  formato: FormatoDaColuna;
  origem?: OrigemDaColuna;
  incideInss: boolean | null;
  incideIrrf: boolean | null;
  incideFgts: boolean | null;
}): Incidencia {
  if (
    c.formato === "quantidade" ||
    c.grupo === "descontos" ||
    c.grupo === "empresa"
  )
    return NADA;
  const s = sugestaoDeIncidencia(c.nome, c.grupo, c.formato);
  const inss = c.incideInss ?? s.inss;
  return {
    inss,
    irrf: c.incideIrrf ?? s.irrf,
    // Sem marca, o FGTS acompanha o INSS, menos onde a tabela os separa.
    fgts:
      c.incideFgts ??
      (c.incideInss !== null && s.fgts === s.inss ? inss : s.fgts),
  };
}
