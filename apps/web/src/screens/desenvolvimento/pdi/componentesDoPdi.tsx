/**
 * T218 — peças visuais do PDI usadas pela aba da ficha, pelo assistente e
 * pela página: anel e barra de progresso, avatar com iniciais, selo do
 * estado e o dado rotulado. Cores e medidas só pelos tokens (`Pdi.css`).
 */
import { useId, type ComponentProps, type ReactNode } from "react";
import { StatusBadge } from "../../../components/StatusBadge";
import { DropdownMenuItem } from "../../../ui/DropdownMenu";
import { IconeAvancar } from "../../../ui/icones";
import type { EstadoPdi } from "../../../api/pdiClient";
import { iniciais, ROTULO_DO_ESTADO, VARIANTE_DO_ESTADO } from "./regrasDoPdi";
import "./Pdi.css";

/** Anel de progresso (0–100). O número fica no centro, ou embaixo. */
export function AnelDeProgresso({
  valor,
  tamanho = 56,
  espessura = 5,
  rotulo,
  children,
}: {
  readonly valor: number;
  readonly tamanho?: number;
  readonly espessura?: number;
  /** Nome acessível ("Progresso do PDI"). */
  readonly rotulo: string;
  readonly children?: ReactNode;
}) {
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  const raio = (tamanho - espessura) / 2;
  const volta = 2 * Math.PI * raio;
  return (
    <span
      className="pdi-anel"
      style={{ width: tamanho, height: tamanho }}
      role="img"
      aria-label={`${rotulo}: ${v}%`}
    >
      <svg
        width={tamanho}
        height={tamanho}
        viewBox={`0 0 ${tamanho} ${tamanho}`}
        aria-hidden="true"
      >
        <circle
          className="pdi-anel__fundo"
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={raio}
          strokeWidth={espessura}
          fill="none"
        />
        <circle
          className="pdi-anel__valor"
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={raio}
          strokeWidth={espessura}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={volta}
          strokeDashoffset={volta * (1 - v / 100)}
          transform={`rotate(-90 ${tamanho / 2} ${tamanho / 2})`}
        />
      </svg>
      <span className="pdi-anel__miolo" aria-hidden="true">
        {children ?? `${v}%`}
      </span>
    </span>
  );
}

/** Barra fina de progresso com o % ao lado (opcional). */
export function BarraDeProgresso({
  valor,
  rotulo,
  mostrarValor = true,
  largura,
}: {
  readonly valor: number;
  readonly rotulo: string;
  readonly mostrarValor?: boolean;
  readonly largura?: number;
}) {
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  return (
    <span className="pdi-barra">
      <span
        className="pdi-barra__trilho"
        role="progressbar"
        aria-label={rotulo}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        style={largura ? { width: largura } : undefined}
      >
        <span className="pdi-barra__valor" style={{ width: `${v}%` }} />
      </span>
      {mostrarValor ? <span className="pdi-barra__numero">{v}%</span> : null}
    </span>
  );
}

export function Avatar({
  nome,
  tamanho = "md",
}: {
  readonly nome: string;
  readonly tamanho?: "sm" | "md" | "lg";
}) {
  return (
    <span className={`pdi-avatar pdi-avatar--${tamanho}`} aria-hidden="true">
      {iniciais(nome)}
    </span>
  );
}

export function SeloDoEstado({
  estado,
  arquivado = false,
}: {
  readonly estado: EstadoPdi;
  readonly arquivado?: boolean;
}) {
  return (
    <StatusBadge variant={arquivado ? "neutral" : VARIANTE_DO_ESTADO[estado]}>
      {arquivado
        ? `${ROTULO_DO_ESTADO[estado]} · arquivado`
        : ROTULO_DO_ESTADO[estado]}
    </StatusBadge>
  );
}

/** Um dado com rótulo em cima e, opcional, uma linha de apoio embaixo. */
export function Dado({
  rotulo,
  children,
  apoio,
}: {
  readonly rotulo: string;
  readonly children: ReactNode;
  readonly apoio?: ReactNode;
}) {
  return (
    <div className="pdi-dado">
      <dt className="pdi-dado__rotulo">{rotulo}</dt>
      <dd className="pdi-dado__valor">
        {children}
        {apoio ? <span className="pdi-dado__apoio">{apoio}</span> : null}
      </dd>
    </div>
  );
}

/**
 * P1-15 — item de menu com uma linha de descrição. O nome acessível é só o
 * título; a descrição vai por `aria-describedby`. T222 (revisão dos
 * menus): `fluxo` põe a seta › no fim (o item abre um fluxo) e `perigo`
 * pinta o item de vermelho (ação destrutiva).
 */
export function ItemDoMenu({
  titulo,
  descricao,
  fluxo = false,
  perigo = false,
  className,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuItem>, "children"> & {
  readonly titulo: string;
  readonly descricao: string;
  readonly fluxo?: boolean;
  readonly perigo?: boolean;
}) {
  const id = useId();
  const classes = [
    perigo ? "desenvolvimento__menu-perigo" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <DropdownMenuItem
      {...props}
      {...(classes ? { className: classes } : {})}
      aria-labelledby={`${id}-t`}
      aria-describedby={`${id}-d`}
    >
      <span className="pdi-menu-item">
        <span id={`${id}-t`}>{titulo}</span>
        <span id={`${id}-d`} className="pdi-menu-item__descricao">
          {descricao}
        </span>
      </span>
      {fluxo ? (
        <span className="pdi-menu-item__seta" aria-hidden="true">
          <IconeAvancar tamanho={14} />
        </span>
      ) : null}
    </DropdownMenuItem>
  );
}

/** T222 — o rodapé de um menu (texto curto, depois de um separador). */
export function RodapeDoMenu({ children }: { readonly children: ReactNode }) {
  return <p className="desenvolvimento__menu-nota">{children}</p>;
}

/** Uma barra do esqueleto (largura e altura livres). */
function Barra({
  largura,
  altura = "0.875rem",
  redonda = false,
}: {
  readonly largura: string;
  readonly altura?: string;
  readonly redonda?: boolean;
}) {
  return (
    <span
      className={redonda ? "pdi-esq pdi-esq--redonda" : "pdi-esq"}
      style={{ width: largura, height: altura }}
      aria-hidden="true"
    />
  );
}

/**
 * P3-07 — esqueleto do assistente enquanto abre: a trilha das 4 etapas e o
 * cartão da etapa com as linhas dos campos.
 */
export function EsqueletoDoAssistente({ rotulo }: { readonly rotulo: string }) {
  return (
    <div
      className="pdi-esqueleto pdi-esqueleto--assistente"
      role="status"
      aria-busy="true"
    >
      <span className="ev:sr-only">{rotulo}</span>
      <div className="pdi-esqueleto__cabeca">
        <Barra largura="2.25rem" altura="2.25rem" />
        <span className="pdi-esqueleto__pilha">
          <Barra largura="9rem" altura="1.5rem" />
          <Barra largura="18rem" />
        </span>
      </div>
      <div className="pdi-esqueleto__corpo">
        <ol className="pdi-esqueleto__trilha">
          {[0, 1, 2, 3].map((i) => (
            <li key={i}>
              <Barra largura="1.5rem" altura="1.5rem" redonda />
              <span className="pdi-esqueleto__pilha">
                <Barra largura="7rem" />
                <Barra largura="5rem" altura="0.625rem" />
              </span>
            </li>
          ))}
        </ol>
        <div className="pdi-esqueleto__cartao">
          <Barra largura="12rem" altura="1.25rem" />
          <Barra largura="20rem" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="pdi-esqueleto__campo">
              <Barra largura="8rem" />
              <Barra largura="100%" altura="2.75rem" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * P3-07 — esqueleto da página do PDI: faixa, avatar, título, os 4
 * indicadores, as abas e os cartões do plano.
 */
export function EsqueletoDaPaginaDoPdi({
  rotulo,
}: {
  readonly rotulo: string;
}) {
  return (
    <div
      className="pdi-esqueleto pdi-esqueleto--pagina"
      role="status"
      aria-busy="true"
    >
      <span className="ev:sr-only">{rotulo}</span>
      <div className="pdi-esqueleto__faixa" aria-hidden="true" />
      <div className="pdi-esqueleto__cabeca pdi-esqueleto__cabeca--pdi">
        <Barra largura="4.5rem" altura="4.5rem" redonda />
        <span className="pdi-esqueleto__pilha">
          <Barra largura="16rem" altura="1.5rem" />
          <Barra largura="22rem" />
        </span>
      </div>
      <div className="pdi-esqueleto__indicadores">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="pdi-esqueleto__pilha">
            <Barra largura="5rem" altura="0.625rem" />
            <Barra largura="8rem" />
          </span>
        ))}
      </div>
      <div className="pdi-esqueleto__abas">
        {[0, 1, 2, 3].map((i) => (
          <Barra key={i} largura="5rem" />
        ))}
      </div>
      <div className="pdi-esqueleto__cartoes">
        <div className="pdi-esqueleto__cartao">
          <Barra largura="10rem" altura="1.125rem" />
          <Barra largura="90%" />
          <Barra largura="70%" />
        </div>
        <div className="pdi-esqueleto__cartao">
          <Barra largura="4rem" altura="4rem" redonda />
          <Barra largura="8rem" />
        </div>
      </div>
    </div>
  );
}
