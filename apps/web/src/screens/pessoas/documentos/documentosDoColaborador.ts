import { uuidAleatorio } from "../../../app/criptografiaLocal";
import { formatarMesReferencia } from "../../../format/data";
import type {
  CategoriaDocumentoColaborador,
  EnviadoPorDocumentoApi,
  EstadoDocumentoColaborador,
  FormatoDocumentoColaborador,
  LadoDocumento,
} from "../../../api/colaboradoresClient";
export { tipoDoArquivo } from "../../../api/colaboradoresClient";
import { ROTULO_PAPEL } from "../../../api/usersClient";
import { formatarInstante } from "../../../format/data";
import { plural } from "../../../format/plural";

/**
 * T213 — documentos do colaborador (ADR 0021): o que a tela sabe antes de
 * falar com o servidor. A conferência real (extensão, tipo e conteúdo) é do
 * servidor; aqui só a orientação imediata, para não enviar o que será
 * recusado. Nenhum documento é obrigatório.
 */

export const CATEGORIAS_PRINCIPAIS: readonly CategoriaDocumentoColaborador[] = [
  "rg",
  "cpf",
  "comprovante_endereco",
  "carteira_trabalho",
  "certidoes",
];

export const ROTULO_DA_CATEGORIA: Readonly<
  Record<CategoriaDocumentoColaborador, string>
> = {
  rg: "RG",
  cpf: "CPF",
  comprovante_endereco: "Comprovante de endereço",
  carteira_trabalho: "Carteira de Trabalho",
  certidoes: "Certidões",
  outros: "Outros",
  // T217 — tipos das listas por vínculo (os mesmos rótulos da API).
  exame_admissional: "Exame admissional (ASO)",
  reservista: "Certificado de reservista",
  comprovante_escolaridade: "Comprovante de escolaridade",
  titulo_eleitor: "Título de eleitor",
  foto_3x4: "Foto 3x4",
  certidao_nascimento_filhos: "Certidão de nascimento dos filhos",
  vacinacao_filhos: "Carteira de vacinação dos filhos",
  declaracao_vale_transporte: "Declaração de vale-transporte",
  certidao_casamento: "Certidão de nascimento, casamento ou união estável",
  contrato_prestacao_servicos: "Contrato de prestação de serviços",
  cartao_cnpj: "Cartão CNPJ",
  contrato_social: "Contrato social ou certificado MEI",
  documento_responsavel: "Documento do responsável legal",
  comprovante_endereco_empresa: "Comprovante de endereço da empresa",
  certidoes_negativas: "Certidões negativas de débito",
  inscricao_municipal: "Inscrição municipal",
  termo_compromisso_estagio: "Termo de compromisso de estágio",
  comprovante_matricula: "Comprovante de matrícula",
  historico_escolar: "Histórico escolar",
  exame_medico: "Exame médico",
  personalizado: "Tipo da empresa",
  // T224 — holerite e tipos que a pessoa anexa pelo Portal.
  holerite: "Holerite",
  cnh: "CNH",
  diploma_certificado: "Diploma ou certificado",
  atestado_medico: "Atestado médico",
  quitacao_eleitoral: "Certidão de quitação eleitoral",
};

/**
 * T215 — quantas categorias principais já têm arquivo ("N de 5 enviados",
 * como a referência). Reprovado não conta; "outros" fica fora.
 */
export function principaisEnviados(
  documentos: readonly {
    readonly categoria: CategoriaDocumentoColaborador;
    readonly estado: EstadoDocumentoColaborador;
  }[],
): number {
  const comArquivo = new Set(
    documentos.filter((d) => d.estado !== "reprovado").map((d) => d.categoria),
  );
  return CATEGORIAS_PRINCIPAIS.filter((c) => comArquivo.has(c)).length;
}

/**
 * O nome mostrado: o dado em "outros" (ou o nome do tipo da empresa em
 * "personalizado", T217), ou o rótulo da categoria.
 */
export function rotuloDoDocumento(
  categoria: CategoriaDocumentoColaborador,
  nome: string | null | undefined,
): string {
  return (categoria === "outros" || categoria === "personalizado") && nome
    ? nome
    : ROTULO_DA_CATEGORIA[categoria];
}

/** T217 (R2-02) — o lado, no tipo com frente e verso. */
export const ROTULO_DO_LADO: Readonly<Record<LadoDocumento, string>> = {
  frente: "frente",
  verso: "verso",
};

/** T217 (R2-02) — "<tipo> — frente/verso"; sem lado, só o tipo. */
export function rotuloComLado(
  rotulo: string,
  lado: LadoDocumento | null | undefined,
): string {
  return lado ? `${rotulo} — ${ROTULO_DO_LADO[lado]}` : rotulo;
}

/**
 * T217 (R2-02) — o nome de um documento enviado, com o lado: o mesmo na
 * linha, nos nomes acessíveis, nas janelas e nos avisos.
 */
export function nomeDoDocumento(d: {
  readonly categoria: CategoriaDocumentoColaborador;
  readonly nome: string | null | undefined;
  readonly lado?: LadoDocumento | null;
  /** T224 — no holerite, a competência `AAAA-MM`. */
  readonly competencia?: string | null;
}): string {
  // T224 — "Holerite — 10/2026": um por mês, o mês no nome.
  if (d.categoria === "holerite" && d.competencia) {
    return `${ROTULO_DA_CATEGORIA.holerite} — ${formatarMesReferencia(d.competencia)}`;
  }
  return rotuloComLado(rotuloDoDocumento(d.categoria, d.nome), d.lado);
}

/** Os estados que a tela mostra — sempre com texto e ícone. */
export type EstadoNaTela =
  "pendente" | "em_verificacao" | "aprovado" | "reprovado" | "nao_enviado";

export const ESTADOS_DO_DOCUMENTO: readonly {
  readonly estado: EstadoNaTela;
  readonly rotulo: string;
}[] = [
  { estado: "pendente", rotulo: "Pendente" },
  { estado: "em_verificacao", rotulo: "Em verificação" },
  { estado: "aprovado", rotulo: "Aprovado" },
  { estado: "reprovado", rotulo: "Reprovado" },
  { estado: "nao_enviado", rotulo: "Não enviado" },
];

export const ROTULO_DO_ESTADO: Readonly<Record<EstadoNaTela, string>> =
  Object.fromEntries(
    ESTADOS_DO_DOCUMENTO.map(({ estado, rotulo }) => [estado, rotulo]),
  ) as Record<EstadoNaTela, string>;

export function estadoDaApi(estado: EstadoDocumentoColaborador): EstadoNaTela {
  return estado;
}

export const LIMITE_DO_ARQUIVO_BYTES = 10 * 1024 * 1024;
/** Até 5 por categoria: em "outros", até 5 linhas. */
export const LIMITE_DE_OUTROS = 5;
export const NOME_DE_OUTROS_MAXIMO = 60;

const TIPO_DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** O que o campo de arquivo oferece (T217: também DOC, DOCX e WebP). */
export const ACEITA_NO_CAMPO = [
  ".pdf",
  ".doc",
  ".docx",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  "application/pdf",
  "application/msword",
  TIPO_DOCX,
  "image/jpeg",
  "image/png",
  "image/webp",
].join(",");

const FORMATOS: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: TIPO_DOCX,
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const extensaoDe = (nome: string) => {
  const ponto = nome.lastIndexOf(".");
  return ponto === -1 ? "" : nome.slice(ponto + 1).toLowerCase();
};

/**
 * T217 — PDF e imagens abrem numa aba nova; DOC e DOCX só são baixados.
 * R1-06: resposta em texto (sem formato) não tem arquivo.
 */
export function podeVerNoNavegador(
  formato: FormatoDocumentoColaborador | null,
): boolean {
  return formato !== null && formato !== "doc" && formato !== "docx";
}

/** T217 (R1-06) — o documento tem arquivo (a resposta em texto não tem). */
export const temArquivo = (d: {
  readonly formato: FormatoDocumentoColaborador | null;
}): boolean => d.formato !== null;

/**
 * T217 — como o arquivo aparece: o nome original; sem ele, formato e
 * tamanho. R1-06: a resposta em texto mostra o valor (ou "Resposta em
 * texto" para quem não vê o valor).
 */
export function descricaoDoArquivo(d: {
  readonly nomeArquivo?: string | null;
  readonly formato: FormatoDocumentoColaborador | null;
  readonly tamanhoBytes: number | null;
  readonly valor?: string | null;
}): string {
  if (d.formato === null) return d.valor ?? "Resposta em texto";
  return (
    d.nomeArquivo ??
    `${d.formato.toUpperCase()} · ${tamanhoLegivel(d.tamanhoBytes ?? 0)}`
  );
}

/** Erro de orientação do arquivo escolhido, ou `null` se pode seguir. */
export function conferirArquivoEscolhido(arquivo: File): string | null {
  const esperado = FORMATOS[extensaoDe(arquivo.name)];
  if (!esperado || (arquivo.type !== "" && arquivo.type !== esperado)) {
    return FORMATOS_ACEITOS;
  }
  if (arquivo.size === 0) return "O arquivo está vazio.";
  if (arquivo.size > LIMITE_DO_ARQUIVO_BYTES) {
    return `Este arquivo tem ${tamanhoLegivel(arquivo.size)} e o limite é 10 MB. Diminua o tamanho ou converta para PDF antes de enviar.`;
  }
  return null;
}

/**
 * T217 (R3-02) — a recusa do conteúdo que não é o formato do nome: o MESMO
 * texto da recusa do servidor (`documento_formato_invalido`).
 */
export const CONTEUDO_NAO_CONFERE =
  "O conteúdo do arquivo não corresponde a um PDF, DOC, DOCX, JPG, PNG ou WebP. Escolha outro arquivo.";

/** Os primeiros bytes que bastam para reconhecer cada formato aceito. */
const BYTES_DA_ASSINATURA = 12;

const comecaCom = (bytes: Uint8Array, assinatura: readonly number[]) =>
  bytes.length >= assinatura.length &&
  assinatura.every((byte, i) => bytes[i] === byte);

const letras = (bytes: Uint8Array, de: number, ate: number) =>
  String.fromCharCode(...bytes.subarray(de, ate));

/**
 * O formato pelos primeiros bytes (só a assinatura; a estrutura inteira, a
 * macro e o antivírus ficam com o servidor), ou `null`.
 */
function formatoPelaAssinatura(
  bytes: Uint8Array,
): FormatoDocumentoColaborador | null {
  if (letras(bytes, 0, 5) === "%PDF-") return "pdf";
  if (comecaCom(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return "doc";
  }
  if (comecaCom(bytes, [0x50, 0x4b, 0x03, 0x04])) return "docx";
  if (letras(bytes, 0, 4) === "RIFF" && letras(bytes, 8, 12) === "WEBP") {
    return "webp";
  }
  if (comecaCom(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "png";
  }
  if (comecaCom(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  return null;
}

/** Lê o começo do arquivo (o `FileReader` cobre quem não tem `arrayBuffer`). */
function lerComeco(arquivo: File): Promise<Uint8Array> {
  const pedaco = arquivo.slice(0, BYTES_DA_ASSINATURA);
  if (typeof pedaco.arrayBuffer === "function") {
    return pedaco.arrayBuffer().then((b) => new Uint8Array(b));
  }
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () =>
      resolver(new Uint8Array(leitor.result as ArrayBuffer));
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsArrayBuffer(pedaco);
  });
}

/**
 * T217 (R3-02) — confere, ao escolher, se o conteúdo é o formato do nome
 * (PDF, PNG, JPEG, WebP, DOCX, DOC). Sem conseguir ler, deixa seguir: o
 * servidor continua sendo a guarda final.
 */
export async function conferirConteudoDoArquivo(
  arquivo: File,
): Promise<string | null> {
  const extensao = extensaoDe(arquivo.name);
  const esperado = extensao === "jpeg" ? "jpg" : extensao;
  let bytes: Uint8Array;
  try {
    bytes = await lerComeco(arquivo);
  } catch {
    return null;
  }
  return formatoPelaAssinatura(bytes) === esperado
    ? null
    : CONTEUDO_NAO_CONFERE;
}

/**
 * T217 (R2-07) — "PDF, JPG ou PNG": vírgulas, "ou" antes do último e a
 * grafia de cada formato (WebP). A única forma de listar formatos na tela.
 */
export function listaDeFormatos(
  formatos: readonly FormatoDocumentoColaborador[],
): string {
  const nomes = formatos.map((f) => (f === "webp" ? "WebP" : f.toUpperCase()));
  return nomes.length <= 1
    ? (nomes[0] ?? "")
    : `${nomes.slice(0, -1).join(", ")} ou ${nomes.at(-1)}`;
}

/** T217 — a orientação de formato, a mesma do navegador e do servidor. */
export const FORMATOS_ACEITOS = `Envie o arquivo em ${listaDeFormatos([
  "pdf",
  "doc",
  "docx",
  "jpg",
  "png",
  "webp",
])}.`;

/** Erro do nome de um "outro documento", ou `null`. */
export function conferirNomeDeOutros(
  nome: string,
  existentes: readonly string[],
): string | null {
  const limpo = nome.trim();
  if (limpo === "") return "Dê um nome ao documento.";
  if ([...limpo].length > NOME_DE_OUTROS_MAXIMO) {
    return `Use até ${NOME_DE_OUTROS_MAXIMO} caracteres.`;
  }
  const igual = (a: string) => a.trim().toLocaleLowerCase("pt-BR");
  if (existentes.some((e) => igual(e) === igual(limpo))) {
    return "Já existe um documento com esse nome.";
  }
  if (existentes.length >= LIMITE_DE_OUTROS) {
    return `Até ${LIMITE_DE_OUTROS} outros documentos por vez.`;
  }
  return null;
}

/** Tamanho legível ("120 KB", "2,4 MB"). */
export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  // Uma casa decimal, vírgula como separador e sem ",0" à toa.
  const mb = (Math.round((bytes / (1024 * 1024)) * 10) / 10).toFixed(1);
  return `${mb.replace(/\.0$/, "").replace(".", ",")} MB`;
}

/** Chave de idempotência de um envio (uma por arquivo escolhido). */
export function novaChaveDeEnvio(): string {
  // T247 (AJ-02) — também fora de contexto seguro (http pela rede).
  return uuidAleatorio();
}

/** T217 — "Nome (Papel)"; sem nome de exibição, só o papel; sem autor, "—". */
export function quemEnviou(
  enviadoPor: EnviadoPorDocumentoApi | null | undefined,
): string {
  if (!enviadoPor) return "—";
  const papel = ROTULO_PAPEL[enviadoPor.papel] ?? enviadoPor.papel;
  return enviadoPor.nome ? `${enviadoPor.nome} (${papel})` : papel;
}

/** T217 — do envio mais recente para o mais antigo (empate: ordem recebida). */
export function ordenarPorEnvio<T extends { readonly enviadoEm: string }>(
  documentos: readonly T[],
): T[] {
  return documentos
    .map((documento, posicao) => ({ documento, posicao }))
    .sort(
      (a, b) =>
        Date.parse(b.documento.enviadoEm) - Date.parse(a.documento.enviadoEm) ||
        a.posicao - b.posicao,
    )
    .map(({ documento }) => documento);
}

/** T217 — o dia de um instante no fuso de negócio ("dd/mm/aaaa"). */
export const diaDoEnvio = (iso: string) =>
  formatarInstante(iso).split(" às ")[0] ?? "";

/**
 * T217 — a linha de resumo da aba: "N documentos · último envio em
 * dd/mm/aaaa" (plural pela quantidade); sem arquivos, uma frase curta.
 */
export function resumoDosDocumentos(
  documentos: readonly { readonly enviadoEm: string }[],
): string {
  const [ultimo] = ordenarPorEnvio(documentos);
  if (!ultimo) return "Nada enviado ainda";
  // R2-06 — conta documentos: a resposta em texto também entra.
  return `${plural(documentos.length, "documento", "documentos")} · último envio em ${diaDoEnvio(ultimo.enviadoEm)}`;
}

/** T217 (R1-04) — o que dizer de uma ação que o servidor recusou. */
export interface FalhaDaAcao {
  readonly texto: string;
  /** A lista mudou no servidor: recarregar para mostrar o estado atual. */
  readonly recarregar: boolean;
}

const FALHAS_DA_ACAO: Readonly<Record<string, FalhaDaAcao>> = {
  documento_revisao_indisponivel: {
    texto: "Este documento já foi revisado. A lista foi atualizada.",
    recarregar: true,
  },
  documento_revisao_sem_verificacao: {
    texto:
      "O antivírus ainda não liberou este arquivo. Aprove depois que ele for aprovado.",
    recarregar: true,
  },
  documento_revisao_motivo_obrigatorio: {
    texto: "Diga o motivo, para a pessoa saber o que corrigir.",
    recarregar: false,
  },
  documento_revisao_motivo_invalido: {
    texto: "Motivo não aceito. Use até 500 caracteres.",
    recarregar: false,
  },
  documento_holerite_da_folha: {
    texto:
      "Este holerite foi publicado pela Folha de Pagamento. Para trocar ou retirar, use Holerites na folha do mês.",
    recarregar: false,
  },
  documento_nao_disponivel: {
    texto:
      "Este arquivo ainda não está liberado para ver ou baixar. A lista foi atualizada.",
    recarregar: true,
  },
};

/**
 * T217 (R1-04) — a recusa de ver, baixar, revisar, verificar ou remover, em
 * texto (nunca o conteúdo): códigos conhecidos, 404 (o documento saiu da
 * lista) e 409 (mudou agora) pedem recarga; o resto usa o texto padrão.
 */
export function falhaDaAcao(erro: unknown, padrao: string): FalhaDaAcao {
  const { status, codigo } =
    typeof erro === "object" && erro !== null
      ? (erro as { status?: unknown; codigo?: unknown })
      : {};
  if (typeof codigo === "string" && FALHAS_DA_ACAO[codigo]) {
    return FALHAS_DA_ACAO[codigo]!;
  }
  if (status === 404) {
    return {
      texto: "Este documento não está mais na lista. A lista foi atualizada.",
      recarregar: true,
    };
  }
  if (status === 409) {
    return {
      texto: "Este documento mudou agora há pouco. A lista foi atualizada.",
      recarregar: true,
    };
  }
  if (status === 403) {
    return {
      texto: "Seu acesso não permite esta ação.",
      recarregar: false,
    };
  }
  return { texto: padrao, recarregar: false };
}

/**
 * T217 (R1-12) — "Revisar" na ficha leva à edição já na linha do documento:
 * a ficha pede o foco antes de navegar, e a lista da edição o consome uma
 * vez ao carregar (só para o mesmo colaborador).
 */
let focoPedido: {
  readonly colaboradorId: string;
  readonly documentoId: string;
} | null = null;

export function pedirFocoNoDocumento(
  colaboradorId: string,
  documentoId: string,
): void {
  focoPedido = { colaboradorId, documentoId };
}

export function consumirFocoNoDocumento(colaboradorId: string): string | null {
  const pedido = focoPedido;
  if (!pedido || pedido.colaboradorId !== colaboradorId) return null;
  focoPedido = null;
  return pedido.documentoId;
}
