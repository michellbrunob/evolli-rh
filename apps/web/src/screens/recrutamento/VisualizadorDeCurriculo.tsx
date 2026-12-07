/**
 * T231 — R-110: o currículo visto dentro da tela, sem biblioteca nova. Os
 * bytes vêm da API (mesma permissão e trilha do download) e viram um
 * endereço local (`blob:`), mostrado pelo visualizador do próprio navegador:
 * PDF num quadro, com as páginas, o zoom e a busca do navegador; imagem com
 * zoom próprio. Word e HEIC o navegador não mostra sem programa extra: só
 * abrir ou baixar. Só abre quando a pessoa pede (cada abertura conta como
 * leitura do currículo).
 *
 * T232 — R-15: na aba Currículo da ficha ele abre sozinho (`automatico`),
 * com o nome do arquivo e "Substituir" (`extra`) na mesma barra.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../ui";
import { IconeBaixarArquivo, IconeVer } from "../../ui/icones";
import type { ClienteDoRecrutamento } from "../../api/recrutamentoClient";
import "./RecrutamentoBanco.css";

const TIPO_VISIVEL: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export const ZOOM_MINIMO = 50;
export const ZOOM_MAXIMO = 300;
const PASSO = 25;

/** O próximo zoom da imagem, dentro dos limites. */
export function proximoZoom(atual: number, sentido: 1 | -1): number {
  return Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, atual + sentido * PASSO));
}

/** Se o formato abre dentro da tela (PDF e imagens). */
export function abreNaTela(formato: string): boolean {
  return formato.toLowerCase() in TIPO_VISIVEL;
}

export function VisualizadorDeCurriculo({
  cliente,
  curriculo,
  nome,
  automatico = false,
  arquivo,
  extra,
}: {
  readonly cliente: Pick<
    ClienteDoRecrutamento,
    "arquivoDoCurriculo" | "urlDoCurriculo"
  >;
  readonly curriculo: { readonly id: string; readonly formato: string };
  /** Nome da pessoa, para o título acessível do quadro. */
  readonly nome: string;
  /** T232 — abre sem pedir (a aba Currículo já é o pedido). */
  readonly automatico?: boolean;
  /** T232 — o nome do arquivo, no começo da barra. */
  readonly arquivo?: string | null;
  /** T232 — ação a mais na barra (ex.: "Substituir"). */
  readonly extra?: ReactNode;
}) {
  const formato = curriculo.formato.toLowerCase();
  const visivel = abreNaTela(formato);
  const [pedido, setPedido] = useState(automatico);
  const [url, setUrl] = useState<string | null>(null);
  const [falha, setFalha] = useState(false);
  const [zoom, setZoom] = useState(100);
  const atual = useRef<string | null>(null);

  // Trocou a versão: fecha o visualizador.
  useEffect(() => {
    setPedido(automatico);
    setFalha(false);
    setZoom(100);
  }, [curriculo.id, automatico]);

  useEffect(() => {
    if (!pedido || !visivel) return;
    let vivo = true;
    setFalha(false);
    cliente
      .arquivoDoCurriculo(curriculo.id)
      .then((blob) => {
        if (!vivo) return;
        const tipado = new Blob([blob], {
          type: TIPO_VISIVEL[formato] ?? "application/octet-stream",
        });
        const u = URL.createObjectURL(tipado);
        atual.current = u;
        setUrl(u);
      })
      .catch(() => vivo && setFalha(true));
    return () => {
      vivo = false;
      if (atual.current) URL.revokeObjectURL(atual.current);
      atual.current = null;
      setUrl(null);
    };
  }, [pedido, visivel, cliente, curriculo.id, formato]);

  const acoes = (
    <div className="recrut__acoes">
      {arquivo ? (
        <span className="recrut__mudo recrut-visualizador__arquivo">
          {arquivo}
        </span>
      ) : null}
      {extra}
      <a
        className="evolli-button evolli-button--secondary"
        href={cliente.urlDoCurriculo(curriculo.id, true)}
        target="_blank"
        rel="noopener noreferrer"
      >
        <IconeVer tamanho={16} /> Abrir em outra aba
      </a>
      <a
        className="evolli-button evolli-button--secondary"
        href={cliente.urlDoCurriculo(curriculo.id)}
      >
        <IconeBaixarArquivo tamanho={16} /> Baixar
      </a>
    </div>
  );

  if (!visivel) {
    return (
      <div className="recrut-visualizador">
        <p className="recrut__mudo" style={{ margin: 0 }}>
          {formato === "heic"
            ? "Fotos em HEIC não abrem dentro da tela. Baixe o arquivo para ver."
            : "Arquivos do Word não abrem dentro da tela. Baixe para ver com a formatação original."}
        </p>
        {acoes}
      </div>
    );
  }

  if (!pedido) {
    return (
      <div className="recrut-visualizador">
        <div className="recrut__acoes">
          <Button variant="secondary" onClick={() => setPedido(true)}>
            <IconeVer tamanho={16} />
            Ver o currículo aqui
          </Button>
          <a
            className="evolli-button evolli-button--secondary"
            href={cliente.urlDoCurriculo(curriculo.id)}
          >
            <IconeBaixarArquivo tamanho={16} /> Baixar
          </a>
          {extra}
        </div>
      </div>
    );
  }

  return (
    <div className="recrut-visualizador">
      {automatico ? acoes : null}
      {formato !== "pdf" && url ? (
        <div className="recrut__acoes" role="group" aria-label="Zoom">
          <Button
            variant="secondary"
            disabled={zoom <= ZOOM_MINIMO}
            onClick={() => setZoom((z) => proximoZoom(z, -1))}
          >
            Diminuir
          </Button>
          <span className="recrut-visualizador__zoom" aria-live="polite">
            {zoom}%
          </span>
          <Button
            variant="secondary"
            disabled={zoom >= ZOOM_MAXIMO}
            onClick={() => setZoom((z) => proximoZoom(z, 1))}
          >
            Aumentar
          </Button>
          {zoom !== 100 ? (
            <Button variant="subtle" onClick={() => setZoom(100)}>
              Voltar a 100%
            </Button>
          ) : null}
        </div>
      ) : null}
      {falha ? (
        <p className="recrut__erro" role="alert">
          Não foi possível abrir o currículo aqui. Tente abrir em outra aba ou
          baixar.
        </p>
      ) : !url ? (
        <p className="recrut__mudo" aria-busy="true" style={{ margin: 0 }}>
          Abrindo o currículo…
        </p>
      ) : formato === "pdf" ? (
        <iframe
          className="recrut-visualizador__quadro"
          src={`${url}#view=FitH`}
          title={`Currículo de ${nome} (PDF)`}
        />
      ) : (
        <div className="recrut-visualizador__imagem">
          <img
            src={url}
            alt={`Currículo de ${nome}`}
            style={{ width: `${zoom}%` }}
          />
        </div>
      )}
      {automatico ? null : acoes}
    </div>
  );
}
