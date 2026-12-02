/**
 * T224 — o shell do Portal do colaborador (D4, D8, D9).
 *
 * Montado pelo `AutenticacaoApp` quando o ator é `colaborador` (login único,
 * D1). Computador: menu lateral fixo e cabeçalho fino com a trilha e o menu
 * da conta (e-mail, Meus dados, Alterar senha, Sair). Celular (até 767 px):
 * topo simples, barra inferior com 4 atalhos e "Mais", que abre a folha com
 * as demais telas.
 *
 * Toda troca de tela passa pela guarda de saída (T200): com "Editar meus
 * dados" pendente, nada é descartado sem confirmação. A rota é
 * `#/portal/<tela>`; o perfil (nome, empresa, pendências) vem de
 * `GET /v1/portal/eu`.
 */
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import {
  ErroDoPortal,
  obterPerfil,
  type PerfilDoPortal,
} from "../../api/portalClient";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import { MarcaEvolli } from "../../app/marca/MarcaEvolli";
import { Button } from "../../components";
import {
  IconeAbrir,
  IconeCadeado,
  IconeFechar,
  IconeMaisAcoes,
  IconeNovaAba,
  IconePerfil,
  IconeSair,
  IconeSuporte,
} from "../../ui/icones";
import { formatarCnpj } from "../../format/cnpj";
import { DicaDoTrilho } from "../../app/DicaDoTrilho";
import { plural } from "../../format/plural";
import {
  ProvedorDoPortal,
  iniciais,
  usePortal,
  type ContextoDoPortal,
} from "./contextoDoPortal";
import {
  BARRA_INFERIOR,
  MENU_DO_PORTAL,
  itensDoMenu,
  rotaDaTela,
  rotuloDaTela,
  telaDaRota,
  tituloDaTela,
  type TelaDoPortal,
} from "./telasDoPortal";
import { AlterarSenhaJanela } from "./AlterarSenhaJanela";
import { InicioPortal } from "./InicioPortal";
import { CalendarioPortal } from "./CalendarioPortal";
import { MinhaEscalaPortal } from "./MinhaEscalaPortal";
import { MeusDadosPortal } from "./MeusDadosPortal";
import { EditarMeusDadosPortal } from "./EditarMeusDadosPortal";
import { HoleritePortal } from "./HoleritePortal";
import { BeneficiosPortal } from "./BeneficiosPortal";
import { FeriasPortal } from "./FeriasPortal";
import { PesquisasPortal } from "./PesquisasPortal";
import { DesenvolvimentoPortal } from "./DesenvolvimentoPortal";
import { SolicitacoesPortal } from "./SolicitacoesPortal";
import "./portal.css";
import "./PortalApp.css";

const TELAS: Record<TelaDoPortal, () => ReactNode> = {
  inicio: () => <InicioPortal />,
  calendario: () => <CalendarioPortal />,
  escala: () => <MinhaEscalaPortal />,
  dados: () => <MeusDadosPortal />,
  "editar-dados": () => <EditarMeusDadosPortal />,
  holerite: () => <HoleritePortal />,
  beneficios: () => <BeneficiosPortal />,
  ferias: () => <FeriasPortal />,
  pesquisas: () => <PesquisasPortal />,
  desenvolvimento: () => <DesenvolvimentoPortal />,
  solicitacoes: () => <SolicitacoesPortal />,
};

const CONSULTA_CELULAR = "(max-width: 767px)";

function useCelular(): boolean {
  const [celular, setCelular] = useState(
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia(CONSULTA_CELULAR).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(CONSULTA_CELULAR);
    const mudou = () => setCelular(mq.matches);
    mq.addEventListener?.("change", mudou);
    return () => mq.removeEventListener?.("change", mudou);
  }, []);
  return celular;
}

export interface PortalAppProps {
  readonly onSair: () => void;
  /** Sessão encerrada por fora (401): sai como no logout. */
  readonly onSessaoEncerrada?: () => void;
}

/**
 * Por que o Portal não abriu: rede ou servidor (dá para tentar de novo), ou a
 * conta sem cadastro ligado / sem vínculo ativo (403: só o RH resolve).
 */
export type FalhaDoPortal = "rede" | "sem_cadastro" | "sem_vinculo_ativo";

export function falhaDoPerfil(erro: unknown): FalhaDoPortal | "sessao" {
  if (erro instanceof ErroDoPortal) {
    if (erro.status === 401) return "sessao";
    if (erro.status === 403) {
      return erro.codigo === "sem_vinculo_ativo"
        ? "sem_vinculo_ativo"
        : "sem_cadastro";
    }
  }
  return "rede";
}

const TEXTO_DA_FALHA: Record<Exclude<FalhaDoPortal, "rede">, string> = {
  sem_cadastro:
    "Sua conta ainda não está ligada a um cadastro de colaborador. Fale com o RH da sua empresa.",
  sem_vinculo_ativo:
    "Seu cadastro não está ativo nesta empresa, então o Portal não está disponível. Fale com o RH da sua empresa.",
};

export function PortalApp({ onSair, onSessaoEncerrada }: PortalAppProps) {
  const [perfil, setPerfil] = useState<PerfilDoPortal | null>(null);
  const [falhou, setFalhou] = useState<FalhaDoPortal | null>(null);
  // 401 ao abrir: a sessão acabou (a última versão das props).
  const aoEncerrar = useRef(onSessaoEncerrada ?? onSair);
  aoEncerrar.current = onSessaoEncerrada ?? onSair;
  const [vez, setVez] = useState(0);
  const [tela, setTela] = useState<TelaDoPortal>(
    () => telaDaRota(window.location.hash) ?? "inicio",
  );
  // Endereço do Portal que não existe: tela 404 dentro do Portal.
  const [naoEncontrada, setNaoEncontrada] = useState(() =>
    rotaInexistente(window.location.hash),
  );
  const [senhaAberta, setSenhaAberta] = useState(false);
  /** Cada navegação pelo menu remonta a tela (volta ao começo dela). */
  const [visita, setVisita] = useState(0);
  // T224 — menu recolhido: como o do painel (T206), só em memória.
  const [recolhido, setRecolhido] = useState(false);
  const celular = useCelular();
  const guarda = useGuardaDeSaida();

  useEffect(() => {
    let vivo = true;
    obterPerfil().then(
      (p) => {
        if (vivo) {
          setPerfil(p);
          setFalhou(null);
        }
      },
      (erro: unknown) => {
        if (!vivo) return;
        const falha = falhaDoPerfil(erro);
        // 401: a sessão acabou — volta ao login.
        if (falha === "sessao") aoEncerrar.current();
        else setFalhou(falha);
      },
    );
    return () => {
      vivo = false;
    };
  }, [vez]);

  useEffect(() => {
    document.title = naoEncontrada
      ? "Página não encontrada · Portal do colaborador · Evolli"
      : `${tituloDaAba(tela)} · Portal do colaborador · Evolli`;
  }, [tela, naoEncontrada]);

  // A URL acompanha a tela; voltar/avançar do navegador troca de tela.
  useEffect(() => {
    if (naoEncontrada) return;
    if (telaDaRota(window.location.hash) !== tela) {
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${window.location.search}${rotaDaTela(tela)}`,
      );
    }
  }, [tela, naoEncontrada]);
  useEffect(() => {
    const aoMudar = () => {
      const pedida = telaDaRota(window.location.hash);
      setNaoEncontrada(rotaInexistente(window.location.hash));
      if (pedida) setTela(pedida);
    };
    window.addEventListener("popstate", aoMudar);
    window.addEventListener("hashchange", aoMudar);
    return () => {
      window.removeEventListener("popstate", aoMudar);
      window.removeEventListener("hashchange", aoMudar);
    };
  }, []);

  const navegar = useCallback(
    (destino: TelaDoPortal) => {
      guarda.solicitarSaida({
        executar: () => {
          window.history.pushState(
            window.history.state,
            "",
            `${window.location.pathname}${window.location.search}${rotaDaTela(destino)}`,
          );
          setNaoEncontrada(false);
          setTela(destino);
          // Clicar no menu sempre abre a tela do começo (ex.: do detalhe de
          // um benefício, "Benefícios" volta à lista).
          setVisita((v) => v + 1);
        },
      });
    },
    [guarda],
  );

  const sair = useCallback(() => {
    guarda.solicitarSaida({ executar: onSair });
  }, [guarda, onSair]);

  if (falhou && falhou !== "rede" && !perfil) {
    return (
      <main className="portal-falha" role="alert">
        <MarcaEvolli altura={28} />
        <p>{TEXTO_DA_FALHA[falhou]}</p>
        <div className="portal-falha__acoes">
          <Button type="button" onClick={onSair}>
            Sair
          </Button>
        </div>
      </main>
    );
  }
  if (falhou && !perfil) {
    return (
      <main className="portal-falha" role="alert">
        <MarcaEvolli altura={28} />
        <p>Não foi possível abrir o Portal agora.</p>
        <div className="portal-falha__acoes">
          <Button type="button" onClick={() => setVez((v) => v + 1)}>
            Tentar de novo
          </Button>
          <Button type="button" variant="secondary" onClick={onSair}>
            Sair
          </Button>
        </div>
      </main>
    );
  }
  if (!perfil) {
    return (
      <p className="portal-estado portal-estado--tela" role="status">
        Abrindo o Portal…
      </p>
    );
  }

  // Na 404, nenhum item do menu fica marcado.
  const atual = naoEncontrada ? null : tela;
  const contexto: ContextoDoPortal = {
    perfil,
    recarregarPerfil: () => setVez((v) => v + 1),
    navegar,
    abrirAlterarSenha: () => setSenhaAberta(true),
    sair,
    celular,
  };

  return (
    <ProvedorDoPortal value={contexto}>
      <div
        className={
          celular
            ? "portal portal--celular"
            : recolhido
              ? "portal portal--recolhido"
              : "portal"
        }
      >
        {celular ? (
          <TopoDoCelular />
        ) : (
          <MenuLateral
            telaAtual={atual}
            recolhido={recolhido}
            onRecolher={() => setRecolhido((r) => !r)}
          />
        )}
        <div className="portal__coluna">
          {celular ? null : <Cabecalho telaAtual={atual} />}
          <main
            id="conteudo-principal"
            className={
              !naoEncontrada && telaLarga(tela)
                ? "portal__conteudo portal__conteudo--largo"
                : "portal__conteudo"
            }
            aria-labelledby={
              naoEncontrada ? ID_DO_TITULO_404 : tituloDaTela(tela)
            }
            tabIndex={-1}
          >
            {naoEncontrada ? (
              <TelaNaoEncontrada />
            ) : (
              <Fragment key={visita}>{TELAS[tela]()}</Fragment>
            )}
          </main>
        </div>
        {celular ? <BarraInferior telaAtual={atual} /> : null}
      </div>
      <AlterarSenhaJanela
        aberto={senhaAberta}
        onFechar={() => setSenhaAberta(false)}
      />
    </ProvedorDoPortal>
  );
}

// ---------------------------------------------------------------- partes

/**
 * P-34 — a sigla da empresa: iniciais das duas primeiras palavras com letra
 * ("Empresa Demo Alfa" → "ED"), como no painel do RH.
 */
export function siglaDaEmpresa(nome: string): string {
  const palavras = nome
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}]/gu, ""))
    .filter(Boolean);
  return palavras
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR");
}

/** Título da aba do navegador (tabela L.2): "Meus holerites", etc. */
const TITULO_DA_ABA: Partial<Record<TelaDoPortal, string>> = {
  holerite: "Meus holerites",
  ferias: "Minhas férias e ausências",
  beneficios: "Meus benefícios",
  pesquisas: "Minhas pesquisas",
  dados: "Meus dados",
  escala: "Minha escala",
  solicitacoes: "Minhas solicitações",
};

export function tituloDaAba(tela: TelaDoPortal): string {
  return TITULO_DA_ABA[tela] ?? rotuloDaTela(tela);
}

/** P-36 — telas com coluna mais larga (grade do mês, PDI). */
export function telaLarga(tela: TelaDoPortal): boolean {
  return tela === "calendario" || tela === "desenvolvimento";
}

/** `#/portal/<algo>` que não é tela do Portal. */
export function rotaInexistente(hash: string): boolean {
  return /^#\/portal\/[^?#]+/.test(hash) && telaDaRota(hash) === null;
}

const ID_DO_TITULO_404 = "portal-titulo-nao-encontrada";

function TelaNaoEncontrada() {
  const { navegar } = usePortal();
  return (
    <div className="portal-vazio portal-404">
      <p className="portal-404__codigo" aria-hidden="true">
        404
      </p>
      <h1 id={ID_DO_TITULO_404} className="portal-cabecalho__titulo">
        Página não encontrada
      </h1>
      <p>
        Este endereço não existe no Portal. Confira o link ou volte ao início.
      </p>
      <a
        className="evolli-button evolli-button--primary"
        href={rotaDaTela("inicio")}
        onClick={(e) => {
          e.preventDefault();
          navegar("inicio");
        }}
      >
        Ir para o Início
      </a>
    </div>
  );
}

function Contador({
  n,
  rotulo,
}: {
  readonly n: number;
  readonly rotulo: string;
}) {
  if (n <= 0) return null;
  return (
    <span className="portal-menu__contador" aria-label={rotulo}>
      {n}
    </span>
  );
}

/** O ícone do recolher (o mesmo desenho do painel, T206). */
function IconeRecolher() {
  return (
    <svg
      className="portal-menu__recolher-icone"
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
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2" />
      <path d="M7.25 3.75v12.5M13.25 7.75 11 10l2.25 2.25" />
    </svg>
  );
}

function MenuLateral({
  telaAtual,
  recolhido,
  onRecolher,
}: {
  readonly telaAtual: TelaDoPortal | null;
  readonly recolhido: boolean;
  readonly onRecolher: () => void;
}) {
  const { perfil, navegar } = usePortal();
  const pesquisas = perfil.pendencias.pesquisas;
  const novasNoMural = perfil.pendencias.muralNovas ?? 0;
  const rotuloDoMural = plural(
    novasNoMural,
    "novidade no mural",
    "novidades no mural",
  );
  const raizRef = useRef<HTMLElement | null>(null);
  const rotuloPesquisas = plural(
    pesquisas,
    "pesquisa para responder",
    "pesquisas para responder",
  );
  const cnpj = perfil.empresa.cnpj ? formatarCnpj(perfil.empresa.cnpj) : null;
  return (
    <nav
      ref={raizRef}
      className={
        recolhido ? "portal-menu portal-menu--recolhido" : "portal-menu"
      }
      aria-label="Portal do colaborador"
    >
      <div className="portal-menu__marca">
        <MarcaEvolli
          variante={recolhido ? "simbolo" : "horizontal"}
          altura={28}
        />
        <button
          type="button"
          className="portal-menu__recolher"
          aria-expanded={!recolhido}
          data-dica={recolhido ? "Expandir menu" : "Recolher menu"}
          onClick={onRecolher}
        >
          <IconeRecolher />
          <span className="portal-so-leitor">
            {recolhido ? "Expandir menu" : "Recolher menu"}
          </span>
        </button>
      </div>
      {/* Uma conta por empresa: o cartão mostra a empresa da conta e o CNPJ
          (não há outra empresa para trocar). */}
      <div
        className="portal-menu__empresa"
        data-dica={recolhido ? perfil.empresa.nome : undefined}
        tabIndex={recolhido ? 0 : undefined}
      >
        <span className="portal-menu__sigla" aria-hidden="true">
          {siglaDaEmpresa(perfil.empresa.nome)}
        </span>
        <span className="portal-menu__empresa-texto">
          <span className="portal-menu__empresa-nome">
            {perfil.empresa.nome}
          </span>
          <span className="portal-menu__empresa-sub">
            {cnpj ? `CNPJ ${cnpj}` : "Portal do colaborador"}
          </span>
        </span>
      </div>
      <ul className="portal-menu__lista">
        {itensDoMenu(perfil.temEscala).map((item) => {
          const ativo =
            item.id === telaAtual ||
            (item.id === "dados" && telaAtual === "editar-dados");
          const Icone = item.icone;
          return (
            <li key={item.id}>
              <a
                href={rotaDaTela(item.id)}
                className={
                  ativo
                    ? "portal-menu__item portal-menu__item--ativo"
                    : "portal-menu__item"
                }
                aria-current={ativo ? "page" : undefined}
                data-dica={recolhido ? item.rotulo : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navegar(item.id);
                }}
              >
                <Icone tamanho={20} />
                <span className="portal-menu__rotulo">{item.rotulo}</span>
                {item.id === "pesquisas" && recolhido && pesquisas > 0 ? (
                  <span className="portal-menu__ponto">
                    <span className="portal-so-leitor">{rotuloPesquisas}</span>
                  </span>
                ) : item.id === "pesquisas" ? (
                  <Contador n={pesquisas} rotulo={rotuloPesquisas} />
                ) : item.id === "inicio" && recolhido && novasNoMural > 0 ? (
                  <span className="portal-menu__ponto">
                    <span className="portal-so-leitor">{rotuloDoMural}</span>
                  </span>
                ) : item.id === "inicio" ? (
                  // T225 — R-19: novidades do mural desde a última visita.
                  <Contador n={novasNoMural} rotulo={rotuloDoMural} />
                ) : null}
              </a>
            </li>
          );
        })}
      </ul>
      <DicaDoTrilho raizRef={raizRef} ativa={recolhido} />
    </nav>
  );
}

function MenuDaConta({ compacto = false }: { readonly compacto?: boolean }) {
  const { perfil, navegar, abrirAlterarSenha, sair } = usePortal();
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const botaoRef = useRef<HTMLButtonElement | null>(null);
  const caixaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!caixaRef.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAberto(false);
        botaoRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    caixaRef.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus();
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  const escolher = (acao: () => void) => {
    setAberto(false);
    acao();
  };

  return (
    <div className="portal-conta" ref={caixaRef}>
      <button
        type="button"
        ref={botaoRef}
        className="portal-conta__botao"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        aria-label={compacto ? `Conta de ${perfil.nome}` : undefined}
        onClick={() => setAberto((a) => !a)}
      >
        <span className="portal-avatar" aria-hidden="true">
          {iniciais(perfil.nome)}
        </span>
        {compacto ? null : (
          <>
            <span className="portal-conta__texto">
              <span className="portal-conta__nome">{perfil.nome}</span>
              <span className="portal-conta__empresa">
                {perfil.empresa.nome}
              </span>
            </span>
            <IconeAbrir tamanho={16} />
          </>
        )}
      </button>
      {aberto ? (
        <div className="portal-conta__menu" role="menu" id={id}>
          <p className="portal-conta__email">{perfil.emailLogin}</p>
          <button
            type="button"
            role="menuitem"
            className="portal-conta__opcao"
            onClick={() => escolher(() => navegar("dados"))}
          >
            <IconePerfil tamanho={18} />
            Meus dados
          </button>
          <button
            type="button"
            role="menuitem"
            className="portal-conta__opcao"
            onClick={() => escolher(abrirAlterarSenha)}
          >
            <IconeCadeado tamanho={18} />
            Alterar senha
          </button>
          <button
            type="button"
            role="menuitem"
            className="portal-conta__opcao portal-conta__opcao--sair"
            onClick={() => escolher(sair)}
          >
            <IconeSair tamanho={18} />
            Sair
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** O ícone da tela (Editar meus dados usa o de Meus dados). */
function iconeDaTela(tela: TelaDoPortal) {
  const id = tela === "editar-dados" ? "dados" : tela;
  return MENU_DO_PORTAL.find((i) => i.id === id)?.icone ?? IconePerfil;
}

/**
 * A Central de ajuda numa aba nova, na versão de quem já está no Portal (uso
 * do dia a dia e "Voltar ao Portal", sem primeiro acesso nem senha esquecida).
 */
export const ROTA_DA_AJUDA = "#/ajuda/portal";

function abrirAjuda() {
  window.open(
    `${window.location.pathname}${ROTA_DA_AJUDA}`,
    "_blank",
    "noopener",
  );
}

function Cabecalho({ telaAtual }: { readonly telaAtual: TelaDoPortal | null }) {
  const { navegar } = usePortal();
  const Icone = telaAtual ? iconeDaTela(telaAtual) : IconePerfil;
  return (
    <header className="portal-topo">
      <nav aria-label="Trilha" className="portal-topo__trilha">
        <Icone tamanho={18} />
        {/* P-35 — "Portal" leva ao Início. */}
        <a
          className="portal-topo__inicio"
          href={rotaDaTela("inicio")}
          onClick={(e) => {
            e.preventDefault();
            navegar("inicio");
          }}
        >
          Portal
        </a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">
          {telaAtual ? rotuloDaTela(telaAtual) : "Página não encontrada"}
        </span>
      </nav>
      <div className="portal-topo__acoes">
        {/* P-35 — Ajuda só com o ícone, com dica. */}
        <a
          className="portal-topo__ajuda"
          href={ROTA_DA_AJUDA}
          target="_blank"
          rel="noopener"
          data-dica="Ajuda"
        >
          <IconeSuporte tamanho={18} />
          <span className="portal-so-leitor">Ajuda (abre em outra aba)</span>
        </a>
        <MenuDaConta />
      </div>
    </header>
  );
}

function TopoDoCelular() {
  const { perfil } = usePortal();
  return (
    <header className="portal-topo portal-topo--celular">
      <span className="portal-topo__empresa">
        <span className="portal-menu__sigla" aria-hidden="true">
          {siglaDaEmpresa(perfil.empresa.nome)}
        </span>
        <span className="portal-topo__empresa-nome">{perfil.empresa.nome}</span>
      </span>
      <MenuDaConta compacto />
    </header>
  );
}

function BarraInferior({
  telaAtual,
}: {
  readonly telaAtual: TelaDoPortal | null;
}) {
  const { perfil, navegar } = usePortal();
  const [maisAberto, setMaisAberto] = useState(false);
  const naBarra = BARRA_INFERIOR as readonly string[];
  const ativoEmMais = telaAtual !== null && !naBarra.includes(telaAtual);
  return (
    <>
      <nav className="portal-barra" aria-label="Atalhos do Portal">
        {BARRA_INFERIOR.map((id) => {
          const item = MENU_DO_PORTAL.find((i) => i.id === id)!;
          const Icone = item.icone;
          const ativo = telaAtual === id;
          return (
            <a
              key={id}
              href={rotaDaTela(id)}
              className={
                ativo
                  ? "portal-barra__item portal-barra__item--ativo"
                  : "portal-barra__item"
              }
              aria-current={ativo ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                navegar(id);
              }}
            >
              <span className="portal-barra__icone">
                <Icone tamanho={22} />
                {id === "inicio" && (perfil.pendencias.muralNovas ?? 0) > 0 ? (
                  <span className="portal-barra__ponto">
                    <span className="portal-so-leitor">
                      {plural(
                        perfil.pendencias.muralNovas ?? 0,
                        "novidade no mural",
                        "novidades no mural",
                      )}
                    </span>
                  </span>
                ) : null}
                {id === "pesquisas" && perfil.pendencias.pesquisas > 0 ? (
                  <span className="portal-barra__ponto">
                    <span className="portal-so-leitor">
                      {plural(
                        perfil.pendencias.pesquisas,
                        "pesquisa para responder",
                        "pesquisas para responder",
                      )}
                    </span>
                  </span>
                ) : null}
              </span>
              {item.rotulo}
            </a>
          );
        })}
        <button
          type="button"
          className={
            ativoEmMais || maisAberto
              ? "portal-barra__item portal-barra__item--ativo"
              : "portal-barra__item"
          }
          aria-haspopup="dialog"
          aria-expanded={maisAberto}
          onClick={() => setMaisAberto(true)}
        >
          <span className="portal-barra__icone">
            <IconeMaisAcoes tamanho={22} />
          </span>
          Mais
        </button>
      </nav>
      {maisAberto ? (
        <FolhaMais
          telaAtual={telaAtual}
          onFechar={() => setMaisAberto(false)}
        />
      ) : null}
    </>
  );
}

function FolhaMais({
  telaAtual,
  onFechar,
}: {
  readonly telaAtual: TelaDoPortal | null;
  readonly onFechar: () => void;
}) {
  const { navegar, abrirAlterarSenha, sair } = usePortal();
  const tituloId = useId();
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFechar();
      if (e.key === "Tab" && ref.current) {
        // O foco fica dentro da folha enquanto ela está aberta.
        const focaveis = [
          ...ref.current.querySelectorAll<HTMLElement>("button, a[href]"),
        ];
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        if (e.shiftKey && document.activeElement === primeiro) {
          e.preventDefault();
          ultimo?.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primeiro?.focus();
        }
      }
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("keydown", tecla);
      anterior?.focus?.();
    };
  }, [onFechar]);
  const { perfil } = usePortal();
  const naBarra = BARRA_INFERIOR as readonly string[];
  const itens = itensDoMenu(perfil.temEscala).filter(
    (i) => !naBarra.includes(i.id),
  );
  const ir = (acao: () => void) => {
    onFechar();
    acao();
  };
  return (
    <div className="portal-folha__veu" onMouseDown={onFechar}>
      <div
        ref={ref}
        className="portal-folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="portal-folha__alca" aria-hidden="true" />
        <div className="portal-folha__topo">
          <h2 id={tituloId} className="portal-folha__titulo">
            Mais
          </h2>
          <button
            type="button"
            className="portal-folha__fechar"
            aria-label="Fechar"
            onClick={onFechar}
          >
            <IconeFechar tamanho={20} />
          </button>
        </div>
        <ul className="portal-folha__lista">
          {itens.map((item) => {
            const Icone = item.icone;
            const ativo =
              item.id === telaAtual ||
              (item.id === "dados" && telaAtual === "editar-dados");
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={
                    ativo
                      ? "portal-folha__item portal-folha__item--ativo"
                      : "portal-folha__item"
                  }
                  aria-current={ativo ? "page" : undefined}
                  onClick={() => ir(() => navegar(item.id))}
                >
                  <span className="portal-folha__icone">
                    <Icone tamanho={22} />
                  </span>
                  <span className="portal-folha__texto">
                    <span className="portal-folha__rotulo">{item.rotulo}</span>
                    <span className="portal-folha__descricao">
                      {item.descricao}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <ul className="portal-folha__lista portal-folha__lista--conta">
          <li>
            <button
              type="button"
              className="portal-folha__item"
              onClick={() => ir(abrirAlterarSenha)}
            >
              <span className="portal-folha__icone">
                <IconeCadeado tamanho={22} />
              </span>
              <span className="portal-folha__rotulo">Alterar senha</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="portal-folha__item"
              onClick={() => ir(abrirAjuda)}
            >
              <span className="portal-folha__icone">
                <IconeSuporte tamanho={22} />
              </span>
              <span className="portal-folha__texto">
                <span className="portal-folha__rotulo">Precisa de ajuda?</span>
                <span className="portal-folha__descricao">
                  Central de ajuda, em outra aba
                </span>
              </span>
              <IconeNovaAba tamanho={16} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className="portal-folha__item portal-folha__item--sair"
              onClick={() => ir(sair)}
            >
              <span className="portal-folha__icone">
                <IconeSair tamanho={22} />
              </span>
              <span className="portal-folha__rotulo">Sair</span>
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}
