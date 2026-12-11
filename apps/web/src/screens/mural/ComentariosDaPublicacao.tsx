/**
 * T225 — comentários de uma publicação (D4, R-15, V-14): até 1.000
 * caracteres; o menu "Opções do comentário" traz Editar (só o autor; Enter
 * salva, Esc cancela) e Excluir (o autor ou o RH). Publicar e excluir
 * mostram um aviso com "Desfazer": a exclusão só vai ao servidor depois de
 * alguns segundos, se ninguém desfizer.
 */
import { useEffect, useRef, useState } from "react";
import type {
  ClienteDoMural,
  ComentarioDoMural,
  PublicacaoDoMural,
} from "../../api/muralClient";
import { Button } from "../../components";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../ui";
import {
  IconeEditar,
  IconeEnviar,
  IconeMaisAcoes,
  IconeRemover,
} from "../../ui/icones";
import { iniciaisDaEmpresa } from "./CartaoDaPublicacao";
import { LIMITES, mensagemDoErro, quandoFoiPublicado } from "./regrasDoMural";
import { Esqueleto } from "../../ui/movimento";

/** Quanto tempo o "Desfazer" fica valendo antes de excluir de verdade. */
export const TEMPO_PARA_DESFAZER_MS = 5000;

type Destaque = PublicacaoDoMural["comentarioEmDestaque"];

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

type Aviso =
  | { tipo: "publicado"; comentario: ComentarioDoMural }
  | { tipo: "excluido"; comentario: ComentarioDoMural; posicao: number };

export function ComentariosDaPublicacao({
  publicacaoId,
  cliente,
  onTotal,
}: {
  readonly publicacaoId: string;
  readonly cliente: ClienteDoMural;
  readonly onTotal: (n: number, ultimo: Destaque) => void;
  readonly onAviso?: (texto: string) => void;
}) {
  const [lista, setLista] = useState<ComentarioDoMural[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [textoEditado, setTextoEditado] = useState("");
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const pendente = useRef<{
    id: string;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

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

  // Ao sair (fechar os comentários), a exclusão adiada vai ao servidor.
  useEffect(
    () => () => {
      const p = pendente.current;
      if (p) {
        clearTimeout(p.timer);
        void cliente.excluirComentario(p.id).catch(() => undefined);
      }
    },
    [cliente],
  );

  // O aviso de publicado some sozinho; o de excluído some ao confirmar.
  useEffect(() => {
    if (aviso?.tipo !== "publicado") return;
    const t = setTimeout(() => setAviso(null), TEMPO_PARA_DESFAZER_MS);
    return () => clearTimeout(t);
  }, [aviso]);

  const longo = [...texto].length > LIMITES.comentario;

  function atualizar(nova: ComentarioDoMural[]) {
    setLista(nova);
    const ultimo = nova[nova.length - 1];
    onTotal(
      nova.length,
      ultimo ? { texto: ultimo.texto, autor: ultimo.autor } : null,
    );
  }

  async function enviar() {
    if (!texto.trim() || longo) return;
    setEnviando(true);
    setErro(null);
    try {
      const c = await cliente.comentar(publicacaoId, texto);
      atualizar([...(lista ?? []), c]);
      setTexto("");
      setAviso({ tipo: "publicado", comentario: c });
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

  function confirmarExclusao(id: string) {
    pendente.current = null;
    cliente.excluirComentario(id).then(
      () => setAviso((a) => (a?.comentario.id === id ? null : a)),
      (e) => {
        setErro(mensagemDoErro(e, "Não foi possível excluir agora."));
        setAviso(null);
      },
    );
  }

  /** Some da lista agora; vai ao servidor depois, se não desfizer. */
  function excluir(c: ComentarioDoMural) {
    const atual = lista ?? [];
    const posicao = atual.findIndex((x) => x.id === c.id);
    if (pendente.current) {
      clearTimeout(pendente.current.timer);
      confirmarExclusao(pendente.current.id);
    }
    atualizar(atual.filter((x) => x.id !== c.id));
    setAviso({ tipo: "excluido", comentario: c, posicao });
    pendente.current = {
      id: c.id,
      timer: setTimeout(() => confirmarExclusao(c.id), TEMPO_PARA_DESFAZER_MS),
    };
  }

  async function desfazer() {
    const a = aviso;
    if (!a) return;
    setAviso(null);
    if (a.tipo === "excluido") {
      if (pendente.current?.id === a.comentario.id) {
        clearTimeout(pendente.current.timer);
        pendente.current = null;
      }
      const nova = [...(lista ?? [])];
      nova.splice(Math.max(0, a.posicao), 0, a.comentario);
      atualizar(nova);
      return;
    }
    // Desfazer a publicação: o comentário sai.
    try {
      await cliente.excluirComentario(a.comentario.id);
      atualizar((lista ?? []).filter((x) => x.id !== a.comentario.id));
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível desfazer agora."));
    }
  }

  return (
    <div className="mural-comentarios">
      {falhou ? (
        <p className="mural__erro" role="alert">
          Não foi possível carregar os comentários.
        </p>
      ) : lista === null ? (
        <Esqueleto rotulo="Carregando…" linhas={3} compacto />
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
                  {editando !== c.id && (c.podeEditar || c.podeExcluir) ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="mural-cartao__menu mural-comentario__menu"
                        aria-label="Opções do comentário"
                      >
                        <IconeMaisAcoes tamanho={16} />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        {c.podeEditar ? (
                          <DropdownMenuItem
                            icone={<IconeEditar tamanho={16} />}
                            onSelect={() => {
                              setTextoEditado(c.texto);
                              setEditando(c.id);
                            }}
                          >
                            Editar
                          </DropdownMenuItem>
                        ) : null}
                        {c.podeExcluir ? (
                          <DropdownMenuItem
                            className="mural-menu__excluir"
                            icone={<IconeRemover tamanho={16} />}
                            onSelect={() => excluir(c)}
                          >
                            Excluir
                          </DropdownMenuItem>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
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
              </div>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite">
        {aviso ? (
          <p className="mural-desfazer" role="status">
            <span>
              {aviso.tipo === "publicado"
                ? "Comentário publicado"
                : "Comentário excluído."}
            </span>
            <button
              type="button"
              className="mural-link"
              onClick={() => void desfazer()}
            >
              Desfazer
            </button>
          </p>
        ) : null}
      </div>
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
