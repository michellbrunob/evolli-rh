/**
 * T225 — regras puras da tela do Mural do Portal: texto com negrito e links,
 * corte do texto longo, datas, rótulos com plural e as mensagens dos erros.
 * As regras que valem de verdade moram no servidor; aqui só o que a tela
 * mostra antes de enviar.
 */
import { plural } from "../../format/plural";
import type {
  EventoDaPublicacao,
  RespostaDePresenca,
  TipoDaPublicacao,
  TipoDoAnexo,
} from "../../api/muralClient";

export const LIMITES = {
  titulo: 120,
  texto: 5000,
  nomeDoEvento: 80,
  local: 120,
  pergunta: 200,
  opcao: 80,
  opcoesMinimo: 2,
  opcoesMaximo: 7,
  comentario: 1000,
  corte: 420,
  link: 60,
} as const;

export const MB = 1024 * 1024;

/** D3 — o limite de cada tipo de anexo. */
export const LIMITE_DO_ANEXO: Readonly<Record<TipoDoAnexo, number>> = {
  imagem: 10 * MB,
  video: 100 * MB,
  pdf: 20 * MB,
};

const EXTENSOES: Readonly<Record<string, TipoDoAnexo>> = {
  png: "imagem",
  jpg: "imagem",
  jpeg: "imagem",
  webp: "imagem",
  gif: "imagem",
  mp4: "video",
  m4v: "video",
  webm: "video",
  mov: "video",
  pdf: "pdf",
};

/** O tipo do anexo pela extensão, ou `null` se não é aceito. */
export function tipoDoArquivo(nome: string): TipoDoAnexo | null {
  const ext = nome.includes(".") ? nome.split(".").pop()!.toLowerCase() : "";
  return EXTENSOES[ext] ?? null;
}

/** R-04 — a conferência no navegador, antes de enviar. */
export function erroDoArquivo(arquivo: {
  name: string;
  size: number;
}): string | null {
  const tipo = tipoDoArquivo(arquivo.name);
  if (!tipo) return "Formato não suportado. Use imagem, vídeo ou PDF.";
  if (arquivo.size > LIMITE_DO_ANEXO[tipo]) {
    return `Arquivo maior que o limite de ${LIMITE_DO_ANEXO[tipo] / MB} MB.`;
  }
  return null;
}

/** R-17 — a imagem fixada: PNG, JPG ou WEBP até 10 MB. */
export function erroDaImagemFixada(arquivo: {
  name: string;
  size: number;
}): string | null {
  const ext = arquivo.name.split(".").pop()?.toLowerCase() ?? "";
  if (!["png", "jpg", "jpeg", "webp"].includes(ext)) {
    return "Envie uma imagem (PNG, JPG ou WEBP).";
  }
  if (arquivo.size > 10 * MB) return "A imagem precisa ter até 10 MB.";
  return null;
}

export type ParteDoTexto =
  | { readonly tipo: "texto"; readonly valor: string }
  | { readonly tipo: "negrito"; readonly valor: string }
  | { readonly tipo: "link"; readonly valor: string; readonly href: string };

const LINK = /\b((?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]])/gi;

function comLinks(trecho: string, saida: ParteDoTexto[]) {
  let ultimo = 0;
  for (const m of trecho.matchAll(LINK)) {
    const inicio = m.index ?? 0;
    if (inicio > ultimo) {
      saida.push({ tipo: "texto", valor: trecho.slice(ultimo, inicio) });
    }
    const bruto = m[1]!;
    const href = /^https?:\/\//i.test(bruto) ? bruto : `https://${bruto}`;
    const letras = [...bruto];
    saida.push({
      tipo: "link",
      href,
      valor:
        letras.length > LIMITES.link
          ? `${letras.slice(0, LIMITES.link - 1).join("")}…`
          : bruto,
    });
    ultimo = inicio + bruto.length;
  }
  if (ultimo < trecho.length) {
    saida.push({ tipo: "texto", valor: trecho.slice(ultimo) });
  }
}

/**
 * R-03 — o texto em partes: `**negrito**` e links automáticos (encurtados a
 * 60 caracteres). Nada de HTML: a tela monta cada parte como texto.
 */
export function partesDoTexto(texto: string): ParteDoTexto[] {
  const saida: ParteDoTexto[] = [];
  const pedacos = texto.split(/\*\*([^*\n][^*]*?)\*\*/g);
  pedacos.forEach((p, i) => {
    if (p === "") return;
    if (i % 2 === 1) saida.push({ tipo: "negrito", valor: p });
    else comLinks(p, saida);
  });
  return saida;
}

/** R-09 — o texto cortado em 420 caracteres, com reticências. */
export function textoCortado(
  texto: string,
  limite: number = LIMITES.corte,
): { readonly texto: string; readonly cortado: boolean } {
  const letras = [...texto];
  if (letras.length <= limite) return { texto, cortado: false };
  return {
    texto: `${letras.slice(0, limite).join("").trimEnd()}…`,
    cortado: true,
  };
}

const DIA_DA_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

/** Partes de São Paulo (UTC−3) de um instante. */
function emSaoPaulo(iso: string) {
  const d = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000);
  return {
    ano: d.getUTCFullYear(),
    mes: d.getUTCMonth(),
    dia: d.getUTCDate(),
    semana: d.getUTCDay(),
    hora: String(d.getUTCHours()).padStart(2, "0"),
    minuto: String(d.getUTCMinutes()).padStart(2, "0"),
  };
}

export function horaDe(iso: string): string {
  const p = emSaoPaulo(iso);
  return `${p.hora}:${p.minuto}`;
}

/** "2 dez" e o dia da semana, para o bloco de data do evento. */
export function diaDoEvento(iso: string): {
  readonly dia: string;
  readonly mes: string;
  readonly semana: string;
} {
  const p = emSaoPaulo(iso);
  return {
    dia: String(p.dia),
    mes: MESES[p.mes]!,
    semana: DIA_DA_SEMANA[p.semana]!,
  };
}

/** R-10 — "Qua · 10:00 – 11:00" (ou só o início, sem término). */
export function horarioDoEvento(e: Pick<EventoDaPublicacao, "inicio" | "fim">) {
  const { semana } = diaDoEvento(e.inicio);
  return e.fim
    ? `${semana} · ${horaDe(e.inicio)} – ${horaDe(e.fim)}`
    : `${semana} · ${horaDe(e.inicio)}`;
}

/** Onde: o local, ou "Online · detalhe". */
export function localDoEvento(
  e: Pick<EventoDaPublicacao, "formato" | "local">,
): string {
  if (e.formato === "online") return e.local ? `Online · ${e.local}` : "Online";
  return e.local ?? "Local a definir";
}

/** R-09 — "agora", "há 5 min", "há 2 h", "ontem" ou "2 de dez". */
export function quandoFoiPublicado(
  iso: string,
  agora: Date = new Date(),
): string {
  const ms = agora.getTime() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `há ${horas} h`;
  const p = emSaoPaulo(iso);
  const h = emSaoPaulo(agora.toISOString());
  const ontem = emSaoPaulo(new Date(agora.getTime() - 86400000).toISOString());
  if (p.ano === ontem.ano && p.mes === ontem.mes && p.dia === ontem.dia) {
    return "ontem";
  }
  return p.ano === h.ano
    ? `${p.dia} de ${MESES[p.mes]}`
    : `${p.dia} de ${MESES[p.mes]} de ${p.ano}`;
}

/** R-14 — "Você", "Você e mais 2", "3 curtidas". */
export function rotuloDasCurtidas(total: number, euCurti: boolean): string {
  if (total === 0) return "";
  if (euCurti) return total === 1 ? "Você" : `Você e mais ${total - 1}`;
  return plural(total, "curtida", "curtidas");
}

/** R-11 — "encerra hoje / amanhã / em N dias" (ou nada). */
export function prazoDaEnquete(
  encerraEm: string | null,
  encerrada: boolean,
  agora: Date = new Date(),
): string | null {
  if (encerrada) return "Enquete encerrada";
  if (!encerraEm) return null;
  const dias = Math.ceil(
    (new Date(encerraEm).getTime() - agora.getTime()) / 86400000,
  );
  if (dias <= 0) return "encerra hoje";
  if (dias === 1) return "encerra amanhã";
  return `encerra em ${dias} dias`;
}

export function percentual(votos: number, total: number): number {
  return total > 0 ? Math.round((votos / total) * 100) : 0;
}

export const ROTULO_DA_PRESENCA: Readonly<Record<RespostaDePresenca, string>> =
  {
    vou: "Vou participar",
    talvez: "Talvez",
    nao_vou: "Não vou",
  };

export const ROTULO_DO_TIPO: Readonly<Record<TipoDaPublicacao, string>> = {
  comunicado: "Comunicado",
  evento: "Evento",
  enquete: "Enquete",
};

/** R-08 — vazio por filtro (RH e colaborador). */
export function vazioDoFiltro(
  tipo: TipoDaPublicacao | null,
  rh: boolean,
): { readonly titulo: string; readonly texto: string } {
  const titulo =
    tipo === "evento"
      ? "Nenhum evento ainda"
      : tipo === "enquete"
        ? "Nenhuma enquete ainda"
        : "Ainda não há comunicados";
  if (rh) {
    const texto =
      tipo === "evento"
        ? "Quando você publicar um evento, ele aparece aqui."
        : tipo === "enquete"
          ? "Quando você publicar uma enquete, ela aparece aqui."
          : "Quando você publicar um aviso, ele aparece aqui.";
    return { titulo, texto };
  }
  const texto =
    tipo === "evento"
      ? "Quando o RH publicar um evento, ele aparece aqui."
      : tipo === "enquete"
        ? "Quando o RH publicar uma enquete, ela aparece aqui."
        : "Quando o RH publicar um aviso, enquete ou evento, ele aparece aqui.";
  return { titulo, texto };
}

export interface RascunhoDoCompositor {
  tipo: TipoDaPublicacao;
  titulo: string;
  texto: string;
  temAnexo: boolean;
  enviandoAnexo: boolean;
  nome: string;
  data: string;
  inicio: string;
  pergunta: string;
  opcoes: string[];
}

/** R-02 — por que o Publicar está desligado (ou `null`, se pode publicar). */
export function motivoParaNaoPublicar(r: RascunhoDoCompositor): string | null {
  if (r.enviandoAnexo) return "Espere o arquivo terminar de enviar.";
  const tamanho = (s: string) => [...s].length;
  if (tamanho(r.texto) > LIMITES.texto) {
    return `O texto passa de ${LIMITES.texto} caracteres.`;
  }
  if (r.tipo === "comunicado") {
    if (!r.texto.trim() && !r.temAnexo) {
      return "Escreva o comunicado ou anexe um arquivo.";
    }
    return null;
  }
  if (r.tipo === "evento") {
    if (!r.nome.trim()) return "Dê um nome ao evento.";
    if (!r.data || !r.inicio) return "Informe a data e o horário do evento.";
    return null;
  }
  if (!r.pergunta.trim()) return "Escreva a pergunta da enquete.";
  if (r.opcoes.filter((o) => o.trim() !== "").length < LIMITES.opcoesMinimo) {
    return "Preencha pelo menos 2 opções.";
  }
  return null;
}

const MENSAGENS: Readonly<Record<string, string>> = {
  mural_sem_conteudo: "Escreva o comunicado ou anexe um arquivo.",
  mural_texto_longo: "O texto passa de 5000 caracteres.",
  mural_titulo_longo: "O título passa de 120 caracteres.",
  mural_evento_sem_nome: "Dê um nome ao evento.",
  mural_evento_sem_data: "Informe a data e o horário do evento.",
  mural_evento_limite: "Limite de eventos futuros atingido.",
  mural_enquete_sem_pergunta: "Escreva a pergunta da enquete.",
  mural_enquete_poucas_opcoes: "Preencha pelo menos 2 opções.",
  mural_enquete_opcoes_demais: "A enquete aceita até 7 opções.",
  mural_enquete_encerrada: "Esta enquete já foi encerrada.",
  mural_evento_aconteceu: "Este evento já aconteceu.",
  mural_comentario_longo: "O comentário passa de 1000 caracteres.",
  mural_comentario_vazio: "Escreva o comentário.",
  mural_link_invalido: "Link inválido. Exemplo: suaempresa.com.br/vagas",
  mural_anexo_formato_invalido:
    "Formato não suportado. Use imagem, vídeo ou PDF.",
  mural_anexo_grande_demais: "O arquivo passa do limite do tipo.",
  mural_anexo_reprovado_antivirus:
    "O antivírus recusou este arquivo. Envie outro.",
  mural_anexo_verificacao_indisponivel:
    "O antivírus não respondeu agora. Tente de novo em instantes.",
  mural_anexo_armazenamento_indisponivel:
    "Não foi possível guardar o arquivo agora. Tente de novo.",
  mural_anexo_indisponivel: "O anexo não está mais disponível. Envie de novo.",
};

/** A mensagem do erro do servidor (ou a de reserva). */
export function mensagemDoErro(
  erro: unknown,
  reserva: string,
  /** V-23 — o tipo do arquivo enviado, para dizer o limite dele. */
  tipoDoAnexo?: TipoDoAnexo,
): string {
  const e = erro as { codigo?: unknown; status?: unknown };
  if (e && e.status === 401) {
    return "Sessão expirada. Entre novamente para enviar.";
  }
  if (e && e.status === 0) return "Falha de conexão durante o envio.";
  if (
    (e && e.status === 413) ||
    (e && e.codigo === "mural_anexo_grande_demais")
  ) {
    return tipoDoAnexo
      ? `Arquivo maior que o limite de ${LIMITE_DO_ANEXO[tipoDoAnexo] / MB} MB.`
      : "O arquivo passa do limite do tipo.";
  }
  return (typeof e?.codigo === "string" && MENSAGENS[e.codigo]) || reserva;
}

/**
 * V-21 — aniversariantes: só os dos próximos 30 dias (contando hoje), até
 * 4, na ordem do calendário a partir de hoje (dezembro antes de janeiro).
 */
export function proximosAniversariantes<T extends { mesDia: string }>(
  lista: readonly T[],
  hoje: string,
): T[] {
  const base = Date.parse(`${hoje}T00:00:00Z`);
  const ano = Number(hoje.slice(0, 4));
  const dias = (mesDia: string) => {
    let d = Date.parse(`${ano}-${mesDia}T00:00:00Z`);
    if (Number.isNaN(d)) return Infinity;
    if (d < base) d = Date.parse(`${ano + 1}-${mesDia}T00:00:00Z`);
    return Math.round((d - base) / 86400000);
  };
  return lista
    .map((p) => ({ p, d: dias(p.mesDia) }))
    .filter((x) => x.d <= 30)
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map((x) => x.p);
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes >= MB) return `${(bytes / MB).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
