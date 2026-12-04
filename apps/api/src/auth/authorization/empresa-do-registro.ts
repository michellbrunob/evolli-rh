import type { PrismaService } from "../../database/prisma.service";

/**
 * T221 — a empresa do próprio registro, para a escrita do `master_tecnico`
 * sem empresa ativa: em vez de responder 404 (sem escopo), a escrita acontece
 * na empresa a que o registro pertence. Lê só os parâmetros da rota (e o
 * `empresaId` do corpo, quando a rota cria algo numa empresa). `null` quando
 * não há registro ou ele é ambíguo (pessoa com vínculo em mais de uma
 * empresa) — então os serviços seguem a regra de sempre (sem empresa).
 */

type Busca = (
  prisma: PrismaService,
  id: string,
) => Promise<{ empresaId: string } | null>;

const POR_PARAMETRO: readonly [string, Busca][] = [
  // T229 — Recrutamento.
  [
    "candidaturaId",
    (p, id) =>
      p.candidatura.findUnique({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "talentoId",
    (p, id) =>
      p.talento.findUnique({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "vagaId",
    (p, id) =>
      p.vaga.findUnique({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "reuniaoId",
    (p, id) =>
      p.reuniao1a1.findUnique({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "pdiId",
    (p, id) => p.pdi.findUnique({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "pesquisaId",
    (p, id) =>
      p.pesquisa.findFirst({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "beneficioId",
    (p, id) =>
      p.beneficio.findFirst({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "ausenciaId",
    (p, id) =>
      p.ausencia.findFirst({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "vinculoId",
    (p, id) =>
      p.vinculoFuncional.findFirst({
        where: { id },
        select: { empresaId: true },
      }),
  ],
  [
    "pontoId",
    (p, id) =>
      p.eventoPonto.findFirst({ where: { id }, select: { empresaId: true } }),
  ],
  [
    "politicaId",
    (p, id) =>
      p.politicaFerias.findFirst({
        where: { id },
        select: { empresaId: true },
      }),
  ],
  [
    "movimentacaoId",
    (p, id) =>
      p.movimentacaoFuncional.findFirst({
        where: { id },
        select: { empresaId: true },
      }),
  ],
  [
    "solicitacaoId",
    (p, id) =>
      p.solicitacaoPessoa.findFirst({
        where: { id },
        select: { empresaId: true },
      }),
  ],
  [
    "escalaId",
    (p, id) =>
      p.escalaColaborador.findFirst({
        where: { id },
        select: { empresaId: true },
      }),
  ],
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A empresa do colaborador: a única com vínculo (ativo primeiro). */
async function empresaDoColaborador(
  prisma: PrismaService,
  colaboradorId: string,
): Promise<string | null> {
  const vinculos = await prisma.vinculoFuncional.findMany({
    where: { colaboradorId },
    select: { empresaId: true, situacao: true },
  });
  const ativas = [
    ...new Set(
      vinculos
        .filter((v) => v.situacao === "ativo" || v.situacao === "previsto")
        .map((v) => v.empresaId),
    ),
  ];
  if (ativas.length === 1) return ativas[0]!;
  const todas = [...new Set(vinculos.map((v) => v.empresaId))];
  return todas.length === 1 ? todas[0]! : null;
}

export async function empresaDoRegistro(
  prisma: PrismaService,
  params: Readonly<Record<string, unknown>>,
  corpo: unknown,
): Promise<string | null> {
  for (const [nome, buscar] of POR_PARAMETRO) {
    const id = params[nome];
    if (typeof id === "string" && UUID.test(id)) {
      const r = await buscar(prisma, id);
      if (r) return r.empresaId;
    }
  }
  const colaboradorId = params.colaboradorId;
  if (typeof colaboradorId === "string" && UUID.test(colaboradorId)) {
    return empresaDoColaborador(prisma, colaboradorId);
  }
  const doCorpo =
    corpo && typeof corpo === "object"
      ? (corpo as { empresaId?: unknown; vinculoId?: unknown })
      : {};
  // A marcação de ponto (e outras escritas por vínculo) leva o vínculo no corpo.
  if (typeof doCorpo.vinculoId === "string" && UUID.test(doCorpo.vinculoId)) {
    const v = await prisma.vinculoFuncional.findFirst({
      where: { id: doCorpo.vinculoId },
      select: { empresaId: true },
    });
    if (v) return v.empresaId;
  }
  const empresaDoCorpo = doCorpo.empresaId;
  if (typeof empresaDoCorpo === "string" && UUID.test(empresaDoCorpo)) {
    const e = await prisma.empresa.findUnique({
      where: { id: empresaDoCorpo },
      select: { id: true },
    });
    return e?.id ?? null;
  }
  return null;
}
