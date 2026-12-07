import { Injectable } from "@nestjs/common";
import type { AccessUser, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import {
  diaDe,
  diasCorridos,
  hojeEmSaoPaulo,
  somarDias,
  somarMeses,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import { lotacoesVigentes } from "../pesquisas/pessoas-da-pesquisa";
import { cargosVigentes } from "../desenvolvimento/cargo-vigente";
import {
  SELECAO_DO_EVENTO,
  detalheDoPapel,
  emSaoPaulo,
  empresaParaLer,
  excecoesDoEvento,
  inicioDoDiaEmSaoPaulo,
  nomeDaConta,
  podeEditarCalendario,
  recorrenciaDoEvento,
  type ContextoDoCalendario,
  type EventoLido,
} from "./calendario-comum";
import {
  SEM_DEPARTAMENTO,
  STATUS_NO_CALENDARIO,
  dia,
  grupoDaAusencia,
  pessoasAtivas,
  prazosDaJanela,
  type GrupoDeAusencia,
  type PessoaAtiva,
  type PrazoDoCalendario,
} from "./calendario-fontes";
import { RecusaDoCalendarioException } from "./recusa-do-calendario";
import {
  aniversarioNoAno,
  ehDiaValido,
  feriadosNacionaisEntre,
} from "./regras-datas";
import {
  campanhasEntre,
  datasComemorativasEntre,
  obrigacoesDoDpEntre,
} from "./regras-dp";
import { LIMITES_DO_CALENDARIO, ehLink } from "./regras-evento";
import {
  SEM_REPETICAO,
  ocorrenciasNaJanela,
  type Recorrencia,
} from "./regras-repeticao";

/** Um item da agenda (evento da equipe ou do Mural) no período. */
export interface EventoDoPeriodo {
  chave: string;
  id: string;
  origem: "evento" | "mural";
  tipo: "reuniao" | "evento" | "tarefa";
  titulo: string;
  data: Dia;
  dataOcorrencia: Dia | null;
  dataSerie: Dia;
  inicio: string | null;
  fim: string | null;
  local: string | null;
  online: boolean;
  anotacao: string | null;
  visibilidade: "privado" | "equipe" | "empresa";
  prioridade: "baixa" | "media" | "alta" | null;
  concluida: boolean;
  recorrencia: Recorrencia;
  alteradaSoNesta: boolean;
  autor: { id: string; nome: string } | null;
  ehMeu: boolean;
  participantes: {
    tipo: "usuario" | "colaborador";
    id: string;
    nome: string;
  }[];
  publicacaoId: string | null;
  presencas: { vou: number; talvez: number; naoVou: number } | null;
}

export interface PessoaDoSeletor {
  tipo: "usuario" | "colaborador";
  id: string;
  nome: string;
  detalhe: string | null;
}

export interface PreferenciasDoCalendario {
  visao: "mes" | "semana" | "lista" | "ausencias";
  camadas: ("agenda" | "ausencia" | "prazo" | "aniver" | "dp" | "feriado")[];
  fimDeSemana: "auto" | "sempre" | "esconder";
  inicioSemana: 0 | 1;
}

const LIMITE_PADRAO = 30;

/** "1 ano de casa", "N anos de casa". */
function anosDeCasa(anos: number): string {
  return anos === 1 ? "1 ano de casa" : `${anos} anos de casa`;
}

function completa(anos: number): string {
  return anos === 1 ? "Completa 1 ano" : `Completa ${anos} anos`;
}

/**
 * T234 — a leitura do Calendário do RH (D4): o período com tudo o que o
 * Evolli já guarda, o seletor de pessoas, as Pendências e as preferências.
 * A empresa vem da sessão (T189); evento "Só eu" de outra pessoa nunca sai
 * daqui (D2).
 */
@Injectable()
export class CalendarioLeituraService {
  constructor(private readonly prisma: PrismaService) {}

  async periodo(
    consulta: {
      de?: string | undefined;
      ate?: string | undefined;
      empresaId?: string | undefined;
    },
    ctx: ContextoDoCalendario,
  ) {
    const { de, ate } = consulta;
    if (
      !ehDiaValido(de) ||
      !ehDiaValido(ate) ||
      ate < de ||
      diasCorridos(de, ate) > LIMITES_DO_CALENDARIO.janelaEmDias
    ) {
      throw new RecusaDoCalendarioException("periodo_invalido");
    }
    const empresaId = await empresaParaLer(
      this.prisma,
      ctx.actor,
      consulta.empresaId,
    );
    const hoje = hojeEmSaoPaulo();
    const janela = { de, ate };

    const [
      pessoas,
      eventos,
      mural,
      estadoDoMural,
      ausencias,
      perfis,
      locais,
      config,
    ] = await Promise.all([
      pessoasAtivas(this.prisma, empresaId),
      this.eventosDaAgenda(empresaId, ctx.actor, janela),
      this.eventosDoMural(empresaId, ctx.actor, janela),
      this.estadoDoMural(empresaId),
      this.prisma.ausencia.findMany({
        where: {
          empresaId,
          excluidaEm: null,
          status: { in: [...STATUS_NO_CALENDARIO] },
          tipo: { not: "home_office" },
          inicio: { lte: dia(ate) },
          OR: [{ fim: null }, { fim: { gte: dia(de) } }],
        },
        orderBy: [{ inicio: "asc" }, { id: "asc" }],
        select: {
          id: true,
          colaboradorId: true,
          tipo: true,
          inicio: true,
          fim: true,
          feriasColetivas: true,
          colaborador: { select: { nome: true } },
        },
      }),
      this.prisma.perfilPessoalColaborador.findMany({
        where: {
          empresaId,
          dataNascimento: { not: null },
          colaborador: semDesativacaoVigente(empresaId),
        },
        select: { colaboradorId: true, dataNascimento: true },
      }),
      this.prisma.escalaFeriadoLocal.findMany({
        where: {
          empresaId,
          arquivadoEm: null,
          data: { gte: dia(de), lte: dia(ate) },
        },
        orderBy: [{ data: "asc" }, { nome: "asc" }],
        select: { data: true, nome: true, tipo: true, unidadeIds: true },
      }),
      this.prisma.calendarioConfigEmpresa.findUnique({
        where: { empresaId },
        select: { limiteForaPct: true },
      }),
    ]);

    const ativaDe = new Map(pessoas.map((p) => [p.colaboradorId, p]));
    const prazos = await prazosDaJanela(
      this.prisma,
      empresaId,
      pessoas,
      janela,
      hoje,
    );

    return {
      de,
      ate,
      hoje,
      podeEditar: podeEditarCalendario(ctx.actor, empresaId),
      temColaboradores: pessoas.length > 0,
      eventos: [...eventos, ...mural].sort(
        (a, b) =>
          a.data.localeCompare(b.data) ||
          (a.inicio ?? "").localeCompare(b.inicio ?? "") ||
          a.titulo.localeCompare(b.titulo, "pt-BR"),
      ),
      fora: await this.fora(empresaId, ausencias, ativaDe),
      prazos,
      aniversarios: this.aniversarios(pessoas, perfis, janela),
      feriados: await this.feriados(empresaId, locais, janela),
      dp: obrigacoesDoDpEntre(de, ate, { empregados: pessoas.length }).map(
        (o) => ({ ...o, detalhes: [...o.detalhes] }),
      ),
      datas: datasComemorativasEntre(de, ate),
      campanhas: campanhasEntre(de, ate),
      departamentos: this.departamentos(pessoas),
      limiteForaPct: config?.limiteForaPct ?? LIMITE_PADRAO,
      mural: estadoDoMural,
    };
  }

  // ------------------------------------------------------------- agenda

  /**
   * D2 — os eventos que o ator pode ver: os da equipe e os próprios "Só
   * eu". Entra a série que começa até o fim da janela e a que tem uma data
   * movida para dentro dela.
   */
  async eventosVisiveis(
    empresaId: string,
    actor: AccessUser,
    janela: { de: Dia; ate: Dia },
    extra: Prisma.CalendarioEventoWhereInput = {},
  ): Promise<EventoLido[]> {
    return this.prisma.calendarioEvento.findMany({
      where: {
        empresaId,
        arquivadoEm: null,
        AND: [
          {
            OR: [{ visibilidade: "equipe" }, { autorId: actor.id }],
          },
          {
            OR: [
              { data: { lte: dia(janela.ate) } },
              {
                excecoes: {
                  some: {
                    dataNova: { gte: dia(janela.de), lte: dia(janela.ate) },
                  },
                },
              },
            ],
          },
          extra,
        ],
      },
      orderBy: [{ data: "asc" }, { id: "asc" }],
      select: SELECAO_DO_EVENTO,
    });
  }

  private async eventosDaAgenda(
    empresaId: string,
    actor: AccessUser,
    janela: { de: Dia; ate: Dia },
  ): Promise<EventoDoPeriodo[]> {
    const linhas = await this.eventosVisiveis(empresaId, actor, janela);
    return linhas.flatMap((e) => projetarOcorrencias(e, actor.id, janela));
  }

  private async eventosDoMural(
    empresaId: string,
    actor: AccessUser,
    janela: { de: Dia; ate: Dia },
  ): Promise<EventoDoPeriodo[]> {
    const linhas = await this.prisma.muralPublicacao.findMany({
      where: {
        empresaId,
        tipo: "evento",
        excluidaEm: null,
        eventoInicio: {
          gte: inicioDoDiaEmSaoPaulo(janela.de),
          lt: inicioDoDiaEmSaoPaulo(somarDias(janela.ate, 1)),
        },
      },
      orderBy: [{ eventoInicio: "asc" }, { id: "asc" }],
      take: 500,
      select: {
        id: true,
        titulo: true,
        texto: true,
        eventoInicio: true,
        eventoFim: true,
        eventoFormato: true,
        eventoLocal: true,
        criadoPorId: true,
      },
    });
    if (linhas.length === 0) return [];
    const ids = linhas.map((l) => l.id);
    const [presencas, autores] = await Promise.all([
      this.prisma.muralPresenca.groupBy({
        by: ["publicacaoId", "resposta"],
        where: { publicacaoId: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.accessUser.findMany({
        where: { id: { in: [...new Set(linhas.map((l) => l.criadoPorId))] } },
        select: { id: true, email: true, nomeExibicao: true },
      }),
    ]);
    const autorDe = new Map(autores.map((a) => [a.id, a]));
    return linhas.map((l): EventoDoPeriodo => {
      const inicio = emSaoPaulo(l.eventoInicio!);
      const contagem = (resposta: string) =>
        presencas.find(
          (p) => p.publicacaoId === l.id && p.resposta === resposta,
        )?._count._all ?? 0;
      const autor = autorDe.get(l.criadoPorId);
      return {
        chave: `mural:${l.id}`,
        id: l.id,
        origem: "mural",
        tipo: "evento",
        titulo: l.titulo ?? "",
        data: inicio.dia,
        dataOcorrencia: null,
        dataSerie: inicio.dia,
        inicio: inicio.hora,
        fim: l.eventoFim ? emSaoPaulo(l.eventoFim).hora : null,
        local: l.eventoLocal,
        online: l.eventoFormato === "online",
        anotacao: l.texto,
        visibilidade: "empresa",
        prioridade: null,
        concluida: false,
        recorrencia: SEM_REPETICAO,
        alteradaSoNesta: false,
        autor: autor ? { id: autor.id, nome: nomeDaConta(autor) } : null,
        ehMeu: l.criadoPorId === actor.id,
        participantes: [],
        publicacaoId: l.id,
        presencas: {
          vou: contagem("vou"),
          talvez: contagem("talvez"),
          naoVou: contagem("nao_vou"),
        },
      };
    });
  }

  /**
   * R-14 — o estado do Mural para "Toda a empresa". Não há chave "Mural
   * ligado" no Evolli: o Mural do Portal existe para toda empresa ativa,
   * então `ligado` = a empresa está ativa. `eventosFuturos` conta como o
   * próprio Mural (início depois de agora); `proximos`: os 3 próximos, com
   * quantas pessoas responderam "Vou".
   */
  async estadoDoMural(empresaId: string) {
    const agora = new Date();
    const onde = {
      empresaId,
      tipo: "evento" as const,
      excluidaEm: null,
      eventoInicio: { gt: agora },
    };
    const [empresa, eventosFuturos, proximos] = await Promise.all([
      this.prisma.empresa.findUnique({
        where: { id: empresaId },
        select: { status: true },
      }),
      this.prisma.muralPublicacao.count({ where: onde }),
      this.prisma.muralPublicacao.findMany({
        where: onde,
        orderBy: [{ eventoInicio: "asc" }, { id: "asc" }],
        take: 3,
        select: {
          id: true,
          titulo: true,
          eventoInicio: true,
          _count: { select: { presencas: { where: { resposta: "vou" } } } },
        },
      }),
    ]);
    return {
      ligado: empresa?.status === "ativo",
      eventosFuturos,
      proximos: proximos.map((p) => ({
        publicacaoId: p.id,
        data: emSaoPaulo(p.eventoInicio!).dia,
        titulo: p.titulo ?? "",
        vou: p._count.presencas,
      })),
    };
  }

  // -------------------------------------------------------- fontes automáticas

  private async fora(
    empresaId: string,
    ausencias: {
      id: string;
      colaboradorId: string;
      tipo: Parameters<typeof grupoDaAusencia>[0];
      inicio: Date;
      fim: Date | null;
      feriasColetivas: boolean;
      colaborador: { nome: string };
    }[],
    ativaDe: ReadonlyMap<string, PessoaAtiva>,
  ) {
    // Quem não está mais ativo (desligado depois) leva a última lotação.
    const faltam = [
      ...new Set(
        ausencias.map((a) => a.colaboradorId).filter((id) => !ativaDe.has(id)),
      ),
    ];
    const [lotacoes, cargos] = await Promise.all([
      lotacoesVigentes(this.prisma, empresaId, faltam),
      cargosVigentes(this.prisma, empresaId, faltam),
    ]);
    const lista: {
      ausenciaId: string;
      colaboradorId: string;
      nome: string;
      cargo: string | null;
      departamento: string | null;
      tipo: string;
      grupo: GrupoDeAusencia;
      inicio: Dia;
      fim: Dia | null;
      feriasColetivas: boolean;
    }[] = [];
    for (const a of ausencias) {
      const grupo = grupoDaAusencia(a.tipo);
      if (grupo === null) continue;
      const ativa = ativaDe.get(a.colaboradorId);
      lista.push({
        ausenciaId: a.id,
        colaboradorId: a.colaboradorId,
        nome: a.colaborador.nome,
        cargo: ativa
          ? ativa.cargo
          : (cargos.get(a.colaboradorId)?.nome ?? null),
        departamento: ativa
          ? (ativa.departamento ?? SEM_DEPARTAMENTO)
          : (lotacoes.get(a.colaboradorId)?.departamento?.nome ??
            SEM_DEPARTAMENTO),
        tipo: a.tipo,
        grupo,
        inicio: diaDe(a.inicio),
        fim: a.fim ? diaDe(a.fim) : null,
        feriasColetivas: a.feriasColetivas,
      });
    }
    return lista;
  }

  /** D8 — aniversário (29/02 vira 28/02) e tempo de casa (a partir de 1 ano). */
  private aniversarios(
    pessoas: readonly PessoaAtiva[],
    perfis: readonly { colaboradorId: string; dataNascimento: Date | null }[],
    janela: { de: Dia; ate: Dia },
  ) {
    const nascimentoDe = new Map(
      perfis.map((p) => [p.colaboradorId, diaDe(p.dataNascimento!)]),
    );
    const lista: {
      data: Dia;
      colaboradorId: string;
      nome: string;
      cargo: string | null;
      departamento: string | null;
      tipo: "aniversario" | "tempo_de_casa";
      detalhe: string;
    }[] = [];
    const anos: number[] = [];
    for (
      let ano = Number(janela.de.slice(0, 4));
      ano <= Number(janela.ate.slice(0, 4));
      ano++
    ) {
      anos.push(ano);
    }
    const dentro = (d: Dia) => d >= janela.de && d <= janela.ate;
    for (const p of pessoas) {
      const base = {
        colaboradorId: p.colaboradorId,
        nome: p.nome,
        cargo: p.cargo,
        departamento: p.departamento ?? SEM_DEPARTAMENTO,
      };
      const nascimento = nascimentoDe.get(p.colaboradorId);
      for (const ano of anos) {
        if (nascimento) {
          const data = aniversarioNoAno(nascimento.slice(5), ano);
          const idade = ano - Number(nascimento.slice(0, 4));
          if (idade > 0 && dentro(data)) {
            lista.push({
              ...base,
              data,
              tipo: "aniversario",
              detalhe: completa(idade),
            });
          }
        }
        const casa = ano - Number(p.admissao.slice(0, 4));
        const data = aniversarioNoAno(p.admissao.slice(5), ano);
        if (casa >= 1 && dentro(data)) {
          lista.push({
            ...base,
            data,
            tipo: "tempo_de_casa",
            detalhe: anosDeCasa(casa),
          });
        }
      }
    }
    return lista.sort(
      (a, b) =>
        a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, "pt-BR"),
    );
  }

  /** D11 — nacionais (com os móveis) e os locais da empresa, com as unidades. */
  private async feriados(
    empresaId: string,
    locais: {
      data: Date;
      nome: string;
      tipo: string;
      unidadeIds: string[];
    }[],
    janela: { de: Dia; ate: Dia },
  ) {
    const ids = [...new Set(locais.flatMap((l) => l.unidadeIds))];
    const unidades =
      ids.length > 0
        ? await this.prisma.unidadeOrganizacional.findMany({
            where: { empresaId, id: { in: ids } },
            select: { id: true, nome: true },
          })
        : [];
    const nomeDe = new Map(unidades.map((u) => [u.id, u.nome]));
    return [
      ...feriadosNacionaisEntre(janela.de, janela.ate).map((f) => ({
        data: f.data,
        nome: f.nome,
        tipo: f.tipo,
        unidades: [] as string[],
      })),
      ...locais.map((l) => ({
        data: diaDe(l.data),
        nome: l.nome,
        tipo: (l.tipo === "ponto_facultativo"
          ? "ponto_facultativo"
          : "municipal") as "municipal" | "ponto_facultativo",
        unidades: l.unidadeIds
          .map((id) => nomeDe.get(id))
          .filter((n): n is string => n !== undefined)
          .sort((a, b) => a.localeCompare(b, "pt-BR")),
      })),
    ].sort((a, b) => a.data.localeCompare(b.data));
  }

  /** O quadro ativo por departamento ("Sem departamento" sem lotação). */
  private departamentos(pessoas: readonly PessoaAtiva[]) {
    const total = new Map<string, number>();
    for (const p of pessoas) {
      const nome = p.departamento ?? SEM_DEPARTAMENTO;
      total.set(nome, (total.get(nome) ?? 0) + 1);
    }
    return [...total.entries()]
      .map(([nome, ativos]) => ({ nome, ativos }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }

  // ------------------------------------------------------------ pessoas

  /**
   * R-10 — quem pode ser participante: a equipe com acesso de RH, DP ou
   * master à empresa (contas ativas) e os colaboradores ativos.
   */
  async pessoas(
    empresaId: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<PessoaDoSeletor[]> {
    const empresa = await empresaParaLer(this.prisma, ctx.actor, empresaId);
    const [equipe, ativas] = await Promise.all([
      this.equipe(empresa),
      pessoasAtivas(this.prisma, empresa),
    ]);
    return [
      ...equipe.map((c) => ({
        tipo: "usuario" as const,
        id: c.id,
        nome: nomeDaConta(c),
        detalhe: detalheDoPapel(c.role),
      })),
      ...ativas.map((p) => ({
        tipo: "colaborador" as const,
        id: p.colaboradorId,
        nome: p.nome,
        detalhe: p.cargo ?? p.departamento ?? null,
      })),
    ];
  }

  /** As contas da equipe com acesso à empresa, em ordem de nome. */
  async equipe(empresaId: string) {
    const contas = await this.prisma.accessUser.findMany({
      where: {
        status: "active",
        OR: [
          { role: "master_tecnico" },
          {
            role: { in: ["rh", "dp"] },
            OR: [
              { companyId: empresaId },
              {
                empresasAutorizadas: {
                  some: { empresaId, revogadoEm: null },
                },
              },
            ],
          },
        ],
      },
      select: { id: true, role: true, email: true, nomeExibicao: true },
      take: 500,
    });
    return contas.sort((a, b) =>
      nomeDaConta(a).localeCompare(nomeDaConta(b), "pt-BR"),
    );
  }

  // ---------------------------------------------------------- pendências

  /**
   * R-15/D12 — os prazos de 30 dias atrás até `dias` à frente (as férias
   * vencidas, de qualquer data; os adiados para dentro do intervalo,
   * também), com as tarefas do próprio usuário como último grupo.
   */
  async pendencias(
    consulta: { dias: 7 | 30 | 90; empresaId?: string | undefined },
    ctx: ContextoDoCalendario,
  ) {
    const empresaId = await empresaParaLer(
      this.prisma,
      ctx.actor,
      consulta.empresaId,
    );
    const hoje = hojeEmSaoPaulo();
    const de = somarDias(hoje, -30);
    const ate = somarDias(hoje, consulta.dias);
    const pessoas = await pessoasAtivas(this.prisma, empresaId);
    // Janela larga, para achar o prazo antigo adiado para dentro do intervalo.
    const todos = await prazosDaJanela(
      this.prisma,
      empresaId,
      pessoas,
      { de: somarMeses(hoje, -24), ate },
      hoje,
      { vencidasDeQualquerData: true },
    );
    const dentro = (d: Dia | null) => d !== null && d >= de && d <= ate;
    const prazos = todos.filter(
      (p: PrazoDoCalendario) =>
        dentro(p.data) || dentro(p.adiadoPara) || p.tipo === "ferias_vencidas",
    );

    const tarefas = await this.eventosVisiveis(
      empresaId,
      ctx.actor,
      { de, ate },
      { autorId: ctx.actor.id, tipo: "tarefa" },
    );
    const itensDeTarefa = tarefas.flatMap((e) =>
      projetarOcorrencias(e, ctx.actor.id, { de, ate }).map((o) => {
        const situacao = o.concluida
          ? ("resolvida" as const)
          : o.data < hoje
            ? ("vencida" as const)
            : ("aberta" as const);
        return {
          chave: o.chave,
          tipo: "tarefa" as const,
          colaboradorId: null,
          nome: null,
          cargo: null,
          departamento: null,
          data: o.data,
          titulo: o.titulo,
          descricao: o.anotacao ?? "",
          situacao,
          adiadoPara: null,
          vencida: situacao === "vencida",
          tarefa: {
            id: o.id,
            chave: o.chave,
            titulo: o.titulo,
            data: o.data,
            dataOcorrencia: o.dataOcorrencia,
            recorrente: o.recorrencia.tipo !== "nenhuma",
            concluida: o.concluida,
          },
        };
      }),
    );

    return {
      itens: [
        ...prazos.map((p) => ({
          ...p,
          vencida: p.situacao === "vencida",
          tarefa: null,
        })),
        ...itensDeTarefa,
      ],
    };
  }

  // ------------------------------------------------------ preferências

  async preferencias(
    empresaId: string | undefined,
    ctx: ContextoDoCalendario,
  ): Promise<PreferenciasDoCalendario | null> {
    const empresa = await empresaParaLer(this.prisma, ctx.actor, empresaId);
    const linha = await this.prisma.calendarioPreferencia.findUnique({
      where: { userId_empresaId: { userId: ctx.actor.id, empresaId: empresa } },
      select: { preferencias: true },
    });
    return linha
      ? (linha.preferencias as unknown as PreferenciasDoCalendario)
      : null;
  }
}

/**
 * As ocorrências de um evento na janela, no formato do contrato. Sem
 * repetição, a data do evento (se estiver na janela).
 */
export function projetarOcorrencias(
  e: EventoLido,
  atorId: string,
  janela: { de: Dia; ate: Dia },
): EventoDoPeriodo[] {
  const recorrencia = recorrenciaDoEvento(e);
  const dataSerie = diaDe(e.data);
  const recorrente = recorrencia.tipo !== "nenhuma";
  const participantes = e.participantes
    .map((p) =>
      p.usuario
        ? {
            tipo: "usuario" as const,
            id: p.usuario.id,
            nome: nomeDaConta(p.usuario),
          }
        : {
            tipo: "colaborador" as const,
            id: p.colaborador!.id,
            nome: p.colaborador!.nome,
          },
    )
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const ocorrencias = recorrente
    ? ocorrenciasNaJanela(dataSerie, recorrencia, excecoesDoEvento(e), janela)
    : dataSerie >= janela.de && dataSerie <= janela.ate
      ? [
          {
            dataOcorrencia: dataSerie,
            data: dataSerie,
            concluida: null,
            campos: null,
            alteradaSoNesta: false,
          },
        ]
      : [];
  return ocorrencias.map((o) => {
    const c = o.campos ?? {};
    const local = c.local !== undefined ? c.local : e.local;
    return {
      chave: recorrente
        ? `evento:${e.id}:${o.dataOcorrencia}`
        : `evento:${e.id}`,
      id: e.id,
      origem: "evento" as const,
      tipo: e.tipo as EventoDoPeriodo["tipo"],
      titulo: c.titulo ?? e.titulo,
      data: o.data,
      dataOcorrencia: recorrente ? o.dataOcorrencia : null,
      dataSerie,
      inicio: c.inicio !== undefined ? c.inicio : e.horaInicio,
      fim: c.fim !== undefined ? c.fim : e.horaFim,
      local,
      online: ehLink(local),
      anotacao: c.anotacao !== undefined ? c.anotacao : e.anotacao,
      visibilidade: e.visibilidade as "privado" | "equipe",
      prioridade: e.prioridade as EventoDoPeriodo["prioridade"],
      concluida: o.concluida ?? e.concluida,
      recorrencia,
      alteradaSoNesta: o.alteradaSoNesta,
      autor: { id: e.autor.id, nome: nomeDaConta(e.autor) },
      ehMeu: e.autorId === atorId,
      participantes,
      publicacaoId: null,
      presencas: null,
    };
  });
}
