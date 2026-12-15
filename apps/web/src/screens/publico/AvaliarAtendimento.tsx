/**
 * T238 — R-189: a avaliação do atendimento pelo link do e-mail, sem login.
 * A nota escolhida é registrada na hora; a página agradece pelo primeiro
 * nome, deixa trocar a nota e mandar um comentário.
 */
import { useEffect, useId, useState } from "react";
import {
  type AvaliacaoPeloLink,
  type ClienteDoSuporte,
  ErroDoSuporte,
  LIMITES_DO_SUPORTE,
  suporteClient,
} from "../../api/suporteClient";
import { MarcaEvolli } from "../../app/marca/MarcaEvolli";
import { Button } from "../../components";
import { IconeAviso, IconeVisto } from "../../ui/icones";
import { NOTAS, rotuloDaNota } from "../suporte/regrasDoSuporte";
import { RodapePublico } from "./RodapePublico";
import "./AcessoDoPortal.css";
import "../suporte/Suporte.css";
import { Esqueleto } from "../../ui/movimento";

const MENSAGEM_DO_ERRO: Readonly<Record<string, string>> = {
  link_invalido: "Este link de avaliação não é válido.",
  expirado: "Este link de avaliação expirou. Ele vale por 30 dias.",
  sem_pedido: "Este chamado não está pronto para ser avaliado.",
};

export function AvaliarAtendimento({
  token,
  cliente = suporteClient,
}: {
  readonly token: string;
  readonly cliente?: ClienteDoSuporte;
}) {
  const id = useId();
  const [dados, setDados] = useState<AvaliacaoPeloLink | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [comentario, setComentario] = useState("");
  const [comentou, setComentou] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    cliente.avaliarPeloLink(token).then(
      (d) => {
        if (!vivo) return;
        setDados(d);
        setComentario(d.comentario ?? "");
      },
      (e: unknown) => {
        if (!vivo) return;
        const codigo = e instanceof ErroDoSuporte ? e.codigo : null;
        setErro(
          (codigo && MENSAGEM_DO_ERRO[codigo]) ??
            "Não foi possível abrir a avaliação. Tente de novo mais tarde.",
        );
      },
    );
    return () => {
      vivo = false;
    };
  }, [cliente, token]);

  async function enviar(corpo: { nota: number; comentario?: string }) {
    setEnviando(true);
    setFalha(null);
    try {
      const d = await cliente.avaliarPeloLink(token, corpo);
      setDados(d);
      if (corpo.comentario !== undefined) setComentou(true);
    } catch {
      setFalha("Não foi possível registrar. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  let conteudo;
  if (erro) {
    conteudo = (
      <section className="acesso-portal__estado" aria-labelledby={`${id}-t`}>
        <span className="acesso-portal__selo acesso-portal__selo--aviso">
          <IconeAviso tamanho={28} />
        </span>
        <h1 id={`${id}-t`} className="acesso-portal__titulo">
          Avaliação indisponível
        </h1>
        <p className="acesso-portal__texto">{erro}</p>
      </section>
    );
  } else if (!dados) {
    conteudo = <Esqueleto rotulo="Carregando…" linhas={3} compacto />;
  } else {
    conteudo = (
      <section className="acesso-portal__estado" aria-labelledby={`${id}-t`}>
        {dados.nota !== null ? (
          <span className="acesso-portal__selo acesso-portal__selo--ok">
            <IconeVisto tamanho={28} />
          </span>
        ) : null}
        <h1 id={`${id}-t`} className="acesso-portal__titulo">
          {dados.nota !== null
            ? `Obrigado, ${dados.primeiroNome}!`
            : `Como foi o atendimento do chamado #${dados.numero}?`}
        </h1>
        <p className="acesso-portal__texto" role="status">
          {dados.nota !== null
            ? `Sua avaliação do chamado #${dados.numero}: ${rotuloDaNota(dados.nota)}. Se quiser, troque a nota ou conte mais.`
            : "Escolha uma nota. Ela é registrada na hora."}
        </p>
        <div
          className="suporte__notas"
          role="group"
          aria-label="Nota do atendimento"
        >
          {NOTAS.map((n) => (
            <button
              key={n.nota}
              type="button"
              className="suporte__nota"
              aria-pressed={dados.nota === n.nota}
              disabled={enviando}
              onClick={() => void enviar({ nota: n.nota })}
            >
              <span className="suporte__nota-numero" aria-hidden="true">
                {n.nota}
              </span>
              {n.rotulo}
            </button>
          ))}
        </div>
        {dados.nota !== null ? (
          <form
            className="acesso-portal__form"
            onSubmit={(e) => {
              e.preventDefault();
              if (dados.nota !== null)
                void enviar({
                  nota: dados.nota,
                  comentario: comentario.trim(),
                });
            }}
          >
            <label className="acesso-portal__campo" htmlFor={`${id}-c`}>
              Comentário (opcional)
            </label>
            <textarea
              id={`${id}-c`}
              className="suporte__texto"
              rows={4}
              value={comentario}
              maxLength={LIMITES_DO_SUPORTE.comentarioMaximo}
              onChange={(e) => {
                setComentario(e.target.value);
                setComentou(false);
              }}
            />
            <Button
              type="submit"
              disabled={enviando || !comentario.trim()}
              aria-busy={enviando}
            >
              {enviando ? "Enviando…" : "Enviar comentário"}
            </Button>
            {comentou ? (
              <p className="acesso-portal__texto" role="status">
                Comentário enviado. Obrigado!
              </p>
            ) : null}
          </form>
        ) : null}
        {falha ? (
          <p className="acesso-portal__erro" role="alert">
            {falha}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <div className="acesso-portal">
      <header className="acesso-portal__topo">
        <MarcaEvolli altura={28} />
      </header>
      <main className="acesso-portal__area">{conteudo}</main>
      <RodapePublico />
    </div>
  );
}
