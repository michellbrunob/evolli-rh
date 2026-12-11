/**
 * T218 — página do PDI › aba Arquivos (todos os anexos dos pontos) e a
 * janela "Anexar ao ponto": arquivos (PDF, imagem, Word, Excel, PowerPoint,
 * até 10 MB cada, até 20 por ponto) ou um link (curso, vídeo, artigo).
 * O servidor confere formato, macro e antivírus antes de gravar; a recusa
 * volta com o motivo do código.
 */
import { useId, useRef, useState, type DragEvent } from "react";
import type {
  AnexoDoPdi,
  PdiDetalhe,
  PontoDoPdi,
} from "../../../api/pdiClient";
import { ErroDoPdi, extensaoDoArquivo } from "../../../api/pdiClient";
import { Button } from "../../../components/Button";
import { FormActions } from "../../../components/FormActions";
import { plural } from "../../../format/plural";
import { Dialog } from "../../../ui/Dialog";
import {
  IconeEnviarArquivo,
  IconeLink,
  IconeRemover,
} from "../../../ui/icones";
import { ChipDoAnexo } from "./AbaPlanoDoPdi";
import {
  dataCompleta,
  diaDoInstante,
  LIMITES,
  textoDoTamanho,
} from "./regrasDoPdi";
import type { ServicoDoPdi } from "./servicoDoPdi";

export const EXTENSOES_ACEITAS = [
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

const MOTIVO_DO_CODIGO: Readonly<Record<string, string>> = {
  pdi_anexo_vazio: "o arquivo está vazio",
  pdi_anexo_grande_demais: "passa de 10 MB",
  pdi_anexo_formato_invalido: "formato não aceito",
  pdi_anexo_malformado:
    "o arquivo está corrompido ou não corresponde à extensão",
  pdi_anexo_com_macro: "documentos com macro não são aceitos",
  pdi_anexo_reprovado_antivirus: "foi recusado pela verificação de segurança",
  pdi_anexo_limite: "o ponto já tem 20 anexos",
  pdi_anexo_verificacao_indisponivel:
    "a verificação de segurança está indisponível agora; tente mais tarde",
  pdi_anexo_armazenamento_indisponivel:
    "o armazenamento está indisponível agora; tente mais tarde",
};

/** O motivo da recusa de um arquivo, em português. */
export function motivoDaRecusa(erro: unknown): string {
  if (erro instanceof ErroDoPdi) {
    if (erro.codigo && MOTIVO_DO_CODIGO[erro.codigo])
      return MOTIVO_DO_CODIGO[erro.codigo]!;
    if (erro.status === 403) return "você não tem permissão para anexar";
    if (erro.status === 409) return "o PDI não aceita anexos agora";
  }
  return "não foi possível enviar";
}

/** Conferência local antes do envio (o servidor confere de novo). */
export function conferirArquivo(arquivo: File): string | null {
  if (
    !(EXTENSOES_ACEITAS as readonly string[]).includes(
      extensaoDoArquivo(arquivo.name),
    )
  )
    return "formato não aceito";
  if (arquivo.size === 0) return "o arquivo está vazio";
  if (arquivo.size > LIMITES.anexoBytes) return "passa de 10 MB";
  return null;
}

export function AbaArquivosDoPdi({
  pdi,
  onRemover,
}: {
  readonly pdi: PdiDetalhe;
  readonly onRemover: (anexo: AnexoDoPdi) => void;
}) {
  const pontos = new Map(
    pdi.categorias.flatMap((c) => c.pontos).map((p) => [p.id, p]),
  );
  const anexos = [...pdi.anexos].sort((a, b) =>
    b.criadoEm.localeCompare(a.criadoEm),
  );
  const podeRemover = pdi.acoes.includes("anexar");
  return (
    <section className="pdi-arquivos" aria-labelledby="pdi-arquivos-titulo">
      <header className="pdi-plano-pagina__cabeca">
        <span>
          <h2 id="pdi-arquivos-titulo" className="pdi-secao-titulo">
            Arquivos
          </h2>
          <span className="pdi-secao-apoio">
            {anexos.length === 0
              ? "Os anexos dos pontos aparecem aqui."
              : `${plural(anexos.length, "anexo", "anexos")} nos pontos do plano`}
          </span>
        </span>
      </header>
      {anexos.length === 0 ? (
        <p className="pdi-vazio">
          Nenhum arquivo ou link anexado. Use "Anexar" em um ponto do plano.
        </p>
      ) : (
        <table
          className="pdi-historico pdi-arquivos__tabela"
          aria-labelledby="pdi-arquivos-titulo"
        >
          <thead>
            <tr>
              <th scope="col">Anexo</th>
              <th scope="col">Ponto</th>
              <th scope="col">Enviado</th>
              <th scope="col">
                <span className="pdi-so-leitor">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {anexos.map((a) => {
              const p = pontos.get(a.pontoId);
              return (
                <tr key={a.id}>
                  <td data-rotulo="Anexo">
                    <ChipDoAnexo
                      pdiId={pdi.id}
                      anexo={a}
                      podeBaixar={pdi.permissoes.baixarAnexos}
                    />
                    <span className="pdi-historico__apoio">
                      {a.tipo === "link"
                        ? "Link"
                        : (a.formato ?? "Arquivo").toUpperCase()}
                      {a.tamanhoBytes
                        ? ` · ${textoDoTamanho(a.tamanhoBytes)}`
                        : ""}
                    </span>
                  </td>
                  <td data-rotulo="Ponto">
                    {p ? `${p.numero} · ${p.titulo}` : "—"}
                  </td>
                  <td data-rotulo="Enviado">
                    {dataCompleta(diaDoInstante(a.criadoEm))}
                    {a.enviadoPor ? (
                      <span className="pdi-historico__apoio">
                        por {a.enviadoPor}
                      </span>
                    ) : null}
                  </td>
                  <td className="pdi-historico__acao">
                    {podeRemover ? (
                      <button
                        type="button"
                        className="pdi-icone-botao"
                        aria-label={`Remover ${a.nome}`}
                        onClick={() => onRemover(a)}
                      >
                        <IconeRemover tamanho={16} />
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function JanelaDeAnexar({
  pdi,
  ponto,
  servico,
  onFechar,
  onAtualizar,
  onAviso,
}: {
  readonly pdi: PdiDetalhe;
  readonly ponto: PontoDoPdi | null;
  readonly servico: ServicoDoPdi;
  readonly onFechar: () => void;
  readonly onAtualizar: (pdi: PdiDetalhe) => void;
  readonly onAviso: (aviso: {
    titulo: string;
    texto?: string;
    tom?: "sucesso" | "erro";
  }) => void;
}) {
  const id = useId();
  const [modo, setModo] = useState<"arquivo" | "link">("arquivo");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [url, setUrl] = useState("");
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [recusas, setRecusas] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement | null>(null);

  const limpar = () => {
    setArquivos([]);
    setUrl("");
    setNome("");
    setErro(null);
    setRecusas([]);
    setModo("arquivo");
  };
  const fechar = () => {
    if (enviando) return;
    limpar();
    onFechar();
  };

  const acrescentar = (lista: FileList | null) => {
    if (!lista) return;
    setErro(null);
    setArquivos((a) => [...a, ...Array.from(lista)]);
  };

  const enviar = async () => {
    if (!ponto) return;
    setRecusas([]);
    if (modo === "link") {
      const u = url.trim();
      if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(u)) {
        setErro("Cole um endereço que comece com http:// ou https://.");
        return;
      }
      setEnviando(true);
      try {
        const r = await servico.anexarLink(pdi.id, ponto.id, {
          url: u,
          ...(nome.trim() ? { nome: nome.trim() } : {}),
        });
        onAtualizar(r);
        onAviso({ titulo: "Link anexado", texto: ponto.titulo });
        limpar();
        onFechar();
      } catch (e) {
        setErro(`Não foi possível anexar o link: ${motivoDaRecusa(e)}.`);
      } finally {
        setEnviando(false);
      }
      return;
    }
    if (arquivos.length === 0) {
      setErro("Escolha pelo menos um arquivo.");
      return;
    }
    const locais = arquivos.map((a) => [a, conferirArquivo(a)] as const);
    const ruins = locais.filter(([, m]) => m !== null);
    if (ruins.length > 0) {
      setRecusas(ruins.map(([a, m]) => `${a.name}: ${m}.`));
      return;
    }
    setEnviando(true);
    const falhas: string[] = [];
    let ultimo: PdiDetalhe | null = null;
    let enviados = 0;
    for (const a of arquivos) {
      try {
        ultimo = await servico.anexarArquivo(pdi.id, ponto.id, a);
        enviados += 1;
      } catch (e) {
        falhas.push(`${a.name}: ${motivoDaRecusa(e)}.`);
      }
    }
    setEnviando(false);
    if (ultimo) onAtualizar(ultimo);
    if (falhas.length > 0) {
      setRecusas(falhas);
      setArquivos((lista) =>
        lista.filter((a) => falhas.some((f) => f.startsWith(`${a.name}:`))),
      );
      return;
    }
    onAviso({
      titulo:
        enviados === 1 ? "Arquivo anexado" : `${enviados} arquivos anexados`,
      texto: ponto.titulo,
    });
    limpar();
    onFechar();
  };

  const soltar = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setArrastando(false);
    acrescentar(e.dataTransfer.files);
  };

  const rotuloDoEnvio =
    modo === "link"
      ? "Anexar link"
      : arquivos.length > 1
        ? `Anexar ${arquivos.length} arquivos`
        : "Anexar arquivo";

  return (
    <Dialog
      aberto={ponto !== null}
      titulo="Anexar ao ponto"
      {...(ponto ? { subtitulo: `${ponto.numero} · ${ponto.titulo}` } : {})}
      onFechar={fechar}
      bloqueado={enviando}
      alterado={arquivos.length > 0 || url.trim() !== ""}
      rodape={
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
            disabled={enviando}
            onClick={() => void enviar()}
            aria-busy={enviando}
          >
            {enviando ? "Enviando…" : rotuloDoEnvio}
          </Button>
        </FormActions>
      }
    >
      <div
        className="pdi-segmentos pdi-segmentos--largo"
        role="radiogroup"
        aria-label="O que anexar"
      >
        {(["arquivo", "link"] as const).map((m) => (
          <label
            key={m}
            className={
              modo === m ? "pdi-segmento pdi-segmento--marcado" : "pdi-segmento"
            }
          >
            <input
              type="radio"
              name={`${id}-modo`}
              checked={modo === m}
              onChange={() => {
                setModo(m);
                setErro(null);
              }}
            />
            {m === "arquivo" ? "Arquivo" : "Link"}
          </label>
        ))}
      </div>
      {modo === "arquivo" ? (
        <>
          <div
            className={
              arrastando ? "pdi-soltar pdi-soltar--ativo" : "pdi-soltar"
            }
            onDragOver={(e) => {
              e.preventDefault();
              setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={soltar}
          >
            <IconeEnviarArquivo tamanho={22} />
            <p className="pdi-soltar__titulo">Arraste os arquivos para cá</p>
            <p className="pdi-ajuda">
              PDF, imagem (JPG, PNG, WebP), Word, Excel ou PowerPoint, até 10 MB
              cada.
            </p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => entrada.current?.click()}
            >
              Escolher arquivos
            </Button>
            <input
              ref={entrada}
              id={`${id}-arquivos`}
              type="file"
              multiple
              className="pdi-so-leitor"
              aria-label="Arquivos para anexar"
              accept={EXTENSOES_ACEITAS.map((e) => `.${e}`).join(",")}
              onChange={(e) => {
                acrescentar(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
          {arquivos.length > 0 ? (
            <ul className="pdi-lista-arquivos" aria-label="Arquivos escolhidos">
              {arquivos.map((a, i) => (
                <li key={`${a.name}-${i}`}>
                  <span className="pdi-lista-arquivos__nome">{a.name}</span>
                  <span className="pdi-cartao__apoio">
                    {textoDoTamanho(a.size)}
                  </span>
                  <button
                    type="button"
                    className="pdi-icone-botao"
                    aria-label={`Tirar ${a.name}`}
                    disabled={enviando}
                    onClick={() =>
                      setArquivos((x) => x.filter((_, j) => j !== i))
                    }
                  >
                    <IconeRemover tamanho={14} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <div className="pdi-link-anexo">
          <div className="pdi-campo-grupo">
            <label htmlFor={`${id}-url`} className="pdi-rotulo">
              Endereço do link
            </label>
            <input
              id={`${id}-url`}
              className="pdi-campo"
              type="url"
              inputMode="url"
              placeholder="https://"
              value={url}
              maxLength={LIMITES.url}
              aria-invalid={erro ? true : undefined}
              onChange={(e) => {
                setUrl(e.target.value);
                setErro(null);
              }}
            />
          </div>
          <div className="pdi-campo-grupo">
            <label htmlFor={`${id}-nome`} className="pdi-rotulo">
              Nome <span className="pdi-opcional">opcional</span>
            </label>
            <input
              id={`${id}-nome`}
              className="pdi-campo"
              value={nome}
              maxLength={120}
              placeholder="Ex.: Curso de comunicação"
              onChange={(e) => setNome(e.target.value)}
            />
            <p className="pdi-ajuda">
              <IconeLink tamanho={12} /> Sem nome, aparece o endereço do site.
            </p>
          </div>
        </div>
      )}
      {erro ? (
        <p className="pdi-erro" role="alert">
          {erro}
        </p>
      ) : null}
      {recusas.length > 0 ? (
        <div className="pdi-mensagens" role="alert">
          <p>
            {recusas.length === 1
              ? "Um arquivo não foi anexado:"
              : "Alguns arquivos não foram anexados:"}
          </p>
          <ul>
            {recusas.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="pdi-ajuda">
        Quem acompanha o PDI (a pessoa, o gestor e o RH) vê os anexos.
      </p>
    </Dialog>
  );
}
