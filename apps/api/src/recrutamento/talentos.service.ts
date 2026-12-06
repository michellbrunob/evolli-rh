import {
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../database/prisma.service";
import type { ArquivoDoDocumento } from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import { CandidaturasService } from "./candidaturas.service";
import { CurriculosService } from "./curriculos.service";
import { conferirPessoaDoRh } from "./importacao-recrutamento";
import {
  RecusaDoRecrutamentoException,
  recusarSeHouverErros,
} from "./recusa-do-recrutamento";
import {
  EXPERIENCIAS,
  LIMITES,
  NOVO_MS,
  nomeDoAutor,
  RETENCAO_EXCLUIDO_MS,
  semAcento,
  textoLimpo,
  textoLongo,
  UFS,
  type ErroDoCampo,
} from "./regras-recrutamento";

/** R-106: até 100 pessoas por vez na exclusão em lote. */
export const LOTE_DA_EXCLUSAO = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids válidos e sem repetição do lote. */
export function idsDoLote(bruto: unknown): string[] {
  if (!Array.isArray(bruto)) return [];
  return [
    ...new Set(
      bruto.filter((i): i is string => typeof i === "string" && UUID.test(i)),
    ),
  ];
}

/**
 * R-107 (D-38): a correção nunca apaga o CPF ou o telefone que a pessoa já
 * tinha; o resto segue as regras do cadastro manual (D-39).
 */
export function errosDaCorrecao(
  atual: { cpf: string | null; telefone: string | null },
  novo: { cpf: string | null; telefone: string | null },
): ErroDoCampo[] {
  const erros: ErroDoCampo[] = [];
  if (atual.cpf && !novo.cpf)
    erros.push({ campo: "cpf", motivo: "obrigatorio" });
  if (atual.telefone && !novo.telefone)
    erros.push({ campo: "telefone", motivo: "obrigatorio" });
  return erros;
}

const corpoDe = (c: unknown): Record<string, unknown> =>
  (typeof c === "object" && c !== null ? c : {}) as Record<string, unknown>;

/** Situação da pessoa no banco (R-24). */
export type SituacaoDoTalento =
  "em_processo" | "contratado" | "ja_participou" | "sem_processo";
export const SEGMENTOS = [
  "todos",
  "em_processo",
  "ja_participaram",
  "cadastro_aberto",
  // T231 — importados ou cadastrados pelo RH (R-26).
  "pelo_rh",
] as const;
const PELO_RH: readonly string[] = ["importado", "cadastrado_rh"];
const POR_PAGINA = 20;
const ORIGENS = [
  "candidatura",
  "cadastro_aberto",
  "importado",
  "cadastrado_rh",
] as const;

export interface FiltrosDoBanco {
  busca?: string | undefined;
  segmento?: string | undefined;
  situacao?: string | undefined;
  origem?: string | undefined;
  experiencia?: string | undefined;
  uf?: string | undefined;
  cidade?: string | undefined;
  pagina?: number | undefined;
}

/** Busca sem acento por nome, cargo, e-mail ou CPF (a partir de 3 dígitos). */
export function casaComBusca(
  t: {
    nome: string;
    sobrenome: string | null;
    email: string;
    cpf: string | null;
    cargoDesejado: string | null;
  },
  busca: string,
): boolean {
  const termo = semAcento(busca.trim());
  if (termo === "") return true;
  const digitos = termo.replace(/\D/g, "");
  if (digitos.length >= 3 && /^[\d.\-\s]+$/.test(termo))
    return t.cpf?.includes(digitos) ?? false;
  const texto = semAcento(
    [t.nome, t.sobrenome ?? "", t.email, t.cargoDesejado ?? ""].join(" "),
  );
  return texto.includes(termo);
}

/** Ordem de confirmação da exclusão: o nome digitado (sem acento/caixa). */
export function nomeConfere(
  digitado: unknown,
  t: { nome: string; sobrenome: string | null },
): boolean {
  const d = semAcento(textoLimpo(digitado));
  if (d === "") return false;
  const nome = semAcento(t.nome);
  const completo = semAcento([t.nome, t.sobrenome ?? ""].join(" ").trim());
  return d === nome || d === completo;
}

/** Em processo: candidatura em andamento numa vaga publicada. */
export function situacaoDoTalento(t: {
  colaboradorId: string | null;
  candidaturas: readonly {
    etapa: string;
    colaboradorId: string | null;
    vaga: { situacao: string };
  }[];
}): SituacaoDoTalento {
  if (t.colaboradorId) return "contratado";
  if (
    t.candidaturas.some(
      (c) =>
        c.etapa !== "reprovados" &&
        !c.colaboradorId &&
        c.vaga.situacao === "publicada",
    )
  ) {
    return "em_processo";
  }
  return t.candidaturas.length > 0 ? "ja_participou" : "sem_processo";
}

/**
 * T229 — o banco de talentos (R-24, R-25): uma linha por pessoa, lista com
 * busca e filtros, perfil, exclusão a pedido (D-15) e a limpeza da cópia de
 * segurança depois de 90 dias.
 */
@Injectable()
export class TalentosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("TalentosService");
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaDoRecrutamento,
    private readonly curriculos: CurriculosService,
    private readonly candidaturas: CandidaturasService,
  ) {}

  /** A limpeza roda a cada 6 horas (fora dos testes). */
  onModuleInit(): void {
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(
      () => void this.limparSemFalhar(),
      6 * 60 * 60 * 1000,
    );
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async limparSemFalhar() {
    try {
      await this.limpar(new Date());
    } catch {
      this.logger.warn("Limpeza do Recrutamento falhou; tenta de novo depois.");
    }
  }

  private async daEmpresa(talentoId: string, empresaId: string) {
    const t = await this.prisma.talento.findFirst({
      where: { id: talentoId, empresaId, excluidoEm: null },
    });
    if (!t) throw new NotFoundException();
    return t;
  }

  async listar(filtros: FiltrosDoBanco, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const todos = await this.prisma.talento.findMany({
      where: { empresaId, excluidoEm: null },
      orderBy: { criadoEm: "desc" },
      select: {
        id: true,
        nome: true,
        sobrenome: true,
        email: true,
        cpf: true,
        telefone: true,
        cidade: true,
        uf: true,
        cargoDesejado: true,
        experiencia: true,
        origem: true,
        colaboradorId: true,
        criadoEm: true,
        candidaturas: {
          orderBy: { criadoEm: "desc" },
          select: {
            id: true,
            etapa: true,
            colaboradorId: true,
            criadoEm: true,
            vaga: { select: { id: true, titulo: true, situacao: true } },
          },
        },
        _count: { select: { curriculos: true } },
      },
    });
    const agora = Date.now();
    const linhas = todos.map((t) => ({ ...t, situacao: situacaoDoTalento(t) }));
    const resumo = {
      total: linhas.length,
      emProcesso: linhas.filter((t) => t.situacao === "em_processo").length,
      novos: linhas.filter((t) => agora - t.criadoEm.getTime() < NOVO_MS)
        .length,
      // R-114 — quem entrou nos últimos 30 dias (subtexto do total).
      ultimos30: linhas.filter(
        (t) => agora - t.criadoEm.getTime() < 30 * 24 * 60 * 60 * 1000,
      ).length,
      cadastroAberto: linhas.filter((t) => t.origem === "cadastro_aberto")
        .length,
      peloRh: linhas.filter((t) => PELO_RH.includes(t.origem)).length,
    };
    const segmento = (SEGMENTOS as readonly string[]).includes(
      filtros.segmento ?? "",
    )
      ? filtros.segmento
      : "todos";
    const cidade = semAcento(textoLimpo(filtros.cidade));
    const filtradas = linhas.filter((t) => {
      if (segmento === "em_processo" && t.situacao !== "em_processo")
        return false;
      if (segmento === "ja_participaram" && t.candidaturas.length === 0)
        return false;
      if (segmento === "cadastro_aberto" && t.origem !== "cadastro_aberto")
        return false;
      if (segmento === "pelo_rh" && !PELO_RH.includes(t.origem)) return false;
      if (filtros.situacao && t.situacao !== filtros.situacao) return false;
      if (
        filtros.origem &&
        (ORIGENS as readonly string[]).includes(filtros.origem) &&
        t.origem !== filtros.origem
      ) {
        return false;
      }
      if (
        filtros.experiencia &&
        filtros.experiencia in EXPERIENCIAS &&
        t.experiencia !== filtros.experiencia
      ) {
        return false;
      }
      if (
        filtros.uf &&
        (UFS as readonly string[]).includes(filtros.uf) &&
        t.uf !== filtros.uf
      )
        return false;
      if (cidade && !semAcento(t.cidade ?? "").includes(cidade)) return false;
      return casaComBusca(t, filtros.busca ?? "");
    });
    const total = filtradas.length;
    const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
    const pagina = Math.min(
      Math.max(1, Math.floor(filtros.pagina ?? 1)),
      paginas,
    );
    const itens = filtradas
      .slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
      .map((t) => ({
        id: t.id,
        nome: t.nome,
        sobrenome: t.sobrenome,
        email: t.email,
        telefone: t.telefone,
        cidade: t.cidade,
        uf: t.uf,
        cargoDesejado: t.cargoDesejado,
        experiencia: t.experiencia,
        origem: t.origem,
        situacao: t.situacao,
        criadoEm: t.criadoEm,
        novo: agora - t.criadoEm.getTime() < NOVO_MS,
        temCurriculo: t._count.curriculos > 0,
        ultimaVaga: t.candidaturas[0]
          ? {
              id: t.candidaturas[0].vaga.id,
              titulo: t.candidaturas[0].vaga.titulo,
              etapa: t.candidaturas[0].etapa,
            }
          : null,
        vagas: t.candidaturas.length,
      }));
    return { resumo, total, pagina, paginas, porPagina: POR_PAGINA, itens };
  }

  async perfil(talentoId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const t = await this.prisma.talento.findFirst({
      where: { id: talentoId, empresaId, excluidoEm: null },
      include: {
        candidaturas: {
          orderBy: { criadoEm: "desc" },
          select: {
            id: true,
            etapa: true,
            etapaDesde: true,
            colaboradorId: true,
            contratadaEm: true,
            reprovadaEm: true,
            criadoEm: true,
            vaga: { select: { id: true, titulo: true, situacao: true } },
          },
        },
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
          },
        },
      },
    });
    if (!t) throw new NotFoundException();
    const titulos = await this.candidaturas.titulosDasVagas(
      t.anotacoes.map((a) => a.vagaId),
    );
    const { candidaturas, curriculos, anotacoes, ...resto } = t;
    const pessoa: Partial<typeof resto> = { ...resto };
    delete pessoa.excluidoEm;
    delete pessoa.excluidoPorId;
    return {
      talento: { ...pessoa, situacao: situacaoDoTalento(t) },
      candidaturas,
      curriculos,
      anotacoes: anotacoes.map((a) => ({
        ...a,
        vagaTitulo: a.vagaId ? (titulos.get(a.vagaId) ?? null) : null,
        minha: a.autorId === ctx.actor.id,
      })),
    };
  }

  /**
   * D-15: exclusão a pedido, confirmada pelo nome. Some na hora de tudo
   * (listas, quadros, contagens, buscas); a cópia de segurança fica 90 dias.
   */
  async excluir(talentoId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const t = await this.daEmpresa(talentoId, empresaId);
    if (!nomeConfere(corpoDe(corpo).confirmacao, t)) {
      throw new RecusaDoRecrutamentoException("nome_nao_confere");
    }
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.talento.updateMany({
        where: { id: t.id, excluidoEm: null },
        data: { excluidoEm: new Date(), excluidoPorId: ctx.actor.id },
      });
      if (r.count !== 1) throw new NotFoundException();
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_talento_excluido",
        "recrutamento_talento",
        t.id,
        empresaId,
      );
    });
    return { id: t.id };
  }

  /**
   * R-106: "Excluir do banco" para as pessoas selecionadas, com a mesma regra
   * da exclusão de uma (D-15). A janela pede a confirmação explícita; a
   * trilha leva um registro por pessoa, só com o id.
   */
  async excluirVarios(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    const ids = idsDoLote(c.talentoIds);
    if (ids.length === 0 || ids.length > LOTE_DA_EXCLUSAO) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        {
          campo: "talentoIds",
          motivo: ids.length === 0 ? "obrigatorio" : "muitos",
        },
      ]);
    }
    // Confirma digitando quantas pessoas saem: evita apagar o lote errado.
    if (String(c.confirmacao ?? "").trim() !== String(ids.length)) {
      throw new RecusaDoRecrutamentoException("confirmacao_necessaria");
    }
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.talento.updateMany({
        where: { id: { in: ids }, empresaId, excluidoEm: null },
        data: { excluidoEm: new Date(), excluidoPorId: ctx.actor.id },
      });
      // Alguém de fora da empresa, inexistente ou já excluído: nada muda.
      if (r.count !== ids.length) throw new NotFoundException();
      for (const id of ids) {
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_talento_excluido",
          "recrutamento_talento",
          id,
          empresaId,
        );
      }
      return { excluidos: ids.length };
    });
  }

  /**
   * R-107: "Editar dados" no perfil — os campos e as regras do cadastro
   * manual (D-39). O CPF e o e-mail não podem ser de outra pessoa do banco
   * (uma linha por pessoa, D-14). As candidaturas guardam os dados de quando
   * a pessoa se inscreveu; a correção de uma candidatura é feita na ficha.
   */
  async corrigirDados(talentoId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const atual = await this.daEmpresa(talentoId, empresaId);
    const { dados, erros } = conferirPessoaDoRh(corpo);
    erros.push(...errosDaCorrecao(atual, dados));
    recusarSeHouverErros(erros);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"recrutamento_talento:" + empresaId}))`;
      const t = await tx.talento.findFirst({
        where: { id: talentoId, empresaId, excluidoEm: null },
        select: { id: true, cidade: true, uf: true },
      });
      if (!t) throw new NotFoundException();
      const outro = await tx.talento.findFirst({
        where: {
          empresaId,
          excluidoEm: null,
          id: { not: t.id },
          OR: [
            { email: { equals: dados.email, mode: "insensitive" } },
            ...(dados.cpf ? [{ cpf: dados.cpf }] : []),
          ],
        },
        select: { cpf: true },
      });
      if (outro) {
        throw new RecusaDoRecrutamentoException("dados_invalidos", [
          {
            campo: dados.cpf && outro.cpf === dados.cpf ? "cpf" : "email",
            motivo: "em_uso",
          },
        ]);
      }
      // Trocou a cidade: o CEP e o bairro antigos deixam de valer.
      const mudouLocal = t.cidade !== dados.cidade || t.uf !== dados.uf;
      await tx.talento.update({
        where: { id: t.id },
        data: {
          ...dados,
          ...(mudouLocal ? { cep: null, bairro: null } : {}),
        },
      });
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_talento_dados_corrigidos",
        "recrutamento_talento",
        t.id,
        empresaId,
      );
      return { id: t.id };
    });
  }

  /** R-107: anotação escrita no perfil (sem vaga). O candidato nunca vê. */
  async anotar(talentoId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const texto = textoLongo(corpoDe(corpo).texto);
    if (texto === "" || [...texto].length > LIMITES.anotacao) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "texto", motivo: texto === "" ? "obrigatorio" : "longo" },
      ]);
    }
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.talento.findFirst({
        where: { id: talentoId, empresaId, excluidoEm: null },
        select: { id: true },
      });
      if (!t) throw new NotFoundException();
      const a = await tx.talentoAnotacao.create({
        data: {
          empresaId,
          talentoId: t.id,
          vagaId: null,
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

  /** O RH envia outro currículo (o anterior fica como versão). */
  async trocarCurriculo(
    talentoId: string,
    arquivo: ArquivoDoDocumento & { nomeOriginal: string | null },
    candidaturaId: string | null,
    ctx: ContextoDoRh,
  ) {
    const empresaId = empresaDoRh(ctx);
    const t = await this.daEmpresa(talentoId, empresaId);
    if (candidaturaId) {
      const c = await this.prisma.candidatura.findFirst({
        where: { id: candidaturaId, talentoId: t.id, empresaId },
        select: { id: true },
      });
      if (!c) throw new NotFoundException();
    }
    return this.curriculos.guardar(empresaId, t.id, arquivo, (dados) =>
      this.prisma.$transaction(async (tx) => {
        await tx.curriculoCandidato.create({
          data: this.curriculos.linha(
            dados,
            empresaId,
            t.id,
            candidaturaId,
            arquivo.nomeOriginal,
            "rh",
          ),
        });
        if (candidaturaId) {
          await tx.candidaturaEvento.create({
            data: {
              empresaId,
              candidaturaId,
              tipo: "curriculo_trocado",
              autorId: ctx.actor.id,
              autorNome: nomeDoAutor(ctx.actor),
            },
          });
        }
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_curriculo_trocado",
          "recrutamento_curriculo",
          dados.id,
          empresaId,
        );
        return { id: dados.id, situacao: dados.situacao };
      }),
    );
  }

  /**
   * A limpeza: (1) pessoas excluídas há mais de 90 dias saem de vez, com
   * currículos (banco e armazenamento), candidaturas, anotações, histórico e
   * os endereços na fila de e-mail; (2) envios públicos com mais de 24 horas
   * (passados da janela do antiabuso) são apagados.
   */
  async limpar(agora: Date): Promise<{ purgados: number; envios: number }> {
    const limite = new Date(agora.getTime() - RETENCAO_EXCLUIDO_MS);
    const vencidos = await this.prisma.talento.findMany({
      where: { excluidoEm: { lt: limite } },
      select: {
        id: true,
        empresaId: true,
        curriculos: { select: { chave: true } },
        candidaturas: {
          select: { id: true, pesquisas: { select: { id: true } } },
        },
      },
      take: 500,
    });
    const requestId = randomUUID();
    for (const t of vencidos) {
      // T231 — os convites de pesquisa usam o id do envio como origem.
      const candidaturaIds = t.candidaturas.flatMap((c) => [
        c.id,
        ...c.pesquisas.map((p) => p.id),
      ]);
      await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        if (candidaturaIds.length > 0) {
          await tx.emailEnvio.deleteMany({
            where: {
              origemId: { in: candidaturaIds },
              origem: { startsWith: "recrutamento_" },
            },
          });
        }
        await tx.talento.delete({ where: { id: t.id } });
        await this.auditoria.registrarSistema(
          "recrutamento_limpeza",
          "recrutamento_talento_purgado",
          "recrutamento_talento",
          t.id,
          t.empresaId,
          requestId,
          tx,
        );
      });
      await this.curriculos.apagarObjetos(t.curriculos.map((c) => c.chave));
    }
    const envios = await this.prisma.recrutamentoEnvioPendente.deleteMany({
      where: {
        criadoEm: { lt: new Date(agora.getTime() - 24 * 60 * 60 * 1000) },
      },
    });
    return { purgados: vencidos.length, envios: envios.count };
  }
}
