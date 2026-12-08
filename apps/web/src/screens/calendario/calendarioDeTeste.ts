/**
 * T234 — dados sintéticos do Calendário, só para os testes (nomes e
 * departamentos inventados; nenhuma pessoa real).
 */
import { vi } from "vitest";
import type {
  AniversarioApi,
  ClienteDoCalendario,
  EventoDoCalendarioApi,
  ForaApi,
  PeriodoDoCalendarioApi,
  PessoaDoSeletorApi,
  PrazoApi,
} from "../../api/calendarioClient";

export function evento(
  p: Partial<EventoDoCalendarioApi> = {},
): EventoDoCalendarioApi {
  return {
    chave: p.id ?? "e1",
    id: "e1",
    origem: "evento",
    tipo: "reuniao",
    titulo: "Reunião de alinhamento",
    data: "2026-12-07",
    dataOcorrencia: null,
    dataSerie: p.data ?? "2026-12-07",
    inicio: "09:00",
    fim: "10:00",
    local: null,
    online: false,
    anotacao: null,
    visibilidade: "equipe",
    prioridade: null,
    concluida: false,
    recorrencia: {
      tipo: "nenhuma",
      intervalo: 1,
      dias: null,
      ate: null,
      vezes: null,
    },
    alteradaSoNesta: false,
    autor: { id: "u1", nome: "Pessoa Autora" },
    ehMeu: true,
    participantes: [],
    publicacaoId: null,
    presencas: null,
    ...p,
  };
}

export function fora(p: Partial<ForaApi> = {}): ForaApi {
  return {
    ausenciaId: `a-${p.colaboradorId ?? "c1"}`,
    colaboradorId: "c1",
    nome: "Ana Teste",
    cargo: "Analista",
    departamento: "Operações",
    tipo: "ferias",
    grupo: "ferias",
    inicio: "2026-12-01",
    fim: "2026-12-20",
    feriasColetivas: false,
    ...p,
  };
}

export function prazo(p: Partial<PrazoApi> = {}): PrazoApi {
  return {
    chave: "experiencia_45|c1|2026-12-07",
    tipo: "experiencia_45",
    colaboradorId: "c1",
    nome: "Ana Teste",
    cargo: "Analista",
    departamento: "Operações",
    data: "2026-12-07",
    titulo: "Fim da experiência (45 dias)",
    descricao: "Decidir se a experiência segue.",
    situacao: "aberta",
    adiadoPara: null,
    ...p,
  };
}

export function aniversario(p: Partial<AniversarioApi> = {}): AniversarioApi {
  return {
    data: "2026-12-07",
    colaboradorId: "c2",
    nome: "Bruno Exemplo",
    cargo: null,
    departamento: "Comercial",
    tipo: "aniversario",
    detalhe: "Completa 30 anos",
    ...p,
  };
}

export function periodo(
  p: Partial<PeriodoDoCalendarioApi> = {},
): PeriodoDoCalendarioApi {
  return {
    de: "2026-11-29",
    ate: "2027-01-02",
    hoje: "2026-12-07",
    podeEditar: true,
    temColaboradores: true,
    eventos: [],
    fora: [],
    prazos: [],
    aniversarios: [],
    feriados: [],
    dp: [],
    datas: [],
    campanhas: [],
    departamentos: [
      { nome: "Operações", ativos: 10 },
      { nome: "Comercial", ativos: 4 },
    ],
    limiteForaPct: 30,
    mural: { ligado: true, eventosFuturos: 0, proximos: [] },
    ...p,
  };
}

/** Pessoas do seletor (equipe e colaboradores), inventadas. */
export const PESSOAS: readonly PessoaDoSeletorApi[] = [
  { tipo: "usuario", id: "u2", nome: "Conta Ágata", detalhe: "RH" },
  { tipo: "colaborador", id: "c1", nome: "Ana Teste", detalhe: "Analista" },
  { tipo: "colaborador", id: "c9", nome: "Júlio Modelo", detalhe: "Operações" },
];

type C = ClienteDoCalendario;

/** O cliente do calendário com respostas sintéticas (todas espionadas). */
export function clienteFalso(
  dados: PeriodoDoCalendarioApi | (() => Promise<PeriodoDoCalendarioApi>),
) {
  return {
    periodo: vi.fn(
      typeof dados === "function" ? dados : () => Promise.resolve(dados),
    ),
    pessoas: vi.fn(() => Promise.resolve(PESSOAS)),
    criarEvento: vi.fn<C["criarEvento"]>(() => Promise.resolve({ id: "novo" })),
    editarEvento: vi.fn<C["editarEvento"]>((id) => Promise.resolve({ id })),
    excluirEvento: vi.fn<C["excluirEvento"]>((id) => Promise.resolve({ id })),
    salvarOcorrencia: vi.fn<C["salvarOcorrencia"]>((id, dataOcorrencia) =>
      Promise.resolve({ id, dataOcorrencia }),
    ),
    dividirSerie: vi.fn<C["dividirSerie"]>(() =>
      Promise.resolve({ id: "nova-serie" }),
    ),
    publicarNoMural: vi.fn<C["publicarNoMural"]>(() =>
      Promise.resolve({ publicacaoId: "p-novo" }),
    ),
    editarNoMural: vi.fn<C["editarNoMural"]>((publicacaoId) =>
      Promise.resolve({ publicacaoId }),
    ),
    excluirDoMural: vi.fn<C["excluirDoMural"]>((publicacaoId) =>
      Promise.resolve({ publicacaoId }),
    ),
    pendencias: vi.fn<C["pendencias"]>(() =>
      Promise.resolve({
        itens: [
          {
            ...prazo(),
            vencida: true,
            situacao: "vencida" as const,
            tarefa: null,
          },
          {
            ...prazo(),
            vencida: true,
            situacao: "adiada" as const,
            tarefa: null,
          },
          {
            ...prazo(),
            vencida: true,
            situacao: "resolvida" as const,
            tarefa: null,
          },
        ],
      }),
    ),
    marcarPendencias: vi.fn(() => Promise.resolve({ atualizados: 0 })),
    definirLimite: vi.fn((pct: number) => Promise.resolve({ pct })),
    preferencias: vi.fn(() => Promise.resolve(null)),
    salvarPreferencias: vi.fn(
      (p: Parameters<ClienteDoCalendario["salvarPreferencias"]>[0]) =>
        Promise.resolve(p),
    ),
  } satisfies Record<keyof ClienteDoCalendario, unknown>;
}
