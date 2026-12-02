/**
 * T225 — comentários de uma publicação (D4, R-15): até 1.000 caracteres;
 * editar só o autor (Enter salva, Esc cancela); excluir o autor ou o RH.
 */
import { useEffect, useState } from "react";
import type { ClienteDoMural, ComentarioDoMural } from "../../api/muralClient";
import { Button } from "../../components";
import { IconeEnviar } from "../../ui/icones";
import { iniciaisDaEmpresa } from "./CartaoDaPublicacao";
import { LIMITES, mensagemDoErro, quandoFoiPublicado } from "./regrasDoMural";

function Contagem({ texto }: { readonly texto: string }) {
  const n = [...texto].length;
  if (n < LIMITES.comentario - 100) return null;
  return (
    <span
      className={
        n > LIMITES.comentario
          ? "mural-contagem mural-contagem--passou"
          : "mural-contagem"
      }
    >
      {n}/{LIMITES.comentario}
    </span>
  );
}

export function ComentariosDaPublicacao({
  publicacaoId,
  cliente,
  onTotal,
  onAviso,
}: {
  readonly publicacaoId: string;
  readonly cliente: ClienteDoMural;
  readonly onTotal: (n: number) => void;
  readonly onAviso: (texto: string) => void;
}) {
  const [lista, setLista] = useState<ComentarioDoMural[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [textoEditado, setTextoEditado] = useState("");

  useEffect(() => {
    let vivo = true;
    cliente.comentarios(publicacaoId).then(
      (l) => vivo && setLista(l),
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [cliente, publicacaoId]);

  const longo = [...texto].length > LIMITES.comentario;

  function atualizar(nova: ComentarioDoMural[]) {
    setLista(nova);
    onTotal(nova.length);
  }

  async function enviar() {
    if (!texto.trim() || longo) return;
    setEnviando(true);
    setErro(null);
    try {
      const c = await cliente.comentar(publicacaoId, texto);
      atualizar([...(lista ?? []), c]);
      setTexto("");
      onAviso("Comentário publicado.");
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível publicar seu comentário."));
    } finally {
      setEnviando(false);
    }
  }

  async function salvarEdicao(c: ComentarioDoMural) {
    if (!textoEditado.trim()) return;
    try {
      const novo = await cliente.editarComentario(c.id, textoEditado);
      atualizar((lista ?? []).map((x) => (x.id === c.id ? novo : x)));
      setEditando(null);
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível editar."));
    }
  }

  async function excluir(c: ComentarioDoMural) {
    try {
      await cliente.excluirComentario(c.id);
      atualizar((lista ?? []).filter((x) => x.id !== c.id));
      onAviso("Comentário excluído.");
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível excluir agora."));
    }
  }

  return (
    <div className="mural-comentarios">
      {falhou ? (
        <p className="mural__erro" role="alert">
          Não foi possível carregar os comentários.
        </p>
      ) : lista === null ? (
        <p className="mural-nota" role="status">
          Carregando…
        </p>
      ) : lista.length === 0 ? (
        <p className="mural-nota">Seja a primeira pessoa a comentar.</p>
      ) : (
        <ul className="mural-comentarios__lista">
          {lista.map((c) => (
            <li key={c.id} className="mural-comentario">
              <span
                className="mural-avatar mural-avatar--pequeno"
                aria-hidden="true"
              >
                {iniciaisDaEmpresa(c.autor.nome)}
              </span>
              <div className="mural-comentario__balao">
                <span className="mural-comentario__autor">
                  {c.autor.nome}
                  <span className="mural-comentario__papel">
                    {c.autor.papel} · {quandoFoiPublicado(c.criadoEm)}
                    {c.editado ? " · editado" : ""}
                  </span>
                </span>
                {editando === c.id ? (
                  <>
                    <textarea
                      className="mural-campo"
                      aria-label="Editar comentário"
                      rows={2}
                      value={textoEditado}
                      onChange={(e) => setTextoEditado(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setEditando(null);
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void salvarEdicao(c);
                        }
                      }}
                    />
                    <span className="mural-comentario__acoes">
                      <span className="mural-nota">Esc para cancelar</span>
                      <button
                        type="button"
                        className="mural-link"
                        onClick={() => void salvarEdicao(c)}
                      >
                        Salvar
                      </button>
                      <button
                        type="button"
                        className="mural-link"
                        onClick={() => setEditando(null)}
                      >
                        Cancelar
                      </button>
                    </span>
                  </>
                ) : (
                  <p className="mural-comentario__texto">{c.texto}</p>
                )}
                {editando !== c.id && (c.podeEditar || c.podeExcluir) ? (
                  <span
                    className="mural-comentario__acoes"
                    aria-label="Opções do comentário"
                  >
                    {c.podeEditar ? (
                      <button
                        type="button"
                        className="mural-link"
                        onClick={() => {
                          setTextoEditado(c.texto);
                          setEditando(c.id);
                        }}
                      >
                        Editar
                      </button>
                    ) : null}
                    {c.podeExcluir ? (
                      <button
                        type="button"
                        className="mural-link"
                        onClick={() => void excluir(c)}
                      >
                        Excluir
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {erro ? (
        <p className="mural__erro" role="alert">
          {erro}
        </p>
      ) : null}
      <div className="mural-comentar">
        <textarea
          className="mural-campo"
          aria-label="Escreva um comentário"
          placeholder="Escreva um comentário…"
          rows={1}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <Button
          type="button"
          aria-label="Enviar comentário"
          disabled={enviando || !texto.trim() || longo}
          onClick={() => void enviar()}
        >
          <IconeEnviar tamanho={16} />
        </Button>
      </div>
      {longo ? (
        <p className="mural__erro" role="alert">
          O comentário passa de 1000 caracteres.
        </p>
      ) : (
        <Contagem texto={texto} />
      )}
    </div>
  );
}
