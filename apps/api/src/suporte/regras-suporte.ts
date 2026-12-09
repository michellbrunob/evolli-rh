/**
 * T238 — regras puras do módulo Suporte (docs/decisions/t238-suporte.md).
 * Nada aqui toca banco, e-mail ou relógio do sistema: o "agora" vem de fora.
 */

export const TIPOS_DE_CHAMADO = [
  "duvida",
  "problema",
  "sugestao",
  "feedback",
  "outro",
] as const;
export type TipoDeChamado = (typeof TIPOS_DE_CHAMADO)[number];

/** Nome do tipo no assunto, nos e-mails e na caixa (R-180, R-181). */
export const NOME_DO_TIPO: Readonly<Record<TipoDeChamado, string>> = {
  duvida: "Dúvida",
  problema: "Problema",
  sugestao: "Sugestão",
  feedback: "Elogio ou crítica",
  outro: "Outro",
};

/** Áreas do sistema (R-180): os módulos do Evolli e "Outro". */
export const AREAS_DO_SUPORTE = {
  dashboard: "Dashboard",
  portal: "Portal do colaborador",
  colaboradores: "Colaboradores",
  recrutamento: "Recrutamento",
  pesquisas: "Pesquisas",
  calendario: "Calendário",
  lideranca: "Liderança",
  beneficios: "Benefícios",
  seguranca: "Segurança",
  configuracoes: "Configurações",
  suporte: "Suporte",
  outro: "Outro",
} as const;
export type AreaDoSuporte = keyof typeof AREAS_DO_SUPORTE;

export const SITUACOES_DO_CHAMADO = [
  "recebido",
  "com_a_equipe",
  "em_correcao",
  "aguardando_usuario",
  "resolvido",
  "encerrado",
] as const;
export type SituacaoDoChamado = (typeof SITUACOES_DO_CHAMADO)[number];

export type AutorDaMensagem = "usuario" | "equipe";

export const LIMITES_DO_SUPORTE = {
  relatoMinimo: 10,
  relatoMaximo: 2000,
  mensagemMaxima: 5000,
  anexosPorMensagem: 5,
  comentarioMaximo: 1000,
  /** R-192 — sem retorno do usuário por 2 dias, o chamado é encerrado. */
  diasParaEncerrar: 2,
  /** R-189 — validade do link de avaliação do e-mail. */
  diasDoLinkDeAvaliacao: 30,
} as const;

const DIA_MS = 24 * 60 * 60 * 1000;

/** Recusa de negócio com o código do motivo (vira 422 na rota). */
export class RecusaDoSuporte extends Error {
  constructor(readonly motivo: string) {
    super(motivo);
    this.name = "RecusaDoSuporte";
  }
}

/** Erros por campo (vira 422 com `campos`). */
export class CamposDoSuporteRecusados extends Error {
  constructor(readonly campos: Readonly<Record<string, string>>) {
    super("campos_recusados");
    this.name = "CamposDoSuporteRecusados";
  }
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor : "";
}

function ehTipo(valor: unknown): valor is TipoDeChamado {
  return (TIPOS_DE_CHAMADO as readonly unknown[]).includes(valor);
}

function ehArea(valor: unknown): valor is AreaDoSuporte {
  return (
    typeof valor === "string" &&
    Object.prototype.hasOwnProperty.call(AREAS_DO_SUPORTE, valor)
  );
}

export function ehSituacao(valor: unknown): valor is SituacaoDoChamado {
  return (SITUACOES_DO_CHAMADO as readonly unknown[]).includes(valor);
}

/** Só dígitos; aceita com ou sem +55 (10 ou 11 dígitos nacionais). */
export function telefoneNormalizado(
  valor: unknown,
): string | null | "invalido" {
  const bruto = texto(valor).trim();
  if (!bruto) return null;
  let digitos = bruto.replace(/\D/g, "");
  if (digitos.length >= 12 && digitos.startsWith("55")) {
    digitos = digitos.slice(2);
  }
  return digitos.length === 10 || digitos.length === 11 ? digitos : "invalido";
}

/** Lista de ids de anexos (sem repetição), até o limite por mensagem. */
function idsDosAnexos(valor: unknown, erros: Record<string, string>): string[] {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor) || valor.some((v) => typeof v !== "string")) {
    erros.anexos = "anexos_invalidos";
    return [];
  }
  const ids = [...new Set(valor as string[])];
  if (ids.length > LIMITES_DO_SUPORTE.anexosPorMensagem) {
    erros.anexos = "anexos_demais";
  }
  return ids;
}

export interface PedidoDeAbertura {
  readonly tipo: TipoDeChamado;
  readonly area: AreaDoSuporte;
  readonly relato: string;
  readonly telefone: string | null;
  readonly anexoIds: readonly string[];
}

/** R-180 — confere o formulário de abertura; recusa com erros por campo. */
export function conferirAbertura(
  corpo: Record<string, unknown>,
): PedidoDeAbertura {
  const erros: Record<string, string> = {};
  if (!ehTipo(corpo.tipo)) erros.tipo = "tipo_obrigatorio";
  if (!ehArea(corpo.area)) erros.area = "area_obrigatoria";
  const relato = texto(corpo.relato).trim();
  if (relato.length < LIMITES_DO_SUPORTE.relatoMinimo) {
    erros.relato = "relato_curto";
  } else if (relato.length > LIMITES_DO_SUPORTE.relatoMaximo) {
    erros.relato = "relato_longo";
  }
  const telefone = telefoneNormalizado(corpo.telefone);
  if (telefone === "invalido") erros.telefone = "telefone_invalido";
  const anexoIds = idsDosAnexos(corpo.anexoIds, erros);
  if (Object.keys(erros).length > 0) throw new CamposDoSuporteRecusados(erros);
  return {
    tipo: corpo.tipo as TipoDeChamado,
    area: corpo.area as AreaDoSuporte,
    relato,
    telefone: telefone as string | null,
    anexoIds,
  };
}

export interface PedidoDeResposta {
  readonly texto: string;
  readonly anexoIds: readonly string[];
  /** Só o master: a situação depois da resposta. */
  readonly situacao: SituacaoDoChamado | null;
}

/** R-185 — texto ou anexo; até 5.000 caracteres e 5 anexos. */
export function conferirResposta(
  corpo: Record<string, unknown>,
): PedidoDeResposta {
  const erros: Record<string, string> = {};
  const conteudo = texto(corpo.texto).trim();
  const anexoIds = idsDosAnexos(corpo.anexoIds, erros);
  if (conteudo.length > LIMITES_DO_SUPORTE.mensagemMaxima) {
    erros.texto = "texto_longo";
  } else if (!conteudo && anexoIds.length === 0 && !erros.anexos) {
    erros.texto = "texto_obrigatorio";
  }
  let situacao: SituacaoDoChamado | null = null;
  if (corpo.situacao !== undefined && corpo.situacao !== null) {
    if (!ehSituacao(corpo.situacao) || corpo.situacao === "recebido") {
      erros.situacao = "situacao_invalida";
    } else {
      situacao = corpo.situacao;
    }
  }
  if (Object.keys(erros).length > 0) throw new CamposDoSuporteRecusados(erros);
  return { texto: conteudo, anexoIds, situacao };
}

/** R-181 — "Tipo em Área". */
export function assuntoDoChamado(tipo: string, area: string): string {
  const nomeDoTipo = ehTipo(tipo) ? NOME_DO_TIPO[tipo] : "Chamado";
  const nomeDaArea = ehArea(area) ? AREAS_DO_SUPORTE[area] : "Outro";
  return `${nomeDoTipo} em ${nomeDaArea}`;
}

/** R-176 — em andamento é tudo que não está resolvido nem encerrado. */
export function concluido(situacao: SituacaoDoChamado): boolean {
  return situacao === "resolvido" || situacao === "encerrado";
}

/** Campos de data que acompanham a troca para `para`. */
export interface EfeitosDaSituacao {
  readonly situacao: SituacaoDoChamado;
  readonly aguardandoDesde: Date | null;
  readonly resolvidoEm: Date | undefined;
  readonly encerradoEm: Date | undefined;
  /** R-188 — o pedido de avaliação sai junto com o resolvido. */
  readonly pedirAvaliacao: boolean;
}

export function efeitosDaSituacao(
  para: SituacaoDoChamado,
  agora: Date,
): EfeitosDaSituacao {
  return {
    situacao: para,
    aguardandoDesde: para === "aguardando_usuario" ? agora : null,
    resolvidoEm: para === "resolvido" ? agora : undefined,
    encerradoEm: para === "encerrado" ? agora : undefined,
    pedirAvaliacao: para === "resolvido",
  };
}

/**
 * R-185 — a situação depois de uma mensagem. Encerrado não aceita resposta.
 * Usuário: aguardando ou resolvido voltam para a equipe (resolvido reabre);
 * nas demais, fica como está. Equipe: a escolhida, ou "aguardando resposta".
 */
export function situacaoDepoisDaMensagem(
  autor: AutorDaMensagem,
  atual: SituacaoDoChamado,
  escolhida: SituacaoDoChamado | null,
): SituacaoDoChamado {
  if (atual === "encerrado") throw new RecusaDoSuporte("chamado_encerrado");
  if (autor === "usuario") {
    return atual === "aguardando_usuario" || atual === "resolvido"
      ? "com_a_equipe"
      : atual;
  }
  return escolhida ?? "aguardando_usuario";
}

/** R-191 — o master troca a situação (nunca para "recebido" nem para a mesma). */
export function conferirTrocaDeSituacao(
  atual: SituacaoDoChamado,
  para: unknown,
): SituacaoDoChamado {
  if (!ehSituacao(para) || para === "recebido") {
    throw new CamposDoSuporteRecusados({ situacao: "situacao_invalida" });
  }
  if (para === atual) throw new RecusaDoSuporte("situacao_igual");
  return para;
}

/** R-192 — aguardando o usuário há 2 dias ou mais. */
export function encerramentoVencido(
  chamado: { situacao: SituacaoDoChamado; aguardandoDesde: Date | null },
  agora: Date,
): boolean {
  return (
    chamado.situacao === "aguardando_usuario" &&
    chamado.aguardandoDesde !== null &&
    agora.getTime() - chamado.aguardandoDesde.getTime() >=
      LIMITES_DO_SUPORTE.diasParaEncerrar * DIA_MS
  );
}

/** Limite de corte para a consulta do encerramento automático. */
export function aguardandoDesdeAntesDe(agora: Date): Date {
  return new Date(
    agora.getTime() - LIMITES_DO_SUPORTE.diasParaEncerrar * DIA_MS,
  );
}

export interface PedidoDeAvaliacao {
  readonly nota: number;
  /** `undefined`: não mexe no comentário; string: grava. */
  readonly comentario: string | undefined;
}

/** R-188/R-189 — nota de 1 a 5 e comentário opcional (até 1.000). */
export function conferirAvaliacao(
  corpo: Record<string, unknown>,
): PedidoDeAvaliacao {
  const nota = corpo.nota;
  if (
    typeof nota !== "number" ||
    !Number.isInteger(nota) ||
    nota < 1 ||
    nota > 5
  ) {
    throw new CamposDoSuporteRecusados({ nota: "nota_invalida" });
  }
  if (corpo.comentario === undefined || corpo.comentario === null) {
    return { nota, comentario: undefined };
  }
  const comentario = texto(corpo.comentario).trim();
  if (comentario.length > LIMITES_DO_SUPORTE.comentarioMaximo) {
    throw new CamposDoSuporteRecusados({ comentario: "comentario_longo" });
  }
  return { nota, comentario: comentario || undefined };
}

/**
 * R-188/R-189 — só chamado resolvido e com pedido de avaliação. Pelo link
 * do e-mail, o pedido vale 30 dias.
 */
export function conferirMomentoDaAvaliacao(
  chamado: { situacao: SituacaoDoChamado; avaliacaoPedidaEm: Date | null },
  agora: Date,
  peloLink: boolean,
): void {
  if (chamado.situacao !== "resolvido" || !chamado.avaliacaoPedidaEm) {
    throw new RecusaDoSuporte("sem_pedido");
  }
  if (
    peloLink &&
    agora.getTime() - chamado.avaliacaoPedidaEm.getTime() >
      LIMITES_DO_SUPORTE.diasDoLinkDeAvaliacao * DIA_MS
  ) {
    throw new RecusaDoSuporte("expirado");
  }
}

/**
 * R-179/R-191 — há resposta nova para quem lê quando a última mensagem é
 * do outro lado e chegou depois da última leitura.
 */
export function temNovidade(
  leitor: AutorDaMensagem,
  chamado: {
    ultimaMensagemAutor: string;
    ultimaMensagemEm: Date;
    lidoPeloSolicitanteEm: Date | null;
    lidoPelaEquipeEm: Date | null;
  },
): boolean {
  if (chamado.ultimaMensagemAutor === leitor) return false;
  const lido =
    leitor === "usuario"
      ? chamado.lidoPeloSolicitanteEm
      : chamado.lidoPelaEquipeEm;
  return !lido || chamado.ultimaMensagemEm.getTime() > lido.getTime();
}

export interface ContatoDoSuporte {
  readonly whatsapp: string | null;
  readonly tutoriaisUrl: string | null;
}

/** R-194 — WhatsApp (10 a 13 dígitos) e link http(s); vazios viram nulos. */
export function conferirContato(
  corpo: Record<string, unknown>,
): ContatoDoSuporte {
  const erros: Record<string, string> = {};
  const whatsBruto = texto(corpo.whatsapp).trim();
  let whatsapp: string | null = null;
  if (whatsBruto) {
    const digitos = whatsBruto.replace(/\D/g, "");
    if (digitos.length < 10 || digitos.length > 13) {
      erros.whatsapp = "whatsapp_invalido";
    } else {
      whatsapp = digitos;
    }
  }
  const urlBruta = texto(corpo.tutoriaisUrl).trim();
  let tutoriaisUrl: string | null = null;
  if (urlBruta) {
    let valida = false;
    try {
      const url = new URL(urlBruta);
      valida =
        (url.protocol === "https:" || url.protocol === "http:") &&
        urlBruta.length <= 300;
    } catch {
      valida = false;
    }
    if (valida) tutoriaisUrl = urlBruta;
    else erros.tutoriaisUrl = "link_invalido";
  }
  if (Object.keys(erros).length > 0) throw new CamposDoSuporteRecusados(erros);
  return { whatsapp, tutoriaisUrl };
}

/** R-187 — link da conversa do WhatsApp (com o 55 quando faltar). */
export function linkDoWhatsapp(digitos: string): string {
  const numero = digitos.length <= 11 ? `55${digitos}` : digitos;
  return `https://wa.me/${numero}`;
}
