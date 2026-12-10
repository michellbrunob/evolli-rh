import { randomUUID } from "node:crypto";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { AuditAction, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import {
  CamposRecusadosException,
  ConflitoDoPdiException,
  RecusaDeNegocioException,
  type CampoPublico,
  type ErroDeCampo,
  type MotivoDoCampo,
} from "../common/erros/recusa-por-campo";
import { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import type {
  PessoasAuditContext,
  ResultadoPaginado,
} from "../pessoas/pessoas.types";
import {
  dataDoDia,
  diaDe,
  hojeEmSaoPaulo,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import { feriadosLocais } from "../pesquisas/modelos/pessoas-ativas";
import {
  ativosDaEmpresa,
  lotacoesVigentes,
} from "../pesquisas/pessoas-da-pesquisa";
import {
  AUTOR_DA_VERSAO,
  nomeDeQuemEnviou,
} from "../pessoas/documentos-colaborador/documento-colaborador.projecao";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../pessoas/documentos-colaborador/armazenamento-de-documentos";
import type { ArmazenamentoDeObjetos } from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import { PdiAcessoService, type AcessoAoPdi } from "./pdi-acesso.service";
import { nomeDoArquivo, pdfDosPdis } from "./pdf-desenvolvimento";
import {
  acoesDoAtor,
  detalharPdi,
  pontosNaOrdem,
  resumirPdi,
  resumoPorCategoria,
  type PdiCarregado,
  type PdiDetalhe,
  type ResumoDoPdi,
} from "./projecao-pdi";
import {
  acaoPermitida,
  conferirLinha,
  conferirPlano,
  conferirTextoRico,
  datasDasConversas,
  primeiraConversaSugerida,
  diaValido,
  idsDesconhecidos,
  lembretesDaConversa,
  pendenciasParaAtivar,
  planoDoProximoPdi,
  tituloDoProximoPdi,
  fimPelaDuracao,
  prazoRelativo,
  proximoEstadoDoEntregavel,
  type AcaoEntregavel,
  type AcaoPdi,
  type PlanoConferido,
} from "./regras-pdi";
import { planoComPrazos, planoDoModelo } from "./modelos-pdi.regras";
import { LIMITES_PDI, type CadenciaPdi, type GrupoDeEvento } from "./pdi.tipos";
import type { MotivoDeCancelamento } from "./pdi.tipos";
import {
  estadoDaLista,
  facetasDaLista,
  filtrarDaLista,
  textoDoCancelamento,
  type ConsultaDaLista,
  type LinhaDeEntregavelExportada,
  type LinhaDePontoExportada,
} from "./lista-pdi";
import { cargosVigentes } from "./cargo-vigente";
import { PdiAvisosService } from "./pdi-avisos.service";
import { PdiModelosService } from "./pdi-modelos.service";
import { cancelarPdi } from "./desligamento-pdi";

type Db = Prisma.TransactionClient;

/** P3-11: o evento que marca a cópia (origem "cópia de <PDI>"). */
const EVENTO_DA_COPIA = {
  where: { tipo: "pdi_duplicado" },
  orderBy: { criadoEm: "asc" },
  take: 1,
  select: { alvoId: true, alvoTitulo: true },
} satisfies Prisma.Pdi$eventosArgs;

export const INCLUIR_PDI = {
  colaborador: { select: { id: true, nome: true } },
  gestorResponsavel: { select: { id: true, nome: true } },
  cargoAlvo: { select: { id: true, nome: true } },
  categorias: {
    orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: { id: true, chave: true, nome: true, ordem: true },
  },
  pontos: {
    orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: {
      id: true,
      categoriaId: true,
      titulo: true,
      descricao: true,
      prazo: true,
      prazoRelativoMes: true,
      ordem: true,
      resultado: true,
    },
  },
  entregaveis: {
    orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: {
      id: true,
      pontoId: true,
      titulo: true,
      peso: true,
      pesoManual: true,
      estado: true,
      ordem: true,
      entregueEm: true,
      concluidoEm: true,
      concluidoPorId: true,
      _count: { select: { comentarios: true } },
      comentarios: {
        where: { pedidoAjuste: true },
        orderBy: { criadoEm: "desc" },
        take: 1,
        select: { criadoEm: true },
      },
    },
  },
  anexos: {
    where: { removidoEm: null },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: {
      id: true,
      pontoId: true,
      tipo: true,
      nome: true,
      url: true,
      formato: true,
      tamanhoBytes: true,
      criadoEm: true,
      enviadoPorId: true,
    },
  },
  conversas: {
    select: {
      id: true,
      origem: true,
      dataPrevista: true,
      realizadaEm: true,
      andamento: true,
      modo: true,
      texto: true,
      itens: true,
      notaPrivada: true,
      registradaPorId: true,
      registradaEm: true,
      criadoEm: true,
    },
  },
  proximos: { orderBy: { criadoEm: "asc" }, select: { id: true } },
  eventos: EVENTO_DA_COPIA,
} satisfies Prisma.PdiInclude;

/** O que o resumo (lista, aba e histórico) precisa. */
const INCLUIR_RESUMO = {
  colaborador: { select: { id: true, nome: true } },
  gestorResponsavel: { select: { id: true, nome: true } },
  cargoAlvo: { select: { id: true, nome: true } },
  categorias: { select: { id: true, chave: true, nome: true, ordem: true } },
  pontos: {
    select: {
      id: true,
      categoriaId: true,
      titulo: true,
      prazo: true,
      ordem: true,
      resultado: true,
    },
  },
  entregaveis: {
    select: {
      id: true,
      pontoId: true,
      peso: true,
      estado: true,
      titulo: true,
      ordem: true,
      concluidoEm: true,
    },
  },
  conversas: {
    select: { id: true, dataPrevista: true, realizadaEm: true, criadoEm: true },
  },
  eventos: EVENTO_DA_COPIA,
} satisfies Prisma.PdiInclude;

type LinhaPdi = Prisma.PdiGetPayload<{ include: typeof INCLUIR_PDI }>;

export interface EventoNovo {
  tipo: string;
  grupo: GrupoDeEvento;
  de?: string | null;
  para?: string | null;
  alvoId?: string | null;
  alvoTitulo?: string | null;
  texto?: string | null;
}

const recusar = (erros: ErroDeCampo[]): never => {
  throw new CamposRecusadosException(erros);
};
const erro = (campo: CampoPublico, motivo: MotivoDoCampo): ErroDeCampo => ({
  campo,
  motivo,
});
const DIA_OU_NULO = (d: Date | null): Dia | null => (d ? diaDe(d) : null);

/**
 * T218 — o PDI: criar (rascunho, do zero, de modelo ou duplicado), dados,
 * plano (categorias, pontos e entregáveis com pesos), transições (ativar,
 * pausar, retomar, concluir com o próximo PDI, cancelar, arquivar, excluir
 * rascunho), condução (entregáveis, comentários, conversas), a linha do
 * tempo, a aba da ficha e a lista do módulo com indicadores.
 *
 * Toda mutação: na transação, com a linha do PDI travada, o evento da linha
 * do tempo e o evento de auditoria (só ids — nunca título, plano, texto ou
 * nota privada).
 */
@Injectable()
export class PdiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: PessoasAuditoriaService,
    private readonly acessos: PdiAcessoService,
    private readonly modelos: PdiModelosService,
    @Inject(ARMAZENAMENTO_DE_DOCUMENTOS)
    private readonly armazenamento: ArmazenamentoDeObjetos,
    /** T226 — D9: ativação, conferência e remarcação por e-mail. */
    private readonly avisos: PdiAvisosService,
  ) {}

  hoje(): Dia {
    return hojeEmSaoPaulo();
  }

  // -------------------------------------------------------------------------
  // Carga e alcance

  /** O PDI da empresa que o ator alcança — senão 404 (e a trilha `denied`). */
  async pdiVisivel(
    db: Db,
    id: string,
    acesso: AcessoAoPdi,
    ctx: PessoasAuditContext,
    travar = false,
  ): Promise<LinhaPdi> {
    if (travar) {
      await db.$queryRaw`SELECT id FROM pdi WHERE id = ${id}::text FOR UPDATE`;
    }
    const pdi = await db.pdi.findFirst({
      where: { id, empresaId: acesso.empresaId },
      include: INCLUIR_PDI,
    });
    if (!pdi || !this.acessos.alcanca(acesso, pdi)) {
      return this.auditoria.negarAcesso(ctx, "pdi", id, acesso.empresaId);
    }
    return pdi;
  }

  /** Pessoa com vínculo ativo na empresa e sem desativação vigente. */
  async colaboradorAtivo(
    db: Db,
    colaboradorId: string,
    empresaId: string,
  ): Promise<boolean> {
    const v = await db.vinculoFuncional.findFirst({
      where: {
        colaboradorId,
        empresaId,
        situacao: "ativo",
        colaborador: semDesativacaoVigente(empresaId),
      },
      select: { id: true },
    });
    return v !== null;
  }

  private async nomesDasContas(
    ids: readonly (string | null)[],
  ): Promise<Map<string, string | null>> {
    const unicos = [...new Set(ids.filter((i): i is string => !!i))];
    if (unicos.length === 0) return new Map();
    const contas = await this.prisma.accessUser.findMany({
      where: { id: { in: unicos } },
      select: { id: true, ...AUTOR_DA_VERSAO.select },
    });
    return new Map(contas.map((c) => [c.id, nomeDeQuemEnviou(c)]));
  }

  async projetar(pdi: LinhaPdi, acesso: AcessoAoPdi): Promise<PdiDetalhe> {
    const [ativo, nomes, cargos] = await Promise.all([
      this.colaboradorAtivo(this.prisma, pdi.colaboradorId, acesso.empresaId),
      this.nomesDasContas([
        pdi.criadoPorId,
        pdi.concluidoPorId,
        pdi.canceladoPorId,
        pdi.arquivadoPorId,
        ...pdi.entregaveis.map((e) => e.concluidoPorId),
        ...pdi.anexos.map((a) => a.enviadoPorId),
        ...pdi.conversas.map((c) => c.registradaPorId),
      ]),
      cargosVigentes(this.prisma, acesso.empresaId, [pdi.colaboradorId]),
    ]);
    return detalharPdi(pdi as unknown as PdiCarregado, {
      hoje: this.hoje(),
      permissoes: acesso.permissoes,
      somenteLeitura: !ativo,
      nomes,
      cargoAtual: cargos.get(pdi.colaboradorId) ?? null,
    });
  }

  /**
   * T222 — o PDF de um ou mais PDIs (um por página). Cada id passa pelo
   * mesmo alcance da página (o gestor, só o time; fora dele, 404). Nunca a
   * nota privada.
   */
  async pdf(
    ids: readonly string[],
    ctx: PessoasAuditContext,
    /** T242 (R-227) — o PDF de um PDI ou o dos selecionados, na trilha. */
    origem: "pdi_pdf" | "pdis_pdf" = "pdis_pdf",
  ): Promise<{ nome: string; bytes: Uint8Array }> {
    const acesso = await this.acessos.acesso(ctx);
    const detalhes: PdiDetalhe[] = [];
    for (const id of [...new Set(ids)])
      detalhes.push(await this.detalhe(id, ctx));
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: acesso.empresaId },
      select: { nome: true },
    });
    const bytes = pdfDosPdis(
      empresa?.nome ?? "Evolli",
      detalhes.map((d) => ({
        titulo: d.titulo,
        estado: d.estado,
        colaborador: d.colaborador,
        gestorResponsavel: d.gestorResponsavel,
        inicio: d.inicio,
        fim: d.fim,
        progresso: d.progresso,
        descricao: d.descricao,
        categorias: d.categorias,
        // Só o que pode sair: sem a nota privada.
        conversas: d.conversas.map((c) => ({
          numero: c.numero,
          situacao: c.situacao,
          data: c.data,
          andamento: c.andamento,
          texto: c.texto,
        })),
      })),
    );
    // T242 (R-227) — toda exportação vai para a trilha, um evento por PDI.
    for (const d of detalhes) {
      await this.auditoria.registrarLeitura(
        ctx,
        "exportacao_registrada",
        `exportacao_${origem}`,
        d.id,
        acesso.empresaId,
      );
    }
    const unico = detalhes.length === 1 ? detalhes[0]! : null;
    return {
      nome: unico
        ? nomeDoArquivo(`pdi ${unico.colaborador.nome}`)
        : "pdis-selecionados.pdf",
      bytes,
    };
  }

  async detalhe(id: string, ctx: PessoasAuditContext): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    const pdi = await this.pdiVisivel(this.prisma, id, acesso, ctx);
    return this.projetar(pdi, acesso);
  }

  /**
   * A ação cabe no estado (senão 409 `pdi_estado_nao_permite`) e a pessoa
   * não foi desligada (senão 409 `pdi_somente_leitura`, D4) — arquivar e
   * excluir o rascunho continuam possíveis.
   */
  async garantirAcao(db: Db, pdi: LinhaPdi, acao: AcaoPdi): Promise<void> {
    if (!acaoPermitida(pdi.estado, pdi.arquivadoEm !== null, acao)) {
      throw new ConflitoDoPdiException("pdi_estado_nao_permite");
    }
    if (acao === "arquivar" || acao === "desarquivar" || acao === "excluir")
      return;
    if (!(await this.colaboradorAtivo(db, pdi.colaboradorId, pdi.empresaId))) {
      throw new ConflitoDoPdiException("pdi_somente_leitura");
    }
  }

  // -------------------------------------------------------------------------
  // Eventos e auditoria

  async registrarEvento(
    tx: Db,
    pdi: { id: string; empresaId: string },
    ev: EventoNovo,
    autorId: string | null,
  ): Promise<void> {
    await tx.pdiEvento.create({
      data: {
        pdiId: pdi.id,
        empresaId: pdi.empresaId,
        tipo: ev.tipo,
        grupo: ev.grupo,
        de: ev.de ?? null,
        para: ev.para ?? null,
        alvoId: ev.alvoId ?? null,
        alvoTitulo: ev.alvoTitulo ? ev.alvoTitulo.slice(0, 200) : null,
        texto: ev.texto ? ev.texto.slice(0, 2000) : null,
        autorId,
      },
    });
  }

  private async auditar(
    tx: Db,
    ctx: PessoasAuditContext,
    acao: AuditAction,
    pdiId: string,
    empresaId: string,
  ): Promise<void> {
    await this.auditoria.registrarMutacao(
      tx,
      ctx,
      acao,
      "pdi",
      pdiId,
      empresaId,
    );
  }

  // -------------------------------------------------------------------------
  // Dados

  /** Gestor responsável: pessoa com vínculo ativo na empresa. */
  private async conferirGestor(
    db: Db,
    gestorId: string,
    empresaId: string,
  ): Promise<boolean> {
    return this.colaboradorAtivo(db, gestorId, empresaId);
  }

  /** O gestor direto do cadastro (contrato do vínculo ativo), se ativo. */
  private async gestorDireto(
    db: Db,
    colaboradorId: string,
    empresaId: string,
  ): Promise<string | null> {
    const v = await db.vinculoFuncional.findFirst({
      where: { colaboradorId, empresaId, situacao: "ativo" },
      select: { id: true },
    });
    if (!v) return null;
    const c = await db.contratoVinculo.findFirst({
      where: { vinculoId: v.id, empresaId },
      select: { gestorDiretoColaboradorId: true },
    });
    const g = c?.gestorDiretoColaboradorId ?? null;
    if (!g || g === colaboradorId) return null;
    return (await this.colaboradorAtivo(db, g, empresaId)) ? g : null;
  }

  /**
   * Confere os dados informados (só os presentes no corpo) e devolve o que
   * gravar. Datas no passado aceitas (D8).
   */
  private async conferirDados(
    db: Db,
    dto: Record<string, unknown>,
    empresaId: string,
    erros: ErroDeCampo[],
  ): Promise<Prisma.PdiUncheckedUpdateInput> {
    const d: Prisma.PdiUncheckedUpdateInput = {};
    const tem = (k: string) =>
      Object.prototype.hasOwnProperty.call(dto, k) && dto[k] !== undefined;
    if (tem("titulo")) {
      const t = conferirLinha(dto.titulo, LIMITES_PDI.titulo, false);
      if (!t.ok) erros.push(erro("titulo", t.motivo));
      else d.titulo = t.valor;
    }
    if (tem("descricao")) {
      const t = conferirTextoRico(dto.descricao, LIMITES_PDI.descricao);
      if (!t.ok) erros.push(erro("descricao", t.motivo));
      else d.descricao = t.valor;
    }
    if (tem("foco"))
      d.foco = (dto.foco as Prisma.PdiUncheckedUpdateInput["foco"]) ?? null;
    if (tem("cadencia")) {
      d.cadencia =
        (dto.cadencia as Prisma.PdiUncheckedUpdateInput["cadencia"]) ?? null;
    }
    for (const campo of ["inicio", "fim", "primeiraConversa"] as const) {
      if (!tem(campo)) continue;
      const v = dto[campo];
      if (v === null) d[campo] = null;
      else if (!diaValido(v)) erros.push(erro(campo, "invalido"));
      else d[campo] = dataDoDia(v);
    }
    if (tem("cargoAlvoId")) {
      const id = dto.cargoAlvoId as string | null;
      if (id === null) d.cargoAlvoId = null;
      else {
        const cargo = await db.cargo.findFirst({
          where: { id, empresaId, status: "ativo" },
          select: { id: true },
        });
        if (!cargo) erros.push(erro("cargoAlvoId", "indisponivel"));
        else d.cargoAlvoId = id;
      }
    }
    if (tem("gestorResponsavelId")) {
      const id = dto.gestorResponsavelId as string | null;
      if (id === null) d.gestorResponsavelId = null;
      else if (!(await this.conferirGestor(db, id, empresaId))) {
        erros.push(erro("gestorResponsavelId", "indisponivel"));
      } else d.gestorResponsavelId = id;
    }
    if (tem("lembretes")) {
      const l = dto.lembretes as {
        gestor: boolean;
        colaborador: boolean;
        rh: boolean;
      };
      d.lembreteGestor = l.gestor;
      d.lembreteColaborador = l.colaborador;
      d.lembreteRh = l.rh;
    }
    return d;
  }

  /**
   * P2-02: a 1ª conversa que estava na sugerida pela cadência (não escolhida
   * à mão) acompanha a troca de início, fim ou cadência quando o pedido não
   * manda outra.
   */
  private acompanharPrimeiraSugerida(
    pdi: {
      inicio: Date | null;
      fim: Date | null;
      cadencia: CadenciaPdi | null;
      primeiraConversa: Date | null;
    },
    dados: Prisma.PdiUncheckedUpdateInput,
    dto: Record<string, unknown>,
  ): void {
    if (dto.primeiraConversa !== undefined) return;
    const antes = {
      inicio: DIA_OU_NULO(pdi.inicio),
      fim: DIA_OU_NULO(pdi.fim),
      cadencia: pdi.cadencia,
    };
    const depois = {
      inicio:
        dados.inicio !== undefined
          ? DIA_OU_NULO(dados.inicio as Date | null)
          : antes.inicio,
      fim:
        dados.fim !== undefined
          ? DIA_OU_NULO(dados.fim as Date | null)
          : antes.fim,
      cadencia:
        dados.cadencia !== undefined
          ? (dados.cadencia as CadenciaPdi | null)
          : antes.cadencia,
    };
    if (
      depois.inicio === antes.inicio &&
      depois.fim === antes.fim &&
      depois.cadencia === antes.cadencia
    )
      return;
    const primeira = DIA_OU_NULO(pdi.primeiraConversa);
    const sugeridaAntes =
      antes.inicio && antes.fim && antes.cadencia
        ? primeiraConversaSugerida(antes.inicio, antes.fim, antes.cadencia)
        : null;
    if (primeira !== null && primeira !== sugeridaAntes) return;
    if (!depois.inicio || !depois.fim || !depois.cadencia) return;
    if (depois.fim <= depois.inicio) return;
    const sugerida = primeiraConversaSugerida(
      depois.inicio,
      depois.fim,
      depois.cadencia,
    );
    if (sugerida) dados.primeiraConversa = dataDoDia(sugerida);
  }

  /** Coerência das datas depois de aplicar os dados (fim, 1ª conversa). */
  private coerenciaDasDatas(
    inicio: Dia | null,
    fim: Dia | null,
    primeira: Dia | null,
    erros: ErroDeCampo[],
  ): void {
    if (inicio && fim && fim <= inicio)
      erros.push(erro("fim", "fim_antes_do_inicio"));
    else if (
      inicio &&
      fim &&
      primeira &&
      (primeira < inicio || primeira > fim)
    ) {
      erros.push(erro("primeiraConversa", "fora_do_periodo"));
    }
  }

  // -------------------------------------------------------------------------
  // Criar

  async criar(
    dto: Record<string, unknown> & {
      colaboradorId: string;
      modeloId?: string;
      pdiAnteriorId?: string;
    },
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    const empresaId = acesso.empresaId;
    const id = await this.prisma.$transaction(async (tx) => {
      const vinculo = await tx.vinculoFuncional.findFirst({
        where: { colaboradorId: dto.colaboradorId, empresaId },
        select: { id: true },
      });
      if (!vinculo) recusar([erro("colaboradorId", "indisponivel")]);
      if (!(await this.colaboradorAtivo(tx, dto.colaboradorId, empresaId))) {
        throw new RecusaDeNegocioException("pdi_colaborador_inativo");
      }
      const erros: ErroDeCampo[] = [];
      const dados = await this.conferirDados(tx, dto, empresaId, erros);
      if (dados.gestorResponsavelId === dto.colaboradorId) {
        erros.push(erro("gestorResponsavelId", "invalido"));
      }
      let plano: PlanoConferido | null = null;
      let origem: { id: string; nome: string } | null = null;
      if (dto.modeloId) {
        const modelo = await this.modelos.conteudo(tx, dto.modeloId, empresaId);
        if (!modelo) erros.push(erro("modeloId", "indisponivel"));
        else {
          origem = { id: dto.modeloId, nome: modelo.nome };
          const p = conferirPlano(planoDoModelo(modelo.categorias));
          if (p.ok) plano = p.valor;
          dados.titulo ??= modelo.tituloSugerido;
          dados.descricao ??= modelo.descricao;
          dados.foco ??= modelo.foco;
          dados.cadencia ??= modelo.cadencia;
          if (dados.inicio instanceof Date && dados.fim === undefined) {
            dados.fim = dataDoDia(
              fimPelaDuracao(diaDe(dados.inicio), modelo.duracaoMeses),
            );
          }
        }
      }
      // Próximo PDI (P1-11): nasce só agora, ao avançar a etapa 1, com os
      // pontos parciais e não atingidos do anterior (concluído, da pessoa).
      let anterior: { id: string; titulo: string | null } | null = null;
      if (dto.pdiAnteriorId) {
        const a = await tx.pdi.findFirst({
          where: {
            id: dto.pdiAnteriorId,
            empresaId,
            colaboradorId: dto.colaboradorId,
            estado: "concluido",
          },
          include: INCLUIR_PDI,
        });
        if (!a) erros.push(erro("pdiAnteriorId", "indisponivel"));
        else {
          anterior = { id: a.id, titulo: a.titulo };
          const catPorId = new Map(a.categorias.map((c) => [c.id, c]));
          if (!dto.modeloId) {
            plano = planoDoProximoPdi(
              a.pontos.map((p) => ({
                categoriaChave: catPorId.get(p.categoriaId)?.chave ?? null,
                categoriaNome: catPorId.get(p.categoriaId)?.nome ?? "",
                titulo: p.titulo,
                descricao: p.descricao,
                resultado: p.resultado ?? "nao_atingido",
                entregaveis: a.entregaveis
                  .filter((e) => e.pontoId === p.id)
                  .map((e) => ({ titulo: e.titulo, estado: e.estado })),
              })),
            );
          }
          dados.titulo ??= tituloDoProximoPdi(a.titulo);
          dados.foco ??= a.foco;
          dados.cargoAlvoId ??= a.cargoAlvoId;
          dados.cadencia ??= a.cadencia;
          if (dados.gestorResponsavelId === undefined)
            dados.gestorResponsavelId = a.gestorResponsavelId;
          if (dados.lembreteGestor === undefined) {
            dados.lembreteGestor = a.lembreteGestor;
            dados.lembreteColaborador = a.lembreteColaborador;
            dados.lembreteRh = a.lembreteRh;
          }
        }
      }
      if (dto.plano !== undefined) {
        const p = conferirPlano(dto.plano);
        if (!p.ok) erros.push(...p.erros);
        else plano = p.valor;
      }
      if (erros.length > 0) recusar(erros);
      this.coerenciaDasDatas(
        DIA_OU_NULO((dados.inicio as Date | null | undefined) ?? null),
        DIA_OU_NULO((dados.fim as Date | null | undefined) ?? null),
        DIA_OU_NULO(
          (dados.primeiraConversa as Date | null | undefined) ?? null,
        ),
        erros,
      );
      if (erros.length > 0) recusar(erros);
      if (dados.gestorResponsavelId === undefined) {
        dados.gestorResponsavelId = await this.gestorDireto(
          tx,
          dto.colaboradorId,
          empresaId,
        );
      }
      const criado = await tx.pdi.create({
        data: {
          ...(dados as Prisma.PdiUncheckedCreateInput),
          empresaId,
          colaboradorId: dto.colaboradorId,
          criadoPorId: ctx.actor.id,
          modeloOrigemId: origem?.id ?? null,
          modeloOrigemNome: origem?.nome ?? null,
          pdiAnteriorId: anterior?.id ?? null,
        },
        select: { id: true, empresaId: true, inicio: true },
      });
      await this.aplicarPlano(
        tx,
        criado,
        null,
        plano ?? vazio(),
        DIA_OU_NULO(criado.inicio),
        ctx,
        false,
      );
      await this.registrarEvento(
        tx,
        criado,
        {
          tipo: "pdi_criado",
          grupo: "pdi",
          para: "rascunho",
          texto: origem ? origem.nome : null,
          ...(anterior
            ? { alvoId: anterior.id, alvoTitulo: anterior.titulo }
            : {}),
        },
        ctx.actor.id,
      );
      if (anterior) {
        await this.registrarEvento(
          tx,
          { id: anterior.id, empresaId },
          { tipo: "proximo_pdi_criado", grupo: "pdi", alvoId: criado.id },
          ctx.actor.id,
        );
      }
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_criado",
        criado.id,
        empresaId,
      );
      return criado.id;
    });
    return this.detalhe(id, ctx);
  }

  // -------------------------------------------------------------------------
  // Alterar dados

  async alterar(
    id: string,
    dto: Record<string, unknown>,
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "editar_dados");
      const erros: ErroDeCampo[] = [];
      const dados = await this.conferirDados(tx, dto, pdi.empresaId, erros);
      if (
        dto.colaboradorId !== undefined &&
        dto.colaboradorId !== pdi.colaboradorId
      ) {
        if (pdi.estado !== "rascunho")
          erros.push(erro("colaboradorId", "nao_editavel"));
        else if (
          !(await this.colaboradorAtivo(
            tx,
            dto.colaboradorId as string,
            pdi.empresaId,
          ))
        ) {
          erros.push(erro("colaboradorId", "indisponivel"));
        } else dados.colaboradorId = dto.colaboradorId as string;
      }
      const pessoa =
        (dados.colaboradorId as string | undefined) ?? pdi.colaboradorId;
      const gestor =
        dados.gestorResponsavelId !== undefined
          ? (dados.gestorResponsavelId as string | null)
          : pdi.gestorResponsavelId;
      if (gestor !== null && gestor === pessoa) {
        erros.push(erro("gestorResponsavelId", "invalido"));
      }
      if (erros.length > 0) recusar(erros);
      this.acompanharPrimeiraSugerida(pdi, dados, dto);
      const novo = {
        inicio:
          dados.inicio !== undefined
            ? DIA_OU_NULO(dados.inicio as Date | null)
            : DIA_OU_NULO(pdi.inicio),
        fim:
          dados.fim !== undefined
            ? DIA_OU_NULO(dados.fim as Date | null)
            : DIA_OU_NULO(pdi.fim),
        primeira:
          dados.primeiraConversa !== undefined
            ? DIA_OU_NULO(dados.primeiraConversa as Date | null)
            : DIA_OU_NULO(pdi.primeiraConversa),
      };
      this.coerenciaDasDatas(novo.inicio, novo.fim, novo.primeira, erros);
      const vigente = pdi.estado !== "rascunho";
      if (
        vigente &&
        gestor !== null &&
        novo.primeira === null &&
        novo.inicio &&
        novo.fim &&
        novo.fim > novo.inicio
      ) {
        // P3-01: o PDI ativado sem gestor ganha um — a agenda nasce da
        // 1ª conversa sugerida para o período.
        const cadencia = ((dados.cadencia as CadenciaPdi | undefined) ??
          pdi.cadencia ??
          "mensal") as CadenciaPdi;
        novo.primeira = primeiraConversaSugerida(
          novo.inicio,
          novo.fim,
          cadencia,
        );
        if (novo.primeira) {
          dados.primeiraConversa = dataDoDia(novo.primeira);
          dados.cadencia = cadencia;
        }
      }
      if (vigente) {
        // Em andamento ou pausado, nada do que a ativação exige pode sumir.
        const pend = pendenciasParaAtivar({
          titulo:
            dados.titulo !== undefined
              ? (dados.titulo as string | null)
              : pdi.titulo,
          foco: (dados.foco !== undefined ? dados.foco : pdi.foco) as never,
          cargoAlvoId:
            dados.cargoAlvoId !== undefined
              ? (dados.cargoAlvoId as string | null)
              : pdi.cargoAlvoId,
          inicio: novo.inicio,
          fim: novo.fim,
          cadencia: (dados.cadencia !== undefined
            ? dados.cadencia
            : pdi.cadencia) as never,
          primeiraConversa: novo.primeira,
          semGestor: gestor === null,
          pontos: [{ prazo: "x", entregaveis: 1 }],
        });
        for (const p of pend) {
          if (!erros.some((e) => e.campo === p.campo))
            erros.push(erro(p.campo as CampoPublico, p.motivo));
        }
      }
      if (erros.length > 0) recusar(erros);
      await tx.pdi.update({ where: { id: pdi.id }, data: dados });
      // O início mudou: os prazos relativos (de modelo) acompanham.
      if (
        dados.inicio !== undefined &&
        novo.inicio !== DIA_OU_NULO(pdi.inicio)
      ) {
        for (const p of pdi.pontos.filter((x) => x.prazoRelativoMes !== null)) {
          await tx.pdiPonto.update({
            where: { id: p.id },
            data: {
              prazo: novo.inicio
                ? dataDoDia(prazoRelativo(novo.inicio, p.prazoRelativoMes!))
                : null,
            },
          });
        }
      }
      const mudouAgenda =
        // P3-01: ganhar ou perder o gestor liga ou desliga a agenda.
        (gestor === null) !== (pdi.gestorResponsavelId === null) ||
        novo.inicio !== DIA_OU_NULO(pdi.inicio) ||
        novo.fim !== DIA_OU_NULO(pdi.fim) ||
        novo.primeira !== DIA_OU_NULO(pdi.primeiraConversa) ||
        (dados.cadencia !== undefined && dados.cadencia !== pdi.cadencia);
      const mudouLembretes =
        dados.lembreteGestor !== undefined &&
        (dados.lembreteGestor !== pdi.lembreteGestor ||
          dados.lembreteColaborador !== pdi.lembreteColaborador ||
          dados.lembreteRh !== pdi.lembreteRh);
      if (vigente && mudouAgenda) await this.regerarAgenda(tx, pdi.id);
      else if (vigente && mudouLembretes)
        await this.regerarLembretes(tx, pdi.id);
      if (
        dados.gestorResponsavelId !== undefined &&
        dados.gestorResponsavelId !== pdi.gestorResponsavelId
      ) {
        const novoGestor = dados.gestorResponsavelId
          ? await tx.colaborador.findUnique({
              where: { id: dados.gestorResponsavelId as string },
              select: { nome: true },
            })
          : null;
        await this.registrarEvento(
          tx,
          pdi,
          {
            tipo: "gestor_trocado",
            grupo: "pdi",
            de: pdi.gestorResponsavel?.nome.slice(0, 40) ?? null,
            para: novoGestor?.nome.slice(0, 40) ?? null,
          },
          ctx.actor.id,
        );
      }
      if (vigente && mudouAgenda) {
        await this.registrarEvento(
          tx,
          pdi,
          {
            tipo: "periodo_alterado",
            grupo: "pdi",
            de: periodo(pdi.inicio, pdi.fim),
            para: `${novo.inicio ?? ""}..${novo.fim ?? ""}`,
          },
          ctx.actor.id,
        );
      }
      if (vigente) {
        await this.registrarEvento(
          tx,
          pdi,
          { tipo: "dados_alterados", grupo: "pdi" },
          ctx.actor.id,
        );
      }
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_alterado",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  // -------------------------------------------------------------------------
  // Plano

  async gravarPlano(
    id: string,
    bruto: unknown,
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    const chaves: string[] = [];
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "editar_plano");
      const r = conferirPlano(bruto);
      if (!r.ok) recusar(r.erros);
      const plano = (r as { valor: PlanoConferido }).valor;
      const desconhecidos = idsDesconhecidos(bruto, {
        categoriasProprias: new Set(
          pdi.categorias.filter((c) => c.chave === null).map((c) => c.id),
        ),
        pontos: new Set(pdi.pontos.map((p) => p.id)),
        entregaveis: new Map(pdi.entregaveis.map((e) => [e.id, e.pontoId])),
      });
      if (desconhecidos.length > 0) recusar(desconhecidos);
      if (pdi.estado !== "rascunho") {
        // P3-04: em andamento, o plano não fica vazio; o prazo é opcional.
        const pontos = plano.categorias.flatMap((c) => c.pontos);
        if (pontos.length === 0) recusar([erro("plano", "sem_pontos")]);
      }
      chaves.push(
        ...(await this.aplicarPlano(
          tx,
          pdi,
          pdi,
          plano,
          DIA_OU_NULO(pdi.inicio),
          ctx,
          pdi.estado !== "rascunho",
        )),
      );
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_alterado",
        pdi.id,
        pdi.empresaId,
      );
    });
    await this.apagarObjetos(chaves);
    return this.detalhe(id, ctx);
  }

  /**
   * Grava o plano por diferença: o que tem id é atualizado (o entregável
   * mantém estado e comentários), o que não tem é criado e o que sumiu é
   * removido (com os anexos — as chaves dos arquivos voltam para apagar
   * depois da transação). Prazos relativos viram datas pelo início.
   */
  private async aplicarPlano(
    tx: Db,
    pdi: { id: string; empresaId: string },
    atual: LinhaPdi | null,
    planoBruto: PlanoConferido,
    inicio: Dia | null,
    ctx: PessoasAuditContext,
    comEventos: boolean,
  ): Promise<string[]> {
    const plano = planoComPrazos(planoBruto, inicio);
    const base = { pdiId: pdi.id, empresaId: pdi.empresaId };
    const categoriasAtuais = atual?.categorias ?? [];
    const pontosAtuais = atual?.pontos ?? [];
    const entregaveisAtuais = atual?.entregaveis ?? [];
    const idsCategoria: string[] = [];
    for (const [ordem, c] of plano.categorias.entries()) {
      const existente =
        c.chave !== null
          ? categoriasAtuais.find((x) => x.chave === c.chave)
          : categoriasAtuais.find((x) => x.id === c.id);
      if (existente) {
        await tx.pdiCategoria.update({
          where: { id: existente.id },
          data: { nome: c.nome, ordem },
        });
        idsCategoria.push(existente.id);
      } else {
        const nova = await tx.pdiCategoria.create({
          data: { ...base, chave: c.chave, nome: c.nome, ordem },
          select: { id: true },
        });
        idsCategoria.push(nova.id);
      }
    }
    const pontosMantidos = new Set<string>();
    const entregaveisMantidos = new Set<string>();
    for (const [ci, c] of plano.categorias.entries()) {
      for (const [ordem, p] of c.pontos.entries()) {
        const dados = {
          categoriaId: idsCategoria[ci]!,
          titulo: p.titulo,
          descricao: p.descricao,
          prazo: p.prazo ? dataDoDia(p.prazo) : null,
          prazoRelativoMes: p.prazoRelativoMes,
          ordem,
        };
        let pontoId: string;
        if (p.id) {
          await tx.pdiPonto.update({ where: { id: p.id }, data: dados });
          pontoId = p.id;
        } else {
          const novo = await tx.pdiPonto.create({
            data: { ...base, ...dados },
            select: { id: true },
          });
          pontoId = novo.id;
          if (comEventos) {
            await this.registrarEvento(
              tx,
              pdi,
              {
                tipo: "ponto_adicionado",
                grupo: "pdi",
                alvoId: pontoId,
                alvoTitulo: p.titulo,
              },
              ctx.actor.id,
            );
          }
        }
        pontosMantidos.add(pontoId);
        for (const [eo, e] of p.entregaveis.entries()) {
          const de = {
            titulo: e.titulo,
            peso: e.peso,
            pesoManual: e.pesoManual,
            ordem: eo,
          };
          if (e.id) {
            await tx.pdiEntregavel.update({ where: { id: e.id }, data: de });
            entregaveisMantidos.add(e.id);
          } else {
            const novo = await tx.pdiEntregavel.create({
              data: { ...base, pontoId, ...de },
              select: { id: true },
            });
            entregaveisMantidos.add(novo.id);
            if (comEventos && p.id) {
              await this.registrarEvento(
                tx,
                pdi,
                {
                  tipo: "entregavel_adicionado",
                  grupo: "entregaveis",
                  alvoId: novo.id,
                  alvoTitulo: e.titulo,
                },
                ctx.actor.id,
              );
            }
          }
        }
      }
    }
    const pontosRemovidos = pontosAtuais.filter(
      (p) => !pontosMantidos.has(p.id),
    );
    const entregaveisRemovidos = entregaveisAtuais.filter(
      (e) => !entregaveisMantidos.has(e.id) && pontosMantidos.has(e.pontoId),
    );
    const chaves: string[] = [];
    if (pontosRemovidos.length > 0) {
      const anexos = await tx.pdiAnexo.findMany({
        where: {
          pdiId: pdi.id,
          pontoId: { in: pontosRemovidos.map((p) => p.id) },
          chave: { not: null },
        },
        select: { chave: true },
      });
      chaves.push(...anexos.map((a) => a.chave!));
    }
    for (const e of entregaveisRemovidos) {
      await tx.pdiEntregavel.delete({ where: { id: e.id } });
      if (comEventos) {
        await this.registrarEvento(
          tx,
          pdi,
          {
            tipo: "entregavel_removido",
            grupo: "entregaveis",
            alvoId: e.id,
            alvoTitulo: e.titulo,
          },
          ctx.actor.id,
        );
      }
    }
    for (const p of pontosRemovidos) {
      await tx.pdiPonto.delete({ where: { id: p.id } });
      if (comEventos) {
        await this.registrarEvento(
          tx,
          pdi,
          {
            tipo: "ponto_removido",
            grupo: "pdi",
            alvoId: p.id,
            alvoTitulo: p.titulo,
          },
          ctx.actor.id,
        );
      }
    }
    const categoriasRemovidas = categoriasAtuais.filter(
      (c) => !idsCategoria.includes(c.id),
    );
    if (categoriasRemovidas.length > 0) {
      await tx.pdiCategoria.deleteMany({
        where: { id: { in: categoriasRemovidas.map((c) => c.id) } },
      });
    }
    return chaves;
  }

  private async apagarObjetos(chaves: readonly string[]): Promise<void> {
    for (const chave of chaves) {
      try {
        await this.armazenamento.apagar(chave);
      } catch {
        // Objeto órfão: a linha já saiu; nada a fazer na resposta.
      }
    }
  }

  // -------------------------------------------------------------------------
  // Agenda das conversas e lembretes

  /**
   * Refaz as conversas previstas pela cadência (as já realizadas e as
   * agendadas à mão ficam): da 1ª conversa até o fim, em dia útil (feriados
   * nacionais e locais da empresa), só depois da última realizada. Sem
   * gestor responsável, nenhuma (P3-01).
   */
  private async regerarAgenda(tx: Db, pdiId: string): Promise<void> {
    const pdi = await tx.pdi.findUniqueOrThrow({
      where: { id: pdiId },
      select: {
        id: true,
        empresaId: true,
        inicio: true,
        primeiraConversa: true,
        fim: true,
        cadencia: true,
        gestorResponsavelId: true,
      },
    });
    await tx.pdiConversa.deleteMany({
      where: { pdiId, realizadaEm: null, origem: "cadencia" },
    });
    // P3-01: sem gestor responsável não há quem conduza — sem agenda.
    if (
      pdi.gestorResponsavelId &&
      pdi.primeiraConversa &&
      pdi.fim &&
      pdi.cadencia
    ) {
      const primeira = diaDe(pdi.primeiraConversa);
      const fim = diaDe(pdi.fim);
      const ultima = await tx.pdiConversa.findFirst({
        where: { pdiId, realizadaEm: { not: null } },
        orderBy: { realizadaEm: "desc" },
        select: { realizadaEm: true },
      });
      const limite = ultima?.realizadaEm ? diaDe(ultima.realizadaEm) : null;
      const feriados = await feriadosLocais(
        tx,
        pdi.empresaId,
        pdi.inicio ? diaDe(pdi.inicio) : primeira,
        fim,
      );
      const datas = datasDasConversas({
        inicio: pdi.inicio ? diaDe(pdi.inicio) : null,
        primeira,
        fim,
        cadencia: pdi.cadencia,
        feriados,
      }).filter((d) => !limite || d > limite);
      if (datas.length > 0) {
        await tx.pdiConversa.createMany({
          data: datas.map((d) => ({
            pdiId,
            empresaId: pdi.empresaId,
            origem: "cadencia",
            dataPrevista: dataDoDia(d),
          })),
        });
      }
    }
    await this.regerarLembretes(tx, pdiId);
  }

  /** Refaz os lembretes gravados das conversas ainda não realizadas (D9). */
  async regerarLembretes(tx: Db, pdiId: string): Promise<void> {
    const pdi = await tx.pdi.findUniqueOrThrow({
      where: { id: pdiId },
      select: {
        empresaId: true,
        lembreteGestor: true,
        lembreteColaborador: true,
        lembreteRh: true,
        conversas: {
          where: { realizadaEm: null, dataPrevista: { not: null } },
          select: { id: true, dataPrevista: true },
        },
      },
    });
    await tx.pdiLembrete.deleteMany({ where: { pdiId } });
    const linhas = pdi.conversas.flatMap((c) =>
      lembretesDaConversa(diaDe(c.dataPrevista!), {
        gestor: pdi.lembreteGestor,
        colaborador: pdi.lembreteColaborador,
        rh: pdi.lembreteRh,
      }).map((l) => ({
        pdiId,
        empresaId: pdi.empresaId,
        conversaId: c.id,
        tipo: l.tipo,
        data: dataDoDia(l.data),
        destinatarios: l.destinatarios,
      })),
    );
    if (linhas.length > 0) await tx.pdiLembrete.createMany({ data: linhas });
  }

  /** Datas das conversas pela cadência (prévia do assistente, etapa 3). */
  async agendaPrevia(
    q: {
      inicio?: string;
      primeiraConversa?: string;
      fim: string;
      cadencia: "quinzenal" | "mensal" | "bimestral";
    },
    ctx: PessoasAuditContext,
  ): Promise<{ datas: Dia[]; total: number }> {
    const acesso = await this.acessos.acesso(ctx);
    const erros: ErroDeCampo[] = [];
    if (q.primeiraConversa !== undefined && !diaValido(q.primeiraConversa))
      erros.push(erro("primeiraConversa", "invalido"));
    if (!diaValido(q.fim)) erros.push(erro("fim", "invalido"));
    if (q.inicio !== undefined && !diaValido(q.inicio))
      erros.push(erro("inicio", "invalido"));
    if (q.inicio === undefined && q.primeiraConversa === undefined)
      erros.push(erro("inicio", "obrigatorio"));
    const desde = q.inicio ?? q.primeiraConversa;
    if (erros.length === 0 && desde !== undefined && q.fim < desde)
      erros.push(erro("fim", "fim_antes_do_inicio"));
    if (erros.length > 0) recusar(erros);
    const feriados = await feriadosLocais(
      this.prisma,
      acesso.empresaId,
      desde!,
      q.fim,
    );
    const datas = datasDasConversas({
      inicio: q.inicio ?? null,
      primeira: q.primeiraConversa ?? null,
      fim: q.fim,
      cadencia: q.cadencia,
      feriados,
    });
    return { datas, total: datas.length };
  }

  // -------------------------------------------------------------------------
  // Transições

  async ativar(id: string, ctx: PessoasAuditContext): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    try {
      await this.prisma.$transaction(async (tx) => {
        const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
        if (!acaoPermitida(pdi.estado, pdi.arquivadoEm !== null, "ativar")) {
          throw new ConflitoDoPdiException("pdi_estado_nao_permite");
        }
        if (
          !(await this.colaboradorAtivo(tx, pdi.colaboradorId, pdi.empresaId))
        ) {
          throw new RecusaDeNegocioException("pdi_colaborador_inativo");
        }
        const pendencias = pendenciasParaAtivar({
          titulo: pdi.titulo,
          foco: pdi.foco,
          cargoAlvoId: pdi.cargoAlvoId,
          inicio: DIA_OU_NULO(pdi.inicio),
          fim: DIA_OU_NULO(pdi.fim),
          cadencia: pdi.cadencia,
          primeiraConversa: DIA_OU_NULO(pdi.primeiraConversa),
          semGestor: pdi.gestorResponsavelId === null,
          pontos: pdi.pontos.map((p) => ({
            prazo: DIA_OU_NULO(p.prazo),
            entregaveis: pdi.entregaveis.filter((e) => e.pontoId === p.id)
              .length,
          })),
        });
        if (pendencias.length > 0) {
          recusar(
            pendencias.map((p) => erro(p.campo as CampoPublico, p.motivo)),
          );
        }
        const vigente = await tx.pdi.findFirst({
          where: {
            colaboradorId: pdi.colaboradorId,
            empresaId: pdi.empresaId,
            estado: { in: ["em_andamento", "pausado"] },
          },
          select: { id: true },
        });
        if (vigente)
          throw new ConflitoDoPdiException("pdi_ja_em_andamento", vigente.id);
        await tx.pdi.update({
          where: { id: pdi.id },
          data: {
            estado: "em_andamento",
            ativadoEm: new Date(),
            ativadoPorId: ctx.actor.id,
          },
        });
        await this.regerarAgenda(tx, pdi.id);
        await this.registrarEvento(
          tx,
          pdi,
          {
            tipo: "estado_alterado",
            grupo: "pdi",
            de: "rascunho",
            para: "em_andamento",
          },
          ctx.actor.id,
        );
        await this.auditar(
          tx,
          ctx,
          "desenvolvimento_pdi_ativado",
          pdi.id,
          pdi.empresaId,
        );
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        throw new ConflitoDoPdiException("pdi_ja_em_andamento");
      }
      throw e;
    }
    // T226 — D9: depois do commit (falha no aviso não desfaz a ativação).
    await this.avisos.aoAtivar(id);
    return this.detalhe(id, ctx);
  }

  async pausar(
    id: string,
    dto: { motivo: unknown; retomadaPrevista?: string | null },
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "pausar");
      const erros: ErroDeCampo[] = [];
      const motivo = conferirLinha(dto.motivo, LIMITES_PDI.motivo, true);
      if (!motivo.ok) erros.push(erro("motivo", motivo.motivo));
      const retomada = dto.retomadaPrevista ?? null;
      if (
        retomada !== null &&
        (!diaValido(retomada) || retomada < this.hoje())
      ) {
        erros.push(erro("retomadaPrevista", "invalido"));
      }
      if (erros.length > 0) recusar(erros);
      await tx.pdi.update({
        where: { id: pdi.id },
        data: {
          estado: "pausado",
          pausadoEm: new Date(),
          pausaMotivo: (motivo as { valor: string }).valor,
          pausaRetomadaPrevista: retomada ? dataDoDia(retomada) : null,
        },
      });
      await this.registrarEvento(
        tx,
        pdi,
        {
          tipo: "estado_alterado",
          grupo: "pdi",
          de: "em_andamento",
          para: "pausado",
          texto: (motivo as { valor: string }).valor,
        },
        ctx.actor.id,
      );
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_pausado",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  async retomar(id: string, ctx: PessoasAuditContext): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "retomar");
      await tx.pdi.update({
        where: { id: pdi.id },
        data: {
          estado: "em_andamento",
          pausadoEm: null,
          pausaMotivo: null,
          pausaRetomadaPrevista: null,
        },
      });
      await this.registrarEvento(
        tx,
        pdi,
        {
          tipo: "estado_alterado",
          grupo: "pdi",
          de: "pausado",
          para: "em_andamento",
        },
        ctx.actor.id,
      );
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_retomado",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  /**
   * Concluir: um resultado para cada ponto (atingido, parcial ou não
   * atingido), aprendizados opcionais; entregáveis em aberto ficam como não
   * entregues. O próximo PDI não nasce aqui: o assistente o cria ao avançar
   * a etapa 1 (`POST /pdis` com `pdiAnteriorId`), sem rascunho órfão.
   */
  async concluir(
    id: string,
    dto: {
      resultados: {
        pontoId: string;
        resultado: "atingido" | "parcial" | "nao_atingido";
      }[];
      aprendizados?: unknown;
    },
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "concluir");
      const erros: ErroDeCampo[] = [];
      const ids = new Set(pdi.pontos.map((p) => p.id));
      const porPonto = new Map(
        dto.resultados.map((r) => [r.pontoId, r.resultado]),
      );
      if (
        dto.resultados.some((r) => !ids.has(r.pontoId)) ||
        porPonto.size !== dto.resultados.length
      ) {
        erros.push(erro("resultados", "invalido"));
      } else if (pdi.pontos.some((p) => !porPonto.has(p.id))) {
        erros.push(erro("resultados", "incompleto"));
      }
      const aprendizados = conferirTextoRico(
        dto.aprendizados,
        LIMITES_PDI.aprendizados,
      );
      if (!aprendizados.ok)
        erros.push(erro("aprendizados", aprendizados.motivo));
      if (erros.length > 0) recusar(erros);
      for (const p of pdi.pontos) {
        await tx.pdiPonto.update({
          where: { id: p.id },
          data: { resultado: porPonto.get(p.id)! },
        });
      }
      await tx.pdiEntregavel.updateMany({
        where: { pdiId: pdi.id, estado: { in: ["pendente", "para_conferir"] } },
        data: { estado: "nao_entregue" },
      });
      await tx.pdiConversa.deleteMany({
        where: { pdiId: pdi.id, realizadaEm: null },
      });
      await tx.pdi.update({
        where: { id: pdi.id },
        data: {
          estado: "concluido",
          concluidoEm: new Date(),
          concluidoPorId: ctx.actor.id,
          aprendizados: (aprendizados as { valor: string | null }).valor,
          pausadoEm: null,
          pausaMotivo: null,
          pausaRetomadaPrevista: null,
        },
      });
      await this.registrarEvento(
        tx,
        pdi,
        {
          tipo: "estado_alterado",
          grupo: "pdi",
          de: pdi.estado,
          para: "concluido",
        },
        ctx.actor.id,
      );
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_concluido",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  async cancelar(
    id: string,
    dto: { motivo: MotivoDeCancelamento; detalhes?: unknown },
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "cancelar");
      // P2-09: o motivo vem da lista; os detalhes são opcionais.
      const detalhes = conferirLinha(
        dto.detalhes,
        LIMITES_PDI.motivo - 60,
        false,
      );
      if (!detalhes.ok) recusar([erro("detalhes", detalhes.motivo)]);
      const valor = textoDoCancelamento(
        dto.motivo,
        (detalhes as { valor: string | null }).valor,
      );
      await this.marcarCancelado(tx, pdi, valor, false, ctx);
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_cancelado",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  /** Cancela (a mesma rotina do desligamento, D4) e para a agenda. */
  async marcarCancelado(
    tx: Db,
    pdi: { id: string; empresaId: string; estado: string },
    motivo: string | null,
    porDesligamento: boolean,
    ctx: PessoasAuditContext,
  ): Promise<void> {
    await cancelarPdi(tx, pdi, motivo, porDesligamento, ctx.actor.id);
  }

  async arquivar(id: string, ctx: PessoasAuditContext): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "arquivar");
      await tx.pdi.update({
        where: { id: pdi.id },
        data: { arquivadoEm: new Date(), arquivadoPorId: ctx.actor.id },
      });
      await this.registrarEvento(
        tx,
        pdi,
        { tipo: "arquivado", grupo: "pdi", de: pdi.estado },
        ctx.actor.id,
      );
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_arquivado",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  /**
   * Revisão T222 (menus, item 1) — desarquivar: o PDI volta ao estado em que
   * estava (concluído ou cancelado), com o evento e a trilha.
   */
  async desarquivar(id: string, ctx: PessoasAuditContext): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "desarquivar");
      await tx.pdi.update({
        where: { id: pdi.id },
        data: { arquivadoEm: null, arquivadoPorId: null },
      });
      await this.registrarEvento(
        tx,
        pdi,
        { tipo: "desarquivado", grupo: "pdi", para: pdi.estado },
        ctx.actor.id,
      );
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_desarquivado",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  /** D5 — só o rascunho é excluído (o resto cancela ou arquiva). */
  async excluir(id: string, ctx: PessoasAuditContext): Promise<void> {
    const acesso = await this.acessos.acesso(ctx);
    const chaves = await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "excluir");
      const anexos = await tx.pdiAnexo.findMany({
        where: { pdiId: pdi.id, chave: { not: null } },
        select: { chave: true },
      });
      await tx.pdi.delete({ where: { id: pdi.id } });
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_excluido",
        pdi.id,
        pdi.empresaId,
      );
      return anexos.map((a) => a.chave!);
    });
    await this.apagarObjetos(chaves);
  }

  /** Duplicar para outra pessoa: pontos e entregáveis; prazos e entregas em branco. */
  async duplicar(
    id: string,
    colaboradorId: string,
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    const novoId = await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx);
      const vinculo = await tx.vinculoFuncional.findFirst({
        where: { colaboradorId, empresaId: pdi.empresaId },
        select: { id: true },
      });
      if (!vinculo) recusar([erro("colaboradorId", "indisponivel")]);
      if (!(await this.colaboradorAtivo(tx, colaboradorId, pdi.empresaId))) {
        throw new RecusaDeNegocioException("pdi_colaborador_inativo");
      }
      const catPorId = new Map(pdi.categorias.map((c) => [c.id, c]));
      const plano = conferirPlano({
        categorias: [...pdi.categorias]
          .sort((a, b) => a.ordem - b.ordem)
          .map((c) => ({
            ...(c.chave ? { chave: c.chave } : { nome: c.nome }),
            pontos: pdi.pontos
              .filter((p) => catPorId.get(p.categoriaId)?.id === c.id)
              .sort((a, b) => a.ordem - b.ordem)
              .map((p) => ({
                titulo: p.titulo,
                descricao: p.descricao,
                prazoRelativoMes: p.prazoRelativoMes,
                entregaveis: pdi.entregaveis
                  .filter((e) => e.pontoId === p.id)
                  .sort((a, b) => a.ordem - b.ordem)
                  .map((e) => ({
                    titulo: e.titulo,
                    peso: e.peso,
                    pesoManual: e.pesoManual,
                  })),
              })),
          })),
      });
      const novo = await tx.pdi.create({
        data: {
          empresaId: pdi.empresaId,
          colaboradorId,
          gestorResponsavelId: await this.gestorDireto(
            tx,
            colaboradorId,
            pdi.empresaId,
          ),
          titulo: pdi.titulo,
          descricao: pdi.descricao,
          foco: pdi.foco,
          cargoAlvoId: pdi.cargoAlvoId,
          cadencia: pdi.cadencia,
          modeloOrigemId: pdi.modeloOrigemId,
          modeloOrigemNome: pdi.modeloOrigemNome,
          criadoPorId: ctx.actor.id,
        },
        select: { id: true, empresaId: true },
      });
      await this.aplicarPlano(
        tx,
        novo,
        null,
        plano.ok ? plano.valor : vazio(),
        null,
        ctx,
        false,
      );
      await this.registrarEvento(
        tx,
        novo,
        {
          tipo: "pdi_duplicado",
          grupo: "pdi",
          para: "rascunho",
          alvoId: pdi.id,
          alvoTitulo: pdi.titulo,
        },
        ctx.actor.id,
      );
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_duplicado",
        pdi.id,
        pdi.empresaId,
      );
      await this.auditar(
        tx,
        ctx,
        "desenvolvimento_pdi_criado",
        novo.id,
        pdi.empresaId,
      );
      return novo.id;
    });
    return this.detalhe(novoId, ctx);
  }

  // -------------------------------------------------------------------------
  // Condução: entregáveis e comentários

  async acaoNoEntregavel(
    id: string,
    entregavelId: string,
    acao: AcaoEntregavel,
    texto: unknown,
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    let conferido: { id: string; titulo: string } | null = null;
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      const e = pdi.entregaveis.find((x) => x.id === entregavelId);
      if (!e) throw new NotFoundException();
      await this.garantirAcao(tx, pdi, "conduzir");
      let comentario: string | null = null;
      if (acao === "pedir_ajuste") {
        const t = conferirLinhaLonga(texto, LIMITES_PDI.comentario);
        if (!t.ok) recusar([erro("texto", t.motivo)]);
        comentario = (t as { valor: string }).valor;
      }
      const novo = proximoEstadoDoEntregavel(e.estado, acao);
      if (!novo) throw new ConflitoDoPdiException("pdi_estado_nao_permite");
      await tx.pdiEntregavel.update({
        where: { id: e.id },
        data:
          novo === "concluido"
            ? {
                estado: novo,
                concluidoEm: new Date(),
                concluidoPorId: ctx.actor.id,
              }
            : {
                estado: novo,
                concluidoEm: null,
                concluidoPorId: null,
                entregueEm: null,
              },
      });
      if (
        (acao === "concluir" || acao === "pedir_ajuste") &&
        (novo !== e.estado || acao === "pedir_ajuste")
      ) {
        conferido = { id: e.id, titulo: e.titulo };
      }
      if (novo !== e.estado) {
        await this.registrarEvento(
          tx,
          pdi,
          {
            tipo: "entregavel_estado",
            grupo: "entregaveis",
            de: e.estado,
            para: novo,
            alvoId: e.id,
            alvoTitulo: e.titulo,
          },
          ctx.actor.id,
        );
      }
      if (comentario !== null) {
        await tx.pdiComentario.create({
          data: {
            pdiId: pdi.id,
            empresaId: pdi.empresaId,
            entregavelId: e.id,
            autorId: ctx.actor.id,
            texto: comentario,
            pedidoAjuste: true,
          },
        });
        await this.registrarEvento(
          tx,
          pdi,
          {
            tipo: "ajuste_pedido",
            grupo: "comentarios",
            alvoId: e.id,
            alvoTitulo: e.titulo,
            texto: comentario,
          },
          ctx.actor.id,
        );
        await this.auditoria.registrarMutacao(
          tx,
          ctx,
          "desenvolvimento_comentario_registrado",
          "pdi",
          pdi.id,
          pdi.empresaId,
        );
      }
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_entregavel_alterado",
        "pdi",
        pdi.id,
        pdi.empresaId,
      );
    });
    // T226 — D9: a conferência vai ao colaborador (depois do commit).
    const c = conferido as { id: string; titulo: string } | null;
    if (c && (acao === "concluir" || acao === "pedir_ajuste")) {
      await this.avisos.aoConferir(id, c, acao, randomUUID());
    }
    return this.detalhe(id, ctx);
  }

  async comentarios(
    id: string,
    entregavelId: string,
    ctx: PessoasAuditContext,
  ) {
    const acesso = await this.acessos.acesso(ctx);
    const pdi = await this.pdiVisivel(this.prisma, id, acesso, ctx);
    if (!pdi.entregaveis.some((e) => e.id === entregavelId))
      throw new NotFoundException();
    const linhas = await this.prisma.pdiComentario.findMany({
      where: { pdiId: pdi.id, entregavelId },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    });
    const nomes = await this.nomesDasContas(linhas.map((l) => l.autorId));
    return linhas.map((l) => ({
      id: l.id,
      texto: l.texto,
      pedidoAjuste: l.pedidoAjuste,
      autor: nomes.get(l.autorId) ?? null,
      criadoEm: l.criadoEm.toISOString(),
    }));
  }

  async comentar(
    id: string,
    entregavelId: string,
    texto: unknown,
    ctx: PessoasAuditContext,
  ) {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      const e = pdi.entregaveis.find((x) => x.id === entregavelId);
      if (!e) throw new NotFoundException();
      await this.garantirAcao(tx, pdi, "comentar");
      const t = conferirLinhaLonga(texto, LIMITES_PDI.comentario);
      if (!t.ok) recusar([erro("texto", t.motivo)]);
      const valor = (t as { valor: string }).valor;
      await tx.pdiComentario.create({
        data: {
          pdiId: pdi.id,
          empresaId: pdi.empresaId,
          entregavelId: e.id,
          autorId: ctx.actor.id,
          texto: valor,
        },
      });
      await this.registrarEvento(
        tx,
        pdi,
        {
          tipo: "comentario",
          grupo: "comentarios",
          alvoId: e.id,
          alvoTitulo: e.titulo,
          texto: valor,
        },
        ctx.actor.id,
      );
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_comentario_registrado",
        "pdi",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.comentarios(id, entregavelId, ctx);
  }

  // -------------------------------------------------------------------------
  // Condução: conversas

  /** Confere o registro da conversa (livre ou por ponto) e a nota privada. */
  private conferirRegistro(
    dto: {
      realizadaEm?: string;
      andamento?: string | null;
      modo?: string;
      texto?: unknown;
      itens?: {
        pontoId: string;
        andamento?: string | null;
        avancos?: unknown;
        bloqueios?: unknown;
        proximosPassos?: unknown;
      }[];
      notaPrivada?: unknown;
    },
    pdi: LinhaPdi,
    acesso: AcessoAoPdi,
    parcial: boolean,
  ): Prisma.PdiConversaUncheckedUpdateInput {
    const erros: ErroDeCampo[] = [];
    const d: Prisma.PdiConversaUncheckedUpdateInput = {};
    if (dto.realizadaEm !== undefined) {
      if (!diaValido(dto.realizadaEm))
        erros.push(erro("realizadaEm", "invalido"));
      else if (dto.realizadaEm > this.hoje())
        erros.push(erro("realizadaEm", "futura"));
      else d.realizadaEm = dataDoDia(dto.realizadaEm);
    }
    if (dto.andamento !== undefined)
      d.andamento = (dto.andamento ?? null) as never;
    if (dto.modo !== undefined) d.modo = dto.modo as never;
    const modo = dto.modo;
    if (dto.texto !== undefined || (!parcial && modo === "livre")) {
      const t = conferirTextoRico(
        dto.texto,
        LIMITES_PDI.textoConversa,
        modo === "livre",
      );
      if (!t.ok) erros.push(erro("texto", t.motivo));
      else d.texto = t.valor;
    }
    if (dto.itens !== undefined || (!parcial && modo === "por_ponto")) {
      const itens = dto.itens ?? [];
      const pontos = new Set(pdi.pontos.map((p) => p.id));
      const limpos: Record<string, unknown>[] = [];
      if (modo === "por_ponto" && itens.length === 0)
        erros.push(erro("itens", "obrigatorio"));
      const vistos = new Set<string>();
      for (const it of itens) {
        if (!pontos.has(it.pontoId) || vistos.has(it.pontoId)) {
          erros.push(erro("itens", "invalido"));
          break;
        }
        vistos.add(it.pontoId);
        const campos: Record<string, string | null> = {};
        for (const k of ["avancos", "bloqueios", "proximosPassos"] as const) {
          const t = conferirTextoRico(it[k], LIMITES_PDI.campoPorPonto);
          if (!t.ok) erros.push(erro("itens", t.motivo));
          campos[k] = t.ok ? t.valor : null;
        }
        limpos.push({
          pontoId: it.pontoId,
          andamento: it.andamento ?? null,
          ...campos,
        });
      }
      d.itens =
        modo === "livre" ? Prisma.DbNull : (limpos as Prisma.InputJsonValue);
    }
    if (modo === "livre" && dto.itens === undefined) d.itens = Prisma.DbNull;
    if (modo === "por_ponto" && dto.texto === undefined) d.texto = null;
    if (dto.notaPrivada !== undefined) {
      if (!acesso.permissoes.verNotaPrivada)
        erros.push(erro("notaPrivada", "nao_se_aplica"));
      else {
        const t = conferirTextoRico(dto.notaPrivada, LIMITES_PDI.notaPrivada);
        if (!t.ok) erros.push(erro("notaPrivada", t.motivo));
        else d.notaPrivada = t.valor;
      }
    }
    if (erros.length > 0) recusar(erros);
    return d;
  }

  async registrarConversa(
    id: string,
    dto: Parameters<PdiService["conferirRegistro"]>[0] & {
      conversaId?: string;
    },
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "conversar");
      let alvo: LinhaPdi["conversas"][number] | undefined;
      if (dto.conversaId) {
        alvo = pdi.conversas.find((c) => c.id === dto.conversaId);
        if (!alvo) throw new NotFoundException();
        if (alvo.realizadaEm)
          throw new ConflitoDoPdiException("pdi_estado_nao_permite");
      }
      const dados = this.conferirRegistro(dto, pdi, acesso, false);
      const registro = {
        ...dados,
        registradaPorId: ctx.actor.id,
        registradaEm: new Date(),
      };
      let conversaId: string;
      if (alvo) {
        await tx.pdiConversa.update({ where: { id: alvo.id }, data: registro });
        await tx.pdiLembrete.deleteMany({ where: { conversaId: alvo.id } });
        conversaId = alvo.id;
      } else {
        const nova = await tx.pdiConversa.create({
          data: {
            ...(registro as Prisma.PdiConversaUncheckedCreateInput),
            pdiId: pdi.id,
            empresaId: pdi.empresaId,
            origem: "avulsa",
          },
          select: { id: true },
        });
        conversaId = nova.id;
      }
      await this.registrarEvento(
        tx,
        pdi,
        {
          tipo: "conversa_registrada",
          grupo: "conversas",
          alvoId: conversaId,
          para: dto.andamento ?? null,
        },
        ctx.actor.id,
      );
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_conversa_registrada",
        "pdi",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  async agendarConversa(
    id: string,
    data: string,
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      await this.garantirAcao(tx, pdi, "conversar");
      if (!diaValido(data)) recusar([erro("data", "invalido")]);
      const nova = await tx.pdiConversa.create({
        data: {
          pdiId: pdi.id,
          empresaId: pdi.empresaId,
          origem: "agendada",
          dataPrevista: dataDoDia(data),
        },
        select: { id: true },
      });
      await this.regerarLembretes(tx, pdi.id);
      await this.registrarEvento(
        tx,
        pdi,
        {
          tipo: "conversa_agendada",
          grupo: "conversas",
          alvoId: nova.id,
          para: data,
        },
        ctx.actor.id,
      );
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_conversa_alterada",
        "pdi",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  async alterarConversa(
    id: string,
    conversaId: string,
    dto: Parameters<PdiService["conferirRegistro"]>[0] & {
      dataPrevista?: string;
    },
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    let remarcada: { de: string | null; para: string } | null = null;
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      const c = pdi.conversas.find((x) => x.id === conversaId);
      if (!c) throw new NotFoundException();
      await this.garantirAcao(tx, pdi, "conversar");
      let dados: Prisma.PdiConversaUncheckedUpdateInput;
      if (!c.realizadaEm) {
        // Prevista: só a data muda.
        const outros = Object.keys(dto).filter(
          (k) =>
            k !== "dataPrevista" &&
            (dto as Record<string, unknown>)[k] !== undefined,
        );
        if (outros.length > 0 || !dto.dataPrevista)
          recusar([erro("dataPrevista", "obrigatorio")]);
        if (!diaValido(dto.dataPrevista))
          recusar([erro("dataPrevista", "invalido")]);
        dados = { dataPrevista: dataDoDia(dto.dataPrevista!) };
      } else {
        if (dto.dataPrevista !== undefined)
          recusar([erro("dataPrevista", "nao_editavel")]);
        const modo = dto.modo ?? c.modo;
        dados = this.conferirRegistro(
          { ...dto, ...(modo ? { modo } : {}) },
          pdi,
          acesso,
          true,
        );
      }
      await tx.pdiConversa.update({ where: { id: c.id }, data: dados });
      if (!c.realizadaEm && dto.dataPrevista) {
        remarcada = { de: DIA_OU_NULO(c.dataPrevista), para: dto.dataPrevista };
      }
      if (!c.realizadaEm) await this.regerarLembretes(tx, pdi.id);
      await this.registrarEvento(
        tx,
        pdi,
        {
          tipo: "conversa_alterada",
          grupo: "conversas",
          alvoId: c.id,
          de: c.realizadaEm ? null : DIA_OU_NULO(c.dataPrevista),
          para: c.realizadaEm ? null : (dto.dataPrevista ?? null),
        },
        ctx.actor.id,
      );
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_conversa_alterada",
        "pdi",
        pdi.id,
        pdi.empresaId,
      );
    });
    // T226 — D9: a remarcação vai ao colaborador e ao gestor.
    const m = remarcada as { de: string | null; para: string } | null;
    if (m) await this.avisos.aoRemarcar(id, conversaId, m.de, m.para);
    return this.detalhe(id, ctx);
  }

  async removerConversa(
    id: string,
    conversaId: string,
    ctx: PessoasAuditContext,
  ): Promise<PdiDetalhe> {
    const acesso = await this.acessos.acesso(ctx);
    await this.prisma.$transaction(async (tx) => {
      const pdi = await this.pdiVisivel(tx, id, acesso, ctx, true);
      const c = pdi.conversas.find((x) => x.id === conversaId);
      if (!c) throw new NotFoundException();
      await this.garantirAcao(tx, pdi, "conversar");
      if (c.realizadaEm)
        throw new ConflitoDoPdiException("pdi_estado_nao_permite");
      await tx.pdiConversa.delete({ where: { id: c.id } });
      await this.registrarEvento(
        tx,
        pdi,
        {
          tipo: "conversa_removida",
          grupo: "conversas",
          alvoId: c.id,
          de: DIA_OU_NULO(c.dataPrevista),
        },
        ctx.actor.id,
      );
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_conversa_alterada",
        "pdi",
        pdi.id,
        pdi.empresaId,
      );
    });
    return this.detalhe(id, ctx);
  }

  // -------------------------------------------------------------------------
  // Linha do tempo

  async eventos(
    id: string,
    grupo: GrupoDeEvento | "tudo" | undefined,
    ctx: PessoasAuditContext,
  ) {
    const acesso = await this.acessos.acesso(ctx);
    const pdi = await this.pdiVisivel(this.prisma, id, acesso, ctx);
    const linhas = await this.prisma.pdiEvento.findMany({
      where: { pdiId: pdi.id, ...(grupo && grupo !== "tudo" ? { grupo } : {}) },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    });
    const nomes = await this.nomesDasContas(linhas.map((l) => l.autorId));
    return linhas.map((l) => ({
      id: l.id,
      tipo: l.tipo,
      grupo: l.grupo,
      de: l.de,
      para: l.para,
      alvoId: l.alvoId,
      alvoTitulo: l.alvoTitulo,
      texto: l.texto,
      autor: l.autorId ? (nomes.get(l.autorId) ?? null) : null,
      criadoEm: l.criadoEm.toISOString(),
      /** Dia civil de São Paulo, para agrupar por dia. */
      dia: hojeEmSaoPaulo(l.criadoEm),
    }));
  }

  // -------------------------------------------------------------------------
  // Aba da ficha

  async daFicha(colaboradorId: string, ctx: PessoasAuditContext) {
    const acesso = await this.acessos.acesso(ctx);
    const empresaId = acesso.empresaId;
    const colaborador = await this.prisma.colaborador.findFirst({
      where: { id: colaboradorId, vinculos: { some: { empresaId } } },
      select: { id: true, nome: true },
    });
    const noAlcance =
      !acesso.alcance || acesso.alcance.colaboradorIds.has(colaboradorId);
    if (!colaborador || !noAlcance) {
      return this.auditoria.negarAcesso(ctx, "pdi", colaboradorId, empresaId);
    }
    const [linhas, ativo, cargos] = await Promise.all([
      this.prisma.pdi.findMany({
        where: { colaboradorId, empresaId },
        include: INCLUIR_RESUMO,
        orderBy: [{ criadoEm: "desc" }, { id: "asc" }],
      }),
      this.colaboradorAtivo(this.prisma, colaboradorId, empresaId),
      cargosVigentes(this.prisma, empresaId, [colaboradorId]),
    ]);
    const hoje = this.hoje();
    const atual = linhas.find(
      (l) => l.estado === "em_andamento" || l.estado === "pausado",
    );
    const terminados = linhas
      .map((l) => l.concluidoEm ?? l.canceladoEm)
      .filter((d): d is Date => d !== null)
      .sort((a, b) => b.getTime() - a.getTime());
    return {
      colaborador: {
        id: colaborador.id,
        nome: colaborador.nome,
        primeiroNome:
          colaborador.nome.trim().split(/\s+/)[0] ?? colaborador.nome,
        ativo,
        cargo: cargos.get(colaboradorId) ?? null,
      },
      atual: atual
        ? {
            ...resumirPdi(atual as never, hoje),
            pausaMotivo: atual.pausaMotivo,
            resumoPorCategoria: resumoPorCategoria(atual as never, hoje),
          }
        : null,
      ultimoTerminoEm: terminados[0]?.toISOString() ?? null,
      historico: linhas.map((l) => resumirPdi(l as never, hoje)),
      podeCriar: ativo && acesso.permissoes.editar,
    };
  }

  // -------------------------------------------------------------------------
  // Lista do módulo

  /** Os PDIs do alcance com a lotação e o cargo vigentes (lista e exportação). */
  private async linhasDaLista(acesso: AcessoAoPdi) {
    const empresaId = acesso.empresaId;
    const linhas = await this.prisma.pdi.findMany({
      where: {
        empresaId,
        ...(acesso.alcance
          ? {
              OR: [
                { colaboradorId: { in: [...acesso.alcance.colaboradorIds] } },
                ...(acesso.alcance.gestorColaboradorId
                  ? [
                      {
                        gestorResponsavelId: acesso.alcance.gestorColaboradorId,
                        colaboradorId: {
                          not: acesso.alcance.gestorColaboradorId,
                        },
                      },
                    ]
                  : []),
              ],
            }
          : {}),
      },
      include: INCLUIR_RESUMO,
    });
    const hoje = this.hoje();
    const pessoas = [...new Set(linhas.map((l) => l.colaboradorId))];
    const [lotacoes, cargos] = await Promise.all([
      lotacoesVigentes(this.prisma, empresaId, pessoas),
      cargosVigentes(this.prisma, empresaId, pessoas),
    ]);
    return {
      hoje,
      todos: linhas.map((l) => ({
        linha: l,
        resumo: resumirPdi(l as never, hoje),
        departamento: lotacoes.get(l.colaboradorId)?.departamento ?? null,
        unidade: lotacoes.get(l.colaboradorId)?.unidade ?? null,
        cargo: cargos.get(l.colaboradorId) ?? null,
      })),
    };
  }

  async listar(q: ConsultaDaLista, ctx: PessoasAuditContext) {
    const acesso = await this.acessos.acesso(ctx);
    const empresaId = acesso.empresaId;
    const { hoje, todos } = await this.linhasDaLista(acesso);
    const contagens = {
      todos: todos.filter((t) => !t.resumo.arquivado).length,
      rascunho: 0,
      em_andamento: 0,
      pausado: 0,
      concluido: 0,
      cancelado: 0,
      arquivado: 0,
    };
    for (const t of todos) contagens[estadoDaLista(t.resumo)] += 1;

    // Indicadores sobre os vigentes do alcance.
    const emAndamento = todos.filter(
      (t) => t.resumo.estado === "em_andamento" && !t.resumo.arquivado,
    );
    // Pessoas com vínculo ativo: sem ele, a linha é só leitura (D4).
    const ativosDaEmpresaIds = new Set(
      await ativosDaEmpresa(this.prisma, empresaId),
    );
    const ativos = acesso.alcance
      ? acesso.alcance.colaboradorIds.size
      : ativosDaEmpresaIds.size;
    const pessoasComPdi = new Set(emAndamento.map((t) => t.linha.colaboradorId))
      .size;
    const indicadores = {
      emAndamento: emAndamento.length,
      ativos,
      percentualDoTime:
        ativos > 0 ? Math.round((pessoasComPdi / ativos) * 100) : 0,
      progressoMedio:
        emAndamento.length > 0
          ? Math.round(
              emAndamento.reduce((s, t) => s + t.resumo.progresso, 0) /
                emAndamento.length,
            )
          : 0,
      pontosVencidos: emAndamento.reduce(
        (s, t) => s + t.resumo.alertas.pontosVencidos,
        0,
      ),
      semAcompanhamento: emAndamento.filter(
        (t) => t.resumo.alertas.semAcompanhamento,
      ).length,
    };

    const filtrados = filtrarDaLista(todos, q, hoje);
    const inicio = (q.pagina - 1) * q.tamanhoPagina;
    const pagina: ResultadoPaginado<
      ResumoDoPdi & {
        departamento: { id: string; nome: string } | null;
        cargo: { id: string; nome: string } | null;
        acoes: AcaoPdi[];
      }
    > = {
      itens: filtrados.slice(inicio, inicio + q.tamanhoPagina).map((t) => ({
        ...t.resumo,
        departamento: t.departamento,
        cargo: t.cargo,
        // O que o ator pode fazer na linha agora (a tela esconde o resto).
        acoes: acoesDoAtor(
          t.resumo.estado,
          t.resumo.arquivado,
          acesso.permissoes,
          !ativosDaEmpresaIds.has(t.linha.colaboradorId),
        ),
      })),
      pagina: q.pagina,
      tamanhoPagina: q.tamanhoPagina,
      total: filtrados.length,
    };
    return {
      ...pagina,
      contagens,
      indicadores,
      facetas: facetasDaLista(todos, q, hoje),
      // Criar e duplicar PDI (RH e DP).
      podeCriar: acesso.permissoes.editar,
    };
  }

  /**
   * P2-04 — "Excel da lista": os PDIs com os filtros de agora (sem
   * paginação), os pontos e os entregáveis de cada um. Só dados do plano;
   * nada de nota privada nem de comentário.
   */
  async exportar(q: ConsultaDaLista, ctx: PessoasAuditContext) {
    const acesso = await this.acessos.acesso(ctx);
    const { hoje, todos } = await this.linhasDaLista(acesso);
    const filtrados = filtrarDaLista(todos, q, hoje);
    const pdis = filtrados.map((t) => ({
      ...t.resumo,
      departamento: t.departamento,
      cargo: t.cargo,
    }));
    const pontos: LinhaDePontoExportada[] = [];
    const entregaveis: LinhaDeEntregavelExportada[] = [];
    for (const t of filtrados) {
      const l = t.linha;
      const categoria = new Map(l.categorias.map((c) => [c.id, c.nome]));
      const doPdi = {
        pdiId: l.id,
        colaborador: t.resumo.colaborador.nome,
        pdi: t.resumo.titulo,
      };
      for (const p of pontosNaOrdem(l.categorias, l.pontos)) {
        const dele = l.entregaveis.filter((e) => e.pontoId === p.id);
        const concluidos = dele.filter((e) => e.estado === "concluido");
        pontos.push({
          ...doPdi,
          numero: p.numero,
          categoria: categoria.get(p.categoriaId) ?? "",
          titulo: p.titulo,
          prazo: DIA_OU_NULO(p.prazo),
          progresso: concluidos.reduce((s, e) => s + e.peso, 0),
          entregaveisConcluidos: concluidos.length,
          entregaveisTotal: dele.length,
          resultado: p.resultado,
        });
        for (const e of [...dele].sort((a, b) => a.ordem - b.ordem)) {
          entregaveis.push({
            ...doPdi,
            numeroDoPonto: p.numero,
            ponto: p.titulo,
            titulo: e.titulo,
            peso: e.peso,
            estado: e.estado,
            concluidoEm: e.concluidoEm ? e.concluidoEm.toISOString() : null,
          });
        }
      }
    }
    return { pdis, pontos, entregaveis };
  }
}

function vazio(): PlanoConferido {
  const r = conferirPlano({ categorias: [] });
  return r.ok ? r.valor : { categorias: [] };
}

function periodo(inicio: Date | null, fim: Date | null): string {
  return `${DIA_OU_NULO(inicio) ?? ""}..${DIA_OU_NULO(fim) ?? ""}`;
}

/** Texto de várias linhas sem marcação (comentário, pedido de ajuste). */
function conferirLinhaLonga(v: unknown, max: number) {
  return conferirTextoRico(v, max, true);
}
