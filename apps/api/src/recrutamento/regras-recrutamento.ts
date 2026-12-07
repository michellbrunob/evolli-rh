import { createHash, randomBytes, randomInt } from "node:crypto";
import { cpfValido } from "../pessoas/dados-pessoais/normalizacao-dados-pessoais.util";
import { enderecoValido, normalizarEndereco } from "../email/regras-email";

/**
 * T229 — as regras puras do Recrutamento (fatia 1): listas fechadas,
 * limites, conferência da vaga e dos envios públicos, transições da vaga,
 * a projeção pública (o que pode sair sem login) e a regra de quem recebe o
 * e-mail de encerramento. Sem banco e sem HTTP: os serviços chamam daqui e
 * os testes provam cada regra isolada.
 */

// ------------------------------------------------------------------ listas

export const AREAS = {
  comercial: "Comercial",
  financeiro: "Financeiro",
  rh: "RH",
  ti: "TI",
  operacional: "Operacional",
  juridico: "Jurídico",
  marketing: "Marketing",
  logistica: "Logística",
  producao: "Produção",
  outros: "Outros",
} as const;
export type AreaDaVaga = keyof typeof AREAS;

export const NIVEIS = {
  estagio: "Estágio",
  auxiliar: "Auxiliar",
  assistente: "Assistente",
  analista_junior: "Analista Júnior",
  analista_pleno: "Analista Pleno",
  analista_senior: "Analista Sênior",
  especialista: "Especialista",
  coordenador: "Coordenador",
  gerente: "Gerente",
  diretor: "Diretor",
} as const;
export type NivelDaVaga = keyof typeof NIVEIS;

export const MODELOS = {
  presencial: "Presencial",
  hibrido: "Híbrido",
  remoto: "Remoto",
  outro: "Outro",
} as const;
export type ModeloDaVaga = keyof typeof MODELOS;

export const REGIMES = {
  clt: "CLT",
  pj: "PJ",
  estagio: "Estágio",
  temporario: "Temporário",
  freelancer: "Freelancer",
  outro: "Outro",
} as const;
export type RegimeDaVaga = keyof typeof REGIMES;

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export const EXPERIENCIAS = {
  sem_experiencia: "Sem experiência",
  ate_2_anos: "Até 2 anos",
  de_3_a_5_anos: "3 a 5 anos",
  mais_de_5_anos: "Mais de 5 anos",
} as const;
export type ExperienciaDoCandidato = keyof typeof EXPERIENCIAS;

/** As 5 etapas fixas do funil, na ordem. */
export const ETAPAS = [
  "inscritos",
  "triagem",
  "entrevista",
  "aprovados",
  "reprovados",
] as const;
export type Etapa = (typeof ETAPAS)[number];

export const NOME_DA_ETAPA: Readonly<Record<Etapa, string>> = {
  inscritos: "Inscritos",
  triagem: "Triagem",
  entrevista: "Entrevista",
  aprovados: "Aprovados",
  reprovados: "Reprovados",
};

/** Motivos padrão de reprovação, em grupos (códigos fixos). */
export const MOTIVOS_PADRAO: readonly {
  readonly grupo: string;
  readonly motivos: readonly {
    readonly codigo: string;
    readonly nome: string;
  }[];
}[] = [
  {
    grupo: "Triagem e requisitos técnicos",
    motivos: [
      {
        codigo: "falta_requisitos_tecnicos",
        nome: "Falta de requisitos técnicos",
      },
      {
        codigo: "falta_experiencia_minima",
        nome: "Falta de experiência mínima",
      },
      { codigo: "falta_formacao_exigida", nome: "Falta de formação exigida" },
      { codigo: "falta_certificacao", nome: "Falta de certificação" },
      { codigo: "sobrequalificado", nome: "Sobrequalificado" },
    ],
  },
  {
    grupo: "Perfil comportamental e cultura",
    motivos: [
      { codigo: "fit_cultural_inadequado", nome: "Fit cultural inadequado" },
      {
        codigo: "perfil_comportamental_nao_aderente",
        nome: "Perfil comportamental não aderente",
      },
      {
        codigo: "soft_skills_insuficientes",
        nome: "Habilidades comportamentais insuficientes",
      },
      { codigo: "comunicacao_inadequada", nome: "Comunicação inadequada" },
    ],
  },
  {
    grupo: "Avaliação técnica",
    motivos: [
      { codigo: "reprovado_teste_tecnico", nome: "Reprovado em teste técnico" },
      {
        codigo: "reprovado_estudo_de_caso",
        nome: "Reprovado em estudo de caso",
      },
      {
        codigo: "desempenho_entrevista_tecnica",
        nome: "Desempenho em entrevista técnica",
      },
    ],
  },
  {
    grupo: "Expectativas e negociação",
    motivos: [
      { codigo: "pretensao_salarial_acima", nome: "Pretensão salarial acima" },
      {
        codigo: "expectativa_beneficios_incompativel",
        nome: "Expectativa de benefícios incompatível",
      },
      {
        codigo: "expectativa_modelo_trabalho",
        nome: "Expectativa de modelo de trabalho",
      },
      {
        codigo: "expectativa_cargo_nivel",
        nome: "Expectativa de cargo ou nível",
      },
    ],
  },
  {
    grupo: "Logística e disponibilidade",
    motivos: [
      { codigo: "localizacao_incompativel", nome: "Localização incompatível" },
      {
        codigo: "indisponibilidade_horario",
        nome: "Indisponibilidade de horário",
      },
      {
        codigo: "indisponibilidade_viagem",
        nome: "Indisponibilidade para viagem",
      },
      {
        codigo: "prazo_inicio_incompativel",
        nome: "Prazo de início incompatível",
      },
    ],
  },
  {
    grupo: "Desistência do candidato",
    motivos: [
      { codigo: "desistencia_candidato", nome: "Desistência do candidato" },
      { codigo: "aceitou_outra_proposta", nome: "Aceitou outra proposta" },
      {
        codigo: "contraproposta_empresa_atual",
        nome: "Contraproposta da empresa atual",
      },
      { codigo: "nao_respondeu_contato", nome: "Não respondeu ao contato" },
      {
        codigo: "nao_compareceu_entrevista",
        nome: "Não compareceu à entrevista",
      },
    ],
  },
  {
    grupo: "Decisão interna",
    motivos: [
      {
        codigo: "outro_candidato_selecionado",
        nome: "Outro candidato selecionado",
      },
      { codigo: "vaga_cancelada", nome: "Vaga cancelada" },
      { codigo: "vaga_congelada", nome: "Vaga congelada" },
      {
        codigo: "vaga_preenchida_internamente",
        nome: "Vaga preenchida internamente",
      },
      { codigo: "perfil_vaga_redefinido", nome: "Perfil da vaga redefinido" },
    ],
  },
  {
    grupo: "Referências e documentação",
    motivos: [
      { codigo: "referencias_negativas", nome: "Referências negativas" },
      {
        codigo: "reprovado_checagem_antecedentes",
        nome: "Reprovado na checagem de antecedentes",
      },
      {
        codigo: "documentacao_inconsistente",
        nome: "Documentação inconsistente",
      },
    ],
  },
  {
    grupo: "Outros",
    motivos: [{ codigo: "outro", nome: "Outro" }],
  },
];

export const MOTIVO_OUTRO_CANDIDATO = "outro_candidato_selecionado";

const NOME_DO_MOTIVO = new Map(
  MOTIVOS_PADRAO.flatMap((g) => g.motivos.map((m) => [m.codigo, m.nome])),
);

export function motivoPadraoValido(codigo: unknown): codigo is string {
  return typeof codigo === "string" && NOME_DO_MOTIVO.has(codigo);
}

export function nomeDoMotivoPadrao(codigo: string): string | null {
  return NOME_DO_MOTIVO.get(codigo) ?? null;
}

// ----------------------------------------------------------------- limites

export const LIMITES = {
  titulo: 200,
  outro: 80,
  cidade: 100,
  descricao: 5000,
  itemDeLista: 300,
  responsabilidades: 8,
  requisitosObrigatorios: 6,
  requisitosDesejaveis: 4,
  formacaoMinima: 200,
  beneficios: 15,
  beneficioNome: 60,
  perfilDesejado: 3000,
  competencias: 6,
  competenciaNome: 80,
  competenciaIndicador: 300,
  salarioMinimoAceito: 100,
  salarioMaximoAceito: 10_000_000,
  metaMinima: 1,
  metaMaxima: 365,
  nome: 100,
  sobrenome: 100,
  email: 160,
  mensagem: 1000,
  cargoDesejado: 140,
  sobre: 1200,
  bairro: 100,
  comentario: 2000,
  anotacao: 2000,
  motivoNome: 80,
  motivoNomeMinimo: 2,
} as const;

/** Novo = chegou nas últimas 48 horas; "para triar antigo" = 5 dias. */
export const NOVO_MS = 48 * 60 * 60 * 1000;
export const TRIAR_ANTIGO_MS = 5 * 24 * 60 * 60 * 1000;
/** Exclusão a pedido: a cópia de segurança dura 90 dias. */
export const RETENCAO_EXCLUIDO_MS = 90 * 24 * 60 * 60 * 1000;
/** O passe de envio do currículo vale 2 horas. */
export const VALIDADE_DO_ENVIO_MS = 2 * 60 * 60 * 1000;
/** Antiabuso (D-12): envios por hora. */
export const LIMITE_ENVIOS_POR_IP = 30;
export const LIMITE_ENVIOS_POR_EMAIL = 5;
export const JANELA_DOS_ENVIOS_MS = 60 * 60 * 1000;

// ---------------------------------------------------------------- texto

/** Apara, colapsa espaços e tira caracteres de controle. */
export function textoLimpo(valor: unknown): string {
  if (typeof valor !== "string") return "";
  return (
    valor
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
      .replace(/[ \t]+/g, " ")
      .trim()
  );
}

/** Texto de várias linhas: preserva as quebras (no máximo duas seguidas). */
export function textoLongo(valor: unknown): string {
  if (typeof valor !== "string") return "";
  return (
    valor
      .replace(/\r\n?/g, "\n")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
      .split("\n")
      .map((l) => l.replace(/[ \t]+/g, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

const tamanho = (t: string) => [...t].length;

/**
 * T232 — Texto da descrição sem as marcas de formatação (`**negrito**`,
 * `*itálico*`, `__sublinhado__`, `- ` e `1. ` no começo da linha; `\`
 * escapa). Espelha `textoFormatado.ts` da web; é o que conta no limite.
 */
export function textoSemFormatacao(texto: string): string {
  return texto
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => l.replace(/^- /, "").replace(/^\d+\. /, ""))
    .map((l) => {
      let saida = "";
      for (let i = 0; i < l.length;) {
        if (l[i] === "\\" && i + 1 < l.length) {
          saida += l[i + 1];
          i += 2;
        } else if (l.startsWith("**", i) || l.startsWith("__", i)) i += 2;
        else if (l[i] === "*") i += 1;
        else {
          saida += l[i];
          i += 1;
        }
      }
      return saida;
    })
    .join("\n");
}

/** Sem acento e em minúsculas, para a busca. */
export function semAcento(valor: string): string {
  return valor.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
}

/** Endereço legível tirado de um texto (`analista-de-rh-pleno`). */
export function slugDe(texto: string, maximo = 80): string {
  const base = semAcento(texto)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maximo)
    .replace(/-+$/g, "");
  return base === "" ? "vaga" : base;
}

/** O primeiro endereço livre: `slug`, `slug-2`, `slug-3`… */
export function slugLivre(base: string, emUso: ReadonlySet<string>): string {
  if (!emUso.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidato = `${base}-${n}`;
    if (!emUso.has(candidato)) return candidato;
  }
}

/** Sem 0/o, 1/l/i: o código é lido e digitado por pessoas. */
const ALFABETO_DO_CODIGO = "abcdefghjkmnpqrstuvwxyz23456789";

export function codigoDaVaga(): string {
  let c = "";
  for (let i = 0; i < 6; i += 1) {
    c += ALFABETO_DO_CODIGO[randomInt(ALFABETO_DO_CODIGO.length)];
  }
  return c;
}

/** O código da página de carreiras: o próximo número, com 3 dígitos. */
export function codigoDaPagina(maiorAtual: number): string {
  return String(maiorAtual + 1).padStart(3, "0");
}

export function resumo(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}

export function passeDeEnvio(): string {
  return randomBytes(24).toString("base64url");
}

// ------------------------------------------------------------- erros

export interface ErroDoCampo {
  readonly campo: string;
  readonly motivo:
    | "obrigatorio"
    | "invalido"
    | "longo"
    | "curto"
    | "muitos"
    | "abaixo_do_minimo"
    | "maximo_menor"
    | "incompleto"
    | "repetido"
    // R-107 — o CPF ou o e-mail já é de outra pessoa do banco.
    | "em_uso";
}

// ---------------------------------------------------------------- vaga

export interface BeneficioDaVaga {
  readonly beneficioId: string | null;
  readonly nome: string;
  readonly detalhe: string | null;
}

export interface CompetenciaDaVaga {
  readonly nome: string;
  readonly indicador: string;
}

export interface DadosDaVaga {
  titulo: string;
  area: AreaDaVaga | null;
  nivel: NivelDaVaga | null;
  modeloTrabalho: ModeloDaVaga;
  modeloTrabalhoOutro: string | null;
  cidade: string | null;
  uf: string | null;
  regime: RegimeDaVaga;
  regimeOutro: string | null;
  descricao: string | null;
  responsabilidades: string[];
  requisitosObrigatorios: string[];
  requisitosDesejaveis: string[];
  formacaoMinima: string | null;
  salarioMinimo: number | null;
  salarioMaximo: number | null;
  mostrarSalario: boolean;
  beneficios: BeneficioDaVaga[];
  perfilDesejado: string | null;
  competencias: CompetenciaDaVaga[];
}

const ehChave = <T extends object>(obj: T, v: unknown): v is keyof T =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(obj, v);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function opcional(t: string): string | null {
  return t === "" ? null : t;
}

function lista(
  bruto: unknown,
  campo: string,
  maximo: number,
  erros: ErroDoCampo[],
): string[] {
  if (bruto === undefined || bruto === null) return [];
  if (!Array.isArray(bruto)) {
    erros.push({ campo, motivo: "invalido" });
    return [];
  }
  const itens = bruto.map(textoLimpo).filter((t) => t !== "");
  if (itens.length > maximo) erros.push({ campo, motivo: "muitos" });
  if (itens.some((t) => tamanho(t) > LIMITES.itemDeLista)) {
    erros.push({ campo, motivo: "longo" });
  }
  return itens.slice(0, maximo);
}

function valorEmReais(bruto: unknown): number | null | "invalido" {
  if (bruto === undefined || bruto === null || bruto === "") return null;
  const n = typeof bruto === "number" ? bruto : Number(bruto);
  if (!Number.isFinite(n) || n < 0) return "invalido";
  return Math.round(n * 100) / 100;
}

/**
 * Confere e normaliza a vaga inteira (forma e limites). Não exige campos
 * obrigatórios — isso é `faltasDaVaga`, porque o rascunho pode estar
 * incompleto. O título é exigido à parte, para salvar.
 */
export function conferirVaga(corpo: unknown): {
  dados: DadosDaVaga;
  erros: ErroDoCampo[];
} {
  const c = (
    typeof corpo === "object" && corpo !== null ? corpo : {}
  ) as Record<string, unknown>;
  const erros: ErroDoCampo[] = [];
  const limitar = (campo: string, valor: string, maximo: number) => {
    if (tamanho(valor) > maximo) erros.push({ campo, motivo: "longo" });
    return valor;
  };

  const titulo = limitar("titulo", textoLimpo(c.titulo), LIMITES.titulo);
  const area =
    c.area === undefined || c.area === null || c.area === ""
      ? null
      : ehChave(AREAS, c.area)
        ? c.area
        : (erros.push({ campo: "area", motivo: "invalido" }), null);
  const nivel =
    c.nivel === undefined || c.nivel === null || c.nivel === ""
      ? null
      : ehChave(NIVEIS, c.nivel)
        ? c.nivel
        : (erros.push({ campo: "nivel", motivo: "invalido" }), null);
  const modeloTrabalho: ModeloDaVaga =
    c.modeloTrabalho === undefined
      ? "presencial"
      : ehChave(MODELOS, c.modeloTrabalho)
        ? c.modeloTrabalho
        : (erros.push({ campo: "modeloTrabalho", motivo: "invalido" }),
          "presencial");
  const modeloTrabalhoOutro =
    modeloTrabalho === "outro"
      ? opcional(
          limitar(
            "modeloTrabalhoOutro",
            textoLimpo(c.modeloTrabalhoOutro),
            LIMITES.outro,
          ),
        )
      : null;
  const cidade = opcional(
    limitar("cidade", textoLimpo(c.cidade), LIMITES.cidade),
  );
  const ufBruta = textoLimpo(c.uf).toUpperCase();
  const uf =
    ufBruta === ""
      ? null
      : (UFS as readonly string[]).includes(ufBruta)
        ? ufBruta
        : (erros.push({ campo: "uf", motivo: "invalido" }), null);
  const regime: RegimeDaVaga =
    c.regime === undefined
      ? "clt"
      : ehChave(REGIMES, c.regime)
        ? c.regime
        : (erros.push({ campo: "regime", motivo: "invalido" }), "clt");
  const regimeOutro =
    regime === "outro"
      ? opcional(
          limitar("regimeOutro", textoLimpo(c.regimeOutro), LIMITES.outro),
        )
      : null;
  // T232 — a descrição pode ter marcas de formatação; o limite conta o texto.
  const descricaoBruta = textoLongo(c.descricao);
  if (tamanho(textoSemFormatacao(descricaoBruta)) > LIMITES.descricao)
    erros.push({ campo: "descricao", motivo: "longo" });
  const descricao = opcional(descricaoBruta);
  const responsabilidades = lista(
    c.responsabilidades,
    "responsabilidades",
    LIMITES.responsabilidades,
    erros,
  );
  const requisitosObrigatorios = lista(
    c.requisitosObrigatorios,
    "requisitosObrigatorios",
    LIMITES.requisitosObrigatorios,
    erros,
  );
  const requisitosDesejaveis = lista(
    c.requisitosDesejaveis,
    "requisitosDesejaveis",
    LIMITES.requisitosDesejaveis,
    erros,
  );
  const formacaoMinima = opcional(
    limitar(
      "formacaoMinima",
      textoLimpo(c.formacaoMinima),
      LIMITES.formacaoMinima,
    ),
  );

  const minimo = valorEmReais(c.salarioMinimo);
  const maximo = valorEmReais(c.salarioMaximo);
  if (minimo === "invalido")
    erros.push({ campo: "salarioMinimo", motivo: "invalido" });
  if (maximo === "invalido")
    erros.push({ campo: "salarioMaximo", motivo: "invalido" });
  const salarioMinimo = minimo === "invalido" ? null : minimo;
  const salarioMaximo = maximo === "invalido" ? null : maximo;
  for (const [campo, v] of [
    ["salarioMinimo", salarioMinimo],
    ["salarioMaximo", salarioMaximo],
  ] as const) {
    if (v === null) continue;
    if (v < LIMITES.salarioMinimoAceito)
      erros.push({ campo, motivo: "abaixo_do_minimo" });
    if (v > LIMITES.salarioMaximoAceito)
      erros.push({ campo, motivo: "invalido" });
  }
  if (
    salarioMinimo !== null &&
    salarioMaximo !== null &&
    salarioMaximo < salarioMinimo
  ) {
    erros.push({ campo: "salarioMaximo", motivo: "maximo_menor" });
  }
  const mostrarSalario =
    c.mostrarSalario === undefined ? true : c.mostrarSalario === true;

  const beneficios: BeneficioDaVaga[] = [];
  if (c.beneficios !== undefined && c.beneficios !== null) {
    if (!Array.isArray(c.beneficios)) {
      erros.push({ campo: "beneficios", motivo: "invalido" });
    } else {
      const vistos = new Set<string>();
      for (const b of c.beneficios) {
        const item = (typeof b === "object" && b !== null ? b : {}) as Record<
          string,
          unknown
        >;
        const nome = textoLimpo(item.nome);
        const id =
          typeof item.beneficioId === "string" && UUID.test(item.beneficioId)
            ? item.beneficioId
            : null;
        if (nome === "") {
          erros.push({ campo: "beneficios", motivo: "invalido" });
          continue;
        }
        if (tamanho(nome) > (id ? 120 : LIMITES.beneficioNome)) {
          erros.push({ campo: "beneficios", motivo: "longo" });
          continue;
        }
        const chave = id ?? `avulso:${semAcento(nome)}`;
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        const detalhe = opcional(textoLimpo(item.detalhe).slice(0, 120));
        beneficios.push({ beneficioId: id, nome, detalhe });
      }
      if (beneficios.length > LIMITES.beneficios) {
        erros.push({ campo: "beneficios", motivo: "muitos" });
        beneficios.length = LIMITES.beneficios;
      }
    }
  }

  const perfilDesejado = opcional(
    limitar(
      "perfilDesejado",
      textoLongo(c.perfilDesejado),
      LIMITES.perfilDesejado,
    ),
  );
  const competencias: CompetenciaDaVaga[] = [];
  if (c.competencias !== undefined && c.competencias !== null) {
    if (!Array.isArray(c.competencias)) {
      erros.push({ campo: "competencias", motivo: "invalido" });
    } else {
      for (const item of c.competencias) {
        const i = (
          typeof item === "object" && item !== null ? item : {}
        ) as Record<string, unknown>;
        const nome = textoLimpo(i.nome);
        const indicador = textoLimpo(i.indicador);
        if (nome === "" && indicador === "") continue;
        if (nome === "") {
          erros.push({ campo: "competencias", motivo: "incompleto" });
          continue;
        }
        if (
          tamanho(nome) > LIMITES.competenciaNome ||
          tamanho(indicador) > LIMITES.competenciaIndicador
        ) {
          erros.push({ campo: "competencias", motivo: "longo" });
          continue;
        }
        competencias.push({ nome, indicador });
      }
      if (competencias.length > LIMITES.competencias) {
        erros.push({ campo: "competencias", motivo: "muitos" });
        competencias.length = LIMITES.competencias;
      }
    }
  }

  return {
    dados: {
      titulo,
      area,
      nivel,
      modeloTrabalho,
      modeloTrabalhoOutro,
      cidade,
      uf,
      regime,
      regimeOutro,
      descricao,
      responsabilidades,
      requisitosObrigatorios,
      requisitosDesejaveis,
      formacaoMinima,
      salarioMinimo,
      salarioMaximo,
      mostrarSalario,
      beneficios,
      perfilDesejado,
      competencias,
    },
    erros,
  };
}

/** O que falta, por etapa (1 a 3), para publicar. */
export function faltasDaVaga(d: DadosDaVaga): {
  etapa: 1 | 2 | 3;
  campo: string;
}[] {
  const f: { etapa: 1 | 2 | 3; campo: string }[] = [];
  if (d.titulo === "") f.push({ etapa: 1, campo: "titulo" });
  if (!d.area) f.push({ etapa: 1, campo: "area" });
  if (!d.nivel) f.push({ etapa: 1, campo: "nivel" });
  if (d.modeloTrabalho === "outro" && !d.modeloTrabalhoOutro) {
    f.push({ etapa: 1, campo: "modeloTrabalhoOutro" });
  }
  if (!d.cidade || semAcento(d.cidade) === "nao informado") {
    f.push({ etapa: 1, campo: "cidade" });
  }
  if (!d.uf) f.push({ etapa: 1, campo: "uf" });
  if (d.regime === "outro" && !d.regimeOutro) {
    f.push({ etapa: 1, campo: "regimeOutro" });
  }
  if (!d.descricao) f.push({ etapa: 2, campo: "descricao" });
  if (d.responsabilidades.length === 0) {
    f.push({ etapa: 2, campo: "responsabilidades" });
  }
  if (d.requisitosObrigatorios.length === 0) {
    f.push({ etapa: 2, campo: "requisitosObrigatorios" });
  }
  if (d.salarioMinimo === null && d.salarioMaximo === null) {
    f.push({ etapa: 3, campo: "salario" });
  }
  return f;
}

/**
 * T232 — o rascunho na lista ("Falta preencher"): a primeira etapa com dado
 * obrigatório faltando (1 a 3); 4 quando falta só o perfil ideal (opcional);
 * 5 quando está pronto para publicar.
 */
export function etapaPendenteDoRascunho(d: DadosDaVaga): 1 | 2 | 3 | 4 | 5 {
  const faltas = faltasDaVaga(d);
  if (faltas.length > 0) {
    return Math.min(...faltas.map((f) => f.etapa)) as 1 | 2 | 3;
  }
  return !d.perfilDesejado && d.competencias.length === 0 ? 4 : 5;
}

export interface VagaParaTempoAteContratar {
  readonly situacao: SituacaoDaVaga;
  readonly publicadaEm: Date | null;
  readonly criadoEm: Date;
  readonly encerradaEm: Date | null;
  /** Teve contratado ou aprovado. */
  readonly contratou: boolean;
}

/** T232 — dias da publicação (ou da criação) até o encerramento. */
export function diasAteEncerrar(v: {
  readonly publicadaEm: Date | null;
  readonly criadoEm: Date;
  readonly encerradaEm: Date | null;
}): number | null {
  if (!v.encerradaEm) return null;
  const inicio = v.publicadaEm ?? v.criadoEm;
  return Math.max(
    0,
    Math.round((v.encerradaEm.getTime() - inicio.getTime()) / 86_400_000),
  );
}

/**
 * T232 — "Tempo até contratar" do resumo: a média, em dias, das vagas
 * encerradas no ano com contratação (contratado ou aprovado), da publicação
 * ao encerramento. Sem nenhuma: nulo.
 */
export function tempoMedioAteContratar(
  vagas: readonly VagaParaTempoAteContratar[],
  ano: number,
): number | null {
  const dias = vagas
    .filter(
      (v) =>
        v.situacao === "encerrada" &&
        v.contratou &&
        v.encerradaEm !== null &&
        v.encerradaEm.getFullYear() === ano,
    )
    .map(diasAteEncerrar)
    .filter((n): n is number => n !== null);
  return dias.length === 0
    ? null
    : Math.round(dias.reduce((a, b) => a + b, 0) / dias.length);
}

// --------------------------------------------------------- transições

export type SituacaoDaVaga = "rascunho" | "publicada" | "encerrada";
export type AcaoDaVaga = "publicar" | "encerrar" | "reabrir";

/** D-07: rascunho → publicada → encerrada; reabrir volta a publicada. */
export function transicaoPermitida(
  situacao: SituacaoDaVaga,
  acao: AcaoDaVaga,
): boolean {
  switch (acao) {
    case "publicar":
      return situacao === "rascunho";
    case "encerrar":
      return situacao === "publicada";
    case "reabrir":
      return situacao === "encerrada";
  }
}

// ------------------------------------------------------- projeção pública

/** Os campos da vaga que podem sair sem login (D-05, R-19). */
export interface VagaPublica {
  readonly codigo: string;
  readonly slug: string;
  readonly titulo: string;
  readonly area: string | null;
  readonly areaNome: string | null;
  readonly nivel: string | null;
  readonly nivelNome: string | null;
  readonly modeloTrabalho: string;
  readonly modeloNome: string;
  readonly regime: string;
  readonly regimeNome: string;
  readonly cidade: string | null;
  readonly uf: string | null;
  readonly descricao: string | null;
  readonly responsabilidades: readonly string[];
  readonly requisitosObrigatorios: readonly string[];
  readonly requisitosDesejaveis: readonly string[];
  readonly formacaoMinima: string | null;
  /** `null` quando a empresa escolheu não mostrar a faixa. */
  readonly salario: { minimo: number | null; maximo: number | null } | null;
  readonly beneficios: readonly string[];
  readonly publicadaEm: string | null;
}

export interface VagaParaProjetar {
  codigo: string | null;
  slug: string | null;
  titulo: string;
  area: string | null;
  nivel: string | null;
  modeloTrabalho: string;
  modeloTrabalhoOutro: string | null;
  regime: string;
  regimeOutro: string | null;
  cidade: string | null;
  uf: string | null;
  descricao: string | null;
  responsabilidades: readonly string[];
  requisitosObrigatorios: readonly string[];
  requisitosDesejaveis: readonly string[];
  formacaoMinima: string | null;
  salarioMinimo: { toString(): string } | number | null;
  salarioMaximo: { toString(): string } | number | null;
  mostrarSalario: boolean;
  beneficios: unknown;
  publicadaEm: Date | null;
}

const numero = (v: { toString(): string } | number | null): number | null =>
  v === null ? null : Number(v.toString());

/**
 * A projeção pública: lista FECHADA de campos, montada campo a campo. O
 * perfil ideal, as competências, a meta, os contadores e quem editou nunca
 * entram — nem que a vaga carregada os tenha.
 */
export function projetarVagaPublica(v: VagaParaProjetar): VagaPublica {
  const beneficios = Array.isArray(v.beneficios)
    ? (v.beneficios as { nome?: unknown }[])
        .map((b) => (typeof b?.nome === "string" ? b.nome : ""))
        .filter((n) => n !== "")
    : [];
  return {
    codigo: v.codigo ?? "",
    slug: v.slug ?? "",
    titulo: v.titulo,
    area: v.area,
    areaNome: v.area && ehChave(AREAS, v.area) ? AREAS[v.area] : null,
    nivel: v.nivel,
    nivelNome: v.nivel && ehChave(NIVEIS, v.nivel) ? NIVEIS[v.nivel] : null,
    modeloTrabalho: v.modeloTrabalho,
    modeloNome:
      v.modeloTrabalho === "outro" && v.modeloTrabalhoOutro
        ? v.modeloTrabalhoOutro
        : ehChave(MODELOS, v.modeloTrabalho)
          ? MODELOS[v.modeloTrabalho]
          : v.modeloTrabalho,
    regime: v.regime,
    regimeNome:
      v.regime === "outro" && v.regimeOutro
        ? v.regimeOutro
        : ehChave(REGIMES, v.regime)
          ? REGIMES[v.regime]
          : v.regime,
    cidade: v.cidade,
    uf: v.uf,
    descricao: v.descricao,
    responsabilidades: [...v.responsabilidades],
    requisitosObrigatorios: [...v.requisitosObrigatorios],
    requisitosDesejaveis: [...v.requisitosDesejaveis],
    formacaoMinima: v.formacaoMinima,
    salario: v.mostrarSalario
      ? { minimo: numero(v.salarioMinimo), maximo: numero(v.salarioMaximo) }
      : null,
    beneficios,
    publicadaEm: v.publicadaEm ? v.publicadaEm.toISOString() : null,
  };
}

// ---------------------------------------------- e-mail de encerramento

export interface CandidaturaParaAviso {
  readonly id: string;
  readonly etapa: Etapa;
  readonly email: string;
  readonly colaboradorId: string | null;
}

/**
 * Quem recebe o e-mail de "vaga encerrada": quem está em Inscritos, Triagem
 * ou Entrevista, não foi contratado, tem e-mail válido — sem repetir
 * endereço. Aprovados e reprovados não recebem.
 */
export function destinatariosDoEncerramento<T extends CandidaturaParaAviso>(
  candidaturas: readonly T[],
): T[] {
  const vistos = new Set<string>();
  const saida: T[] = [];
  for (const c of candidaturas) {
    if (!["inscritos", "triagem", "entrevista"].includes(c.etapa)) continue;
    if (c.colaboradorId) continue;
    const email = normalizarEndereco(c.email);
    if (!enderecoValido(email) || vistos.has(email)) continue;
    vistos.add(email);
    saida.push(c);
  }
  return saida;
}

/**
 * R-122 — a prévia do encerramento: por etapa em andamento, quantos recebem
 * de quantos estão lá; quem fica sem o aviso por não ter e-mail válido (só
 * o nome); quantos dividem o e-mail com outra pessoa (recebe uma vez só); e
 * quem não recebe por regra (contratados, aprovados e reprovados).
 */
export function resumoDoEncerramento(
  candidaturas: readonly (CandidaturaParaAviso & {
    readonly nome: string;
    readonly sobrenome: string | null;
  })[],
) {
  const recebem = new Set(
    destinatariosDoEncerramento(candidaturas).map((c) => c.id),
  );
  const porEtapa = (["inscritos", "triagem", "entrevista"] as const).map(
    (etapa) => {
      const daEtapa = candidaturas.filter(
        (c) => c.etapa === etapa && !c.colaboradorId,
      );
      return {
        etapa,
        recebem: daEtapa.filter((c) => recebem.has(c.id)).length,
        total: daEtapa.length,
      };
    },
  );
  const semEmail = candidaturas
    .filter(
      (c) =>
        ["inscritos", "triagem", "entrevista"].includes(c.etapa) &&
        !c.colaboradorId &&
        !enderecoValido(normalizarEndereco(c.email)),
    )
    .map((c) => [c.nome, c.sobrenome].filter(Boolean).join(" "));
  const emEtapaAberta = candidaturas.filter(
    (c) =>
      ["inscritos", "triagem", "entrevista"].includes(c.etapa) &&
      !c.colaboradorId,
  );
  const emailRepetido =
    emEtapaAberta.filter((c) => enderecoValido(normalizarEndereco(c.email)))
      .length - recebem.size;
  return {
    avisados: recebem.size,
    porEtapa,
    semEmail,
    emailRepetido,
    contratados: candidaturas.filter(
      (c) =>
        ["inscritos", "triagem", "entrevista"].includes(c.etapa) &&
        c.colaboradorId,
    ).length,
    aprovados: candidaturas.filter((c) => c.etapa === "aprovados").length,
    reprovados: candidaturas.filter((c) => c.etapa === "reprovados").length,
  };
}

// ------------------------------------------- benefício na vaga (R-119)

const REAIS = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * R-119 — o detalhe do valor do benefício do módulo Benefícios, como a vaga
 * mostra: "R$ 30,00 por dia útil", "R$ 500,00 por mês", "Valor por faixa
 * etária · coparticipação". Sem valor conhecido: `null`.
 */
export function detalheDoBeneficio(
  tipoValor: string,
  regras: unknown,
): string | null {
  const r = (typeof regras === "object" && regras !== null ? regras : {}) as {
    valorMensal?: unknown;
    valorDia?: unknown;
    coparticipacao?: unknown;
  };
  const valor = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v > 0
      ? `R$ ${REAIS.format(v)}`
      : null;
  const base =
    tipoValor === "fixo"
      ? valor(r.valorMensal) && `${valor(r.valorMensal)} por mês`
      : tipoValor === "dia_util"
        ? valor(r.valorDia) && `${valor(r.valorDia)} por dia útil`
        : tipoValor === "faixa_etaria"
          ? "Valor por faixa etária"
          : null;
  const partes = [
    base,
    r.coparticipacao === true ? "coparticipação" : null,
  ].filter((p): p is string => !!p);
  return partes.length > 0 ? partes.join(" · ") : null;
}

// ------------------------------------------------------ envios públicos

export interface DadosDaPessoa {
  nome: string;
  sobrenome: string | null;
  email: string;
  telefone: string;
  cpf: string;
  cep: string;
  cidade: string | null;
  uf: string | null;
  bairro: string | null;
  experiencia: ExperienciaDoCandidato | null;
}

export interface DadosDaCandidatura extends DadosDaPessoa {
  mensagem: string | null;
}

export interface DadosDoCadastro extends DadosDaPessoa {
  cargoDesejado: string;
  experiencia: ExperienciaDoCandidato;
  sobre: string | null;
}

const LETRAS = /\p{L}/gu;

/** Os dados da pessoa (comuns à candidatura, ao cadastro e à correção). */
export function conferirPessoa(
  c: Record<string, unknown>,
  erros: ErroDoCampo[],
  {
    exigirCep = true,
    exigirCpfETelefone = true,
  }: { exigirCep?: boolean; exigirCpfETelefone?: boolean } = {},
): DadosDaPessoa {
  const nome = textoLimpo(c.nome);
  if (nome === "") erros.push({ campo: "nome", motivo: "obrigatorio" });
  else if ((nome.match(LETRAS) ?? []).length < 2) {
    erros.push({ campo: "nome", motivo: "curto" });
  } else if (tamanho(nome) > LIMITES.nome) {
    erros.push({ campo: "nome", motivo: "longo" });
  }
  const sobrenome = opcional(textoLimpo(c.sobrenome));
  if (sobrenome && tamanho(sobrenome) > LIMITES.sobrenome) {
    erros.push({ campo: "sobrenome", motivo: "longo" });
  }
  const email = normalizarEndereco(textoLimpo(c.email));
  if (email === "") erros.push({ campo: "email", motivo: "obrigatorio" });
  else if (tamanho(email) > LIMITES.email || !enderecoValido(email)) {
    erros.push({ campo: "email", motivo: "invalido" });
  }
  const telefone = textoLimpo(c.telefone).replace(/\D/g, "");
  if (telefone === "") {
    if (exigirCpfETelefone)
      erros.push({ campo: "telefone", motivo: "obrigatorio" });
  } else if (telefone.length < 10) {
    erros.push({ campo: "telefone", motivo: "incompleto" });
  } else if (telefone.length > 11) {
    erros.push({ campo: "telefone", motivo: "invalido" });
  }
  const cpf = textoLimpo(c.cpf).replace(/\D/g, "");
  if (cpf === "") {
    if (exigirCpfETelefone) erros.push({ campo: "cpf", motivo: "obrigatorio" });
  } else if (cpf.length < 11)
    erros.push({ campo: "cpf", motivo: "incompleto" });
  else if (!cpfValido(cpf)) erros.push({ campo: "cpf", motivo: "invalido" });
  const cep = textoLimpo(c.cep).replace(/\D/g, "");
  if (cep === "") {
    if (exigirCep) erros.push({ campo: "cep", motivo: "obrigatorio" });
  } else if (cep.length !== 8)
    erros.push({ campo: "cep", motivo: "incompleto" });
  const cidade = opcional(textoLimpo(c.cidade));
  if (cidade && tamanho(cidade) > LIMITES.cidade) {
    erros.push({ campo: "cidade", motivo: "longo" });
  }
  const ufBruta = textoLimpo(c.uf).toUpperCase();
  const uf =
    ufBruta === ""
      ? null
      : (UFS as readonly string[]).includes(ufBruta)
        ? ufBruta
        : (erros.push({ campo: "uf", motivo: "invalido" }), null);
  const bairro = opcional(textoLimpo(c.bairro));
  if (bairro && tamanho(bairro) > LIMITES.bairro) {
    erros.push({ campo: "bairro", motivo: "longo" });
  }
  const experiencia =
    c.experiencia === undefined ||
    c.experiencia === null ||
    c.experiencia === ""
      ? null
      : ehChave(EXPERIENCIAS, c.experiencia)
        ? c.experiencia
        : (erros.push({ campo: "experiencia", motivo: "invalido" }), null);
  return {
    nome,
    sobrenome,
    email,
    telefone,
    cpf,
    cep,
    cidade,
    uf,
    bairro,
    experiencia,
  };
}

function corpoDe(corpo: unknown): Record<string, unknown> {
  return (typeof corpo === "object" && corpo !== null ? corpo : {}) as Record<
    string,
    unknown
  >;
}

/**
 * O campo-armadilha (honeypot): invisível para pessoas; preenchido, é robô.
 * O nome é comum de propósito, para robôs preencherem.
 */
export const CAMPO_ARMADILHA = "site";

export function caiuNaArmadilha(corpo: unknown): boolean {
  const v = corpoDe(corpo)[CAMPO_ARMADILHA];
  return typeof v === "string"
    ? v.trim() !== ""
    : v !== undefined && v !== null;
}

export function conferirCandidaturaPublica(corpo: unknown): {
  dados: DadosDaCandidatura;
  erros: ErroDoCampo[];
} {
  const c = corpoDe(corpo);
  const erros: ErroDoCampo[] = [];
  const pessoa = conferirPessoa(c, erros);
  const mensagem = opcional(textoLongo(c.mensagem));
  if (mensagem && tamanho(mensagem) > LIMITES.mensagem) {
    erros.push({ campo: "mensagem", motivo: "longo" });
  }
  if (c.consentimento !== true) {
    erros.push({ campo: "consentimento", motivo: "obrigatorio" });
  }
  return { dados: { ...pessoa, mensagem }, erros };
}

export function conferirCadastroPublico(corpo: unknown): {
  dados: DadosDoCadastro;
  erros: ErroDoCampo[];
} {
  const c = corpoDe(corpo);
  const erros: ErroDoCampo[] = [];
  const pessoa = conferirPessoa(c, erros);
  const cargoDesejado = textoLimpo(c.cargoDesejado);
  if (cargoDesejado === "") {
    erros.push({ campo: "cargoDesejado", motivo: "obrigatorio" });
  } else if (tamanho(cargoDesejado) > LIMITES.cargoDesejado) {
    erros.push({ campo: "cargoDesejado", motivo: "longo" });
  }
  if (
    pessoa.experiencia === null &&
    !erros.some((e) => e.campo === "experiencia")
  ) {
    erros.push({ campo: "experiencia", motivo: "obrigatorio" });
  }
  const sobre = opcional(textoLongo(c.sobre));
  if (sobre && tamanho(sobre) > LIMITES.sobre) {
    erros.push({ campo: "sobre", motivo: "longo" });
  }
  if (c.consentimento !== true) {
    erros.push({ campo: "consentimento", motivo: "obrigatorio" });
  }
  return {
    dados: {
      ...pessoa,
      experiencia: pessoa.experiencia ?? "sem_experiencia",
      cargoDesejado,
      sobre,
    },
    erros,
  };
}

/** Nome do motivo próprio: 2 a 80 caracteres, com ao menos 2 letras. */
export function nomeDeMotivoValido(bruto: unknown): string | null {
  const nome = textoLimpo(bruto);
  if ((nome.match(LETRAS) ?? []).length < LIMITES.motivoNomeMinimo) return null;
  if (tamanho(nome) > LIMITES.motivoNome) return null;
  return nome;
}

/** Nome de exibição de quem fez a ação (nunca o e-mail inteiro). */
export function nomeDoAutor(conta: {
  nomeExibicao?: string | null;
  email: string;
}): string {
  return conta.nomeExibicao?.trim() || conta.email.split("@")[0] || "RH";
}

/** Primeiro nome, para os e-mails ao candidato. */
export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}
