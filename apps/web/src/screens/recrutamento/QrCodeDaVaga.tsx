/**
 * T231 — D-40: QR Code e cartaz da vaga. O QR leva o link público da vaga;
 * a imagem (PNG) e o cartaz A4 (PDF) são gerados no navegador, sem serviço
 * de terceiros.
 *
 * T232 — R-10: as ações do QR (Copiar imagem, Baixar PNG e Cartaz A4) num
 * só lugar, usadas na tela "Vaga publicada" (na própria tela, como a
 * referência) e na janela do detalhe da vaga.
 */
import { useMemo, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog } from "../../ui";
import {
  IconeBaixarArquivo,
  IconeCopiar,
  IconeDocumento,
  IconeQrCode,
} from "../../ui/icones";
import { caminhoSvgDoQr, gerarQrCode } from "../../arquivos/qrCode";
import { baixarArquivo, nomeDoArquivo } from "../dashboard/exportacao";
import { useAvisar } from "../pesquisas/avisos";
import { cartazDaVaga, pngDoQr } from "./arquivosDoRecrutamento";

export interface VagaDoCartaz {
  readonly titulo: string;
  readonly detalhes: string;
  readonly link: string;
  readonly empresa: string;
  readonly cor: string | null;
}

/** O QR Code em SVG (fundo branco em qualquer tema). */
export function DesenhoDoQr({
  texto,
  rotulo,
}: {
  readonly texto: string;
  readonly rotulo: string;
}) {
  const matriz = useMemo(() => gerarQrCode(texto), [texto]);
  const lado = matriz.length + 8;
  return (
    <svg
      viewBox={`0 0 ${lado} ${lado}`}
      role="img"
      aria-label={rotulo}
      shapeRendering="crispEdges"
    >
      <rect className="recrut__qr-fundo" width={lado} height={lado} />
      <path className="recrut__qr-modulo" d={caminhoSvgDoQr(matriz)} />
    </svg>
  );
}

/** T232 — copiar a imagem, baixar o PNG e o cartaz A4 da vaga. */
export function useAcoesDoQr(vaga: VagaDoCartaz | null) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState(false);

  async function copiarImagem() {
    if (!vaga) return;
    try {
      const png = await pngDoQr(gerarQrCode(vaga.link));
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": png }),
      ]);
      avisar("Imagem do QR Code copiada.");
    } catch {
      avisar("O navegador não deixou copiar a imagem. Use “Baixar PNG”.", {
        tom: "erro",
      });
    }
  }

  async function baixarPng() {
    if (!vaga) return;
    setOcupado(true);
    try {
      const png = await pngDoQr(gerarQrCode(vaga.link));
      baixarArquivo(
        png,
        nomeDoArquivo(["qr-code", vaga.titulo], "png"),
        "image/png",
      );
      avisar("Imagem do QR Code gerada.");
    } catch {
      avisar("Não foi possível gerar a imagem. Tente de novo.", {
        tom: "erro",
      });
    } finally {
      setOcupado(false);
    }
  }

  function baixarCartaz() {
    if (!vaga) return;
    try {
      baixarArquivo(
        cartazDaVaga({ ...vaga, qr: gerarQrCode(vaga.link) }),
        nomeDoArquivo(["cartaz", vaga.titulo], "pdf"),
        "application/pdf",
      );
      avisar("Cartaz da vaga gerado.");
    } catch {
      avisar("Não foi possível gerar o cartaz agora.", { tom: "erro" });
    }
  }

  return { ocupado, copiarImagem, baixarPng, baixarCartaz };
}

/** T232 — R-10: o QR e as três ações, empilhadas ao lado (tela publicada). */
export function QrCodeComAcoes({ vaga }: { readonly vaga: VagaDoCartaz }) {
  const { ocupado, copiarImagem, baixarPng, baixarCartaz } = useAcoesDoQr(vaga);
  return (
    <div className="recrut-vagas__qr">
      <DesenhoDoQr
        texto={vaga.link}
        rotulo={`QR Code da vaga ${vaga.titulo}`}
      />
      <div className="recrut-vagas__qr-acoes">
        <Button variant="primary" onClick={() => void copiarImagem()}>
          <IconeCopiar tamanho={16} />
          Copiar imagem
        </Button>
        <Button
          variant="secondary"
          onClick={() => void baixarPng()}
          disabled={ocupado}
        >
          <IconeBaixarArquivo tamanho={16} />
          Baixar PNG
        </Button>
        <Button variant="secondary" onClick={baixarCartaz}>
          <IconeDocumento tamanho={16} />
          Cartaz A4 (PDF)
        </Button>
      </div>
    </div>
  );
}

export function JanelaDoQrCode({
  vaga,
  onFechar,
}: {
  readonly vaga: VagaDoCartaz | null;
  readonly onFechar: () => void;
}) {
  const { ocupado, baixarPng, baixarCartaz } = useAcoesDoQr(vaga);

  return (
    <Dialog
      aberto={vaga !== null}
      titulo="QR Code da vaga"
      descricao="Quem aponta a câmera do celular abre a página da vaga e pode se candidatar."
      icone={<IconeQrCode tamanho={20} />}
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Fechar
          </Button>
          <Button
            variant="secondary"
            onClick={() => void baixarPng()}
            disabled={ocupado}
          >
            Baixar imagem (PNG)
          </Button>
          <Button variant="primary" onClick={baixarCartaz} disabled={ocupado}>
            <IconeDocumento tamanho={16} />
            Baixar cartaz (PDF)
          </Button>
        </FormActions>
      }
    >
      {vaga ? (
        <div className="recrut__qr">
          <DesenhoDoQr
            texto={vaga.link}
            rotulo={`QR Code da vaga ${vaga.titulo}`}
          />
          <p className="recrut__mudo">
            O cartaz em A4 traz o título da vaga, a empresa, o QR Code e o link,
            pronto para imprimir ou mandar por mensagem.
          </p>
        </div>
      ) : null}
    </Dialog>
  );
}
