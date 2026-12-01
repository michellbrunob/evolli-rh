import { Injectable, NotFoundException } from "@nestjs/common";
import type { AccessUser } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  CamposRecusadosException,
  RecusaDeNegocioException,
  type CampoDaConfiguracaoDeEmail,
  type ErroDeCampo,
} from "../common/erros/recusa-por-campo";
import { PrismaService } from "../database/prisma.service";
import {
  ConfiguracaoEmailService,
  ID_DA_CONFIGURACAO,
} from "../email/configuracao-email.service";
import { FilaDeEmail } from "../email/fila-de-email.service";
import { montarEmail, urlDoSistemaValida } from "../email/modelo-email";
import {
  enderecoValido,
  itemDaListaValido,
  normalizarEndereco,
  SEGURANCAS,
  type SegurancaSmtp,
} from "../email/regras-email";
import type { SessionRequestMetadata } from "../auth/session/session.service";
import { variaveis, VARIAVEIS_DO_EMAIL } from "./diagnostico";

/** O que a tela manda ao salvar. A senha só se escreve. */
export interface EntradaDaConfiguracao {
  host?: unknown;
  porta?: unknown;
  seguranca?: unknown;
  usuario?: unknown;
  /** Vazia ou ausente = mantém a gravada. */
  senha?: unknown;
  removerSenha?: unknown;
  remetenteNome?: unknown;
  remetenteEndereco?: unknown;
  urlDoSistema?: unknown;
  destinosPermitidos?: unknown;
  limite24h?: unknown;
}

export interface ContextoAdministrativo {
  actor: AccessUser;
  metadata: SessionRequestMetadata;
}

const texto = (v: unknown, max: number): string | null | false => {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return false;
  const t = v.trim();
  if (t === "") return null;
  return t.length > max ? false : t;
};

/**
 * T221 — Administração do Sistema › E-mail: ler o estado e a configuração
 * (sem a senha), salvar (senha cifrada) e o envio de teste. Salvar e o
 * teste vão para a trilha, sem valor nenhum.
 */
@Injectable()
export class SistemaEmailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configuracao: ConfiguracaoEmailService,
    private readonly fila: FilaDeEmail,
    private readonly auditoria: AuditService,
  ) {}

  async estado() {
    const [cfg, linha, numeros] = await Promise.all([
      this.configuracao.efetiva(),
      this.configuracao.linha(),
      this.fila.numeros(),
    ]);
    return {
      origem: cfg.origem,
      configurado: cfg.configurado,
      faltas: cfg.faltas,
      modoTeste: cfg.modoTeste,
      limite24h: cfg.limite24h,
      ...numeros,
      chaveDeSegredos: this.configuracao.cifra.disponivel(),
      tela: linha
        ? {
            host: linha.host,
            porta: linha.porta,
            seguranca: linha.seguranca,
            usuario: linha.usuario,
            senhaDefinida: linha.senhaCifrada !== null,
            senhaDefinidaEm: linha.senhaDefinidaEm?.toISOString() ?? null,
            remetenteNome: linha.remetenteNome,
            remetenteEndereco: linha.remetenteEndereco,
            urlDoSistema: linha.urlDoSistema,
            destinosPermitidos: linha.destinosPermitidos,
            limite24h: linha.limite24h,
            atualizadoEm: linha.atualizadoEm.toISOString(),
          }
        : null,
      // Só os nomes e se existem — nunca os valores.
      ambiente: variaveis(process.env, VARIAVEIS_DO_EMAIL),
    };
  }

  async salvar(e: EntradaDaConfiguracao, ctx: ContextoAdministrativo) {
    const erros: ErroDeCampo[] = [];
    const ruim = (campo: CampoDaConfiguracaoDeEmail) =>
      erros.push({ campo, motivo: "invalido" });
    const host = texto(e.host, 255);
    if (host === false || (host && !/^[A-Za-z0-9.-]+$/.test(host)))
      ruim("host");
    let porta: number | null = null;
    if (e.porta !== undefined && e.porta !== null && e.porta !== "") {
      porta = Number(e.porta);
      if (!Number.isInteger(porta) || porta < 1 || porta > 65535) ruim("porta");
    }
    const seguranca = texto(e.seguranca, 10);
    if (
      seguranca === false ||
      (seguranca && !SEGURANCAS.includes(seguranca as SegurancaSmtp))
    ) {
      ruim("seguranca");
    }
    const usuario = texto(e.usuario, 255);
    if (usuario === false) ruim("usuario");
    const remetenteNome = texto(e.remetenteNome, 120);
    if (remetenteNome === false) ruim("remetenteNome");
    const remetente = texto(e.remetenteEndereco, 320);
    if (remetente === false || (remetente && !enderecoValido(remetente))) {
      ruim("remetenteEndereco");
    }
    const url = texto(e.urlDoSistema, 255);
    if (url === false || (url && !urlDoSistemaValida(url)))
      ruim("urlDoSistema");
    let lista: string[] = [];
    if (e.destinosPermitidos !== undefined && e.destinosPermitidos !== null) {
      if (
        !Array.isArray(e.destinosPermitidos) ||
        e.destinosPermitidos.length > 200 ||
        e.destinosPermitidos.some(
          (x) =>
            typeof x !== "string" || !itemDaListaValido(normalizarEndereco(x)),
        )
      ) {
        ruim("destinosPermitidos");
      } else {
        lista = [
          ...new Set(
            (e.destinosPermitidos as string[]).map(normalizarEndereco),
          ),
        ];
      }
    }
    let limite: number | null = null;
    if (
      e.limite24h !== undefined &&
      e.limite24h !== null &&
      e.limite24h !== ""
    ) {
      limite = Number(e.limite24h);
      if (!Number.isInteger(limite) || limite < 1 || limite > 10_000) {
        ruim("limite24h");
      }
    }
    const senha =
      typeof e.senha === "string" && e.senha !== "" ? e.senha : null;
    if (
      e.senha !== undefined &&
      e.senha !== null &&
      typeof e.senha !== "string"
    ) {
      ruim("senha");
    }
    if (senha !== null && senha.length > 512) ruim("senha");
    const removerSenha = e.removerSenha === true;
    if (host && !remetente)
      erros.push({ campo: "remetenteEndereco", motivo: "obrigatorio" });
    if (host && !url)
      erros.push({ campo: "urlDoSistema", motivo: "obrigatorio" });
    if (erros.length > 0) throw new CamposRecusadosException(erros);
    if (senha !== null && !this.configuracao.cifra.disponivel()) {
      throw new RecusaDeNegocioException("chave_de_segredos_ausente");
    }
    const segredo =
      senha !== null
        ? {
            senhaCifrada: this.configuracao.cifra.cifrar(senha),
            senhaDefinidaEm: new Date(),
          }
        : removerSenha
          ? { senhaCifrada: null, senhaDefinidaEm: null }
          : {};
    const dados = {
      host: host || null,
      porta,
      seguranca: (seguranca as string | null) || null,
      usuario: usuario || null,
      remetenteNome: remetenteNome || null,
      remetenteEndereco: remetente ? normalizarEndereco(remetente) : null,
      urlDoSistema: url || null,
      destinosPermitidos: lista,
      limite24h: limite,
      atualizadoPorId: ctx.actor.id,
      ...segredo,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.configuracaoEmail.upsert({
        where: { id: ID_DA_CONFIGURACAO },
        create: { id: ID_DA_CONFIGURACAO, ...dados },
        update: dados,
      });
      await this.auditoria.record(
        {
          actorType: "user",
          actorUserId: ctx.actor.id,
          actorRole: ctx.actor.role,
          companyId: null,
          action: "sistema_email_configuracao_alterada",
          resource: "configuracao_email",
          resourceId: ID_DA_CONFIGURACAO,
          ip: ctx.metadata.ip,
          userAgent: ctx.metadata.userAgent,
          result: "success",
          requestId: ctx.metadata.requestId,
        },
        tx,
      );
    });
    return this.estado();
  }

  /** Enfileira o e-mail de teste e já pede uma rodada da fila. */
  async testar(destinatarioBruto: unknown, ctx: ContextoAdministrativo) {
    const destinatario =
      typeof destinatarioBruto === "string" && destinatarioBruto.trim() !== ""
        ? normalizarEndereco(destinatarioBruto)
        : ctx.actor.email;
    if (!enderecoValido(destinatario)) {
      throw new CamposRecusadosException([
        { campo: "destinatario", motivo: "invalido" },
      ]);
    }
    const r = await this.fila.enfileirar({
      categoria: "teste",
      destinatario,
      assunto: "E-mail de teste do Evolli",
      conteudo: montarEmail({
        empresa: "Evolli",
        titulo: "E-mail de teste",
        paragrafos: [
          "Este é um e-mail de teste enviado pela Administração do Sistema.",
          "Se ele chegou, o envio de e-mails do Evolli está funcionando.",
        ],
        acao: { rotulo: "Abrir o Evolli", caminho: "#/" },
      }),
    });
    if (!r) {
      throw new CamposRecusadosException([
        { campo: "destinatario", motivo: "invalido" },
      ]);
    }
    await this.auditoria.record({
      actorType: "user",
      actorUserId: ctx.actor.id,
      actorRole: ctx.actor.role,
      companyId: null,
      action: "sistema_email_teste_enviado",
      resource: "email_envio",
      resourceId: r.id,
      ip: ctx.metadata.ip,
      userAgent: ctx.metadata.userAgent,
      result: "success",
      requestId: ctx.metadata.requestId,
    });
    // Não espera o SMTP: a tela acompanha pelo id.
    setImmediate(() => void this.fila.processar().catch(() => undefined));
    return this.envio(r.id);
  }

  /** O andamento de um envio de teste (sem endereço nem conteúdo). */
  async envio(id: string) {
    const e = await this.prisma.emailEnvio.findFirst({
      where: { id, categoria: "teste" },
      select: {
        id: true,
        situacao: true,
        tentativas: true,
        ultimoErro: true,
        enviadoEm: true,
      },
    });
    if (!e) throw new NotFoundException();
    return {
      id: e.id,
      situacao: e.situacao,
      tentativas: e.tentativas,
      ultimoErro: e.ultimoErro,
      enviadoEm: e.enviadoEm?.toISOString() ?? null,
    };
  }
}
