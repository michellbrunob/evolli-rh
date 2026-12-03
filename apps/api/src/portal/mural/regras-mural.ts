/**
 * T225 — as regras puras do Mural do Portal (D1..D5, R-03..R-17). Sem banco
 * e sem rede: o serviço só aplica o que está aqui.
 */

export const LIMITES_DO_MURAL = {
  titulo: 120,
  texto: 5000,
  nomeDoEvento: 80,
  local: 120,
  pergunta: 200,
  opcao: 80,
  opcoesMinimo: 2,
  opcoesMaximo: 7,
  comentario: 1000,
  eventosFuturos: 50,
  porPagina: 6,
  link: 500,
} as const;

/** D3 — limite de cada tipo de anexo. */
export const LIMITE_DO_ANEXO = {
  imagem: 10 * 1024 * 1024,
  video: 100 * 1024 * 1024,
  pdf: 20 * 1024 * 1024,
} as const;

export type TipoDaPublicacao = "comunicado" | "evento" | "enquete";
export type TipoDoAnexo = keyof typeof LIMITE_DO_ANEXO;
export type FormatoDoEvento = "local" | "online";
export type RespostaDePresenca = "vou" | "talvez" | "nao_vou";
export type PrazoDaEnquete = "sem" | "1" | "3" | "7";

/** Os códigos de recusa do mural (422, com `codigo`). */
export type CodigoDoMural =
  | "mural_tipo_invalido"
  | "mural_titulo_longo"
  | "mural_texto_longo"
  | "mural_sem_conteudo"
  | "mural_anexo_so_comunicado"
  | "mural_anexo_indisponivel"
  | "mural_evento_sem_nome"
  | "mural_evento_nome_longo"
  | "mural_evento_sem_data"
  | "mural_evento_formato_invalido"
  | "mural_evento_local_longo"
  | "mural_evento_limite"
  | "mural_enquete_sem_pergunta"
  | "mural_enquete_pergunta_longa"
  | "mural_enquete_poucas_opcoes"
  | "mural_enquete_opcoes_demais"
  | "mural_enquete_opcao_longa"
  | "mural_enquete_prazo_invalido"
  | "mural_enquete_encerrada"
  | "mural_enquete_voto_invalido"
  | "mural_evento_aconteceu"
  | "mural_nao_e_enquete"
  | "mural_nao_e_evento"
  | "mural_comentario_vazio"
  | "mural_comentario_longo"
  | "mural_link_invalido"
  | "mural_anexo_vazio"
  | "mural_anexo_formato_invalido"
  | "mural_anexo_grande_demais"
  | "mural_anexo_reprovado_antivirus"
  | "mural_leitura_prazo_invalido"
  | "mural_leitura_nao_pedida";

export class RecusaDoMural extends Error {
  constructor(readonly codigo: CodigoDoMural) {
    super(codigo);
    this.name = "RecusaDoMural";
  }
}

const INVISIVEIS = /[\p{Cc}\p{Cf}]/gu;

/** Texto de uma linha: sem controle, espaços juntos, aparado. */
export function linha(valor: unknown): string {
  if (typeof valor !== "string") return "";
  return valor.replace(INVISIVEIS, " ").replace(/\s+/g, " ").trim();
}

/** Texto longo: mantém as quebras de linha, tira o resto do controle. */
export function textoLongo(valor: unknown): string {
  if (typeof valor !== "string") return "";
  return valor
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/(?!\n)[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const tamanho = (s: string) => [...s].length;

export interface PedidoDePublicacao {
  tipo?: unknown;
  titulo?: unknown;
  texto?: unknown;
  anexoId?: unknown;
  /** M-09 — "Avisar o time por e-mail" (só `true` liga). */
  avisar?: unknown;
  /** M-08 — "Pedir confirmação de leitura" (só no comunicado). */
  pedirLeitura?: unknown;
  /** M-08 — prazo opcional da leitura (`AAAA-MM-DD`). */
  prazoLeitura?: unknown;
  // evento
  nome?: unknown;
  data?: unknown;
  inicio?: unknown;
  termino?: unknown;
  formato?: unknown;
  local?: unknown;
  // enquete
  pergunta?: unknown;
  opcoes?: unknown;
  multipla?: unknown;
  anonima?: unknown;
  encerraEm?: unknown;
}

export interface PublicacaoConferida {
  tipo: TipoDaPublicacao;
  titulo: string | null;
  texto: string | null;
  anexoId: string | null;
  avisar: boolean;
  pedirLeitura: boolean;
  leituraPrazo: Date | null;
  eventoInicio: Date | null;
  eventoFim: Date | null;
  eventoFormato: FormatoDoEvento | null;
  eventoLocal: string | null;
  opcoes: string[];
  enqueteMultipla: boolean;
  enqueteAnonima: boolean;
  enqueteEncerraEm: Date | null;
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * O instante de um dia e hora de São Paulo (UTC−3, sem horário de verão
 * desde 2019), ou `null` se o dia ou a hora não existem.
 */
export function instanteEmSaoPaulo(dia: unknown, hora: unknown): Date | null {
  if (typeof dia !== "string" || typeof hora !== "string") return null;
  const d = DIA.exec(dia);
  if (!d || !HORA.test(hora)) return null;
  const data = new Date(`${dia}T${hora}:00.000-03:00`);
  if (Number.isNaN(data.getTime())) return null;
  // 31/02 vira março no `Date`: confere o dia de volta.
  const local = new Date(data.getTime() - 3 * 60 * 60 * 1000);
  if (local.toISOString().slice(0, 10) !== dia) return null;
  return data;
}

const PRAZOS: Readonly<Record<PrazoDaEnquete, number | null>> = {
  sem: null,
  "1": 1,
  "3": 3,
  "7": 7,
};

/**
 * R-03, R-06, R-07 — confere o pedido de publicação e devolve os campos
 * gravados, ou lança `RecusaDoMural` com o primeiro motivo.
 */
export function conferirPublicacao(
  p: PedidoDePublicacao,
  agora: Date,
): PublicacaoConferida {
  const tipo = p.tipo;
  if (tipo !== "comunicado" && tipo !== "evento" && tipo !== "enquete") {
    throw new RecusaDoMural("mural_tipo_invalido");
  }
  const texto = textoLongo(p.texto);
  if (tamanho(texto) > LIMITES_DO_MURAL.texto) {
    throw new RecusaDoMural("mural_texto_longo");
  }
  const anexoId =
    typeof p.anexoId === "string" && p.anexoId.trim() !== ""
      ? p.anexoId.trim()
      : null;
  const base: PublicacaoConferida = {
    tipo,
    titulo: null,
    texto: texto || null,
    anexoId: null,
    avisar: p.avisar === true,
    pedirLeitura: false,
    leituraPrazo: null,
    eventoInicio: null,
    eventoFim: null,
    eventoFormato: null,
    eventoLocal: null,
    opcoes: [],
    enqueteMultipla: false,
    enqueteAnonima: true,
    enqueteEncerraEm: null,
  };

  if (tipo === "comunicado") {
    const titulo = linha(p.titulo);
    if (tamanho(titulo) > LIMITES_DO_MURAL.titulo) {
      throw new RecusaDoMural("mural_titulo_longo");
    }
    if (!texto && !anexoId) throw new RecusaDoMural("mural_sem_conteudo");
    // M-08 — a confirmação de leitura é só do comunicado; o prazo, opcional.
    const pedirLeitura = p.pedirLeitura === true;
    let leituraPrazo: Date | null = null;
    if (
      pedirLeitura &&
      p.prazoLeitura !== undefined &&
      p.prazoLeitura !== null &&
      p.prazoLeitura !== ""
    ) {
      leituraPrazo = diaValido(p.prazoLeitura);
      if (!leituraPrazo)
        throw new RecusaDoMural("mural_leitura_prazo_invalido");
    }
    return {
      ...base,
      titulo: titulo || null,
      anexoId,
      pedirLeitura,
      leituraPrazo,
    };
  }

  if (anexoId) throw new RecusaDoMural("mural_anexo_so_comunicado");

  if (tipo === "evento") {
    const nome = linha(p.nome);
    if (!nome) throw new RecusaDoMural("mural_evento_sem_nome");
    if (tamanho(nome) > LIMITES_DO_MURAL.nomeDoEvento) {
      throw new RecusaDoMural("mural_evento_nome_longo");
    }
    const inicio = instanteEmSaoPaulo(p.data, p.inicio);
    if (!inicio) throw new RecusaDoMural("mural_evento_sem_data");
    let fim: Date | null = null;
    if (p.termino !== undefined && p.termino !== null && p.termino !== "") {
      fim = instanteEmSaoPaulo(p.data, p.termino);
      if (!fim) throw new RecusaDoMural("mural_evento_sem_data");
      // Término igual ou antes do início é gravado como "sem término".
      if (fim.getTime() <= inicio.getTime()) fim = null;
    }
    const formato = p.formato ?? "local";
    if (formato !== "local" && formato !== "online") {
      throw new RecusaDoMural("mural_evento_formato_invalido");
    }
    const local = linha(p.local);
    if (tamanho(local) > LIMITES_DO_MURAL.local) {
      throw new RecusaDoMural("mural_evento_local_longo");
    }
    return {
      ...base,
      titulo: nome,
      eventoInicio: inicio,
      eventoFim: fim,
      eventoFormato: formato,
      eventoLocal: local || null,
    };
  }

  // enquete
  const pergunta = linha(p.pergunta);
  if (!pergunta) throw new RecusaDoMural("mural_enquete_sem_pergunta");
  if (tamanho(pergunta) > LIMITES_DO_MURAL.pergunta) {
    throw new RecusaDoMural("mural_enquete_pergunta_longa");
  }
  const brutas = Array.isArray(p.opcoes) ? p.opcoes : [];
  if (brutas.length > LIMITES_DO_MURAL.opcoesMaximo) {
    throw new RecusaDoMural("mural_enquete_opcoes_demais");
  }
  const opcoes = brutas.map(linha).filter((o) => o !== "");
  if (opcoes.length < LIMITES_DO_MURAL.opcoesMinimo) {
    throw new RecusaDoMural("mural_enquete_poucas_opcoes");
  }
  if (opcoes.some((o) => tamanho(o) > LIMITES_DO_MURAL.opcao)) {
    throw new RecusaDoMural("mural_enquete_opcao_longa");
  }
  const prazo = p.encerraEm ?? "3";
  if (typeof prazo !== "string" || !(prazo in PRAZOS)) {
    throw new RecusaDoMural("mural_enquete_prazo_invalido");
  }
  const dias = PRAZOS[prazo as PrazoDaEnquete];
  return {
    ...base,
    titulo: pergunta,
    opcoes,
    enqueteMultipla: p.multipla === true,
    enqueteAnonima: p.anonima !== false,
    enqueteEncerraEm:
      dias === null
        ? null
        : new Date(agora.getTime() + dias * 24 * 60 * 60 * 1000),
  };
}

/** R-05 / D5 (M-09) — avisa por e-mail quando a chave está ligada. */
export function avisaPorEmail(p: { avisar: boolean }): boolean {
  return p.avisar;
}

/** M-09 — quantos ficam sem o aviso agora, pela cota de e-mails de 24 h. */
export function foraDaCota(comConta: number, vagas: number): number {
  return Math.max(0, comConta - Math.max(0, vagas));
}

/** Um dia civil (`AAAA-MM-DD`) que existe, como data UTC; senão, `null`. */
function diaValido(valor: unknown): Date | null {
  if (typeof valor !== "string" || !DIA.test(valor)) return null;
  const d = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor
    ? d
    : null;
}

/** R-12 — a edição do texto (título e texto); comunicado sem os dois, não. */
export function conferirEdicao(
  atual: { tipo: TipoDaPublicacao; anexoId: string | null },
  pedido: { titulo?: unknown; texto?: unknown },
): { titulo: string | null; texto: string | null } {
  const texto = textoLongo(pedido.texto);
  if (tamanho(texto) > LIMITES_DO_MURAL.texto) {
    throw new RecusaDoMural("mural_texto_longo");
  }
  if (atual.tipo !== "comunicado") {
    // Evento e enquete: o nome/pergunta não muda aqui; só o texto.
    return { titulo: null, texto: texto || null };
  }
  const titulo = linha(pedido.titulo);
  if (tamanho(titulo) > LIMITES_DO_MURAL.titulo) {
    throw new RecusaDoMural("mural_titulo_longo");
  }
  if (!texto && !atual.anexoId) throw new RecusaDoMural("mural_sem_conteudo");
  return { titulo: titulo || null, texto: texto || null };
}

/** R-15 — o comentário: 1 a 1.000 caracteres. */
export function conferirComentario(valor: unknown): string {
  const texto = textoLongo(valor);
  if (!texto) throw new RecusaDoMural("mural_comentario_vazio");
  if (tamanho(texto) > LIMITES_DO_MURAL.comentario) {
    throw new RecusaDoMural("mural_comentario_longo");
  }
  return texto;
}

/** D4 — editar: só quem escreveu. */
export function podeEditarComentario(
  comentario: { autorId: string },
  usuarioId: string,
): boolean {
  return comentario.autorId === usuarioId;
}

/** D4 — excluir: quem escreveu ou quem modera (o RH). */
export function podeExcluirComentario(
  comentario: { autorId: string },
  usuarioId: string,
  moderador: boolean,
): boolean {
  return comentario.autorId === usuarioId || moderador;
}

/** R-10 — passou do término (ou do início + 2 h, sem término). */
export function eventoAconteceu(
  inicio: Date,
  fim: Date | null,
  agora: Date,
): boolean {
  const limite = fim ?? new Date(inicio.getTime() + 2 * 60 * 60 * 1000);
  return agora.getTime() > limite.getTime();
}

/** R-11 — a enquete aceita voto (não encerrada à mão nem pelo prazo). */
export function enqueteAberta(
  e: { enqueteEncerraEm: Date | null; enqueteEncerradaEm: Date | null },
  agora: Date,
): boolean {
  if (e.enqueteEncerradaEm) return false;
  return !e.enqueteEncerraEm || agora.getTime() < e.enqueteEncerraEm.getTime();
}

/**
 * R-11 — o voto: opções da própria enquete, uma só (ou várias, se a enquete
 * permite), sem repetir. Vazio desfaz o voto.
 */
export function conferirVoto(
  e: {
    enqueteMultipla: boolean;
    enqueteEncerraEm: Date | null;
    enqueteEncerradaEm: Date | null;
    opcaoIds: readonly string[];
  },
  escolhidas: unknown,
  agora: Date,
): string[] {
  if (!enqueteAberta(e, agora))
    throw new RecusaDoMural("mural_enquete_encerrada");
  if (!Array.isArray(escolhidas)) {
    throw new RecusaDoMural("mural_enquete_voto_invalido");
  }
  const ids = [...new Set(escolhidas)];
  if (
    ids.length !== escolhidas.length ||
    ids.some((i) => typeof i !== "string" || !e.opcaoIds.includes(i)) ||
    (!e.enqueteMultipla && ids.length > 1)
  ) {
    throw new RecusaDoMural("mural_enquete_voto_invalido");
  }
  return ids as string[];
}

/** R-17 — link da imagem fixada: `http(s)://` (sem esquema, vira https). */
export function conferirLink(valor: unknown): string | null {
  const bruto = linha(valor);
  if (!bruto) return null;
  const comEsquema = /^[a-z][a-z0-9+.-]*:/i.test(bruto)
    ? bruto
    : `https://${bruto}`;
  if (tamanho(comEsquema) > LIMITES_DO_MURAL.link) {
    throw new RecusaDoMural("mural_link_invalido");
  }
  let url: URL;
  try {
    url = new URL(comEsquema);
  } catch {
    throw new RecusaDoMural("mural_link_invalido");
  }
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    !url.hostname.includes(".") ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new RecusaDoMural("mural_link_invalido");
  }
  return url.toString();
}

/** O trecho do texto para o e-mail: sem `**`, até 600 caracteres. */
export function trechoParaEmail(texto: string | null): string {
  const limpo = (texto ?? "").replace(/\*\*/g, "").trim();
  const letras = [...limpo];
  return letras.length > 600 ? `${letras.slice(0, 597).join("")}…` : limpo;
}
