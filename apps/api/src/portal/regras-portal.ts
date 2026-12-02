/**
 * T224 — as regras puras do Portal do colaborador. Sem banco e sem rede: os
 * services só aplicam o que está aqui.
 *
 * - Convite (D2): uso único, 7 dias, CPF conferido na ativação (5 erros
 *   revogam o link).
 * - Senha (D3): pelo menos 8 caracteres, uma letra e um número; nunca uma das
 *   senhas comuns.
 * - "Editar meus dados" (D5): lista FECHADA de campos que a pessoa pode pedir
 *   para mudar; o resto (cargo, contrato, documentos oficiais) só o RH altera.
 * - Pedido de férias e ausências (D5): tipos permitidos no Portal e o que
 *   bloqueia o envio (regras da CLT e da política da empresa).
 */
import { isCommonPassword } from "../auth/password/common-passwords";
import type { AvisoClt, Dia } from "../pessoas/ausencias/calculo-ausencias";
import { somarDias } from "../pessoas/ausencias/calculo-ausencias";
import type { ViolacaoDaPolitica } from "../pessoas/ausencias/politica-ferias";
import {
  normalizarEmailPessoal,
  normalizarTelefone,
  TELEFONE_NORMALIZADO,
} from "../pessoas/contatos/normalizacao-contatos.util";
import {
  GENEROS,
  normalizarTextoPessoal,
  SEM_CONTROLE,
} from "../pessoas/dados-pessoais/normalizacao-dados-pessoais.util";

// ---------------------------------------------------------------- convite

/** D2 — o link do convite vale 7 dias. */
export const VALIDADE_DO_CONVITE_MS = 7 * 24 * 60 * 60 * 1000;

/** D3 — CPFs errados aceitos por convite; no quinto, o link é revogado. */
export const TENTATIVAS_DE_CPF = 5;

export type EstadoDoConvite = "aberto" | "expirado" | "usado" | "revogado";

export function estadoDoConvite(
  convite: {
    readonly expiraEm: Date;
    readonly usadoEm: Date | null;
    readonly revogadoEm: Date | null;
  },
  agora: Date,
): EstadoDoConvite {
  if (convite.usadoEm !== null) return "usado";
  if (convite.revogadoEm !== null) return "revogado";
  if (convite.expiraEm.getTime() <= agora.getTime()) return "expirado";
  return "aberto";
}

/**
 * A situação da pessoa no Portal, para a ficha e o convite em lote:
 * - `no_portal`: já ativou o acesso (conta do Portal vigente);
 * - `outra_conta`: já acessa o sistema por outra conta (ex.: gestor), e o
 *   cadastro só admite uma conta por pessoa;
 * - `sem_email`: sem e-mail no cadastro, não há para onde mandar;
 * - `convidado` / `expirado`: há convite, ainda valendo ou vencido;
 * - `nao_convidado`: pronto para receber.
 */
export type SituacaoNoPortal =
  | "no_portal"
  | "outra_conta"
  | "sem_email"
  | "convidado"
  | "expirado"
  | "nao_convidado";

export function situacaoNoPortal(
  entrada: {
    readonly temEmail: boolean;
    readonly conta: "portal" | "outra" | null;
    readonly ultimoConvite: {
      readonly expiraEm: Date;
      readonly usadoEm: Date | null;
      readonly revogadoEm: Date | null;
    } | null;
  },
  agora: Date,
): SituacaoNoPortal {
  if (entrada.conta === "portal") return "no_portal";
  if (entrada.conta === "outra") return "outra_conta";
  if (!entrada.temEmail) return "sem_email";
  if (entrada.ultimoConvite) {
    const estado = estadoDoConvite(entrada.ultimoConvite, agora);
    if (estado === "aberto") return "convidado";
    if (estado === "expirado") return "expirado";
  }
  return "nao_convidado";
}

/** Só quem tem e-mail e ainda não tem conta recebe (ou recebe de novo). */
export function podeReceberConvite(situacao: SituacaoNoPortal): boolean {
  return (
    situacao === "nao_convidado" ||
    situacao === "convidado" ||
    situacao === "expirado"
  );
}

/**
 * "Primeiro acesso": um link novo só se o convite aberto tiver pelo menos
 * 5 minutos (protege a cota de e-mails de 24 h contra pedidos repetidos).
 */
export const INTERVALO_DO_REENVIO_MS = 5 * 60 * 1000;

export function podeGerarLinkNovo(
  aberto: { readonly criadoEm: Date } | null,
  agora: Date,
): boolean {
  return (
    aberto === null ||
    agora.getTime() - aberto.criadoEm.getTime() >= INTERVALO_DO_REENVIO_MS
  );
}

/** CPF informado (com ou sem máscara) igual ao do cadastro (11 dígitos). */
export function cpfConfere(
  informado: string,
  cadastrado: string | null,
): boolean {
  if (cadastrado === null || !/^\d{11}$/.test(cadastrado)) return false;
  const digitos = informado.replace(/[.\-\s]/g, "");
  return /^\d{11}$/.test(digitos) && digitos === cadastrado;
}

// ---------------------------------------------------------------- senha

export const SENHA_MINIMO = 8;
export const SENHA_MAXIMO = 256;

/** As três regras que a tela mostra ao vivo (R-92). */
export function regrasDaSenha(
  senha: string,
  confirmacao: string,
): { tamanho: boolean; letraENumero: boolean; iguais: boolean } {
  const tamanho = Array.from(senha).length;
  return {
    tamanho: tamanho >= SENHA_MINIMO && tamanho <= SENHA_MAXIMO,
    letraENumero: /\p{L}/u.test(senha) && /\d/.test(senha),
    iguais: senha.length > 0 && senha === confirmacao,
  };
}

/** A senha nova do Portal: as regras e nunca uma senha comum. */
export function senhaDoPortalValida(senha: string): boolean {
  const r = regrasDaSenha(senha, senha);
  return r.tamanho && r.letraENumero && !isCommonPassword(senha);
}

// ---------------------------------------------------------------- dados

export type GrupoDoCampo = "contato" | "perfil" | "endereco";

/** Estado civil: as mesmas opções do cadastro (o texto é o que se grava). */
export const ESTADOS_CIVIS = [
  "Solteiro(a)",
  "Casado(a)",
  "Divorciado(a)",
  "Viúvo(a)",
  "União estável",
] as const;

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

/**
 * D5 — a lista FECHADA do "Editar meus dados". Qualquer outro campo é
 * recusado: cargo, contrato, CPF, RG e documentos oficiais só o RH altera.
 */
export const CAMPOS_EDITAVEIS = {
  emailPessoal: { grupo: "contato", rotulo: "E-mail pessoal", maximo: 254 },
  celular: { grupo: "contato", rotulo: "Celular", maximo: 20 },
  genero: { grupo: "perfil", rotulo: "Gênero", maximo: 40 },
  estadoCivil: { grupo: "perfil", rotulo: "Estado civil", maximo: 60 },
  contatoEmergenciaNome: {
    grupo: "perfil",
    rotulo: "Contato de emergência",
    maximo: 150,
  },
  contatoEmergenciaTelefone: {
    grupo: "perfil",
    rotulo: "Telefone de emergência",
    maximo: 20,
  },
  cep: { grupo: "endereco", rotulo: "CEP", maximo: 8 },
  logradouro: { grupo: "endereco", rotulo: "Logradouro", maximo: 200 },
  numero: { grupo: "endereco", rotulo: "Número", maximo: 20 },
  complemento: { grupo: "endereco", rotulo: "Complemento", maximo: 120 },
  bairro: { grupo: "endereco", rotulo: "Bairro", maximo: 120 },
  cidade: { grupo: "endereco", rotulo: "Cidade", maximo: 120 },
  estado: { grupo: "endereco", rotulo: "UF", maximo: 2 },
} as const satisfies Record<
  string,
  { grupo: GrupoDoCampo; rotulo: string; maximo: number }
>;

export type CampoEditavel = keyof typeof CAMPOS_EDITAVEIS;

export const LISTA_DE_CAMPOS = Object.keys(
  CAMPOS_EDITAVEIS,
) as readonly CampoEditavel[];

export type ValoresEditaveis = { [K in CampoEditavel]: string | null };

export type Mudancas = Partial<
  Record<CampoEditavel, { de: string | null; para: string | null }>
>;

export interface RecusaDeCampo {
  campo: string;
  motivo:
    | "nao_editavel"
    | "obrigatorio"
    | "invalido"
    | "longo_demais"
    | "sem_alteracao"
    | "futura";
}

const EMAIL_FORMA = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Normaliza um valor do pedido; `undefined` = recusado. */
function normalizarCampo(
  campo: CampoEditavel,
  bruto: unknown,
): { valor: string | null } | { erro: RecusaDeCampo["motivo"] } {
  if (bruto !== null && typeof bruto !== "string") return { erro: "invalido" };
  const limite = CAMPOS_EDITAVEIS[campo].maximo;
  switch (campo) {
    case "emailPessoal": {
      const v = normalizarEmailPessoal(bruto);
      if (v === null) return { valor: null };
      if (typeof v !== "string" || !EMAIL_FORMA.test(v)) {
        return { erro: "invalido" };
      }
      return v.length > limite ? { erro: "longo_demais" } : { valor: v };
    }
    case "celular":
    case "contatoEmergenciaTelefone": {
      const v = normalizarTelefone(bruto);
      if (v === null) return { valor: null };
      return typeof v === "string" && TELEFONE_NORMALIZADO.test(v)
        ? { valor: v }
        : { erro: "invalido" };
    }
    case "genero": {
      if (bruto === null || bruto === "") return { valor: null };
      return (GENEROS as readonly string[]).includes(bruto as string)
        ? { valor: bruto as string }
        : { erro: "invalido" };
    }
    case "estadoCivil": {
      if (bruto === null || bruto === "") return { valor: null };
      return (ESTADOS_CIVIS as readonly string[]).includes(bruto as string)
        ? { valor: bruto as string }
        : { erro: "invalido" };
    }
    case "cep": {
      if (bruto === null || (bruto as string).trim() === "") {
        return { valor: null };
      }
      const digitos = (bruto as string).replace(/[.\-\s]/g, "");
      return /^\d{8}$/.test(digitos)
        ? { valor: digitos }
        : { erro: "invalido" };
    }
    case "estado": {
      if (bruto === null || (bruto as string).trim() === "") {
        return { valor: null };
      }
      const uf = (bruto as string).trim().toUpperCase();
      return (UFS as readonly string[]).includes(uf)
        ? { valor: uf }
        : { erro: "invalido" };
    }
    default: {
      const v = normalizarTextoPessoal(bruto);
      if (v === null) return { valor: null };
      if (typeof v !== "string" || !SEM_CONTROLE.test(v)) {
        return { erro: "invalido" };
      }
      return v.length > limite ? { erro: "longo_demais" } : { valor: v };
    }
  }
}

/**
 * Confere o pedido de alteração contra os valores atuais: só campos da
 * lista, normalizados como o cadastro grava; o que não muda fica de fora.
 * Nada mudou = recusa `sem_alteracao`.
 */
export function conferirMudancas(
  pedido: Readonly<Record<string, unknown>>,
  atuais: Readonly<ValoresEditaveis>,
): { mudancas: Mudancas; recusas: RecusaDeCampo[] } {
  const recusas: RecusaDeCampo[] = [];
  const mudancas: Mudancas = {};
  for (const [campo, bruto] of Object.entries(pedido)) {
    if (!Object.prototype.hasOwnProperty.call(CAMPOS_EDITAVEIS, campo)) {
      recusas.push({ campo, motivo: "nao_editavel" });
      continue;
    }
    const chave = campo as CampoEditavel;
    const r = normalizarCampo(chave, bruto);
    if ("erro" in r) {
      recusas.push({ campo, motivo: r.erro });
      continue;
    }
    const de = atuais[chave] ?? null;
    if (r.valor !== de) mudancas[chave] = { de, para: r.valor };
  }
  if (recusas.length === 0 && Object.keys(mudancas).length === 0) {
    recusas.push({ campo: "mudancas", motivo: "sem_alteracao" });
  }
  return { mudancas, recusas };
}

// ---------------------------------------------------------------- ausências

/**
 * A regra da empresa: o colaborador pede, o gestor decide, o RH executa. Com
 * gestor direto no contrato, o pedido nasce aguardando o gestor; sem ele,
 * vai direto ao RH.
 */
export function statusInicialDoPedido(
  gestorDiretoId: string | null,
  colaboradorId: string,
): "aguardando_gestor" | "aguardando_rh" {
  return gestorDiretoId !== null && gestorDiretoId !== colaboradorId
    ? "aguardando_gestor"
    : "aguardando_rh";
}

/** D5 — o que a pessoa pode pedir pelo Portal (o RH registra os demais). */
export const TIPOS_DO_PORTAL = [
  "ferias",
  "day_off",
  "licenca_medica",
  "falta_justificada",
  "home_office",
  "licenca_maternidade",
  "licenca_paternidade",
  "folga_compensatoria",
] as const;

export type TipoDoPortal = (typeof TIPOS_DO_PORTAL)[number];

/** Quem registra depois do fato (atestado, falta) pode olhar para trás. */
export const TIPOS_RETROATIVOS: readonly TipoDoPortal[] = [
  "licenca_medica",
  "falta_justificada",
];

/** Até quantos dias para trás um pedido retroativo é aceito. */
export const DIAS_RETROATIVOS = 30;

export const OBSERVACAO_MAXIMA = 500;

export type BloqueioDoPedido =
  | { regra: "tipo_nao_permitido" }
  | { regra: "inicio_no_passado" }
  | { regra: "retroativo_demais"; limite: number }
  | { regra: "observacao_longa"; maximo: number }
  | { regra: "clt"; aviso: AvisoClt }
  | { regra: "politica"; violacao: ViolacaoDaPolitica };

/**
 * O que impede o envio do pedido pelo Portal. Na tela e no servidor, a mesma
 * conta: o RH registra fora da política com motivo; a pessoa, não.
 *
 * - Férias, day off e home office começam DEPOIS de hoje; licença médica e
 *   falta justificada podem ser de até 30 dias atrás.
 * - Regras da CLT para as férias (fracionamento e início antes do descanso)
 *   bloqueiam; "pagamento em dobro" é só aviso (a conta é da empresa).
 * - Toda regra da política de férias da pessoa bloqueia.
 */
export function bloqueiosDoPedido(entrada: {
  tipo: string;
  hoje: Dia;
  inicio: Dia;
  observacao?: string | null;
  avisosClt: readonly AvisoClt[];
  violacoes: readonly ViolacaoDaPolitica[];
}): BloqueioDoPedido[] {
  const b: BloqueioDoPedido[] = [];
  if (!(TIPOS_DO_PORTAL as readonly string[]).includes(entrada.tipo)) {
    return [{ regra: "tipo_nao_permitido" }];
  }
  const tipo = entrada.tipo as TipoDoPortal;
  if (TIPOS_RETROATIVOS.includes(tipo)) {
    if (entrada.inicio < somarDias(entrada.hoje, -DIAS_RETROATIVOS)) {
      b.push({ regra: "retroativo_demais", limite: DIAS_RETROATIVOS });
    }
  } else if (entrada.inicio <= entrada.hoje) {
    b.push({ regra: "inicio_no_passado" });
  }
  if ((entrada.observacao ?? "").length > OBSERVACAO_MAXIMA) {
    b.push({ regra: "observacao_longa", maximo: OBSERVACAO_MAXIMA });
  }
  if (tipo === "ferias") {
    for (const aviso of entrada.avisosClt) {
      if (aviso.regra !== "pagamento_em_dobro") b.push({ regra: "clt", aviso });
    }
    for (const violacao of entrada.violacoes) {
      b.push({ regra: "politica", violacao });
    }
  }
  return b;
}
