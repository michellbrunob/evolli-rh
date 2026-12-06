import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";
import { ApiError } from "./colaboradoresClient";

const BASE = "/v1/organograma";

/**
 * T230 — o organograma da empresa ativa: quem tem vínculo ativo e não está
 * desativado, com o gestor direto do contrato (só quando ele também está no
 * organograma), a posição manual do cartão e o selo de gestor.
 */
export interface PessoaDoOrganogramaApi {
  id: string;
  nome: string;
  cargo: string | null;
  departamento: string | null;
  foto: { versao: number } | null;
  gestorId: string | null;
  /** `null` = layout automático. */
  posicao: { x: number; y: number } | null;
  ocultarSeloGestor: boolean;
}

export interface OrganogramaApi {
  /** `null` = master técnico sem empresa ativa. */
  empresaId: string | null;
  pessoas: PessoaDoOrganogramaApi[];
  /** Pessoas cujo gestor gravado está fora do organograma (saiu, inativo). */
  gestorForaDoOrganograma: number;
}

async function enviar<T>(
  metodo: "GET" | "PUT" | "POST",
  url: string,
  corpo?: unknown,
): Promise<T> {
  const token = metodo === "GET" ? null : await tokenCsrfParaGravacao();
  const res = await fetch(url, {
    method: metodo,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(token !== null ? { "x-csrf-token": token } : {}),
      ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
  });
  if (res.status === 401) clearCsrfToken();
  if (token !== null) await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    const erro: unknown = await res.json().catch(() => ({}));
    throw new ApiError(res.status, "Erro na requisição.", erro);
  }
  return res.json() as Promise<T>;
}

const daPessoa = (colaboradorId: string, trecho: string) =>
  `${BASE}/${encodeURIComponent(colaboradorId)}/${trecho}`;

export function consultarOrganograma(): Promise<OrganogramaApi> {
  return enviar("GET", BASE);
}

/** `null` deixa a pessoa sem gestor (topo da hierarquia). */
export function definirGestorNoOrganograma(
  colaboradorId: string,
  gestorId: string | null,
): Promise<{ colaboradorId: string; gestorId: string | null }> {
  return enviar("PUT", daPessoa(colaboradorId, "gestor"), { gestorId });
}

export function definirPosicaoNoOrganograma(
  colaboradorId: string,
  posicao: { x: number; y: number },
): Promise<unknown> {
  return enviar("PUT", daPessoa(colaboradorId, "posicao"), posicao);
}

export function definirSeloGestorNoOrganograma(
  colaboradorId: string,
  ocultar: boolean,
): Promise<unknown> {
  return enviar("PUT", daPessoa(colaboradorId, "selo-gestor"), { ocultar });
}

export function reorganizarOrganograma(): Promise<{ posicoes: number }> {
  return enviar("POST", `${BASE}/reorganizar`);
}

/**
 * T230 — a importação localiza o gestor pelo CPF (só dígitos ou com
 * máscara): o id de quem pode ser gestor na empresa ativa, ou `null`. O CPF
 * vai no corpo, nunca na URL.
 */
export async function localizarGestorPorCpf(
  cpf: string,
): Promise<string | null> {
  const r = await enviar<{ colaboradorId: string | null }>(
    "POST",
    `${BASE}/gestor-por-cpf`,
    { cpf },
  );
  return r.colaboradorId;
}

/** O motivo da recusa do gestor (422), quando houver. */
export function motivoDaRecusaDoGestor(
  erro: unknown,
): "indisponivel" | "ciclo" | null {
  if (!(erro instanceof ApiError) || erro.status !== 422) return null;
  const motivo = erro.erros?.find((e) => e.campo === "gestorId")?.motivo;
  return motivo === "ciclo" || motivo === "indisponivel" ? motivo : null;
}

/** As funções do organograma, injetáveis (os testes trocam por dublês). */
export interface ServicoDoOrganograma {
  consultar: typeof consultarOrganograma;
  definirGestor: typeof definirGestorNoOrganograma;
  definirPosicao: typeof definirPosicaoNoOrganograma;
  definirSeloGestor: typeof definirSeloGestorNoOrganograma;
  reorganizar: typeof reorganizarOrganograma;
}

export const servicoDoOrganogramaDoServidor: ServicoDoOrganograma = {
  consultar: consultarOrganograma,
  definirGestor: definirGestorNoOrganograma,
  definirPosicao: definirPosicaoNoOrganograma,
  definirSeloGestor: definirSeloGestorNoOrganograma,
  reorganizar: reorganizarOrganograma,
};
