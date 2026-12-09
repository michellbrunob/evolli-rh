/**
 * T242 (R-225) — Meu perfil › Formas de entrada: a própria pessoa troca a
 * senha (confere a atual; as outras sessões são encerradas, esta continua) e
 * sai de todos os dispositivos (inclusive deste, depois de confirmar).
 */
import { useId, useState } from "react";
import { Button, FormActions, FormField } from "../../components";
import { Dialog, usePedirFechamentoJanela } from "../../ui";
import { AvisoFlutuante, type ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import { ApiError, alterarMinhaSenha } from "../../api/usersClient";
import { sairDeTodosOsDispositivos } from "../../api/sessoesClient";

/** A regra mínima conferida antes de enviar; quem decide é o servidor. */
function erroDaNovaSenha(
  role: string | undefined,
  senha: string,
): string | null {
  if (role === "colaborador") {
    const tamanho = Array.from(senha).length;
    if (tamanho < 8) return "A nova senha deve ter pelo menos 8 caracteres.";
    if (!/\p{L}/u.test(senha) || !/\d/.test(senha)) {
      return "A nova senha precisa ter ao menos uma letra e um número.";
    }
    return null;
  }
  return senha.length < 15
    ? "A nova senha deve ter pelo menos 15 caracteres."
    : null;
}

function CancelarDaJanela({ disabled }: { readonly disabled?: boolean }) {
  const pedirFechamento = usePedirFechamentoJanela();
  return (
    <Button
      type="button"
      variant="secondary"
      data-acao-segura
      onClick={pedirFechamento}
      disabled={disabled}
    >
      Cancelar
    </Button>
  );
}

interface Troca {
  atual: string;
  nova: string;
  confirmacao: string;
  enviando: boolean;
  erroAtual: string | null;
  erroNova: string | null;
  erroConfirmacao: string | null;
  erro: string | null;
}

const TROCA_VAZIA: Troca = {
  atual: "",
  nova: "",
  confirmacao: "",
  enviando: false,
  erroAtual: null,
  erroNova: null,
  erroConfirmacao: null,
  erro: null,
};

export function SenhaESessoes({
  role,
  onSessaoEncerrada,
}: {
  /** O papel da conta: o colaborador segue a regra de senha do Portal. */
  readonly role?: string | undefined;
  /** A sessão desta aba acabou (saiu de todos, ou expirou): volta à entrada. */
  readonly onSessaoEncerrada: () => void;
}) {
  const base = useId();
  const [troca, setTroca] = useState<Troca | null>(null);
  const [saida, setSaida] = useState<{
    enviando: boolean;
    erro: string | null;
  } | null>(null);
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);

  function mudar(campo: "atual" | "nova" | "confirmacao", valor: string) {
    setTroca((t) =>
      t
        ? {
            ...t,
            [campo]: valor,
            ...(campo === "atual" ? { erroAtual: null } : {}),
            ...(campo === "nova" ? { erroNova: null } : {}),
            ...(campo === "confirmacao" ? { erroConfirmacao: null } : {}),
            erro: null,
          }
        : t,
    );
  }

  async function salvarSenha() {
    if (troca === null || troca.enviando) return;
    const erroAtual = troca.atual === "" ? "Informe a senha atual." : null;
    const erroNova = erroDaNovaSenha(role, troca.nova);
    const erroConfirmacao =
      erroNova === null && troca.confirmacao !== troca.nova
        ? "As duas senhas precisam ser iguais."
        : null;
    if (erroAtual || erroNova || erroConfirmacao) {
      setTroca({ ...troca, erroAtual, erroNova, erroConfirmacao, erro: null });
      return;
    }
    setTroca({ ...troca, enviando: true, erro: null });
    try {
      await alterarMinhaSenha(troca.atual, troca.nova);
      setTroca(null);
      setAviso({
        id: Date.now(),
        titulo: "Senha alterada",
        texto: "As outras sessões da sua conta foram encerradas.",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessaoEncerrada();
        return;
      }
      const codigo = err instanceof ApiError ? err.codigo : undefined;
      setTroca((t) =>
        t
          ? {
              ...t,
              enviando: false,
              ...(codigo === "conta_senha_atual_incorreta"
                ? { erroAtual: "A senha atual não confere." }
                : {
                    erro:
                      codigo === "conta_senha_fraca"
                        ? "Escolha outra senha: diferente da atual, com pelo menos 15 caracteres e que não seja uma senha comum."
                        : err instanceof ApiError && err.status === 429
                          ? "Muitas tentativas. Espere alguns minutos e tente de novo."
                          : "Não foi possível alterar a senha agora. Tente de novo.",
                  }),
            }
          : t,
      );
    }
  }

  async function sairDeTodos() {
    if (saida === null || saida.enviando) return;
    setSaida({ enviando: true, erro: null });
    try {
      await sairDeTodosOsDispositivos();
      setSaida(null);
      onSessaoEncerrada();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessaoEncerrada();
        return;
      }
      setSaida({
        enviando: false,
        erro: "Não foi possível encerrar as sessões. Tente de novo.",
      });
    }
  }

  const campos = [
    ["atual", "Senha atual", "current-password", troca?.erroAtual],
    ["nova", "Nova senha", "new-password", troca?.erroNova],
    [
      "confirmacao",
      "Confirme a nova senha",
      "new-password",
      troca?.erroConfirmacao,
    ],
  ] as const;

  return (
    <>
      <div className="configuracoes__acoes">
        <Button
          type="button"
          variant="secondary"
          onClick={() => setTroca(TROCA_VAZIA)}
        >
          Alterar senha
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setSaida({ enviando: false, erro: null })}
        >
          Sair de todos os dispositivos
        </Button>
      </div>

      <Dialog
        aberto={troca !== null}
        titulo="Alterar senha"
        descricao="As outras sessões da sua conta são encerradas. Você continua conectado aqui."
        onFechar={() => setTroca(null)}
        bloqueado={troca?.enviando === true}
        alterado={
          troca !== null &&
          (troca.atual !== "" || troca.nova !== "" || troca.confirmacao !== "")
        }
        rodape={
          <FormActions>
            <CancelarDaJanela disabled={troca?.enviando === true} />
            <Button
              type="button"
              onClick={() => void salvarSenha()}
              disabled={troca?.enviando === true}
            >
              {troca?.enviando ? "Salvando…" : "Salvar senha"}
            </Button>
          </FormActions>
        }
      >
        {troca ? (
          <form
            className="configuracoes__formulario"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void salvarSenha();
            }}
          >
            {campos.map(([campo, rotulo, auto, erro]) => (
              <FormField
                key={campo}
                id={`${base}-${campo}`}
                label={rotulo}
                required
                {...(campo === "nova"
                  ? {
                      help:
                        role === "colaborador"
                          ? "Mínimo de 8 caracteres, com uma letra e um número."
                          : "Mínimo de 15 caracteres.",
                    }
                  : {})}
                {...(erro ? { error: erro } : {})}
              >
                {(control) => (
                  <input
                    type="password"
                    autoComplete={auto}
                    value={troca[campo]}
                    onChange={(e) => mudar(campo, e.target.value)}
                    {...control}
                  />
                )}
              </FormField>
            ))}
            {troca.erro ? (
              <p className="configuracoes__falha" role="alert">
                {troca.erro}
              </p>
            ) : null}
          </form>
        ) : null}
      </Dialog>

      <Dialog
        aberto={saida !== null}
        titulo="Sair de todos os dispositivos?"
        descricao="Todas as sessões da sua conta são encerradas, inclusive esta. Para continuar, você entra de novo."
        onFechar={() => setSaida(null)}
        bloqueado={saida?.enviando === true}
        destrutiva
        papel="alertdialog"
        rodape={
          <FormActions>
            <CancelarDaJanela disabled={saida?.enviando === true} />
            <Button
              type="button"
              onClick={() => void sairDeTodos()}
              disabled={saida?.enviando === true}
            >
              {saida?.enviando ? "Saindo…" : "Sair de todos"}
            </Button>
          </FormActions>
        }
      >
        {saida?.erro ? (
          <p className="configuracoes__falha" role="alert">
            {saida.erro}
          </p>
        ) : null}
      </Dialog>

      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  );
}
