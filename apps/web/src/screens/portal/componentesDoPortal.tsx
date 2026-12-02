/**
 * T224 — peças comuns das telas do Portal: o cabeçalho com o título (foco ao
 * abrir a tela), os estados de carregamento e de falha e o cartão. Todas as
 * telas usam estas, para o Portal falar e se comportar do mesmo jeito.
 */
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "../../components";
import { IconeTentarDeNovo } from "../../ui/icones";
import { rotuloDaTela, tituloDaTela, type TelaDoPortal } from "./telasDoPortal";

export function CabecalhoDaTela({
  tela,
  titulo,
  subtitulo,
  acoes,
  antes,
}: {
  readonly tela: TelaDoPortal;
  /** Sem ele, o rótulo da tela no menu. */
  readonly titulo?: string;
  readonly subtitulo?: ReactNode;
  readonly acoes?: ReactNode;
  /** Linha acima do título (ex.: a data por extenso). */
  readonly antes?: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    // A tela nova nasce com o foco no título (nunca no body).
    ref.current?.focus({ preventScroll: true });
  }, [tela]);
  return (
    <header className="portal-cabecalho">
      <div className="portal-cabecalho__texto">
        {antes ? <p className="portal-cabecalho__antes">{antes}</p> : null}
        <h1
          id={tituloDaTela(tela)}
          ref={ref}
          tabIndex={-1}
          className="portal-cabecalho__titulo"
        >
          {titulo ?? rotuloDaTela(tela)}
        </h1>
        {subtitulo ? (
          <p className="portal-cabecalho__subtitulo">{subtitulo}</p>
        ) : null}
      </div>
      {acoes ? <div className="portal-cabecalho__acoes">{acoes}</div> : null}
    </header>
  );
}

/**
 * P-33 — o vazio padrão do Portal: ícone em quadro claro (ou ilustração
 * própria), título e texto curto, e uma ação opcional. `halo` põe o ícone num
 * círculo com halo (ex.: 1:1).
 */
export function VazioDoPortal({
  icone,
  titulo,
  texto,
  acao,
  ilustracao,
  halo = false,
}: {
  readonly icone: ReactNode;
  readonly titulo: string;
  readonly texto?: ReactNode;
  readonly acao?: ReactNode;
  readonly ilustracao?: ReactNode;
  readonly halo?: boolean;
}) {
  return (
    <div className="portal-vazio">
      {ilustracao ?? (
        <span
          className={
            halo
              ? "portal-vazio__icone portal-vazio__icone--halo"
              : "portal-vazio__icone"
          }
          aria-hidden="true"
        >
          {icone}
        </span>
      )}
      <p className="portal-vazio__titulo">{titulo}</p>
      {texto ? <p className="portal-vazio__texto">{texto}</p> : null}
      {acao ? <div className="portal-vazio__acao">{acao}</div> : null}
    </div>
  );
}

export function Carregando({
  texto = "Carregando…",
}: {
  readonly texto?: string;
}) {
  return (
    <p className="portal-estado" role="status">
      {texto}
    </p>
  );
}

export function FalhaAoCarregar({
  onTentar,
  texto = "Não foi possível carregar agora.",
}: {
  readonly onTentar: () => void;
  readonly texto?: string;
}) {
  return (
    <div className="portal-estado portal-estado--falha" role="alert">
      <p>{texto}</p>
      <Button type="button" variant="secondary" onClick={onTentar}>
        <IconeTentarDeNovo tamanho={16} />
        Tentar de novo
      </Button>
    </div>
  );
}

export function Cartao({
  titulo,
  subtitulo,
  acao,
  children,
  className,
  rotuloId,
}: {
  readonly titulo?: ReactNode;
  /** Uma linha curta sob o título (o que a seção mostra). */
  readonly subtitulo?: ReactNode;
  readonly acao?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  /** id do título, para o `aria-labelledby` da seção. */
  readonly rotuloId?: string;
}) {
  return (
    <section
      className={["portal-cartao", className].filter(Boolean).join(" ")}
      {...(rotuloId ? { "aria-labelledby": rotuloId } : {})}
    >
      {titulo || acao ? (
        <div className="portal-cartao__topo">
          {titulo ? (
            subtitulo ? (
              <div className="portal-cartao__cabeca">
                <h2 className="portal-cartao__titulo" id={rotuloId}>
                  {titulo}
                </h2>
                <p className="portal-cartao__subtitulo">{subtitulo}</p>
              </div>
            ) : (
              <h2 className="portal-cartao__titulo" id={rotuloId}>
                {titulo}
              </h2>
            )
          ) : null}
          {acao ? <div className="portal-cartao__acao">{acao}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * Carrega um recurso do Portal com os três estados de sempre. `chave` muda →
 * carrega de novo (ex.: mês do calendário). `recarregar()` relê.
 */
export function useCarga<T>(
  carregar: () => Promise<T>,
  chave: string = "",
): {
  readonly dados: T | null;
  readonly estado: "carregando" | "pronto" | "falha";
  readonly recarregar: () => void;
} {
  const [estado, setEstado] = useState<"carregando" | "pronto" | "falha">(
    "carregando",
  );
  const [dados, setDados] = useState<T | null>(null);
  const [vez, setVez] = useState(0);
  const carregarRef = useRef(carregar);
  carregarRef.current = carregar;
  useEffect(() => {
    let vivo = true;
    setEstado((e) => (e === "pronto" ? e : "carregando"));
    carregarRef.current().then(
      (d) => {
        if (!vivo) return;
        setDados(d);
        setEstado("pronto");
      },
      () => {
        if (vivo) setEstado("falha");
      },
    );
    return () => {
      vivo = false;
    };
  }, [chave, vez]);
  return { dados, estado, recarregar: () => setVez((v) => v + 1) };
}
