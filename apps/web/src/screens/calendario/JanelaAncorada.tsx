/**
 * T234 (R-10, R-13) — janela ancorada: a criação rápida e o detalhe do
 * evento abrem ao lado de onde se clicou (a célula do Mês, a linha da Lista,
 * o evento do Dia). Não é modal: o calendário segue à vista.
 *
 * - posição: ao lado do retângulo de origem (à direita, ou à esquerda quando
 *   falta espaço), presa à área visível; no celular, vira uma folha no pé da
 *   tela (CSS);
 * - foco: entra no `[data-foco-inicial]` (ou no título) e fica preso dentro;
 *   Escape fecha e devolve o foco a quem abriu;
 * - clique fora fecha (menos dentro de outra janela aberta por esta).
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { IconButton } from "../../ui";
import { IconeFechar } from "../../ui/icones";

export interface OrigemDaJanela {
  /** O retângulo de onde se clicou, guardado na hora do clique. */
  readonly retangulo: DOMRect | null;
  /** Quem recebe o foco de volta ao fechar (se ainda estiver na página). */
  readonly elemento: HTMLElement | null;
}

/** A origem a partir de um elemento clicado. */
export function origemDe(elemento: HTMLElement | null): OrigemDaJanela {
  return {
    retangulo: elemento?.getBoundingClientRect() ?? null,
    elemento,
  };
}

export interface JanelaAncoradaProps {
  readonly origem: OrigemDaJanela;
  readonly titulo: string;
  /** Título visível (padrão: o `titulo`). */
  readonly cabecalho?: ReactNode;
  readonly onFechar: () => void;
  readonly children: ReactNode;
  readonly rodape?: ReactNode;
  readonly className?: string;
}

const LARGURA = 360;
const MARGEM = 12;

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function posicao(retangulo: DOMRect | null): CSSProperties {
  const largura = window.innerWidth;
  const altura = window.innerHeight;
  if (retangulo === null) {
    return {
      "--ancorada-x": `${Math.max(MARGEM, (largura - LARGURA) / 2)}px`,
      "--ancorada-y": `${Math.round(altura * 0.15)}px`,
    } as CSSProperties;
  }
  const cabeADireita = retangulo.right + MARGEM + LARGURA <= largura - MARGEM;
  const x = cabeADireita
    ? retangulo.right + MARGEM
    : Math.max(MARGEM, retangulo.left - MARGEM - LARGURA);
  const y = Math.min(Math.max(MARGEM, retangulo.top), altura * 0.4);
  return {
    "--ancorada-x": `${Math.round(x)}px`,
    "--ancorada-y": `${Math.round(y)}px`,
  } as CSSProperties;
}

let contador = 0;

export function JanelaAncorada({
  origem,
  titulo,
  cabecalho,
  onFechar,
  children,
  rodape,
  className,
}: JanelaAncoradaProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [idDoTitulo] = useState(() => `calendario-ancorada-${++contador}`);
  const [estilo] = useState(() => posicao(origem.retangulo));
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;

  const fechar = () => {
    fecharRef.current();
    const volta = origem.elemento;
    if (volta && volta.isConnected) volta.focus();
  };
  const fecharComFoco = useRef(fechar);
  fecharComFoco.current = fechar;

  useLayoutEffect(() => {
    const raiz = ref.current;
    if (!raiz) return;
    const alvo =
      raiz.querySelector<HTMLElement>("[data-foco-inicial]") ??
      raiz.querySelector<HTMLElement>(`#${idDoTitulo}`);
    alvo?.focus();
  }, [idDoTitulo]);

  useEffect(() => {
    const aoClicar = (ev: PointerEvent) => {
      const alvo = ev.target as Node | null;
      const raiz = ref.current;
      if (!raiz || !alvo || raiz.contains(alvo)) return;
      // Outra janela por cima (aberta daqui) não fecha esta.
      if (
        alvo instanceof Element &&
        alvo.closest('[role="dialog"], [role="alertdialog"], [role="listbox"]')
      ) {
        return;
      }
      fecharRef.current();
    };
    document.addEventListener("pointerdown", aoClicar);
    return () => document.removeEventListener("pointerdown", aoClicar);
  }, []);

  const aoTeclar = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === "Escape" && !ev.defaultPrevented) {
      ev.stopPropagation();
      fecharComFoco.current();
      return;
    }
    if (ev.key !== "Tab") return;
    const focaveis = [
      ...(ref.current?.querySelectorAll<HTMLElement>(FOCAVEIS) ?? []),
    ];
    if (focaveis.length === 0) return;
    const primeiro = focaveis[0]!;
    const ultimo = focaveis.at(-1)!;
    if (ev.shiftKey && document.activeElement === primeiro) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && document.activeElement === ultimo) {
      ev.preventDefault();
      primeiro.focus();
    }
  };

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-labelledby={idDoTitulo}
      className={`calendario-ancorada${className ? ` ${className}` : ""}`}
      style={estilo}
      onKeyDown={aoTeclar}
    >
      <div className="calendario-ancorada__topo">
        <h2
          id={idDoTitulo}
          tabIndex={-1}
          className="calendario-ancorada__titulo"
        >
          {cabecalho ?? titulo}
        </h2>
        <IconButton
          label="Fechar"
          variant="subtle"
          icon={<IconeFechar tamanho={16} />}
          onClick={() => fecharComFoco.current()}
        />
      </div>
      <div className="calendario-ancorada__corpo">{children}</div>
      {rodape ? (
        <div className="calendario-ancorada__rodape">{rodape}</div>
      ) : null}
    </div>,
    document.body,
  );
}
