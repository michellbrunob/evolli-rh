/**
 * T238 — R-182: os arquivos de uma mensagem (abertura ou resposta). Cada
 * arquivo sobe na hora; a mensagem leva só os ids. Até 5 por mensagem.
 */
import { useRef, useState } from "react";
import {
  type AnexoDoSuporte,
  type ClienteDoSuporte,
  ErroDoSuporte,
  LIMITES_DO_SUPORTE,
} from "../../api/suporteClient";
import { plural } from "../../format/plural";
import { IconeEnviarArquivo, IconeRemover } from "../../ui/icones";
import { MENSAGEM_DO_ANEXO, tamanhoLegivel } from "./regrasDoSuporte";

export const EXTENSOES_DO_SUPORTE = [
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "doc",
  "docx",
  "xlsx",
  "pptx",
] as const;

export function CaixaDeAnexos({
  id,
  anexos,
  onMudar,
  cliente,
  desabilitado = false,
  rotulo = "Anexar arquivo",
}: {
  readonly id: string;
  readonly anexos: readonly AnexoDoSuporte[];
  readonly onMudar: (anexos: readonly AnexoDoSuporte[]) => void;
  readonly cliente: ClienteDoSuporte;
  readonly desabilitado?: boolean;
  readonly rotulo?: string;
}) {
  const entrada = useRef<HTMLInputElement | null>(null);
  const [enviando, setEnviando] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const restantes = LIMITES_DO_SUPORTE.anexosPorMensagem - anexos.length;

  async function escolher(arquivos: FileList | null) {
    if (!arquivos || arquivos.length === 0) return;
    const lista = [...arquivos];
    setErro(null);
    if (lista.length > restantes) {
      setErro(
        `No máximo ${LIMITES_DO_SUPORTE.anexosPorMensagem} arquivos por mensagem.`,
      );
      return;
    }
    let atuais = anexos;
    for (const arquivo of lista) {
      if (arquivo.size > LIMITES_DO_SUPORTE.anexoMaximoBytes) {
        setErro(`"${arquivo.name}": ${MENSAGEM_DO_ANEXO.anexo_grande_demais}`);
        continue;
      }
      setEnviando((n) => n + 1);
      try {
        const novo = await cliente.enviarAnexo(arquivo);
        atuais = [...atuais, novo];
        onMudar(atuais);
      } catch (e) {
        const motivo =
          e instanceof ErroDoSuporte && e.codigo
            ? MENSAGEM_DO_ANEXO[e.codigo]
            : undefined;
        setErro(
          `"${arquivo.name}": ${motivo ?? "não foi possível enviar. Tente de novo."}`,
        );
      } finally {
        setEnviando((n) => n - 1);
      }
    }
  }

  function remover(anexo: AnexoDoSuporte) {
    onMudar(anexos.filter((a) => a.id !== anexo.id));
    // Some do servidor também; se falhar, a limpeza diária apaga.
    void cliente.descartarAnexo(anexo.id).catch(() => undefined);
  }

  return (
    <div className="suporte__anexos">
      {anexos.length > 0 ? (
        <ul className="suporte__anexos-lista" aria-label="Arquivos anexados">
          {anexos.map((a) => (
            <li key={a.id} className="suporte__anexo">
              <span className="suporte__anexo-nome">{a.nome}</span>
              <span className="suporte__anexo-tamanho">
                {tamanhoLegivel(a.tamanhoBytes)}
              </span>
              <button
                type="button"
                className="suporte__icone-botao"
                aria-label={`Remover ${a.nome}`}
                disabled={desabilitado}
                onClick={() => remover(a)}
              >
                <IconeRemover tamanho={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="suporte__anexos-acoes">
        <input
          ref={entrada}
          id={id}
          type="file"
          multiple
          hidden
          accept={EXTENSOES_DO_SUPORTE.map((e) => `.${e}`).join(",")}
          onChange={(e) => {
            void escolher(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="evolli-button evolli-button--secondary"
          disabled={desabilitado || restantes <= 0 || enviando > 0}
          aria-describedby={`${id}-ajuda`}
          onClick={() => entrada.current?.click()}
          aria-busy={enviando > 0}
        >
          <IconeEnviarArquivo tamanho={16} />
          {enviando > 0 ? "Enviando arquivo…" : rotulo}
        </button>
        <span className="suporte__ajuda" id={`${id}-ajuda`}>
          {restantes > 0
            ? `Imagens, PDF, planilhas ou documentos, até 10 MB. ${
                restantes === 1
                  ? "Cabe mais 1 arquivo."
                  : `Cabem mais ${plural(restantes, "arquivo", "arquivos")}.`
              }`
            : "Limite de 5 arquivos nesta mensagem."}
        </span>
      </div>
      {erro ? (
        <p className="suporte__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
