/**
 * T209 (Bloco C) — regras da importação de colaboradores por planilha CSV.
 * T212 — as mesmas regras servem ao `.xlsx`. T220 — modelo em blocos, com os
 * campos do cadastro que o contrato da admissão já grava.
 *
 * Tudo aqui é puro e roda só no navegador (ficha de tratamento, seção 29.2
 * do dossiê): o arquivo nunca sai da aba como arquivo; o que vai ao servidor
 * é uma admissão por linha válida, pelo contrato de sempre
 * (`POST /v1/colaboradores`).
 *
 * - **Cabeçalho conhecido** (C-8, C-10): só colunas do modelo; qualquer outra
 *   recusa o arquivo inteiro, antes de ler as linhas. O CSV aceita as colunas
 *   técnicas em qualquer ordem (e o layout em blocos do `.xlsx` salvo como
 *   CSV); o `.xlsx` aceita o modelo atual e o anterior, exatos.
 * - **Limites** (C-9): até 200 linhas de dados e 1 MB.
 * - **Conferência por linha:** campo e motivo, **nunca o valor** — nem na
 *   tela, nem no relatório baixável.
 * - **Referências por código** (C-13): só Departamento, Área, Cargo, Unidade
 *   e Centro de custo ATIVOS da empresa selecionada; código inexistente recusa
 *   a linha, nada é criado.
 * - **Empresa:** sempre a selecionada no Evolli; a planilha não tem coluna de
 *   empresa (decisão D2 da T220).
 */
import { sha256 } from "../../../app/criptografiaLocal";
import type {
  AdmitirColaboradorDto,
  ContratoAdmissaoApi,
  TipoVinculo,
} from "../../../api/colaboradoresClient";
import { TELEFONE_NORMALIZADO } from "../../../format/mascaras";
import { normalizarTelefone } from "../contatosColaborador";
import {
  ENDERECO_INICIAL,
  PERFIL_VAZIO,
  blocoEndereco,
  blocoPerfil,
} from "../dadosPessoais";
import {
  OPCOES_ESCALA,
  OPCOES_ESTADO_CIVIL,
  OPCOES_GENERO,
  OPCOES_NIVEL,
  cpfValido,
} from "../opcoesDoCadastro";
import { UFS } from "../ufs";

// ================================================================= colunas

/** Rótulo, na ordem do catálogo controlado (AP-8). */
const TIPOS: ReadonlyArray<readonly [TipoVinculo, string]> = [
  ["clt", "CLT"],
  ["estagio", "Estágio"],
  ["aprendiz", "Aprendiz"],
  ["pj", "PJ"],
  ["temporario", "Temporário"],
  ["outro_controlado", "Outro controlado"],
  // T220 — os tipos do Novo colaborador (T209) também entram pela planilha.
  ["part_time", "Part-time"],
  ["freelancer", "Freelancer"],
  ["trainee", "Trainee"],
];

export type Coluna =
  | "nome"
  | "cpf"
  | "data_nascimento"
  | "rg"
  | "genero"
  | "estado_civil"
  | "email_pessoal"
  | "celular"
  | "telefone"
  | "contato_emergencia_nome"
  | "contato_emergencia_telefone"
  | "tipo_vinculo"
  | "data_admissao"
  | "matricula"
  | "departamento_codigo"
  | "area_codigo"
  | "cargo_codigo"
  | "unidade_codigo"
  | "centro_custo_codigo"
  | "salario"
  | "nivel"
  | "jornada_semanal_horas"
  | "escala"
  | "cep"
  | "logradouro"
  | "numero"
  | "complemento"
  | "bairro"
  | "cidade"
  | "uf"
  // T230 — o gestor direto (nome completo ou CPF), no fim do modelo.
  | "gestor_direto";

/** T220 — os blocos do modelo, na ordem (títulos próprios do Evolli). */
export type BlocoDoModelo =
  | "Pessoa"
  | "Contatos"
  | "Vínculo"
  | "Lotação (códigos)"
  | "Contrato"
  | "Endereço"
  | "Hierarquia";

export interface DefinicaoDaColuna {
  readonly chave: Coluna;
  /** Como a pessoa lê (cabeçalho do `.xlsx`, conferência e relatório). */
  readonly rotulo: string;
  readonly bloco: BlocoDoModelo;
  /** Obrigatória no modelo atual (o `*` do cabeçalho). */
  readonly obrigatoria: boolean;
  /** O que a coluna aceita, para a tabela da página e as instruções. */
  readonly formato: string;
  /** Largura da coluna no `.xlsx` (caracteres). */
  readonly largura: number;
}

/**
 * T220 — as colunas do modelo atual, na ordem e nos blocos. Só entram campos
 * que o contrato da admissão (`POST /v1/colaboradores`) grava de fato.
 */
export const DEFINICAO_DAS_COLUNAS: readonly DefinicaoDaColuna[] = [
  {
    chave: "nome",
    rotulo: "Nome completo",
    bloco: "Pessoa",
    obrigatoria: true,
    formato: "Pelo menos 3 letras, até 150 caracteres",
    largura: 34,
  },
  {
    chave: "cpf",
    rotulo: "CPF",
    bloco: "Pessoa",
    obrigatoria: true,
    formato: "11 dígitos, com ou sem pontos e hífen; único na empresa",
    largura: 17,
  },
  {
    chave: "data_nascimento",
    rotulo: "Data de nascimento",
    bloco: "Pessoa",
    obrigatoria: true,
    formato: "DD/MM/AAAA, até hoje",
    largura: 18,
  },
  {
    chave: "rg",
    rotulo: "RG",
    bloco: "Pessoa",
    obrigatoria: false,
    formato: "Até 20 caracteres",
    largura: 15,
  },
  {
    chave: "genero",
    rotulo: "Gênero",
    bloco: "Pessoa",
    obrigatoria: false,
    formato: OPCOES_GENERO.map((o) => o.rotulo).join(", "),
    largura: 20,
  },
  {
    chave: "estado_civil",
    rotulo: "Estado civil",
    bloco: "Pessoa",
    obrigatoria: false,
    formato: OPCOES_ESTADO_CIVIL.join(", "),
    largura: 16,
  },
  {
    chave: "email_pessoal",
    rotulo: "E-mail pessoal",
    bloco: "Contatos",
    obrigatoria: false,
    formato: "Um e-mail válido; único na empresa",
    largura: 30,
  },
  {
    chave: "celular",
    rotulo: "Celular",
    bloco: "Contatos",
    obrigatoria: false,
    formato: "Com DDD, por exemplo (11) 91234-5678",
    largura: 17,
  },
  {
    chave: "telefone",
    rotulo: "Telefone",
    bloco: "Contatos",
    obrigatoria: false,
    formato: "Com DDD, por exemplo (11) 3123-4567",
    largura: 17,
  },
  {
    chave: "contato_emergencia_nome",
    rotulo: "Contato de emergência",
    bloco: "Contatos",
    obrigatoria: false,
    formato: "Nome de quem avisar, até 150 caracteres",
    largura: 26,
  },
  {
    chave: "contato_emergencia_telefone",
    rotulo: "Telefone do contato de emergência",
    bloco: "Contatos",
    obrigatoria: false,
    formato: "Com DDD",
    largura: 20,
  },
  {
    chave: "tipo_vinculo",
    rotulo: "Tipo de vínculo",
    bloco: "Vínculo",
    obrigatoria: true,
    formato: TIPOS.map(([, rotulo]) => rotulo).join(", "),
    largura: 17,
  },
  {
    chave: "data_admissao",
    rotulo: "Data de admissão",
    bloco: "Vínculo",
    obrigatoria: true,
    formato: "DD/MM/AAAA",
    largura: 17,
  },
  {
    chave: "matricula",
    rotulo: "Matrícula",
    bloco: "Vínculo",
    obrigatoria: false,
    formato: "De 2 a 32 letras, números, hífen ou sublinhado; única na empresa",
    largura: 14,
  },
  {
    chave: "departamento_codigo",
    rotulo: "Departamento",
    bloco: "Lotação (códigos)",
    obrigatoria: true,
    formato:
      "Código ou nome de um departamento ativo da empresa; o que não existir pode ser criado na conferência",
    largura: 18,
  },
  {
    chave: "area_codigo",
    rotulo: "Área",
    bloco: "Lotação (códigos)",
    obrigatoria: false,
    formato: "Código ou nome de uma área ativa do departamento informado",
    largura: 14,
  },
  {
    chave: "cargo_codigo",
    rotulo: "Cargo",
    bloco: "Lotação (códigos)",
    obrigatoria: true,
    formato:
      "Código ou nome de um cargo ativo da empresa; o que não existir pode ser criado na conferência",
    largura: 16,
  },
  {
    chave: "unidade_codigo",
    rotulo: "Unidade",
    bloco: "Lotação (códigos)",
    obrigatoria: false,
    formato: "Código ou nome de uma unidade ativa da empresa",
    largura: 14,
  },
  {
    chave: "centro_custo_codigo",
    rotulo: "Centro de custo",
    bloco: "Lotação (códigos)",
    obrigatoria: false,
    formato: "Código ou nome de um centro de custo ativo da empresa",
    largura: 16,
  },
  {
    chave: "salario",
    rotulo: "Salário bruto",
    bloco: "Contrato",
    obrigatoria: true,
    formato: "Salário bruto mensal da admissão, em reais (ex.: 1.621,00)",
    largura: 15,
  },
  {
    chave: "nivel",
    rotulo: "Nível",
    bloco: "Contrato",
    obrigatoria: false,
    formato: OPCOES_NIVEL.filter((o) => o.codigo !== "sem_nivel")
      .map((o) => o.rotulo)
      .join(", "),
    largura: 16,
  },
  {
    chave: "jornada_semanal_horas",
    rotulo: "Jornada semanal (horas)",
    bloco: "Contrato",
    obrigatoria: false,
    formato: "Número inteiro de 1 a 80",
    largura: 14,
  },
  {
    chave: "escala",
    rotulo: "Escala",
    bloco: "Contrato",
    obrigatoria: false,
    formato: "Uma das escalas da aba Listas (ex.: 5x2, 6x1, 12x36)",
    largura: 18,
  },
  {
    chave: "cep",
    rotulo: "CEP",
    bloco: "Endereço",
    obrigatoria: false,
    formato: "8 dígitos, com ou sem hífen",
    largura: 12,
  },
  {
    chave: "logradouro",
    rotulo: "Logradouro",
    bloco: "Endereço",
    obrigatoria: false,
    formato: "Rua, avenida etc., até 200 caracteres",
    largura: 28,
  },
  {
    chave: "numero",
    rotulo: "Número",
    bloco: "Endereço",
    obrigatoria: false,
    formato: "Até 20 caracteres",
    largura: 10,
  },
  {
    chave: "complemento",
    rotulo: "Complemento",
    bloco: "Endereço",
    obrigatoria: false,
    formato: "Até 120 caracteres",
    largura: 16,
  },
  {
    chave: "bairro",
    rotulo: "Bairro",
    bloco: "Endereço",
    obrigatoria: false,
    formato: "Até 120 caracteres",
    largura: 18,
  },
  {
    chave: "cidade",
    rotulo: "Cidade",
    bloco: "Endereço",
    obrigatoria: false,
    formato: "Até 120 caracteres",
    largura: 18,
  },
  {
    chave: "uf",
    rotulo: "UF",
    bloco: "Endereço",
    obrigatoria: false,
    formato: "Sigla do estado (ex.: SP)",
    largura: 8,
  },
  {
    // T230 — opcional: o gestor fica em branco (com aviso na conferência)
    // quando não é encontrado, é homônimo ou fecharia ciclo.
    chave: "gestor_direto",
    rotulo: "Gestor direto",
    bloco: "Hierarquia",
    obrigatoria: false,
    formato:
      "Nome completo ou CPF de quem já trabalha na empresa ou está nesta planilha (homônimo: use o CPF)",
    largura: 30,
  },
];

/**
 * As colunas que o CABEÇALHO precisa ter, em qualquer layout aceito (CSV e o
 * `.xlsx` anterior não têm CPF; o CPF é exigido por linha quando a coluna
 * existe — decisão D4 da T220).
 */
export const COLUNAS_OBRIGATORIAS = [
  "nome",
  "tipo_vinculo",
  "data_admissao",
  "data_nascimento",
  "departamento_codigo",
  "cargo_codigo",
  // T215 — o primeiro salário é obrigatório na admissão.
  "salario",
] as const satisfies readonly Coluna[];

/** T220 — as colunas do modelo atual, na ordem dos blocos. */
export const COLUNAS_DO_MODELO: readonly Coluna[] = DEFINICAO_DAS_COLUNAS.map(
  (d) => d.chave,
);

/** As colunas que podem faltar no cabeçalho do CSV. */
export const COLUNAS_OPCIONAIS: readonly Coluna[] = COLUNAS_DO_MODELO.filter(
  (c) => !(COLUNAS_OBRIGATORIAS as readonly Coluna[]).includes(c),
);

/**
 * T212/T215 — o cabeçalho técnico do modelo `.xlsx` anterior, exato e na
 * ordem; continua aceito (T220, decisão D6).
 */
export const COLUNAS_DO_MODELO_ANTERIOR: readonly Coluna[] = [
  "nome",
  "tipo_vinculo",
  "data_admissao",
  "data_nascimento",
  "departamento_codigo",
  "cargo_codigo",
  "salario",
  "matricula",
  "unidade_codigo",
];

/** O nome de cada coluna como a pessoa o lê (tela e relatório). */
export const ROTULO_DA_COLUNA: Readonly<Record<Coluna, string>> =
  Object.fromEntries(
    DEFINICAO_DAS_COLUNAS.map((d) => [d.chave, d.rotulo]),
  ) as Record<Coluna, string>;

/**
 * T220 — o cabeçalho do modelo atual (linha de títulos do `.xlsx`): o rótulo,
 * com ` *` nas obrigatórias.
 */
export const ROTULOS_DO_CABECALHO: readonly string[] =
  DEFINICAO_DAS_COLUNAS.map((d) =>
    d.obrigatoria ? `${d.rotulo} *` : d.rotulo,
  );

export const LIMITE_DE_LINHAS = 200;
export const LIMITE_DE_BYTES = 1024 * 1024;

/** Nome da linha de exemplo do modelo: importada sem ser apagada, é recusada. */
export const NOME_DA_LINHA_DE_EXEMPLO = "Exemplo Sintético (apague esta linha)";

/**
 * T220 — CPFs fictícios (dígitos válidos) usados só nos exemplos do modelo.
 * Uma linha que traga um deles é recusada: exemplo copiado para a aba
 * Colaboradores nunca vira admissão.
 */
export const CPFS_DOS_EXEMPLOS: readonly string[] = [
  "10000000108",
  "20000000299",
  "30000000388",
  "40000000477",
  "50000000566",
];

const BOM = "﻿";
const FIM_DE_LINHA = "\r\n";
const DATA_MINIMA = "1900-01-01";
/** Mesmo padrão de `MATRICULA_PATTERN` do contrato (`pessoas.dto.ts`). */
const PADRAO_MATRICULA = /^[A-Z0-9_-]{2,32}$/;
/** Mesmo `NOME_COMPLETO_TRES_LETRAS` do contrato (T209). */
const NOME_TRES_LETRAS = /^(?:[^\p{L}]*\p{L}){3}/u;
const NOME_MAXIMO = 150;
// eslint-disable-next-line no-control-regex
const CARACTERE_DE_CONTROLE = /[\u0000-\u001f\u007f]/;
const EMAIL_FORMA = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LIMITE_EMAIL = 254;
const CPF_ENTRADA = /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/;
const CEP_ENTRADA = /^\d{5}-?\d{3}$/;

/** Minúsculas, sem acento, espaços e hífens viram sublinhado. */
function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

/** T220 — para comparar opções: sem acento, sem caixa, sem `(a)`. */
function comparavel(texto: string): string {
  return normalizar(texto.replace(/\(a\)/gi, "")).replace(/_+$/g, "");
}

/** T212 — os tipos aceitos (código e rótulo), para o modelo `.xlsx`. */
export const TIPOS_ACEITOS: ReadonlyArray<readonly [TipoVinculo, string]> =
  TIPOS;

const TIPO_POR_TEXTO = new Map<string, TipoVinculo>([
  ...TIPOS.flatMap(([tipo, rotulo]): Array<[string, TipoVinculo]> => [
    [tipo, tipo],
    [normalizar(rotulo), tipo],
  ]),
  // T220 — outros nomes usuais do mesmo tipo.
  ["contrato_de_aprendiz", "aprendiz"],
  ["jovem_aprendiz", "aprendiz"],
  ["estagiario", "estagio"],
  ["parttime", "part_time"],
]);

/** Opção fechada: código ou rótulo, sem acento, caixa ou `(a)` → código. */
function mapaDeOpcoes<T extends string>(
  opcoes: ReadonlyArray<readonly [T, string]>,
): Map<string, T> {
  return new Map(
    opcoes.flatMap(([codigo, rotulo]): Array<[string, T]> => [
      [comparavel(codigo), codigo],
      [comparavel(rotulo), codigo],
    ]),
  );
}

const GENERO_POR_TEXTO = mapaDeOpcoes(
  OPCOES_GENERO.map((o) => [o.codigo, o.rotulo] as const),
);

/** O estado civil grava o texto da opção, como o Novo colaborador. */
const ESTADO_CIVIL_POR_TEXTO = new Map<string, string>(
  OPCOES_ESTADO_CIVIL.flatMap((opcao): Array<[string, string]> => {
    const base = comparavel(opcao);
    // "Solteiro(a)" aceita "solteiro" e "solteira".
    const variantes = /\(a\)/.test(opcao)
      ? [base, base.replace(/o$/, "a")]
      : [base];
    return variantes.map((v) => [v, opcao]);
  }),
);

const NIVEL_POR_TEXTO = mapaDeOpcoes(
  OPCOES_NIVEL.filter((o) => o.codigo !== "sem_nivel").map(
    (o) => [o.codigo, o.rotulo] as const,
  ),
);

const ESCALA_POR_TEXTO = mapaDeOpcoes(
  OPCOES_ESCALA.filter((o) => o.codigo !== "nao_informada").map(
    (o) => [o.codigo, o.nome] as const,
  ),
);

const UF_POR_TEXTO = new Map<string, string>(
  UFS.flatMap((uf): Array<[string, string]> => [
    [comparavel(uf.sigla), uf.sigla],
    [comparavel(uf.nome), uf.sigla],
  ]),
);

/** T220 — os valores aceitos das listas fechadas (aba Listas do modelo). */
export const LISTAS_DO_MODELO: ReadonlyArray<
  readonly [titulo: string, valores: readonly string[]]
> = [
  ["Tipo de vínculo", TIPOS.map(([, rotulo]) => rotulo)],
  ["Gênero", OPCOES_GENERO.map((o) => o.rotulo)],
  ["Estado civil", [...OPCOES_ESTADO_CIVIL]],
  [
    "Nível",
    OPCOES_NIVEL.filter((o) => o.codigo !== "sem_nivel").map((o) => o.rotulo),
  ],
  [
    "Escala",
    OPCOES_ESCALA.filter((o) => o.codigo !== "nao_informada").map(
      (o) => o.nome,
    ),
  ],
  ["UF", UFS.map((uf) => uf.sigla)],
];

// ---------------------------------------------------------------- modelo

/**
 * A linha de exemplo do modelo (CSV e `.xlsx`), na ordem de
 * `COLUNAS_DO_MODELO`: sintética, reconhecida pelo nome e recusada na
 * conferência — quem esquece de apagá-la não importa nada por engano.
 */
export const LINHA_DE_EXEMPLO: readonly string[] = COLUNAS_DO_MODELO.map(
  (coluna) =>
    (
      ({
        nome: NOME_DA_LINHA_DE_EXEMPLO,
        cpf: "100.000.001-08",
        data_nascimento: "15/05/1990",
        tipo_vinculo: "CLT",
        data_admissao: "01/12/2026",
        departamento_codigo: "CODIGO-DO-DEPARTAMENTO",
        cargo_codigo: "CODIGO-DO-CARGO",
        salario: "1.621,00",
      }) as Partial<Record<Coluna, string>>
    )[coluna] ?? "",
);

/** O modelo CSV: BOM, cabeçalho técnico e a linha de exemplo sintética. */
export function gerarModelo(): string {
  return (
    BOM +
    [COLUNAS_DO_MODELO.join(";"), LINHA_DE_EXEMPLO.join(";")].join(
      FIM_DE_LINHA,
    ) +
    FIM_DE_LINHA
  );
}

// ---------------------------------------------------------------- tamanho

/** Erro de arquivo pelo tamanho, ou `null` se cabe. */
export function verificarTamanho(bytes: number): string | null {
  if (bytes <= 0) return "O arquivo está vazio.";
  if (bytes > LIMITE_DE_BYTES) {
    return "O arquivo passa de 1 MB. Divida a planilha em arquivos menores.";
  }
  return null;
}

// ---------------------------------------------------------------- leitura

export interface LinhaLida {
  /** Número da linha no arquivo (o cabeçalho é a linha 1). */
  readonly numero: number;
  readonly valores: Readonly<Partial<Record<Coluna, string>>>;
  /** A linha trouxe mais valores que as colunas do cabeçalho. */
  readonly sobra: boolean;
}

export type PlanilhaLida =
  | { readonly erro: string }
  | {
      readonly colunas: readonly Coluna[];
      readonly linhas: readonly LinhaLida[];
    };

interface Registro {
  readonly linha: number;
  readonly campos: string[];
}

/**
 * Quebra o texto em registros, respeitando aspas (separador, quebra de linha
 * e `""` dentro delas). `null` se uma aspa nunca fecha.
 */
function registros(texto: string, separador: string): Registro[] | null {
  const saida: Registro[] = [];
  let campos: string[] = [];
  let campo = "";
  let entreAspas = false;
  let linha = 1;
  let inicio = 1;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i]!;
    if (entreAspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i += 1;
        } else {
          entreAspas = false;
        }
      } else {
        if (c === "\n") linha += 1;
        campo += c;
      }
      continue;
    }
    if (c === '"' && campo === "") {
      entreAspas = true;
    } else if (c === separador) {
      campos.push(campo);
      campo = "";
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && texto[i + 1] === "\n") i += 1;
      campos.push(campo);
      saida.push({ linha: inicio, campos });
      campos = [];
      campo = "";
      linha += 1;
      inicio = linha;
    } else {
      campo += c;
    }
  }
  if (entreAspas) return null;
  if (campo !== "" || campos.length > 0) {
    campos.push(campo);
    saida.push({ linha: inicio, campos });
  }
  return saida;
}

/** Quantas linhas do início procurar o cabeçalho em blocos (T220). */
export const LINHAS_ANTES_DO_CABECALHO = 10;

/**
 * `;` ou `,`: o que mais aparece fora de aspas nas primeiras linhas (T220 —
 * o título do layout em blocos, salvo como CSV, ocupa a primeira).
 */
function detectarSeparador(texto: string): string {
  const inicio = texto
    .split(/\r?\n/, LINHAS_ANTES_DO_CABECALHO)
    .join("\n")
    .replace(/"[^"]*"/g, "");
  const pontoEVirgula = inicio.split(";").length;
  const virgula = inicio.split(",").length;
  return virgula > pontoEVirgula ? "," : ";";
}

/** T220 — um título do cabeçalho em blocos, para comparar (sem `*`). */
export function tituloComparavel(texto: string): string {
  return normalizar(texto.replace(/\*/g, "")).replace(/^_+|_+$/g, "");
}

const TITULOS_DO_MODELO = ROTULOS_DO_CABECALHO.map(tituloComparavel);

/**
 * T230 — as colunas do modelo da T220 (sem "Gestor direto", que entrou no
 * fim): o arquivo baixado antes continua aceito.
 */
export const COLUNAS_DO_MODELO_T220: readonly Coluna[] =
  COLUNAS_DO_MODELO.filter((c) => c !== "gestor_direto");

/**
 * T220 — as colunas do cabeçalho em blocos, quando as células são
 * exatamente os títulos do modelo atual, na ordem (sem diferença de caixa,
 * acento, espaços nas pontas e `*`). T230 — ou os do modelo da T220.
 */
export function colunasDoCabecalhoEmBlocos(
  celulas: readonly string[],
): readonly Coluna[] | null {
  const preenchidas = [...celulas];
  while (
    preenchidas.length > 0 &&
    preenchidas[preenchidas.length - 1]!.trim() === ""
  ) {
    preenchidas.pop();
  }
  const iguais = (quantas: number) =>
    preenchidas.length === quantas &&
    preenchidas.every(
      (celula, i) => tituloComparavel(celula) === TITULOS_DO_MODELO[i],
    );
  if (iguais(TITULOS_DO_MODELO.length)) return COLUNAS_DO_MODELO;
  if (iguais(COLUNAS_DO_MODELO_T220.length)) return COLUNAS_DO_MODELO_T220;
  return null;
}

/** T220 — a linha é um cabeçalho em blocos aceito (atual ou da T220)? */
export function ehCabecalhoDoModelo(celulas: readonly string[]): boolean {
  return colunasDoCabecalhoEmBlocos(celulas) !== null;
}

function linhasDeDados(
  colunas: readonly Coluna[],
  resto: readonly Registro[],
): PlanilhaLida {
  const linhas: LinhaLida[] = [];
  for (const registro of resto) {
    if (registro.campos.every((campo) => campo.trim() === "")) continue;
    const valores: Partial<Record<Coluna, string>> = {};
    colunas.forEach((coluna, i) => {
      valores[coluna] = registro.campos[i] ?? "";
    });
    const sobra = registro.campos
      .slice(colunas.length)
      .some((campo) => campo.trim() !== "");
    linhas.push({ numero: registro.linha, valores, sobra });
  }
  if (linhas.length === 0) {
    return {
      erro: "A planilha não tem nenhuma linha de dados abaixo do cabeçalho.",
    };
  }
  if (linhas.length > LIMITE_DE_LINHAS) {
    return {
      erro: `A planilha tem mais de ${LIMITE_DE_LINHAS} linhas de dados. Divida em arquivos menores.`,
    };
  }
  return { colunas, linhas };
}

export function lerPlanilha(conteudo: string): PlanilhaLida {
  const texto = conteudo.startsWith(BOM) ? conteudo.slice(1) : conteudo;
  if (texto.trim() === "") return { erro: "O arquivo está vazio." };

  const lidos = registros(texto, detectarSeparador(texto));
  if (lidos === null) {
    return { erro: "O arquivo tem aspas sem fechamento e não pôde ser lido." };
  }

  // T220 — o `.xlsx` do modelo salvo como CSV: título e blocos antes da
  // linha de títulos, que vale como o cabeçalho técnico do modelo.
  const emBlocos = lidos
    .slice(0, LINHAS_ANTES_DO_CABECALHO)
    .findIndex((registro) => ehCabecalhoDoModelo(registro.campos));
  if (emBlocos >= 0) {
    return linhasDeDados(
      colunasDoCabecalhoEmBlocos(lidos[emBlocos]!.campos)!,
      lidos.slice(emBlocos + 1),
    );
  }

  const [cabecalho, ...resto] = lidos;
  const nomes = cabecalho!.campos.map(normalizar);

  const desconhecidas = nomes.filter(
    (nome) => !(COLUNAS_DO_MODELO as readonly string[]).includes(nome),
  );
  if (desconhecidas.length > 0) {
    return {
      erro: `A planilha tem colunas que não fazem parte do modelo: ${desconhecidas.join(", ")}. Use o modelo, sem colunas a mais.`,
    };
  }
  const repetida = nomes.find((nome, i) => nomes.indexOf(nome) !== i);
  if (repetida !== undefined) {
    return {
      erro: `A coluna ${repetida} aparece mais de uma vez no cabeçalho.`,
    };
  }
  const faltando = COLUNAS_OBRIGATORIAS.filter((c) => !nomes.includes(c));
  if (faltando.length > 0) {
    return {
      erro: `Faltam colunas obrigatórias no cabeçalho: ${faltando.join(", ")}.`,
    };
  }
  return linhasDeDados(nomes as Coluna[], resto);
}

// ---------------------------------------------------------------- conferência

export interface ReferenciaDoCatalogo {
  readonly id: string;
  readonly codigo: string;
  /** T247 (AJ-01) — o nome também identifica o item na planilha. */
  readonly nome?: string;
  /** T220 — só nas áreas: o departamento a que a área pertence. */
  readonly departamentoId?: string;
}

/** Só os itens ATIVOS da empresa ativa. */
export interface Referencias {
  readonly departamentos: readonly ReferenciaDoCatalogo[];
  readonly cargos: readonly ReferenciaDoCatalogo[];
  readonly unidades: readonly ReferenciaDoCatalogo[];
  /** T220 — áreas ativas (cada uma com o seu departamento). */
  readonly areas?: readonly ReferenciaDoCatalogo[];
  /** T220 — centros de custo ativos. */
  readonly centrosCusto?: readonly ReferenciaDoCatalogo[];
}

export interface ErroDaLinha {
  readonly campo: string;
  readonly motivo: string;
}

/** T220 — o endereço da linha (país Brasil; vazio fica fora). */
export interface EnderecoDaLinha {
  readonly cep?: string;
  readonly logradouro?: string;
  readonly numero?: string;
  readonly complemento?: string;
  readonly bairro?: string;
  readonly cidade?: string;
  readonly uf?: string;
}

/** O que uma linha válida admite. Opcional vazio fica fora. */
export interface AdmissaoDaLinha {
  readonly nome: string;
  readonly tipo: TipoVinculo;
  readonly dataAdmissao: string;
  readonly dataNascimento: string;
  readonly departamentoId: string;
  readonly cargoId: string;
  /** T215 — salário bruto da admissão, em reais com ponto: "1621.00". */
  readonly salarioBruto: string;
  readonly unidadeId?: string;
  readonly matricula?: string;
  // T220 — os demais campos do cadastro que o contrato da admissão grava.
  /** Só os 11 dígitos. */
  readonly cpf?: string;
  readonly rg?: string;
  /** Código de `OPCOES_GENERO`. */
  readonly genero?: string;
  /** Texto de `OPCOES_ESTADO_CIVIL`. */
  readonly estadoCivil?: string;
  /** Minúsculas, sem espaços nas pontas. */
  readonly emailPessoal?: string;
  /** `+55` + DDD + número. */
  readonly celular?: string;
  readonly telefone?: string;
  readonly contatoEmergenciaNome?: string;
  readonly contatoEmergenciaTelefone?: string;
  readonly areaId?: string;
  readonly centroCustoId?: string;
  /** Código de `OPCOES_NIVEL`. */
  readonly nivel?: string;
  readonly jornadaSemanalHoras?: number;
  /** Código de `OPCOES_ESCALA`. */
  readonly escala?: string;
  readonly endereco?: EnderecoDaLinha;
}

export interface LinhaConferida {
  readonly numero: number;
  readonly erros: readonly ErroDaLinha[];
  /** `null` quando há qualquer erro: a linha não é enviada. */
  readonly admissao: AdmissaoDaLinha | null;
  /**
   * T230 — o texto da coluna "Gestor direto" (nome ou CPF), aparado; a
   * resolução é da tela (`resolverGestoresDaPlanilha`).
   */
  readonly gestorDireto?: string;
}

/** `DD/MM/AAAA` ou `AAAA-MM-DD` de um dia que existe → `AAAA-MM-DD`. */
function dataIso(texto: string): string | null {
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  const [ano, mes, dia] = br
    ? [br[3]!, br[2]!, br[1]!]
    : iso
      ? [iso[1]!, iso[2]!, iso[3]!]
      : [];
  if (ano === undefined || mes === undefined || dia === undefined) return null;
  const data = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia)));
  if (
    data.getUTCFullYear() !== Number(ano) ||
    data.getUTCMonth() !== Number(mes) - 1 ||
    data.getUTCDate() !== Number(dia)
  ) {
    return null;
  }
  return `${ano}-${mes}-${dia}`;
}

/**
 * T215 — o salário da planilha: "1.621,00", "1621,00", "1621.00", "1621" ou
 * "R$ 1.621,00" (célula numérica do .xlsx chega já arredondada a centavos,
 * como "1621.50").
 * Devolve "1621.00", ou `null` se não for um valor em reais.
 */
export function lerSalarioDaPlanilha(texto: string): string | null {
  const limpo = texto.replace(/^R\$\s*/i, "").replace(/\s/g, "");
  let normal: string;
  if (
    /^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(limpo) ||
    /^\d+,\d{1,2}$/.test(limpo)
  ) {
    normal = limpo.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) {
    normal = limpo.replace(/\./g, "");
  } else if (/^\d+(\.\d{1,2})?$/.test(limpo)) {
    normal = limpo;
  } else {
    return null;
  }
  const valor = Number(normal);
  if (!(valor > 0) || normal.split(".")[0]!.length > 10) return null;
  return valor.toFixed(2);
}

/**
 * T247 (AJ-01) — a chave com que a planilha encontra um item do catálogo:
 * sem acento, em maiúsculas, com espaço, hífen e pontuação viram `_`. O
 * código do catálogo já está nesse formato; o nome passa a casar também
 * ("Recursos Humanos", "recursos humanos" e "RECURSOS_HUMANOS").
 */
function chaveDeReferencia(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * T247 (AJ-01) — código ou nome → id. O código vence: um nome só entra se não
 * for o código de outro item e se nenhum outro item tiver o mesmo nome (nome
 * repetido não decide sozinho).
 */
function porCodigoOuNome(
  itens: readonly ReferenciaDoCatalogo[],
  prefixo: (item: ReferenciaDoCatalogo) => string = () => "",
): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const item of itens) {
    mapa.set(prefixo(item) + chaveDeReferencia(item.codigo), item.id);
  }
  const porNome = new Map<string, string | null>();
  for (const item of itens) {
    if (!item.nome) continue;
    const chave = prefixo(item) + chaveDeReferencia(item.nome);
    porNome.set(chave, porNome.has(chave) ? null : item.id);
  }
  for (const [chave, id] of porNome) {
    if (id !== null && !mapa.has(chave)) mapa.set(chave, id);
  }
  return mapa;
}

const PADRAO_DO_CODIGO = /^[A-Z0-9_]{2,32}$/;

/** T247 (AJ-01) — um departamento ou cargo que a planilha usa e não existe. */
export interface ReferenciaQueFalta {
  /** Sugerido a partir do valor; ausente quando não cabe no padrão (o servidor gera). */
  readonly codigo?: string;
  /** Sugerido para conferência; editável antes de criar. */
  readonly nome: string;
  /** Linhas da planilha que usam o valor. */
  readonly linhas: readonly number[];
}

/** "ANALISTA_TRIBUTARIO_JR" → "Analista tributario jr"; texto com minúsculas fica como está. */
function nomeSugerido(valor: string): string {
  const limpo = textoLimpo(valor);
  if (/[a-zà-ÿ]/.test(limpo)) return limpo;
  const frase = limpo.replace(/_+/g, " ").trim().toLowerCase();
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

/**
 * T247 (AJ-01) — os departamentos e cargos que a planilha usa e que não
 * existem (nem por código nem por nome) na empresa, sem repetir: é o que a
 * conferência oferece criar antes de importar.
 */
export function referenciasQueFaltam(
  planilha: Exclude<PlanilhaLida, { erro: string }>,
  referencias: Referencias,
): {
  readonly departamentos: ReferenciaQueFalta[];
  readonly cargos: ReferenciaQueFalta[];
} {
  const faltas = (
    coluna: "departamento_codigo" | "cargo_codigo",
    itens: readonly ReferenciaDoCatalogo[],
  ): ReferenciaQueFalta[] => {
    const conhecidas = porCodigoOuNome(itens);
    const novas = new Map<string, { valor: string; linhas: number[] }>();
    for (const lida of planilha.linhas) {
      const valor = (lida.valores[coluna] ?? "").trim();
      const chave = chaveDeReferencia(valor);
      if (chave === "" || conhecidas.has(chave)) continue;
      const nova = novas.get(chave);
      if (!nova) novas.set(chave, { valor, linhas: [lida.numero] });
      else if (!nova.linhas.includes(lida.numero))
        nova.linhas.push(lida.numero);
    }
    return [...novas].map(([chave, { valor, linhas }]) => ({
      ...(PADRAO_DO_CODIGO.test(chave) ? { codigo: chave } : {}),
      nome: nomeSugerido(valor),
      linhas,
    }));
  };
  return {
    departamentos: faltas("departamento_codigo", referencias.departamentos),
    cargos: faltas("cargo_codigo", referencias.cargos),
  };
}

/** Apara e colapsa espaços repetidos (a normalização do servidor). */
function textoLimpo(texto: string): string {
  return texto.trim().replace(/ {2,}/g, " ");
}

export function conferirPlanilha(
  planilha: Exclude<PlanilhaLida, { erro: string }>,
  referencias: Referencias,
  hoje: string,
): LinhaConferida[] {
  const departamentos = porCodigoOuNome(referencias.departamentos);
  const cargos = porCodigoOuNome(referencias.cargos);
  const unidades = porCodigoOuNome(referencias.unidades);
  const centrosCusto = porCodigoOuNome(referencias.centrosCusto ?? []);
  const areas = porCodigoOuNome(
    referencias.areas ?? [],
    (area) => `${area.departamentoId ?? ""}\u0000`,
  );
  /** T220 — com a coluna CPF no cabeçalho, o CPF é obrigatório (D4). */
  const exigeCpf = planilha.colunas.includes("cpf");
  const matriculaVistaEm = new Map<string, number>();
  const cpfVistoEm = new Map<string, number>();
  const emailVistoEm = new Map<string, number>();
  const linhaVistaEm = new Map<string, number>();

  return planilha.linhas.map((lida) => {
    const v = (coluna: Coluna) => (lida.valores[coluna] ?? "").trim();
    const erros: ErroDaLinha[] = [];
    const erro = (coluna: Coluna | "linha", motivo: string) =>
      erros.push({
        campo: coluna === "linha" ? "Linha" : ROTULO_DA_COLUNA[coluna],
        motivo,
      });

    // Nome (T220 — a regra do contrato: 3 letras, até 150 caracteres)
    const nome = textoLimpo(v("nome"));
    if (nome === "") erro("nome", "obrigatório");
    else if (CARACTERE_DE_CONTROLE.test(nome))
      erro("nome", "tem caracteres não permitidos");
    else if (!NOME_TRES_LETRAS.test(nome))
      erro("nome", "deve ter pelo menos 3 letras");
    else if (nome.length > NOME_MAXIMO)
      erro("nome", `deve ter no máximo ${NOME_MAXIMO} caracteres`);
    else if (nome === NOME_DA_LINHA_DE_EXEMPLO)
      erro(
        "nome",
        "é a linha de exemplo do modelo; apague-a antes de importar",
      );

    // CPF (T220)
    const textoCpf = v("cpf");
    let cpf: string | undefined;
    if (textoCpf === "") {
      if (exigeCpf) erro("cpf", "obrigatório");
    } else {
      const digitos = CPF_ENTRADA.test(textoCpf)
        ? textoCpf.replace(/\D/g, "")
        : "";
      if (!cpfValido(digitos)) {
        erro("cpf", "não é um CPF válido (confira os 11 dígitos)");
      } else if (CPFS_DOS_EXEMPLOS.includes(digitos)) {
        erro(
          "cpf",
          "é de um exemplo do modelo; use os dados da pessoa ou apague a linha",
        );
      } else {
        const primeira = cpfVistoEm.get(digitos);
        if (primeira !== undefined)
          erro("cpf", `repetido no arquivo (linha ${primeira})`);
        else {
          cpfVistoEm.set(digitos, lida.numero);
          cpf = digitos;
        }
      }
    }

    // Tipo de vínculo
    const textoTipo = v("tipo_vinculo");
    const tipo = TIPO_POR_TEXTO.get(normalizar(textoTipo));
    if (textoTipo === "") erro("tipo_vinculo", "obrigatório");
    else if (tipo === undefined)
      erro(
        "tipo_vinculo",
        `não é um dos tipos aceitos (${TIPOS.map(([, r]) => r).join(", ")})`,
      );

    // Datas
    const conferirData = (
      coluna: "data_admissao" | "data_nascimento",
    ): string | null => {
      const texto = v(coluna);
      if (texto === "") {
        erro(coluna, "obrigatória");
        return null;
      }
      const data = dataIso(texto);
      if (data === null) {
        erro(coluna, "não é uma data válida (use DD/MM/AAAA)");
        return null;
      }
      if (data < DATA_MINIMA) {
        erro(coluna, "não pode ser anterior a 01/01/1900");
        return null;
      }
      if (coluna === "data_nascimento" && data > hoje) {
        erro(coluna, "não pode estar no futuro");
        return null;
      }
      return data;
    };
    const dataAdmissao = conferirData("data_admissao");
    const dataNascimento = conferirData("data_nascimento");

    // Texto livre com limite (RG, contato, endereço)
    const conferirTexto = (
      coluna: Coluna,
      limite: number,
    ): string | undefined => {
      const texto = textoLimpo(v(coluna));
      if (texto === "") return undefined;
      if (CARACTERE_DE_CONTROLE.test(texto)) {
        erro(coluna, "tem caracteres não permitidos");
        return undefined;
      }
      if (texto.length > limite) {
        erro(coluna, `deve ter no máximo ${limite} caracteres`);
        return undefined;
      }
      return texto;
    };

    // Opção de lista fechada (gênero, estado civil, nível, escala, UF)
    const conferirOpcao = (
      coluna: Coluna,
      mapa: ReadonlyMap<string, string>,
      motivo: string,
    ): string | undefined => {
      const texto = v(coluna);
      if (texto === "") return undefined;
      const valor = mapa.get(comparavel(texto));
      if (valor === undefined) erro(coluna, motivo);
      return valor;
    };

    const rg = conferirTexto("rg", 20);
    const genero = conferirOpcao(
      "genero",
      GENERO_POR_TEXTO,
      `não é uma das opções aceitas (${OPCOES_GENERO.map((o) => o.rotulo).join(", ")})`,
    );
    const estadoCivil = conferirOpcao(
      "estado_civil",
      ESTADO_CIVIL_POR_TEXTO,
      `não é uma das opções aceitas (${OPCOES_ESTADO_CIVIL.join(", ")})`,
    );

    // Contatos (T220)
    const textoEmail = v("email_pessoal");
    let emailPessoal: string | undefined;
    if (textoEmail !== "") {
      const email = textoEmail.toLowerCase();
      if (email.length > LIMITE_EMAIL || !EMAIL_FORMA.test(email)) {
        erro("email_pessoal", "não é um e-mail válido");
      } else {
        const primeira = emailVistoEm.get(email);
        if (primeira !== undefined)
          erro("email_pessoal", `repetido no arquivo (linha ${primeira})`);
        else {
          emailVistoEm.set(email, lida.numero);
          emailPessoal = email;
        }
      }
    }
    const conferirTelefone = (coluna: Coluna): string | undefined => {
      const texto = v(coluna);
      if (texto === "") return undefined;
      const normal = normalizarTelefone(texto);
      if (!TELEFONE_NORMALIZADO.test(normal)) {
        erro(coluna, "não é um telefone brasileiro com DDD");
        return undefined;
      }
      return normal;
    };
    const celular = conferirTelefone("celular");
    const telefone = conferirTelefone("telefone");
    const contatoEmergenciaNome = conferirTexto("contato_emergencia_nome", 150);
    const contatoEmergenciaTelefone = conferirTelefone(
      "contato_emergencia_telefone",
    );

    // Referências por código
    const conferirReferencia = (
      coluna:
        | "departamento_codigo"
        | "cargo_codigo"
        | "unidade_codigo"
        | "centro_custo_codigo",
      mapa: Map<string, string>,
      obrigatoria: boolean,
      inexistente: string,
    ): string | undefined => {
      const codigo = chaveDeReferencia(v(coluna));
      if (codigo === "") {
        if (obrigatoria) erro(coluna, "obrigatório");
        return undefined;
      }
      const id = mapa.get(codigo);
      if (id === undefined) erro(coluna, inexistente);
      return id;
    };
    const departamentoId = conferirReferencia(
      "departamento_codigo",
      departamentos,
      true,
      "não há departamento ativo com esse código ou nome na empresa",
    );
    // T220 — a área é do departamento: só se confere com ele resolvido.
    const codigoArea = chaveDeReferencia(v("area_codigo"));
    let areaId: string | undefined;
    if (codigoArea !== "" && departamentoId !== undefined) {
      areaId = areas.get(`${departamentoId}\u0000${codigoArea}`);
      if (areaId === undefined)
        erro(
          "area_codigo",
          "não há área ativa com esse código ou nome no departamento informado",
        );
    }
    const cargoId = conferirReferencia(
      "cargo_codigo",
      cargos,
      true,
      "não há cargo ativo com esse código ou nome na empresa",
    );
    const unidadeId = conferirReferencia(
      "unidade_codigo",
      unidades,
      false,
      "não há unidade ativa com esse código ou nome na empresa",
    );
    const centroCustoId = conferirReferencia(
      "centro_custo_codigo",
      centrosCusto,
      false,
      "não há centro de custo ativo com esse código ou nome na empresa",
    );

    // Salário (obrigatório): o primeiro salário da linha do tempo salarial.
    const textoSalario = v("salario");
    const salarioBruto =
      textoSalario === "" ? null : lerSalarioDaPlanilha(textoSalario);
    if (textoSalario === "") erro("salario", "obrigatório");
    else if (salarioBruto === null)
      erro("salario", "não é um valor em reais (use, por exemplo, 1.621,00)");

    // Contrato (T220)
    const nivel = conferirOpcao(
      "nivel",
      NIVEL_POR_TEXTO,
      "não é um dos níveis aceitos (veja a aba Listas do modelo)",
    );
    const textoJornada = v("jornada_semanal_horas");
    let jornadaSemanalHoras: number | undefined;
    if (textoJornada !== "") {
      const horas = Number(textoJornada);
      if (!/^\d{1,2}$/.test(textoJornada) || horas < 1 || horas > 80) {
        erro("jornada_semanal_horas", "use um número inteiro de 1 a 80");
      } else jornadaSemanalHoras = horas;
    }
    const escala = conferirOpcao(
      "escala",
      ESCALA_POR_TEXTO,
      "não é uma das escalas aceitas (veja a aba Listas do modelo)",
    );

    // Matrícula (opcional; única no arquivo)
    const matricula = v("matricula").toUpperCase();
    if (matricula !== "") {
      if (!PADRAO_MATRICULA.test(matricula)) {
        erro("matricula", "use de 2 a 32 letras, números, hífen ou sublinhado");
      } else {
        const primeira = matriculaVistaEm.get(matricula);
        if (primeira !== undefined)
          erro("matricula", `repetida no arquivo (linha ${primeira})`);
        else matriculaVistaEm.set(matricula, lida.numero);
      }
    }

    // Endereço (T220): brasileiro; vazio fica fora.
    const textoCep = v("cep");
    let cep: string | undefined;
    if (textoCep !== "") {
      if (!CEP_ENTRADA.test(textoCep)) {
        erro("cep", "use os 8 dígitos do CEP (por exemplo, 01001-000)");
      } else cep = textoCep.replace("-", "");
    }
    const uf = conferirOpcao(
      "uf",
      UF_POR_TEXTO,
      "use a sigla de um estado brasileiro (por exemplo, SP)",
    );
    const endereco: EnderecoDaLinha = {
      ...(cep ? { cep } : {}),
      ...comValor("logradouro", conferirTexto("logradouro", 200)),
      ...comValor("numero", conferirTexto("numero", 20)),
      ...comValor("complemento", conferirTexto("complemento", 120)),
      ...comValor("bairro", conferirTexto("bairro", 120)),
      ...comValor("cidade", conferirTexto("cidade", 120)),
      ...(uf ? { uf } : {}),
    };

    if (lida.sobra)
      erro("linha", "tem mais valores que as colunas do cabeçalho");

    // A mesma pessoa duas vezes no arquivo seria admitida duas vezes.
    const chave = [
      normalizar(nome),
      tipo ?? normalizar(textoTipo),
      dataAdmissao ?? v("data_admissao"),
      dataNascimento ?? v("data_nascimento"),
      v("departamento_codigo").toUpperCase(),
      v("cargo_codigo").toUpperCase(),
      salarioBruto ?? textoSalario,
      matricula,
      v("unidade_codigo").toUpperCase(),
      ...COLUNAS_DO_MODELO.filter(
        (c) => !(COLUNAS_DO_MODELO_ANTERIOR as readonly Coluna[]).includes(c),
      ).map((c) => normalizar(v(c))),
    ].join("\u0000");
    const original = linhaVistaEm.get(chave);
    if (original !== undefined) erro("linha", `repete a linha ${original}`);
    else linhaVistaEm.set(chave, lida.numero);

    if (
      erros.length > 0 ||
      tipo === undefined ||
      dataAdmissao === null ||
      dataNascimento === null ||
      departamentoId === undefined ||
      cargoId === undefined ||
      salarioBruto === null
    ) {
      return { numero: lida.numero, erros, admissao: null };
    }
    const gestorDireto = textoLimpo(v("gestor_direto"));
    return {
      numero: lida.numero,
      erros,
      ...(gestorDireto !== "" ? { gestorDireto } : {}),
      admissao: {
        nome,
        tipo,
        dataAdmissao,
        dataNascimento,
        departamentoId,
        cargoId,
        salarioBruto,
        ...(unidadeId ? { unidadeId } : {}),
        ...(matricula ? { matricula } : {}),
        ...(cpf ? { cpf } : {}),
        ...(rg ? { rg } : {}),
        ...(genero ? { genero } : {}),
        ...(estadoCivil ? { estadoCivil } : {}),
        ...(emailPessoal ? { emailPessoal } : {}),
        ...(celular ? { celular } : {}),
        ...(telefone ? { telefone } : {}),
        ...(contatoEmergenciaNome ? { contatoEmergenciaNome } : {}),
        ...(contatoEmergenciaTelefone ? { contatoEmergenciaTelefone } : {}),
        ...(areaId ? { areaId } : {}),
        ...(centroCustoId ? { centroCustoId } : {}),
        ...(nivel ? { nivel } : {}),
        ...(jornadaSemanalHoras !== undefined ? { jornadaSemanalHoras } : {}),
        ...(escala ? { escala } : {}),
        ...(Object.keys(endereco).length > 0 ? { endereco } : {}),
      },
    };
  });
}

function comValor<K extends string>(
  chave: K,
  valor: string | undefined,
): Partial<Record<K, string>> {
  return valor === undefined ? {} : ({ [chave]: valor } as Record<K, string>);
}

// ---------------------------------------------------------------- envio

/** Namespace próprio da importação (fixo): versão 1 da regra da chave. */
const PREFIXO_DA_CHAVE = "evolli:importacao-colaboradores:v1";

/**
 * A chave de idempotência da linha: um UUID v5 (SHA-256 truncado) da
 * IDENTIDADE da pessoa na empresa — nome normalizado (sem diferença de
 * maiúsculas, acentos ou espaços), data de nascimento e matrícula.
 *
 * Determinística de propósito: o servidor guarda a chave por conta e
 * empresa, sem prazo (`IdempotenciaAdmissao`). Reimportar o mesmo arquivo
 * reaproveita a admissão já feita (resposta de reenvio); a mesma pessoa com
 * outros dados (outro cargo, outra admissão) é recusada como conteúdo
 * divergente — nunca admitida duas vezes. Outra empresa, outra chave. A
 * chave é um resumo: não carrega nome, data nem matrícula.
 *
 * T220 — a regra NÃO muda com os campos novos (decisão D7): a mesma pessoa,
 * vinda do modelo anterior e depois do atual, cai na mesma chave e é
 * recusada como divergente, em vez de admitida de novo. O CPF (único na
 * empresa) protege o reenvio por outra conta.
 */
export async function chaveDaLinha(
  empresaId: string,
  linha: AdmissaoDaLinha,
): Promise<string> {
  const identidade = [
    PREFIXO_DA_CHAVE,
    empresaId,
    normalizar(linha.nome).replace(/_+/g, " "),
    linha.dataNascimento,
    linha.matricula ?? "",
  ].join(" ");
  const resumo = new Uint8Array(
    // T247 (AJ-02) — sem Web Crypto (http pela rede), o SHA-256 próprio.
    await sha256(new TextEncoder().encode(identidade)),
  ).slice(0, 16);
  resumo[6] = (resumo[6]! & 0x0f) | 0x50; // versão 5 (por nome)
  resumo[8] = (resumo[8]! & 0x3f) | 0x80; // variante RFC 4122
  const hex = [...resumo].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * O corpo da admissão: o mesmo contrato do cadastro individual (T179), com
 * o motivo de admissão inicial. No perfil, a data de nascimento e (T220) o
 * estado civil vão pelo bloco de sempre (vazio como `null`); CPF, RG, gênero
 * e contato de emergência só quando preenchidos. Contatos, endereço e os
 * opcionais da lotação e do contrato ficam fora do corpo quando vazios.
 */
export function montarAdmissao(
  linha: AdmissaoDaLinha,
  empresaId: string,
): AdmitirColaboradorDto {
  const contatos = {
    ...(linha.emailPessoal ? { emailPessoal: linha.emailPessoal } : {}),
    ...(linha.celular ? { celular: linha.celular } : {}),
    ...(linha.telefone ? { telefone: linha.telefone } : {}),
  };
  const contrato: ContratoAdmissaoApi = {
    // T215 — o primeiro salário abre a linha do tempo salarial.
    salarioBruto: linha.salarioBruto,
    ...(linha.nivel ? { nivel: linha.nivel } : {}),
    ...(linha.jornadaSemanalHoras !== undefined
      ? { jornadaSemanalHoras: linha.jornadaSemanalHoras }
      : {}),
    ...(linha.escala ? { escala: linha.escala } : {}),
  };
  const endereco = linha.endereco;
  return {
    nome: linha.nome,
    empresaId,
    tipo: linha.tipo,
    dataAdmissao: linha.dataAdmissao,
    motivoCodigo: "admissao_inicial",
    departamentoId: linha.departamentoId,
    cargoId: linha.cargoId,
    ...(linha.matricula ? { matricula: linha.matricula } : {}),
    ...(linha.unidadeId ? { unidadeOrganizacionalId: linha.unidadeId } : {}),
    ...(linha.areaId ? { areaId: linha.areaId } : {}),
    ...(linha.centroCustoId ? { centroCustoId: linha.centroCustoId } : {}),
    perfilPessoal: {
      ...blocoPerfil({
        ...PERFIL_VAZIO,
        dataNascimento: linha.dataNascimento,
        estadoCivil: linha.estadoCivil ?? "",
      }),
      ...(linha.cpf ? { cpf: linha.cpf } : {}),
      ...(linha.rg ? { rg: linha.rg } : {}),
      ...(linha.genero ? { genero: linha.genero } : {}),
      ...(linha.contatoEmergenciaNome
        ? { contatoEmergenciaNome: linha.contatoEmergenciaNome }
        : {}),
      ...(linha.contatoEmergenciaTelefone
        ? { contatoEmergenciaTelefone: linha.contatoEmergenciaTelefone }
        : {}),
    },
    ...(endereco
      ? {
          endereco: blocoEndereco({
            ...ENDERECO_INICIAL,
            cep: endereco.cep ?? "",
            logradouro: endereco.logradouro ?? "",
            numero: endereco.numero ?? "",
            complemento: endereco.complemento ?? "",
            bairro: endereco.bairro ?? "",
            cidade: endereco.cidade ?? "",
            estado: endereco.uf ?? "",
          }),
        }
      : {}),
    ...(Object.keys(contatos).length > 0 ? { contatos } : {}),
    contrato,
  };
}

// ---------------------------------------------------------------- relatório

export interface ItemDoRelatorio {
  readonly numero: number;
  readonly campo: string;
  readonly motivo: string;
}

function celula(texto: string): string {
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/** CSV de erros: linha, campo e motivo — nenhum valor da planilha. */
export function relatorioDeErros(itens: readonly ItemDoRelatorio[]): string {
  return (
    BOM +
    [
      "linha;campo;motivo",
      ...itens.map((item) =>
        [String(item.numero), item.campo, item.motivo].map(celula).join(";"),
      ),
    ].join(FIM_DE_LINHA) +
    FIM_DE_LINHA
  );
}

// ---------------------------------------------------------------- gestor direto

/** T230 — quem já trabalha na empresa (o organograma: vínculo ativo). */
export interface PessoaExistente {
  readonly id: string;
  readonly nome: string;
}

/** T230 — o gestor de uma linha: alguém da empresa ou outra linha. */
export type GestorDaLinha =
  | { readonly tipo: "existente"; readonly id: string }
  | { readonly tipo: "linha"; readonly numero: number };

/** Uma linha que vai ser importada, com o texto do gestor. */
export interface LinhaComGestor {
  readonly numero: number;
  readonly nome: string;
  /** Só os dígitos. */
  readonly cpf?: string;
  readonly gestorDireto?: string;
}

/** O CPF (só dígitos) que o texto do gestor traz, se for um CPF. */
export function cpfDoGestor(texto: string): string | null {
  if (!/^[\d.\-\s]+$/.test(texto)) return null;
  const digitos = texto.replace(/\D/g, "");
  return digitos.length === 11 ? digitos : null;
}

/** Nome para comparar: sem caixa, sem acento, espaços colapsados. */
function nomeComparavel(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

const SEM_GESTOR = "A linha entra sem gestor.";

/**
 * T230 — resolve a coluna "Gestor direto" das linhas que vão ser importadas.
 * CPF: outra linha com esse CPF ou quem já está na empresa (`porCpf`, que a
 * tela consulta antes). Nome completo: outra linha ou alguém da empresa, sem
 * homônimo. Não encontrado, homônimo, a própria pessoa ou ciclo entre linhas
 * deixam o gestor em branco, com o aviso; a linha entra mesmo assim.
 */
export function resolverGestoresDaPlanilha(
  linhas: readonly LinhaComGestor[],
  existentes: readonly PessoaExistente[],
  porCpf: ReadonlyMap<string, string>,
): {
  gestores: Map<number, GestorDaLinha>;
  avisos: Map<number, string>;
} {
  const gestores = new Map<number, GestorDaLinha>();
  const avisos = new Map<number, string>();
  const linhaPorCpf = new Map<string, number>();
  const linhasPorNome = new Map<string, number[]>();
  for (const l of linhas) {
    if (l.cpf) linhaPorCpf.set(l.cpf, l.numero);
    const chave = nomeComparavel(l.nome);
    linhasPorNome.set(chave, [...(linhasPorNome.get(chave) ?? []), l.numero]);
  }
  const existentesPorNome = new Map<string, string[]>();
  for (const p of existentes) {
    const chave = nomeComparavel(p.nome);
    existentesPorNome.set(chave, [
      ...(existentesPorNome.get(chave) ?? []),
      p.id,
    ]);
  }
  const propriaPessoa = (numero: number) =>
    avisos.set(
      numero,
      `Gestor direto: a pessoa não pode ser gestora de si mesma. ${SEM_GESTOR}`,
    );

  for (const l of linhas) {
    const texto = l.gestorDireto?.trim() ?? "";
    if (texto === "") continue;
    const cpf = cpfDoGestor(texto);
    let achado: GestorDaLinha;
    if (cpf !== null) {
      const numero = linhaPorCpf.get(cpf);
      const id = porCpf.get(cpf);
      if (numero !== undefined) achado = { tipo: "linha", numero };
      else if (id !== undefined) achado = { tipo: "existente", id };
      else {
        avisos.set(
          l.numero,
          `Gestor direto: nenhum colaborador ativo nem linha desta planilha tem o CPF ${texto}. ${SEM_GESTOR}`,
        );
        continue;
      }
    } else {
      const chave = nomeComparavel(texto);
      const daPlanilha = (linhasPorNome.get(chave) ?? []).filter(
        (n) => n !== l.numero,
      );
      const daEmpresa = existentesPorNome.get(chave) ?? [];
      const total = daPlanilha.length + daEmpresa.length;
      if (total === 0) {
        if (nomeComparavel(l.nome) === chave) propriaPessoa(l.numero);
        else
          avisos.set(
            l.numero,
            `Gestor direto: “${texto}” não foi encontrado entre os colaboradores ativos nem nesta planilha. ${SEM_GESTOR}`,
          );
        continue;
      }
      if (total > 1) {
        avisos.set(
          l.numero,
          `Gestor direto: há mais de uma pessoa chamada “${texto}”; use o CPF. ${SEM_GESTOR}`,
        );
        continue;
      }
      achado =
        daPlanilha.length === 1
          ? { tipo: "linha", numero: daPlanilha[0]! }
          : { tipo: "existente", id: daEmpresa[0]! };
    }
    if (achado.tipo === "linha" && achado.numero === l.numero) {
      propriaPessoa(l.numero);
      continue;
    }
    gestores.set(l.numero, achado);
  }

  // Ciclo entre linhas (A gestor de B e B gestor de A, em qualquer
  // profundidade): as linhas do ciclo ficam sem gestor.
  for (const inicio of [...gestores.keys()]) {
    const caminho: number[] = [];
    let atual: number | undefined = inicio;
    while (atual !== undefined && !caminho.includes(atual)) {
      caminho.push(atual);
      const g = gestores.get(atual);
      atual = g?.tipo === "linha" ? g.numero : undefined;
    }
    if (atual === undefined) continue;
    for (const numero of caminho.slice(caminho.indexOf(atual))) {
      gestores.delete(numero);
      avisos.set(
        numero,
        `Gestor direto: as linhas formariam um ciclo na hierarquia. ${SEM_GESTOR}`,
      );
    }
  }
  return { gestores, avisos };
}

/**
 * T230 — a ordem de envio: quem é gestor de outra linha entra antes (o id
 * dele vai na admissão do subordinado). Sem ciclos (já removidos).
 */
export function ordemDeEnvio<T extends { readonly numero: number }>(
  linhas: readonly T[],
  gestores: ReadonlyMap<number, GestorDaLinha>,
): T[] {
  const porNumero = new Map(linhas.map((l) => [l.numero, l]));
  const feitas = new Set<number>();
  const saida: T[] = [];
  const visitar = (numero: number, pilha: Set<number>) => {
    if (feitas.has(numero) || pilha.has(numero)) return;
    pilha.add(numero);
    const g = gestores.get(numero);
    if (g?.tipo === "linha" && porNumero.has(g.numero)) {
      visitar(g.numero, pilha);
    }
    const linha = porNumero.get(numero);
    if (linha) {
      feitas.add(numero);
      saida.push(linha);
    }
  };
  for (const l of linhas) visitar(l.numero, new Set());
  return saida;
}
