import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FormActions, StatusBadge } from "../../../components";
import { Button, Dialog, Input, Select, Sheet } from "../../../ui";
import {
  IconeArquivar,
  IconeDocumento,
  IconeEnviarArquivo,
  IconeMais,
  IconeModeloDoDocumento,
} from "../../../ui/icones";
import {
  ApiError,
  alterarTipoDeDocumento,
  arquivarTipoDeDocumento,
  criarTipoDeDocumento,
  enviarModeloDoTipo,
  listarTiposDeDocumento,
  removerModeloDoTipo,
  type FormatoDocumentoColaborador,
  type GrupoDocumento,
  type ModeloDoTipoApi,
  type RespostaTipoDocumento,
  type TipoDocumentoPersonalizadoApi,
  type TipoVinculo,
} from "../../../api/colaboradoresClient";
import { ROTULO_DO_TIPO_DE_VINCULO } from "../edicao/dadosProfissionais";
import { GRUPOS } from "./documentosEsperados";
import { falhaDoEnvio } from "./EnvioDosDocumentos";
import {
  listaDeFormatos,
  rotuloComLado,
  tamanhoLegivel,
} from "./documentosDoColaborador";
import { sugestoesPara, type SugestaoDeTipo } from "./sugestoesDeTipos";
import { Esqueleto } from "../../../ui/movimento";
import { GarantirAvisos, useAvisar } from "../../../ui/avisos";

/**
 * T217 — catálogo de tipos de documento próprios da empresa (RH e DP):
 * criar, editar, arquivar e reativar; em quais vínculos e em qual grupo o
 * tipo entra, e se é obrigatório. Painel lateral, aberto pela lista do
 * vínculo ("Tipos da empresa" ou "Adicionar tipo" no fim de um grupo).
 */

export const NOME_DO_TIPO_MAXIMO = 120;
export const ORIENTACAO_DO_TIPO_MAXIMO = 200;

/** T217 (R1-06) — os formatos que um tipo pode aceitar, na ordem da tela. */
export const FORMATOS_DO_TIPO: readonly FormatoDocumentoColaborador[] = [
  "pdf",
  "jpg",
  "png",
  "doc",
  "docx",
  "webp",
];
const FORMATOS_PADRAO: readonly FormatoDocumentoColaborador[] = [
  "pdf",
  "jpg",
  "png",
];
/** O arquivo-modelo: PDF, DOC ou DOCX. */
const ACEITA_NO_MODELO =
  ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** "PDF, JPG ou PNG" — a função central (R2-07). */
export { listaDeFormatos };

const VINCULOS = Object.keys(ROTULO_DO_TIPO_DE_VINCULO) as TipoVinculo[];

const ROTULO_DO_GRUPO: Readonly<Record<GrupoDocumento, string>> =
  Object.fromEntries(GRUPOS.map((g) => [g.grupo, g.titulo])) as Record<
    GrupoDocumento,
    string
  >;

/**
 * T217 (R2-11) — como o tipo é respondido, numa linha: "Texto ou número", ou
 * "Arquivo: PDF, JPG ou PNG", com "frente e verso" e "com arquivo para
 * baixar" quando valem.
 */
export function resumoDaResposta(t: TipoDocumentoPersonalizadoApi): string {
  if (t.resposta === "texto") return "Texto ou número";
  return [
    `Arquivo: ${listaDeFormatos(t.formatos ?? FORMATOS_PADRAO)}`,
    ...(t.frenteVerso ? ["frente e verso"] : []),
    ...(t.modelo ? ["com arquivo para baixar"] : []),
  ].join(" · ");
}

/**
 * T217 (6ª revisão) — ao arquivar, o que já foi enviado continua na ficha:
 * "As respostas" no tipo em texto, "Os arquivos" no tipo de arquivo.
 */
function jaEnviados(t: TipoDocumentoPersonalizadoApi): string {
  return t.resposta === "texto"
    ? "As respostas já enviadas"
    : "Os arquivos já enviados";
}

/** T217 (R2-11) — os ativos primeiro; a ordem da API vale dentro de cada um. */
function ativosPrimeiro(
  tipos: readonly TipoDocumentoPersonalizadoApi[],
): TipoDocumentoPersonalizadoApi[] {
  return [
    ...tipos.filter((t) => !t.arquivado),
    ...tipos.filter((t) => t.arquivado),
  ];
}

interface Rascunho {
  readonly nome: string;
  readonly orientacao: string;
  readonly grupo: GrupoDocumento;
  readonly vinculos: readonly TipoVinculo[];
  readonly obrigatorio: boolean;
  /** T217 (R1-06) — como a pessoa responde e o arquivo-modelo. */
  readonly resposta: RespostaTipoDocumento;
  readonly formatos: readonly FormatoDocumentoColaborador[];
  readonly frenteVerso: boolean;
  readonly modeloAtual: ModeloDoTipoApi | null;
  readonly modeloNovo: File | null;
  readonly tirarModelo: boolean;
}

type Modo =
  | { readonly tipo: "lista" }
  | { readonly tipo: "novo" }
  | { readonly tipo: "editar"; readonly alvo: TipoDocumentoPersonalizadoApi };

export interface TiposDeDocumentoDaEmpresaProps {
  readonly aberto: boolean;
  readonly onFechar: () => void;
  /** Abre direto no formulário de um tipo novo, já neste grupo. */
  readonly novoNoGrupo?: GrupoDocumento | null;
  /** O vínculo marcado por padrão num tipo novo. */
  readonly tipoVinculo: TipoVinculo | null;
  /** Algo mudou no catálogo: quem mostra a lista recarrega. */
  readonly onMudou: () => void;
}

/** O erro do servidor, em texto, pelo campo e motivo (nunca o valor). */
function erroDoServidor(erro: unknown): string {
  if (erro instanceof ApiError) {
    const campo = erro.erros?.[0];
    if (campo?.campo === "nome" && campo.motivo === "em_uso") {
      return "Já existe um tipo ativo com esse nome.";
    }
    if (campo?.campo === "vinculos") return "Escolha ao menos um vínculo.";
    if (campo?.campo === "nome") {
      return `Dê um nome de até ${NOME_DO_TIPO_MAXIMO} caracteres.`;
    }
    if (campo?.campo === "orientacao") {
      return `Use até ${ORIENTACAO_DO_TIPO_MAXIMO} caracteres na orientação.`;
    }
    if (erro.status === 403) return "Seu acesso não permite mudar os tipos.";
  }
  return "Não foi possível salvar agora. Tente de novo.";
}

/** Erro de orientação imediata do formulário, ou `null`. */
export function conferirRascunhoDoTipo(r: {
  readonly nome: string;
  readonly orientacao: string;
  readonly vinculos: readonly unknown[];
  readonly resposta?: RespostaTipoDocumento;
  readonly formatos?: readonly unknown[];
  readonly modeloNovo?: File | null;
}): string | null {
  const nome = r.nome.trim();
  if (nome === "") return "Dê um nome ao tipo de documento.";
  if ([...nome].length > NOME_DO_TIPO_MAXIMO) {
    return `Use até ${NOME_DO_TIPO_MAXIMO} caracteres no nome.`;
  }
  if ([...r.orientacao.trim()].length > ORIENTACAO_DO_TIPO_MAXIMO) {
    return `Use até ${ORIENTACAO_DO_TIPO_MAXIMO} caracteres na orientação.`;
  }
  if (r.vinculos.length === 0) return "Escolha ao menos um vínculo.";
  if (r.resposta !== "texto" && r.formatos && r.formatos.length === 0) {
    return "Marque ao menos um formato aceito.";
  }
  if (r.modeloNovo && !/\.(pdf|docx?)$/i.test(r.modeloNovo.name)) {
    return "O arquivo para baixar precisa ser PDF, DOC ou DOCX.";
  }
  if (r.modeloNovo && r.modeloNovo.size > 10 * 1024 * 1024) {
    return "O arquivo para baixar passa de 10 MB.";
  }
  return null;
}

/** T247 (AJ-24): montada sozinha (testes), ganha o próprio aviso flutuante. */
export function TiposDeDocumentoDaEmpresa(
  props: TiposDeDocumentoDaEmpresaProps,
) {
  return (
    <GarantirAvisos>
      <TiposDeDocumentoDaEmpresaInterna {...props} />
    </GarantirAvisos>
  );
}

function TiposDeDocumentoDaEmpresaInterna({
  aberto,
  onFechar,
  novoNoGrupo = null,
  tipoVinculo,
  onMudou,
}: TiposDeDocumentoDaEmpresaProps) {
  const prefixo = useId();
  const [modo, setModo] = useState<Modo>({ tipo: "lista" });
  const [tipos, setTipos] = useState<TipoDocumentoPersonalizadoApi[] | null>(
    null,
  );
  const [falha, setFalha] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // T247 (AJ-24): o êxito vai no aviso flutuante do sistema; aqui, em linha,
  // só a falha (inclusive a parcial: tipo salvo, arquivo para baixar não).
  const [aviso, setAviso] = useState("");
  const avisar = useAvisar();
  /** T217 (5ª revisão) — o tipo à espera da confirmação de arquivar. */
  const [arquivando, setArquivando] =
    useState<TipoDocumentoPersonalizadoApi | null>(null);
  // O nome fica na janela enquanto ela fecha.
  const nomeDoArquivado = useRef("");
  if (arquivando) nomeDoArquivado.current = arquivando.nome;
  /** T217 (6ª revisão) — o que já foi enviado, conforme o tipo de resposta. */
  const enviadosDoArquivado = useRef("");
  if (arquivando) enviadosDoArquivado.current = jaEnviados(arquivando);
  const campoDoModelo = useRef<HTMLInputElement>(null);

  const novoRascunho = useCallback(
    (grupo: GrupoDocumento): Rascunho => ({
      nome: "",
      orientacao: "",
      grupo,
      vinculos: [tipoVinculo ?? "clt"],
      obrigatorio: false,
      resposta: "arquivo",
      formatos: FORMATOS_PADRAO,
      frenteVerso: false,
      modeloAtual: null,
      modeloNovo: null,
      tirarModelo: false,
    }),
    [tipoVinculo],
  );

  const carregar = useCallback(async () => {
    try {
      const lista = await listarTiposDeDocumento(true);
      setTipos(Array.isArray(lista) ? ativosPrimeiro(lista) : []);
      setFalha(null);
    } catch {
      setFalha("Não foi possível carregar os tipos agora. Tente de novo.");
    }
  }, []);

  // A cada abertura: a lista, ou o formulário já no grupo pedido.
  useEffect(() => {
    if (!aberto) return;
    setErro(null);
    setAviso("");
    if (novoNoGrupo) {
      setModo({ tipo: "novo" });
      setRascunho(novoRascunho(novoNoGrupo));
    } else {
      setModo({ tipo: "lista" });
      setRascunho(null);
    }
    void carregar();
  }, [aberto, novoNoGrupo, novoRascunho, carregar]);

  function editar(alvo: TipoDocumentoPersonalizadoApi) {
    setErro(null);
    setModo({ tipo: "editar", alvo });
    setRascunho({
      nome: alvo.nome,
      orientacao: alvo.orientacao ?? "",
      grupo: alvo.grupo,
      vinculos: alvo.vinculos,
      obrigatorio: alvo.obrigatorio,
      resposta: alvo.resposta ?? "arquivo",
      formatos: alvo.formatos ?? FORMATOS_PADRAO,
      frenteVerso: alvo.frenteVerso ?? false,
      modeloAtual: alvo.modelo ?? null,
      modeloNovo: null,
      tirarModelo: false,
    });
  }

  /** Usa uma sugestão: nome, orientação e o jeito de responder (editáveis). */
  function usarSugestao(sugestao: SugestaoDeTipo) {
    if (!rascunho) return;
    setRascunho({
      ...rascunho,
      nome: sugestao.nome,
      orientacao: sugestao.orientacao,
      resposta: sugestao.resposta,
      frenteVerso: sugestao.resposta === "arquivo" && !!sugestao.frenteVerso,
    });
  }

  function voltarParaLista() {
    setModo({ tipo: "lista" });
    setRascunho(null);
    setErro(null);
  }

  async function salvar() {
    if (!rascunho) return;
    const problema = conferirRascunhoDoTipo(rascunho);
    setErro(problema);
    if (problema) return;
    const texto = rascunho.resposta === "texto";
    const entrada = {
      nome: rascunho.nome.trim(),
      orientacao: rascunho.orientacao.trim() || null,
      grupo: rascunho.grupo,
      vinculos: rascunho.vinculos,
      obrigatorio: rascunho.obrigatorio,
      resposta: rascunho.resposta,
      formatos: texto ? FORMATOS_PADRAO : rascunho.formatos,
      frenteVerso: !texto && rascunho.frenteVerso,
    };
    setSalvando(true);
    try {
      const salvo =
        modo.tipo === "editar"
          ? await alterarTipoDeDocumento(modo.alvo.id, entrada)
          : await criarTipoDeDocumento(entrada);
      // R1-06 — o modelo vai depois do tipo (precisa do id dele).
      let falhaDoModelo: string | null = null;
      try {
        if (!texto && rascunho.modeloNovo) {
          await enviarModeloDoTipo(salvo.id, rascunho.modeloNovo);
        } else if (
          !texto &&
          rascunho.tirarModelo &&
          rascunho.modeloAtual !== null
        ) {
          await removerModeloDoTipo(salvo.id);
        }
      } catch (erroDoModelo: unknown) {
        falhaDoModelo = falhaDoEnvio(erroDoModelo).motivo;
      }
      const base =
        modo.tipo === "editar"
          ? `${entrada.nome}: alterações salvas.`
          : `${entrada.nome}: tipo adicionado.`;
      if (falhaDoModelo) {
        setAviso(
          `${base} O arquivo para baixar não foi salvo: ${falhaDoModelo}`,
        );
      } else {
        setAviso("");
        avisar(base);
      }
      onMudou();
      await carregar();
      if (novoNoGrupo && modo.tipo === "novo") {
        onFechar();
      } else {
        voltarParaLista();
      }
    } catch (falhaDoServidor: unknown) {
      setErro(erroDoServidor(falhaDoServidor));
    } finally {
      setSalvando(false);
    }
  }

  async function arquivar(alvo: TipoDocumentoPersonalizadoApi) {
    setSalvando(true);
    try {
      await arquivarTipoDeDocumento(alvo.id, !alvo.arquivado);
      setAviso("");
      avisar(
        alvo.arquivado
          ? `${alvo.nome}: reativado.`
          : `${alvo.nome}: arquivado. ${jaEnviados(alvo)} continuam na ficha.`,
      );
      onMudou();
      await carregar();
    } catch (falhaDoServidor: unknown) {
      setAviso(erroDoServidor(falhaDoServidor));
    } finally {
      setSalvando(false);
    }
  }

  const noFormulario = modo.tipo !== "lista" && rascunho !== null;
  // R1-06 — sugestões do catálogo próprio enquanto digita (só no tipo novo).
  const sugestoes =
    modo.tipo === "novo" && rascunho
      ? sugestoesPara(rascunho.nome, tipos ?? []).filter(
          (s) => s.nome !== rascunho.nome.trim(),
        )
      : [];
  const titulo =
    modo.tipo === "editar"
      ? "Editar tipo de documento"
      : modo.tipo === "novo"
        ? "Novo tipo de documento"
        : "Tipos de documento da empresa";

  /** R2-12 — a prévia oferece o modelo quando há arquivo para baixar. */
  const temModeloNaPrevia = Boolean(
    rascunho &&
    rascunho.resposta === "arquivo" &&
    (rascunho.modeloNovo || (rascunho.modeloAtual && !rascunho.tirarModelo)),
  );

  return (
    <>
      <Sheet
        aberto={aberto}
        titulo={titulo}
        descricao={
          noFormulario
            ? "O tipo entra na lista dos vínculos escolhidos, no grupo indicado."
            : "Documentos próprios da empresa, além dos da lista de cada vínculo."
        }
        icone={<IconeDocumento />}
        onFechar={onFechar}
        bloqueado={salvando}
        alterado={noFormulario && (rascunho?.nome.trim() ?? "") !== ""}
        rodape={
          noFormulario ? (
            <FormActions>
              <Button
                type="button"
                variant="secondary"
                disabled={salvando}
                onClick={() => (novoNoGrupo ? onFechar() : voltarParaLista())}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={salvando}
                onClick={() => void salvar()}
              >
                {modo.tipo === "editar"
                  ? "Salvar alterações"
                  : "Adicionar tipo"}
              </Button>
            </FormActions>
          ) : (
            <FormActions>
              <Button type="button" variant="secondary" onClick={onFechar}>
                Fechar
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setErro(null);
                  setModo({ tipo: "novo" });
                  setRascunho(novoRascunho("empresa"));
                }}
              >
                <IconeMais />
                Novo tipo
              </Button>
            </FormActions>
          )
        }
      >
        <p className="documentos__texto" role="status" aria-live="polite">
          {aviso}
        </p>
        {noFormulario && rascunho ? (
          <div className="documentos__formulario">
            <div className="documentos__campo">
              <label className="documentos__nome" htmlFor={`${prefixo}-nome`}>
                Nome
              </label>
              <Input
                id={`${prefixo}-nome`}
                value={rascunho.nome}
                maxLength={NOME_DO_TIPO_MAXIMO}
                placeholder="Ex.: Certificado de treinamento"
                aria-invalid={
                  erro && rascunho.nome.trim() === "" ? true : undefined
                }
                aria-describedby={`${prefixo}-sugestoes-ajuda`}
                onChange={(e) =>
                  setRascunho({ ...rascunho, nome: e.target.value })
                }
              />
              <span
                className="documentos__detalhe"
                id={`${prefixo}-sugestoes-ajuda`}
              >
                Digite para ver sugestões de documentos comuns.
              </span>
              {sugestoes.length > 0 ? (
                <ul
                  className="documentos__sugestoes"
                  aria-label="Sugestões de documento"
                >
                  {sugestoes.map((sugestao) => (
                    <li key={sugestao.nome}>
                      <button
                        type="button"
                        className="documentos__sugestao"
                        onClick={() => usarSugestao(sugestao)}
                      >
                        <span className="documentos__nome">
                          {sugestao.nome}
                        </span>
                        <span className="documentos__detalhe">
                          {sugestao.resposta === "texto"
                            ? "Texto ou número"
                            : sugestao.frenteVerso
                              ? "Arquivo, frente e verso"
                              : "Arquivo"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className="documentos__campo">
              <label
                className="documentos__nome"
                htmlFor={`${prefixo}-orientacao`}
              >
                Orientação para quem envia{" "}
                <span className="documentos__detalhe">(opcional)</span>
              </label>
              <textarea
                id={`${prefixo}-orientacao`}
                value={rascunho.orientacao}
                maxLength={ORIENTACAO_DO_TIPO_MAXIMO}
                aria-describedby={`${prefixo}-contador`}
                onChange={(e) =>
                  setRascunho({ ...rascunho, orientacao: e.target.value })
                }
              />
              <span className="documentos__contador" id={`${prefixo}-contador`}>
                {[...rascunho.orientacao].length} / {ORIENTACAO_DO_TIPO_MAXIMO}
              </span>
            </div>
            <fieldset className="documentos__campo documentos__vinculos-campo">
              <legend className="documentos__nome">
                Como a pessoa responde
              </legend>
              <div className="documentos__respostas">
                {(
                  [
                    {
                      valor: "arquivo",
                      titulo: "Arquivo",
                      texto: "Documento digitalizado ou foto",
                    },
                    {
                      valor: "texto",
                      titulo: "Texto ou número",
                      texto: "Um dado curto, sem arquivo",
                    },
                  ] as const
                ).map((opcao) => (
                  <label
                    key={opcao.valor}
                    className="documentos__resposta"
                    data-marcada={
                      rascunho.resposta === opcao.valor ? "true" : "false"
                    }
                  >
                    <input
                      type="radio"
                      name={`${prefixo}-resposta`}
                      value={opcao.valor}
                      checked={rascunho.resposta === opcao.valor}
                      onChange={() =>
                        setRascunho({ ...rascunho, resposta: opcao.valor })
                      }
                    />
                    <span className="documentos__identificacao">
                      <span className="documentos__nome">{opcao.titulo}</span>
                      <span className="documentos__detalhe">{opcao.texto}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {rascunho.resposta === "arquivo" ? (
              <>
                <fieldset className="documentos__campo documentos__vinculos-campo">
                  <legend className="documentos__nome">
                    Formatos aceitos{" "}
                    <span className="documentos__detalhe">(até 10 MB)</span>
                  </legend>
                  <div className="documentos__formatos">
                    {FORMATOS_DO_TIPO.map((formato) => (
                      <label key={formato} className="documentos__formato">
                        <input
                          type="checkbox"
                          checked={rascunho.formatos.includes(formato)}
                          onChange={(e) =>
                            setRascunho({
                              ...rascunho,
                              formatos: e.target.checked
                                ? FORMATOS_DO_TIPO.filter(
                                    (f) =>
                                      f === formato ||
                                      rascunho.formatos.includes(f),
                                  )
                                : rascunho.formatos.filter(
                                    (f) => f !== formato,
                                  ),
                            })
                          }
                        />
                        {listaDeFormatos([formato])}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="documentos__opcao">
                  <input
                    type="checkbox"
                    checked={rascunho.frenteVerso}
                    onChange={(e) =>
                      setRascunho({
                        ...rascunho,
                        frenteVerso: e.target.checked,
                      })
                    }
                  />
                  <span className="documentos__identificacao">
                    <span className="documentos__nome">
                      Pedir frente e verso
                    </span>
                    <span className="documentos__detalhe">
                      Um arquivo para cada lado do documento.
                    </span>
                  </span>
                </label>
                <div className="documentos__campo">
                  <span className="documentos__nome" id={`${prefixo}-modelo`}>
                    Arquivo para baixar{" "}
                    <span className="documentos__detalhe">(opcional)</span>
                  </span>
                  <span className="documentos__detalhe">
                    Um formulário ou termo para a pessoa preencher e devolver.
                    PDF, DOC ou DOCX, até 10 MB.
                  </span>
                  {rascunho.modeloNovo ||
                  (rascunho.modeloAtual && !rascunho.tirarModelo) ? (
                    <div className="documentos__modelo">
                      <span
                        className="documentos__arquivo-nome"
                        title={
                          rascunho.modeloNovo?.name ??
                          rascunho.modeloAtual?.nomeArquivo ??
                          ""
                        }
                      >
                        {rascunho.modeloNovo?.name ??
                          rascunho.modeloAtual?.nomeArquivo ??
                          `Modelo em ${rascunho.modeloAtual?.formato.toUpperCase() ?? ""}`}
                      </span>
                      <span className="documentos__arquivo-tamanho">
                        {tamanhoLegivel(
                          rascunho.modeloNovo?.size ??
                            rascunho.modeloAtual?.tamanhoBytes ??
                            0,
                        )}
                      </span>
                      <Button
                        type="button"
                        variant="subtle"
                        onClick={() => campoDoModelo.current?.click()}
                      >
                        Trocar
                      </Button>
                      <Button
                        type="button"
                        variant="subtle"
                        onClick={() =>
                          setRascunho({
                            ...rascunho,
                            modeloNovo: null,
                            tirarModelo: true,
                          })
                        }
                      >
                        Tirar
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      aria-describedby={`${prefixo}-modelo`}
                      onClick={() => campoDoModelo.current?.click()}
                    >
                      <IconeEnviarArquivo />
                      Anexar arquivo para baixar
                    </Button>
                  )}
                  <input
                    ref={campoDoModelo}
                    type="file"
                    className="documentos__campo-oculto"
                    accept={ACEITA_NO_MODELO}
                    aria-label="Arquivo para baixar"
                    onChange={(evento) => {
                      const alvo = evento.currentTarget;
                      const arquivo = alvo.files?.[0] ?? null;
                      alvo.value = "";
                      if (arquivo) {
                        setRascunho({
                          ...rascunho,
                          modeloNovo: arquivo,
                          tirarModelo: false,
                        });
                      }
                    }}
                  />
                </div>
              </>
            ) : null}
            <div className="documentos__campo">
              <label className="documentos__nome" htmlFor={`${prefixo}-grupo`}>
                Grupo
              </label>
              <Select
                id={`${prefixo}-grupo`}
                value={rascunho.grupo}
                onChange={(e) =>
                  setRascunho({
                    ...rascunho,
                    grupo: e.target.value as GrupoDocumento,
                  })
                }
              >
                {GRUPOS.map((g) => (
                  <option key={g.grupo} value={g.grupo}>
                    {g.titulo}
                  </option>
                ))}
              </Select>
            </div>
            <fieldset className="documentos__campo documentos__vinculos-campo">
              <legend className="documentos__nome">Vínculos</legend>
              <div className="documentos__vinculos">
                {VINCULOS.map((v) => (
                  <label key={v}>
                    <input
                      type="checkbox"
                      checked={rascunho.vinculos.includes(v)}
                      onChange={(e) =>
                        setRascunho({
                          ...rascunho,
                          vinculos: e.target.checked
                            ? [...rascunho.vinculos, v]
                            : rascunho.vinculos.filter((x) => x !== v),
                        })
                      }
                    />
                    {ROTULO_DO_TIPO_DE_VINCULO[v]}
                  </label>
                ))}
              </div>
            </fieldset>
            <button
              type="button"
              role="switch"
              aria-checked={
                rascunho.grupo !== "se_tiver" && rascunho.obrigatorio
              }
              disabled={rascunho.grupo === "se_tiver"}
              className="documentos__interruptor"
              onClick={() =>
                setRascunho({ ...rascunho, obrigatorio: !rascunho.obrigatorio })
              }
            >
              <span className="documentos__identificacao">
                <span className="documentos__nome">Obrigatório</span>
                <span className="documentos__detalhe">
                  {rascunho.grupo === "se_tiver"
                    ? "No grupo “Se a pessoa tiver”, vale só quando se aplicar."
                    : "Sem ele, o cadastro fica com pendência de documento."}
                </span>
              </span>
              <span
                className="documentos__interruptor-trilho"
                aria-hidden="true"
              />
            </button>
            <section
              className="documentos__previa"
              aria-label="Prévia na lista de documentos"
            >
              <span className="documentos__detalhe">Como aparece na lista</span>
              {/* R5-06 — frente e verso: duas linhas, uma por lado, como na
                lista de verdade. */}
              {(rascunho.resposta !== "texto" && rascunho.frenteVerso
                ? (["frente", "verso"] as const)
                : [null]
              ).map((lado) => (
                <div key={lado ?? "unica"} className="documentos__previa-linha">
                  <span className="documentos__identificacao">
                    <span className="documentos__nome-linha">
                      <span className="documentos__nome">
                        {rotuloComLado(
                          rascunho.nome.trim() || "Nome do documento",
                          lado,
                        )}
                      </span>
                      {/* R2-12, R4-04, R5-04 — com arquivo para baixar, o botão
                        do modelo ao lado do nome, como na linha real. */}
                      {temModeloNaPrevia ? (
                        <span
                          className="documentos__botao-icone documentos__botao-modelo documentos__previa-modelo"
                          title="Baixar modelo"
                          aria-hidden="true"
                        >
                          <IconeModeloDoDocumento tamanho={16} />
                        </span>
                      ) : null}
                    </span>
                    <span className="documentos__detalhe">
                      {[
                        rascunho.orientacao.trim(),
                        rascunho.resposta === "texto"
                          ? "Texto ou número"
                          : listaDeFormatos(rascunho.formatos),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="documentos__previa-acoes" aria-hidden="true">
                    {/* R4-04 — o visual do botão secundário da linha real. */}
                    <span className="documentos__previa-acao">
                      {rascunho.resposta === "texto" ? (
                        "Preencher"
                      ) : (
                        <>
                          <IconeEnviarArquivo />
                          Enviar arquivo
                        </>
                      )}
                    </span>
                  </span>
                </div>
              ))}
            </section>
            {erro ? (
              <p className="documentos__erro" role="alert">
                {erro}
              </p>
            ) : null}
          </div>
        ) : falha ? (
          <div className="documentos__secao">
            <p className="documentos__erro" role="alert">
              {falha}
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
        ) : tipos === null ? (
          <Esqueleto rotulo="Carregando tipos…" linhas={3} compacto />
        ) : tipos.length === 0 ? (
          <p className="documentos__texto">
            Nenhum tipo próprio ainda. Crie um para pedir um documento que não
            está na lista do vínculo.
          </p>
        ) : (
          <ul className="documentos__tipos" aria-label="Tipos da empresa">
            {tipos.map((t) => (
              <li key={t.id} className="documentos__tipo">
                <span className="documentos__identificacao">
                  <span className="documentos__nome-linha">
                    <span className="documentos__nome">{t.nome}</span>
                    {t.arquivado ? (
                      <StatusBadge variant="neutral">Arquivado</StatusBadge>
                    ) : null}
                  </span>
                  <span className="documentos__detalhe">
                    {ROTULO_DO_GRUPO[t.grupo]} ·{" "}
                    {t.grupo === "se_tiver"
                      ? "Se aplicar"
                      : t.obrigatorio
                        ? "Obrigatório"
                        : "Opcional"}{" "}
                    ·{" "}
                    {t.vinculos
                      .map((v) => ROTULO_DO_TIPO_DE_VINCULO[v])
                      .join(", ")}
                  </span>
                  <span className="documentos__detalhe">
                    {resumoDaResposta(t)}
                  </span>
                </span>
                <span className="documentos__barra-acoes">
                  {t.arquivado ? null : (
                    <Button
                      type="button"
                      variant="subtle"
                      aria-label={`Editar ${t.nome}`}
                      disabled={salvando}
                      onClick={() => editar(t)}
                    >
                      Editar
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="subtle"
                    aria-label={`${t.arquivado ? "Reativar" : "Arquivar"} ${t.nome}`}
                    disabled={salvando}
                    // Arquivar pede confirmação; reativar, não.
                    onClick={() =>
                      t.arquivado ? void arquivar(t) : setArquivando(t)
                    }
                  >
                    {t.arquivado ? "Reativar" : "Arquivar"}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      {/* T217 (5ª revisão) — arquivar pede confirmação na janela padrão, com
        o foco em Cancelar. */}
      <Dialog
        aberto={arquivando !== null}
        titulo="Arquivar tipo de documento?"
        destrutiva
        papel="alertdialog"
        icone={<IconeArquivar tamanho={20} />}
        descricao={`${nomeDoArquivado.current} deixa de ser pedido nas listas de documentos. ${enviadosDoArquivado.current} continuam na ficha, e o tipo pode ser reativado depois.`}
        onFechar={() => setArquivando(null)}
        rodape={
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              data-acao-segura
              onClick={() => setArquivando(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                const alvo = arquivando;
                setArquivando(null);
                if (alvo) void arquivar(alvo);
              }}
            >
              Arquivar
            </Button>
          </FormActions>
        }
      >
        {null}
      </Dialog>
    </>
  );
}
