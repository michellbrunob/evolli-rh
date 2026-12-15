/**
 * T224 — D3: "Primeiro acesso" ao Portal (`#/portal/primeiro-acesso`).
 *
 * A pessoa informa o e-mail que a empresa cadastrou; se o RH já liberou o
 * acesso dela e ela ainda não ativou, um link novo chega nesse e-mail. A
 * resposta é SEMPRE a mesma, exista o e-mail ou não — nada revela quem está
 * cadastrado.
 */
import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";
import { ErroDoPortal, pedirPrimeiroAcesso } from "../../api/portalClient";
import { MarcaEvolli } from "../../app/marca/MarcaEvolli";
import { EntradaComPainel } from "../../app/painelEntrada/PainelDaEntrada";
import { Button } from "../../components";
import { IconeEmail, IconeInformacao, IconeVisto } from "../../ui/icones";
import { RodapePublico } from "./RodapePublico";
import "./AcessoDoPortal.css";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function PrimeiroAcessoDoPortal() {
  const id = useId();
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Primeiro acesso ao Portal · Evolli";
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (!EMAIL.test(email.trim())) {
      setErro("Informe um e-mail válido.");
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      await pedirPrimeiroAcesso(email.trim());
      setFeito(true);
    } catch (x) {
      setErro(
        x instanceof ErroDoPortal && x.status === 429
          ? "Muitos pedidos seguidos. Aguarde alguns minutos e tente de novo."
          : "Não foi possível enviar agora. Tente de novo.",
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    // T248 — o mesmo painel animado da entrada, à direita no desktop.
    <EntradaComPainel>
      <div className="acesso-portal">
        <header className="acesso-portal__topo">
          <MarcaEvolli altura={28} />
          <a className="acesso-portal__voltar" href="#/">
            Voltar para o login
          </a>
        </header>
        <main className="acesso-portal__area">
          {feito ? (
            <section
              className="acesso-portal__invalido"
              aria-labelledby={`${id}-ok`}
            >
              <span className="acesso-portal__selo acesso-portal__selo--ok">
                <IconeVisto tamanho={28} />
              </span>
              <h1 id={`${id}-ok`} className="acesso-portal__titulo">
                Confira o seu e-mail
              </h1>
              <p className="acesso-portal__texto" role="status">
                Se este e-mail estiver no cadastro de uma empresa que liberou o
                seu acesso ao Portal, o link chega em instantes. Ele vale por 7
                dias. Olhe também a caixa de spam.
              </p>
              <div className="acesso-portal__acoes">
                <a className="evolli-button evolli-button--secondary" href="#/">
                  Voltar para o login
                </a>
              </div>
            </section>
          ) : (
            <>
              <span className="acesso-portal__selo">
                <IconeEmail tamanho={28} />
              </span>
              <h1 className="acesso-portal__titulo">
                Primeiro acesso ao Portal
              </h1>
              <p className="acesso-portal__texto">
                Digite o e-mail que a sua empresa cadastrou. Enviaremos um link
                seguro para você criar a sua senha.
              </p>
              <form
                className="acesso-portal__form"
                onSubmit={(e) => void enviar(e)}
                noValidate
              >
                <div className="acesso-portal__campo">
                  <label htmlFor={id}>E-mail</label>
                  <div className="acesso-portal__com-icone">
                    <IconeEmail tamanho={18} />
                    <input
                      id={id}
                      type="email"
                      autoComplete="email"
                      placeholder="voce@email.com"
                      value={email}
                      aria-invalid={erro ? true : undefined}
                      aria-describedby={`${id}-dica`}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setErro(null);
                      }}
                    />
                  </div>
                  {erro ? (
                    <p
                      id={`${id}-dica`}
                      className="acesso-portal__erro"
                      role="alert"
                    >
                      {erro}
                    </p>
                  ) : (
                    <p id={`${id}-dica`} className="acesso-portal__dica">
                      Pessoal ou do trabalho: o que estiver no seu cadastro.
                    </p>
                  )}
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={email.trim() === "" || enviando}
                  aria-busy={enviando}
                >
                  {enviando ? "Enviando…" : "Enviar link de acesso"}
                </Button>
              </form>
              <p className="acesso-portal__ajuda">
                <IconeInformacao tamanho={20} />
                <span>
                  <strong>Não sabe qual e-mail está no cadastro?</strong> Peça
                  ao RH da sua empresa para reenviar o convite.
                </span>
              </p>
            </>
          )}
        </main>
        <RodapePublico />
      </div>
    </EntradaComPainel>
  );
}
