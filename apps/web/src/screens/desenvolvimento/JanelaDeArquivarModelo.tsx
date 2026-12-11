/**
 * T218 — confirmação de arquivar um modelo da empresa (exclusão lógica no
 * servidor): os PDIs que usaram o modelo ficam com a cópia e o nome.
 */
import { useEffect, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog } from "../../ui";
import { IconeArquivar } from "../../ui/icones";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";

export function JanelaDeArquivarModelo<
  T extends { readonly id: string; readonly nome: string },
>({
  modelo,
  servico,
  onFechar,
  onFeito,
}: {
  readonly modelo: T | null;
  readonly servico: Pick<ServicoDeDesenvolvimento, "arquivarModelo">;
  readonly onFechar: () => void;
  readonly onFeito: (modelo: T) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    setEnviando(false);
    setErro(null);
  }, [modelo]);
  async function confirmar() {
    if (!modelo) return;
    setEnviando(true);
    setErro(null);
    try {
      await servico.arquivarModelo(modelo.id);
      onFeito(modelo);
    } catch (e) {
      const status = (e as { status?: number } | null)?.status;
      setErro(
        status === 404
          ? "Este modelo não está mais disponível. Atualize a lista."
          : "Não foi possível arquivar o modelo. Tente de novo.",
      );
      setEnviando(false);
    }
  }
  return (
    <Dialog
      aberto={modelo !== null}
      titulo="Arquivar modelo?"
      icone={<IconeArquivar tamanho={20} />}
      descricao={
        modelo
          ? `${modelo.nome} sai da lista de modelos. Os PDIs criados com ele continuam iguais.`
          : ""
      }
      bloqueado={enviando}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button data-acao-segura onClick={onFechar} disabled={enviando}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void confirmar()}
            disabled={enviando}
            aria-busy={enviando}
          >
            {enviando ? "Arquivando…" : "Arquivar modelo"}
          </Button>
        </FormActions>
      }
    >
      {erro ? (
        <p className="desenvolvimento__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}
