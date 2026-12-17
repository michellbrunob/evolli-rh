import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import { Request, Response } from "express";
import { enviarPdf } from "../common/pdf/enviar-pdf";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { FolhaService } from "./folha.service";

type Corpo = Record<string, unknown>;

function objeto(corpo: unknown): Corpo {
  return corpo !== null && typeof corpo === "object" && !Array.isArray(corpo)
    ? (corpo as Corpo)
    : {};
}

const UUID = new ParseUUIDPipe({ version: "4" });

/**
 * T258 — Folha de Pagamento (Remuneração › Folha de Pagamento). RH e DP leem
 * e operam na empresa ativa; o financeiro só lê e exporta; reabrir é do RH; o master técnico (cargo de
 * confiança) tem o acesso do RH (F9, decisão de 14/12/2026). A empresa vem da sessão. Parâmetros nunca se chamam `id` (o
 * `AuthorizationGuard` o trataria como conta de acesso). Tudo `no-store`.
 */
@ApiTags("folha")
@Controller("folha")
@UseGuards(SessionGuard)
export class FolhaController {
  constructor(private readonly folha: FolhaService) {}

  private ctx(actor: AccessUser, req: Request) {
    return { actor, metadata: extractRequestMetadata(req) };
  }

  @Get("configuracao")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Configuração da folha e situação das integrações" })
  configuracao(@CurrentUser() actor: AccessUser, @Req() req: Request) {
    return this.folha.configuracao(this.ctx(actor, req));
  }

  @Put("configuracao")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Salva datas e quem faz a folha" })
  salvarConfiguracao(
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.salvarConfiguracao(objeto(corpo), this.ctx(actor, req));
  }

  @Get("rubricas")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Rubricas da empresa (sistema e criadas pelo RH)" })
  rubricas(@CurrentUser() actor: AccessUser, @Req() req: Request) {
    return this.folha.rubricas(this.ctx(actor, req));
  }

  @Get("colunas")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Colunas da folha da empresa (P-25 a P-29)" })
  colunas(@CurrentUser() actor: AccessUser, @Req() req: Request) {
    return this.folha.colunas(this.ctx(actor, req));
  }

  @Post("colunas")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({
    summary: "Salva as colunas numa operação só (mudanças, novas, exclusões)",
  })
  salvarColunas(
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.salvarColunas(objeto(corpo), this.ctx(actor, req));
  }

  @Post("rubricas")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Cria rubrica da empresa" })
  criarRubrica(
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.criarRubrica(objeto(corpo), this.ctx(actor, req));
  }

  @Patch("rubricas/:rubricaId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Renomeia ou desativa rubrica criada pelo RH" })
  alterarRubrica(
    @Param("rubricaId", UUID) rubricaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.alterarRubrica(
      rubricaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Get("competencias")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Os 12 meses do ano, com a folha de cada um" })
  ano(
    @Query("ano") ano: string | undefined,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.ano(ano, this.ctx(actor, req));
  }

  @Get("atual")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "A folha do cartão de destaque, de qualquer ano" })
  atual(@CurrentUser() actor: AccessUser, @Req() req: Request) {
    return this.folha.atual(this.ctx(actor, req));
  }

  @Post("competencias")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Abre a folha da competência (idempotente)" })
  abrir(
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.abrir(objeto(corpo), this.ctx(actor, req));
  }

  @Get("competencias/previa")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Primeira folha: quem entra e a soma dos salários do cadastro",
  })
  previaDaAbertura(
    @Query("competencia") competencia: string | undefined,
    @Query("diaFechamento") diaFechamento: string | undefined,
    @Query("diaPagamento") diaPagamento: string | undefined,
    @Query("pagamentoMesSeguinte") pagamentoMesSeguinte: string | undefined,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.previaDaAbertura(
      competencia,
      { diaFechamento, diaPagamento, pagamentoMesSeguinte },
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/excluir")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({
    summary: "Exclui a folha não fechada (a competência volta a não criada)",
  })
  excluir(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.excluir(folhaId, objeto(corpo), this.ctx(actor, req));
  }

  @Get(":folhaId")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "A folha: pessoas, totais, rubricas e conferência" })
  detalhe(
    @Param("folhaId", UUID) folhaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.detalhe(folhaId, this.ctx(actor, req));
  }

  @Post(":folhaId/calcular")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({
    summary: "Calcula INSS e IRRF de conferência (P-30 a P-34)",
  })
  calcular(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.calcular(folhaId, objeto(corpo), this.ctx(actor, req));
  }

  @Get(":folhaId/planilha")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "A planilha: pessoas × colunas (P-16)" })
  planilha(
    @Param("folhaId", UUID) folhaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.planilha(folhaId, this.ctx(actor, req));
  }

  @Get(":folhaId/resumo/pdf")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @ApiOperation({ summary: "Resumo da folha para a contabilidade (P-46)" })
  async pdfDoResumo(
    @Param("folhaId", UUID) folhaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const p = await this.folha.pdfDoResumo(folhaId, this.ctx(actor, req));
    enviarPdf(res, p.nome, p.bytes);
  }

  @Post(":folhaId/celulas")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({
    summary: "Grava células da planilha com conflito por célula (P-20, P-21)",
  })
  gravarCelulas(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.gravarCelulas(
      folhaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Get(":folhaId/historico")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Eventos da folha" })
  historico(
    @Param("folhaId", UUID) folhaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.historico(folhaId, this.ctx(actor, req));
  }

  @Post(":folhaId/datas")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Datas e responsável desta folha" })
  alterarDatas(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.alterarDatas(
      folhaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/sincronizar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({
    summary: "Puxa de novo salário e Benefícios (mantém o editado à mão)",
  })
  sincronizar(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.sincronizar(folhaId, objeto(corpo), this.ctx(actor, req));
  }

  @Post(":folhaId/pessoas")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Inclui pessoas ativas no mês" })
  incluirPessoas(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.incluirPessoas(
      folhaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Get(":folhaId/pessoas/:folhaPessoaId")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Prévia individual com memória de cálculo" })
  pessoa(
    @Param("folhaId", UUID) folhaId: string,
    @Param("folhaPessoaId", UUID) folhaPessoaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.pessoa(folhaId, folhaPessoaId, this.ctx(actor, req));
  }

  @Get(":folhaId/pessoas/:folhaPessoaId/pdf")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @ApiOperation({ summary: "PDF da prévia da pessoa (conferência)" })
  async pdfDaPessoa(
    @Param("folhaId", UUID) folhaId: string,
    @Param("folhaPessoaId", UUID) folhaPessoaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const p = await this.folha.pdfDaPessoa(
      folhaId,
      folhaPessoaId,
      this.ctx(actor, req),
    );
    enviarPdf(res, p.nome, p.bytes);
  }

  @Get(":folhaId/pessoas/:folhaPessoaId/escala")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "O que a escala publicada sugere para a folha" })
  escalaDaPessoa(
    @Param("folhaId", UUID) folhaId: string,
    @Param("folhaPessoaId", UUID) folhaPessoaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.escalaDaPessoa(
      folhaId,
      folhaPessoaId,
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/pessoas/:folhaPessoaId/observacao")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Observação do RH para a contabilidade" })
  observacao(
    @Param("folhaId", UUID) folhaId: string,
    @Param("folhaPessoaId", UUID) folhaPessoaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.observacao(
      folhaId,
      folhaPessoaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/pessoas/remover")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Tira várias pessoas só desta competência" })
  removerPessoas(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.removerPessoas(
      folhaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/pessoas/por-cpf")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Busca da planilha por CPF (só devolve quem é)" })
  pessoasPorCpf(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.pessoasPorCpf(
      folhaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/pessoas/:folhaPessoaId/remover")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(204)
  @ApiOperation({ summary: "Tira a pessoa só desta competência" })
  async removerPessoa(
    @Param("folhaId", UUID) folhaId: string,
    @Param("folhaPessoaId", UUID) folhaPessoaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    await this.folha.removerPessoa(
      folhaId,
      folhaPessoaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/pessoas/:folhaPessoaId/lancamentos")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Lança provento, desconto ou valor informado" })
  lancar(
    @Param("folhaId", UUID) folhaId: string,
    @Param("folhaPessoaId", UUID) folhaPessoaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.lancar(
      folhaId,
      folhaPessoaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Patch(":folhaId/lancamentos/:lancamentoId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(204)
  @ApiOperation({
    summary: "Ajusta o valor (com justificativa se veio do cadastro)",
  })
  async alterarLancamento(
    @Param("folhaId", UUID) folhaId: string,
    @Param("lancamentoId", UUID) lancamentoId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    await this.folha.alterarLancamento(
      folhaId,
      lancamentoId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Delete(":folhaId/lancamentos/:lancamentoId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(204)
  @ApiOperation({ summary: "Tira o lançamento (fica no histórico)" })
  async removerLancamento(
    @Param("folhaId", UUID) folhaId: string,
    @Param("lancamentoId", UUID) lancamentoId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    await this.folha.removerLancamento(
      folhaId,
      lancamentoId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/enviar-para-conferencia")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Aberta → em conferência (somente leitura)" })
  enviar(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.conduzir(
      folhaId,
      "enviar_para_conferencia",
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/devolver-para-ajustes")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Em conferência → aberta" })
  devolver(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.conduzir(
      folhaId,
      "devolver_para_ajustes",
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/fechar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({
    summary: "Fecha a folha conferida (sem bloqueios, alertas cientes)",
  })
  fechar(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.conduzir(
      folhaId,
      "fechar",
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post(":folhaId/reabrir")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "reset")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({
    summary: "Reabre a folha fechada (só RH, com justificativa)",
  })
  reabrir(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.folha.conduzir(
      folhaId,
      "reabrir",
      objeto(corpo),
      this.ctx(actor, req),
    );
  }
}
