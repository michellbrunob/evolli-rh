/**
 * T221 — R-05: a tela de redefinição de senha, aberta pelo link do e-mail
 * (`#/redefinir-senha?token=…`). Fora do shell e sem sessão, como a página
 * pública da pesquisa.
 *
 * O token sai do endereço assim que a tela abre (fica só em memória), para
 * não ficar no histórico do navegador. As mensagens não distinguem link
 * vencido, usado ou inexistente — o servidor também não.
 */
import { useId, useState } from "react";
import { Button, FormField } from "../components";
import { ApiError, redefinirSenha } from "../api/authClient";
import { IconeCadeado } from "../ui/icones";
import { MarcaEvolli } from "./marca/MarcaEvolli";
import { ehConviteDeConta, tokenDaRedefinicao } from "./rotaPublica";
import "./LoginScreen.css";

/**
 * Mínimo que a tela confere antes de enviar. A regra de verdade é a da conta,
 * que só o servidor conhece (ADR 0003 §4): no painel, 15 caracteres; no
 * Portal do colaborador (T224), 8, com letra e número.
 */
export const SENHA_MINIMA = 8;
export const SENHA_MINIMA_DO_PAINEL = 15;

function mensagemDoErro(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 422) {
      return `A senha não atende às regras da sua conta: no painel, pelo menos ${SENHA_MINIMA_DO_PAINEL} caracteres; no Portal do colaborador, pelo menos ${SENHA_MINIMA}, com letra e número. Nunca uma senha comum.`;
    }
    if (e.status === 429) {
      return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
    }
    return "O link é inválido, venceu ou já foi usado. Peça um novo na tela de entrada.";
  }
  return "Não foi possível redefinir a senha. Verifique sua conexão e tente novamente.";
}

export function RedefinirSenha({
  hashInicial = window.location.hash,
}: {
  readonly hashInicial?: string;
}) {
  const [token] = useState(() => {
    const t = tokenDaRedefinicao(hashInicial);
    // Tira o token do endereço (e do histórico) sem recarregar.
    if (t !== null && typeof window !== "undefined") {
      window.history.replaceState(null, "", "#/redefinir-senha");
    }
    return t;
  });
  // T226 — D6: o convite de conta nova usa a mesma tela, para a 1ª senha.
  const [convite] = useState(() => ehConviteDeConta(hashInicial));
  const titulo = convite ? "Criar sua senha" : "Criar senha nova";
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState(false);
  const senhaId = useId();
  const confirmacaoId = useId();

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando || token === null) return;
    if (Array.from(senha).length < SENHA_MINIMA) {
      setErro(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`);
      return;
    }
    if (senha !== confirmacao) {
      setErro("As duas senhas não são iguais.");
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      await redefinirSenha(token, senha);
      setPronto(true);
    } catch (x) {
      setErro(mensagemDoErro(x));
    } finally {
      setSenha("");
      setConfirmacao("");
      setEnviando(false);
    }
  }

  return (
    <div className="login-screen">
      <main className="login-screen__area">
        <div className="login-screen__topo">
          <MarcaEvolli altura={32} />
        </div>
        <div className="login-screen__card">
          <h1 className="login-screen__title">{titulo}</h1>
          {pronto ? (
            <>
              <p className="login-screen__subtitle" role="status">
                {convite
                  ? "Senha criada. Entre com o seu e-mail e a senha que você acabou de criar."
                  : "Senha alterada. Por segurança, as sessões abertas foram encerradas."}
              </p>
              <a className="evolli-button evolli-button--primary" href="#/">
                Ir para a entrada
              </a>
            </>
          ) : token === null ? (
            <>
              <p className="login-screen__subtitle" role="alert">
                Este link não está completo. Peça um novo na tela de entrada, em
                “Esqueci minha senha”.
              </p>
              <a className="evolli-button evolli-button--secondary" href="#/">
                Voltar para a entrada
              </a>
            </>
          ) : (
            <>
              <p className="login-screen__subtitle">
                {`Contas do painel: pelo menos ${SENHA_MINIMA_DO_PAINEL} caracteres. Portal do colaborador: pelo menos ${SENHA_MINIMA}, com letra e número. Uma frase fácil de lembrar funciona bem.`}
              </p>
              <form
                className="login-screen__form"
                aria-label={titulo}
                onSubmit={(e) => void enviar(e)}
              >
                <FormField id={senhaId} label="Senha nova" required>
                  {(control) => (
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={senha}
                      onChange={(e) => {
                        setSenha(e.target.value);
                        setErro(null);
                      }}
                      {...control}
                    />
                  )}
                </FormField>
                <FormField
                  id={confirmacaoId}
                  label="Repita a senha nova"
                  required
                >
                  {(control) => (
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={confirmacao}
                      onChange={(e) => {
                        setConfirmacao(e.target.value);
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
                <Button type="submit" variant="primary" disabled={enviando}>
                  {enviando ? "Salvando…" : "Salvar senha nova"}
                </Button>
              </form>
            </>
          )}
        </div>
        <p className="login-screen__rodape">
          <IconeCadeado tamanho={16} />
          Acesso restrito a contas autorizadas.
        </p>
      </main>
    </div>
  );
}
