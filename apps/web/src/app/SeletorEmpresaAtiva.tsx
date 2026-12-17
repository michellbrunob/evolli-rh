/**
 * T189 — empresa ativa: um componente só, no topo do menu lateral e no Hub.
 *
 * ## O que mostra
 *
 * - **Fechado:** nome e código interno da empresa ativa — os dois campos que
 *   `GET /v1/users/me` devolve. Não há CNPJ nem outro identificador fiscal no
 *   contrato, e nenhum é inventado aqui.
 * - **Aberto:** as empresas que o SERVIDOR autoriza
 *   (`GET /v1/auth/contexto/empresas`), com a atual marcada por texto, ícone
 *   e `aria-current`.
 * - **Só leitura** quando não há para onde ir: papel que não troca, empresa
 *   única, lista ainda carregando ou falha ao carregá-la.
 *
 * ## Quem pede a lista
 *
 * Só quem o servidor diz que troca (`podeTrocarEmpresa`). Os demais papéis
 * nem chegam a fazer a requisição — a rota responderia 403, mas a pergunta
 * nem deve ser feita. A lista é lida uma vez por login, num provedor acima do
 * Hub e do shell, e relida só depois de uma empresa se revelar indisponível.
 *
 * ## A troca
 *
 * Nada é otimista: a empresa nova só aparece depois de o servidor confirmar,
 * e quem monta o componente recria a árvore (T163). Antes de pedir a troca:
 *
 * - salvamento em andamento → as opções ficam desabilitadas até ele acabar;
 * - edição pendente → confirmação no próprio painel; cancelar não muda nada.
 *
 * ## Teclado e leitor de tela
 *
 * Botão de abertura com `aria-expanded`/`aria-controls`; Enter e Espaço
 * abrem (é um `<button>`), seta para baixo também. Aberto, o foco vai para a
 * empresa atual; setas, Home e End percorrem as opções; Tab segue a ordem do
 * documento; Esc fecha e devolve o foco ao botão. Carregamento e troca são
 * anunciados por `role="status"`, falhas por `role="alert"`.
 *
 * O Esc é ouvido na fase de CAPTURA da `window`, antes da gaveta do shell
 * (que ouve no `document`): fechar o painel não pode fechar a gaveta junto.
 *
 * Sem `localStorage`, `sessionStorage`, cookie escrito por script ou URL: a
 * empresa ativa é da sessão, no servidor.
 *
 * ## Compacto (T206)
 *
 * No trilho recolhido do menu, `compacto` mostra só o monograma — ou, sem
 * empresa, um símbolo próprio —, com os textos visualmente ocultos e, por
 * isso, ainda no nome acessível. Abrir a lista ali não cabe: o botão primeiro
 * pede espaço ao shell (`onExpandirMenu`) e abre no mesmo gesto, com o foco
 * seguindo para a empresa atual, como no menu expandido.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  CSSProperties,
  KeyboardEvent as KeyboardEventReact,
  ReactNode,
} from "react";
import { Button } from "../components/Button";
import {
  ContextoApiError,
  listarEmpresasDoContexto,
  trocarEmpresaDoContexto,
  type EmpresaDoContextoApi,
} from "../api/contextoEmpresarialClient";
import { useResumoDasEdicoes } from "./edicoesPendentes";
import { formatarCnpj } from "../format/cnpj";
import { IconeConfiguracoes, IconeMais } from "../ui/icones";
import "./SeletorEmpresaAtiva.css";

/** Empresa ativa como o ator a traz. `id` falta só em montagens de teste. */
export interface EmpresaAtivaExibida {
  readonly id?: string;
  readonly codigo: string;
  readonly nome: string;
  /** T209 — o CNPJ, quando cadastrado. */
  readonly cnpj?: string | null;
}

/**
 * T209 — a linha de baixo: o CNPJ com máscara. T247 (AJ-11): sem CNPJ, nada
 * (o código da empresa não aparece na interface).
 */
function identificacao(empresa: { readonly cnpj?: string | null }): string {
  return empresa.cnpj ? formatarCnpj(empresa.cnpj) : "";
}

export type EstadoOpcoesDeEmpresa =
  /** O papel não troca de empresa: não há lista a pedir. */
  | { readonly tipo: "nao-aplicavel" }
  /** `anteriores`: a última lista, mantida à vista enquanto ela é relida. */
  | {
      readonly tipo: "carregando";
      readonly anteriores?: EmpresaDoContextoApi[];
    }
  | { readonly tipo: "carregadas"; readonly itens: EmpresaDoContextoApi[] }
  | { readonly tipo: "falha" };

interface OpcoesDeEmpresa {
  readonly estado: EstadoOpcoesDeEmpresa;
  readonly recarregar: () => void;
}

const OpcoesContext = createContext<OpcoesDeEmpresa | null>(null);

function useCarregamentoDeEmpresas(ativo: boolean): OpcoesDeEmpresa {
  const [estado, setEstado] = useState<EstadoOpcoesDeEmpresa>(() =>
    ativo ? { tipo: "carregando" } : { tipo: "nao-aplicavel" },
  );
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!ativo) {
      setEstado({ tipo: "nao-aplicavel" });
      return;
    }
    let cancelado = false;
    setEstado((anterior) =>
      anterior.tipo === "carregadas"
        ? { tipo: "carregando", anteriores: anterior.itens }
        : { tipo: "carregando" },
    );
    listarEmpresasDoContexto()
      .then((itens) => {
        if (!cancelado) setEstado({ tipo: "carregadas", itens });
      })
      .catch(() => {
        // Nada do corpo da resposta é lido nem exibido: a mensagem é nossa.
        if (!cancelado) setEstado({ tipo: "falha" });
      });
    return () => {
      cancelado = true;
    };
  }, [ativo, tentativa]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  return { estado, recarregar };
}

/**
 * Lê a lista uma vez para todos os seletores abaixo dele (Hub e shell). O
 * `AutenticacaoApp` o monta com `key` no ator: outra conta, outra leitura.
 */
export function ProvedorDeEmpresasDoContexto({
  podeTrocarEmpresa,
  children,
}: {
  readonly podeTrocarEmpresa: boolean;
  readonly children: ReactNode;
}) {
  const opcoes = useCarregamentoDeEmpresas(podeTrocarEmpresa);
  return (
    <OpcoesContext.Provider value={opcoes}>{children}</OpcoesContext.Provider>
  );
}

/** Do provedor, quando há; senão, leitura própria (componente montado só). */
function useOpcoesDeEmpresa(podeTrocarEmpresa: boolean): OpcoesDeEmpresa {
  const doProvedor = useContext(OpcoesContext);
  const local = useCarregamentoDeEmpresas(
    doProvedor === null && podeTrocarEmpresa,
  );
  return doProvedor ?? local;
}

type EstadoTroca =
  | { readonly tipo: "ocioso" }
  | {
      readonly tipo: "confirmando";
      readonly empresa: EmpresaDoContextoApi;
      readonly pendentes: readonly string[];
    }
  | { readonly tipo: "trocando"; readonly empresa: EmpresaDoContextoApi }
  | { readonly tipo: "falha" }
  | { readonly tipo: "indisponivel" };

export interface SeletorEmpresaAtivaProps {
  /** Prefixo dos ids — único por lugar em que o componente aparece. */
  readonly id: string;
  /** Onde ele aparece: muda só o espaçamento. */
  readonly variante: "menu" | "hub";
  readonly empresaAtiva: EmpresaAtivaExibida | null;
  /** Decidido pelo servidor (`/users/me`). O frontend não deduz. */
  readonly podeTrocarEmpresa: boolean;
  /** Só para a nota de que o acesso global volta com novo login. */
  readonly papelDoAtor: string | null;
  /** Chamado depois de o SERVIDOR confirmar a troca. */
  readonly onEmpresaTrocada: (empresa: EmpresaDoContextoApi) => void;
  /** T206 — trilho recolhido do menu: só o monograma à vista. */
  readonly compacto?: boolean;
  /** T206 — pedido ao shell para sair do trilho antes de abrir a lista. */
  readonly onExpandirMenu?: () => void;
  /** T209 — "Adicionar empresa": só quando o shell oferece (quem cria). */
  readonly onAdicionarEmpresa?: () => void;
  /** T209 — "Gerenciar empresas": Configurações › Empresas. */
  readonly onGerenciarEmpresas?: () => void;
}

/** T206 — símbolo próprio da empresa no trilho, quando não há monograma. */
function SimboloEmpresa() {
  return (
    <svg
      className="seletor-empresa__simbolo"
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 16.5V4.5h7v12M11 8.5h5v8M2.75 16.5h14.5M6.5 7.5h2M6.5 10.5h2M6.5 13.5h2M13.5 11.5v.01M13.5 14v.01" />
    </svg>
  );
}

const ROTULO_GLOBAL = "Acesso global — todas as empresas";

/**
 * T207 (E-1) — acima deste número de empresas, o painel ganha uma busca que
 * filtra a lista já carregada (nada é pedido ao servidor). Até ele, a lista
 * inteira cabe à vista e a busca seria só mais um passo.
 */
export const LIMITE_SEM_BUSCA = 8;

function normalizarBusca(texto: string): string {
  return texto.trim().toLocaleLowerCase("pt-BR");
}

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  const letras = partes.slice(0, 2).map((p) => p.charAt(0));
  return letras.join("").toUpperCase();
}

function listaEmTexto(rotulos: readonly string[]): string {
  if (rotulos.length <= 1) return rotulos[0] ?? "";
  return `${rotulos.slice(0, -1).join(", ")} e ${rotulos[rotulos.length - 1]}`;
}

export function SeletorEmpresaAtiva({
  id,
  variante,
  empresaAtiva,
  podeTrocarEmpresa,
  papelDoAtor,
  onEmpresaTrocada,
  compacto = false,
  onExpandirMenu,
  onAdicionarEmpresa,
  onGerenciarEmpresas,
}: SeletorEmpresaAtivaProps) {
  const { estado: opcoes, recarregar } = useOpcoesDeEmpresa(podeTrocarEmpresa);
  const resumo = useResumoDasEdicoes();
  const [aberto, setAberto] = useState(false);
  const [troca, setTroca] = useState<EstadoTroca>({ tipo: "ocioso" });
  /** T207 — o filtro da busca (só com mais de `LIMITE_SEM_BUSCA` empresas). */
  const [busca, setBusca] = useState("");

  const raizRef = useRef<HTMLDivElement | null>(null);
  const botaoRef = useRef<HTMLButtonElement | null>(null);
  const listaRef = useRef<HTMLUListElement | null>(null);
  const buscaRef = useRef<HTMLInputElement | null>(null);
  const confirmacaoRef = useRef<HTMLDivElement | null>(null);
  /** Foco pedido para depois do desenho que abre o painel. */
  const focarListaRef = useRef(false);
  /**
   * T209 — no menu do desktop, o painel flutua logo abaixo do cartão (a
   * lateral recorta o que passa da largura dela). A posição vem do cartão,
   * relida ao abrir, ao rolar e ao redimensionar; o CSS só a usa no desktop.
   */
  const [posicao, setPosicao] = useState<{
    readonly topo: number;
    readonly esquerda: number;
  } | null>(null);

  const idBotao = `${id}-botao`;
  const idPainel = `${id}-painel`;
  const idTituloLista = `${id}-titulo-lista`;
  const idConfirmacao = `${id}-confirmacao`;
  const idBusca = `${id}-busca`;

  // Durante uma releitura, a lista anterior segura o botão no lugar.
  const itensConhecidos =
    opcoes.tipo === "carregadas"
      ? opcoes.itens
      : opcoes.tipo === "carregando"
        ? (opcoes.anteriores ?? null)
        : null;
  const todas = opcoes.tipo === "carregadas" ? opcoes.itens : [];
  const comBusca = todas.length > LIMITE_SEM_BUSCA;
  const termo = comBusca ? normalizarBusca(busca) : "";
  const itens =
    termo === ""
      ? todas
      : todas.filter(
          (e) =>
            normalizarBusca(e.nome).includes(termo) ||
            normalizarBusca(e.codigo).includes(termo),
        );
  const ehAtual = (empresa: EmpresaDoContextoApi) =>
    empresaAtiva?.id !== undefined
      ? empresa.id === empresaAtiva.id
      : empresa.codigo === empresaAtiva?.codigo;
  const haOutraOpcao = (itensConhecidos ?? []).some((e) => !ehAtual(e));
  // T209 — com as ações de empresa, o painel abre mesmo com uma só.
  const temAcoes =
    onAdicionarEmpresa !== undefined || onGerenciarEmpresas !== undefined;
  const expansivel =
    podeTrocarEmpresa &&
    (haOutraOpcao || (temAcoes && itensConhecidos !== null));

  const trocando = troca.tipo === "trocando";
  const salvandoAgora = resumo.salvando.length > 0;
  const opcoesTravadas =
    trocando || troca.tipo === "confirmando" || salvandoAgora;

  const fechar = useCallback((devolverFoco: boolean) => {
    setAberto(false);
    setBusca("");
    setTroca((t) =>
      t.tipo === "confirmando" ||
      t.tipo === "falha" ||
      t.tipo === "indisponivel"
        ? { tipo: "ocioso" }
        : t,
    );
    if (devolverFoco) botaoRef.current?.focus();
  }, []);

  // Foco na abertura: a busca, quando há; senão a empresa atual, ou a
  // primeira opção habilitada.
  useEffect(() => {
    if (!aberto || !focarListaRef.current) return;
    if (buscaRef.current) {
      focarListaRef.current = false;
      buscaRef.current.focus();
      return;
    }
    const botoes = [
      ...(listaRef.current?.querySelectorAll<HTMLButtonElement>(
        "button:not([disabled])",
      ) ?? []),
    ];
    if (botoes.length === 0) return;
    focarListaRef.current = false;
    const atual = botoes.find((b) => b.getAttribute("aria-current") === "true");
    (atual ?? botoes[0])!.focus();
  });

  useLayoutEffect(() => {
    if (!aberto || variante !== "menu") return;
    function medir() {
      const caixa = botaoRef.current?.getBoundingClientRect();
      if (!caixa) return;
      setPosicao({ topo: caixa.bottom + 6, esquerda: caixa.left });
    }
    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("scroll", medir, true);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("scroll", medir, true);
    };
  }, [aberto, variante, compacto]);

  // A confirmação recebe o foco no botão que NÃO descarta nada.
  useEffect(() => {
    if (troca.tipo !== "confirmando") return;
    confirmacaoRef.current
      ?.querySelector<HTMLElement>("[data-foco-inicial]")
      ?.focus();
  }, [troca.tipo]);

  // Esc e clique fora. Captura na `window`: roda antes da gaveta do shell.
  useEffect(() => {
    if (!aberto) return;
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key !== "Escape") return;
      const raiz = raizRef.current;
      if (!raiz || !raiz.contains(document.activeElement)) return;
      evento.preventDefault();
      evento.stopPropagation();
      fechar(true);
    }
    function aoApontar(evento: PointerEvent) {
      const raiz = raizRef.current;
      if (
        raiz &&
        evento.target instanceof Node &&
        !raiz.contains(evento.target)
      )
        fechar(false);
    }
    window.addEventListener("keydown", aoTeclar, true);
    document.addEventListener("pointerdown", aoApontar);
    return () => {
      window.removeEventListener("keydown", aoTeclar, true);
      document.removeEventListener("pointerdown", aoApontar);
    };
  }, [aberto, fechar]);

  // Se a lista deixa de ter para onde ir (recarregada depois de uma empresa
  // indisponível), o painel fecha — não fica um painel sem escolha.
  useEffect(() => {
    if (aberto && opcoes.tipo === "carregadas" && !haOutraOpcao && !temAcoes) {
      setAberto(false);
    }
  }, [aberto, opcoes.tipo, haOutraOpcao, temAcoes]);

  function alternar() {
    if (aberto) {
      fechar(false);
      return;
    }
    if (compacto) onExpandirMenu?.();
    focarListaRef.current = true;
    setAberto(true);
  }

  function aoTeclarNoBotao(evento: KeyboardEventReact<HTMLButtonElement>) {
    if (evento.key === "ArrowDown" && !aberto) {
      evento.preventDefault();
      if (compacto) onExpandirMenu?.();
      focarListaRef.current = true;
      setAberto(true);
    }
  }

  function aoTeclarNaLista(evento: KeyboardEventReact<HTMLUListElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(evento.key)) return;
    const botoes = [
      ...(listaRef.current?.querySelectorAll<HTMLButtonElement>(
        "button:not([disabled])",
      ) ?? []),
    ];
    if (botoes.length === 0) return;
    evento.preventDefault();
    const indice = botoes.indexOf(document.activeElement as HTMLButtonElement);
    let proximo = 0;
    if (evento.key === "End") proximo = botoes.length - 1;
    else if (evento.key === "ArrowDown")
      proximo = indice < 0 ? 0 : (indice + 1) % botoes.length;
    else if (evento.key === "ArrowUp")
      proximo =
        indice < 0
          ? botoes.length - 1
          : (indice - 1 + botoes.length) % botoes.length;
    botoes[proximo]!.focus();
  }

  /** T207 — da busca, seta para baixo leva à primeira empresa da lista. */
  function aoTeclarNaBusca(evento: KeyboardEventReact<HTMLInputElement>) {
    if (evento.key !== "ArrowDown") return;
    const primeiro = listaRef.current?.querySelector<HTMLButtonElement>(
      "button:not([disabled])",
    );
    if (!primeiro) return;
    evento.preventDefault();
    primeiro.focus();
  }

  async function trocarPara(empresa: EmpresaDoContextoApi) {
    setTroca({ tipo: "trocando", empresa });
    try {
      const confirmada = await trocarEmpresaDoContexto(empresa.id);
      // Quem monta este componente recria a árvore: nada mais a fazer aqui.
      onEmpresaTrocada(confirmada);
    } catch (erro) {
      if (erro instanceof ContextoApiError && erro.status === 404) {
        // Inexistente, inativa ou não mais autorizada — o servidor não diz
        // qual, e a tela também não. A lista é relida.
        setTroca({ tipo: "indisponivel" });
        recarregar();
        return;
      }
      setTroca({ tipo: "falha" });
    }
  }

  function escolher(empresa: EmpresaDoContextoApi) {
    if (ehAtual(empresa)) {
      fechar(true);
      return;
    }
    if (salvandoAgora || trocando) return;
    if (resumo.pendentes.length > 0) {
      setTroca({ tipo: "confirmando", empresa, pendentes: resumo.pendentes });
      return;
    }
    void trocarPara(empresa);
  }

  function cancelarConfirmacao() {
    setTroca({ tipo: "ocioso" });
    fechar(true);
  }

  const nomeExibido =
    empresaAtiva === null
      ? podeTrocarEmpresa
        ? ROTULO_GLOBAL
        : "Não disponível para o seu perfil"
      : empresaAtiva.nome;

  const identidade = (
    <>
      {empresaAtiva ? (
        <span className="seletor-empresa__monograma" aria-hidden="true">
          {iniciais(empresaAtiva.nome)}
        </span>
      ) : compacto ? (
        <span className="seletor-empresa__monograma" aria-hidden="true">
          <SimboloEmpresa />
        </span>
      ) : null}
      <span className="seletor-empresa__textos">
        {/* T209 — à vista, só nome e CNPJ; o rótulo segue no nome
            acessível. */}
        <span className="seletor-empresa__rotulo seletor-empresa__oculto">
          Empresa ativa
        </span>
        <span className="seletor-empresa__nome">{nomeExibido}</span>
        {empresaAtiva && identificacao(empresaAtiva) ? (
          <span className="seletor-empresa__codigo">
            {identificacao(empresaAtiva)}
          </span>
        ) : null}
      </span>
    </>
  );

  const textoStatus =
    opcoes.tipo === "carregando" && !aberto
      ? "Carregando empresas…"
      : trocando
        ? `Trocando para ${troca.empresa.nome}…`
        : aberto && salvandoAgora
          ? `Aguarde: há um salvamento em andamento (${listaEmTexto(resumo.salvando)}). A troca de empresa fica disponível quando ele terminar.`
          : "";

  // T206 — a dica visual do trilho repete o que o leitor de tela já ouve.
  const dica = compacto ? { "data-dica": `Empresa ativa: ${nomeExibido}` } : {};

  return (
    <div
      className={[
        "seletor-empresa",
        `seletor-empresa--${variante}`,
        compacto ? "seletor-empresa--compacto" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      ref={raizRef}
      onBlur={(evento) => {
        // Foco que sai do componente fecha o painel (Tab para fora).
        const destino = evento.relatedTarget;
        if (
          aberto &&
          destino instanceof Node &&
          !raizRef.current?.contains(destino)
        ) {
          fechar(false);
        }
      }}
    >
      {expansivel ? (
        <button
          type="button"
          id={idBotao}
          ref={botaoRef}
          className="seletor-empresa__cartao seletor-empresa__botao"
          aria-expanded={aberto}
          aria-controls={idPainel}
          {...dica}
          onClick={alternar}
          onKeyDown={aoTeclarNoBotao}
        >
          {identidade}
          <span className="seletor-empresa__oculto">Trocar de empresa</span>
          <svg
            className="seletor-empresa__seta"
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M5 6.5l3-3 3 3M5 9.5l3 3 3-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ) : (
        <div
          className="seletor-empresa__cartao seletor-empresa__leitura"
          {...dica}
        >
          {identidade}
        </div>
      )}

      {expansivel ? (
        <div
          id={idPainel}
          className="seletor-empresa__painel"
          hidden={!aberto}
          style={
            posicao
              ? ({
                  "--seletor-empresa-topo": `${posicao.topo}px`,
                  "--seletor-empresa-esquerda": `${posicao.esquerda}px`,
                } as CSSProperties)
              : undefined
          }
        >
          {troca.tipo === "confirmando" ? (
            <div
              className="seletor-empresa__confirmacao"
              role="group"
              aria-labelledby={idConfirmacao}
              ref={confirmacaoRef}
            >
              <p id={idConfirmacao} role="alert">
                Há edição em andamento em: {listaEmTexto(troca.pendentes)}.
                Trocar para {troca.empresa.nome} descarta o que não foi salvo.
              </p>
              <div className="seletor-empresa__acoes">
                <Button
                  type="button"
                  variant="secondary"
                  data-foco-inicial
                  onClick={cancelarConfirmacao}
                >
                  Continuar editando
                </Button>
                <Button
                  type="button"
                  onClick={() => void trocarPara(troca.empresa)}
                >
                  Trocar e descartar
                </Button>
              </div>
            </div>
          ) : null}

          <p className="seletor-empresa__titulo-lista" id={idTituloLista}>
            Empresas da conta
          </p>
          {comBusca ? (
            <div className="seletor-empresa__busca">
              <label
                htmlFor={idBusca}
                className="seletor-empresa__busca-rotulo"
              >
                Buscar empresa por nome ou código
              </label>
              <input
                id={idBusca}
                ref={buscaRef}
                type="search"
                className="seletor-empresa__busca-campo"
                value={busca}
                autoComplete="off"
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={aoTeclarNaBusca}
              />
              <p className="seletor-empresa__nota" role="status">
                {termo === ""
                  ? ""
                  : itens.length === 0
                    ? "Nenhuma empresa encontrada."
                    : itens.length === 1
                      ? "1 empresa encontrada."
                      : `${itens.length} empresas encontradas.`}
              </p>
            </div>
          ) : null}
          {opcoes.tipo === "carregando" ? (
            <p className="seletor-empresa__nota" role="status">
              Carregando empresas…
            </p>
          ) : (
            <ul
              className="seletor-empresa__lista"
              aria-labelledby={idTituloLista}
              ref={listaRef}
              onKeyDown={aoTeclarNaLista}
            >
              {itens.map((empresa) => {
                const atual = ehAtual(empresa);
                return (
                  <li key={empresa.id}>
                    <button
                      type="button"
                      className="seletor-empresa__opcao"
                      aria-current={atual ? "true" : undefined}
                      disabled={!atual && opcoesTravadas}
                      onClick={() => escolher(empresa)}
                    >
                      <span
                        className="seletor-empresa__monograma seletor-empresa__monograma--opcao"
                        aria-hidden="true"
                      >
                        {iniciais(empresa.nome)}
                      </span>
                      <span className="seletor-empresa__opcao-textos">
                        <span className="seletor-empresa__opcao-nome">
                          {empresa.nome}
                        </span>
                        {identificacao(empresa) ? (
                          <span className="seletor-empresa__opcao-codigo">
                            {identificacao(empresa)}
                          </span>
                        ) : null}
                      </span>
                      {atual ? (
                        <span className="seletor-empresa__atual">
                          <svg
                            viewBox="0 0 16 16"
                            width="12"
                            height="12"
                            aria-hidden="true"
                            focusable="false"
                          >
                            <path
                              d="M4 8.5l2.5 2.5 5.5-6"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span className="seletor-empresa__oculto">Atual</span>
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {temAcoes ? (
            <div className="seletor-empresa__acoes-da-conta">
              {onAdicionarEmpresa ? (
                <button
                  type="button"
                  className="seletor-empresa__acao"
                  onClick={() => {
                    fechar(false);
                    onAdicionarEmpresa();
                  }}
                >
                  <IconeMais tamanho={16} />
                  Adicionar empresa
                </button>
              ) : null}
              {onGerenciarEmpresas ? (
                <button
                  type="button"
                  className="seletor-empresa__acao"
                  onClick={() => {
                    fechar(false);
                    onGerenciarEmpresas();
                  }}
                >
                  <IconeConfiguracoes tamanho={16} />
                  Gerenciar empresas
                </button>
              ) : null}
            </div>
          ) : null}

          {papelDoAtor === "master_tecnico" && empresaAtiva !== null ? (
            <p className="seletor-empresa__nota">
              O acesso global a todas as empresas volta com um novo login.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Fora do painel: se a lista relida não tiver mais para onde ir, o
          painel fecha e o aviso continua à vista. */}
      {troca.tipo === "falha" ? (
        <p className="seletor-empresa__erro" role="alert">
          Não foi possível trocar de empresa. Você continua na empresa atual;
          tente de novo.
        </p>
      ) : null}
      {troca.tipo === "indisponivel" ? (
        <p className="seletor-empresa__erro" role="alert">
          A empresa escolhida não está mais disponível para a sua conta. A lista
          foi atualizada.
        </p>
      ) : null}

      {podeTrocarEmpresa && opcoes.tipo === "falha" ? (
        <div className="seletor-empresa__falha">
          <p className="seletor-empresa__erro" role="alert">
            Não foi possível carregar as empresas.
          </p>
          <Button type="button" variant="secondary" onClick={recarregar}>
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <p className="seletor-empresa__status" role="status">
        {textoStatus}
      </p>
    </div>
  );
}
