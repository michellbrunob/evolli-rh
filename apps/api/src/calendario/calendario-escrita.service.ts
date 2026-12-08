import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type AuditAction } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { RecusaDeNegocioException } from "../common/erros/recusa-por-campo";
import {
  diaDe,
  hojeEmSaoPaulo,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import { MuralService } from "../portal/mural/mural.service";
import { instanteEmSaoPaulo } from "../portal/mural/regras-mural";
import {
  SELECAO_DO_EVENTO,
  camposDoJson,
  colunasDaRecorrencia,
  emSaoPaulo,
  empresaParaEscrever,
  empresaParaLer,
  recorrenciaDoEvento,
  type ContextoDoCalendario,
  type EventoLido,
} from "./calendario-comum";
import { pessoasAtivas } from "./calendario-fontes";
import {
  CalendarioLeituraService,
  type PreferenciasDoCalendario,
} from "./calendario-leitura.service";
import {
  RecusaDoCalendarioException,
  recusarCampos,
} from "./recusa-do-calendario";
import { ehDiaValido } from "./regras-datas";
import {
  LIMITES_DO_CALENDARIO,
  conferirCamposDaOcorrencia,
  conferirEvento,
  conferirEventoDoMural,
  participantesNovos,
  type EventoConferido,
  type EventoDoMuralConferido,
  type ParticipantesDoEvento,
  type TipoDeEvento,
} from "./regras-evento";
import { TIPOS_DE_PRAZO, chaveDoPrazo } from "./regras-prazos";
import {
  RecusaDaRepeticao,
  dividirSerie,
  ehDataDaSerie,
  type CamposDaOcorrencia,
} from "./regras-repeticao";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VISOES = ["mes", "semana", "lista", "ausencias"] as const;
const CAMADAS = [
  "agenda",
  "ausencia",
  "prazo",
  "aniver",
  "dp",
  "feriado",
] as const;
const FINS_DE_SEMANA = ["auto", "sempre", "esconder"] as const;
const LIMITES_DE_FORA = [10, 20, 30, 40, 50] as const;
const MAX_ITENS_MARCADOS = 200;

/** O corpo da criação, do jeito que a conferência pura espera. */
function corpoDoEvento(e: EventoLido) {
  return {
    tipo: e.tipo,
    titulo: e.titulo,
    data: diaDe(e.data),
    inicio: e.horaInicio,
    fim: e.horaFim,
    local: e.local,
    anotacao: e.anotacao,
    visibilidade: e.visibilidade,
    prioridade: e.prioridade,
    recorrencia: recorrenciaDoEvento(e),
    participantes: {
      usuarioIds: e.participantes
        .map((p) => p.usuarioId)
        .filter((id): id is string => id !== null),
      colaboradorIds: e.participantes
        .map((p) => p.colaboradorId)
        .filter((id): id is string => id !== null),
    },
  };
}

function colunasDoEvento(v: EventoConferido) {
  return {
    tipo: v.tipo,
    titulo: v.titulo,
    data: new Date(`${v.data}T00:00:00.000Z`),
    horaInicio: v.inicio,
    horaFim: v.fim,
    local: v.local,
    anotacao: v.anotacao,
    visibilidade: v.visibilidade,
    prioridade: v.prioridade,
    ...colunasDaRecorrencia(v.recorrencia),
  };
}

function participantesParaGravar(v: EventoConferido) {
  return [
    ...v.participantes.usuarioIds.map((usuarioId) => ({ usuarioId })),
    ...v.participantes.colaboradorIds.map((colaboradorId) => ({
      colaboradorId,
    })),
  ];
}

/** O pedido de publicação do Mural a partir do evento conferido (D6). */
function pedidoDoMural(v: EventoDoMuralConferido) {
  return {
    tipo: "evento",
    nome: v.titulo,
    data: v.data,
    inicio: v.inicio,
    termino: v.fim ?? undefined,
    formato: v.online ? "online" : "local",
    local: v.local ?? undefined,
    texto: v.texto ?? undefined,
  };
}

/**
 * T234 — a escrita do Calendário do RH (D5, D6, D12–D14): eventos e
 * tarefas (só o autor muda os próprios), datas da série, divisão, "Toda a
 * empresa" pelo Mural, Pendências, limite de fora e preferências. Toda
 * mudança vai para a trilha com ids, sem título, anotação ou pessoas.
 */
@Injectable()
export class CalendarioEscritaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PessoasAuditoriaService,
    private readonly mural: MuralService,
    private readonly leitura: CalendarioLeituraService,
  ) {}

  // ------------------------------------------------------------ eventos

  async criar(
    corpo: unknown,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ id: string }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const v = this.conferir(corpo);
    await this.conferirParticipantes(empresaId, v.participantes);
    const criado = await this.prisma.$transaction(async (tx) => {
      const e = await tx.calendarioEvento.create({
        data: {
          empresaId,
          autorId: ctx.actor.id,
          ...colunasDoEvento(v),
          participantes: { create: participantesParaGravar(v) },
        },
        select: { id: true },
      });
      await this.registrar(
        tx,
        ctx,
        "calendario_evento_criado",
        e.id,
        empresaId,
      );
      return e;
    });
    return { id: criado.id };
  }

  /** "Todos": a série inteira (campos parciais) e `concluida`. */
  async alterar(
    eventoId: string,
    corpo: Record<string, unknown>,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ id: string }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const atual = await this.doAutor(eventoId, empresaId, ctx);
    const base = corpoDoEvento(atual);
    const mesclado: Record<string, unknown> = { ...base };
    for (const chave of Object.keys(base)) {
      if (chave in corpo) mesclado[chave] = corpo[chave];
    }
    const v = this.conferir(mesclado);
    let concluida: boolean | undefined;
    if ("concluida" in corpo) {
      if (typeof corpo.concluida !== "boolean") {
        recusarCampos([
          { campo: "concluida", mensagem: "Informe se está concluída." },
        ]);
      }
      if (v.tipo !== "tarefa" && corpo.concluida === true) {
        throw new RecusaDoCalendarioException("nao_e_tarefa");
      }
      concluida = corpo.concluida as boolean;
    }
    const trocaParticipantes = "participantes" in corpo;
    if (trocaParticipantes) {
      await this.conferirParticipantes(
        empresaId,
        participantesNovos(base.participantes, v.participantes),
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.calendarioEvento.update({
        where: { id: atual.id },
        data: {
          ...colunasDoEvento(v),
          ...(concluida !== undefined ? { concluida } : {}),
          ...(v.tipo !== "tarefa" ? { concluida: false } : {}),
        },
      });
      if (trocaParticipantes) {
        await tx.calendarioParticipante.deleteMany({
          where: { eventoId: atual.id },
        });
        await tx.calendarioParticipante.createMany({
          data: participantesParaGravar(v).map((p) => ({
            eventoId: atual.id,
            ...p,
          })),
        });
      }
      await this.registrar(
        tx,
        ctx,
        "calendario_evento_alterado",
        atual.id,
        empresaId,
      );
    });
    return { id: atual.id };
  }

  /** Excluir é lógico (R-13): o evento é arquivado e o registro fica. */
  async arquivar(
    eventoId: string,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ id: string }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const atual = await this.doAutor(eventoId, empresaId, ctx);
    await this.prisma.$transaction(async (tx) => {
      await this.arquivarNaTransacao(tx, atual.id, empresaId, ctx);
    });
    return { id: atual.id };
  }

  private async arquivarNaTransacao(
    tx: Prisma.TransactionClient,
    eventoId: string,
    empresaId: string,
    ctx: ContextoDoCalendario,
  ) {
    await tx.calendarioEvento.update({
      where: { id: eventoId },
      data: { arquivadoEm: new Date(), arquivadoPorId: ctx.actor.id },
    });
    await this.registrar(
      tx,
      ctx,
      "calendario_evento_arquivado",
      eventoId,
      empresaId,
    );
  }

  /**
   * R-12 "Só este": cancela, conclui (tarefa) ou altera campos de uma data
   * da série. Os campos novos somam-se aos que a data já tinha.
   */
  async salvarOcorrencia(
    eventoId: string,
    dataOcorrencia: string,
    corpo: Record<string, unknown>,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ id: string; dataOcorrencia: Dia }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const atual = await this.doAutor(eventoId, empresaId, ctx);
    const recorrencia = recorrenciaDoEvento(atual);
    if (recorrencia.tipo === "nenhuma") {
      throw new RecusaDoCalendarioException("nao_se_repete");
    }
    if (
      !ehDiaValido(dataOcorrencia) ||
      !ehDataDaSerie(diaDe(atual.data), recorrencia, dataOcorrencia)
    ) {
      throw new RecusaDoCalendarioException("data_fora_da_serie");
    }
    const erros: { campo: string; mensagem: string }[] = [];
    if ("cancelada" in corpo && typeof corpo.cancelada !== "boolean") {
      erros.push({ campo: "cancelada", mensagem: "Informe se foi cancelada." });
    }
    if ("concluida" in corpo && typeof corpo.concluida !== "boolean") {
      erros.push({
        campo: "concluida",
        mensagem: "Informe se está concluída.",
      });
    }
    let campos: CamposDaOcorrencia | undefined;
    if ("campos" in corpo && corpo.campos !== null) {
      const r = conferirCamposDaOcorrencia(
        corpo.campos,
        atual.tipo as TipoDeEvento,
      );
      if (!r.ok) {
        erros.push(
          ...r.erros.map((e) => ({ ...e, campo: `campos.${e.campo}` })),
        );
      } else campos = r.valor;
    }
    if (erros.length > 0) recusarCampos(erros);
    if (corpo.concluida === true && atual.tipo !== "tarefa") {
      throw new RecusaDoCalendarioException("nao_e_tarefa");
    }
    const existente = atual.excecoes.find(
      (x) => diaDe(x.dataOcorrencia) === dataOcorrencia,
    );
    const anteriores = existente ? camposDoJson(existente.campos) : null;
    const juntos: CamposDaOcorrencia | null =
      campos !== undefined
        ? { ...(anteriores ?? {}), ...campos }
        : "campos" in corpo
          ? null
          : anteriores;
    // O horário da data, depois de juntar o que ela já tinha.
    if (juntos) {
      const inicio =
        juntos.inicio !== undefined ? juntos.inicio : atual.horaInicio;
      const fim = juntos.fim !== undefined ? juntos.fim : atual.horaFim;
      if (fim !== null && (inicio === null || fim <= inicio)) {
        recusarCampos([
          {
            campo: "campos.fim",
            mensagem: "O fim precisa ser depois do início.",
          },
        ]);
      }
    }
    const dados = {
      cancelada:
        typeof corpo.cancelada === "boolean"
          ? corpo.cancelada
          : (existente?.cancelada ?? false),
      concluida:
        typeof corpo.concluida === "boolean"
          ? corpo.concluida
          : (existente?.concluida ?? null),
      campos:
        juntos && Object.keys(juntos).length > 0
          ? (juntos as Prisma.InputJsonValue)
          : Prisma.DbNull,
      dataNova:
        juntos?.data && juntos.data !== dataOcorrencia
          ? new Date(`${juntos.data}T00:00:00.000Z`)
          : null,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.calendarioExcecao.upsert({
        where: {
          eventoId_dataOcorrencia: {
            eventoId: atual.id,
            dataOcorrencia: new Date(`${dataOcorrencia}T00:00:00.000Z`),
          },
        },
        create: {
          eventoId: atual.id,
          dataOcorrencia: new Date(`${dataOcorrencia}T00:00:00.000Z`),
          ...dados,
        },
        update: dados,
      });
      await this.registrar(
        tx,
        ctx,
        "calendario_ocorrencia_alterada",
        atual.id,
        empresaId,
      );
    });
    return { id: atual.id, dataOcorrencia };
  }

  /**
   * R-12 "Este e os seguintes": a série termina na véspera de `desde` e nasce
   * outra a partir dele — cópia da original (com as vezes que restam) ou a
   * nova versão enviada. As datas já tratadas a partir de `desde` vão junto.
   */
  async dividir(
    eventoId: string,
    corpo: Record<string, unknown>,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ id: string }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const atual = await this.doAutor(eventoId, empresaId, ctx);
    const desde = corpo.desde;
    if (!ehDiaValido(desde)) {
      recusarCampos([{ campo: "desde", mensagem: "Informe uma data válida." }]);
    }
    let partes: ReturnType<typeof dividirSerie>;
    try {
      partes = dividirSerie(
        diaDe(atual.data),
        recorrenciaDoEvento(atual),
        desde,
      );
    } catch (e) {
      if (e instanceof RecusaDaRepeticao) {
        throw new RecusaDoCalendarioException(
          e.codigo === "serie_sem_repeticao"
            ? "nao_se_repete"
            : e.codigo === "divisao_no_inicio"
              ? "divisao_no_inicio"
              : "data_fora_da_serie",
        );
      }
      throw e;
    }
    const nova =
      corpo.nova !== undefined && corpo.nova !== null
        ? this.conferir(corpo.nova)
        : this.conferir({
            ...corpoDoEvento(atual),
            data: desde,
            recorrencia: partes.seguinte,
          });
    if (corpo.nova !== undefined && corpo.nova !== null) {
      await this.conferirParticipantes(
        empresaId,
        participantesNovos(
          corpoDoEvento(atual).participantes,
          nova.participantes,
        ),
      );
    }
    const criada = await this.prisma.$transaction(async (tx) => {
      await tx.calendarioEvento.update({
        where: { id: atual.id },
        data: colunasDaRecorrencia(partes.anterior),
      });
      const e = await tx.calendarioEvento.create({
        data: {
          empresaId,
          autorId: ctx.actor.id,
          serieOrigemId: atual.id,
          ...colunasDoEvento(nova),
          concluida: atual.tipo === "tarefa" ? atual.concluida : false,
          participantes: { create: participantesParaGravar(nova) },
        },
        select: { id: true },
      });
      await tx.calendarioExcecao.updateMany({
        where: {
          eventoId: atual.id,
          dataOcorrencia: { gte: new Date(`${desde}T00:00:00.000Z`) },
        },
        data: { eventoId: e.id },
      });
      await this.registrar(
        tx,
        ctx,
        "calendario_serie_dividida",
        atual.id,
        empresaId,
      );
      await this.registrar(
        tx,
        ctx,
        "calendario_evento_criado",
        e.id,
        empresaId,
      );
      return e;
    });
    return { id: criada.id };
  }

  // -------------------------------------------------------------- Mural

  /**
   * R-14/D6 — "Toda a empresa": publica o evento no Mural (até 20 futuros
   * por empresa, contados sob a trava do Mural). Com `arquivarEventoId`, o
   * evento da equipe que virou "Toda a empresa" sai do calendário NA MESMA
   * transação da publicação: da série, só a data (`so_este`), a data em
   * diante (`seguintes`: a série termina na véspera) ou tudo (`todos`).
   */
  async publicarNoMural(
    corpo: Record<string, unknown>,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ publicacaoId: string }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const r = conferirEventoDoMural(corpo);
    if (!r.ok) recusarCampos(r.erros);
    await this.exigirMuralLigado(empresaId);
    let saida: ((tx: Prisma.TransactionClient) => Promise<void>) | undefined;
    if (
      corpo.arquivarEventoId !== undefined &&
      corpo.arquivarEventoId !== null
    ) {
      if (typeof corpo.arquivarEventoId !== "string") {
        recusarCampos([
          { campo: "arquivarEventoId", mensagem: "Evento inválido." },
        ]);
      }
      const atual = await this.doAutor(corpo.arquivarEventoId, empresaId, ctx);
      saida = this.saidaDaSerie(atual, corpo, empresaId, ctx);
    }
    const publicado = await this.comTetoDoMural(() =>
      this.mural.publicar(pedidoDoMural(r.valor), ctx, {
        limiteDeEventosFuturos: LIMITES_DO_CALENDARIO.eventosFuturosNoMural,
        ...(saida ? { naMesmaTransacao: saida } : {}),
      }),
    );
    return { publicacaoId: publicado.publicacao.id };
  }

  /**
   * T234 — o que sai do calendário quando o evento vai ao Mural, conferido
   * ANTES de publicar e gravado dentro da transação da publicação.
   */
  private saidaDaSerie(
    atual: Parameters<typeof recorrenciaDoEvento>[0] & {
      id: string;
      data: Date;
    },
    corpo: Record<string, unknown>,
    empresaId: string,
    ctx: ContextoDoCalendario,
  ): (tx: Prisma.TransactionClient) => Promise<void> {
    const escopo = corpo.arquivarEscopo ?? "todos";
    if (escopo !== "todos" && escopo !== "so_este" && escopo !== "seguintes") {
      recusarCampos([
        {
          campo: "arquivarEscopo",
          mensagem: "Escolha Só este, Este e os seguintes ou Todos.",
        },
      ]);
    }
    const recorrencia = recorrenciaDoEvento(atual);
    const inicio = diaDe(atual.data);
    const tudo = async (tx: Prisma.TransactionClient) =>
      this.arquivarNaTransacao(tx, atual.id, empresaId, ctx);
    if (escopo === "todos" || recorrencia.tipo === "nenhuma") return tudo;
    const data = corpo.arquivarData;
    if (!ehDiaValido(data) || !ehDataDaSerie(inicio, recorrencia, data)) {
      throw new RecusaDoCalendarioException("data_fora_da_serie");
    }
    if (escopo === "seguintes" && data !== inicio) {
      const partes = dividirSerie(inicio, recorrencia, data);
      return async (tx) => {
        await tx.calendarioEvento.update({
          where: { id: atual.id },
          data: colunasDaRecorrencia(partes.anterior),
        });
        await this.registrar(
          tx,
          ctx,
          "calendario_serie_dividida",
          atual.id,
          empresaId,
        );
      };
    }
    if (escopo === "seguintes") return tudo;
    // Só este: a data sai da série (cancelada); o resto fica.
    return async (tx) => {
      const quando = new Date(`${data}T00:00:00.000Z`);
      await tx.calendarioExcecao.upsert({
        where: {
          eventoId_dataOcorrencia: {
            eventoId: atual.id,
            dataOcorrencia: quando,
          },
        },
        create: { eventoId: atual.id, dataOcorrencia: quando, cancelada: true },
        update: { cancelada: true },
      });
      await this.registrar(
        tx,
        ctx,
        "calendario_ocorrencia_alterada",
        atual.id,
        empresaId,
      );
    };
  }

  /** Editar pelo calendário muda a publicação (R-14), com as mesmas travas. */
  async editarNoMural(
    publicacaoId: string,
    corpo: Record<string, unknown>,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ publicacaoId: string }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const pub = await this.eventoDoMural(publicacaoId, empresaId);
    const atual = {
      titulo: pub.titulo ?? "",
      data: pub.data,
      inicio: pub.inicio,
      fim: pub.fim,
      local: pub.eventoLocal,
      texto: pub.texto,
    };
    const mesclado: Record<string, unknown> = { ...atual };
    for (const chave of Object.keys(atual)) {
      if (chave in corpo) mesclado[chave] = corpo[chave];
    }
    const r = conferirEventoDoMural(mesclado);
    if (!r.ok) recusarCampos(r.erros);
    const v = r.valor;
    const inicio = instanteEmSaoPaulo(v.data, v.inicio)!;
    const fim = v.fim ? instanteEmSaoPaulo(v.data, v.fim) : null;
    await this.comTetoDoMural(() =>
      this.mural.editarEvento(
        pub.id,
        {
          titulo: v.titulo,
          eventoInicio: inicio,
          eventoFim: fim,
          eventoFormato: v.online ? "online" : "local",
          eventoLocal: v.local,
          texto: v.texto,
        },
        ctx,
        LIMITES_DO_CALENDARIO.eventosFuturosNoMural,
      ),
    );
    return { publicacaoId: pub.id };
  }

  async excluirDoMural(
    publicacaoId: string,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ publicacaoId: string }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const pub = await this.eventoDoMural(publicacaoId, empresaId);
    await this.mural.excluir(pub.id, ctx);
    return { publicacaoId: pub.id };
  }

  private async eventoDoMural(publicacaoId: string, empresaId: string) {
    if (!UUID.test(publicacaoId)) throw new NotFoundException();
    const pub = await this.prisma.muralPublicacao.findFirst({
      where: { id: publicacaoId, empresaId, excluidaEm: null },
      select: {
        id: true,
        tipo: true,
        titulo: true,
        texto: true,
        eventoInicio: true,
        eventoFim: true,
        eventoLocal: true,
      },
    });
    if (!pub) throw new NotFoundException();
    if (pub.tipo !== "evento" || !pub.eventoInicio) {
      throw new RecusaDoCalendarioException("nao_e_evento_do_mural");
    }
    const inicio = emSaoPaulo(pub.eventoInicio);
    return {
      ...pub,
      data: inicio.dia,
      inicio: inicio.hora,
      fim: pub.eventoFim ? emSaoPaulo(pub.eventoFim).hora : null,
    };
  }

  private async exigirMuralLigado(empresaId: string) {
    const estado = await this.leitura.estadoDoMural(empresaId);
    if (!estado.ligado)
      throw new RecusaDoCalendarioException("mural_desligado");
  }

  /** O teto do Mural chega como recusa do Mural: vira a do calendário. */
  private async comTetoDoMural<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (
        e instanceof RecusaDeNegocioException &&
        e.codigo === "mural_evento_limite"
      ) {
        throw new RecusaDoCalendarioException("mural_limite");
      }
      if (
        e instanceof RecusaDeNegocioException &&
        e.codigo === "mural_nao_e_evento"
      ) {
        throw new RecusaDoCalendarioException("nao_e_evento_do_mural");
      }
      throw e;
    }
  }

  // ---------------------------------------------------------- pendências

  /**
   * D12 — resolver, adiar (para depois de hoje) ou reabrir prazos, para a
   * empresa toda. A pessoa do prazo tem de ser da empresa.
   */
  async marcarPendencias(
    corpo: Record<string, unknown>,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ atualizados: number }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const hoje = hojeEmSaoPaulo();
    const acao = corpo.acao;
    const erros: { campo: string; mensagem: string }[] = [];
    if (acao !== "resolver" && acao !== "adiar" && acao !== "reabrir") {
      erros.push({
        campo: "acao",
        mensagem: "Escolha resolver, adiar ou reabrir.",
      });
    }
    let adiadoPara: Dia | null = null;
    if (acao === "adiar") {
      if (!ehDiaValido(corpo.adiadoPara) || corpo.adiadoPara <= hoje) {
        erros.push({
          campo: "adiadoPara",
          mensagem: "Escolha uma data depois de hoje.",
        });
      } else adiadoPara = corpo.adiadoPara;
    }
    const itens = Array.isArray(corpo.itens) ? corpo.itens : null;
    const chaves: string[] = [];
    const pessoas = new Set<string>();
    if (
      itens === null ||
      itens.length === 0 ||
      itens.length > MAX_ITENS_MARCADOS
    ) {
      erros.push({
        campo: "itens",
        mensagem: "Escolha de 1 a 200 prazos.",
      });
    } else {
      for (const bruto of itens) {
        const i = (bruto ?? {}) as Record<string, unknown>;
        const colaboradorId =
          i.colaboradorId === null || i.colaboradorId === undefined
            ? null
            : i.colaboradorId;
        const valido =
          typeof i.tipo === "string" &&
          (TIPOS_DE_PRAZO as readonly string[]).includes(i.tipo) &&
          ehDiaValido(i.data) &&
          (colaboradorId === null ||
            (typeof colaboradorId === "string" && UUID.test(colaboradorId))) &&
          (i.tipo === "decimo_terceiro") === (colaboradorId === null);
        if (!valido) {
          erros.push({
            campo: "itens",
            mensagem: "Escolha os prazos da lista.",
          });
          break;
        }
        if (colaboradorId !== null) pessoas.add(colaboradorId as string);
        const chave = chaveDoPrazo({
          tipo: i.tipo as string,
          colaboradorId: colaboradorId as string | null,
          data: i.data as string,
        });
        if (!chaves.includes(chave)) chaves.push(chave);
      }
    }
    if (erros.length > 0) recusarCampos(erros);
    if (pessoas.size > 0) {
      const daEmpresa = await this.prisma.vinculoFuncional.findMany({
        where: { empresaId, colaboradorId: { in: [...pessoas] } },
        select: { colaboradorId: true },
        distinct: ["colaboradorId"],
      });
      if (daEmpresa.length !== pessoas.size) throw new NotFoundException();
    }
    const agora = new Date();
    const dados =
      acao === "resolver"
        ? { resolvidaEm: agora, resolvidaPorId: ctx.actor.id, adiadoPara: null }
        : acao === "adiar"
          ? {
              resolvidaEm: null,
              resolvidaPorId: null,
              adiadoPara: new Date(`${adiadoPara}T00:00:00.000Z`),
            }
          : { resolvidaEm: null, resolvidaPorId: null, adiadoPara: null };
    await this.prisma.$transaction(async (tx) => {
      for (const chave of chaves) {
        await tx.calendarioPendenciaEstado.upsert({
          where: { empresaId_chave: { empresaId, chave } },
          create: {
            empresaId,
            chave,
            ...dados,
            atualizadoPorId: ctx.actor.id,
          },
          update: { ...dados, atualizadoPorId: ctx.actor.id },
        });
      }
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "calendario_pendencia_marcada",
        "calendario",
        empresaId,
        empresaId,
      );
    });
    return { atualizados: chaves.length };
  }

  // ------------------------------------------------ limite e preferências

  async definirLimite(
    corpo: Record<string, unknown>,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<{ pct: number }> {
    const empresaId = empresaParaEscrever(ctx.actor, empresaIdPedida);
    const pct = corpo.pct;
    if (
      typeof pct !== "number" ||
      !(LIMITES_DE_FORA as readonly number[]).includes(pct)
    ) {
      recusarCampos([
        { campo: "pct", mensagem: "O limite vai de 10% a 50%, de 10 em 10." },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.calendarioConfigEmpresa.upsert({
        where: { empresaId },
        create: { empresaId, limiteForaPct: pct },
        update: { limiteForaPct: pct },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "calendario_limite_alterado",
        "calendario",
        empresaId,
        empresaId,
      );
    });
    return { pct };
  }

  /** D13 — as preferências da tela, da própria conta na empresa. */
  async salvarPreferencias(
    corpo: Record<string, unknown>,
    empresaIdPedida: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<PreferenciasDoCalendario> {
    const empresaId = await empresaParaLer(
      this.prisma,
      ctx.actor,
      empresaIdPedida,
    );
    const erros: { campo: string; mensagem: string }[] = [];
    if (!(VISOES as readonly unknown[]).includes(corpo.visao)) {
      erros.push({ campo: "visao", mensagem: "Escolha uma visão da lista." });
    }
    const camadas = Array.isArray(corpo.camadas) ? corpo.camadas : null;
    if (
      camadas === null ||
      !camadas.every((c) => (CAMADAS as readonly unknown[]).includes(c))
    ) {
      erros.push({ campo: "camadas", mensagem: "Escolha camadas da lista." });
    }
    if (!(FINS_DE_SEMANA as readonly unknown[]).includes(corpo.fimDeSemana)) {
      erros.push({
        campo: "fimDeSemana",
        mensagem: "Escolha automático, sempre ou esconder.",
      });
    }
    if (corpo.inicioSemana !== 0 && corpo.inicioSemana !== 1) {
      erros.push({
        campo: "inicioSemana",
        mensagem: "A semana começa no domingo ou na segunda.",
      });
    }
    if (erros.length > 0) recusarCampos(erros);
    const preferencias: PreferenciasDoCalendario = {
      visao: corpo.visao as PreferenciasDoCalendario["visao"],
      camadas: CAMADAS.filter((c) => camadas!.includes(c)),
      fimDeSemana: corpo.fimDeSemana as PreferenciasDoCalendario["fimDeSemana"],
      inicioSemana: corpo.inicioSemana as 0 | 1,
    };
    await this.prisma.calendarioPreferencia.upsert({
      where: { userId_empresaId: { userId: ctx.actor.id, empresaId } },
      create: {
        userId: ctx.actor.id,
        empresaId,
        preferencias: preferencias as unknown as Prisma.InputJsonValue,
      },
      update: {
        preferencias: preferencias as unknown as Prisma.InputJsonValue,
      },
    });
    return preferencias;
  }

  // -------------------------------------------------------------- apoio

  private conferir(corpo: unknown): EventoConferido {
    const r = conferirEvento(corpo);
    if (!r.ok) recusarCampos(r.erros);
    return r.valor;
  }

  /**
   * O evento da empresa que o ator vê; outra empresa, arquivado ou "Só eu"
   * de outra pessoa é 404. De outra pessoa (equipe), 403: só o autor muda.
   */
  private async doAutor(
    eventoId: string,
    empresaId: string,
    ctx: ContextoDoCalendario,
  ): Promise<EventoLido> {
    if (!UUID.test(eventoId)) throw new NotFoundException();
    const e = await this.prisma.calendarioEvento.findFirst({
      where: { id: eventoId, empresaId, arquivadoEm: null },
      select: SELECAO_DO_EVENTO,
    });
    if (!e) throw new NotFoundException();
    if (e.autorId !== ctx.actor.id) {
      if (e.visibilidade === "privado") throw new NotFoundException();
      throw new RecusaDoCalendarioException("so_o_autor");
    }
    return e;
  }

  /**
   * As pessoas têm de ser da lista do seletor (equipe e ativos). Na edição,
   * só as novas chegam aqui (quem já estava continua).
   */
  private async conferirParticipantes(
    empresaId: string,
    { usuarioIds, colaboradorIds }: ParticipantesDoEvento,
  ) {
    if (usuarioIds.length === 0 && colaboradorIds.length === 0) return;
    const [equipe, ativas] = await Promise.all([
      usuarioIds.length > 0
        ? this.leitura.equipe(empresaId)
        : Promise.resolve([]),
      colaboradorIds.length > 0
        ? pessoasAtivas(this.prisma, empresaId)
        : Promise.resolve([]),
    ]);
    const contas = new Set(equipe.map((c) => c.id));
    const pessoas = new Set(ativas.map((p) => p.colaboradorId));
    if (
      !usuarioIds.every((id) => contas.has(id)) ||
      !colaboradorIds.every((id) => pessoas.has(id))
    ) {
      recusarCampos([
        { campo: "participantes", mensagem: "Escolha as pessoas da lista." },
      ]);
    }
  }

  private async registrar(
    tx: Prisma.TransactionClient,
    ctx: ContextoDoCalendario,
    acao: AuditAction,
    eventoId: string,
    empresaId: string,
  ) {
    await this.auditoria.registrarMutacao(
      tx,
      ctx,
      acao,
      "calendario_evento",
      eventoId,
      empresaId,
    );
  }
}
