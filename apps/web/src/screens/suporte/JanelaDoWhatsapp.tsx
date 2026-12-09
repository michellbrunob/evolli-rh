/** T238 — R-187: confirma antes de levar a conversa para o WhatsApp. */
import type { ContatoDoSuporte } from "../../api/suporteClient";
import { Button, FormActions } from "../../components";
import { mascararTelefone } from "../../format/mascaras";
import { Dialog } from "../../ui";
import { IconeTelefone } from "../../ui/icones";

export function JanelaDoWhatsapp({
  aberta,
  contato,
  onFechar,
}: {
  readonly aberta: boolean;
  readonly contato: ContatoDoSuporte | null;
  readonly onFechar: () => void;
}) {
  const numero = contato?.whatsapp ?? "";
  const nacional = numero.length > 11 ? numero.slice(2) : numero;
  return (
    <Dialog
      aberto={aberta && !!contato?.whatsappLink}
      titulo="Conversar pelo WhatsApp?"
      icone={<IconeTelefone tamanho={20} />}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="subtle" data-acao-segura onClick={onFechar}>
            Voltar
          </Button>
          <a
            className="evolli-button evolli-button--primary"
            href={contato?.whatsappLink ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onFechar}
          >
            Abrir WhatsApp
          </a>
        </FormActions>
      }
    >
      <div className="suporte__janela-texto">
        <p>
          A conversa pelo WhatsApp não fica no histórico dos seus chamados. Para
          ter tudo registrado, prefira abrir um chamado por aqui.
        </p>
        <dl className="suporte__dados">
          <div>
            <dt>Número</dt>
            <dd>{mascararTelefone(nacional)}</dd>
          </div>
          <div>
            <dt>Atendimento</dt>
            <dd>Dias úteis, em horário comercial</dd>
          </div>
        </dl>
      </div>
    </Dialog>
  );
}
