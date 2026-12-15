/**
 * T258 (paridade, entrega 3) — regras puras da planilha: ler o que se
 * digita numa célula, a fila de gravação (o valor visto e o novo, por
 * célula), o desfazer, os totais e os filtros. Os totais somam sempre a
 * folha inteira, nunca só o recorte da tela.
 */
import type {
  CelulaParaGravar,
  ConflitoDeCelula,
  GrupoDaColuna,
  LinhaDaPlanilha,
  RubricaDaFolha,
} from "../../api/folhaClient";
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
  return (centesimos / 100).toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  });
}

export type Fila = ReadonlyMap<string, CelulaParaGravar>;

/** Põe uma edição na fila; voltar ao valor visto tira a célula da fila. */
export function enfileirar(fila: Fila, item: CelulaParaGravar): Fila {
  const k = chaveDaCelula(item.folhaPessoaId, item.rubricaId);
  const nova = new Map(fila);
  const ja = fila.get(k);
  const de = ja ? ja.de : item.de;
  if (de === item.para) nova.delete(k);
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
    if (atual.para === s.para) nova.delete(k);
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
  readonly tipos: readonly string[];
  readonly situacoes: readonly SituacaoNaFolha[];
}

export const SEM_FILTROS: Filtros = {
  departamentos: [],
  tipos: [],
  situacoes: [],
};

export const SEM_DEPARTAMENTO = "Sem departamento";

export const quantosFiltros = (f: Filtros) =>
  f.departamentos.length + f.tipos.length + f.situacoes.length;

/**
 * Recorte da tela: atalho, filtros (qualquer um dentro do grupo, todos
 * entre grupos) e busca (nome e cargo, sem acento).
 */
export function filtrarLinhas(
  linhas: readonly LinhaDaPlanilha[],
  f: {
    readonly atalho: Atalho;
    readonly filtros: Filtros;
    readonly busca: string;
  },
): LinhaDaPlanilha[] {
  const t = sem(f.busca.trim());
  const { departamentos, tipos, situacoes } = f.filtros;
  return linhas.filter((l) => {
    if (f.atalho === "bloqueio" && l.bloqueios === 0) return false;
    if (f.atalho === "alerta" && l.alertas === 0) return false;
    if (f.atalho === "editados" && !l.editados) return false;
    if (
      departamentos.length > 0 &&
      !departamentos.includes(l.departamento ?? SEM_DEPARTAMENTO)
    )
      return false;
    if (tipos.length > 0 && !tipos.includes(l.tipoVinculo)) return false;
    if (situacoes.includes("zerado") && l.totais.liquido !== 0) return false;
    if (situacoes.includes("admitido") && !l.admitidoNoMes) return false;
    if (!t) return true;
    return sem(`${l.nome} ${l.cargo ?? ""}`).includes(t);
  });
}

export interface PassoDeDesfazer {
  readonly folhaPessoaId: string;
  readonly rubricaId: string;
  readonly antes: number;
}

/** Pilha de desfazer com até 30 passos. */
export function empilhar(
  pilha: readonly PassoDeDesfazer[],
  passo: PassoDeDesfazer,
): PassoDeDesfazer[] {
  return [...pilha, passo].slice(-30);
}
