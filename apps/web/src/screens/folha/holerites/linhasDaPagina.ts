/**
 * T258 (entrega 7, P-48) — o texto do PDF em linhas e trechos, e as leituras
 * básicas (CPF, CNPJ, valores e mês). Regras puras: nada sai do navegador.
 */

export interface ItemDeTexto {
  readonly texto: string;
  readonly x: number;
  /** A partir do topo da página. */
  readonly y: number;
  readonly largura: number;
  readonly altura: number;
}

/** Pedaço da linha separado dos vizinhos por um vão grande (uma "célula"). */
export interface Trecho {
  readonly texto: string;
  readonly x0: number;
  readonly x1: number;
}

export interface Linha {
  readonly y: number;
  readonly altura: number;
  readonly texto: string;
  readonly trechos: readonly Trecho[];
}

/** Maiúsculas, sem acento. */
export const semAcento = (t: string): string =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/** Só letras e números, com um espaço entre as palavras. */
export const palavras = (t: string): string =>
  semAcento(t)
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();

/** Junta os textos da mesma altura em linhas, da esquerda para a direita. */
export function linhasDe(itens: readonly ItemDeTexto[]): Linha[] {
  const uteis = itens
    .filter((i) => i.texto.trim() !== "")
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const grupos: { y: number; altura: number; itens: ItemDeTexto[] }[] = [];
  for (const item of uteis) {
    const altura = item.altura || 8;
    const g = grupos.at(-1);
    if (g && Math.abs(item.y - g.y) <= 0.45 * Math.max(g.altura, altura)) {
      g.itens.push(item);
      g.altura = Math.max(g.altura, altura);
    } else grupos.push({ y: item.y, altura, itens: [item] });
  }
  return grupos.map((g) => {
    const ordem = g.itens.slice().sort((a, b) => a.x - b.x);
    const trechos: { texto: string; x0: number; x1: number }[] = [];
    for (const i of ordem) {
      const fim = i.x + i.largura;
      const atual = trechos.at(-1);
      const vao = atual ? i.x - atual.x1 : Infinity;
      if (atual && vao <= g.altura * 1.2) {
        // Um por cima do outro também são dois textos ("0202" e "ANA").
        const separa = vao > g.altura * 0.15 || vao < -g.altura * 0.3;
        atual.texto += (separa ? " " : "") + i.texto;
        atual.x1 = Math.max(atual.x1, fim);
      } else trechos.push({ texto: i.texto, x0: i.x, x1: fim });
    }
    const limpos = trechos.map((t) => ({
      ...t,
      texto: t.texto.replace(/\s+/g, " ").trim(),
    }));
    return {
      y: g.y,
      altura: g.altura,
      texto: limpos.map((t) => t.texto).join("  "),
      trechos: limpos,
    };
  });
}

// ------------------------------------------------------------ documentos

function digitosConferem(
  numero: string,
  pesos: readonly (readonly number[])[],
): boolean {
  return pesos.every((p) => {
    const soma = p.reduce((s, peso, i) => s + peso * Number(numero[i]), 0);
    const resto = soma % 11;
    return Number(numero[p.length]) === (resto < 2 ? 0 : 11 - resto);
  });
}

const PESOS_DO_CPF = [
  [10, 9, 8, 7, 6, 5, 4, 3, 2],
  [11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
];
const PESOS_DO_CNPJ = [
  [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
];

export const cpfConfere = (d: string): boolean =>
  /^\d{11}$/.test(d) &&
  !/^(\d)\1{10}$/.test(d) &&
  digitosConferem(d, PESOS_DO_CPF);

export const cnpjConfere = (d: string): boolean =>
  /^\d{14}$/.test(d) &&
  !/^(\d)\1{13}$/.test(d) &&
  digitosConferem(d, PESOS_DO_CNPJ);

/** `***.456.789-**`: o bastante para achar o dono, sem o número inteiro. */
export const mascararCpf = (d: string): string =>
  `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;

export interface CpfNaPagina {
  readonly cpf: string;
  readonly linha: number;
  readonly x: number;
  readonly pontos: number;
}

const FORMAS_DE_CPF: readonly {
  readonly forma: RegExp;
  readonly pontos: number;
  readonly precisaDeRotulo: boolean;
}[] = [
  {
    forma: /(?<![\d.])\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)/g,
    pontos: 40,
    precisaDeRotulo: false,
  },
  {
    forma: /(?<![\d.])\d{9}-\d{2}(?!\d)/g,
    pontos: 30,
    precisaDeRotulo: false,
  },
  {
    forma: /(?<!\d)\d{3}\s\d{3}\s\d{3}\s\d{2}(?!\d)/g,
    pontos: 20,
    precisaDeRotulo: true,
  },
  { forma: /(?<![\d./-])\d{11}(?![\d/-])/g, pontos: 10, precisaDeRotulo: true },
];

/** CPF de outra pessoa do papel: dependente, empregador, contador. */
const DE_OUTRA_PESSOA =
  /\b(FILH[OA]S?|CONJUGE|DEPENDENTES?|PENSAO|BENEFICIARI[OA]|EMPREGADOR|RESPONSAVEL|CONTADOR|CONTABILISTA|SOCI[OA]|REPRESENTANTE|DIRETOR)\b/;

/**
 * Os CPFs da página, do mais ao menos provável. Número com dígito errado só
 * vale se for de alguém do cadastro e vier no formato de CPF.
 */
export function cpfsNasLinhas(
  linhas: readonly Linha[],
  conhecidos: ReadonlySet<string>,
): CpfNaPagina[] {
  const achados = new Map<string, CpfNaPagina>();
  linhas.forEach((linha, n) => {
    const texto = linha.texto;
    for (const { forma, pontos, precisaDeRotulo } of FORMAS_DE_CPF) {
      for (const m of texto.matchAll(forma)) {
        const cpf = m[0].replace(/\D/g, "");
        const conhecido = conhecidos.has(cpf);
        const antes = semAcento(
          `${linhas[n - 1]?.texto ?? ""} | ${texto.slice(0, m.index)}`,
        ).slice(-90);
        const perto = antes.slice(-45);
        const rotulo = /\bC\.?P\.?F\b|\bCIC\b/.test(antes);
        if (precisaDeRotulo && !rotulo && !conhecido) continue;
        if (!cpfConfere(cpf) && !(conhecido && (rotulo || pontos >= 30)))
          continue;
        if (!conhecido && DE_OUTRA_PESSOA.test(semAcento(texto))) continue;
        if (conhecido && DE_OUTRA_PESSOA.test(perto)) continue;
        const total =
          pontos +
          (rotulo ? 30 : /\bDOC(UMENTO)?\b/.test(perto) ? 15 : 0) -
          (/\b(PIS|PASEP|NIS|NIT)\b[^A-Z]*$/.test(perto) ? 60 : 0) +
          (conhecido ? 100 : 0);
        if (total < 20) continue;
        const ja = achados.get(cpf);
        if (ja && ja.pontos >= total) continue;
        achados.set(cpf, {
          cpf,
          linha: ja?.linha ?? n,
          x: ja?.x ?? xDoTexto(linha, m[0]),
          pontos: total,
        });
      }
    }
  });
  return [...achados.values()].sort((a, b) => b.pontos - a.pontos);
}

/** O x do trecho da linha que traz o texto. */
export function xDoTexto(linha: Linha, texto: string): number {
  const t = linha.trechos.find((x) => x.texto.includes(texto));
  return (t ?? linha.trechos[0])?.x0 ?? 0;
}

/** Os CNPJs válidos da página. */
export function cnpjsNasLinhas(linhas: readonly Linha[]): Set<string> {
  const achados = new Set<string>();
  for (const l of linhas)
    for (const m of l.texto.matchAll(
      /(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}(?!\d)/g,
    )) {
      const d = m[0].replace(/\D/g, "");
      if (cnpjConfere(d)) achados.add(d);
    }
  return achados;
}

// --------------------------------------------------------------- valores

const VALOR =
  /(-\s?)?(?:R\$\s?)?(-\s?)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?!\d)/;

/** O primeiro valor do texto em centavos, ou `null`. */
export function valorEm(texto: string): number | null {
  const m = VALOR.exec(texto);
  if (!m) return null;
  const centavos = Number(m[3]!.replace(/\./g, "")) * 100 + Number(m[4]);
  if (centavos > 99_999_999) return null;
  return m[1] || m[2] ? -centavos : centavos;
}

const temValor = (t: string) => VALOR.test(t);

/**
 * O valor de um rótulo ("Valor líquido"): no próprio trecho, à direita na
 * mesma linha ou embaixo, na mesma coluna.
 */
export const valorDoRotulo = (
  linhas: readonly Linha[],
  rotulo: RegExp,
): number | null => valoresDoRotulo(linhas, rotulo)[0]?.valor ?? null;

interface ValorNaPagina {
  readonly valor: number;
  readonly linha: number;
  readonly x: number;
}

/** Todas as vezes em que o rótulo aparece com um valor. */
function valoresDoRotulo(
  linhas: readonly Linha[],
  rotulo: RegExp,
): ValorNaPagina[] {
  const achados: ValorNaPagina[] = [];
  for (let n = 0; n < linhas.length; n += 1) {
    const linha = linhas[n]!;
    for (let k = 0; k < linha.trechos.length; k += 1) {
      const trecho = linha.trechos[k]!;
      const t = semAcento(trecho.texto);
      const m = rotulo.exec(t);
      if (!m || /\bBASE\b/.test(t.slice(0, m.index))) continue;
      const achou = (valor: number | null) => {
        if (valor !== null) achados.push({ valor, linha: n, x: trecho.x0 });
        return valor !== null;
      };
      if (achou(valorEm(t.slice(m.index + m[0].length)))) continue;
      const direita = linha.trechos[k + 1];
      // "Vencimentos  Descontos  1.000,00": o valor é do último rótulo.
      if (direita && temValor(direita.texto)) {
        achou(valorEm(direita.texto));
        continue;
      }
      // Onde o rótulo está dentro do trecho (rótulos vizinhos se juntam).
      const passo = (trecho.x1 - trecho.x0) / Math.max(1, t.length);
      achou(
        valorAbaixo(linhas, n, {
          texto: m[0],
          x0: trecho.x0 + m.index * passo,
          x1: trecho.x0 + (m.index + m[0].length) * passo,
        }),
      );
    }
  }
  return achados;
}

function valorAbaixo(
  linhas: readonly Linha[],
  n: number,
  rotulo: Trecho,
): number | null {
  const origem = linhas[n]!;
  for (const linha of linhas.slice(n + 1, n + 4)) {
    if (linha.y - origem.y > origem.altura * 4.5) return null;
    const perto = linha.trechos
      .filter((t) => temValor(t.texto))
      .map((t) => ({
        t,
        fora: Math.max(0, t.x0 - rotulo.x1, rotulo.x0 - t.x1),
      }))
      .sort((a, b) => a.fora - b.fora)[0];
    if (perto && perto.fora <= 25) return valorEm(perto.t.texto);
  }
  return null;
}

export interface TotaisLidos {
  readonly proventos: number | null;
  readonly descontos: number | null;
  readonly liquido: number | null;
}

const LIQUIDO =
  /\b(VALOR\s+|TOTAL\s+|SALARIO\s+)?LIQUIDO(\s+(A\s+)?(RECEBER|PAGAR|DEPOSITAR|DO\s+MES))?\b/;

/** Cada líquido da página: dois deles são dois recibos (ou duas vias). */
export const liquidosNasLinhas = (linhas: readonly Linha[]) =>
  valoresDoRotulo(linhas, LIQUIDO);

export function totaisDasLinhas(linhas: readonly Linha[]): TotaisLidos {
  return {
    proventos: valorDoRotulo(
      linhas,
      /\b(TOTAL\s+(DE\s+|DOS\s+)?(VENCIMENTOS?|PROVENTOS?)|TOTAL\s+BRUTO)\b/,
    ),
    descontos: valorDoRotulo(linhas, /\bTOTAL\s+(DE\s+|DOS\s+)?DESCONTOS?\b/),
    liquido: valorDoRotulo(linhas, LIQUIDO),
  };
}

// ------------------------------------------------------------------- mês

const MESES = [
  "JANEIRO",
  "FEVEREIRO",
  "MARCO",
  "ABRIL",
  "MAIO",
  "JUNHO",
  "JULHO",
  "AGOSTO",
  "SETEMBRO",
  "OUTUBRO",
  "NOVEMBRO",
  "DEZEMBRO",
] as const;

const ROTULO_DO_MES =
  /\b(COMPETENCIA|REFERENCIA|REFERENTE|REF|PERIODO|MES|FOLHA|MENSAL)\b/;

/** A competência escrita na página ("AAAA-MM"), ou `null`. */
export function competenciaDasLinhas(linhas: readonly Linha[]): string | null {
  const pontos = new Map<string, number>();
  linhas.forEach((linha, n) => {
    const t = semAcento(linha.texto);
    const rotulada =
      ROTULO_DO_MES.test(t) ||
      ROTULO_DO_MES.test(semAcento(linhas[n - 1]?.texto ?? ""));
    const somar = (ano: string, mes: number) => {
      if (Number(ano) < 2000 || Number(ano) > 2099 || mes < 1 || mes > 12)
        return;
      const c = `${ano}-${String(mes).padStart(2, "0")}`;
      pontos.set(c, (pontos.get(c) ?? 0) + (rotulada ? 10 : 1));
    };
    for (const m of t.matchAll(
      /\b([A-Z]{3,9})\.?\s*(?:DE\s+|\/\s*|-\s*)?(20\d{2})\b/g,
    )) {
      const nome = m[1]!;
      const i = MESES.findIndex(
        (x) => x === nome || (nome.length === 3 && x.startsWith(nome)),
      );
      if (i >= 0) somar(m[2]!, i + 1);
    }
    // 12/2026, mas não o fim de 05/12/2026.
    for (const m of t.matchAll(/(?<![\d/.-])(\d{1,2})\s?\/\s?(20\d{2})(?!\d)/g))
      somar(m[2]!, Number(m[1]));
  });
  const ordem = [...pontos].sort((a, b) => b[1] - a[1]);
  return ordem[0]?.[0] ?? null;
}
