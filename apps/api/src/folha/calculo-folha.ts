/**
 * T258 (paridade, entrega 4) — cálculo de conferência de INSS e IRRF do
 * empregado e do salário proporcional de admissão. Tudo em centavos
 * inteiros; arredondamento meio para cima. O resultado é uma conferência:
 * o valor oficial é o da contabilidade (regras L-02 a L-05 e L-07 de
 * docs/decisions/t258-folha-regras-legais.md).
 *
 * O INSS segue a competência e a tabela muda todo janeiro (portaria): ano
 * sem tabela cadastrada não calcula. Até a portaria sair, o ano pode ter uma
 * tabela `prevista` (T262): calcula, e a conferência avisa que é previsão. O IRRF segue a data de pagamento e a
 * tabela vale até nova lei: usa a mais recente em vigor naquele mês.
 */

/** Alíquotas em milésimos (7,5% = 75). */
export interface TabelaDoInss {
  readonly ano: number;
  /** A portaria do ano ainda não saiu: números projetados, não oficiais. */
  readonly prevista?: boolean;
  readonly faixas: readonly {
    readonly ate: number;
    readonly aliquota: number;
  }[];
}

export interface TabelaDoIrrf {
  readonly ano: number;
  /** `ate` nulo = última faixa. Dedução em centavos. */
  readonly faixas: readonly {
    readonly ate: number | null;
    readonly aliquota: number;
    readonly deducao: number;
  }[];
  readonly dependente: number;
  readonly simplificado: number;
  /** Lei 15.270/2025: até `limite1`, reduz até `maximo1`; até `limite2`,
   *  reduz `constante − fator × bruto` (fator em milionésimos). */
  readonly reducao: {
    readonly limite1: number;
    readonly maximo1: number;
    readonly limite2: number;
    readonly constante: number;
    readonly fator: number;
  };
}

const INSS: Readonly<Record<number, TabelaDoInss>> = {
  // Portaria Interministerial MPS/MF 13/2026.
  2026: {
    ano: 2026,
    faixas: [
      { ate: 162100, aliquota: 75 },
      { ate: 290284, aliquota: 90 },
      { ate: 435427, aliquota: 120 },
      { ate: 847555, aliquota: 140 },
    ],
  },
  // PREVISÃO (T262, 17/12/2026), até a portaria de janeiro de 2027: 1ª faixa no
  // salário mínimo pela regra em vigor (R$ 1.743,00) e as demais de 2026 + 4,89%
  // (INPC em 12 meses até novembro). Ao sair a portaria, trocar os valores e
  // tirar `prevista`; o que já foi calculado vira "cálculo desatualizado".
  2027: {
    ano: 2027,
    prevista: true,
    faixas: [
      { ate: 174300, aliquota: 75 },
      { ate: 304479, aliquota: 90 },
      { ate: 456719, aliquota: 120 },
      { ate: 889000, aliquota: 140 },
    ],
  },
};

const IRRF: Readonly<Record<number, TabelaDoIrrf>> = {
  // Receita Federal, tributação de 2026; Lei 15.270/2025.
  2026: {
    ano: 2026,
    faixas: [
      { ate: 242880, aliquota: 0, deducao: 0 },
      { ate: 282665, aliquota: 75, deducao: 18216 },
      { ate: 375105, aliquota: 150, deducao: 39416 },
      { ate: 466468, aliquota: 225, deducao: 67549 },
      { ate: null, aliquota: 275, deducao: 90873 },
    ],
    dependente: 18959,
    simplificado: 60720,
    reducao: {
      limite1: 500000,
      maximo1: 31289,
      limite2: 735000,
      constante: 97862,
      fator: 133145,
    },
  },
};

const anoDe = (competencia: string) => Number(competencia.slice(0, 4));

/** Tabela do INSS da competência (AAAA-MM), ou nula se o ano não tem tabela. */
export function tabelaDoInss(competencia: string): TabelaDoInss | null {
  return INSS[anoDe(competencia)] ?? null;
}

/** Tabela do IRRF em vigor no mês do pagamento (AAAA-MM), ou nula. */
export function tabelaDoIrrf(mesDoPagamento: string): TabelaDoIrrf | null {
  const anos = Object.keys(IRRF)
    .map(Number)
    .filter((a) => a <= anoDe(mesDoPagamento))
    .sort((a, b) => b - a);
  return anos.length ? IRRF[anos[0]!]! : null;
}

/** n / d com arredondamento meio para cima (n ≥ 0). */
const dividir = (n: number, d: number) => Math.floor((n + d / 2) / d);

export interface FaixaDoInss {
  readonly ate: number;
  readonly aliquota: number;
  readonly base: number;
  readonly centavos: number;
}

export interface ResultadoDoInss {
  readonly base: number;
  readonly centavos: number;
  readonly faixas: readonly FaixaDoInss[];
  readonly noTeto: boolean;
}

/** INSS progressivo: soma exata das faixas, arredondada uma vez no total. */
export function calcularInss(base: number, t: TabelaDoInss): ResultadoDoInss {
  const b = Math.max(0, base);
  const teto = t.faixas[t.faixas.length - 1]!.ate;
  let anterior = 0;
  let exato = 0;
  const faixas: FaixaDoInss[] = [];
  for (const f of t.faixas) {
    if (b <= anterior) break;
    const naFaixa = Math.min(b, f.ate) - anterior;
    exato += naFaixa * f.aliquota;
    faixas.push({
      ate: f.ate,
      aliquota: f.aliquota,
      base: naFaixa,
      centavos: dividir(naFaixa * f.aliquota, 1000),
    });
    anterior = f.ate;
  }
  return { base: b, centavos: dividir(exato, 1000), faixas, noTeto: b >= teto };
}

function impostoDaTabela(base: number, t: TabelaDoIrrf) {
  const f = t.faixas.find((x) => x.ate === null || base <= x.ate)!;
  const v = base * f.aliquota - f.deducao * 1000;
  return { aliquota: f.aliquota, centavos: v <= 0 ? 0 : dividir(v, 1000) };
}

export interface ResultadoDoIrrf {
  readonly bruto: number;
  readonly baseDeducoes: number;
  readonly baseSimplificada: number;
  readonly impostoDeducoes: number;
  readonly impostoSimplificado: number;
  /** "deducoes" no empate (como a referência). */
  readonly regime: "deducoes" | "simplificado";
  readonly aliquota: number;
  readonly imposto: number;
  readonly reducao: number;
  readonly centavos: number;
}

/**
 * IRRF mensal: deduções legais (INSS, dependentes, pensão) ou desconto
 * simplificado, o que der menos imposto; depois a redução da Lei
 * 15.270/2025, calculada sobre o rendimento bruto tributável.
 */
export function calcularIrrf(
  e: { bruto: number; inss: number; dependentes: number; pensao: number },
  t: TabelaDoIrrf,
): ResultadoDoIrrf {
  const bruto = Math.max(0, e.bruto);
  const baseDeducoes = Math.max(
    0,
    bruto - e.inss - e.dependentes * t.dependente - e.pensao,
  );
  const baseSimplificada = Math.max(0, bruto - t.simplificado);
  const d = impostoDaTabela(baseDeducoes, t);
  const s = impostoDaTabela(baseSimplificada, t);
  const simplificado = s.centavos < d.centavos;
  const imposto = simplificado ? s.centavos : d.centavos;
  const r = t.reducao;
  let reducao = 0;
  if (imposto > 0) {
    if (bruto <= r.limite1) reducao = Math.min(imposto, r.maximo1);
    else if (bruto <= r.limite2)
      reducao = Math.max(
        0,
        Math.min(
          imposto,
          // Um arredondamento só, no resultado.
          dividir(
            Math.max(0, r.constante * 1_000_000 - bruto * r.fator),
            1_000_000,
          ),
        ),
      );
  }
  return {
    bruto,
    baseDeducoes,
    baseSimplificada,
    impostoDeducoes: d.centavos,
    impostoSimplificado: s.centavos,
    regime: simplificado ? "simplificado" : "deducoes",
    aliquota: simplificado ? s.aliquota : d.aliquota,
    imposto,
    reducao,
    centavos: Math.max(0, imposto - reducao),
  };
}

/**
 * Salário proporcional à admissão no mês comercial de 30 dias (L-10):
 * do dia da admissão ao dia 30, no mínimo 1 dia.
 */
export function salarioProporcional(
  salario: number,
  diaDaAdmissao: number,
): { dias: number; centavos: number } {
  const dias = Math.max(1, 30 - Math.min(diaDaAdmissao, 30) + 1);
  return { dias, centavos: dividir(salario * dias, 30) };
}

/**
 * Valor digitado diverge do cálculo? Acima de 5% (P-33), com tolerância
 * de 5 centavos; com cálculo zero, qualquer valor acima da tolerância.
 */
export function divergente(digitado: number, calculado: number): boolean {
  const dif = Math.abs(digitado - calculado);
  if (dif <= 5) return false;
  if (calculado <= 0) return true;
  return dif * 100 > calculado * 5;
}

// ------------------------------------------------------------- memória

const reais = (c: number) =>
  `R$ ${(c / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
const pct = (milesimos: number) =>
  `${(milesimos / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export const AVISO_DO_CALCULO =
  "Cálculo de conferência do Evolli. O valor oficial é o da contabilidade.";

/** Como o INSS foi calculado, linha a linha (sem nomes de pessoas). */
export function memoriaDoInss(
  r: ResultadoDoInss,
  t: TabelaDoInss,
  colunas: readonly string[],
): string[] {
  const linhas = [
    `Base do INSS: ${reais(r.base)}${
      colunas.length ? ` (${colunas.join(", ")})` : ""
    }.`,
    `Tabela ${t.prevista ? "prevista " : ""}de ${t.ano}, pela competência, progressiva por faixa:`,
    ...r.faixas.map(
      (f) =>
        `${pct(f.aliquota)} sobre ${reais(f.base)} (até ${reais(f.ate)}) = ${reais(f.centavos)}`,
    ),
  ];
  if (r.noTeto) linhas.push("Base no teto do salário de contribuição.");
  linhas.push(`INSS: ${reais(r.centavos)}.`);
  if (t.prevista)
    linhas.push(
      `Previsão: a tabela oficial do INSS de ${t.ano} sai por portaria em janeiro.`,
    );
  linhas.push(AVISO_DO_CALCULO);
  return linhas;
}

/** Como o IRRF foi calculado, linha a linha. */
export function memoriaDoIrrf(
  r: ResultadoDoIrrf,
  t: TabelaDoIrrf,
  e: {
    inss: number;
    inssDigitado: boolean;
    /** O INSS calculado veio de uma tabela prevista. */
    inssPrevisto?: boolean;
    dependentes: number;
    pensao: number;
    pagamento: string;
    colunas: readonly string[];
  },
): string[] {
  const linhas = [
    `Rendimento tributável: ${reais(r.bruto)}${
      e.colunas.length ? ` (${e.colunas.join(", ")})` : ""
    }.`,
    `Tabela em vigor desde 01/${t.ano}, pela data de pagamento (${e.pagamento}).`,
    `Pelas deduções: ${reais(r.bruto)} − INSS ${reais(e.inss)}${
      e.inssDigitado
        ? " (o valor lançado)"
        : e.inssPrevisto
          ? " (o calculado, pela tabela prevista)"
          : " (o calculado)"
    }${e.dependentes ? ` − ${e.dependentes} × ${reais(t.dependente)} de dependentes` : ""}${
      e.pensao ? ` − pensão ${reais(e.pensao)}` : ""
    } = base ${reais(r.baseDeducoes)}; imposto ${reais(r.impostoDeducoes)}.`,
    `Desconto simplificado: ${reais(r.bruto)} − ${reais(t.simplificado)} = base ${reais(
      r.baseSimplificada,
    )}; imposto ${reais(r.impostoSimplificado)}.`,
    r.imposto === 0
      ? "Isento pela tabela."
      : `Usado o ${r.regime === "simplificado" ? "desconto simplificado" : "cálculo pelas deduções"}: ${reais(r.imposto)}.`,
  ];
  if (r.reducao > 0)
    linhas.push(
      `Redução da Lei 15.270/2025 sobre o rendimento de ${reais(r.bruto)}: − ${reais(r.reducao)}${
        r.centavos === 0 ? " (zera o imposto)" : ""
      }.`,
    );
  if (e.dependentes === 0)
    linhas.push(
      "Sem dependentes de IR: o cadastro ainda não marca quem é dependente para o imposto.",
    );
  linhas.push(`IRRF: ${reais(r.centavos)}.`, AVISO_DO_CALCULO);
  return linhas;
}
