import { randomUUID } from "node:crypto";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import {
  CamposRecusadosException,
  IndisponibilidadeException,
  RecusaDeNegocioException,
} from "../common/erros/recusa-por-campo";
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  semAntivirusEmUso,
  type VerificadorDeArquivos,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import type { ArmazenamentoDeObjetos } from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import {
  AnexoRecusado,
  TIPO_DO_FORMATO_DO_ANEXO,
  chaveDoAnexo,
  conferirArquivoDoAnexo,
  nomeDoAnexo,
  type FormatoDoAnexo,
} from "./anexo-pdi.arquivo";
import { conferirLinha, linkValido } from "./regras-pdi";
import { LIMITES_PDI } from "./pdi.tipos";
import { PdiAcessoService } from "./pdi-acesso.service";
import { PdiService } from "./pdi.service";
import type { PdiDetalhe } from "./projecao-pdi";

export interface AnexoEnviadoNaRota {
  bytes: Buffer;
  tipoDeclarado: string;
  extensao: string;
  nome: string | undefined;
}

/**
 * T218 — anexos dos pontos do PDI: arquivo (PDF, imagem, Word, Excel ou
 * PowerPoint, até 10 MB) no MESMO armazenamento privado e com o MESMO
 * antivírus dos documentos do colaborador — conferido e verificado ANTES de
 * gravar (reprovado: 422; antivírus ou armazenamento fora do ar: 503) — ou
 * link (`http(s)://`). Até 20 por ponto. Remover é lógico na linha e apaga o
 * objeto. Baixar: RH, DP e o gestor do time (auditado).
 */
@Injectable()
export class PdiAnexosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdis: PdiService,
    private readonly acessos: PdiAcessoService,
    private readonly auditoria: PessoasAuditoriaService,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
    @Inject(VERIFICADOR_DE_ARQUIVOS)
    private readonly verificador: VerificadorDeArquivos,
  ) {}

  /** O PDI e o ponto, com a ação de anexar permitida. */
  private async pontoParaAnexar(
    tx: Parameters<PdiService["pdiVisivel"]>[0],
    pdiId: string,
    pontoId: string,
    ctx: PessoasAuditContext,
    travar: boolean,
  ) {
    const acesso = await this.acessos.acesso(ctx);
    const pdi = await this.pdis.pdiVisivel(tx, pdiId, acesso, ctx, travar);
    const ponto = pdi.pontos.find((p) => p.id === pontoId);
    if (!ponto) throw new NotFoundException();
    await this.garantirAnexar(tx, pdi);
    const ativos = pdi.anexos.filter((a) => a.pontoId === pontoId).length;
    if (ativos >= LIMITES_PDI.anexosPorPonto) {
      throw new RecusaDeNegocioException("pdi_anexo_limite");
    }
    return { pdi, ponto };
  }

  private async garantirAnexar(
    tx: Parameters<PdiService["pdiVisivel"]>[0],
    pdi: Awaited<ReturnType<PdiService["pdiVisivel"]>>,
  ): Promise<void> {
    // A mesma regra de estado e de só leitura (D4) do PDI.
    await this.pdis.garantirAcao(tx, pdi, "anexar");
  }

  async enviarArquivo(
    pdiId: string,
    pontoId: string,
    arquivo: AnexoEnviadoNaRota,
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    // Estado, alcance e limite antes do antivírus (relidos na transação).
    await this.pontoParaAnexar(this.prisma, pdiId, pontoId, ctx, false);
    let conferido: ReturnType<typeof conferirArquivoDoAnexo>;
    try {
      conferido = conferirArquivoDoAnexo(arquivo);
    } catch (e) {
      if (e instanceof AnexoRecusado)
        throw new RecusaDeNegocioException(e.motivo);
      throw e;
    }
    let resultado: Awaited<ReturnType<VerificadorDeArquivos["verificar"]>>;
    try {
      resultado = await this.verificador.verificar(arquivo.bytes);
    } catch (e) {
      // T237 — sem antivírus em uso: passa sem verificação.
      if (!semAntivirusEmUso(e)) {
        throw new IndisponibilidadeException(
          "pdi_anexo_verificacao_indisponivel",
        );
      }
      resultado = "aprovado";
    }
    if (resultado !== "aprovado") {
      throw new RecusaDeNegocioException("pdi_anexo_reprovado_antivirus");
    }
    const anexoId = randomUUID();
    const empresaId = ctx.actor.companyId as string;
    const chave = chaveDoAnexo(empresaId, pdiId, anexoId);
    try {
      await this.armazenamento.gravar(
        chave,
        arquivo.bytes,
        TIPO_DO_FORMATO_DO_ANEXO[conferido.formato],
      );
    } catch {
      await this.apagarSemFalhar(chave);
      throw new IndisponibilidadeException(
        "pdi_anexo_armazenamento_indisponivel",
      );
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        const { pdi, ponto } = await this.pontoParaAnexar(
          tx,
          pdiId,
          pontoId,
          ctx,
          true,
        );
        const nome = nomeDoAnexo(arquivo.nome, conferido.formato);
        await tx.pdiAnexo.create({
          data: {
            id: anexoId,
            pdiId: pdi.id,
            empresaId: pdi.empresaId,
            pontoId: ponto.id,
            tipo: "arquivo",
            nome,
            chave,
            formato: conferido.formato,
            tamanhoBytes: conferido.tamanhoBytes,
            hashSha256: conferido.hashSha256,
            enviadoPorId: ctx.actor.id,
          },
        });
        await this.pdis.registrarEvento(
          tx,
          pdi,
          {
            tipo: "anexo_adicionado",
            grupo: "arquivos",
            alvoId: anexoId,
            alvoTitulo: nome,
          },
          ctx.actor.id,
        );
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "desenvolvimento_anexo_enviado",
          "pdi",
          pdi.id,
          pdi.empresaId,
        );
      });
    } catch (e) {
      await this.apagarSemFalhar(chave);
      throw e;
    }
    return this.pdis.detalhe(pdiId, ctx);
  }

  async adicionarLink(
    pdiId: string,
    pontoId: string,
    dto: { url: unknown; nome?: unknown },
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    await this.prisma.$transaction(async (tx) => {
      const { pdi, ponto } = await this.pontoParaAnexar(
        tx,
        pdiId,
        pontoId,
        ctx,
        true,
      );
      const erros: {
        campo: "url" | "nome";
        motivo: "obrigatorio" | "invalido";
      }[] = [];
      if (dto.url === undefined || dto.url === null || dto.url === "") {
        erros.push({ campo: "url", motivo: "obrigatorio" });
      } else if (!linkValido(dto.url))
        erros.push({ campo: "url", motivo: "invalido" });
      const nome = conferirLinha(dto.nome, LIMITES_PDI.nomeAnexo, false);
      if (!nome.ok) erros.push({ campo: "nome", motivo: nome.motivo });
      if (erros.length > 0) throw new CamposRecusadosException(erros);
      const url = (dto.url as string).trim();
      const rotulo =
        (nome as { valor: string | null }).valor ??
        new URL(url).hostname.slice(0, 120);
      const novo = await tx.pdiAnexo.create({
        data: {
          pdiId: pdi.id,
          empresaId: pdi.empresaId,
          pontoId: ponto.id,
          tipo: "link",
          nome: rotulo,
          url,
          enviadoPorId: ctx.actor.id,
        },
        select: { id: true },
      });
      await this.pdis.registrarEvento(
        tx,
        pdi,
        {
          tipo: "anexo_adicionado",
          grupo: "arquivos",
          alvoId: novo.id,
          alvoTitulo: rotulo,
        },
        ctx.actor.id,
      );
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_anexo_enviado",
        "pdi",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.pdis.detalhe(pdiId, ctx);
  }

  /** Os anexos do PDI (aba Arquivos), do mais novo ao mais antigo. */
  async listar(pdiId: string, ctx: PessoasAuditContext) {
    const detalhe = await this.pdis.detalhe(pdiId, ctx);
    const titulos = new Map(
      detalhe.categorias.flatMap((c) =>
        c.pontos.map((p) => [p.id, { numero: p.numero, titulo: p.titulo }]),
      ),
    );
    return [...detalhe.anexos]
      .reverse()
      .map((a) => ({ ...a, ponto: titulos.get(a.pontoId) ?? null }));
  }

  async baixar(
    pdiId: string,
    anexoId: string,
    ctx: PessoasAuditContext,
  ): Promise<{ bytes: Buffer; tipo: string; nome: string }> {
    const acesso = await this.acessos.acesso(ctx);
    const pdi = await this.pdis.pdiVisivel(this.prisma, pdiId, acesso, ctx);
    const anexo = await this.prisma.pdiAnexo.findFirst({
      where: { id: anexoId, pdiId: pdi.id, removidoEm: null, tipo: "arquivo" },
    });
    if (!anexo || !anexo.chave || !anexo.formato) throw new NotFoundException();
    let bytes: Buffer | null;
    try {
      bytes = await this.armazenamento.ler(anexo.chave);
    } catch {
      throw new IndisponibilidadeException(
        "pdi_anexo_armazenamento_indisponivel",
      );
    }
    if (!bytes) throw new NotFoundException();
    await this.auditoria.registrarLeitura(
      ctx,
      "desenvolvimento_anexo_baixado",
      "anexo_pdi",
      anexo.id,
      pdi.empresaId,
    );
    return {
      bytes,
      tipo: TIPO_DO_FORMATO_DO_ANEXO[anexo.formato as FormatoDoAnexo],
      nome: anexo.nome,
    };
  }

  async remover(
    pdiId: string,
    anexoId: string,
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    const chave = await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdis.pdiVisivel(tx, pdiId, acesso, ctx, true);
      const anexo = pdi.anexos.find((a) => a.id === anexoId);
      if (!anexo) throw new NotFoundException();
      await this.garantirAnexar(tx, pdi);
      const linha = await tx.pdiAnexo.update({
        where: { id: anexo.id },
        data: { removidoEm: new Date(), removidoPorId: ctx.actor.id },
        select: { chave: true },
      });
      await this.pdis.registrarEvento(
        tx,
        pdi,
        {
          tipo: "anexo_removido",
          grupo: "arquivos",
          alvoId: anexo.id,
          alvoTitulo: anexo.nome,
        },
        ctx.actor.id,
      );
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_anexo_removido",
        "pdi",
        pdi.id,
        pdi.empresaId,
      );
      return linha.chave;
    });
    if (chave) await this.apagarSemFalhar(chave);
    return this.pdis.detalhe(pdiId, ctx);
  }

  private async apagarSemFalhar(chave: string): Promise<void> {
    try {
      await this.armazenamento.apagar(chave);
    } catch {
      // Objeto órfão: sem efeito na resposta.
    }
  }
}
