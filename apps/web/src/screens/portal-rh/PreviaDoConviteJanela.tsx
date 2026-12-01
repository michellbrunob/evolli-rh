/**
 * T224 — prévia do e-mail do convite (R-31): o HTML num `iframe` isolado
 * (`sandbox` vazio: sem script, sem formulário, sem navegação), com o
 * assunto e o destinatário. O link da prévia é de exemplo e não ativa nada.
 */
import { useEffect, useState } from "react";
import { previaDoConvite } from "../../api/portalClient";
import { Button } from "../../components";
import { Dialog } from "../../ui";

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

  return (
    <Dialog
      aberto={aberto}
      titulo="Prévia do e-mail do convite"
      onFechar={onFechar}
      className="portal-rh-previa"
      rodape={
        <Button type="button" variant="secondary" onClick={onFechar}>
          Fechar
        </Button>
      }
    >
      {falhou ? (
        <p role="alert">Não foi possível montar a prévia agora.</p>
      ) : !previa ? (
        <p role="status">Montando a prévia…</p>
      ) : (
        <>
          <dl className="portal-rh-previa__cabecalho">
            <div>
              <dt>Para</dt>
              <dd>{previa.para ?? "o e-mail de cada pessoa"}</dd>
            </div>
            <div>
              <dt>Assunto</dt>
              <dd>{previa.assunto}</dd>
            </div>
          </dl>
          <iframe
            className="portal-rh-previa__email"
            title="E-mail do convite"
            sandbox=""
            srcDoc={previa.html}
          />
        </>
      )}
    </Dialog>
  );
}
