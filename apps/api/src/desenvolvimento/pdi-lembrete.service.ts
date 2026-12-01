import { ConflictException, Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import {
  destinatariosDosColaboradores,
  primeiroNome,
} from "../email/destinatarios";
import { FilaDeEmail } from "../email/fila-de-email.service";
import { montarEmail } from "../email/modelo-email";
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import { PdiAcessoService } from "./pdi-acesso.service";
import { PdiService } from "./pdi.service";

export interface ResultadoDoLembrete {
  enfileirados: number;
  semEmail: number;
  bloqueados: number;
}

/** Quem recebe o lembrete manual, pelas escolhas gravadas no PDI (D9). */
export function destinatariosDoLembrete(pdi: {
  colaboradorId: string;
  gestorResponsavelId: string | null;
  lembreteColaborador: boolean;
  lembreteGestor: boolean;
}): { colaboradorId: string; papel: "colaborador" | "gestor" }[] {
  return [
    ...(pdi.lembreteColaborador
      ? [{ colaboradorId: pdi.colaboradorId, papel: "colaborador" as const }]
      : []),
    ...(pdi.lembreteGestor && pdi.gestorResponsavelId
      ? [
          {
            colaboradorId: pdi.gestorResponsavelId,
            papel: "gestor" as const,
          },
        ]
      : []),
  ];
}

/**
 * T221 — R-10: o lembrete do PDI por e-mail (individual; o "em massa" da
 * lista chama um por PDI). Só PDI em andamento. Vai para o colaborador e o
 * gestor responsável, conforme as escolhas gravadas no PDI; o RH é quem
 * envia. Na trilha, só o id do PDI.
 */
@Injectable()
export class PdiLembreteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdis: PdiService,
    private readonly acessos: PdiAcessoService,
    private readonly fila: FilaDeEmail,
    private readonly auditoria: PessoasAuditoriaService,
  ) {}

  async enviar(
    id: string,
    ctx: PessoasAuditContext,
  ): Promise<ResultadoDoLembrete> {
    const acesso = await this.acessos.acesso(ctx);
    const pdi = await this.pdis.pdiVisivel(this.prisma, id, acesso, ctx);
    if (pdi.estado !== "em_andamento" || pdi.arquivadoEm !== null) {
      throw new ConflictException();
    }
    const alvos = destinatariosDoLembrete(pdi);
    const [destinos, empresa] = await Promise.all([
      destinatariosDosColaboradores(
        this.prisma,
        pdi.empresaId,
        alvos.map((a) => a.colaboradorId),
      ),
      this.prisma.empresa.findUnique({
        where: { id: pdi.empresaId },
        select: { nome: true },
      }),
    ]);
    const titulo = pdi.titulo?.trim() || "Plano de desenvolvimento";
    const r: ResultadoDoLembrete = {
      enfileirados: 0,
      semEmail: 0,
      bloqueados: 0,
    };
    for (const alvo of alvos) {
      const pessoa = destinos.get(alvo.colaboradorId);
      if (!pessoa) {
        r.semEmail += 1;
        continue;
      }
      const doColaborador = alvo.papel === "colaborador";
      const e = await this.fila.enfileirar({
        categoria: "lembrete",
        destinatario: pessoa.email,
        empresaId: pdi.empresaId,
        assunto: `Lembrete do PDI: ${titulo}`,
        conteudo: montarEmail({
          empresa: empresa?.nome ?? "Evolli",
          titulo: `Lembrete do PDI "${titulo}"`,
          paragrafos: [
            `Olá, ${primeiroNome(pessoa.nome)}.`,
            doColaborador
              ? `Este é um lembrete do seu plano de desenvolvimento "${titulo}". Confira as próximas entregas e a próxima conversa com o seu gestor.`
              : `Este é um lembrete do plano de desenvolvimento "${titulo}" de ${pdi.colaborador.nome}, que você acompanha. Confira as entregas e a próxima conversa.`,
          ],
          acao: { rotulo: "Abrir o Evolli", caminho: "#/" },
        }),
      });
      if (!e) r.semEmail += 1;
      else if (e.situacao === "bloqueado_teste") r.bloqueados += 1;
      else r.enfileirados += 1;
    }
    if (r.enfileirados + r.bloqueados > 0) {
      await this.prisma.$transaction((tx) =>
        this.auditoria.registrarMutacao(
          tx,
          ctx,
          "desenvolvimento_pdi_lembrete_enviado",
          "pdi",
          pdi.id,
          pdi.empresaId,
        ),
      );
    }
    return r;
  }
}
