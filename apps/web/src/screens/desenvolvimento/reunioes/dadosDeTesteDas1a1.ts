/** T222 — dados sintéticos dos testes das Reuniões 1:1. */
import type {
  LinhaDe1a1,
  ListaDe1a1Api,
  Reuniao1a1,
} from "../../../api/reunioes1a1Client";

export const LINHA_EM_DIA: LinhaDe1a1 = {
  colaborador: { id: "p1", nome: "Ana Sintética" },
  cargo: { id: "c1", nome: "Analista" },
  departamento: { id: "d1", nome: "Operações" },
  gestor: { id: "g1", nome: "Gestora Exemplo" },
  ultima: "2026-11-25",
  diasDesde: 6,
  total: 3,
  primeira: "2026-06-01",
  entregaveisAbertos: 2,
  situacao: "em_dia",
  temPdi: true,
  meuTime: true,
};

export const LINHA_SEM: LinhaDe1a1 = {
  colaborador: { id: "p2", nome: "Bruno Fictício" },
  cargo: null,
  departamento: null,
  gestor: null,
  ultima: null,
  diasDesde: null,
  total: 0,
  primeira: null,
  entregaveisAbertos: 0,
  situacao: "sem",
  temPdi: false,
  meuTime: false,
};

export function listaDeTeste(
  extra: Partial<ListaDe1a1Api> = {},
): ListaDe1a1Api {
  return {
    itens: [LINHA_SEM, LINHA_EM_DIA],
    pagina: 1,
    tamanhoPagina: 20,
    total: 2,
    indicadores: {
      cobertura: 50,
      feitasNoMes: 1,
      semUm: 1,
      entregaveisAbertos: 2,
    },
    facetas: {
      situacao: { em_dia: 1, atencao: 0, sem: 1 },
      gestores: [
        { id: "g1", nome: "Gestora Exemplo", total: 1 },
        { id: "nenhum", nome: "", total: 1 },
      ],
      departamentos: [
        { id: "d1", nome: "Operações", total: 1 },
        { id: "nenhum", nome: "", total: 1 },
      ],
    },
    totais: { ativos: 2, gestoresComTime: 1, reunioes: 3 },
    podeRegistrar: true,
    podeLembrar: true,
    emailDisponivel: false,
    ...extra,
  };
}

export function reuniaoDeTeste(extra: Partial<Reuniao1a1> = {}): Reuniao1a1 {
  return {
    id: "r1",
    colaborador: { id: "p1", nome: "Ana Sintética", cargo: null },
    gestor: { id: "g1", nome: "Gestora Exemplo" },
    data: "2026-12-01",
    horario: "09:30",
    comentarios: "<p><strong>Metas</strong> do mês</p>",
    podeVerNota: false,
    registradaPor: { nome: "RH Exemplo" },
    registradaEm: "2026-12-01T12:00:00.000Z",
    anteriorId: null,
    proximaId: null,
    posicao: { numero: 1, total: 1 },
    entregaveis: [
      {
        id: "e1",
        titulo: "Revisar o relatório",
        responsavel: "colaborador",
        prazo: "2026-11-20",
        vencido: true,
        levarProxima: true,
        concluidoEm: null,
        concluidoPor: null,
        comentarios: [],
      },
    ],
    contagens: { entregaveis: 1, comentarios: 0, temNota: true },
    podeAlterar: true,
    emailDisponivel: false,
    ...extra,
  };
}
