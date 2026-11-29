import { Button } from "../../../ui";
import { IconeTentarDeNovo } from "../../../ui/icones";
import {
  enviarDocumentoDoColaborador,
  type EstadoDocumentoColaborador,
} from "../../../api/colaboradoresClient";
import {
  CONTEUDO_NAO_CONFERE,
  rotuloDoDocumento,
} from "./documentosDoColaborador";
import type { DocumentoDaEtapa } from "./EtapaDocumentos";
import { EstadoDoDocumento, LinhaDoDocumento } from "./PecasDosDocumentos";

/**
 * T213 — envio dos documentos escolhidos na etapa 4, DEPOIS de o colaborador
 * ser criado. Um por vez; a falha de um nunca desfaz a admissão nem impede os
 * outros: fica "Não enviado". Só a falha TRANSITÓRIA (rede, servidor ou
 * armazenamento indisponível) oferece "Tentar de novo" — com a mesma chave, a
 * nova tentativa não duplica. Recusa definitiva (formato, tamanho, conteúdo,
 * limite, nome, acesso) diz o que fazer, sem nova tentativa inútil.
 */

export type EnvioDeDocumento =
  | { readonly estado: "enviando" }
  | { readonly estado: EstadoDocumentoColaborador }
  | {
      readonly estado: "nao_enviado";
      readonly motivo: string;
      readonly transitoria: boolean;
    };

export interface FalhaDoEnvio {
  readonly motivo: string;
  /** `true` só quando tentar de novo pode dar certo. */
  readonly transitoria: boolean;
}

/**
 * T217 (R1-02) — onde o envio aconteceu: na edição (padrão) os textos são
 * neutros; na etapa 4 do Novo colaborador, a recusa definitiva lembra que dá
 * para enviar depois pela ficha.
 */
export type ContextoDoEnvio = "edicao" | "etapa";

const DEPOIS_PELA_FICHA = "Envie depois pela ficha do colaborador.";
const OUTRO_ARQUIVO = "Escolha outro arquivo.";

/** Recusas definitivas, pelo código do servidor (textos neutros). */
const RECUSAS: Readonly<Record<string, string>> = {
  // R3-02 — o mesmo texto da recusa no ato da escolha.
  documento_formato_invalido: CONTEUDO_NAO_CONFERE,
  documento_com_macro:
    "Documentos do Word com macro não são aceitos. Salve sem macro ou em PDF.",
  documento_arquivo_malformado: `O arquivo está corrompido ou incompleto. ${OUTRO_ARQUIVO}`,
  documento_arquivo_vazio: `O arquivo está vazio. ${OUTRO_ARQUIVO}`,
  documento_arquivo_grande_demais:
    "O arquivo passa de 10 MB. Diminua o tamanho ou converta para PDF.",
  documento_limite_categoria:
    "Este documento já tem 5 arquivos. Remova um antes de enviar outro.",
  documento_limite_colaborador:
    "Este cadastro já tem 30 documentos. Remova um antes de enviar outro.",
  documento_categoria_invalida: "Tipo de documento não aceito.",
  documento_nome_obrigatorio: "Dê um nome ao documento.",
  documento_nome_invalido:
    "Nome do documento não aceito. Use até 60 caracteres.",
  documento_nome_nao_permitido: "Nome não aceito para este tipo de documento.",
  idempotencia_conteudo_divergente:
    "Este envio já foi registrado com outro arquivo. Confira a lista de documentos.",
  documento_tipo_personalizado_indisponivel:
    "Este tipo de documento foi arquivado ou não existe mais. Atualize a lista.",
  documento_tipo_ja_enviado:
    "Este documento já tem um arquivo. Use “Trocar arquivo” para substituir.",
  documento_formato_nao_aceito_no_tipo:
    "Este tipo de documento não aceita esse formato. Escolha um arquivo num dos formatos pedidos.",
  documento_tipo_pede_texto:
    "Este tipo de documento pede um texto ou número, não um arquivo.",
};

const TRANSITORIA: FalhaDoEnvio = {
  motivo:
    "Sem confirmação do servidor. Tentar de novo é seguro: o arquivo não é duplicado.",
  transitoria: true,
};

/**
 * T213 — o antivírus não respondeu e o servidor recusou antes de gravar
 * qualquer coisa: nada foi enviado, e tentar mais tarde pode dar certo.
 */
const VERIFICACAO_INDISPONIVEL: FalhaDoEnvio = {
  motivo:
    "A verificação antivírus está indisponível agora e o arquivo não foi enviado. Tente de novo em alguns minutos.",
  transitoria: true,
};

/** A recusa definitiva, sem (edição) ou com (etapa 4) o lembrete da ficha. */
function definitiva(texto: string, contexto: ContextoDoEnvio): FalhaDoEnvio {
  return {
    motivo: contexto === "etapa" ? `${texto} ${DEPOIS_PELA_FICHA}` : texto,
    transitoria: false,
  };
}

/**
 * Por que o envio não aconteceu, em texto (nunca o conteúdo), e se tentar
 * de novo faz sentido. Lê `status` e `codigo` do erro da API.
 */
export function falhaDoEnvio(
  erro: unknown,
  contexto: ContextoDoEnvio = "edicao",
): FalhaDoEnvio {
  const { status, codigo } =
    typeof erro === "object" && erro !== null
      ? (erro as { status?: unknown; codigo?: unknown })
      : {};
  if (codigo === "documento_verificacao_indisponivel") {
    return VERIFICACAO_INDISPONIVEL;
  }
  if (typeof codigo === "string" && RECUSAS[codigo]) {
    return definitiva(RECUSAS[codigo]!, contexto);
  }
  if (typeof status !== "number") return TRANSITORIA;
  if (status === 413) {
    return definitiva(RECUSAS.documento_arquivo_grande_demais!, contexto);
  }
  if (status === 415) {
    return definitiva(RECUSAS.documento_formato_invalido!, contexto);
  }
  if (status === 401) {
    return definitiva(
      "Sua sessão expirou. Entre de novo e envie o arquivo outra vez.",
      contexto,
    );
  }
  if (status === 403 || status === 404) {
    return {
      motivo: "Seu acesso não permite enviar documentos para este colaborador.",
      transitoria: false,
    };
  }
  if (status === 408 || status === 429 || status >= 500) return TRANSITORIA;
  return definitiva(
    `O servidor não aceitou o arquivo. ${OUTRO_ARQUIVO}`,
    contexto,
  );
}

/** Compatível com quem só quer o texto (edição). */
export function motivoDaFalhaDoEnvio(erro: unknown): string {
  return falhaDoEnvio(erro).motivo;
}

/** O que dizer de um envio que chegou, mas não está disponível. */
export const DETALHE_DO_ESTADO: Readonly<Record<string, string>> = {
  em_verificacao: "Aguardando o antivírus. Acompanhe o resultado na ficha.",
  reprovado:
    "O antivírus recusou este arquivo. Ele fica bloqueado e não pode ser baixado.",
};

export async function enviarDocumentoDaEtapa(
  colaboradorId: string,
  documento: DocumentoDaEtapa,
): Promise<EnvioDeDocumento> {
  if (!documento.arquivo || !documento.chaveDeEnvio) {
    return {
      estado: "nao_enviado",
      motivo: "Nenhum arquivo escolhido.",
      transitoria: false,
    };
  }
  try {
    const gravado = await enviarDocumentoDoColaborador(colaboradorId, {
      categoria: documento.categoria,
      ...(documento.nome ? { nome: documento.nome } : {}),
      ...(documento.tipoPersonalizadoId
        ? { tipoPersonalizadoId: documento.tipoPersonalizadoId }
        : {}),
      ...(documento.lado ? { lado: documento.lado } : {}),
      arquivo: documento.arquivo,
      chaveIdempotencia: documento.chaveDeEnvio,
    });
    return { estado: gravado.estado };
  } catch (erro: unknown) {
    return { estado: "nao_enviado", ...falhaDoEnvio(erro, "etapa") };
  }
}

/** Há documento escolhido ainda subindo (ou na fila para subir)? */
export function algumEnviando(
  documentos: readonly DocumentoDaEtapa[],
  envios: Readonly<Record<string, EnvioDeDocumento>>,
): boolean {
  return documentos.some(
    (d) =>
      d.arquivo &&
      (envios[d.id] ?? { estado: "enviando" }).estado === "enviando",
  );
}

export interface EnvioDosDocumentosProps {
  readonly documentos: readonly DocumentoDaEtapa[];
  readonly envios: Readonly<Record<string, EnvioDeDocumento>>;
  readonly onTentarDeNovo: (id: string) => void;
}

/** O estado de cada anexo, na confirmação da admissão. */
export function EnvioDosDocumentos({
  documentos,
  envios,
  onTentarDeNovo,
}: EnvioDosDocumentosProps) {
  const comArquivo = documentos.filter((d) => d.arquivo);
  if (comArquivo.length === 0) return null;
  const enviando = algumEnviando(comArquivo, envios);
  return (
    <section
      className="documentos__secao nova-admissao__bloco-gravado"
      aria-labelledby="nova-admissao-documentos-envio"
    >
      <h3
        id="nova-admissao-documentos-envio"
        className="nova-admissao__subtitulo"
      >
        Documentos
      </h3>
      <p className="documentos__texto">
        Arquivos aprovados pelo antivírus ficam disponíveis na ficha. Um arquivo
        não enviado não desfaz o cadastro.
      </p>
      {enviando ? (
        <p
          className="documentos__texto"
          role="status"
          id="nova-admissao-documentos-aguarde"
        >
          Enviando os documentos. Aguarde terminar antes de registrar outra
          admissão.
        </p>
      ) : null}
      <ul className="documentos__lista">
        {comArquivo.map((documento) => {
          const envio = envios[documento.id] ?? { estado: "enviando" };
          const rotulo =
            documento.rotulo ??
            rotuloDoDocumento(documento.categoria, documento.nome);
          const nome = documento.lado
            ? `${rotulo} — ${documento.lado}`
            : rotulo;
          return (
            <LinhaDoDocumento
              key={documento.id}
              id={`nova-admissao-documento-${documento.id}`}
              nome={nome}
              detalhe={
                "motivo" in envio
                  ? envio.motivo
                  : DETALHE_DO_ESTADO[envio.estado]
              }
              estado={
                envio.estado === "enviando" ? (
                  <EstadoDoDocumento estado="pendente" rotulo="Enviando…" />
                ) : (
                  <EstadoDoDocumento estado={envio.estado} />
                )
              }
              acoes={
                envio.estado === "nao_enviado" && envio.transitoria ? (
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`Tentar de novo o envio de ${nome}`}
                    onClick={() => onTentarDeNovo(documento.id)}
                  >
                    <IconeTentarDeNovo />
                    Tentar de novo
                  </Button>
                ) : null
              }
            />
          );
        })}
      </ul>
    </section>
  );
}
