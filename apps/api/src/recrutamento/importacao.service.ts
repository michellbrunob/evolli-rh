import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../database/prisma.service";
import type { ArquivoDoDocumento } from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import {
  AuditoriaDoRecrutamento,
  empresaDoRh,
  type ContextoDoRh,
} from "./auditoria-recrutamento";
import { CurriculosService } from "./curriculos.service";
import {
  classificarImportacao,
  conferirPessoaDoRh,
  LIMITE_DA_IMPORTACAO,
  type DadosDaPessoaDoRh,
} from "./importacao-recrutamento";
import {
  RecusaDoRecrutamentoException,
  recusarSeHouverErros,
} from "./recusa-do-recrutamento";
import { nomeDoAutor, nomeDoMotivoPadrao } from "./regras-recrutamento";
import {
  filtrarBanco,
  situacaoDoTalento,
  type FiltrosDoBanco,
} from "./talentos.service";

type Tx = Prisma.TransactionClient;

const corpoDe = (c: unknown): Record<string, unknown> =>
  (typeof c === "object" && c !== null ? c : {}) as Record<string, unknown>;

/** D-36: o RH confirma a base do consentimento de quem importa ou cadastra. */
function exigirConsentimento(c: Record<string, unknown>): void {
  if (c.consentimento !== true) {
    throw new RecusaDoRecrutamentoException("dados_invalidos", [
      { campo: "consentimento", motivo: "obrigatorio" },
    ]);
  }
}

/**
 * T232 — R-24: quem chega pelo "Cadastrar pessoa" (com currículo) é
 * cadastrado pelo RH; o resto da importação é importado.
 */
export function origemDoEnvioDoRh(
  c: Record<string, unknown>,
): "importado" | "cadastrado_rh" {
  return c.manual === true ? "cadastrado_rh" : "importado";
}

/**
 * T231 — R-26 e R-24: importar currículos (para o banco ou para uma vaga),
 * cadastrar pessoa pelo RH e exportar o banco (D-36..D-39, D-28). Envios do
 * RH nunca apagam dado guardado da pessoa: só completam o que faltava.
 */
@Injectable()
export class ImportacaoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaDoRecrutamento,
    private readonly curriculos: CurriculosService,
  ) {}

  private async existentes(empresaId: string) {
    return this.prisma.talento.findMany({
      where: { empresaId, excluidoEm: null },
      select: { id: true, email: true, cpf: true },
      orderBy: { criadoEm: "asc" },
    });
  }

  /** A pessoa já guardada: pelo CPF; sem CPF igual, pelo e-mail (D-14). */
  private async pessoaExistente(
    empresaId: string,
    d: DadosDaPessoaDoRh,
    db: Tx | PrismaService = this.prisma,
  ) {
    if (d.cpf) {
      const porCpf = await db.talento.findFirst({
        where: { empresaId, cpf: d.cpf, excluidoEm: null },
        select: { id: true },
      });
      if (porCpf) return porCpf;
    }
    return db.talento.findFirst({
      where: {
        empresaId,
        email: { equals: d.email, mode: "insensitive" },
        excluidoEm: null,
      },
      select: { id: true },
      orderBy: { criadoEm: "asc" },
    });
  }

  /** A conferência do lote (sem gravar nada). */
  async conferir(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const itens = corpoDe(corpo).itens;
    if (
      !Array.isArray(itens) ||
      itens.length === 0 ||
      itens.length > LIMITE_DA_IMPORTACAO
    ) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        {
          campo: "itens",
          motivo:
            Array.isArray(itens) && itens.length > 0 ? "muitos" : "obrigatorio",
        },
      ]);
    }
    const r = classificarImportacao(itens, await this.existentes(empresaId));
    return {
      itens: r.map((i) => ({
        situacao: i.situacao,
        talentoId: i.talentoId,
        erros: i.erros,
      })),
    };
  }

  private async vagaAberta(vagaId: string | null, empresaId: string) {
    if (!vagaId) return null;
    const v = await this.prisma.vaga.findFirst({
      where: { id: vagaId, empresaId },
      select: { id: true, situacao: true },
    });
    if (!v) throw new NotFoundException();
    if (v.situacao !== "publicada")
      throw new RecusaDoRecrutamentoException("vaga_nao_aberta");
    return v;
  }

  /** Cria a pessoa ou completa só o que faltava. */
  private async gravarPessoa(
    tx: Tx,
    empresaId: string,
    talentoId: string,
    existe: boolean,
    d: DadosDaPessoaDoRh,
    origem: "importado" | "cadastrado_rh",
  ) {
    if (!existe) {
      await tx.talento.create({
        data: {
          id: talentoId,
          empresaId,
          nome: d.nome,
          sobrenome: d.sobrenome,
          email: d.email,
          cpf: d.cpf,
          telefone: d.telefone,
          cidade: d.cidade,
          uf: d.uf,
          cargoDesejado: d.cargoDesejado,
          experiencia: d.experiencia,
          origem,
          consentimentoEm: new Date(),
        },
      });
      return;
    }
    const t = await tx.talento.findUniqueOrThrow({ where: { id: talentoId } });
    const completar: Prisma.TalentoUpdateInput = {};
    if (!t.sobrenome && d.sobrenome) completar.sobrenome = d.sobrenome;
    if (!t.cpf && d.cpf) completar.cpf = d.cpf;
    if (!t.telefone && d.telefone) completar.telefone = d.telefone;
    if (!t.cidade && d.cidade) completar.cidade = d.cidade;
    if (!t.uf && d.uf) completar.uf = d.uf;
    if (!t.cargoDesejado && d.cargoDesejado)
      completar.cargoDesejado = d.cargoDesejado;
    if (!t.experiencia && d.experiencia) completar.experiencia = d.experiencia;
    if (Object.keys(completar).length > 0) {
      await tx.talento.update({ where: { id: talentoId }, data: completar });
    }
  }

  /**
   * Um currículo importado: confere os dados, passa o arquivo pela
   * conferência e pelo antivírus (D-13) e, na mesma transação, cria ou
   * completa a pessoa, guarda o currículo e — aberta pela vaga — põe a pessoa
   * em Inscritos (D-37).
   */
  async importar(
    dadosBrutos: unknown,
    arquivo: ArquivoDoDocumento & { nomeOriginal: string | null },
    vagaId: string | null,
    ctx: ContextoDoRh,
  ) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(dadosBrutos);
    exigirConsentimento(c);
    const { dados, erros } = conferirPessoaDoRh(c);
    recusarSeHouverErros(erros);
    // T232 — R-24: "Cadastrar pessoa" com currículo anexado entra como
    // cadastrado pelo RH (a importação, como importado).
    const origem = origemDoEnvioDoRh(c);
    const vaga = await this.vagaAberta(vagaId, empresaId);
    const existente = await this.pessoaExistente(empresaId, dados);
    const novoId = existente?.id ?? randomUUID();
    return this.curriculos.guardar(empresaId, novoId, arquivo, (arq) =>
      this.prisma.$transaction(async (tx) => {
        // Dois envios da mesma pessoa ao mesmo tempo não a duplicam.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"recrutamento_talento:" + empresaId}))`;
        const achada =
          existente ?? (await this.pessoaExistente(empresaId, dados, tx));
        const talentoId = achada?.id ?? novoId;
        await this.gravarPessoa(
          tx,
          empresaId,
          talentoId,
          achada !== null,
          dados,
          origem,
        );
        let candidaturaId: string | null = null;
        if (vaga) {
          const ja = await tx.candidatura.findFirst({
            where: { vagaId: vaga.id, talentoId },
            select: { id: true },
          });
          if (!ja) {
            const t = await tx.talento.findUniqueOrThrow({
              where: { id: talentoId },
            });
            const cand = await tx.candidatura.create({
              data: {
                empresaId,
                vagaId: vaga.id,
                talentoId,
                origem: "importacao",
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
            candidaturaId = cand.id;
            await tx.candidaturaEvento.create({
              data: {
                empresaId,
                candidaturaId,
                tipo: "inscricao",
                etapaPara: "inscritos",
                autorId: ctx.actor.id,
                autorNome: nomeDoAutor(ctx.actor),
                dados: { origem: "importacao" },
              },
            });
            await this.auditoria.registrar(
              tx,
              ctx,
              "recrutamento_talento_adicionado_a_vaga",
              "recrutamento_candidatura",
              cand.id,
              empresaId,
            );
          }
        }
        await tx.curriculoCandidato.create({
          data: this.curriculos.linha(
            arq,
            empresaId,
            talentoId,
            candidaturaId,
            arquivo.nomeOriginal,
            "rh",
          ),
        });
        await this.auditoria.registrar(
          tx,
          ctx,
          origem === "cadastrado_rh" && achada === null
            ? "recrutamento_talento_criado_pelo_rh"
            : "recrutamento_talento_importado",
          "recrutamento_talento",
          talentoId,
          empresaId,
        );
        return {
          talentoId,
          jaNoBanco: achada !== null,
          candidaturaId,
          curriculo: arq.situacao,
        };
      }),
    );
  }

  /** D-39: cadastro manual. A mesma pessoa já no banco não é duplicada. */
  async cadastrar(corpo: unknown, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const c = corpoDe(corpo);
    exigirConsentimento(c);
    const { dados, erros } = conferirPessoaDoRh(c);
    recusarSeHouverErros(erros);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"recrutamento_talento:" + empresaId}))`;
      const existente = await this.pessoaExistente(empresaId, dados, tx);
      if (existente) return { id: existente.id, jaNoBanco: true };
      const id = randomUUID();
      await this.gravarPessoa(tx, empresaId, id, false, dados, "cadastrado_rh");
      await this.auditoria.registrar(
        tx,
        ctx,
        "recrutamento_talento_criado_pelo_rh",
        "recrutamento_talento",
        id,
        empresaId,
      );
      return { id, jaNoBanco: false };
    });
  }

  /**
   * D-28: a planilha do banco. Sem CPF, CEP, bairro ou textos livres; a
   * trilha leva só a empresa e a quantidade fica fora dela.
   *
   * T232 — R-24: segue a busca, o atalho e os filtros da tela e traz cada
   * candidatura da pessoa (vaga, etapa, datas e o resultado), como na
   * referência — uma linha por candidatura na planilha.
   */
  async exportarBanco(filtros: FiltrosDoBanco, ctx: ContextoDoRh) {
    const empresaId = empresaDoRh(ctx);
    const todos = await this.prisma.talento.findMany({
      where: { empresaId, excluidoEm: null },
      orderBy: { criadoEm: "desc" },
      select: {
        id: true,
        nome: true,
        sobrenome: true,
        email: true,
        // Só para a busca por CPF; nunca vai na resposta.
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
            etapa: true,
            etapaDesde: true,
            colaboradorId: true,
            criadoEm: true,
            reprovadaEm: true,
            motivoReprovacao: true,
            motivoProprio: { select: { nome: true } },
            vaga: {
              select: { titulo: true, situacao: true, cidade: true, uf: true },
            },
          },
        },
      },
    });
    const talentos = filtrarBanco(
      todos.map((t) => ({ ...t, situacao: situacaoDoTalento(t) })),
      filtros,
    );
    await this.auditoria.registrarLeitura(
      ctx,
      "recrutamento_talentos_exportados",
      "recrutamento",
      empresaId,
      empresaId,
    );
    return {
      talentos: talentos.map(
        ({ candidaturas, colaboradorId: _c, id: _id, cpf: _cpf, ...t }) => ({
          ...t,
          ultimaVaga: candidaturas[0]?.vaga.titulo ?? null,
          etapaAtual: candidaturas[0]?.etapa ?? null,
          vagas: candidaturas.length,
          candidaturas: candidaturas.map(
            ({ motivoReprovacao, motivoProprio, vaga, ...c }) => ({
              vaga: vaga.titulo,
              vagaCidade: vaga.cidade,
              vagaUf: vaga.uf,
              vagaSituacao: vaga.situacao,
              etapa: c.etapa,
              etapaDesde: c.etapaDesde,
              criadoEm: c.criadoEm,
              reprovadaEm: c.reprovadaEm,
              contratado: c.colaboradorId !== null,
              motivo:
                motivoProprio?.nome ??
                (motivoReprovacao
                  ? nomeDoMotivoPadrao(motivoReprovacao)
                  : null),
            }),
          ),
        }),
      ),
    };
  }
}
