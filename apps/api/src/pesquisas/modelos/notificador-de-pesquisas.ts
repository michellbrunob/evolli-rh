import { Injectable, type OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import {
  destinatariosDosColaboradores,
  primeiroNome,
} from "../../email/destinatarios";
import {
  FilaDeEmail,
  type DesfechoDoEmail,
} from "../../email/fila-de-email.service";
import { montarEmail, type ConteudoDoEmail } from "../../email/modelo-email";
import { configGravada as configDoOnboarding } from "./onboarding/automacao-onboarding";

/**
 * T216 — o ponto de notificação das pesquisas (convites e lembretes da
 * Avaliação 90°/180°, do Onboarding e, desde a T221, das pesquisas comuns).
 *
 * T221 — R-06: o aviso vai para a fila de e-mail. Quando o aviso tem o id
 * do convite (`envioId`), o desfecho do e-mail volta para ele: enviado,
 * falhou ou bloqueado pelo modo de teste. O link leva `c=<id>` só para
 * contar o clique (D5), sem imagem rastreadora.
 */

export const NOTIFICADOR_DE_PESQUISAS = Symbol("NOTIFICADOR_DE_PESQUISAS");

/** A origem dos e-mails de convite na fila. */
export const ORIGEM_PESQUISA_ENVIO = "pesquisa_envio";

export interface AvisoDePesquisa {
  tipo: "convite" | "lembrete";
  pesquisaId: string;
  empresaId: string;
  colaboradorId: string;
  /** Onboarding: 0, 30, 60 ou 90; avaliação: o marco do aviso. */
  rodada: number;
  /** Caminho público da pesquisa (`#/p/<token>`, com a rodada se houver). */
  link: string;
  /** O convite (`pesquisa_envio`) que recebe o desfecho do e-mail. */
  envioId?: string;
  /** T226 — D10: na avaliação, o que ainda falta a quem recebe. */
  pendencia?: PendenciaDaAvaliacao | undefined;
}

/** T226 — D10: o que falta na avaliação 90°/180°. */
export type PendenciaDaAvaliacao = "autoavaliacao" | "time" | "ambos";

/** T226 — D10: a pendência pelos papéis em aberto de quem avalia. */
export function pendenciaDosPapeis(
  papeis: readonly string[],
): PendenciaDaAvaliacao | undefined {
  const auto = papeis.includes("autoavaliacao");
  const time = papeis.some((p) => p !== "autoavaliacao");
  if (auto && time) return "ambos";
  if (auto) return "autoavaliacao";
  if (time) return "time";
  return undefined;
}

/** T226 — D10: o assunto do lembrete da avaliação pelo que falta. */
export function assuntoDoLembreteDaAvaliacao(
  pendencia: PendenciaDaAvaliacao,
  pesquisa: string,
): string {
  switch (pendencia) {
    case "autoavaliacao":
      return `Lembrete: sua autoavaliação em ${pesquisa} está esperando`;
    case "time":
      return `Lembrete: a avaliação do seu time em ${pesquisa} está esperando`;
    case "ambos":
      return `Lembrete: sua autoavaliação e a do seu time em ${pesquisa} estão esperando`;
  }
}

export interface NotificadorDePesquisas {
  /** `true` se o aviso entrou na fila (a pessoa tem e-mail). */
  avisar(aviso: AvisoDePesquisa): Promise<boolean>;
}

/** O desfecho do e-mail → a situação do convite. */
export function situacaoDoConvite(
  d: Pick<DesfechoDoEmail, "situacao">,
): "enviado" | "falhou" | "bloqueado_teste" | null {
  switch (d.situacao) {
    case "enviado":
      return "enviado";
    case "falhou":
    case "expirado":
      return "falhou";
    case "bloqueado_teste":
      return "bloqueado_teste";
    default:
      return null;
  }
}

/** Acrescenta o identificador do clique ao link público. */
export function linkComClique(link: string, envioId?: string): string {
  if (!envioId) return link;
  return `${link}${link.includes("?") ? "&" : "?"}c=${envioId}`;
}

/** O texto próprio do e-mail do onboarding (etapa E-mail do assistente). */
export interface TextoProprio {
  assunto?: string | null;
  titulo?: string | null;
  mensagem?: string | null;
  /** T221 — no modelo "personalizado", as cores entram no e-mail. */
  modelo?: string | null;
  corPrincipal?: string | null;
  corFundo?: string | null;
}

/**
 * O conteúdo do convite ou lembrete. O onboarding pode trocar assunto,
 * título e mensagem (parágrafos separados por linha em branco); a saudação,
 * o botão, o prazo e o rodapé entram sozinhos.
 */
export function conteudoDoAviso(a: {
  tipo: "convite" | "lembrete";
  empresa: string;
  pesquisa: string;
  pessoa: string;
  prazo: string | null;
  caminho: string;
  proprio?: TextoProprio | null;
  /** T226 — D10: na avaliação, o que falta (só no lembrete). */
  pendencia?: PendenciaDaAvaliacao;
}): { assunto: string; conteudo: ConteudoDoEmail } {
  const convite = a.tipo === "convite";
  const proprio = a.proprio ?? {};
  const mensagem = proprio.mensagem?.trim()
    ? proprio.mensagem
        .split(/\n\s*\n/)
        .map((x) => x.trim())
        .filter(Boolean)
    : [
        convite
          ? `${a.empresa} convida você a responder a pesquisa "${a.pesquisa}".`
          : `A pesquisa "${a.pesquisa}" ainda espera a sua resposta.`,
      ];
  const assuntoProprio = proprio.assunto?.trim();
  return {
    assunto: assuntoProprio
      ? convite
        ? assuntoProprio
        : `Lembrete: ${assuntoProprio}`
      : convite
        ? `Convite: ${a.pesquisa}`
        : a.pendencia
          ? assuntoDoLembreteDaAvaliacao(a.pendencia, a.pesquisa)
          : `Lembrete: ${a.pesquisa}`,
    conteudo: {
      empresa: a.empresa,
      titulo:
        proprio.titulo?.trim() ||
        (convite
          ? `Sua opinião em "${a.pesquisa}"`
          : `Ainda dá tempo de responder "${a.pesquisa}"`),
      paragrafos: [
        `Olá, ${primeiroNome(a.pessoa)}.`,
        ...mensagem,
        ...(a.prazo ? [a.prazo] : []),
      ],
      acao: { rotulo: "Responder a pesquisa", caminho: a.caminho },
      ...(proprio.modelo === "personalizado"
        ? {
            cores: {
              principal: proprio.corPrincipal ?? null,
              fundo: proprio.corFundo ?? null,
            },
          }
        : {}),
    },
  };
}

@Injectable()
export class NotificadorPorEmail
  implements NotificadorDePesquisas, OnModuleInit
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly fila: FilaDeEmail,
  ) {}

  onModuleInit(): void {
    this.fila.registrarOuvinte(ORIGEM_PESQUISA_ENVIO, async (d) => {
      const situacao = situacaoDoConvite(d);
      if (!situacao) return;
      // Nunca passa por cima de "respondido" ou "pulado".
      await this.prisma.pesquisaEnvio.updateMany({
        where: {
          id: d.origemId,
          situacao: {
            in: ["aguardando_email", "enviado", "falhou", "bloqueado_teste"],
          },
        },
        data: {
          situacao,
          ...(situacao === "enviado" ? { enviadoEm: new Date() } : {}),
        },
      });
    });
  }

  async avisar(aviso: AvisoDePesquisa): Promise<boolean> {
    const [pesquisa, pessoas] = await Promise.all([
      this.prisma.pesquisa.findFirst({
        where: { id: aviso.pesquisaId, empresaId: aviso.empresaId },
        select: {
          nome: true,
          modelo: true,
          configModelo: true,
          encerraEm: true,
          empresa: { select: { nome: true } },
        },
      }),
      destinatariosDosColaboradores(this.prisma, aviso.empresaId, [
        aviso.colaboradorId,
      ]),
    ]);
    const pessoa = pessoas.get(aviso.colaboradorId);
    if (!pesquisa || !pessoa) return false;
    const prazo = pesquisa.encerraEm
      ? `Ela fica aberta até ${pesquisa.encerraEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`
      : null;
    const { assunto, conteudo } = conteudoDoAviso({
      tipo: aviso.tipo,
      empresa: pesquisa.empresa.nome,
      pesquisa: pesquisa.nome,
      pessoa: pessoa.nome,
      prazo,
      caminho: linkComClique(aviso.link, aviso.envioId),
      ...(aviso.tipo === "lembrete" && aviso.pendencia
        ? { pendencia: aviso.pendencia }
        : {}),
      proprio:
        pesquisa.modelo === "onboarding"
          ? configDoOnboarding(pesquisa.configModelo).email
          : null,
    });
    const r = await this.fila.enfileirar({
      categoria: aviso.tipo,
      destinatario: pessoa.email,
      empresaId: aviso.empresaId,
      assunto,
      conteudo: montarEmail(conteudo),
      ...(aviso.envioId
        ? { origem: ORIGEM_PESQUISA_ENVIO, origemId: aviso.envioId }
        : {}),
    });
    return r !== null;
  }

  /**
   * R-07 — "Enviar teste para mim" do onboarding: o convite com o texto da
   * etapa E-mail, para o próprio e-mail de quem está criando.
   */
  async testeDoOnboarding(
    texto: TextoProprio & { nome?: string | null },
    para: { email: string; nome: string; empresaId: string },
  ): Promise<{ id: string; situacao: string } | null> {
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: para.empresaId },
      select: { nome: true },
    });
    if (!empresa) return null;
    const pesquisa = texto.nome?.trim() || "Pesquisa de onboarding";
    const { assunto, conteudo } = conteudoDoAviso({
      tipo: "convite",
      empresa: empresa.nome,
      pesquisa,
      pessoa: para.nome,
      prazo: null,
      caminho: "#/",
      proprio: texto,
    });
    return this.fila.enfileirar({
      categoria: "teste",
      destinatario: para.email,
      empresaId: para.empresaId,
      assunto: `[Teste] ${assunto}`,
      conteudo: montarEmail({
        ...conteudo,
        observacao:
          "Este é um teste: no envio de verdade, o botão abre a pesquisa da pessoa.",
      }),
    });
  }
}
