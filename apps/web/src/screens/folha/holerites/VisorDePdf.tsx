/**
 * T258 (entrega 7) — o PDF do holerite na tela, desenhado pelo navegador.
 * Nada é baixado para o computador até a pessoa pedir.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../components";
import { plural } from "../../../format/plural";
import { IconeFolha } from "../../../ui/icones";
import { Esqueleto } from "../../../ui/movimento";
import { mensagemDoErro } from "../textosDaFolha";
import { type PdfAberto, abrirPdf, desenharPagina } from "./pdfNoNavegador";

const ESCALAS = [1, 1.5, 2] as const;

function Pagina({
  pdf,
  numero,
  largura,
  nome,
}: {
  readonly pdf: PdfAberto;
  readonly numero: number;
  readonly largura: number;
  readonly nome: string;
}) {
  const tela = useRef<HTMLCanvasElement>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vale = true;
    // Uma tela nova a cada desenho: o pdf.js não aceita dois na mesma.
    const nova = document.createElement("canvas");
    desenharPagina(pdf, numero, nova, largura)
      .then(() => {
        const alvo = tela.current;
        if (!vale || !alvo) return;
        alvo.width = nova.width;
        alvo.height = nova.height;
        alvo.getContext("2d")?.drawImage(nova, 0, 0);
        setFalhou(false);
      })
      .catch(() => {
        if (vale) setFalhou(true);
      });
    return () => {
      vale = false;
    };
  }, [pdf, numero, largura]);
  return (
    <>
      <canvas
        ref={tela}
        className="holerites__pagina"
        style={{ width: largura }}
        role="img"
        aria-label={`${nome}, página ${numero} de ${pdf.paginas}`}
      />
      {falhou ? (
        <p className="folha__erro" role="alert">
          {`Não foi possível desenhar a página ${numero}. Baixe o PDF para ver.`}
        </p>
      ) : null}
    </>
  );
}

const LARGURA_DA_MINIATURA = 56;

/**
 * A primeira página, pequena, ao lado do que falta ligar. Só abre o PDF
 * quando aparece na tela; se não der, fica o ícone.
 */
export function MiniaturaDoPdf({
  ler,
}: {
  readonly ler: () => Promise<Uint8Array>;
}) {
  const caixa = useRef<HTMLSpanElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const [pronta, setPronta] = useState(false);
  const lerRef = useRef(ler);
  lerRef.current = ler;
  useEffect(() => {
    const alvo = caixa.current;
    if (!alvo || typeof IntersectionObserver === "undefined") return;
    let vale = true;
    const o = new IntersectionObserver((vistos) => {
      if (!vistos.some((v) => v.isIntersecting)) return;
      o.disconnect();
      void (async () => {
        let pdf: PdfAberto | null = null;
        try {
          pdf = await abrirPdf(await lerRef.current());
          const nova = document.createElement("canvas");
          await desenharPagina(pdf, 1, nova, LARGURA_DA_MINIATURA);
          const destino = tela.current;
          if (!vale || !destino) return;
          destino.width = nova.width;
          destino.height = nova.height;
          destino.getContext("2d")?.drawImage(nova, 0, 0);
          setPronta(true);
        } catch {
          // Fica o ícone: "Ver" mostra o motivo.
        } finally {
          pdf?.fechar();
        }
      })();
    });
    o.observe(alvo);
    return () => {
      vale = false;
      o.disconnect();
    };
  }, []);
  return (
    <span ref={caixa} className="holerites__miniatura" aria-hidden="true">
      <canvas
        ref={tela}
        className="holerites__miniatura-pagina"
        hidden={!pronta}
      />
      {pronta ? null : <IconeFolha tamanho={20} />}
    </span>
  );
}

export function VisorDePdf({
  nome,
  ler,
}: {
  /** O que é o documento ("Holerite de …"). */
  readonly nome: string;
  readonly ler: () => Promise<Uint8Array>;
}) {
  const [pdf, setPdf] = useState<PdfAberto | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [escala, setEscala] = useState(0);
  const [largura, setLargura] = useState(0);
  const [vez, setVez] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vale = true;
    let aberto: PdfAberto | null = null;
    setPdf(null);
    setFalhou(null);
    ler()
      .then((bytes) => abrirPdf(bytes))
      .then((p) => {
        aberto = p;
        if (vale) setPdf(p);
        else p.fechar();
      })
      .catch((e: unknown) => {
        if (vale)
          setFalhou(mensagemDoErro(e, "Não foi possível abrir o PDF agora."));
      });
    return () => {
      vale = false;
      aberto?.fechar();
    };
  }, [ler, vez]);

  const medir = useCallback(() => {
    const l = caixa.current?.clientWidth ?? 0;
    if (l > 0) setLargura(Math.max(240, l - 32));
  }, []);
  useEffect(() => {
    medir();
    const alvo = caixa.current;
    if (!alvo || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(medir);
    o.observe(alvo);
    return () => o.disconnect();
  }, [medir]);

  return (
    <div className="holerites__visor">
      <div className="holerites__visor-barra">
        <span className="folha__suave">
          {pdf ? plural(pdf.paginas, "página", "páginas") : "PDF"}
        </span>
        <div className="folha__acoes">
          <Button
            variant="secondary"
            aria-label="Diminuir o PDF"
            disabled={!pdf || escala === 0}
            onClick={() => setEscala((e) => e - 1)}
          >
            −
          </Button>
          <Button
            variant="secondary"
            aria-label="Aumentar o PDF"
            disabled={!pdf || escala === ESCALAS.length - 1}
            onClick={() => setEscala((e) => e + 1)}
          >
            +
          </Button>
        </div>
      </div>
      <div
        ref={caixa}
        className="holerites__folhas"
        tabIndex={0}
        role="region"
        aria-label={nome}
      >
        {falhou ? (
          <div className="folha__erro" role="alert">
            <span>{falhou}</span>
            <Button variant="secondary" onClick={() => setVez((v) => v + 1)}>
              Tentar novamente
            </Button>
          </div>
        ) : !pdf ? (
          <Esqueleto rotulo="Abrindo o PDF…" linhas={8} compacto />
        ) : largura > 0 ? (
          Array.from({ length: pdf.paginas }, (_, i) => (
            <Pagina
              key={i}
              pdf={pdf}
              numero={i + 1}
              largura={Math.round(largura * ESCALAS[escala]!)}
              nome={nome}
            />
          ))
        ) : null}
      </div>
    </div>
  );
}
