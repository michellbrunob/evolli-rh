/**
 * T218 — dados sintéticos para os testes da tela do PDI (nenhum dado real).
 */
import type {
  CategoriaDoPdi,
  ConversaDoPdi,
  EntregavelDoPdi,
  PdiDetalhe,
  PdisDoColaborador,
  PontoDoPdi,
  ResumoDoPdi,
} from "../../../api/pdiClient";

export const COLABORADOR_ID = "aaaaaaaa-0000-4000-8000-000000000001";
export const PDI_ID = "bbbbbbbb-0000-4000-8000-000000000001";
export const HOJE = "2026-11-29";

export function resumo(extra: Partial<ResumoDoPdi> = {}): ResumoDoPdi {
  return {
    id: PDI_ID,
    estado: "em_andamento",
    arquivado: false,
    arquivadoEm: null,
    titulo: "Integração na função",
    foco: "novo_no_cargo",
    cargoAlvo: { id: "cargo-1", nome: "Analista fictício" },
    colaborador: { id: COLABORADOR_ID, nome: "Pessoa Exemplo Silva" },
    gestorResponsavel: { id: "g-1", nome: "Gestora Exemplo" },
    modeloOrigem: { id: "m-1", nome: "Integração em novo cargo" },
    inicio: "2026-11-10",
    fim: "2027-02-09",
    duracaoMeses: 3,
    mesAtual: 1,
    cadencia: "mensal",
    progresso: 25,
    entregaveis: {
      total: 4,
      concluidos: 1,
      paraConferir: 0,
      pendentes: 3,
      naoEntregues: 0,
    },
    pontos: 2,
    categoriasComPontos: 2,
    conversas: { total: 3, realizadas: 0 },
    proximaConversa: {
      id: "conv-1",
      data: "2026-12-10",
      numero: 1,
      total: 3,
      atrasada: false,
      diasDeAtraso: 0,
    },
    alertas: {
      pontoVencido: false,
      pontosVencidos: 0,
      semAcompanhamento: false,
      prazoVencido: false,
      semPontos: false,
    },
    resultado: null,
    terminoEm: null,
    canceladoPorDesligamento: false,
    criadoEm: "2026-11-10T12:00:00.000Z",
    ...extra,
  };
}

export function entregavel(
  extra: Partial<EntregavelDoPdi> = {},
): EntregavelDoPdi {
  return {
    id: "ent-1",
    titulo: "Concluir o treinamento",
    peso: 50,
    pesoManual: false,
    estado: "pendente",
    entregueEm: null,
    concluidoEm: null,
    concluidoPor: null,
    comentarios: 0,
    ...extra,
  };
}

export function ponto(extra: Partial<PontoDoPdi> = {}): PontoDoPdi {
  return {
    id: "ponto-1",
    numero: 1,
    titulo: "Ferramentas do dia a dia",
    descricao: "Usar as ferramentas **sem ajuda**.",
    prazo: "2026-12-20",
    prazoRelativoMes: null,
    situacaoPrazo: { estado: "no_prazo", dias: 21 },
    progresso: 50,
    resultado: null,
    resultadoSugerido: "parcial",
    entregaveisConcluidos: 1,
    entregaveisTotal: 2,
    entregaveis: [
      entregavel({
        id: "ent-1",
        estado: "concluido",
        concluidoEm: "2026-11-20T15:00:00.000Z",
        concluidoPor: "RH Exemplo",
        comentarios: 1,
      }),
      entregavel({ id: "ent-2", titulo: "Usar sem ajuda" }),
    ],
    anexos: [],
    ...extra,
  };
}

export function categoria(extra: Partial<CategoriaDoPdi> = {}): CategoriaDoPdi {
  return {
    id: "cat-1",
    chave: "habilidades_tecnicas",
    nome: "Habilidades técnicas",
    ordem: 0,
    progresso: 50,
    pontos: [ponto()],
    ...extra,
  };
}

export function conversa(extra: Partial<ConversaDoPdi> = {}): ConversaDoPdi {
  return {
    id: "conv-1",
    numero: 1,
    situacao: "prevista",
    origem: "cadencia",
    data: "2026-12-10",
    dataPrevista: "2026-12-10",
    realizadaEm: null,
    andamento: null,
    modo: null,
    texto: null,
    itens: null,
    registradaPor: null,
    registradaEm: null,
    ...extra,
  };
}

export function detalhe(extra: Partial<PdiDetalhe> = {}): PdiDetalhe {
  return {
    ...resumo(),
    descricao: "Contexto do plano com **combinados**.",
    cargoAtual: { id: "car-1", nome: "Analista de Exemplo" },
    primeiraConversa: "2026-12-10",
    lembretes: {
      gestor: true,
      colaborador: true,
      rh: false,
      ativo: false,
      envioDisponivel: false,
    },
    pdiAnteriorId: null,
    proximoPdiId: null,
    criadoPor: "RH Exemplo",
    ativadoEm: "2026-11-10T12:00:00.000Z",
    pausa: null,
    conclusao: null,
    cancelamento: null,
    arquivadoPor: null,
    proximaEntrega: {
      pontoId: "ponto-1",
      numero: 1,
      titulo: "Ferramentas do dia a dia",
      prazo: "2026-12-20",
    },
    categorias: [
      categoria(),
      categoria({
        id: "cat-2",
        chave: "responsabilidades",
        nome: "Responsabilidades",
        ordem: 2,
        progresso: 0,
        pontos: [
          ponto({
            id: "ponto-2",
            numero: 2,
            titulo: "Rotina da área",
            descricao: null,
            prazo: "2026-11-20",
            situacaoPrazo: { estado: "vencido", dias: 9 },
            progresso: 0,
            resultadoSugerido: "nao_atingido",
            entregaveisConcluidos: 0,
            entregaveis: [
              entregavel({ id: "ent-3", titulo: "Acompanhar a rotina" }),
              entregavel({
                id: "ent-4",
                titulo: "Assumir a rotina",
                estado: "para_conferir",
              }),
            ],
          }),
        ],
      }),
    ],
    resumoPorCategoria: [
      {
        id: "cat-1",
        chave: "habilidades_tecnicas",
        nome: "Habilidades técnicas",
        pontos: 1,
        entregaveisConcluidos: 1,
        entregaveisTotal: 2,
        progresso: 50,
        prazo: { data: "2026-12-20", vencido: false },
      },
      {
        id: "cat-2",
        chave: "responsabilidades",
        nome: "Responsabilidades",
        pontos: 1,
        entregaveisConcluidos: 0,
        entregaveisTotal: 2,
        progresso: 0,
        prazo: { data: "2026-11-20", vencido: true },
      },
    ],
    conversas: [
      conversa(),
      conversa({
        id: "conv-2",
        numero: 2,
        data: "2027-01-11",
        dataPrevista: "2027-01-11",
      }),
      conversa({
        id: "conv-3",
        numero: 3,
        data: "2027-02-08",
        dataPrevista: "2027-02-08",
      }),
    ],
    anexos: [],
    somenteLeitura: false,
    permissoes: {
      editar: true,
      conduzir: true,
      verNotaPrivada: true,
      baixarAnexos: true,
    },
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
    ...extra,
  };
}

export function pdisDaFicha(
  extra: Partial<PdisDoColaborador> = {},
): PdisDoColaborador {
  return {
    colaborador: {
      id: COLABORADOR_ID,
      nome: "Pessoa Exemplo Silva",
      primeiroNome: "Pessoa",
      ativo: true,
    },
    atual: null,
    ultimoTerminoEm: null,
    historico: [],
    podeCriar: true,
    ...extra,
  };
}
