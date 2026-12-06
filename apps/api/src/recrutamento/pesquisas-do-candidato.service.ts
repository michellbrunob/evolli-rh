import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { CamposRecusadosException } from "../common/erros/recusa-por-campo";
import { PrismaService } from "../database/prisma.service";
import { FilaDeEmail } from "../email/fila-de-email.service";
import { totalDePerguntas } from "../pesquisas/estrutura-pesquisa";
import type { AberturaPublica, Secao } from "../pesquisas/pesquisas.types";
import {
  cpfNormalizado,
  minutosDaPesquisa,
  motivoIndisponivel,
} from "../pesquisas/regras-pesquisa";
import { conferirRespostas } from "../pesquisas/validacao-respostas";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import { ATIVA } from "./vagas.service";
import {
  emailDaPesquisaAoCandidato,
  ORIGEM_DA_PESQUISA,
} from "./emails-recrutamento";
import {
  destinoDoEnvio,
  LIMITE_DO_ENVIO,
  pesquisaServeAoCandidato,
  proximoErro,
  tentativasEsgotadas,
  VALIDADE_DO_PASSE_DO_CANDIDATO_MS,
  type DestinoDoEnvio,
} from "./pesquisas-do-candidato-regras";
import { RecusaDoRecrutamentoException } from "./recusa-do-recrutamento";
import { nomeDoAutor, primeiroNome } from "./regras-recrutamento";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

const hash = (valor: string) =>
  createHash("sha256").update(valor, "utf8").digest("hex");

const corpoDe = (c: unknown): Record<string, unknown> =>
  (typeof c === "object" && c !== null ? c : {}) as Record<string, unknown>;

const PESQUISA_DO_CANDIDATO = {
  id: true,
  nome: true,
  modelo: true,
  identificacao: true,
  status: true,
  encerraEm: true,
  publicadaEm: true,
  excluidaEm: true,
} as const;

/**
 * T231 — R-17: pesquisa enviada ao candidato (D-41, D-42).
 *
 * RH: as pesquisas que servem, o envio em lote (um e-mail por pessoa, pela
 * fila, pedido único por envio) e as respostas na ficha.
 *
 * Público (sem sessão): o link leva um código aleatório por envio (só o hash
 * fica no banco). A pessoa confirma o CPF da candidatura — 5 erros a cada 15
 * minutos por envio — e recebe um passe de uso único (só o hash fica). Uma
 * resposta por envio; a resposta fica no envio, separada dos resultados dos
 * colaboradores.
 */
@Injectable()
export class PesquisasDoCandidatoService {
  private readonly logger = new Logger("PesquisasDoCandidato");

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaDoRecrutamento,
    private readonly fila: FilaDeEmail,
  ) {}

  // ------------------------------------------------------------- RH

  /** As pesquisas que podem ir ao candidato (D-41). */
  async disponiveis(ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const agora = new Date();
    const linhas = await this.prisma.pesquisa.findMany({
      where: {
        empresaId,
        excluidaEm: null,
        publicadaEm: { not: null },
        identificacao: "identificada",
        status: "ativa",
      },
      select: PESQUISA_DO_CANDIDATO,
      orderBy: { nome: "asc" },
    });
    return linhas
      .filter((p) => pesquisaServeAoCandidato(p, agora))
      .map((p) => ({ id: p.id, nome: p.nome, modelo: p.modelo }));
  }

  /**
   * O envio em lote. Cada candidatura recebe no máximo uma vez a mesma
   * pesquisa; quem está fora do processo ou sem CPF fica de fora (contado).
   */
  async enviar(vagaId: string, corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    const ids = Array.isArray(c.candidaturaIds)
      ? [...new Set(c.candidaturaIds)]
      : [];
    if (
      ids.length === 0 ||
      ids.length > LIMITE_DO_ENVIO ||
      !ids.every((i): i is string => typeof i === "string" && UUID.test(i))
    ) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "candidaturaIds", motivo: "invalido" },
      ]);
    }
    if (typeof c.pesquisaId !== "string" || !UUID.test(c.pesquisaId)) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        { campo: "pesquisaId", motivo: "obrigatorio" },
      ]);
    }
    const pesquisaId = c.pesquisaId;
    const vaga = await this.prisma.vaga.findFirst({
      where: { id: vagaId, empresaId },
      select: { id: true, titulo: true, situacao: true },
    });
    if (!vaga) throw new NotFoundException();
    if (vaga.situacao !== "publicada")
      throw new RecusaDoRecrutamentoException("vaga_nao_aberta");
    const pesquisa = await this.prisma.pesquisa.findFirst({
      where: { id: pesquisaId, empresaId },
      select: PESQUISA_DO_CANDIDATO,
    });
    if (!pesquisa || !pesquisaServeAoCandidato(pesquisa, new Date())) {
      throw new RecusaDoRecrutamentoException("pesquisa_indisponivel");
    }
    const cands = await this.prisma.candidatura.findMany({
      where: { id: { in: ids }, vagaId: vaga.id, empresaId, ...ATIVA },
      select: {
        id: true,
        nome: true,
        email: true,
        cpf: true,
        etapa: true,
        colaboradorId: true,
        pesquisas: { where: { pesquisaId }, select: { id: true } },
      },
    });
    if (cands.length !== ids.length) throw new NotFoundException();

    const contagem: Record<DestinoDoEnvio, number> = {
      enviar: 0,
      ja_tinha: 0,
      sem_cpf: 0,
      fora_do_processo: 0,
    };
    const convites: {
      id: string;
      token: string;
      nome: string;
      email: string;
    }[] = [];
    await this.prisma.$transaction(async (tx) => {
      for (const cand of cands) {
        const destino = destinoDoEnvio(cand, cand.pesquisas.length > 0);
        contagem[destino] += 1;
        if (destino !== "enviar") continue;
        const token = randomBytes(24).toString("base64url");
        const id = randomUUID();
        try {
          await tx.candidaturaPesquisa.create({
            data: {
              id,
              empresaId,
              candidaturaId: cand.id,
              pesquisaId,
              tokenHash: hash(token),
              enviadaPorId: ctx.actor.id,
              enviadaPorNome: nomeDoAutor(ctx.actor),
            },
          });
        } catch (e) {
          // Dois envios ao mesmo tempo: o segundo conta como "já tinha".
          if (
            e instanceof Prisma.PrismaClientKnownRequestError &&
            e.code === "P2002"
          ) {
            throw new RecusaDoRecrutamentoException("transicao_invalida");
          }
          throw e;
        }
        await tx.candidaturaEvento.create({
          data: {
            empresaId,
            candidaturaId: cand.id,
            tipo: "pesquisa_enviada",
            autorId: ctx.actor.id,
            autorNome: nomeDoAutor(ctx.actor),
            dados: { pesquisa: pesquisa.nome },
          },
        });
        await this.auditoria.registrar(
          tx,
          ctx,
          "recrutamento_pesquisa_enviada",
          "recrutamento_pesquisa",
          id,
          empresaId,
        );
        convites.push({ id, token, nome: cand.nome, email: cand.email });
      }
    });

    // Depois da transação: falha na fila só fica registrada.
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { nome: true },
    });
    let naFila = 0;
    for (const cv of convites) {
      const { assunto, conteudo } = emailDaPesquisaAoCandidato({
        primeiroNome: primeiroNome(cv.nome),
        vaga: vaga.titulo,
        empresa: empresa?.nome ?? "empresa",
        pesquisa: pesquisa.nome,
        token: cv.token,
      });
      try {
        const r = await this.fila.enfileirar({
          categoria: "aviso",
          destinatario: cv.email,
          assunto,
          conteudo,
          empresaId,
          origem: ORIGEM_DA_PESQUISA,
          origemId: cv.id,
          unico: true,
        });
        if (r) naFila += 1;
      } catch {
        this.logger.warn(`Convite de pesquisa ${cv.id} não entrou na fila.`);
      }
    }
    return {
      enviadas: contagem.enviar,
      jaTinham: contagem.ja_tinha,
      semCpf: contagem.sem_cpf,
      foraDoProcesso: contagem.fora_do_processo,
      naFila,
    };
  }

  /** As pesquisas da candidatura, com a resposta quando houver (ficha). */
  async daCandidatura(candidaturaId: string, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const cand = await this.prisma.candidatura.findFirst({
      where: { id: candidaturaId, empresaId, ...ATIVA },
      select: { id: true },
    });
    if (!cand) throw new NotFoundException();
    const linhas = await this.prisma.candidaturaPesquisa.findMany({
      where: { candidaturaId, empresaId },
      orderBy: { enviadaEm: "desc" },
      select: {
        id: true,
        enviadaEm: true,
        enviadaPorNome: true,
        respondidaEm: true,
        valores: true,
        pesquisa: {
          select: { id: true, nome: true, modelo: true, secoes: true },
        },
      },
    });
    const emails = await this.prisma.emailEnvio.findMany({
      where: {
        origem: ORIGEM_DA_PESQUISA,
        origemId: { in: linhas.map((l) => l.id) },
      },
      select: { origemId: true, situacao: true },
    });
    const situacao = new Map(emails.map((e) => [e.origemId, e.situacao]));
    return linhas.map((l) => ({
      id: l.id,
      pesquisaId: l.pesquisa.id,
      nome: l.pesquisa.nome,
      modelo: l.pesquisa.modelo,
      enviadaEm: l.enviadaEm,
      enviadaPorNome: l.enviadaPorNome,
      email: situacao.get(l.id) ?? null,
      respondidaEm: l.respondidaEm,
      secoes: l.respondidaEm ? l.pesquisa.secoes : null,
      valores: l.respondidaEm ? l.valores : null,
    }));
  }

  // --------------------------------------------------------- público

  private async doLink(token: string) {
    if (!TOKEN.test(token)) return null;
    return this.prisma.candidaturaPesquisa.findFirst({
      where: { tokenHash: hash(token), candidatura: ATIVA },
      include: {
        pesquisa: {
          include: { empresa: { select: { nome: true } } },
        },
        candidatura: { select: { nome: true, cpf: true } },
      },
    });
  }

  private async aceitando(token: string) {
    const e = await this.doLink(token);
    if (!e) throw new NotFoundException();
    if (
      e.pesquisa.excluidaEm !== null ||
      motivoIndisponivel(e.pesquisa.status, e.pesquisa.encerraEm, new Date())
    ) {
      throw new HttpException({ indisponivel: "encerrada" }, HttpStatus.GONE);
    }
    return e;
  }

  /** A abertura, no mesmo formato da página pública de Pesquisas. */
  async abrir(token: string): Promise<AberturaPublica> {
    const e = await this.doLink(token);
    if (!e || e.pesquisa.excluidaEm !== null)
      return { indisponivel: "inexistente" };
    const p = e.pesquisa;
    const motivo = motivoIndisponivel(p.status, p.encerraEm, new Date());
    if (motivo) return { indisponivel: motivo };
    const secoes = p.secoes as unknown as Secao[];
    const total = totalDePerguntas(secoes);
    return {
      empresa: p.empresa.nome,
      nome: p.nome,
      boasVindas: p.boasVindas,
      modelo: p.modelo,
      identificacao: "identificada",
      totalPerguntas: total,
      minutosEstimados: minutosDaPesquisa(p.modelo, total),
      secoes,
      grupos: [],
    };
  }

  /** Confirma o CPF da candidatura e devolve o passe (D-42). */
  async identificar(
    token: string,
    corpo: unknown,
  ): Promise<{ passe: string; primeiroNome: string }> {
    const e = await this.aceitando(token);
    const agora = new Date();
    if (tentativasEsgotadas(e.tentativas, e.tentativaEm, agora)) {
      throw new HttpException(
        "Muitas requisições.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const bruto = corpoDe(corpo).cpf;
    const cpf = typeof bruto === "string" ? cpfNormalizado(bruto) : null;
    if (!cpf || !e.candidatura.cpf || cpf !== e.candidatura.cpf) {
      await this.prisma.candidaturaPesquisa.update({
        where: { id: e.id },
        data: proximoErro(e.tentativas, e.tentativaEm, agora),
      });
      throw new UnauthorizedException();
    }
    if (e.respondidaEm !== null) throw new ConflictException();
    const passe = randomBytes(32).toString("base64url");
    await this.prisma.candidaturaPesquisa.update({
      where: { id: e.id },
      data: {
        passeHash: hash(passe),
        passeExpiraEm: new Date(
          agora.getTime() + VALIDADE_DO_PASSE_DO_CANDIDATO_MS,
        ),
        tentativas: 0,
        tentativaEm: null,
      },
    });
    return { passe, primeiroNome: primeiroNome(e.candidatura.nome) };
  }

  /** A resposta: confere tudo pelo tipo; uma só por envio. */
  async responder(token: string, corpo: unknown): Promise<{ ok: true }> {
    const e = await this.aceitando(token);
    const c = corpoDe(corpo);
    if (
      typeof c.passe !== "string" ||
      !e.passeHash ||
      !e.passeExpiraEm ||
      e.passeExpiraEm.getTime() <= Date.now() ||
      hash(c.passe) !== e.passeHash
    ) {
      throw new UnauthorizedException();
    }
    if (e.respondidaEm !== null) throw new ConflictException();
    const respostas = Array.isArray(c.respostas) ? c.respostas : [];
    const conferidas = conferirRespostas(
      e.pesquisa.secoes as unknown as Secao[],
      respostas as { perguntaId: string; valor: unknown }[],
    );
    if (conferidas.erros.length) {
      throw new CamposRecusadosException(conferidas.erros);
    }
    await this.prisma.$transaction(async (tx) => {
      // Uso único: só o primeiro envio com o passe grava.
      const r = await tx.candidaturaPesquisa.updateMany({
        where: { id: e.id, respondidaEm: null, passeHash: e.passeHash },
        data: {
          respondidaEm: new Date(),
          valores: conferidas.valores as unknown as Prisma.InputJsonValue,
          passeHash: null,
          passeExpiraEm: null,
        },
      });
      if (r.count !== 1) throw new ConflictException();
      await tx.candidaturaEvento.create({
        data: {
          empresaId: e.empresaId,
          candidaturaId: e.candidaturaId,
          tipo: "pesquisa_respondida",
          dados: { pesquisa: e.pesquisa.nome },
        },
      });
      await this.auditoria.registrarSistema(
        "recrutamento_pesquisa_publica",
        "recrutamento_pesquisa_respondida",
        "recrutamento_pesquisa",
        e.id,
        e.empresaId,
        randomUUID(),
        tx,
      );
    });
    return { ok: true };
  }
}
