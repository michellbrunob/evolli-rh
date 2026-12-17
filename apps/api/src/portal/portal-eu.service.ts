import { createHash, randomBytes } from "node:crypto";
import { Injectable, NotFoundException } from "@nestjs/common";
import { AccessUser } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { SessionRequestMetadata } from "../auth/session/session.service";
import { SessionService } from "../auth/session/session.service";
import { PasswordHashService } from "../auth/password/password-hash.service";
import {
  diaDe,
  ehFeriadoNacional,
  hojeEmSaoPaulo,
  somarDias,
  STATUS_QUE_OCUPAM,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import { escolherVinculoPrincipal } from "../pessoas/colaborador/vinculo-principal";
import { cargosVigentes } from "../desenvolvimento/cargo-vigente";
import { lotacoesVigentes } from "../pesquisas/pessoas-da-pesquisa";
import { motivoIndisponivel } from "../pesquisas/regras-pesquisa";
import { VALIDADE_DO_PASSE_MS } from "../pesquisas/pesquisa-publica.service";
import type { AlvoDoPortal } from "./portal.guard";
import { RecusaDoPortalException } from "./recusa-do-portal";
import { MuralService } from "./mural/mural.service";
import { aniversariosDoInicio } from "./aniversariantes";
import {
  JANELA_DOS_PROXIMOS_DIAS,
  aniversariosDoMes,
  feriadosDaUnidade,
  proximosDoCalendario,
} from "./proximos-do-calendario";
import { exigirSenhaValida } from "../auth/password/password-policy.service";
import { tempoDaPesquisaNoPortal } from "./regras-pedidos";

interface Contexto {
  actor: AccessUser;
  metadata: SessionRequestMetadata;
}

/** Feriados nacionais de data fixa (os mesmos do cálculo das férias). */
const NOMES_DOS_FERIADOS: Readonly<Record<string, string>> = {
  "01-01": "Confraternização Universal",
  "04-21": "Tiradentes",
  "05-01": "Dia do Trabalho",
  "09-07": "Independência do Brasil",
  "10-12": "Nossa Senhora Aparecida",
  "11-02": "Finados",
  "11-15": "Proclamação da República",
  "11-20": "Dia da Consciência Negra",
  "12-25": "Natal",
};

function diasEntre(inicio: Dia, fim: Dia): Dia[] {
  const dias: Dia[] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

function ultimoDiaDoMes(mes: string): Dia {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/** Hora local de São Paulo ("08:02") de um instante. */
function horaEmSaoPaulo(instante: Date): { dia: Dia; hora: string } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  return {
    dia: `${v("year")}-${v("month")}-${v("day")}`,
    hora: `${v("hour")}:${v("minute")}`,
  };
}

/**
 * T224 — o autoatendimento da própria pessoa (D4, D5). TODA consulta parte
 * do alvo do `PortalGuard` (pessoa + empresa da sessão) e filtra pelos dois:
 * nenhum id de pessoa vem do navegador, e o id de um registro de outra
 * pessoa responde 404, como inexistente.
 *
 * O que nunca sai: a nota privada da 1:1 e da conversa do PDI, dado de
 * outra pessoa (fora o nome e o dia/mês dos aniversários, como no mural da
 * empresa), salário de outros, painéis e configurações do RH.
 */
@Injectable()
export class PortalEuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly sessoes: SessionService,
    private readonly hash: PasswordHashService,
    private readonly mural: MuralService,
  ) {}

  // ------------------------------------------------------------ perfil

  async perfil(alvo: AlvoDoPortal) {
    const [conta, colaborador, empresa, vinculos, cargos, lotacoes] =
      await Promise.all([
        this.prisma.accessUser.findUniqueOrThrow({
          where: { id: alvo.userId },
          select: { email: true },
        }),
        this.prisma.colaborador.findUniqueOrThrow({
          where: { id: alvo.colaboradorId },
          select: { nome: true },
        }),
        this.prisma.empresa.findUniqueOrThrow({
          where: { id: alvo.empresaId },
          select: { nome: true, codigo: true, cnpj: true },
        }),
        this.prisma.vinculoFuncional.findMany({
          where: {
            colaboradorId: alvo.colaboradorId,
            empresaId: alvo.empresaId,
          },
          select: {
            id: true,
            tipo: true,
            situacao: true,
            dataAdmissao: true,
            dataDesligamento: true,
            matricula: true,
          },
        }),
        cargosVigentes(this.prisma, alvo.empresaId, [alvo.colaboradorId]),
        lotacoesVigentes(this.prisma, alvo.empresaId, [alvo.colaboradorId]),
      ]);
    const principal = escolherVinculoPrincipal(vinculos);
    const [pendencias, escalas, diasPublicados] = await Promise.all([
      this.pendencias(alvo),
      this.prisma.escalaColaborador.count({
        where: { colaboradorId: alvo.colaboradorId, empresaId: alvo.empresaId },
      }),
      this.prisma.escalaDia.count({
        where: {
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          camada: "publicado",
        },
      }),
    ]);
    return {
      nome: colaborador.nome,
      emailLogin: conta.email,
      empresa: {
        nome: empresa.nome,
        codigo: empresa.codigo,
        cnpj: empresa.cnpj,
      },
      // "Minha escala" só no menu de quem tem escala publicada ou padrão.
      temEscala: escalas > 0 || diasPublicados > 0,
      cargo: cargos.get(alvo.colaboradorId)?.nome ?? null,
      departamento:
        lotacoes.get(alvo.colaboradorId)?.departamento?.nome ?? null,
      tipoVinculo: principal?.tipo ?? null,
      admissao: principal ? diaDe(principal.dataAdmissao) : null,
      matricula: principal?.matricula ?? null,
      pendencias,
    };
  }

  private async pesquisasAbertas(alvo: AlvoDoPortal) {
    const agora = new Date();
    const linhas = await this.prisma.pesquisaParticipante.findMany({
      where: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        respondeuEm: null,
        pesquisa: {
          excluidaEm: null,
          publicadaEm: { not: null },
          status: "ativa",
        },
      },
      select: {
        pesquisa: {
          select: {
            id: true,
            nome: true,
            boasVindas: true,
            modelo: true,
            identificacao: true,
            status: true,
            encerraEm: true,
            publicadaEm: true,
            secoes: true,
          },
        },
      },
      orderBy: { criadoEm: "desc" },
    });
    return linhas
      .map((l) => l.pesquisa)
      .filter((p) => motivoIndisponivel(p.status, p.encerraEm, agora) === null);
  }

  async pendencias(alvo: AlvoDoPortal) {
    const [pesquisas, pedidos, alteracao, mural, holerites] = await Promise.all(
      [
        this.pesquisasAbertas(alvo),
        this.prisma.ausencia.count({
          where: {
            colaboradorId: alvo.colaboradorId,
            empresaId: alvo.empresaId,
            excluidaEm: null,
            registradoPorId: alvo.userId,
            status: {
              in: ["aguardando_rh", "aguardando_gestor", "ajuste_sugerido"],
            },
          },
        }),
        this.prisma.portalAlteracaoDados.count({
          where: {
            colaboradorId: alvo.colaboradorId,
            empresaId: alvo.empresaId,
            situacao: "pendente",
          },
        }),
        // T225 — R-19: publicações novas no mural desde a última visita.
        this.mural.novidades({
          usuarioId: alvo.userId,
          empresaId: alvo.empresaId,
          moderador: false,
          votante: true,
        }),
        // T258 — o RH pediu a confirmação e a pessoa ainda não confirmou.
        this.prisma.holerite.count({
          where: {
            colaboradorId: alvo.colaboradorId,
            empresaId: alvo.empresaId,
            situacao: "no_portal",
            pedirConfirmacao: true,
            acoes: { none: { acao: "confirmou" } },
            documento: { removidoEm: null },
          },
        }),
      ],
    );
    return {
      pesquisas: pesquisas.length,
      pedidosEmAberto: pedidos,
      alteracaoPendente: alteracao > 0,
      muralNovas: mural.novas,
      holeritesAConfirmar: holerites,
    };
  }

  // ------------------------------------------------------------ início e calendário

  /** Colegas ativos da empresa: só nome e dia/mês do aniversário. */
  private async aniversarios(alvo: AlvoDoPortal) {
    const perfis = await this.prisma.perfilPessoalColaborador.findMany({
      where: {
        empresaId: alvo.empresaId,
        dataNascimento: { not: null },
        colaborador: {
          ...semDesativacaoVigente(alvo.empresaId),
          vinculos: { some: { empresaId: alvo.empresaId, situacao: "ativo" } },
        },
      },
      select: {
        colaboradorId: true,
        dataNascimento: true,
        colaborador: { select: { nome: true } },
      },
    });
    return perfis.map((p) => ({
      colaboradorId: p.colaboradorId,
      nome: p.colaborador.nome,
      mesDia: diaDe(p.dataNascimento!).slice(5),
    }));
  }

  /**
   * T234 (R-20, D17) — os feriados locais e pontos facultativos que valem
   * para a pessoa: os sem unidade e os da unidade da lotação vigente.
   * `fecha` diz se o dia fecha (o ponto facultativo não fecha).
   */
  private async feriadosLocaisComTipo(alvo: AlvoDoPortal, de: Dia, ate: Dia) {
    const [locais, lotacoes] = await Promise.all([
      this.prisma.escalaFeriadoLocal.findMany({
        where: {
          empresaId: alvo.empresaId,
          arquivadoEm: null,
          data: {
            gte: new Date(`${de}T00:00:00.000Z`),
            lte: new Date(`${ate}T00:00:00.000Z`),
          },
        },
        select: { data: true, nome: true, tipo: true, unidadeIds: true },
      }),
      lotacoesVigentes(this.prisma, alvo.empresaId, [alvo.colaboradorId]),
    ]);
    const unidadeId = lotacoes.get(alvo.colaboradorId)?.unidade?.id ?? null;
    return feriadosDaUnidade(locais, unidadeId).map((f) => ({
      dia: diaDe(f.data),
      nome: f.nome,
      fecha: f.tipo !== "ponto_facultativo",
    }));
  }

  /** Os feriados locais da pessoa, só com o dia e o nome. */
  private async feriadosLocais(alvo: AlvoDoPortal, de: Dia, ate: Dia) {
    return (await this.feriadosLocaisComTipo(alvo, de, ate)).map((f) => ({
      dia: f.dia,
      nome: f.nome,
    }));
  }

  private feriadosNacionais(de: Dia, ate: Dia) {
    return diasEntre(de, ate)
      .filter((d) => ehFeriadoNacional(d))
      .map((d) => ({
        dia: d,
        nome: NOMES_DOS_FERIADOS[d.slice(5)] ?? "Feriado",
        fecha: true,
      }));
  }

  async inicio(alvo: AlvoDoPortal) {
    const hoje = hojeEmSaoPaulo();
    const ate = somarDias(hoje, 60);
    const [pendencias, aniversarios, locais] = await Promise.all([
      this.pendencias(alvo),
      this.aniversarios(alvo),
      this.feriadosLocais(alvo, hoje, ate),
    ]);
    // T225 (C-01) — próximos 30 dias, até 4.
    const proximosAniversarios = aniversariosDoInicio(
      aniversarios,
      hoje,
      alvo.colaboradorId,
    );
    const eventos = [...this.feriadosNacionais(hoje, ate), ...locais]
      .sort((a, b) => a.dia.localeCompare(b.dia))
      .slice(0, 4)
      .map((f) => ({ ...f, tipo: "feriado" as const }));
    return { pendencias, aniversarios: proximosAniversarios, eventos };
  }

  /** O mês: feriados, aniversários e as próprias ausências. */
  async calendario(alvo: AlvoDoPortal, mes: string) {
    const de = `${mes}-01`;
    const ate = ultimoDiaDoMes(mes);
    const [aniversarios, locais, ausencias] = await Promise.all([
      this.aniversarios(alvo),
      this.feriadosLocaisComTipo(alvo, de, ate),
      this.prisma.ausencia.findMany({
        where: {
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          excluidaEm: null,
          status: {
            in: [...STATUS_QUE_OCUPAM, "aguardando_rh", "aguardando_gestor"],
          },
          inicio: { lte: new Date(`${ate}T00:00:00.000Z`) },
          OR: [
            { fim: null },
            { fim: { gte: new Date(`${de}T00:00:00.000Z`) } },
          ],
        },
        select: { id: true, tipo: true, inicio: true, fim: true, status: true },
      }),
    ]);
    return {
      mes,
      feriados: [...this.feriadosNacionais(de, ate), ...locais].sort((a, b) =>
        a.dia.localeCompare(b.dia),
      ),
      aniversarios: aniversariosDoMes(aniversarios, mes, alvo.colaboradorId),
      ausencias: ausencias.map((a) => ({
        id: a.id,
        tipo: a.tipo,
        inicio: diaDe(a.inicio),
        fim: a.fim ? diaDe(a.fim) : null,
        status: a.status,
      })),
      // T225 — R-18: os eventos do mural no mês.
      eventos: (
        await this.mural.eventosEntre(
          alvo.empresaId,
          new Date(`${de}T00:00:00.000-03:00`),
          new Date(`${somarDias(ate, 1)}T00:00:00.000-03:00`),
        )
      ).map((e) => ({ ...e, dia: diaEmSaoPaulo(e.inicio) })),
      proximos: await this.proximos(alvo, aniversarios),
    };
  }

  /**
   * T234 (R-20) — "Próximos" (90 dias): o próximo evento com a resposta de
   * presença, as próximas férias aprovadas (com a volta) e até 4 feriados e
   * aniversários. Nada da coluna "só RH e DP" (D17).
   */
  private async proximos(
    alvo: AlvoDoPortal,
    aniversarios: { colaboradorId: string; nome: string; mesDia: string }[],
  ) {
    const hoje = hojeEmSaoPaulo();
    const ate = somarDias(hoje, JANELA_DOS_PROXIMOS_DIAS);
    // A volta pode cair depois da janela: os dias fechados vão um mês além.
    const [locais, ferias, eventos] = await Promise.all([
      this.feriadosLocaisComTipo(alvo, hoje, somarDias(ate, 31)),
      this.prisma.ausencia.findMany({
        where: {
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          excluidaEm: null,
          tipo: "ferias",
          status: "aprovada",
          fim: { gte: new Date(`${hoje}T00:00:00.000Z`) },
          inicio: { lte: new Date(`${ate}T00:00:00.000Z`) },
        },
        select: { inicio: true, fim: true },
      }),
      this.mural.eventosEntre(
        alvo.empresaId,
        new Date(`${hoje}T00:00:00.000-03:00`),
        new Date(`${somarDias(ate, 1)}T00:00:00.000-03:00`),
      ),
    ]);
    const primeiro = eventos[0];
    const presenca = primeiro
      ? await this.prisma.muralPresenca.findUnique({
          where: {
            publicacaoId_usuarioId: {
              publicacaoId: primeiro.id,
              usuarioId: alvo.userId,
            },
          },
          select: { resposta: true },
        })
      : null;
    return proximosDoCalendario({
      hoje,
      colaboradorId: alvo.colaboradorId,
      feriados: [
        ...this.feriadosNacionais(hoje, ate),
        ...locais.filter((f) => f.dia <= ate),
      ],
      aniversarios,
      eventos: primeiro
        ? [
            {
              ...primeiro,
              formato: primeiro.formato === "online" ? "online" : "local",
              dia: diaEmSaoPaulo(primeiro.inicio),
              presenca: presenca?.resposta ?? null,
            },
          ]
        : [],
      ferias: ferias
        .filter((f) => f.fim !== null)
        .map((f) => ({ inicio: diaDe(f.inicio), fim: diaDe(f.fim!) })),
      fechados: new Set(locais.filter((f) => f.fecha).map((f) => f.dia)),
    });
  }

  // ------------------------------------------------------------ escala e ponto

  async escala(alvo: AlvoDoPortal, inicio: Dia, fim: Dia) {
    if (fim < inicio || diasEntre(inicio, fim).length > 62) {
      throw new RecusaDoPortalException("dados_recusados", {
        campos: [{ campo: "fim", motivo: "invalido" }],
      });
    }
    const hoje = hojeEmSaoPaulo();
    const [padrao, dias, publicacoes] = await Promise.all([
      this.prisma.escalaColaborador.findFirst({
        where: {
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          vigenciaInicio: { lte: new Date(`${hoje}T00:00:00.000Z`) },
          OR: [
            { vigenciaFim: null },
            { vigenciaFim: { gte: new Date(`${hoje}T00:00:00.000Z`) } },
          ],
        },
        orderBy: { vigenciaInicio: "desc" },
        select: { modelo: true, diasTrabalho: true, tabelaHorarioId: true },
      }),
      this.prisma.escalaDia.findMany({
        where: {
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          camada: "publicado",
          dia: {
            gte: new Date(`${inicio}T00:00:00.000Z`),
            lte: new Date(`${fim}T00:00:00.000Z`),
          },
        },
        orderBy: { dia: "asc" },
        select: {
          dia: true,
          tipo: true,
          periodos: true,
          intervaloMinutos: true,
          observacao: true,
          tabelaHorarioId: true,
        },
      }),
      this.prisma.escalaPublicacao.count({
        where: { empresaId: alvo.empresaId },
      }),
    ]);
    const turnoIds = [
      ...new Set(
        [padrao?.tabelaHorarioId, ...dias.map((d) => d.tabelaHorarioId)].filter(
          (x): x is string => typeof x === "string",
        ),
      ),
    ];
    const turnos = new Map(
      (
        await this.prisma.tabelaHorario.findMany({
          where: { empresaId: alvo.empresaId, id: { in: turnoIds } },
          select: { id: true, nome: true },
        })
      ).map((t) => [t.id, t.nome]),
    );
    return {
      padrao: padrao
        ? {
            modelo: padrao.modelo,
            diasTrabalho: padrao.diasTrabalho,
            turno: padrao.tabelaHorarioId
              ? (turnos.get(padrao.tabelaHorarioId) ?? null)
              : null,
          }
        : null,
      empresaPublica: publicacoes > 0,
      dias: dias.map((d) => ({
        dia: diaDe(d.dia),
        tipo: d.tipo,
        turno: d.tabelaHorarioId
          ? (turnos.get(d.tabelaHorarioId) ?? null)
          : null,
        periodos: d.periodos,
        intervaloMinutos: d.intervaloMinutos,
        observacao: d.observacao,
      })),
    };
  }

  /** As próprias marcações de ponto do mês (só leitura). */
  async ponto(alvo: AlvoDoPortal, mes: string) {
    const vinculos = await this.prisma.vinculoFuncional.findMany({
      where: { colaboradorId: alvo.colaboradorId, empresaId: alvo.empresaId },
      select: { id: true },
    });
    const eventos = await this.prisma.eventoPonto.findMany({
      where: {
        empresaId: alvo.empresaId,
        vinculoId: { in: vinculos.map((v) => v.id) },
        competencia: mes,
      },
      orderBy: { momento: "asc" },
      select: { tipo: true, momento: true },
    });
    const porDia = new Map<Dia, { hora: string; tipo: string }[]>();
    for (const e of eventos) {
      const { dia, hora } = horaEmSaoPaulo(e.momento);
      const lista = porDia.get(dia) ?? [];
      lista.push({ hora, tipo: e.tipo });
      porDia.set(dia, lista);
    }
    return {
      mes,
      dias: [...porDia.entries()].map(([dia, marcacoes]) => ({
        dia,
        marcacoes,
      })),
    };
  }

  // ------------------------------------------------------------ meus dados

  async dados(alvo: AlvoDoPortal) {
    const chave = {
      colaboradorId_empresaId: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
      },
    };
    const [perfil, endereco, contato, vinculos] = await Promise.all([
      this.prisma.perfilPessoalColaborador.findUnique({
        where: chave,
        select: {
          dataNascimento: true,
          cpf: true,
          rg: true,
          genero: true,
          estadoCivil: true,
          contatoEmergenciaNome: true,
          contatoEmergenciaTelefone: true,
        },
      }),
      this.prisma.enderecoColaborador.findUnique({
        where: chave,
        select: {
          cep: true,
          logradouro: true,
          numero: true,
          complemento: true,
          bairro: true,
          cidade: true,
          estado: true,
        },
      }),
      this.prisma.contatoColaborador.findUnique({
        where: chave,
        select: { emailPessoal: true, celular: true, telefone: true },
      }),
      this.prisma.vinculoFuncional.findMany({
        where: { colaboradorId: alvo.colaboradorId, empresaId: alvo.empresaId },
        select: {
          id: true,
          tipo: true,
          situacao: true,
          dataAdmissao: true,
          dataDesligamento: true,
          matricula: true,
          contrato: { select: { jornadaSemanalHoras: true, escala: true } },
        },
      }),
    ]);
    const principal = escolherVinculoPrincipal(vinculos);
    const [colaborador, cargos, jornada] = await Promise.all([
      this.prisma.colaborador.findUniqueOrThrow({
        where: { id: alvo.colaboradorId },
        select: { nome: true },
      }),
      cargosVigentes(this.prisma, alvo.empresaId, [alvo.colaboradorId]),
      this.jornadaVigente(alvo),
    ]);
    return {
      nomeCompleto: colaborador.nome,
      pessoais: {
        dataNascimento: perfil?.dataNascimento
          ? diaDe(perfil.dataNascimento)
          : null,
        genero: perfil?.genero ?? null,
        estadoCivil: perfil?.estadoCivil ?? null,
        cpf: perfil?.cpf ?? null,
        rg: perfil?.rg ?? null,
      },
      contatos: {
        emailPessoal: contato?.emailPessoal ?? null,
        celular: contato?.celular ?? null,
        telefone: contato?.telefone ?? null,
      },
      endereco: endereco ?? null,
      emergencia: {
        nome: perfil?.contatoEmergenciaNome ?? null,
        telefone: perfil?.contatoEmergenciaTelefone ?? null,
      },
      contrato: principal
        ? {
            tipo: principal.tipo,
            cargo: cargos.get(alvo.colaboradorId)?.nome ?? null,
            admissao: diaDe(principal.dataAdmissao),
            matricula: principal.matricula,
            jornadaSemanalHoras:
              principal.contrato?.jornadaSemanalHoras ?? null,
            jornada,
            escala: principal.contrato?.escala ?? null,
          }
        : null,
    };
  }

  /**
   * A jornada de hoje: o turno do padrão de escala vigente (a mesma fonte
   * de Minha escala) ou, sem escala com turno, a jornada atribuída na ficha
   * (vínculo de horário vigente). `null` quando não há nenhuma.
   */
  private async jornadaVigente(alvo: AlvoDoPortal): Promise<string | null> {
    const hoje = new Date(`${hojeEmSaoPaulo()}T00:00:00.000Z`);
    const vigente = {
      colaboradorId: alvo.colaboradorId,
      empresaId: alvo.empresaId,
      vigenciaInicio: { lte: hoje },
      OR: [{ vigenciaFim: null }, { vigenciaFim: { gt: hoje } }],
    };
    const [escala, horario] = await Promise.all([
      this.prisma.escalaColaborador.findFirst({
        where: { ...vigente, tabelaHorarioId: { not: null } },
        orderBy: { vigenciaInicio: "desc" },
        select: { turno: { select: { nome: true } } },
      }),
      this.prisma.vinculoHorario.findFirst({
        where: vigente,
        orderBy: { vigenciaInicio: "desc" },
        select: { tabela: { select: { nome: true } } },
      }),
    ]);
    return escala?.turno?.nome ?? horario?.tabela.nome ?? null;
  }

  // ------------------------------------------------------------ pesquisas

  async pesquisas(alvo: AlvoDoPortal) {
    const abertas = await this.pesquisasAbertas(alvo);
    const respondidas = await this.prisma.pesquisaParticipante.findMany({
      where: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        respondeuEm: { not: null },
        pesquisa: { excluidaEm: null },
      },
      orderBy: { respondeuEm: "desc" },
      take: 50,
      select: {
        respondeuEm: true,
        pesquisa: {
          select: { id: true, nome: true, modelo: true, identificacao: true },
        },
      },
    });
    return {
      paraResponder: abertas.map((p) => ({
        id: p.id,
        nome: p.nome,
        descricao: p.boasVindas,
        modelo: p.modelo,
        identificacao: p.identificacao,
        enviadaEm: p.publicadaEm?.toISOString() ?? null,
        encerraEm: p.encerraEm?.toISOString() ?? null,
        perguntas: tempoDaPesquisaNoPortal(p.modelo, p.secoes).perguntas,
        minutosEstimados: tempoDaPesquisaNoPortal(p.modelo, p.secoes).minutos,
      })),
      respondidas: respondidas.map((r) => ({
        id: r.pesquisa.id,
        nome: r.pesquisa.nome,
        modelo: r.pesquisa.modelo,
        identificacao: r.pesquisa.identificacao,
        respondidaEm: r.respondeuEm ? diaDe(r.respondeuEm) : null,
      })),
    };
  }

  /**
   * Abre a pesquisa para responder sem pedir CPF e nascimento de novo: a
   * sessão do Portal já identifica a pessoa, então o passe (o mesmo do link
   * público: 2 horas, uso único, só o hash gravado) sai daqui. Na anônima,
   * só o link — nada liga a pessoa à resposta.
   */
  async abrirPesquisa(alvo: AlvoDoPortal, pesquisaId: string) {
    const participante = await this.prisma.pesquisaParticipante.findFirst({
      where: {
        pesquisaId,
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        pesquisa: { excluidaEm: null, publicadaEm: { not: null } },
      },
      select: {
        id: true,
        respondeuEm: true,
        colaborador: { select: { nome: true } },
        pesquisa: {
          select: {
            token: true,
            identificacao: true,
            status: true,
            encerraEm: true,
          },
        },
      },
    });
    if (!participante) throw new NotFoundException();
    const p = participante.pesquisa;
    if (motivoIndisponivel(p.status, p.encerraEm, new Date()) !== null) {
      throw new RecusaDoPortalException("pesquisa_indisponivel");
    }
    if (p.identificacao === "anonima") {
      return { token: p.token, passe: null, primeiroNome: null };
    }
    if (participante.respondeuEm !== null) {
      throw new RecusaDoPortalException("pesquisa_indisponivel");
    }
    const passe = randomBytes(32).toString("base64url");
    await this.prisma.pesquisaPasse.create({
      data: {
        pesquisaId,
        participanteId: participante.id,
        hash: createHash("sha256").update(passe, "utf8").digest("hex"),
        expiraEm: new Date(Date.now() + VALIDADE_DO_PASSE_MS),
      },
    });
    return {
      token: p.token,
      passe,
      primeiroNome: participante.colaborador.nome.trim().split(/\s+/)[0] ?? "",
    };
  }

  // ------------------------------------------------------------ desenvolvimento

  /**
   * PDI e 1:1, só leitura e só o que a pessoa vê (D5, D7): sem a nota
   * privada da 1:1 nem a da conversa do PDI; PDI em rascunho, cancelado ou
   * arquivado não aparece.
   */
  async desenvolvimento(alvo: AlvoDoPortal) {
    const [pdis, reunioes] = await Promise.all([
      this.prisma.pdi.findMany({
        where: {
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          estado: { in: ["em_andamento", "pausado", "concluido"] },
          arquivadoEm: null,
        },
        orderBy: [{ ativadoEm: "desc" }],
        select: {
          id: true,
          titulo: true,
          descricao: true,
          foco: true,
          inicio: true,
          fim: true,
          estado: true,
          concluidoEm: true,
          gestorResponsavel: { select: { nome: true } },
          categorias: {
            orderBy: { ordem: "asc" },
            select: {
              id: true,
              nome: true,
              pontos: {
                orderBy: { ordem: "asc" },
                select: {
                  id: true,
                  titulo: true,
                  descricao: true,
                  prazo: true,
                  resultado: true,
                  entregaveis: {
                    orderBy: { ordem: "asc" },
                    select: {
                      id: true,
                      titulo: true,
                      estado: true,
                      peso: true,
                    },
                  },
                },
              },
            },
          },
          conversas: {
            orderBy: [{ realizadaEm: "desc" }, { dataPrevista: "desc" }],
            select: {
              id: true,
              dataPrevista: true,
              realizadaEm: true,
              andamento: true,
              texto: true,
            },
          },
        },
      }),
      this.prisma.reuniao1a1.findMany({
        where: { colaboradorId: alvo.colaboradorId, empresaId: alvo.empresaId },
        orderBy: { data: "desc" },
        take: 50,
        select: {
          id: true,
          data: true,
          horario: true,
          comentarios: true,
          gestor: { select: { nome: true } },
          entregaveis: {
            orderBy: { ordem: "asc" },
            select: {
              id: true,
              titulo: true,
              responsavel: true,
              prazo: true,
              concluidoEm: true,
            },
          },
        },
      }),
    ]);
    const dia = (d: Date | null) => (d ? diaDe(d) : null);
    return {
      pdis: pdis.map((p) => ({
        id: p.id,
        titulo: p.titulo,
        descricao: p.descricao,
        foco: p.foco,
        inicio: dia(p.inicio),
        fim: dia(p.fim),
        estado: p.estado,
        concluidoEm: p.concluidoEm?.toISOString() ?? null,
        gestor: p.gestorResponsavel?.nome ?? null,
        categorias: p.categorias.map((c) => ({
          id: c.id,
          nome: c.nome,
          pontos: c.pontos.map((pt) => ({
            id: pt.id,
            titulo: pt.titulo,
            descricao: pt.descricao,
            prazo: dia(pt.prazo),
            resultado: pt.resultado,
            entregaveis: pt.entregaveis,
          })),
        })),
        conversas: p.conversas.map((c) => ({
          id: c.id,
          dataPrevista: dia(c.dataPrevista),
          realizadaEm: dia(c.realizadaEm),
          andamento: c.andamento,
          texto: c.texto,
        })),
      })),
      reunioes: reunioes.map((r) => ({
        id: r.id,
        data: diaDe(r.data),
        horario: r.horario,
        gestor: r.gestor?.nome ?? null,
        comentarios: r.comentarios,
        entregaveis: r.entregaveis.map((e) => ({
          id: e.id,
          titulo: e.titulo,
          responsavel: e.responsavel,
          prazo: dia(e.prazo),
          concluido: e.concluidoEm !== null,
        })),
      })),
    };
  }

  // ------------------------------------------------------------ solicitações

  /** As solicitações da Central ligadas ao próprio vínculo (só leitura). */
  async solicitacoesDaCentral(alvo: AlvoDoPortal) {
    const linhas = await this.prisma.solicitacaoPessoa.findMany({
      where: {
        empresaId: alvo.empresaId,
        vinculo: { colaboradorId: alvo.colaboradorId },
      },
      orderBy: { criadoEm: "desc" },
      take: 50,
      select: {
        id: true,
        tipo: true,
        situacao: true,
        criadoEm: true,
        enviadaEm: true,
      },
    });
    return linhas.map((l) => ({
      id: l.id,
      tipo: l.tipo,
      situacao: l.situacao,
      criadaEm: l.criadoEm.toISOString(),
    }));
  }

  // ------------------------------------------------------------ senha

  /**
   * D8 — "Alterar senha": confere a atual, aplica as regras do Portal e
   * encerra as OUTRAS sessões (esta continua).
   */
  async alterarSenha(
    alvo: AlvoDoPortal,
    sessaoId: string,
    senhaAtual: string,
    novaSenha: string,
    ctx: Contexto,
  ): Promise<void> {
    const conta = await this.prisma.accessUser.findUniqueOrThrow({
      where: { id: alvo.userId },
      select: { passwordHash: true },
    });
    if (!(await this.hash.verify(conta.passwordHash, senhaAtual))) {
      throw new RecusaDoPortalException("senha_atual_incorreta");
    }
    // T243 — a regra única, e diferente da atual.
    exigirSenhaValida(novaSenha, { atual: senhaAtual });
    const passwordHash = await this.hash.hash(novaSenha);
    await this.prisma.$transaction(async (tx) => {
      await tx.accessUser.update({
        where: { id: alvo.userId },
        data: { passwordHash },
      });
      await this.sessoes.revokeAllForUser(
        alvo.userId,
        "password_changed",
        sessaoId,
        tx,
      );
      await this.auditService.record(
        {
          actorType: "user",
          actorUserId: ctx.actor.id,
          actorRole: ctx.actor.role,
          companyId: alvo.empresaId,
          action: "portal_senha_alterada",
          resource: "access_user",
          resourceId: alvo.userId,
          ip: ctx.metadata.ip,
          userAgent: ctx.metadata.userAgent,
          result: "success",
          requestId: ctx.metadata.requestId,
        },
        tx,
      );
    });
  }
}

/** T225 — o dia civil de São Paulo (UTC−3) de um instante ISO. */
function diaEmSaoPaulo(iso: string): string {
  return new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}
