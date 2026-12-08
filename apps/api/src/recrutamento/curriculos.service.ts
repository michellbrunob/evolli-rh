import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import type { FormatoDocumentoColaborador, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../database/prisma.service";
import {
  conferirArquivoDoDocumento,
  DocumentoRecusado,
  TIPO_DO_FORMATO,
  type ArquivoConferido,
  type ArquivoDoDocumento,
} from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import type { ArmazenamentoDeObjetos } from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  semAntivirusEmUso,
  VerificacaoIndisponivel,
  type VerificadorDeArquivos,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import {
  RecusaDoRecrutamentoException,
  type CodigoDoRecrutamento,
} from "./recusa-do-recrutamento";

/** Até 10 MB, o mesmo teto dos documentos do colaborador (D-13). */
export const CURRICULO_LIMITE_BYTES = 10 * 1024 * 1024;

const CODIGO_DA_RECUSA: Readonly<Record<string, CodigoDoRecrutamento>> = {
  documento_arquivo_vazio: "curriculo_vazio",
  documento_arquivo_grande_demais: "curriculo_grande_demais",
  documento_formato_invalido: "curriculo_formato_invalido",
  documento_arquivo_malformado: "curriculo_malformado",
  documento_com_macro: "curriculo_com_macro",
};

/** Formatos que podem ser vistos no navegador (o resto só baixa). */
const VISIVEIS: readonly FormatoDocumentoColaborador[] = [
  "pdf",
  "jpg",
  "png",
  "webp",
];

export interface CurriculoGravado {
  readonly id: string;
  readonly situacao: "aprovado" | "em_verificacao";
}

/**
 * T229 — o currículo (D-13): conferência de formato, estrutura e macro
 * (T213/T217), antivírus ANTES de gravar e o armazenamento privado dos
 * documentos. Reprovado: recusado, nada gravado. Antivírus desligado ou fora
 * do ar: entra "em verificação" e só baixa depois de aprovado.
 *
 * Ordem segura: conferência → antivírus → objeto no armazenamento → linha
 * no banco (na transação de quem chama). Se o banco falhar, o objeto é
 * apagado. A chave do objeto leva só ids.
 */
@Injectable()
export class CurriculosService {
  private readonly logger = new Logger("CurriculosService");

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
    @Inject(VERIFICADOR_DE_ARQUIVOS)
    private readonly verificador: VerificadorDeArquivos,
    private readonly auditoria: AuditoriaDoRecrutamento,
  ) {}

  conferir(arquivo: ArquivoDoDocumento): ArquivoConferido {
    try {
      return conferirArquivoDoDocumento(arquivo);
    } catch (e) {
      if (e instanceof DocumentoRecusado) {
        throw new RecusaDoRecrutamentoException(
          CODIGO_DA_RECUSA[e.motivo] ?? "curriculo_formato_invalido",
        );
      }
      throw e;
    }
  }

  /** O antivírus: reprovado recusa; indisponível vira "em verificação". */
  async verificar(bytes: Buffer): Promise<"aprovado" | "em_verificacao"> {
    try {
      const r = await this.verificador.verificar(bytes);
      if (r === "reprovado") {
        throw new RecusaDoRecrutamentoException(
          "curriculo_reprovado_antivirus",
        );
      }
      return "aprovado";
    } catch (e) {
      // T237 — sem antivírus em uso: passa sem verificação.
      if (semAntivirusEmUso(e)) return "aprovado";
      if (e instanceof VerificacaoIndisponivel) return "em_verificacao";
      throw e;
    }
  }

  /**
   * Confere, verifica e grava o arquivo; depois roda `registrar` (que grava a
   * linha `curriculo_candidato` na transação) com os dados do arquivo. Falha
   * no banco apaga o objeto.
   */
  async guardar<T>(
    empresaId: string,
    talentoId: string,
    arquivo: ArquivoDoDocumento & { nomeOriginal: string | null },
    registrar: (dados: {
      id: string;
      chave: string;
      conferido: ArquivoConferido;
      situacao: "aprovado" | "em_verificacao";
    }) => Promise<T>,
  ): Promise<T> {
    const conferido = this.conferir(arquivo);
    const situacao = await this.verificar(arquivo.bytes);
    const id = randomUUID();
    const chave = `recrutamento/${empresaId}/${talentoId}/${id}`;
    try {
      await this.armazenamento.gravar(
        chave,
        arquivo.bytes,
        TIPO_DO_FORMATO[conferido.formato],
      );
    } catch {
      throw new RecusaDoRecrutamentoException(
        "curriculo_armazenamento_indisponivel",
      );
    }
    try {
      return await registrar({ id, chave, conferido, situacao });
    } catch (e) {
      await this.armazenamento.apagar(chave).catch(() => undefined);
      throw e;
    }
  }

  /** Os dados da linha `curriculo_candidato`. */
  linha(
    dados: {
      id: string;
      chave: string;
      conferido: ArquivoConferido;
      situacao: "aprovado" | "em_verificacao";
    },
    empresaId: string,
    talentoId: string,
    candidaturaId: string | null,
    nomeOriginal: string | null,
    enviadoPor: "candidato" | "rh",
  ): Prisma.CurriculoCandidatoUncheckedCreateInput {
    return {
      id: dados.id,
      empresaId,
      talentoId,
      candidaturaId,
      chave: dados.chave,
      formato: dados.conferido.formato,
      tamanhoBytes: dados.conferido.tamanhoBytes,
      hashSha256: dados.conferido.hashSha256,
      nomeOriginal,
      situacao: dados.situacao,
      verificadoEm: dados.situacao === "aprovado" ? new Date() : null,
      enviadoPor,
    };
  }

  private async daEmpresa(curriculoId: string, empresaId: string) {
    const c = await this.prisma.curriculoCandidato.findFirst({
      where: {
        id: curriculoId,
        empresaId,
        talento: { excluidoEm: null },
      },
    });
    if (!c) throw new NotFoundException();
    return c;
  }

  /** Download (ou visualização) da versão aprovada, com a trilha antes. */
  async baixar(curriculoId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = await this.daEmpresa(curriculoId, empresaId);
    if (c.situacao !== "aprovado") {
      throw new RecusaDoRecrutamentoException("curriculo_em_verificacao");
    }
    await this.auditoria.registrarLeitura(
      ctx,
      "recrutamento_curriculo_baixado",
      "recrutamento_curriculo",
      c.id,
      empresaId,
    );
    let bytes: Buffer | null;
    try {
      bytes = await this.armazenamento.ler(c.chave);
    } catch {
      throw new RecusaDoRecrutamentoException(
        "curriculo_armazenamento_indisponivel",
      );
    }
    if (!bytes) throw new NotFoundException();
    return {
      bytes,
      tipo: TIPO_DO_FORMATO[c.formato],
      formato: c.formato,
      visivel: VISIVEIS.includes(c.formato),
      nome: c.nomeOriginal,
      criadoEm: c.criadoEm,
    };
  }

  /** Nova tentativa do antivírus para o currículo "em verificação". */
  async verificarDeNovo(curriculoId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = await this.daEmpresa(curriculoId, empresaId);
    if (c.situacao !== "em_verificacao") return { situacao: c.situacao };
    let bytes: Buffer | null;
    try {
      bytes = await this.armazenamento.ler(c.chave);
    } catch {
      throw new RecusaDoRecrutamentoException(
        "curriculo_armazenamento_indisponivel",
      );
    }
    if (!bytes) throw new NotFoundException();
    let resultado: "aprovado" | "reprovado";
    try {
      resultado = await this.verificador.verificar(bytes);
    } catch (e) {
      if (semAntivirusEmUso(e)) {
        // T237 — sem antivírus em uso: o currículo que esperava é liberado.
        resultado = "aprovado";
      } else if (e instanceof VerificacaoIndisponivel) {
        return { situacao: "em_verificacao" as const };
      }
      throw e;
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.curriculoCandidato.updateMany({
        where: { id: c.id, situacao: "em_verificacao" },
        data: { situacao: resultado, verificadoEm: new Date() },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_curriculo_verificado",
        "recrutamento_curriculo",
        c.id,
        empresaId,
      );
    });
    if (resultado === "reprovado") {
      // Reprovado depois: o arquivo não serve a ninguém; sai do armazenamento.
      await this.armazenamento.apagar(c.chave).catch(() => undefined);
    }
    return { situacao: resultado };
  }

  /** Apaga objetos do armazenamento (limpeza); falha só é registrada. */
  async apagarObjetos(chaves: readonly string[]): Promise<number> {
    let falhas = 0;
    for (const chave of chaves) {
      try {
        await this.armazenamento.apagar(chave);
      } catch {
        falhas += 1;
      }
    }
    if (falhas > 0) {
      this.logger.warn(`Limpeza de currículos: ${falhas} objeto(s) ficaram.`);
    }
    return falhas;
  }
}
