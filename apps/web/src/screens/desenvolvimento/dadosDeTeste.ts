/**
 * T218 — dados sintéticos e o serviço falso do módulo Desenvolvimento (só
 * para testes).
 */
import { vi } from "vitest";
import type {
  ItemDaListaDePdis,
  ListaDePdisApi,
} from "../../api/listaDePdisClient";
import type {
  ModeloDePdiDetalhe,
  ModeloDePdiResumo,
} from "../../api/modelosDePdiClient";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";

export const ITEM_ATIVO: ItemDaListaDePdis = {
  id: "pdi-1",
  estado: "em_andamento",
  arquivado: false,
  arquivadoEm: null,
  titulo: "Crescer como analista",
  foco: "crescer_no_cargo",
  cargoAlvo: null,
  colaborador: { id: "pes-1", nome: "Ana Teste Lima" },
  gestorResponsavel: { id: "ges-1", nome: "Bruno Gestor Teste" },
  modeloOrigem: { id: "mod-1", nome: "Integração em novo cargo" },
  departamento: { id: "dep-1", nome: "Financeiro" },
  inicio: "2026-10-01",
  fim: "2027-03-31",
  duracaoMeses: 6,
  mesAtual: 2,
  cadencia: "mensal",
  progresso: 40,
  entregaveis: {
    total: 5,
    concluidos: 2,
    paraConferir: 0,
    pendentes: 3,
    naoEntregues: 0,
  },
  pontos: 3,
  categoriasComPontos: 2,
  conversas: { total: 6, realizadas: 1 },
  proximaConversa: null,
  alertas: {
    pontoVencido: true,
    pontosVencidos: 1,
    semAcompanhamento: false,
    prazoVencido: false,
    semPontos: false,
  },
  resultado: null,
  terminoEm: null,
  canceladoPorDesligamento: false,
  criadoEm: "2026-10-01T12:00:00.000Z",
  acoes: [
    "pausar",
    "concluir",
    "cancelar",
    "editar_dados",
    "editar_plano",
    "conduzir",
    "conversar",
    "comentar",
    "anexar",
  ],
};

export const ITEM_RASCUNHO: ItemDaListaDePdis = {
  ...ITEM_ATIVO,
  id: "pdi-2",
  estado: "rascunho",
  titulo: null,
  foco: null,
  modeloOrigem: null,
  colaborador: { id: "pes-2", nome: "Caio Teste Rocha" },
  gestorResponsavel: null,
  departamento: null,
  progresso: 0,
  mesAtual: null,
  alertas: {
    pontoVencido: false,
    pontosVencidos: 0,
    semAcompanhamento: false,
    prazoVencido: false,
    semPontos: true,
  },
  acoes: ["ativar", "excluir", "editar_dados", "editar_plano", "anexar"],
};

export const ITEM_CONCLUIDO: ItemDaListaDePdis = {
  ...ITEM_ATIVO,
  id: "pdi-3",
  estado: "concluido",
  titulo: "Preparar para liderar",
  colaborador: { id: "pes-3", nome: "Dora Teste Melo" },
  progresso: 100,
  mesAtual: null,
  alertas: {
    pontoVencido: false,
    pontosVencidos: 0,
    semAcompanhamento: true,
    prazoVencido: false,
    semPontos: false,
  },
  acoes: ["arquivar"],
};

export function lista(
  itens: ItemDaListaDePdis[] = [ITEM_ATIVO, ITEM_RASCUNHO, ITEM_CONCLUIDO],
  extra: Partial<ListaDePdisApi> = {},
): ListaDePdisApi {
  return {
    itens,
    pagina: 1,
    tamanhoPagina: 20,
    total: itens.length,
    contagens: {
      todos: 3,
      rascunho: 1,
      em_andamento: 1,
      pausado: 0,
      concluido: 1,
      cancelado: 0,
      arquivado: 2,
    },
    indicadores: {
      emAndamento: 1,
      ativos: 7,
      percentualDoTime: 14,
      progressoMedio: 40,
      pontosVencidos: 1,
      semAcompanhamento: 0,
    },
    podeCriar: true,
    ...extra,
  };
}

export const MODELO_SISTEMA: ModeloDePdiResumo = {
  id: "5d1f0a10-7e2b-4c3a-9a10-000000000001",
  origem: "sistema",
  nome: "Integração em novo cargo",
  descricao: "Para quem acabou de assumir o cargo.",
  foco: "novo_no_cargo",
  publico: "Qualquer cargo",
  duracaoMeses: 3,
  cadencia: "mensal",
  pontos: 4,
  entregaveis: 9,
  categorias: 3,
  usos: 1,
  editavel: false,
};

export const MODELO_EMPRESA: ModeloDePdiResumo = {
  id: "mod-emp-1",
  origem: "empresa",
  nome: "Analista: crescer no cargo",
  descricao: "Para analistas que querem crescer.",
  foco: "crescer_no_cargo",
  publico: "Analistas",
  duracaoMeses: 6,
  cadencia: "bimestral",
  pontos: 1,
  entregaveis: 2,
  categorias: 1,
  usos: 0,
  editavel: true,
};

export const DETALHE_EMPRESA: ModeloDePdiDetalhe = {
  ...MODELO_EMPRESA,
  tituloSugerido: "Crescer como analista",
  plano: [
    {
      chave: "resultados",
      nome: "Resultados",
      pontos: [
        {
          titulo: "Metas do trimestre",
          descricao: "Alinhar as metas com o gestor.",
          prazoMes: 3,
          entregaveis: [
            { titulo: "Bater a meta", peso: 50 },
            { titulo: "Apresentar o resultado", peso: 50 },
          ],
        },
      ],
    },
  ],
  usadoEm: [],
};

export const DETALHE_SISTEMA: ModeloDePdiDetalhe = {
  ...MODELO_SISTEMA,
  tituloSugerido: "Integração no cargo",
  plano: [
    {
      chave: "responsabilidades",
      nome: "Responsabilidades",
      pontos: [
        {
          titulo: "Dominar a rotina",
          descricao: null,
          prazoMes: 1,
          entregaveis: [
            { titulo: "Acompanhar a rotina", peso: 34 },
            { titulo: "Fazer com revisão", peso: 33 },
            { titulo: "Fazer sem ajuda", peso: 33 },
          ],
        },
      ],
    },
  ],
  usadoEm: [
    {
      pdiId: "pdi-1",
      titulo: "Crescer como analista",
      colaborador: "Ana Teste Lima",
      estado: "em_andamento",
    },
  ],
};

export function servicoFalso(
  sobre: Partial<ServicoDeDesenvolvimento> = {},
): ServicoDeDesenvolvimento {
  return {
    listarPdis: vi.fn(async () => lista()),
    duplicarPdi: vi.fn(async () => ({ id: "pdi-novo" })),
    arquivarPdi: vi.fn(async () => ({})),
    excluirPdi: vi.fn(async () => undefined),
    listarModelos: vi.fn(async () => [MODELO_SISTEMA, MODELO_EMPRESA]),
    obterModelo: vi.fn(async (id: string) =>
      id === MODELO_SISTEMA.id ? DETALHE_SISTEMA : DETALHE_EMPRESA,
    ),
    criarModelo: vi.fn(async () => ({ ...DETALHE_EMPRESA, id: "mod-novo" })),
    alterarModelo: vi.fn(async () => DETALHE_EMPRESA),
    arquivarModelo: vi.fn(async () => undefined),
    duplicarModelo: vi.fn(async () => ({
      ...DETALHE_EMPRESA,
      id: "mod-copia",
    })),
    listarDepartamentos: vi.fn(async () => [
      { id: "dep-1", nome: "Financeiro" },
      { id: "dep-2", nome: "Pessoas" },
    ]),
    buscarAtivos: vi.fn(async () => [
      { id: "pes-1", nome: "Ana Teste Lima" },
      { id: "pes-9", nome: "Eva Teste Prado" },
    ]),
    ...sobre,
  };
}
