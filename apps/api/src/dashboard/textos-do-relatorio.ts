import type {
  Indicador,
  IndicadoresDoAno,
  PeriodoDoRelatorio,
} from "./indicadores-do-ano";

/**
 * T223 — números e frases do relatório (D1: sem IA). Toda frase é montada
 * por regra a partir dos próprios números, com o plural certo, e nenhum
 * número aparece numa frase com valor diferente do dos gráficos (R-12): as
 * frases recebem o MESMO objeto de indicadores que as páginas desenham.
 *
 * Fonte: a Parkinsans embutida (o "−" existe; o "≥" não, e não é usado).
 */

const NUMERO = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** 1621 → "1.621". */
export function inteiro(n: number): string {
  return NUMERO.format(Math.round(n)).replace(/^-/, "−");
}

/** 16.666 → "16,7" (casas fixas, sem "-0"). */
export function decimal(n: number, casas = 1): string {
  const r = Number(n.toFixed(casas)) || 0;
  // O sinal de menos tipográfico (a fonte embutida tem o "−").
  return r
    .toLocaleString("pt-BR", {
      minimumFractionDigits: casas,
      maximumFractionDigits: casas,
    })
    .replace(/^-/, "−");
}

/** 16.666 → "16,7%". */
export function percentual(n: number, casas = 1): string {
  return `${decimal(n, casas)}%`;
}

/** 1621 → "R$ 1.621". */
export function moeda(n: number): string {
  return `R$ ${inteiro(n)}`;
}

/** "1 pessoa", "3 pessoas" (o número no formato brasileiro). */
export function plural(
  n: number,
  singular: string,
  pluralizado: string,
): string {
  return `${inteiro(n)} ${n === 1 ? singular : pluralizado}`;
}

export const TRACO = "—";

/** O valor formatado, ou "—" quando não há dado (R-10). */
export function valorOuTraco(
  i: Indicador,
  formatar: (n: number) => string,
): string {
  return i.valor === null ? TRACO : formatar(i.valor);
}

/** O motivo do "—", ou o texto dado quando há valor. */
export function motivoOu(i: Indicador, texto: string): string {
  return i.valor === null ? (i.motivo ?? "sem dado") : texto;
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
] as const;

export function nomeDoMes(indice: number): string {
  return MESES[indice] ?? "";
}

export function mesCurto(indice: number): string {
  const n = nomeDoMes(indice).slice(0, 3);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

/** "2026-12-01" → "01/12/2026". */
export function dataCurta(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
}

/** "2026-12-01" → "1º de dezembro"; "2026-12-15" → "15 de dezembro". */
export function diaPorExtenso(dia: string): string {
  const d = Number(dia.slice(8, 10));
  return `${d === 1 ? "1º" : String(d)} de ${nomeDoMes(Number(dia.slice(5, 7)) - 1)}`;
}

/** "De 1º de janeiro a 1º de dezembro" (ou "a 31 de dezembro"). */
export function textoDoPeriodo(p: PeriodoDoRelatorio): string {
  return `De 1º de janeiro a ${diaPorExtenso(p.fim)}${p.ateHoje ? " (até hoje)" : ""}`;
}

/** "jan a nov de 2026". */
export function periodoCurto(p: PeriodoDoRelatorio): string {
  const fim = mesCurto(p.meses - 1).toLowerCase();
  return p.meses === 1 ? `jan de ${p.ano}` : `jan a ${fim} de ${p.ano}`;
}

/** Sem acento, minúsculo, só letras, números e hífen. */
export function slug(texto: string): string {
  const s = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return s || "empresa";
}

/** R-07 — `relatorio-do-time-<empresa>-<ano>-ate-<dd-mm>.pdf`. */
export function nomeDoArquivo(empresa: string, p: PeriodoDoRelatorio): string {
  return `relatorio-do-time-${slug(empresa)}-${p.ano}-ate-${p.fim.slice(8, 10)}-${p.fim.slice(5, 7)}.pdf`;
}

/** CNPJ formatado (14 dígitos); outro valor volta como veio. */
export function cnpjFormatado(cnpj: string | null): string | null {
  if (!cnpj) return null;
  const d = cnpj.replace(/\D/g, "");
  if (d.length !== 14) return cnpj;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

// ---------------------------------------------------------------------------
// Frases (D1)

/** "Entraram 3 pessoas e saíram 2." — sem "1 pessoas" nem zeros soltos. */
export function fraseDeEntradasESaidas(
  entradas: number,
  saidas: number,
): string {
  if (entradas === 0 && saidas === 0)
    return "Ninguém entrou nem saiu no período.";
  const e =
    entradas === 0
      ? "Ninguém entrou"
      : entradas === 1
        ? "Entrou 1 pessoa"
        : `Entraram ${inteiro(entradas)} pessoas`;
  const s =
    saidas === 0
      ? "ninguém saiu"
      : saidas === 1
        ? "saiu 1"
        : `saíram ${inteiro(saidas)}`;
  return `${e} e ${s}.`;
}

/** A frase de abertura dos destaques e da Visão geral. */
export function fraseDoTamanho(i: IndicadoresDoAno): string {
  const q = i.quadro;
  const ativos = plural(q.ativosNoFim, "pessoa ativa", "pessoas ativas");
  if (q.ativosNoInicio === 0 && q.ativosNoFim === 0) {
    return "Ainda não há pessoas ativas no período.";
  }
  if (q.crescimento.valor === null) {
    return `Seu time começou o ano sem ninguém ativo e chegou a ${ativos}.`;
  }
  if (q.crescimento.valor > 0) {
    return `Seu time cresceu ${percentual(q.crescimento.valor)} no ano e chegou a ${ativos}.`;
  }
  if (q.crescimento.valor < 0) {
    return `Seu time diminuiu ${percentual(-q.crescimento.valor)} no ano e terminou com ${ativos}.`;
  }
  return `Seu time manteve o tamanho no ano: ${ativos}.`;
}

/** Título curto da página do quadro. */
export function tituloDoQuadro(i: IndicadoresDoAno): string {
  const c = i.quadro.crescimento.valor;
  if (c === null)
    return i.quadro.ativosNoFim > 0
      ? "O time começou no ano"
      : "Sem pessoas ativas no período";
  if (c > 0) return `O time cresceu ${percentual(c)} no ano`;
  if (c < 0) return `O time diminuiu ${percentual(-c)} no ano`;
  return "O time manteve o tamanho";
}

/** Título da página de turnover. */
export function tituloDoTurnover(i: IndicadoresDoAno): string {
  const t = i.movimentacao.turnoverAnual;
  if (i.quadro.saidas === 0) return "Nenhuma saída no ano";
  return `O turnover do ano ficou em ${valorOuTraco(t, (n) => percentual(n))}`;
}

/** Título da página de retenção. */
export function tituloDaRetencao(i: IndicadoresDoAno): string {
  const r = i.movimentacao.retencao90;
  if (i.quadro.entradas === 0) return "Ninguém entrou no ano";
  if (r.valor === null) return "Quem entrou ainda não completou 90 dias";
  return `${percentual(r.valor, 0)} de quem entrou passou dos 90 dias`;
}

/** Título da página de férias. */
export function tituloDasFerias(i: IndicadoresDoAno): string {
  const f = i.ferias;
  if (f.elegiveis === 0) return "Ninguém com direito a férias calculado";
  if (f.vencidas === 0) return "Ninguém com férias vencidas";
  return `${plural(f.vencidas, "pessoa", "pessoas")} com férias vencidas`;
}

/** Título da página de ausências. */
export function tituloDasAusencias(i: IndicadoresDoAno): string {
  const a = i.ausencias.absenteismo;
  if (a.valor === null) return "Ainda sem base para o absenteísmo";
  return `O absenteísmo ficou em ${percentual(a.valor)} no ano`;
}

/** A maior faixa de idade visível ("35 a 44"), ou `null`. */
export function maiorFaixaDeIdade(i: IndicadoresDoAno): string | null {
  let melhor: { rotulo: string; n: number } | null = null;
  for (const f of i.retrato.piramide) {
    const n = (f.feminino ?? 0) + (f.masculino ?? 0);
    if (n >= 3 && (melhor === null || n > melhor.n))
      melhor = { rotulo: f.rotulo, n };
  }
  return melhor?.rotulo ?? null;
}
