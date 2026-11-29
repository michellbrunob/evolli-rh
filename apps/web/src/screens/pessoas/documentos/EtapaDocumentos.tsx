import { useEffect, useId, useRef, useState } from "react";
import { Button, Input } from "../../../ui";
import {
  IconeEnviarArquivo,
  IconeMais,
  IconeModeloDoDocumento,
  IconeRemover,
  IconeVer,
} from "../../../ui/icones";
import {
  listarDocumentosEsperadosDoVinculo,
  type CategoriaDocumentoColaborador,
  type DocumentoEsperadoApi,
  type LadoDocumento,
  type TipoVinculo,
} from "../../../api/colaboradoresClient";
import {
  ACEITA_NO_CAMPO,
  CATEGORIAS_PRINCIPAIS,
  NOME_DE_OUTROS_MAXIMO,
  ROTULO_DA_CATEGORIA,
  conferirArquivoEscolhido,
  conferirConteudoDoArquivo,
  conferirNomeDeOutros,
  listaDeFormatos,
  rotuloComLado,
  rotuloDoDocumento,
  tamanhoLegivel,
} from "./documentosDoColaborador";
import { itensPorGrupo } from "./documentosEsperados";
import {
  ArquivoDaLinha,
  BotaoDoModelo,
  baixarModeloDoTipo,
  EstadoDoDocumento,
  Exigencia,
  LinhaDoDocumento,
  MenuDoArquivo,
  Norma,
  naLinha,
  useFocoDepois,
} from "./PecasDosDocumentos";
import { StatusBadge } from "../../../components";

/** Abre o arquivo escolhido (ainda só no navegador) numa aba nova. */
/** R4-03 — o arquivo escolhido abre no navegador (PDF e imagem). */
function podeVerArquivoLocal(arquivo: File): boolean {
  const extensao = arquivo.name
    .slice(arquivo.name.lastIndexOf(".") + 1)
    .toLowerCase();
  return ["pdf", "jpg", "jpeg", "png", "webp"].includes(extensao);
}

function verArquivoLocal(arquivo: File) {
  const url = URL.createObjectURL(arquivo);
  window.open(url, "_blank", "noopener");
  // A aba nova já leu o endereço temporário; ele não precisa ficar.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * T213 — etapa 4 "Documentos" do Novo colaborador (ADR 0021).
 *
 * Opcional: escolher arquivo aqui só o prepara; nada sobe antes de o cadastro
 * ser concluído, e a falta de arquivo nunca impede a admissão. O arquivo fica
 * só na memória desta aba (nunca no rascunho).
 *
 * T217 — a lista segue o tipo de vínculo escolhido na etapa 2 (exigidos por
 * lei, pedidos pela empresa e "se a pessoa tiver"), com os tipos próprios
 * da empresa. Sem a lista do servidor, valem os cinco principais.
 */

export interface DocumentoDaEtapa {
  /** Id local da linha (a chave do item da lista, ou `outro-…`). */
  readonly id: string;
  readonly categoria: CategoriaDocumentoColaborador;
  /** Só em "outros". */
  readonly nome?: string;
  /** T217 — só em "personalizado": o tipo próprio e o nome dele. */
  readonly tipoPersonalizadoId?: string;
  readonly rotulo?: string;
  /** T217 (R1-06) — o lado, no tipo próprio com frente e verso. */
  readonly lado?: LadoDocumento;
  readonly arquivo: File | null;
  /** Uma por arquivo escolhido: a nova tentativa não duplica. */
  readonly chaveDeEnvio: string | null;
}

/** O que a linha da lista sabe para criar o documento da etapa. */
export interface BaseDoDocumentoDaEtapa {
  readonly categoria: CategoriaDocumentoColaborador;
  readonly tipoPersonalizadoId?: string;
  readonly rotulo?: string;
  readonly lado?: LadoDocumento;
}

/**
 * T217 (R1-06) — as linhas de um item na etapa: o tipo com frente e verso
 * tem uma por lado (id `chave#lado`); o de texto não tem arquivo aqui (a
 * resposta é dada depois, na edição do colaborador).
 */
export function linhasDoItem(item: DocumentoEsperadoApi): {
  readonly id: string;
  readonly nome: string;
  readonly lado?: LadoDocumento;
}[] {
  if (item.frenteVerso) {
    return (["frente", "verso"] as const).map((lado) => ({
      id: `${item.chave}#${lado}`,
      nome: rotuloComLado(item.rotulo, lado),
      lado,
    }));
  }
  return [{ id: item.chave, nome: item.rotulo }];
}

export function documentosIniciais(): DocumentoDaEtapa[] {
  return CATEGORIAS_PRINCIPAIS.map((categoria) => ({
    id: categoria,
    categoria,
    arquivo: null,
    chaveDeEnvio: null,
  }));
}

/** Sem a lista do servidor: os cinco principais, obrigatórios. */
const LISTA_PADRAO: readonly DocumentoEsperadoApi[] = CATEGORIAS_PRINCIPAIS.map(
  (categoria) => ({
    chave: categoria,
    categoria,
    tipoPersonalizadoId: null,
    rotulo: ROTULO_DA_CATEGORIA[categoria],
    grupo: "lei",
    exigencia: "obrigatorio",
    dica: null,
    norma: null,
  }),
);

export interface EtapaDocumentosProps {
  readonly documentos: readonly DocumentoDaEtapa[];
  /**
   * T217 — o vínculo escolhido na etapa 2: a lista vem do servidor. Sem ele
   * (ou se a lista não vier), valem os cinco principais.
   */
  readonly tipoVinculo?: TipoVinculo | null;
  /** `base` vem quando o documento ainda não existe na etapa. */
  readonly onEscolherArquivo: (
    id: string,
    arquivo: File,
    base?: BaseDoDocumentoDaEtapa,
  ) => void;
  readonly onTirarArquivo: (id: string) => void;
  readonly onAdicionarOutro: (nome: string) => void;
  readonly onRemoverOutro: (id: string) => void;
}

export function EtapaDocumentos({
  documentos,
  tipoVinculo,
  onEscolherArquivo,
  onTirarArquivo,
  onAdicionarOutro,
  onRemoverOutro,
}: EtapaDocumentosProps) {
  const prefixo = useId();
  const [itens, setItens] =
    useState<readonly DocumentoEsperadoApi[]>(LISTA_PADRAO);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [novoNome, setNovoNome] = useState("");
  const [erroDoNome, setErroDoNome] = useState<string | null>(null);
  const campos = useRef(new Map<string, HTMLInputElement>());
  const focar = useFocoDepois();
  /** A linha de um documento (o mesmo id do `LinhaDoDocumento`). */
  const idDaLinha = (id: string) => `${prefixo}-${id}`;
  /**
   * Depois de mexer no arquivo: "Ver" se há arquivo (R4-03: o "⋯" quando o
   * formato não abre no navegador); senão "Enviar arquivo".
   */
  const focarNaLinha = (id: string) =>
    focar(naLinha(idDaLinha(id), "ver", "menu", "enviar"));

  // A lista do vínculo escolhido (T217).
  useEffect(() => {
    if (tipoVinculo === undefined) return undefined;
    let ativo = true;
    // Falha (até síncrona) vira só "sem lista": os principais continuam.
    void Promise.resolve()
      .then(() => listarDocumentosEsperadosDoVinculo(tipoVinculo))
      .then((lista) => {
        if (ativo && lista && Array.isArray(lista.itens)) setItens(lista.itens);
      })
      .catch(() => {
        // Sem a lista, os cinco principais continuam valendo.
      });
    return () => {
      ativo = false;
    };
  }, [tipoVinculo]);

  const chaves = new Set(
    itens.flatMap((i) => [i.chave, ...linhasDoItem(i).map((l) => l.id)]),
  );
  const doc = (chave: string) => documentos.find((d) => d.id === chave);
  const outros = documentos.filter(
    (d) =>
      d.categoria === "outros" || (!chaves.has(d.id) && d.arquivo !== null),
  );
  const obrigatorios = itens.filter((i) => i.exigencia === "obrigatorio");
  const escolhidos = obrigatorios.filter((i) =>
    linhasDoItem(i).some((l) => doc(l.id)?.arquivo),
  ).length;

  /** R3-02 — a última escolha de cada linha (a leitura do conteúdo espera). */
  const escolhaDaLinha = useRef(new Map<string, File>());

  async function escolher(
    item: DocumentoEsperadoApi | null,
    id: string,
    arquivo: File | undefined,
    lado?: LadoDocumento,
  ) {
    if (!arquivo) return;
    escolhaDaLinha.current.set(id, arquivo);
    const extensao = arquivo.name
      .slice(arquivo.name.lastIndexOf(".") + 1)
      .toLowerCase();
    const formato = extensao === "jpeg" ? "jpg" : extensao;
    const doItem =
      item?.formatos && !(item.formatos as readonly string[]).includes(formato)
        ? `Este documento aceita só ${listaDeFormatos(item.formatos)}.`
        : null;
    // R3-02 — o conteúdo é conferido NA HORA (primeiros bytes): o arquivo
    // falso é recusado aqui, não só no "Confirmar cadastro".
    const erro =
      conferirArquivoEscolhido(arquivo) ??
      doItem ??
      (await conferirConteudoDoArquivo(arquivo));
    // Outra escolha na mesma linha chegou antes: esta já não vale.
    if (escolhaDaLinha.current.get(id) !== arquivo) return;
    escolhaDaLinha.current.delete(id);
    setErros((atual) => {
      const resto = { ...atual };
      delete resto[id];
      return erro ? { ...resto, [id]: erro } : resto;
    });
    if (!erro) {
      onEscolherArquivo(
        id,
        arquivo,
        item
          ? {
              categoria: item.categoria,
              ...(item.tipoPersonalizadoId
                ? {
                    tipoPersonalizadoId: item.tipoPersonalizadoId,
                    rotulo: item.rotulo,
                  }
                : {}),
              ...(lado ? { lado } : {}),
            }
          : undefined,
      );
    }
    focarNaLinha(id);
  }

  /** A linha de um Outro saiu: o foco vai ao campo "Nome do documento". */
  const focarNoNovo = () =>
    focar(() => document.getElementById(`${prefixo}-novo`));

  function adicionar() {
    const erro = conferirNomeDeOutros(
      novoNome,
      outros.filter((o) => o.categoria === "outros").map((o) => o.nome ?? ""),
    );
    setErroDoNome(erro);
    if (erro) return;
    onAdicionarOutro(novoNome.trim());
    setNovoNome("");
  }

  const linha = (
    id: string,
    nome: string,
    arquivo: File | null,
    item: DocumentoEsperadoApi | null,
    ehOutro: boolean,
    lado?: LadoDocumento,
    /** R2-03 — o outro lado já tem arquivo: basta um lado. */
    dispensado = false,
  ) => {
    const idCampo = `${prefixo}-${id}-arquivo`;
    /** R2-09 — a falha ao baixar o modelo fica na própria linha. */
    const falhaDoModelo = (texto: string) =>
      setErros((atual) => ({ ...atual, [id]: texto }));
    const exigencia = item
      ? dispensado
        ? { exigencia: "opcional" as const }
        : item
      : null;
    // R1-06 — tipo de texto: sem arquivo na etapa; responde na edição.
    if (item?.resposta === "texto") {
      return (
        <LinhaDoDocumento
          key={id}
          id={idDaLinha(id)}
          nome={nome}
          detalhe="Responda depois, na edição do colaborador (texto ou número)."
          exigencia={<Exigencia item={item} />}
          estado={<StatusBadge variant="neutral">Sem resposta</StatusBadge>}
        />
      );
    }
    return (
      <LinhaDoDocumento
        key={id}
        id={idDaLinha(id)}
        nome={nome}
        // R4-01 — o "Baixar modelo" (linha sem arquivo) fica ao lado do nome,
        // no lugar do selo da norma (tipo próprio não tem norma): a coluna
        // das ações tem sempre a largura do "Enviar arquivo".
        {...(item?.norma
          ? { marcador: <Norma texto={item.norma} /> }
          : item && !arquivo
            ? {
                marcador: (
                  <BotaoDoModelo item={item} aoFalhar={falhaDoModelo} />
                ),
              }
            : {})}
        {...(item?.dica && !arquivo ? { detalhe: item.dica } : {})}
        {...(exigencia
          ? { exigencia: <Exigencia item={exigencia} /> }
          : ehOutro && !arquivo
            ? {
                // R4-01 — "Outros" não tem exigência: o "Remover da lista"
                // fica nessa coluna, à direita do "Enviar arquivo".
                exigencia: (
                  <button
                    type="button"
                    className="documentos__botao-icone documentos__tirar-da-lista"
                    aria-label={`Remover ${nome} da lista`}
                    title="Remover da lista"
                    onClick={() => {
                      onRemoverOutro(id);
                      focarNoNovo();
                    }}
                  >
                    <IconeRemover />
                  </button>
                ),
              }
            : {})}
        estado={
          arquivo ? (
            <ArquivoDaLinha
              nome={arquivo.name}
              tamanho={tamanhoLegivel(arquivo.size)}
            />
          ) : !item || (item.exigencia === "obrigatorio" && !dispensado) ? (
            <EstadoDoDocumento estado="pendente" />
          ) : (
            <StatusBadge variant="neutral">Sem arquivo</StatusBadge>
          )
        }
        erro={erros[id] ?? null}
        acoes={
          <>
            <input
              ref={(el) => {
                if (el) campos.current.set(id, el);
                else campos.current.delete(id);
              }}
              id={idCampo}
              type="file"
              className="documentos__campo-oculto"
              accept={
                item?.formatos
                  ? item.formatos
                      .flatMap((f) =>
                        f === "jpg" ? [".jpg", ".jpeg"] : [`.${f}`],
                      )
                      .join(",")
                  : ACEITA_NO_CAMPO
              }
              aria-label={`Arquivo de ${nome}`}
              onChange={(evento) => {
                const campo = evento.currentTarget;
                const escolhido = campo.files?.[0];
                campo.value = "";
                void escolher(item, id, escolhido, lado);
              }}
            />
            {arquivo ? (
              <>
                {/* R4-03 — "Ver" só para PDF e imagem (DOC e DOCX o
                    navegador não abre). */}
                {podeVerArquivoLocal(arquivo) ? (
                  <button
                    type="button"
                    className="documentos__botao-icone"
                    aria-label={`Ver ${nome}`}
                    data-foco="ver"
                    onClick={() => verArquivoLocal(arquivo)}
                  >
                    <IconeVer />
                  </button>
                ) : null}
                <MenuDoArquivo
                  nome={nome}
                  acoes={[
                    {
                      id: "trocar",
                      rotulo: "Trocar arquivo",
                      aoEscolher: () => campos.current.get(id)?.click(),
                    },
                    // R2-04/R2-09 — com arquivo, o modelo fica no "⋯".
                    ...(item?.temModelo && item.tipoPersonalizadoId
                      ? [
                          {
                            id: "modelo",
                            rotulo: "Baixar modelo",
                            icone: <IconeModeloDoDocumento tamanho={16} />,
                            aoEscolher: () =>
                              void baixarModeloDoTipo(
                                item.tipoPersonalizadoId!,
                                falhaDoModelo,
                              ),
                          },
                        ]
                      : []),
                    {
                      id: "remover",
                      rotulo: "Remover arquivo",
                      aoEscolher: () => {
                        onTirarArquivo(id);
                        focarNaLinha(id);
                      },
                    },
                    ...(ehOutro
                      ? [
                          {
                            id: "tirar-da-lista",
                            rotulo: "Tirar da lista",
                            aoEscolher: () => {
                              onRemoverOutro(id);
                              focarNoNovo();
                            },
                          },
                        ]
                      : []),
                  ]}
                />
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                className="documentos__acao-principal"
                aria-label={`Enviar arquivo de ${nome}`}
                data-foco="enviar"
                onClick={() => campos.current.get(id)?.click()}
              >
                <IconeEnviarArquivo />
                Enviar arquivo
              </Button>
            )}
          </>
        }
      />
    );
  };

  return (
    <div className="documentos">
      <section
        className="documentos__secao"
        aria-labelledby={`${prefixo}-principais`}
      >
        <h3 className="documentos__titulo" id={`${prefixo}-principais`}>
          Documentos do vínculo
        </h3>
        <p className="documentos__texto" role="status">
          {escolhidos} de {obrigatorios.length}{" "}
          {obrigatorios.length === 1
            ? "obrigatório escolhido"
            : "obrigatórios escolhidos"}
          .
        </p>
      </section>

      {itensPorGrupo(itens, tipoVinculo).map((grupo) => (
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
              const linhas = linhasDoItem(item);
              return linhas.map((l) =>
                linha(
                  l.id,
                  l.nome,
                  doc(l.id)?.arquivo ?? null,
                  item,
                  false,
                  l.lado,
                  // R2-03 — basta um lado: o outro já tem arquivo.
                  l.lado !== undefined &&
                    linhas.some((o) => o.id !== l.id && doc(o.id)?.arquivo),
                ),
              );
            })}
          </ul>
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
            <h3 className="documentos__grupo-titulo" id={`${prefixo}-outros`}>
              Outros documentos
            </h3>
            <span className="documentos__detalhe">
              Contratos, termos assinados e qualquer outro arquivo da pessoa.
            </span>
          </div>
        </div>
        {outros.length > 0 ? (
          <ul className="documentos__lista">
            {outros.map((d) =>
              linha(
                d.id,
                d.rotulo ?? rotuloDoDocumento(d.categoria, d.nome),
                d.arquivo,
                null,
                d.categoria === "outros",
              ),
            )}
          </ul>
        ) : null}
        <div className="documentos__novo">
          <div className="documentos__identificacao">
            <label className="documentos__nome" htmlFor={`${prefixo}-novo`}>
              Nome do documento
            </label>
            <span className="documentos__detalhe" id={`${prefixo}-novo-ajuda`}>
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
              aria-describedby={`${prefixo}-novo-ajuda${erroDoNome ? ` ${prefixo}-novo-erro` : ""}`}
              aria-invalid={erroDoNome ? true : undefined}
              onChange={(e) => {
                setNovoNome(e.target.value);
                setErroDoNome(null);
              }}
              onKeyDown={(e) => {
                // Enter adiciona, sem enviar o formulário do cadastro.
                if (e.key === "Enter") {
                  e.preventDefault();
                  adicionar();
                }
              }}
            />
            <Button
              type="button"
              variant="secondary"
              className="documentos__acao-principal"
              disabled={novoNome.trim() === ""}
              onClick={adicionar}
            >
              <IconeMais />
              Adicionar
            </Button>
          </div>
          {erroDoNome ? (
            <p
              className="documentos__erro"
              id={`${prefixo}-novo-erro`}
              role="alert"
            >
              {erroDoNome}
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}

export { ROTULO_DA_CATEGORIA };
