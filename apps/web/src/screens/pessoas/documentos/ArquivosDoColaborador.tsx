import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FormActions, StatusBadge } from "../../../components";
import { formatarDiaCivil } from "../../../format/data";
import { Button, Dialog, Input } from "../../../ui";
import {
  AvisoFlutuante,
  type ConteudoDoAviso,
} from "../../../ui/AvisoFlutuante";
import {
  IconeBaixarArquivo,
  IconeEnviarArquivo,
  IconeMais,
  IconeRemover,
  IconeTentarDeNovo,
  IconeVer,
} from "../../../ui/icones";
import {
  enviarDocumentoDoColaborador,
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  obterArquivoDoDocumento,
  removerDocumentoDoColaborador,
  revisarDocumentoDoColaborador,
  trocarDocumentoDoColaborador,
  verDocumentoDoColaborador,
  verificarDocumentoDeNovo,
  type DecisaoDaRevisao,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type GrupoDocumento,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import {
  ACEITA_NO_CAMPO,
  NOME_DE_OUTROS_MAXIMO,
  conferirArquivoEscolhido,
  conferirNomeDeOutros,
  consumirFocoNoDocumento,
  descricaoDoArquivo,
  temArquivo,
  falhaDaAcao,
  novaChaveDeEnvio,
  podeVerNoNavegador,
  rotuloDoDocumento,
  tamanhoLegivel,
} from "./documentosDoColaborador";
import {
  ROTULO_DA_REVISAO,
  chaveDoDocumento,
  documentosForaDaLista,
  itensPorGrupo,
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
  EstadoDoDocumento,
  Exigencia,
  JanelaDeRemover,
  LinhaDoDocumento,
  Norma,
  MenuDoArquivo,
  naLinha,
  useFocoDepois,
  type AcaoDoMenu,
} from "./PecasDosDocumentos";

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
  "chave" | "categoria" | "tipoPersonalizadoId"
>;

type Pedido =
  | {
      readonly tipo: "novo";
      readonly item: ItemDoPedido;
      readonly nome?: string;
    }
  | { readonly tipo: "troca"; readonly documento: DocumentoColaboradorApi };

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

/** O dia do envio (UTC, o mesmo do nome do download), pelo formatador central. */
const dataCurta = (iso: string) => formatarDiaCivil(iso.slice(0, 10));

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
    nomeDaRevisao.current = rotuloDoDocumento(
      revisando.documento.categoria,
      revisando.documento.nome,
    );
  }
  const pedindoCorrecao = decisaoDaJanela.current === "pedir_correcao";

  // Linhas da lista: um documento, ou o item ainda pendente.
  const linhaDoArquivo = (documentoId: string) => `${prefixo}-${documentoId}`;
  const linhaPendenteDe = (chave: string) => `${prefixo}-pendente-${chave}`;
  const campoNovo = () => document.getElementById(`${prefixo}-novo`);
  /**
   * Depois de remover: o "Enviar arquivo" do item, se ele voltou a
   * Pendente; senão o próximo arquivo do mesmo item; em "Outros", o campo
   * Nome do documento.
   */
  const depoisDeRemover =
    (documento: DocumentoColaboradorApi) => (): HTMLElement | null => {
      if (documento.categoria === "outros") return campoNovo();
      const chave = chaveDoDocumento(documento);
      return (
        naLinha(linhaPendenteDe(chave), "enviar")() ??
        document.querySelector<HTMLElement>(
          `[data-categoria="${chave.replace(/["\\]/g, "\\$&")}"] [data-foco]`,
        ) ??
        campoNovo()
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

  // T217 (R1-12) — "Revisar" na ficha: a linha pedida recebe o foco (o "⋯",
  // com as ações de revisão) assim que a lista chega.
  const focoDaFicha = useRef<string | null>(null);
  useEffect(() => {
    focoDaFicha.current = consumirFocoNoDocumento(colaboradorId);
  }, [colaboradorId]);
  useEffect(() => {
    const alvo = focoDaFicha.current;
    if (!alvo || !documentos || !lista) return;
    focoDaFicha.current = null;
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
          : atual.item.chave;
    /** Sem arquivo novo: onde a pessoa estava (Enviar, ou Ver/⋯ na troca). */
    const focarDeVolta = () =>
      focar(
        atual.tipo === "troca"
          ? naLinha(linhaDoArquivo(atual.documento.id), "ver", "menu")
          : atual.nome
            ? campoNovo
            : naLinha(linhaPendenteDe(atual.item.chave), "enviar"),
      );
    const erro = conferirArquivoEscolhido(arquivo);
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
              arquivo,
              chaveIdempotencia: novaChaveDeEnvio(),
            });
      setAviso(
        `${rotuloDoDocumento(gravado.categoria, gravado.nome)}: arquivo recebido.`,
      );
      if (atual.tipo === "novo" && atual.nome) setNovoNome("");
      await carregar();
      // Arquivo recebido: "Ver" se aprovado; senão o "⋯" da linha.
      focar(naLinha(linhaDoArquivo(gravado.id), "ver", "menu"));
    } catch (falha: unknown) {
      marcarErro(chave, motivoDaFalhaDoEnvio(falha));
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
    const nome = rotuloDoDocumento(
      alvo.documento.categoria,
      alvo.documento.nome,
    );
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
    const nome =
      item?.rotulo ?? rotuloDoDocumento(documento.categoria, documento.nome);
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
          {
            id: "trocar",
            rotulo: "Trocar arquivo",
            icone: <IconeTentarDeNovo tamanho={16} />,
            // T217 (R1-09) — as ações do arquivo num grupo à parte.
            separarAntes: true,
            aoEscolher: () => pedirArquivo({ tipo: "troca", documento }),
          },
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

  const linhaPendente = (item: DocumentoEsperadoApi) => (
    <LinhaDoDocumento
      key={`pendente-${item.chave}`}
      id={linhaPendenteDe(item.chave)}
      categoria={item.chave}
      nome={item.rotulo}
      {...(item.norma ? { marcador: <Norma texto={item.norma} /> } : {})}
      {...(item.dica ? { detalhe: item.dica } : {})}
      estado={
        ocupado === item.chave ? (
          <EstadoDoDocumento estado="em_verificacao" rotulo="Enviando…" />
        ) : item.exigencia === "obrigatorio" ? (
          <EstadoDoDocumento estado="pendente" />
        ) : (
          <StatusBadge variant="neutral">Sem arquivo</StatusBadge>
        )
      }
      erro={erros[item.chave] ?? null}
      exigencia={<Exigencia item={item} />}
      acoes={
        podeOperar ? (
          <Button
            type="button"
            variant="secondary"
            aria-label={`Enviar arquivo de ${item.rotulo}`}
            data-foco="enviar"
            disabled={ocupado !== null}
            onClick={() => pedirArquivo({ tipo: "novo", item })}
          >
            <IconeEnviarArquivo />
            Enviar arquivo
          </Button>
        ) : null
      }
    />
  );

  const itens = lista?.itens ?? [];
  const contagem = documentos ? obrigatoriosAtendidos(itens, documentos) : null;
  const fora = documentos ? documentosForaDaLista(itens, documentos) : [];

  return (
    <section
      className="documentos documentos--ficha"
      aria-labelledby={`${prefixo}-titulo`}
    >
      <div className="documentos__secao">
        <h3 className="documentos__titulo" id={`${prefixo}-titulo`}>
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
        <p className="documentos__texto" role="status">
          Carregando documentos…
        </p>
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

          {itensPorGrupo(itens).map((grupo) => (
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

          <div className="documentos__secao">
            <h3 className="documentos__titulo">Outros documentos</h3>
            <p className="documentos__texto">
              Contratos, termos assinados e qualquer outro arquivo da pessoa.
            </p>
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
                <Input
                  id={`${prefixo}-novo`}
                  type="text"
                  value={novoNome}
                  maxLength={NOME_DE_OUTROS_MAXIMO}
                  placeholder="Ex.: Contrato de experiência"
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
                  disabled={novoNome.trim() === "" || ocupado !== null}
                  onClick={adicionarOutro}
                >
                  <IconeMais />
                  Adicionar
                </Button>
                {erroDoNome || erros["outros-novo"] ? (
                  <p className="documentos__erro" role="alert">
                    {erroDoNome ?? erros["outros-novo"]}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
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
            itens={itens}
            documentos={documentos ?? []}
            onFechar={() => setEnviandoVarios(false)}
            onEnviados={(quantos) => {
              setAviso(
                quantos === 1
                  ? "1 arquivo recebido."
                  : `${quantos} arquivos recebidos.`,
              );
              void carregar();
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

      <JanelaDeRemover
        alvo={
          removendo
            ? {
                tipo: rotuloDoDocumento(removendo.categoria, removendo.nome),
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
              `${rotuloDoDocumento(alvo.categoria, alvo.nome)}: removido.`,
              depoisDeRemover(alvo),
            );
          }
        }}
      />

      <AvisoFlutuante aviso={aviso} onFechar={() => setAvisoFlutuante(null)} />
    </section>
  );
}
