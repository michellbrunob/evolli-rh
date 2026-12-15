/**
 * T225 — a coluna do mural: "Fixar uma imagem" (R-17) e "Próximos eventos"
 * (R-18). O RH envia, troca e remove a imagem e põe o link; o colaborador só
 * vê a imagem (clicável com link) e nada aparece quando não há imagem.
 */
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  enviarArquivoDoMural,
  type ClienteDoMural,
  type EventoProximo,
  type ImagemFixada,
} from "../../api/muralClient";
import { Button } from "../../components";
import { GarantirAvisos, useAvisar } from "../../ui/avisos";
import { IconeEnviarArquivo, IconeSucesso } from "../../ui/icones";
import { EventoResumido } from "./CartaoDaPublicacao";
import { erroDaImagemFixada, mensagemDoErro } from "./regrasDoMural";
import { Esqueleto } from "../../ui/movimento";

interface PropsDaImagemFixada {
  readonly cliente: ClienteDoMural;
  /** O cartão que envolve (o do Portal ou o do RH). */
  readonly embrulho: (conteudo: ReactNode) => ReactNode;
}

/** T247 (AJ-24): o êxito das ações vai para o aviso flutuante do sistema. */
export function ImagemFixadaDoMural(props: PropsDaImagemFixada) {
  return (
    <GarantirAvisos>
      <ColunaDaImagemFixada {...props} />
    </GarantirAvisos>
  );
}

function ColunaDaImagemFixada({ cliente, embrulho }: PropsDaImagemFixada) {
  const rh = cliente.lado === "rh";
  const [imagem, setImagem] = useState<ImagemFixada | null | undefined>(
    undefined,
  );
  const [ocupado, setOcupado] = useState(false);
  const avisar = useAvisar();
  const [erro, setErro] = useState<string | null>(null);
  const [editandoLink, setEditandoLink] = useState(false);
  const [link, setLink] = useState("");
  const arquivoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let vivo = true;
    cliente.imagemFixada().then(
      (r) => vivo && setImagem(r.imagem),
      () => vivo && setImagem(null),
    );
    return () => {
      vivo = false;
    };
  }, [cliente]);

  async function enviar(arquivo: File) {
    setErro(null);
    const problema = erroDaImagemFixada(arquivo);
    if (problema) {
      setErro(problema);
      return;
    }
    setOcupado(true);
    try {
      const r = (await enviarArquivoDoMural("imagem", arquivo).promessa) as {
        imagem: ImagemFixada | null;
      };
      setImagem(r.imagem);
      avisar("Imagem fixada atualizada.");
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível enviar a imagem."));
    } finally {
      setOcupado(false);
    }
  }

  async function salvarLink() {
    setOcupado(true);
    setErro(null);
    try {
      const r = await cliente.linkDaImagem(link.trim() || null);
      setImagem(r.imagem);
      setEditandoLink(false);
      avisar(r.imagem?.link ? "Link salvo." : "Link removido.");
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível salvar o link."));
    } finally {
      setOcupado(false);
    }
  }

  async function remover() {
    setOcupado(true);
    setErro(null);
    try {
      await cliente.removerImagem();
      setImagem(null);
      avisar("Imagem removida.");
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível remover a imagem."));
    } finally {
      setOcupado(false);
    }
  }

  if (imagem === undefined) return null;
  if (!rh && !imagem) return null;

  const src = imagem ? cliente.urlDaImagemFixada(imagem.atualizadoEm) : "";
  const figura = imagem ? (
    imagem.link && !rh ? (
      <a href={imagem.link} target="_blank" rel="noopener noreferrer">
        <img
          className="mural-fixada__imagem"
          src={src}
          alt="Imagem fixada pela empresa"
        />
      </a>
    ) : (
      <img
        className="mural-fixada__imagem"
        src={src}
        alt="Imagem fixada pela empresa"
      />
    )
  ) : null;

  if (!rh) return embrulho(<div className="mural-fixada">{figura}</div>);

  return embrulho(
    <div className="mural-fixada">
      <input
        ref={arquivoRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void enviar(f);
        }}
      />
      {imagem ? (
        <>
          {figura}
          <div className="mural-fixada__acoes">
            <button
              type="button"
              className="mural-fixada__acao"
              disabled={ocupado}
              onClick={() => {
                setLink(imagem.link ?? "");
                setEditandoLink(true);
              }}
            >
              {imagem.link ? "Editar link" : "Adicionar link"}
            </button>
            <button
              type="button"
              className="mural-fixada__acao"
              disabled={ocupado}
              onClick={() => arquivoRef.current?.click()}
            >
              Trocar imagem
            </button>
            <button
              type="button"
              className="mural-fixada__acao"
              disabled={ocupado}
              onClick={() => void remover()}
            >
              Remover imagem
            </button>
          </div>
          {editandoLink ? (
            <div className="mural-fixada__link">
              <input
                className="mural-campo"
                aria-label="Link ao clicar na imagem"
                placeholder="suaempresa.com.br/vagas"
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
              <Button
                type="button"
                disabled={ocupado}
                onClick={() => void salvarLink()}
              >
                Salvar link
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditandoLink(false)}
              >
                Cancelar
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <button
          type="button"
          className="mural-fixada__vazia"
          disabled={ocupado}
          onClick={() => arquivoRef.current?.click()}
        >
          <IconeEnviarArquivo tamanho={24} />
          <strong>Fixar uma imagem</strong>
          <span>
            Campanhas, avisos e datas importantes. Recomendado 1080 × 1350 px,
            até 10 MB.
          </span>
        </button>
      )}
      {ocupado ? (
        <p className="mural-nota" role="status">
          Enviando…
        </p>
      ) : null}
      {erro ? (
        <p className="mural__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </div>,
  );
}

/** R-18 — os próximos eventos do mural (até 4). */
export function ProximosEventosDoMural({
  cliente,
  vez = 0,
}: {
  readonly cliente: ClienteDoMural;
  /** Muda quando o mural publica ou exclui (relê a lista). */
  readonly vez?: number;
}) {
  const [eventos, setEventos] = useState<EventoProximo[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true;
    cliente.eventos().then(
      (e) => {
        if (!vivo) return;
        setEventos(e);
        setFalhou(false);
      },
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [cliente, vez]);
  if (falhou) {
    return <p className="mural-nota">Não foi possível carregar os eventos.</p>;
  }
  if (eventos === null) {
    return <Esqueleto rotulo="Carregando…" linhas={3} compacto />;
  }
  if (eventos.length === 0) {
    return (
      <p className="mural-nota">
        {cliente.lado === "rh"
          ? "Nenhum evento agendado. Crie um pelo campo de publicação, em “Evento”."
          : "Nenhum evento agendado por enquanto."}
      </p>
    );
  }
  return (
    <ul className="mural-eventos">
      {eventos.map((e) => (
        <li key={e.id} className="mural-eventos__item">
          <EventoResumido
            inicio={e.inicio}
            fim={e.fim}
            formato={e.formato}
            local={e.local}
            titulo={e.titulo}
            extra={
              e.vou ? (
                <span className="mural-nota">
                  <IconeSucesso tamanho={12} /> Você confirmou presença
                </span>
              ) : null
            }
          />
        </li>
      ))}
    </ul>
  );
}
