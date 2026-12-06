import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type EtapaCandidatura } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import {
  AvisosAoCandidato,
  type CandidaturaParaAvisar,
} from "./avisos-ao-candidato.service";
import {
  RecusaDoRecrutamentoException,
  recusarSeHouverErros,
} from "./recusa-do-recrutamento";
import {
  conferirPessoa,
  ETAPAS,
  LIMITES,
  MOTIVO_OUTRO_CANDIDATO,
  MOTIVOS_PADRAO,
  motivoPadraoValido,
  nomeDeMotivoValido,
  nomeDoAutor,
  nomeDoMotivoPadrao,
  textoLongo,
  type ErroDoCampo,
} from "./regras-recrutamento";
import { motivosRecentes } from "./motivos-recentes";
import { ATIVA, VagasService } from "./vagas.service";

type Tx = Prisma.TransactionClient;

const corpoDe = (c: unknown): Record<string, unknown> =>
  (typeof c === "object" && c !== null ? c : {}) as Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Etapas para onde "Mover para" leva (Reprovados é pela reprovação). */
const ETAPAS_DE_MOVER: readonly EtapaCandidatura[] = [
  "inscritos",
  "triagem",
  "entrevista",
  "aprovados",
];
const EM_ANDAMENTO: readonly EtapaCandidatura[] = [
  "inscritos",
  "triagem",
  "entrevista",
];

const semReprovacao = {
  etapaAntesDaReprovacao: null,
  motivoReprovacao: null,
  motivoProprioId: null,
  comentarioReprovacao: null,
  reprovadaEm: null,
  reprovadaPorId: null,
} as const;

/** Até 200 candidaturas por ação em lote. */
const LOTE_MAXIMO = 200;

function idsDe(bruto: unknown): string[] {
  if (!Array.isArray(bruto)) return [];
  return [
    ...new Set(
      bruto.filter((i): i is string => typeof i === "string" && UUID.test(i)),
    ),
  ];
}

function exigirIds(ids: string[]): void {
  if (ids.length === 0 || ids.length > LOTE_MAXIMO) {
    throw new RecusaDoRecrutamentoException("dados_invalidos", [
      { campo: "ids", motivo: ids.length === 0 ? "obrigatorio" : "muitos" },
    ]);
  }
}

type MotivoEscolhido =
  | { tipo: "padrao"; codigo: string }
  | { tipo: "proprio"; id: string }
  | { tipo: "novo"; nome: string };

function motivoDe(bruto: unknown): MotivoEscolhido {
  const m = corpoDe(bruto);
  if (m.codigo !== undefined) {
    if (!motivoPadraoValido(m.codigo))
      throw new RecusaDoRecrutamentoException("motivo_invalido");
    return { tipo: "padrao", codigo: m.codigo };
  }
  if (m.proprioId !== undefined) {
    if (typeof m.proprioId !== "string" || !UUID.test(m.proprioId)) {
      throw new RecusaDoRecrutamentoException("motivo_invalido");
    }
    return { tipo: "proprio", id: m.proprioId };
  }
  if (m.novo !== undefined) {
    const nome = nomeDeMotivoValido(m.novo);
    if (!nome) throw new RecusaDoRecrutamentoException("motivo_invalido");
    return { tipo: "novo", nome };
  }
  throw new RecusaDoRecrutamentoException("motivo_obrigatorio");
}

/**
 * T229 — o funil da vaga e a ficha do candidato (R-12..R-16): mover,
 * reprovar (com motivo e aviso opcional), desfazer, aprovar com o destino
 * dos demais, registrar a contratação feita pela Nova admissão, corrigir
 * dados, anotações e motivos próprios. Pessoas excluídas a pedido nunca
 * aparecem nem contam.
 */
@Injectable()
export class CandidaturasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaDoRecrutamento,
    private readonly avisos: AvisosAoCandidato,
    private readonly vagas: VagasService,
  ) {}

  private async daEmpresa(
    candidaturaId: string,
    empresaId: string,
    db: Tx | PrismaService = this.prisma,
  ) {
    const c = await db.candidatura.findFirst({
      where: { id: candidaturaId, empresaId, ...ATIVA },
      include: { vaga: { select: { id: true, titulo: true, situacao: true } } },
    });
    if (!c) throw new NotFoundException();
    return c;
  }

  private evento(
    tx: Tx,
    ctx: ContextoDoRh,
    empresaId: string,
    candidaturaId: string,
    tipo: Prisma.CandidaturaEventoUncheckedCreateInput["tipo"],
    extra: Partial<Prisma.CandidaturaEventoUncheckedCreateInput> = {},
  ) {
    return tx.candidaturaEvento.create({
      data: {
        empresaId,
        candidaturaId,
        tipo,
        autorId: ctx.actor.id,
        autorNome: nomeDoAutor(ctx.actor),
        ...extra,
      },
    });
  }

  // ------------------------------------------------------------ leitura

  async funil(vagaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    await this.vagas.daEmpresa(vagaId, empresaId);
    const linhas = await this.prisma.candidatura.findMany({
      where: { vagaId, empresaId, ...ATIVA },
      orderBy: { criadoEm: "desc" },
      select: {
        id: true,
        talentoId: true,
        nome: true,
        sobrenome: true,
        email: true,
        telefone: true,
        cidade: true,
        uf: true,
        experiencia: true,
        etapa: true,
        etapaDesde: true,
        origem: true,
        criadoEm: true,
        colaboradorId: true,
        contratadaEm: true,
        reprovadaEm: true,
        motivoReprovacao: true,
        motivoProprio: { select: { nome: true } },
        talento: {
          select: {
            cargoDesejado: true,
            _count: { select: { curriculos: true } },
          },
        },
      },
    });
    return {
      candidaturas: linhas.map(({ talento, motivoProprio, ...c }) => ({
        ...c,
        // T232 — o cartão do funil mostra o cargo da pessoa e a cidade.
        cargoDesejado: talento.cargoDesejado,
        motivoNome:
          motivoProprio?.nome ??
          (c.motivoReprovacao ? nomeDoMotivoPadrao(c.motivoReprovacao) : null),
        temCurriculo: talento._count.curriculos > 0,
      })),
    };
  }

  async ficha(candidaturaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = await this.prisma.candidatura.findFirst({
      where: { id: candidaturaId, empresaId, ...ATIVA },
      include: {
        vaga: { select: { id: true, titulo: true, situacao: true } },
        motivoProprio: { select: { nome: true } },
        eventos: {
          orderBy: { criadoEm: "desc" },
          select: {
            id: true,
            tipo: true,
            etapaDe: true,
            etapaPara: true,
            autorNome: true,
            criadoEm: true,
          },
        },
        talento: {
          select: {
            id: true,
            origem: true,
            cargoDesejado: true,
            sobre: true,
            colaboradorId: true,
            criadoEm: true,
            curriculos: {
              orderBy: { criadoEm: "desc" },
              select: {
                id: true,
                formato: true,
                tamanhoBytes: true,
                nomeOriginal: true,
                situacao: true,
                enviadoPor: true,
                criadoEm: true,
              },
            },
            anotacoes: {
              orderBy: { criadoEm: "desc" },
              select: {
                id: true,
                vagaId: true,
                texto: true,
                autorId: true,
                autorNome: true,
                criadoEm: true,
                // T232 — "editada" na anotação corrigida.
                editadoEm: true,
              },
            },
            _count: { select: { candidaturas: true } },
          },
        },
      },
    });
    if (!c) throw new NotFoundException();
    const { talento, motivoProprio, eventos, ...candidatura } = c;
    const titulos = await this.titulosDasVagas(
      talento.anotacoes.map((a) => a.vagaId),
    );
    return {
      candidatura: {
        ...candidatura,
        motivoNome:
          motivoProprio?.nome ??
          (candidatura.motivoReprovacao
            ? nomeDoMotivoPadrao(candidatura.motivoReprovacao)
            : null),
      },
      talento: {
        id: talento.id,
        origem: talento.origem,
        cargoDesejado: talento.cargoDesejado,
        sobre: talento.sobre,
        colaboradorId: talento.colaboradorId,
        criadoEm: talento.criadoEm,
        candidaturas: talento._count.candidaturas,
      },
      curriculos: talento.curriculos,
      anotacoes: talento.anotacoes.map((a) => ({
        ...a,
        vagaTitulo: a.vagaId ? (titulos.get(a.vagaId) ?? null) : null,
        minha: a.autorId === ctx.actor.id,
      })),
      historico: eventos,
      emails: await this.avisos.situacoes(c.id),
    };
  }

  async titulosDasVagas(ids: readonly (string | null)[]) {
    const unicos = [...new Set(ids.filter((i): i is string => i !== null))];
    if (unicos.length === 0) return new Map<string, string>();
    const vs = await this.prisma.vaga.findMany({
      where: { id: { in: unicos } },
      select: { id: true, titulo: true },
    });
    return new Map(vs.map((v) => [v.id, v.titulo]));
  }

  // -------------------------------------------------------------- mover

  async mover(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    const ids = idsDe(c.ids);
    exigirIds(ids);
    const etapa = c.etapa as EtapaCandidatura;
    if (!ETAPAS_DE_MOVER.includes(etapa)) {
      throw new RecusaDoRecrutamentoException("etapa_invalida");
    }
    return this.prisma.$transaction(async (tx) => {
      const cands = await tx.candidatura.findMany({
        where: { id: { in: ids }, empresaId, ...ATIVA },
      });
      if (cands.length !== ids.length) throw new NotFoundException();
      let movidas = 0;
      for (const cand of cands) {
        if (cand.etapa === etapa) continue;
        await tx.candidatura.update({
          where: { id: cand.id },
          data: {
            etapa,
            etapaDesde: new Date(),
            // Sair de Reprovados por "Mover para" desfaz a reprovação.
            ...(cand.etapa === "reprovados" ? semReprovacao : {}),
          },
        });
        await this.evento(tx, ctx, empresaId, cand.id, "mudanca_etapa", {
          etapaDe: cand.etapa,
          etapaPara: etapa,
        });
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_candidatura_movida",
          "recrutamento_candidatura",
          cand.id,
          empresaId,
        );
        movidas += 1;
      }
      return { movidas };
    });
  }

  // ----------------------------------------------------------- reprovar

  private async resolverMotivo(
    m: MotivoEscolhido,
    empresaId: string,
    ctx: ContextoDoRh,
    tx: Tx,
  ) {
    if (m.tipo === "padrao") return { codigo: m.codigo, proprioId: null };
    if (m.tipo === "proprio") {
      const p = await tx.motivoReprovacaoProprio.findFirst({
        where: { id: m.id, empresaId, arquivadoEm: null },
      });
      if (!p) throw new RecusaDoRecrutamentoException("motivo_invalido");
      await tx.motivoReprovacaoProprio.update({
        where: { id: p.id },
        data: { usadoEm: new Date() },
      });
      return { codigo: "proprio", proprioId: p.id };
    }
    const p = await this.criarMotivoNaTransacao(m.nome, empresaId, ctx, tx);
    await tx.motivoReprovacaoProprio.update({
      where: { id: p.id },
      data: { usadoEm: new Date() },
    });
    return { codigo: "proprio", proprioId: p.id };
  }

  /**
   * Reprova na transação e devolve quem deve ser avisado (se `avisar`).
   * Já reprovadas e contratadas ficam como estão.
   */
  private async reprovarNaTransacao(
    tx: Tx,
    ctx: ContextoDoRh,
    empresaId: string,
    ids: readonly string[],
    motivo: { codigo: string; proprioId: string | null },
    comentario: string | null,
  ) {
    const cands = await tx.candidatura.findMany({
      where: { id: { in: [...ids] }, empresaId, ...ATIVA },
      include: { vaga: { select: { titulo: true } } },
    });
    if (cands.length !== ids.length) throw new NotFoundException();
    const reprovadas: (CandidaturaParaAvisar & {
      vagaTitulo: string;
      vagaId: string;
    })[] = [];
    for (const c of cands) {
      if (c.etapa === "reprovados" || c.colaboradorId) continue;
      await tx.candidatura.update({
        where: { id: c.id },
        data: {
          etapa: "reprovados",
          etapaDesde: new Date(),
          etapaAntesDaReprovacao: c.etapa,
          motivoReprovacao: motivo.codigo,
          motivoProprioId: motivo.proprioId,
          comentarioReprovacao: comentario,
          reprovadaEm: new Date(),
          reprovadaPorId: ctx.actor.id,
        },
      });
      await this.evento(tx, ctx, empresaId, c.id, "reprovacao", {
        etapaDe: c.etapa,
        etapaPara: "reprovados",
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_candidatura_reprovada",
        "recrutamento_candidatura",
        c.id,
        empresaId,
      );
      reprovadas.push({
        id: c.id,
        nome: c.nome,
        email: c.email,
        vagaTitulo: c.vaga.titulo,
        vagaId: c.vagaId,
      });
    }
    return reprovadas;
  }

  private async avisarReprovadas(
    empresaId: string,
    reprovadas: readonly (CandidaturaParaAvisar & {
      vagaTitulo: string;
      vagaId: string;
    })[],
  ): Promise<number> {
    let avisos = 0;
    const porVaga = new Map<string, typeof reprovadas>();
    for (const r of reprovadas)
      porVaga.set(r.vagaId, [...(porVaga.get(r.vagaId) ?? []), r]);
    for (const lista of porVaga.values()) {
      avisos += await this.avisos.avisar(
        "reprovacao",
        empresaId,
        lista[0]!.vagaTitulo,
        lista,
      );
    }
    return avisos;
  }

  async reprovar(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    const ids = idsDe(c.ids);
    exigirIds(ids);
    const motivo = motivoDe(c.motivo);
    const comentario = textoLongo(c.comentario);
    if ([...comentario].length > LIMITES.comentario) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "comentario", motivo: "longo" },
      ]);
    }
    const reprovadas = await this.prisma.$transaction(async (tx) => {
      const m = await this.resolverMotivo(motivo, empresaId, ctx, tx);
      return this.reprovarNaTransacao(
        tx,
        ctx,
        empresaId,
        ids,
        m,
        comentario === "" ? null : comentario,
      );
    });
    const avisos =
      c.avisar === true
        ? await this.avisarReprovadas(empresaId, reprovadas)
        : 0;
    return { reprovadas: reprovadas.length, avisos };
  }

  async desfazerReprovacao(candidaturaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    return this.prisma.$transaction(async (tx) => {
      const c = await this.daEmpresa(candidaturaId, empresaId, tx);
      if (c.etapa !== "reprovados") {
        throw new RecusaDoRecrutamentoException("reprovacao_inexistente");
      }
      const volta = c.etapaAntesDaReprovacao ?? "inscritos";
      await tx.candidatura.update({
        where: { id: c.id },
        data: { etapa: volta, etapaDesde: new Date(), ...semReprovacao },
      });
      await this.evento(tx, ctx, empresaId, c.id, "reprovacao_desfeita", {
        etapaDe: "reprovados",
        etapaPara: volta,
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_candidatura_reprovacao_desfeita",
        "recrutamento_candidatura",
        c.id,
        empresaId,
      );
      return { id: c.id, etapa: volta };
    });
  }

  // ------------------------------------------------------------ aprovar

  /**
   * D-17: leva a candidatura a Aprovados e decide o destino dos demais em
   * andamento (deixar; reprovar avisando; reprovar sem avisar — motivo
   * "Outro candidato selecionado"); com `encerrarVaga`, encerra também.
   */
  async aprovar(candidaturaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    const demais = c.demais ?? "deixar";
    if (
      demais !== "deixar" &&
      demais !== "reprovar_avisando" &&
      demais !== "reprovar_sem_aviso"
    ) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "demais", motivo: "invalido" },
      ]);
    }
    const encerrarVaga = c.encerrarVaga === true;
    const { vaga, reprovadas } = await this.prisma.$transaction(async (tx) => {
      const cand = await this.daEmpresa(candidaturaId, empresaId, tx);
      if (cand.etapa !== "aprovados") {
        await tx.candidatura.update({
          where: { id: cand.id },
          data: {
            etapa: "aprovados",
            etapaDesde: new Date(),
            ...(cand.etapa === "reprovados" ? semReprovacao : {}),
          },
        });
        await this.evento(tx, ctx, empresaId, cand.id, "mudanca_etapa", {
          etapaDe: cand.etapa,
          etapaPara: "aprovados",
        });
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_candidatura_movida",
          "recrutamento_candidatura",
          cand.id,
          empresaId,
        );
      }
      let reprovadas: Awaited<
        ReturnType<CandidaturasService["reprovarNaTransacao"]>
      > = [];
      if (demais !== "deixar") {
        const outros = await tx.candidatura.findMany({
          where: {
            vagaId: cand.vagaId,
            empresaId,
            ...ATIVA,
            id: { not: cand.id },
            etapa: { in: [...EM_ANDAMENTO] },
            colaboradorId: null,
          },
          select: { id: true },
        });
        reprovadas = await this.reprovarNaTransacao(
          tx,
          ctx,
          empresaId,
          outros.map((o) => o.id),
          { codigo: MOTIVO_OUTRO_CANDIDATO, proprioId: null },
          null,
        );
      }
      return { vaga: cand.vaga, reprovadas };
    });
    const avisos =
      demais === "reprovar_avisando"
        ? await this.avisarReprovadas(empresaId, reprovadas)
        : 0;
    let vagaEncerrada = false;
    if (encerrarVaga && vaga.situacao === "publicada") {
      await this.vagas.encerrar(vaga.id, {}, ctx, false);
      vagaEncerrada = true;
    }
    return {
      id: candidaturaId,
      etapa: "aprovados" as const,
      reprovadas: reprovadas.length,
      avisos,
      vagaEncerrada,
    };
  }

  /**
   * D-18: a Nova admissão aberta pela candidatura terminou; liga a
   * candidatura (e a pessoa) ao colaborador criado. O colaborador precisa
   * ser da mesma empresa e ter o mesmo CPF da candidatura.
   */
  async registrarContratacao(
    candidaturaId: string,
    corpo: unknown,
    ctx: ContextoDoRh,
  ) {
    const empresaId = empresaDoRh(ctx);
    const colaboradorId = corpoDe(corpo).colaboradorId;
    if (typeof colaboradorId !== "string" || !UUID.test(colaboradorId)) {
      throw new RecusaDoRecrutamentoException("contratacao_invalida");
    }
    return this.prisma.$transaction(async (tx) => {
      const c = await this.daEmpresa(candidaturaId, empresaId, tx);
      if (c.colaboradorId)
        throw new RecusaDoRecrutamentoException("ja_contratada");
      if (c.etapa !== "aprovados") {
        throw new RecusaDoRecrutamentoException("candidatura_nao_aprovada");
      }
      // T231 — D-38: sem CPF (pessoa vinda do RH) não há como ligar.
      if (!c.cpf) throw new RecusaDoRecrutamentoException("cpf_ausente");
      const perfil = await tx.perfilPessoalColaborador.findFirst({
        where: { empresaId, colaboradorId, cpf: c.cpf },
        select: { id: true },
      });
      if (!perfil)
        throw new RecusaDoRecrutamentoException("contratacao_invalida");
      const agora = new Date();
      const r = await tx.candidatura.updateMany({
        where: { id: c.id, colaboradorId: null },
        data: { colaboradorId, contratadaEm: agora },
      });
      if (r.count !== 1)
        throw new RecusaDoRecrutamentoException("ja_contratada");
      await tx.talento.update({
        where: { id: c.talentoId },
        data: { colaboradorId },
      });
      await tx.vaga.updateMany({
        where: { id: c.vagaId, primeiraContratacaoEm: null },
        data: { primeiraContratacaoEm: agora },
      });
      await this.evento(tx, ctx, empresaId, c.id, "contratacao");
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_candidatura_contratada",
        "recrutamento_candidatura",
        c.id,
        empresaId,
      );
      return { id: c.id, colaboradorId, contratadaEm: agora };
    });
  }

  // ------------------------------------------------------ dados e notas

  /** Correção dos dados pelo RH (candidatura e pessoa). */
  async corrigirDados(
    candidaturaId: string,
    corpo: unknown,
    ctx: ContextoDoRh,
  ) {
    const empresaId = empresaDoRh(ctx);
    const erros: ErroDoCampo[] = [];
    // T231 — D-38: CPF e telefone só são exigidos de quem já os tinha (quem
    // veio do RH pode ficar sem eles; nunca se apaga o que existia).
    const atual = await this.daEmpresa(candidaturaId, empresaId);
    const d = conferirPessoa(corpoDe(corpo), erros, {
      exigirCep: false,
      exigirCpfETelefone: atual.cpf !== null || atual.telefone !== null,
    });
    recusarSeHouverErros(erros);
    const dados = {
      nome: d.nome,
      sobrenome: d.sobrenome,
      email: d.email,
      telefone: d.telefone === "" ? null : d.telefone,
      cpf: d.cpf === "" ? null : d.cpf,
      cep: d.cep === "" ? null : d.cep,
      cidade: d.cidade,
      uf: d.uf,
      bairro: d.bairro,
      experiencia: d.experiencia,
    };
    try {
      return await this.prisma.$transaction(async (tx) => {
        const c = await this.daEmpresa(candidaturaId, empresaId, tx);
        if (dados.cpf !== null && dados.cpf !== c.cpf) {
          const outra = await tx.candidatura.findFirst({
            where: {
              vagaId: c.vagaId,
              cpf: dados.cpf,
              id: { not: c.id },
              ...ATIVA,
            },
            select: { id: true },
          });
          if (outra)
            throw new RecusaDoRecrutamentoException("cpf_em_uso_na_vaga");
        }
        await tx.candidatura.update({ where: { id: c.id }, data: dados });
        await tx.talento.update({ where: { id: c.talentoId }, data: dados });
        await this.evento(tx, ctx, empresaId, c.id, "dados_corrigidos");
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_candidatura_dados_corrigidos",
          "recrutamento_candidatura",
          c.id,
          empresaId,
        );
        return { id: c.id };
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        throw new RecusaDoRecrutamentoException("cpf_em_uso_na_vaga");
      }
      throw e;
    }
  }

  async anotar(candidaturaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const texto = textoLongo(corpoDe(corpo).texto);
    if (texto === "" || [...texto].length > LIMITES.anotacao) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "texto", motivo: texto === "" ? "obrigatorio" : "longo" },
      ]);
    }
    return this.prisma.$transaction(async (tx) => {
      const c = await this.daEmpresa(candidaturaId, empresaId, tx);
      const a = await tx.talentoAnotacao.create({
        data: {
          empresaId,
          talentoId: c.talentoId,
          vagaId: c.vagaId,
          texto,
          autorId: ctx.actor.id,
          autorNome: nomeDoAutor(ctx.actor),
        },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_anotacao_criada",
        "recrutamento_anotacao",
        a.id,
        empresaId,
      );
      return { id: a.id, criadoEm: a.criadoEm };
    });
  }

  /** Só quem escreveu (ou o master técnico) apaga a anotação. */
  async excluirAnotacao(anotacaoId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.talentoAnotacao.findFirst({
        where: { id: anotacaoId, empresaId, talento: { excluidoEm: null } },
      });
      if (!a) throw new NotFoundException();
      if (a.autorId !== ctx.actor.id && ctx.actor.role !== "master_tecnico") {
        throw new ForbiddenException();
      }
      await tx.talentoAnotacao.delete({ where: { id: a.id } });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_anotacao_removida",
        "recrutamento_anotacao",
        a.id,
        empresaId,
      );
      return { id: a.id };
    });
  }

  // ------------------------------------------------------------ motivos

  async motivos(ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const proprios = await this.prisma.motivoReprovacaoProprio.findMany({
      where: { empresaId, arquivadoEm: null },
      orderBy: [{ usadoEm: { sort: "desc", nulls: "last" } }, { nome: "asc" }],
      select: { id: true, nome: true, usadoEm: true },
    });
    // T232 — "Usados recentemente": os mais usados nas últimas reprovações.
    const ultimas = await this.prisma.candidatura.findMany({
      where: { empresaId, ...ATIVA, reprovadaEm: { not: null } },
      orderBy: { reprovadaEm: "desc" },
      take: 200,
      select: { motivoReprovacao: true, motivoProprioId: true },
    });
    const recentes = motivosRecentes(ultimas, proprios, nomeDoMotivoPadrao);
    return { padrao: MOTIVOS_PADRAO, proprios, recentes };
  }

  private async criarMotivoNaTransacao(
    nome: string,
    empresaId: string,
    ctx: ContextoDoRh,
    tx: Tx,
  ) {
    const ativos = await tx.motivoReprovacaoProprio.findMany({
      where: { empresaId, arquivadoEm: null },
      select: { id: true, nome: true },
    });
    const igual = ativos.find(
      (m) =>
        m.nome.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"),
    );
    if (igual) return igual;
    const m = await tx.motivoReprovacaoProprio.create({
      data: { empresaId, nome, criadoPorId: ctx.actor.id },
    });
    await this.auditoria.registrar(
      tx,
      ctx,
      "recrutamento_motivo_criado",
      "recrutamento_motivo",
      m.id,
      empresaId,
    );
    return m;
  }

  async criarMotivo(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const nome = nomeDeMotivoValido(corpoDe(corpo).nome);
    if (!nome) throw new RecusaDoRecrutamentoException("motivo_invalido");
    const m = await this.prisma.$transaction((tx) =>
      this.criarMotivoNaTransacao(nome, empresaId, ctx, tx),
    );
    return { id: m.id, nome: m.nome };
  }

  async arquivarMotivo(motivoId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    return this.prisma.$transaction(async (tx) => {
      const m = await tx.motivoReprovacaoProprio.findFirst({
        where: { id: motivoId, empresaId, arquivadoEm: null },
      });
      if (!m) throw new NotFoundException();
      await tx.motivoReprovacaoProprio.update({
        where: { id: m.id },
        data: { arquivadoEm: new Date() },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_motivo_arquivado",
        "recrutamento_motivo",
        m.id,
        empresaId,
      );
      return { id: m.id };
    });
  }

  // ------------------------------------------------ banco → vaga

  /** "Adicionar a uma vaga": pessoas do banco entram em Inscritos. */
  async adicionarTalentos(
    vagaId: string,
    talentoIds: readonly string[],
    ctx: ContextoDoRh,
  ) {
    const empresaId = empresaDoRh(ctx);
    const ids = idsDe(talentoIds);
    exigirIds(ids);
    return this.prisma.$transaction(async (tx) => {
      const v = await this.vagas.daEmpresa(vagaId, empresaId, tx);
      if (v.situacao !== "publicada")
        throw new RecusaDoRecrutamentoException("vaga_nao_aberta");
      const talentos = await tx.talento.findMany({
        where: { id: { in: ids }, empresaId, excluidoEm: null },
      });
      if (talentos.length !== ids.length) throw new NotFoundException();
      const ja = new Set(
        (
          await tx.candidatura.findMany({
            where: { vagaId: v.id, talentoId: { in: ids } },
            select: { talentoId: true },
          })
        ).map((c) => c.talentoId),
      );
      let adicionados = 0;
      for (const t of talentos) {
        if (ja.has(t.id)) continue;
        const cand = await tx.candidatura.create({
          data: {
            empresaId,
            vagaId: v.id,
            talentoId: t.id,
            origem: "banco_de_talentos",
            nome: t.nome,
            sobrenome: t.sobrenome,
            email: t.email,
            telefone: t.telefone,
            cpf: t.cpf,
            cep: t.cep,
            cidade: t.cidade,
            uf: t.uf,
            bairro: t.bairro,
            experiencia: t.experiencia,
          },
        });
        await this.evento(tx, ctx, empresaId, cand.id, "inscricao", {
          etapaPara: "inscritos",
        });
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_talento_adicionado_a_vaga",
          "recrutamento_candidatura",
          cand.id,
          empresaId,
        );
        adicionados += 1;
      }
      return { adicionados, jaEstavam: ja.size };
    });
  }

  /** As etapas, na ordem (para a tela não repetir a lista). */
  etapas() {
    return ETAPAS;
  }
}
