/**
 * T222 — R-13/R-14: o campo de texto rico da 1:1 (comentários e nota
 * privada). O mesmo editor mínimo dos comentários da ficha (T219): sem
 * dependência, `contentEditable`, colar entra como texto simples e o link
 * é pedido numa janela própria (http, https ou e-mail). Aqui ele é um
 * CAMPO: avisa cada mudança (`onMudar`) e ganha as listas. O servidor
 * limpa o HTML de novo pela lista branca.
 */
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type ReactNode,
} from "react";
import { FormActions } from "../../../components";
import { Button, Dialog, Input } from "../../../ui";
import {
  IconeItalico,
  IconeLink,
  IconeListaMarcadores,
  IconeListaNumerada,
  IconeNegrito,
} from "../../../ui/icones";
import { normalizarEndereco } from "../../pessoas/ficha/comentarios/EditorDeComentario";
import {
  preencherEditor,
  textoDoEditor,
} from "../../pessoas/ficha/comentarios/conteudoSeguro";
import "../../pessoas/ficha/comentarios/AbaComentarios.css";

type Comando = "bold" | "italic" | "insertUnorderedList" | "insertOrderedList";

function comandoDoNavegador(nome: string, valor?: string): boolean {
  try {
    if (typeof document.execCommand !== "function") return false;
    return document.execCommand(nome, false, valor);
  } catch {
    return false;
  }
}

/** O HTML do campo, ou "" quando não há texto visível. */
export function htmlDoCampo(editor: HTMLElement | null): string {
  if (!editor) return "";
  return textoDoEditor(editor).trim() === "" ? "" : editor.innerHTML;
}

export function CampoDeTextoRico({
  rotulo,
  placeholder,
  valorInicial,
  onMudar,
  desabilitado = false,
  descricao,
}: {
  readonly rotulo: string;
  readonly placeholder: string;
  /** HTML já limpo; entra nó a nó (nunca `innerHTML`). */
  readonly valorInicial?: string | null;
  readonly onMudar: (html: string) => void;
  readonly desabilitado?: boolean;
  readonly descricao?: ReactNode;
}) {
  const base = useId();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const linkRef = useRef<HTMLInputElement | null>(null);
  const selecaoDoLink = useRef<Range | null>(null);
  const [vazio, setVazio] = useState(true);
  const [linkAberto, setLinkAberto] = useState(false);
  const [endereco, setEndereco] = useState("");
  const [erroDoLink, setErroDoLink] = useState("");

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    comandoDoNavegador("defaultParagraphSeparator", "p");
    if (valorInicial) preencherEditor(editor, valorInicial, true);
    setVazio(textoDoEditor(editor).trim() === "");
    // Só ao montar: o campo é a fonte do valor daí em diante.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function mudou() {
    const editor = editorRef.current;
    setVazio(textoDoEditor(editor).trim() === "");
    onMudar(htmlDoCampo(editor));
  }

  function aplicar(c: Comando) {
    editorRef.current?.focus();
    comandoDoNavegador(c);
    mudou();
  }

  function abrirLink() {
    const editor = editorRef.current;
    const sel = window.getSelection();
    const r = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    selecaoDoLink.current =
      r && editor?.contains(r.commonAncestorContainer) ? r.cloneRange() : null;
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
    setLinkAberto(false);
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const r = selecaoDoLink.current;
    if (r && !r.collapsed) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      if (!comandoDoNavegador("createLink", href)) {
        const a = document.createElement("a");
        a.setAttribute("href", href);
        a.appendChild(r.extractContents());
        r.insertNode(a);
      }
    } else {
      const a = document.createElement("a");
      a.setAttribute("href", href);
      a.textContent = href;
      editor.appendChild(a);
    }
    mudou();
  }

  function aoColar(e: ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const t = e.clipboardData.getData("text/plain");
    if (!t) return;
    if (!comandoDoNavegador("insertText", t)) {
      editorRef.current?.append(document.createTextNode(t));
    }
    mudou();
  }

  const botoes: { comando: Comando; rotulo: string; icone: ReactNode }[] = [
    {
      comando: "bold",
      rotulo: "Negrito",
      icone: <IconeNegrito tamanho={18} />,
    },
    {
      comando: "italic",
      rotulo: "Itálico",
      icone: <IconeItalico tamanho={18} />,
    },
    {
      comando: "insertUnorderedList",
      rotulo: "Lista com marcadores",
      icone: <IconeListaMarcadores tamanho={18} />,
    },
    {
      comando: "insertOrderedList",
      rotulo: "Lista numerada",
      icone: <IconeListaNumerada tamanho={18} />,
    },
  ];
  const idDescricao = `${base}-descricao`;

  return (
    <div className="comentarios__editor-bloco">
      <span className="pdi-rotulo" aria-hidden="true">
        {rotulo}
      </span>
      <div className="comentarios__caixa">
        <div className="comentarios__area">
          <div
            ref={editorRef}
            className="comentarios__editor"
            contentEditable={!desabilitado}
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label={rotulo}
            {...(descricao ? { "aria-describedby": idDescricao } : {})}
            onInput={mudou}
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
            aria-label={`Formatação: ${rotulo}`}
          >
            {botoes.map((b) => (
              <button
                key={b.comando}
                type="button"
                className="comentarios__ferramenta"
                aria-label={b.rotulo}
                title={b.rotulo}
                disabled={desabilitado}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => aplicar(b.comando)}
              >
                {b.icone}
              </button>
            ))}
            <button
              type="button"
              className="comentarios__ferramenta"
              aria-label="Inserir link"
              title="Inserir link"
              disabled={desabilitado}
              onMouseDown={(e) => e.preventDefault()}
              onClick={abrirLink}
            >
              <IconeLink tamanho={18} />
            </button>
          </div>
        </div>
      </div>
      {descricao ? (
        <p id={idDescricao} className="comentarios__visibilidade">
          {descricao}
        </p>
      ) : null}
      <Dialog
        aberto={linkAberto}
        titulo="Inserir link"
        descricao="O link abre em uma nova aba."
        onFechar={() => setLinkAberto(false)}
        focoInicialRef={linkRef}
        rodape={
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setLinkAberto(false)}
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
            onChange={(e) => {
              setEndereco(e.target.value);
              setErroDoLink("");
            }}
          />
          {erroDoLink ? (
            <p className="comentarios__erro" role="alert">
              {erroDoLink}
            </p>
          ) : null}
        </form>
      </Dialog>
    </div>
  );
}
