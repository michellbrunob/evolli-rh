/**
 * T224 (paridade) — regras puras dos pedidos do Portal que viram registro
 * depois da aprovação do RH: conta bancária, formação acadêmica, dependente
 * e troca na escala. Sem banco e sem rede.
 *
 * Cada conferência devolve o valor normalizado ou as recusas por campo
 * (nome do campo e motivo, nunca o valor).
 */
import {
  conferirDependente,
  type DependenteInformado,
} from "../pessoas/beneficios/dependentes.service";
import type { RecusaDeCampo } from "./regras-portal";
import { totalDePerguntas } from "../pesquisas/estrutura-pesquisa";
import { minutosDaPesquisa } from "../pesquisas/regras-pesquisa";
import type { Modelo, Secao } from "../pesquisas/pesquisas.types";
import { SEM_CONTROLE } from "../pessoas/dados-pessoais/normalizacao-dados-pessoais.util";

export const TIPOS_DE_PEDIDO = [
  "dependente",
  "conta_bancaria",
  "formacao",
  "troca_escala",
] as const;

export type TipoDePedido = (typeof TIPOS_DE_PEDIDO)[number];

export type Recusa = { campo: string; motivo: RecusaDeCampo["motivo"] };

const DIA = /^\d{4}-\d{2}-\d{2}$/;

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
}

function diaValido(v: string): boolean {
  if (!DIA.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

// ---------------------------------------------------------------- conta

export const TIPOS_DE_CONTA = [
  "corrente",
  "poupanca",
  "salario",
  "pagamento",
] as const;

export interface ContaInformada {
  banco: string;
  tipo: (typeof TIPOS_DE_CONTA)[number];
  agencia: string;
  conta: string;
  pix: string | null;
  principal: boolean;
}

export function conferirConta(e: Record<string, unknown>): {
  valor: ContaInformada | null;
  recusas: Recusa[];
} {
  const recusas: Recusa[] = [];
  const banco = texto(e.banco);
  const tipo = texto(e.tipo);
  const agencia = texto(e.agencia).replace(/\s/g, "");
  const conta = texto(e.conta).replace(/\s/g, "");
  const pix = texto(e.pix);
  if (!banco) recusas.push({ campo: "banco", motivo: "obrigatorio" });
  else if (banco.length > 80 || !SEM_CONTROLE.test(banco))
    recusas.push({ campo: "banco", motivo: "invalido" });
  if (!(TIPOS_DE_CONTA as readonly string[]).includes(tipo))
    recusas.push({ campo: "tipo", motivo: tipo ? "invalido" : "obrigatorio" });
  if (!agencia) recusas.push({ campo: "agencia", motivo: "obrigatorio" });
  else if (!/^\d{1,6}(-[\dXx])?$/.test(agencia))
    recusas.push({ campo: "agencia", motivo: "invalido" });
  if (!conta) recusas.push({ campo: "conta", motivo: "obrigatorio" });
  else if (!/^\d{1,15}-?[\dXx]$/.test(conta))
    recusas.push({ campo: "conta", motivo: "invalido" });
  if (pix && (pix.length > 140 || !SEM_CONTROLE.test(pix)))
    recusas.push({ campo: "pix", motivo: "invalido" });
  if (recusas.length > 0) return { valor: null, recusas };
  return {
    valor: {
      banco,
      tipo: tipo as ContaInformada["tipo"],
      agencia,
      conta,
      pix: pix || null,
      principal: e.principal !== false,
    },
    recusas,
  };
}

// ---------------------------------------------------------------- formação

export const TIPOS_DE_FORMACAO = [
  "graduacao",
  "pos",
  "mba",
  "mestrado",
  "doutorado",
  "tecnico",
  "tecnologo",
  "ensino_medio",
  "curso_livre",
  "certificacao",
  "outro",
] as const;

export interface FormacaoInformada {
  tipo: (typeof TIPOS_DE_FORMACAO)[number];
  instituicao: string;
  curso: string;
  cargaHoraria: number | null;
  inicio: string | null;
  conclusao: string | null;
}

export function conferirFormacao(e: Record<string, unknown>): {
  valor: FormacaoInformada | null;
  recusas: Recusa[];
} {
  const recusas: Recusa[] = [];
  const tipo = texto(e.tipo);
  const instituicao = texto(e.instituicao);
  const curso = texto(e.curso);
  const inicio = texto(e.inicio);
  const conclusao = texto(e.conclusao);
  const carga = e.cargaHoraria;
  if (!(TIPOS_DE_FORMACAO as readonly string[]).includes(tipo))
    recusas.push({ campo: "tipo", motivo: tipo ? "invalido" : "obrigatorio" });
  for (const [campo, v] of [
    ["instituicao", instituicao],
    ["curso", curso],
  ] as const) {
    if (!v) recusas.push({ campo, motivo: "obrigatorio" });
    else if (v.length > 160 || !SEM_CONTROLE.test(v))
      recusas.push({ campo, motivo: "invalido" });
  }
  let cargaHoraria: number | null = null;
  if (carga !== undefined && carga !== null && carga !== "") {
    const n = Number(carga);
    if (!Number.isInteger(n) || n < 1 || n > 20000)
      recusas.push({ campo: "cargaHoraria", motivo: "invalido" });
    else cargaHoraria = n;
  }
  if (inicio && !diaValido(inicio))
    recusas.push({ campo: "inicio", motivo: "invalido" });
  if (conclusao && !diaValido(conclusao))
    recusas.push({ campo: "conclusao", motivo: "invalido" });
  if (
    inicio &&
    conclusao &&
    diaValido(inicio) &&
    diaValido(conclusao) &&
    conclusao < inicio
  )
    recusas.push({ campo: "conclusao", motivo: "invalido" });
  if (recusas.length > 0) return { valor: null, recusas };
  return {
    valor: {
      tipo: tipo as FormacaoInformada["tipo"],
      instituicao,
      curso,
      cargaHoraria,
      inicio: inicio || null,
      conclusao: conclusao || null,
    },
    recusas,
  };
}

// ---------------------------------------------------------------- dependente

/** O mesmo conferidor do cadastro do RH (nome, parentesco, CPF...). */
export function conferirDependenteDoPortal(e: Record<string, unknown>): {
  valor: Record<string, unknown> | null;
  recusas: Recusa[];
} {
  const { erros, dados } = conferirDependente(
    e as unknown as DependenteInformado,
  );
  const recusas: Recusa[] = erros.map((x) => ({
    campo: x.campo,
    // Nascimento no futuro tem mensagem própria.
    motivo:
      x.motivo === "obrigatorio"
        ? "obrigatorio"
        : x.motivo === "futura"
          ? "futura"
          : "invalido",
  }));
  // Nascimento é obrigatório no pedido do Portal (o RH confere a idade).
  if (dados && !dados.dataNascimento) {
    recusas.push({ campo: "dataNascimento", motivo: "obrigatorio" });
  }
  return recusas.length > 0 || !dados
    ? { valor: null, recusas }
    : { valor: dados as unknown as Record<string, unknown>, recusas };
}

// ---------------------------------------------------------------- troca

export interface TrocaInformada {
  tipo: "turno" | "folga";
  dia: string;
  diaDesejado: string | null;
  mensagem: string;
}

/** "Pedir troca": de turno ou de folga, num dia a partir de amanhã. */
export function conferirTroca(
  e: Record<string, unknown>,
  hoje: string,
): { valor: TrocaInformada | null; recusas: Recusa[] } {
  const recusas: Recusa[] = [];
  const tipo = texto(e.tipo);
  const dia = texto(e.dia);
  const diaDesejado = texto(e.diaDesejado);
  const mensagem = texto(e.mensagem);
  if (tipo !== "turno" && tipo !== "folga")
    recusas.push({ campo: "tipo", motivo: tipo ? "invalido" : "obrigatorio" });
  if (!dia) recusas.push({ campo: "dia", motivo: "obrigatorio" });
  else if (!diaValido(dia) || dia <= hoje)
    recusas.push({ campo: "dia", motivo: "invalido" });
  if (diaDesejado && (!diaValido(diaDesejado) || diaDesejado <= hoje))
    recusas.push({ campo: "diaDesejado", motivo: "invalido" });
  if (!mensagem) recusas.push({ campo: "mensagem", motivo: "obrigatorio" });
  else if (mensagem.length > 500 || !SEM_CONTROLE.test(mensagem))
    recusas.push({ campo: "mensagem", motivo: "longo_demais" });
  if (recusas.length > 0) return { valor: null, recusas };
  return {
    valor: {
      tipo: tipo as TrocaInformada["tipo"],
      dia,
      diaDesejado: diaDesejado || null,
      mensagem,
    },
    recusas,
  };
}

/** Com gestor direto, a troca vai primeiro ao gestor; sem ele, ao RH. */
export function situacaoInicialDoPedido(
  tipo: TipoDePedido,
  gestorDiretoId: string | null,
  colaboradorId: string,
): "aguardando_gestor" | "pendente" {
  return tipo === "troca_escala" &&
    gestorDiretoId !== null &&
    gestorDiretoId !== colaboradorId
    ? "aguardando_gestor"
    : "pendente";
}

/**
 * Perguntas e tempo estimado de uma pesquisa no Portal: a mesma conta da
 * página pública de resposta (`totalDePerguntas` + `minutosDaPesquisa`),
 * para o cartão da lista e a introdução dizerem o mesmo número.
 */
export function tempoDaPesquisaNoPortal(
  modelo: string | null,
  secoes: unknown,
): { perguntas: number; minutos: number } {
  const lista = Array.isArray(secoes)
    ? (secoes as Secao[]).filter((s) => Array.isArray(s?.perguntas))
    : [];
  const perguntas = totalDePerguntas(lista);
  return {
    perguntas,
    minutos: minutosDaPesquisa(
      (modelo ?? "personalizada") as Modelo,
      perguntas,
    ),
  };
}
