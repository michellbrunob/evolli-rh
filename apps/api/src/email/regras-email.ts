/**
 * T221 — as regras puras do e-mail do sistema (D3, D4, R-01, R-02, R-03).
 * Sem banco e sem rede: a fila (`FilaDeEmail`) só aplica o que está aqui.
 */

export type CategoriaDeEmail =
  "senha" | "teste" | "convite" | "lembrete" | "aviso";

export type SituacaoDoEmail =
  | "pendente"
  | "enviando"
  | "enviado"
  | "falhou"
  | "bloqueado_teste"
  | "expirado";

/** Situações finais: o conteúdo é apagado e a origem é avisada. */
export const SITUACOES_FINAIS: readonly SituacaoDoEmail[] = [
  "enviado",
  "falhou",
  "bloqueado_teste",
  "expirado",
];

/**
 * D4 — prioridade (menor sai antes): recuperação de senha (e o e-mail de
 * teste da Administração do Sistema, que alguém está esperando na tela) →
 * convites → lembretes e avisos.
 */
export function prioridadeDe(categoria: CategoriaDeEmail): number {
  switch (categoria) {
    case "senha":
    case "teste":
      return 0;
    case "convite":
      return 1;
    case "lembrete":
    case "aviso":
      return 2;
  }
}

/** D4 — limite padrão de envios em qualquer janela contínua de 24 h. */
export const LIMITE_24H_PADRAO = 100;
export const JANELA_MS = 24 * 60 * 60 * 1000;

/** R-02 — quantos ainda cabem na janela contínua de 24 h. */
export function vagasNaJanela(
  enviadosNaJanela: number,
  limite: number,
): number {
  return Math.max(0, limite - enviadosNaJanela);
}

/** O instante em que começa a janela de 24 h que termina em `agora`. */
export function inicioDaJanela(agora: Date): Date {
  return new Date(agora.getTime() - JANELA_MS);
}

/**
 * D4 — a ordem de saída: prioridade e, empatada, quem entrou primeiro (o id
 * desempata, para a ordem ser sempre a mesma).
 */
export function ordemDeSaida<
  T extends { prioridade: number; criadoEm: Date; id: string },
>(itens: readonly T[]): T[] {
  return [...itens].sort(
    (a, b) =>
      a.prioridade - b.prioridade ||
      a.criadoEm.getTime() - b.criadoEm.getTime() ||
      a.id.localeCompare(b.id),
  );
}

/** Formato mínimo de endereço (o servidor SMTP faz a conferência final). */
const ENDERECO = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

export function enderecoValido(valor: string): boolean {
  return valor.length <= 320 && ENDERECO.test(valor);
}

export function normalizarEndereco(valor: string): string {
  return valor.trim().toLowerCase();
}

/**
 * Lê a lista permitida (separada por vírgula, ponto e vírgula, espaço ou
 * quebra de linha). Cada item é um endereço (`ana@example.com`) ou um
 * domínio inteiro (`@example.com`).
 */
export function lerListaPermitida(bruta: string | undefined | null): string[] {
  if (!bruta) return [];
  return [
    ...new Set(
      bruta
        .split(/[\s,;]+/)
        .map(normalizarEndereco)
        .filter((x) => x !== ""),
    ),
  ];
}

export function itemDaListaValido(item: string): boolean {
  if (item.startsWith("@")) return enderecoValido(`x${item}`);
  return enderecoValido(item);
}

/**
 * D3/R-03 — o destino pode receber? Em produção, sempre. Fora dela, só os
 * endereços (ou domínios) da lista permitida; lista vazia = ninguém.
 */
export function destinoPermitido(
  destinatario: string,
  lista: readonly string[],
  producao: boolean,
): boolean {
  if (producao) return true;
  const alvo = normalizarEndereco(destinatario);
  const dominio = alvo.slice(alvo.lastIndexOf("@"));
  return lista.some((item) =>
    item.startsWith("@") ? item === dominio : item === alvo,
  );
}

/** R-01 — quantas tentativas um envio tem antes de ficar como "falhou". */
export const MAXIMO_DE_TENTATIVAS = 5;

/** R-01 — a espera antes da tentativa seguinte, crescente (1, 5, 15, 60 min). */
const ESPERAS_MIN = [1, 5, 15, 60];

export function esperaDepoisDaFalha(tentativasFeitas: number): number {
  const i = Math.min(Math.max(tentativasFeitas, 1), ESPERAS_MIN.length) - 1;
  return ESPERAS_MIN[i]! * 60 * 1000;
}

/** Depois de uma falha: tenta de novo (e quando) ou desiste. */
export function depoisDaFalha(
  tentativasFeitas: number,
  agora: Date,
): { situacao: "pendente"; proximaTentativaEm: Date } | { situacao: "falhou" } {
  if (tentativasFeitas >= MAXIMO_DE_TENTATIVAS) return { situacao: "falhou" };
  return {
    situacao: "pendente",
    proximaTentativaEm: new Date(
      agora.getTime() + esperaDepoisDaFalha(tentativasFeitas),
    ),
  };
}

/** Um envio "enviando" há mais que isto ficou preso (queda no meio). */
export const ENVIANDO_PRESO_MS = 10 * 60 * 1000;

/** Segurança da conexão SMTP. */
export type SegurancaSmtp = "ssl" | "starttls" | "nenhuma";

export const SEGURANCAS: readonly SegurancaSmtp[] = [
  "ssl",
  "starttls",
  "nenhuma",
];

/** Porta 465 = SSL direto; as demais, STARTTLS (o padrão das variáveis). */
export function segurancaPadrao(porta: number): SegurancaSmtp {
  return porta === 465 ? "ssl" : "starttls";
}

/** O código técnico do erro do SMTP, sem mensagem (que pode ter endereço). */
export function codigoDoErro(e: unknown): string {
  const bruto =
    e && typeof e === "object"
      ? ((e as { code?: unknown }).code ??
        (e as { responseCode?: unknown }).responseCode)
      : undefined;
  if (typeof bruto === "string" && /^[A-Z0-9_]{1,40}$/.test(bruto)) {
    return bruto;
  }
  if (typeof bruto === "number" && Number.isInteger(bruto)) {
    return `SMTP_${bruto}`;
  }
  return "ERRO_DESCONHECIDO";
}

/**
 * T226 — D8/R-12: a janela do aviso agrupado (ex.: comentários da 1:1 ao
 * gestor). O primeiro evento abre a janela; os seguintes, até o fim dela,
 * entram no mesmo e-mail, que sai no fim da janela.
 */
export const JANELA_DE_AGRUPAMENTO_MS = 30 * 60 * 1000;

/** Quando sai o e-mail agrupado aberto em `inicio`. */
export function fimDaJanelaDeAgrupamento(
  inicio: Date,
  janelaMs: number = JANELA_DE_AGRUPAMENTO_MS,
): Date {
  return new Date(inicio.getTime() + janelaMs);
}

/**
 * O evento de `agora` ainda entra no e-mail agrupado que sai em `saiEm`?
 * Só enquanto a janela está aberta (antes do envio).
 */
export function cabeNaJanela(saiEm: Date, agora: Date): boolean {
  return agora.getTime() < saiEm.getTime();
}
