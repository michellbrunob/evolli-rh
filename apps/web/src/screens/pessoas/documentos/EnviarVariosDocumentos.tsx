import { useEffect, useId, useRef, useState } from "react";
import { FormActions } from "../../../components";
import { plural } from "../../../format/plural";
import { Button, Input, Select, Sheet } from "../../../ui";
import {
  IconeEnviarArquivo,
  IconeFechar,
  IconePlanilha,
} from "../../../ui/icones";
import {
  enviarDocumentoDoColaborador,
  trocarDocumentoDoColaborador,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type LadoDocumento,
  type TipoVinculo,
} from "../../../api/colaboradoresClient";
import {
  ACEITA_NO_CAMPO,
  NOME_DE_OUTROS_MAXIMO,
  conferirArquivoEscolhido,
  conferirConteudoDoArquivo,
  listaDeFormatos,
  novaChaveDeEnvio,
  tamanhoLegivel,
} from "./documentosDoColaborador";
import {
  chaveDoDocumento,
  itensPorGrupo,
  resumoDoLote,
  sugerirItemPeloNome,
  sugerirLadoPeloNome,
} from "./documentosEsperados";
import { falhaDoEnvio } from "./EnvioDosDocumentos";
import { EstadoDoDocumento } from "./PecasDosDocumentos";

/**
 * T217 — enviar vários arquivos de uma vez (edição do colaborador): arrastar
 * ou escolher; para cada arquivo, o tipo sugerido pelo nome (editável antes
 * de confirmar) e o problema dele, se houver. Cada arquivo sobe à parte,
 * com a própria chave, pelas mesmas regras de formato, tamanho e antivírus
 * do envio de um só; a falha de um não impede os outros.
 *
 * 1ª revisão:
 * - R1-01 — um arquivo por tipo: o tipo que já tem documento recebe o novo
 *   como versão nova ("substitui o arquivo atual"); dois arquivos do lote
 *   para o mesmo tipo são problema.
 * - R1-11 — recusa definitiva do servidor vira problema do arquivo (fora do
 *   "Enviar N"); "Outro documento" com nome; o tipo com frente e verso tem
 *   uma opção por lado; o tipo de texto não recebe arquivo; o formato
 *   precisa ser um dos aceitos pelo tipo.
 */

/** "Outro documento", com nome dado aqui. */
const OUTRO = "outros";
/** T224 — o holerite do mês: o RH escolhe a competência (mês/ano). */
const HOLERITE = "holerite";
const SEPARADOR_DO_LADO = "#";

interface ArquivoDoLote {
  readonly id: string;
  readonly arquivo: File;
  /** Opção escolhida: chave do item (com `#frente`/`#verso`) ou "outros". */
  readonly chave: string | null;
  readonly nomeOutro: string;
  /** T224 — no holerite, a competência `AAAA-MM`. */
  readonly competencia: string;
  readonly erro: string | null;
  /** Recusa definitiva do servidor neste arquivo (R1-11). */
  readonly erroDoEnvio: string | null;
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
  /** R2-05 — o vínculo (no PJ, o 1º grupo tem outro nome). */
  readonly tipoVinculo?: TipoVinculo | null;
  /** R1-01 — os documentos já enviados (para substituir em vez de duplicar). */
  readonly documentos?: readonly DocumentoColaboradorApi[];
  readonly onFechar: () => void;
  /** Ao menos um arquivo foi recebido: quem mostra a lista recarrega. */
  readonly onEnviados: (quantos: number) => void;
}

interface Alvo {
  readonly item: DocumentoEsperadoApi | null;
  readonly lado: LadoDocumento | null;
}

/** A opção do seletor: o item e, no tipo com frente e verso, o lado. */
function alvoDaOpcao(
  chave: string | null,
  itens: readonly DocumentoEsperadoApi[],
): Alvo | null {
  if (chave === null) return null;
  if (chave === OUTRO || chave === HOLERITE) return { item: null, lado: null };
  const [chaveDoItem, lado] = chave.split(SEPARADOR_DO_LADO);
  const item = itens.find((i) => i.chave === chaveDoItem);
  if (!item) return null;
  return { item, lado: (lado as LadoDocumento | undefined) ?? null };
}

/** O documento já enviado que o arquivo substitui, ou `null` (R1-01). */
function documentoQueSubstitui(
  alvo: Alvo | null,
  documentos: readonly DocumentoColaboradorApi[],
): DocumentoColaboradorApi | null {
  if (!alvo?.item) return null;
  const { item, lado } = alvo;
  return (
    documentos.find(
      (d) => chaveDoDocumento(d) === item.chave && (d.lado ?? null) === lado,
    ) ?? null
  );
}

const extensaoDe = (nome: string) =>
  nome.slice(nome.lastIndexOf(".") + 1).toLowerCase();

/** O formato aceito pelo tipo (R1-06): só os marcados, quando o tipo diz. */
function aceitoPeloTipo(arquivo: File, item: DocumentoEsperadoApi): boolean {
  if (!item.formatos) return true;
  const extensao = extensaoDe(arquivo.name);
  const formato = extensao === "jpeg" ? "jpg" : extensao;
  return (item.formatos as readonly string[]).includes(formato);
}

export function EnviarVariosDocumentos({
  aberto,
  colaboradorId,
  itens,
  tipoVinculo = null,
  documentos = [],
  onFechar,
  onEnviados,
}: EnviarVariosDocumentosProps) {
  const prefixo = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [lote, setLote] = useState<ArquivoDoLote[]>([]);
  const [arrastando, setArrastando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  // R1-06 — o tipo de texto não recebe arquivo.
  const deArquivo = itens.filter((i) => i.resposta !== "texto");
  const grupos = itensPorGrupo(deArquivo, tipoVinculo);
  const pendentes = lote.filter((a) => a.envio.estado !== "enviado");

  /** O problema de um arquivo no lote, além do formato e do tamanho. */
  function problemaDe(a: ArquivoDoLote): string | null {
    if (a.erro) return a.erro;
    if (a.erroDoEnvio) return a.erroDoEnvio;
    const alvo = alvoDaOpcao(a.chave, deArquivo);
    if (!alvo?.item) return null;
    if (!aceitoPeloTipo(a.arquivo, alvo.item)) {
      return `${alvo.item.rotulo} aceita só ${listaDeFormatos(
        alvo.item.formatos ?? [],
      )}.`;
    }
    // R1-01 — um arquivo por tipo (e por lado): o lote não manda dois.
    const mesmoAlvo = pendentes.filter((x) => x.chave === a.chave);
    if (mesmoAlvo.length > 1 && mesmoAlvo[0]!.id !== a.id) {
      return "Outro arquivo da lista já vai para este documento.";
    }
    return null;
  }

  /**
   * Sem tipo: nenhum escolhido, "Outro documento" ainda sem nome ou o
   * holerite ainda sem o mês.
   */
  const semTipo = (a: ArquivoDoLote) =>
    a.chave === null ||
    (a.chave === OUTRO && a.nomeOutro.trim() === "") ||
    (a.chave === HOLERITE && !/^\d{4}-\d{2}$/.test(a.competencia));

  const resumo = resumoDoLote(
    pendentes.map((a) => ({
      chave: semTipo(a) ? null : a.chave,
      erro: problemaDe(a),
    })),
  );

  // A cada abertura, a lista começa vazia (ao fechar, ela some com o painel).
  useEffect(() => {
    if (aberto) setLote([]);
  }, [aberto]);

  function opcaoSugerida(arquivo: File): string | null {
    const item = sugerirItemPeloNome(arquivo.name, deArquivo);
    if (!item) return null;
    // R4-05 — o lado pela pista do nome ("verso"); sem ela, a frente.
    return item.frenteVerso
      ? `${item.chave}${SEPARADOR_DO_LADO}${sugerirLadoPeloNome(arquivo.name)}`
      : item.chave;
  }

  async function acrescentar(arquivos: readonly File[]) {
    // R3-02 — o conteúdo (primeiros bytes) é conferido ANTES de o arquivo
    // entrar na lista: o falso já aparece recusado, e nunca chega a subir.
    const novos = await Promise.all(
      arquivos.map(async (arquivo) => ({
        id: novaChaveDeEnvio(),
        arquivo,
        chave: opcaoSugerida(arquivo),
        nomeOutro: "",
        competencia: "",
        erro:
          conferirArquivoEscolhido(arquivo) ??
          (await conferirConteudoDoArquivo(arquivo)),
        erroDoEnvio: null,
        chaveDeEnvio: novaChaveDeEnvio(),
        envio: { estado: "pronto" as const },
      })),
    );
    setLote((atual) => [...atual, ...novos]);
  }

  const mudar = (id: string, sobre: Partial<ArquivoDoLote>) =>
    setLote((atual) =>
      atual.map((a) => (a.id === id ? { ...a, ...sobre } : a)),
    );

  async function enviarUm(a: ArquivoDoLote, alvo: Alvo) {
    const atual = documentoQueSubstitui(alvo, documentos);
    if (atual) {
      return trocarDocumentoDoColaborador(
        colaboradorId,
        atual.id,
        a.arquivo,
        a.chaveDeEnvio,
      );
    }
    const pedido = alvo.item
      ? {
          categoria: alvo.item.categoria,
          ...(alvo.item.tipoPersonalizadoId
            ? { tipoPersonalizadoId: alvo.item.tipoPersonalizadoId }
            : {}),
          ...(alvo.lado ? { lado: alvo.lado } : {}),
        }
      : a.chave === HOLERITE
        ? { categoria: "holerite" as const, competencia: a.competencia }
        : { categoria: "outros" as const, nome: a.nomeOutro.trim() };
    try {
      return await enviarDocumentoDoColaborador(colaboradorId, {
        ...pedido,
        arquivo: a.arquivo,
        chaveIdempotencia: a.chaveDeEnvio,
      });
    } catch (falha: unknown) {
      // R1-01 — o tipo ganhou documento nesse meio-tempo: vira versão nova.
      const { codigo, documentoId } = (falha ?? {}) as {
        codigo?: unknown;
        documentoId?: unknown;
      };
      if (
        codigo === "documento_tipo_ja_enviado" &&
        typeof documentoId === "string"
      ) {
        return trocarDocumentoDoColaborador(
          colaboradorId,
          documentoId,
          a.arquivo,
          a.chaveDeEnvio,
        );
      }
      throw falha;
    }
  }

  async function enviarTodos() {
    if (!resumo.pronto) return;
    setEnviando(true);
    let recebidos = 0;
    let restantes = 0;
    for (const a of pendentes) {
      const alvo = alvoDaOpcao(a.chave, deArquivo);
      if (!alvo) continue;
      mudar(a.id, { envio: { estado: "enviando" } });
      try {
        await enviarUm(a, alvo);
        recebidos += 1;
        mudar(a.id, { envio: { estado: "enviado" } });
      } catch (erro: unknown) {
        restantes += 1;
        const falha = falhaDoEnvio(erro);
        // R1-11 — recusa definitiva: problema do arquivo (tirar ou trocar
        // o tipo); transitória: pode ir de novo com a mesma chave.
        mudar(
          a.id,
          falha.transitoria
            ? { envio: { estado: "falhou", motivo: falha.motivo } }
            : { envio: { estado: "pronto" }, erroDoEnvio: falha.motivo },
        );
      }
    }
    setEnviando(false);
    if (recebidos > 0) onEnviados(recebidos);
    if (restantes === 0) onFechar();
  }

  return (
    <Sheet
      aberto={aberto}
      titulo="Enviar vários documentos"
      descricao="Escolha os arquivos e confira qual documento é cada um antes de enviar."
      icone={<IconeEnviarArquivo />}
      onFechar={onFechar}
      bloqueado={enviando}
      alterado={pendentes.length > 0}
      rodape={
        <div className="documentos__rodape-lote">
          <span className="documentos__texto" role="status">
            {pendentes.length === 0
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
              onClick={onFechar}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!resumo.pronto || enviando}
              onClick={() => void enviarTodos()}
              aria-busy={enviando}
            >
              {enviando
                ? "Enviando…"
                : resumo.pronto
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
          void acrescentar(Array.from(e.dataTransfer.files));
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
          void acrescentar(arquivos);
        }}
      />
      {lote.length > 0 ? (
        <ul className="documentos__lote" aria-label="Arquivos escolhidos">
          {lote.map((a) => {
            const editavel =
              a.envio.estado === "pronto" || a.envio.estado === "falhou";
            const problema = editavel ? problemaDe(a) : null;
            const alvo = alvoDaOpcao(a.chave, deArquivo);
            const substitui =
              editavel && documentoQueSubstitui(alvo, documentos) !== null;
            return (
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
                  {problema ? (
                    <span
                      className="documentos__erro"
                      id={`${prefixo}-${a.id}-erro`}
                    >
                      {problema}
                    </span>
                  ) : (
                    <span className="documentos__arquivo-tamanho">
                      {tamanhoLegivel(a.arquivo.size)}
                      {substitui ? " · substitui o arquivo atual" : ""}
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
                {editavel ? (
                  <Select
                    aria-label={`Qual documento é ${a.arquivo.name}?`}
                    value={a.chave ?? ""}
                    disabled={enviando}
                    {...(problema
                      ? { "aria-describedby": `${prefixo}-${a.id}-erro` }
                      : {})}
                    onChange={(e) =>
                      mudar(a.id, {
                        chave: e.target.value || null,
                        // Outro tipo: a recusa anterior pode não valer mais.
                        erroDoEnvio: null,
                      })
                    }
                  >
                    <option value="">Qual documento é este?</option>
                    {grupos.map((g) => (
                      <optgroup key={g.grupo} label={g.titulo}>
                        {g.itens.flatMap((i) =>
                          i.frenteVerso
                            ? (["frente", "verso"] as const).map((lado) => (
                                <option
                                  key={`${i.chave}${SEPARADOR_DO_LADO}${lado}`}
                                  value={`${i.chave}${SEPARADOR_DO_LADO}${lado}`}
                                >
                                  {`${i.rotulo} — ${lado}`}
                                </option>
                              ))
                            : [
                                <option key={i.chave} value={i.chave}>
                                  {i.rotulo}
                                </option>,
                              ],
                        )}
                      </optgroup>
                    ))}
                    <optgroup label="Fora da lista">
                      <option value={HOLERITE}>
                        Holerite (escolher o mês)
                      </option>
                      <option value={OUTRO}>Outro documento (dar nome)</option>
                    </optgroup>
                  </Select>
                ) : null}
                {a.chave === OUTRO && editavel ? (
                  <Input
                    aria-label={`Nome do documento ${a.arquivo.name}`}
                    value={a.nomeOutro}
                    maxLength={NOME_DE_OUTROS_MAXIMO}
                    placeholder="Ex.: Contrato de experiência"
                    disabled={enviando}
                    className="documentos__lote-nome"
                    onChange={(e) =>
                      mudar(a.id, {
                        nomeOutro: e.target.value,
                        erroDoEnvio: null,
                      })
                    }
                  />
                ) : null}
                {a.chave === HOLERITE && editavel ? (
                  <Input
                    type="month"
                    aria-label={`Mês do holerite ${a.arquivo.name}`}
                    value={a.competencia}
                    disabled={enviando}
                    className="documentos__lote-nome"
                    onChange={(e) =>
                      mudar(a.id, {
                        competencia: e.target.value,
                        erroDoEnvio: null,
                      })
                    }
                  />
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
            );
          })}
        </ul>
      ) : null}
    </Sheet>
  );
}
