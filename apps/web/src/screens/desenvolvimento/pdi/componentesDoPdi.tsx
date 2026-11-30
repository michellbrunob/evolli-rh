/**
 * T218 — peças visuais do PDI usadas pela aba da ficha, pelo assistente e
 * pela página: anel e barra de progresso, avatar com iniciais, selo do
 * estado e o dado rotulado. Cores e medidas só pelos tokens (`Pdi.css`).
 */
import { useId, type ComponentProps, type ReactNode } from "react";
import { StatusBadge } from "../../../components/StatusBadge";
import { DropdownMenuItem } from "../../../ui/DropdownMenu";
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
 * título; a descrição vai por `aria-describedby`.
 */
export function ItemDoMenu({
  titulo,
  descricao,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuItem>, "children"> & {
  readonly titulo: string;
  readonly descricao: string;
}) {
  const id = useId();
  return (
    <DropdownMenuItem
      {...props}
      aria-labelledby={`${id}-t`}
      aria-describedby={`${id}-d`}
    >
      <span className="pdi-menu-item">
        <span id={`${id}-t`}>{titulo}</span>
        <span id={`${id}-d`} className="pdi-menu-item__descricao">
          {descricao}
        </span>
      </span>
    </DropdownMenuItem>
  );
}
