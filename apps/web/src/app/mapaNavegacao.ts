/**
 * Mapa de navegação (T159) — fonte única dos módulos, destinos e estados.
 *
 * ## O problema que este módulo resolve
 *
 * Menu é promessa. Até a T158 a navegação listava, lado a lado e sem
 * distinção, destinos que gravam no servidor e superfícies que só desenham
 * dados de exemplo. Quem navegava não tinha como saber qual era qual — e a
 * matriz da T156 mediu a proporção: a maior parte das telas-folha é estática.
 *
 * A T159 não apaga nem altera nenhuma dessas telas. Ela separa as duas coisas
 * na **arquitetura de informação**: o que opera fica na navegação primária, o
 * que é maquete fica num grupo chamado **Demonstração**, nomeado como tal.
 *
 * ## O estado vem do código, não deste arquivo
 *
 * `funcional` aqui significa, literalmente: a tela importa um cliente de
 * `src/api/` e fala com o servidor. `demonstrativo` significa que a tela lê um
 * `*.fixtures` e não emite requisição nenhuma. A classificação foi derivada da
 * fonte, tela por tela, e os testes a prendem contra o próprio código — se uma
 * tela demonstrativa passar a falar com a API, ou o contrário, o teste quebra
 * antes de o menu mentir.
 *
 * ## O que este módulo NÃO é
 *
 * **Não é autorização.** `papeis` existe para não oferecer um destino que o
 * servidor recusaria — conveniência de interface, como a spec do painel fixou
 * em §3.6. Quem decide continua sendo o RBAC, a cada requisição. Esconder um
 * item não protege nada; mostrar um item que sempre dá 403 é que atrapalha.
 *
 * **Não é roteador.** Destino continua sendo estado do shell, como desde a
 * T044. As únicas exceções estão na tabela fechada de `rotasDoShell.ts`: a URL
 * própria de "Nova admissão" (T176), a de "Colaboradores" (T178), a porta
 * principal de Gestão de Pessoas, e a de "Jornadas de trabalho" (T182).
 */

import type { IconeModuloId } from "./IconeModulo";

/** Estado real de um destino, derivado da origem dos dados das suas telas. */
export type EstadoDestino = "funcional" | "demonstrativo";

export interface DestinoNavegacao {
  readonly id: string;
  readonly label: string;
  /** Sub-rótulo exibido junto ao destino, quando ajuda a situar. */
  readonly subRotulo?: string;
  readonly estado: EstadoDestino;
  /**
   * Papéis a que o servidor concede a capacidade deste destino. Ausente =
   * incondicional na interface (o servidor segue decidindo cada requisição).
   */
  readonly papeis?: readonly string[];
  /**
   * T178 — o destino é SUB-PÁGINA de outro (o id do pai). Continua no mapa —
   * com rota, capacidade, validação de entrada e cartão no Hub —, mas não
   * vira item da barra lateral: chega-se a ele pela ação na página do pai.
   * Enquanto ele está aberto, a barra marca o PAI como atual, para que quem
   * navega saiba em que área está.
   */
  readonly agrupadoEm?: string;
  /**
   * T211 — o destino continua no mapa (tela, capacidade, URL própria), mas
   * não é item do menu lateral: abre pela URL. Usado onde o módulo do menu
   * mostra só parte dos destinos do grupo (Liderança mostra Minha equipe).
   */
  readonly foraDoMenu?: boolean;
}

export interface GrupoNavegacao {
  readonly titulo: string;
  /** Explica o grupo para leitor de tela; obrigatório em Demonstração. */
  readonly descricao?: string;
  /**
   * Ícone do módulo na barra lateral. Desenho próprio (`IconeModulo.tsx`),
   * nunca conjunto de terceiro — ver
   * `docs/decisions/t159-direcao-visual-navegacao.md`.
   */
  readonly icone: IconeModuloId;
  /**
   * Grupo de segunda ordem: vai ao pé da barra, separado do que opera, com
   * tratamento visual mais discreto. Só Demonstração é secundário, e não por
   * estética: é a tradução visual de "isto não é capacidade disponível".
   */
  readonly secundario?: boolean;
  /**
   * T208 — grupo da própria conta (Configurações): vai numa lista própria,
   * depois dos módulos de trabalho e antes de Demonstração, separado deles. É
   * funcional — mostra dados reais da conta —, mas não é um módulo de
   * trabalho: é onde a pessoa vê a própria conta.
   */
  readonly daConta?: boolean;
  /**
   * T178 — mostra o cabeçalho do módulo mesmo com um único item na barra.
   *
   * A regra geral (`PainelNavigation`) funde módulo e destino quando há um só
   * item, porque ali os dois têm o mesmo nome ("Estrutura", "Jornada"). Em
   * Gestão de Pessoas não têm: o módulo é "Gestão de Pessoas" e a entrada é
   * "Colaboradores" — fundir apagaria o nome do módulo, que é o mesmo que a
   * trilha de navegação da página exibe.
   */
  readonly sempreComoModulo?: boolean;
  readonly destinos: readonly DestinoNavegacao[];
}

/**
 * Papéis a que o RBAC concede `gestor_equipe`/`read` — `gestor` consulta o
 * próprio escopo, `rh` confere o que configurou. Espelha `rbac.evaluator.ts`.
 */
export const PAPEIS_MINHA_EQUIPE: readonly string[] = [
  "gestor",
  "rh",
  // T221 — o master tem todos os poderes do RH e do DP.
  "master_tecnico",
];

/** T221 — só o master técnico abre a Administração do Sistema. */
export const PAPEIS_ADMINISTRACAO_DO_SISTEMA: readonly string[] = [
  "master_tecnico",
];

/**
 * Papéis a que o RBAC concede `gestor_atribuicao` — só `rh`, na própria
 * empresa. `master_tecnico` é negado de propósito: não tem empresa, e toda
 * consulta ali parte da empresa do ator.
 */
/**
 * T241 — Roadmap: toda conta do painel vê o quadro, curte e sugere; o
 * master técnico vê a curadoria. O Portal do colaborador não tem Roadmap.
 */
export const PAPEIS_ROADMAP: readonly string[] = [
  "rh",
  "dp",
  "master_tecnico",
  "gestor",
  "financeiro",
  "auditor",
  "dpo",
  "admin_tecnico",
];

/**
 * T238 — Suporte: toda conta do painel abre chamados e vê os próprios; o
 * master técnico atende (vê a caixa com todos). O colaborador fica de fora:
 * o Portal não tem Suporte. O servidor decide cada requisição.
 */
export const PAPEIS_SUPORTE: readonly string[] = [
  "rh",
  "dp",
  "master_tecnico",
  "gestor",
  "financeiro",
  "auditor",
  "dpo",
  "admin_tecnico",
];

export const PAPEIS_ADMINISTRACAO_LIDERANCA: readonly string[] = [
  "rh",
  "master_tecnico",
];

/**
 * T176 — papéis a que o RBAC concede `colaborador`/`create`, a ação de
 * `POST /v1/colaboradores`: só `rh` e `dp`, na própria empresa. Espelha
 * `evaluatePessoas` em `rbac.evaluator.ts`, em que `master_tecnico` só lê.
 */
export const PAPEIS_NOVA_ADMISSAO: readonly string[] = [
  "rh",
  "dp",
  "master_tecnico",
];

/**
 * T218 — papéis a que o RBAC concede `pdi`/`read` (D3): RH e DP operam, o
 * gestor só no alcance do time, o master técnico só lê.
 */
export const PAPEIS_DESENVOLVIMENTO: readonly string[] = [
  "rh",
  "dp",
  "gestor",
  "master_tecnico",
];

/**
 * T209 — Configurações › Empresas: quem alcança empresas (o DP vê a própria);
 * Nova empresa: só quem cria (RH e master técnico, decisão de 2026-11-17).
 */
export const PAPEIS_EMPRESAS_DA_CONTA: readonly string[] = [
  "rh",
  "dp",
  "master_tecnico",
];
export const PAPEIS_NOVA_EMPRESA: readonly string[] = ["rh", "master_tecnico"];

/** T230 — o item do menu que abre a listagem na aba Organograma. */
export const DESTINO_DO_ORGANOGRAMA = "organograma";

/**
 * T181 — papéis que EDITAM, na ficha do colaborador, dados pessoais, endereço
 * e contatos: só `rh` e `dp`, na empresa ativa (decisão da proprietária de
 * 2026-10-23). Espelha `evaluateDadosPessoais` e `evaluateContatos` em
 * `rbac.evaluator.ts`, em que o `master_tecnico` só lê. Os mesmos papéis
 * consultam o CEP (`colaborador`/`create`). Só ORIENTA a tela: quem recusa é
 * o servidor.
 */
export const PAPEIS_EDICAO_FICHA: readonly string[] = [
  "rh",
  "dp",
  "master_tecnico",
];

export function podeEditarFicha(papel: string | null): boolean {
  return papel !== null && PAPEIS_EDICAO_FICHA.includes(papel);
}

/**
 * T203 — papéis que LEEM as Solicitações de Pessoas (`solicitacao_pessoa`/
 * `read`): `rh` na própria empresa e `master_tecnico`. O `dp` é negado
 * (`PD-SOL-01`). Espelha `evaluateSolicitacoesPessoas` em
 * `rbac.evaluator.ts`. Decide se a aba "Solicitações" da ficha existe; quem
 * recusa cada requisição é o servidor.
 */
export const PAPEIS_LEITURA_SOLICITACOES_PESSOAS: readonly string[] = [
  "rh",
  "master_tecnico",
];

export function podeLerSolicitacoesPessoas(papel: string | null): boolean {
  return papel !== null && PAPEIS_LEITURA_SOLICITACOES_PESSOAS.includes(papel);
}

/**
 * T203 — a ficha pedida, ajustada ao que o papel pode ver: a aba
 * "Solicitações" pedida por quem não a lê (o DP) vira "Dados do colaborador".
 * O shell escreve a URL corrigida no lugar, sem consulta nenhuma.
 */
export function fichaParaOPapel<
  T extends { readonly aba: string; readonly edicao?: string } | null,
>(ficha: T, papel: string | null): T {
  if (ficha === null) return ficha;
  // T215 — a página "Editar colaborador" é de quem edita a ficha (RH e DP);
  // os demais caem na ficha, em Dados.
  if (ficha.edicao !== undefined && !podeEditarFicha(papel)) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { edicao: _edicao, ...semEdicao } = ficha;
    return { ...semEdicao, aba: "dados" } as T;
  }
  if (ficha.aba === "solicitacoes" && !podeLerSolicitacoesPessoas(papel)) {
    return { ...ficha, aba: "dados" };
  }
  return ficha;
}

/**
 * T182 — papéis que CONSULTAM o catálogo de Jornadas de trabalho
 * (`tabela_horario`/`read`): `rh` e `dp` na própria empresa (o DP por decisão
 * da proprietária de 2026-10-23) e `master_tecnico`, que já lia. Espelha
 * `evaluateHorarios` em `rbac.evaluator.ts`.
 */
export const PAPEIS_CONSULTA_JORNADAS: readonly string[] = [
  "rh",
  "dp",
  "master_tecnico",
];

/**
 * T182 — papéis que OPERAM o catálogo (criar, editar nome e código, inativar
 * e reativar): só `rh`, na própria empresa (T037). Só ORIENTA a tela: quem
 * recusa é o servidor.
 */
export const PAPEIS_OPERACAO_JORNADAS: readonly string[] = [
  "rh",
  "master_tecnico",
];

export function podeOperarJornadas(papel: string | null): boolean {
  return papel !== null && PAPEIS_OPERACAO_JORNADAS.includes(papel);
}

/**
 * T215 — papéis que definem, alteram e encerram a ESCALA do colaborador
 * (aba Escala da ficha): `rh` e `dp`, na empresa ativa. Espelha a matriz de
 * `escala_colaborador` no avaliador. Os turnos (Jornadas de trabalho) seguem
 * com `PAPEIS_OPERACAO_JORNADAS`. Só ORIENTA a tela: quem recusa é o servidor.
 */
export const PAPEIS_OPERACAO_ESCALA: readonly string[] = [
  "rh",
  "dp",
  "master_tecnico",
];

export function podeOperarEscala(papel: string | null): boolean {
  return papel !== null && PAPEIS_OPERACAO_ESCALA.includes(papel);
}

/**
 * T182 — papéis que OPERAM a Estrutura organizacional, os cargos e os centros
 * de custo (criar, editar, inativar e reativar): `rh` na própria empresa e
 * `master_tecnico`. Espelha `evaluateOrganizacao` em `rbac.evaluator.ts`, em
 * que o `dp` só lê. Com o cartão de Estrutura oferecido ao DP, a tela precisa
 * saber disso para ser, de fato, só consulta. Só ORIENTA a tela: quem recusa
 * é o servidor.
 */
export const PAPEIS_OPERACAO_ESTRUTURA: readonly string[] = [
  "rh",
  "master_tecnico",
];

export function podeOperarEstrutura(papel: string | null): boolean {
  return papel !== null && PAPEIS_OPERACAO_ESTRUTURA.includes(papel);
}

/**
 * T205 — papéis que abrem o Dashboard inicial (D-2): os que leem
 * `colaborador` e `movimentacao_funcional` — `rh` e `dp` na própria empresa e
 * `master_tecnico` (com empresa ativa; sem ela, a tela só orienta, sem
 * consultar). Espelha `evaluatePessoas` em `rbac.evaluator.ts`. O `gestor`
 * não lê a empresa inteira (ADR 0015).
 */
export const PAPEIS_DASHBOARD: readonly string[] = [
  "rh",
  "dp",
  "master_tecnico",
];

/**
 * Os cinco módulos da navegação primária, mais Demonstração.
 *
 * T205 — o Dashboard vem antes de todos, para quem o abre: é a página
 * inicial depois do login (D-2, D-9).
 *
 * A ordem é de uso: quem se opera no dia a dia vem antes do que se administra,
 * e o que é maquete vem por último, separado e nomeado.
 */
export const GRUPOS: readonly GrupoNavegacao[] = [
  {
    titulo: "Dashboard",
    icone: "painel",
    destinos: [
      {
        id: "dashboard",
        label: "Dashboard",
        subRotulo: "Visão geral do ano",
        estado: "funcional",
        papeis: PAPEIS_DASHBOARD,
      },
    ],
  },
  {
    // T178 — "Gestão de Pessoas", com "Colaboradores" como porta principal:
    // é dali que se consulta quem já está na empresa e se inicia uma admissão.
    titulo: "Gestão de Pessoas",
    icone: "pessoas",
    sempreComoModulo: true,
    destinos: [
      {
        // O id continua `pessoas`: a aterrissagem por papel, o Hub, a
        // capacidade e a abertura da ficha do admitido dependem dele. Só o
        // rótulo mudou — o contêiner é o mesmo, aberto na aba Colaboradores.
        id: "pessoas",
        label: "Colaboradores",
        subRotulo: "Consulta, ficha e vida funcional",
        estado: "funcional",
      },
      {
        // T182 — tela própria do catálogo de jornadas (antes a aba Horários
        // de Cadastros), sobre o mesmo contrato de `/v1/horarios`.
        // T211 — no submenu de Colaboradores, como "Escala de trabalho".
        // T215 — abre o quadro da escala (semana e mês); o id fica, para os
        // endereços salvos. Os turnos viram sub-página dele.
        id: "jornadas-trabalho",
        label: "Escala de trabalho",
        subRotulo: "Quadro da semana e do mês",
        estado: "funcional",
        papeis: PAPEIS_CONSULTA_JORNADAS,
      },
      {
        // T215 — Turnos: sub-página do quadro (botão "Turnos"), com voltar.
        id: "turnos-escala",
        label: "Turnos",
        subRotulo: "Horários do quadro",
        estado: "funcional",
        papeis: PAPEIS_CONSULTA_JORNADAS,
        agrupadoEm: "jornadas-trabalho",
      },
      {
        // T215 — Regras da escala: sub-página do quadro (menu ⋯).
        id: "regras-escala",
        label: "Regras da escala",
        subRotulo: "Jornada, convenção, feriados locais e avisos",
        estado: "funcional",
        papeis: PAPEIS_CONSULTA_JORNADAS,
        agrupadoEm: "jornadas-trabalho",
      },
      {
        // T215 — Planejar a transição da EC 141/2026 (quem opera a escala).
        id: "transicao-escala",
        label: "Planejar a transição",
        subRotulo: "EC 141/2026: 6x1 para 2 descansos por semana",
        estado: "funcional",
        papeis: PAPEIS_OPERACAO_ESCALA,
        agrupadoEm: "jornadas-trabalho",
      },
      {
        // T215 — Aplicar modelo: uma escala do catálogo para várias pessoas.
        id: "modelo-escala",
        label: "Aplicar modelo",
        subRotulo: "Uma escala para várias pessoas, no rascunho",
        estado: "funcional",
        papeis: PAPEIS_OPERACAO_ESCALA,
        agrupadoEm: "jornadas-trabalho",
      },
      {
        // T230 — a aba Organograma da listagem de Colaboradores (a árvore de
        // pessoas pelo gestor direto). Não tem tela própria: o shell abre a
        // listagem nessa aba. Quem lê é quem edita a ficha.
        id: DESTINO_DO_ORGANOGRAMA,
        label: "Organograma",
        subRotulo: "Hierarquia pelo gestor direto",
        estado: "funcional",
        papeis: PAPEIS_EDICAO_FICHA,
      },
      {
        // T182 — sem a aba Horários, o contêiner abre na Estrutura
        // organizacional. T211 — no submenu de Colaboradores. T230 — volta a
        // se chamar Estrutura organizacional (o Organograma é a árvore).
        id: "cadastros",
        label: "Estrutura organizacional",
        subRotulo: "Unidades, cargos e centros de custo",
        estado: "funcional",
      },
      {
        // T218 — Desenvolvimento: lista de PDIs com indicadores e os modelos
        // de PDI (as subtelas vivem dentro do módulo). RH e DP operam; o
        // gestor conduz o time (abre pela URL; o menu dele é Liderança); o
        // master técnico só lê. O servidor decide cada requisição.
        id: "desenvolvimento",
        label: "Desenvolvimento",
        subRotulo: "Planos de desenvolvimento individual",
        estado: "funcional",
        papeis: PAPEIS_DESENVOLVIMENTO,
      },
      {
        // T176 — página própria da admissão (decisão da proprietária sobre o
        // `DP-FLX-21`). Usa só o contrato atual de `POST /v1/colaboradores`.
        // T178 — sub-página de Colaboradores: sai da barra lateral (abre pela
        // ação "Nova admissão" da listagem) e, aberta, marca Colaboradores.
        id: "nova-admissao",
        // T209 — a página se chama "Novo colaborador" (título e trilha).
        label: "Novo colaborador",
        subRotulo: "Página própria",
        estado: "funcional",
        papeis: PAPEIS_NOVA_ADMISSAO,
        agrupadoEm: "pessoas",
      },
      {
        // T209 (Bloco C) — importação por planilha: sub-página de
        // Colaboradores (abre pelo painel "Adicionar colaborador"), uma
        // admissão por linha pelo contrato de sempre; quem admite, importa.
        id: "importar-colaboradores",
        label: "Importar planilha",
        subRotulo: "Várias admissões de uma vez",
        estado: "funcional",
        papeis: PAPEIS_NOVA_ADMISSAO,
        agrupadoEm: "pessoas",
      },
      {
        // T215 — Políticas de férias: sub-página de Colaboradores (abre pela
        // engrenagem da aba Férias e ausências); RH e DP, como a ficha.
        id: "politicas-ferias",
        label: "Políticas de férias",
        subRotulo: "Regras dos pedidos de férias",
        estado: "funcional",
        papeis: PAPEIS_EDICAO_FICHA,
        agrupadoEm: "pessoas",
      },
    ],
  },
  {
    // T211 — fora do menu lateral (não está em `MENU_LATERAL`): abre pela
    // URL própria (`#/jornada/ponto`), com a capacidade de sempre.
    titulo: "Jornada",
    icone: "jornada",
    destinos: [
      {
        id: "ponto",
        label: "Jornada",
        subRotulo: "Visão do período",
        estado: "funcional",
      },
    ],
  },
  {
    // T258 — Folha de Pagamento (Remuneração › Folha de Pagamento): a folha
    // de cada competência, da abertura ao fechamento. RH, DP e o master
    // técnico (cargo de confiança, decisão de 14/12/2026) operam; o
    // financeiro só consulta e exporta.
    titulo: "Folha de Pagamento",
    icone: "folha",
    destinos: [
      {
        id: "folha-de-pagamento",
        label: "Folha de Pagamento",
        subRotulo: "Competências, conferência e fechamento",
        estado: "funcional",
        papeis: ["rh", "dp", "master_tecnico", "financeiro"],
      },
    ],
  },
  {
    // T215 — Benefícios (Remuneração › Benefícios): o módulo da empresa
    // (lista por competência, assistente, detalhe com o valor de cada pessoa).
    // RH e DP operam; o servidor decide cada requisição.
    titulo: "Benefícios",
    icone: "beneficios",
    destinos: [
      {
        id: "beneficios",
        label: "Benefícios",
        subRotulo: "Quem recebe e quanto entra na folha",
        estado: "funcional",
        // RH e DP operam; o master técnico só lê (o servidor decide).
        papeis: ["rh", "dp", "master_tecnico"],
      },
    ],
  },
  {
    // T229 — Recrutamento (Pessoas › Recrutamento): vagas com funil e o
    // banco de talentos. Só RH e o master técnico (dados de candidatos);
    // o DP não entra. O servidor decide cada requisição.
    titulo: "Recrutamento",
    icone: "recrutamento",
    destinos: [
      {
        id: "recrutamento",
        label: "Vagas",
        subRotulo: "Vagas abertas, rascunhos e encerradas",
        estado: "funcional",
        papeis: ["rh", "master_tecnico"],
      },
      {
        // T232 — o endereço público com as vagas da empresa.
        id: "pagina-de-carreiras",
        label: "Página de carreiras",
        subRotulo: "O endereço público com as vagas abertas",
        estado: "funcional",
        papeis: ["rh", "master_tecnico"],
      },
      {
        id: "banco-de-talentos",
        label: "Banco de talentos",
        subRotulo: "Quem se candidatou ou se cadastrou",
        estado: "funcional",
        papeis: ["rh", "master_tecnico"],
      },
    ],
  },
  {
    // T216 — Pesquisas (Pessoas › Pesquisas): lista por status, galeria de
    // modelos, assistente em 5 etapas e resultados. RH e DP operam; o master
    // técnico só lê. O servidor decide cada requisição.
    titulo: "Pesquisas",
    icone: "pesquisas",
    destinos: [
      {
        id: "pesquisas",
        label: "Pesquisas",
        subRotulo: "Clima, engajamento e experiência",
        estado: "funcional",
        papeis: ["rh", "dp", "master_tecnico"],
      },
    ],
  },
  {
    // T234 — Calendário do RH (Pessoas › Calendário): agenda da equipe,
    // quem está fora, prazos, aniversários, obrigações do DP e feriados. RH
    // e DP editam; o master técnico só lê. O servidor decide cada requisição.
    titulo: "Calendário",
    icone: "calendario",
    destinos: [
      {
        id: "calendario",
        label: "Calendário",
        subRotulo: "Agenda, ausências, prazos e datas",
        estado: "funcional",
        papeis: ["rh", "dp", "master_tecnico"],
      },
    ],
  },
  {
    titulo: "Liderança",
    icone: "lideranca",
    destinos: [
      {
        id: "equipe",
        label: "Minha equipe",
        subRotulo: "Consulta do gestor",
        estado: "funcional",
        papeis: PAPEIS_MINHA_EQUIPE,
      },
      {
        id: "administracao-lideranca",
        label: "Administração da liderança",
        subRotulo: "Vínculos e equipes",
        estado: "funcional",
        papeis: PAPEIS_ADMINISTRACAO_LIDERANCA,
        // T211 — fora do menu; abre por `#/lideranca/administracao`.
        foraDoMenu: true,
      },
    ],
  },
  {
    // T224 — Portal do colaborador, lado do RH: convites (individual e em
    // lote) e a aprovação das alterações de dados pedidas pelo Portal. RH, DP
    // e o master técnico; o servidor decide cada requisição.
    titulo: "Portal do colaborador",
    icone: "portal",
    destinos: [
      {
        id: "portal-colaborador",
        label: "Portal do colaborador",
        subRotulo: "Convites e alterações de dados",
        estado: "funcional",
        papeis: ["rh", "dp", "master_tecnico"],
      },
    ],
  },
  {
    // T238 — Suporte: chamados com a equipe de suporte (rodapé do menu).
    titulo: "Suporte",
    icone: "suporte",
    daConta: true,
    destinos: [
      {
        id: "suporte",
        label: "Suporte",
        subRotulo: "Chamados e conversa com a equipe",
        estado: "funcional",
        papeis: PAPEIS_SUPORTE,
      },
    ],
  },
  {
    // T215 — Segurança: módulo próprio, no rodapé do menu, no desenho de
    // Configurações. Abre em Sessões ativas (de toda conta: `GET
    // /v1/auth/sessions` só devolve as da própria conta); as Contas de acesso
    // saem de Configurações e viram "Permissões de acesso", com a capacidade
    // de sempre. Auditoria continua sem item: a API existe, mas não há tela.
    titulo: "Segurança",
    icone: "seguranca",
    daConta: true,
    destinos: [
      {
        id: "seguranca",
        label: "Segurança",
        subRotulo: "Sessões ativas",
        estado: "funcional",
      },
      {
        id: "contas-acesso",
        label: "Permissões de acesso",
        subRotulo: "Contas de acesso e papéis",
        estado: "funcional",
        agrupadoEm: "seguranca",
      },
    ],
  },
  {
    // T241 — Roadmap: o que vem por aí e as sugestões (rodapé do menu).
    titulo: "Roadmap",
    icone: "roadmap",
    daConta: true,
    destinos: [
      {
        id: "roadmap",
        label: "Roadmap",
        subRotulo: "O que vem por aí e sugestões",
        estado: "funcional",
        papeis: PAPEIS_ROADMAP,
      },
    ],
  },
  {
    // T221 — Administração do Sistema: só o master técnico (o servidor
    // recusa todas as rotas aos demais). Integrações, E-mail, Armazenamento,
    // Operação e Contas internas; as seções são sub-páginas do módulo.
    titulo: "Administração do Sistema",
    icone: "administracao",
    daConta: true,
    destinos: [
      {
        id: "administracao-sistema",
        label: "Administração do Sistema",
        subRotulo: "Integrações, e-mail, armazenamento e operação",
        estado: "funcional",
        papeis: PAPEIS_ADMINISTRACAO_DO_SISTEMA,
      },
      ...(
        [
          ["sistema-email", "E-mail"],
          ["sistema-armazenamento", "Armazenamento"],
          ["sistema-operacao", "Operação"],
          ["sistema-contas-internas", "Contas internas"],
        ] as const
      ).map(([id, label]) => ({
        id,
        label,
        estado: "funcional" as const,
        papeis: PAPEIS_ADMINISTRACAO_DO_SISTEMA,
        agrupadoEm: "administracao-sistema",
      })),
    ],
  },
  {
    // T208 — Configurações: a própria conta. Por ora, um só submódulo com
    // tela (Meu perfil, só leitura, com o que `GET /v1/users/me` já trouxe).
    // Segurança, Empresas e Equipe e permissões não aparecem até existirem.
    titulo: "Configurações",
    icone: "configuracoes",
    daConta: true,
    destinos: [
      {
        id: "configuracoes",
        label: "Configurações",
        subRotulo: "Meu perfil",
        estado: "funcional",
      },
      {
        // T210 — Configurações › Aparência: o tema da própria conta, para
        // todo papel (como Meu perfil). Abre pela navegação interna.
        id: "configuracoes-aparencia",
        label: "Aparência",
        subRotulo: "Tema da conta",
        estado: "funcional",
        agrupadoEm: "configuracoes",
      },
      {
        // T227 — Configurações › Novidades: o histórico de versões, para
        // todo papel (como Aparência). Abre pela navegação interna e pelo
        // "Ver novidades" do aviso de versão nova.
        id: "configuracoes-novidades",
        label: "Novidades",
        subRotulo: "Histórico de versões",
        estado: "funcional",
        agrupadoEm: "configuracoes",
      },
      {
        // T209 — Configurações › Empresas: abre pela navegação interna de
        // Configurações e pelo "Gerenciar empresas" do seletor.
        id: "configuracoes-empresas",
        label: "Empresas",
        subRotulo: "Empresas da conta",
        estado: "funcional",
        papeis: PAPEIS_EMPRESAS_DA_CONTA,
        agrupadoEm: "configuracoes",
      },
      {
        // T209 — Nova empresa (CNPJ) em duas etapas.
        id: "nova-empresa",
        label: "Nova empresa",
        subRotulo: "Cadastro do CNPJ",
        estado: "funcional",
        papeis: PAPEIS_NOVA_EMPRESA,
        agrupadoEm: "configuracoes-empresas",
      },
    ],
  },
  {
    titulo: "Demonstração",
    icone: "demonstracao",
    secundario: true,
    descricao:
      "Superfícies de exemplo. Nada aqui grava, consulta o servidor ou representa capacidade disponível.",
    destinos: [
      {
        id: "inicio",
        label: "Visão geral",
        estado: "demonstrativo",
      },
      // Rótulos próprios, não "Pessoas (demonstração)". Repetir o nome do
      // módulo funcional criaria dois itens cujo nome acessível começa igual,
      // e quem navega por leitor de tela ouviria "Pessoas" duas vezes antes de
      // chegar ao que os distingue.
      {
        id: "pessoas-demonstracao",
        label: "Benefícios e dependentes",
        subRotulo: "Inclui afastamentos",
        estado: "demonstrativo",
      },
      {
        id: "cadastros-demonstracao",
        label: "Catálogos de apoio",
        subRotulo: "Feriados, motivos, escolaridade",
        estado: "demonstrativo",
      },
      {
        id: "ponto-demonstracao",
        label: "Apuração e banco de horas",
        subRotulo: "Fechamento, escalas, inconsistências",
        estado: "demonstrativo",
      },
      {
        id: "documentos",
        label: "Documentos",
        subRotulo: "Metadados e repositório",
        estado: "demonstrativo",
      },
      {
        id: "solicitacoes-rh",
        label: "Central de solicitações",
        estado: "demonstrativo",
      },
      {
        id: "relatorios",
        label: "Relatórios",
        estado: "demonstrativo",
      },
    ],
  },
];

/** Todos os destinos, achatados, na ordem em que aparecem. */
export const DESTINOS: readonly DestinoNavegacao[] = GRUPOS.flatMap(
  (g) => g.destinos,
);

export function destinoPorId(id: string): DestinoNavegacao | undefined {
  return DESTINOS.find((d) => d.id === id);
}

/** O destino é oferecido a este papel? Papel desconhecido vê só o incondicional. */
export function destinoVisivelPara(
  destino: DestinoNavegacao,
  papel: string | null,
): boolean {
  if (!destino.papeis) return true;
  return papel !== null && destino.papeis.includes(papel);
}

/**
 * T178 — o item da barra que representa o destino aberto: o próprio destino
 * ou, se ele é sub-página (`agrupadoEm`), o pai. É o que a barra marca como
 * atual — com Nova admissão aberta, "Colaboradores".
 */
export function itemDaBarraPara(destinoId: string): string {
  return destinoPorId(destinoId)?.agrupadoEm ?? destinoId;
}

/**
 * T178 — o título do módulo a que o destino pertence ("Gestão de Pessoas"),
 * para a trilha de navegação. Sai daqui, e não de um texto repetido na tela,
 * para que barra e trilha nunca digam nomes diferentes do mesmo módulo.
 */
export function tituloDoGrupoDe(destinoId: string): string | undefined {
  return GRUPOS.find((g) => g.destinos.some((d) => d.id === destinoId))?.titulo;
}

/**
 * Onde cada papel aterrissa.
 *
 * Tabela explícita, e não regra inferida, porque "o primeiro destino que o
 * papel vê" daria a resposta errada: os contêineres funcionais permanecem
 * incondicionais no menu — esconder `Pessoas` de quem pode usar uma aba dela
 * removeria acesso real —, então "primeiro visível" não é o mesmo que
 * "primeiro utilizável".
 *
 * Cada linha foi conferida em `rbac.evaluator.ts`, contra o recurso que a
 * **aba padrão** do destino consulta na primeira requisição:
 *
 * | Papel            | Aterrissa em | Por quê                                              |
 * | ---------------- | ------------ | ---------------------------------------------------- |
 * | `rh`             | `pessoas`    | lê `colaborador` na própria empresa                   |
 * | `dp`             | `pessoas`    | idem                                                  |
 * | `master_tecnico` | `pessoas`    | lê `colaborador` em escopo global                     |
 * | `gestor`         | `equipe`     | único destino funcional que o RBAC lhe concede        |
 * | demais           | `inicio`     | nenhuma capacidade funcional — e `inicio` não chama nada |
 *
 * **Isto corrige um defeito antigo sem inventar capacidade.** O padrão era
 * `cadastros` para todo mundo, cuja aba inicial consultava `tabela_horario` —
 * concedida, até a T182, só a `rh` e `master_tecnico`. Seis papéis abriam o produto numa
 * tela que respondia 403 na primeira requisição: a primeira impressão do
 * sistema era uma negação. `financeiro` é o caso menos óbvio e por isso vale
 * dizer: ele lê `centro_custo`, que é uma aba de Estrutura, mas **não** a aba
 * padrão — mandá-lo para lá continuaria produzindo 403 antes de ele trocar de
 * aba.
 *
 * `inicio` é demonstrativo e **não importa nenhum cliente de API**: aterrissar
 * ali não dispara requisição alguma, então não há como gerar 403.
 */
export const DESTINO_SEM_CAPACIDADE = "inicio";

const DESTINO_INICIAL_POR_PAPEL: Readonly<Record<string, string>> = {
  rh: "pessoas",
  dp: "pessoas",
  master_tecnico: "pessoas",
  gestor: "equipe",
};

export function destinoInicialPara(papel: string | null): string {
  if (papel === null) return DESTINO_SEM_CAPACIDADE;
  return DESTINO_INICIAL_POR_PAPEL[papel] ?? DESTINO_SEM_CAPACIDADE;
}

/**
 * T205 — onde a sessão abre depois do login (D-2), quando a URL não traz uma
 * rota do shell: o Dashboard para quem o lê; Minha equipe para o `gestor`;
 * `null` (o Hub) para os demais. Não é autorização: o `App` ainda passa o
 * destino por `resolverEntrada`.
 */
const DESTINO_POS_LOGIN_POR_PAPEL: Readonly<Record<string, string>> = {
  rh: "dashboard",
  dp: "dashboard",
  master_tecnico: "dashboard",
  gestor: "equipe",
};

export function destinoPosLoginPara(papel: string | null): string | null {
  if (papel === null) return null;
  return DESTINO_POS_LOGIN_POR_PAPEL[papel] ?? null;
}

/**
 * Destinos **funcionais que o papel de fato consegue abrir** — a lista que o
 * Hub pós-login (T162) oferece.
 *
 * ## Por que não dá para reusar `destinoVisivelPara`
 *
 * São duas perguntas diferentes, e confundi-las produziria exatamente a
 * promessa vazia que a T159 eliminou da barra lateral.
 *
 * `destinoVisivelPara` responde "mostro este item no menu?". Os contêineres
 * funcionais — `pessoas`, `cadastros`, `ponto`, `contas-acesso` — não declaram
 * `papeis` de propósito: cada um reúne várias abas, e esconder o contêiner
 * inteiro de quem pode usar **uma** delas removeria acesso real. No menu isso
 * é correto; a aba é escolhida por quem navega.
 *
 * `capacidadeFuncionalDe` responde "ofereço este produto como um cartão?". Um
 * cartão não tem abas: ele leva ao destino, que abre na **aba padrão** e
 * dispara a primeira requisição dela. Oferecer um cartão que aterrissa num 403
 * é prometer capacidade que não existe — e num Hub, cuja única função é dizer
 * o que o acesso abre, a mentira é o conteúdo inteiro da tela.
 *
 * ## A tabela sai do avaliador, conferida recurso por recurso
 *
 * Mesma disciplina de `destinoInicialPara`, estendida a todos os destinos. Cada
 * linha foi lida em `rbac.evaluator.ts`, contra o recurso que a **aba padrão**
 * do destino consulta na primeira requisição:
 *
 * | Destino                   | Recurso da aba padrão   | Papéis concedidos                |
 * | ------------------------- | ----------------------- | -------------------------------- |
 * | `dashboard` (T205)        | `colaborador` read      | `rh`, `dp`, `master_tecnico`     |
 * | `pessoas`                 | `colaborador` read      | `rh`, `dp`, `master_tecnico`     |
 * | `nova-admissao`           | `colaborador` create    | `rh`, `dp`                       |
 * | `cadastros`               | `unidade_organizacional`| `rh`, `dp`, `master_tecnico`     |
 * | `jornadas-trabalho` (T215)| `escala_colaborador` read | `rh`, `dp`, `master_tecnico`   |
 * | `turnos-escala` (T215)    | `tabela_horario` read   | `rh`, `dp`, `master_tecnico`     |
 * | `regras-escala` (T215)    | `escala_colaborador` read | `rh`, `dp`, `master_tecnico`   |
 * | `transicao-escala` (T215) | `escala_colaborador` alter | `rh`, `dp`                     |
 * | `modelo-escala` (T215)    | `escala_colaborador` alter | `rh`, `dp`                     |
 * | `ponto`                   | `evento_ponto` read     | `rh`, `dp`, `master_tecnico`     |
 * | `equipe`                  | `gestor_equipe` read    | `gestor`, `rh`                   |
 * | `administracao-lideranca` | `gestor_atribuicao`     | `rh`                             |
 * | `contas-acesso`           | `other_account` read    | `rh`, `dp`, `master_tecnico`     |
 * | `configuracoes` (T208)    | `own_account` read      | todos os papéis                  |
 * | `configuracoes-aparencia` | `own_account` manage    | todos os papéis (T210)           |
 * | `configuracoes-novidades` | nenhum (conteúdo do bundle) | todos os papéis (T227)       |
 * | `seguranca` (T215)        | sessões da própria conta| todos os papéis                  |
 *
 * Os dois casos que surpreendem, e por isso valem dito:
 *
 * - **`dp` recebe `cadastros` desde a T182.** Até ali a aba padrão era
 *   Horários (`tabela_horario`), negada ao DP; com as jornadas em destino
 *   próprio, a aba padrão é a Estrutura organizacional, que o DP lê
 *   (`evaluateOrganizacao`). `financeiro` continua fora: lê só
 *   `centro_custo`, que não é a aba padrão.
 * - **`dp` consulta `jornadas-trabalho`, sem operar** (T182, decisão da
 *   proprietária de 2026-10-23): `evaluateHorarios` lhe concede só
 *   `tabela_horario`/`read`.
 * - **`master_tecnico` não recebe `equipe` nem `administracao-lideranca`.**
 *   Ambos partem da empresa do ator, e `master_tecnico` não tem empresa. Já
 *   está registrado em `PAPEIS_MINHA_EQUIPE` e
 *   `PAPEIS_ADMINISTRACAO_LIDERANCA`.
 *
 * **Papel ausente da tabela recebe lista vazia** — negação por padrão, igual ao
 * avaliador. `financeiro` lê `centro_custo`, que é aba de Estrutura mas não a
 * padrão; `colaborador`, `auditor`, `dpo` e `admin_tecnico` não têm capacidade
 * funcional de trabalho nenhuma hoje.
 *
 * **T208 — Configurações é de toda conta.** `own_account` (ler a própria conta)
 * vale para qualquer papel no avaliador, e Meu perfil não faz requisição
 * própria: mostra o que `GET /v1/users/me` já trouxe na sessão. Por isso todo
 * papel conhecido recebe `configuracoes` — pelo menu, quem tem shell; pelo Hub,
 * os demais. Papel desconhecido continua sem nada.
 *
 * **Continua não sendo autorização.** O servidor decide cada requisição; esta
 * tabela só evita oferecer o que ele recusaria.
 */
const CAPACIDADE_FUNCIONAL_POR_PAPEL: Readonly<
  Record<string, readonly string[]>
> = {
  rh: [
    "dashboard",
    "pessoas",
    "nova-admissao",
    "importar-colaboradores",
    "politicas-ferias",
    "beneficios",
    // T258 — Folha de Pagamento: RH e DP operam.
    "folha-de-pagamento",
    // T224 — Portal do colaborador (convites e aprovação de dados).
    "portal-colaborador",
    // T229 — Recrutamento: só RH e o master técnico.
    "recrutamento",
    "pagina-de-carreiras",
    "banco-de-talentos",
    "pesquisas",
    // T234 — Calendário do RH.
    "calendario",
    // T218 — Desenvolvimento (PDI): RH e DP operam.
    "desenvolvimento",
    "organograma",
    "cadastros",
    "jornadas-trabalho",
    "turnos-escala",
    "regras-escala",
    "transicao-escala",
    "modelo-escala",
    "ponto",
    "equipe",
    "administracao-lideranca",
    "contas-acesso",
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
    // T238 — Suporte.
    "suporte",
    // T241 — Roadmap.
    "roadmap",
    "configuracoes-empresas",
    "nova-empresa",
  ],
  dp: [
    "dashboard",
    "pessoas",
    "nova-admissao",
    "importar-colaboradores",
    "politicas-ferias",
    "beneficios",
    // T258 — Folha de Pagamento: RH e DP operam.
    "folha-de-pagamento",
    // T224 — Portal do colaborador (convites e aprovação de dados).
    "portal-colaborador",
    "pesquisas",
    // T234 — Calendário do RH.
    "calendario",
    // T218 — Desenvolvimento (PDI): RH e DP operam.
    "desenvolvimento",
    "organograma",
    "cadastros",
    "jornadas-trabalho",
    "turnos-escala",
    "regras-escala",
    "transicao-escala",
    "modelo-escala",
    "ponto",
    "contas-acesso",
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
    // T238 — Suporte.
    "suporte",
    // T241 — Roadmap.
    "roadmap",
    "configuracoes-empresas",
  ],
  // T221 — o master técnico tem todos os poderes do RH e do DP (a ordem é a
  // de `GRUPOS`, então repetir não muda nada), mais a Administração do
  // Sistema, só dele.
  master_tecnico: [
    "dashboard",
    "pessoas",
    "nova-admissao",
    "importar-colaboradores",
    "politicas-ferias",
    // T258 — Folha de Pagamento (master = cargo de confiança, acesso total).
    "folha-de-pagamento",
    "beneficios",
    // T224 — Portal do colaborador (convites e aprovação de dados).
    "portal-colaborador",
    "recrutamento",
    "pagina-de-carreiras",
    "banco-de-talentos",
    "pesquisas",
    // T234 — Calendário do RH.
    "calendario",
    "desenvolvimento",
    "organograma",
    "cadastros",
    "jornadas-trabalho",
    "turnos-escala",
    "regras-escala",
    "transicao-escala",
    "modelo-escala",
    "ponto",
    "equipe",
    "administracao-lideranca",
    "contas-acesso",
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
    // T238 — Suporte.
    "suporte",
    // T241 — Roadmap.
    "roadmap",
    "configuracoes-empresas",
    "nova-empresa",
    // T221 — Administração do Sistema (só o master técnico).
    "administracao-sistema",
    "sistema-email",
    "sistema-armazenamento",
    "sistema-operacao",
    "sistema-contas-internas",
  ],
  // T218 — o gestor conduz os PDIs do time (abre pela URL e pela ficha; o
  // menu dele continua sendo Liderança).
  gestor: [
    "equipe",
    "desenvolvimento",
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
    // T238 — Suporte.
    "suporte",
    // T241 — Roadmap.
    "roadmap",
  ],
  financeiro: [
    // T258 — Folha de Pagamento: só leitura e exportação (14/12/2026).
    "folha-de-pagamento",
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
    // T238 — Suporte.
    "suporte",
    // T241 — Roadmap.
    "roadmap",
  ],
  colaborador: [
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
  ],
  auditor: [
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
    // T238 — Suporte.
    "suporte",
    // T241 — Roadmap.
    "roadmap",
  ],
  dpo: [
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
    // T238 — Suporte.
    "suporte",
    // T241 — Roadmap.
    "roadmap",
  ],
  admin_tecnico: [
    "configuracoes",
    "configuracoes-aparencia",
    "configuracoes-novidades",
    "seguranca",
    // T238 — Suporte.
    "suporte",
    // T241 — Roadmap.
    "roadmap",
  ],
};

/**
 * Os destinos funcionais do papel, na ordem em que aparecem em `GRUPOS`.
 *
 * Filtra contra `DESTINOS` em vez de devolver os identificadores crus: um id
 * digitado errado, ou um destino removido do mapa, vira ausência silenciosa de
 * cartão — nunca um cartão que não leva a lugar nenhum.
 */
export function capacidadeFuncionalDe(
  papel: string | null,
): readonly DestinoNavegacao[] {
  if (papel === null) return [];
  const permitidos = CAPACIDADE_FUNCIONAL_POR_PAPEL[papel];
  if (permitidos === undefined) return [];
  return DESTINOS.filter(
    (d) => d.estado === "funcional" && permitidos.includes(d.id),
  );
}

/** Os destinos demonstrativos, na ordem do mapa. Iguais para todo papel. */
export const DESTINOS_DEMONSTRATIVOS: readonly DestinoNavegacao[] =
  DESTINOS.filter((d) => d.estado === "demonstrativo");
