import {
  diaDe,
  somarDias,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import {
  DIAS_SEM_ACOMPANHAMENTO,
  type AndamentoConversa,
  type CadenciaPdi,
  type EstadoEntregavel,
  type EstadoPdi,
  type FocoPdi,
  type ModoConversa,
  type ResultadoPonto,
} from "./pdi.tipos";
import {
  acoesPermitidas,
  diasEntre,
  duracaoEmMeses,
  mediaSimples,
  mesDoPdi,
  progressoDoPonto,
  situacaoDoPrazo,
  sugerirResultado,
  type AcaoPdi,
  type EstadoDoPrazo,
} from "./regras-pdi";

/**
 * T218 — projeção pura do PDI para a API: progresso (D10), vencidos,
 * próxima entrega e conversa, alertas, resumo por categoria, a numeração
 * dos pontos e das conversas e as ações permitidas. Sem banco: recebe as
 * linhas já carregadas e o "hoje" (dia civil de São Paulo).
 */

// ---------------------------------------------------------------------------
// Entradas (o formato das linhas carregadas)

export interface CategoriaCarregada {
  id: string;
  chave: string | null;
  nome: string;
  ordem: number;
}

export interface PontoCarregado {
  id: string;
  categoriaId: string;
  titulo: string;
  descricao: string | null;
  prazo: Date | null;
  prazoRelativoMes: number | null;
  ordem: number;
  resultado: ResultadoPonto | null;
}

export interface EntregavelCarregado {
  id: string;
  pontoId: string;
  titulo: string;
  peso: number;
  pesoManual: boolean;
  estado: EstadoEntregavel;
  ordem: number;
  entregueEm: Date | null;
  concluidoEm: Date | null;
  concluidoPorId: string | null;
  _count?: { comentarios: number };
  /** O último pedido de ajuste (só o instante). */
  comentarios?: { criadoEm: Date }[];
}

export interface AnexoCarregado {
  id: string;
  pontoId: string;
  tipo: "arquivo" | "link";
  nome: string;
  url: string | null;
  formato: string | null;
  tamanhoBytes: number | null;
  criadoEm: Date;
  enviadoPorId: string;
}

export interface ConversaCarregada {
  id: string;
  origem: string;
  dataPrevista: Date | null;
  realizadaEm: Date | null;
  andamento: AndamentoConversa | null;
  modo: ModoConversa | null;
  texto: string | null;
  itens: unknown;
  notaPrivada: string | null;
  registradaPorId: string | null;
  registradaEm: Date | null;
  criadoEm: Date;
}

export interface PdiParaResumo {
  id: string;
  estado: EstadoPdi;
  arquivadoEm: Date | null;
  titulo: string | null;
  foco: FocoPdi | null;
  inicio: Date | null;
  fim: Date | null;
  cadencia: CadenciaPdi | null;
  modeloOrigemId: string | null;
  modeloOrigemNome: string | null;
  concluidoEm: Date | null;
  canceladoEm: Date | null;
  canceladoPorDesligamento: boolean;
  pausaMotivo: string | null;
  criadoEm: Date;
  colaborador: { id: string; nome: string };
  gestorResponsavel: { id: string; nome: string } | null;
  cargoAlvo: { id: string; nome: string } | null;
  /** P3-11: o evento de cópia, quando o PDI nasceu de "Duplicar". */
  eventos?: readonly { alvoId: string | null; alvoTitulo: string | null }[];
  categorias: readonly CategoriaCarregada[];
  pontos: readonly Omit<PontoCarregado, "descricao" | "prazoRelativoMes">[];
  entregaveis: readonly Pick<
    EntregavelCarregado,
    "id" | "pontoId" | "peso" | "estado"
  >[];
  conversas: readonly Pick<
    ConversaCarregada,
    "id" | "dataPrevista" | "realizadaEm" | "criadoEm"
  >[];
}

export interface PdiCarregado extends PdiParaResumo {
  descricao: string | null;
  primeiraConversa: Date | null;
  lembreteGestor: boolean;
  lembreteColaborador: boolean;
  lembreteRh: boolean;
  ativadoEm: Date | null;
  pausadoEm: Date | null;
  pausaRetomadaPrevista: Date | null;
  concluidoPorId: string | null;
  aprendizados: string | null;
  canceladoPorId: string | null;
  cancelamentoMotivo: string | null;
  arquivadoPorId: string | null;
  pdiAnteriorId: string | null;
  criadoPorId: string;
  pontos: readonly PontoCarregado[];
  entregaveis: readonly EntregavelCarregado[];
  anexos: readonly AnexoCarregado[];
  conversas: readonly ConversaCarregada[];
  proximos: readonly { id: string }[];
}

// ---------------------------------------------------------------------------
// Saídas

export interface SituacaoDoPrazo {
  estado: EstadoDoPrazo;
  dias: number | null;
}

export interface ConversaNaAgenda {
  id: string;
  numero: number;
  data: Dia;
  situacao: "realizada" | "sem_registro" | "prevista";
}

export interface ProximaConversa {
  id: string;
  data: Dia;
  numero: number;
  total: number;
  atrasada: boolean;
  diasDeAtraso: number;
}

export interface AlertasDoPdi {
  pontoVencido: boolean;
  pontosVencidos: number;
  semAcompanhamento: boolean;
  prazoVencido: boolean;
  semPontos: boolean;
}

export interface ResumoDaCategoria {
  id: string;
  chave: string | null;
  nome: string;
  pontos: number;
  entregaveisConcluidos: number;
  entregaveisTotal: number;
  progresso: number;
  /** Prazo mais antigo vencido e não concluído; senão o próximo prazo. */
  prazo: { data: Dia; vencido: boolean } | null;
}

export interface ContagemDeEntregaveis {
  total: number;
  concluidos: number;
  paraConferir: number;
  pendentes: number;
  naoEntregues: number;
}

export interface ResultadoFinal {
  atingidos: number;
  parciais: number;
  naoAtingidos: number;
  totalPontos: number;
  naoEntregues: number;
}

export interface ResumoDoPdi {
  id: string;
  estado: EstadoPdi;
  arquivado: boolean;
  arquivadoEm: string | null;
  titulo: string | null;
  foco: FocoPdi | null;
  cargoAlvo: { id: string; nome: string } | null;
  colaborador: { id: string; nome: string };
  gestorResponsavel: { id: string; nome: string } | null;
  modeloOrigem: { id: string | null; nome: string } | null;
  /** P3-11: o PDI de onde a cópia saiu ("Duplicar para outra pessoa"). */
  copiaDe: { id: string | null; titulo: string | null } | null;
  inicio: Dia | null;
  fim: Dia | null;
  duracaoMeses: number | null;
  mesAtual: number | null;
  cadencia: CadenciaPdi | null;
  progresso: number;
  entregaveis: ContagemDeEntregaveis;
  pontos: number;
  categoriasComPontos: number;
  conversas: { total: number; realizadas: number };
  proximaConversa: ProximaConversa | null;
  alertas: AlertasDoPdi;
  resultado: ResultadoFinal | null;
  /** Quando terminou (concluído ou cancelado), ou `null`. */
  terminoEm: string | null;
  canceladoPorDesligamento: boolean;
  criadoEm: string;
}

const ISO = (d: Date | null): string | null => (d ? d.toISOString() : null);
const DIA = (d: Date | null): Dia | null => (d ? diaDe(d) : null);

// ---------------------------------------------------------------------------
// Peças

/** Pontos na ordem do plano (categoria, depois ponto), numerados de 1. */
export function pontosNaOrdem<
  P extends { id: string; categoriaId: string; ordem: number },
>(
  categorias: readonly CategoriaCarregada[],
  pontos: readonly P[],
): (P & { numero: number })[] {
  const ordemDaCategoria = new Map(categorias.map((c) => [c.id, c.ordem]));
  return [...pontos]
    .sort(
      (a, b) =>
        (ordemDaCategoria.get(a.categoriaId) ?? 0) -
          (ordemDaCategoria.get(b.categoriaId) ?? 0) ||
        a.ordem - b.ordem ||
        a.id.localeCompare(b.id),
    )
    .map((p, i) => ({ ...p, numero: i + 1 }));
}

function progressoPorPonto(
  pontos: readonly { id: string }[],
  entregaveis: readonly Pick<
    EntregavelCarregado,
    "pontoId" | "peso" | "estado"
  >[],
): Map<string, number> {
  const porPonto = new Map<
    string,
    Pick<EntregavelCarregado, "peso" | "estado">[]
  >();
  for (const e of entregaveis) {
    const lista = porPonto.get(e.pontoId) ?? [];
    lista.push(e);
    porPonto.set(e.pontoId, lista);
  }
  return new Map(
    pontos.map((p) => [p.id, progressoDoPonto(porPonto.get(p.id) ?? [])]),
  );
}

export function contarEntregaveis(
  entregaveis: readonly Pick<EntregavelCarregado, "estado">[],
): ContagemDeEntregaveis {
  const c = (estado: EstadoEntregavel) =>
    entregaveis.filter((e) => e.estado === estado).length;
  return {
    total: entregaveis.length,
    concluidos: c("concluido"),
    paraConferir: c("para_conferir"),
    pendentes: c("pendente"),
    naoEntregues: c("nao_entregue"),
  };
}

/** A agenda: conversas pela data (realizada ou prevista), numeradas. */
export function agendaDasConversas(
  conversas: readonly Pick<
    ConversaCarregada,
    "id" | "dataPrevista" | "realizadaEm" | "criadoEm"
  >[],
  hoje: Dia,
): ConversaNaAgenda[] {
  return conversas
    .map((c) => ({ c, data: DIA(c.realizadaEm ?? c.dataPrevista)! }))
    .sort(
      (a, b) =>
        a.data.localeCompare(b.data) ||
        a.c.criadoEm.getTime() - b.c.criadoEm.getTime() ||
        a.c.id.localeCompare(b.c.id),
    )
    .map(({ c, data }, i) => ({
      id: c.id,
      numero: i + 1,
      data,
      situacao: c.realizadaEm
        ? "realizada"
        : data < hoje
          ? "sem_registro"
          : "prevista",
    }));
}

function proximaConversaDa(
  agenda: readonly ConversaNaAgenda[],
  hoje: Dia,
): ProximaConversa | null {
  const proxima = agenda.find((c) => c.situacao !== "realizada");
  if (!proxima) return null;
  const atraso = proxima.data < hoje ? diasEntre(proxima.data, hoje) : 0;
  return {
    id: proxima.id,
    data: proxima.data,
    numero: proxima.numero,
    total: agenda.length,
    atrasada: atraso > 0,
    diasDeAtraso: atraso,
  };
}

function resultadoFinal(
  pdi: Pick<PdiParaResumo, "estado" | "pontos" | "entregaveis">,
): ResultadoFinal | null {
  if (pdi.estado !== "concluido") return null;
  const c = (r: ResultadoPonto) =>
    pdi.pontos.filter((p) => p.resultado === r).length;
  return {
    atingidos: c("atingido"),
    parciais: c("parcial"),
    naoAtingidos: c("nao_atingido"),
    totalPontos: pdi.pontos.length,
    naoEntregues: pdi.entregaveis.filter((e) => e.estado === "nao_entregue")
      .length,
  };
}

/** Resumo por categoria (só as que têm pontos), na ordem do plano. */
export function resumoPorCategoria(
  pdi: PdiParaResumo,
  hoje: Dia,
): ResumoDaCategoria[] {
  const progresso = progressoPorPonto(pdi.pontos, pdi.entregaveis);
  return [...pdi.categorias]
    .sort((a, b) => a.ordem - b.ordem)
    .map((cat) => {
      const pontos = pdi.pontos.filter((p) => p.categoriaId === cat.id);
      const ids = new Set(pontos.map((p) => p.id));
      const entregaveis = pdi.entregaveis.filter((e) => ids.has(e.pontoId));
      const abertos = pontos
        .filter((p) => p.prazo && (progresso.get(p.id) ?? 0) < 100)
        .map((p) => diaDe(p.prazo!))
        .sort();
      const vencido = abertos.find((d) => d < hoje);
      const proximo = abertos.find((d) => d >= hoje);
      return {
        id: cat.id,
        chave: cat.chave,
        nome: cat.nome,
        pontos: pontos.length,
        entregaveisConcluidos: entregaveis.filter(
          (e) => e.estado === "concluido",
        ).length,
        entregaveisTotal: entregaveis.length,
        progresso: mediaSimples(pontos.map((p) => progresso.get(p.id) ?? 0)),
        prazo: vencido
          ? { data: vencido, vencido: true }
          : proximo
            ? { data: proximo, vencido: false }
            : null,
      };
    })
    .filter((c) => c.pontos > 0);
}

// ---------------------------------------------------------------------------
// Resumo (aba da ficha, histórico e lista do módulo)

export function resumirPdi(pdi: PdiParaResumo, hoje: Dia): ResumoDoPdi {
  const progresso = progressoPorPonto(pdi.pontos, pdi.entregaveis);
  const ativo = pdi.estado === "em_andamento";
  const vencidos = pdi.pontos.filter(
    (p) =>
      situacaoDoPrazo(DIA(p.prazo), progresso.get(p.id) ?? 0, hoje).estado ===
      "vencido",
  ).length;
  const agenda = agendaDasConversas(pdi.conversas, hoje);
  const limiteSemRegistro = somarDias(hoje, -DIAS_SEM_ACOMPANHAMENTO);
  const inicio = DIA(pdi.inicio);
  const fim = DIA(pdi.fim);
  const vigente = pdi.estado === "em_andamento" || pdi.estado === "pausado";
  return {
    id: pdi.id,
    estado: pdi.estado,
    arquivado: pdi.arquivadoEm !== null,
    arquivadoEm: ISO(pdi.arquivadoEm),
    titulo: pdi.titulo,
    foco: pdi.foco,
    cargoAlvo: pdi.cargoAlvo,
    colaborador: pdi.colaborador,
    gestorResponsavel: pdi.gestorResponsavel,
    modeloOrigem: pdi.modeloOrigemNome
      ? { id: pdi.modeloOrigemId, nome: pdi.modeloOrigemNome }
      : null,
    copiaDe: pdi.eventos?.[0]
      ? { id: pdi.eventos[0].alvoId, titulo: pdi.eventos[0].alvoTitulo }
      : null,
    inicio,
    fim,
    duracaoMeses:
      inicio && fim && fim > inicio ? duracaoEmMeses(inicio, fim) : null,
    mesAtual:
      inicio && fim && fim > inicio && vigente
        ? mesDoPdi(inicio, fim, hoje).mesAtual
        : null,
    cadencia: pdi.cadencia,
    progresso: mediaSimples(pdi.pontos.map((p) => progresso.get(p.id) ?? 0)),
    entregaveis: contarEntregaveis(pdi.entregaveis),
    pontos: pdi.pontos.length,
    categoriasComPontos: new Set(pdi.pontos.map((p) => p.categoriaId)).size,
    conversas: {
      total: agenda.length,
      realizadas: agenda.filter((c) => c.situacao === "realizada").length,
    },
    proximaConversa: vigente ? proximaConversaDa(agenda, hoje) : null,
    alertas: {
      pontoVencido: ativo && vencidos > 0,
      pontosVencidos: ativo ? vencidos : 0,
      semAcompanhamento:
        ativo &&
        agenda.some(
          (c) => c.situacao === "sem_registro" && c.data < limiteSemRegistro,
        ),
      prazoVencido: ativo && fim !== null && fim < hoje,
      // Revisão T222 (item 3): "sem pontos" é alerta só do PDI em andamento
      // (o rascunho ainda está sendo montado).
      semPontos: ativo && pdi.pontos.length === 0,
    },
    resultado: resultadoFinal(pdi),
    terminoEm: ISO(pdi.concluidoEm ?? pdi.canceladoEm),
    canceladoPorDesligamento: pdi.canceladoPorDesligamento,
    criadoEm: pdi.criadoEm.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Detalhe (página do PDI)

export interface PermissoesNoPdi {
  /** Editar dados e plano, transições (RH e DP). */
  editar: boolean;
  /** Entregáveis, comentários, conversas e anexos (RH, DP e gestor). */
  conduzir: boolean;
  verNotaPrivada: boolean;
  baixarAnexos: boolean;
}

export interface OpcoesDoDetalhe {
  hoje: Dia;
  permissoes: PermissoesNoPdi;
  /** A pessoa foi desligada: o PDI é só leitura (D4). */
  somenteLeitura: boolean;
  /** Nome de exibição das contas (autor, quem concluiu...). */
  nomes: ReadonlyMap<string, string | null>;
  /** P2-12: o cargo atual da pessoa (lotação vigente), para o cabeçalho. */
  cargoAtual?: { id: string; nome: string } | null;
}

const ACOES_DE_EDICAO: readonly AcaoPdi[] = [
  "ativar",
  "pausar",
  "retomar",
  "concluir",
  "cancelar",
  "arquivar",
  "desarquivar",
  "excluir",
  "editar_dados",
  "editar_plano",
];
const ACOES_DE_CONDUCAO: readonly AcaoPdi[] = [
  "conduzir",
  "conversar",
  "comentar",
  "anexar",
];

/** Ações que o ator pode fazer agora: estado ∩ permissão ∩ só leitura. */
export function acoesDoAtor(
  estado: EstadoPdi,
  arquivado: boolean,
  permissoes: PermissoesNoPdi,
  somenteLeitura: boolean,
): AcaoPdi[] {
  return acoesPermitidas(estado, arquivado).filter((a) => {
    if (
      somenteLeitura &&
      a !== "arquivar" &&
      a !== "desarquivar" &&
      a !== "excluir"
    )
      return false;
    if (ACOES_DE_EDICAO.includes(a)) return permissoes.editar;
    if (ACOES_DE_CONDUCAO.includes(a)) return permissoes.conduzir;
    return false;
  });
}

export function detalharPdi(pdi: PdiCarregado, o: OpcoesDoDetalhe) {
  const { hoje } = o;
  const resumo = resumirPdi(pdi, hoje);
  const nome = (id: string | null) => (id ? (o.nomes.get(id) ?? null) : null);
  const progresso = progressoPorPonto(pdi.pontos, pdi.entregaveis);
  const ativo = pdi.estado === "em_andamento";
  const pontos = pontosNaOrdem(pdi.categorias, pdi.pontos);
  const agenda = agendaDasConversas(pdi.conversas, hoje);
  const porId = new Map(agenda.map((c) => [c.id, c]));

  const pontoDto = (p: PontoCarregado & { numero: number }) => {
    const prog = progresso.get(p.id) ?? 0;
    const entregaveis = pdi.entregaveis
      .filter((e) => e.pontoId === p.id)
      .sort((a, b) => a.ordem - b.ordem);
    const situacao = situacaoDoPrazo(DIA(p.prazo), prog, hoje);
    return {
      id: p.id,
      numero: p.numero,
      titulo: p.titulo,
      descricao: p.descricao,
      prazo: DIA(p.prazo),
      prazoRelativoMes: p.prazoRelativoMes,
      situacaoPrazo: situacao,
      progresso: prog,
      resultado: p.resultado,
      resultadoSugerido: sugerirResultado(prog),
      entregaveisConcluidos: entregaveis.filter((e) => e.estado === "concluido")
        .length,
      entregaveisTotal: entregaveis.length,
      entregaveis: entregaveis.map((e) => ({
        id: e.id,
        titulo: e.titulo,
        peso: e.peso,
        pesoManual: e.pesoManual,
        estado: e.estado,
        entregueEm: ISO(e.entregueEm),
        concluidoEm: ISO(e.concluidoEm),
        concluidoPor: nome(e.concluidoPorId),
        comentarios: e._count?.comentarios ?? 0,
        // P1-14: "Ajuste pedido em dd/mm" enquanto o entregável espera.
        ajustePedidoEm:
          e.estado === "pendente"
            ? ISO(e.comentarios?.[0]?.criadoEm ?? null)
            : null,
      })),
      anexos: pdi.anexos
        .filter((a) => a.pontoId === p.id)
        .map((a) => anexoDto(a, nome)),
    };
  };

  const proximaEntrega = (() => {
    if (!ativo && pdi.estado !== "pausado") return null;
    const abertos = pontos
      .filter((p) => p.prazo && (progresso.get(p.id) ?? 0) < 100)
      .sort(
        (a, b) =>
          a.prazo!.getTime() - b.prazo!.getTime() || a.numero - b.numero,
      );
    const p = abertos[0];
    return p
      ? {
          pontoId: p.id,
          numero: p.numero,
          titulo: p.titulo,
          prazo: diaDe(p.prazo!),
        }
      : null;
  })();

  const pausa =
    pdi.estado === "pausado"
      ? {
          motivo: pdi.pausaMotivo,
          retomadaPrevista: DIA(pdi.pausaRetomadaPrevista),
          pausadoEm: ISO(pdi.pausadoEm),
        }
      : null;

  return {
    ...resumo,
    descricao: pdi.descricao,
    primeiraConversa: DIA(pdi.primeiraConversa),
    lembretes: {
      gestor: pdi.lembreteGestor,
      colaborador: pdi.lembreteColaborador,
      rh: pdi.lembreteRh,
      /** D9: o interruptor fica desligado até a etapa do e-mail. */
      ativo: false,
      envioDisponivel: false,
    },
    pdiAnteriorId: pdi.pdiAnteriorId,
    proximoPdiId: pdi.proximos[0]?.id ?? null,
    criadoPor: nome(pdi.criadoPorId),
    ativadoEm: ISO(pdi.ativadoEm),
    pausa,
    conclusao:
      pdi.estado === "concluido"
        ? {
            concluidoEm: ISO(pdi.concluidoEm),
            concluidoPor: nome(pdi.concluidoPorId),
            aprendizados: pdi.aprendizados,
          }
        : null,
    cancelamento:
      pdi.estado === "cancelado"
        ? {
            canceladoEm: ISO(pdi.canceladoEm),
            canceladoPor: nome(pdi.canceladoPorId),
            motivo: pdi.cancelamentoMotivo,
            porDesligamento: pdi.canceladoPorDesligamento,
          }
        : null,
    arquivadoPor: nome(pdi.arquivadoPorId),
    proximaEntrega,
    categorias: [...pdi.categorias]
      .sort((a, b) => a.ordem - b.ordem)
      .map((c) => {
        const daCategoria = pontos.filter((p) => p.categoriaId === c.id);
        return {
          id: c.id,
          chave: c.chave,
          nome: c.nome,
          ordem: c.ordem,
          progresso: mediaSimples(
            daCategoria.map((p) => progresso.get(p.id) ?? 0),
          ),
          pontos: daCategoria.map(pontoDto),
        };
      }),
    resumoPorCategoria: resumoPorCategoria(pdi, hoje),
    conversas: [...pdi.conversas]
      .map((c) => {
        const naAgenda = porId.get(c.id)!;
        return {
          id: c.id,
          numero: naAgenda.numero,
          situacao: naAgenda.situacao,
          origem: c.origem,
          data: naAgenda.data,
          dataPrevista: DIA(c.dataPrevista),
          realizadaEm: DIA(c.realizadaEm),
          andamento: c.andamento,
          modo: c.modo,
          texto: c.texto,
          itens: c.itens ?? null,
          ...(o.permissoes.verNotaPrivada
            ? { notaPrivada: c.notaPrivada }
            : {}),
          registradaPor: nome(c.registradaPorId),
          registradaEm: ISO(c.registradaEm),
        };
      })
      .sort((a, b) => a.numero - b.numero),
    anexos: pdi.anexos.map((a) => anexoDto(a, nome)),
    cargoAtual: o.cargoAtual ?? null,
    somenteLeitura: o.somenteLeitura,
    permissoes: o.permissoes,
    acoes: acoesDoAtor(
      pdi.estado,
      pdi.arquivadoEm !== null,
      o.permissoes,
      o.somenteLeitura,
    ),
  };
}

function anexoDto(
  a: AnexoCarregado,
  nome: (id: string | null) => string | null,
) {
  return {
    id: a.id,
    pontoId: a.pontoId,
    tipo: a.tipo,
    nome: a.nome,
    url: a.tipo === "link" ? a.url : null,
    formato: a.formato,
    tamanhoBytes: a.tamanhoBytes,
    criadoEm: a.criadoEm.toISOString(),
    enviadoPor: nome(a.enviadoPorId),
  };
}

export type PdiDetalhe = ReturnType<typeof detalharPdi>;
