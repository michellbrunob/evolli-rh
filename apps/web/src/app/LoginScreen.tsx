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
 * layout de terceiro neste arquivo, e nenhum ativo é baixado.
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
import { useId, useState } from "react";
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
  IconeEntrar,
  IconeInformacao,
  IconeMostrarSenha,
  IconeOcultarSenha,
  IconePlanilha,
  IconeRelogio,
} from "../ui/icones";
import { MarcaEvolli } from "./marca/MarcaEvolli";
import { RELEASE_DO_BUNDLE, rotuloDaVersao } from "../versao/release";
import "./LoginScreen.css";

export const LOGIN_TITULO_ID = "login-titulo";

/**
 * Fundo abstrato do painel institucional (T160).
 *
 * Geometria elementar — círculos, um anel, um retângulo arredondado girado e
 * uma onda —, composta aqui. Sem gradiente, porque a fundação visual do
 * produto não os usa, e sem imagem externa: é SVG embutido, então não há
 * requisição, não há ativo de terceiro e o arquivo acompanha o repositório.
 *
 * `aria-hidden` e `focusable="false"`: é decoração. Nada do que esta tela
 * comunica depende dela.
 */
function FundoInstitucional() {
  return (
    <svg
      className="login-screen__fundo"
      viewBox="0 0 600 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* Cada forma vive num `<g>` próprio para que a profundidade de entrada
          (ver `LoginScreen.css`) se aplique ao grupo, sem sobrescrever o
          `transform` de rotação que o retângulo já carrega como atributo. */}
      <g className="login-screen__forma login-screen__forma--1">
        <circle
          cx="505"
          cy="135"
          r="250"
          fill="var(--color-on-action)"
          fillOpacity="0.09"
        />
      </g>
      <g className="login-screen__forma login-screen__forma--2">
        <circle
          cx="120"
          cy="735"
          r="185"
          fill="none"
          stroke="var(--color-on-action)"
          strokeOpacity="0.22"
          strokeWidth="2"
        />
      </g>
      <g className="login-screen__forma login-screen__forma--3">
        <rect
          x="250"
          y="430"
          width="300"
          height="300"
          rx="92"
          fill="var(--color-on-action)"
          fillOpacity="0.07"
          transform="rotate(-18 400 580)"
        />
      </g>
      <g className="login-screen__forma login-screen__forma--4">
        <path
          d="M-40 300 C 140 236, 300 360, 480 292 S 760 200, 900 268"
          fill="none"
          stroke="var(--color-on-action)"
          strokeOpacity="0.2"
          strokeWidth="2"
        />
      </g>
      <g className="login-screen__forma login-screen__forma--5">
        <circle
          cx="96"
          cy="196"
          r="7"
          fill="var(--color-on-action)"
          fillOpacity="0.5"
        />
      </g>
      <g className="login-screen__forma login-screen__forma--6">
        <circle
          cx="430"
          cy="830"
          r="11"
          fill="var(--color-on-action)"
          fillOpacity="0.35"
        />
      </g>
    </svg>
  );
}

/**
 * Painel institucional, à direita no desktop: uma frase e as três frentes
 * que o Evolli já cobre de verdade (admissão, documentos e jornada). Pouco
 * texto de propósito. Sem métrica, sem depoimento, sem link para fora.
 * É apresentação: nenhum título, nada que o leitor de tela precise para
 * entrar — o símbolo é decorativo, porque a marca com nome já abre a área
 * do formulário.
 */
const FRENTES = [
  { texto: "Admissão de quem chega", Icone: IconeAdicionarPessoa },
  { texto: "Documentos de cada pessoa", Icone: IconePlanilha },
  { texto: "Jornada e horários da equipe", Icone: IconeRelogio },
] as const;

function PainelInstitucional() {
  return (
    <div className="login-screen__painel">
      <FundoInstitucional />
      <div className="login-screen__painel-conteudo">
        <span className="login-screen__simbolo">
          <MarcaEvolli variante="simbolo" tom="branco" altura={36} decorativa />
        </span>
        <p className="login-screen__lema">
          Tudo sobre a sua equipe, num lugar só.
        </p>
        <ul className="login-screen__frentes">
          {FRENTES.map(({ texto, Icone }) => (
            <li key={texto} className="login-screen__frente">
              <span className="login-screen__frente-icone">
                <Icone tamanho={20} />
              </span>
              {texto}
            </li>
          ))}
        </ul>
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

      <PainelInstitucional />
    </div>
  );
}
