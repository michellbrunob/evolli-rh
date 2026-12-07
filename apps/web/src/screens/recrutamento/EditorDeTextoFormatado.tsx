/**
 * T232 — Editor da descrição da vaga: negrito, itálico, sublinhado,
 * marcadores e lista numerada. O valor é o texto com marcas de
 * `textoFormatado.ts`; o HTML só existe dentro do editor.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  htmlDoEditor,
  lerTextoFormatado,
  textoDoEditor,
  type Trecho,
} from "./textoFormatado";
import "./TextoFormatado.css";

type Comando =
  "bold" | "italic" | "underline" | "insertUnorderedList" | "insertOrderedList";

const BOTOES: readonly {
  comando: Comando;
  rotulo: string;
  simbolo: ReactNode;
  atalho?: string;
}[] = [
  { comando: "bold", rotulo: "Negrito", simbolo: <b>B</b>, atalho: "Ctrl+B" },
  { comando: "italic", rotulo: "Itálico", simbolo: <i>I</i>, atalho: "Ctrl+I" },
  {
    comando: "underline",
    rotulo: "Sublinhado",
    simbolo: <u>U</u>,
    atalho: "Ctrl+U",
  },
  {
    comando: "insertUnorderedList",
    rotulo: "Lista com marcadores",
    simbolo: "•",
  },
  { comando: "insertOrderedList", rotulo: "Lista numerada", simbolo: "1." },
];

export function EditorDeTextoFormatado({
  id,
  valor,
  onMudar,
  placeholder,
  invalido,
  descritoPor,
}: {
  readonly id: string;
  readonly valor: string;
  readonly onMudar: (texto: string) => void;
  readonly placeholder?: string | undefined;
  readonly invalido?: boolean;
  readonly descritoPor?: string | undefined;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const ultimo = useRef<string | null>(null);
  const [ativos, setAtivos] = useState<ReadonlySet<Comando>>(new Set());
  const [vazio, setVazio] = useState(!valor.trim());

  // Abre o valor no editor; o que a própria pessoa digitou não volta.
  useEffect(() => {
    const el = editor.current;
    if (!el || valor === ultimo.current) return;
    el.innerHTML = htmlDoEditor(valor);
    ultimo.current = valor;
    setVazio(!valor.trim());
  }, [valor]);

  const lerEstado = () => {
    if (typeof document.queryCommandState !== "function") return;
    const sel = document.getSelection();
    if (!sel || !editor.current?.contains(sel.anchorNode)) return;
    const novos = new Set<Comando>();
    for (const b of BOTOES) {
      try {
        if (document.queryCommandState(b.comando)) novos.add(b.comando);
      } catch {
        /* navegador sem suporte: sem destaque */
      }
    }
    setAtivos(novos);
  };

  useEffect(() => {
    document.addEventListener("selectionchange", lerEstado);
    return () => document.removeEventListener("selectionchange", lerEstado);
  }, []);

  const emitir = () => {
    const el = editor.current;
    if (!el) return;
    const texto = textoDoEditor(el);
    ultimo.current = texto;
    setVazio(!texto.trim());
    onMudar(texto);
  };

  const aplicar = (comando: Comando) => {
    editor.current?.focus();
    if (typeof document.execCommand === "function") {
      document.execCommand("styleWithCSS", false, "false");
      document.execCommand(comando);
    }
    emitir();
    lerEstado();
  };

  return (
    <div
      className="recrut-editor"
      data-invalido={invalido ? "true" : undefined}
    >
      <div
        className="recrut-editor__barra"
        role="toolbar"
        aria-label="Formatação da descrição"
        aria-controls={id}
      >
        {BOTOES.map((b, i) => (
          <span key={b.comando} className="recrut-editor__grupo">
            {i === 3 ? (
              <span className="recrut-editor__divisor" aria-hidden="true" />
            ) : null}
            <button
              type="button"
              className="recrut-editor__botao"
              aria-label={b.rotulo}
              title={b.atalho ? `${b.rotulo} (${b.atalho})` : b.rotulo}
              aria-pressed={ativos.has(b.comando)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => aplicar(b.comando)}
            >
              {b.simbolo}
            </button>
          </span>
        ))}
      </div>
      <div
        ref={editor}
        id={id}
        className="recrut-editor__area"
        role="textbox"
        aria-multiline="true"
        aria-invalid={invalido ? true : undefined}
        aria-describedby={descritoPor}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        data-vazio={vazio ? "true" : undefined}
        onInput={emitir}
        onBlur={emitir}
        onPaste={(e) => {
          // Colar entra como texto: a formatação vem só da barra.
          e.preventDefault();
          const texto = e.clipboardData.getData("text/plain");
          if (typeof document.execCommand === "function") {
            document.execCommand("insertText", false, texto);
          }
          emitir();
        }}
      />
    </div>
  );
}

function Trechos({ trechos }: { readonly trechos: readonly Trecho[] }) {
  return (
    <>
      {trechos.map((t, i) => {
        let no: ReactNode = t.texto;
        if (t.sublinhado) no = <u>{no}</u>;
        if (t.italico) no = <em>{no}</em>;
        if (t.negrito) no = <strong>{no}</strong>;
        return <span key={i}>{no}</span>;
      })}
    </>
  );
}

/** Desenha o texto formatado com elementos React, sem HTML injetado. */
export function TextoFormatado({
  texto,
  className,
}: {
  readonly texto: string;
  readonly className?: string;
}) {
  return (
    <div
      className={["recrut-texto-formatado", className]
        .filter(Boolean)
        .join(" ")}
    >
      {lerTextoFormatado(texto).map((b, i) =>
        b.tipo === "paragrafo" ? (
          <p key={i}>
            <Trechos trechos={b.trechos} />
          </p>
        ) : b.tipo === "marcadores" ? (
          <ul key={i}>
            {b.itens.map((item, j) => (
              <li key={j}>
                <Trechos trechos={item} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i}>
            {b.itens.map((item, j) => (
              <li key={j}>
                <Trechos trechos={item} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
