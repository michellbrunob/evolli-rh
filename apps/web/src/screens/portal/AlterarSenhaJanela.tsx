/**
 * T224 — "Alterar senha" do menu da conta (D8). Confere a senha atual; a
 * nova segue a regra única de todas as contas (T243/T246: 8 caracteres, letra e
 * número, nunca senha comum), com medidor de força e requisitos ao vivo. O servidor encerra as OUTRAS
 * sessões; esta continua.
 */
import { useEffect, useId, useState } from "react";
import { Button } from "../../components";
import { Dialog } from "../../ui";
import { alterarSenha, ErroDoPortal } from "../../api/portalClient";
import {
  IconeMostrarSenha,
  IconeOcultarSenha,
  IconeSucesso,
} from "../../ui/icones";
import {
  forcaDaSenha,
  mensagemDasFaltas,
  regrasDaSenha,
  SENHA_MINIMO,
} from "../../format/senha";
import "./AlterarSenhaJanela.css";

/** A recusa da troca de senha, em palavras e no lugar certo. */
export function erroDaTroca(e: unknown): {
  campo: "atual" | "geral";
  texto: string;
} {
  if (e instanceof ErroDoPortal && e.codigo === "senha_atual_incorreta") {
    return { campo: "atual", texto: "A senha atual não confere." };
  }
  if (e instanceof ErroDoPortal && e.codigo === "senha_fraca") {
    return {
      campo: "geral",
      texto:
        e.faltas.length > 0
          ? mensagemDasFaltas(e.faltas)
          : "Escolha outra senha: ela precisa seguir as regras, ser diferente da atual e não ser uma senha comum.",
    };
  }
  return {
    campo: "geral",
    texto: "Não foi possível alterar a senha agora. Tente de novo.",
  };
}

const ROTULO_DA_FORCA = ["", "Fraca", "Razoável", "Boa", "Forte"] as const;

function CampoDeSenha({
  id,
  rotulo,
  valor,
  onMudar,
  auto,
  erro,
}: {
  readonly id: string;
  readonly rotulo: string;
  readonly valor: string;
  readonly onMudar: (v: string) => void;
  readonly auto: "current-password" | "new-password";
  readonly erro?: string | null;
}) {
  const [mostrar, setMostrar] = useState(false);
  return (
    <div className="alterar-senha__campo">
      <label htmlFor={id}>{rotulo}</label>
      <div className="alterar-senha__entrada">
        <input
          id={id}
          type={mostrar ? "text" : "password"}
          autoComplete={auto}
          value={valor}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          onChange={(e) => onMudar(e.target.value)}
        />
        <button
          type="button"
          className="alterar-senha__olho"
          aria-label={mostrar ? "Ocultar senha" : "Mostrar senha"}
          aria-controls={id}
          onClick={() => setMostrar((m) => !m)}
        >
          {mostrar ? (
            <IconeOcultarSenha tamanho={20} />
          ) : (
            <IconeMostrarSenha tamanho={20} />
          )}
        </button>
      </div>
      {erro ? (
        <p id={`${id}-erro`} className="alterar-senha__erro">
          {erro}
        </p>
      ) : null}
    </div>
  );
}

export function AlterarSenhaJanela({
  aberto,
  onFechar,
}: {
  readonly aberto: boolean;
  readonly onFechar: () => void;
}) {
  const base = useId();
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erroAtual, setErroAtual] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState(false);

  useEffect(() => {
    if (!aberto) {
      setAtual("");
      setNova("");
      setConfirmacao("");
      setErroAtual(null);
      setErro(null);
      setFeito(false);
    }
  }, [aberto]);

  const regras = regrasDaSenha(nova, confirmacao);
  const forca = forcaDaSenha(nova);
  const valida =
    atual.length > 0 && regras.tamanho && regras.letraENumero && regras.iguais;

  async function enviar(evento?: React.FormEvent) {
    evento?.preventDefault();
    if (!valida || enviando) return;
    setEnviando(true);
    setErro(null);
    setErroAtual(null);
    try {
      await alterarSenha(atual, nova);
      setFeito(true);
      setAtual("");
      setNova("");
      setConfirmacao("");
    } catch (e) {
      const r = erroDaTroca(e);
      if (r.campo === "atual") setErroAtual(r.texto);
      else setErro(r.texto);
    } finally {
      setEnviando(false);
    }
  }

  const formId = `${base}-form`;
  return (
    <Dialog
      aberto={aberto}
      titulo="Alterar senha"
      descricao="Para sua segurança, as outras sessões abertas com esta conta serão encerradas."
      onFechar={onFechar}
      bloqueado={enviando}
      alterado={!feito && (atual !== "" || nova !== "" || confirmacao !== "")}
      rodape={
        feito ? (
          <Button type="button" onClick={onFechar}>
            Fechar
          </Button>
        ) : (
          <div className="alterar-senha__acoes">
            <Button
              type="button"
              variant="secondary"
              onClick={onFechar}
              disabled={enviando}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!valida || enviando}
              onClick={() => void enviar()}
              aria-busy={enviando}
            >
              {enviando ? "Salvando…" : "Salvar nova senha"}
            </Button>
          </div>
        )
      }
    >
      {feito ? (
        <p className="alterar-senha__sucesso" role="status">
          <IconeSucesso tamanho={20} />
          Senha alterada. As outras sessões desta conta foram encerradas; nesta
          você continua conectado.
        </p>
      ) : (
        <form
          id={formId}
          className="alterar-senha"
          onSubmit={(e) => void enviar(e)}
          noValidate
        >
          <CampoDeSenha
            id={`${base}-atual`}
            rotulo="Senha atual"
            valor={atual}
            onMudar={(v) => {
              setAtual(v);
              setErroAtual(null);
            }}
            auto="current-password"
            erro={erroAtual}
          />
          <CampoDeSenha
            id={`${base}-nova`}
            rotulo="Nova senha"
            valor={nova}
            onMudar={setNova}
            auto="new-password"
          />
          {nova.length > 0 ? (
            <div className="alterar-senha__forca" aria-live="polite">
              <span className="alterar-senha__barras" aria-hidden="true">
                {[1, 2, 3, 4].map((n) => (
                  <span
                    key={n}
                    className={
                      n <= forca
                        ? `alterar-senha__barra alterar-senha__barra--${forca}`
                        : "alterar-senha__barra"
                    }
                  />
                ))}
              </span>
              <span>Força: {ROTULO_DA_FORCA[forca]}</span>
            </div>
          ) : null}
          <CampoDeSenha
            id={`${base}-confirmacao`}
            rotulo="Confirmar nova senha"
            valor={confirmacao}
            onMudar={setConfirmacao}
            auto="new-password"
          />
          <ul
            className="alterar-senha__regras"
            aria-label="Requisitos da senha"
          >
            {(
              [
                [regras.tamanho, `Pelo menos ${SENHA_MINIMO} caracteres`],
                [regras.letraENumero, "Uma letra e um número"],
                [regras.iguais, "As duas senhas são iguais"],
              ] as const
            ).map(([ok, texto]) => (
              <li
                key={texto}
                className={ok ? "alterar-senha__regra--ok" : undefined}
              >
                {ok ? (
                  <IconeSucesso tamanho={16} />
                ) : (
                  <span className="alterar-senha__circulo" aria-hidden="true" />
                )}
                {texto}
                <span className="portal-so-leitor">
                  {ok ? " (atendido)" : " (pendente)"}
                </span>
              </li>
            ))}
          </ul>
          {erro ? (
            <p className="alterar-senha__erro" role="alert">
              {erro}
            </p>
          ) : null}
        </form>
      )}
    </Dialog>
  );
}
