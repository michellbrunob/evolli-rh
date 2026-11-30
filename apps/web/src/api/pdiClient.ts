/**
 * T218 — Desenvolvimento (PDI): o contrato de `/v1/pdis`, `/v1/pdi-modelos`
 * e da aba da ficha (`/v1/colaboradores/:id/pdis`).
 *
 * Os tipos seguem o apêndice B de `docs/decisions/t218-desenvolvimento-ficha.md`.
 * Escritas levam CSRF (com uma repetição quando o token ficou desatualizado);
 * nada usa o cache do navegador. A tela usa `permissoes`, `acoes` e
 * `somenteLeitura` da resposta para mostrar ou esconder cada ação — o
 * servidor decide cada requisição.
 */
import { ApiError } from "./colaboradoresClient";
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  getCsrfToken,
  refreshCsrfToken,
  repetirSeTokenDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";

// ---- listas fechadas ------------------------------------------------------
// Estado, foco, cadência e ações são os da lista do módulo (um tipo só).

import type {
  AcaoPdi,
  CadenciaPdi,
  EstadoPdi,
  FocoPdi,
} from "./listaDePdisClient";
import type { ModeloDePdiResumo } from "./modelosDePdiClient";

export type { AcaoPdi, CadenciaPdi, EstadoPdi, FocoPdi };
/** O resumo do modelo é o da galeria do módulo. */
export type ResumoDoModelo = ModeloDePdiResumo;

export type EstadoEntregavel =
  "pendente" | "para_conferir" | "concluido" | "nao_entregue";
export type ResultadoPonto = "atingido" | "parcial" | "nao_atingido";
export type AndamentoConversa =
  "sem_andamento" | "no_ritmo" | "atencao" | "em_risco" | "travado";
export type ModoConversa = "livre" | "por_ponto";
export type GrupoDeEvento =
  "pdi" | "entregaveis" | "arquivos" | "conversas" | "comentarios";
export type EstadoDoPrazo = "sem_prazo" | "concluido" | "vencido" | "no_prazo";

/** Dia civil `AAAA-MM-DD`. */
export type Dia = string;

export interface Ref {
  readonly id: string;
  readonly nome: string;
}

// ---- resumo, detalhe ------------------------------------------------------

export interface ContagemDeEntregaveis {
  readonly total: number;
  readonly concluidos: number;
  readonly paraConferir: number;
  readonly pendentes: number;
  readonly naoEntregues: number;
}

export interface ProximaConversa {
  readonly id: string;
  readonly data: Dia;
  readonly numero: number;
  readonly total: number;
  readonly atrasada: boolean;
  readonly diasDeAtraso: number;
}

export interface AlertasDoPdi {
  readonly pontoVencido: boolean;
  readonly pontosVencidos: number;
  readonly semAcompanhamento: boolean;
  readonly prazoVencido: boolean;
  readonly semPontos: boolean;
}

export interface ResultadoFinal {
  readonly atingidos: number;
  readonly parciais: number;
  readonly naoAtingidos: number;
  readonly totalPontos: number;
  readonly naoEntregues: number;
}

export interface ResumoDoPdi {
  readonly id: string;
  readonly estado: EstadoPdi;
  readonly arquivado: boolean;
  readonly arquivadoEm: string | null;
  readonly titulo: string | null;
  readonly foco: FocoPdi | null;
  readonly cargoAlvo: Ref | null;
  readonly colaborador: Ref;
  readonly gestorResponsavel: Ref | null;
  readonly modeloOrigem: {
    readonly id: string | null;
    readonly nome: string;
  } | null;
  /** P3-11: o PDI de onde a cópia saiu ("Duplicar para outra pessoa"). */
  readonly copiaDe?: {
    readonly id: string | null;
    readonly titulo: string | null;
  } | null;
  readonly inicio: Dia | null;
  readonly fim: Dia | null;
  readonly duracaoMeses: number | null;
  readonly mesAtual: number | null;
  readonly cadencia: CadenciaPdi | null;
  readonly progresso: number;
  readonly entregaveis: ContagemDeEntregaveis;
  readonly pontos: number;
  readonly categoriasComPontos: number;
  readonly conversas: { readonly total: number; readonly realizadas: number };
  readonly proximaConversa: ProximaConversa | null;
  readonly alertas: AlertasDoPdi;
  readonly resultado: ResultadoFinal | null;
  readonly terminoEm: string | null;
  readonly canceladoPorDesligamento: boolean;
  readonly criadoEm: string;
}

export interface ResumoDaCategoria {
  readonly id: string;
  readonly chave: string | null;
  readonly nome: string;
  readonly pontos: number;
  readonly entregaveisConcluidos: number;
  readonly entregaveisTotal: number;
  readonly progresso: number;
  readonly prazo: { readonly data: Dia; readonly vencido: boolean } | null;
}

export interface EntregavelDoPdi {
  readonly id: string;
  readonly titulo: string;
  readonly peso: number;
  readonly pesoManual: boolean;
  readonly estado: EstadoEntregavel;
  readonly entregueEm: string | null;
  readonly concluidoEm: string | null;
  readonly concluidoPor: string | null;
  readonly comentarios: number;
  /** Pendente depois de um pedido de ajuste: quando foi pedido. */
  readonly ajustePedidoEm?: string | null;
}

export interface AnexoDoPdi {
  readonly id: string;
  readonly pontoId: string;
  readonly tipo: "arquivo" | "link";
  readonly nome: string;
  readonly url: string | null;
  readonly formato: string | null;
  readonly tamanhoBytes: number | null;
  readonly criadoEm: string;
  readonly enviadoPor: string | null;
}

export interface PontoDoPdi {
  readonly id: string;
  readonly numero: number;
  readonly titulo: string;
  readonly descricao: string | null;
  readonly prazo: Dia | null;
  readonly prazoRelativoMes: number | null;
  readonly situacaoPrazo: {
    readonly estado: EstadoDoPrazo;
    readonly dias: number | null;
  };
  readonly progresso: number;
  readonly resultado: ResultadoPonto | null;
  readonly resultadoSugerido: ResultadoPonto;
  readonly entregaveisConcluidos: number;
  readonly entregaveisTotal: number;
  readonly entregaveis: readonly EntregavelDoPdi[];
  readonly anexos: readonly AnexoDoPdi[];
}

export interface CategoriaDoPdi {
  readonly id: string;
  readonly chave: string | null;
  readonly nome: string;
  readonly ordem: number;
  readonly progresso: number;
  readonly pontos: readonly PontoDoPdi[];
}

export interface ItemDaConversa {
  readonly pontoId: string;
  readonly andamento?: AndamentoConversa | null;
  readonly avancos?: string | null;
  readonly bloqueios?: string | null;
  readonly proximosPassos?: string | null;
}

export interface ConversaDoPdi {
  readonly id: string;
  readonly numero: number;
  readonly situacao: "realizada" | "sem_registro" | "prevista";
  readonly origem: "cadencia" | "agendada" | "avulsa";
  readonly data: Dia;
  readonly dataPrevista: Dia | null;
  readonly realizadaEm: Dia | null;
  readonly andamento: AndamentoConversa | null;
  readonly modo: ModoConversa | null;
  readonly texto: string | null;
  readonly itens: readonly ItemDaConversa[] | null;
  /** Só para quem vê a nota privada (RH e gestor); ausente para os demais. */
  readonly notaPrivada?: string | null;
  readonly registradaPor: string | null;
  readonly registradaEm: string | null;
}

export interface PermissoesNoPdi {
  readonly editar: boolean;
  readonly conduzir: boolean;
  readonly verNotaPrivada: boolean;
  readonly baixarAnexos: boolean;
}

export interface LembretesDoPdi {
  readonly gestor: boolean;
  readonly colaborador: boolean;
  readonly rh: boolean;
  /** D9: o interruptor fica desligado até a etapa do e-mail. */
  readonly ativo: boolean;
  readonly envioDisponivel: boolean;
}

/** O detalhe: o resumo, com `conversas` trocado pela lista de conversas. */
export interface PdiDetalhe extends Omit<ResumoDoPdi, "conversas"> {
  readonly descricao: string | null;
  /** P2-12: o cargo atual da pessoa (lotação vigente). */
  readonly cargoAtual?: Ref | null;
  readonly primeiraConversa: Dia | null;
  readonly lembretes: LembretesDoPdi;
  readonly pdiAnteriorId: string | null;
  readonly proximoPdiId: string | null;
  readonly criadoPor: string | null;
  readonly ativadoEm: string | null;
  readonly pausa: {
    readonly motivo: string | null;
    readonly retomadaPrevista: Dia | null;
    readonly pausadoEm: string | null;
  } | null;
  readonly conclusao: {
    readonly concluidoEm: string | null;
    readonly concluidoPor: string | null;
    readonly aprendizados: string | null;
  } | null;
  readonly cancelamento: {
    readonly canceladoEm: string | null;
    readonly canceladoPor: string | null;
    readonly motivo: string | null;
    readonly porDesligamento: boolean;
  } | null;
  readonly arquivadoPor: string | null;
  readonly proximaEntrega: {
    readonly pontoId: string;
    readonly numero: number;
    readonly titulo: string;
    readonly prazo: Dia;
  } | null;
  readonly categorias: readonly CategoriaDoPdi[];
  readonly resumoPorCategoria: readonly ResumoDaCategoria[];
  readonly conversas: readonly ConversaDoPdi[];
  readonly anexos: readonly AnexoDoPdi[];
  readonly somenteLeitura: boolean;
  readonly permissoes: PermissoesNoPdi;
  readonly acoes: readonly AcaoPdi[];
}

// ---- aba da ficha ---------------------------------------------------------

export interface PdisDoColaborador {
  readonly colaborador: {
    readonly id: string;
    readonly nome: string;
    readonly primeiroNome: string;
    readonly ativo: boolean;
    /** P2-12: o cargo atual (lotação vigente), quando há. */
    readonly cargo?: { readonly id: string; readonly nome: string } | null;
  };
  readonly atual:
    | (ResumoDoPdi & {
        readonly pausaMotivo: string | null;
        readonly resumoPorCategoria: readonly ResumoDaCategoria[];
      })
    | null;
  readonly ultimoTerminoEm: string | null;
  readonly historico: readonly ResumoDoPdi[];
  readonly podeCriar: boolean;
}

// ---- entradas -------------------------------------------------------------

export interface EntregavelEntrada {
  id?: string;
  titulo: string;
  peso: number;
  pesoManual?: boolean;
}

export interface PontoEntrada {
  id?: string;
  titulo: string;
  descricao?: string | null;
  prazo?: Dia | null;
  prazoRelativoMes?: number | null;
  entregaveis: EntregavelEntrada[];
}

export interface CategoriaEntrada {
  /** Categoria padrão: a chave. Própria: `id` (se já existe) e `nome`. */
  chave?: string;
  id?: string;
  nome?: string;
  pontos?: PontoEntrada[];
}

export interface PlanoEntrada {
  categorias: CategoriaEntrada[];
}

export interface DadosDoPdiEntrada {
  titulo?: string | null;
  descricao?: string | null;
  foco?: FocoPdi | null;
  cargoAlvoId?: string | null;
  gestorResponsavelId?: string | null;
  inicio?: Dia | null;
  fim?: Dia | null;
  cadencia?: CadenciaPdi | null;
  primeiraConversa?: Dia | null;
  lembretes?: { gestor: boolean; colaborador: boolean; rh: boolean };
}

export interface CriarPdiEntrada extends DadosDoPdiEntrada {
  colaboradorId: string;
  modeloId?: string;
  /** Próximo PDI: o concluído de onde vêm os pontos não atingidos. */
  pdiAnteriorId?: string;
  plano?: PlanoEntrada;
}

export interface RegistrarConversaEntrada {
  conversaId?: string;
  realizadaEm: Dia;
  andamento?: AndamentoConversa | null;
  modo: ModoConversa;
  texto?: string | null;
  itens?: ItemDaConversa[];
  notaPrivada?: string | null;
}

export interface ComentarioDoEntregavel {
  readonly id: string;
  readonly texto: string;
  readonly pedidoAjuste: boolean;
  readonly autor: string | null;
  readonly criadoEm: string;
}

export interface EventoDoPdi {
  readonly id: string;
  readonly tipo: string;
  readonly grupo: GrupoDeEvento;
  readonly de: string | null;
  readonly para: string | null;
  readonly alvoId: string | null;
  readonly alvoTitulo: string | null;
  readonly texto: string | null;
  readonly autor: string | null;
  readonly criadoEm: string;
  readonly dia: Dia;
}

export interface AnexoNaLista extends AnexoDoPdi {
  readonly ponto: { readonly numero: number; readonly titulo: string };
}

// ---- erros ----------------------------------------------------------------

/**
 * O erro de uma chamada do PDI: o `ApiError` de sempre (status, `codigo`,
 * `erros` por campo) e, no 409 `pdi_ja_em_andamento`, o PDI vigente.
 */
export class ErroDoPdi extends ApiError {
  readonly pdiId?: string;

  constructor(status: number, corpo?: unknown) {
    super(status, "Erro na requisição.", corpo);
    this.name = "ErroDoPdi";
    if (typeof corpo === "object" && corpo !== null) {
      const { pdiId } = corpo as { pdiId?: unknown };
      if (typeof pdiId === "string") this.pdiId = pdiId;
    }
  }
}

// ---- transporte -----------------------------------------------------------

type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function pedir<T>(
  rota: string,
  metodo: Metodo,
  corpo?: unknown,
): Promise<T> {
  const escrita = metodo !== "GET";
  const enviar = async () =>
    fetch(`/v1${rota}`, {
      method: metodo,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(escrita
          ? { "x-csrf-token": getCsrfToken() ?? (await refreshCsrfToken()) }
          : {}),
      },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) {
    const erro: unknown = await res.json().catch(() => ({}));
    throw new ErroDoPdi(res.status, erro);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const id = encodeURIComponent;

// ---- rotas ----------------------------------------------------------------

export const pdisDoColaborador = (colaboradorId: string) =>
  pedir<PdisDoColaborador>(`/colaboradores/${id(colaboradorId)}/pdis`, "GET");

export const obterPdi = (pdiId: string) =>
  pedir<PdiDetalhe>(`/pdis/${id(pdiId)}`, "GET");

export const criarPdi = (entrada: CriarPdiEntrada) =>
  pedir<PdiDetalhe>("/pdis", "POST", entrada);

export const alterarPdi = (
  pdiId: string,
  entrada: DadosDoPdiEntrada & { colaboradorId?: string },
) => pedir<PdiDetalhe>(`/pdis/${id(pdiId)}`, "PATCH", entrada);

export const gravarPlano = (pdiId: string, plano: PlanoEntrada) =>
  pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/plano`, "PUT", plano);

export const ativarPdi = (pdiId: string) =>
  pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/ativar`, "POST");

export const pausarPdi = (
  pdiId: string,
  entrada: { motivo: string; retomadaPrevista?: Dia | null },
) => pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/pausar`, "POST", entrada);

export const retomarPdi = (pdiId: string) =>
  pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/retomar`, "POST");

export const concluirPdi = (
  pdiId: string,
  entrada: {
    resultados: { pontoId: string; resultado: ResultadoPonto }[];
    aprendizados?: string | null;
  },
) => pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/concluir`, "POST", entrada);

/** P2-09: o motivo do cancelamento, de uma lista fechada. */
export type MotivoDeCancelamento =
  | "saiu_da_empresa"
  | "mudou_de_cargo_ou_area"
  | "deixou_de_fazer_sentido"
  | "substituido_por_outro_pdi"
  | "outro";

export const cancelarPdi = (
  pdiId: string,
  entrada: { motivo: MotivoDeCancelamento; detalhes?: string | null },
) => pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/cancelar`, "POST", entrada);

export const agendaPrevia = (q: {
  /** Com o início, nenhuma data recua para antes dele. */
  inicio?: Dia;
  /** Sem ela, a agenda sugerida pela cadência (ancorada no fim). */
  primeiraConversa?: Dia;
  fim: Dia;
  cadencia: CadenciaPdi;
}) => {
  const p = new URLSearchParams({
    ...(q.inicio ? { inicio: q.inicio } : {}),
    ...(q.primeiraConversa ? { primeiraConversa: q.primeiraConversa } : {}),
    fim: q.fim,
    cadencia: q.cadencia,
  });
  return pedir<{ datas: Dia[]; total: number }>(
    `/pdis/agenda-previa?${p.toString()}`,
    "GET",
  );
};

// condução
type AcaoDoEntregavel = "concluir" | "reabrir";

export const mudarEntregavel = (
  pdiId: string,
  entregavelId: string,
  acao: AcaoDoEntregavel,
) =>
  pedir<PdiDetalhe>(
    `/pdis/${id(pdiId)}/entregaveis/${id(entregavelId)}/${acao}`,
    "POST",
  );

export const pedirAjuste = (
  pdiId: string,
  entregavelId: string,
  texto: string,
) =>
  pedir<PdiDetalhe>(
    `/pdis/${id(pdiId)}/entregaveis/${id(entregavelId)}/pedir-ajuste`,
    "POST",
    { texto },
  );

export const comentariosDoEntregavel = (pdiId: string, entregavelId: string) =>
  pedir<ComentarioDoEntregavel[]>(
    `/pdis/${id(pdiId)}/entregaveis/${id(entregavelId)}/comentarios`,
    "GET",
  );

export const comentarEntregavel = (
  pdiId: string,
  entregavelId: string,
  texto: string,
) =>
  pedir<ComentarioDoEntregavel[]>(
    `/pdis/${id(pdiId)}/entregaveis/${id(entregavelId)}/comentarios`,
    "POST",
    { texto },
  );

export const registrarConversa = (
  pdiId: string,
  entrada: RegistrarConversaEntrada,
) => pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/conversas`, "POST", entrada);

export const agendarConversa = (pdiId: string, data: Dia) =>
  pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/conversas/agendar`, "POST", { data });

export const alterarConversa = (
  pdiId: string,
  conversaId: string,
  entrada: Partial<RegistrarConversaEntrada> & { dataPrevista?: Dia },
) =>
  pedir<PdiDetalhe>(
    `/pdis/${id(pdiId)}/conversas/${id(conversaId)}`,
    "PATCH",
    entrada,
  );

export const removerConversa = (pdiId: string, conversaId: string) =>
  pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/conversas/${id(conversaId)}`, "DELETE");

// anexos
export const anexosDoPdi = (pdiId: string) =>
  pedir<AnexoNaLista[]>(`/pdis/${id(pdiId)}/anexos`, "GET");

export const anexarLink = (
  pdiId: string,
  pontoId: string,
  entrada: { url: string; nome?: string | null },
) =>
  pedir<PdiDetalhe>(
    `/pdis/${id(pdiId)}/pontos/${id(pontoId)}/links`,
    "POST",
    entrada,
  );

export const removerAnexo = (pdiId: string, anexoId: string) =>
  pedir<PdiDetalhe>(`/pdis/${id(pdiId)}/anexos/${id(anexoId)}`, "DELETE");

/** "Relatorio.PDF" → "pdf"; sem extensão, vazio. */
export function extensaoDoArquivo(nome: string): string {
  const ponto = nome.lastIndexOf(".");
  return ponto < 0 ? "" : nome.slice(ponto + 1).toLowerCase();
}

/**
 * Anexa um arquivo ao ponto: os bytes em `application/octet-stream`, com
 * tipo, extensão e nome (codificado) nos cabeçalhos.
 */
export async function anexarArquivo(
  pdiId: string,
  pontoId: string,
  arquivo: File,
): Promise<PdiDetalhe> {
  const enviar = async () =>
    fetch(`/v1/pdis/${id(pdiId)}/pontos/${id(pontoId)}/anexos`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/octet-stream",
        "x-csrf-token": await tokenCsrfParaGravacao(),
        "x-evolli-anexo-tipo": arquivo.type || "application/octet-stream",
        "x-evolli-anexo-extensao": extensaoDoArquivo(arquivo.name),
        "x-evolli-anexo-nome": encodeURIComponent(arquivo.name),
      },
      body: arquivo,
    });
  const res = await enviar();
  if (res.status === 401) clearCsrfToken();
  await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    const erro: unknown = await res.json().catch(() => ({}));
    throw new ErroDoPdi(res.status, erro);
  }
  return res.json() as Promise<PdiDetalhe>;
}

/** O endereço autenticado do arquivo de um anexo (abre numa aba nova). */
export const enderecoDoAnexo = (pdiId: string, anexoId: string) =>
  `/v1/pdis/${id(pdiId)}/anexos/${id(anexoId)}/arquivo`;

// linha do tempo
export const eventosDoPdi = (pdiId: string, grupo: GrupoDeEvento | "tudo") =>
  pedir<EventoDoPdi[]>(`/pdis/${id(pdiId)}/eventos?grupo=${id(grupo)}`, "GET");

/** T221 — R-10: o resultado do lembrete por e-mail de um PDI. */
export interface ResultadoDoLembrete {
  readonly enfileirados: number;
  readonly semEmail: number;
  readonly bloqueados: number;
}

/**
 * T221 — R-10: lembrete por e-mail (só PDI em andamento) ao colaborador e
 * ao gestor responsável, conforme as escolhas gravadas no PDI.
 */
export const enviarLembreteDoPdi = (pdiId: string) =>
  pedir<ResultadoDoLembrete>(`/pdis/${id(pdiId)}/lembrete`, "POST");
