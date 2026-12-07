/**
 * T234 — dados sintéticos do Calendário, só para os testes (nomes e
 * departamentos inventados; nenhuma pessoa real).
 */
import type {
  AniversarioApi,
  EventoDoCalendarioApi,
  ForaApi,
  PeriodoDoCalendarioApi,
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
