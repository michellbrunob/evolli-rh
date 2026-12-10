/**
 * Seed do ambiente LOCAL de demonstração (T141).
 *
 * Preenche um banco local com dados **exclusivamente sintéticos** para que o
 * proprietário navegue visualmente pelo que já está integrado na `main`. Não é
 * funcionalidade de RH, não roda em produção e não é exposto por nenhuma rota.
 *
 * **Só cria pelo caminho que o produto já oferece.** Toda entidade de domínio
 * entra por HTTP, nos mesmos endpoints que a interface usa, com sessão e CSRF
 * reais — nenhum `INSERT` direto que pudesse produzir um estado que o próprio
 * sistema não sabe criar, e nenhuma regra nova.
 *
 * A única exceção é a conta `master_tecnico`, que **não tem endpoint de
 * criação** (`PAPEIS_COMUNS` a exclui de propósito). Ela é gravada via Prisma,
 * exatamente como `bootstrap-admin.ts` faz com o `admin_tecnico` e como os
 * próprios testes E2E fazem.
 *
 * **Idempotente por construção:** cada passo procura antes de criar e reusa o
 * que achar, varrendo **todas** as páginas da listagem — não só a primeira,
 * senão a idempotência acabaria no registro 101 e o seed passaria a duplicar
 * num banco de demonstração já povoado. Nada é apagado —
 * `solicitacao_pessoa` e `audit_event` têm `DELETE` revogado no banco, e um
 * seed que apagasse para recriar não teria como rodar duas vezes. Rodar de
 * novo converge para o mesmo conjunto.
 *
 * **Não cria:** conteúdo de documento, anexo, biometria, diagnóstico, CID, dado
 * clínico, MFA, segredo real ou qualquer acesso a serviço externo.
 */
import { PrismaClient } from "@prisma/client";
import { PasswordHashService } from "../auth/password/password-hash.service";

/** Marca visível em todo registro criado aqui. */
export const MARCA_DEMO = "Demo";

/**
 * Senha única dos perfis sintéticos. Atende à regra única (T243/T246: 8+, letra e número) e é
 * deliberadamente autodescritiva: quem a vir num log ou numa tela sabe que é
 * de demonstração. Nunca deve existir fora de um banco local.
 */
export const SENHA_DEMO = "Demonstracao-Local-Evolli-2026";

/** Domínio reservado e não roteável — nenhum e-mail daqui existe de verdade. */
const DOMINIO = "evolli.local";

export interface PerfilDemo {
  readonly email: string;
  readonly papel: string;
  readonly empresa: "alfa" | "beta" | null;
  readonly finalidade: string;
  readonly limitacoes: string;
}

/**
 * Perfis sintéticos — um por papel que o RBAC já distingue hoje, para que as
 * diferenças de permissão sejam observáveis na tela.
 */
export const PERFIS_DEMO: readonly PerfilDemo[] = [
  {
    email: `master.demo@${DOMINIO}`,
    papel: "master_tecnico",
    empresa: null,
    finalidade:
      "Perfil global controlado. Cria empresas e contas, e enxerga as duas empresas de demonstração.",
    limitacoes:
      "Leitura global nas Solicitações de Pessoas; nenhuma mutação nesse módulo.",
  },
  {
    email: `rh.alfa@${DOMINIO}`,
    papel: "rh",
    empresa: "alfa",
    finalidade:
      "Papel operador da maior parte das telas funcionais: cadastros, pessoas, documentos e Solicitações.",
    limitacoes: "Só enxerga a Empresa Demo Alfa; nada da Beta.",
  },
  {
    email: `rh.beta@${DOMINIO}`,
    papel: "rh",
    empresa: "beta",
    finalidade:
      "Contraprova de isolamento entre empresas: mesmas telas, outro escopo.",
    limitacoes: "Recursos da Alfa respondem 404, nunca 403.",
  },
  {
    email: `rh.multi@${DOMINIO}`,
    papel: "rh",
    empresa: "alfa",
    finalidade:
      "T163 — contexto empresarial ativo: a única conta autorizada nas DUAS empresas. Serve para ver a troca de empresa e provar que o universo de dados troca junto.",
    limitacoes:
      "A autorização na Beta é explícita em `access_user_empresa`; revogá-la devolve a sessão à Alfa, nunca a escopo global.",
  },
  {
    email: `dp.alfa@${DOMINIO}`,
    papel: "dp",
    empresa: "alfa",
    finalidade: "Mostra a diferença de capacidade entre DP e RH.",
    limitacoes:
      "Sem capacidade nas Solicitações de Pessoas (403 por deny-by-default).",
  },
  {
    email: `gestor.alfa@${DOMINIO}`,
    papel: "gestor",
    empresa: "alfa",
    finalidade:
      "Papel consultivo por `PD-SOL-01`; serve para ver o que NÃO é oferecido.",
    limitacoes: "Sem capacidade nas Solicitações de Pessoas.",
  },
  {
    email: `colaborador.alfa@${DOMINIO}`,
    papel: "colaborador",
    empresa: "alfa",
    finalidade:
      "Conta do Portal do colaborador (T224): ligada a uma pessoa sintética ativa da Alfa.",
    limitacoes:
      "Vê só os próprios dados no Portal; as telas do painel continuam negadas.",
  },
];

export interface ResumoSeed {
  readonly empresas: number;
  readonly usuarios: number;
  readonly colaboradores: number;
  readonly vinculos: number;
  readonly criados: number;
  readonly reaproveitados: number;
}

interface Sessao {
  readonly cookie: string;
  readonly csrfToken: string;
}

interface Contexto {
  readonly baseUrl: string;
  criados: number;
  reaproveitados: number;
}

// ---------------------------------------------------------------------------
// Transporte
// ---------------------------------------------------------------------------

async function pedir(
  ctx: Contexto,
  metodo: string,
  rota: string,
  sessao?: Sessao,
  corpo?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (sessao) headers["Cookie"] = sessao.cookie;
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  if (sessao && metodo !== "GET") headers["x-csrf-token"] = sessao.csrfToken;

  return fetch(`${ctx.baseUrl}${rota}`, {
    method: metodo,
    headers,
    ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
  });
}

async function ler<T>(ctx: Contexto, rota: string, sessao: Sessao): Promise<T> {
  const res = await pedir(ctx, "GET", rota, sessao);
  if (!res.ok) {
    throw new Error(`GET ${rota} respondeu ${res.status}`);
  }
  return (await res.json()) as T;
}

/**
 * Cria o recurso apenas se `procurar` não achar um equivalente. É daqui que
 * vem a idempotência: a segunda execução encontra tudo e não escreve nada.
 */
async function garantir<T>(
  ctx: Contexto,
  rotulo: string,
  procurar: () => Promise<T | undefined>,
  criar: () => Promise<Response>,
): Promise<T> {
  const existente = await procurar();
  if (existente !== undefined) {
    ctx.reaproveitados += 1;
    return existente;
  }

  const res = await criar();
  if (!res.ok) {
    const status = res.status;
    throw new Error(
      `Falha ao criar ${rotulo}: a API respondeu ${status}. ` +
        "O seed não continua com o ambiente pela metade.",
    );
  }
  ctx.criados += 1;
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Varredura completa (idempotência que não depende do tamanho do banco)
// ---------------------------------------------------------------------------

/** Teto de `tamanhoPagina` nos contratos de listagem (`*.types.ts`). */
const TAMANHO_PAGINA = 100;
/** Teto de `limit` em `GET /v1/users` (`listar-usuarios.util.ts`). */
const LIMITE_USUARIOS = 100;
/**
 * Trava contra laço infinito se uma listagem devolver página cheia para
 * sempre. Em 1000 páginas de 100, falha alto em vez de girar calado.
 */
const LIMITE_PAGINAS = 1000;

/**
 * Percorre **todas** as páginas de uma listagem, não só a primeira.
 *
 * Os contratos de listagem não têm filtro por código, nome ou texto livre —
 * é decisão de segurança (sem enumeração), não esquecimento. Então a única
 * busca exata possível é a varredura completa. Ela é o que garante que a
 * segunda execução continue encontrando o conjunto sintético depois que o
 * banco local passar de 100 registros de algum tipo; com uma página só, o
 * seed deixaria de achar o que já criou e tentaria recriar.
 */
async function varrerPaginado<T>(
  ctx: Contexto,
  rota: string,
  sessao: Sessao,
  visitar: (item: T) => void,
): Promise<void> {
  const separador = rota.includes("?") ? "&" : "?";
  let vistos = 0;

  for (let pagina = 1; pagina <= LIMITE_PAGINAS; pagina += 1) {
    const resposta = await ler<Paginado<T>>(
      ctx,
      `${rota}${separador}pagina=${pagina}&tamanhoPagina=${TAMANHO_PAGINA}`,
      sessao,
    );

    for (const item of resposta.itens) {
      vistos += 1;
      visitar(item);
    }

    if (resposta.itens.length < TAMANHO_PAGINA) return;
    if (typeof resposta.total === "number" && vistos >= resposta.total) return;
  }

  throw new Error(
    `Listagem ${rota} passou de ${LIMITE_PAGINAS} páginas. O seed para em vez ` +
      "de varrer indefinidamente.",
  );
}

/** Primeiro item que casa, varrendo todas as páginas. */
async function procurarPaginado<T>(
  ctx: Contexto,
  rota: string,
  sessao: Sessao,
  combina: (item: T) => boolean,
): Promise<T | undefined> {
  let achado: T | undefined;
  await varrerPaginado<T>(ctx, rota, sessao, (item) => {
    if (achado === undefined && combina(item)) achado = item;
  });
  return achado;
}

/** Conta, varrendo todas as páginas, os itens que casam. */
async function contarPaginado<T>(
  ctx: Contexto,
  rota: string,
  sessao: Sessao,
  combina: (item: T) => boolean,
): Promise<number> {
  let total = 0;
  await varrerPaginado<T>(ctx, rota, sessao, (item) => {
    if (combina(item)) total += 1;
  });
  return total;
}

/**
 * `GET /v1/users` é keyset puro (sem `total`, sem busca por e-mail — ambos
 * deliberados no contrato T119/T120), então a varredura segue `nextCursor`.
 */
async function varrerUsuarios(
  ctx: Contexto,
  master: Sessao,
  visitar: (usuario: UsuarioApi) => void,
): Promise<void> {
  let cursor: string | null = null;

  for (let pagina = 1; pagina <= LIMITE_PAGINAS; pagina += 1) {
    const sufixo: string =
      cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`;
    const resposta: PaginadoPorCursor<UsuarioApi> = await ler<
      PaginadoPorCursor<UsuarioApi>
    >(ctx, `/v1/users?limit=${LIMITE_USUARIOS}${sufixo}`, master);

    for (const usuario of resposta.items) visitar(usuario);
    if (resposta.nextCursor === null) return;
    cursor = resposta.nextCursor;
  }

  throw new Error(
    `Listagem de contas passou de ${LIMITE_PAGINAS} páginas. O seed para em ` +
      "vez de varrer indefinidamente.",
  );
}

async function entrar(ctx: Contexto, email: string): Promise<Sessao> {
  const res = await pedir(ctx, "POST", "/v1/auth/login", undefined, {
    email,
    password: SENHA_DEMO,
  });
  if (!res.ok) {
    throw new Error(`Login do perfil ${email} respondeu ${res.status}.`);
  }
  const cookies = res.headers.getSetCookie?.() ?? [];
  const sessao = cookies.find((c) => c.startsWith("evolli_session="));
  if (!sessao) {
    throw new Error(`Login de ${email} não devolveu cookie de sessão.`);
  }
  const { csrfToken } = (await res.json()) as { csrfToken: string };
  return { cookie: sessao.split(";")[0]!, csrfToken };
}

// ---------------------------------------------------------------------------
// Tipos mínimos das respostas usadas
// ---------------------------------------------------------------------------

interface ComId {
  id: string;
}
interface ComCodigo extends ComId {
  codigo: string;
}
interface Paginado<T> {
  itens: T[];
  total?: number;
}
interface PaginadoPorCursor<T> {
  items: T[];
  nextCursor: string | null;
}
interface ColaboradorApi extends ComId {
  nome: string;
}
interface VinculoApi extends ComId {
  matricula: string;
}
interface UsuarioApi extends ComId {
  email: string;
}
interface HorarioApi extends ComId {
  nome: string;
}
interface MovimentacaoApi extends ComId {
  tipo: string;
  status: string;
}

// ---------------------------------------------------------------------------

// T224 — o que a pessoa do Portal vê (conta colaborador.alfa)

// ---------------------------------------------------------------------------

/** Dia civil (`AAAA-MM-DD`) somado de N dias, em UTC. */

function somarDiasCivis(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00.000Z`);

  d.setUTCDate(d.getUTCDate() + n);

  return d.toISOString().slice(0, 10);
}

/** O dia de hoje em São Paulo (o fuso de negócio do sistema). */

function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
}

/** A competência (`AAAA-MM`) anterior à do dia. */

function competenciaAnterior(dia: string): string {
  const [ano, mes] = dia.split("-").map(Number) as [number, number];

  return mes === 1
    ? `${ano - 1}-12`
    : `${ano}-${String(mes - 1).padStart(2, "0")}`;
}

/** PDF mínimo válido, sintético, com uma marca para distinguir os arquivos. */

function pdfSintetico(marca: string): Uint8Array {
  return new TextEncoder().encode(
    `%PDF-1.4\n% ${marca} sintetico\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`,
  );
}

/** Envia um PDF pelo contrato binário de documentos (cabeçalhos `x-evolli-*`). */

async function enviarPdf(
  ctx: Contexto,

  rota: string,

  sessao: Sessao,

  categoria: string,

  marca: string,

  competencia?: string,
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",

    Cookie: sessao.cookie,

    "x-csrf-token": sessao.csrfToken,

    "Content-Type": "application/octet-stream",

    "x-evolli-documento-categoria": categoria,

    "x-evolli-documento-tipo": "application/pdf",

    "x-evolli-documento-extensao": "pdf",
  };

  if (competencia) headers["x-evolli-documento-competencia"] = competencia;

  return fetch(`${ctx.baseUrl}${rota}`, {
    method: "POST",

    headers,

    body: pdfSintetico(marca),
  });
}

/**

 * Documentos dependem do armazenamento privado e do antivírus do ambiente.

 * Sem eles (ex.: prévia local sem R2), a API recusa o envio; o seed avisa e

 * segue sem os documentos, em vez de deixar o resto da demonstração pela

 * metade. Com `EVOLLI_DOCUMENTOS_ARMAZENAMENTO=memoria` e

 * `EVOLLI_DOCUMENTOS_VERIFICADOR=falso` (só fora de produção), eles entram.

 */

async function documentoOuAviso(
  ctx: Contexto,

  rotulo: string,

  envio: () => Promise<Response>,
): Promise<void> {
  const res = await envio();

  if (res.ok) {
    ctx.criados += 1;

    return;
  }

  if (res.status >= 500) {
    console.warn(
      `Seed: ${rotulo} não entrou (a API respondeu ${res.status}; ` +
        "armazenamento ou antivírus de documentos indisponível neste ambiente).",
    );

    return;
  }

  throw new Error(`Falha ao criar ${rotulo}: a API respondeu ${res.status}.`);
}

/**
 * T224 — POST dos dados do Portal da demonstração, tolerante a banco já
 * semeado: recusa de regra (400, 409, 422 — data em uso, fora de ordem,
 * sobreposição...) só avisa e segue, como "já existe". Sessão negada (401,
 * 403) ou erro do servidor ainda param o seed.
 */
async function criarOuPular(
  ctx: Contexto,
  rotulo: string,
  rota: string,
  sessao: Sessao,
  corpo: unknown,
): Promise<boolean> {
  const res = await pedir(ctx, "POST", rota, sessao, corpo);
  if (res.ok) {
    ctx.criados += 1;
    return true;
  }
  if (recusaDeRegra(res.status)) {
    console.warn(
      `Seed: ${rotulo} ficou de fora (a API recusou com ${res.status}; o banco já tem dados que conflitam).`,
    );
    ctx.reaproveitados += 1;
    return false;
  }
  throw new Error(`Falha ao criar ${rotulo}: a API respondeu ${res.status}.`);
}

/** Recusa de regra de negócio (não é falha do ambiente nem da sessão). */
export function recusaDeRegra(status: number): boolean {
  return status === 400 || status === 409 || status === 422;
}

/**
 * T224 — o dia do reajuste da demonstração: depois do último salário e até
 * hoje (a API recusa data futura e fora de ordem). `null` = não cabe.
 */
export function diaDoReajuste(
  vigencias: readonly string[],
  admissao: string,
  hoje: string,
): string | null {
  const ultimo = [admissao, ...vigencias].sort().at(-1)!;
  const desejado = "2026-07-01";
  const dia = desejado > ultimo ? desejado : somarDiasCivis(ultimo, 30);
  return dia <= hoje ? dia : null;
}

/**

 * T224 — a pessoa da conta `colaborador.alfa` ganha o que o Portal mostra:

 * um reajuste salarial (o salário inicial vem da admissão), 2 documentos (1

 * do RH e 1 anexado por ela, aguardando revisão), 1 holerite do mês anterior,

 * escala 5x2 publicada nos próximos 14 dias, 1 pedido de férias pendente e 1

 * aprovado e 1 benefício ativo. Idempotente: cada item é procurado antes.

 */

async function garantirPortalDaDemonstracao(
  ctx: Contexto,

  rh: Sessao,

  colaborador: Sessao,

  matricula: string,

  nomeDoHorario: string,
): Promise<void> {
  const pessoa = await colaboradorPorMatricula(ctx, rh, matricula);

  if (!pessoa) {
    throw new Error(`Matrícula ${matricula} não encontrada para o Portal.`);
  }

  const id = pessoa.colaboradorId;

  const hoje = hojeEmSaoPaulo();

  // 1. Salário: o inicial (na admissão, se o banco antigo não tem nenhum —
  //    a API só aceita o 1º na data de admissão) e um reajuste depois dele.
  const salarios = await ler<{
    alteracoes: { vigenciaInicio: string; origem: string }[];
  }>(ctx, `/v1/colaboradores/${id}/salarios`, rh);
  const alteracoes = salarios.alteracoes ?? [];
  const vinculos = await ler<{ situacao?: string; dataAdmissao: string }[]>(
    ctx,
    `/v1/colaboradores/${id}/vinculos`,
    rh,
  );
  const admissao = (
    vinculos.find((v) => v.situacao === "ativo") ?? vinculos[0]
  )?.dataAdmissao?.slice(0, 10);
  const vigencias = alteracoes.map((a) => a.vigenciaInicio.slice(0, 10));
  let temInicial = alteracoes.length > 0;
  if (!temInicial && admissao) {
    temInicial = await criarOuPular(
      ctx,
      "o salário inicial",
      `/v1/colaboradores/${id}/salarios`,
      rh,
      { vigenciaInicio: admissao, salarioBruto: "1600.00" },
    );
    if (temInicial) vigencias.push(admissao);
  }
  if (alteracoes.some((a) => a.origem === "alteracao")) {
    ctx.reaproveitados += 1;
  } else if (temInicial && admissao) {
    const dia = diaDoReajuste(vigencias, admissao, hoje);
    if (dia === null) ctx.reaproveitados += 1;
    else
      await criarOuPular(
        ctx,
        "o reajuste",
        `/v1/colaboradores/${id}/salarios`,
        rh,
        { vigenciaInicio: dia, salarioBruto: "1850.00" },
      );
  }

  // 2. Documentos (o que a pessoa vê no Portal decide o que falta).

  const docs = await ler<{ origem: string }[]>(
    ctx,

    "/v1/portal/eu/documentos",

    colaborador,
  );

  if (docs.some((d) => d.origem === "rh")) ctx.reaproveitados += 1;
  else
    await documentoOuAviso(ctx, "o documento do RH", () =>
      enviarPdf(ctx, `/v1/colaboradores/${id}/documentos`, rh, "rg", "rg"),
    );

  if (docs.some((d) => d.origem === "portal")) ctx.reaproveitados += 1;
  else
    await documentoOuAviso(ctx, "o documento anexado pela pessoa", () =>
      enviarPdf(
        ctx,

        "/v1/portal/eu/documentos",

        colaborador,

        "comprovante_endereco",

        "comprovante",
      ),
    );

  // 3. Holerite do mês anterior.

  const holerites = await ler<{ itens: unknown[] }>(
    ctx,

    "/v1/portal/eu/holerites",

    colaborador,
  );

  if ((holerites.itens ?? []).length > 0) ctx.reaproveitados += 1;
  else
    await documentoOuAviso(ctx, "o holerite", () =>
      enviarPdf(
        ctx,

        `/v1/colaboradores/${id}/documentos`,

        rh,

        "holerite",

        "holerite",

        competenciaAnterior(hoje),
      ),
    );

  // 4. Escala 5x2 no turno comercial, publicada nos próximos 14 dias.

  const { escalas } = await ler<{
    escalas: { vigenciaFim: string | null }[];
  }>(
    ctx,

    `/v1/colaboradores/${id}/escalas`,

    rh,
  );

  if (escalas.some((e) => e.vigenciaFim === null)) {
    ctx.reaproveitados += 1;
  } else {
    const horario = await procurarPaginado<HorarioApi>(
      ctx,

      "/v1/horarios",

      rh,

      (h) => h.nome === nomeDoHorario,
    );

    await criarOuPular(ctx, "a escala", `/v1/colaboradores/${id}/escalas`, rh, {
      modelo: "5x2",

      tabelaHorarioId: horario?.id ?? null,

      vigenciaInicio: "2026-01-05",
    });
  }

  const fimDaEscala = somarDiasCivis(hoje, 13);

  const vista = await ler<{ dias: unknown[] }>(
    ctx,

    `/v1/portal/eu/escala?inicio=${hoje}&fim=${fimDaEscala}`,

    colaborador,
  );

  if ((vista.dias ?? []).length > 0) ctx.reaproveitados += 1;
  else
    await criarOuPular(
      ctx,
      "a publicação da escala",
      "/v1/escala/publicar",
      rh,
      {
        inicio: hoje,

        fim: fimDaEscala,

        avisar: false,
      },
    );

  // 5. Férias: 1 pendente e 1 aprovada, no período aquisitivo seguinte à

  //    admissão (2026-01-05) e com folga de antecedência.

  const ferias = await ler<{ historico: { tipo: string; status: string }[] }>(
    ctx,

    "/v1/portal/eu/ferias",

    colaborador,
  );

  const deFerias = (ferias.historico ?? []).filter((a) => a.tipo === "ferias");

  const base = hoje > "2026-11-01" ? hoje : "2026-11-01";

  for (const [aprovada, deslocamento] of [
    [false, 90],

    [true, 150],
  ] as const) {
    const ja = deFerias.some((a) =>
      aprovada ? a.status === "aprovada" : a.status !== "aprovada",
    );

    if (ja) {
      ctx.reaproveitados += 1;

      continue;
    }

    const inicio = somarDiasCivis(base, deslocamento);

    await criarOuPular(
      ctx,

      `as férias ${aprovada ? "aprovadas" : "pendentes"}`,

      "/v1/ausencias",

      rh,

      {
        colaboradorId: id,

        tipo: "ferias",

        inicio,

        fim: somarDiasCivis(inicio, 9),

        aprovada,

        motivoForaDaPolitica: "Demonstração local (dados sintéticos).",
      },
    );
  }

  // 6. Um benefício ativo (vale-refeição com desconto em folha).

  const nomeDoBeneficio = `Vale-refeição ${MARCA_DEMO}`;

  const lista = await ler<{ beneficios: { nome: string }[] }>(
    ctx,

    "/v1/beneficios",

    rh,
  );

  if ((lista.beneficios ?? []).some((b) => b.nome === nomeDoBeneficio)) {
    ctx.reaproveitados += 1;
  } else {
    await criarOuPular(ctx, "o benefício", "/v1/beneficios", rh, {
      nome: nomeDoBeneficio,

      categoria: "alimentacao",

      folha: "desconto",

      tipoValor: "dia_util",

      inicio: "2026-01-01",

      regras: {
        valorDia: 30,

        diasModo: "uteis",

        quemPaga: { modo: "empresa_parte", calculo: "percentual", empresa: 80 },
      },

      pessoas: [{ colaboradorId: id }],
    });
  }
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

/**
 * A conta `master_tecnico` não tem endpoint de criação. É gravada aqui, pelo
 * mesmo caminho que `bootstrap-admin.ts` usa para o `admin_tecnico`.
 */
/**
 * T163 — garante autorização de empresa para uma conta, de forma idempotente.
 *
 * `upsert` com `revogadoEm: null` no update: rodar o seed de novo **reativa**
 * uma autorização revogada à mão durante uma demonstração, em vez de deixar o
 * ambiente num meio-termo silencioso. A linha é a mesma, então a trilha de
 * quando foi concedida pela primeira vez não se perde.
 */
async function garantirEmpresaAutorizada(
  prisma: PrismaClient,
  email: string,
  empresaId: string,
): Promise<void> {
  const user = await prisma.accessUser.findUnique({ where: { email } });
  if (user === null) return;

  const concedente = await prisma.accessUser.findFirst({
    where: { role: "master_tecnico" },
    orderBy: { createdAt: "asc" },
  });
  if (concedente === null) return;

  await prisma.accessUserEmpresa.upsert({
    where: { userId_empresaId: { userId: user.id, empresaId } },
    create: {
      userId: user.id,
      empresaId,
      concedidoPorUserId: concedente.id,
    },
    update: { revogadoEm: null, revogadoPorUserId: null },
  });
}

async function garantirMaster(prisma: PrismaClient): Promise<void> {
  const email = PERFIS_DEMO[0]!.email;
  const existente = await prisma.accessUser.findFirst({
    where: { email },
    select: { id: true },
  });
  if (existente) return;

  const passwordHash = await new PasswordHashService().hash(SENHA_DEMO);
  await prisma.accessUser.create({
    data: { email, passwordHash, role: "master_tecnico", status: "active" },
  });
}

async function garantirEmpresa(
  ctx: Contexto,
  master: Sessao,
  codigo: string,
  nome: string,
): Promise<ComCodigo> {
  return garantir<ComCodigo>(
    ctx,
    `empresa ${codigo}`,
    () =>
      procurarPaginado<ComCodigo>(
        ctx,
        "/v1/empresas",
        master,
        (e) => e.codigo === codigo,
      ),
    () => pedir(ctx, "POST", "/v1/empresas", master, { codigo, nome }),
  );
}

async function garantirUsuario(
  ctx: Contexto,
  master: Sessao,
  perfil: PerfilDemo,
  empresaId: string | null,
): Promise<void> {
  await garantir<UsuarioApi>(
    ctx,
    `conta ${perfil.email}`,
    async () => {
      let achado: UsuarioApi | undefined;
      await varrerUsuarios(ctx, master, (u) => {
        if (achado === undefined && u.email === perfil.email) achado = u;
      });
      return achado;
    },
    () =>
      pedir(ctx, "POST", "/v1/users", master, {
        email: perfil.email,
        password: SENHA_DEMO,
        role: perfil.papel,
        ...(empresaId ? { companyId: empresaId } : {}),
      }),
  );
}

async function garantirCatalogo(
  ctx: Contexto,
  rh: Sessao,
  rota: string,
  codigo: string,
  corpo: Record<string, unknown>,
): Promise<ComCodigo> {
  return garantir<ComCodigo>(
    ctx,
    `${rota} ${codigo}`,
    () =>
      procurarPaginado<ComCodigo>(ctx, rota, rh, (i) => i.codigo === codigo),
    () => pedir(ctx, "POST", rota, rh, corpo),
  );
}

/**
 * Matrícula do registro sintético que existe para o cenário do gestor.
 *
 * Fora da faixa `DEMO-A-000x` de propósito: aquelas são as pessoas da
 * demonstração geral, e emendar a equipe nelas reescreveria o conjunto que as
 * telas de pessoas já usam.
 */
const MATRICULA_NA_EQUIPE = "DEMO-A-0201";

/**
 * Matrícula da CONTRAPROVA: mesma empresa, equipe diferente.
 *
 * Precisa estar numa outra equipe — não apenas fora da do gestor. `DEMO-A-0002`
 * serviria como "não aparece na lista", mas tem alocação vigente SEM equipe, e
 * uma contraprova assim não distingue "o filtro por equipe funciona" de "não
 * havia dado para mostrar". Com `DEMO-A-0202` em `TURNOB`, o gestor de
 * `TURNOA` deixa de vê-lo porque a equipe é outra, que é o que se quer provar.
 */
const MATRICULA_FORA_DA_EQUIPE = "DEMO-A-0202";

/**
 * T177 — o que a admissão exige além do nome: data de nascimento e os três
 * contatos. Valores SINTÉTICOS; o domínio é reservado (`example.test`).
 * Endereço é opcional e fica de fora. T215 — e o primeiro salário.
 *
 * T179 — o e-mail pessoal é único na mesma empresa: cada pessoa da
 * demonstração ganha o seu, derivado da matrícula. Os telefones já estão na
 * forma brasileira que o servidor normaliza para `+55`.
 */
function camposObrigatoriosDaAdmissao(matricula: unknown) {
  const sufixo = String(matricula)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".");
  return {
    perfilPessoal: { dataNascimento: "1990-01-15" },
    // T215 — a admissão exige o primeiro salário (abre a linha do tempo).
    contrato: { salarioBruto: "1621.00" },
    contatos: {
      emailPessoal: `pessoa.demo.${sufixo}@example.test`,
      celular: "+5511900000000",
      telefone: "1130000000",
    },
  };
}

/**
 * T216 — o perfil pessoal do gestor sintético (`DEMO-A-0001`): o link da
 * Avaliação 90°/180° pede CPF e data de nascimento. CPF SINTÉTICO, com os
 * dígitos verificadores certos e claramente fictício (zeros à esquerda);
 * único na empresa, só ele tem. Vale para bancos semeados do zero: o seed é
 * idempotente pelo efeito e não reescreve quem já existe.
 */
export const PERFIL_DO_GESTOR_DEMO = {
  dataNascimento: "1990-01-15",
  cpf: "00000000191",
} as const;

async function garantirColaborador(
  ctx: Contexto,
  rh: Sessao,
  nome: string,
  corpo: Record<string, unknown>,
): Promise<ColaboradorApi> {
  return garantir<ColaboradorApi>(
    ctx,
    `colaborador ${nome}`,
    () =>
      procurarPaginado<ColaboradorApi>(
        ctx,
        "/v1/colaboradores",
        rh,
        (c) => c.nome === nome,
      ),
    () =>
      pedir(ctx, "POST", "/v1/colaboradores", rh, {
        ...camposObrigatoriosDaAdmissao(corpo["matricula"]),
        ...corpo,
      }),
  );
}

/**
 * Efetiva a admissão de um vínculo, se ela ainda não estiver efetivada.
 *
 * Por que isto existe: admitir NÃO ativa ninguém. `POST /v1/colaboradores`
 * cria o colaborador `inativo`, o vínculo `previsto` e a movimentação de
 * admissão `solicitada` — a **alocação organizacional** (cargo e lotação
 * vigentes) só nasce em `POST /v1/movimentacoes/:id/efetivar`. Sem este passo,
 * o ambiente de demonstração exibia todo mundo inativo, com "Cargo vigente —",
 * "Lotação vigente —" e "Sem alocação registrada" em Dados contratuais: o
 * conjunto sintético não conseguia mostrar o estado que as telas existem para
 * mostrar.
 *
 * Idempotência pela ALOCAÇÃO, não pela movimentação: a alocação é o efeito que
 * se quer garantir, e conferi-la é o que torna a segunda execução inerte.
 * Efetivar de novo responderia 409 e derrubaria o seed.
 */
async function garantirAdmissaoEfetivada(
  ctx: Contexto,
  rh: Sessao,
  colaboradorId: string,
  matricula: string,
): Promise<void> {
  const vinculos = await ler<VinculoApi[]>(
    ctx,
    `/v1/colaboradores/${colaboradorId}/vinculos`,
    rh,
  );
  const vinculo = vinculos.find((v) => v.matricula === matricula);
  if (!vinculo) {
    throw new Error(
      `Vínculo ${matricula} não encontrado para efetivar a admissão.`,
    );
  }

  const alocacoes = await ler<ComId[]>(
    ctx,
    `/v1/vinculos/${vinculo.id}/alocacoes`,
    rh,
  );
  if (alocacoes.length > 0) {
    ctx.reaproveitados += 1;
    return;
  }

  const linha = await ler<MovimentacaoApi[]>(
    ctx,
    `/v1/vinculos/${vinculo.id}/linha-do-tempo`,
    rh,
  );
  const admissao = linha.find(
    (m) =>
      m.tipo === "admissao" &&
      (m.status === "solicitada" || m.status === "programada"),
  );
  if (!admissao) {
    throw new Error(
      `Movimentação de admissão pendente não encontrada para ${matricula}.`,
    );
  }

  const res = await pedir(
    ctx,
    "POST",
    `/v1/movimentacoes/${admissao.id}/efetivar`,
    rh,
  );
  if (!res.ok) {
    throw new Error(
      `Falha ao efetivar a admissão de ${matricula}: a API respondeu ${res.status}. ` +
        "O seed não continua com o ambiente pela metade.",
    );
  }
  ctx.criados += 1;
}

/**
 * Monta o escopo sintético do gestor consultivo (T151, ADR 0015).
 *
 * Por que isto existe: sem atribuição, `gestor.alfa` loga e vê lista vazia —
 * que é o comportamento CORRETO, e justamente por isso não demonstra nada. O
 * cenário mínimo precisa de alguém DENTRO da equipe e alguém FORA dela, para
 * que a diferença seja visível na tela em vez de precisar ser explicada.
 *
 * Idempotente pelo EFEITO, como `garantirAdmissaoEfetivada`: confere se a
 * ligação e a atribuição já existem antes de criar. A segunda execução não
 * duplica e não derruba o seed — o banco recusaria com 409 (EXCLUSION
 * CONSTRAINT), e um seed que quebra na segunda execução é pior que um seed que
 * não roda.
 *
 * Não toca `DEMO-A-0001`/`cargoId`: a dívida de convergência de atributos é
 * anterior e tem tarefa própria. Aqui ela não é corrigida nem agravada.
 */
async function garantirEscopoDeGestor(
  ctx: Contexto,
  rh: Sessao,
  master: Sessao,
  alvo: {
    gestorEmail: string;
    gestorMatricula: string;
    equipeId: string;
    /** Quem o gestor DEVE ver. Verificada no passo 5. */
    matriculaNaEquipe: string;
    /** Quem o gestor NÃO deve ver, na mesma empresa. Verificada no passo 5. */
    matriculaForaDaEquipe: string;
  },
): Promise<void> {
  // 1. a conta do gestor
  let gestorUserId: string | null = null;
  await varrerUsuarios(ctx, master, (u) => {
    if (u.email === alvo.gestorEmail) gestorUserId = u.id;
  });
  if (!gestorUserId) {
    throw new Error(
      `Conta ${alvo.gestorEmail} não encontrada para montar o escopo do gestor.`,
    );
  }

  // 2. a PESSOA do gestor, alcançada pela matrícula — nunca pelo e-mail. A
  //    ADR 0015, decisão 6, proíbe inferir a pessoa por campo textual, e o
  //    seed segue a mesma regra que a aplicação.
  const colaboradorDoGestor = await colaboradorPorMatricula(
    ctx,
    rh,
    alvo.gestorMatricula,
  );
  if (!colaboradorDoGestor) {
    throw new Error(
      `Matrícula ${alvo.gestorMatricula} não encontrada para o gestor sintético.`,
    );
  }

  // 3. ligação conta ↔ colaborador (DP-23)
  const ligacoes = await ler<{ userId: string; vigenciaFim: string | null }[]>(
    ctx,
    "/v1/gestor/administracao/ligacoes",
    rh,
  );
  const jaLigado = ligacoes.some(
    (l) => l.userId === gestorUserId && l.vigenciaFim === null,
  );
  if (jaLigado) {
    ctx.reaproveitados += 1;
  } else {
    const res = await pedir(
      ctx,
      "POST",
      "/v1/gestor/administracao/ligacoes",
      rh,
      {
        userId: gestorUserId,
        colaboradorId: colaboradorDoGestor.colaboradorId,
        vigenciaInicio: "2026-01-05",
      },
    );
    if (!res.ok) {
      throw new Error(
        `Falha ao ligar a conta do gestor ao colaborador: a API respondeu ${res.status}.`,
      );
    }
    ctx.criados += 1;
  }

  // 4. atribuição da equipe
  const atribuicoes = await ler<
    { equipeId: string; papel: string; vigenciaFim: string | null }[]
  >(ctx, "/v1/gestor/administracao/atribuicoes", rh);
  const jaAtribuido = atribuicoes.some(
    (a) =>
      a.equipeId === alvo.equipeId &&
      a.papel === "principal" &&
      a.vigenciaFim === null,
  );
  if (jaAtribuido) {
    ctx.reaproveitados += 1;
  } else {
    const res = await pedir(
      ctx,
      "POST",
      "/v1/gestor/administracao/atribuicoes",
      rh,
      {
        equipeId: alvo.equipeId,
        gestorColaboradorId: colaboradorDoGestor.colaboradorId,
        papel: "principal",
        vigenciaInicio: "2026-01-05",
      },
    );
    if (!res.ok) {
      throw new Error(
        `Falha ao atribuir a equipe ao gestor: a API respondeu ${res.status}.`,
      );
    }
    ctx.criados += 1;
  }

  // 5. CONFERIR que a equipe tem gente dentro.
  //
  // Este passo existe porque a ausência dele já custou caro: `matriculaNaEquipe`
  // era recebida e nunca usada, nenhuma admissão informava `equipeId`, e o
  // resultado era um gestor corretamente atribuído a uma equipe VAZIA — lista
  // vazia na tela, enquanto o guia afirmava que ele enxergaria a equipe. O
  // seed terminava com sucesso e a demonstração não demonstrava nada.
  //
  // Conferir o EFEITO, e não só executar os passos, é o que transforma a
  // promessa do guia em invariante: se alguém remover o `equipeId` da
  // admissão, o seed para aqui em vez de entregar um ambiente mudo.
  await conferirComposicaoDaEquipe(ctx, rh, alvo);
}

/**
 * T224 — liga uma conta a uma pessoa sintética (ligação conta ↔ colaborador
 * vigente, DP-23), pela matrícula — nunca pelo e-mail. Idempotente: se a
 * conta já tem ligação vigente, nada muda. É o que faz a conta colaborador
 * da demonstração abrir o Portal.
 */
async function garantirLigacaoDaConta(
  ctx: Contexto,
  rh: Sessao,
  master: Sessao,
  email: string,
  matricula: string,
): Promise<void> {
  let userId: string | null = null;
  await varrerUsuarios(ctx, master, (u) => {
    if (u.email === email) userId = u.id;
  });
  if (!userId) {
    throw new Error(`Conta ${email} não encontrada para a ligação.`);
  }
  const pessoa = await colaboradorPorMatricula(ctx, rh, matricula);
  if (!pessoa) {
    throw new Error(`Matrícula ${matricula} não encontrada para a ligação.`);
  }
  const ligacoes = await ler<{ userId: string; vigenciaFim: string | null }[]>(
    ctx,
    "/v1/gestor/administracao/ligacoes",
    rh,
  );
  if (ligacoes.some((l) => l.userId === userId && l.vigenciaFim === null)) {
    ctx.reaproveitados += 1;
    return;
  }
  const res = await pedir(
    ctx,
    "POST",
    "/v1/gestor/administracao/ligacoes",
    rh,
    {
      userId,
      colaboradorId: pessoa.colaboradorId,
      vigenciaInicio: "2026-01-05",
    },
  );
  if (!res.ok) {
    throw new Error(
      `Falha ao ligar a conta ${email} ao colaborador: a API respondeu ${res.status}.`,
    );
  }
  ctx.criados += 1;
}

/** Alocação vigente como o seed precisa vê-la, ou `null` se não houver. */
export interface AlocacaoConferida {
  readonly equipeId: string | null;
}

/**
 * Regra de composição da equipe do gestor — pura, para ser testável sem API.
 *
 * Devolve a mensagem de erro, ou `null` quando a composição está correta.
 *
 * A CONTRAPROVA É EXIGENTE DE PROPÓSITO. A versão anterior só recusava
 * `fora.equipeId === equipeAlvo`, e com isso "está em outra equipe" e "não
 * está em equipe nenhuma" passavam igual — inclusive "não tem alocação
 * vigente". Uma contraprova que passa por ausência de dado não prova que a
 * consulta filtra por equipe; prova apenas que não há o que mostrar. Agora
 * são cinco condições cumulativas: vínculo encontrado, alocação vigente
 * encontrada, `equipeId` presente, e diferente da equipe do gestor.
 */
export function validarComposicaoDaEquipe(entrada: {
  equipeAlvo: string;
  matriculaNaEquipe: string;
  naEquipe: AlocacaoConferida | null;
  matriculaForaDaEquipe: string;
  foraDaEquipe: AlocacaoConferida | null;
}): string | null {
  const { equipeAlvo, naEquipe, foraDaEquipe } = entrada;

  if (naEquipe === null) {
    return (
      `O ambiente ficaria mudo: ${entrada.matriculaNaEquipe} não tem alocação ` +
      "vigente. O gestor veria lista vazia."
    );
  }
  if (naEquipe.equipeId !== equipeAlvo) {
    return (
      `O ambiente ficaria mudo: ${entrada.matriculaNaEquipe} deveria estar na ` +
      `equipe do gestor, mas está em ${naEquipe.equipeId ?? "nenhuma equipe"}. ` +
      "O gestor veria lista vazia."
    );
  }

  if (foraDaEquipe === null) {
    return (
      `A contraprova é fraca: ${entrada.matriculaForaDaEquipe} não tem alocação ` +
      "vigente, então não demonstra que a consulta filtra por EQUIPE — apenas " +
      "que não há o que mostrar."
    );
  }
  if (foraDaEquipe.equipeId === null) {
    return (
      `A contraprova é fraca: ${entrada.matriculaForaDaEquipe} está alocado sem ` +
      "equipe. Para provar o filtro, ele precisa estar em OUTRA equipe."
    );
  }
  if (foraDaEquipe.equipeId === equipeAlvo) {
    return (
      `A contraprova sumiu: ${entrada.matriculaForaDaEquipe} está DENTRO da ` +
      "equipe do gestor, então não há diferença a demonstrar."
    );
  }

  return null;
}

/**
 * Prova, lendo o banco pela API, que a equipe do gestor tem a composição que a
 * demonstração promete. O I/O mora aqui; a regra, em
 * `validarComposicaoDaEquipe`.
 */
async function conferirComposicaoDaEquipe(
  ctx: Contexto,
  rh: Sessao,
  alvo: {
    equipeId: string;
    matriculaNaEquipe: string;
    matriculaForaDaEquipe: string;
  },
): Promise<void> {
  const erro = validarComposicaoDaEquipe({
    equipeAlvo: alvo.equipeId,
    matriculaNaEquipe: alvo.matriculaNaEquipe,
    naEquipe: await alocacaoVigenteDe(ctx, rh, alvo.matriculaNaEquipe),
    matriculaForaDaEquipe: alvo.matriculaForaDaEquipe,
    foraDaEquipe: await alocacaoVigenteDe(ctx, rh, alvo.matriculaForaDaEquipe),
  });
  if (erro) throw new Error(erro);
}

/** Alocação vigente (`vigenteAte === null`) do vínculo de uma matrícula. */
async function alocacaoVigenteDe(
  ctx: Contexto,
  rh: Sessao,
  matricula: string,
): Promise<{ equipeId: string | null } | null> {
  const encontrado = await colaboradorPorMatricula(ctx, rh, matricula);
  if (!encontrado) {
    throw new Error(
      `Matrícula ${matricula} não encontrada ao conferir a equipe do gestor.`,
    );
  }

  const alocacoes = await ler<
    { equipeId: string | null; vigenteAte: string | null }[]
  >(ctx, `/v1/vinculos/${encontrado.vinculoId}/alocacoes`, rh);

  return alocacoes.find((a) => a.vigenteAte === null) ?? null;
}

/** Resolve `colaboradorId` a partir de uma matrícula sintética. */
async function colaboradorPorMatricula(
  ctx: Contexto,
  rh: Sessao,
  matricula: string,
): Promise<{ colaboradorId: string; vinculoId: string } | null> {
  const colaboradores = await ler<{ itens: ColaboradorApi[] }>(
    ctx,
    "/v1/colaboradores?tamanhoPagina=100",
    rh,
  );
  for (const colaborador of colaboradores.itens ?? []) {
    const vinculos = await ler<VinculoApi[]>(
      ctx,
      `/v1/colaboradores/${colaborador.id}/vinculos`,
      rh,
    );
    const alvo = vinculos.find((v) => v.matricula === matricula);
    if (alvo) {
      return { colaboradorId: colaborador.id, vinculoId: alvo.id };
    }
  }
  return null;
}

/**
 * Popula um banco LOCAL com dados sintéticos e devolve o resumo.
 *
 * @param baseUrl origem da API já em execução (ex.: `http://127.0.0.1:3000`).
 * @param databaseUrl conexão usada só para a conta `master_tecnico`.
 */
export async function semearDemonstracao(
  baseUrl: string,
  databaseUrl: string,
): Promise<ResumoSeed> {
  const host = new URL(baseUrl).hostname;
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error(
      `O seed de demonstração só aceita API local; recebeu "${host}". ` +
        "Ele nunca deve apontar para homologação ou produção.",
    );
  }

  const ctx: Contexto = { baseUrl, criados: 0, reaproveitados: 0 };
  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });

  try {
    await garantirMaster(prisma);
    const master = await entrar(ctx, PERFIS_DEMO[0]!.email);

    // --- Empresas ---------------------------------------------------------
    const alfa = await garantirEmpresa(
      ctx,
      master,
      "DEMOALFA",
      `Empresa ${MARCA_DEMO} Alfa (sintetica)`,
    );
    const beta = await garantirEmpresa(
      ctx,
      master,
      "DEMOBETA",
      `Empresa ${MARCA_DEMO} Beta (sintetica)`,
    );

    // --- Contas de acesso -------------------------------------------------
    for (const perfil of PERFIS_DEMO.slice(1)) {
      const empresaId = perfil.empresa === "beta" ? beta.id : alfa.id;
      await garantirUsuario(ctx, master, perfil, empresaId);
    }

    // T163 — a conta multiempresa recebe autorização EXPLÍCITA na Beta.
    //
    // `rh.alfa` e `rh.beta` continuam intocadas: elas são a contraprova de
    // isolamento desde a T030, e dar acesso cruzado a elas destruiria
    // justamente o que elas demonstram. A conta nova existe para o caso novo.
    //
    // A própria empresa (Alfa) não precisa de linha: a política já a inclui
    // por padrão, e gravá-la aqui sugeriria o contrário.
    await garantirEmpresaAutorizada(prisma, `rh.multi@${DOMINIO}`, beta.id);

    const rhAlfa = await entrar(ctx, `rh.alfa@${DOMINIO}`);
    const rhBeta = await entrar(ctx, `rh.beta@${DOMINIO}`);

    // --- Estrutura organizacional da Alfa ---------------------------------
    const matriz = await garantirCatalogo(
      ctx,
      rhAlfa,
      "/v1/unidades-organizacionais",
      "MATRIZ",
      {
        empresaId: alfa.id,
        codigo: "MATRIZ",
        nome: `Matriz ${MARCA_DEMO}`,
      },
    );
    const operacoes = await garantirCatalogo(
      ctx,
      rhAlfa,
      "/v1/departamentos",
      "OPER",
      { empresaId: alfa.id, codigo: "OPER", nome: `Operacoes ${MARCA_DEMO}` },
    );
    await garantirCatalogo(ctx, rhAlfa, "/v1/departamentos", "ADM", {
      empresaId: alfa.id,
      codigo: "ADM",
      nome: `Administrativo ${MARCA_DEMO}`,
    });
    await garantirCatalogo(ctx, rhAlfa, "/v1/areas", "SUPORTE", {
      departamentoId: operacoes.id,
      codigo: "SUPORTE",
      nome: `Suporte ${MARCA_DEMO}`,
    });
    // A equipe pendura no DEPARTAMENTO (a área é irmã, não pai) e a empresa é
    // derivada dele — o cliente nunca informa `empresaId` aqui.
    const turnoA = await garantirCatalogo(
      ctx,
      rhAlfa,
      "/v1/equipes",
      "TURNOA",
      {
        departamentoId: operacoes.id,
        codigo: "TURNOA",
        nome: `Turno A ${MARCA_DEMO}`,
      },
    );
    // Segunda equipe, só para a contraprova do gestor ter onde morar: sem ela,
    // o único jeito de alguém estar "fora de TURNOA" seria não estar em equipe
    // nenhuma — o que não prova que a consulta filtra por equipe.
    const turnoB = await garantirCatalogo(
      ctx,
      rhAlfa,
      "/v1/equipes",
      "TURNOB",
      {
        departamentoId: operacoes.id,
        codigo: "TURNOB",
        nome: `Turno B ${MARCA_DEMO}`,
      },
    );
    const analista = await garantirCatalogo(
      ctx,
      rhAlfa,
      "/v1/cargos",
      "ANALISTA",
      {
        empresaId: alfa.id,
        codigo: "ANALISTA",
        nome: `Analista ${MARCA_DEMO}`,
      },
    );
    await garantirCatalogo(ctx, rhAlfa, "/v1/centros-de-custo", "CCDEMO", {
      empresaId: alfa.id,
      codigo: "CCDEMO",
      nome: `Centro de custo ${MARCA_DEMO}`,
    });

    // --- Tabela de horário ------------------------------------------------
    const nomeHorario = `Comercial 44h ${MARCA_DEMO}`;
    await garantir<HorarioApi>(
      ctx,
      `horario ${nomeHorario}`,
      () =>
        procurarPaginado<HorarioApi>(
          ctx,
          "/v1/horarios",
          rhAlfa,
          (h) => h.nome === nomeHorario,
        ),
      () =>
        pedir(ctx, "POST", "/v1/horarios", rhAlfa, {
          // T182 — o código da jornada é obrigatório ao criar e único na
          // empresa. A busca acima segue pelo nome: bancos já semeados mantêm
          // a jornada anterior, sem código.
          codigo: "COMERCIAL_44H",
          nome: nomeHorario,
          // T215 — prática de mercado dentro da CLT: 44 h em cinco dias
          // (8 h 48 por dia, sábado compensado por acordo escrito, art. 59,
          // § 2º) com 1 h de almoço (art. 71).
          periodos: ["segunda", "terca", "quarta", "quinta", "sexta"].flatMap(
            (dia) => [
              { dia, inicio: "08:00", fim: "12:00" },
              { dia, inicio: "13:00", fim: "17:48" },
            ],
          ),
        }),
    );

    // --- Colaboradores ----------------------------------------------------
    // Um com UM vínculo e outro com DOIS: é exatamente a diferença que as
    // telas tratam (resolve sozinho x exige escolha explícita).
    const umVinculo = `Pessoa ${MARCA_DEMO} Alfa Um`;
    const doisVinculos = `Pessoa ${MARCA_DEMO} Alfa Dois`;

    const colabUm = await garantirColaborador(ctx, rhAlfa, umVinculo, {
      nome: umVinculo,
      empresaId: alfa.id,
      matricula: "DEMO-A-0001",
      tipo: "clt",
      dataAdmissao: "2026-01-05",
      motivoCodigo: "admissao_inicial",
      cargoId: analista.id,
      departamentoId: operacoes.id,
      unidadeOrganizacionalId: matriz.id,
      // T216 — o gestor entra no link da Avaliação com CPF e nascimento.
      perfilPessoal: { ...PERFIL_DO_GESTOR_DEMO },
    });

    const colabDois = await garantirColaborador(ctx, rhAlfa, doisVinculos, {
      nome: doisVinculos,
      empresaId: alfa.id,
      matricula: "DEMO-A-0002",
      tipo: "clt",
      dataAdmissao: "2026-01-05",
      motivoCodigo: "admissao_inicial",
      // T179 — a Nova admissão exige Departamento e Cargo; a Unidade é
      // opcional e vai aqui só para a demonstração ter lotação completa.
      cargoId: analista.id,
      departamentoId: operacoes.id,
      unidadeOrganizacionalId: matriz.id,
    });

    await garantir<VinculoApi>(
      ctx,
      "segundo vinculo DEMO-A-0003",
      async () => {
        const vinculos = await ler<VinculoApi[]>(
          ctx,
          `/v1/colaboradores/${colabDois.id}/vinculos`,
          rhAlfa,
        );
        return vinculos.find((v) => v.matricula === "DEMO-A-0003");
      },
      () =>
        pedir(ctx, "POST", "/v1/vinculos", rhAlfa, {
          colaboradorId: colabDois.id,
          empresaId: alfa.id,
          matricula: "DEMO-A-0003",
          tipo: "temporario",
          dataAdmissao: "2026-03-02",
          motivoCodigo: "admissao_inicial",
          departamentoId: operacoes.id,
          // T215 — a readmissão exige o primeiro salário.
          contrato: { salarioBruto: "1621.00" },
        }),
    );

    // Registro DEDICADO ao cenário do gestor: o único do conjunto sintético
    // que nasce com `equipeId`. Separado de `DEMO-A-0001`/`DEMO-A-0002` de
    // propósito — aqueles já existem nos bancos de demonstração sem equipe, e
    // o seed é idempotente pelo EFEITO: mudar o corpo da admissão deles não
    // alteraria nada onde já foram criados, e o cenário continuaria vazio
    // justamente nas instalações antigas, que são as que importam. Criar um
    // registro novo converge em qualquer banco, velho ou novo, sem reescrever
    // histórico de ninguém.
    const naEquipe = `Pessoa ${MARCA_DEMO} Alfa Turno A`;
    const colabEquipe = await garantirColaborador(ctx, rhAlfa, naEquipe, {
      nome: naEquipe,
      empresaId: alfa.id,
      matricula: MATRICULA_NA_EQUIPE,
      tipo: "clt",
      dataAdmissao: "2026-01-05",
      motivoCodigo: "admissao_inicial",
      cargoId: analista.id,
      departamentoId: operacoes.id,
      equipeId: turnoA.id,
      unidadeOrganizacionalId: matriz.id,
    });

    const foraDaEquipe = `Pessoa ${MARCA_DEMO} Alfa Turno B`;
    const colabForaDaEquipe = await garantirColaborador(
      ctx,
      rhAlfa,
      foraDaEquipe,
      {
        nome: foraDaEquipe,
        empresaId: alfa.id,
        matricula: MATRICULA_FORA_DA_EQUIPE,
        tipo: "clt",
        dataAdmissao: "2026-01-05",
        motivoCodigo: "admissao_inicial",
        cargoId: analista.id,
        departamentoId: operacoes.id,
        equipeId: turnoB.id,
        unidadeOrganizacionalId: matriz.id,
      },
    );

    // --- Efetivação das admissões -----------------------------------------
    // Sem este passo o conjunto sintético fica inteiro em `previsto`/`inativo`
    // e sem nenhuma alocação: Dados contratuais mostraria "Sem alocação
    // registrada" para todo mundo, e não haveria o que homologar.
    //
    // UM vínculo efetivado por (colaborador, empresa): o índice parcial
    // `vinculo_funcional_ativo_unico` recusa o segundo com 409. O
    // `DEMO-A-0003` fica deliberadamente em `previsto` — é ele que dá à
    // demonstração um exemplo de vínculo ainda não efetivado, ao lado de um
    // já ativo do mesmo colaborador.
    await garantirAdmissaoEfetivada(ctx, rhAlfa, colabUm.id, "DEMO-A-0001");
    await garantirAdmissaoEfetivada(ctx, rhAlfa, colabDois.id, "DEMO-A-0002");
    // Sem efetivar, não nasce alocação — e sem alocação vigente apontando
    // para a equipe, o gestor continua vendo lista vazia. É a efetivação, não
    // a admissão, que coloca alguém numa equipe.
    await garantirAdmissaoEfetivada(
      ctx,
      rhAlfa,
      colabEquipe.id,
      MATRICULA_NA_EQUIPE,
    );
    await garantirAdmissaoEfetivada(
      ctx,
      rhAlfa,
      colabForaDaEquipe.id,
      MATRICULA_FORA_DA_EQUIPE,
    );

    // --- Empresa Beta: mínimo para provar isolamento ----------------------
    const departamentoBeta = await garantirCatalogo(
      ctx,
      rhBeta,
      "/v1/departamentos",
      "BETAOP",
      {
        empresaId: beta.id,
        codigo: "BETAOP",
        nome: `Operacoes ${MARCA_DEMO} Beta`,
      },
    );
    // T179 — a Nova admissão exige Departamento e Cargo; a Unidade é opcional
    // e entra só para a demonstração da Beta ter lotação completa.
    const unidadeBeta = await garantirCatalogo(
      ctx,
      rhBeta,
      "/v1/unidades-organizacionais",
      "BETAMTZ",
      {
        empresaId: beta.id,
        codigo: "BETAMTZ",
        nome: `Matriz ${MARCA_DEMO} Beta`,
      },
    );
    const cargoBeta = await garantirCatalogo(
      ctx,
      rhBeta,
      "/v1/cargos",
      "BETAANL",
      {
        empresaId: beta.id,
        codigo: "BETAANL",
        nome: `Analista ${MARCA_DEMO} Beta`,
      },
    );
    const colabBeta = `Pessoa ${MARCA_DEMO} Beta Um`;
    const registroBeta = await garantirColaborador(ctx, rhBeta, colabBeta, {
      nome: colabBeta,
      empresaId: beta.id,
      matricula: "DEMO-B-0001",
      tipo: "clt",
      dataAdmissao: "2026-02-10",
      motivoCodigo: "admissao_inicial",
      departamentoId: departamentoBeta.id,
      cargoId: cargoBeta.id,
      unidadeOrganizacionalId: unidadeBeta.id,
    });
    await garantirAdmissaoEfetivada(
      ctx,
      rhBeta,
      registroBeta.id,
      "DEMO-B-0001",
    );

    // --- Gestor consultivo (T151, ADR 0015) -------------------------------
    // Sem isto, `gestor.alfa` continua logando e vendo lista vazia — que e o
    // comportamento CORRETO de um gestor sem atribuicao, mas nao demonstra a
    // capacidade. O conjunto abaixo monta o cenario minimo que a prova exige:
    // alguem DENTRO da equipe, alguem FORA dela e uma segunda empresa como
    // contraprova de isolamento.
    await garantirEscopoDeGestor(ctx, rhAlfa, master, {
      gestorEmail: `gestor.alfa@${DOMINIO}`,
      gestorMatricula: "DEMO-A-0001",
      equipeId: turnoA.id,
      matriculaNaEquipe: MATRICULA_NA_EQUIPE,
      matriculaForaDaEquipe: MATRICULA_FORA_DA_EQUIPE,
    });

    // --- Portal do colaborador (T224) --------------------------------------
    // A conta colaborador abre o Portal: ligada à pessoa sintética de fora da
    // equipe do gestor (ativa, só da Alfa).
    await garantirLigacaoDaConta(
      ctx,
      rhAlfa,
      master,
      `colaborador.alfa@${DOMINIO}`,
      MATRICULA_FORA_DA_EQUIPE,
    );
    await garantirPortalDaDemonstracao(
      ctx,
      rhAlfa,
      await entrar(ctx, `colaborador.alfa@${DOMINIO}`),
      MATRICULA_FORA_DA_EQUIPE,
      nomeHorario,
    );

    // --- Resumo -----------------------------------------------------------
    // Conta só o conjunto SINTÉTICO, varrendo todas as páginas: o número não
    // pode mudar porque alguém criou registros próprios navegando na
    // demonstração.
    const empresas = await contarPaginado<ComCodigo>(
      ctx,
      "/v1/empresas",
      master,
      (e) => e.codigo.startsWith("DEMO"),
    );
    let usuarios = 0;
    await varrerUsuarios(ctx, master, (u) => {
      if (u.email.endsWith(DOMINIO)) usuarios += 1;
    });
    const colaboradores = await contarPaginado<ColaboradorApi>(
      ctx,
      "/v1/colaboradores",
      rhAlfa,
      (c) => c.nome.includes(MARCA_DEMO),
    );
    const vinculosDois = await ler<VinculoApi[]>(
      ctx,
      `/v1/colaboradores/${colabDois.id}/vinculos`,
      rhAlfa,
    );

    return {
      empresas,
      usuarios,
      colaboradores,
      vinculos: vinculosDois.length,
      criados: ctx.criados,
      reaproveitados: ctx.reaproveitados,
    };
  } finally {
    await prisma.$disconnect();
  }
}
