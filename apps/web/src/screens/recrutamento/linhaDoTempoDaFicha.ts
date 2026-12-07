/**
 * T232 — R-15: as regras puras da ficha do candidato. A linha do tempo
 * mistura anotações e atividade (etapas, pesquisas, dados e e-mails), com o
 * filtro Tudo / Anotações / Atividade; "Quem participa"; a etapa seguinte do
 * botão "Mover para"; a seção aberta pela URL; e a conferência do nome na
 * exclusão pela LGPD.
 */
import type {
  AnotacaoDoTalento,
  EmailDaCandidatura,
  Etapa,
  EventoDaCandidatura,
} from "../../api/recrutamentoClient";
import { formatarDiaDoInstante, formatarInstante } from "../../format/data";
import { NOME_DA_ETAPA, semAcento } from "./regrasDoRecrutamento";
import type { AbaDaFicha } from "./rotasDeRecrutamento";

export type FiltroDaLinhaDoTempo = "tudo" | "anotacoes" | "atividade";

export type ItemDaLinhaDoTempo =
  | {
      readonly tipo: "anotacao";
      readonly em: string;
      readonly anotacao: AnotacaoDoTalento;
    }
  | {
      readonly tipo: "evento";
      readonly em: string;
      readonly evento: EventoDaCandidatura;
    }
  | {
      readonly tipo: "email";
      readonly em: string;
      readonly email: EmailDaCandidatura;
    };

/** A linha do tempo da vaga, do mais novo ao mais antigo. */
export function linhaDoTempo(
  anotacoes: readonly AnotacaoDoTalento[],
  eventos: readonly EventoDaCandidatura[],
  emails: readonly EmailDaCandidatura[],
  filtro: FiltroDaLinhaDoTempo,
): ItemDaLinhaDoTempo[] {
  const itens: ItemDaLinhaDoTempo[] = [];
  if (filtro !== "atividade")
    for (const a of anotacoes)
      itens.push({ tipo: "anotacao", em: a.criadoEm, anotacao: a });
  if (filtro !== "anotacoes") {
    for (const e of eventos)
      itens.push({ tipo: "evento", em: e.criadoEm, evento: e });
    for (const m of emails) itens.push({ tipo: "email", em: m.em, email: m });
  }
  return itens.sort((a, b) => b.em.localeCompare(a.em));
}

/** O texto de um evento da candidatura (o motivo só para o RH). */
export function textoDoEvento(
  e: EventoDaCandidatura,
  origem: string,
  motivo?: string | null,
): string {
  const etapa = (x: Etapa | null) => (x ? NOME_DA_ETAPA[x] : "—");
  switch (e.tipo) {
    case "inscricao":
      return `Inscrição pelo ${origem}`;
    case "mudanca_etapa":
      return `Passou de ${etapa(e.etapaDe)} para ${etapa(e.etapaPara)}`;
    case "reprovacao":
      return motivo
        ? `Reprovação registrada: ${motivo}`
        : "Reprovação registrada";
    case "reprovacao_desfeita":
      return `Reprovação desfeita${e.etapaPara ? `: voltou para ${NOME_DA_ETAPA[e.etapaPara]}` : ""}`;
    case "contratacao":
      return "Contratado pela Nova admissão";
    case "dados_corrigidos":
      return "Dados corrigidos pelo RH";
    case "curriculo_trocado":
      return "Currículo trocado";
    case "pesquisa_enviada":
      return "Pesquisa enviada por e-mail";
    case "pesquisa_respondida":
      return "Pesquisa respondida";
  }
}

export const TIPO_DO_EMAIL: Readonly<
  Record<EmailDaCandidatura["tipo"], string>
> = {
  confirmacao: "E-mail de confirmação da candidatura",
  reprovacao: "E-mail de retorno da reprovação",
  encerramento: "E-mail de vaga encerrada",
};

export const SITUACAO_DO_EMAIL: Readonly<Record<string, string>> = {
  pendente: "na fila de envio",
  enviando: "enviando",
  enviado: "enviado",
  falhou: "não chegou",
  descartado: "não enviado",
};

export function textoDoEmail(m: EmailDaCandidatura): string {
  return `${TIPO_DO_EMAIL[m.tipo]}: ${SITUACAO_DO_EMAIL[m.situacao] ?? m.situacao}`;
}

/** O selo do e-mail de retorno no painel da reprovação. */
export function seloDoEmail(m: EmailDaCandidatura | undefined): {
  rotulo: string;
  variante: "success" | "danger" | "warning" | "neutral";
} {
  if (!m) return { rotulo: "Não enviado", variante: "neutral" };
  if (m.situacao === "enviado")
    return { rotulo: "Enviado", variante: "success" };
  if (m.situacao === "falhou")
    return { rotulo: "Não chegou", variante: "danger" };
  if (m.situacao === "descartado")
    return { rotulo: "Não enviado", variante: "neutral" };
  return { rotulo: "Na fila", variante: "warning" };
}

/** "Quem participa": autores das anotações, de quem escreveu mais. */
export function participantes(
  anotacoes: readonly AnotacaoDoTalento[],
): { nome: string; anotacoes: number }[] {
  const n = new Map<string, number>();
  for (const a of anotacoes) {
    const nome = a.autorNome ?? "RH";
    n.set(nome, (n.get(nome) ?? 0) + 1);
  }
  return [...n.entries()]
    .map(([nome, anotacoes]) => ({ nome, anotacoes }))
    .sort((a, b) => b.anotacoes - a.anotacoes || a.nome.localeCompare(b.nome));
}

/** "hoje, 14:05" quando foi hoje; senão a data e a hora. */
export function quandoFoi(iso: string, agora: Date = new Date()): string {
  const completo = formatarInstante(iso);
  if (formatarDiaDoInstante(iso) === formatarDiaDoInstante(agora.toISOString()))
    return `hoje, ${completo.slice(-5)}`;
  return completo;
}

const ORDEM: readonly Etapa[] = [
  "inscritos",
  "triagem",
  "entrevista",
  "aprovados",
];

/** A etapa do botão "Mover para" (nenhuma depois de Aprovados ou Reprovados). */
export function etapaSeguinte(etapa: Etapa): Etapa | null {
  const i = ORDEM.indexOf(etapa);
  return i < 0 || i === ORDEM.length - 1 ? null : ORDEM[i + 1]!;
}

/** A seção que abre: a pedida na URL, se existe; senão a reprovação ou o roteiro. */
export function abaInicial(
  pedida: AbaDaFicha | null,
  reprovado: boolean,
): AbaDaFicha {
  if (pedida === "reprovacao") return reprovado ? "reprovacao" : "roteiro";
  if (pedida) return pedida;
  return reprovado ? "reprovacao" : "roteiro";
}

const limpo = (t: string) => semAcento(t.trim().replace(/\s+/g, " "));

/** LGPD: o nome digitado confere com o nome completo (sem acento nem caixa). */
export function nomeConfere(digitado: string, nome: string): boolean {
  const d = limpo(digitado);
  return d !== "" && d === limpo(nome);
}
