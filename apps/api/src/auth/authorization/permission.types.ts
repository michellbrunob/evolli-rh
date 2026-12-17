import { AccessRole } from "@prisma/client";

/**
 * Recursos organizacionais da Etapa 1 — Fatia 1 (spec §8, ADR 0006).
 * Nomenclatura em português (ADR 0006, Emenda 1). Departamento e Area
 * aparecem aqui como **recurso** (o que é acessado), nunca como **escopo**
 * (o que delimita o acesso) — o escopo continua sendo só `empresa`
 * (Baseline V1, item 2).
 */
export const ORGANIZATIONAL_RESOURCES = [
  "empresa",
  "unidade_organizacional",
  "departamento",
  "area",
  "equipe",
  "cargo",
  "centro_custo",
] as const;

export type OrganizationalResource = (typeof ORGANIZATIONAL_RESOURCES)[number];

/**
 * Recursos de Colaboradores e Vida Funcional (Etapa 1 — Fatia 2, ADR 0007).
 *
 * `dado_restrito_colaborador` **não** aparece aqui: dado restrito ficou
 * inteiramente fora desta fatia (Baseline V1, item 5), e criar o recurso sem
 * o dado seria conceder superfície de autorização a algo que não existe.
 */
export const PESSOAS_RESOURCES = [
  "colaborador",
  "vinculo_funcional",
  "movimentacao_funcional",
  "alocacao_organizacional",
] as const;

export type PessoasResource = (typeof PESSOAS_RESOURCES)[number];

/**
 * Recursos do Gestor consultivo (T151, ADR 0015).
 *
 * Dois recursos, com atores opostos de proposito:
 *
 * - `gestor_atribuicao` e ADMINISTRACAO: o RH liga conta a colaborador,
 *   atribui equipes e concede excecoes. O proprio gestor NAO acessa este
 *   recurso — quem define o escopo nunca pode ser quem e escopado por ele.
 * - `gestor_equipe` e CONSULTA: o gestor le as pessoas dentro do escopo que o
 *   RH definiu. Acao `read` apenas; nao existe `create`/`alter`/`manage`,
 *   porque `PD-SOL-01` fixou o papel como consultivo e a decisao 7 da
 *   ADR 0015 nao abriu nenhuma mutacao.
 *
 * O ESCOPO de equipe nao cabe no avaliador puro: `AuthorizationSubject` tem
 * tres campos e nenhum deles e equipe. Isso e deliberado e segue a avaliacao
 * em DUAS FASES ja estabelecida — capacidade aqui, escopo no service, sempre
 * a partir da sessao. Conceder `gestor_equipe/read` NAO concede acesso a
 * ninguem: concede o direito de perguntar, e o service responde apenas o que
 * a atribuicao vigente sustenta.
 */
export const GESTOR_RESOURCES = ["gestor_atribuicao", "gestor_equipe"] as const;

export type GestorResource = (typeof GESTOR_RESOURCES)[number];

/**
 * Recursos de Jornada e Ponto (Etapa 3, ADR 0008, Baseline Jornada V1).
 *
 * Só dois. Não existe `periodo_apuracao` nem `fechamento_ponto`: competência é
 * um campo do evento, não uma entidade (decisão 6), e fechamento está fora
 * desta V1 (decisão 7) — criar o recurso de autorização sem a capacidade
 * correspondente sugeriria uma superfície que o sistema não tem.
 */
export const PONTO_RESOURCES = ["evento_ponto", "ajuste_ponto"] as const;

export type PontoResource = (typeof PONTO_RESOURCES)[number];

/**
 * Recursos de Documentos — V1 de METADADOS (Etapa 2, ADR 0011, T008).
 *
 * `versao_documento`/`conteudo_documento` **não** aparecem aqui: conteúdo é
 * Nível 2, não existe, e criar o recurso sem a capacidade seria conceder
 * superfície de autorização a algo inexistente (mesmo critério de
 * `dado_restrito_colaborador` na Fatia 2).
 */
export const DOCUMENTOS_RESOURCES = [
  "tipo_documento",
  "documento_metadado",
  "solicitacao_documento",
] as const;

export type DocumentosResource = (typeof DOCUMENTOS_RESOURCES)[number];

/**
 * Recursos de Cadastros — Horarios (T038).
 *
 * `tabela_horario` é a grade semanal reutilizável por empresa; `vinculo_horario`
 * é a atribuição histórica (com vigência) de uma tabela a um colaborador. Não
 * há recurso de "periodo": período é parte da definição imutável da tabela,
 * criado junto dela — não uma superfície de autorização própria.
 */
export const HORARIOS_RESOURCES = [
  "tabela_horario",
  "vinculo_horario",
] as const;

export type HorariosResource = (typeof HORARIOS_RESOURCES)[number];

/**
 * Recurso da Central de Solicitações de Pessoas (T139, `PD-SOL-01..05`).
 *
 * Um só. Não existe `evento_solicitacao_pessoa`: o histórico é lido pelo mesmo
 * `read` da própria solicitação — quem pode ver a solicitação pode ver como ela
 * chegou ao estado atual, e criar um recurso separado sugeriria uma alçada de
 * leitura que a decisão não criou. Também não existe recurso de "anexo" ou
 * "evidência": conteúdo continua bloqueado pelos portões documentais, e
 * declarar a superfície de autorização antes da capacidade repetiria o erro que
 * `documento_metadado`/`conteudo_documento` evitou na Etapa 2.
 */
export const SOLICITACOES_PESSOAS_RESOURCES = ["solicitacao_pessoa"] as const;

export type SolicitacoesPessoasResource =
  (typeof SOLICITACOES_PESSOAS_RESOURCES)[number];

/**
 * Recurso de Contatos do colaborador (T169).
 *
 * Um só, separado de `PESSOAS_RESOURCES` porque a matriz é OUTRA: a ficha de
 * tratamento aprovada em 2026-10-16 deu ao `master_tecnico` leitura **e
 * edição** auditadas em qualquer empresa (Emenda 1 da ADR 0012), enquanto em
 * `colaborador`/`vinculo_funcional` ele continua só lendo. Pôr o recurso no
 * ramo de pessoas estenderia a exceção a todo o domínio por herança.
 */
export const CONTATOS_RESOURCES = ["contato_colaborador"] as const;

export type ContatosResource = (typeof CONTATOS_RESOURCES)[number];

/**
 * Recurso dos dados pessoais e do endereco do colaborador (T177, Modulo 1 do
 * cadastro). `rh` e `dp` leem e editam na empresa ativa; o `master_tecnico`
 * le e edita em qualquer empresa — com empresa ativa, so nela; sem empresa
 * ativa, na empresa real do vinculo — (Emenda 2 da ADR 0012), a mesma regra
 * ja aprovada para os contatos (Emenda 1 da ADR 0012). Recurso proprio, e nao do ramo de pessoas, pelo mesmo motivo
 * dos contatos: em `colaborador`/`vinculo_funcional` o `master_tecnico`
 * continua so lendo, e a heranca estenderia a edicao a todo o dominio.
 */
export const DADOS_PESSOAIS_RESOURCES = ["dados_pessoais_colaborador"] as const;

export type DadosPessoaisResource = (typeof DADOS_PESSOAIS_RESOURCES)[number];

/**
 * T215 — contrato do vínculo na edição do colaborador (nível, gestor direto,
 * jornada semanal, escala, salário bruto, conselho e registro, dependentes
 * para IRRF, pensão e a matrícula). Recurso próprio porque a matriz é outra:
 * o salário é dado sensível, e nem o ramo de pessoas (que o gestor alcança
 * pela equipe) nem o de dados pessoais devem estendê-lo por herança. `rh` e
 * `dp` leem e editam na empresa ativa; o `master_tecnico` só lê; os demais
 * papéis são negados.
 */
export const CONTRATO_RESOURCES = ["contrato_vinculo"] as const;

export type ContratoResource = (typeof CONTRATO_RESOURCES)[number];

/**
 * T230 — o organograma da empresa: a árvore por gestor direto, a posição dos
 * cartões e o selo de gestor. Mesma matriz do contrato (o gestor direto é
 * dele): `rh` e `dp` leem e editam na empresa ativa; o `master_tecnico` tem
 * acesso total (T221); os demais papéis são negados.
 */
export const ORGANOGRAMA_RESOURCES = ["organograma"] as const;

export type OrganogramaResource = (typeof ORGANOGRAMA_RESOURCES)[number];

/**
 * T215 — Férias e ausências: a lista, o saldo e a simulação (`read`), o
 * registro (`create`) e as decisões (`alter`: aprovar, recusar,
 * cancelar). `rh` e `dp` fazem tudo na empresa ativa; o `master_tecnico`
 * só lê, com empresa ativa; os demais papéis são negados (gestor e portal
 * entram numa fatia futura).
 */
// T215 — `anexo_ausencia`: o arquivo (atestado ou documento) da ausência,
// com a proteção reforçada dos documentos sensíveis (só RH e DP).
export const AUSENCIA_RESOURCES = ["ausencia", "anexo_ausencia"] as const;

export type AusenciaResource = (typeof AUSENCIA_RESOURCES)[number];

/**
 * T215 — escala do colaborador (aba Escala da ficha): o padrão de escala com
 * vigência. Mesma matriz das ausências: `rh` e `dp` leem (`read`), definem
 * (`create`) e encerram (`alter`) na empresa ativa; o `master_tecnico` só
 * lê, com empresa ativa; os demais papéis são negados.
 */
export const ESCALA_RESOURCES = ["escala_colaborador"] as const;

export type EscalaResource = (typeof ESCALA_RESOURCES)[number];

/**
 * T215 — Benefícios (módulo e aba da ficha) e dependentes do colaborador.
 * Mesma matriz das ausências: `rh` e `dp` leem e operam na empresa ativa;
 * o `master_tecnico` só lê; os demais papéis são negados.
 */
export const BENEFICIO_RESOURCES = ["beneficio", "dependente"] as const;

export type BeneficioResource = (typeof BENEFICIO_RESOURCES)[number];

/**
 * T216 — Pesquisas: a pesquisa (`pesquisa`: ler, criar e alterar) e as
 * respostas individuais com a pessoa (`resposta_pesquisa`: só ler — a aba
 * Respostas da identificada e a aba da ficha). `rh` e `dp` fazem tudo na
 * empresa ativa; o `master_tecnico` só lê a pesquisa e os agregados, nunca
 * as respostas com a pessoa; os demais papéis são negados.
 */
export const PESQUISA_RESOURCES = ["pesquisa", "resposta_pesquisa"] as const;

export type PesquisaResource = (typeof PESQUISA_RESOURCES)[number];

/**
 * T218 — Desenvolvimento (PDI), decisão D3 da proprietária:
 *
 * - `pdi`: ler (`read`), criar (`create`) e editar o PDI e as transições
 *   (`alter`). `rh` e `dp` fazem tudo na empresa ativa; o `gestor` só lê, e
 *   o service limita ao time dele (escopo do gestor consultivo) e aos PDIs
 *   em que é o gestor responsável; o `master_tecnico` só lê, com empresa
 *   ativa;
 * - `conducao_pdi`: conduzir (`alter`) — concluir/reabrir entregável, pedir
 *   ajuste, comentar, registrar e agendar conversas e anexar: `rh`, `dp` e
 *   o `gestor` (só o time dele, no service);
 * - `nota_privada_pdi`: a nota privada da conversa (`read`/`alter`): só
 *   `rh` e `gestor` — nem `dp`, nem `master_tecnico`;
 * - `anexo_pdi`: baixar o arquivo anexado (`read`): `rh`, `dp` e `gestor`
 *   (time); nunca o `master_tecnico`;
 * - `modelo_pdi`: modelos de PDI — `rh` e `dp` leem, criam e alteram; o
 *   `master_tecnico` só lê.
 *
 * Os demais papéis são negados.
 */
export const PDI_RESOURCES = [
  "pdi",
  "conducao_pdi",
  "nota_privada_pdi",
  "anexo_pdi",
  "modelo_pdi",
  // T222 — Reuniões 1:1: a 1:1 (ler, registrar e alterar: rh, dp e o
  // gestor só no time), a nota privada (rh e o gestor da própria 1:1) e o
  // lembrete aos gestores (rh e dp).
  "reuniao_1a1",
  "nota_privada_1a1",
  "lembrete_1a1",
] as const;

export type PdiResource = (typeof PDI_RESOURCES)[number];

/**
 * T219 — Comentários da ficha do colaborador (decisão D4 da proprietária):
 * ler (`read`), comentar (`create`) e editar ou excluir (`alter`) só `rh` e
 * `dp`, com empresa ativa. Quem edita (só o autor) e quem exclui (o autor ou
 * o `rh`) é decidido no service. Gestor, Portal e `master_tecnico`, negados.
 */
export const COMENTARIO_RESOURCES = ["comentario_colaborador"] as const;

export type ComentarioResource = (typeof COMENTARIO_RESOURCES)[number];

/**
 * T213 — documentos do colaborador com ARQUIVO real (ADR 0021), separados dos
 * metadados da Etapa 2 (`documento_metadado`):
 *
 * - `documento_colaborador`: a lista e o estado (`read`), enviar (`create`) e
 *   trocar, remover ou verificar de novo (`alter`);
 * - `conteudo_documento_colaborador`: baixar o arquivo (`read`) — decisão
 *   distinta da lista (DP-2E-13, conteúdo).
 *
 * `rh` e `dp` fazem tudo na empresa ativa; o `master_tecnico` só vê a lista
 * e o estado, nunca o conteúdo; os demais papéis são negados.
 */
export const DOCUMENTOS_COLABORADOR_RESOURCES = [
  "documento_colaborador",
  "conteudo_documento_colaborador",
  // T217 — catálogo de tipos próprios da empresa (ler, criar e alterar;
  // o `master_tecnico` só lê).
  "tipo_documento_personalizado",
] as const;

export type DocumentosColaboradorResource =
  (typeof DOCUMENTOS_COLABORADOR_RESOURCES)[number];

/**
 * T223 — Dashboard: o relatório do ano em PDF (a prévia e o arquivo), só
 * leitura. `rh` e `dp` com empresa ativa; o `master_tecnico` pelo acesso
 * total (T221), também com empresa ativa; os demais papéis são negados.
 */
export const DASHBOARD_RESOURCES = ["relatorio_anual"] as const;

export type DashboardResource = (typeof DASHBOARD_RESOURCES)[number];

/**
 * T224 — Portal do colaborador, lado do RH: os convites (`portal_convite`) e
 * a aprovação das alterações de dados pedidas pelo Portal
 * (`portal_alteracao_dados`). `rh` e `dp` com empresa ativa, em `read`,
 * `create` e `alter`; o `master_tecnico` pelo acesso total (T221). O próprio
 * colaborador NÃO usa estes recursos: as rotas dele (`/v1/portal/eu`) passam
 * pelo `PortalGuard`, que resolve a pessoa a partir da sessão.
 *
 * T225 — `portal_mural`: publicar e moderar o Mural do Portal, na mesma
 * matriz (D1). O colaborador lê, curte, comenta e vota pelo `PortalGuard`.
 */
export const PORTAL_RESOURCES = [
  "portal_convite",
  "portal_alteracao_dados",
  "portal_mural",
] as const;

export type PortalResource = (typeof PORTAL_RESOURCES)[number];

/**
 * T229 — Recrutamento (fatia 1): `recrutamento` cobre vagas, funil,
 * candidaturas, motivos, anotações e banco de talentos (`read`, `create` e
 * `alter`); `curriculo_candidato` é baixar o arquivo do currículo (`read`) —
 * decisão distinta da lista, como o conteúdo dos documentos (T213). Só `rh`
 * com empresa ativa; o `master_tecnico` pelo acesso total (T221). DP, gestor
 * e os demais papéis são negados (D-05). As páginas públicas (vaga,
 * carreiras, candidatura) não passam pelo RBAC: não têm sessão.
 */
export const RECRUTAMENTO_RESOURCES = [
  "recrutamento",
  "curriculo_candidato",
] as const;

export type RecrutamentoResource = (typeof RECRUTAMENTO_RESOURCES)[number];

/**
 * T234 — Calendário do RH (D1): `calendario` cobre a agenda da equipe
 * (eventos, tarefas, repetição), "Toda a empresa" no Mural, as Pendências,
 * o limite de fora e as preferências. `rh` e `dp` leem, criam e alteram na
 * empresa ativa; o `master_tecnico` SÓ lê (exceção deliberada ao acesso
 * total da T221, decidida na D1); os demais papéis são negados.
 */
export const CALENDARIO_RESOURCES = ["calendario"] as const;

export type CalendarioResource = (typeof CALENDARIO_RESOURCES)[number];

/** T238 — Suporte: chamados de quem usa o painel; o master atende. */
export const SUPORTE_RESOURCES = ["suporte"] as const;

export type SuporteResource = (typeof SUPORTE_RESOURCES)[number];

/** T241 — Roadmap: quadro do produto; a curadoria é do master técnico. */
export const ROADMAP_RESOURCES = ["roadmap"] as const;

export type RoadmapResource = (typeof ROADMAP_RESOURCES)[number];

/**
 * T258 — Folha de Pagamento (F9): `rh` e `dp` leem (`read`), abrem e
 * lançam (`create`) e alteram, conferem e fecham (`alter`) na empresa
 * ativa; reabrir folha fechada (`reset`) só `rh`. O `master_tecnico` é
 * NEGADO (não ganha acesso automático a remuneração); os demais, negados.
 */
export const FOLHA_RESOURCES = ["folha_pagamento"] as const;

export type FolhaResource = (typeof FOLHA_RESOURCES)[number];

/**
 * Recursos/ações desta fatia (matriz §3 da spec). Módulos futuros (Etapa 1+)
 * estendem este union — nunca reduzem o que já está aqui.
 */
export type AuthorizationResource =
  | "own_account"
  | "other_account"
  | "access_log"
  | "user_role"
  // T125 — Redefinição administrativa de MFA de OUTRA conta. Capacidade
  // própria (não `other_account`) porque o escopo de atores é diferente: só
  // `master_tecnico` (global) e `rh` (própria empresa) — `dp` é NEGADO aqui,
  // ao contrário de `other_account/manage` (que permite `dp`).
  | "mfa"
  | OrganizationalResource
  | PessoasResource
  | PontoResource
  | DocumentosResource
  | HorariosResource
  | SolicitacoesPessoasResource
  | GestorResource
  | ContatosResource
  | DadosPessoaisResource
  | DocumentosColaboradorResource
  | ContratoResource
  | OrganogramaResource
  | AusenciaResource
  | EscalaResource
  | BeneficioResource
  | PesquisaResource
  | PdiResource
  | ComentarioResource
  | DashboardResource
  | PortalResource
  | RecrutamentoResource
  | CalendarioResource
  | SuporteResource
  | RoadmapResource
  | FolhaResource;

export type AuthorizationAction =
  | "read"
  | "manage"
  | "alter"
  | "create"
  // T125 — redefinição administrativa de MFA (só recurso "mfa").
  | "reset";

export interface AuthorizationSubject {
  userId: string;
  role: AccessRole;
  companyId: string | null;
}

export interface AuthorizationTarget {
  resource: AuthorizationResource;
  action: AuthorizationAction;
  targetUserId?: string;
  /**
   * Empresa do alvo. `undefined` significa **alvo ainda não resolvido** — é o
   * estado em que o `AuthorizationGuard` chama o avaliador para recursos
   * organizacionais, já que a entidade só é carregada dentro do service. Ver
   * `evaluateOrganizacao` em rbac.evaluator.ts para o que cada fase decide.
   */
  targetCompanyId?: string | null;
  /** Só relevante para resource "user_role" + action "alter". */
  targetNewRole?: AccessRole;
  /**
   * T242 (R-221) — papel ATUAL da conta-alvo, quando ela já foi carregada.
   * `undefined` é "não resolvido": quem depende dele nega por padrão.
   */
  targetRole?: AccessRole;
}

export function isOrganizationalResource(
  resource: AuthorizationResource,
): resource is OrganizationalResource {
  return (ORGANIZATIONAL_RESOURCES as readonly string[]).includes(resource);
}

export function isPessoasResource(
  resource: AuthorizationResource,
): resource is PessoasResource {
  return (PESSOAS_RESOURCES as readonly string[]).includes(resource);
}

export function isGestorResource(
  resource: AuthorizationResource,
): resource is GestorResource {
  return (GESTOR_RESOURCES as readonly string[]).includes(resource);
}

export function isPontoResource(
  resource: AuthorizationResource,
): resource is PontoResource {
  return (PONTO_RESOURCES as readonly string[]).includes(resource);
}

export function isDocumentosResource(
  resource: AuthorizationResource,
): resource is DocumentosResource {
  return (DOCUMENTOS_RESOURCES as readonly string[]).includes(resource);
}

export function isHorariosResource(
  resource: AuthorizationResource,
): resource is HorariosResource {
  return (HORARIOS_RESOURCES as readonly string[]).includes(resource);
}

export function isSolicitacoesPessoasResource(
  resource: AuthorizationResource,
): resource is SolicitacoesPessoasResource {
  return (SOLICITACOES_PESSOAS_RESOURCES as readonly string[]).includes(
    resource,
  );
}

export function isContatosResource(
  resource: AuthorizationResource,
): resource is ContatosResource {
  return (CONTATOS_RESOURCES as readonly string[]).includes(resource);
}

export function isDocumentosColaboradorResource(
  resource: AuthorizationResource,
): resource is DocumentosColaboradorResource {
  return (DOCUMENTOS_COLABORADOR_RESOURCES as readonly string[]).includes(
    resource,
  );
}

export function isEscalaResource(
  resource: AuthorizationResource,
): resource is EscalaResource {
  return (ESCALA_RESOURCES as readonly string[]).includes(resource);
}

export function isBeneficioResource(
  resource: AuthorizationResource,
): resource is BeneficioResource {
  return (BENEFICIO_RESOURCES as readonly string[]).includes(resource);
}

export function isPesquisaResource(
  resource: AuthorizationResource,
): resource is PesquisaResource {
  return (PESQUISA_RESOURCES as readonly string[]).includes(resource);
}

export function isAusenciaResource(
  resource: AuthorizationResource,
): resource is AusenciaResource {
  return (AUSENCIA_RESOURCES as readonly string[]).includes(resource);
}

export function isContratoResource(
  resource: AuthorizationResource,
): resource is ContratoResource {
  return (CONTRATO_RESOURCES as readonly string[]).includes(resource);
}

export function isOrganogramaResource(
  resource: AuthorizationResource,
): resource is OrganogramaResource {
  return (ORGANOGRAMA_RESOURCES as readonly string[]).includes(resource);
}

export function isDadosPessoaisResource(
  resource: AuthorizationResource,
): resource is DadosPessoaisResource {
  return (DADOS_PESSOAIS_RESOURCES as readonly string[]).includes(resource);
}

export function isComentarioResource(
  resource: AuthorizationResource,
): resource is ComentarioResource {
  return (COMENTARIO_RESOURCES as readonly string[]).includes(resource);
}

export function isDashboardResource(
  resource: AuthorizationResource,
): resource is DashboardResource {
  return (DASHBOARD_RESOURCES as readonly string[]).includes(resource);
}

export function isRecrutamentoResource(
  resource: AuthorizationResource,
): resource is RecrutamentoResource {
  return (RECRUTAMENTO_RESOURCES as readonly string[]).includes(resource);
}

export function isPortalResource(
  resource: AuthorizationResource,
): resource is PortalResource {
  return (PORTAL_RESOURCES as readonly string[]).includes(resource);
}

export function isPdiResource(
  resource: AuthorizationResource,
): resource is PdiResource {
  return (PDI_RESOURCES as readonly string[]).includes(resource);
}

export function isCalendarioResource(
  resource: AuthorizationResource,
): resource is CalendarioResource {
  return (CALENDARIO_RESOURCES as readonly string[]).includes(resource);
}

export function isSuporteResource(
  resource: AuthorizationResource,
): resource is SuporteResource {
  return (SUPORTE_RESOURCES as readonly string[]).includes(resource);
}

export function isRoadmapResource(
  resource: AuthorizationResource,
): resource is RoadmapResource {
  return (ROADMAP_RESOURCES as readonly string[]).includes(resource);
}

export function isFolhaResource(
  resource: AuthorizationResource,
): resource is FolhaResource {
  return (FOLHA_RESOURCES as readonly string[]).includes(resource);
}
