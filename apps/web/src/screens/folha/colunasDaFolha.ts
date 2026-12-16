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
  if (/aviso.*indenizad/.test(n))
    return { inss: false, irrf: false, fgts: true };
  if (/abono pecuniario/.test(n)) return NADA;
  if (/dinheiro|especie|na conta/.test(n))
    return { inss: true, irrf: true, fgts: true };
  if (/premio|abono|ajuda de custo|complemento de (auxilio|beneficio)/.test(n))
    return { inss: false, irrf: true, fgts: false };
  if (
    /vale[- ]?transporte|transporte|refeicao|alimentacao|cesta|beneficio|plano de saude|assistencia medica|odonto|seguro de vida|reembolso|diaria|creche|baba|salario[- ]familia|indenizad|\b(vr|va|vt)\b/.test(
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

export interface RascunhoDasColunas {
  /** As colunas existentes, com as mudanças locais. */
  readonly colunas: readonly RubricaDaFolha[];
  readonly novas: readonly (NovaColuna & { readonly chaveLocal: string })[];
  readonly excluir: readonly string[];
}

const CAMPOS = [
  "ativa",
  "ordem",
  "incideInss",
  "incideIrrf",
  "incideFgts",
] as const;

/** O que mudou em relação ao que veio do servidor. */
export function mudancasDoRascunho(
  originais: readonly RubricaDaFolha[],
  r: RascunhoDasColunas,
): MudancaDeColuna[] {
  const lista: MudancaDeColuna[] = [];
  for (const c of r.colunas) {
    if (r.excluir.includes(c.id)) continue;
    const o = originais.find((x) => x.id === c.id);
    if (!o) continue;
    const m: Record<string, unknown> = {};
    for (const k of CAMPOS) if (c[k] !== o[k]) m[k] = c[k];
    if (Object.keys(m).length > 0) lista.push({ id: c.id, ...m });
  }
  return lista;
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
    frases.push(`nova coluna ${n.nome} em ${rotulo(n.grupo)}`);
  for (const id of r.excluir) {
    const o = originais.find((x) => x.id === id);
    if (o) frases.push(`${o.nome} excluída`);
  }
  for (const m of mudancasDoRascunho(originais, r)) {
    const o = originais.find((x) => x.id === m.id);
    if (!o) continue;
    if (m.ativa !== undefined)
      frases.push(m.ativa ? `${o.nome} aparece` : `${o.nome} escondida`);
    else if (m.ordem !== undefined && Object.keys(m).length === 2)
      frases.push(`${o.nome} mudou de posição`);
    else frases.push(`${o.nome} com outra incidência`);
  }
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
    fgts: c.incideFgts ?? (c.incideInss !== null ? inss : s.fgts),
  };
}
