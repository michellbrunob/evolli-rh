import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { PaginaCarreiras, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../database/prisma.service";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import type { ArmazenamentoDeObjetos } from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import {
  conferirEdicaoDaPagina,
  conferirEndereco,
  corDoTextoSobre,
  type DadosDaPagina,
} from "./carreiras-recrutamento";
import {
  ImagemRecusada,
  normalizarImagemDaPagina,
  TIPO_GRAVADO,
  type TipoDeImagem,
} from "./imagens-da-pagina";
import {
  RecusaDoRecrutamentoException,
  recusarSeHouverErros,
} from "./recusa-do-recrutamento";
import {
  codigoDaPagina,
  MODELOS,
  nomeDoAutor,
  REGIMES,
  slugDe,
  slugLivre,
} from "./regras-recrutamento";

type Tx = Prisma.TransactionClient;

const TRAVA = "recrutamento_pagina_carreiras";

/** Os endereços em uso por OUTRAS empresas (atuais e antigos) — D-30. */
export async function enderecosDeOutras(
  db: Tx | PrismaService,
  empresaId: string,
): Promise<Set<string>> {
  const outras = await db.paginaCarreiras.findMany({
    where: { NOT: { empresaId } },
    select: { slug: true, slugsAntigos: true },
  });
  return new Set(outras.flatMap((p) => [p.slug, ...p.slugsAntigos]));
}

/** A visão pública da marca da página (sem chaves de armazenamento). */
export function marcaDaPagina(p: PaginaCarreiras | null) {
  if (!p) return null;
  return {
    nome: p.nomeNaPagina,
    frase: p.frase,
    cor: p.corMarca,
    corTexto: p.corMarca ? corDoTextoSobre(p.corMarca) : null,
    logo: p.logoChave !== null,
    capa: p.capaChave !== null,
    versao: p.atualizadoEm.getTime().toString(36),
  };
}

/**
 * T231 — R-21: a página de carreiras do lado do RH (D-29..D-35). Criar com
 * o endereço escolhido, salvar o editor (endereço único entre as empresas,
 * o antigo continua achando a página), trocar e remover logo e capa, e as
 * vagas que ficam fora da lista. Tudo na empresa ativa, com a trilha.
 */
@Injectable()
export class CarreirasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaDoRecrutamento,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
  ) {}

  private async sugestao(empresaId: string): Promise<string> {
    const empresa = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      select: { nome: true },
    });
    const base = slugDe(empresa.nome, 50);
    return slugLivre(
      base.length >= 3 ? base : `${base}-carreiras`,
      await enderecosDeOutras(this.prisma, empresaId),
    );
  }

  /** O editor: a página (ou nada ainda), a sugestão de endereço e as vagas. */
  async pagina(ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const [p, vagas] = await Promise.all([
      this.prisma.paginaCarreiras.findUnique({ where: { empresaId } }),
      this.prisma.vaga.findMany({
        where: { empresaId, situacao: "publicada" },
        orderBy: { publicadaEm: "desc" },
        select: {
          id: true,
          titulo: true,
          area: true,
          cidade: true,
          uf: true,
          publicadaEm: true,
          ocultaNaCarreira: true,
          modeloTrabalho: true,
          modeloTrabalhoOutro: true,
          regime: true,
          regimeOutro: true,
        },
      }),
    ]);
    const empresa = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      select: { nome: true },
    });
    return {
      // T232 — o nome da empresa: a prévia da primeira vez e o nome padrão.
      nomeEmpresa: empresa.nome,
      pagina: p
        ? {
            codigo: p.codigo,
            slug: p.slug,
            // T232 — página antiga sem nome: o da empresa (o editor exige um).
            nomeNaPagina:
              p.nomeNaPagina ??
              ([...empresa.nome.trim()].slice(0, 80).join("") || null),
            frase: p.frase,
            apresentacao: p.apresentacao,
            informacoes: p.informacoes,
            corMarca: p.corMarca,
            site: p.site,
            linkedin: p.linkedin,
            instagram: p.instagram,
            youtube: p.youtube,
            facebook: p.facebook,
            contato: p.contato,
            ordemVagas: p.ordemVagas,
            bancoAberto: p.bancoAberto,
            textoConvite: p.textoConvite,
            logo: p.logoChave !== null,
            capa: p.capaChave !== null,
            versao: p.atualizadoEm.getTime().toString(36),
            // T232 — "Editada em … por …" e "Última alteração em …".
            atualizadoEm: p.atualizadoEm.toISOString(),
            atualizadoPorNome: p.atualizadoPorNome,
          }
        : null,
      sugestao: p ? p.slug : await this.sugestao(empresaId),
      vagas: vagas.map(({ modeloTrabalhoOutro, regimeOutro, ...v }) => ({
        ...v,
        // T232 — a linha da vaga no editor: local · modelo · contrato.
        modeloNome:
          v.modeloTrabalho === "outro" && modeloTrabalhoOutro
            ? modeloTrabalhoOutro
            : (MODELOS[v.modeloTrabalho as keyof typeof MODELOS] ??
              v.modeloTrabalho),
        regimeNome:
          v.regime === "outro" && regimeOutro
            ? regimeOutro
            : (REGIMES[v.regime as keyof typeof REGIMES] ?? v.regime),
      })),
    };
  }

  /** O endereço está livre para esta empresa? (D-30) */
  async enderecoDisponivel(bruto: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const { slug, erro } = conferirEndereco(bruto);
    if (erro) return { slug, disponivel: false, motivo: erro };
    const emUso = await enderecosDeOutras(this.prisma, empresaId);
    return emUso.has(slug)
      ? { slug, disponivel: false, motivo: "em_uso" as const }
      : { slug, disponivel: true, motivo: null };
  }

  private exigirEndereco(bruto: unknown): string {
    const { slug, erro } = conferirEndereco(bruto);
    if (erro) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        {
          campo: "slug",
          motivo:
            erro === "curto"
              ? "curto"
              : erro === "longo"
                ? "longo"
                : "invalido",
        },
      ]);
    }
    return slug;
  }

  /** "Criar minha página" com o endereço escolhido. */
  async criar(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const slug = this.exigirEndereco(
      (corpo as Record<string, unknown> | null)?.slug,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${TRAVA}))`;
      const ja = await tx.paginaCarreiras.findUnique({ where: { empresaId } });
      if (ja) return { codigo: ja.codigo, slug: ja.slug, criada: false };
      if ((await enderecosDeOutras(tx, empresaId)).has(slug)) {
        throw new RecusaDoRecrutamentoException("endereco_em_uso", [
          { campo: "slug", motivo: "invalido" },
        ]);
      }
      const codigos = await tx.paginaCarreiras.findMany({
        select: { codigo: true },
      });
      const maior = codigos.reduce(
        (m, c) => Math.max(m, Number(c.codigo) || 0),
        0,
      );
      // T232 — nasce com o nome da empresa (o editor exige um nome).
      const empresa = await tx.empresa.findUniqueOrThrow({
        where: { id: empresaId },
        select: { nome: true },
      });
      const p = await tx.paginaCarreiras.create({
        data: {
          empresaId,
          codigo: codigoDaPagina(maior),
          slug,
          nomeNaPagina: [...empresa.nome.trim()].slice(0, 80).join("") || null,
          atualizadoPorNome: nomeDoAutor(ctx.actor),
        },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_carreiras_atualizada",
        "recrutamento_carreiras",
        p.id,
        empresaId,
      );
      return { codigo: p.codigo, slug: p.slug, criada: true };
    });
  }

  /** Salvar o editor. Devolve se algo mudou ("A página já está assim."). */
  async salvar(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const { dados, erros } = conferirEdicaoDaPagina(corpo);
    recusarSeHouverErros(erros);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${TRAVA}))`;
      const p = await tx.paginaCarreiras.findUnique({ where: { empresaId } });
      if (!p) throw new RecusaDoRecrutamentoException("pagina_inexistente");
      if (
        dados.slug !== p.slug &&
        (await enderecosDeOutras(tx, empresaId)).has(dados.slug)
      ) {
        throw new RecusaDoRecrutamentoException("endereco_em_uso", [
          { campo: "slug", motivo: "invalido" },
        ]);
      }
      const vagas = await tx.vaga.findMany({
        where: { empresaId },
        select: { id: true, ocultaNaCarreira: true },
      });
      const ocultas = new Set(dados.vagasOcultas);
      const mudarVagas = vagas.filter(
        (v) => v.ocultaNaCarreira !== ocultas.has(v.id),
      );
      const novos = camposDaPagina(dados);
      const mudouPagina = (Object.keys(novos) as (keyof typeof novos)[]).some(
        (k) => JSON.stringify(novos[k]) !== JSON.stringify(p[k]),
      );
      if (!mudouPagina && mudarVagas.length === 0) {
        return { alterou: false, codigo: p.codigo, slug: p.slug };
      }
      const antigos =
        dados.slug !== p.slug
          ? [...new Set([...p.slugsAntigos, p.slug])].filter(
              (s) => s !== dados.slug,
            )
          : p.slugsAntigos;
      await tx.paginaCarreiras.update({
        where: { id: p.id },
        data: {
          ...novos,
          slugsAntigos: antigos,
          atualizadoPorNome: nomeDoAutor(ctx.actor),
        },
      });
      for (const v of mudarVagas) {
        await tx.vaga.update({
          where: { id: v.id },
          data: { ocultaNaCarreira: ocultas.has(v.id) },
        });
      }
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_carreiras_atualizada",
        "recrutamento_carreiras",
        p.id,
        empresaId,
      );
      return { alterou: true, codigo: p.codigo, slug: dados.slug };
    });
  }

  /** Troca a logo ou a capa (regravada pelo servidor; a anterior sai). */
  async trocarImagem(tipo: TipoDeImagem, bytes: Buffer, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const p = await this.prisma.paginaCarreiras.findUnique({
      where: { empresaId },
    });
    if (!p) throw new RecusaDoRecrutamentoException("pagina_inexistente");
    let imagem: Buffer;
    try {
      imagem = await normalizarImagemDaPagina(bytes, tipo);
    } catch (e) {
      if (e instanceof ImagemRecusada)
        throw new RecusaDoRecrutamentoException(e.motivo);
      throw e;
    }
    const chave = `recrutamento/carreiras/${empresaId}/${tipo}-${randomUUID()}`;
    try {
      await this.armazenamento.gravar(chave, imagem, TIPO_GRAVADO[tipo]);
    } catch {
      throw new RecusaDoRecrutamentoException(
        "curriculo_armazenamento_indisponivel",
      );
    }
    const anterior = tipo === "logo" ? p.logoChave : p.capaChave;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.paginaCarreiras.update({
          where: { id: p.id },
          data: {
            ...(tipo === "logo" ? { logoChave: chave } : { capaChave: chave }),
            atualizadoPorNome: nomeDoAutor(ctx.actor),
          },
        });
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_carreiras_imagem_trocada",
          "recrutamento_carreiras",
          p.id,
          empresaId,
        );
      });
    } catch (e) {
      await this.armazenamento.apagar(chave).catch(() => undefined);
      throw e;
    }
    if (anterior)
      await this.armazenamento.apagar(anterior).catch(() => undefined);
    return { tipo, ok: true };
  }

  async removerImagem(tipo: TipoDeImagem, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const p = await this.prisma.paginaCarreiras.findUnique({
      where: { empresaId },
    });
    if (!p) throw new RecusaDoRecrutamentoException("pagina_inexistente");
    const anterior = tipo === "logo" ? p.logoChave : p.capaChave;
    if (!anterior) return { tipo, ok: true };
    await this.prisma.$transaction(async (tx) => {
      await tx.paginaCarreiras.update({
        where: { id: p.id },
        data: {
          ...(tipo === "logo" ? { logoChave: null } : { capaChave: null }),
          atualizadoPorNome: nomeDoAutor(ctx.actor),
        },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_carreiras_imagem_trocada",
        "recrutamento_carreiras",
        p.id,
        empresaId,
      );
    });
    await this.armazenamento.apagar(anterior).catch(() => undefined);
    return { tipo, ok: true };
  }

  // ------------------------------------------------------------ público

  /** A imagem pública da página (só pelo código). */
  async imagemPublica(codigo: string, tipo: TipoDeImagem) {
    const p = await this.prisma.paginaCarreiras.findUnique({
      where: { codigo },
      select: { logoChave: true, capaChave: true },
    });
    const chave = tipo === "logo" ? p?.logoChave : p?.capaChave;
    if (!chave) throw new NotFoundException();
    const bytes = await this.armazenamento.ler(chave).catch(() => null);
    if (!bytes) throw new NotFoundException();
    return { bytes, tipo: TIPO_GRAVADO[tipo] };
  }

  /** D-30: o atalho `#/carreiras/{endereço}` (atual ou antigo). */
  async porEndereco(bruto: string) {
    const { slug, erro } = conferirEndereco(bruto);
    if (erro) throw new NotFoundException();
    const atuais = await this.prisma.paginaCarreiras.findMany({
      where: { slug },
      select: { codigo: true, slug: true },
      take: 2,
    });
    if (atuais.length === 1) return atuais[0]!;
    if (atuais.length > 1) throw new NotFoundException();
    const antigos = await this.prisma.paginaCarreiras.findMany({
      where: { slugsAntigos: { has: slug } },
      select: { codigo: true, slug: true },
      take: 2,
    });
    if (antigos.length !== 1) throw new NotFoundException();
    return antigos[0]!;
  }
}

/** Os campos gravados da página (as vagas ocultas vão para cada vaga). */
function camposDaPagina(d: DadosDaPagina) {
  return {
    slug: d.slug,
    nomeNaPagina: d.nomeNaPagina,
    frase: d.frase,
    apresentacao: d.apresentacao,
    informacoes: d.informacoes,
    corMarca: d.corMarca,
    site: d.site,
    linkedin: d.linkedin,
    instagram: d.instagram,
    youtube: d.youtube,
    facebook: d.facebook,
    contato: d.contato,
    ordemVagas: d.ordemVagas,
    bancoAberto: d.bancoAberto,
    textoConvite: d.textoConvite,
  };
}
