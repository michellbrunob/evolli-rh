/**
 * Login web (T116) + verificação de 2º fator (T126); composição
 * institucional na T160.
 *
 * ## O que a T160 mudou, e o que ela deliberadamente não mudou
 *
 * Mudou a **composição**: a porta de entrada passou a ter um painel
 * institucional com a marca do Evolli e um fundo abstrato **desenhado aqui**,
 * ao lado do cartão de credenciais. Referência de mercado entrou como
 * princípio de composição — hierarquia, respiro, par painel/cartão —, nunca
 * como material copiado: não há marca, texto, ilustração, ícone, paleta ou
 * layout de terceiro neste arquivo, e nenhum ativo é baixado. Na T248 o
 * fundo abstrato deu lugar à grade de um mês que acende em ondas, com frases
 * em destaque, pontinhos e pausa — também desenhados aqui.
 *
 * **Não mudou nada do contrato.** Mesmos campos, mesmo `autoComplete`, mesmas
 * mensagens genéricas, mesma máquina de duas fases, mesmo `onLoginSuccess`.
 * E continua sem cadastro, "lembrar-me", CAPTCHA, registro de ponto ou SSO:
 * nenhum deles tem contrato de servidor, e um botão que o servidor não honra
 * é promessa vazia — a mesma regra que governou a T159. T221 — "Esqueci
 * minha senha" entrou com o envio de e-mail (R-05): resposta sempre neutra.
 *
 * Máquina de duas fases dentro da própria tela de login, sem renderizar o
 * shell: `credenciais` → (se o backend indicar MFA) → `mfa`. Enquanto o 2º
 * fator não é verificado, NENHUMA sessão plena existe e o shell nunca aparece
 * — só `onLoginSuccess` (chamado após sessão real) libera o `AutenticacaoApp`.
 *
 * Sem cadastro público, gestão de usuários ou SSO nesta tela (a senha nova
 * se cria na tela do link, `RedefinirSenha`). O `challengeToken` opaco vive só em estado de componente (memória),
 * nunca em storage/URL/DOM persistente, e é descartado ao voltar ou ao
 * concluir. Senha e código são limpos do estado assim que deixam de ser
 * necessários.
 *
 * Mensagens de erro SEMPRE genéricas (401 de credencial e 401 de 2º fator não
 * distinguem conta, fator, código usado/expirado ou estado interno — o
 * backend já responde de forma indistinguível; esta tela só preserva isso).
 */
import { useEffect, useId, useState, type CSSProperties } from "react";
import { Button, FormField } from "../components";
import {
  ApiError,
  login,
  solicitarRedefinicaoDeSenha,
  verifyMfa,
} from "../api/authClient";
import {
  IconeAdicionarPessoa,
  IconeCadeado,
  IconeCalendario,
  IconeEntrar,
  IconeInformacao,
  IconeMostrarSenha,
  IconeOcultarSenha,
  IconePausar,
  IconeRelogio,
  IconeRetomar,
} from "../ui/icones";
import { MarcaEvolli } from "./marca/MarcaEvolli";
import {
  useConsultaDeMidia,
  usePrefereMovimentoReduzido,
} from "./useConsultaDeMidia";
import { RELEASE_DO_BUNDLE, rotuloDaVersao } from "../versao/release";
import "./LoginScreen.css";

export const LOGIN_TITULO_ID = "login-titulo";

/** Abaixo disto o painel sai e fica só o formulário (igual ao CSS). */
const CONSULTA_DESKTOP = "(min-width: 900px)";

/**
 * T248 — o painel da entrada ganha vida: a grade de um mês, inclinada, com
 * os dias acendendo em ondas na diagonal, como a escala da equipe ganhando
 * forma. Desenho e movimento próprios do Evolli, só com CSS (`opacity` na
 * luz de cada dia, `transform` na inclinação) — sem imagem, vídeo,
 * biblioteca ou recurso externo. Substitui o fundo abstrato da T160.
 *
 * Um mês que começa numa quarta: duas casas antes do dia 1 e duas depois do
 * 31. O atraso de cada dia cresce com linha + coluna — é isso que faz a
 * onda — e é negativo, para a grade já abrir em movimento, sem espera.
 */
const DIAS_ANTES_DO_PRIMEIRO = 2;
const DIAS_NO_MES = 31;
const SEMANAS = 5;
const PASSO_DA_ONDA_S = 0.4;
const DIAS_FIXOS = new Set([5, 12, 18, 19, 26]);

const CASAS_DO_MES = Array.from({ length: SEMANAS * 7 }, (_, indice) => {
  const linha = Math.floor(indice / 7);
  const coluna = indice % 7;
  const dia = indice - DIAS_ANTES_DO_PRIMEIRO + 1;
  const noMes = dia >= 1 && dia <= DIAS_NO_MES;
  const diagonal = linha + coluna;
  const classes = ["login-screen__dia"];
  if (!noMes) classes.push("login-screen__dia--fora");
  if (coluna >= 5) classes.push("login-screen__dia--fim-de-semana");
  if (noMes && diagonal % 4 === 0) classes.push("login-screen__dia--acao");
  if (DIAS_FIXOS.has(dia)) classes.push("login-screen__dia--fixo");
  return {
    chave: indice,
    dia: noMes ? dia : null,
    classe: classes.join(" "),
    atraso: `${(diagonal * PASSO_DA_ONDA_S - 5).toFixed(2)}s`,
  };
});

function GradeDoMes() {
  return (
    <div className="login-screen__mes" aria-hidden="true">
      {CASAS_DO_MES.map(({ chave, dia, classe, atraso }) => (
        <span
          key={chave}
          className={classe}
          style={{ "--atraso": atraso } as CSSProperties}
        >
          {dia !== null && (
            <span className="login-screen__dia-numero">{dia}</span>
          )}
        </span>
      ))}
    </div>
  );
}

/**
 * Frases em destaque do painel (T248): três, do Evolli, uma por vez. Trocam
 * sozinhas a cada 6 segundos, sem anunciar ao leitor de tela; quando a
 * pessoa escolhe pelos pontinhos, a frase é anunciada (`polite`).
 */
const FRASES = [
  {
    texto: "A escala da equipe, clara de ponta a ponta.",
    Icone: IconeCalendario,
  },
  {
    texto: "Da admissão ao último dia, cada etapa no lugar.",
    Icone: IconeAdicionarPessoa,
  },
  {
    texto: "Férias, ausências e feriados num só calendário.",
    Icone: IconeRelogio,
  },
] as const;

const INTERVALO_DAS_FRASES_MS = 6000;

/**
 * Painel institucional, à direita no desktop. É apresentação: nenhum título,
 * nada que o leitor de tela precise para entrar — o símbolo e a grade são
 * decorativos, porque a marca com nome já abre a área do formulário. O
 * laço da grade tem pausa (WCAG 2.2.2), e com movimento reduzido nada se
 * move nem troca sozinho: alguns dias ficam acesos, parados.
 */
function PainelInstitucional() {
  const reduzirMovimento = usePrefereMovimentoReduzido();
  const [atual, setAtual] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [anunciar, setAnunciar] = useState(false);

  useEffect(() => {
    if (reduzirMovimento || pausado) return;
    const espera = window.setTimeout(() => {
      setAnunciar(false);
      setAtual((indice) => (indice + 1) % FRASES.length);
    }, INTERVALO_DAS_FRASES_MS);
    return () => window.clearTimeout(espera);
  }, [reduzirMovimento, pausado, atual]);

  const { texto, Icone } = FRASES[atual]!;
  const classes = ["login-screen__painel"];
  if (pausado) classes.push("login-screen__painel--pausado");

  return (
    <div className={classes.join(" ")}>
      <GradeDoMes />
      <span className="login-screen__simbolo">
        <MarcaEvolli variante="simbolo" tom="branco" altura={36} decorativa />
      </span>
      <div className="login-screen__destaque">
        <span className="login-screen__destaque-icone">
          <Icone tamanho={22} />
        </span>
        <p
          className="login-screen__frase"
          aria-live={anunciar ? "polite" : "off"}
        >
          <span key={atual} className="login-screen__frase-texto">
            {texto}
          </span>
        </p>
        <div className="login-screen__controles">
          <div
            role="group"
            aria-label="Frases em destaque"
            className="login-screen__pontos"
          >
            {FRASES.map((frase, indice) => (
              <button
                key={frase.texto}
                type="button"
                className="login-screen__ponto"
                aria-label={`Frase ${indice + 1} de ${FRASES.length}`}
                aria-current={indice === atual ? "true" : "false"}
                onClick={() => {
                  setAnunciar(true);
                  setAtual(indice);
                }}
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>
          {!reduzirMovimento && (
            <button
              type="button"
              className="login-screen__pausa"
              aria-label={pausado ? "Retomar animação" : "Pausar animação"}
              onClick={() => setPausado((valor) => !valor)}
            >
              {pausado ? (
                <IconeRetomar tamanho={18} />
              ) : (
                <IconePausar tamanho={18} />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface LoginScreenProps {
  onLoginSuccess: () => void;
}

/** T221 — "esqueci": o pedido do link de redefinição (R-05). */
type Fase = "credenciais" | "mfa" | "esqueci";

function mensagemErroCredenciais(erro: unknown): string {
  if (erro instanceof ApiError) {
    if (erro.status === 401) {
      return "E-mail ou senha inválidos.";
    }
    if (erro.status === 429) {
      return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
    }
    return "Não foi possível entrar. Tente novamente em instantes.";
  }
  return "Não foi possível entrar. Verifique sua conexão e tente novamente.";
}

function mensagemErroMfa(erro: unknown): string {
  if (erro instanceof ApiError) {
    if (erro.status === 401) {
      // Genérico: não revela se o código estava errado, o challenge expirou,
      // já foi usado, ou a conta/fator não existe.
      return "Código inválido ou expirado. Tente novamente.";
    }
    if (erro.status === 429) {
      return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
    }
    return "Não foi possível verificar o código. Tente novamente em instantes.";
  }
  return "Não foi possível verificar o código. Verifique sua conexão e tente novamente.";
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  // T248 — no celular o painel nem existe: nada se move fora da tela.
  const desktop = useConsultaDeMidia(CONSULTA_DESKTOP, true);
  const [fase, setFase] = useState<Fase>("credenciais");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const emailId = useId();
  const senhaId = useId();
  const codigoId = useId();
  const esqueciId = useId();
  const [pedidoFeito, setPedidoFeito] = useState(false);

  async function handleSubmitEsqueci(evento: React.FormEvent) {
    evento.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      await solicitarRedefinicaoDeSenha(email.trim());
      // Mesma mensagem exista ou não a conta (sem enumeração).
      setPedidoFeito(true);
    } catch (err: unknown) {
      setErro(
        err instanceof ApiError && err.status === 429
          ? "Muitas tentativas. Aguarde alguns minutos e tente novamente."
          : err instanceof ApiError && err.status === 400
            ? "Confira o e-mail digitado."
            : "Não foi possível pedir o link. Tente novamente em instantes.",
      );
    } finally {
      setEnviando(false);
    }
  }

  function irParaEsqueci() {
    setSenha("");
    setErro(null);
    setPedidoFeito(false);
    setFase("esqueci");
  }

  async function handleSubmitCredenciais(evento: React.FormEvent) {
    evento.preventDefault();
    if (enviando) return;

    setEnviando(true);
    setErro(null);
    // A senha nunca fica à mostra depois de uma tentativa.
    setMostrarSenha(false);
    try {
      const resultado = await login({ email, password: senha });
      // A senha não é mais necessária após a tentativa — some do estado em
      // qualquer desfecho.
      setSenha("");
      if (resultado.mfaRequerido) {
        setChallengeToken(resultado.challengeToken);
        setFase("mfa");
        setEnviando(false);
        return;
      }
      onLoginSuccess();
    } catch (err: unknown) {
      setSenha("");
      setEnviando(false);
      setErro(mensagemErroCredenciais(err));
    }
  }

  async function handleSubmitMfa(evento: React.FormEvent) {
    evento.preventDefault();
    if (enviando || !challengeToken) return;

    setEnviando(true);
    setErro(null);
    try {
      await verifyMfa({ challengeToken, code: codigo.trim() });
      // Sucesso: descarta challenge e código da memória antes de liberar.
      setChallengeToken(null);
      setCodigo("");
      onLoginSuccess();
    } catch (err: unknown) {
      setCodigo("");
      setEnviando(false);
      setErro(mensagemErroMfa(err));
    }
  }

  function voltarParaCredenciais() {
    // Limpa senha, código e challenge da memória ao voltar.
    setSenha("");
    setCodigo("");
    setChallengeToken(null);
    setErro(null);
    setEnviando(false);
    setFase("credenciais");
  }

  return (
    <div className="login-screen">
      <main className="login-screen__area">
        <div className="login-screen__topo">
          <MarcaEvolli altura={32} />
        </div>

        <div className="login-screen__card">
          <h1 id={LOGIN_TITULO_ID} className="login-screen__title">
            {fase === "credenciais"
              ? "Entrar"
              : fase === "esqueci"
                ? "Esqueci minha senha"
                : "Verificação em duas etapas"}
          </h1>

          {fase === "credenciais" ? (
            <>
              <p className="login-screen__subtitle">
                Use o e-mail e a senha da sua conta. Serve para o painel do RH e
                para o Portal do colaborador.
              </p>

              <form
                className="login-screen__form"
                aria-label="Formulário de login"
                onSubmit={(e) => void handleSubmitCredenciais(e)}
              >
                <FormField id={emailId} label="E-mail" required>
                  {(control) => (
                    <input
                      type="email"
                      autoComplete="username"
                      placeholder="nome@empresa.com.br"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setErro(null);
                      }}
                      {...control}
                    />
                  )}
                </FormField>

                <FormField id={senhaId} label="Senha" required>
                  {(control) => (
                    <div className="login-screen__senha">
                      <input
                        type={mostrarSenha ? "text" : "password"}
                        autoComplete="current-password"
                        value={senha}
                        onChange={(e) => {
                          setSenha(e.target.value);
                          setErro(null);
                        }}
                        {...control}
                      />
                      {/* Alternância: o nome fica, o estado é aria-pressed. */}
                      <button
                        type="button"
                        className="login-screen__olho"
                        aria-label="Mostrar senha"
                        aria-pressed={mostrarSenha}
                        aria-controls={senhaId}
                        onClick={() => setMostrarSenha((m) => !m)}
                      >
                        {mostrarSenha ? (
                          <IconeOcultarSenha tamanho={20} />
                        ) : (
                          <IconeMostrarSenha tamanho={20} />
                        )}
                      </button>
                    </div>
                  )}
                </FormField>

                {erro ? (
                  <p className="login-screen__erro" role="alert">
                    {erro}
                  </p>
                ) : null}

                <Button type="submit" variant="primary" disabled={enviando}>
                  {enviando ? "Entrando…" : "Entrar"}
                  {enviando ? null : <IconeEntrar tamanho={18} />}
                </Button>
                <Button type="button" variant="subtle" onClick={irParaEsqueci}>
                  Esqueci minha senha
                </Button>
              </form>

              <p className="login-screen__acesso">
                <IconeInformacao tamanho={20} />
                <span>
                  <strong>Ainda não tem acesso?</strong> Peça a quem administra
                  o Evolli na sua empresa. Recebeu o convite do Portal e ainda
                  não criou a senha?{" "}
                  <a href="#/portal/primeiro-acesso">Primeiro acesso</a>
                </span>
              </p>
            </>
          ) : fase === "esqueci" ? (
            pedidoFeito ? (
              <>
                <p className="login-screen__subtitle" role="status">
                  Se houver uma conta com este e-mail, você vai receber um link
                  para criar uma senha nova. O link vale por 30 minutos.
                </p>
                <div className="login-screen__mfa-acoes">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={voltarParaCredenciais}
                  >
                    Voltar para a entrada
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="login-screen__subtitle">
                  Digite o e-mail da sua conta. Enviaremos um link para criar
                  uma senha nova.
                </p>
                <form
                  className="login-screen__form"
                  aria-label="Pedir link de nova senha"
                  onSubmit={(e) => void handleSubmitEsqueci(e)}
                >
                  <FormField id={esqueciId} label="E-mail" required>
                    {(control) => (
                      <input
                        type="email"
                        autoComplete="username"
                        placeholder="nome@empresa.com.br"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setErro(null);
                        }}
                        {...control}
                      />
                    )}
                  </FormField>
                  {erro ? (
                    <p className="login-screen__erro" role="alert">
                      {erro}
                    </p>
                  ) : null}
                  <div className="login-screen__mfa-acoes">
                    <Button
                      type="button"
                      variant="subtle"
                      onClick={voltarParaCredenciais}
                    >
                      Voltar
                    </Button>
                    <Button type="submit" variant="primary" disabled={enviando}>
                      {enviando ? "Enviando…" : "Enviar link"}
                    </Button>
                  </div>
                </form>
              </>
            )
          ) : (
            <>
              <p className="login-screen__subtitle">
                Digite o código de 6 dígitos do seu aplicativo autenticador. Se
                não tiver o dispositivo, use um dos seus códigos de recuperação.
              </p>

              <form
                className="login-screen__form"
                aria-label="Verificação em duas etapas"
                onSubmit={(e) => void handleSubmitMfa(e)}
              >
                <FormField
                  id={codigoId}
                  label="Código de verificação"
                  required
                  help="Código do app autenticador ou um código de recuperação."
                >
                  {(control) => (
                    <input
                      type="text"
                      inputMode="text"
                      autoComplete="one-time-code"
                      value={codigo}
                      onChange={(e) => {
                        setCodigo(e.target.value);
                        setErro(null);
                      }}
                      {...control}
                    />
                  )}
                </FormField>

                {erro ? (
                  <p className="login-screen__erro" role="alert">
                    {erro}
                  </p>
                ) : null}

                <div className="login-screen__mfa-acoes">
                  <Button
                    type="button"
                    variant="subtle"
                    onClick={voltarParaCredenciais}
                  >
                    Voltar
                  </Button>
                  <Button type="submit" variant="primary" disabled={enviando}>
                    {enviando ? "Verificando…" : "Verificar"}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>

        <p className="login-screen__rodape">
          <IconeCadeado tamanho={16} />
          Acesso restrito a contas autorizadas.
        </p>
        {/* T227 — a versão em uso, discreta. */}
        <p className="login-screen__versao">
          Evolli {rotuloDaVersao(RELEASE_DO_BUNDLE.versao)}
        </p>
      </main>

      {desktop && <PainelInstitucional />}
    </div>
  );
}
