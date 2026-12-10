import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  getCsrfToken,
  refreshCsrfToken,
} from "./csrfClient";
import { faltasDoCorpo, type FaltaDaSenha } from "../format/senha";

const BASE = "/v1";
const USERS_ENDPOINT = `${BASE}/users`;

/**
 * Espelha exatamente a projeção `toSafeUser` do backend (T120) — nunca
 * inclui senha, hash, token, cookie ou qualquer segredo. `unitId`/`teamId`
 * são exibidos como vieram (nunca resolvidos para nome — esta tela não tem
 * acesso seguro a um catálogo de unidades/equipes por empresa arbitrária).
 */
export interface SafeAccessUserApi {
  id: string;
  email: string;
  role: string;
  companyId: string | null;
  unitId: string | null;
  teamId: string | null;
  status: string;
  createdAt: string;
  /** T245 (R-02) — sessão mais recente (só na lista); `null` = nunca acessou. */
  ultimoAcessoEm?: string | null;
  /** T245 (R-01) — conta ativa que nunca entrou (só na lista). */
  convitePendente?: boolean;
  /**
   * T131 — disponibilidade do MFA definida pelo SERVIDOR (`GET /v1/users/me`).
   * A interface usa isto para exibir/ocultar as ações de MFA; o servidor
   * permanece autoritativo (rotas de MFA respondem 404 quando desativado).
   * Opcional para compatibilidade: ausente é tratado como indisponível.
   */
  mfaAvailable?: boolean;
  /**
   * T210 — o tema de Aparência da própria conta (`null` = padrão, Azul
   * Institucional). Valor desconhecido é tratado como o padrão na tela.
   */
  temaAparencia?: string | null;
  /**
   * T235 — recebe o resumo diário de prazos por e-mail (só `rh` e `dp`).
   * Ausente é tratado como ligado (o padrão do servidor).
   */
  receberResumoDiario?: boolean;
  /**
   * T163 — o papel pode ESCOLHER a empresa de trabalho?
   *
   * Decidido pelo servidor, como `mfaAvailable`. Controla se o Hub desenha o
   * seletor. A LISTA de empresas nao vem nesta leitura, e sim em
   * `GET /v1/auth/contexto/empresas`, que recusa papel sem poder de selecao —
   * assim quem nao seleciona nunca recebe nome de empresa, nem por engano.
   *
   * Opcional por compatibilidade: ausente e tratado como `false` (seguro).
   *
   * Note que `companyId`, acima, passou a ser a empresa ATIVA desta sessao, e
   * nao mais a coluna fixa da conta.
   */
  podeTrocarEmpresa?: boolean;
  /**
   * T163 — a empresa ATIVA desta sessao, com nome e codigo, resolvida pelo
   * servidor. Nula em escopo global (master_tecnico sem selecao).
   *
   * Vem junto com o ator de proposito: e o que permitiu o Hub parar de ler
   * `GET /v1/empresas` a cada montagem so para descobrir o nome — a ressalva
   * R-2 da T162.
   */
  // T209 — com o CNPJ, quando cadastrado.
  empresaAtiva?: {
    id: string;
    codigo: string;
    nome: string;
    cnpj?: string | null;
  } | null;
  /**
   * T208 — Configurações › Meu perfil: o nome de exibição da própria conta
   * (`null` sem nome: a tela usa o e-mail) e a data da última vez que o
   * perfil foi salvo (`null` se nunca foi). Só `GET`/`PATCH /users/me` trazem;
   * a listagem de Contas de acesso, não.
   */
  nomeExibicao?: string | null;
  perfilAtualizadoEm?: string | null;
  /**
   * T208 — versão da própria foto de perfil (ADR 0018): o instante em que foi
   * gravada, ou `null` sem foto. Só a versão; a imagem sai por
   * `GET /users/me/foto`, só para a titular.
   */
  fotoVersao?: string | null;
}

/**
 * Papéis comuns atribuíveis por esta tela — exatamente os papéis que
 * `evaluateUserRole` (rbac.evaluator.ts) permite a `master_tecnico`/`rh`
 * atribuir. `master_tecnico`, `admin_tecnico`, `dpo` e `auditor` NUNCA
 * aparecem aqui: são papéis privilegiados/legados que nenhuma rota comum
 * pode conceder (o backend já recusa com 403; esta lista só evita oferecer
 * uma opção que sempre falharia).
 */
export const PAPEIS_COMUNS = [
  "rh",
  "dp",
  "gestor",
  "financeiro",
  "colaborador",
] as const;
export type PapelComum = (typeof PAPEIS_COMUNS)[number];

/** Rótulo amigável por papel — inclui os privilegiados só para EXIBIÇÃO
 * (uma conta `master_tecnico` pode aparecer na listagem do próprio
 * `master_tecnico`; precisa de rótulo, mesmo nunca sendo atribuível aqui). */
export const ROTULO_PAPEL: Record<string, string> = {
  master_tecnico: "Master técnico",
  admin_tecnico: "Admin técnico",
  rh: "RH",
  dp: "DP",
  gestor: "Gestor",
  financeiro: "Financeiro",
  colaborador: "Colaborador",
  auditor: "Auditor",
  dpo: "DPO",
};

export type StatusContaApi = "active" | "disabled" | "locked";

export const ROTULO_STATUS: Record<StatusContaApi, string> = {
  active: "Ativa",
  disabled: "Desativada",
  locked: "Bloqueada",
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Código estável de recusa que o servidor manda no corpo, quando manda. */
    readonly codigo?: string,
    /** T243 — na senha recusada (422), o que faltou. */
    readonly faltas: readonly FaltaDaSenha[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function getCsrf(): Promise<string> {
  return getCsrfToken() ?? refreshCsrfToken();
}

async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.headers as Record<string, string>),
    },
  });
  if (res.status === 401) {
    clearCsrfToken();
  }
  return res;
}

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      message?: string | string[];
      codigo?: unknown;
    };
    const msg = Array.isArray(body.message)
      ? (body.message[0] ?? "Erro na requisição.")
      : (body.message ?? "Erro na requisição.");
    throw new ApiError(
      res.status,
      msg,
      typeof body.codigo === "string" ? body.codigo : undefined,
      faltasDoCorpo(body),
    );
  }
  return res.json() as Promise<T>;
}

/**
 * Perfil do ator autenticado (`GET /v1/users/me`) — usado só para ORIENTAR a
 * interface (quais ações mostrar); o backend continua sendo a autoridade
 * final em toda mutação (cada chamada de escrita é revalidada pelo
 * `AuthorizationGuard`, independentemente do que esta tela decidiu exibir).
 */
export async function obterUsuarioAtual(): Promise<SafeAccessUserApi> {
  const res = await apiFetch(`${USERS_ENDPOINT}/me`);
  return jsonOrThrow(res);
}

/**
 * T208 — a própria pessoa salva o próprio perfil (`PATCH /users/me`). Só o
 * nome de exibição (vazio ou `null` limpa); `perfilAtualizadoEmLido` é a
 * versão que a tela leu — se outra sessão salvou antes, a resposta é 409
 * (`ApiError` com `status` 409) e nada é sobrescrito. Volta o ator inteiro,
 * na mesma forma de `GET /users/me`.
 *
 * 403 `csrf_invalido`: a sessão vale, mas outra aba renovou o token CSRF desta
 * sessão (achado no navegador). O pedido não foi aplicado, e reenviar com a
 * MESMA versão lida é seguro — se outra aba já salvou, o reenvio recebe o
 * conflito. Então: descartar o token, renovar e repetir UMA vez (mesmo
 * desenho da troca de empresa, T189).
 */
export async function atualizarPerfilProprio(entrada: {
  readonly nomeExibicao: string | null;
  readonly perfilAtualizadoEmLido: string | null;
}): Promise<SafeAccessUserApi> {
  const corpo = JSON.stringify({
    nomeExibicao: entrada.nomeExibicao,
    perfilAtualizadoEmLido: entrada.perfilAtualizadoEmLido,
  });
  const enviar = async () =>
    apiFetch(`${USERS_ENDPOINT}/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": await getCsrf(),
      },
      body: corpo,
    });
  let res = await enviar();
  await descartarTokenSeDesatualizado(res);
  if (res.status === 403 && getCsrfToken() === null) {
    res = await enviar();
  }
  return jsonOrThrow(res);
}

/**
 * T210 — grava o tema de Aparência da PRÓPRIA conta (sem `:id`) e devolve o
 * ator atualizado. Um 403 `csrf_invalido` é recusado antes de gravar: repetir
 * uma vez com o token novo é seguro (e a gravação é idempotente).
 */
export async function atualizarAparenciaPropria(
  tema: string,
): Promise<SafeAccessUserApi> {
  const enviar = async () =>
    apiFetch(`${USERS_ENDPOINT}/me/aparencia`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": await getCsrf(),
      },
      body: JSON.stringify({ tema }),
    });
  let res = await enviar();
  await descartarTokenSeDesatualizado(res);
  if (res.status === 403 && getCsrfToken() === null) {
    res = await enviar();
  }
  return jsonOrThrow(res);
}

/**
 * T235 — liga ou desliga o resumo diário de prazos da PRÓPRIA conta (sem
 * `:id`) e devolve o ator atualizado. Mesmo cuidado de CSRF do tema.
 */
export async function atualizarAvisosPorEmail(
  resumoDiario: boolean,
): Promise<SafeAccessUserApi> {
  const enviar = async () =>
    apiFetch(`${USERS_ENDPOINT}/me/avisos-por-email`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": await getCsrf(),
      },
      body: JSON.stringify({ resumoDiario }),
    });
  let res = await enviar();
  await descartarTokenSeDesatualizado(res);
  if (res.status === 403 && getCsrfToken() === null) {
    res = await enviar();
  }
  return jsonOrThrow(res);
}

/** T208 — cabeçalho da versão do perfil nas gravações da foto (ADR 0018). */
const CABECALHO_VERSAO_DO_PERFIL = "x-evolli-perfil-versao";

/** T208 — a URL da própria foto, versionada: muda quando a foto muda. */
export function urlDaFotoPropria(fotoVersao: string): string {
  return `${USERS_ENDPOINT}/me/foto?v=${encodeURIComponent(fotoVersao)}`;
}

/**
 * T208 — envia ou substitui a própria foto (`PUT /users/me/foto`). O corpo é
 * o arquivo escolhido, como veio: o servidor reconhece o formato pelo
 * conteúdo, limita, decodifica e regrava a imagem (ADR 0018). A versão lida
 * do perfil vai no cabeçalho; versão velha responde 409. Recusa do arquivo
 * responde 422 com `codigo` (`ApiError.codigo`) ou 413 acima de 5 MB.
 * 403 `csrf_invalido` (outra aba renovou o token): renova e reenvia uma vez.
 */
export async function enviarFotoPropria(
  arquivo: Blob,
  perfilAtualizadoEmLido: string | null,
): Promise<SafeAccessUserApi> {
  const enviar = async () =>
    apiFetch(`${USERS_ENDPOINT}/me/foto`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "x-csrf-token": await getCsrf(),
        [CABECALHO_VERSAO_DO_PERFIL]: perfilAtualizadoEmLido ?? "nenhuma",
      },
      body: arquivo,
    });
  let res = await enviar();
  await descartarTokenSeDesatualizado(res);
  if (res.status === 403 && getCsrfToken() === null) {
    res = await enviar();
  }
  return jsonOrThrow(res);
}

/**
 * T208 — remove a própria foto (`DELETE /users/me/foto`): os bytes são
 * apagados e as iniciais voltam. Mesma versão e mesmo reenvio no CSRF
 * renovado por outra aba.
 */
export async function removerFotoPropria(
  perfilAtualizadoEmLido: string | null,
): Promise<SafeAccessUserApi> {
  const enviar = async () =>
    apiFetch(`${USERS_ENDPOINT}/me/foto`, {
      method: "DELETE",
      headers: {
        "x-csrf-token": await getCsrf(),
        [CABECALHO_VERSAO_DO_PERFIL]: perfilAtualizadoEmLido ?? "nenhuma",
      },
    });
  let res = await enviar();
  await descartarTokenSeDesatualizado(res);
  if (res.status === 403 && getCsrfToken() === null) {
    res = await enviar();
  }
  return jsonOrThrow(res);
}

export interface ListarUsuariosQuery {
  status?: StatusContaApi;
  /** Só tem efeito quando o ator é `master_tecnico` — para `rh`/`dp` o
   * backend deriva a empresa da sessão e ignora qualquer valor enviado
   * (T120). Esta tela nunca envia este campo para `rh`/`dp`. */
  companyId?: string;
  role?: string;
  cursor?: string;
  limit?: number;
}

export interface ListarUsuariosResultado {
  items: SafeAccessUserApi[];
  nextCursor: string | null;
}

/**
 * Listagem paginada (`GET /v1/users`, T120) — keyset por `nextCursor`, sem
 * `total`, sem offset. Filtros só enumerados (`status`, `role`) — nunca
 * busca por e-mail/substring (o próprio contrato do backend não a
 * implementa).
 */
export async function listarUsuarios(
  query: ListarUsuariosQuery = {},
): Promise<ListarUsuariosResultado> {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.role) params.set("role", query.role);
  if (query.companyId) params.set("companyId", query.companyId);
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  const qs = params.toString();
  const res = await apiFetch(`${USERS_ENDPOINT}${qs ? `?${qs}` : ""}`);
  return jsonOrThrow(res);
}

export interface CriarContaDto {
  email: string;
  /** T244 — D2: nome opcional; vira o nome de exibição e a saudação. */
  nome?: string;
  /** T226 — D6: sem senha, a pessoa recebe o convite por e-mail. */
  password?: string;
  role: PapelComum;
  /** Sempre resolvida pela tela antes de chamar — nunca digitada livremente
   * pelo `rh` (que só tem a própria empresa) nem deixada em aberto para o
   * `master_tecnico` (que escolhe entre as empresas reais do backend). */
  companyId: string;
}

/** Cria conta de acesso (`POST /v1/users`). Corpo estritamente igual ao
 * `CreateUserDto` do backend — nunca envia `unitId`/`teamId` (fora do
 * escopo desta tela; a rota aceita omiti-los). */
export async function criarConta(
  dto: CriarContaDto,
): Promise<SafeAccessUserApi> {
  const token = await getCsrf();
  const res = await apiFetch(USERS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-csrf-token": token,
    },
    body: JSON.stringify(dto),
  });
  return jsonOrThrow(res);
}

/**
 * Altera só o papel (`PATCH /v1/users/:id/role`) — corpo estritamente
 * `{ role }`, igual ao `UpdateUserRoleDto`. Nunca envia `companyId`/
 * `unitId`/`teamId`: o backend recusaria com 400 (escopo imutável por esta
 * rota, T029), e esta tela nunca tenta.
 */
export async function alterarPapel(
  id: string,
  role: PapelComum,
): Promise<SafeAccessUserApi> {
  const token = await getCsrf();
  const res = await apiFetch(
    `${USERS_ENDPOINT}/${encodeURIComponent(id)}/role`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": token,
      },
      body: JSON.stringify({ role }),
    },
  );
  return jsonOrThrow(res);
}

/**
 * Desativa a conta (`POST /v1/users/:id/disable`) — revoga todas as sessões
 * ativas dela no servidor. Sem exclusão. A reativação é `reativarConta`
 * (T242). A última conta de RH ativa da empresa é recusada com o código
 * `conta_ultimo_responsavel`.
 */
export async function desativarConta(id: string): Promise<void> {
  const token = await getCsrf();
  const res = await apiFetch(
    `${USERS_ENDPOINT}/${encodeURIComponent(id)}/disable`,
    {
      method: "POST",
      headers: { "x-csrf-token": token },
    },
  );
  if (!res.ok) {
    await falharComCodigo(res, "Não foi possível desativar a conta.");
  }
}

/**
 * T242 (R-223) — reativa uma conta desativada
 * (`POST /v1/users/:id/reactivate`). Sem senha, a pessoa recebe o convite
 * por e-mail para criar a própria; a resposta traz `convite: true`.
 */
export async function reativarConta(
  id: string,
  dto: { password?: string },
): Promise<SafeAccessUserApi & { convite?: true }> {
  const token = await getCsrf();
  const res = await apiFetch(
    `${USERS_ENDPOINT}/${encodeURIComponent(id)}/reactivate`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": token,
      },
      body: JSON.stringify(dto),
    },
  );
  return jsonOrThrow(res);
}

/**
 * T245 (R-03) — reenvia o convite de uma conta pendente
 * (`POST /v1/users/:id/invite/resend`): link novo de 7 dias; o anterior deixa
 * de valer. Recusa com código: `conta_ja_acessou` ou `conta_nao_esta_ativa`.
 */
export async function reenviarConvite(
  id: string,
): Promise<SafeAccessUserApi & { convite: true }> {
  const token = await getCsrf();
  const res = await apiFetch(
    `${USERS_ENDPOINT}/${encodeURIComponent(id)}/invite/resend`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": token,
      },
      body: JSON.stringify({}),
    },
  );
  return jsonOrThrow(res);
}

/**
 * T242 (R-225) — a própria pessoa troca a senha (`POST /v1/users/me/password`).
 * As outras sessões da conta são encerradas; esta continua. Recusa com
 * código: `conta_senha_atual_incorreta` ou `senha_fraca` (com `faltas`).
 */
export async function alterarMinhaSenha(
  senhaAtual: string,
  novaSenha: string,
): Promise<void> {
  const token = await getCsrf();
  const res = await apiFetch(`${USERS_ENDPOINT}/me/password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-csrf-token": token,
    },
    body: JSON.stringify({ senhaAtual, novaSenha }),
  });
  if (!res.ok) await falharComCodigo(res, "Não foi possível trocar a senha.");
}

/** Lança o `ApiError` de uma resposta sem corpo útil, com o código, se houver. */
async function falharComCodigo(res: Response, padrao: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as {
    message?: string | string[];
    codigo?: unknown;
  };
  const msg = Array.isArray(body.message)
    ? (body.message[0] ?? padrao)
    : (body.message ?? padrao);
  throw new ApiError(
    res.status,
    msg,
    typeof body.codigo === "string" ? body.codigo : undefined,
    faltasDoCorpo(body),
  );
}

/**
 * Redefinição administrativa de MFA (`POST /v1/users/:id/mfa/reset`, T125).
 * Remove o fator, invalida challenges, apaga os códigos de recuperação e
 * revoga as sessões da conta — obrigando novo cadastro. O RBAC vive no
 * backend (só `master_tecnico` e `rh`; `dp` e demais recebem 403/404); esta
 * função nunca vê, gera ou substitui segredo/códigos. `id` sempre vem da
 * listagem já autorizada, nunca digitado.
 */
export async function resetarMfa(id: string): Promise<void> {
  const token = await getCsrf();
  const res = await apiFetch(
    `${USERS_ENDPOINT}/${encodeURIComponent(id)}/mfa/reset`,
    {
      method: "POST",
      headers: { "x-csrf-token": token },
    },
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      message?: string | string[];
    };
    const msg = Array.isArray(body.message)
      ? (body.message[0] ?? "Não foi possível redefinir o MFA da conta.")
      : (body.message ?? "Não foi possível redefinir o MFA da conta.");
    throw new ApiError(res.status, msg);
  }
}
