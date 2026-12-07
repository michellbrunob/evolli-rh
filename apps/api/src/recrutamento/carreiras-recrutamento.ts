/**
 * T231 — R-21: as regras puras do editor da página de carreiras (D-29..D-35):
 * endereço próprio, textos simples, links, cor da marca e a ordem das vagas
 * na página. Sem banco e sem HTTP.
 */
import {
  AREAS,
  semAcento,
  textoLimpo,
  textoLongo,
  type ErroDoCampo,
} from "./regras-recrutamento";

export const LIMITES_DA_PAGINA = {
  enderecoMinimo: 3,
  enderecoMaximo: 60,
  // T232 — os limites da referência: nome e frase 80, convite 240.
  nomeNaPagina: 80,
  frase: 80,
  apresentacao: 5000,
  informacoes: 20,
  informacao: 200,
  link: 300,
  contato: 120,
  textoConvite: 240,
  logoBytes: 2 * 1024 * 1024,
  capaBytes: 5 * 1024 * 1024,
} as const;

export const ORDENS_DAS_VAGAS = ["recentes", "area", "cidade"] as const;
export type OrdemDasVagas = (typeof ORDENS_DAS_VAGAS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tamanho = (t: string) => [...t].length;

export type ErroDoEndereco =
  "curto" | "longo" | "sem_letra" | "invalido" | "em_uso";

/** D-30: 3 a 60, só a-z, 0-9 e hífen (sem hífen nas pontas), com uma letra. */
export function conferirEndereco(bruto: unknown): {
  slug: string;
  erro: ErroDoEndereco | null;
} {
  const slug = textoLimpo(bruto).toLowerCase();
  if (tamanho(slug) < LIMITES_DA_PAGINA.enderecoMinimo)
    return { slug, erro: "curto" };
  if (tamanho(slug) > LIMITES_DA_PAGINA.enderecoMaximo)
    return { slug, erro: "longo" };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    return { slug, erro: "invalido" };
  if (!/[a-z]/.test(slug)) return { slug, erro: "sem_letra" };
  return { slug, erro: null };
}

/** D-33: texto claro ou escuro pela luminância relativa (WCAG). */
export function corDoTextoSobre(hex: string): "#FFFFFF" | "#111111" {
  const n = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * n(1) + 0.7152 * n(3) + 0.0722 * n(5);
  // Contraste com branco × com quase preto: fica o maior.
  const comBranco = 1.05 / (l + 0.05);
  const comEscuro = (l + 0.05) / (0.0056 + 0.05);
  return comBranco >= comEscuro ? "#FFFFFF" : "#111111";
}

/** Domínios aceitos por rede (D-34); o site da empresa aceita qualquer um. */
const DOMINIOS: Readonly<
  Record<"linkedin" | "instagram" | "youtube" | "facebook", string[]>
> = {
  linkedin: ["linkedin.com"],
  instagram: ["instagram.com"],
  youtube: ["youtube.com", "youtu.be"],
  facebook: ["facebook.com", "fb.com"],
};

/** T232 — "empresa.com.br" vira "https://empresa.com.br" (como a referência). */
function comEsquema(valor: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(valor) ? valor : `https://${valor}`;
}

/** T232 — o contato para dúvidas é um e-mail (vai no rodapé da página). */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function linkValido(
  valor: string,
  rede: keyof typeof DOMINIOS | null,
): boolean {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (!rede) return url.hostname.includes(".");
  const host = url.hostname.toLowerCase();
  return DOMINIOS[rede].some((d) => host === d || host.endsWith(`.${d}`));
}

export interface DadosDaPagina {
  slug: string;
  nomeNaPagina: string | null;
  frase: string | null;
  apresentacao: string | null;
  informacoes: string[];
  corMarca: string | null;
  site: string | null;
  linkedin: string | null;
  instagram: string | null;
  youtube: string | null;
  facebook: string | null;
  contato: string | null;
  ordemVagas: OrdemDasVagas;
  bancoAberto: boolean;
  textoConvite: string | null;
  vagasOcultas: string[];
}

const opcional = (t: string) => (t === "" ? null : t);

export function conferirEdicaoDaPagina(corpo: unknown): {
  dados: DadosDaPagina;
  erros: ErroDoCampo[];
} {
  const c = (
    typeof corpo === "object" && corpo !== null ? corpo : {}
  ) as Record<string, unknown>;
  const erros: ErroDoCampo[] = [];
  const endereco = conferirEndereco(c.slug);
  if (endereco.erro) {
    erros.push({
      campo: "slug",
      motivo:
        endereco.erro === "curto"
          ? "curto"
          : endereco.erro === "longo"
            ? "longo"
            : "invalido",
    });
  }
  const texto = (campo: string, max: number, longo = false) => {
    const v = opcional(longo ? textoLongo(c[campo]) : textoLimpo(c[campo]));
    if (v && tamanho(v) > max) erros.push({ campo, motivo: "longo" });
    return v;
  };
  const nomeNaPagina = texto("nomeNaPagina", LIMITES_DA_PAGINA.nomeNaPagina);
  // T232 — o nome que aparece na página é obrigatório (nasce com o da empresa).
  if (nomeNaPagina === null)
    erros.push({ campo: "nomeNaPagina", motivo: "obrigatorio" });
  const frase = texto("frase", LIMITES_DA_PAGINA.frase);
  const apresentacao = texto(
    "apresentacao",
    LIMITES_DA_PAGINA.apresentacao,
    true,
  );
  // Uma por linha (o editor) ou já em lista (o que a leitura devolve).
  const linhas = Array.isArray(c.informacoes)
    ? c.informacoes.filter((l): l is string => typeof l === "string")
    : typeof c.informacoes === "string"
      ? c.informacoes.split(/\r?\n/)
      : [];
  const informacoes = linhas.map((l) => textoLimpo(l)).filter(Boolean);
  if (informacoes.length > LIMITES_DA_PAGINA.informacoes) {
    erros.push({ campo: "informacoes", motivo: "muitos" });
  } else if (
    informacoes.some((i) => tamanho(i) > LIMITES_DA_PAGINA.informacao)
  ) {
    erros.push({ campo: "informacoes", motivo: "longo" });
  }
  const corBruta = textoLimpo(c.corMarca);
  let corMarca: string | null = null;
  if (corBruta !== "") {
    if (/^#[0-9a-f]{6}$/i.test(corBruta)) corMarca = corBruta.toUpperCase();
    else erros.push({ campo: "corMarca", motivo: "invalido" });
  }
  const link = (campo: string, rede: keyof typeof DOMINIOS | null) => {
    const bruto = opcional(textoLimpo(c[campo]));
    if (bruto === null) return null;
    const v = comEsquema(bruto);
    if (tamanho(v) > LIMITES_DA_PAGINA.link) {
      erros.push({ campo, motivo: "longo" });
      return null;
    }
    if (!linkValido(v, rede)) {
      erros.push({ campo, motivo: "invalido" });
      return null;
    }
    return v;
  };
  const site = link("site", null);
  const linkedin = link("linkedin", "linkedin");
  const instagram = link("instagram", "instagram");
  const youtube = link("youtube", "youtube");
  const facebook = link("facebook", "facebook");
  const contatoBruto = texto("contato", LIMITES_DA_PAGINA.contato);
  const contato = contatoBruto?.toLowerCase() ?? null;
  if (
    contato &&
    tamanho(contato) <= LIMITES_DA_PAGINA.contato &&
    !EMAIL.test(contato)
  )
    erros.push({ campo: "contato", motivo: "invalido" });
  const ordemBruta = c.ordemVagas ?? "recentes";
  const ordemVagas = (ORDENS_DAS_VAGAS as readonly unknown[]).includes(
    ordemBruta,
  )
    ? (ordemBruta as OrdemDasVagas)
    : (erros.push({ campo: "ordemVagas", motivo: "invalido" }), "recentes");
  const textoConvite = texto("textoConvite", LIMITES_DA_PAGINA.textoConvite);
  const vagasOcultas = Array.isArray(c.vagasOcultas)
    ? [
        ...new Set(
          c.vagasOcultas.filter(
            (v): v is string => typeof v === "string" && UUID.test(v),
          ),
        ),
      ]
    : [];
  return {
    dados: {
      slug: endereco.slug,
      nomeNaPagina,
      frase,
      apresentacao,
      informacoes,
      corMarca,
      site,
      linkedin,
      instagram,
      youtube,
      facebook,
      contato,
      ordemVagas,
      bancoAberto: c.bancoAberto !== false,
      textoConvite,
      vagasOcultas,
    },
    erros,
  };
}

/** D-29: a ordem das vagas na página pública. */
export function ordenarVagasDaPagina<
  T extends {
    titulo: string;
    area: string | null;
    cidade: string | null;
    publicadaEm: Date | null;
  },
>(vagas: readonly T[], ordem: OrdemDasVagas): T[] {
  const recente = (a: T, b: T) =>
    (b.publicadaEm?.getTime() ?? 0) - (a.publicadaEm?.getTime() ?? 0);
  // T232 — sem área ou sem cidade vai para o fim (antes caía no começo).
  const comparar = (x: string | null, y: string | null) =>
    x === y
      ? 0
      : x === null
        ? 1
        : y === null
          ? -1
          : semAcento(x).localeCompare(semAcento(y));
  const nomeDaArea = (a: string | null) =>
    a ? (a in AREAS ? AREAS[a as keyof typeof AREAS] : a) : null;
  return [...vagas].sort((a, b) => {
    if (ordem === "area") {
      const r = comparar(nomeDaArea(a.area), nomeDaArea(b.area));
      if (r !== 0) return r;
    } else if (ordem === "cidade") {
      const r = comparar(a.cidade || null, b.cidade || null);
      if (r !== 0) return r;
    }
    return recente(a, b);
  });
}
