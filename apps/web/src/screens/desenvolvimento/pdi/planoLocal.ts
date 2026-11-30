/**
 * T218 — o plano em edição no assistente (etapa 2) e no "Editar plano" da
 * página do PDI: as 7 categorias padrão sempre presentes (na ordem do
 * contrato), as próprias no fim, pontos com entregáveis e pesos. Cada item
 * tem uma `chave` local estável (para o React e para a edição); o `id` do
 * servidor vai junto quando existe, para a gravação por diferença manter o
 * estado e os comentários dos entregáveis.
 */
import type { CategoriaDoPdi, PlanoEntrada } from "../../../api/pdiClient";
import { plural } from "../../../format/plural";
import {
  CATEGORIAS_PADRAO,
  dividirIgualmente,
  duracaoDoIntervalo,
  LIMITES,
  prazoRelativo,
} from "./regrasDoPdi";

export interface EntregavelLocal {
  readonly chave: string;
  readonly id?: string;
  readonly titulo: string;
  readonly peso: number;
  readonly pesoManual: boolean;
}

export interface PontoLocal {
  readonly chave: string;
  readonly id?: string;
  readonly titulo: string;
  readonly descricao: string;
  readonly prazo: string;
  readonly prazoRelativoMes: number | null;
  entregaveis: EntregavelLocal[];
}

export interface CategoriaLocal {
  readonly chave: string;
  /** A chave da categoria padrão; `null` na própria. */
  readonly chavePadrao: string | null;
  readonly id?: string;
  readonly nome: string;
  readonly pontos: PontoLocal[];
}

export type PlanoLocal = readonly CategoriaLocal[];

let sequencia = 0;
export const novaChave = (prefixo: string) => `${prefixo}-${++sequencia}`;

export function entregavelVazio(peso = 100): EntregavelLocal {
  return { chave: novaChave("e"), titulo: "", peso, pesoManual: false };
}

export function pontoVazio(): PontoLocal {
  return {
    chave: novaChave("p"),
    titulo: "",
    descricao: "",
    prazo: "",
    prazoRelativoMes: null,
    entregaveis: [entregavelVazio(100)],
  };
}

export function planoInicial(): CategoriaLocal[] {
  return CATEGORIAS_PADRAO.map((c) => ({
    chave: novaChave("c"),
    chavePadrao: c.chave,
    nome: c.nome,
    pontos: [],
  }));
}

/** O plano do detalhe do PDI, com as 7 padrão sempre (vazias se faltarem). */
export function planoDoDetalhe(
  categorias: readonly CategoriaDoPdi[],
): CategoriaLocal[] {
  const paraPontos = (c: CategoriaDoPdi | undefined): PontoLocal[] =>
    (c?.pontos ?? []).map((p) => ({
      chave: novaChave("p"),
      id: p.id,
      titulo: p.titulo,
      descricao: p.descricao ?? "",
      prazo: p.prazo ?? "",
      prazoRelativoMes: p.prazoRelativoMes,
      entregaveis: p.entregaveis.map((e) => ({
        chave: novaChave("e"),
        id: e.id,
        titulo: e.titulo,
        peso: e.peso,
        pesoManual: e.pesoManual,
      })),
    }));
  const padroes = CATEGORIAS_PADRAO.map((padrao) => {
    const doServidor = categorias.find((c) => c.chave === padrao.chave);
    return {
      chave: novaChave("c"),
      chavePadrao: padrao.chave,
      ...(doServidor ? { id: doServidor.id } : {}),
      nome: padrao.nome,
      pontos: paraPontos(doServidor),
    };
  });
  const proprias = [...categorias]
    .filter((c) => !c.chave)
    .sort((a, b) => a.ordem - b.ordem)
    .map((c) => ({
      chave: novaChave("c"),
      chavePadrao: null,
      id: c.id,
      nome: c.nome,
      pontos: paraPontos(c),
    }));
  return [...padroes, ...proprias];
}

export function totalDePontos(plano: PlanoLocal): number {
  return plano.reduce((t, c) => t + c.pontos.length, 0);
}

export function totalDeEntregaveis(plano: PlanoLocal): number {
  return plano.reduce(
    (t, c) => t + c.pontos.reduce((s, p) => s + p.entregaveis.length, 0),
    0,
  );
}

/** Número global de cada ponto (pela chave local). */
export function numeracao(plano: PlanoLocal): Map<string, number> {
  const mapa = new Map<string, number>();
  let n = 0;
  for (const c of plano) for (const p of c.pontos) mapa.set(p.chave, ++n);
  return mapa;
}

export function moverPonto(
  plano: CategoriaLocal[],
  categoriaChave: string,
  indice: number,
  delta: -1 | 1,
): CategoriaLocal[] {
  const ci = plano.findIndex((c) => c.chave === categoriaChave);
  const cat = plano[ci];
  if (!cat) return plano;
  const destino = indice + delta;
  if (destino < 0 || destino >= cat.pontos.length) return plano;
  const pontos = [...cat.pontos];
  const [p] = pontos.splice(indice, 1);
  pontos.splice(destino, 0, p!);
  return plano.map((c, i) => (i === ci ? { ...c, pontos } : c));
}

export function adicionarCategoriaPropria(
  plano: CategoriaLocal[],
  nomeBruto: string,
): { plano: CategoriaLocal[]; erro: string | null } {
  const nome = nomeBruto.trim().replace(/\s+/g, " ");
  if (!nome) return { plano, erro: "Dê um nome à categoria." };
  if ([...nome].length > LIMITES.nomeCategoria)
    return { plano, erro: "Use até 40 caracteres." };
  const igual = (a: string) =>
    a.localeCompare(nome, "pt-BR", { sensitivity: "base" }) === 0;
  if (plano.some((c) => igual(c.nome)))
    return { plano, erro: "Já existe uma categoria com este nome." };
  if (plano.filter((c) => !c.chavePadrao).length >= LIMITES.categoriasProprias)
    return { plano, erro: "Cada PDI tem até 10 categorias próprias." };
  return {
    plano: [
      ...plano,
      { chave: novaChave("c"), chavePadrao: null, nome, pontos: [] },
    ],
    erro: null,
  };
}

export interface ErrosDoPonto {
  titulo?: string;
  prazo?: string;
  semEntregaveis?: string;
  entregaveis?: Record<number, string>;
}

export function conferirPonto(p: PontoLocal): ErrosDoPonto {
  const erros: ErrosDoPonto = {};
  if (!p.titulo.trim()) erros.titulo = "Dê um título ao ponto.";
  if (!p.prazo && !p.prazoRelativoMes) erros.prazo = "Informe o prazo.";
  if (p.entregaveis.length === 0)
    erros.semEntregaveis = "Inclua pelo menos um entregável.";
  const porItem: Record<number, string> = {};
  p.entregaveis.forEach((e, i) => {
    if (!e.titulo.trim()) porItem[i] = "Descreva o entregável.";
  });
  if (Object.keys(porItem).length > 0) erros.entregaveis = porItem;
  return erros;
}

export function quantidadeDeErros(e: ErrosDoPonto): number {
  return (
    (e.titulo ? 1 : 0) +
    (e.prazo ? 1 : 0) +
    (e.semEntregaveis ? 1 : 0) +
    Object.keys(e.entregaveis ?? {}).length
  );
}

export function resumoDaCategoriaLocal(c: CategoriaLocal): string {
  if (c.pontos.length === 0) return "Nenhum ponto ainda";
  const entregaveis = c.pontos.reduce((t, p) => t + p.entregaveis.length, 0);
  return `${plural(c.pontos.length, "ponto", "pontos")} · ${plural(entregaveis, "entregável", "entregáveis")} · ${c.pontos
    .map((p) => p.titulo)
    .join(", ")}`;
}

/** Os pesos de volta a iguais, sem a marca (ao adicionar ou remover). */
export function redividir(
  entregaveis: readonly EntregavelLocal[],
): EntregavelLocal[] {
  const pesos = dividirIgualmente(entregaveis.length);
  return entregaveis.map((e, i) => ({ ...e, ...pesos[i]! }));
}

export function planoLocalParaEntrada(plano: PlanoLocal): PlanoEntrada {
  return {
    categorias: plano.map((c) => ({
      ...(c.chavePadrao
        ? { chave: c.chavePadrao }
        : { ...(c.id ? { id: c.id } : {}), nome: c.nome }),
      pontos: c.pontos.map((p) => ({
        ...(p.id ? { id: p.id } : {}),
        titulo: p.titulo.trim(),
        descricao: p.descricao.trim() ? p.descricao.trim() : null,
        prazo: p.prazo || null,
        prazoRelativoMes: p.prazoRelativoMes,
        entregaveis: p.entregaveis.map((e) => ({
          ...(e.id ? { id: e.id } : {}),
          titulo: e.titulo.trim(),
          peso: e.peso,
          pesoManual: e.pesoManual,
        })),
      })),
    })),
  };
}

/**
 * O início mudou na etapa 3: os prazos relativos (vindos de modelo) seguem
 * o novo início na hora, como o servidor fará ao gravar. Os escolhidos à mão
 * ficam como estão. Sem prazo relativo, devolve o mesmo plano.
 */
export function prazosPeloInicio(
  plano: CategoriaLocal[],
  inicio: string,
): CategoriaLocal[] {
  if (!plano.some((c) => c.pontos.some((p) => p.prazoRelativoMes)))
    return plano;
  return plano.map((c) => ({
    ...c,
    pontos: c.pontos.map((p) =>
      p.prazoRelativoMes
        ? { ...p, prazo: prazoRelativo(inicio, p.prazoRelativoMes) }
        : p,
    ),
  }));
}

/** O plano no formato do modelo de PDI (`POST /pdi-modelos`). */
export interface PlanoDoModelo {
  categorias: {
    chave?: string;
    nome?: string;
    pontos: {
      titulo: string;
      descricao: string | null;
      prazoRelativoMes: number;
      entregaveis: { titulo: string; peso: number; pesoManual: boolean }[];
    }[];
  }[];
}

/**
 * "Salvar como modelo" (revisão): cada prazo vira "até o Nº mês" contado do
 * início (dentro de 1..duração); sem prazo, o último mês. Só as categorias
 * com pontos.
 */
export function planoParaModelo(
  plano: PlanoLocal,
  inicio: string,
  duracaoMeses: number,
): PlanoDoModelo {
  const mesDo = (p: PontoLocal): number => {
    if (p.prazoRelativoMes) return Math.min(p.prazoRelativoMes, duracaoMeses);
    if (!p.prazo) return duracaoMeses;
    if (p.prazo <= inicio) return 1;
    return Math.min(duracaoDoIntervalo(inicio, p.prazo), duracaoMeses);
  };
  return {
    categorias: plano
      .filter((c) => c.pontos.length > 0)
      .map((c) => ({
        ...(c.chavePadrao ? { chave: c.chavePadrao } : { nome: c.nome }),
        pontos: c.pontos.map((p) => ({
          titulo: p.titulo.trim(),
          descricao: p.descricao.trim() ? p.descricao.trim() : null,
          prazoRelativoMes: mesDo(p),
          entregaveis: p.entregaveis.map((e) => ({
            titulo: e.titulo.trim(),
            peso: e.peso,
            pesoManual: e.pesoManual,
          })),
        })),
      })),
  };
}
