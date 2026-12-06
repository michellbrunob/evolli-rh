import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import { ORIGEM_DO_EMAIL } from "./emails-recrutamento";
import {
  calcularIndicadores,
  periodoValido,
  type EtapaDoFunil,
} from "./indicadores-recrutamento";
import { RecusaDoRecrutamentoException } from "./recusa-do-recrutamento";
import { nomeDoMotivoPadrao } from "./regras-recrutamento";
import { ATIVA, VagasService } from "./vagas.service";

const DIA_MS = 86_400_000;
/** O e-mail de retorno conta quando entrou na fila e não falhou. */
const RETORNO_VALIDO = ["pendente", "enviando", "enviado"];

/**
 * T231 — R-18: indicadores da vaga (D-26, D-27) e a planilha de candidatos
 * (D-28). Só vagas publicadas ou encerradas; pessoas excluídas a pedido
 * nunca contam (D-15).
 */
@Injectable()
export class IndicadoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vagas: VagasService,
    private readonly auditoria: AuditoriaDoRecrutamento,
  ) {}

  async indicadores(vagaId: string, periodoBruto: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const v = await this.vagas.daEmpresa(vagaId, empresaId);
    if (v.situacao === "rascunho") {
      throw new RecusaDoRecrutamentoException("transicao_invalida");
    }
    const [cands, outras] = await Promise.all([
      this.prisma.candidatura.findMany({
        where: { vagaId, empresaId, ...ATIVA },
        select: {
          id: true,
          nome: true,
          sobrenome: true,
          criadoEm: true,
          etapa: true,
          etapaDesde: true,
          experiencia: true,
          reprovadaEm: true,
          etapaAntesDaReprovacao: true,
          motivoReprovacao: true,
          comentarioReprovacao: true,
          colaboradorId: true,
          motivoProprio: { select: { nome: true } },
          eventos: {
            select: {
              tipo: true,
              etapaDe: true,
              etapaPara: true,
              criadoEm: true,
            },
          },
        },
      }),
      this.prisma.vaga.findMany({
        where: {
          empresaId,
          id: { not: vagaId },
          primeiraContratacaoEm: {
            gte: new Date(Date.now() - 365 * DIA_MS),
          },
        },
        select: { area: true, publicadaEm: true, primeiraContratacaoEm: true },
      }),
    ]);
    const reprovadas = cands
      .filter((c) => c.etapa === "reprovados")
      .map((c) => c.id);
    const avisados =
      reprovadas.length === 0
        ? []
        : await this.prisma.emailEnvio.findMany({
            where: {
              origem: ORIGEM_DO_EMAIL.reprovacao,
              origemId: { in: reprovadas },
              situacao: { in: RETORNO_VALIDO },
            },
            select: { origemId: true },
          });
    return calcularIndicadores({
      vaga: {
        situacao: v.situacao,
        area: v.area,
        publicadaEm: v.publicadaEm,
        encerradaEm: v.encerradaEm,
        metaDias: v.metaDias,
      },
      candidaturas: cands.map((c) => ({
        id: c.id,
        nome: c.nome,
        sobrenome: c.sobrenome,
        criadoEm: c.criadoEm,
        etapa: c.etapa as EtapaDoFunil,
        etapaDesde: c.etapaDesde,
        experiencia: c.experiencia,
        reprovadaEm: c.reprovadaEm,
        etapaAntesDaReprovacao: c.etapaAntesDaReprovacao as EtapaDoFunil | null,
        motivoNome:
          c.motivoProprio?.nome ??
          (c.motivoReprovacao ? nomeDoMotivoPadrao(c.motivoReprovacao) : null),
        comentarioReprovacao: c.comentarioReprovacao,
        colaboradorId: c.colaboradorId,
        eventos: c.eventos.map((e) => ({
          tipo: e.tipo,
          etapaDe: e.etapaDe as EtapaDoFunil | null,
          etapaPara: e.etapaPara as EtapaDoFunil | null,
          criadoEm: e.criadoEm,
        })),
      })),
      avisadosDaReprovacao: new Set(
        avisados.map((a) => a.origemId).filter((i): i is string => !!i),
      ),
      outrasVagas: outras,
      periodo: periodoValido(periodoBruto),
      agora: new Date(),
    });
  }

  /**
   * D-28: a planilha de candidatos da vaga. Só o necessário ao processo —
   * nunca CPF, CEP, bairro, mensagem ou comentário interno. A trilha leva só
   * o id da vaga.
   */
  async exportarCandidatos(vagaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const v = await this.vagas.daEmpresa(vagaId, empresaId);
    const cands = await this.prisma.candidatura.findMany({
      where: { vagaId, empresaId, ...ATIVA },
      orderBy: { criadoEm: "asc" },
      select: {
        nome: true,
        sobrenome: true,
        email: true,
        telefone: true,
        cidade: true,
        uf: true,
        etapa: true,
        etapaDesde: true,
        criadoEm: true,
        origem: true,
        experiencia: true,
        motivoReprovacao: true,
        reprovadaEm: true,
        colaboradorId: true,
        motivoProprio: { select: { nome: true } },
      },
    });
    await this.auditoria.registrarLeitura(
      ctx,
      "recrutamento_candidatos_exportados",
      "recrutamento_vaga",
      v.id,
      empresaId,
    );
    return {
      vaga: { titulo: v.titulo },
      candidatos: cands.map(
        ({ motivoProprio, motivoReprovacao, colaboradorId, ...c }) => ({
          ...c,
          motivo:
            motivoProprio?.nome ??
            (motivoReprovacao ? nomeDoMotivoPadrao(motivoReprovacao) : null),
          contratado: colaboradorId !== null,
        }),
      ),
    };
  }
}
