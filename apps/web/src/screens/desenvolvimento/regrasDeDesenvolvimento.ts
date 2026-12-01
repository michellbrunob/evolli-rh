/**
 * T218 — regras puras da lista e dos modelos de PDI (a tela calcula, o
 * servidor confere): rótulos, pesos dos entregáveis (divisão igual com o
 * resto nas primeiras; um editado à mão e os demais dividindo o restante),
 * conversas no período, o modelo em edição e a conferência antes de salvar.
 * As regras dos pesos são as do apêndice B.4 da decisão da T218.
 */
import type {
  AcaoPdi,
  CadenciaPdi,
  EstadoDaListaPdi,
  FocoPdi,
} from "../../api/listaDePdisClient";
import type {
  CorpoDoModeloDePdi,
  ModeloDePdiDetalhe,
} from "../../api/modelosDePdiClient";
import type { StatusVariant } from "../../components/StatusBadge";
import { plural } from "../../format/plural";

export const CATEGORIAS_PADRAO_PDI = [
  { chave: "habilidades_tecnicas", nome: "Habilidades técnicas" },
  { chave: "habilidades_interpessoais", nome: "Habilidades interpessoais" },
  { chave: "responsabilidades", nome: "Responsabilidades" },
  { chave: "comportamentais", nome: "Competências comportamentais" },
  { chave: "organizacionais", nome: "Competências organizacionais" },
  { chave: "resultados", nome: "Resultados" },
  { chave: "lideranca", nome: "Liderança" },
] as const;

/** O que cabe em cada categoria padrão (ajuda sob o título). */
export const AJUDA_DA_CATEGORIA: Readonly<Record<string, string>> = {
  habilidades_tecnicas:
    "Cursos, certificações, ferramentas, sistemas e idiomas do cargo.",
  habilidades_interpessoais:
    "Comunicação, relacionamento, negociação e trabalho em equipe.",
  responsabilidades: "O que a pessoa passa a assumir na rotina do cargo.",
  comportamentais: "Atitudes no dia a dia: autonomia, organização, iniciativa.",
  organizacionais: "Cultura, processos e as áreas com que a pessoa trabalha.",
  resultados: "Metas e entregas que mostram o avanço.",
  lideranca: "Conduzir pessoas, dar retorno e tomar decisões.",
};

export const ROTULO_DO_ESTADO: Readonly<Record<EstadoDaListaPdi, string>> = {
  rascunho: "Rascunho",
  em_andamento: "Em andamento",
  pausado: "Pausado",
  concluido: "Concluído",
  cancelado: "Cancelado",
  arquivado: "Arquivado",
};

export const TOM_DO_ESTADO: Readonly<Record<EstadoDaListaPdi, StatusVariant>> =
  {
    rascunho: "warning",
    em_andamento: "info",
    pausado: "warning",
    concluido: "success",
    cancelado: "neutral",
    arquivado: "neutral",
  };

export const ROTULO_DO_FOCO: Readonly<Record<FocoPdi, string>> = {
  crescer_no_cargo: "Crescer no cargo atual",
  preparar_outro_cargo: "Preparar para outro cargo",
  novo_no_cargo: "Novo no cargo",
  sucessao: "Sucessão",
};

export const FOCOS_PDI = Object.keys(ROTULO_DO_FOCO) as FocoPdi[];

export const ROTULO_DA_CADENCIA: Readonly<Record<CadenciaPdi, string>> = {
  quinzenal: "Quinzenal",
  mensal: "Mensal",
  bimestral: "Bimestral",
};

/** "conversas mensais" — a cadência no meio da frase. */
export const CADENCIA_NA_FRASE: Readonly<Record<CadenciaPdi, string>> = {
  quinzenal: "conversas quinzenais",
  mensal: "conversas mensais",
  bimestral: "conversas bimestrais",
};

export const CADENCIAS_PDI = Object.keys(ROTULO_DA_CADENCIA) as CadenciaPdi[];

/** Quantas conversas a cadência põe num período de N meses. */
export function conversasNoPeriodo(
  cadencia: CadenciaPdi,
  meses: number,
): number {
  if (cadencia === "mensal") return meses;
  if (cadencia === "bimestral") return Math.max(1, Math.floor(meses / 2));
  // Quinzenal: a cada 14 dias, num mês médio de 30,44 dias.
  return Math.max(1, Math.floor((meses * 30.44) / 14));
}

export function rotuloDoPrazoRelativo(mes: number | null): string {
  return mes === null ? "sem prazo" : `até o ${mes}º mês`;
}

export function rotuloDaDuracao(meses: number): string {
  return plural(meses, "mês", "meses");
}

// ---------------------------------------------------------------------------
// Pesos

export interface EntregavelEmEdicao {
  /** Só para a lista do React (não vai ao servidor). */
  readonly chaveLocal: string;
  titulo: string;
  peso: number;
  pesoManual: boolean;
}

let sequencia = 0;
export function novaChaveLocal(): string {
  sequencia += 1;
  return `local-${sequencia}`;
}

/** Todos iguais, o resto nas primeiras; sem a marca de editado à mão. */
export function dividirIgualmente<T extends EntregavelEmEdicao>(
  itens: readonly T[],
): T[] {
  const n = itens.length;
  if (n === 0) return [];
  const base = Math.floor(100 / n);
  const resto = 100 - base * n;
  return itens.map((e, i) => ({
    ...e,
    peso: base + (i < resto ? 1 : 0),
    pesoManual: false,
  }));
}

/**
 * Edita o peso de um: ele fica com o valor (limitado para deixar 1 a cada
 * um dos demais) e a marca de editado à mão; os demais dividem o restante.
 */
export function editarPeso<T extends EntregavelEmEdicao>(
  itens: readonly T[],
  indice: number,
  valor: number,
): T[] {
  const n = itens.length;
  if (n <= 1) return itens.map((e) => ({ ...e, peso: 100 }));
  const maximo = 100 - (n - 1);
  const peso = Math.min(maximo, Math.max(1, Math.round(valor) || 1));
  const restante = 100 - peso;
  const outros = n - 1;
  const base = Math.floor(restante / outros);
  let resto = restante - base * outros;
  return itens.map((e, i) => {
    if (i === indice) return { ...e, peso, pesoManual: true };
    const extra = resto > 0 ? 1 : 0;
    resto -= extra;
    return { ...e, peso: base + extra, pesoManual: false };
  });
}

export function somaDosPesos(itens: readonly { peso: number }[]): number {
  return itens.reduce((s, e) => s + e.peso, 0);
}

// ---------------------------------------------------------------------------
// Modelo em edição

export interface PontoEmEdicao {
  readonly chaveLocal: string;
  titulo: string;
  descricao: string;
  /** Até o fim do Nº mês do PDI. */
  prazoMes: number | null;
  entregaveis: EntregavelEmEdicao[];
}

export interface CategoriaEmEdicao {
  /** Chave da padrão, ou `null` na própria (que vem de um modelo). */
  readonly chave: string | null;
  readonly nome: string;
  pontos: PontoEmEdicao[];
}

export interface ModeloEmEdicao {
  nome: string;
  descricao: string;
  tituloSugerido: string;
  foco: FocoPdi | null;
  publico: string;
  duracaoMeses: number;
  cadencia: CadenciaPdi;
  categorias: CategoriaEmEdicao[];
}

export function entregavelVazio(): EntregavelEmEdicao {
  return {
    chaveLocal: novaChaveLocal(),
    titulo: "",
    peso: 100,
    pesoManual: false,
  };
}

export function pontoVazio(): PontoEmEdicao {
  return {
    chaveLocal: novaChaveLocal(),
    titulo: "",
    descricao: "",
    prazoMes: null,
    entregaveis: [entregavelVazio()],
  };
}

export function modeloVazio(): ModeloEmEdicao {
  return {
    nome: "",
    descricao: "",
    tituloSugerido: "",
    foco: "crescer_no_cargo",
    publico: "",
    duracaoMeses: 6,
    cadencia: "mensal",
    categorias: CATEGORIAS_PADRAO_PDI.map((c) => ({
      chave: c.chave,
      nome: c.nome,
      pontos: [],
    })),
  };
}

/** O modelo da API na forma da tela (as 7 padrão sempre; a própria no fim). */
export function modeloEmEdicao(d: ModeloDePdiDetalhe): ModeloEmEdicao {
  const ponto = (
    p: ModeloDePdiDetalhe["plano"][number]["pontos"][number],
  ): PontoEmEdicao => {
    const iguais = dividirIgualmente(
      p.entregaveis.map(() => entregavelVazio()),
    ).map((e) => e.peso);
    const manual = p.entregaveis.some((e, i) => e.peso !== iguais[i]);
    return {
      chaveLocal: novaChaveLocal(),
      titulo: p.titulo,
      descricao: p.descricao ?? "",
      prazoMes: p.prazoMes,
      entregaveis: p.entregaveis.map((e) => ({
        chaveLocal: novaChaveLocal(),
        titulo: e.titulo,
        peso: e.peso,
        pesoManual: manual,
      })),
    };
  };
  const padrao = CATEGORIAS_PADRAO_PDI.map((c) => ({
    chave: c.chave as string | null,
    nome: c.nome as string,
    pontos: (d.plano.find((x) => x.chave === c.chave)?.pontos ?? []).map(ponto),
  }));
  const proprias = d.plano
    .filter((c) => c.chave === null)
    .map((c) => ({ chave: null, nome: c.nome, pontos: c.pontos.map(ponto) }));
  return {
    nome: d.nome,
    descricao: d.descricao ?? "",
    tituloSugerido: d.tituloSugerido ?? "",
    foco: d.foco,
    publico: d.publico ?? "",
    duracaoMeses: d.duracaoMeses,
    cadencia: d.cadencia,
    categorias: [...padrao, ...proprias],
  };
}

const ouNulo = (t: string) => (t.trim() === "" ? null : t.trim());

/** O corpo de `POST`/`PUT /pdi-modelos` (só as categorias com pontos). */
export function corpoDoModelo(m: ModeloEmEdicao): CorpoDoModeloDePdi {
  return {
    nome: m.nome.trim(),
    descricao: ouNulo(m.descricao),
    tituloSugerido: ouNulo(m.tituloSugerido),
    foco: m.foco,
    publico: ouNulo(m.publico),
    duracaoMeses: m.duracaoMeses,
    cadencia: m.cadencia,
    plano: {
      categorias: m.categorias
        .filter((c) => c.pontos.length > 0)
        .map((c) => ({
          ...(c.chave !== null ? { chave: c.chave } : { nome: c.nome }),
          pontos: c.pontos.map((p) => ({
            titulo: p.titulo.trim(),
            descricao: ouNulo(p.descricao),
            prazoRelativoMes: p.prazoMes,
            entregaveis: p.entregaveis.map((e) => ({
              titulo: e.titulo.trim(),
              peso: e.peso,
              pesoManual: e.pesoManual,
            })),
          })),
        })),
    },
  };
}

export function contagensDoModeloEmEdicao(m: ModeloEmEdicao) {
  const comPontos = m.categorias.filter((c) => c.pontos.length > 0);
  const pontos = comPontos.reduce((s, c) => s + c.pontos.length, 0);
  const entregaveis = comPontos.reduce(
    (s, c) => s + c.pontos.reduce((x, p) => x + p.entregaveis.length, 0),
    0,
  );
  return { categorias: comPontos.length, pontos, entregaveis };
}

// ---------------------------------------------------------------------------
// Conferência

export interface ErrosDoPonto {
  titulo?: string;
  prazo?: string;
  entregaveis?: string;
}

export const LIMITE_TITULO_PONTO = 80;
export const LIMITE_TITULO_ENTREGAVEL = 120;
export const LIMITE_ENTREGAVEIS = 20;

export function conferirPonto(
  p: PontoEmEdicao,
  duracaoMeses: number,
): ErrosDoPonto {
  const erros: ErrosDoPonto = {};
  const titulo = p.titulo.trim();
  if (!titulo) erros.titulo = "Informe o título do ponto.";
  else if (titulo.length > LIMITE_TITULO_PONTO)
    erros.titulo = `Use até ${LIMITE_TITULO_PONTO} caracteres.`;
  if (p.prazoMes === null)
    erros.prazo = "Escolha até quando o ponto deve ser feito.";
  else if (p.prazoMes > duracaoMeses)
    erros.prazo = `O prazo passa da duração do modelo (${rotuloDaDuracao(duracaoMeses)}).`;
  if (p.entregaveis.length === 0)
    erros.entregaveis = "Adicione pelo menos um entregável.";
  else if (p.entregaveis.some((e) => !e.titulo.trim()))
    erros.entregaveis = "Dê um título a cada entregável.";
  else if (
    p.entregaveis.some((e) => e.titulo.trim().length > LIMITE_TITULO_ENTREGAVEL)
  )
    erros.entregaveis = `Use até ${LIMITE_TITULO_ENTREGAVEL} caracteres no título de cada entregável.`;
  else if (somaDosPesos(p.entregaveis) !== 100)
    erros.entregaveis = "Os pesos precisam somar 100%.";
  return erros;
}

export interface ErrosDoModelo {
  nome?: string;
  plano?: string;
}

export function conferirModelo(m: ModeloEmEdicao): ErrosDoModelo {
  const erros: ErrosDoModelo = {};
  const nome = m.nome.trim();
  if (!nome) erros.nome = "Informe o nome do modelo.";
  else if (nome.length > 120) erros.nome = "Use até 120 caracteres.";
  const pontos = m.categorias.flatMap((c) => c.pontos);
  if (pontos.length === 0) erros.plano = "Adicione pelo menos um ponto.";
  else {
    const fora = pontos.filter(
      (p) => p.prazoMes !== null && p.prazoMes > m.duracaoMeses,
    ).length;
    if (fora > 0)
      erros.plano = `${plural(fora, "ponto tem", "pontos têm")} prazo depois da duração do modelo.`;
  }
  return erros;
}

// ---------------------------------------------------------------------------
// Seleção em massa da lista (barra flutuante)

/**
 * Dos PDIs selecionados, os que o ator pode pausar e os que pode arquivar
 * agora — pelas `acoes` que o servidor manda em cada linha.
 */
export function acoesDaSelecao<
  T extends {
    readonly acoes?: readonly AcaoPdi[];
    readonly estado?: string;
    readonly arquivado?: boolean;
  },
>(itens: readonly T[]): { pausaveis: T[]; arquivaveis: T[]; lembraveis: T[] } {
  return {
    pausaveis: itens.filter((i) => i.acoes?.includes("pausar") ?? false),
    arquivaveis: itens.filter((i) => i.acoes?.includes("arquivar") ?? false),
    // T221 — R-10: o lembrete por e-mail é só do PDI em andamento.
    lembraveis: itens.filter(podeReceberLembrete),
  };
}

/** T221 — R-10: só o PDI em andamento (e não arquivado) recebe lembrete. */
export function podeReceberLembrete(i: {
  readonly estado?: string;
  readonly arquivado?: boolean;
}): boolean {
  return i.estado === "em_andamento" && !i.arquivado;
}

/**
 * T221 — R-10: o aviso depois do lembrete (de um PDI ou da seleção):
 * quantos e-mails entraram na fila e quantas pessoas ficaram sem.
 */
export function textoDoLembrete(r: {
  readonly pdis: number;
  readonly falhas: number;
  readonly enfileirados: number;
  readonly semEmail: number;
  readonly bloqueados: number;
}): string {
  if (r.pdis === 0) {
    return "Nenhum lembrete foi enviado. Atualize a lista e tente de novo.";
  }
  const partes = [
    r.enfileirados > 0
      ? `${plural(r.enfileirados, "lembrete", "lembretes")} na fila de e-mail`
      : "Nenhum lembrete na fila de e-mail",
    ...(r.semEmail > 0
      ? [`${plural(r.semEmail, "pessoa", "pessoas")} sem e-mail no cadastro`]
      : []),
    ...(r.bloqueados > 0
      ? [
          `${plural(r.bloqueados, "bloqueado", "bloqueados")} pelo modo de teste`,
        ]
      : []),
    ...(r.falhas > 0
      ? [
          r.falhas === 1
            ? "1 PDI não pôde receber lembrete"
            : `${r.falhas} PDIs não puderam receber lembrete`,
        ]
      : []),
  ];
  return `${partes.join(" · ")}.`;
}

const PARTICIPIO_DO_LOTE = {
  pausar: ["pausado", "pausados"],
  arquivar: ["arquivado", "arquivados"],
  // Revisão T222: as ações do ⋯ da linha.
  retomar: ["retomado", "retomados"],
  desarquivar: ["desarquivado", "desarquivados"],
} as const;

export type AcaoDoLote = keyof typeof PARTICIPIO_DO_LOTE;

/** O aviso depois de um lote: quantos deram certo e quantos falharam. */
export function textoDoLote(
  acao: AcaoDoLote,
  feitos: number,
  falhas: number,
): string {
  const [um, varios] = PARTICIPIO_DO_LOTE[acao];
  if (feitos === 0) {
    return `Nenhum PDI foi ${um}. Atualize a lista e tente de novo.`;
  }
  const ok = `${plural(feitos, `PDI ${um}`, `PDIs ${varios}`)}.`;
  if (falhas === 0) return ok;
  const resto =
    falhas === 1
      ? `1 não pôde ser ${um}`
      : `${falhas} não puderam ser ${varios}`;
  return `${ok} ${resto}; atualize a lista e confira.`;
}
