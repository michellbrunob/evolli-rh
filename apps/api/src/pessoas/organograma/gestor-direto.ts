import { Prisma } from "@prisma/client";
import { semDesativacaoVigente } from "../colaborador/desativacao";
import { escolherVinculoPrincipal } from "../colaborador/vinculo-principal";

/**
 * T230 — regras do gestor direto (o campo do contrato do vínculo principal,
 * `contrato_vinculo.gestor_direto_colaborador_id`), que é a hierarquia do
 * organograma. Valem no organograma, em Dados profissionais e na admissão.
 */

/** Quem é gestor de quem: id do colaborador → id do gestor (ou `null`). */
export type MapaDeGestores = ReadonlyMap<string, string | null>;

/**
 * Verdadeiro quando dar a `colaboradorId` o gestor `gestorId` fecharia um
 * ciclo: subindo pela cadeia de gestores a partir de `gestorId`, chega-se a
 * `colaboradorId` (A gestor de B e B gestor de A, em qualquer profundidade).
 * A própria pessoa como gestora também é ciclo. Um ciclo já gravado no mapa
 * não trava a busca.
 */
export function formariaCiclo(
  gestores: MapaDeGestores,
  colaboradorId: string,
  gestorId: string,
): boolean {
  const vistos = new Set<string>();
  let atual: string | null = gestorId;
  while (atual !== null && !vistos.has(atual)) {
    if (atual === colaboradorId) return true;
    vistos.add(atual);
    atual = gestores.get(atual) ?? null;
  }
  return false;
}

/** Os subordinados diretos e indiretos de `colaboradorId`. */
export function subordinadosDe(
  gestores: MapaDeGestores,
  colaboradorId: string,
): Set<string> {
  const filhos = new Map<string, string[]>();
  for (const [pessoa, gestor] of gestores) {
    if (gestor === null) continue;
    const lista = filhos.get(gestor) ?? [];
    lista.push(pessoa);
    filhos.set(gestor, lista);
  }
  const resultado = new Set<string>();
  const pilha = [...(filhos.get(colaboradorId) ?? [])];
  while (pilha.length > 0) {
    const pessoa = pilha.pop()!;
    if (resultado.has(pessoa) || pessoa === colaboradorId) continue;
    resultado.add(pessoa);
    pilha.push(...(filhos.get(pessoa) ?? []));
  }
  return resultado;
}

/**
 * O gestor gravado no contrato do vínculo PRINCIPAL de cada pessoa com
 * vínculo na empresa (qualquer situação: um ciclo também se fecha por quem
 * saiu e pode voltar).
 */
export async function carregarMapaDeGestores(
  tx: Prisma.TransactionClient,
  empresaId: string,
): Promise<Map<string, string | null>> {
  const vinculos = await tx.vinculoFuncional.findMany({
    where: { empresaId },
    select: {
      colaboradorId: true,
      situacao: true,
      dataAdmissao: true,
      matricula: true,
      contrato: { select: { gestorDiretoColaboradorId: true } },
    },
  });
  const porPessoa = new Map<string, typeof vinculos>();
  for (const v of vinculos) {
    const lista = porPessoa.get(v.colaboradorId) ?? [];
    lista.push(v);
    porPessoa.set(v.colaboradorId, lista);
  }
  const mapa = new Map<string, string | null>();
  for (const [pessoa, lista] of porPessoa) {
    const principal = escolherVinculoPrincipal(lista);
    mapa.set(pessoa, principal?.contrato?.gestorDiretoColaboradorId ?? null);
  }
  return mapa;
}

/** A pessoa tem vínculo ATIVO na empresa e não está desativada nela. */
export async function estaAtivaNaEmpresa(
  tx: Prisma.TransactionClient,
  colaboradorId: string,
  empresaId: string,
): Promise<boolean> {
  const achado = await tx.colaborador.findFirst({
    where: {
      id: colaboradorId,
      vinculos: { some: { empresaId, situacao: "ativo" } },
      ...semDesativacaoVigente(empresaId),
    },
    select: { id: true },
  });
  return achado !== null;
}

/**
 * Pode ser gestor: vínculo ativo ou em admissão (previsto) na empresa — ou
 * seja, não desligado — e sem desativação nela.
 */
export async function podeSerGestorNaEmpresa(
  tx: Prisma.TransactionClient,
  colaboradorId: string,
  empresaId: string,
): Promise<boolean> {
  const achado = await tx.colaborador.findFirst({
    where: {
      id: colaboradorId,
      vinculos: {
        some: { empresaId, situacao: { in: ["ativo", "previsto"] } },
      },
      ...semDesativacaoVigente(empresaId),
    },
    select: { id: true },
  });
  return achado !== null;
}

/** Por que o gestor é recusado (`null` = aceito). */
export type RecusaDoGestor = "indisponivel" | "ciclo";

/**
 * T230 — a regra do gestor direto: não pode ser a própria pessoa; não pode
 * estar desligado nem desativado na empresa (inexistente e de outra empresa
 * respondem igual, `indisponivel`); e não pode fechar ciclo. Chamar dentro
 * da transação que grava, depois de `travarHierarquia`.
 */
export async function validarGestorDireto(
  tx: Prisma.TransactionClient,
  alvo: { empresaId: string; colaboradorId: string; gestorId: string },
): Promise<RecusaDoGestor | null> {
  if (alvo.gestorId === alvo.colaboradorId) return "indisponivel";
  if (!(await podeSerGestorNaEmpresa(tx, alvo.gestorId, alvo.empresaId))) {
    return "indisponivel";
  }
  const mapa = await carregarMapaDeGestores(tx, alvo.empresaId);
  return formariaCiclo(mapa, alvo.colaboradorId, alvo.gestorId)
    ? "ciclo"
    : null;
}

/**
 * Serializa as mudanças de hierarquia da empresa: duas trocas simultâneas
 * (A→B e B→A) não fecham um ciclo que nenhuma das duas veria sozinha.
 */
export async function travarHierarquia(
  tx: Prisma.TransactionClient,
  empresaId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`organograma:${empresaId}`}))`;
}
