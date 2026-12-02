/**
 * T224 — prévia do e-mail do convite (R-31, D-25, F-27): janela de 640 px;
 * o título é o assunto do e-mail (com o nome da 1ª pessoa que pode receber,
 * escolhida pela API) e o subtítulo, "De: … · Para: …", quebra em linhas em
 * vez de cortar; só o X fecha; o e-mail vai de ponta a ponta. O HTML
 * vai num `iframe` isolado (`sandbox` vazio: sem script, sem formulário, sem
 * navegação). O link da prévia é de exemplo e não ativa nada.
 */
import { useEffect, useState } from "react";
import { previaDoConvite } from "../../api/portalClient";
import { Dialog } from "../../ui";
import "./PreviaDoConviteJanela.css";

export function PreviaDoConviteJanela({
  aberto,
  colaboradorId,
  onFechar,
}: {
  readonly aberto: boolean;
  readonly colaboradorId?: string;
  readonly onFechar: () => void;
}) {
  const [previa, setPrevia] = useState<{
    assunto: string;
    de?: string | null;
    para: string | null;
    html: string;
  } | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setFalhou(false);
    previaDoConvite(colaboradorId).then(
      (p) => vivo && setPrevia(p),
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [aberto, colaboradorId]);

  const subtitulo = previa
    ? [
        previa.de ? `De: ${previa.de}` : null,
        `Para: ${previa.para ?? "o e-mail de cada pessoa"}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;

  return (
    <Dialog
      aberto={aberto}
      titulo={previa?.assunto ?? "Prévia do e-mail do convite"}
      {...(subtitulo ? { subtitulo } : {})}
      onFechar={onFechar}
      className="portal-rh-previa"
    >
      {falhou ? (
        <p role="alert">Não foi possível montar a prévia agora.</p>
      ) : !previa ? (
        <p role="status">Montando a prévia…</p>
      ) : (
        <iframe
          className="portal-rh-previa__quadro"
          title="E-mail do convite"
          sandbox=""
          srcDoc={previa.html}
        />
      )}
    </Dialog>
  );
}
