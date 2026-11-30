/**
 * T218 — Desenvolvimento (PDI): listas fechadas e formas das respostas.
 *
 * Hierarquia: PDI → categorias → pontos a desenvolver → entregáveis (com
 * peso). Mais: período, cadência das conversas, conversas, anexos dos
 * pontos, comentários dos entregáveis e a linha do tempo de eventos.
 */

export const ESTADOS_PDI = [
  "rascunho",
  "em_andamento",
  "pausado",
  "concluido",
  "cancelado",
] as const;
export type EstadoPdi = (typeof ESTADOS_PDI)[number];

/** O PDI "vigente" da pessoa: no máximo um por pessoa e empresa. */
export const ESTADOS_VIGENTES: readonly EstadoPdi[] = [
  "em_andamento",
  "pausado",
];

export const FOCOS_PDI = [
  "crescer_no_cargo",
  "preparar_outro_cargo",
  "novo_no_cargo",
  "sucessao",
] as const;
export type FocoPdi = (typeof FOCOS_PDI)[number];

/** Focos que pedem o cargo-alvo. */
export const FOCOS_COM_CARGO: readonly FocoPdi[] = [
  "preparar_outro_cargo",
  "novo_no_cargo",
  "sucessao",
];

export const CADENCIAS_PDI = ["quinzenal", "mensal", "bimestral"] as const;
export type CadenciaPdi = (typeof CADENCIAS_PDI)[number];

export const RESULTADOS_PONTO = [
  "atingido",
  "parcial",
  "nao_atingido",
] as const;
export type ResultadoPonto = (typeof RESULTADOS_PONTO)[number];

export const ESTADOS_ENTREGAVEL = [
  "pendente",
  "para_conferir",
  "concluido",
  "nao_entregue",
] as const;
export type EstadoEntregavel = (typeof ESTADOS_ENTREGAVEL)[number];

export const ANDAMENTOS_CONVERSA = [
  "sem_andamento",
  "no_ritmo",
  "atencao",
  "em_risco",
  "travado",
] as const;
export type AndamentoConversa = (typeof ANDAMENTOS_CONVERSA)[number];

export const MODOS_CONVERSA = ["livre", "por_ponto"] as const;
export type ModoConversa = (typeof MODOS_CONVERSA)[number];

export const GRUPOS_DE_EVENTO = [
  "pdi",
  "entregaveis",
  "arquivos",
  "conversas",
  "comentarios",
] as const;
export type GrupoDeEvento = (typeof GRUPOS_DE_EVENTO)[number];

/** As 7 categorias padrão (sempre presentes, nesta ordem). */
export const CATEGORIAS_PADRAO = [
  { chave: "habilidades_tecnicas", nome: "Habilidades técnicas" },
  { chave: "habilidades_interpessoais", nome: "Habilidades interpessoais" },
  { chave: "responsabilidades", nome: "Responsabilidades" },
  { chave: "comportamentais", nome: "Competências comportamentais" },
  { chave: "organizacionais", nome: "Competências organizacionais" },
  { chave: "resultados", nome: "Resultados" },
  { chave: "lideranca", nome: "Liderança" },
] as const;
export type ChaveCategoriaPadrao = (typeof CATEGORIAS_PADRAO)[number]["chave"];
export const CHAVES_CATEGORIA_PADRAO: readonly string[] = CATEGORIAS_PADRAO.map(
  (c) => c.chave,
);

/** Limites (caracteres, itens). */
export const LIMITES_PDI = {
  titulo: 120,
  descricao: 5000,
  nomeCategoria: 40,
  categoriasProprias: 10,
  tituloPonto: 80,
  descricaoPonto: 5000,
  pontos: 40,
  tituloEntregavel: 120,
  entregaveisPorPonto: 20,
  motivo: 500,
  aprendizados: 5000,
  comentario: 2000,
  textoConversa: 10000,
  notaPrivada: 5000,
  campoPorPonto: 2000,
  anexosPorPonto: 20,
  nomeAnexo: 120,
  url: 2000,
  nomeModelo: 120,
  descricaoModelo: 2000,
  publicoModelo: 200,
  duracaoMaximaMeses: 24,
} as const;

/** Dias sem registro depois da conversa prevista para "sem acompanhamento". */
export const DIAS_SEM_ACOMPANHAMENTO = 7;
/** Dias antes da conversa para o lembrete (gravado; o envio vem com o e-mail). */
export const DIAS_ANTES_DO_LEMBRETE = 2;
