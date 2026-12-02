/**
 * T224 — a situação de cada pessoa no Portal, como o RH a vê (lista do
 * Portal e faixa da ficha). Rótulo e variante do `StatusBadge`.
 */
import { iniciaisDe as iniciaisDoNome } from "../pessoas/iniciais";
import type { StatusVariant } from "../../components";
import type { SituacaoNoPortal } from "../../api/portalClient";

export const SITUACAO_NO_PORTAL: Readonly<
  Record<SituacaoNoPortal, { rotulo: string; variante: StatusVariant }>
> = {
  no_portal: { rotulo: "No Portal", variante: "success" },
  convidado: { rotulo: "Convidado", variante: "info" },
  expirado: { rotulo: "Convite vencido", variante: "warning" },
  nao_convidado: { rotulo: "Não convidado", variante: "neutral" },
  sem_email: { rotulo: "Sem e-mail", variante: "danger" },
  outra_conta: { rotulo: "Acessa por outra conta", variante: "neutral" },
};

/** Pode receber o convite agora (com e-mail e sem conta). */
export function podeConvidar(s: SituacaoNoPortal): boolean {
  return s === "nao_convidado" || s === "convidado" || s === "expirado";
}

/** Pronto para o primeiro envio (ou para um novo, com o link vencido). */
export function pronto(s: SituacaoNoPortal): boolean {
  return s === "nao_convidado" || s === "expirado";
}

/**
 * "Ana Maria Souza" → "AS"; "Teste T209 Alfa Aprendiz 03" → "TA". A função
 * comum do sistema: só letras contam (número e pontuação ficam fora).
 */
export function iniciaisDe(nome: string): string {
  return iniciaisDoNome(nome) || "?";
}

export function primeiroNomeDe(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}
