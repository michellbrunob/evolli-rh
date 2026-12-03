/**
 * T226 — D3: ao registrar férias (ou decidir um pedido de férias), a janela
 * pergunta se o comunicado vai por e-mail ao colaborador. A escolha segue
 * para o servidor, que a grava na trilha; só "Enviar" manda o e-mail.
 */
import { FormActions } from "../../../components";
import { Button, Dialog } from "../../../ui";

export function PerguntaDoComunicado({
  aberta,
  nome,
  onEscolher,
  onFechar,
}: {
  readonly aberta: boolean;
  /** Primeiro nome de quem recebe (para o texto). */
  readonly nome: string;
  readonly onEscolher: (enviar: boolean) => void;
  readonly onFechar: () => void;
}) {
  return (
    <Dialog
      aberto={aberta}
      titulo="Enviar o comunicado por e-mail ao colaborador?"
      onFechar={onFechar}
      papel="alertdialog"
      rodape={
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            data-acao-segura=""
            onClick={() => onEscolher(false)}
          >
            Não enviar
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => onEscolher(true)}
          >
            Enviar
          </Button>
        </FormActions>
      }
    >
      <p className="ausencias-gaveta__ajuda">
        {`${nome || "A pessoa"} recebe um e-mail com o período e a situação das férias, sem outros dados. A sua escolha fica registrada no histórico.`}
      </p>
    </Dialog>
  );
}
