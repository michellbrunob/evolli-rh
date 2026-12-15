/**
 * T219 — ficha › aba Comentários: notas internas do RH e do DP sobre a
 * pessoa (D1–D4 de `docs/decisions/t219-comentarios-ficha.md`).
 *
 * Compositor no topo (avatar de quem está escrevendo, editor com
 * formatação, aviso de quem vê e Comentar), lista do mais recente ao mais
 * antigo, edição na própria linha só pelo autor (marca "editado"), exclusão
 * com confirmação (o autor ou o RH), estado vazio, carregamento e falhas.
 * Quem pode o quê vem do servidor em cada comentário.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  servicoDeComentariosDoServidor,
  type AutorDoComentario,
  type Comentario,
  type ServicoDeComentarios,
} from "../../../../api/comentariosClient";
import { urlDaFotoPropria } from "../../../../api/usersClient";
import { FormActions } from "../../../../components";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../../ui";
import {
  IconeComentario,
  IconeEditar,
  IconeMaisAcoes,
  IconeRemover,
} from "../../../../ui/icones";
import { AvisoAnimado, Esqueleto } from "../../../../ui/movimento";
import { formatarInstante } from "../../../../format/data";
import { plural } from "../../../../format/plural";
import { ConteudoDoComentario } from "./conteudoSeguro";
import { EditorDeComentario } from "./EditorDeComentario";
import "./AbaComentarios.css";
import { GarantirAvisos, useAvisar } from "../../../../ui/avisos";

type Falha = "sem-acesso" | "erro";
type Acao = "publicar" | "salvar" | "excluir" | "carregar";

const FALHA: Readonly<Record<Acao, string>> = {
  publicar: "Não foi possível publicar o comentário. Tente de novo.",
  salvar: "Não foi possível salvar o comentário. Tente de novo.",
  excluir: "Não foi possível excluir o comentário. Tente de novo.",
  carregar: "Não foi possível carregar mais comentários. Tente de novo.",
};

/** A mensagem de uma falha de gravação, pelo status e pelo motivo do campo. */
export function mensagemDaFalha(erro: unknown, acao: Acao): string {
  const e = erro as {
    status?: number;
    erros?: readonly { campo: string; motivo: string }[];
  } | null;
  const motivo = e?.erros?.find((x) => x.campo === "conteudo")?.motivo;
  if (motivo === "obrigatorio") {
    return acao === "salvar"
      ? "Escreva o comentário antes de salvar."
      : "Escreva o comentário antes de publicar.";
  }
  if (motivo === "limite") {
    return "O comentário passou do limite de 5.000 caracteres.";
  }
  if (e?.status === 403) {
    return acao === "excluir"
      ? "Você não pode excluir este comentário."
      : "Você não pode alterar este comentário.";
  }
  if (e?.status === 404) {
    return "Este comentário não existe mais. A lista foi atualizada.";
  }
  return FALHA[acao];
}

function Avatar({
  autor,
  tamanho = "md",
}: {
  readonly autor: AutorDoComentario;
  readonly tamanho?: "sm" | "md";
}) {
  const [falhou, setFalhou] = useState(false);
  const classe = `comentarios__avatar comentarios__avatar--${tamanho}`;
  if (autor.fotoVersao && !falhou) {
    return (
      <img
        className={classe}
        src={urlDaFotoPropria(autor.fotoVersao)}
        alt=""
        onError={() => setFalhou(true)}
      />
    );
  }
  return (
    <span className={classe} aria-hidden="true">
      {autor.iniciais}
    </span>
  );
}

function primeiroNomeOuNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] || nome;
}

interface AbaComentariosProps {
  readonly colaboradorId: string;
  readonly primeiroNome: string;
  readonly servico?: ServicoDeComentarios;
}

/** T247 (AJ-24): montada sozinha (testes), ganha o próprio aviso flutuante. */
export function AbaComentarios(props: AbaComentariosProps) {
  return (
    <GarantirAvisos>
      <AbaComentariosInterna {...props} />
    </GarantirAvisos>
  );
}

function AbaComentariosInterna({
  colaboradorId,
  primeiroNome,
  servico = servicoDeComentariosDoServidor,
}: AbaComentariosProps) {
  const [itens, setItens] = useState<Comentario[] | null>(null);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [autorAtual, setAutorAtual] = useState<AutorDoComentario | null>(null);
  const [falha, setFalha] = useState<Falha | null>(null);
  const [versao, setVersao] = useState(0);
  const [erroDoCompositor, setErroDoCompositor] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const [erroDaEdicao, setErroDaEdicao] = useState("");
  const [excluir, setExcluir] = useState<Comentario | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erroDaExclusao, setErroDaExclusao] = useState("");
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erroDeMais, setErroDeMais] = useState("");
  // T247 (AJ-24): o êxito vai no aviso flutuante do sistema; em linha, só a
  // informação de que o comentário não existe mais.
  const [aviso, setAviso] = useState("");
  const avisar = useAvisar();
  const avisarExito = (texto: string) => {
    setAviso("");
    avisar(texto);
  };
  const listaRef = useRef<HTMLOListElement | null>(null);
  const secaoRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let vivo = true;
    setFalha(null);
    servico
      .listar(colaboradorId)
      .then((r) => {
        if (!vivo) return;
        setItens([...r.itens]);
        setTotal(r.total);
        setPagina(1);
        setAutorAtual(r.autorAtual);
      })
      .catch((erro: unknown) => {
        if (!vivo) return;
        const status = (erro as { status?: unknown } | null)?.status;
        setFalha(status === 403 || status === 404 ? "sem-acesso" : "erro");
      });
    return () => {
      vivo = false;
    };
  }, [servico, colaboradorId, versao]);

  const recarregar = useCallback(() => {
    setItens(null);
    setVersao((v) => v + 1);
  }, []);

  async function publicar(html: string): Promise<boolean> {
    setErroDoCompositor("");
    try {
      const novo = await servico.criar(colaboradorId, html);
      setItens((atual) => [novo, ...(atual ?? [])]);
      setTotal((t) => t + 1);
      avisarExito("Comentário publicado.");
      return true;
    } catch (e) {
      setErroDoCompositor(mensagemDaFalha(e, "publicar"));
      return false;
    }
  }

  async function salvar(c: Comentario, html: string): Promise<boolean> {
    setErroDaEdicao("");
    try {
      const salvo = await servico.editar(colaboradorId, c.id, html);
      setItens((atual) =>
        (atual ?? []).map((x) => (x.id === salvo.id ? salvo : x)),
      );
      setEditando(null);
      avisarExito("Comentário salvo.");
      focarAcoes(c.id);
      return true;
    } catch (e) {
      setErroDaEdicao(mensagemDaFalha(e, "salvar"));
      if ((e as { status?: number }).status === 404) recarregar();
      return false;
    }
  }

  async function confirmarExclusao() {
    if (!excluir) return;
    setExcluindo(true);
    setErroDaExclusao("");
    try {
      await servico.excluir(colaboradorId, excluir.id);
      const restantes = (itens ?? []).filter((x) => x.id !== excluir.id);
      const posicao = (itens ?? []).findIndex((x) => x.id === excluir.id);
      setItens((atual) => (atual ?? []).filter((x) => x.id !== excluir.id));
      setTotal((t) => Math.max(0, t - 1));
      setExcluir(null);
      avisarExito("Comentário excluído.");
      focarAposExcluir(restantes, posicao);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 404) {
        setExcluir(null);
        setAviso("Este comentário não existe mais. A lista foi atualizada.");
        recarregar();
      } else {
        setErroDaExclusao(mensagemDaFalha(e, "excluir"));
      }
    } finally {
      setExcluindo(false);
    }
  }

  async function carregarMais() {
    setCarregandoMais(true);
    setErroDeMais("");
    try {
      const r = await servico.listar(colaboradorId, pagina + 1);
      setItens((atual) => {
        const vistos = new Set((atual ?? []).map((x) => x.id));
        return [...(atual ?? []), ...r.itens.filter((x) => !vistos.has(x.id))];
      });
      setTotal(r.total);
      setPagina(r.pagina);
    } catch (e) {
      setErroDeMais(mensagemDaFalha(e, "carregar"));
    } finally {
      setCarregandoMais(false);
    }
  }

  /**
   * P-03 — o botão que abriu o menu sai com o item: o foco vai às ações do
   * comentário seguinte com ações, senão do anterior, senão ao compositor.
   */
  function focarAposExcluir(restantes: readonly Comentario[], posicao: number) {
    const comAcoes = (c: Comentario) => c.podeEditar || c.podeExcluir;
    const alvo =
      restantes.slice(Math.max(0, posicao)).find(comAcoes) ??
      restantes.slice(0, Math.max(0, posicao)).reverse().find(comAcoes);
    if (alvo) {
      focarAcoes(alvo.id);
      return;
    }
    window.setTimeout(() => {
      secaoRef.current
        ?.querySelector<HTMLElement>(
          ".comentarios__compositor [role='textbox']",
        )
        ?.focus();
    }, 0);
  }

  function focarAcoes(id: string) {
    window.setTimeout(() => {
      listaRef.current
        ?.querySelector<HTMLElement>(`[data-acoes-do-comentario="${id}"]`)
        ?.focus();
    }, 0);
  }

  if (falha === "sem-acesso") {
    return (
      <p className="ficha-ref__em-breve-texto" role="status">
        Os comentários ficam visíveis só para o RH e o DP.
      </p>
    );
  }
  if (falha === "erro") {
    return (
      <div className="comentarios__falha" role="alert">
        <p>Não foi possível carregar os comentários.</p>
        <Button type="button" variant="secondary" onClick={recarregar}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (!itens || !autorAtual) {
    return <Esqueleto rotulo="Carregando os comentários…" linhas={3} />;
  }

  const nome = primeiroNome || "esta pessoa";
  const visibilidade = (
    <span className="comentarios__visibilidade">Só o RH e o DP veem</span>
  );

  return (
    <section ref={secaoRef} className="comentarios" aria-label="Comentários">
      <div className="comentarios__compositor">
        <Avatar autor={autorAtual} />
        <EditorDeComentario
          rotulo="Novo comentário"
          placeholder={`Escreva um comentário sobre ${nome}…`}
          rotuloDoEnvio="Comentar"
          rotuloEnviando="Publicando…"
          bloquearVazio
          limparAoEnviar
          onEnviar={publicar}
          {...(erroDoCompositor ? { erro: erroDoCompositor } : {})}
          aviso={visibilidade}
        />
      </div>

      <AvisoAnimado className="comentarios__aviso" mensagem={aviso} />

      {itens.length === 0 ? (
        <div className="comentarios__vazio">
          <span className="comentarios__vazio-icone" aria-hidden="true">
            <IconeComentario tamanho={22} />
          </span>
          <h2 className="comentarios__vazio-titulo">Nenhum comentário ainda</h2>
          <p className="comentarios__vazio-texto">
            Registre combinados, retornos e observações sobre {nome}. Só o RH e
            o DP veem os comentários.
          </p>
        </div>
      ) : (
        <>
          <p className="ev:sr-only" aria-live="polite">
            {plural(total, "comentário", "comentários")}
          </p>
          <ol ref={listaRef} className="comentarios__lista">
            {itens.map((c) =>
              editando === c.id ? (
                <li
                  key={c.id}
                  className="comentarios__item comentarios__item--edicao"
                >
                  <EditorDeComentario
                    rotulo="Editar comentário"
                    placeholder="Escreva o comentário…"
                    conteudoInicial={c.conteudo}
                    rotuloDoEnvio="Salvar"
                    rotuloEnviando="Salvando…"
                    focarAoAbrir
                    onEnviar={(html) => salvar(c, html)}
                    onCancelar={() => {
                      setEditando(null);
                      setErroDaEdicao("");
                      focarAcoes(c.id);
                    }}
                    {...(erroDaEdicao ? { erro: erroDaEdicao } : {})}
                  />
                </li>
              ) : (
                <li key={c.id} className="comentarios__item">
                  <Avatar autor={c.autor} />
                  <div className="comentarios__corpo">
                    <p className="comentarios__cabecalho">
                      <strong className="comentarios__autor">
                        {c.autor.nome}
                      </strong>
                      <time
                        className="comentarios__quando"
                        dateTime={c.criadoEm}
                      >
                        {formatarInstante(c.criadoEm)}
                      </time>
                      {c.editadoEm ? (
                        <span
                          className="comentarios__editado"
                          title={`Editado em ${formatarInstante(c.editadoEm)}`}
                        >
                          editado
                        </span>
                      ) : null}
                    </p>
                    <ConteudoDoComentario
                      className="comentarios__conteudo"
                      html={c.conteudo}
                    />
                  </div>
                  {c.podeEditar || c.podeExcluir ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="comentarios__menu-botao"
                        data-acoes-do-comentario={c.id}
                        aria-label={`Ações do comentário de ${primeiroNomeOuNome(c.autor.nome)}, ${formatarInstante(c.criadoEm)}`}
                      >
                        <IconeMaisAcoes tamanho={18} />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        {c.podeEditar ? (
                          <DropdownMenuItem
                            icone={<IconeEditar tamanho={16} />}
                            onSelect={() => {
                              setErroDaEdicao("");
                              setEditando(c.id);
                            }}
                          >
                            Editar
                          </DropdownMenuItem>
                        ) : null}
                        {c.podeEditar && c.podeExcluir ? (
                          <DropdownMenuSeparator />
                        ) : null}
                        {c.podeExcluir ? (
                          <DropdownMenuItem
                            className="comentarios__menu-excluir"
                            icone={<IconeRemover tamanho={16} />}
                            onSelect={() => {
                              setErroDaExclusao("");
                              setExcluir(c);
                            }}
                          >
                            Excluir
                          </DropdownMenuItem>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </li>
              ),
            )}
          </ol>
          {itens.length < total ? (
            <div className="comentarios__mais">
              <Button
                type="button"
                variant="secondary"
                onClick={() => void carregarMais()}
                disabled={carregandoMais}
                aria-busy={carregandoMais}
              >
                {carregandoMais ? "Carregando…" : "Mostrar mais comentários"}
              </Button>
              {erroDeMais ? (
                <p className="comentarios__erro" role="alert">
                  {erroDeMais}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      <Dialog
        aberto={excluir !== null}
        titulo="Excluir este comentário?"
        destrutiva
        papel="alertdialog"
        icone={<IconeRemover tamanho={20} />}
        descricao="O comentário sai da ficha e não dá para desfazer."
        bloqueado={excluindo}
        onFechar={() => setExcluir(null)}
        rodape={
          <FormActions>
            <Button
              data-acao-segura
              onClick={() => setExcluir(null)}
              disabled={excluindo}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmarExclusao()}
              disabled={excluindo}
              aria-busy={excluindo}
            >
              {excluindo ? "Excluindo…" : "Excluir"}
            </Button>
          </FormActions>
        }
      >
        {erroDaExclusao ? (
          <p className="comentarios__erro" role="alert">
            {erroDaExclusao}
          </p>
        ) : null}
      </Dialog>
    </section>
  );
}
