import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { SessionRequestMetadata as RequestMetadata } from "../auth/session/session.service";
import { CepService } from "../cep/cep.service";
import { PrismaService } from "../database/prisma.service";
import type { ArquivoDoDocumento } from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import { AuditoriaDoRecrutamento } from "./auditoria-recrutamento";
import { AvisosAoCandidato } from "./avisos-ao-candidato.service";
import { CurriculosService } from "./curriculos.service";
import { marcaDaPagina } from "./carreiras.service";
import {
  ORDENS_DAS_VAGAS,
  ordenarVagasDaPagina,
  type OrdemDasVagas,
} from "./carreiras-recrutamento";
import {
  RecusaDoRecrutamentoException,
  recusarSeHouverErros,
} from "./recusa-do-recrutamento";
import {
  caiuNaArmadilha,
  conferirCadastroPublico,
  conferirCandidaturaPublica,
  JANELA_DOS_ENVIOS_MS,
  LIMITE_ENVIOS_POR_EMAIL,
  LIMITE_ENVIOS_POR_IP,
  passeDeEnvio,
  projetarVagaPublica,
  resumo,
  VALIDADE_DO_ENVIO_MS,
  type DadosDaPessoa,
} from "./regras-recrutamento";

/**
 * Chave do resumo do endereço de rede e do e-mail (antiabuso, D-12): só na
 * memória do processo. Ninguém consegue voltar do resumo ao endereço; um
 * reinício zera a janela de 1 hora (aceitável para o antiabuso).
 */
const CHAVE_DO_RESUMO = randomBytes(32);
export function resumoSecreto(valor: string): string {
  return createHmac("sha256", CHAVE_DO_RESUMO).update(valor).digest("hex");
}

type TipoDoEnvio = "candidatura" | "banco" | "armadilha";

interface DadosGuardados extends DadosDaPessoa {
  mensagem?: string | null;
  cargoDesejado?: string;
  sobre?: string | null;
}

/** As colunas da vaga que a projeção pública precisa — e só elas. */
const CAMPOS_PUBLICOS = {
  codigo: true,
  slug: true,
  titulo: true,
  area: true,
  nivel: true,
  modeloTrabalho: true,
  modeloTrabalhoOutro: true,
  regime: true,
  regimeOutro: true,
  cidade: true,
  uf: true,
  descricao: true,
  responsabilidades: true,
  requisitosObrigatorios: true,
  requisitosDesejaveis: true,
  formacaoMinima: true,
  salarioMinimo: true,
  salarioMaximo: true,
  mostrarSalario: true,
  beneficios: true,
  publicadaEm: true,
} as const satisfies Prisma.VagaSelect;

/**
 * T229 — o lado público, sem login (R-19, R-20, R-22, R-23): página de
 * carreiras, página da vaga, candidatura e cadastro no banco em dois passos
 * (dados → currículo), com antiabuso por rede e por e-mail, campo-armadilha
 * e uma candidatura por pessoa por vaga. Nada interno sai daqui: a vaga
 * passa pela projeção fechada; a empresa, só nome, cidade, UF e porte.
 */
@Injectable()
export class PublicoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly curriculos: CurriculosService,
    private readonly auditoria: AuditoriaDoRecrutamento,
    private readonly avisos: AvisosAoCandidato,
    private readonly cep: CepService,
  ) {}

  private async empresaPublica(empresaId: string) {
    const [e, p] = await Promise.all([
      this.prisma.empresa.findUniqueOrThrow({
        where: { id: empresaId },
        select: { nome: true, cidade: true, uf: true, porte: true },
      }),
      this.prisma.paginaCarreiras.findUnique({ where: { empresaId } }),
    ]);
    return {
      empresa: e,
      pagina: p
        ? {
            codigo: p.codigo,
            slug: p.slug,
            bancoAberto: p.bancoAberto,
            // T231 — a marca da página (nome, frase, cor, logo e capa).
            marca: marcaDaPagina(p),
            // T232 — o e-mail para dúvidas, no rodapé das páginas públicas.
            contato: p.contato,
          }
        : null,
    };
  }

  private resumoDaVaga(
    v: Prisma.VagaGetPayload<{ select: typeof CAMPOS_PUBLICOS }>,
  ) {
    const p = projetarVagaPublica(v);
    return {
      codigo: p.codigo,
      slug: p.slug,
      titulo: p.titulo,
      area: p.area,
      areaNome: p.areaNome,
      nivelNome: p.nivelNome,
      modeloNome: p.modeloNome,
      regimeNome: p.regimeNome,
      cidade: p.cidade,
      uf: p.uf,
      publicadaEm: p.publicadaEm,
      // T231 — R-101: o cartão mostra a faixa (ou "a combinar", se oculta).
      salario: p.salario,
    };
  }

  async carreiras(codigo: string) {
    const pagina = await this.prisma.paginaCarreiras.findUnique({
      where: { codigo },
    });
    if (!pagina) throw new NotFoundException();
    const [{ empresa }, vagas] = await Promise.all([
      this.empresaPublica(pagina.empresaId),
      this.prisma.vaga.findMany({
        where: {
          empresaId: pagina.empresaId,
          situacao: "publicada",
          // T231 — D-35: a vaga desligada sai só desta lista.
          ocultaNaCarreira: false,
        },
        orderBy: { publicadaEm: "desc" },
        select: CAMPOS_PUBLICOS,
      }),
    ]);
    const ordem = (ORDENS_DAS_VAGAS as readonly string[]).includes(
      pagina.ordemVagas,
    )
      ? (pagina.ordemVagas as OrdemDasVagas)
      : "recentes";
    return {
      empresa,
      pagina: {
        codigo: pagina.codigo,
        slug: pagina.slug,
        bancoAberto: pagina.bancoAberto,
        // T231 — o que o RH escreveu no editor (texto simples, sem HTML).
        marca: marcaDaPagina(pagina),
        apresentacao: pagina.apresentacao,
        informacoes: pagina.informacoes,
        site: pagina.site,
        linkedin: pagina.linkedin,
        instagram: pagina.instagram,
        youtube: pagina.youtube,
        facebook: pagina.facebook,
        contato: pagina.contato,
        textoConvite: pagina.textoConvite,
      },
      vagas: ordenarVagasDaPagina(vagas, ordem).map((v) =>
        this.resumoDaVaga(v),
      ),
    };
  }

  async vaga(codigoVaga: string) {
    const v = await this.prisma.vaga.findUnique({
      where: { codigo: codigoVaga },
      select: {
        ...CAMPOS_PUBLICOS,
        empresaId: true,
        situacao: true,
        id: true,
        encerradaEm: true,
      },
    });
    if (!v || v.situacao === "rascunho") throw new NotFoundException();
    const { empresa, pagina } = await this.empresaPublica(v.empresaId);
    // T232 — encerrada ou não, a página lista até 5 outras vagas abertas.
    const outras = await this.prisma.vaga.findMany({
      where: {
        empresaId: v.empresaId,
        situacao: "publicada",
        ocultaNaCarreira: false,
        id: { not: v.id },
      },
      orderBy: { publicadaEm: "desc" },
      take: 5,
      select: CAMPOS_PUBLICOS,
    });
    if (v.situacao === "encerrada") {
      return {
        encerrada: true,
        vaga: { titulo: v.titulo },
        // T232 — "foi encerrada em {data}" (só a data, sem dado interno).
        encerradaEm: v.encerradaEm?.toISOString() ?? null,
        empresa,
        pagina,
        outras: outras.map((o) => this.resumoDaVaga(o)),
      };
    }
    // T231 — R-102: o topo da página mostra quantas vagas a empresa tem.
    const totalAbertas = await this.prisma.vaga.count({
      where: {
        empresaId: v.empresaId,
        situacao: "publicada",
        ocultaNaCarreira: false,
      },
    });
    return {
      encerrada: false,
      vaga: projetarVagaPublica(v),
      empresa,
      pagina,
      outras: outras.map((o) => this.resumoDaVaga(o)),
      totalAbertas,
    };
  }

  // ----------------------------------------------------------- antiabuso

  private async conferirLimite(
    campo: "ipHash" | "emailHash",
    valor: string,
    limite: number,
  ) {
    const n = await this.prisma.recrutamentoEnvioPendente.count({
      where: {
        [campo]: valor,
        criadoEm: { gte: new Date(Date.now() - JANELA_DOS_ENVIOS_MS) },
      },
    });
    if (n >= limite) throw new RecusaDoRecrutamentoException("muitos_envios");
  }

  private async abrirEnvio(
    tipo: TipoDoEnvio,
    empresaId: string,
    vagaId: string | null,
    dados: DadosGuardados | null,
    ipHash: string,
    emailHash: string,
  ) {
    const token = passeDeEnvio();
    const expiraEm = new Date(Date.now() + VALIDADE_DO_ENVIO_MS);
    const e = await this.prisma.recrutamentoEnvioPendente.create({
      data: {
        empresaId,
        tipo,
        vagaId,
        dados:
          dados === null
            ? Prisma.DbNull
            : (dados as unknown as Prisma.InputJsonValue),
        tokenHash: resumo(token),
        ipHash,
        emailHash,
        expiraEm,
      },
      select: { id: true },
    });
    return { envioId: e.id, token, validoAte: expiraEm.toISOString() };
  }

  /**
   * Passo 1 (D-11): confere tudo no servidor e devolve o passe do currículo.
   * Campo-armadilha preenchido: a mesma resposta, mas nada será gravado.
   */
  async iniciarCandidatura(
    codigoVaga: string,
    corpo: unknown,
    meta: RequestMetadata,
  ) {
    const v = await this.prisma.vaga.findUnique({
      where: { codigo: codigoVaga },
      select: { id: true, empresaId: true, situacao: true },
    });
    if (!v || v.situacao === "rascunho") throw new NotFoundException();
    if (v.situacao !== "publicada")
      throw new RecusaDoRecrutamentoException("vaga_fechada");
    const ipHash = resumoSecreto(`ip:${meta.ip ?? "desconhecido"}`);
    await this.conferirLimite("ipHash", ipHash, LIMITE_ENVIOS_POR_IP);
    if (caiuNaArmadilha(corpo)) {
      return this.abrirEnvio(
        "armadilha",
        v.empresaId,
        v.id,
        null,
        ipHash,
        resumoSecreto(randomUUID()),
      );
    }
    const { dados, erros } = conferirCandidaturaPublica(corpo);
    recusarSeHouverErros(erros);
    const emailHash = resumoSecreto(`email:${dados.email}`);
    await this.conferirLimite("emailHash", emailHash, LIMITE_ENVIOS_POR_EMAIL);
    await this.exigirSemCandidatura(v.id, dados.cpf, dados.email);
    return this.abrirEnvio(
      "candidatura",
      v.empresaId,
      v.id,
      dados,
      ipHash,
      emailHash,
    );
  }

  async iniciarCadastro(
    codigoPagina: string,
    corpo: unknown,
    meta: RequestMetadata,
  ) {
    const p = await this.prisma.paginaCarreiras.findUnique({
      where: { codigo: codigoPagina },
    });
    if (!p) throw new NotFoundException();
    if (!p.bancoAberto)
      throw new RecusaDoRecrutamentoException("banco_fechado");
    const ipHash = resumoSecreto(`ip:${meta.ip ?? "desconhecido"}`);
    await this.conferirLimite("ipHash", ipHash, LIMITE_ENVIOS_POR_IP);
    if (caiuNaArmadilha(corpo)) {
      return this.abrirEnvio(
        "armadilha",
        p.empresaId,
        null,
        null,
        ipHash,
        resumoSecreto(randomUUID()),
      );
    }
    const { dados, erros } = conferirCadastroPublico(corpo);
    recusarSeHouverErros(erros);
    const emailHash = resumoSecreto(`email:${dados.email}`);
    await this.conferirLimite("emailHash", emailHash, LIMITE_ENVIOS_POR_EMAIL);
    return this.abrirEnvio(
      "banco",
      p.empresaId,
      null,
      dados,
      ipHash,
      emailHash,
    );
  }

  /** Uma candidatura por pessoa por vaga: mesmo CPF ou mesmo e-mail. */
  private async exigirSemCandidatura(
    vagaId: string,
    cpf: string,
    email: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const ja = await db.candidatura.findFirst({
      where: {
        vagaId,
        talento: { excluidoEm: null },
        OR: [{ cpf }, { email: { equals: email, mode: "insensitive" } }],
      },
      select: { id: true },
    });
    if (ja) throw new RecusaDoRecrutamentoException("candidatura_duplicada");
  }

  /**
   * Passo 2: o currículo. Confere o passe (uso único, 2 horas), grava o
   * arquivo e só então cria a pessoa (ou completa a que já existe) e a
   * candidatura. Os dados pendentes saem do envio.
   */
  async concluir(
    envioId: string,
    token: string | undefined,
    arquivo: ArquivoDoDocumento & { nomeOriginal: string | null },
    meta: RequestMetadata,
  ) {
    const envio = await this.prisma.recrutamentoEnvioPendente.findUnique({
      where: { id: envioId },
    });
    if (
      !envio ||
      !token ||
      !passeConfere(token, envio.tokenHash) ||
      envio.concluidoEm
    ) {
      throw new RecusaDoRecrutamentoException("envio_invalido");
    }
    if (envio.expiraEm.getTime() < Date.now()) {
      throw new RecusaDoRecrutamentoException("envio_expirado");
    }
    if (envio.tipo === "armadilha") {
      await this.prisma.recrutamentoEnvioPendente.update({
        where: { id: envio.id },
        data: { concluidoEm: new Date() },
      });
      return { ok: true, curriculo: "aprovado" as const };
    }
    const tipo = envio.tipo as "candidatura" | "banco";
    const conferido =
      tipo === "candidatura"
        ? conferirCandidaturaPublica({
            ...(envio.dados as object),
            consentimento: true,
          })
        : conferirCadastroPublico({
            ...(envio.dados as object),
            consentimento: true,
          });
    if (conferido.erros.length > 0)
      throw new RecusaDoRecrutamentoException("envio_invalido");
    const d = conferido.dados as DadosGuardados;
    const empresaId = envio.empresaId;

    let vaga: { id: string; titulo: string; criadoPorId: string } | null = null;
    if (tipo === "candidatura") {
      const v = await this.prisma.vaga.findFirst({
        where: { id: envio.vagaId ?? "", empresaId },
        select: { id: true, titulo: true, situacao: true, criadoPorId: true },
      });
      if (!v || v.situacao !== "publicada")
        throw new RecusaDoRecrutamentoException("vaga_fechada");
      await this.exigirSemCandidatura(v.id, d.cpf, d.email);
      vaga = v;
    } else {
      const p = await this.prisma.paginaCarreiras.findUnique({
        where: { empresaId },
      });
      if (!p?.bancoAberto)
        throw new RecusaDoRecrutamentoException("banco_fechado");
    }

    const existente = await this.pessoaExistente(empresaId, d.cpf, d.email);
    const talentoId = existente?.id ?? randomUUID();
    const candidaturaId = randomUUID();
    let resultado: { situacao: "aprovado" | "em_verificacao" };
    try {
      resultado = await this.curriculos.guardar(
        empresaId,
        talentoId,
        arquivo,
        (arq) =>
          this.prisma.$transaction(async (tx) => {
            const r = await tx.recrutamentoEnvioPendente.updateMany({
              where: { id: envio.id, concluidoEm: null },
              data: { concluidoEm: new Date(), dados: Prisma.DbNull },
            });
            if (r.count !== 1)
              throw new RecusaDoRecrutamentoException("envio_invalido");
            if (vaga)
              await this.exigirSemCandidatura(vaga.id, d.cpf, d.email, tx);
            await this.gravarPessoa(
              tx,
              empresaId,
              talentoId,
              existente !== null,
              d,
              tipo,
            );
            if (vaga) {
              await tx.candidatura.create({
                data: {
                  id: candidaturaId,
                  empresaId,
                  vagaId: vaga.id,
                  talentoId,
                  origem: "formulario",
                  nome: d.nome,
                  sobrenome: d.sobrenome,
                  email: d.email,
                  telefone: d.telefone,
                  cpf: d.cpf,
                  cep: d.cep === "" ? null : d.cep,
                  cidade: d.cidade,
                  uf: d.uf,
                  bairro: d.bairro,
                  experiencia: d.experiencia,
                  mensagem: d.mensagem ?? null,
                },
              });
              await tx.candidaturaEvento.create({
                data: {
                  empresaId,
                  candidaturaId,
                  tipo: "inscricao",
                  etapaPara: "inscritos",
                },
              });
            }
            await tx.curriculoCandidato.create({
              data: this.curriculos.linha(
                arq,
                empresaId,
                talentoId,
                vaga ? candidaturaId : null,
                arquivo.nomeOriginal,
                "candidato",
              ),
            });
            await this.auditoria.registrarSistema(
              "recrutamento_publico",
              vaga
                ? "recrutamento_candidatura_recebida"
                : "recrutamento_talento_cadastrado",
              vaga ? "recrutamento_candidatura" : "recrutamento_talento",
              vaga ? candidaturaId : talentoId,
              empresaId,
              meta.requestId,
              tx,
            );
            return { situacao: arq.situacao };
          }),
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        throw new RecusaDoRecrutamentoException("candidatura_duplicada");
      }
      throw e;
    }
    if (vaga) {
      await this.avisos.avisar("confirmacao", empresaId, vaga.titulo, [
        { id: candidaturaId, nome: d.nome, email: d.email },
      ]);
      // T235 — R-01: quem cuida da vaga fica sabendo na hora.
      await this.avisos.avisarNovaCandidatura(empresaId, vaga, {
        id: candidaturaId,
        nome: d.nome,
        sobrenome: d.sobrenome,
      });
    }
    return { ok: true, curriculo: resultado.situacao };
  }

  /** D-14: a mesma pessoa pelo CPF; sem CPF igual, pelo e-mail. */
  private async pessoaExistente(empresaId: string, cpf: string, email: string) {
    return (
      (await this.prisma.talento.findFirst({
        where: { empresaId, cpf, excluidoEm: null },
        select: { id: true },
      })) ??
      (await this.prisma.talento.findFirst({
        where: {
          empresaId,
          email: { equals: email, mode: "insensitive" },
          excluidoEm: null,
        },
        select: { id: true },
        orderBy: { criadoEm: "asc" },
      }))
    );
  }

  /** Cria a pessoa ou só completa o que faltava (nunca apaga o guardado). */
  private async gravarPessoa(
    tx: Prisma.TransactionClient,
    empresaId: string,
    talentoId: string,
    existe: boolean,
    d: DadosGuardados,
    tipo: "candidatura" | "banco",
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
          cep: d.cep === "" ? null : d.cep,
          cidade: d.cidade,
          uf: d.uf,
          bairro: d.bairro,
          cargoDesejado: d.cargoDesejado ?? null,
          experiencia: d.experiencia,
          sobre: d.sobre ?? null,
          origem: tipo === "candidatura" ? "candidatura" : "cadastro_aberto",
          consentimentoEm: new Date(),
        },
      });
      return;
    }
    const t = await tx.talento.findUniqueOrThrow({ where: { id: talentoId } });
    const completar: Prisma.TalentoUpdateInput = {
      consentimentoEm: new Date(),
    };
    if (!t.sobrenome && d.sobrenome) completar.sobrenome = d.sobrenome;
    if (!t.cep && d.cep) completar.cep = d.cep;
    if (!t.cidade && d.cidade) completar.cidade = d.cidade;
    if (!t.uf && d.uf) completar.uf = d.uf;
    if (!t.bairro && d.bairro) completar.bairro = d.bairro;
    if (!t.experiencia && d.experiencia) completar.experiencia = d.experiencia;
    if (!t.cargoDesejado && d.cargoDesejado)
      completar.cargoDesejado = d.cargoDesejado;
    if (!t.sobre && d.sobre) completar.sobre = d.sobre;
    await tx.talento.update({ where: { id: talentoId }, data: completar });
  }

  /** CEP para o formulário público, com limite por rede (sem guardar). */
  consultarCep(cep: string, meta: RequestMetadata) {
    return this.cep.consultar(
      cep,
      `publico:${resumoSecreto(`ip:${meta.ip ?? "desconhecido"}`)}`,
      meta.requestId,
    );
  }
}

/** Compara o passe com o resumo guardado em tempo constante. */
export function passeConfere(token: string, tokenHash: string): boolean {
  const a = Buffer.from(resumo(token), "hex");
  const b = Buffer.from(tokenHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
