/**
 * T234 (R-12, R-13) — a pergunta antes de mudar um evento que se repete (Só
 * este · Este e os seguintes · Todos) e a confirmação da exclusão, com o
 * texto conforme quem vê. Sem série, a exclusão só confirma.
 */
import { useEffect, useState } from "react";
import { Button, Dialog } from "../../ui";
import type { EscolhaDaSerie as Escolha, OpcaoDaSerie } from "./regrasDoEvento";

export function EscolhaDaSerie({
  aberta,
  modo,
  titulo,
  texto,
  opcoes,
  enviando,
  onEscolher,
  onCancelar,
}: {
  readonly aberta: boolean;
  readonly modo: "editar" | "excluir";
  readonly titulo: string;
  /** O que acontece (na exclusão, conforme quem vê). */
  readonly texto?: string;
  /** Vazio: não é série, só confirma. */
  readonly opcoes: readonly OpcaoDaSerie[];
  readonly enviando: boolean;
  readonly onEscolher: (escolha: Escolha | null) => void;
  readonly onCancelar: () => void;
}) {
  const primeira = opcoes.find((o) => o.disponivel)?.valor ?? null;
  const [escolha, setEscolha] = useState<Escolha | null>(primeira);
  useEffect(() => {
    if (aberta) setEscolha(primeira);
  }, [aberta, primeira]);
  const excluir = modo === "excluir";

  return (
    <Dialog
      aberto={aberta}
      titulo={titulo}
      {...(texto ? { descricao: texto } : {})}
      onFechar={onCancelar}
      bloqueado={enviando}
      destrutiva={excluir}
      papel={excluir ? "alertdialog" : "dialog"}
      rodape={
        <>
          <Button data-acao-segura="" disabled={enviando} onClick={onCancelar}>
            Cancelar
          </Button>
          <Button
            variant={excluir ? "danger" : "primary"}
            disabled={enviando || (opcoes.length > 0 && escolha === null)}
            onClick={() => onEscolher(opcoes.length > 0 ? escolha : null)}
          >
            {excluir ? "Excluir" : "Salvar"}
          </Button>
        </>
      }
    >
      {opcoes.length > 0 ? (
        <fieldset className="calendario-serie">
          <legend className="calendario-campo__rotulo">
            {excluir
              ? "Este evento se repete. Excluir:"
              : "Este evento se repete. Aplicar a mudança em:"}
          </legend>
          {opcoes.map((o) => (
            <label
              key={o.valor}
              className={`calendario-serie__opcao${o.disponivel ? "" : " calendario-serie__opcao--desabilitada"}`}
            >
              <input
                type="radio"
                name="calendario-serie"
                value={o.valor}
                checked={escolha === o.valor}
                disabled={!o.disponivel}
                onChange={() => setEscolha(o.valor)}
              />
              <span className="calendario-serie__textos">
                <span className="calendario-serie__rotulo">{o.rotulo}</span>
                <span className="calendario__suave">
                  {o.motivo ?? o.descricao}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
    </Dialog>
  );
}
