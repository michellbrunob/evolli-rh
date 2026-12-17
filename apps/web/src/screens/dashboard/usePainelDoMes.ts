/**
 * T207 — a interação dos gráficos mensais do Dashboard (T266: num só lugar,
 * para o quadro e para o custo): cada mês é um botão, uma parada de Tab só
 * para o grupo; ponteiro, foco ou clique abrem o painel do mês; setas, Home
 * e End andam entre os meses; Escape fecha e o foco fica onde está.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";

export function usePainelDoMes(meses: number) {
  const idPainel = `${useId()}-painel`;
  const botoesRef = useRef<(HTMLButtonElement | null)[]>([]);
  /** O mês com o painel aberto (ponteiro ou foco), ou nenhum. */
  const [aberto, setAberto] = useState<number | null>(null);
  /** Largura do gráfico (px), medida com o painel aberto; 0 sem layout. */
  const areaRef = useRef<HTMLDivElement | null>(null);
  const [largura, setLargura] = useState(0);
  /** O mês que recebe o Tab do grupo (o último focado). */
  const [daVez, setDaVez] = useState(meses - 1);

  // Antes do desenho: o painel já nasce no lugar certo, e acompanha a
  // largura enquanto estiver aberto.
  useLayoutEffect(() => {
    if (aberto === null) return undefined;
    const medir = () =>
      setLargura(areaRef.current?.getBoundingClientRect().width ?? 0);
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [aberto]);
  // Escape fecha o painel de qualquer lugar (WCAG 1.4.13), mesmo aberto só
  // pelo ponteiro e com o foco fora do gráfico; o foco não sai de onde está.
  useEffect(() => {
    if (aberto === null) return undefined;
    function aoTeclar(evento: globalThis.KeyboardEvent) {
      if (evento.key === "Escape") setAberto(null);
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto]);

  const daVezValido = Math.min(Math.max(daVez, 0), meses - 1);

  function aoTeclar(evento: KeyboardEvent<HTMLButtonElement>, i: number) {
    let alvo: number | null = null;
    if (evento.key === "ArrowRight") alvo = Math.min(i + 1, meses - 1);
    if (evento.key === "ArrowLeft") alvo = Math.max(i - 1, 0);
    if (evento.key === "Home") alvo = 0;
    if (evento.key === "End") alvo = meses - 1;
    if (alvo === null) return;
    evento.preventDefault();
    botoesRef.current[alvo]?.focus();
  }

  return {
    idPainel,
    aberto,
    largura,
    areaRef,
    /** O ponteiro saiu do gráfico: fica só o painel do mês focado. */
    aoSair: () => {
      const ativo = document.activeElement;
      const focado = botoesRef.current.findIndex((b) => b === ativo);
      setAberto(focado >= 0 ? focado : null);
    },
    /** Tudo o que o botão do mês `i` precisa, menos o conteúdo. */
    propsDoMes: (i: number) => ({
      type: "button" as const,
      ref: (no: HTMLButtonElement | null) => {
        botoesRef.current[i] = no;
      },
      className:
        aberto === i
          ? "dashboard__coluna dashboard__coluna--aberta"
          : "dashboard__coluna",
      tabIndex: i === daVezValido ? 0 : -1,
      "aria-describedby": aberto === i ? idPainel : undefined,
      onFocus: () => {
        setDaVez(i);
        setAberto(i);
      },
      onBlur: (evento: FocusEvent<HTMLButtonElement>) => {
        const destino = evento.relatedTarget;
        if (
          !(destino instanceof Node) ||
          !botoesRef.current.some((b) => b === destino)
        ) {
          setAberto(null);
        }
      },
      onMouseEnter: () => setAberto(i),
      onClick: () => {
        // Ativar (clique ou toque) também abre o mês, mesmo onde o clique
        // não leva o foco ao botão.
        setDaVez(i);
        setAberto(i);
      },
      onKeyDown: (evento: KeyboardEvent<HTMLButtonElement>) =>
        aoTeclar(evento, i),
    }),
  };
}
