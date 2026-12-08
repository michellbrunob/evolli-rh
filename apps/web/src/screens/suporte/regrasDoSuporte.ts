/**
 * T238 — regras de exibição do Suporte (docs/decisions/t238-suporte.md):
 * situações, abas, busca, separadores de data e o recorte da conversa.
 * Puras: o "agora" vem de fora.
 */
import type {
  MensagemDoChamado,
  ResumoDoChamado,
  SituacaoDoChamado,
} from "../../api/suporteClient";
import type { StatusVariant } from "../../components/StatusBadge";
import { diaCivilDeHoje } from "../../format/data";

/** R-178 — nome e tom de cada situação. */
export const SITUACAO: Readonly<
  Record<
    SituacaoDoChamado,
    { readonly rotulo: string; readonly tom: StatusVariant }
  >
> = {
  recebido: { rotulo: "Recebido", tom: "neutral" },
  com_a_equipe: { rotulo: "Com a equipe de suporte", tom: "neutral" },
  em_correcao: { rotulo: "Em correção", tom: "info" },
  aguardando_usuario: { rotulo: "Aguardando sua resposta", tom: "warning" },
  resolvido: { rotulo: "Resolvido", tom: "success" },
  encerrado: { rotulo: "Encerrado", tom: "neutral" },
};

/** R-191 — o rótulo da situação visto pela equipe (sem "sua"). */
export function rotuloDaSituacao(
  s: SituacaoDoChamado,
  equipe: boolean,
): string {
  if (equipe && s === "aguardando_usuario") return "Aguardando resposta";
  return SITUACAO[s].rotulo;
}

/** R-191 — as situações que a equipe pode escolher. */
export const SITUACOES_DA_EQUIPE: readonly SituacaoDoChamado[] = [
  "com_a_equipe",
  "em_correcao",
  "aguardando_usuario",
  "resolvido",
  "encerrado",
];

export type AbaDoSuporte = "andamento" | "resolvidos" | "todos";

export const concluido = (s: SituacaoDoChamado) =>
  s === "resolvido" || s === "encerrado";

/** R-176 — o que cada aba mostra. */
export function naAba(c: ResumoDoChamado, aba: AbaDoSuporte): boolean {
  if (aba === "todos") return true;
  return aba === "resolvidos" ? concluido(c.situacao) : !concluido(c.situacao);
}

export function contagens(
  lista: readonly ResumoDoChamado[],
): Readonly<Record<AbaDoSuporte, number>> {
  const resolvidos = lista.filter((c) => concluido(c.situacao)).length;
  return {
    andamento: lista.length - resolvidos,
    resolvidos,
    todos: lista.length,
  };
}

export function normalizarBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

/**
 * R-176/R-191 — número (com ou sem "#"), assunto ou relato; para a equipe
 * também solicitante e empresa. Sem acento nem maiúscula.
 */
export function casaComBusca(c: ResumoDoChamado, busca: string): boolean {
  const termo = normalizarBusca(busca);
  if (!termo) return true;
  const numero = termo.replace(/^#/, "");
  if (/^\d+$/.test(numero) && String(c.numero).startsWith(numero)) return true;
  return [c.assunto, c.relato, c.solicitante ?? "", c.empresa ?? ""].some((t) =>
    normalizarBusca(t).includes(termo),
  );
}

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function diaAnterior(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  const data = new Date(Date.UTC(a, m - 1, d - 1));
  return data.toISOString().slice(0, 10);
}

/** R-183 — "Hoje", "Ontem", "8 de dezembro" ou "8 de dezembro de 2025". */
export function separadorDeData(instante: string, agora: Date): string {
  const dia = diaCivilDeHoje(new Date(instante));
  const hoje = diaCivilDeHoje(agora);
  if (dia === hoje) return "Hoje";
  if (dia === diaAnterior(hoje)) return "Ontem";
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  const base = `${d} de ${MESES[m - 1]}`;
  return dia.slice(0, 4) === hoje.slice(0, 4) ? base : `${base} de ${a}`;
}

/** O horário "hh:mm" de um instante, no fuso de negócio. */
export function horaDoInstante(instante: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(instante));
}

/**
 * R-183 — com mais de 6 mensagens, a primeira e as 4 últimas; o resto fica
 * atrás de "Mostrar N mensagens anteriores".
 */
export function recorteDaConversa(
  mensagens: readonly MensagemDoChamado[],
  expandida: boolean,
): {
  readonly inicio: readonly MensagemDoChamado[];
  readonly ocultas: number;
  readonly fim: readonly MensagemDoChamado[];
} {
  if (expandida || mensagens.length <= 6) {
    return { inicio: mensagens, ocultas: 0, fim: [] };
  }
  return {
    inicio: mensagens.slice(0, 1),
    ocultas: mensagens.length - 5,
    fim: mensagens.slice(-4),
  };
}

/** R-188 — as cinco notas, da pior para a melhor. */
export const NOTAS = [
  { nota: 1, rotulo: "Péssimo" },
  { nota: 2, rotulo: "Ruim" },
  { nota: 3, rotulo: "Regular" },
  { nota: 4, rotulo: "Bom" },
  { nota: 5, rotulo: "Excelente" },
] as const;

export function rotuloDaNota(nota: number | null): string | null {
  return NOTAS.find((n) => n.nota === nota)?.rotulo ?? null;
}

/** Tamanho legível ("820 KB", "1,4 MB"). */
export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  })} MB`;
}

/** Mensagens fixas das recusas do servidor (nunca o valor enviado). */
export const MENSAGEM_DO_CAMPO: Readonly<Record<string, string>> = {
  tipo_obrigatorio: "Escolha o tipo do chamado.",
  area_obrigatoria: "Escolha a área do sistema.",
  relato_curto: "Conte com pelo menos 10 caracteres.",
  relato_longo: "O relato passou de 2.000 caracteres.",
  relato_obrigatorio: "Conte o que aconteceu.",
  telefone_invalido: "Telefone com DDD, 10 ou 11 dígitos.",
  anexos_demais: "No máximo 5 arquivos.",
  anexos_invalidos: "Um dos arquivos não pôde ser usado. Envie de novo.",
  texto_obrigatorio: "Escreva a mensagem ou anexe um arquivo.",
  texto_longo: "A mensagem passou de 5.000 caracteres.",
  comentario_longo: "O comentário passou de 1.000 caracteres.",
  situacao_invalida: "Escolha uma situação válida.",
  nota_invalida: "Escolha uma nota de 1 a 5.",
};

export const MENSAGEM_DO_ANEXO: Readonly<Record<string, string>> = {
  anexo_vazio: "O arquivo está vazio.",
  anexo_grande_demais: "O arquivo passa de 10 MB.",
  anexo_formato_invalido:
    "Formato não aceito. Use imagem, PDF, planilha ou documento.",
  anexo_malformado: "O arquivo parece corrompido.",
  anexo_com_macro: "Arquivos com macro não são aceitos.",
  anexo_reprovado_antivirus: "O arquivo foi recusado na verificação.",
};
