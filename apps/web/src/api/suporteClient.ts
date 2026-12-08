/**
 * T238 — cliente do módulo Suporte (docs/decisions/t238-suporte.md).
 *
 *   GET    /v1/suporte/contato                       WhatsApp e tutoriais (R-174)
 *   GET    /v1/suporte/chamados                      lista ou caixa (R-176, R-191)
 *   POST   /v1/suporte/chamados                      abrir (R-180)
 *   GET    /v1/suporte/chamados/:numero              detalhe e conversa (R-183)
 *   POST   /v1/suporte/chamados/:numero/mensagens    responder (R-185)
 *   PUT    /v1/suporte/chamados/:numero/situacao     troca pela equipe (R-191)
 *   PUT    /v1/suporte/chamados/:numero/avaliacao    avaliação no painel (R-188)
 *   POST   /v1/suporte/anexos                        envia o arquivo (R-182)
 *   DELETE /v1/suporte/anexos/:anexoId               descarta antes de mandar
 *   GET    /v1/suporte/anexos/:anexoId/arquivo       baixa
 *   GET|PUT /v1/sistema/suporte                      configuração (R-194)
 *   POST   /v1/publico/suporte/avaliacao/:token      avaliação pelo e-mail (R-189)
 */
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  repetirSeTokenDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";

export const TIPOS_DE_CHAMADO = [
  { valor: "duvida", rotulo: "Dúvida" },
  { valor: "problema", rotulo: "Problema" },
  { valor: "sugestao", rotulo: "Sugestão" },
  { valor: "feedback", rotulo: "Elogio ou crítica" },
  { valor: "outro", rotulo: "Outro" },
] as const;
export type TipoDeChamado = (typeof TIPOS_DE_CHAMADO)[number]["valor"];

export const AREAS_DO_SUPORTE = [
  { valor: "dashboard", rotulo: "Dashboard" },
  { valor: "portal", rotulo: "Portal do colaborador" },
  { valor: "colaboradores", rotulo: "Colaboradores" },
  { valor: "recrutamento", rotulo: "Recrutamento" },
  { valor: "pesquisas", rotulo: "Pesquisas" },
  { valor: "calendario", rotulo: "Calendário" },
  { valor: "lideranca", rotulo: "Liderança" },
  { valor: "beneficios", rotulo: "Benefícios" },
  { valor: "seguranca", rotulo: "Segurança" },
  { valor: "configuracoes", rotulo: "Configurações" },
  { valor: "suporte", rotulo: "Suporte" },
  { valor: "outro", rotulo: "Outro" },
] as const;
export type AreaDoSuporte = (typeof AREAS_DO_SUPORTE)[number]["valor"];

export type SituacaoDoChamado =
  | "recebido"
  | "com_a_equipe"
  | "em_correcao"
  | "aguardando_usuario"
  | "resolvido"
  | "encerrado";

export const LIMITES_DO_SUPORTE = {
  relatoMinimo: 10,
  relatoMaximo: 2000,
  mensagemMaxima: 5000,
  anexosPorMensagem: 5,
  comentarioMaximo: 1000,
  anexoMaximoBytes: 10 * 1024 * 1024,
} as const;

export interface ContatoDoSuporte {
  readonly whatsapp: string | null;
  readonly whatsappLink: string | null;
  readonly tutoriaisUrl: string | null;
}

export interface ResumoDoChamado {
  readonly numero: number;
  readonly assunto: string;
  readonly tipo: TipoDeChamado;
  readonly area: AreaDoSuporte;
  readonly relato: string;
  readonly situacao: SituacaoDoChamado;
  readonly criadoEm: string;
  readonly ultimaMensagemEm: string;
  readonly ultimaMensagemAutor: "usuario" | "equipe";
  readonly resolvidoEm: string | null;
  readonly encerradoEm: string | null;
  readonly avaliacaoPedida: boolean;
  readonly avaliacaoNota: number | null;
  readonly respostaNova: boolean;
  /** Só na caixa da equipe (R-191). */
  readonly solicitante?: string;
  readonly empresa?: string | null;
}

export interface ListaDeChamados {
  readonly equipe: boolean;
  /** R-180 — o e-mail da conta (só leitura no formulário). */
  readonly email: string;
  readonly telefoneSugerido: string | null;
  readonly chamados: readonly ResumoDoChamado[];
}

export interface AnexoDoSuporte {
  readonly id: string;
  readonly nome: string;
  readonly formato: string;
  readonly tamanhoBytes: number;
}

export interface MensagemDoChamado {
  readonly id: string;
  readonly autor: "usuario" | "equipe";
  readonly autorNome: string;
  readonly texto: string;
  readonly criadaEm: string;
  readonly anexos: readonly AnexoDoSuporte[];
}

export interface DetalheDoChamado extends Omit<ResumoDoChamado, "solicitante"> {
  readonly tipoNome: string;
  readonly areaNome: string;
  readonly email: string;
  readonly telefone: string | null;
  readonly avaliacaoComentario: string | null;
  readonly equipe: boolean;
  /** Só para a equipe (R-191). */
  readonly solicitante?: { readonly nome: string; readonly email: string };
  readonly mensagens: readonly MensagemDoChamado[];
}

export interface PedidoDeAbertura {
  readonly tipo: TipoDeChamado;
  readonly area: AreaDoSuporte;
  readonly relato: string;
  readonly telefone?: string;
  readonly anexoIds?: readonly string[];
}

export interface PedidoDeResposta {
  readonly texto: string;
  readonly anexoIds?: readonly string[];
  /** Só a equipe: a situação depois da resposta (R-191). */
  readonly situacao?: SituacaoDoChamado;
}

export interface AvaliacaoPeloLink {
  readonly numero: number;
  readonly primeiroNome: string;
  readonly nota: number | null;
  readonly comentario: string | null;
}

/** Recusa do Suporte: o código fixo e os campos (nome → motivo). */
export class ErroDoSuporte extends Error {
  readonly codigo: string | null;
  readonly campos: Readonly<Record<string, string>>;

  constructor(
    readonly status: number,
    corpo: unknown,
  ) {
    super("Erro na requisição do suporte.");
    this.name = "ErroDoSuporte";
    const c = (typeof corpo === "object" && corpo !== null ? corpo : {}) as {
      codigo?: unknown;
      camposDoSuporte?: unknown;
    };
    this.codigo = typeof c.codigo === "string" ? c.codigo : null;
    const campos: Record<string, string> = {};
    if (typeof c.camposDoSuporte === "object" && c.camposDoSuporte !== null) {
      for (const [k, v] of Object.entries(c.camposDoSuporte)) {
        if (typeof v === "string") campos[k] = v;
      }
    }
    this.campos = campos;
  }
}

type Metodo = "GET" | "POST" | "PUT" | "DELETE";

const q = encodeURIComponent;

async function pedir<T>(
  rota: string,
  metodo: Metodo = "GET",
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
        ...(escrita ? { "x-csrf-token": await tokenCsrfParaGravacao() } : {}),
      },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (escrita) await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    throw new ErroDoSuporte(res.status, await res.json().catch(() => ({})));
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** "Relatorio.PDF" → "pdf"; sem extensão, vazio. */
function extensao(nome: string): string {
  const ponto = nome.lastIndexOf(".");
  return ponto < 0 ? "" : nome.slice(ponto + 1).toLowerCase();
}

export const suporteClient = {
  contato: () => pedir<ContatoDoSuporte>("/suporte/contato"),
  listar: () => pedir<ListaDeChamados>("/suporte/chamados"),
  abrir: (pedido: PedidoDeAbertura) =>
    pedir<{ numero: number }>("/suporte/chamados", "POST", pedido),
  detalhe: (numero: number) =>
    pedir<DetalheDoChamado>(`/suporte/chamados/${q(String(numero))}`),
  responder: (numero: number, pedido: PedidoDeResposta) =>
    pedir<DetalheDoChamado>(
      `/suporte/chamados/${q(String(numero))}/mensagens`,
      "POST",
      pedido,
    ),
  alterarSituacao: (numero: number, situacao: SituacaoDoChamado) =>
    pedir<DetalheDoChamado>(
      `/suporte/chamados/${q(String(numero))}/situacao`,
      "PUT",
      { situacao },
    ),
  avaliar: (numero: number, nota: number, comentario?: string) =>
    pedir<DetalheDoChamado>(
      `/suporte/chamados/${q(String(numero))}/avaliacao`,
      "PUT",
      comentario === undefined ? { nota } : { nota, comentario },
    ),
  descartarAnexo: (anexoId: string) =>
    pedir<void>(`/suporte/anexos/${q(anexoId)}`, "DELETE"),
  enderecoDoAnexo: (anexoId: string) =>
    `/v1/suporte/anexos/${q(anexoId)}/arquivo`,

  /** R-182 — os bytes em octet-stream; tipo, extensão e nome nos cabeçalhos. */
  async enviarAnexo(arquivo: File): Promise<AnexoDoSuporte> {
    const enviar = async () =>
      fetch("/v1/suporte/anexos", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/octet-stream",
          "x-csrf-token": await tokenCsrfParaGravacao(),
          "x-evolli-anexo-tipo": arquivo.type || "application/octet-stream",
          "x-evolli-anexo-extensao": extensao(arquivo.name),
          "x-evolli-anexo-nome": encodeURIComponent(arquivo.name),
        },
        body: arquivo,
      });
    const res = await repetirSeTokenDesatualizado(enviar);
    if (res.status === 401) clearCsrfToken();
    await descartarTokenSeDesatualizado(res);
    if (!res.ok) {
      throw new ErroDoSuporte(res.status, await res.json().catch(() => ({})));
    }
    return res.json() as Promise<AnexoDoSuporte>;
  },

  configuracao: () => pedir<ContatoDoSuporte>("/sistema/suporte"),
  salvarConfiguracao: (entrada: { whatsapp: string; tutoriaisUrl: string }) =>
    pedir<ContatoDoSuporte>("/sistema/suporte", "PUT", entrada),

  /** R-189 — sem sessão: sem nota só lê; com nota grava. */
  async avaliarPeloLink(
    token: string,
    corpo: { nota?: number; comentario?: string } = {},
  ): Promise<AvaliacaoPeloLink> {
    const res = await fetch(`/v1/publico/suporte/avaliacao/${q(token)}`, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(corpo),
    });
    if (!res.ok) {
      throw new ErroDoSuporte(res.status, await res.json().catch(() => ({})));
    }
    return res.json() as Promise<AvaliacaoPeloLink>;
  },
};

export type ClienteDoSuporte = typeof suporteClient;
