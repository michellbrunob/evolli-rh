import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { FilaDeEmail } from "../email/fila-de-email.service";
import {
  emailDoCandidato,
  ORIGEM_DO_EMAIL,
  type TipoDeEmailDoCandidato,
} from "./emails-recrutamento";
import { primeiroNome } from "./regras-recrutamento";

export interface CandidaturaParaAvisar {
  readonly id: string;
  readonly nome: string;
  readonly email: string;
}

export type SituacaoDoAviso =
  | "pendente"
  | "enviando"
  | "enviado"
  | "falhou"
  | "bloqueado_teste"
  | "expirado";

/**
 * T229 — R-27/D-16: põe na fila os e-mails ao candidato. Pedido único por
 * candidatura e tipo (`origem` + id da candidatura): repetir a ação nunca
 * manda o mesmo e-mail duas vezes. Roda DEPOIS da transação da ação; falha
 * na fila só é registrada (a ação do RH já aconteceu).
 */
@Injectable()
export class AvisosAoCandidato {
  private readonly logger = new Logger("AvisosAoCandidato");

  constructor(
    private readonly prisma: PrismaService,
    private readonly fila: FilaDeEmail,
  ) {}

  async avisar(
    tipo: TipoDeEmailDoCandidato,
    empresaId: string,
    vagaTitulo: string,
    candidaturas: readonly CandidaturaParaAvisar[],
  ): Promise<number> {
    if (candidaturas.length === 0) return 0;
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { nome: true },
    });
    let naFila = 0;
    for (const c of candidaturas) {
      const { assunto, conteudo } = emailDoCandidato(tipo, {
        primeiroNome: primeiroNome(c.nome),
        vaga: vagaTitulo,
        empresa: empresa?.nome ?? "empresa",
      });
      try {
        const r = await this.fila.enfileirar({
          categoria: "aviso",
          destinatario: c.email,
          assunto,
          conteudo,
          empresaId,
          origem: ORIGEM_DO_EMAIL[tipo],
          origemId: c.id,
          unico: true,
        });
        if (r) naFila += 1;
      } catch {
        this.logger.warn(`Aviso ${tipo} da candidatura ${c.id} não entrou.`);
      }
    }
    return naFila;
  }

  /** A situação dos e-mails de uma candidatura, para a ficha. */
  async situacoes(
    candidaturaId: string,
  ): Promise<
    { tipo: TipoDeEmailDoCandidato; situacao: SituacaoDoAviso; em: Date }[]
  > {
    const tipoDaOrigem = new Map(
      Object.entries(ORIGEM_DO_EMAIL).map(([t, o]) => [o, t]),
    );
    const linhas = await this.prisma.emailEnvio.findMany({
      where: {
        origemId: candidaturaId,
        origem: { in: Object.values(ORIGEM_DO_EMAIL) },
      },
      select: { origem: true, situacao: true, criadoEm: true },
      orderBy: { criadoEm: "asc" },
    });
    return linhas.map((l) => ({
      tipo: tipoDaOrigem.get(l.origem ?? "") as TipoDeEmailDoCandidato,
      situacao: l.situacao as SituacaoDoAviso,
      em: l.criadoEm,
    }));
  }
}
