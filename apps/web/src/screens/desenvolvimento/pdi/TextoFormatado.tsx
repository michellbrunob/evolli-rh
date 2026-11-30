/**
 * T218 — texto com marcação leve (Markdown simples): negrito (`**x**`),
 * itálico (`_x_`), listas (`- ` e `1. `) e links (`[texto](https://…)`).
 *
 * O servidor guarda o texto como texto — nunca HTML — e recusa link que não
 * seja `http(s)://` ou `mailto:`. Aqui ele é montado em elementos React (sem
 * `innerHTML`): o que não é marcação conhecida aparece como texto, e link de
 * outro protocolo fica só com o rótulo.
 *
 * `EditorDeTexto` é uma caixa de texto com a barra de formatação: os botões
 * aplicam a marcação ao trecho escolhido (ou ao começo da linha, nas listas).
 */
import { useId, useRef, type ReactNode } from "react";
import { IconeLink } from "../../../ui/icones";

const LINK_SEGURO = /^(https?:\/\/[^\s]+|mailto:[^\s@]+@[^\s@]+)$/i;
const TOKENS = /(\*\*[^*]+\*\*|_[^_]+_|\[[^\]]+\]\([^)\s]+\))/g;

function emLinha(texto: string, chave: string): ReactNode[] {
  return texto.split(TOKENS).map((parte, i) => {
    const k = `${chave}-${i}`;
    if (parte.startsWith("**") && parte.endsWith("**") && parte.length > 4)
      return <strong key={k}>{parte.slice(2, -2)}</strong>;
    if (parte.startsWith("_") && parte.endsWith("_") && parte.length > 2)
      return <em key={k}>{parte.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(parte);
    if (link) {
      const [, rotulo = "", alvo = ""] = link;
      return LINK_SEGURO.test(alvo) ? (
        <a key={k} href={alvo} target="_blank" rel="noopener noreferrer">
          {rotulo}
        </a>
      ) : (
        <span key={k}>{rotulo}</span>
      );
    }
    return parte;
  });
}

type Bloco =
  | { tipo: "p"; linhas: string[] }
  | { tipo: "ul"; itens: string[] }
  | { tipo: "ol"; itens: string[] };

function blocos(texto: string): Bloco[] {
  const saida: Bloco[] = [];
  for (const linha of texto.replace(/\r\n?/g, "\n").split("\n")) {
    const ul = /^\s*[-*]\s+(.*)$/.exec(linha);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(linha);
    const ultimo = saida[saida.length - 1];
    if (ul) {
      if (ultimo?.tipo === "ul") ultimo.itens.push(ul[1] ?? "");
      else saida.push({ tipo: "ul", itens: [ul[1] ?? ""] });
    } else if (ol) {
      if (ultimo?.tipo === "ol") ultimo.itens.push(ol[1] ?? "");
      else saida.push({ tipo: "ol", itens: [ol[1] ?? ""] });
    } else if (linha.trim() !== "") {
      saida.push({ tipo: "p", linhas: [linha] });
    }
  }
  return saida;
}

export function TextoFormatado({
  texto,
  vazio,
  className,
}: {
  readonly texto: string | null | undefined;
  readonly vazio?: string;
  readonly className?: string;
}) {
  const classe = className ? `pdi-texto ${className}` : "pdi-texto";
  if (!texto || !texto.trim()) {
    return vazio ? (
      <p className={`${classe} pdi-texto--vazio`}>{vazio}</p>
    ) : null;
  }
  return (
    <div className={classe}>
      {blocos(texto).map((b, i) =>
        b.tipo === "p" ? (
          <p key={i}>{emLinha(b.linhas.join(" "), `p${i}`)}</p>
        ) : b.tipo === "ul" ? (
          <ul key={i}>
            {b.itens.map((it, j) => (
              <li key={j}>{emLinha(it, `u${i}-${j}`)}</li>
            ))}
          </ul>
        ) : (
          <ol key={i}>
            {b.itens.map((it, j) => (
              <li key={j}>{emLinha(it, `o${i}-${j}`)}</li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}

/** O texto sem marcação (para resumos de uma linha). */
export function textoSemMarcacao(texto: string | null | undefined): string {
  if (!texto) return "";
  return texto
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
    .replace(/^\s*([-*]|\d+[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function EditorDeTexto({
  rotulo,
  valor,
  onMudar,
  placeholder,
  maximo,
  id,
  linhas = 4,
  invalido = false,
  descricaoId,
  rotuloOculto = true,
}: {
  readonly rotulo: string;
  readonly valor: string;
  readonly onMudar: (valor: string) => void;
  readonly placeholder?: string;
  readonly maximo?: number;
  readonly id?: string;
  readonly linhas?: number;
  readonly invalido?: boolean;
  readonly descricaoId?: string;
  /** O rótulo só para leitor de tela (o visível fica na linha do formulário). */
  readonly rotuloOculto?: boolean;
}) {
  const base = useId();
  const idCampo = id ?? `${base}-campo`;
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const aplicar = (
    trocar: (
      antes: string,
      sel: string,
      depois: string,
    ) => {
      texto: string;
      inicio: number;
      fim: number;
    },
  ) => {
    const campo = ref.current;
    const ini = campo?.selectionStart ?? valor.length;
    const fim = campo?.selectionEnd ?? valor.length;
    const r = trocar(
      valor.slice(0, ini),
      valor.slice(ini, fim),
      valor.slice(fim),
    );
    onMudar(maximo ? r.texto.slice(0, maximo) : r.texto);
    requestAnimationFrame(() => {
      campo?.focus();
      campo?.setSelectionRange(r.inicio, r.fim);
    });
  };

  const envolver = (marca: string, exemplo: string) =>
    aplicar((antes, sel, depois) => {
      const miolo = sel || exemplo;
      return {
        texto: `${antes}${marca}${miolo}${marca}${depois}`,
        inicio: antes.length + marca.length,
        fim: antes.length + marca.length + miolo.length,
      };
    });

  const prefixar = (marca: string) =>
    aplicar((antes, sel, depois) => {
      const inicioDaLinha = antes.lastIndexOf("\n") + 1;
      const texto = `${antes.slice(0, inicioDaLinha)}${marca}${antes.slice(inicioDaLinha)}${sel}${depois}`;
      const pos = antes.length + marca.length;
      return { texto, inicio: pos, fim: pos + sel.length };
    });

  const link = () =>
    aplicar((antes, sel, depois) => {
      const rotuloDoLink = sel || "texto do link";
      const alvo = "https://";
      const texto = `${antes}[${rotuloDoLink}](${alvo})${depois}`;
      const inicio = antes.length + rotuloDoLink.length + 3;
      return { texto, inicio, fim: inicio + alvo.length };
    });

  return (
    <div
      className={invalido ? "pdi-editor pdi-editor--invalido" : "pdi-editor"}
    >
      <label
        htmlFor={idCampo}
        className={rotuloOculto ? "pdi-so-leitor" : "pdi-editor__rotulo"}
      >
        {rotulo}
      </label>
      <div
        className="pdi-editor__barra"
        role="toolbar"
        aria-label={`Formatação: ${rotulo}`}
      >
        <button
          type="button"
          className="pdi-editor__botao"
          aria-label="Negrito"
          onClick={() => envolver("**", "texto")}
        >
          <b aria-hidden="true">B</b>
        </button>
        <button
          type="button"
          className="pdi-editor__botao"
          aria-label="Itálico"
          onClick={() => envolver("_", "texto")}
        >
          <i aria-hidden="true">I</i>
        </button>
        <span className="pdi-editor__divisor" aria-hidden="true" />
        <button
          type="button"
          className="pdi-editor__botao"
          aria-label="Lista com marcadores"
          onClick={() => prefixar("- ")}
        >
          <span aria-hidden="true">•≡</span>
        </button>
        <button
          type="button"
          className="pdi-editor__botao"
          aria-label="Lista numerada"
          onClick={() => prefixar("1. ")}
        >
          <span aria-hidden="true">1≡</span>
        </button>
        <span className="pdi-editor__divisor" aria-hidden="true" />
        <button
          type="button"
          className="pdi-editor__botao"
          aria-label="Link"
          onClick={link}
        >
          <IconeLink tamanho={14} />
        </button>
      </div>
      <textarea
        ref={ref}
        id={idCampo}
        className="pdi-editor__campo"
        rows={linhas}
        value={valor}
        placeholder={placeholder}
        maxLength={maximo}
        aria-invalid={invalido || undefined}
        aria-describedby={descricaoId}
        onChange={(e) => onMudar(e.target.value)}
      />
    </div>
  );
}
