/**
 * Portão de sessão (T116; estados explícitos na T153) — decide entre
 * "Verificando…", a tela de login, a resolução do ator e o shell autenticado
 * (`App`). Este é o componente montado por `main.tsx`; `App` nunca é montado
 * diretamente fora daqui.
 *
 * Restauração de sessão ao recarregar a página: o único caminho suportado
 * pela API é `GET /v1/auth/csrf` (exige `SessionGuard` — cookie de sessão
 * HttpOnly). Reaproveita `refreshCsrfToken` como o próprio checador de
 * sessão (200 → sessão válida, token novo em memória; 401 → sessão ausente/
 * expirada) — não existe endpoint de sessão dedicado, e não há necessidade
 * de um novo: o mesmo GET que a aplicação já usava para o token cumpre as
 * duas funções. Nunca usa localStorage, sessionStorage ou cookie legível
 * por script para isso.
 *
 * ## Por que existe um estado a mais desde a T153
 *
 * Antes havia três estados, e "sessão válida" montava o shell **na hora**.
 * A leitura de `GET /v1/users/me` corria em paralelo, só para alimentar
 * `mfaDisponivel`. Consequência medida em navegador: o shell montava no
 * destino padrão "Cadastros", a tela de horários disparava
 * `GET /v1/horarios` e um `gestor` — que não tem essa capacidade — recebia
 * **403 antes mesmo de o papel dele ser conhecido**. No refresh a ordem era
 * literalmente `/v1/horarios` **antes** de `/v1/users/me`.
 *
 * Esconder o destino depois, por efeito, não resolveria: a requisição
 * proibida já teria saído e a tela proibida já teria piscado. A única
 * correção que elimina as duas coisas é **não montar nada funcional
 * enquanto o ator não for conhecido** — e é isso que o estado
 * `resolvendo-ator` faz.
 *
 * ## Fail-closed
 *
 * Falha ao resolver o ator **não** cai no shell com papel desconhecido: cai
 * numa tela segura, com nova tentativa e saída. Resposta que chega sem um
 * `role` utilizável conta como falha — "montar com o papel conhecido" exige
 * conhecê-lo, e um shell montado sem papel é exatamente o estado que
 * produzia o 403.
 *
 * ## Troca de empresa remonta a árvore (T163)
 *
 * Quando o servidor confirma uma troca de contexto empresarial, não basta
 * atualizar um pedaço da tela: **tudo** o que estava montado foi desenhado
 * com dados da empresa anterior. Então o ator é resolvido de novo — a mesma
 * passagem por `resolvendo-ator` do login — e a `key` da árvore passa a
 * incluir a empresa ativa.
 *
 * Trocar a `key` desmonta e remonta Hub e shell. É assim que nenhum dado da
 * empresa anterior sobra na tela: não há o que limpar, porque os componentes
 * que o exibiam deixaram de existir. Limpar estado "na mão" dependeria de
 * lembrar de cada lugar — e o primeiro esquecido seria vazamento entre
 * empresas.
 *
 * ## T189 — a troca mantém o módulo, e as outras abas sabem dela
 *
 * Até a T188 a troca devolvia a pessoa ao Hub. Com o seletor no topo do menu
 * lateral, ela fica no **mesmo módulo**, na tela inicial segura dele
 * (`destinoAposTrocaDeEmpresa`): a árvore continua sendo recriada, então
 * busca, filtros, seleção e ficha da empresa anterior somem do mesmo jeito; a
 * troca é anunciada (região `role="status"` que sobrevive à remontagem) e o
 * foco vai para o título da tela.
 *
 * Todas as abas compartilham a sessão — e, portanto, a empresa ativa. Depois
 * de uma troca, esta aba avisa as outras (`sincronizacaoDeContexto`); ao
 * receber o aviso, ou ao voltar a ter foco, cada aba reconfere
 * `GET /v1/users/me` e se recria no contexto que o servidor informar. Se ela
 * tem edição pendente, nada é descartado em silêncio: um aviso bloqueia a tela
 * e deixa a pessoa voltar à empresa anterior ou seguir na nova
 * (`AvisoContextoAlterado`). É mitigação no navegador; a verificação
 * definitiva no servidor fica fora desta tarefa.
 *
 * ## O Hub entra entre o ator resolvido e o shell (T162)
 *
 * `pronto` deixou de significar "monta o shell" e passou a significar "o ator
 * é conhecido". Com o ator conhecido, a primeira tela é o **Hub**, que diz o
 * que este acesso abre; o shell só monta quando alguém escolhe um produto
 * ali. Os quatro estados anteriores não mudaram, e a ordem que a T153 fixou
 * continua valendo — o Hub não dispara nenhuma requisição funcional, e a
 * única leitura que faz (`GET /v1/empresas`, para o nome da empresa) acontece
 * só para papéis a que o RBAC concede `empresa:read`.
 */
import { aplicarTema } from "./aparencia";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import "./tokens.css";
import "./AutenticacaoApp.css";
import { App } from "./App";
import {
  AvisoContextoAlterado,
  type ResultadoDaConferencia,
} from "./AvisoContextoAlterado";
import { AcessoTemporario } from "./AcessoTemporario";
import { TelaDeAbertura } from "./abertura/TelaDeAbertura";
import { duracaoMinimaDaAbertura } from "./abertura/duracaoDaAbertura";
import { LoginScreen } from "./LoginScreen";
import { ProvedorDeEdicoes, useRegistroDeEdicoes } from "./edicoesPendentes";
import { ProvedorDeGuarda } from "./guardaDeSaida";
import { AvisoDeVersaoNova } from "../versao/AvisoDeVersaoNova";
import { sinalizarTrocaDeRota } from "../versao/conferenciaDeVersao";
import { RELEASE_DO_BUNDLE, rotuloDaVersao } from "../versao/release";
import { ProvedorDeEmpresasDoContexto } from "./SeletorEmpresaAtiva";
import {
  abrirCanalDeContexto,
  type CanalDeContexto,
} from "./sincronizacaoDeContexto";
import { destinoAposTrocaDeEmpresa, destinoDaRota } from "./rotasDoShell";
import { destinoPosLoginPara } from "./mapaNavegacao";
import { logout } from "../api/authClient";
import {
  trocarEmpresaDoContexto,
  type EmpresaDoContextoApi,
} from "../api/contextoEmpresarialClient";
import { clearCsrfToken, refreshCsrfToken } from "../api/csrfClient";
import type {
  BlocoComVista,
  VistaDoBloco,
} from "../screens/dashboard/componentesDoDashboard";
import {
  ApiError,
  obterUsuarioAtual,
  type SafeAccessUserApi,
} from "../api/usersClient";

/**
 * T224 — o Portal do colaborador num pacote próprio: quem é RH não baixa as
 * telas do Portal, e o colaborador não baixa o shell do RH.
 */
const PortalApp = lazy(() =>
  import("../screens/portal/PortalApp").then((m) => ({ default: m.PortalApp })),
);

type EstadoSessao =
  /** Checando o cookie de sessão. Nada do shell existe. */
  | "verificando-sessao"
  /** Sem sessão: tela de login. */
  | "login"
  /** Sessão válida, lendo o ator. **Nada funcional monta aqui.** */
  | "resolvendo-ator"
  /** Ator resolvido: só agora o shell existe, já com o papel conhecido. */
  | "pronto"
  /** Não foi possível resolver o ator: falha fechado, sem shell. */
  | "falha-ator";

/** Tira a árvore antiga do alcance enquanto o aviso de contexto decide. */
const FUNDO_INERTE: Record<string, string> = {
  inert: "",
  "aria-hidden": "true",
};

/** "Empresa X (código X)" ou o acesso global — só o que o servidor devolveu. */
function descreverEmpresa(
  empresa:
    { readonly nome: string; readonly codigo: string } | null | undefined,
): string {
  return empresa
    ? `${empresa.nome} (código ${empresa.codigo})`
    : "acesso global — todas as empresas";
}

export function AutenticacaoApp() {
  const [estado, setEstado] = useState<EstadoSessao>("verificando-sessao");
  /**
   * O ator resolvido. É a ÚNICA fonte de `mfaDisponivel` e do papel — os dois
   * saem da mesma leitura, sem requisição extra. Nulo em qualquer estado que
   * não seja `pronto`, de modo que não exista caminho em que o shell veja o
   * ator da sessão anterior.
   */
  const [ator, setAtor] = useState<SafeAccessUserApi | null>(null);
  // T210 — o tema da conta vai para o <html> assim que a identidade da
  // sessão chega (e volta ao padrão sem sessão). O tema vem do servidor:
  // nada fica guardado no navegador.
  useEffect(() => {
    aplicarTema(ator?.temaAparencia ?? null);
  }, [ator]);
  /**
   * Produto aberto a partir do Hub. `null` é o Hub — o estado em que a sessão
   * nasce e ao qual ela volta.
   *
   * T178 — exceção única: a URL já traz uma rota conhecida do shell
   * (`rotasDoShell.ts`), como ao recarregar `#/pessoas/colaboradores`. Aí a
   * sessão abre direto nesse destino, sem passar pelo Hub: a rota sobrevive ao
   * recarregamento. Não é atalho de permissão — o `App` passa o pedido pela
   * mesma `resolverEntrada` de sempre, e papel que não abre o destino cai no
   * seu destino permitido. Logout e troca de empresa continuam voltando ao Hub.
   */
  const [destinoAberto, setDestinoAberto] = useState<string | null>(() =>
    destinoDaRota(window.location.hash),
  );
  /**
   * T205 — a primeira resolução do ator nesta sessão ainda não aconteceu. Nela,
   * sem rota na URL, a sessão abre onde o papel trabalha (D-2): o Dashboard
   * para RH, DP e `master_tecnico`; Minha equipe para o `gestor`; o Hub para
   * os demais. Só uma vez: voltar ao Hub pelo topo, ou trocar de empresa
   * estando nele, não redireciona. Volta a valer a cada novo login.
   */
  const aterrissagemPendenteRef = useRef(true);

  /** T189 — edições pendentes e salvamentos em andamento, da árvore toda. */
  const registro = useRegistroDeEdicoes();
  /**
   * T189 — o que a região `role="status"` anuncia. Ela fica FORA da árvore
   * recriada na troca, para que o anúncio sobreviva à remontagem.
   */
  const [anuncio, setAnuncio] = useState("");
  /** T189 — a próxima tela montada leva o foco ao próprio título. */
  const [focarTitulo, setFocarTitulo] = useState(false);
  /**
   * T209 — tela de abertura institucional: o instante em que ela apareceu, ou
   * `null` quando não está na tela. Começa ligada (recarregar a página
   * verifica a sessão) e religa só no login aceito — nunca na troca de
   * empresa nem na navegação interna. Some ao chegar o acesso, depois de uma
   * duração mínima curta contra o piscar; login, sessão expirada e falha ao
   * carregar o acesso a desligam na hora.
   */
  const [aberturaDesde, setAberturaDesde] = useState<number | null>(() =>
    Date.now(),
  );
  /**
   * T189 — o ator que o servidor informou depois de uma mudança de empresa
   * feita por fora desta aba, enquanto ela tem edição pendente. Não nulo
   * significa: aviso na tela, árvore antiga inerte.
   */
  const [contextoAlterado, setContextoAlterado] =
    useState<SafeAccessUserApi | null>(null);
  /**
   * T200 — a sessão terminou por fora (revogada, expirada, logout em outra
   * aba) com alteração não salva ou salvamento em andamento. Sem sessão nada
   * pode ser gravado: a tela sai, e o login diz o que se perdeu.
   */
  const [edicoesPerdidas, setEdicoesPerdidas] = useState(false);
  /**
   * T207 — gráfico ou tabela em cada bloco do Dashboard: a mesma regra do
   * menu recolhido (só nesta aba, só em memória, uma conta numa empresa;
   * outra conta, outra empresa ou o logout apagam).
   */
  const [vistasDoDashboard, setVistasDoDashboard] = useState<{
    readonly chave: string;
    readonly vistas: Readonly<Partial<Record<BlocoComVista, VistaDoBloco>>>;
  } | null>(null);
  /**
   * T206 — menu lateral recolhido, lembrado só nesta aba e só em memória.
   *
   * Fica aqui, e não no shell, para sobreviver à volta pelo Hub (que desmonta
   * o shell). Vale para UMA conta numa UMA empresa: `chave` é a mesma da
   * árvore, e outra conta, outra empresa ou o logout a apagam — nada passa
   * de um contexto para outro. Nunca há `localStorage`, `sessionStorage`,
   * cookie ou URL.
   */
  const [preferenciaDoMenu, setPreferenciaDoMenu] = useState<{
    readonly chave: string;
    readonly recolhido: boolean;
  } | null>(null);

  // Leituras fora do desenho (ouvintes de foco e do canal) precisam do valor
  // atual, não do capturado quando o ouvinte foi criado.
  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  const atorRef = useRef(ator);
  atorRef.current = ator;
  const destinoAbertoRef = useRef(destinoAberto);
  destinoAbertoRef.current = destinoAberto;
  const contextoAlteradoRef = useRef(contextoAlterado);
  contextoAlteradoRef.current = contextoAlterado;
  /** O destino que o shell exibe agora (ele avisa a cada mudança). */
  const destinoExibidoRef = useRef<string | null>(null);
  const reconferindoRef = useRef(false);
  const canalRef = useRef<CanalDeContexto | null>(null);

  useEffect(() => {
    const canal = abrirCanalDeContexto();
    canalRef.current = canal;
    return () => {
      canal?.fechar();
      canalRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelado = false;

    async function verificarSessao() {
      try {
        await refreshCsrfToken();
        // Sessão válida não é o fim: agora o ator precisa ser resolvido
        // ANTES de qualquer tela funcional montar.
        if (!cancelado) setEstado("resolvendo-ator");
      } catch {
        // Sessão ausente, expirada ou qualquer outra falha na verificação:
        // trata como não autenticado — a própria tela de login permite
        // tentar de novo ao entrar.
        if (!cancelado) setEstado("login");
      }
    }

    void verificarSessao();
    return () => {
      cancelado = true;
    };
  }, []);

  // Resolução do ator. Roda só em `resolvendo-ator`, e é o único caminho
  // para `pronto` — não há como o shell montar sem passar por aqui.
  useEffect(() => {
    if (estado !== "resolvendo-ator") return;
    let cancelado = false;

    async function resolverAtor() {
      try {
        const eu = await obterUsuarioAtual();
        if (cancelado) return;
        // Papel ausente ou vazio é falha, não "papel nulo": seguir com o
        // shell montado e papel desconhecido é o estado que esta correção
        // existe para eliminar.
        if (typeof eu?.role !== "string" || eu.role.trim() === "") {
          setAtor(null);
          setEstado("falha-ator");
          return;
        }
        if (aterrissagemPendenteRef.current) {
          aterrissagemPendenteRef.current = false;
          if (destinoAbertoRef.current === null) {
            const destino = destinoPosLoginPara(eu.role);
            setDestinoAberto(destino);
            // A tela de aterrissagem nasce com o foco no título, como
            // depois de uma troca de empresa: nunca no body.
            // T209 — também a tela de acesso temporário (sem destino).
            setFocarTitulo(true);
          }
        }
        setAtor(eu);
        setEstado("pronto");
      } catch {
        // Nada do corpo da resposta é lido nem exibido: a mensagem da tela
        // de falha é escrita por nós.
        if (cancelado) return;
        setAtor(null);
        setEstado("falha-ator");
      }
    }

    void resolverAtor();
    return () => {
      cancelado = true;
    };
  }, [estado]);

  /**
   * Limpa só o estado em memória e volta ao login — nunca toca em
   * storage. Usado tanto pelo logout explícito (depois de tentar avisar o
   * servidor) quanto por `SessoesAtivasPanel` (T117), quando ele descobre —
   * por uma releitura que responde 401, nunca por adivinhação — que a
   * sessão desta aba já não é válida (foi a sessão revogada em "Sessões
   * ativas", ou expirou por outro motivo).
   */
  const encerrarSessaoLocalmente = useCallback(() => {
    clearCsrfToken();
    // O ator sai JUNTO com a sessão. Sem isto, uma nova sessão poderia
    // montar o shell com o papel — e o destino inicial — do usuário
    // anterior.
    setAtor(null);
    // E o produto aberto sai junto com os dois: a sessão seguinte começa no
    // Hub, nunca dentro do módulo em que a anterior estava.
    setDestinoAberto(null);
    // T205 — e o próximo login volta a aterrissar onde o papel trabalha.
    aterrissagemPendenteRef.current = true;
    setContextoAlterado(null);
    setAnuncio("");
    // T206 — a preferência do menu sai junto com a sessão.
    setPreferenciaDoMenu(null);
    setVistasDoDashboard(null);
    setEstado("login");
  }, []);

  /**
   * T200 — a sessão terminou por fora desta aba (o servidor respondeu 401).
   * Nada é salvo nem tentado: sai como no logout e, se havia algo não salvo,
   * o login avisa que foi perdido.
   */
  const encerrarSessaoPorFora = useCallback(() => {
    const resumo = registro.obter();
    setEdicoesPerdidas(
      resumo.pendentes.length > 0 || resumo.salvando.length > 0,
    );
    encerrarSessaoLocalmente();
  }, [registro, encerrarSessaoLocalmente]);

  /** O módulo em que a pessoa está, ou `null` no Hub. */
  const destinoAtual = useCallback((): string | null => {
    const aberto = destinoAbertoRef.current;
    return aberto === null ? null : (destinoExibidoRef.current ?? aberto);
  }, []);

  /**
   * T163 — o servidor confirmou uma troca de empresa; reresolve o ator.
   *
   * Volta a `resolvendo-ator`, exatamente o caminho do login. Duas coisas
   * acontecem por isso: `/v1/users/me` devolve a empresa ativa NOVA, e nada
   * funcional fica montado durante a transição — a mesma garantia da T153,
   * agora valendo também para a troca de contexto.
   *
   * T189 — o produto aberto NÃO volta mais ao Hub: a pessoa fica no mesmo
   * módulo, na tela inicial segura dele, e a troca é anunciada. As outras
   * abas são avisadas para reconferir o próprio contexto.
   */
  const aoTrocarEmpresa = useCallback(
    (empresa: EmpresaDoContextoApi, destinoPedido?: string) => {
      canalRef.current?.avisar();
      // T209 — a Nova empresa pede a tela seguinte na empresa nova
      // (importação ou Novo colaborador); sem pedido, a regra da T189.
      setDestinoAberto(
        destinoPedido ?? destinoAposTrocaDeEmpresa(destinoAtual()),
      );
      setAnuncio(`Empresa ativa alterada para ${descreverEmpresa(empresa)}.`);
      setFocarTitulo(true);
      setEstado("resolvendo-ator");
    },
    [destinoAtual],
  );

  /**
   * T189 — aplica o contexto que o servidor informou depois de uma mudança
   * feita por fora desta aba. Trocar o ator troca a `key` da árvore: tudo é
   * recriado, no mesmo módulo (ou no Hub, se a conta é outra).
   */
  const aplicarContextoAlterado = useCallback(
    (eu: SafeAccessUserApi) => {
      const mesmaConta = eu.id === atorRef.current?.id;
      // Sem passar por `resolvendo-ator`, o shell novo nasce ANTES de o antigo
      // limpar a URL ao desmontar — e leria a rota da tela anterior (a Nova
      // admissão, por exemplo). A rota sai aqui; o shell novo escreve a do
      // destino reduzido.
      if (destinoDaRota(window.location.hash) !== null) {
        // T200 — o estado (com o índice do histórico) fica; só a rota sai.
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname + window.location.search,
        );
      }
      setContextoAlterado(null);
      setDestinoAberto(
        mesmaConta ? destinoAposTrocaDeEmpresa(destinoAtual()) : null,
      );
      setAnuncio(
        `A empresa ativa desta sessão mudou. Empresa ativa: ${descreverEmpresa(eu.empresaAtiva)}.`,
      );
      setFocarTitulo(true);
      setAtor(eu);
    },
    [destinoAtual],
  );

  /**
   * T189 — reconfere o contexto com o servidor (aviso de outra aba, ou a aba
   * voltou a ter foco). O aviso entre abas nunca é tomado como verdade: quem
   * decide é `GET /v1/users/me`.
   */
  const reconferirContexto = useCallback(async () => {
    if (
      estadoRef.current !== "pronto" ||
      reconferindoRef.current ||
      contextoAlteradoRef.current !== null
    ) {
      return;
    }
    const atual = atorRef.current;
    if (atual === null) return;
    reconferindoRef.current = true;
    try {
      const eu = await obterUsuarioAtual();
      // Algo mudou enquanto a leitura voava (uma troca nesta própria aba, um
      // logout): a leitura já não descreve a tela.
      if (estadoRef.current !== "pronto" || atorRef.current !== atual) return;
      if (typeof eu?.role !== "string" || eu.role.trim() === "") return;
      const mesmaConta = eu.id === atual.id;
      const mesmaEmpresa = (eu.companyId ?? null) === (atual.companyId ?? null);
      if (mesmaConta && mesmaEmpresa) return;
      const resumo = registro.obter();
      if (resumo.pendentes.length > 0 || resumo.salvando.length > 0) {
        setContextoAlterado(eu);
        return;
      }
      aplicarContextoAlterado(eu);
    } catch (erro) {
      // Sessão encerrada por fora (logout em outra aba, expiração): a mesma
      // saída de `SessoesAtivasPanel`. Outras falhas não mudam nada — a
      // próxima reconferência tenta de novo.
      if (erro instanceof ApiError && erro.status === 401) {
        encerrarSessaoPorFora();
      }
    } finally {
      reconferindoRef.current = false;
    }
  }, [registro, aplicarContextoAlterado, encerrarSessaoPorFora]);

  // T189 — quando reconferir: aviso de outra aba, aba visível de novo, janela
  // com foco de novo. Só com o ator conhecido.
  useEffect(() => {
    if (estado !== "pronto") return;
    const pararDeOuvir = canalRef.current?.ouvir(
      () => void reconferirContexto(),
    );
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === "visible") void reconferirContexto();
    };
    const aoFocar = () => void reconferirContexto();
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    window.addEventListener("focus", aoFocar);
    return () => {
      pararDeOuvir?.();
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
      window.removeEventListener("focus", aoFocar);
    };
  }, [estado, reconferirContexto]);

  // T209 — a abertura sai assim que o acesso está pronto (depois da duração
  // mínima, contada desde que apareceu) e na hora em qualquer outro desfecho.
  useEffect(() => {
    if (aberturaDesde === null) return;
    if (estado === "login" || estado === "falha-ator") {
      setAberturaDesde(null);
      return;
    }
    if (estado !== "pronto") return;
    const restante = duracaoMinimaDaAbertura() - (Date.now() - aberturaDesde);
    if (restante <= 0) {
      setAberturaDesde(null);
      return;
    }
    const temporizador = window.setTimeout(
      () => setAberturaDesde(null),
      restante,
    );
    return () => window.clearTimeout(temporizador);
  }, [estado, aberturaDesde]);

  /**
   * T209 — o acesso já chegou, mas a abertura ainda cumpre a duração mínima.
   * Decidido no render: passada a duração, a tela inicial monta no mesmo
   * commit em que o acesso chega, sem um quadro a mais de abertura.
   */
  const segurandoAbertura =
    estado === "pronto" &&
    aberturaDesde !== null &&
    Date.now() - aberturaDesde < duracaoMinimaDaAbertura();

  // O pedido de foco vale para UMA montagem: a tela que acabou de nascer já o
  // leu no próprio efeito de montagem, que roda antes deste. T209 — enquanto
  // a abertura está na tela, nada montou ainda: o pedido espera por ela.
  useEffect(() => {
    if (estado === "pronto" && !segurandoAbertura && focarTitulo) {
      setFocarTitulo(false);
    }
  }, [estado, segurandoAbertura, focarTitulo]);

  /**
   * T189 — volta a sessão para a empresa em que esta aba estava, pelo mesmo
   * contrato de troca. A árvore não é recriada: a edição continua intacta.
   */
  const voltarAoContextoAnterior = useCallback(async () => {
    const anterior = atorRef.current?.companyId ?? null;
    if (anterior === null) throw new Error("sem empresa anterior");
    await trocarEmpresaDoContexto(anterior);
    canalRef.current?.avisar();
    setContextoAlterado(null);
    setAnuncio(
      "Esta aba voltou à empresa em que estava. As alterações não salvas foram mantidas.",
    );
  }, []);

  /**
   * T189 (N1) — "continuar na empresa nova": relê o contexto no servidor e
   * aplica só o mais recente. A leitura que abriu o aviso pode ter ficado
   * velha — outra aba pode ter trocado de novo enquanto ele estava na tela.
   *
   * Qualquer falha devolve um resultado, e o aviso continua bloqueando: nada
   * é aplicado a partir de uma leitura que não veio, e nada é presumido.
   */
  const continuarNoContextoAtual =
    useCallback(async (): Promise<ResultadoDaConferencia> => {
      let eu: SafeAccessUserApi;
      try {
        eu = await obterUsuarioAtual();
      } catch (erro) {
        return erro instanceof ApiError && erro.status === 401
          ? "sessao-encerrada"
          : "falha";
      }
      if (typeof eu?.role !== "string" || eu.role.trim() === "") {
        return "falha";
      }
      const atual = atorRef.current;
      if (
        atual !== null &&
        eu.id === atual.id &&
        (eu.companyId ?? null) === (atual.companyId ?? null)
      ) {
        // A sessão voltou, por outra aba, à empresa desta: a tela já
        // descreve o servidor, e não há o que descartar.
        setContextoAlterado(null);
        setAnuncio(
          "A empresa ativa voltou a ser a desta aba. As alterações não salvas foram mantidas.",
        );
        return "aplicado";
      }
      aplicarContextoAlterado(eu);
      return "aplicado";
    }, [aplicarContextoAlterado]);

  const handleLogout = useCallback(async () => {
    try {
      await logout();
    } catch {
      // Mesmo se o servidor não confirmar a revogação (rede fora do ar,
      // sessão já expirada), a aba não pode ficar presa numa tela que
      // parece autenticada — segue para o login de qualquer forma.
    } finally {
      encerrarSessaoLocalmente();
    }
  }, [encerrarSessaoLocalmente]);

  // T189 — a região de anúncio fica fora de qualquer árvore que a troca
  // recria; o registro de edições e a lista de empresas, acima delas. A lista
  // tem `key` no ator: outra conta, outra leitura — e a troca de empresa da
  // mesma conta não a relê.
  const comContexto = (conteudo: ReactNode) => (
    <ProvedorDeEdicoes registro={registro}>
      <div
        className="autenticacao-app__anuncio"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {anuncio}
      </div>
      <ProvedorDeEmpresasDoContexto
        key={ator?.id ?? "sem-ator"}
        podeTrocarEmpresa={ator?.podeTrocarEmpresa === true}
      >
        {conteudo}
      </ProvedorDeEmpresasDoContexto>
    </ProvedorDeEdicoes>
  );

  if (estado === "verificando-sessao") {
    return comContexto(<TelaDeAbertura mensagem="Verificando sessão…" />);
  }

  if (estado === "login") {
    return comContexto(
      <>
        {edicoesPerdidas ? (
          <p className="autenticacao-app__edicoes-perdidas" role="alert">
            Sua sessão foi encerrada. As alterações que não tinham sido salvas
            foram perdidas.
          </p>
        ) : null}
        <LoginScreen
          onLoginSuccess={() => {
            setEdicoesPerdidas(false);
            // T209 — login aceito: a abertura cobre o carregamento do acesso.
            setAberturaDesde(Date.now());
            setEstado("resolvendo-ator");
          }}
        />
      </>,
    );
  }

  // T209 — com a abertura ligada (login ou página recarregada), ela cobre o
  // carregamento do acesso; na troca de empresa, o aviso simples de sempre.
  if (
    (estado === "resolvendo-ator" && aberturaDesde !== null) ||
    segurandoAbertura
  ) {
    return comContexto(<TelaDeAbertura mensagem="Carregando seu acesso…" />);
  }

  if (estado === "resolvendo-ator") {
    return comContexto(
      <div className="autenticacao-app__verificando" role="status">
        Carregando seu acesso…
      </div>,
    );
  }

  if (estado === "falha-ator" || ator === null) {
    // `ator === null` no mesmo ramo não é redundância defensiva: é o que
    // torna impossível, por tipo, renderizar `<App>` sem ator — o `ator.role`
    // abaixo não compila de outro jeito.
    return comContexto(
      <div className="autenticacao-app__falha" role="alert">
        <p>Não foi possível carregar seu acesso.</p>
        <p>
          Sua sessão continua ativa. Tente novamente ou saia e entre de novo.
        </p>
        <div className="autenticacao-app__falha-acoes">
          <button type="button" onClick={() => setEstado("resolvendo-ator")}>
            Tentar novamente
          </button>
          <button type="button" onClick={() => void handleLogout()}>
            Sair
          </button>
        </div>
        {/* T227 — a versão em uso, para quem for pedir ajuda. */}
        <p className="autenticacao-app__versao">
          Evolli {rotuloDaVersao(RELEASE_DO_BUNDLE.versao)}
        </p>
      </div>,
    );
  }

  // T163 — a chave inclui a empresa ATIVA. Trocar de empresa remonta tudo,
  // e com isso nenhum dado da empresa anterior sobrevive na tela.
  const chaveDaArvore = `${ator.id}:${ator.companyId ?? "global"}`;
  const podeTrocarEmpresa = ator.podeTrocarEmpresa === true;

  // T206 — outra conta ou outra empresa: a preferência anterior é apagada, não
  // só ignorada, para não reaparecer se a sessão voltar ao contexto antigo.
  if (preferenciaDoMenu !== null && preferenciaDoMenu.chave !== chaveDaArvore) {
    setPreferenciaDoMenu(null);
  }
  const menuRecolhido =
    preferenciaDoMenu?.chave === chaveDaArvore && preferenciaDoMenu.recolhido;
  if (vistasDoDashboard !== null && vistasDoDashboard.chave !== chaveDaArvore) {
    setVistasDoDashboard(null);
  }
  const vistasDaConta =
    vistasDoDashboard?.chave === chaveDaArvore ? vistasDoDashboard.vistas : {};

  // T209 — o Hub está desativado como destino de uso normal (o código dele
  // fica; nada o monta). Sem produto aberto, a sessão vai ao destino padrão
  // do papel — Dashboard para RH, DP e `master_tecnico`, Minha equipe para o
  // `gestor` — e os demais papéis veem só a tela neutra de acesso temporário.
  const destinoEfetivo = destinoAberto ?? destinoPosLoginPara(ator.role);

  // T224 — D1: login único; o colaborador vai ao Portal, nunca ao shell do
  // RH. A pessoa do Portal é resolvida pelo servidor a cada requisição.
  const arvore =
    ator.role === "colaborador" ? (
      <Suspense
        fallback={
          <div className="autenticacao-app__verificando" role="status">
            Abrindo o Portal…
          </div>
        }
      >
        <PortalApp
          key={chaveDaArvore}
          onSair={() => void handleLogout()}
          onSessaoEncerrada={encerrarSessaoPorFora}
        />
      </Suspense>
    ) : destinoEfetivo === null ? (
      <AcessoTemporario
        key={chaveDaArvore}
        onSair={() => void handleLogout()}
        focarTituloAoAbrir={focarTitulo}
      />
    ) : (
      <App
        // Ator diferente força remontagem, e com ela o recálculo do destino
        // inicial. O caminho normal (logout → login) já desmonta o `App`; a
        // chave cobre qualquer caminho futuro que troque o ator sem passar
        // pelo login. Desde a T163 ela inclui também a empresa ativa.
        key={chaveDaArvore}
        onLogout={() => void handleLogout()}
        onSessaoAtualEncerrada={encerrarSessaoPorFora}
        mfaDisponivel={ator.mfaAvailable === true}
        papelDoAtor={ator.role}
        // T164 — a empresa ATIVA desce para as telas que precisam dizer em
        // qual empresa o que esta visivel foi lido. Mesma fonte do Hub: o ator.
        empresaAtiva={ator.empresaAtiva ?? null}
        // T189 — e o seletor do menu lateral, com o mesmo poder de troca.
        podeTrocarEmpresa={podeTrocarEmpresa}
        // T208 — Configurações › Meu perfil: só os campos que a tela exibe,
        // do mesmo ator. Salvo o perfil, o ator devolvido pelo servidor
        // substitui o da sessão (mesma conta e empresa: a árvore não remonta).
        contaDoAtor={{
          email: ator.email,
          role: ator.role,
          createdAt: ator.createdAt,
          empresaAtiva: ator.empresaAtiva ?? null,
          nomeExibicao: ator.nomeExibicao ?? null,
          perfilAtualizadoEm: ator.perfilAtualizadoEm ?? null,
          fotoVersao: ator.fotoVersao ?? null,
          temaAparencia: ator.temaAparencia ?? null,
        }}
        onContaAtualizada={(atualizado) => {
          if (atualizado.id === atorRef.current?.id) setAtor(atualizado);
        }}
        onEmpresaTrocada={aoTrocarEmpresa}
        onDestinoAlterado={(destinoId) => {
          destinoExibidoRef.current = destinoId;
          // T227 — trocar de tela também confere se saiu versão nova.
          sinalizarTrocaDeRota();
        }}
        focarTituloAoAbrir={focarTitulo}
        destinoInicial={destinoEfetivo}
        menuRecolhido={menuRecolhido}
        onMenuRecolhidoChange={(recolhido) =>
          setPreferenciaDoMenu({ chave: chaveDaArvore, recolhido })
        }
        vistasDoDashboard={vistasDaConta}
        onVistaDoDashboardChange={(bloco, vista) =>
          setVistasDoDashboard((atual) => ({
            chave: chaveDaArvore,
            vistas: {
              ...(atual?.chave === chaveDaArvore ? atual.vistas : {}),
              [bloco]: vista,
            },
          }))
        }
      />
    );

  return comContexto(
    <>
      {/* O invólucro existe SEMPRE: aparecer só com o aviso mudaria o pai da
          árvore e a recriaria — descartando justamente a edição que o aviso
          protege. */}
      <div
        className="autenticacao-app__arvore"
        {...(contextoAlterado ? FUNDO_INERTE : {})}
      >
        {/* T200 — a guarda de saída do shell: menu, Hub, Sair, abas, rotas,
            voltar/avançar e o aviso nativo do navegador. Fica suspensa
            enquanto o aviso de empresa trocada (T189) está na tela. */}
        <ProvedorDeGuarda suspensa={contextoAlterado !== null}>
          {/* T227 — o aviso de versão nova, no fluxo, acima do shell. Sempre
              montado antes da árvore: a posição dela não muda. */}
          <AvisoDeVersaoNova
            mostrarNovidades={
              ator.role !== "colaborador" && destinoEfetivo !== null
            }
          />
          {arvore}
        </ProvedorDeGuarda>
      </div>
      {contextoAlterado ? (
        <AvisoContextoAlterado
          empresaNova={descreverEmpresa(contextoAlterado.empresaAtiva)}
          podeVoltar={
            contextoAlterado.id === ator.id && ator.companyId !== null
          }
          onVoltar={voltarAoContextoAnterior}
          onContinuar={continuarNoContextoAtual}
          onSair={() => void handleLogout()}
        />
      ) : null}
    </>,
  );
}
