/**
 * T258 (paridade, entrega 3) — regras puras da planilha: ler o que se
 * digita numa célula, a fila de gravação (o valor visto e o novo, por
 * célula), o desfazer, os totais e os filtros. Os totais somam sempre a
 * folha inteira, nunca só o recorte da tela.
 */
import type {
  CelulaDaPlanilha,
  CelulaParaGravar,
  CodigoDeInconsistencia,
  ConflitoDeCelula,
  GrupoDaColuna,
  LinhaDaPlanilha,
  RubricaDaFolha,
} from "../../api/folhaClient";
import { formatarDecimal } from "../../format/moeda";
import { valorParaApi } from "./textosDaFolha";

export const chaveDaCelula = (folhaPessoaId: string, rubricaId: string) =>
  `${folhaPessoaId}:${rubricaId}`;

/**
 * O que se digitou → centavos (quantidade: centésimos). Vazio vale zero;
 * texto que não é valor devolve `null` (a edição é descartada).
 */
export function lerValorDaCelula(texto: string): number | null {
  if (texto.trim() === "") return 0;
  const t = valorParaApi(texto);
  if (t === null) return null;
  const [inteiro = "0", fracao = "00"] = t.split(".");
  return Number(inteiro) * 100 + Number(fracao.padEnd(2, "0").slice(0, 2));
}

/** O maior valor que uma célula aceita: 999.999,99. */
export const LIMITE_DA_CELULA = 99_999_999;

/** O que impede de gravar o que se digitou, ou `null`. */
export function erroDaCelula(texto: string): string | null {
  const v = lerValorDaCelula(texto);
  if (v === null) return "Digite um valor como 1.234,56.";
  if (v > LIMITE_DA_CELULA) return "O limite por célula é 999.999,99.";
  return null;
}

/** Centavos → texto do editor ("1234,56"; zero → ""). */
export function textoParaEditar(centavos: number): string {
  if (centavos === 0) return "";
  return `${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, "0")}`;
}

/** Centavos → texto do campo da pessoa ("1.234,56"; zero → ""). */
export function textoDoCampo(centavos: number): string {
  return textoParaEditar(centavos).replace(/\B(?=(\d{3})+,)/g, ".");
}

/** Quantidade (centésimos) → "12" ou "12,5". */
export function formatarQuantidade(centesimos: number): string {
  return formatarDecimal(centesimos / 100, 2)
    .replace(/,00$/, "")
    .replace(/(,\d)0$/, "$1");
}

/** A quantidade no campo da pessoa ("2,5"; zero → ""). */
export function textoDaQuantidade(centesimos: number): string {
  return centesimos === 0 ? "" : formatarQuantidade(centesimos);
}

export type Fila = ReadonlyMap<string, CelulaParaGravar>;

/**
 * Põe uma edição na fila; voltar ao valor visto tira a célula da fila.
 * `manter`: o zero digitado num INSS/IRRF vazio também é valor e vai assim
 * mesmo.
 */
export function enfileirar(
  fila: Fila,
  item: CelulaParaGravar,
  manter = false,
): Fila {
  const k = chaveDaCelula(item.folhaPessoaId, item.rubricaId);
  const nova = new Map(fila);
  const ja = fila.get(k);
  const de = ja ? ja.de : item.de;
  if (de === item.para && !manter) nova.delete(k);
  else nova.set(k, { ...item, de });
  return nova;
}

/**
 * Gravou o que foi enviado: sai da fila, a não ser que a célula tenha
 * mudado de novo no meio do caminho (aí o visto passa a ser o gravado).
 */
export function confirmarEnviados(
  fila: Fila,
  enviados: readonly CelulaParaGravar[],
): Fila {
  const nova = new Map(fila);
  for (const s of enviados) {
    const k = chaveDaCelula(s.folhaPessoaId, s.rubricaId);
    const atual = nova.get(k);
    if (!atual) continue;
    if (atual.para === s.para && !!atual.vazio === !!s.vazio) nova.delete(k);
    else nova.set(k, { ...atual, de: s.para });
  }
  return nova;
}

/** "Gravar o meu valor": o visto passa a ser o do servidor. */
export function rebasear(
  fila: Fila,
  conflitos: readonly ConflitoDeCelula[],
): Fila {
  const nova = new Map(fila);
  for (const c of conflitos) {
    const k = chaveDaCelula(c.folhaPessoaId, c.rubricaId);
    const atual = nova.get(k);
    if (!atual) continue;
    if (c.motivo === "removido" || c.atual === null || c.atual === atual.para)
      nova.delete(k);
    else nova.set(k, { ...atual, de: c.atual });
  }
  return nova;
}

/** Quantas células vão num envio (o limite do servidor). */
export const CELULAS_POR_ENVIO = 500;

/** O próximo envio: até 500 células, sem as que estão em conflito. */
export function proximoEnvio(
  fila: Fila,
  conflitos: readonly ConflitoDeCelula[],
): CelulaParaGravar[] {
  const presas = chavesDos(conflitos);
  return [...fila.entries()]
    .filter(([k]) => !presas.has(k))
    .slice(0, CELULAS_POR_ENVIO)
    .map(([, c]) => c);
}

/** A fila sem estas células (as que se descartam). */
export function semEstas(
  fila: Fila,
  conflitos: readonly ConflitoDeCelula[],
): Fila {
  const presas = chavesDos(conflitos);
  return new Map([...fila].filter(([k]) => !presas.has(k)));
}

const chavesDos = (cs: readonly ConflitoDeCelula[]) =>
  new Set(cs.map((c) => chaveDaCelula(c.folhaPessoaId, c.rubricaId)));

/** Fila guardada na aba (sessionStorage), por até 7 dias. */
const VALIDADE = 7 * 24 * 3600 * 1000;
const chaveDaFila = (folhaId: string) => `evolli.folha.pendentes.${folhaId}`;

export function guardarFila(folhaId: string, fila: Fila, agora = Date.now()) {
  try {
    if (fila.size === 0) sessionStorage.removeItem(chaveDaFila(folhaId));
    else
      sessionStorage.setItem(
        chaveDaFila(folhaId),
        JSON.stringify({ em: agora, itens: [...fila.values()] }),
      );
  } catch {
    // Sem armazenamento: a fila fica só na memória.
  }
}

export function lerFila(folhaId: string, agora = Date.now()): Fila {
  try {
    const bruto = sessionStorage.getItem(chaveDaFila(folhaId));
    if (!bruto) return new Map();
    const { em, itens } = JSON.parse(bruto) as {
      em: number;
      itens: CelulaParaGravar[];
    };
    if (
      typeof em !== "number" ||
      agora - em > VALIDADE ||
      !Array.isArray(itens)
    )
      return new Map();
    return new Map(
      itens
        .filter(
          (i) =>
            typeof i.folhaPessoaId === "string" &&
            typeof i.rubricaId === "string" &&
            Number.isInteger(i.de) &&
            Number.isInteger(i.para),
        )
        .map((i) => [chaveDaCelula(i.folhaPessoaId, i.rubricaId), i]),
    );
  } catch {
    return new Map();
  }
}

/** O valor que a tela mostra: o da fila, se houver, senão o do servidor. */
export function valorEfetivo(
  fila: Fila,
  linha: LinhaDaPlanilha,
  rubricaId: string,
): number {
  return (
    fila.get(chaveDaCelula(linha.folhaPessoaId, rubricaId))?.para ??
    linha.celulas[rubricaId]?.centavos ??
    0
  );
}

export interface TotaisDaPlanilha {
  readonly porGrupo: Readonly<Record<GrupoDaColuna, number>>;
  readonly liquido: number;
}

/** Totais de uma linha: ganhos + adicionais − descontos (quantidade não soma). */
export function totaisDaLinha(
  colunas: readonly RubricaDaFolha[],
  valor: (rubricaId: string) => number,
): TotaisDaPlanilha {
  const porGrupo: Record<GrupoDaColuna, number> = {
    ganhos: 0,
    adicionais: 0,
    descontos: 0,
    empresa: 0,
  };
  for (const c of colunas) {
    if (c.formato === "quantidade") continue;
    porGrupo[c.grupo] += valor(c.id);
  }
  return {
    porGrupo,
    liquido: porGrupo.ganhos + porGrupo.adicionais - porGrupo.descontos,
  };
}

export type Atalho = "todos" | "bloqueio" | "alerta" | "editados";

const sem = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export type SituacaoNaFolha = "zerado" | "admitido";

/** O que a gaveta de filtros escolhe (vazio: sem filtro). */
export interface Filtros {
  readonly departamentos: readonly string[];
  readonly centros: readonly string[];
  readonly tipos: readonly string[];
  readonly situacoes: readonly SituacaoNaFolha[];
}

export const SEM_FILTROS: Filtros = {
  departamentos: [],
  centros: [],
  tipos: [],
  situacoes: [],
};

export const SEM_DEPARTAMENTO = "Sem departamento";

export const SEM_CENTRO = "Sem centro de custo";

export const quantosFiltros = (f: Filtros) =>
  f.departamentos.length +
  f.centros.length +
  f.tipos.length +
  f.situacoes.length;

/** O CPF inteiro digitado na busca (só os números), ou `null`. */
export function cpfDaBusca(busca: string): string | null {
  const n = busca.replace(/[\s.-]/g, "");
  return /^\d{11}$/.test(n) ? n : null;
}

/**
 * Recorte da tela: atalho, filtros (qualquer um dentro do grupo, todos
 * entre grupos), o item da conferência e a busca (nome, cargo e matrícula,
 * sem acento; CPF inteiro, pelos ids que o servidor devolveu).
 */
export function filtrarLinhas(
  linhas: readonly LinhaDaPlanilha[],
  f: {
    readonly atalho: Atalho;
    readonly filtros: Filtros;
    readonly busca: string;
    readonly codigo?: CodigoDeInconsistencia | null;
    readonly doCpf?: ReadonlySet<string> | null;
  },
): LinhaDaPlanilha[] {
  const t = sem(f.busca.trim());
  const { departamentos, centros, tipos, situacoes } = f.filtros;
  return linhas.filter((l) => {
    if (f.atalho === "bloqueio" && l.bloqueios === 0) return false;
    if (f.atalho === "alerta" && l.alertas === 0) return false;
    if (f.atalho === "editados" && !l.editados) return false;
    if (f.codigo && !l.codigos.includes(f.codigo)) return false;
    if (
      departamentos.length > 0 &&
      !departamentos.includes(l.departamento ?? SEM_DEPARTAMENTO)
    )
      return false;
    if (centros.length > 0 && !centros.includes(l.centroDeCusto ?? SEM_CENTRO))
      return false;
    if (tipos.length > 0 && !tipos.includes(l.tipoVinculo)) return false;
    if (situacoes.includes("zerado") && l.totais.liquido !== 0) return false;
    if (situacoes.includes("admitido") && !l.admitidoNoMes) return false;
    if (!t) return true;
    if (f.doCpf) return f.doCpf.has(l.folhaPessoaId);
    return sem(`${l.nome} ${l.cargo ?? ""} ${l.matricula ?? ""}`).includes(t);
  });
}

/**
 * Como a célula estava antes: um valor, vazia ou com o cálculo de
 * conferência (INSS e IRRF voltam a ser calculados, não digitados).
 */
export type AntesDaCelula = "valor" | "vazio" | "calculado";

export interface PassoDeDesfazer {
  readonly folhaPessoaId: string;
  readonly rubricaId: string;
  readonly antes: number;
  readonly como: AntesDaCelula;
}

/** INSS e IRRF: o servidor manda o cálculo junto (mesmo que seja nulo). */
export const ehEncargo = (c: RubricaDaFolha) =>
  c.sistema && (c.codigo === "INSS" || c.codigo === "IRRF");

export function comoEstava(
  coluna: RubricaDaFolha,
  celula: CelulaDaPlanilha | undefined,
  pendente: CelulaParaGravar | undefined,
): AntesDaCelula {
  if (!ehEncargo(coluna)) return "valor";
  if (pendente) return pendente.vazio ? "vazio" : "valor";
  if (!celula || celula.quantos === 0) return "vazio";
  return celula.origem === "calculo" ? "calculado" : "valor";
}

/** Pilha de desfazer com até 30 passos. */
export function empilhar(
  pilha: readonly PassoDeDesfazer[],
  passo: PassoDeDesfazer,
): PassoDeDesfazer[] {
  return [...pilha, passo].slice(-30);
}
