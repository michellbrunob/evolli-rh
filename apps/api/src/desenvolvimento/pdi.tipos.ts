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

// ---- lista do módulo (T218) ----

export const ESTADOS_DA_LISTA = [
  "rascunho",
  "em_andamento",
  "pausado",
  "concluido",
  "cancelado",
  "arquivado",
] as const;
export type EstadoDaLista = (typeof ESTADOS_DA_LISTA)[number];

export const ALERTAS_DA_LISTA = [
  "ponto_vencido",
  "sem_acompanhamento",
  "prazo_vencido",
  "sem_pontos",
] as const;
export type AlertaDaLista = (typeof ALERTAS_DA_LISTA)[number];

export const ORDENACOES_DA_LISTA = [
  "recentes",
  "nome",
  "progresso",
  "prazo",
] as const;
export type OrdenacaoDaLista = (typeof ORDENACOES_DA_LISTA)[number];

/** P2-06: origem do PDI (de um modelo ou do zero). */
export const ORIGENS_DA_LISTA = ["modelo", "do_zero"] as const;
export type OrigemDaLista = (typeof ORIGENS_DA_LISTA)[number];

/** P2-06: faixas do fim previsto (dias a partir de hoje). */
export const FAIXAS_DO_FIM = [
  "passou",
  "ate_30",
  "de_31_a_90",
  "mais_de_90",
] as const;
export type FaixaDoFim = (typeof FAIXAS_DO_FIM)[number];

/** Departamento ou cargo: o id ou "nenhum" (sem lotação/cargo). */
export const SEM_REFERENCIA = "nenhum";

/** P2-09: o motivo do cancelamento é uma escolha da lista. */
export const MOTIVOS_DE_CANCELAMENTO = [
  "saiu_da_empresa",
  "mudou_de_cargo_ou_area",
  "deixou_de_fazer_sentido",
  "substituido_por_outro_pdi",
  "outro",
] as const;
export type MotivoDeCancelamento = (typeof MOTIVOS_DE_CANCELAMENTO)[number];
