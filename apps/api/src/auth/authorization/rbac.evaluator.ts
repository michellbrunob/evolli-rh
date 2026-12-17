import {
  AuthorizationAction,
  AuthorizationResource,
  AuthorizationSubject,
  AuthorizationTarget,
  isAusenciaResource,
  isEscalaResource,
  isBeneficioResource,
  isPesquisaResource,
  isPdiResource,
  isComentarioResource,
  isDashboardResource,
  isPortalResource,
  isRecrutamentoResource,
  isCalendarioResource,
  isFolhaResource,
  isSuporteResource,
  isRoadmapResource,
  isContatosResource,
  isContratoResource,
  isOrganogramaResource,
  isDadosPessoaisResource,
  isDocumentosColaboradorResource,
  isDocumentosResource,
  isHorariosResource,
  isSolicitacoesPessoasResource,
  isOrganizationalResource,
  isGestorResource,
  isPessoasResource,
  isPontoResource,
} from "./permission.types";

/**
 * Avaliador puro RBAC/ABAC — negação por padrão (spec §5). Nenhuma
 * dependência de banco/HTTP: recebe o sujeito (usuário autenticado) e o
 * alvo (recurso + ação + escopo), decide permitir/negar. Guard/controller
 * resolvem o alvo antes de chamar isto.
 */
/** T221 — recursos de conta: o acesso total do master não muda as regras. */
const RECURSOS_DE_CONTA: ReadonlySet<AuthorizationResource> = new Set([
  "user_role",
  "own_account",
  "mfa",
  "access_log",
]);

export function evaluatePermission(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  // T221 — decisão da proprietária (2026-11-30): o `master_tecnico`
  // (administrador global, cargo de confiança) tem acesso TOTAL a todos os
  // recursos de todas as empresas, para manutenção e rastreamento. A única
  // exceções são as regras de CONTA, que seguem como estavam: atribuição de
  // papel (`user_role`, regra da T030 — ninguém é promovido a
  // `master_tecnico` pelas rotas comuns; o provisionamento é o comando de
  // servidor `provisionar:master`), a própria conta (`own_account`), a
  // redefinição de MFA (`mfa`, nunca a própria) e a trilha (`access_log`,
  // só leitura). Toda leitura de dado sensível dele vai para a trilha
  // (AuthorizationGuard). Os demais papéis seguem exatamente a matriz.
  //
  // T234 (D1) — o Calendário do RH é a outra exceção: o master técnico só
  // lê. O ramo próprio decide.
  //
  // T258 (F9) — a Folha de Pagamento segue a regra geral: o master técnico,
  // cargo de confiança, tem acesso total (decisão da proprietária,
  // 14/12/2026), e cada leitura vai para a trilha.
  if (
    subject.role === "master_tecnico" &&
    !RECURSOS_DE_CONTA.has(target.resource) &&
    !isCalendarioResource(target.resource)
  ) {
    return true;
  }
  switch (target.resource) {
    case "own_account":
      return evaluateOwnAccount(subject, target);
    case "other_account":
      return evaluateOtherAccount(subject, target);
    case "access_log":
      return evaluateAccessLog(subject, target);
    case "user_role":
      return evaluateUserRole(subject, target);
    case "mfa":
      return evaluateMfaReset(subject, target);
    default:
      // Recursos organizacionais (Etapa 1, Fatia 1), de pessoas (Fatia 2) e de
      // jornada/ponto (Etapa 3), cada um em seu próprio ramo. Mantém a negação
      // por padrão: qualquer recurso não reconhecido continua bloqueado.
      if (isOrganizationalResource(target.resource)) {
        return evaluateOrganizacao(subject, target);
      }
      if (isPessoasResource(target.resource)) {
        return evaluatePessoas(subject, target);
      }
      if (isGestorResource(target.resource)) {
        return evaluateGestor(subject, target);
      }
      if (isPontoResource(target.resource)) {
        return evaluatePonto(subject, target);
      }
      if (isDocumentosResource(target.resource)) {
        return evaluateDocumentos(subject, target);
      }
      if (isHorariosResource(target.resource)) {
        return evaluateHorarios(subject, target);
      }
      if (isSolicitacoesPessoasResource(target.resource)) {
        return evaluateSolicitacoesPessoas(subject, target);
      }
      if (isContatosResource(target.resource)) {
        return evaluateContatos(subject, target);
      }
      if (isDadosPessoaisResource(target.resource)) {
        return evaluateDadosPessoais(subject, target);
      }
      if (isContratoResource(target.resource)) {
        // T215 — mesma matriz dos dados pessoais: rh e dp leem e editam na
        // empresa ativa; master_tecnico so le; os demais, negados.
        return evaluateDadosPessoais(subject, target);
      }
      if (isOrganogramaResource(target.resource)) {
        // T230 — a matriz do contrato (o gestor direto é dele).
        return evaluateDadosPessoais(subject, target);
      }
      if (isDocumentosColaboradorResource(target.resource)) {
        return evaluateDocumentosColaborador(subject, target);
      }
      if (isAusenciaResource(target.resource)) {
        return evaluateAusencia(subject, target);
      }
      if (isBeneficioResource(target.resource)) {
        // T215 — mesma matriz das ausências.
        return evaluateAusencia(subject, target);
      }
      if (isPesquisaResource(target.resource)) {
        return evaluatePesquisa(subject, target);
      }
      if (isPdiResource(target.resource)) {
        return evaluatePdi(subject, target);
      }
      if (isComentarioResource(target.resource)) {
        return evaluateComentario(subject, target);
      }
      if (isDashboardResource(target.resource)) {
        return evaluateDashboard(subject, target);
      }
      if (isPortalResource(target.resource)) {
        return evaluatePortal(subject, target);
      }
      if (isRecrutamentoResource(target.resource)) {
        return evaluateRecrutamento(subject, target);
      }
      if (isCalendarioResource(target.resource)) {
        return evaluateCalendario(subject, target);
      }
      if (isSuporteResource(target.resource)) {
        return evaluateSuporte(subject, target);
      }
      if (isRoadmapResource(target.resource)) {
        return evaluateRoadmap(subject, target);
      }
      if (isFolhaResource(target.resource)) {
        return evaluateFolha(subject, target);
      }
      if (isEscalaResource(target.resource)) {
        // T215 — mesma matriz das ausências (rh e dp operam na empresa
        // ativa; master_tecnico só lê; os demais, negados).
        return evaluateAusencia(subject, target);
      }
      return false;
  }
}

function evaluateOwnAccount(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action !== "read" && target.action !== "manage") {
    return false;
  }
  // Sem targetUserId explícito, assume-se "a própria conta" (uso típico:
  // GET /users/me). Com targetUserId, só permite se for o próprio.
  return (
    target.targetUserId === undefined || target.targetUserId === subject.userId
  );
}

function evaluateOtherAccount(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action === "read") {
    // T120 — Listagem paginada (`GET /v1/users`): não há alvo individual, só
    // capacidade (mesmo padrão de fase 1 de `evaluateOrganizacao`/
    // `evaluatePonto` — o escopo real, empresa própria vs. global, é aplicado
    // no service a partir da SESSÃO, nunca de um `companyId` enviado pelo
    // cliente). `admin_tecnico` fica de fora aqui pelo mesmo motivo de
    // `manage` abaixo: convergiu para bootstrap/histórico (CG-RBAC-01, ADR
    // 0012), não administra nem lista contas de terceiro.
    if (subject.role === "master_tecnico") {
      return true;
    }
    if (subject.role === "rh" || subject.role === "dp") {
      return subject.companyId !== null;
    }
    return false;
  }

  if (target.action !== "manage") {
    return false;
  }
  if (target.targetUserId === subject.userId) {
    // Gestão de "outro" usuário nunca é o próprio — negado por padrão aqui;
    // autoatendimento passa por "own_account".
    return false;
  }
  if (subject.role === "master_tecnico") {
    // Escopo: instância inteira. `master_tecnico` administra contas de acesso em
    // qualquer empresa (T030); a atribuição de PAPÉIS é regida por
    // `evaluateUserRole`, que impede promover alguém a `master_tecnico`.
    // `admin_tecnico` NÃO gerencia contas (CG-RBAC-01, ADR 0012): converge para
    // bootstrap/histórico e cai na negação por padrão abaixo.
    return true;
  }
  if (subject.role === "rh") {
    return isSameCompany(subject, target);
  }
  if (subject.role === "dp") {
    // T242 (R-221) — o DP só gerencia (desativa, encerra sessão) contas de
    // colaborador e de gestor. Conta de RH, de outro DP ou de leitura fica
    // com o RH. Papel do alvo não resolvido: negado.
    return (
      isSameCompany(subject, target) &&
      (target.targetRole === "colaborador" || target.targetRole === "gestor")
    );
  }
  return false;
}

/**
 * Redefinição administrativa de MFA de OUTRA conta (T125).
 *
 * Escopo confirmado no ticket: só `master_tecnico` (instância inteira) e `rh`
 * (própria empresa). `dp` é NEGADO — diferença deliberada em relação a
 * `other_account/manage` (que permite `dp`), por isso esta capacidade é
 * própria e não reusa `other_account`. Nunca é o próprio usuário (reset do
 * próprio MFA não passa por aqui). O ato é sempre "remover fator + forçar nova
 * configuração"; este avaliador só decide QUEM pode disparar isso sobre quem.
 */
function evaluateMfaReset(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action !== "reset") {
    return false;
  }
  if (
    target.targetUserId !== undefined &&
    target.targetUserId === subject.userId
  ) {
    // Reset administrativo é sempre sobre outra conta.
    return false;
  }
  if (subject.role === "master_tecnico") {
    return true;
  }
  if (subject.role === "rh") {
    return isSameCompany(subject, target);
  }
  // `dp` e todos os demais: negados.
  return false;
}

function evaluateAccessLog(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action !== "read") {
    return false;
  }
  // `master_tecnico` (T030) lê a trilha em escopo global — a consulta abrange
  // as duas empresas, sem depender de filtro do cliente (o serviço de auditoria
  // não confina a consulta por empresa; para um papel global isso é o desejado).
  // A própria leitura gera evento `audit_log_read` (fail-closed, sem recursão).
  // `admin_tecnico` deixa de ler a trilha (CG-RBAC-01, ADR 0012): converge para
  // bootstrap/histórico e não opera a auditoria. `auditor`/`dpo` seguem não
  // provisionados (ADR 0010, decisão 4); `dpo` está formalmente depreciado
  // (ADR 0012) — nenhum papel comum ganha acesso (deny-by-default).
  return (
    subject.role === "master_tecnico" ||
    subject.role === "auditor" ||
    subject.role === "dpo"
  );
}

function evaluateUserRole(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action === "alter") {
    if (!target.targetUserId || target.targetUserId === subject.userId) {
      // Ninguém altera o próprio papel/escopo — previne autoelevação.
      return false;
    }
  } else if (target.action !== "create") {
    return false;
  } else if (target.targetUserId === subject.userId) {
    // T242 (R-223) — reativar é "criar de novo" uma conta existente: nunca a
    // própria.
    return false;
  }

  // Nenhuma rota comum cria, atribui, remove ou promove alguém a um papel
  // NÃO PROVISIONÁVEL:
  // - `master_tecnico` (T030; Constituição, Princípio II) e `admin_tecnico`
  //   (CG-RBAC-01, ADR 0012): perfis privilegiados; o Master exige runbook
  //   próprio (MFA) e o admin converge para bootstrap/histórico.
  // - `dpo` (CG-DPO-01, ADR 0012) e `auditor` (CG-DPO-03): papéis legados NÃO
  //   provisionados nesta fase. `dpo` está formalmente depreciado; `auditor`
  //   tem escopo pendente (DP-7, ADR 0005 Emenda 1 item 3; ADR 0010 decisão 4)
  //   e não deve ser provisionado. Ambos os valores permanecem no enum, no
  //   schema, nas migrations e no histórico (não são removidos); só a
  //   atribuição por rota é recusada. A capacidade latente de leitura da trilha
  //   (`evaluateAccessLog`) permanece inalterada para registros históricos.
  // O bloqueio vale para TODOS os atores — ninguém se autoperpetua nem cunha
  // um papel não provisionável por aqui.
  if (
    target.targetNewRole === "master_tecnico" ||
    target.targetNewRole === "admin_tecnico" ||
    target.targetNewRole === "dpo" ||
    target.targetNewRole === "auditor"
  ) {
    return false;
  }

  if (subject.role === "master_tecnico") {
    // Administra papéis COMUNS em qualquer empresa (escopo global, T030). Os
    // papéis privilegiados já foram bloqueados acima.
    return true;
  }
  if (subject.role === "rh") {
    // RH atribui papéis comuns na própria empresa (privilegiados já bloqueados).
    return isSameCompany(subject, target);
  }
  // `admin_tecnico` deixa de atribuir papéis (CG-RBAC-01): cai aqui, negado.
  return false;
}

/**
 * Estrutura organizacional (Etapa 1 — Fatia 1, spec §8; ADR 0006).
 *
 * Avaliado em **duas fases**, porque o alvo organizacional não é um
 * `AccessUser` e o `AuthorizationGuard` não o carrega:
 *
 * 1. **Capacidade** (`targetCompanyId === undefined`) — roda no guard. Decide
 *    só se o papel pode, em princípio, executar esta ação sobre este tipo de
 *    recurso. Não concede acesso a dado nenhum: a requisição apenas chega ao
 *    service.
 * 2. **Escopo** (`targetCompanyId` definido) — roda no service, depois de
 *    resolver a empresa da entidade. É aqui que a fronteira por empresa é
 *    aplicada.
 *
 * O isolamento não depende de o service lembrar de chamar a fase 2: toda
 * consulta do módulo organizacional já é construída com o filtro de empresa
 * derivado da sessão (ver `escopoEmpresa` em organizacao/escopo.util.ts), de
 * modo que um ator fora do escopo não encontra a linha. A fase 2 é a checagem
 * explícita adicional sobre a entidade carregada.
 *
 * Departamento e Area são recurso, nunca escopo: a fronteira continua sendo
 * `empresa` (Baseline V1, item 2).
 */
function evaluateOrganizacao(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    // `admin_tecnico` NÃO tem mais visão nem gestão global da estrutura
    // organizacional (CG-RBAC-01, ADR 0012): a exceção temporária da Emenda 1
    // da ADR 0005 converge para `master_tecnico`. `admin_tecnico` cai na
    // negação por padrão (default) abaixo — reservado a bootstrap/histórico.

    // Perfil global controlado (T030; Constituição, Princípio II): lê e
    // administra a estrutura organizacional de qualquer empresa. Toda consulta
    // em escopo global é auditada (registrarConsultaAmpla, fail-safe). É o
    // ÚNICO acesso global standing (ADR 0012).
    case "master_tecnico":
      return true;

    // Matriz §8: lê e administra a estrutura da própria empresa.
    case "rh":
      // Criar uma empresa nova está fora de "própria empresa" — a empresa
      // criada, por definição, não é a do ator, e conceder isso ampliaria o
      // escopo do papel por interpretação. Só escopo global cria empresa.
      if (target.resource === "empresa" && target.action === "create") {
        return false;
      }
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    // Matriz §8: leitura na própria empresa, sem escrita.
    case "dp":
      if (target.action !== "read") {
        return false;
      }
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    // Matriz §8: "Leitura de `centro_custo` e estrutura mínima". Só a parte
    // inequívoca é concedida — `centro_custo`. "Estrutura mínima" não define
    // quais nós nem em que profundidade; conceder por interpretação seria
    // decidir escopo de acesso por suposição, o que a spec proíbe. Os demais
    // recursos ficam negados até deliberação explícita.
    case "financeiro":
      if (target.action !== "read" || target.resource !== "centro_custo") {
        return false;
      }
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    // `gestor`: a matriz marca leitura "restrita". A ADR 0015 (T151) resolveu
    // DP-8 — mas SOMENTE para o recurso `gestor_equipe`, por atribuição
    // explícita a equipes. A estrutura organizacional em si continua negada:
    // ver a equipe que se gerencia não é administrar o catálogo de equipes.
    //
    // `auditor` e `dpo`: não são provisionados nesta fatia e seu escopo é
    // pendência declarada (DP-7, Emenda 1 da ADR 0005, item 3). O critério de
    // aceite da spec §12 exige que não sejam provisionáveis por nenhum fluxo
    // desta fatia — negado por padrão. A leitura da trilha de auditoria
    // (`access_log`) que eles já possuem permanece inalterada.
    //
    // `colaborador`: sem acesso à estrutura nesta fatia (matriz §8).
    default:
      return false;
  }
}

/**
 * Colaboradores e vida funcional (Etapa 1 — Fatia 2, ADR 0007; spec §6).
 *
 * Mesma avaliação em **duas fases** do ramo organizacional — capacidade no
 * guard (`targetCompanyId === undefined`), escopo no service, com a empresa do
 * **vínculo** já resolvida. A fronteira é `empresa_id` do vínculo, nunca do
 * colaborador: a pessoa pode ter vínculos históricos em empresas distintas
 * (Baseline V1, item 2).
 *
 * **`admin_tecnico` é NEGADO aqui — e isso é deliberado, não omissão.**
 *
 * A exceção temporária de acesso global (Emenda 1 da ADR 0005) foi concedida
 * sobre a estrutura organizacional da Fatia 1, que declaradamente não continha
 * dado pessoal. Estendê-la a este domínio por herança ampliaria materialmente
 * uma exceção aprovada em outro contexto — exatamente o que a Baseline V1
 * (item 8) fechou ao negar o papel neste módulo, de forma **definitiva**, não
 * apenas para esta V1. Note a assimetria com `evaluateOrganizacao`, onde
 * `admin_tecnico` retorna `true`: as duas coisas convivem por decisão
 * registrada, não por inconsistência.
 */
function evaluatePessoas(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    // Perfil global controlado (T030): LÊ dado de pessoas/vida funcional em
    // qualquer empresa; NÃO executa nenhuma mutação (admissão, efetivação,
    // retificação, movimentação) — estas seguem exclusivas de rh/dp, com
    // alçada. Leitura global auditada (registrarConsultaGlobal, fail-safe). A
    // negação de mutação é reforçada em duas camadas: aqui (só `read`) e no
    // resolver de escopo de mutação, que recusa o papel.
    case "master_tecnico":
      return target.action === "read";

    // Baseline V1, itens 7 e 12: RH e DP registram e efetivam diretamente,
    // restritos à própria empresa, sempre auditados. Não há aprovador distinto
    // do solicitante nesta V1 — quem registra responde pelo registro.
    case "rh":
    case "dp":
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    // Negados por decisão explícita, cada um por um motivo distinto:
    //
    // `admin_tecnico` — Baseline V1, item 8 (ver bloco acima).
    // `gestor`        — a ADR 0015 (T151) resolveu DP-8 criando o recurso
    //                   próprio `gestor_equipe`, com escopo por atribuição
    //                   explícita. Aqui continua negado: `colaborador` e
    //                   `vinculo_funcional` são a superfície ADMINISTRATIVA de
    //                   Pessoas (admitir, efetivar, movimentar), e DP-16 segue
    //                   pendente. A consulta do gestor tem rota e projeção
    //                   próprias, restritas aos campos da decisão 7.
    // `auditor`/`dpo` — não provisionados; escopo pendente (DP-7). A leitura
    //                   da trilha (`access_log`) que já possuem fica intacta.
    // `financeiro`    — nada na Baseline concede acesso a pessoas; mantém só
    //                   `centro_custo` da Fatia 1.
    // `colaborador`   — o que ele acessaria é o Portal do Colaborador, que não
    //                   existe (DP-23); conceder aqui exporia dado de terceiro.
    default:
      return false;
  }
}

/**
 * Gestor consultivo (T151, ADR 0015) — primeira capacidade concedida ao papel
 * `gestor` em todo o produto.
 *
 * Até a T150 o `gestor` era negado em todos os ramos, sempre pelo mesmo
 * motivo: conceder exigiria escolher a fronteira (equipe? departamento?
 * direto ou indireto?) por conta própria. A ADR 0015 escolheu — **equipe**,
 * subordinados **diretos**, com atribuição explícita e historiada —, e é só
 * esse recorte que este ramo abre. `DP-8` segue resolvida apenas aqui:
 * nenhum outro ramo muda, e o `gestor` continua negado em pessoas, ponto,
 * documentos, horários, solicitações e estrutura organizacional.
 *
 * DUAS FASES, e a distinção importa para a segurança:
 *
 *   fase 1 (aqui) — CAPACIDADE: o `gestor` pode *perguntar* por `gestor_equipe`
 *     na própria empresa. Isso não lhe dá nenhuma pessoa.
 *   fase 2 (service) — ESCOPO: quem ele vê sai de `atribuicao_gestor_equipe`
 *     vigente + alocação vigente do colaborador, resolvido a partir da sessão.
 *     Sem atribuição, a lista é vazia — **nunca** cai para a empresa inteira.
 *
 * `gestor_atribuicao` é o recurso ADMINISTRATIVO e pertence ao RH. O `gestor`
 * é negado nele de propósito: quem define o escopo não pode ser quem é
 * escopado por ele. `dp` também é negado — a decisão 9 da ADR 0015 atribui a
 * concessão de exceção ao RH, nominalmente, e negação por padrão significa
 * exatamente isso.
 */
function evaluateGestor(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  const escopoResolvido = target.targetCompanyId !== undefined;
  const naPropriaEmpresa = escopoResolvido
    ? isSameCompany(subject, target)
    : subject.companyId !== null;

  if (target.resource === "gestor_atribuicao") {
    switch (subject.role) {
      // `master_tecnico` é NEGADO aqui, e a exceção ao padrão é deliberada.
      //
      // Nos demais domínios ele lê em escopo global. Aqui não há escopo global
      // a ler: toda consulta de configuração parte da empresa do ator, e uma
      // conta global não tem empresa. Conceder `read` produziria uma permissão
      // que a rota não consegue honrar — o service responderia 404 de qualquer
      // modo —, e permissão concedida que não funciona é pior que permissão
      // negada: ela mente na matriz.
      //
      // Dar leitura global de verdade exigiria decidir QUAL empresa um leitor
      // sem empresa lista (parâmetro na query? todas, paginadas?). Isso é
      // desenho, e a ADR 0015 não o decidiu. Fica para quem decidir.

      // RH administra o escopo do gestor, restrito à própria empresa
      // (ADR 0015, decisões 6 e 9). `create` liga conta/atribui/concede;
      // `alter` encerra; `read` consulta o que está vigente.
      case "rh":
        return naPropriaEmpresa;

      // Negados, cada um por um motivo próprio:
      //
      // `gestor`        — é o SUJEITO do escopo, não o administrador dele.
      // `dp`            — a decisão 9 nomeia o RH; negação por padrão.
      // `admin_tecnico` — sem exceção global, mesmo critério de pessoas/ponto.
      // `master_tecnico`— ver o bloco acima: não há escopo global a ler.
      // demais          — nada na ADR 0015 lhes concede nada.
      default:
        return false;
    }
  }

  // `gestor_equipe` — consulta. Só leitura existe.
  if (target.action !== "read") return false;

  switch (subject.role) {
    // `master_tecnico` é NEGADO pelo mesmo motivo do recurso irmão: a consulta
    // resolve o escopo a partir da sessão, e uma conta sem empresa resolve
    // para vazio. Conceder devolveria sempre lista vazia — uma permissão que
    // não permite nada.

    // O gestor consulta o próprio escopo. A empresa vem da sessão; a equipe,
    // da atribuição vigente — nenhuma das duas do cliente.
    case "gestor":
      return naPropriaEmpresa;

    // RH lê para conferir o que configurou, na própria empresa — sem isso,
    // administrar o escopo às cegas seria a única opção.
    case "rh":
      return naPropriaEmpresa;

    default:
      return false;
  }
}

/**
 * Jornada e Ponto (Etapa 3, ADR 0008; Baseline Jornada V1, decisão 5).
 *
 * Mesma avaliação em **duas fases** dos ramos anteriores — capacidade no guard
 * (`targetCompanyId === undefined`), escopo no service, com a empresa do
 * **vínculo** já resolvida. A fronteira continua sendo `empresa_id`; esta
 * fatia não introduz nenhuma nova.
 *
 * **A lista de quem pode é exatamente `rh` e `dp`, e nada mais.** A Baseline
 * (decisão 5) preencheu duas células de uma matriz que estava inteiramente
 * vazia; toda célula não preenchida continua negada — não "aberta a
 * interpretação".
 *
 * **`admin_tecnico` é NEGADO — deliberado, não omissão.** Pelo mesmo raciocínio
 * já aplicado em `evaluatePessoas`: a exceção de acesso global (Emenda 1 da
 * ADR 0005) foi concedida sobre estrutura organizacional sem dado pessoal, e
 * dado de comportamento/presença está na mesma categoria de sensibilidade que
 * motivou a negação em Pessoas. Note de novo a assimetria com
 * `evaluateOrganizacao`, onde o papel retorna `true`: as duas coisas convivem
 * por decisão registrada.
 *
 * Não há ação `manage` nem `alter` neste domínio — o evento é imutável
 * (decisão 4) e não existe aprovação nem fechamento (decisão 7). Só `create` e
 * `read` são reconhecidos; qualquer outra ação cai na negação por padrão,
 * mesmo vinda de `rh`/`dp`.
 */
function evaluatePonto(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action !== "create" && target.action !== "read") {
    return false;
  }

  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    // Perfil global controlado (T030): LÊ dado de jornada/ponto de qualquer
    // empresa; NUNCA registra evento nem ajuste (`create` é negado) — o registro
    // de ponto segue exclusivo de rh/dp. Leitura de ponto já é auditada por si
    // (`ponto_consultado`), inclusive a do Master.
    case "master_tecnico":
      return target.action === "read";

    case "rh":
    case "dp":
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    // Negados, cada um por um motivo próprio já registrado:
    //
    // `admin_tecnico` — Baseline Jornada V1, decisão 5 (ver bloco acima).
    // `gestor`        — DP-3J-12 segue PENDENTE. A ADR 0015 resolveu DP-8
    //                   (quem é a equipe), não o que o gestor vê de ponto:
    //                   "gestor aprova o ponto da equipe" é o fluxo natural do
    //                   domínio e continua sem decisão. O "resumo de jornada"
    //                   da decisão 7 não existe como contrato — adiado para a
    //                   T152, deliberadamente fora da T151.
    // `colaborador`   — o que ele acessaria é o Portal do Colaborador, fora de
    //                   escopo (spec §4); conceder exporia dado de terceiro.
    // `auditor`/`dpo` — leem a trilha (`access_log`), que é outro escopo; o
    //                   dado de ponto em si é pendência própria (DP-3J-05).
    // `financeiro`    — nada na Baseline concede acesso a ponto.
    default:
      return false;
  }
}

/**
 * Documentos — V1 de METADADOS (Etapa 2, ADR 0011, T008).
 *
 * Mesma avaliação em **duas fases** dos ramos organizacional e de pessoas —
 * capacidade no guard (`targetCompanyId === undefined`), escopo no service, com
 * a empresa do documento já resolvida. A fronteira é `empresa_id`, sem variante
 * global (ADR 0011, decisão 5).
 *
 * **`admin_tecnico` é NEGADO aqui — deliberado, não omissão.** Documento sobre
 * colaborador é dado pessoal desse colaborador; a Baseline V1 item 8 (ADR 0007)
 * e a decisão 6 da ADR 0011 negam o papel neste domínio. A exceção de acesso
 * global da Emenda 1 da ADR 0005 (estrutura sem dado pessoal) não se estende
 * por herança — mesma assimetria já registrada em `evaluatePessoas`.
 *
 * Distribuição de capacidade (ADR 0011, decisões aprovadas de Nível 1):
 * - `rh`: catálogo (criar/alterar/ler), metadado (criar/alterar/ler) e
 *   solicitação (criar/ler);
 * - `dp`: **lê** o catálogo (para referenciá-lo), mas **não** o cria nem altera
 *   ("apenas RH" — Emenda 1); metadado (criar/alterar/ler) e solicitação
 *   (criar/ler);
 * - demais papéis: negados.
 */
/**
 * Central de Solicitações de Pessoas (T139) — matriz de `PD-SOL-01`.
 *
 * **Só `rh` opera.** A decisão fechou que "RH recebe, analisa e registra a
 * decisão operacional final"; nenhum outro papel recebeu capacidade, e
 * conceder por conveniência seria inventar alçada:
 *
 * - `dp` é negado. Ele opera `solicitacoes-documento` e `ajuste_ponto` porque
 *   aquelas decisões o incluem — esta não o menciona, e negação por padrão
 *   significa exatamente isso.
 * - `gestor` é negado. `PD-SOL-01` o definiu como **consultivo**, e consultivo
 *   não é uma capacidade de RBAC: ele não aprova, não recusa e não altera
 *   registro trabalhista. Enquanto "consultivo" não virar uma capacidade
 *   própria e segura (com escopo de equipe decidido), não há o que conceder.
 * - `colaborador` é negado. Não existe vínculo autenticado
 *   `AccessUser <-> Colaborador` (DP-23, deliberadamente não materializado),
 *   então não há como provar que a solicitação é dele — conceder aqui seria
 *   simular uma identidade que o sistema não tem. O RH registra em nome do
 *   colaborador, como já ocorre em `solicitacoes-documento`.
 * - Diretoria não existe como papel: escalonamento excepcional acontece fora do
 *   sistema e não vira endpoint nem capacidade.
 * - `master_tecnico` LÊ (escopo global, auditado) e **não muta** — mesma regra
 *   dos demais domínios de dado pessoal e do contrato T065 §5, que o proíbe
 *   explicitamente de enviar, revisar, encaminhar ou recusar.
 */
function evaluateSolicitacoesPessoas(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (
    target.action !== "create" &&
    target.action !== "read" &&
    // `alter` é a execução de uma transição de estado aprovada.
    target.action !== "alter"
  ) {
    return false;
  }

  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    case "master_tecnico":
      return target.action === "read";

    case "rh":
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    default:
      // dp, gestor, colaborador, financeiro, admin_tecnico, auditor, dpo.
      return false;
  }
}

/**
 * Contatos do colaborador (T169) — matriz da ficha de tratamento aprovada em
 * 2026-10-16 (A2 restrita).
 *
 * - `rh` e `dp` leem e editam na **empresa ativa**.
 * - `master_tecnico` LÊ em **qualquer empresa** (Emenda 1 da ADR 0012). Com
 *   empresa ativa, lê **dentro dela**, como em todo o resto (T163); sem
 *   seleção, lê na empresa do vínculo do colaborador, que o service resolve e
 *   audita. T181 — NÃO edita (decisão da proprietária de 2026-10-23: a edição
 *   da ficha é só de RH e DP).
 * - `gestor`, `colaborador` e os demais: sem acesso.
 *
 * Só `read` e `alter`. `create` não é ação própria — gravar contato pela
 * primeira vez é a mesma edição do registro, sob o mesmo `alter` —, e
 * exportação e exclusão não têm rota, então não têm ação.
 *
 * DUAS FASES, como nos ramos de pessoas e documentos: sem empresa-alvo, decide
 * a CAPACIDADE; com a empresa do vínculo já resolvida pelo service, decide a
 * FRONTEIRA.
 */
function evaluateContatos(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action !== "read" && target.action !== "alter") {
    return false;
  }

  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    case "master_tecnico":
      // T181 — só leitura: a edição da ficha é de RH e DP.
      if (target.action !== "read") {
        return false;
      }
      if (!escopoResolvido) {
        return true;
      }
      if (target.targetCompanyId === null) {
        return false;
      }
      // Sem empresa ativa, global; com empresa ativa, só ela.
      return subject.companyId === null || isSameCompany(subject, target);

    case "rh":
    case "dp":
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    default:
      // gestor, colaborador, financeiro, admin_tecnico, auditor, dpo.
      return false;
  }
}

/**
 * Dados pessoais e endereco do colaborador (T177, Modulo 1 do cadastro).
 *
 * - `rh` e `dp` leem e editam na **empresa ativa**.
 * - `master_tecnico` LE em **qualquer empresa** (Emenda 2 da ADR 0012), no
 *   mesmo desenho dos contatos: com empresa ativa, le **dentro dela** (T163);
 *   sem selecao, le na empresa do vinculo do colaborador, que o service
 *   resolve e audita. T181 — NAO edita (decisao da proprietaria de
 *   2026-10-23: a edicao da ficha e so de RH e DP).
 * - `gestor`, `colaborador` e os demais: sem acesso.
 *
 * So `read` e `alter`, como nos contatos. A criacao na admissao passa pela
 * capacidade de admitir (`colaborador`/`create`) e e reavaliada aqui com a
 * empresa ativa. Duas fases: sem empresa-alvo decide a CAPACIDADE; com ela, a
 * FRONTEIRA.
 */
function evaluateDadosPessoais(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action !== "read" && target.action !== "alter") {
    return false;
  }

  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    case "master_tecnico":
      // T181 — so leitura: a edicao da ficha e de RH e DP.
      if (target.action !== "read") {
        return false;
      }
      if (!escopoResolvido) {
        return true;
      }
      if (target.targetCompanyId === null) {
        return false;
      }
      // Sem empresa ativa, global; com empresa ativa, so ela.
      return subject.companyId === null || isSameCompany(subject, target);

    case "rh":
    case "dp":
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    default:
      // gestor, colaborador, financeiro, admin_tecnico, auditor, dpo.
      return false;
  }
}

/**
 * T213 — documentos do colaborador com arquivo (ADR 0021). Duas fases, como
 * nos dados pessoais: sem empresa-alvo decide a CAPACIDADE; com ela, a
 * FRONTEIRA.
 *
 * - `rh` e `dp`: lista, envio, troca, remoção e download, só na própria
 *   empresa.
 * - `master_tecnico`: só a lista e o estado (`documento_colaborador`/`read`),
 *   com empresa ativa; nunca o conteúdo nem escrita.
 * - Demais papéis: negados em tudo.
 */
function evaluateDocumentosColaborador(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  const conteudo = target.resource === "conteudo_documento_colaborador";
  const acoes: readonly AuthorizationAction[] = conteudo
    ? ["read"]
    : ["read", "create", "alter"];
  if (!acoes.includes(target.action)) {
    return false;
  }
  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    case "master_tecnico":
      if (conteudo || target.action !== "read") {
        return false;
      }
      if (!escopoResolvido) {
        return true;
      }
      // Só com empresa ativa, e só nela.
      return subject.companyId !== null && isSameCompany(subject, target);

    case "rh":
    case "dp":
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    default:
      // gestor, colaborador, financeiro, admin_tecnico, auditor, dpo.
      return false;
  }
}

/**
 * T215 — Férias e ausências. Duas fases: sem empresa-alvo decide a
 * CAPACIDADE; com ela, a FRONTEIRA.
 *
 * - `rh` e `dp`: leem, registram e decidem, só na própria empresa.
 * - `master_tecnico`: só lê, e só com empresa ativa.
 * - Os demais papéis: negados.
 */
function evaluateAusencia(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  const acoes: readonly AuthorizationAction[] = ["read", "create", "alter"];
  if (!acoes.includes(target.action)) {
    return false;
  }
  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    case "master_tecnico":
      // O arquivo anexado (atestado) nunca: o master vê só o registro.
      if (target.resource === "anexo_ausencia") return false;
      if (target.action !== "read" || subject.companyId === null) {
        return false;
      }
      return escopoResolvido ? isSameCompany(subject, target) : true;

    case "rh":
    case "dp":
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    default:
      // gestor, colaborador, financeiro, admin_tecnico, auditor, dpo.
      return false;
  }
}

/**
 * T216 — Pesquisas. `pesquisa`: `rh` e `dp` leem, criam e alteram na
 * empresa ativa; o `master_tecnico` só lê, com empresa ativa.
 * `resposta_pesquisa` (respostas com a pessoa): só `rh` e `dp`, só leitura.
 * Os demais papéis, negados.
 */
function evaluatePesquisa(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.resource === "resposta_pesquisa") {
    if (target.action !== "read") return false;
    if (subject.role !== "rh" && subject.role !== "dp") return false;
    return target.targetCompanyId !== undefined
      ? isSameCompany(subject, target)
      : subject.companyId !== null;
  }
  return evaluateAusencia(subject, target);
}

/**
 * T218 — Desenvolvimento (PDI), D3. Duas fases, como os demais ramos: sem
 * empresa-alvo decide a CAPACIDADE; com ela, a FRONTEIRA (mesma empresa).
 * O escopo do gestor (time e PDIs em que é responsável) é do service.
 */
function evaluatePdi(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  const permitidos: Readonly<
    Record<string, Partial<Record<string, readonly string[]>>>
  > = {
    pdi: {
      read: ["rh", "dp", "gestor", "master_tecnico"],
      create: ["rh", "dp"],
      alter: ["rh", "dp"],
    },
    conducao_pdi: { alter: ["rh", "dp", "gestor"] },
    nota_privada_pdi: { read: ["rh", "gestor"], alter: ["rh", "gestor"] },
    anexo_pdi: { read: ["rh", "dp", "gestor"] },
    modelo_pdi: {
      read: ["rh", "dp", "master_tecnico"],
      create: ["rh", "dp"],
      alter: ["rh", "dp"],
    },
    reuniao_1a1: {
      read: ["rh", "dp", "gestor"],
      create: ["rh", "dp", "gestor"],
      alter: ["rh", "dp", "gestor"],
    },
    nota_privada_1a1: { read: ["rh", "gestor"], alter: ["rh", "gestor"] },
    lembrete_1a1: { read: ["rh", "dp"], create: ["rh", "dp"] },
  };
  const papeis = permitidos[target.resource]?.[target.action] ?? [];
  if (!papeis.includes(subject.role)) return false;
  // Todos exigem empresa ativa (o master também: sem ela, nada a ler).
  if (subject.companyId === null) return false;
  return target.targetCompanyId !== undefined
    ? isSameCompany(subject, target)
    : true;
}

/**
 * T223 — Relatório do ano (Dashboard): só leitura, `rh` e `dp`, com empresa
 * ativa. Duas fases, como os demais ramos. O `master_tecnico` já passou
 * pelo acesso total no topo; o service exige dele a empresa ativa.
 */
function evaluateDashboard(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (target.action !== "read") return false;
  if (subject.role !== "rh" && subject.role !== "dp") return false;
  if (subject.companyId === null) return false;
  return target.targetCompanyId !== undefined
    ? isSameCompany(subject, target)
    : true;
}

/**
 * T224 — Portal do colaborador, lado do RH (convites e aprovação das
 * alterações de dados): só `rh` e `dp`, com empresa ativa, em `read`,
 * `create` e `alter`. O `colaborador` é negado aqui: as rotas dele são as do
 * próprio Portal, com o escopo resolvido pela sessão.
 */
function evaluatePortal(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (!["read", "create", "alter"].includes(target.action)) return false;
  if (subject.role !== "rh" && subject.role !== "dp") return false;
  if (subject.companyId === null) return false;
  return target.targetCompanyId !== undefined
    ? isSameCompany(subject, target)
    : true;
}

/**
 * T229 — Recrutamento (D-05): só `rh`, com empresa ativa. `recrutamento` em
 * `read`, `create` e `alter`; `curriculo_candidato` só em `read`. O
 * `master_tecnico` já passou pelo acesso total no topo. Duas fases, como os
 * demais ramos: o service confere a empresa de cada vaga, candidatura ou
 * talento contra a empresa ativa.
 */
function evaluateRecrutamento(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  const acoes =
    target.resource === "curriculo_candidato"
      ? ["read"]
      : ["read", "create", "alter"];
  if (!acoes.includes(target.action)) return false;
  if (subject.role !== "rh") return false;
  if (subject.companyId === null) return false;
  return target.targetCompanyId !== undefined
    ? isSameCompany(subject, target)
    : true;
}

/**
 * T234 — Calendário do RH (D1). Duas fases, como os demais ramos: sem
 * empresa-alvo decide a CAPACIDADE; com ela, a FRONTEIRA.
 *
 * - `rh` e `dp`: `read`, `create` e `alter`, só com empresa ativa e na
 *   própria empresa;
 * - `master_tecnico`: só `read` (D1), com ou sem empresa ativa — sem ela, o
 *   serviço exige a empresa pedida e a leitura é auditada;
 * - os demais papéis (gestor e colaborador inclusive): negados.
 */
function evaluateCalendario(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (subject.role === "master_tecnico") return target.action === "read";
  if (!["read", "create", "alter"].includes(target.action)) return false;
  if (subject.role !== "rh" && subject.role !== "dp") return false;
  if (subject.companyId === null) return false;
  return target.targetCompanyId !== undefined
    ? isSameCompany(subject, target)
    : true;
}

/**
 * T258 — Folha de Pagamento (F9):
 * - `rh` e `dp`: `read`, `create` e `alter` na empresa ativa;
 * - `reset` (reabrir folha fechada, com justificativa): só `rh` (DF-11);
 * - `master_tecnico`: acesso total pelo ramo geral do topo (decisão da
 *   proprietária, 14/12/2026) — não chega aqui;
 * - os demais papéis: negados.
 */
function evaluateFolha(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (subject.companyId === null) return false;
  const papeis: readonly string[] =
    target.action === "reset"
      ? ["rh"]
      : target.action === "read"
        ? // Financeiro: só leitura e exportação (decisão de 14/12/2026).
          ["rh", "dp", "financeiro"]
        : ["create", "alter"].includes(target.action)
          ? ["rh", "dp"]
          : [];
  if (!papeis.includes(subject.role)) return false;
  return target.targetCompanyId !== undefined
    ? isSameCompany(subject, target)
    : true;
}

/**
 * T238 — Suporte (D1): toda conta do painel abre e acompanha os PRÓPRIOS
 * chamados (`read`, `create`, `alter`; o serviço filtra pelo solicitante).
 * O colaborador (Portal) não tem Suporte. O master técnico atende (ramo
 * geral do topo, acesso total).
 */
function evaluateSuporte(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (!["read", "create", "alter"].includes(target.action)) return false;
  return subject.role !== "colaborador";
}

/**
 * T241 — Roadmap (R-209, D1): toda conta do painel vê o quadro (`read`),
 * curte e sugere (`create`). O colaborador (Portal) não tem Roadmap. A
 * curadoria (`alter`) é só do master técnico (ramo geral do topo, e a
 * guarda própria nas rotas).
 */
function evaluateRoadmap(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (!["read", "create"].includes(target.action)) return false;
  return subject.role !== "colaborador";
}

/**
 * T219 — Comentários da ficha (D4): só `rh` e `dp`, com empresa ativa, em
 * `read`, `create` e `alter`. Duas fases, como os demais ramos.
 */
function evaluateComentario(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (!["read", "create", "alter"].includes(target.action)) return false;
  if (subject.role !== "rh" && subject.role !== "dp") return false;
  if (subject.companyId === null) return false;
  return target.targetCompanyId !== undefined
    ? isSameCompany(subject, target)
    : true;
}

function evaluateDocumentos(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (subject.role === "master_tecnico") {
    // Perfil global controlado (T030): LÊ metadados, solicitações e catálogo de
    // qualquer empresa; NÃO cria, substitui nem altera nada (metadado, catálogo
    // e conteúdo de Nível 2 seguem com rh/dp e alçada de RH/DPO). Leitura global
    // auditada (registrarConsultaGlobal, fail-safe).
    return target.action === "read";
  }
  if (subject.role !== "rh" && subject.role !== "dp") {
    // Inclui admin_tecnico, gestor, colaborador, financeiro, auditor, dpo.
    return false;
  }

  if (!podeAcaoDocumentos(subject.role, target.resource, target.action)) {
    return false;
  }

  const escopoResolvido = target.targetCompanyId !== undefined;
  return escopoResolvido
    ? isSameCompany(subject, target)
    : subject.companyId !== null;
}

/**
 * Matriz recurso × ação por papel, independente de escopo. Só `rh` e `dp`
 * chegam aqui. A única diferença entre eles é o catálogo: criar/alterar tipo é
 * exclusivo de `rh`.
 */
function podeAcaoDocumentos(
  role: "rh" | "dp",
  resource: AuthorizationResource,
  action: AuthorizationAction,
): boolean {
  switch (resource) {
    case "tipo_documento":
      if (action === "read") {
        return true; // rh e dp leem o catálogo
      }
      // Criar/alterar catálogo: apenas RH, e com aprovação de DPO registrada
      // (validada no service). `alter`/`create` de dp caem aqui como negados.
      return role === "rh" && (action === "create" || action === "alter");

    case "documento_metadado":
      // Consultar, criar e substituir (substituir usa `alter`).
      return action === "read" || action === "create" || action === "alter";

    case "solicitacao_documento":
      // Solicitar (`create`) e consultar (`read`). Não há alteração de
      // solicitação nesta V1.
      return action === "read" || action === "create";

    default:
      return false;
  }
}

/**
 * Cadastros — Horarios (T038). Tabelas de horario por empresa e vínculo
 * histórico ao colaborador.
 *
 * Mesma avaliação em **duas fases** dos ramos anteriores — capacidade no guard
 * (`targetCompanyId === undefined`), escopo no service, com a empresa da tabela
 * ou do colaborador já resolvida. A fronteira é `empresa_id`.
 *
 * **RH é o ÚNICO perfil operacional** (T037): cria tabela, altera estado
 * (desativar/reativar), vincula e encerra vínculo — sempre na própria empresa.
 * `master_tecnico` (T030) **só lê**, em escopo global; nunca cria, altera,
 * desativa nem vincula. **DP, `gestor`, `colaborador`, `financeiro`,
 * `admin_tecnico`, `auditor` e `dpo` são NEGADOS** — diferentemente de ponto
 * (que era RH+DP), aqui a alçada operacional é exclusiva de RH (T037), e a
 * matriz não deixa nenhuma célula "aberta a interpretação".
 *
 * Ações reconhecidas: `create` (tabela/vínculo), `read` (consulta) e `alter`
 * (mudança de estado da tabela e encerramento de vínculo). Não há `manage`.
 */
function evaluateHorarios(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  if (
    target.action !== "create" &&
    target.action !== "read" &&
    target.action !== "alter"
  ) {
    return false;
  }

  const escopoResolvido = target.targetCompanyId !== undefined;

  switch (subject.role) {
    // Perfil global controlado (T030): LÊ tabelas e vínculos de qualquer
    // empresa; NUNCA cria, altera, desativa nem vincula (`create`/`alter`
    // negados). A leitura global é auditada por si (`horarios.consultado`).
    case "master_tecnico":
      return target.action === "read";

    // Único operador do domínio (T037), restrito à própria empresa.
    case "rh":
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    // T182 — o DP CONSULTA as jornadas (tabelas de horário) da própria
    // empresa, por decisão da proprietária de 2026-10-23. T183 — e também a
    // jornada de cada colaborador e o histórico de vigências
    // (`vinculo_horario`), por decisão da proprietária de 2026-10-26. Criar,
    // editar, inativar, reativar, atribuir, trocar e encerrar seguem só do
    // RH (T037).
    case "dp":
      if (
        (target.resource !== "tabela_horario" &&
          target.resource !== "vinculo_horario") ||
        target.action !== "read"
      ) {
        return false;
      }
      return escopoResolvido
        ? isSameCompany(subject, target)
        : subject.companyId !== null;

    // Negados, cada um por decisão registrada:
    //
    // `dp`            — fora a consulta de jornadas (T182) e de vínculos
    //                   (T183), a alçada de horário é exclusiva de RH (T037).
    // `admin_tecnico` — mesmo raciocínio de pessoas/ponto: sem exceção global.
    // `gestor`        — a ADR 0015 resolveu DP-8, mas a leitura de HORÁRIO
    //                   pelo gestor tem rota própria em `gestor_equipe`, com
    //                   projeção restrita. Administrar tabelas de horário
    //                   segue exclusivo de RH (T037).
    // `colaborador`   — Portal do Colaborador fora de escopo.
    // `financeiro`/`auditor`/`dpo` — nada concede acesso a horários.
    default:
      return false;
  }
}

function isSameCompany(
  subject: AuthorizationSubject,
  target: AuthorizationTarget,
): boolean {
  return (
    subject.companyId !== null &&
    subject.companyId !== undefined &&
    subject.companyId === target.targetCompanyId
  );
}
