import type {
  IdentificacaoPesquisa,
  ModeloPesquisa,
  StatusPesquisa,
} from "@prisma/client";
import { motivoIndisponivel } from "../pesquisas/regras-pesquisa";

/**
 * T231 — R-17 (D-41, D-42): regras puras do envio de pesquisa ao candidato.
 *
 * - Servem só pesquisas ativas, publicadas, identificadas e de um modelo que
 *   faça sentido fora da empresa (as avaliações 90°/180° e o onboarding são
 *   sobre colaboradores).
 * - Só recebe quem está no processo (nem reprovado, nem contratado) e tem
 *   CPF para confirmar a identidade.
 * - A confirmação do CPF aceita 5 erros a cada 15 minutos por envio.
 */

export const MODELOS_FORA_DO_CANDIDATO: readonly ModeloPesquisa[] = [
  "avaliacao90",
  "avaliacao180",
  "onboarding",
];
export const TENTATIVAS_DO_CANDIDATO = 5;
export const JANELA_DO_CANDIDATO_MS = 15 * 60 * 1000;
/** O passe dura o bastante para responder com calma (uso único). */
export const VALIDADE_DO_PASSE_DO_CANDIDATO_MS = 12 * 60 * 60 * 1000;
export const LIMITE_DO_ENVIO = 200;

export interface PesquisaParaCandidato {
  readonly modelo: ModeloPesquisa;
  readonly identificacao: IdentificacaoPesquisa;
  readonly status: StatusPesquisa;
  readonly encerraEm: Date | null;
  readonly publicadaEm: Date | null;
  readonly excluidaEm: Date | null;
}

export function pesquisaServeAoCandidato(
  p: PesquisaParaCandidato,
  agora: Date,
): boolean {
  return (
    p.excluidaEm === null &&
    p.publicadaEm !== null &&
    p.identificacao === "identificada" &&
    !MODELOS_FORA_DO_CANDIDATO.includes(p.modelo) &&
    motivoIndisponivel(p.status, p.encerraEm, agora) === null
  );
}

export type DestinoDoEnvio =
  "enviar" | "ja_tinha" | "sem_cpf" | "fora_do_processo";

export function destinoDoEnvio(
  c: {
    readonly etapa: string;
    readonly colaboradorId: string | null;
    readonly cpf: string | null;
  },
  jaTinha: boolean,
): DestinoDoEnvio {
  if (jaTinha) return "ja_tinha";
  if (c.etapa === "reprovados" || c.colaboradorId !== null)
    return "fora_do_processo";
  if (!c.cpf) return "sem_cpf";
  return "enviar";
}

/** Bloqueado: 5 erros dentro da janela de 15 minutos. */
export function tentativasEsgotadas(
  tentativas: number,
  tentativaEm: Date | null,
  agora: Date,
): boolean {
  return (
    tentativas >= TENTATIVAS_DO_CANDIDATO &&
    tentativaEm !== null &&
    agora.getTime() - tentativaEm.getTime() < JANELA_DO_CANDIDATO_MS
  );
}

/** Um erro a mais: fora da janela, a contagem recomeça. */
export function proximoErro(
  tentativas: number,
  tentativaEm: Date | null,
  agora: Date,
): { tentativas: number; tentativaEm: Date } {
  const dentro =
    tentativaEm !== null &&
    agora.getTime() - tentativaEm.getTime() < JANELA_DO_CANDIDATO_MS;
  return { tentativas: dentro ? tentativas + 1 : 1, tentativaEm: agora };
}
