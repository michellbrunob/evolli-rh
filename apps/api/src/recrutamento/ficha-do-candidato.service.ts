import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import {
  TIPO_DO_FORMATO,
  type ArquivoDoDocumento,
} from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import type { ArmazenamentoDeObjetos } from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import { AvisosAoCandidato } from "./avisos-ao-candidato.service";
import { CurriculosService } from "./curriculos.service";
import {
  anotacaoDaPergunta,
  documentoDaCandidatura,
  perguntaDoRoteiro,
} from "./ficha-do-candidato-regras";
import { RecusaDoRecrutamentoException } from "./recusa-do-recrutamento";
import { LIMITES, nomeDoAutor, textoLongo } from "./regras-recrutamento";
import { ATIVA } from "./vagas.service";

const corpoDe = (c: unknown): Record<string, unknown> =>
  (typeof c === "object" && c !== null ? c : {}) as Record<string, unknown>;

const PERGUNTA = {
  id: true,
  bloco: true,
  pergunta: true,
  verifica: true,
  bomSinal: true,
  alerta: true,
  anotacao: true,
  criadoPorNome: true,
  criadoEm: true,
} as const;

/** Formatos que podem ser vistos no navegador (o resto só baixa). */
const VISIVEIS = ["pdf", "jpg", "png", "webp"];

/**
 * T232 — a ficha do candidato (R-15) além do T229/T231: o roteiro de
 * entrevista com perguntas próprias do RH (sem IA), os documentos extras da
 * candidatura (mesmo tratamento do currículo), a correção da anotação por
 * quem escreveu e o e-mail de retorno da reprovação enviado depois. Pessoas
 * excluídas a pedido nunca aparecem.
 */
@Injectable()
export class FichaDoCandidatoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaDoRecrutamento,
    private readonly curriculos: CurriculosService,
    private readonly avisos: AvisosAoCandidato,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
  ) {}

  private async candidatura(candidaturaId: string, empresaId: string) {
    const c = await this.prisma.candidatura.findFirst({
      where: { id: candidaturaId, empresaId, ...ATIVA },
      select: {
        id: true,
        talentoId: true,
        etapa: true,
        nome: true,
        email: true,
        vaga: { select: { titulo: true } },
      },
    });
    if (!c) throw new NotFoundException();
    return c;
  }

  private async pergunta(perguntaId: string, empresaId: string) {
    const p = await this.prisma.candidaturaRoteiroPergunta.findFirst({
      where: { id: perguntaId, empresaId, candidatura: ATIVA },
      select: { id: true, arquivadaEm: true },
    });
    if (!p) throw new NotFoundException();
    return p;
  }

  // ------------------------------------------------------------ roteiro

  async roteiro(candidaturaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = await this.candidatura(candidaturaId, empresaId);
    return this.prisma.candidaturaRoteiroPergunta.findMany({
      where: { candidaturaId: c.id, arquivadaEm: null },
      orderBy: { criadoEm: "asc" },
      select: PERGUNTA,
    });
  }

  async criarPergunta(
    candidaturaId: string,
    corpo: unknown,
    ctx: ContextoDoRh,
  ) {
    const empresaId = empresaDoRh(ctx);
    const dados = perguntaDoRoteiro(corpo);
    const c = await this.candidatura(candidaturaId, empresaId);
    return this.prisma.$transaction(async (tx) => {
      const p = await tx.candidaturaRoteiroPergunta.create({
        data: {
          ...dados,
          empresaId,
          candidaturaId: c.id,
          criadoPorId: ctx.actor.id,
          criadoPorNome: nomeDoAutor(ctx.actor),
        },
        select: PERGUNTA,
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_roteiro_alterado",
        "recrutamento_roteiro",
        p.id,
        empresaId,
      );
      return p;
    });
  }

  async editarPergunta(perguntaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const dados = perguntaDoRoteiro(corpo);
    const p = await this.pergunta(perguntaId, empresaId);
    if (p.arquivadaEm) throw new NotFoundException();
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.candidaturaRoteiroPergunta.update({
        where: { id: p.id },
        data: dados,
        select: PERGUNTA,
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_roteiro_alterado",
        "recrutamento_roteiro",
        p.id,
        empresaId,
      );
      return r;
    });
  }

  /** Apagar arquiva; "Desfazer" traz de volta. */
  async arquivarPergunta(
    perguntaId: string,
    arquivar: boolean,
    ctx: ContextoDoRh,
  ) {
    const empresaId = empresaDoRh(ctx);
    const p = await this.pergunta(perguntaId, empresaId);
    return this.prisma.$transaction(async (tx) => {
      await tx.candidaturaRoteiroPergunta.update({
        where: { id: p.id },
        data: { arquivadaEm: arquivar ? new Date() : null },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_roteiro_alterado",
        "recrutamento_roteiro",
        p.id,
        empresaId,
      );
      return { id: p.id, arquivada: arquivar };
    });
  }

  /** A anotação da resposta durante a entrevista (vazia apaga). */
  async anotarPergunta(perguntaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const anotacao = anotacaoDaPergunta(corpoDe(corpo).texto);
    const p = await this.pergunta(perguntaId, empresaId);
    if (p.arquivadaEm) throw new NotFoundException();
    return this.prisma.$transaction(async (tx) => {
      await tx.candidaturaRoteiroPergunta.update({
        where: { id: p.id },
        data: { anotacao },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_roteiro_alterado",
        "recrutamento_roteiro",
        p.id,
        empresaId,
      );
      return { id: p.id, anotacao };
    });
  }

  // --------------------------------------------------------- documentos

  async documentos(candidaturaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = await this.candidatura(candidaturaId, empresaId);
    return this.prisma.candidaturaDocumento.findMany({
      where: { candidaturaId: c.id, talentoId: c.talentoId },
      orderBy: { criadoEm: "desc" },
      select: {
        id: true,
        tipo: true,
        rotulo: true,
        formato: true,
        tamanhoBytes: true,
        nomeOriginal: true,
        situacao: true,
        criadoEm: true,
      },
    });
  }

  /**
   * "Anexar arquivo": conferência, antivírus antes de gravar e o
   * armazenamento privado (o mesmo caminho do currículo).
   */
  async anexarDocumento(
    candidaturaId: string,
    tipo: unknown,
    rotulo: unknown,
    arquivo: ArquivoDoDocumento & { nomeOriginal: string | null },
    ctx: ContextoDoRh,
  ) {
    const empresaId = empresaDoRh(ctx);
    const doc = documentoDaCandidatura(tipo, rotulo);
    const c = await this.candidatura(candidaturaId, empresaId);
    return this.curriculos.guardar(empresaId, c.talentoId, arquivo, (dados) =>
      this.prisma.$transaction(async (tx) => {
        await tx.candidaturaDocumento.create({
          data: {
            id: dados.id,
            empresaId,
            talentoId: c.talentoId,
            candidaturaId: c.id,
            tipo: doc.tipo,
            rotulo: doc.rotulo,
            chave: dados.chave,
            formato: dados.conferido.formato,
            tamanhoBytes: dados.conferido.tamanhoBytes,
            hashSha256: dados.conferido.hashSha256,
            nomeOriginal: arquivo.nomeOriginal,
            situacao: dados.situacao,
            verificadoEm: dados.situacao === "aprovado" ? new Date() : null,
            criadoPorId: ctx.actor.id,
          },
        });
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_documento_enviado",
          "recrutamento_documento",
          dados.id,
          empresaId,
        );
        return { id: dados.id, situacao: dados.situacao, rotulo: doc.rotulo };
      }),
    );
  }

  /** Download do documento aprovado, com a trilha antes. */
  async baixarDocumento(documentoId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const d = await this.prisma.candidaturaDocumento.findFirst({
      where: { id: documentoId, empresaId, talento: { excluidoEm: null } },
    });
    if (!d) throw new NotFoundException();
    if (d.situacao !== "aprovado") {
      throw new RecusaDoRecrutamentoException("curriculo_em_verificacao");
    }
    await this.auditoria.registrarLeitura(
      ctx,
      "recrutamento_documento_baixado",
      "recrutamento_documento",
      d.id,
      empresaId,
    );
    let bytes: Buffer | null;
    try {
      bytes = await this.armazenamento.ler(d.chave);
    } catch {
      throw new RecusaDoRecrutamentoException(
        "curriculo_armazenamento_indisponivel",
      );
    }
    if (!bytes) throw new NotFoundException();
    return {
      bytes,
      tipo: TIPO_DO_FORMATO[d.formato],
      formato: d.formato,
      visivel: VISIVEIS.includes(d.formato),
      nome: d.nomeOriginal,
      criadoEm: d.criadoEm,
    };
  }

  // ---------------------------------------------------------- anotações

  /** Só quem escreveu corrige a anotação ("editada"). */
  async editarAnotacao(anotacaoId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const texto = textoLongo(corpoDe(corpo).texto);
    if (texto === "" || [...texto].length > LIMITES.anotacao) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "texto", motivo: texto === "" ? "obrigatorio" : "longo" },
      ]);
    }
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.talentoAnotacao.findFirst({
        where: { id: anotacaoId, empresaId, talento: { excluidoEm: null } },
        select: { id: true, autorId: true },
      });
      if (!a) throw new NotFoundException();
      if (a.autorId !== ctx.actor.id) throw new ForbiddenException();
      const r = await tx.talentoAnotacao.update({
        where: { id: a.id },
        data: { texto, editadoEm: new Date() },
        select: { id: true, editadoEm: true },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_anotacao_editada",
        "recrutamento_anotacao",
        a.id,
        empresaId,
      );
      return r;
    });
  }

  // ------------------------------------------------------ e-mail depois

  /**
   * "Enviar agora": o e-mail de retorno de quem foi reprovado sem aviso. Um
   * só por candidatura (a fila não repete): se já houve, nada sai.
   */
  async avisarReprovacao(candidaturaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = await this.candidatura(candidaturaId, empresaId);
    if (c.etapa !== "reprovados") {
      throw new RecusaDoRecrutamentoException("reprovacao_inexistente");
    }
    const ja = (await this.avisos.situacoes(c.id)).some(
      (e) => e.tipo === "reprovacao",
    );
    if (ja) return { avisado: false };
    const n = await this.avisos.avisar("reprovacao", empresaId, c.vaga.titulo, [
      { id: c.id, nome: c.nome, email: c.email },
    ]);
    if (n > 0) {
      await this.prisma.$transaction((tx) =>
        this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_reprovacao_avisada",
          "recrutamento_candidatura",
          c.id,
          empresaId,
        ),
      );
    }
    return { avisado: n > 0 };
  }
}
