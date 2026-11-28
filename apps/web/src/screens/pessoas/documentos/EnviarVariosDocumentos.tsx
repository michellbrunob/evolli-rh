import { useEffect, useId, useRef, useState } from "react";
import { FormActions } from "../../../components";
import { plural } from "../../../format/plural";
import { Button, Select, Sheet } from "../../../ui";
import {
  IconeEnviarArquivo,
  IconeFechar,
  IconePlanilha,
} from "../../../ui/icones";
import {
  enviarDocumentoDoColaborador,
  type DocumentoEsperadoApi,
} from "../../../api/colaboradoresClient";
import {
  ACEITA_NO_CAMPO,
  conferirArquivoEscolhido,
  novaChaveDeEnvio,
  tamanhoLegivel,
} from "./documentosDoColaborador";
import {
  itensPorGrupo,
  resumoDoLote,
  sugerirItemPeloNome,
} from "./documentosEsperados";
import { motivoDaFalhaDoEnvio } from "./EnvioDosDocumentos";
import { EstadoDoDocumento } from "./PecasDosDocumentos";

/**
 * T217 — enviar vários arquivos de uma vez (edição do colaborador): arrastar
 * ou escolher; para cada arquivo, o tipo sugerido pelo nome (editável antes
 * de confirmar) e o problema dele, se houver. Cada arquivo sobe à parte,
 * com a própria chave, pelas mesmas regras de formato, tamanho e antivírus
 * do envio de um só; a falha de um não impede os outros.
 */

interface ArquivoDoLote {
  readonly id: string;
  readonly arquivo: File;
  readonly chave: string | null;
  readonly erro: string | null;
  readonly chaveDeEnvio: string;
  readonly envio:
    | { readonly estado: "pronto" }
    | { readonly estado: "enviando" }
    | { readonly estado: "enviado" }
    | { readonly estado: "falhou"; readonly motivo: string };
}

export interface EnviarVariosDocumentosProps {
  readonly aberto: boolean;
  readonly colaboradorId: string;
  readonly itens: readonly DocumentoEsperadoApi[];
  readonly onFechar: () => void;
  /** Ao menos um arquivo foi recebido: quem mostra a lista recarrega. */
  readonly onEnviados: (quantos: number) => void;
}

export function EnviarVariosDocumentos({
  aberto,
  colaboradorId,
  itens,
  onFechar,
  onEnviados,
}: EnviarVariosDocumentosProps) {
  const prefixo = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [lote, setLote] = useState<ArquivoDoLote[]>([]);
  const [arrastando, setArrastando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const pendentes = lote.filter((a) => a.envio.estado !== "enviado");
  const resumo = resumoDoLote(pendentes);
  const grupos = itensPorGrupo(itens);

  // A cada abertura, a lista começa vazia (ao fechar, ela some com o painel).
  useEffect(() => {
    if (aberto) setLote([]);
  }, [aberto]);

  function fechar() {
    onFechar();
  }

  function acrescentar(arquivos: readonly File[]) {
    setLote((atual) => [
      ...atual,
      ...arquivos.map((arquivo) => ({
        id: novaChaveDeEnvio(),
        arquivo,
        chave: sugerirItemPeloNome(arquivo.name, itens)?.chave ?? null,
        erro: conferirArquivoEscolhido(arquivo),
        chaveDeEnvio: novaChaveDeEnvio(),
        envio: { estado: "pronto" as const },
      })),
    ]);
  }

  const mudar = (id: string, sobre: Partial<ArquivoDoLote>) =>
    setLote((atual) =>
      atual.map((a) => (a.id === id ? { ...a, ...sobre } : a)),
    );

  async function enviarTodos() {
    if (!resumo.pronto) return;
    setEnviando(true);
    let recebidos = 0;
    for (const alvo of pendentes) {
      const item = itens.find((i) => i.chave === alvo.chave);
      if (!item) continue;
      mudar(alvo.id, { envio: { estado: "enviando" } });
      try {
        await enviarDocumentoDoColaborador(colaboradorId, {
          categoria: item.categoria,
          ...(item.tipoPersonalizadoId
            ? { tipoPersonalizadoId: item.tipoPersonalizadoId }
            : {}),
          arquivo: alvo.arquivo,
          chaveIdempotencia: alvo.chaveDeEnvio,
        });
        recebidos += 1;
        mudar(alvo.id, { envio: { estado: "enviado" } });
      } catch (falha: unknown) {
        mudar(alvo.id, {
          envio: { estado: "falhou", motivo: motivoDaFalhaDoEnvio(falha) },
        });
      }
    }
    setEnviando(false);
    if (recebidos > 0) onEnviados(recebidos);
    if (recebidos === pendentes.length) fechar();
  }

  return (
    <Sheet
      aberto={aberto}
      titulo="Enviar vários documentos"
      descricao="Escolha os arquivos e confira qual documento é cada um antes de enviar."
      icone={<IconeEnviarArquivo />}
      onFechar={fechar}
      bloqueado={enviando}
      alterado={pendentes.length > 0}
      rodape={
        <div className="documentos__rodape-lote">
          <span className="documentos__texto" role="status">
            {lote.length === 0
              ? "Nenhum arquivo escolhido"
              : [
                  plural(resumo.arquivos, "arquivo", "arquivos"),
                  ...(resumo.semTipo > 0
                    ? [plural(resumo.semTipo, "sem tipo", "sem tipo")]
                    : []),
                  ...(resumo.comProblema > 0
                    ? [
                        plural(
                          resumo.comProblema,
                          "com problema",
                          "com problema",
                        ),
                      ]
                    : []),
                ].join(" · ")}
          </span>
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              disabled={enviando}
              onClick={fechar}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!resumo.pronto || enviando}
              onClick={() => void enviarTodos()}
            >
              {enviando
                ? "Enviando…"
                : resumo.arquivos > 0
                  ? `Enviar ${resumo.arquivos}`
                  : "Enviar"}
            </Button>
          </FormActions>
        </div>
      }
    >
      <button
        type="button"
        className="documentos__soltar"
        data-arrastando={arrastando ? "true" : "false"}
        aria-describedby={`${prefixo}-formatos`}
        disabled={enviando}
        onClick={() => campo.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          acrescentar(Array.from(e.dataTransfer.files));
        }}
      >
        <span className="documentos__soltar-icone" aria-hidden="true">
          <IconeEnviarArquivo />
        </span>
        <span className="documentos__nome">Escolher arquivos</span>
        <span className="documentos__detalhe" id={`${prefixo}-formatos`}>
          ou solte aqui · PDF, DOC, DOCX, JPG, PNG ou WebP, até 10 MB cada
        </span>
      </button>
      <input
        ref={campo}
        type="file"
        multiple
        className="documentos__campo-oculto"
        accept={ACEITA_NO_CAMPO}
        aria-label="Arquivos dos documentos"
        onChange={(evento) => {
          const alvo = evento.currentTarget;
          const arquivos = Array.from(alvo.files ?? []);
          alvo.value = "";
          acrescentar(arquivos);
        }}
      />
      {lote.length > 0 ? (
        <ul className="documentos__lote" aria-label="Arquivos escolhidos">
          {lote.map((a) => (
            <li key={a.id} className="documentos__lote-item">
              <span className="documentos__arquivo-icone" aria-hidden="true">
                <IconePlanilha tamanho={18} />
              </span>
              <span className="documentos__arquivo-texto">
                <span
                  className="documentos__arquivo-nome"
                  title={a.arquivo.name}
                >
                  {a.arquivo.name}
                </span>
                {a.erro ? (
                  <span
                    className="documentos__erro"
                    id={`${prefixo}-${a.id}-erro`}
                  >
                    {a.erro}
                  </span>
                ) : (
                  <span className="documentos__arquivo-tamanho">
                    {tamanhoLegivel(a.arquivo.size)}
                  </span>
                )}
              </span>
              <button
                type="button"
                className="documentos__botao-icone"
                aria-label={`Tirar ${a.arquivo.name}`}
                disabled={enviando || a.envio.estado === "enviado"}
                onClick={() =>
                  setLote((atual) => atual.filter((x) => x.id !== a.id))
                }
              >
                <IconeFechar />
              </button>
              {a.envio.estado === "pronto" || a.envio.estado === "falhou" ? (
                <Select
                  aria-label={`Qual documento é ${a.arquivo.name}?`}
                  value={a.chave ?? ""}
                  disabled={enviando}
                  {...(a.erro
                    ? { "aria-describedby": `${prefixo}-${a.id}-erro` }
                    : {})}
                  onChange={(e) =>
                    mudar(a.id, { chave: e.target.value || null })
                  }
                >
                  <option value="">Qual documento é este?</option>
                  {grupos.map((g) => (
                    <optgroup key={g.grupo} label={g.titulo}>
                      {g.itens.map((i) => (
                        <option key={i.chave} value={i.chave}>
                          {i.rotulo}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              ) : null}
              {a.envio.estado !== "pronto" ? (
                <span className="documentos__lote-estado">
                  {a.envio.estado === "enviando" ? (
                    <EstadoDoDocumento
                      estado="em_verificacao"
                      rotulo="Enviando…"
                    />
                  ) : a.envio.estado === "enviado" ? (
                    <EstadoDoDocumento estado="aprovado" rotulo="Recebido" />
                  ) : (
                    <>
                      <EstadoDoDocumento estado="nao_enviado" />{" "}
                      <span className="documentos__detalhe">
                        {a.envio.motivo}
                      </span>
                    </>
                  )}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Sheet>
  );
}
