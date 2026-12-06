/**
 * T231 — D-40: QR Code e cartaz da vaga. O QR leva o link público da vaga;
 * a imagem (PNG) e o cartaz A4 (PDF) são gerados no navegador, sem serviço
 * de terceiros.
 */
import { useMemo, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog } from "../../ui";
import { IconeDocumento, IconeQrCode } from "../../ui/icones";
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

export function JanelaDoQrCode({
  vaga,
  onFechar,
}: {
  readonly vaga: VagaDoCartaz | null;
  readonly onFechar: () => void;
}) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState(false);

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
    baixarArquivo(
      cartazDaVaga({ ...vaga, qr: gerarQrCode(vaga.link) }),
      nomeDoArquivo(["cartaz", vaga.titulo], "pdf"),
      "application/pdf",
    );
    avisar("Cartaz da vaga gerado.");
  }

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
