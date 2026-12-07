/**
 * T229 — Recrutamento público, sem login (`/v1/publico/recrutamento/...`):
 * página de carreiras, página da vaga, candidatura e cadastro no banco de
 * talentos. Nunca envia cookie (`credentials: "omit"`) nem token CSRF: um RH
 * logado no mesmo navegador não "empresta" a sessão a quem se candidata.
 *
 * O envio é em dois passos (D-11): os dados primeiro (o servidor devolve um
 * passe de uso único) e o currículo em seguida, com o passe. O passe vive só
 * na memória da tela.
 */

const BASE = "/v1/publico/recrutamento";

export class ErroPublicoDoRecrutamento extends Error {
  readonly codigo: string | null;
  readonly campos: readonly { campo: string; motivo: string }[];
  constructor(
    readonly status: number,
    corpo: unknown,
  ) {
    super("Erro na página pública do Recrutamento.");
    this.name = "ErroPublicoDoRecrutamento";
    const c = (typeof corpo === "object" && corpo !== null ? corpo : {}) as {
      codigo?: unknown;
      camposRecusados?: unknown;
    };
    this.codigo = typeof c.codigo === "string" ? c.codigo : null;
    this.campos = Array.isArray(c.camposRecusados)
      ? (c.camposRecusados as { campo: string; motivo: string }[])
      : [];
  }
}

export interface EmpresaPublica {
  nome: string;
  cidade: string | null;
  uf: string | null;
  porte: string | null;
}

/** T231 — a marca escolhida no editor da página (D-32, D-33). */
export interface MarcaDaPagina {
  nome: string | null;
  frase: string | null;
  cor: string | null;
  corTexto: string | null;
  logo: boolean;
  capa: boolean;
  /** Muda a cada troca: entra no endereço da imagem. */
  versao: string;
}

export interface PaginaPublica {
  codigo: string;
  slug: string;
  bancoAberto: boolean;
  /** T231 — ausente numa API anterior à fatia 2. */
  marca?: MarcaDaPagina | null;
  /** T232 — o e-mail para dúvidas (rodapé das páginas públicas). */
  contato?: string | null;
}

/** T231 — o conteúdo da página de carreiras (texto simples). */
export interface ConteudoDaPagina extends PaginaPublica {
  apresentacao?: string | null;
  informacoes?: string[];
  site?: string | null;
  linkedin?: string | null;
  instagram?: string | null;
  youtube?: string | null;
  /** T232 — a quinta rede. */
  facebook?: string | null;
  textoConvite?: string | null;
}

export interface ResumoDaVagaPublica {
  codigo: string;
  slug: string;
  titulo: string;
  area: string | null;
  areaNome: string | null;
  nivelNome: string | null;
  modeloNome: string;
  regimeNome: string;
  cidade: string | null;
  uf: string | null;
  publicadaEm: string | null;
  /** T231 — R-101: a faixa do cartão; `null` = a combinar (oculta). */
  salario?: { minimo: number | null; maximo: number | null } | null;
}

export interface VagaPublica extends Omit<ResumoDaVagaPublica, "salario"> {
  nivel: string | null;
  modeloTrabalho: string;
  regime: string;
  descricao: string | null;
  responsabilidades: string[];
  requisitosObrigatorios: string[];
  requisitosDesejaveis: string[];
  formacaoMinima: string | null;
  salario: { minimo: number | null; maximo: number | null } | null;
  beneficios: string[];
}

export interface CarreirasPublicas {
  empresa: EmpresaPublica;
  pagina: ConteudoDaPagina;
  vagas: ResumoDaVagaPublica[];
}

export type PaginaDaVagaPublica =
  | {
      encerrada: false;
      vaga: VagaPublica;
      empresa: EmpresaPublica;
      pagina: PaginaPublica | null;
      outras: ResumoDaVagaPublica[];
      /** T231 — R-102: quantas vagas a empresa tem abertas. */
      totalAbertas?: number;
    }
  | {
      encerrada: true;
      vaga: { titulo: string };
      /** T232 — "foi encerrada em {data}". */
      encerradaEm?: string | null;
      empresa: EmpresaPublica;
      pagina: PaginaPublica | null;
      /** T232 — até 5 vagas abertas da empresa. */
      outras: ResumoDaVagaPublica[];
    };

export interface PasseDoEnvio {
  envioId: string;
  token: string;
  validoAte: string;
}

export interface EnderecoDoCep {
  cidade: string | null;
  uf: string | null;
  bairro: string | null;
}

type Buscar = typeof fetch;

async function ler<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new ErroPublicoDoRecrutamento(
      res.status,
      await res.json().catch(() => ({})),
    );
  }
  return res.json() as Promise<T>;
}

/** A extensão do nome do arquivo, em minúsculas (vazia se não houver). */
function extensaoDoArquivo(nome: string): string {
  const ponto = nome.lastIndexOf(".");
  return ponto < 0 ? "" : nome.slice(ponto + 1).toLowerCase();
}

export function criarClientePublicoDoRecrutamento(buscar: Buscar = fetch) {
  const get = <T>(rota: string) =>
    buscar(`${BASE}${rota}`, {
      credentials: "omit",
      cache: "no-store",
      headers: { Accept: "application/json" },
    }).then((r) => ler<T>(r));
  const post = <T>(rota: string, corpo: unknown) =>
    buscar(`${BASE}${rota}`, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(corpo),
    }).then((r) => ler<T>(r));
  return {
    carreiras: (codigo: string) =>
      get<CarreirasPublicas>(`/carreiras/${encodeURIComponent(codigo)}`),
    vaga: (codigoVaga: string) =>
      get<PaginaDaVagaPublica>(`/vagas/${encodeURIComponent(codigoVaga)}`),
    candidatar: (codigoVaga: string, dados: Record<string, unknown>) =>
      post<PasseDoEnvio>(
        `/vagas/${encodeURIComponent(codigoVaga)}/candidaturas`,
        dados,
      ),
    cadastrar: (codigo: string, dados: Record<string, unknown>) =>
      post<PasseDoEnvio>(
        `/carreiras/${encodeURIComponent(codigo)}/banco-de-talentos`,
        dados,
      ),
    enviarCurriculo: (passe: PasseDoEnvio, arquivo: File) => {
      const extensao = extensaoDoArquivo(arquivo.name);
      return buscar(
        `${BASE}/envios/${encodeURIComponent(passe.envioId)}/curriculo`,
        {
          method: "POST",
          credentials: "omit",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/octet-stream",
            "x-evolli-envio": passe.token,
            "x-evolli-arquivo-tipo": arquivo.type || "application/octet-stream",
            "x-evolli-arquivo-extensao": extensao,
            "x-evolli-arquivo-nome": encodeURIComponent(arquivo.name),
          },
          body: arquivo,
        },
      ).then((r) => ler<{ ok: true; curriculo: string }>(r));
    },
    cep: (cep: string) => get<EnderecoDoCep>(`/cep/${encodeURIComponent(cep)}`),
    /** T231 — o atalho `#/carreiras/<endereço>` (D-30). */
    porEndereco: (slug: string) =>
      get<{ codigo: string; slug: string }>(
        `/enderecos/${encodeURIComponent(slug)}`,
      ),
  };
}

/** T231 — a imagem pública da página (logo ou capa), com a versão. */
export function imagemDaPagina(
  codigo: string,
  tipo: "logo" | "capa",
  versao: string,
): string {
  return `${BASE}/carreiras/${encodeURIComponent(codigo)}/imagem/${tipo}?v=${encodeURIComponent(versao)}`;
}

export type ClientePublicoDoRecrutamento = ReturnType<
  typeof criarClientePublicoDoRecrutamento
>;
