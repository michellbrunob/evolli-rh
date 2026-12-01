import type { CadenciaPdi, FocoPdi } from "./pdi.tipos";

/**
 * T218 (D7) — os 2 modelos de PDI do sistema, com textos próprios do
 * Evolli. Só leitura: para mudar, a empresa duplica para os seus modelos.
 * Usar um modelo COPIA o conteúdo para o PDI (sem vínculo); os prazos são
 * relativos ao início ("até o Nº mês") e viram datas pelo início do PDI.
 */
export interface EntregavelDoModelo {
  titulo: string;
  peso: number;
}

export interface PontoDoModelo {
  titulo: string;
  descricao: string | null;
  /** Prazo relativo: até o fim do Nº mês do PDI. */
  prazoMes: number;
  entregaveis: EntregavelDoModelo[];
}

export interface CategoriaDoModelo {
  /** Chave da categoria padrão, ou `null` para categoria própria. */
  chave: string | null;
  nome: string;
  pontos: PontoDoModelo[];
}

export interface ConteudoDoModelo {
  nome: string;
  descricao: string | null;
  tituloSugerido: string | null;
  foco: FocoPdi | null;
  publico: string | null;
  duracaoMeses: number;
  cadencia: CadenciaPdi;
  categorias: CategoriaDoModelo[];
}

export interface ModeloDoSistema extends ConteudoDoModelo {
  id: string;
}

/** Ids fixos (formato UUID) para as rotas tratarem os dois tipos igual. */
export const ID_MODELO_INTEGRACAO = "5d1f0a10-7e2b-4c3a-9a10-000000000001";
export const ID_MODELO_LIDERANCA = "5d1f0a10-7e2b-4c3a-9a10-000000000002";

export const MODELOS_DO_SISTEMA: readonly ModeloDoSistema[] = [
  {
    id: ID_MODELO_INTEGRACAO,
    nome: "Primeiros 90 dias no cargo",
    descricao:
      "Plano para os três primeiros meses de quem chegou ao cargo: entender " +
      "as responsabilidades, conhecer as pessoas, aprender as ferramentas do " +
      "dia a dia e entregar os primeiros resultados com acompanhamento " +
      "próximo do gestor.",
    tituloSugerido: "Meus primeiros 90 dias no cargo",
    foco: "novo_no_cargo",
    publico: "Pessoas recém-promovidas, transferidas ou contratadas",
    duracaoMeses: 3,
    cadencia: "mensal",
    categorias: [
      {
        chave: "responsabilidades",
        nome: "Responsabilidades",
        pontos: [
          {
            titulo: "Conhecer as atribuições do cargo",
            descricao:
              "Repassar com o gestor o que se espera do cargo e combinar as " +
              "prioridades dos primeiros meses.",
            prazoMes: 1,
            entregaveis: [
              { titulo: "Conversa de alinhamento das atribuições", peso: 50 },
              { titulo: "Lista das prioridades combinadas", peso: 50 },
            ],
          },
          {
            titulo: "Dominar os processos da área",
            descricao: null,
            prazoMes: 2,
            entregaveis: [
              {
                titulo: "Acompanhar cada processo ao lado de um colega",
                peso: 34,
              },
              { titulo: "Executar os processos com revisão", peso: 33 },
              { titulo: "Registrar dúvidas e melhorias percebidas", peso: 33 },
            ],
          },
        ],
      },
      {
        chave: "habilidades_interpessoais",
        nome: "Habilidades interpessoais",
        pontos: [
          {
            titulo: "Construir a rede de relacionamento",
            descricao:
              "Conhecer as pessoas com quem o cargo mais se relaciona, dentro e " +
              "fora da área.",
            prazoMes: 1,
            entregaveis: [
              {
                titulo: "Conversas de apresentação com as áreas parceiras",
                peso: 50,
              },
              { titulo: "Mapa de contatos principais", peso: 50 },
            ],
          },
        ],
      },
      {
        chave: "resultados",
        nome: "Resultados",
        pontos: [
          {
            titulo: "Entregar o primeiro resultado do cargo",
            descricao: null,
            prazoMes: 3,
            entregaveis: [
              { titulo: "Meta inicial combinada com o gestor", peso: 30 },
              { titulo: "Entrega da meta inicial", peso: 70 },
            ],
          },
        ],
      },
      {
        chave: "habilidades_tecnicas",
        nome: "Habilidades técnicas",
        pontos: [
          {
            titulo: "Aprender as ferramentas do dia a dia",
            descricao:
              "Usar com autonomia os sistemas e as ferramentas que o cargo " +
              "pede.",
            prazoMes: 3,
            entregaveis: [
              { titulo: "Treinamento nas ferramentas principais", peso: 50 },
              { titulo: "Uso sem apoio por uma semana", peso: 50 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: ID_MODELO_LIDERANCA,
    nome: "Rumo à liderança",
    descricao:
      "Plano para quem está a caminho de liderar um time: desenvolver a " +
      "comunicação, a delegação e o acompanhamento de pessoas, com prática " +
      "real e conversas periódicas com o gestor.",
    tituloSugerido: "Rumo à liderança",
    foco: "preparar_outro_cargo",
    publico: "Pessoas indicadas para a primeira posição de liderança",
    duracaoMeses: 6,
    cadencia: "mensal",
    categorias: [
      {
        chave: "lideranca",
        nome: "Liderança",
        pontos: [
          {
            titulo: "Conduzir conversas individuais",
            descricao:
              "Praticar conversas de acompanhamento com pessoas do time, com " +
              "preparação e retorno do gestor.",
            prazoMes: 2,
            entregaveis: [
              { titulo: "Roteiro próprio de conversa individual", peso: 25 },
              {
                titulo: "Três conversas conduzidas com retorno do gestor",
                peso: 75,
              },
            ],
          },
          {
            titulo: "Delegar com clareza",
            descricao: null,
            prazoMes: 4,
            entregaveis: [
              { titulo: "Escolher uma atividade para delegar", peso: 20 },
              {
                titulo: "Combinar entregas, prazos e acompanhamento",
                peso: 40,
              },
              { titulo: "Balanço da delegação com o gestor", peso: 40 },
            ],
          },
        ],
      },
      {
        chave: "comportamentais",
        nome: "Competências comportamentais",
        pontos: [
          {
            titulo: "Dar e receber retorno",
            descricao: null,
            prazoMes: 3,
            entregaveis: [
              { titulo: "Estudo sobre retorno construtivo", peso: 50 },
              {
                titulo: "Pedir retorno a três colegas e registrar aprendizados",
                peso: 50,
              },
            ],
          },
        ],
      },
      {
        chave: "organizacionais",
        nome: "Competências organizacionais",
        pontos: [
          {
            titulo: "Planejar o trabalho de um time",
            descricao: null,
            prazoMes: 6,
            entregaveis: [
              { titulo: "Plano trimestral de um projeto do time", peso: 50 },
              { titulo: "Apresentação do plano ao gestor", peso: 50 },
            ],
          },
        ],
      },
    ],
  },
];

export function modeloDoSistema(id: string): ModeloDoSistema | null {
  return MODELOS_DO_SISTEMA.find((m) => m.id === id) ?? null;
}
