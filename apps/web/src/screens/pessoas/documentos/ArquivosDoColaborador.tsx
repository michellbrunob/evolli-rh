import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FormActions, StatusBadge } from "../../../components";
import { Button, Dialog, Input } from "../../../ui";
import {
  AvisoFlutuante,
  type ConteudoDoAviso,
} from "../../../ui/AvisoFlutuante";
import {
  IconeBaixarArquivo,
  IconeEnviarArquivo,
  IconeMais,
  IconeModeloDoDocumento,
  IconeRemover,
  IconeTentarDeNovo,
  IconeVer,
} from "../../../ui/icones";
import {
  enviarDocumentoDoColaborador,
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  obterArquivoDoDocumento,
  responderDocumentoEmTexto,
  removerDocumentoDoColaborador,
  revisarDocumentoDoColaborador,
  trocarDocumentoDoColaborador,
  verDocumentoDoColaborador,
  verificarDocumentoDeNovo,
  type DecisaoDaRevisao,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type GrupoDocumento,
  type LadoDocumento,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import {
  ACEITA_NO_CAMPO,
  NOME_DE_OUTROS_MAXIMO,
  conferirArquivoEscolhido,
  conferirConteudoDoArquivo,
  conferirNomeDeOutros,
  consumirFocoNoDocumento,
  descricaoDoArquivo,
  diaDoEnvio,
  temArquivo,
  falhaDaAcao,
  listaDeFormatos,
  nomeDoDocumento,
  novaChaveDeEnvio,
  podeVerNoNavegador,
  rotuloComLado,
  tamanhoLegivel,
} from "./documentosDoColaborador";
import {
  ROTULO_DA_REVISAO,
  chaveDoDocumento,
  documentosForaDaLista,
  itensPorGrupo,
  ladoValeParaOItem,
  obrigatoriosAtendidos,
  pendenciasDaLista,
  situacaoDaRevisao,
} from "./documentosEsperados";
import { ROTULO_DO_TIPO_DE_VINCULO } from "../edicao/dadosProfissionais";
import { baixarArquivo } from "../../dashboard/exportacao";
import { motivoDaFalhaDoEnvio } from "./EnvioDosDocumentos";
import { EnviarVariosDocumentos } from "./EnviarVariosDocumentos";
import { TiposDeDocumentoDaEmpresa } from "./TiposDeDocumentoDaEmpresa";
import {
  ArquivoDaLinha,
  BotaoDoModelo,
  baixarModeloDoTipo,
  EstadoDoDocumento,
  Exigencia,
  JanelaDeRemover,
  avisoDeRemocao,
  LinhaDoDocumento,
  Norma,
  MenuDoArquivo,
  naLinha,
  useFocoDepois,
  type AcaoDoMenu,
} from "./PecasDosDocumentos";
import { Esqueleto } from "../../../ui/movimento";

/**
 * T213 — documentos do colaborador (ADR 0021): a lista com o estado de cada
 * arquivo e, para RH e DP, enviar, ver, baixar, trocar, verificar de novo e
 * remover. O `master_tecnico` vê só a lista e o estado. O arquivo nunca vem
 * de URL do armazenamento: sempre pela rota autenticada da API.
 *
 * T217 — a lista segue o VÍNCULO do colaborador (exigidos por lei, pedidos
 * pela empresa e "se a pessoa tiver", cada um obrigatório, opcional ou "se
 * aplicar"), com os tipos próprios da empresa, o envio de vários arquivos e
 * a revisão do que estiver aguardando (aprovar, reprovar, pedir correção).
 */

export interface ArquivosDoColaboradorProps {
  readonly colaboradorId: string;
  /** RH e DP: enviam, baixam, trocam, revisam e removem. */
  readonly podeOperar: boolean;
  /** T215 — a lista a cada carga. */
  readonly onDocumentos?: (documentos: DocumentoColaboradorApi[]) => void;
  /** T217 — quantos obrigatórios do vínculo faltam (o ponto no menu). */
  readonly onPendencias?: (pendentes: number) => void;
}

type ItemDoPedido = Pick<
  DocumentoEsperadoApi,
  "chave" | "categoria" | "tipoPersonalizadoId" | "formatos"
>;

type Pedido =
  | {
      readonly tipo: "novo";
      readonly item: ItemDoPedido;
      readonly nome?: string;
      /** T217 (R1-06) — o lado, no tipo com frente e verso. */
      readonly lado?: LadoDocumento;
    }
  | { readonly tipo: "troca"; readonly documento: DocumentoColaboradorApi };

/** T217 (R1-06) — a resposta em texto de um tipo próprio, na janela. */
interface Preenchendo {
  readonly tipoPersonalizadoId: string;
  readonly rotulo: string;
  readonly atual: string;
  /** T217 (R2-13) — a orientação do tipo, mostrada na janela. */
  readonly orientacao: string | null;
}

/** A linha do item; no tipo com frente e verso, uma por lado. */
const chaveDaLinha = (chave: string, lado?: LadoDocumento | null) =>
  lado ? `${chave}#${lado}` : chave;

/** O que o campo de arquivo oferece para o item (R1-06: os formatos do tipo). */
function aceitaNoCampoDo(item: ItemDoPedido | null): string {
  if (!item?.formatos) return ACEITA_NO_CAMPO;
  return item.formatos
    .flatMap((f) => (f === "jpg" ? [".jpg", ".jpeg"] : [`.${f}`]))
    .join(",");
}

/** O arquivo está num dos formatos do tipo? (sem lista: os do sistema). */
function aceitoPeloItem(arquivo: File, item: ItemDoPedido): boolean {
  if (!item.formatos) return true;
  const extensao = arquivo.name.slice(arquivo.name.lastIndexOf(".") + 1);
  const formato = extensao.toLowerCase() === "jpeg" ? "jpg" : extensao;
  return (item.formatos as readonly string[]).includes(formato.toLowerCase());
}

interface Revisando {
  readonly documento: DocumentoColaboradorApi;
  readonly decisao: Exclude<DecisaoDaRevisao, "aprovar">;
}

const ITEM_OUTROS: ItemDoPedido = {
  chave: "outros",
  categoria: "outros",
  tipoPersonalizadoId: null,
};

export const MOTIVO_DA_REVISAO_MAXIMO = 500;
/** T217 (R1-06) — a resposta em texto de um tipo próprio. */
export const VALOR_DO_TEXTO_MAXIMO = 200;

/**
 * O dia do envio, pelo formatador central da ficha. R5-02 — no fuso de
 * negócio (America/Sao_Paulo), nunca o dia UTC: o envio às 21:43 de
 * Brasília é do mesmo dia, não do seguinte.
 */
const dataCurta = diaDoEnvio;

const VARIANTE_DA_REVISAO = {
  aguardando_revisao: "info",
  reprovado: "danger",
  correcao_pedida: "warning",
} as const;

export function ArquivosDoColaborador({
  colaboradorId,
  podeOperar,
  onDocumentos,
  onPendencias,
}: ArquivosDoColaboradorProps) {
  const prefixo = useId();
  const [documentos, setDocumentos] = useState<
    DocumentoColaboradorApi[] | null
  >(null);
  const [lista, setLista] = useState<ListaEsperadaApi | null>(null);
  const [falhaDaLista, setFalhaDaLista] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [aviso, setAvisoFlutuante] = useState<ConteudoDoAviso | null>(null);
  const contadorDeAvisos = useRef(0);
  /** T217 (R1-08) — sucesso e erro no aviso flutuante (região viva). */
  const setAviso = (titulo: string, tom?: "erro") => {
    contadorDeAvisos.current += 1;
    setAvisoFlutuante({
      id: contadorDeAvisos.current,
      titulo,
      ...(tom ? { tom } : {}),
    });
  };
  const motivoDaJanelaRef = useRef<HTMLTextAreaElement>(null);
  const [removendo, setRemovendo] = useState<DocumentoColaboradorApi | null>(
    null,
  );
  const [revisando, setRevisando] = useState<Revisando | null>(null);
  const [preenchendo, setPreenchendo] = useState<Preenchendo | null>(null);
  const [valorDoTexto, setValorDoTexto] = useState("");
  const [erroDoTexto, setErroDoTexto] = useState<string | null>(null);
  const [salvandoTexto, setSalvandoTexto] = useState(false);
  const campoDoTextoRef = useRef<HTMLInputElement>(null);
  // Ao abrir a janela de preencher, o valor atual (ou vazio).
  useEffect(() => {
    if (preenchendo) {
      setValorDoTexto(preenchendo.atual);
      setErroDoTexto(null);
    }
  }, [preenchendo]);
  const [motivo, setMotivo] = useState("");
  const [erroDoMotivo, setErroDoMotivo] = useState<string | null>(null);
  const [enviandoVarios, setEnviandoVarios] = useState(false);
  const [tipos, setTipos] = useState<{
    readonly aberto: boolean;
    readonly grupo: GrupoDocumento | null;
  }>({ aberto: false, grupo: null });
  const [novoNome, setNovoNome] = useState("");
  const [erroDoNome, setErroDoNome] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const pedido = useRef<Pedido | null>(null);
  const focar = useFocoDepois();
  // Os textos da janela de revisão ficam os mesmos enquanto ela fecha.
  const decisaoDaJanela = useRef<Revisando["decisao"]>("reprovar");
  // T217 (R1-11) — e o nome do documento, dito na janela.
  const nomeDaRevisao = useRef("");
  if (revisando) {
    decisaoDaJanela.current = revisando.decisao;
    nomeDaRevisao.current = nomeDoDocumento(revisando.documento);
  }
  const pedindoCorrecao = decisaoDaJanela.current === "pedir_correcao";

  // Linhas da lista: um documento, ou o item ainda pendente.
  const linhaDoArquivo = (documentoId: string) => `${prefixo}-${documentoId}`;
  const linhaPendenteDe = (chave: string) => `${prefixo}-pendente-${chave}`;
  const campoNovo = () => document.getElementById(`${prefixo}-novo`);
  const tituloDaLista = () => document.getElementById(`${prefixo}-titulo`);
  /**
   * Depois de remover: o "Enviar arquivo" do item, se ele voltou a
   * Pendente; senão o próximo arquivo do mesmo item; em "Outros", o campo
   * Nome do documento. R5-03 — nunca o corpo da página: sem nenhum deles,
   * o título da lista.
   */
  const depoisDeRemover =
    (documento: DocumentoColaboradorApi) => (): HTMLElement | null => {
      if (documento.categoria === "outros")
        return campoNovo() ?? tituloDaLista();
      const chave = chaveDoDocumento(documento);
      return (
        naLinha(linhaPendenteDe(chave), "enviar")() ??
        document.querySelector<HTMLElement>(
          `[data-categoria="${chave.replace(/["\\]/g, "\\$&")}"] [data-foco]`,
        ) ??
        campoNovo() ??
        tituloDaLista()
      );
    };

  const carregar = useCallback(async () => {
    try {
      const [docs, esperados] = await Promise.all([
        listarDocumentosDoColaborador(colaboradorId),
        listarDocumentosEsperados(colaboradorId),
      ]);
      setDocumentos(docs);
      setLista(
        esperados && Array.isArray(esperados.itens)
          ? esperados
          : { tipoVinculo: null, itens: [] },
      );
      setFalhaDaLista(null);
    } catch {
      setFalhaDaLista(
        "Não foi possível carregar os documentos agora. Tente de novo.",
      );
    }
  }, [colaboradorId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // T217 (R1-12, R2-01) — "Revisar" na ficha: a linha pedida recebe o foco
  // (o "⋯", com as ações de revisão) assim que a lista chega. O pedido só é
  // consumido aqui, com a lista na tela: no StrictMode o efeito de montagem
  // roda duas vezes e não pode gastar o pedido antes da hora.
  useEffect(() => {
    if (!documentos || !lista) return;
    const alvo = consumirFocoNoDocumento(colaboradorId);
    if (!alvo) return;
    focar(() => {
      const botao = naLinha(linhaDoArquivo(alvo), "menu")();
      botao?.scrollIntoView?.({ block: "center" });
      return botao;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentos, lista]);

  // Quem mostra a pendência fora daqui recebe cada lista nova.
  const avisarLista = useRef(onDocumentos);
  avisarLista.current = onDocumentos;
  const avisarPendencias = useRef(onPendencias);
  avisarPendencias.current = onPendencias;
  useEffect(() => {
    if (!documentos) return;
    avisarLista.current?.(documentos);
    if (lista) {
      avisarPendencias.current?.(pendenciasDaLista(lista.itens, documentos));
    }
  }, [documentos, lista]);

  const marcarErro = (chave: string, erro: string | null) =>
    setErros((atual) => {
      const resto = { ...atual };
      delete resto[chave];
      return erro ? { ...resto, [chave]: erro } : resto;
    });

  function pedirArquivo(novo: Pedido) {
    pedido.current = novo;
    // R1-06 — o campo oferece só os formatos do tipo.
    if (campo.current) {
      campo.current.accept = aceitaNoCampoDo(
        novo.tipo === "novo" ? novo.item : null,
      );
    }
    campo.current?.click();
  }

  async function aoEscolher(arquivo: File | undefined) {
    const atual = pedido.current;
    pedido.current = null;
    if (!arquivo || !atual) return;
    const chave =
      atual.tipo === "troca"
        ? atual.documento.id
        : atual.nome
          ? `outros-novo`
          : chaveDaLinha(atual.item.chave, atual.lado);
    /** Sem arquivo novo: onde a pessoa estava (Enviar, ou Ver/⋯ na troca). */
    const focarDeVolta = () =>
      focar(
        atual.tipo === "troca"
          ? naLinha(linhaDoArquivo(atual.documento.id), "ver", "menu")
          : atual.nome
            ? campoNovo
            : naLinha(
                linhaPendenteDe(chaveDaLinha(atual.item.chave, atual.lado)),
                "enviar",
              ),
      );
    // R3-02 — o conteúdo (primeiros bytes) é conferido na hora, antes de
    // qualquer envio; o servidor segue como a guarda final.
    const erro =
      conferirArquivoEscolhido(arquivo) ??
      (atual.tipo === "novo" &&
      atual.item.formatos &&
      !aceitoPeloItem(arquivo, atual.item)
        ? `Este documento aceita só ${listaDeFormatos(atual.item.formatos)}.`
        : null) ??
      (await conferirConteudoDoArquivo(arquivo));
    marcarErro(chave, erro);
    if (erro) {
      focarDeVolta();
      return;
    }
    setOcupado(chave);
    try {
      const gravado =
        atual.tipo === "troca"
          ? await trocarDocumentoDoColaborador(
              colaboradorId,
              atual.documento.id,
              arquivo,
              novaChaveDeEnvio(),
            )
          : await enviarDocumentoDoColaborador(colaboradorId, {
              categoria: atual.item.categoria,
              ...(atual.nome ? { nome: atual.nome } : {}),
              ...(atual.item.tipoPersonalizadoId
                ? { tipoPersonalizadoId: atual.item.tipoPersonalizadoId }
                : {}),
              ...(atual.lado ? { lado: atual.lado } : {}),
              arquivo,
              chaveIdempotencia: novaChaveDeEnvio(),
            });
      setAviso(`${nomeDoDocumento(gravado)}: arquivo recebido.`);
      if (atual.tipo === "novo" && atual.nome) setNovoNome("");
      await carregar();
      // Arquivo recebido: "Ver" se aprovado; senão o "⋯" da linha.
      focar(naLinha(linhaDoArquivo(gravado.id), "ver", "menu"));
    } catch (falha: unknown) {
      marcarErro(chave, motivoDaFalhaDoEnvio(falha));
      // R1-01 — o tipo ganhou arquivo em outro lugar: mostra o estado atual.
      if (
        (falha as { codigo?: unknown })?.codigo === "documento_tipo_ja_enviado"
      ) {
        await carregar();
      }
      focarDeVolta();
    } finally {
      setOcupado(null);
    }
  }

  async function executar(
    documento: DocumentoColaboradorApi,
    acao: () => Promise<unknown>,
    sucesso?: string,
    focoDepois?: () => HTMLElement | null,
  ) {
    setOcupado(documento.id);
    marcarErro(documento.id, null);
    try {
      await acao();
      if (sucesso) setAviso(sucesso);
      await carregar();
      if (focoDepois) focar(focoDepois);
    } catch (erro: unknown) {
      // T217 (R1-04) — recusa conhecida (já revisado, saiu da lista…) diz
      // o que houve e mostra o estado atual.
      const motivo = falhaDaAcao(
        erro,
        "Não foi possível concluir agora. Tente de novo.",
      );
      setAviso(motivo.texto, "erro");
      if (motivo.recarregar) await carregar();
      if (focoDepois) focar(naLinha(linhaDoArquivo(documento.id), "menu"));
    } finally {
      setOcupado(null);
    }
  }

  function adicionarOutro() {
    const existentes = (documentos ?? [])
      .filter((d) => d.categoria === "outros")
      .map((d) => d.nome ?? "");
    const erro = conferirNomeDeOutros(novoNome, existentes);
    setErroDoNome(erro);
    if (erro) return;
    pedirArquivo({ tipo: "novo", item: ITEM_OUTROS, nome: novoNome.trim() });
  }

  /** T217 (R1-06) — salva a resposta em texto (primeira ou versão nova). */
  async function salvarTexto() {
    const alvo = preenchendo;
    if (!alvo) return;
    const valor = valorDoTexto.trim();
    if (valor === "") {
      setErroDoTexto("Escreva a resposta.");
      return;
    }
    setSalvandoTexto(true);
    try {
      const gravado = await responderDocumentoEmTexto(
        colaboradorId,
        alvo.tipoPersonalizadoId,
        valor,
      );
      setPreenchendo(null);
      setAviso(`${alvo.rotulo}: resposta salva.`);
      await carregar();
      focar(naLinha(linhaDoArquivo(gravado.id), "menu"));
    } catch (erro: unknown) {
      const codigo = (erro as { codigo?: unknown })?.codigo;
      setErroDoTexto(
        codigo === "documento_valor_invalido"
          ? `Use até ${VALOR_DO_TEXTO_MAXIMO} caracteres, sem quebras de linha.`
          : codigo === "documento_valor_obrigatorio"
            ? "Escreva a resposta."
            : motivoDaFalhaDoEnvio(erro),
      );
    } finally {
      setSalvandoTexto(false);
    }
  }

  function fecharRevisao() {
    setRevisando(null);
    setMotivo("");
    setErroDoMotivo(null);
  }

  /** Reprovar ou pedir correção: o motivo é obrigatório. */
  function confirmarRevisao() {
    const alvo = revisando;
    if (!alvo) return;
    const texto = motivo.trim();
    if (texto === "") {
      setErroDoMotivo("Diga o motivo, para a pessoa saber o que corrigir.");
      return;
    }
    fecharRevisao();
    const nome = nomeDoDocumento(alvo.documento);
    void executar(
      alvo.documento,
      () =>
        revisarDocumentoDoColaborador(
          colaboradorId,
          alvo.documento.id,
          alvo.decisao,
          texto,
        ),
      alvo.decisao === "reprovar"
        ? `${nome}: reprovado.`
        : `${nome}: correção pedida.`,
      naLinha(linhaDoArquivo(alvo.documento.id), "ver", "menu"),
    );
  }

  const linhaDoDocumento = (
    documento: DocumentoColaboradorApi,
    item?: DocumentoEsperadoApi,
  ) => {
    const base = item?.rotulo ?? nomeDoDocumento({ ...documento, lado: null });
    const nome = rotuloComLado(base, documento.lado);
    const emTexto = !temArquivo(documento);
    const aprovado = documento.estado === "aprovado";
    const revisao = situacaoDaRevisao(documento);
    // T217 — Baixar fica na linha (fora do "⋯"), com o nome original.
    const baixar = () =>
      void executar(documento, async () => {
        const { blob, nome: neutro } = await obterArquivoDoDocumento(
          colaboradorId,
          documento.id,
        );
        baixarArquivo(
          blob,
          documento.nomeArquivo ?? neutro,
          blob.type || "application/octet-stream",
        );
      });
    const acoesDaRevisao: AcaoDoMenu[] =
      revisao === "aguardando_revisao"
        ? [
            ...(aprovado
              ? [
                  {
                    id: "aprovar",
                    rotulo: "Aprovar",
                    aoEscolher: () =>
                      void executar(
                        documento,
                        () =>
                          revisarDocumentoDoColaborador(
                            colaboradorId,
                            documento.id,
                            "aprovar",
                          ),
                        `${nome}: aprovado.`,
                        naLinha(linhaDoArquivo(documento.id), "ver", "menu"),
                      ),
                  },
                ]
              : []),
            {
              id: "reprovar",
              rotulo: "Reprovar",
              aoEscolher: () =>
                setRevisando({ documento, decisao: "reprovar" }),
            },
            {
              id: "pedir-correcao",
              rotulo: "Pedir correção",
              aoEscolher: () =>
                setRevisando({ documento, decisao: "pedir_correcao" }),
            },
          ]
        : [];
    const acoes: AcaoDoMenu[] = podeOperar
      ? [
          ...acoesDaRevisao,
          emTexto && documento.tipoPersonalizadoId
            ? {
                id: "trocar",
                rotulo: "Alterar resposta",
                icone: <IconeTentarDeNovo tamanho={16} />,
                separarAntes: true,
                aoEscolher: () =>
                  setPreenchendo({
                    tipoPersonalizadoId: documento.tipoPersonalizadoId!,
                    rotulo: base,
                    atual: documento.valor ?? "",
                    orientacao: item?.dica ?? null,
                  }),
              }
            : {
                id: "trocar",
                rotulo: "Trocar arquivo",
                icone: <IconeTentarDeNovo tamanho={16} />,
                // T217 (R1-09) — as ações do arquivo num grupo à parte.
                separarAntes: true,
                aoEscolher: () => pedirArquivo({ tipo: "troca", documento }),
              },
          // R2-04 — com arquivo, o modelo fica no "⋯" (o Baixar da linha é
          // o do arquivo enviado).
          ...(item?.temModelo && item.tipoPersonalizadoId && !emTexto
            ? [
                {
                  id: "modelo",
                  rotulo: "Baixar modelo",
                  icone: <IconeModeloDoDocumento tamanho={16} />,
                  aoEscolher: () =>
                    void baixarModeloDoTipo(item.tipoPersonalizadoId!, (t) =>
                      setAviso(t, "erro"),
                    ),
                },
              ]
            : []),
          ...(documento.estado === "em_verificacao"
            ? [
                {
                  id: "verificar",
                  rotulo: "Verificar de novo",
                  aoEscolher: () =>
                    void executar(documento, () =>
                      verificarDocumentoDeNovo(colaboradorId, documento.id),
                    ),
                },
              ]
            : []),
          {
            id: "remover",
            rotulo: "Remover",
            perigo: true,
            icone: <IconeRemover tamanho={16} />,
            aoEscolher: () => setRemovendo(documento),
          },
        ]
      : [];
    const motivoDaRevisao = documento.revisao?.motivo ?? null;
    return (
      <LinhaDoDocumento
        key={documento.id}
        id={linhaDoArquivo(documento.id)}
        categoria={chaveDoDocumento(documento)}
        nome={nome}
        {...(item?.norma ? { marcador: <Norma texto={item.norma} /> } : {})}
        {...(revisao !== "aprovado" && motivoDaRevisao
          ? {
              detalhe: (
                <span className="documentos__motivo">
                  Motivo: {motivoDaRevisao}
                </span>
              ),
            }
          : {})}
        estado={
          <ArquivoDaLinha
            emTexto={emTexto}
            // T217 — o nome original e o dia do envio; sem nome (envio
            // anterior), o formato, o dia e o tamanho.
            nome={
              documento.nomeArquivo || !temArquivo(documento)
                ? descricaoDoArquivo(documento)
                : `${descricaoDoArquivo(documento).split(" · ")[0]} · ${dataCurta(documento.enviadoEm)}`
            }
            tamanho={
              documento.nomeArquivo || !temArquivo(documento)
                ? `Enviado em ${dataCurta(documento.enviadoEm)}`
                : tamanhoLegivel(documento.tamanhoBytes ?? 0)
            }
            estado={
              ocupado === documento.id ? (
                <EstadoDoDocumento estado="em_verificacao" rotulo="Enviando…" />
              ) : revisao !== "aprovado" && documento.estado !== "reprovado" ? (
                <StatusBadge variant={VARIANTE_DA_REVISAO[revisao]}>
                  {ROTULO_DA_REVISAO[revisao]}
                </StatusBadge>
              ) : (
                <EstadoDoDocumento estado={documento.estado} />
              )
            }
          />
        }
        erro={erros[documento.id] ?? null}
        {...(item ? { exigencia: <Exigencia item={item} /> } : {})}
        acoes={
          podeOperar ? (
            <>
              {aprovado && podeVerNoNavegador(documento.formato) ? (
                <button
                  type="button"
                  className="documentos__botao-icone"
                  aria-label={`Ver ${nome}`}
                  data-foco="ver"
                  onClick={() =>
                    void executar(documento, () =>
                      verDocumentoDoColaborador(colaboradorId, documento.id),
                    )
                  }
                >
                  <IconeVer />
                </button>
              ) : null}
              {aprovado && temArquivo(documento) ? (
                <button
                  type="button"
                  className="documentos__botao-icone"
                  aria-label={`Baixar ${nome}`}
                  onClick={baixar}
                >
                  <IconeBaixarArquivo />
                </button>
              ) : null}
              <MenuDoArquivo nome={nome} acoes={acoes} />
            </>
          ) : null
        }
      />
    );
  };

  /**
   * T217 (R1-06, R2-04, R4-01) — "Baixar modelo" na linha ainda sem
   * arquivo, ao lado do nome.
   */
  const botaoDoModelo = (item: DocumentoEsperadoApi) => (
    <BotaoDoModelo item={item} aoFalhar={(t) => setAviso(t, "erro")} />
  );

  const linhaPendente = (
    item: DocumentoEsperadoApi,
    lado: LadoDocumento | null = null,
    /** R2-03 — o outro lado já vale: basta um lado, este fica opcional. */
    dispensado = false,
  ) => {
    const chave = chaveDaLinha(item.chave, lado);
    const nome = rotuloComLado(item.rotulo, lado);
    const emTexto = item.resposta === "texto" && item.tipoPersonalizadoId;
    return (
      <LinhaDoDocumento
        key={`pendente-${chave}`}
        id={linhaPendenteDe(chave)}
        categoria={item.chave}
        nome={nome}
        // R4-01 — o "Baixar modelo" fica ao lado do nome, no lugar do selo
        // da norma (tipo próprio não tem norma): a coluna das ações tem
        // sempre a largura do "Enviar arquivo".
        {...(item.norma
          ? { marcador: <Norma texto={item.norma} /> }
          : podeOperar
            ? { marcador: botaoDoModelo(item) }
            : {})}
        {...(item.dica ? { detalhe: item.dica } : {})}
        estado={
          ocupado === chave ? (
            <EstadoDoDocumento estado="em_verificacao" rotulo="Enviando…" />
          ) : item.exigencia === "obrigatorio" && !dispensado ? (
            <EstadoDoDocumento estado="pendente" />
          ) : (
            <StatusBadge variant="neutral">
              {emTexto ? "Sem resposta" : "Sem arquivo"}
            </StatusBadge>
          )
        }
        erro={erros[chave] ?? null}
        exigencia={
          <Exigencia item={dispensado ? { exigencia: "opcional" } : item} />
        }
        acoes={
          podeOperar ? (
            <>
              {emTexto ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="documentos__acao-principal"
                  aria-label={`Preencher ${item.rotulo}`}
                  data-foco="enviar"
                  disabled={ocupado !== null}
                  onClick={() =>
                    setPreenchendo({
                      tipoPersonalizadoId: item.tipoPersonalizadoId!,
                      rotulo: item.rotulo,
                      atual: "",
                      orientacao: item.dica,
                    })
                  }
                >
                  Preencher
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="documentos__acao-principal"
                  aria-label={`Enviar arquivo de ${nome}`}
                  data-foco="enviar"
                  disabled={ocupado !== null}
                  onClick={() =>
                    pedirArquivo({
                      tipo: "novo",
                      item,
                      ...(lado ? { lado } : {}),
                    })
                  }
                >
                  <IconeEnviarArquivo />
                  Enviar arquivo
                </Button>
              )}
            </>
          ) : null
        }
      />
    );
  };

  const itens = lista?.itens ?? [];
  const contagem = documentos ? obrigatoriosAtendidos(itens, documentos) : null;
  const fora = documentos ? documentosForaDaLista(itens, documentos) : [];

  return (
    <section
      className="documentos documentos--ficha"
      aria-labelledby={`${prefixo}-titulo`}
    >
      <div className="documentos__secao">
        <h3
          className="documentos__titulo"
          id={`${prefixo}-titulo`}
          // R5-03 — o último destino do foco depois de remover.
          tabIndex={-1}
        >
          Documentos do vínculo
        </h3>
        {contagem ? (
          <p className="documentos__texto">
            {contagem.atendidos} de {contagem.total}{" "}
            {contagem.total === 1
              ? "obrigatório enviado"
              : "obrigatórios enviados"}
            .
          </p>
        ) : null}
      </div>

      {falhaDaLista ? (
        <div className="documentos__secao">
          <p className="documentos__erro" role="alert">
            {falhaDaLista}
          </p>
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void carregar()}
            >
              Tentar de novo
            </Button>
          </FormActions>
        </div>
      ) : documentos === null || lista === null ? (
        <Esqueleto rotulo="Carregando documentos…" linhas={3} compacto />
      ) : (
        <>
          <div className="documentos__barra">
            <span className="documentos__vinculo">
              Vínculo:{" "}
              <strong>
                {lista.tipoVinculo
                  ? ROTULO_DO_TIPO_DE_VINCULO[lista.tipoVinculo]
                  : "Não informado"}
              </strong>
            </span>
            {podeOperar ? (
              <span className="documentos__barra-acoes">
                <Button
                  type="button"
                  variant="subtle"
                  onClick={() => setTipos({ aberto: true, grupo: null })}
                >
                  Tipos da empresa
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={ocupado !== null || itens.length === 0}
                  onClick={() => setEnviandoVarios(true)}
                >
                  <IconeEnviarArquivo />
                  Enviar vários
                </Button>
              </span>
            ) : null}
          </div>

          {itensPorGrupo(itens, lista.tipoVinculo).map((grupo) => (
            <section
              key={grupo.grupo}
              className="documentos__grupo"
              aria-labelledby={`${prefixo}-grupo-${grupo.grupo}`}
            >
              <div className="documentos__grupo-cabecalho">
                <div className="documentos__identificacao">
                  <h4
                    className="documentos__grupo-titulo"
                    id={`${prefixo}-grupo-${grupo.grupo}`}
                  >
                    {grupo.titulo}
                  </h4>
                  <span className="documentos__detalhe">{grupo.texto}</span>
                </div>
                <span className="documentos__grupo-colunas" aria-hidden="true">
                  Exigência
                </span>
              </div>
              <ul className="documentos__lista" aria-label={grupo.titulo}>
                {grupo.itens.flatMap((item) => {
                  const doItem = documentos.filter(
                    (d) => chaveDoDocumento(d) === item.chave,
                  );
                  // R1-06 — frente e verso: uma linha por lado.
                  if (item.frenteVerso) {
                    return (["frente", "verso"] as const).flatMap((lado) => {
                      const doLado = doItem.filter((d) => d.lado === lado);
                      // R2-03 — basta um lado: com o outro valendo, este
                      // fica "Sem arquivo", sem selo de obrigatório.
                      const outroVale = doItem.some(
                        (d) => d.lado !== lado && ladoValeParaOItem(d),
                      );
                      return doLado.length > 0
                        ? doLado.map((d) => linhaDoDocumento(d, item))
                        : [linhaPendente(item, lado, outroVale)];
                    });
                  }
                  return doItem.length > 0
                    ? doItem.map((d) => linhaDoDocumento(d, item))
                    : [linhaPendente(item)];
                })}
              </ul>
              {podeOperar ? (
                <button
                  type="button"
                  className="documentos__adicionar-tipo"
                  onClick={() => setTipos({ aberto: true, grupo: grupo.grupo })}
                >
                  <IconeMais tamanho={16} />
                  Adicionar tipo em {grupo.titulo.toLocaleLowerCase("pt-BR")}
                </button>
              ) : null}
            </section>
          ))}

          {/* R3-01 — "Outros documentos" em cartão, como os grupos: as
              mesmas colunas das listas de cima. */}
          <section
            className="documentos__grupo"
            aria-labelledby={`${prefixo}-outros`}
          >
            <div className="documentos__grupo-cabecalho">
              <div className="documentos__identificacao">
                <h3
                  className="documentos__grupo-titulo"
                  id={`${prefixo}-outros`}
                >
                  Outros documentos
                </h3>
                <span className="documentos__detalhe">
                  Contratos, termos assinados e qualquer outro arquivo da
                  pessoa.
                </span>
              </div>
            </div>
            {fora.length > 0 ? (
              <ul className="documentos__lista" aria-label="Outros documentos">
                {fora.map((d) => linhaDoDocumento(d))}
              </ul>
            ) : null}
            {podeOperar ? (
              <div className="documentos__novo">
                <div className="documentos__identificacao">
                  <label
                    className="documentos__nome"
                    htmlFor={`${prefixo}-novo`}
                  >
                    Nome do documento
                  </label>
                  <span
                    className="documentos__detalhe"
                    id={`${prefixo}-novo-ajuda`}
                  >
                    Escreva como ele aparece na lista e escolha o arquivo.
                  </span>
                </div>
                <div className="documentos__novo-campo">
                  <Input
                    id={`${prefixo}-novo`}
                    type="text"
                    value={novoNome}
                    maxLength={NOME_DE_OUTROS_MAXIMO}
                    placeholder="Ex.: Crachá"
                    aria-describedby={`${prefixo}-novo-ajuda`}
                    aria-invalid={
                      erroDoNome || erros["outros-novo"] ? true : undefined
                    }
                    onChange={(e) => {
                      setNovoNome(e.target.value);
                      setErroDoNome(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        adicionarOutro();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    className="documentos__acao-principal"
                    disabled={novoNome.trim() === "" || ocupado !== null}
                    onClick={adicionarOutro}
                  >
                    <IconeMais />
                    Adicionar
                  </Button>
                </div>
                {erroDoNome || erros["outros-novo"] ? (
                  <p className="documentos__erro" role="alert">
                    {erroDoNome ?? erros["outros-novo"]}
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>
        </>
      )}

      {podeOperar ? (
        <input
          ref={campo}
          type="file"
          className="documentos__campo-oculto"
          accept={ACEITA_NO_CAMPO}
          aria-label="Arquivo do documento"
          onChange={(evento) => {
            const alvo = evento.currentTarget;
            const arquivo = alvo.files?.[0];
            alvo.value = "";
            void aoEscolher(arquivo);
          }}
        />
      ) : null}

      {podeOperar ? (
        <>
          <EnviarVariosDocumentos
            aberto={enviandoVarios}
            colaboradorId={colaboradorId}
            tipoVinculo={lista?.tipoVinculo ?? null}
            itens={itens}
            documentos={documentos ?? []}
            onFechar={() => setEnviandoVarios(false)}
            onEnviados={(quantos) => {
              // 4ª revisão — o aviso só depois de a lista mostrar os novos.
              void carregar().then(() =>
                setAviso(
                  quantos === 1
                    ? "1 arquivo recebido."
                    : `${quantos} arquivos recebidos.`,
                ),
              );
            }}
          />
          <TiposDeDocumentoDaEmpresa
            aberto={tipos.aberto}
            novoNoGrupo={tipos.grupo}
            tipoVinculo={lista?.tipoVinculo ?? null}
            onFechar={() => setTipos({ aberto: false, grupo: null })}
            onMudou={() => void carregar()}
          />
        </>
      ) : null}

      <Dialog
        aberto={revisando !== null}
        titulo={pedindoCorrecao ? "Pedir correção?" : "Reprovar documento?"}
        descricao={`${nomeDaRevisao.current}: ${
          pedindoCorrecao
            ? "a pessoa vê o motivo e envia o arquivo de novo."
            : "o arquivo fica guardado, mas deixa de valer para a lista do vínculo."
        }`}
        focoInicialRef={motivoDaJanelaRef}
        alterado={motivo.trim() !== ""}
        onFechar={fecharRevisao}
        rodape={
          <FormActions>
            <Button type="button" variant="secondary" onClick={fecharRevisao}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant={pedindoCorrecao ? "primary" : "danger"}
              onClick={confirmarRevisao}
            >
              {pedindoCorrecao ? "Pedir correção" : "Reprovar"}
            </Button>
          </FormActions>
        }
      >
        <div className="documentos__campo">
          <label className="documentos__nome" htmlFor={`${prefixo}-motivo`}>
            Motivo
          </label>
          <textarea
            ref={motivoDaJanelaRef}
            id={`${prefixo}-motivo`}
            value={motivo}
            maxLength={MOTIVO_DA_REVISAO_MAXIMO}
            aria-invalid={erroDoMotivo ? true : undefined}
            {...(erroDoMotivo
              ? { "aria-describedby": `${prefixo}-motivo-erro` }
              : {})}
            onChange={(e) => {
              setMotivo(e.target.value);
              setErroDoMotivo(null);
            }}
          />
          {erroDoMotivo ? (
            <p
              className="documentos__erro"
              id={`${prefixo}-motivo-erro`}
              role="alert"
            >
              {erroDoMotivo}
            </p>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        aberto={preenchendo !== null}
        titulo={preenchendo ? `Preencher ${preenchendo.rotulo}` : "Preencher"}
        descricao="Um dado curto, sem arquivo (até 200 caracteres)."
        alterado={valorDoTexto.trim() !== (preenchendo?.atual ?? "")}
        bloqueado={salvandoTexto}
        focoInicialRef={campoDoTextoRef}
        onFechar={() => setPreenchendo(null)}
        rodape={
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              disabled={salvandoTexto}
              onClick={() => setPreenchendo(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={salvandoTexto}
              onClick={() => void salvarTexto()}
            >
              Salvar
            </Button>
          </FormActions>
        }
      >
        <div className="documentos__campo">
          {/* R3-05 — o padrão de campo: o rótulo primeiro e a orientação
              como descrição logo abaixo dele (ligada pelo aria-describedby). */}
          <label className="documentos__nome" htmlFor={`${prefixo}-texto`}>
            Resposta
          </label>
          {preenchendo?.orientacao ? (
            <p className="documentos__texto" id={`${prefixo}-texto-ajuda`}>
              {preenchendo.orientacao}
            </p>
          ) : null}
          <Input
            ref={campoDoTextoRef}
            id={`${prefixo}-texto`}
            value={valorDoTexto}
            maxLength={VALOR_DO_TEXTO_MAXIMO}
            aria-invalid={erroDoTexto ? true : undefined}
            {...(erroDoTexto || preenchendo?.orientacao
              ? {
                  "aria-describedby": [
                    preenchendo?.orientacao ? `${prefixo}-texto-ajuda` : "",
                    erroDoTexto ? `${prefixo}-texto-erro` : "",
                  ]
                    .filter(Boolean)
                    .join(" "),
                }
              : {})}
            onChange={(e) => {
              setValorDoTexto(e.target.value);
              setErroDoTexto(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void salvarTexto();
              }
            }}
          />
          {erroDoTexto ? (
            <p
              className="documentos__erro"
              id={`${prefixo}-texto-erro`}
              role="alert"
            >
              {erroDoTexto}
            </p>
          ) : null}
        </div>
      </Dialog>

      <JanelaDeRemover
        alvo={
          removendo
            ? {
                tipo: nomeDoDocumento(removendo),
                arquivo: descricaoDoArquivo(removendo),
              }
            : null
        }
        onCancelar={() => setRemovendo(null)}
        onConfirmar={() => {
          const alvo = removendo;
          setRemovendo(null);
          if (alvo) {
            void executar(
              alvo,
              () => removerDocumentoDoColaborador(colaboradorId, alvo.id),
              // R4-06 — o mesmo aviso da ficha, com o nome do documento.
              avisoDeRemocao(nomeDoDocumento(alvo)),
              depoisDeRemover(alvo),
            );
          }
        }}
      />

      <AvisoFlutuante aviso={aviso} onFechar={() => setAvisoFlutuante(null)} />
    </section>
  );
}
