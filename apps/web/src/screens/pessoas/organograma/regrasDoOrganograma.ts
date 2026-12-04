import dagre from "@dagrejs/dagre";
import type { PessoaDoOrganogramaApi } from "../../../api/organogramaClient";

/**
 * T230 — as regras do organograma que não dependem do quadro: o tipo de cada
 * cartão, a cor do departamento, as iniciais, quem é subordinado de quem e o
 * layout automático (de cima para baixo). O servidor confere de novo toda
 * mudança de hierarquia; aqui elas só evitam pedir o que ele recusaria.
 */

/** Topo (sem gestor, com subordinados), gestor (com subordinados) ou membro. */
export type NivelDoCartao = "topo" | "gestor" | "membro";

export interface Posicao {
  readonly x: number;
  readonly y: number;
}

/** A largura e a altura de cada tipo de cartão, em pixels do quadro. */
export const TAMANHO_DO_CARTAO: Readonly<
  Record<NivelDoCartao, { readonly largura: number; readonly altura: number }>
> = {
  topo: { largura: 280, altura: 96 },
  gestor: { largura: 260, altura: 84 },
  membro: { largura: 240, altura: 76 },
};

/** Id do gestor → ids dos subordinados diretos (só quem está no quadro). */
export function subordinadosDiretos(
  pessoas: readonly PessoaDoOrganogramaApi[],
): Map<string, string[]> {
  const ids = new Set(pessoas.map((p) => p.id));
  const filhos = new Map<string, string[]>();
  for (const p of pessoas) {
    if (p.gestorId === null || !ids.has(p.gestorId)) continue;
    const lista = filhos.get(p.gestorId) ?? [];
    lista.push(p.id);
    filhos.set(p.gestorId, lista);
  }
  return filhos;
}

/**
 * O tipo do cartão: sem gestor e com subordinados é o topo ("Liderança
 * máxima"); com subordinados é gestor, a menos que o selo tenha sido tirado;
 * o resto é membro.
 */
export function nivelDoCartao(
  pessoa: Pick<PessoaDoOrganogramaApi, "gestorId" | "ocultarSeloGestor">,
  temSubordinados: boolean,
): NivelDoCartao {
  if (temSubordinados && pessoa.gestorId === null) return "topo";
  if (temSubordinados && !pessoa.ocultarSeloGestor) return "gestor";
  return "membro";
}

/** As cores da etiqueta de departamento (pares do design system). */
export const CORES_DE_DEPARTAMENTO = [
  "azul",
  "roxo",
  "teal",
  "rosa",
  "laranja",
  "verde",
  "celeste",
  "coral",
  "ambar",
  "esmeralda",
] as const;
export type CorDeDepartamento =
  (typeof CORES_DE_DEPARTAMENTO)[number] | "cinza";

/**
 * A cor fixa do departamento, escolhida pelo nome (o mesmo nome dá sempre a
 * mesma cor); sem departamento, neutra.
 */
export function corDoDepartamento(nome: string | null): CorDeDepartamento {
  const texto = nome?.trim() ?? "";
  if (texto === "") return "cinza";
  let hash = 0;
  for (let i = 0; i < texto.length; i++) {
    hash = (hash * 31 + texto.charCodeAt(i)) | 0;
  }
  return CORES_DE_DEPARTAMENTO[Math.abs(hash) % CORES_DE_DEPARTAMENTO.length]!;
}

/** As iniciais das duas primeiras palavras do nome ("Ana Lima" → "AL"). */
export function iniciaisDoNome(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte.charAt(0).toLocaleUpperCase("pt-BR"))
    .join("");
}

/** Os subordinados diretos e indiretos de `id`. */
export function subordinadosDe(
  pessoas: readonly PessoaDoOrganogramaApi[],
  id: string,
): Set<string> {
  const filhos = subordinadosDiretos(pessoas);
  const resultado = new Set<string>();
  const pilha = [...(filhos.get(id) ?? [])];
  while (pilha.length > 0) {
    const atual = pilha.pop()!;
    if (atual === id || resultado.has(atual)) continue;
    resultado.add(atual);
    pilha.push(...(filhos.get(atual) ?? []));
  }
  return resultado;
}

/**
 * Dar a `colaboradorId` o gestor `gestorId` fecharia um ciclo? (Subindo pelos
 * gestores a partir de `gestorId` chega-se a `colaboradorId`.)
 */
export function formariaCiclo(
  pessoas: readonly PessoaDoOrganogramaApi[],
  colaboradorId: string,
  gestorId: string,
): boolean {
  const gestorDe = new Map(pessoas.map((p) => [p.id, p.gestorId]));
  const vistos = new Set<string>();
  let atual: string | null = gestorId;
  while (atual !== null && !vistos.has(atual)) {
    if (atual === colaboradorId) return true;
    vistos.add(atual);
    atual = gestorDe.get(atual) ?? null;
  }
  return false;
}

/** O cartão de uma pessoa, pronto para o quadro. */
export interface CartaoDoQuadro {
  readonly pessoa: PessoaDoOrganogramaApi;
  readonly nivel: NivelDoCartao;
  readonly temSubordinados: boolean;
  readonly posicao: Posicao;
}

/** Uma ligação gestor → subordinado. */
export interface LigacaoDoQuadro {
  readonly id: string;
  readonly gestorId: string;
  readonly subordinadoId: string;
}

/**
 * O layout automático, de cima para baixo: a posição (canto superior
 * esquerdo) de cada cartão.
 */
export function layoutAutomatico(
  pessoas: readonly PessoaDoOrganogramaApi[],
): Map<string, Posicao> {
  const filhos = subordinadosDiretos(pessoas);
  const grafo = new dagre.graphlib.Graph();
  grafo.setGraph({
    rankdir: "TB",
    nodesep: 80,
    ranksep: 120,
    edgesep: 40,
    ranker: "tight-tree",
    marginx: 24,
    marginy: 24,
  });
  grafo.setDefaultEdgeLabel(() => ({}));
  for (const p of pessoas) {
    const tamanho = TAMANHO_DO_CARTAO[nivelDoCartao(p, filhos.has(p.id))];
    grafo.setNode(p.id, { width: tamanho.largura, height: tamanho.altura });
  }
  for (const [gestor, subordinados] of filhos) {
    for (const s of subordinados) grafo.setEdge(gestor, s);
  }
  dagre.layout(grafo);
  const posicoes = new Map<string, Posicao>();
  for (const p of pessoas) {
    const no = grafo.node(p.id);
    const tamanho = TAMANHO_DO_CARTAO[nivelDoCartao(p, filhos.has(p.id))];
    posicoes.set(p.id, {
      x: (no?.x ?? 0) - tamanho.largura / 2,
      y: (no?.y ?? 0) - tamanho.altura / 2,
    });
  }
  return posicoes;
}

/**
 * Os cartões e as ligações do quadro. A posição gravada (arrastada por quem
 * edita) vale sobre a automática.
 */
export function montarQuadro(pessoas: readonly PessoaDoOrganogramaApi[]): {
  cartoes: CartaoDoQuadro[];
  ligacoes: LigacaoDoQuadro[];
} {
  const filhos = subordinadosDiretos(pessoas);
  const automaticas = layoutAutomatico(pessoas);
  const cartoes = pessoas.map((pessoa) => {
    const temSubordinados = filhos.has(pessoa.id);
    return {
      pessoa,
      nivel: nivelDoCartao(pessoa, temSubordinados),
      temSubordinados,
      posicao: pessoa.posicao ?? automaticas.get(pessoa.id) ?? { x: 0, y: 0 },
    };
  });
  const ligacoes: LigacaoDoQuadro[] = [];
  for (const [gestorId, subordinados] of filhos) {
    for (const subordinadoId of subordinados) {
      ligacoes.push({
        id: `${gestorId}->${subordinadoId}`,
        gestorId,
        subordinadoId,
      });
    }
  }
  return { cartoes, ligacoes };
}

/** Busca do seletor de gestor: nome ou cargo, sem acento e sem caixa. */
export function correspondeABusca(
  pessoa: Pick<PessoaDoOrganogramaApi, "nome" | "cargo">,
  termo: string,
): boolean {
  const normalizar = (t: string) =>
    t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();
  const busca = normalizar(termo);
  if (busca === "") return true;
  return (
    normalizar(pessoa.nome).includes(busca) ||
    normalizar(pessoa.cargo ?? "").includes(busca)
  );
}
