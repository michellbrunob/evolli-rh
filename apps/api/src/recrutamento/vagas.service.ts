import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type Vaga } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import { AvisosAoCandidato } from "./avisos-ao-candidato.service";
import { enderecosDeOutras } from "./carreiras.service";
import {
  emailDoCandidato,
  type TipoDeEmailDoCandidato,
} from "./emails-recrutamento";
import {
  RecusaDoRecrutamentoException,
  recusarSeHouverErros,
} from "./recusa-do-recrutamento";
import {
  codigoDaPagina,
  codigoDaVaga,
  conferirVaga,
  destinatariosDoEncerramento,
  detalheDoBeneficio,
  ETAPAS,
  etapaPendenteDoRascunho,
  faltasDaVaga,
  LIMITES,
  NOVO_MS,
  nomeDoAutor,
  resumoDoEncerramento,
  slugDe,
  slugLivre,
  tempoMedioAteContratar,
  textoLimpo,
  transicaoPermitida,
  TRIAR_ANTIGO_MS,
  type AcaoDaVaga,
  type DadosDaVaga,
  type Etapa,
} from "./regras-recrutamento";

type Tx = Prisma.TransactionClient;

/** Só candidaturas de pessoas não excluídas contam e aparecem (D-15). */
export const ATIVA = { talento: { excluidoEm: null } } as const;

const corpoDe = (c: unknown): Record<string, unknown> =>
  (typeof c === "object" && c !== null ? c : {}) as Record<string, unknown>;

function dadosParaGravar(d: DadosDaVaga) {
  return {
    titulo: d.titulo,
    area: d.area,
    nivel: d.nivel,
    modeloTrabalho: d.modeloTrabalho,
    modeloTrabalhoOutro: d.modeloTrabalhoOutro,
    cidade: d.cidade,
    uf: d.uf,
    regime: d.regime,
    regimeOutro: d.regimeOutro,
    descricao: d.descricao,
    responsabilidades: d.responsabilidades,
    requisitosObrigatorios: d.requisitosObrigatorios,
    requisitosDesejaveis: d.requisitosDesejaveis,
    formacaoMinima: d.formacaoMinima,
    salarioMinimo: d.salarioMinimo,
    salarioMaximo: d.salarioMaximo,
    mostrarSalario: d.mostrarSalario,
    beneficios: d.beneficios as unknown as Prisma.InputJsonValue,
    perfilDesejado: d.perfilDesejado,
    competencias: d.competencias as unknown as Prisma.InputJsonValue,
  };
}

/** A vaga gravada de volta no formato de `DadosDaVaga` (para conferir faltas). */
export function dadosDaVagaGravada(v: Vaga): DadosDaVaga {
  return conferirVaga({
    ...v,
    salarioMinimo: v.salarioMinimo === null ? null : Number(v.salarioMinimo),
    salarioMaximo: v.salarioMaximo === null ? null : Number(v.salarioMaximo),
  }).dados;
}

function etapaAlcancadaDe(bruto: unknown, atual: number): number {
  const n =
    typeof bruto === "number" && Number.isInteger(bruto) ? bruto : atual;
  return Math.min(5, Math.max(1, Math.max(n, atual)));
}

/**
 * T229 — as vagas (R-02..R-12): lista com resumo, criação em 5 etapas com
 * rascunho no servidor, edição por seção, publicar, encerrar (avisando ou
 * não), reabrir, duplicar, excluir e meta. Tudo na empresa ativa.
 */
@Injectable()
export class VagasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaDoRecrutamento,
    private readonly avisos: AvisosAoCandidato,
  ) {}

  /** A vaga da empresa ativa — de outra empresa é "não encontrada". */
  async daEmpresa(
    vagaId: string,
    empresaId: string,
    db: Tx | PrismaService = this.prisma,
  ) {
    const v = await db.vaga.findFirst({ where: { id: vagaId, empresaId } });
    if (!v) throw new NotFoundException();
    return v;
  }

  // ------------------------------------------------------------ leitura

  async listar(ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const agora = Date.now();
    const [vagas, contagens, novos, antigos, pagina, contratados, rascunhos] =
      await Promise.all([
        this.prisma.vaga.findMany({
          where: { empresaId },
          orderBy: { atualizadoEm: "desc" },
          select: {
            id: true,
            codigo: true,
            slug: true,
            situacao: true,
            titulo: true,
            area: true,
            nivel: true,
            modeloTrabalho: true,
            modeloTrabalhoOutro: true,
            regime: true,
            regimeOutro: true,
            cidade: true,
            uf: true,
            etapaAlcancada: true,
            metaDias: true,
            publicadaEm: true,
            encerradaEm: true,
            primeiraContratacaoEm: true,
            criadoEm: true,
            atualizadoEm: true,
            atualizadoPorNome: true,
            salarioMinimo: true,
            salarioMaximo: true,
            beneficios: true,
          },
        }),
        this.prisma.candidatura.groupBy({
          by: ["vagaId", "etapa"],
          where: { empresaId, ...ATIVA },
          _count: { _all: true },
        }),
        this.prisma.candidatura.groupBy({
          by: ["vagaId"],
          where: {
            empresaId,
            ...ATIVA,
            criadoEm: { gte: new Date(agora - NOVO_MS) },
          },
          _count: { _all: true },
        }),
        // R-105 — por vaga, para o alerta da coluna "Para triar".
        this.prisma.candidatura.groupBy({
          by: ["vagaId"],
          where: {
            empresaId,
            ...ATIVA,
            etapa: "inscritos",
            etapaDesde: { lt: new Date(agora - TRIAR_ANTIGO_MS) },
            vaga: { situacao: "publicada" },
          },
          _count: { _all: true },
        }),
        this.prisma.paginaCarreiras.findUnique({ where: { empresaId } }),
        // T232 — "Quem foi contratado" (encerradas): a primeira contratação.
        this.prisma.candidatura.findMany({
          where: { empresaId, ...ATIVA, contratadaEm: { not: null } },
          orderBy: { contratadaEm: "asc" },
          select: {
            vagaId: true,
            nome: true,
            sobrenome: true,
            contratadaEm: true,
          },
        }),
        // T232 — "Falta preencher" (rascunhos): a vaga inteira, para as faltas.
        this.prisma.vaga.findMany({
          where: { empresaId, situacao: "rascunho" },
        }),
      ]);
    const contratadoPorVaga = new Map<string, { nome: string; em: Date }>();
    for (const c of contratados) {
      if (!contratadoPorVaga.has(c.vagaId) && c.contratadaEm) {
        contratadoPorVaga.set(c.vagaId, {
          nome: [c.nome, c.sobrenome].filter(Boolean).join(" "),
          em: c.contratadaEm,
        });
      }
    }
    const pendentePorVaga = new Map(
      rascunhos.map((r) => [
        r.id,
        etapaPendenteDoRascunho(dadosDaVagaGravada(r)),
      ]),
    );
    const porVaga = new Map<string, Record<Etapa, number>>();
    for (const c of contagens) {
      const linha =
        porVaga.get(c.vagaId) ??
        (Object.fromEntries(ETAPAS.map((e) => [e, 0])) as Record<
          Etapa,
          number
        >);
      linha[c.etapa] = c._count._all;
      porVaga.set(c.vagaId, linha);
    }
    const novosPorVaga = new Map(novos.map((n) => [n.vagaId, n._count._all]));
    const antigosPorVaga = new Map(
      antigos.map((n) => [n.vagaId, n._count._all]),
    );
    const anoAtual = new Date().getFullYear();
    let paraTriar = 0;
    const itens = vagas.map((v) => {
      const etapas =
        porVaga.get(v.id) ??
        (Object.fromEntries(ETAPAS.map((e) => [e, 0])) as Record<
          Etapa,
          number
        >);
      const total = ETAPAS.reduce((s, e) => s + etapas[e], 0);
      if (v.situacao === "publicada") paraTriar += etapas.inscritos;
      const { salarioMinimo, salarioMaximo, beneficios, ...resto } = v;
      const contratado = contratadoPorVaga.get(v.id) ?? null;
      return {
        ...resto,
        salarioMinimo: salarioMinimo === null ? null : Number(salarioMinimo),
        salarioMaximo: salarioMaximo === null ? null : Number(salarioMaximo),
        beneficios: Array.isArray(beneficios) ? beneficios.length : 0,
        contratado,
        etapaPendente: pendentePorVaga.get(v.id) ?? null,
        candidatos: {
          total,
          novos: novosPorVaga.get(v.id) ?? 0,
          etapas,
          paraTriarAntigos: antigosPorVaga.get(v.id) ?? 0,
        },
      };
    });
    return {
      resumo: {
        abertas: vagas.filter((v) => v.situacao === "publicada").length,
        paraTriar,
        paraTriarAntigos: antigos.reduce((s, n) => s + n._count._all, 0),
        // T232 — encerradas no ano com contratado ou aprovado.
        diasAteContratar: tempoMedioAteContratar(
          itens.map((v) => ({
            ...v,
            contratou:
              v.contratado !== null || v.candidatos.etapas.aprovados > 0,
          })),
          anoAtual,
        ),
      },
      carreiras: pagina ? { codigo: pagina.codigo, slug: pagina.slug } : null,
      vagas: itens,
    };
  }

  async detalhe(vagaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const v = await this.daEmpresa(vagaId, empresaId);
    const [contagens, pagina] = await Promise.all([
      this.prisma.candidatura.groupBy({
        by: ["etapa"],
        where: { vagaId, ...ATIVA },
        _count: { _all: true },
      }),
      this.prisma.paginaCarreiras.findUnique({ where: { empresaId } }),
    ]);
    const etapas = Object.fromEntries(ETAPAS.map((e) => [e, 0])) as Record<
      Etapa,
      number
    >;
    for (const c of contagens) etapas[c.etapa] = c._count._all;
    return {
      vaga: {
        ...v,
        salarioMinimo:
          v.salarioMinimo === null ? null : Number(v.salarioMinimo),
        salarioMaximo:
          v.salarioMaximo === null ? null : Number(v.salarioMaximo),
      },
      faltas: faltasDaVaga(dadosDaVagaGravada(v)),
      candidatos: { total: ETAPAS.reduce((s, e) => s + etapas[e], 0), etapas },
      carreiras: pagina ? { codigo: pagina.codigo, slug: pagina.slug } : null,
    };
  }

  /** Benefícios ativos do módulo Benefícios, para escolher na etapa 3. */
  async beneficiosDisponiveis(ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const lista = await this.prisma.beneficio.findMany({
      where: { empresaId, excluidoEm: null, situacao: "ativo" },
      select: {
        id: true,
        nome: true,
        categoria: true,
        tipoValor: true,
        regras: true,
      },
      orderBy: { nome: "asc" },
    });
    // R-119 — o detalhe do valor ("R$ 30,00 por dia útil · coparticipação").
    return lista.map(({ tipoValor, regras, ...b }) => ({
      ...b,
      detalhe: detalheDoBeneficio(tipoValor, regras),
    }));
  }

  /** R-117 — a cidade e a UF do cadastro da empresa ativa. */
  async localDaEmpresa(ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const e = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { cidade: true, uf: true },
    });
    const uf = (e?.uf ?? "").trim().toUpperCase();
    return {
      cidade: (e?.cidade ?? "").trim().slice(0, LIMITES.cidade) || null,
      uf: /^[A-Z]{2}$/.test(uf) ? uf : null,
    };
  }

  /** Prévia do e-mail ao candidato (sem dado de pessoa). */
  async previaDoEmail(tipo: unknown, vagaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    if (
      tipo !== "reprovacao" &&
      tipo !== "encerramento" &&
      tipo !== "confirmacao"
    ) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "tipo", motivo: "invalido" },
      ]);
    }
    const v = await this.daEmpresa(vagaId, empresaId);
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { nome: true },
    });
    const e = emailDoCandidato(tipo as TipoDeEmailDoCandidato, {
      primeiroNome: "(primeiro nome)",
      vaga: v.titulo,
      empresa: empresa?.nome ?? "",
    });
    return { assunto: e.assunto, texto: e.conteudo.texto };
  }

  // ----------------------------------------------------------- endereços

  /** A página de carreiras da empresa; criada na primeira publicação (D-10). */
  async garantirPagina(empresaId: string, tx: Tx) {
    const ja = await tx.paginaCarreiras.findUnique({ where: { empresaId } });
    if (ja) return ja;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('recrutamento_pagina_carreiras'))`;
    const deNovo = await tx.paginaCarreiras.findUnique({
      where: { empresaId },
    });
    if (deNovo) return deNovo;
    const codigos = await tx.paginaCarreiras.findMany({
      select: { codigo: true },
    });
    const maior = codigos.reduce(
      (m, c) => Math.max(m, Number(c.codigo) || 0),
      0,
    );
    const empresa = await tx.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      select: { nome: true },
    });
    // T231 — D-30: o endereço sugerido não repete o de outra empresa.
    const base = slugDe(empresa.nome, 50);
    return tx.paginaCarreiras.create({
      data: {
        empresaId,
        codigo: codigoDaPagina(maior),
        slug: slugLivre(
          base.length >= 3 ? base : `${base}-carreiras`,
          await enderecosDeOutras(tx, empresaId),
        ),
        // T232 — nasce com o nome da empresa (o editor exige um nome).
        nomeNaPagina: [...empresa.nome.trim()].slice(0, 80).join("") || null,
      },
    });
  }

  /** Código (6) e endereço (do título, com -2, -3…) da vaga, uma vez só. */
  private async enderecar(
    v: Pick<Vaga, "id" | "empresaId" | "titulo" | "codigo" | "slug">,
    tx: Tx,
  ) {
    if (v.codigo && v.slug) return { codigo: v.codigo, slug: v.slug };
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"recrutamento_vaga:" + v.empresaId}))`;
    let codigo = v.codigo;
    while (!codigo) {
      const c = codigoDaVaga();
      if (
        !(await tx.vaga.findUnique({
          where: { codigo: c },
          select: { id: true },
        }))
      )
        codigo = c;
    }
    const base = slugDe(v.titulo);
    const usados = await tx.vaga.findMany({
      where: {
        empresaId: v.empresaId,
        slug: { startsWith: base },
        NOT: { id: v.id },
      },
      select: { slug: true },
    });
    const slug = slugLivre(base, new Set(usados.map((u) => u.slug ?? "")));
    return { codigo, slug };
  }

  // ------------------------------------------------------------- escrita

  private conferir(corpo: unknown): DadosDaVaga {
    const { dados, erros } = conferirVaga(corpo);
    if (dados.titulo === "") {
      throw new RecusaDoRecrutamentoException("titulo_obrigatorio", [
        { campo: "titulo", motivo: "obrigatorio" },
      ]);
    }
    recusarSeHouverErros(erros);
    return dados;
  }

  private exigirCompleta(d: DadosDaVaga): void {
    const faltas = faltasDaVaga(d);
    if (faltas.length > 0) {
      throw new RecusaDoRecrutamentoException(
        "vaga_incompleta",
        faltas.map((f) => ({ campo: f.campo, motivo: "obrigatorio" as const })),
      );
    }
  }

  async criar(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    const dados = this.conferir(c);
    const publicar = c.publicar === true;
    if (publicar) this.exigirCompleta(dados);
    const autor = nomeDoAutor(ctx.actor);
    return this.prisma.$transaction(async (tx) => {
      const criada = await tx.vaga.create({
        data: {
          empresaId,
          ...dadosParaGravar(dados),
          etapaAlcancada: publicar ? 5 : etapaAlcancadaDe(c.etapaAlcancada, 1),
          criadoPorId: ctx.actor.id,
          atualizadoPorId: ctx.actor.id,
          atualizadoPorNome: autor,
        },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_vaga_criada",
        "recrutamento_vaga",
        criada.id,
        empresaId,
      );
      if (!publicar) return { id: criada.id, situacao: criada.situacao };
      return this.publicarNaTransacao(criada, ctx, tx);
    });
  }

  async editar(vagaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    const dados = this.conferir(c);
    return this.prisma.$transaction(async (tx) => {
      const v = await this.daEmpresa(vagaId, empresaId, tx);
      // Vaga no ar (ou já encerrada) não pode perder campo obrigatório.
      if (v.situacao !== "rascunho") this.exigirCompleta(dados);
      await tx.vaga.update({
        where: { id: v.id },
        data: {
          ...dadosParaGravar(dados),
          etapaAlcancada: etapaAlcancadaDe(c.etapaAlcancada, v.etapaAlcancada),
          atualizadoPorId: ctx.actor.id,
          atualizadoPorNome: nomeDoAutor(ctx.actor),
        },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_vaga_editada",
        "recrutamento_vaga",
        v.id,
        empresaId,
      );
      return { id: v.id, situacao: v.situacao };
    });
  }

  private async publicarNaTransacao(v: Vaga, ctx: ContextoDoRh, tx: Tx) {
    const empresaId = v.empresaId;
    const pagina = await this.garantirPagina(empresaId, tx);
    const { codigo, slug } = await this.enderecar(v, tx);
    const r = await tx.vaga.updateMany({
      where: { id: v.id, situacao: "rascunho" },
      data: {
        situacao: "publicada",
        codigo,
        slug,
        etapaAlcancada: 5,
        publicadaEm: new Date(),
        atualizadoPorId: ctx.actor.id,
        atualizadoPorNome: nomeDoAutor(ctx.actor),
      },
    });
    if (r.count !== 1)
      throw new RecusaDoRecrutamentoException("transicao_invalida");
    await this.auditoria.registrar(
      tx,
      ctx,
      "recrutamento_vaga_publicada",
      "recrutamento_vaga",
      v.id,
      empresaId,
    );
    return {
      id: v.id,
      situacao: "publicada" as const,
      codigo,
      slug,
      carreiras: { codigo: pagina.codigo, slug: pagina.slug },
    };
  }

  private exigirTransicao(v: Vaga, acao: AcaoDaVaga): void {
    if (!transicaoPermitida(v.situacao, acao)) {
      throw new RecusaDoRecrutamentoException("transicao_invalida");
    }
  }

  async publicar(vagaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    return this.prisma.$transaction(async (tx) => {
      const v = await this.daEmpresa(vagaId, empresaId, tx);
      this.exigirTransicao(v, "publicar");
      this.exigirCompleta(dadosDaVagaGravada(v));
      return this.publicarNaTransacao(v, ctx, tx);
    });
  }

  /**
   * Quem receberia o aviso de encerramento. R-122: por etapa ("X de Y"), os
   * nomes de quem está sem e-mail válido e quantos não recebem por regra.
   */
  async previaDoEncerramento(vagaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    await this.daEmpresa(vagaId, empresaId);
    return resumoDoEncerramento(await this.candidaturasDoAviso(vagaId));
  }

  private candidaturasDoAviso(vagaId: string) {
    return this.prisma.candidatura.findMany({
      where: { vagaId, ...ATIVA },
      select: {
        id: true,
        etapa: true,
        email: true,
        nome: true,
        sobrenome: true,
        colaboradorId: true,
      },
      orderBy: { criadoEm: "asc" },
    });
  }

  private async paraAvisarNoEncerramento(vagaId: string) {
    return destinatariosDoEncerramento(await this.candidaturasDoAviso(vagaId));
  }

  async encerrar(
    vagaId: string,
    corpo: unknown,
    ctx: ContextoDoRh,
    avisarSempre?: boolean,
  ) {
    const empresaId = empresaDoRh(ctx);
    const avisar = avisarSempre ?? corpoDe(corpo).avisar === true;
    const v = await this.prisma.$transaction(async (tx) => {
      const atual = await this.daEmpresa(vagaId, empresaId, tx);
      this.exigirTransicao(atual, "encerrar");
      const r = await tx.vaga.updateMany({
        where: { id: atual.id, situacao: "publicada" },
        data: {
          situacao: "encerrada",
          encerradaEm: new Date(),
          atualizadoPorId: ctx.actor.id,
          atualizadoPorNome: nomeDoAutor(ctx.actor),
        },
      });
      if (r.count !== 1)
        throw new RecusaDoRecrutamentoException("transicao_invalida");
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_vaga_encerrada",
        "recrutamento_vaga",
        atual.id,
        empresaId,
      );
      return atual;
    });
    let avisados = 0;
    if (avisar) {
      avisados = await this.avisos.avisar(
        "encerramento",
        empresaId,
        v.titulo,
        await this.paraAvisarNoEncerramento(v.id),
      );
    }
    return { id: v.id, situacao: "encerrada" as const, avisados };
  }

  async reabrir(vagaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    return this.prisma.$transaction(async (tx) => {
      const v = await this.daEmpresa(vagaId, empresaId, tx);
      this.exigirTransicao(v, "reabrir");
      const r = await tx.vaga.updateMany({
        where: { id: v.id, situacao: "encerrada" },
        data: {
          situacao: "publicada",
          encerradaEm: null,
          atualizadoPorId: ctx.actor.id,
          atualizadoPorNome: nomeDoAutor(ctx.actor),
        },
      });
      if (r.count !== 1)
        throw new RecusaDoRecrutamentoException("transicao_invalida");
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_vaga_reaberta",
        "recrutamento_vaga",
        v.id,
        empresaId,
      );
      return { id: v.id, situacao: "publicada" as const };
    });
  }

  async duplicar(vagaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    const titulo = textoLimpo(c.titulo);
    if (titulo === "") {
      throw new RecusaDoRecrutamentoException("titulo_obrigatorio", [
        { campo: "titulo", motivo: "obrigatorio" },
      ]);
    }
    if ([...titulo].length > LIMITES.titulo) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "titulo", motivo: "longo" },
      ]);
    }
    const levarSalario = c.levarSalario !== false;
    const levarPerfil = c.levarPerfil !== false;
    return this.prisma.$transaction(async (tx) => {
      const v = await this.daEmpresa(vagaId, empresaId, tx);
      const d = dadosDaVagaGravada(v);
      const copia: DadosDaVaga = {
        ...d,
        titulo,
        ...(levarSalario
          ? {}
          : {
              salarioMinimo: null,
              salarioMaximo: null,
              mostrarSalario: true,
              beneficios: [],
            }),
        ...(levarPerfil ? {} : { perfilDesejado: null, competencias: [] }),
      };
      const nova = await tx.vaga.create({
        data: {
          empresaId,
          ...dadosParaGravar(copia),
          etapaAlcancada: levarSalario ? 5 : 3,
          metaDias: v.metaDias,
          criadoPorId: ctx.actor.id,
          atualizadoPorId: ctx.actor.id,
          atualizadoPorNome: nomeDoAutor(ctx.actor),
        },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_vaga_duplicada",
        "recrutamento_vaga",
        nova.id,
        empresaId,
      );
      return { id: nova.id, situacao: nova.situacao };
    });
  }

  async excluir(vagaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const confirmou = corpoDe(corpo).confirmarCandidatos === true;
    return this.prisma.$transaction(async (tx) => {
      const v = await this.daEmpresa(vagaId, empresaId, tx);
      const ids = (
        await tx.candidatura.findMany({
          where: { vagaId: v.id },
          select: { id: true },
        })
      ).map((c) => c.id);
      if (ids.length > 0 && !confirmou) {
        throw new RecusaDoRecrutamentoException("confirmacao_necessaria");
      }
      // A pessoa fica no banco com o currículo (D-21); só o vínculo sai.
      await tx.curriculoCandidato.updateMany({
        where: { candidaturaId: { in: ids } },
        data: { candidaturaId: null },
      });
      await tx.talentoAnotacao.deleteMany({
        where: { vagaId: v.id, empresaId },
      });
      await tx.vaga.delete({ where: { id: v.id } });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_vaga_excluida",
        "recrutamento_vaga",
        v.id,
        empresaId,
      );
      return { id: v.id, candidaturasApagadas: ids.length };
    });
  }

  async meta(vagaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const bruto = corpoDe(corpo).metaDias;
    const metaDias = bruto === null ? null : bruto;
    if (
      metaDias !== null &&
      (typeof metaDias !== "number" ||
        !Number.isInteger(metaDias) ||
        metaDias < LIMITES.metaMinima ||
        metaDias > LIMITES.metaMaxima)
    ) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "metaDias", motivo: "invalido" },
      ]);
    }
    return this.prisma.$transaction(async (tx) => {
      const v = await this.daEmpresa(vagaId, empresaId, tx);
      await tx.vaga.update({
        where: { id: v.id },
        data: {
          metaDias,
          atualizadoPorId: ctx.actor.id,
          atualizadoPorNome: nomeDoAutor(ctx.actor),
        },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_vaga_editada",
        "recrutamento_vaga",
        v.id,
        empresaId,
      );
      return { id: v.id, metaDias };
    });
  }

  /** Garante a página de carreiras (para o link do banco antes da 1ª vaga). */
  async garantirCarreiras(ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const p = await this.prisma.$transaction((tx) =>
      this.garantirPagina(empresaId, tx),
    );
    return { codigo: p.codigo, slug: p.slug, bancoAberto: p.bancoAberto };
  }
}
