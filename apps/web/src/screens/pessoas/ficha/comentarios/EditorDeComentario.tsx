/**
 * T219 — editor de texto rico mínimo do comentário (decisão T1, sem
 * dependência): `contentEditable` com negrito, itálico, sublinhado e link.
 *
 * - Os comandos usam o editor do navegador (`execCommand`); onde ele não
 *   existe, uma alternativa pela seleção faz o mesmo (e os testes usam).
 * - Colar entra como texto simples: nada de estilo ou HTML de fora.
 * - O link é pedido numa janela própria (nunca o aviso nativo), com o
 *   endereço conferido (http, https ou mailto).
 * - Ctrl+Enter (ou Cmd+Enter) envia; Esc cancela quando há `onCancelar`.
 * - O servidor limpa o HTML de novo; o que vem dele entra aqui nó a nó.
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { FormActions } from "../../../../components";
import { Button, Dialog, Input } from "../../../../ui";
import {
  IconeItalico,
  IconeLink,
  IconeNegrito,
  IconeSublinhado,
} from "../../../../ui/icones";
import { useEdicaoEmAndamento } from "../../../../app/edicoesPendentes";
import { LIMITE_DO_COMENTARIO } from "../../../../api/comentariosClient";
import {
  enderecoDeLinkSeguro,
  preencherEditor,
  textoDoEditor,
} from "./conteudoSeguro";

type Formato = "bold" | "italic" | "underline";

const TAG_DO_FORMATO: Readonly<Record<Formato, string>> = {
  bold: "strong",
  italic: "em",
  underline: "u",
};

/** Contador aparece a partir de 90% do limite. */
const AVISO_DO_LIMITE = Math.floor(LIMITE_DO_COMENTARIO * 0.9);

const FORMATO_DE_NUMERO = new Intl.NumberFormat("pt-BR");
const numero = (n: number) => FORMATO_DE_NUMERO.format(n);

function comandoDoNavegador(nome: string, valor?: string): boolean {
  try {
    if (typeof document.execCommand !== "function") return false;
    return document.execCommand(nome, false, valor);
  } catch {
    return false;
  }
}

/** A seleção atual, se estiver dentro do editor. */
function selecaoDentro(editor: HTMLElement): Range | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const r = sel.getRangeAt(0);
  return editor.contains(r.commonAncestorContainer) ? r : null;
}

function restaurar(range: Range): void {
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/** Alternativa sem `execCommand`: envolve a seleção na tag. */
function envolver(range: Range, el: HTMLElement): void {
  el.appendChild(range.extractContents());
  range.insertNode(el);
  range.selectNodeContents(el);
  restaurar(range);
}

/** O endereço digitado, completado com https:// quando falta o esquema. */
export function normalizarEndereco(digitado: string): string | null {
  const t = digitado.trim();
  if (!t) return null;
  const comEsquema = /^[a-z][a-z0-9+.-]*:/i.test(t)
    ? t
    : t.includes("@") && !t.includes("/")
      ? `mailto:${t}`
      : `https://${t}`;
  return enderecoDeLinkSeguro(comEsquema);
}

export interface EditorDeComentarioProps {
  /** Nome acessível da caixa ("Novo comentário", "Editar comentário"). */
  readonly rotulo: string;
  readonly placeholder: string;
  /** HTML inicial (edição); já limpo, entra nó a nó. */
  readonly conteudoInicial?: string;
  readonly rotuloDoEnvio: string;
  readonly rotuloEnviando: string;
  /** Envia o HTML; devolve `true` quando gravou (o compositor se limpa). */
  readonly onEnviar: (html: string) => Promise<boolean>;
  readonly onCancelar?: () => void;
  /** Compositor: Comentar desabilitado com o editor vazio (R-10). */
  readonly bloquearVazio?: boolean;
  readonly limparAoEnviar?: boolean;
  readonly focarAoAbrir?: boolean;
  /** Erro vindo do servidor, ligado à caixa. */
  readonly erro?: string;
  /** À esquerda do botão de envio (ex.: quem vê o comentário). */
  readonly aviso?: ReactNode;
}

export function EditorDeComentario({
  rotulo,
  placeholder,
  conteudoInicial,
  rotuloDoEnvio,
  rotuloEnviando,
  onEnviar,
  onCancelar,
  bloquearVazio = false,
  limparAoEnviar = false,
  focarAoAbrir = false,
  erro,
  aviso,
}: EditorDeComentarioProps) {
  const base = useId();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const linkRef = useRef<HTMLInputElement | null>(null);
  const selecaoDoLink = useRef<Range | null>(null);
  const [texto, setTexto] = useState("");
  const [alterado, setAlterado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  /** P-01 — gravou e limpou: o foco volta quando o editor reabilitar. */
  const focarAposEnviar = useRef(false);
  const [erroLocal, setErroLocal] = useState("");
  const [ativos, setAtivos] = useState<Record<Formato, boolean>>({
    bold: false,
    italic: false,
    underline: false,
  });
  const [linkAberto, setLinkAberto] = useState(false);
  const [endereco, setEndereco] = useState("");
  const [erroDoLink, setErroDoLink] = useState("");

  const vazio = texto.trim() === "";
  const tamanho = [...texto.trim()].length;
  const passou = tamanho > LIMITE_DO_COMENTARIO;
  const mensagem = erroLocal || erro || "";

  useEdicaoEmAndamento("Comentário", {
    pendente: alterado && !vazio,
    salvando: enviando,
  });

  const atualizar = useCallback(() => {
    setTexto(textoDoEditor(editorRef.current));
    setAlterado(true);
    setErroLocal("");
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    // Enter cria parágrafo (`<p>`), não `<div>`.
    comandoDoNavegador("defaultParagraphSeparator", "p");
    if (conteudoInicial) preencherEditor(editor, conteudoInicial);
    setTexto(textoDoEditor(editor));
    if (focarAoAbrir) {
      editor.focus();
      // Cursor no fim do texto.
      const r = document.createRange();
      r.selectNodeContents(editor);
      r.collapse(false);
      restaurar(r);
    }
    // Só ao montar: a edição recomeça do conteúdo gravado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Estado dos botões (pressionado) conforme a seleção.
  useEffect(() => {
    const aoMudar = () => {
      const editor = editorRef.current;
      if (!editor || !selecaoDentro(editor)) return;
      try {
        setAtivos({
          bold: document.queryCommandState?.("bold") ?? false,
          italic: document.queryCommandState?.("italic") ?? false,
          underline: document.queryCommandState?.("underline") ?? false,
        });
      } catch {
        // Navegador sem o estado dos comandos: os botões ficam neutros.
      }
    };
    document.addEventListener("selectionchange", aoMudar);
    return () => document.removeEventListener("selectionchange", aoMudar);
  }, []);

  function formatar(formato: Formato) {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    if (!comandoDoNavegador(formato)) {
      const r = selecaoDentro(editor);
      if (r && !r.collapsed) {
        envolver(r, document.createElement(TAG_DO_FORMATO[formato]));
      }
    }
    atualizar();
  }

  function abrirLink() {
    const editor = editorRef.current;
    if (!editor) return;
    const r = selecaoDentro(editor);
    selecaoDoLink.current = r ? r.cloneRange() : null;
    setEndereco("");
    setErroDoLink("");
    setLinkAberto(true);
  }

  function inserirLink() {
    const href = normalizarEndereco(endereco);
    if (!href) {
      setErroDoLink(
        "Informe um endereço que comece com http://, https:// ou um e-mail.",
      );
      return;
    }
    const editor = editorRef.current;
    setLinkAberto(false);
    if (!editor) return;
    editor.focus();
    let r = selecaoDoLink.current;
    if (!r) {
      r = document.createRange();
      r.selectNodeContents(editor);
      r.collapse(false);
    }
    restaurar(r);
    const ok = r.collapsed ? false : comandoDoNavegador("createLink", href);
    if (!ok) {
      const a = document.createElement("a");
      a.setAttribute("href", href);
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer");
      if (r.collapsed) {
        a.textContent = href;
        r.insertNode(a);
        r.setStartAfter(a);
        r.collapse(true);
        restaurar(r);
      } else {
        envolver(r, a);
      }
    }
    atualizar();
  }

  async function enviar() {
    if (enviando) return;
    const editor = editorRef.current;
    if (!editor) return;
    const atual = textoDoEditor(editor);
    if (atual.trim() === "") {
      setErroLocal(
        onCancelar
          ? "Escreva o comentário antes de salvar."
          : "Escreva o comentário antes de publicar.",
      );
      editor.focus();
      return;
    }
    if ([...atual.trim()].length > LIMITE_DO_COMENTARIO) {
      setErroLocal(
        `O comentário passou do limite de ${numero(LIMITE_DO_COMENTARIO)} caracteres.`,
      );
      editor.focus();
      return;
    }
    setEnviando(true);
    try {
      const gravou = await onEnviar(editor.innerHTML);
      if (gravou && limparAoEnviar && editorRef.current) {
        editorRef.current.replaceChildren();
        setTexto("");
        setAlterado(false);
        // Ainda com `contentEditable=false` aqui: o foco fica para o efeito
        // que roda quando `enviando` volta a false.
        focarAposEnviar.current = true;
      }
    } finally {
      setEnviando(false);
    }
  }

  useEffect(() => {
    if (enviando || !focarAposEnviar.current) return;
    focarAposEnviar.current = false;
    editorRef.current?.focus();
  }, [enviando]);

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void enviar();
      return;
    }
    if (e.key === "Escape" && onCancelar) {
      e.preventDefault();
      onCancelar();
    }
  }

  function aoColar(e: ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const t = e.clipboardData.getData("text/plain");
    if (!t) return;
    if (!comandoDoNavegador("insertText", t)) {
      const editor = editorRef.current;
      const r = editor ? selecaoDentro(editor) : null;
      if (r) {
        r.deleteContents();
        const no = document.createTextNode(t);
        r.insertNode(no);
        r.setStartAfter(no);
        r.collapse(true);
        restaurar(r);
      }
    }
    atualizar();
  }

  const idErro = `${base}-erro`;
  const idContador = `${base}-contador`;
  const mostrarContador = tamanho >= AVISO_DO_LIMITE;
  const descricao = [mensagem ? idErro : "", mostrarContador ? idContador : ""]
    .filter(Boolean)
    .join(" ");

  const botoes: { formato: Formato; rotulo: string; icone: ReactNode }[] = [
    {
      formato: "bold",
      rotulo: "Negrito (Ctrl+B)",
      icone: <IconeNegrito tamanho={18} />,
    },
    {
      formato: "italic",
      rotulo: "Itálico (Ctrl+I)",
      icone: <IconeItalico tamanho={18} />,
    },
    {
      formato: "underline",
      rotulo: "Sublinhado (Ctrl+U)",
      icone: <IconeSublinhado tamanho={18} />,
    },
  ];

  return (
    <div className="comentarios__editor-bloco">
      <div
        className={
          mensagem || passou
            ? "comentarios__caixa comentarios__caixa--erro"
            : "comentarios__caixa"
        }
      >
        <div className="comentarios__area">
          <div
            ref={editorRef}
            className="comentarios__editor"
            contentEditable={!enviando}
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label={rotulo}
            aria-invalid={mensagem || passou ? true : undefined}
            {...(descricao ? { "aria-describedby": descricao } : {})}
            onInput={atualizar}
            onKeyDown={aoTeclar}
            onPaste={aoColar}
          />
          {vazio ? (
            <span className="comentarios__placeholder" aria-hidden="true">
              {placeholder}
            </span>
          ) : null}
        </div>
        <div className="comentarios__rodape">
          <div
            className="comentarios__ferramentas"
            role="toolbar"
            aria-label="Formatação"
          >
            {botoes.map((b) => (
              <button
                key={b.formato}
                type="button"
                className="comentarios__ferramenta"
                aria-label={b.rotulo}
                title={b.rotulo}
                aria-pressed={ativos[b.formato]}
                disabled={enviando}
                // Mantém a seleção no editor ao clicar.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => formatar(b.formato)}
              >
                {b.icone}
              </button>
            ))}
            <button
              type="button"
              className="comentarios__ferramenta"
              aria-label="Inserir link"
              title="Inserir link"
              disabled={enviando}
              onMouseDown={(e) => e.preventDefault()}
              onClick={abrirLink}
            >
              <IconeLink tamanho={18} />
            </button>
          </div>
          <div className="comentarios__acoes">
            {aviso}
            {onCancelar ? (
              <Button
                type="button"
                variant="secondary"
                onClick={onCancelar}
                disabled={enviando}
              >
                Cancelar
              </Button>
            ) : null}
            <Button
              type="button"
              variant="primary"
              onClick={() => void enviar()}
              disabled={enviando || passou || (bloquearVazio && vazio)}
            >
              {enviando ? rotuloEnviando : rotuloDoEnvio}
            </Button>
          </div>
        </div>
      </div>
      {mostrarContador ? (
        <p
          id={idContador}
          className={
            passou
              ? "comentarios__contador comentarios__contador--passou"
              : "comentarios__contador"
          }
        >
          {numero(tamanho)} de {numero(LIMITE_DO_COMENTARIO)} caracteres
        </p>
      ) : null}
      {mensagem ? (
        <p id={idErro} className="comentarios__erro" role="alert">
          {mensagem}
        </p>
      ) : null}

      <Dialog
        aberto={linkAberto}
        titulo="Inserir link"
        descricao="O link abre em uma nova aba."
        onFechar={() => {
          setLinkAberto(false);
          editorRef.current?.focus();
        }}
        focoInicialRef={linkRef}
        rodape={
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setLinkAberto(false);
                editorRef.current?.focus();
              }}
            >
              Cancelar
            </Button>
            <Button type="button" variant="primary" onClick={inserirLink}>
              Inserir link
            </Button>
          </FormActions>
        }
      >
        <form
          className="comentarios__link-form"
          onSubmit={(e) => {
            e.preventDefault();
            inserirLink();
          }}
        >
          <label className="comentarios__link-rotulo" htmlFor={`${base}-link`}>
            Endereço
          </label>
          <Input
            ref={linkRef}
            id={`${base}-link`}
            type="text"
            inputMode="url"
            autoComplete="off"
            placeholder="https://"
            value={endereco}
            aria-invalid={erroDoLink ? true : undefined}
            {...(erroDoLink ? { "aria-describedby": `${base}-link-erro` } : {})}
            onChange={(e) => {
              setEndereco(e.target.value);
              setErroDoLink("");
            }}
          />
          {erroDoLink ? (
            <p
              id={`${base}-link-erro`}
              className="comentarios__erro"
              role="alert"
            >
              {erroDoLink}
            </p>
          ) : null}
        </form>
      </Dialog>
    </div>
  );
}
