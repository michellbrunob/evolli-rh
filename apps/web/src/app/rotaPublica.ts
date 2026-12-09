/**
 * T216 — rotas públicas: abertas por link, sem login e FORA do shell
 * autenticado. Hoje só uma: `#/p/<token>` (responder pesquisa).
 *
 * A decisão acontece antes do portão de sessão (`AutenticacaoApp`): com rota
 * pública, o portão nem monta — nenhuma verificação de sessão, nenhum
 * `GET /v1/auth/csrf`, nenhuma tela de login.
 */

/**
 * `#/p/<token>` (barra final opcional; T216: `?rodada=N` do convite do
 * onboarding; T221: `c=<id>` do convite, só para contar o clique — D5) →
 * o token; qualquer outra → `null`.
 */
const ROTA =
  /^#\/p\/([^/?#]+)\/?(?:\?(?:rodada=(\d{1,2}))?(?:&?c=([0-9a-f-]{36}))?)?$/i;

/** T221 — o convite do link (`c=<id>`), para registrar o clique, ou `null`. */
export function conviteDaPesquisaPublica(hash: string): string | null {
  return ROTA.exec(hash)?.[3] ?? null;
}

/** T221 — R-05: a tela de redefinição de senha, aberta pelo link do e-mail. */
const ROTA_DA_REDEFINICAO =
  /^#\/redefinir-senha(?:\?token=([^&#]*)(&convite=1)?)?$/;

/** T226 — D6: o link é o convite de uma conta nova (criar a 1ª senha)? */
export function ehConviteDeConta(hash: string): boolean {
  return ROTA_DA_REDEFINICAO.exec(hash)?.[2] !== undefined;
}

export function ehRedefinicaoDeSenha(hash: string): boolean {
  return ROTA_DA_REDEFINICAO.test(hash);
}

/** O token do link de redefinição, ou `null`. */
export function tokenDaRedefinicao(hash: string): string | null {
  const t = ROTA_DA_REDEFINICAO.exec(hash)?.[1];
  if (!t) return null;
  try {
    return decodeURIComponent(t);
  } catch {
    return null;
  }
}

/** T216 — a rodada do convite do onboarding (`?rodada=30`), ou `null`. */
export function rodadaDaPesquisaPublica(hash: string): number | null {
  const casado = ROTA.exec(hash);
  return casado?.[2] ? Number(casado[2]) : null;
}

export function tokenDaPesquisaPublica(hash: string): string | null {
  const casado = ROTA.exec(hash);
  if (!casado) return null;
  try {
    const token = decodeURIComponent(casado[1]!).trim();
    return token === "" ? null : token;
  } catch {
    return null;
  }
}

/**
 * T238 — R-189: a avaliação do atendimento pelo link do e-mail
 * (`#/suporte/avaliar/<token>`), sem login. Outro endereço → `null`.
 */
export function tokenDaAvaliacao(hash: string): string | null {
  const m = /^#\/suporte\/avaliar\/([A-Za-z0-9_-]{20,100})\/?$/.exec(hash);
  return m ? m[1]! : null;
}

/**
 * T224 — telas públicas do Portal do colaborador: a ativação pelo link do
 * convite (`#/portal/ativar?token=...`) e o "Primeiro acesso"
 * (`#/portal/primeiro-acesso`). O token fica no fragmento, que o navegador
 * não manda ao servidor.
 */
const ROTA_DA_ATIVACAO = /^#\/portal\/ativar(?:\?token=([^&#]*))?$/;
const ROTA_DO_PRIMEIRO_ACESSO = /^#\/portal\/primeiro-acesso\/?$/;

export type TelaPublicaDoPortal = "ativar" | "primeiro-acesso";

export function telaPublicaDoPortal(hash: string): TelaPublicaDoPortal | null {
  if (ROTA_DA_ATIVACAO.test(hash)) return "ativar";
  if (ROTA_DO_PRIMEIRO_ACESSO.test(hash)) return "primeiro-acesso";
  return null;
}

/** T224 — páginas institucionais públicas (rodapé das telas públicas). */
const PAGINAS_INSTITUCIONAIS = {
  "#/termos": "termos",
  "#/privacidade": "privacidade",
  "#/ajuda": "ajuda",
  // Aberta pelo Portal (sessão ativa): ajuda de uso e volta ao Portal.
  "#/ajuda/portal": "ajuda-portal",
} as const;

export type PaginaInstitucionalDaRota =
  (typeof PAGINAS_INSTITUCIONAIS)[keyof typeof PAGINAS_INSTITUCIONAIS];

export function paginaInstitucional(
  hash: string,
): PaginaInstitucionalDaRota | null {
  const limpo = hash.replace(/\/$/, "");
  return (
    (PAGINAS_INSTITUCIONAIS as Record<string, PaginaInstitucionalDaRota>)[
      limpo
    ] ?? null
  );
}

/** O token do link de ativação, ou `null`. */
export function tokenDaAtivacao(hash: string): string | null {
  const t = ROTA_DA_ATIVACAO.exec(hash)?.[1];
  if (!t) return null;
  try {
    return decodeURIComponent(t);
  } catch {
    return null;
  }
}
