import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import request from "supertest";
import { GenericContainer, StartedTestContainer, Wait } from "testcontainers";
import { AppModule } from "../src/app.module";
import { ArmazenamentoEmMemoria } from "../src/pessoas/foto-colaborador/armazenamento-de-objetos";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../src/pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  VerificadorFalso,
} from "../src/pessoas/documentos-colaborador/verificador-de-arquivos";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { aplicarLimiteDoCorpo } from "../src/common/corpo-json";
import {
  dataDoDia,
  ehFeriadoNacional,
  hojeEmSaoPaulo,
  somarDias,
  somarMeses,
} from "../src/pessoas/ausencias/calculo-ausencias";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";
import { serializarSemIds } from "./serializar-sem-ids";

/**
 * T224 — Portal do colaborador: convite (uso único, 7 dias, só o hash),
 * ativação em 2 etapas, escopo próprio verificado no servidor (404 para dado
 * de outra pessoa), edição de dados com aprovação do RH, pedido de férias
 * validado no servidor e troca de senha. PostgreSQL real e efêmero
 * (Testcontainers). **Todos os dados são sintéticos** (`example.test`).
 */

jest.setTimeout(600_000);

const API_ROOT = join(__dirname, "..");
const INFRA_POSTGRES_DIR = join(
  __dirname,
  "..",
  "..",
  "..",
  "infra",
  "postgres",
);
const PRISMA_CLI = require.resolve("prisma/build/index.js");
const ADMIN_USER = "admin_test";
const ADMIN_PASSWORD = "admin_test_pw";
const ADMIN_DB = "evolli_test";
const MIGRATOR_PASSWORD = "migrator_test_pw";
const APP_PASSWORD = "app_test_pw";
const SENHA_PADRAO = "Uma1!Sintetica#2026";
const SENHA_DO_PORTAL = "Portal2026sintetica";

const HOJE = hojeEmSaoPaulo();
/** Mais de um ano de casa: já há saldo de férias. */
const ADMISSAO = somarMeses(HOJE, -14);

/** CPFs sintéticos válidos (dígitos verificadores corretos). */
const CPF_A = "52998224725";
const CPF_B = "11144477735";
const CPF_D = "39053344705";

interface Credencial {
  cookie: string;
  csrfToken: string;
}

async function runInfraScript(
  container: StartedTestContainer,
  fileName: string,
  extraArgs: string[],
): Promise<void> {
  const containerPath = `/tmp/${fileName}`;
  await container.copyFilesToContainer([
    { source: join(INFRA_POSTGRES_DIR, fileName), target: containerPath },
  ]);
  const result = await container.exec(
    [
      "psql",
      "-U",
      ADMIN_USER,
      "-d",
      ADMIN_DB,
      "-v",
      "ON_ERROR_STOP=1",
      ...extraArgs,
      "-f",
      containerPath,
    ],
    { env: { PGPASSWORD: ADMIN_PASSWORD } },
  );
  if (result.exitCode !== 0) {
    throw new Error(`Falha ao executar ${fileName}: ${result.output}`);
  }
}

/** Uma segunda-feira daqui a pelo menos `dias`, sem feriado nos 2 seguintes. */
function segundaDepoisDe(dias: number): string {
  let d = somarDias(HOJE, dias);
  for (;;) {
    const semana = dataDoDia(d).getUTCDay();
    if (
      semana === 1 &&
      !ehFeriadoNacional(somarDias(d, 1)) &&
      !ehFeriadoNacional(somarDias(d, 2)) &&
      !ehFeriadoNacional(d)
    ) {
      return d;
    }
    d = somarDias(d, 1);
  }
}

describe("T224 — Portal do colaborador (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let migratorUrl: string;
  let master: Credencial;
  let rhA: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;
  let empresaA: string;
  let empresaB: string;
  let pessoaA: { id: string; email: string };
  let pessoaB: { id: string; email: string };
  let pessoaSemEmail: { id: string };
  let pessoaD: { id: string; email: string };
  let pessoaDeB: { id: string; email: string };
  const outrosPapeis: [string, Credencial][] = [];
  let portalA: Credencial;

  const agent = () => request(app.getHttpServer());

  async function login(email: string, senha = SENHA_PADRAO) {
    const r = await agent()
      .post("/v1/auth/login")
      .send({ email, password: senha })
      .expect(200);
    return credencialDe(r);
  }
  function credencialDe(r: request.Response): Credencial {
    const cookies = r.headers["set-cookie"] as unknown as string[];
    return {
      cookie: cookies
        .find((c) => c.startsWith("evolli_session="))!
        .split(";")[0]!,
      csrfToken: r.body.csrfToken,
    };
  }
  const comCsrf = (t: request.Test, c: Credencial) =>
    t.set("Cookie", c.cookie).set("x-csrf-token", c.csrfToken);
  const post = (rota: string, c: Credencial) => comCsrf(agent().post(rota), c);
  const put = (rota: string, c: Credencial) => comCsrf(agent().put(rota), c);
  const get = (rota: string, c: Credencial) =>
    agent().get(rota).set("Cookie", c.cookie);
  const publico = (rota: string) => agent().post(rota);

  async function criarDireto(
    email: string,
    role: string,
    companyId: string | null,
  ) {
    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    await prisma.accessUser.create({
      data: {
        email,
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: role as never,
        companyId,
        status: "active",
      },
    });
    return login(email);
  }

  let sequencia = 0;
  async function admitir(
    empresaId: string,
    cred: Credencial,
    opcoes: { cpf?: string; semEmail?: boolean } = {},
  ): Promise<{ id: string; email: string }> {
    sequencia += 1;
    const base = camposObrigatoriosAdmissao();
    const email = base.contatos.emailPessoal;
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...base,
        ...(await lotacaoMinima(appUrl, empresaId)),
        perfilPessoal: {
          dataNascimento: "1990-01-15",
          ...(opcoes.cpf ? { cpf: opcoes.cpf } : {}),
        },
        contatos: opcoes.semEmail
          ? { celular: base.contatos.celular }
          : base.contatos,
        nome: `Pessoa Portal ${String.fromCharCode(65 + (sequencia % 26))}${sequencia}`,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
      .send()
      .expect(201);
    return { id: r.body.id, email };
  }

  /** O token do último e-mail de convite (só o e-mail o tem; o banco, não). */
  async function tokenDoUltimoConvite(colaboradorId: string): Promise<string> {
    const convite = await prisma.portalConvite.findFirstOrThrow({
      where: { colaboradorId },
      orderBy: { criadoEm: "desc" },
    });
    const email = await prisma.emailEnvio.findFirstOrThrow({
      where: { origem: "portal_convite", origemId: convite.id },
    });
    const casado = /#\/portal\/ativar\?token=([A-Za-z0-9_%-]+)/.exec(
      email.texto ?? "",
    );
    return decodeURIComponent(casado![1]!);
  }

  beforeAll(async () => {
    container = await new GenericContainer("postgres:16-alpine")
      .withEnvironment({
        POSTGRES_USER: ADMIN_USER,
        POSTGRES_PASSWORD: ADMIN_PASSWORD,
        POSTGRES_DB: ADMIN_DB,
      })
      .withExposedPorts(5432)
      .withWaitStrategy(
        Wait.forLogMessage(/database system is ready to accept connections/, 2),
      )
      .start();
    const host = container.getHost();
    const port = container.getMappedPort(5432);
    await runInfraScript(container, "01_create_roles.sql", [
      "-v",
      `migrator_password=${MIGRATOR_PASSWORD}`,
      "-v",
      `app_password=${APP_PASSWORD}`,
    ]);
    await runInfraScript(container, "02_schema_and_grants.sql", []);
    await runInfraScript(container, "04_extensions.sql", []);
    migratorUrl = `postgresql://evolli_migrator:${MIGRATOR_PASSWORD}@${host}:${port}/${ADMIN_DB}?schema=app`;
    appUrl = `postgresql://evolli_app:${APP_PASSWORD}@${host}:${port}/${ADMIN_DB}?schema=app`;
    execFileSync(
      process.execPath,
      [PRISMA_CLI, "migrate", "deploy", "--schema=prisma/schema.prisma"],
      {
        cwd: API_ROOT,
        env: {
          ...process.env,
          DATABASE_URL: migratorUrl,
          MIGRATE_DATABASE_URL: migratorUrl,
        },
        stdio: "pipe",
      },
    );
    process.env.DATABASE_URL = appUrl;
    // Sem SMTP: os e-mails ficam pendentes na fila (o conteúdo fica gravado).
    delete process.env.SMTP_HOST;
    delete process.env.EMAIL_REMETENTE;
    delete process.env.EMAIL_URL_DO_SISTEMA;
    prisma = new PrismaClient({ datasources: { db: { url: appUrl } } });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ARMAZENAMENTO_DE_DOCUMENTOS)
      .useValue(new ArmazenamentoEmMemoria())
      .overrideProvider(VERIFICADOR_DE_ARQUIVOS)
      .useValue(new VerificadorFalso())
      .compile();
    const expressApp =
      moduleRef.createNestApplication<NestExpressApplication>();
    aplicarLimiteDoCorpo(expressApp);
    app = expressApp;
    app.use(requestIdMiddleware);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    master = await criarDireto(
      "master.portal@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("PRTA");
    empresaB = await empresa("PRTB");
    const criarUsuario = async (
      email: string,
      role: string,
      companyId: string,
    ) => {
      await post("/v1/users", master)
        .send({ email, password: SENHA_PADRAO, role, companyId })
        .expect(201);
      return login(email);
    };
    rhA = await criarUsuario("rh.prta@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.prta@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.prtb@example.test", "rh", empresaB);
    for (const papel of ["gestor", "financeiro", "auditor", "dpo"]) {
      outrosPapeis.push([
        papel,
        await criarDireto(`${papel}.prta@example.test`, papel, empresaA),
      ]);
    }
    pessoaA = await admitir(empresaA, rhA, { cpf: CPF_A });
    pessoaB = await admitir(empresaA, rhA, { cpf: CPF_B });
    pessoaSemEmail = await admitir(empresaA, rhA, { semEmail: true });
    pessoaD = await admitir(empresaA, rhA, { cpf: CPF_D });
    pessoaDeB = await admitir(empresaB, rhB, { cpf: CPF_A });
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  // -----------------------------------------------------------------------
  it("banco: o schema bate com as migrations (sem diferença)", () => {
    const saida = execFileSync(
      process.execPath,
      [
        PRISMA_CLI,
        "migrate",
        "diff",
        "--from-url",
        migratorUrl,
        "--to-schema-datamodel",
        "prisma/schema.prisma",
        "--exit-code",
      ],
      {
        cwd: API_ROOT,
        env: { ...process.env, DATABASE_URL: migratorUrl },
        stdio: "pipe",
        encoding: "utf8",
      },
    );
    expect(saida).toContain("No difference detected");
  });

  // -----------------------------------------------------------------------
  describe("convites (RH)", () => {
    it("só RH, DP e o master; os demais papéis, 403", async () => {
      for (const [, cred] of outrosPapeis) {
        await get("/v1/portal/convites", cred).expect(403);
        await post("/v1/portal/convites", cred)
          .send({ colaboradorIds: [pessoaA.id] })
          .expect(403);
      }
      await get("/v1/portal/convites", dpA).expect(200);
    });

    it("a situação de cada pessoa ativa, com e sem e-mail", async () => {
      const r = await get("/v1/portal/convites", rhA).expect(200);
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.body.resumo).toMatchObject({
        ativos: 4,
        comEmail: 3,
        comEmailNoCadastro: 3,
        semEmail: 1,
        noPortal: 0,
        prontos: 3,
      });
      const semEmail = r.body.pessoas.find(
        (p: { colaboradorId: string }) => p.colaboradorId === pessoaSemEmail.id,
      );
      expect(semEmail.situacao).toBe("sem_email");
    });

    it("pessoa de outra empresa: 404 na ficha e indisponível no envio", async () => {
      await get(`/v1/portal/convites/${pessoaA.id}`, rhB).expect(404);
      const r = await post("/v1/portal/convites", rhB)
        .send({ colaboradorIds: [pessoaA.id] })
        .expect(200);
      expect(r.body.resultados).toEqual([
        { colaboradorId: pessoaA.id, resultado: "indisponivel" },
      ]);
      expect(
        await prisma.portalConvite.count({
          where: { colaboradorId: pessoaA.id },
        }),
      ).toBe(0);
    });

    it("envio em lote: só quem tem e-mail; o token só no e-mail (hash no banco)", async () => {
      const r = await post("/v1/portal/convites", rhA)
        .send({ colaboradorIds: [pessoaA.id, pessoaB.id, pessoaSemEmail.id] })
        .expect(200);
      expect(r.body.enviados).toBe(2);
      expect(r.body.resultados).toContainEqual({
        colaboradorId: pessoaSemEmail.id,
        resultado: "sem_email",
      });
      const token = await tokenDoUltimoConvite(pessoaA.id);
      const convite = await prisma.portalConvite.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id },
      });
      expect(convite.tokenHash).toBe(
        createHash("sha256").update(token, "utf8").digest("hex"),
      );
      expect(JSON.stringify(convite)).not.toContain(token);
      // Validade de 7 dias.
      const dias =
        (convite.expiraEm.getTime() - convite.criadoEm.getTime()) /
        (24 * 60 * 60 * 1000);
      expect(Math.round(dias)).toBe(7);
      const email = await prisma.emailEnvio.findFirstOrThrow({
        where: { origemId: convite.id },
      });
      expect(email.categoria).toBe("convite");
      expect(email.assunto).toContain("Portal do Colaborador");
      // A trilha leva só ids: nunca o e-mail, o token ou o CPF.
      const trilha = await prisma.auditEvent.findMany({
        where: { resource: "portal_convite" },
      });
      expect(trilha.map((e) => e.action)).toContain("portal_convite_enviado");
      const texto = JSON.stringify(trilha);
      for (const segredo of [token, pessoaA.email, CPF_A]) {
        expect(texto).not.toContain(segredo);
      }
    });

    it("prévia do e-mail com link de exemplo", async () => {
      const r = await get(
        `/v1/portal/convites/previa?colaboradorId=${pessoaA.id}`,
        rhA,
      ).expect(200);
      expect(r.body.para).toBe(pessoaA.email);
      expect(r.body.html).toContain("token=exemplo");
      expect(r.body.html).toContain("Confirmar meu e-mail");
      // D-25 — o "De:" da janela (remetente configurado, ou nulo).
      expect(r.body).toHaveProperty("de");
      // D-26 — a moldura do celular com a saudação e os atalhos.
      expect(r.body.html).toContain("Holerite");
      expect(r.body.html).toContain("Novo");
      // F-27 — sem pessoa escolhida, a prévia usa a 1ª que pode receber agora
      // (com e-mail e sem conta), em ordem de nome: título e "Para" dela.
      const lista = await get("/v1/portal/convites", rhA).expect(200);
      const primeira = (
        lista.body.pessoas as {
          nome: string;
          email: string | null;
          situacao: string;
        }[]
      ).find(
        (p) =>
          p.email !== null &&
          (p.situacao === "nao_convidado" || p.situacao === "expirado"),
      );
      const geral = await get("/v1/portal/convites/previa", rhA).expect(200);
      if (primeira) {
        expect(geral.body.para).toBe(primeira.email);
        expect(geral.body.assunto).toBe(
          `${primeira.nome.split(" ")[0]}, a Empresa PRTA liberou seu acesso ao Portal do Colaborador`,
        );
      } else {
        expect(geral.body.para).toBeNull();
      }
    });

    it("aniversariantes: só da empresa do RH, só dia e mês (sem o ano)", async () => {
      const r = await get("/v1/portal/aniversariantes", rhA).expect(200);
      expect(r.headers["cache-control"]).toBe("no-store");
      const lista = r.body.aniversariantes as {
        colaboradorId: string;
        nome: string;
        mesDia: string;
      }[];
      expect(lista.length).toBeGreaterThan(0);
      expect(lista.length).toBeLessThanOrEqual(5);
      for (const p of lista) {
        expect(Object.keys(p).sort()).toEqual([
          "colaboradorId",
          "mesDia",
          "nome",
        ]);
        expect(p.mesDia).toMatch(/^\d{2}-\d{2}$/);
      }
      expect(serializarSemIds(r.body)).not.toContain("1990");
      const ids = lista.map((p) => p.colaboradorId);
      expect(ids).not.toContain(pessoaDeB.id);
      const deB = await get("/v1/portal/aniversariantes", rhB).expect(200);
      expect(
        deB.body.aniversariantes.map(
          (p: { colaboradorId: string }) => p.colaboradorId,
        ),
      ).not.toContain(pessoaA.id);
      for (const [, cred] of outrosPapeis) {
        await get("/v1/portal/aniversariantes", cred).expect(403);
      }
    });

    it("reenviar: espera 5 minutos e revoga o link anterior (uso único)", async () => {
      const antigo = await tokenDoUltimoConvite(pessoaB.id);
      // O lote da gaveta inclui quem já tem convite; logo depois do envio, o
      // reenvio espera o intervalo mínimo (protege a cota de e-mails).
      const cedo = await post("/v1/portal/convites", rhA)
        .send({ colaboradorIds: [pessoaB.id] })
        .expect(200);
      expect(cedo.body.resultados).toEqual([
        { colaboradorId: pessoaB.id, resultado: "recente" },
      ]);
      expect(await tokenDoUltimoConvite(pessoaB.id)).toBe(antigo);
      // O resumo: "Com e-mail" = quem pode receber agora; os convidados à parte.
      const lista = await get("/v1/portal/convites", rhA).expect(200);
      expect(lista.body.resumo.comEmail).toBe(lista.body.resumo.prontos);
      expect(lista.body.resumo.convidados).toBeGreaterThanOrEqual(1);
      expect(lista.body.resumo.comEmailNoCadastro).toBeGreaterThanOrEqual(
        lista.body.resumo.comEmail + lista.body.resumo.convidados,
      );
      // Passado o intervalo, o reenvio sai.
      await prisma.portalConvite.updateMany({
        where: { colaboradorId: pessoaB.id, usadoEm: null, revogadoEm: null },
        data: { criadoEm: new Date(Date.now() - 6 * 60 * 1000) },
      });
      await post("/v1/portal/convites", rhA)
        .send({ colaboradorIds: [pessoaB.id] })
        .expect(200);
      const novo = await tokenDoUltimoConvite(pessoaB.id);
      expect(novo).not.toBe(antigo);
      const r = await publico("/v1/portal/ativacao/abrir")
        .send({ token: antigo })
        .expect(404);
      expect(r.body.codigo).toBe("convite_invalido");
      await publico("/v1/portal/ativacao/abrir")
        .send({ token: novo })
        .expect(200);
      expect(
        await prisma.portalConvite.count({
          where: { colaboradorId: pessoaB.id, usadoEm: null, revogadoEm: null },
        }),
      ).toBe(1);
    });
  });

  // -----------------------------------------------------------------------
  describe("ativação", () => {
    it("link desconhecido: 404 convite_invalido", async () => {
      const r = await publico("/v1/portal/ativacao/abrir")
        .send({ token: "nao-existe-este-token-sintetico" })
        .expect(404);
      expect(r.body.codigo).toBe("convite_invalido");
    });

    it("expirado (7 dias): 410 convite_expirado, na abertura e no fim", async () => {
      await post("/v1/portal/convites", rhA)
        .send({ colaboradorIds: [pessoaD.id] })
        .expect(200);
      const token = await tokenDoUltimoConvite(pessoaD.id);
      await prisma.portalConvite.updateMany({
        where: { colaboradorId: pessoaD.id, usadoEm: null, revogadoEm: null },
        data: { expiraEm: new Date(Date.now() - 1000) },
      });
      const r = await publico("/v1/portal/ativacao/abrir")
        .send({ token })
        .expect(410);
      expect(r.body.codigo).toBe("convite_expirado");
      await publico("/v1/portal/ativacao/concluir")
        .send({ token, cpf: CPF_D, senha: SENHA_DO_PORTAL, aceiteTermos: true })
        .expect(410);
      expect(
        await prisma.accessUser.count({ where: { email: pessoaD.email } }),
      ).toBe(0);
      const lista = await get("/v1/portal/convites", rhA).expect(200);
      expect(
        lista.body.pessoas.find(
          (p: { colaboradorId: string }) => p.colaboradorId === pessoaD.id,
        ).situacao,
      ).toBe("expirado");
    });

    it("CPF: cinco erros revogam o link", async () => {
      const token = await tokenDoUltimoConvite(pessoaB.id);
      const aberto = await publico("/v1/portal/ativacao/abrir")
        .send({ token })
        .expect(200);
      expect(aberto.body).toEqual({
        primeiroNome: "Pessoa",
        empresa: "Empresa PRTA",
      });
      for (let i = 4; i >= 0; i -= 1) {
        const r = await publico("/v1/portal/ativacao/confirmar")
          .send({ token, cpf: "123.456.789-09" })
          .expect(422);
        expect(r.body).toMatchObject({
          codigo: "cpf_nao_confere",
          restantes: i,
        });
      }
      await publico("/v1/portal/ativacao/confirmar")
        .send({ token, cpf: CPF_B })
        .expect(404);
    });

    it("etapa 1 devolve o login e o telefone só depois do CPF certo", async () => {
      const token = await tokenDoUltimoConvite(pessoaA.id);
      const r = await publico("/v1/portal/ativacao/confirmar")
        .send({ token, cpf: "529.982.247-25" })
        .expect(200);
      expect(r.body).toEqual({
        emailLogin: pessoaA.email,
        telefone: "+5511900000000",
      });
    });

    it("etapa 2: senha fraca, sem aceite e CPF errado são recusados", async () => {
      const token = await tokenDoUltimoConvite(pessoaA.id);
      // T243 — a regra única: 12+ caracteres, letra e número.
      const recusas: [string, string[]][] = [
        ["Sintetica1a", ["too_short"]],
        ["Sinteticaabc", ["missing_number"]],
        ["123456789012", ["missing_letter"]],
        ["password1234", ["common_password"]],
      ];
      for (const [senha, faltas] of recusas) {
        const fraca = await publico("/v1/portal/ativacao/concluir")
          .send({ token, cpf: CPF_A, senha, aceiteTermos: true })
          .expect(422);
        expect(fraca.body.codigo).toBe("senha_fraca");
        expect(fraca.body.faltas).toEqual(faltas);
        expect(JSON.stringify(fraca.body)).not.toContain(senha);
      }
      await publico("/v1/portal/ativacao/concluir")
        .send({
          token,
          cpf: CPF_A,
          senha: SENHA_DO_PORTAL,
          aceiteTermos: false,
        })
        .expect(400);
      await publico("/v1/portal/ativacao/concluir")
        .send({ token, cpf: CPF_B, senha: SENHA_DO_PORTAL, aceiteTermos: true })
        .expect(422);
    });

    it("cria a conta, entra e o link não serve mais (uso único)", async () => {
      const token = await tokenDoUltimoConvite(pessoaA.id);
      const r = await publico("/v1/portal/ativacao/concluir")
        .send({
          token,
          cpf: CPF_A,
          senha: SENHA_DO_PORTAL,
          aceiteTermos: true,
          telefone: "(21) 98888-7777",
        })
        .expect(200);
      portalA = credencialDe(r);
      const eu = await get("/v1/users/me", portalA).expect(200);
      expect(eu.body.role).toBe("colaborador");
      const conta = await prisma.accessUser.findUniqueOrThrow({
        where: { email: pessoaA.email },
      });
      expect(conta.passwordHash).not.toContain(SENHA_DO_PORTAL);
      expect(conta.passwordHash.startsWith("$argon2")).toBe(true);
      const usado = await publico("/v1/portal/ativacao/concluir")
        .send({ token, cpf: CPF_A, senha: SENHA_DO_PORTAL, aceiteTermos: true })
        .expect(410);
      expect(usado.body.codigo).toBe("convite_usado");
      await publico("/v1/portal/ativacao/abrir").send({ token }).expect(410);
      // O telefone novo virou pedido ao RH (não mudou o cadastro sozinho).
      const alt = await prisma.portalAlteracaoDados.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id },
      });
      expect(alt.situacao).toBe("pendente");
      expect(alt.mudancas).toEqual({
        celular: { de: "+5511900000000", para: "+5521988887777" },
      });
      // Login normal na tela única.
      await login(pessoaA.email, SENHA_DO_PORTAL);
      const lista = await get("/v1/portal/convites", rhA).expect(200);
      expect(lista.body.resumo.noPortal).toBe(1);
      // Já no Portal: não recebe outro convite.
      const de_novo = await post("/v1/portal/convites", rhA)
        .send({ colaboradorIds: [pessoaA.id] })
        .expect(200);
      expect(de_novo.body.resultados[0].resultado).toBe("no_portal");
      // A ficha mostra quando a conta foi criada e o último acesso.
      const ficha = await get(`/v1/portal/convites/${pessoaA.id}`, rhA).expect(
        200,
      );
      expect(ficha.body.situacao).toBe("no_portal");
      expect(ficha.body.contaCriadaEm).toBe(conta.createdAt.toISOString());
      expect(typeof ficha.body.ultimoAcessoEm).toBe("string");
      expect(
        new Date(ficha.body.ultimoAcessoEm).getTime(),
      ).toBeGreaterThanOrEqual(conta.createdAt.getTime());
      // Escopo: o RH de outra empresa não vê a conta nem o acesso.
      await get(`/v1/portal/convites/${pessoaA.id}`, rhB).expect(404);
      // Quem não está no Portal: sem conta nem acesso.
      const semConta = await get(
        `/v1/portal/convites/${pessoaSemEmail.id}`,
        rhA,
      ).expect(200);
      expect(semConta.body.contaCriadaEm).toBeNull();
      expect(semConta.body.ultimoAcessoEm).toBeNull();
    });

    it("primeiro acesso: resposta neutra; reenvia só a quem o RH convidou", async () => {
      const antes = await prisma.emailEnvio.count();
      await publico("/v1/portal/primeiro-acesso")
        .send({ email: "ninguem.cadastrado@example.test" })
        .expect(202);
      expect(await prisma.emailEnvio.count()).toBe(antes);
      await publico("/v1/portal/primeiro-acesso")
        .send({ email: pessoaB.email })
        .expect(202);
      expect(await prisma.emailEnvio.count()).toBe(antes + 1);
      // O link novo abre (o revogado pelos 5 CPFs ficou para trás).
      const token = await tokenDoUltimoConvite(pessoaB.id);
      await publico("/v1/portal/ativacao/abrir").send({ token }).expect(200);
    });

    it("primeiro acesso: sem link novo com convite aberto há menos de 5 minutos; limite só por IP", async () => {
      const antes = await prisma.emailEnvio.count();
      const abertos = () =>
        prisma.portalConvite.count({ where: { colaboradorId: pessoaB.id } });
      const convites = await abertos();
      await publico("/v1/portal/primeiro-acesso")
        .send({ email: pessoaB.email })
        .expect(202);
      expect(await prisma.emailEnvio.count()).toBe(antes);
      expect(await abertos()).toBe(convites);
      // Já foram 3 pedidos deste IP; com e-mails diferentes, o 6º para.
      for (const n of [1, 2]) {
        await publico("/v1/portal/primeiro-acesso")
          .send({ email: `outro.${n}@example.test` })
          .expect(202);
      }
      await publico("/v1/portal/primeiro-acesso")
        .send({ email: "outro.3@example.test" })
        .expect(429);
    });
  });

  // -----------------------------------------------------------------------
  describe("escopo próprio (D4)", () => {
    it("o RH, o DP e o gestor não entram nas rotas do Portal", async () => {
      const rh = await get("/v1/portal/eu", rhA).expect(403);
      // Quem não é colaborador recebe o 403 de sempre, sem código.
      expect(rh.body.codigo).toBeUndefined();
      await get("/v1/portal/eu", dpA).expect(403);
      await get("/v1/portal/eu", outrosPapeis[0]![1]).expect(403);
    });

    it("a conta do Portal não entra nas rotas do RH", async () => {
      await get("/v1/portal/convites", portalA).expect(403);
      await get(`/v1/colaboradores/${pessoaB.id}`, portalA).expect(403);
      await get(`/v1/colaboradores/${pessoaB.id}/ferias`, portalA).expect(403);
      await get("/v1/portal/alteracoes", portalA).expect(403);
    });

    it("perfil e dados: só os da própria pessoa", async () => {
      const r = await get("/v1/portal/eu", portalA).expect(200);
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.body).toMatchObject({
        emailLogin: pessoaA.email,
        empresa: { nome: "Empresa PRTA" },
        tipoVinculo: "clt",
      });
      const dados = await get("/v1/portal/eu/dados", portalA).expect(200);
      expect(dados.body.pessoais.cpf).toBe(CPF_A);
      expect(dados.body.contatos.emailPessoal).toBe(pessoaA.email);
      // Parâmetros de outra pessoa no pedido são ignorados.
      const comParametro = await get(
        `/v1/portal/eu/dados?colaboradorId=${pessoaB.id}`,
        portalA,
      );
      expect([200, 400]).toContain(comParametro.status);
      if (comParametro.status === 200) {
        expect(comParametro.body.pessoais.cpf).toBe(CPF_A);
      }
    });

    it("T242 (R-227) — a leitura dos próprios dados (com salário) pelo Portal vai para a trilha", async () => {
      const contar = () =>
        prisma.auditEvent.count({
          where: {
            action: "pessoas_salario_consultado" as never,
            resourceId: pessoaA.id,
            actorRole: "colaborador",
          },
        });
      const antes = await contar();
      await get("/v1/portal/eu/dados", portalA).expect(200);
      expect(await contar()).toBe(antes + 1);
    });

    it("documento de outra pessoa: 404; o próprio baixa", async () => {
      const pdf = (n: number) =>
        Buffer.from(
          `%PDF-1.4\n% sintetico ${n}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`,
        );
      const envio = (colaboradorId: string, n: number) =>
        post(`/v1/colaboradores/${colaboradorId}/documentos`, rhA)
          .set("Content-Type", "application/octet-stream")
          .set("x-evolli-documento-categoria", "rg")
          .set("x-evolli-documento-tipo", "application/pdf")
          .set("x-evolli-documento-extensao", "pdf")
          .send(pdf(n))
          .expect(201);
      const deB = await envio(pessoaB.id, 1);
      const deA = await envio(pessoaA.id, 2);
      await get(
        `/v1/portal/eu/documentos/${deB.body.id}/arquivo`,
        portalA,
      ).expect(404);
      const lista = await get("/v1/portal/eu/documentos", portalA).expect(200);
      expect(lista.body.map((d: { id: string }) => d.id)).toEqual([
        deA.body.id,
      ]);
      const baixado = await get(
        `/v1/portal/eu/documentos/${deA.body.id}/arquivo`,
        portalA,
      ).expect(200);
      expect(baixado.headers["cache-control"]).toBe("private, no-store");
    });

    it("anexar pelo Portal: entra aguardando a revisão do RH", async () => {
      const r = await post("/v1/portal/eu/documentos", portalA)
        .set("Content-Type", "application/octet-stream")
        .set("x-evolli-documento-categoria", "comprovante_endereco")
        .set("x-evolli-documento-tipo", "application/pdf")
        .set("x-evolli-documento-extensao", "pdf")
        .send(
          Buffer.from(
            "%PDF-1.4\n% sintetico 9\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
          ),
        )
        .expect(201);
      expect(r.body.origem).toBe("portal");
      const versao = await prisma.versaoDocumentoColaborador.findFirstOrThrow({
        where: { documentoId: r.body.id },
      });
      expect(versao.revisao).toBe("aguardando_revisao");
      expect(versao.origem).toBe("portal");
    });

    it("ausência de outra pessoa: 404 ao cancelar", async () => {
      const deB = await post("/v1/ausencias", rhA)
        .send({
          colaboradorId: pessoaB.id,
          tipo: "day_off",
          inicio: somarDias(HOJE, 70),
          fim: somarDias(HOJE, 70),
          aprovada: false,
        })
        .expect(201);
      await post(`/v1/portal/eu/ferias/${deB.body.id}/cancelar`, portalA)
        .send()
        .expect(404);
      const linha = await prisma.ausencia.findUniqueOrThrow({
        where: { id: deB.body.id },
      });
      expect(linha.status).toBe("aguardando_rh");
      const ferias = await get("/v1/portal/eu/ferias", portalA).expect(200);
      expect(
        ferias.body.historico.some((a: { id: string }) => a.id === deB.body.id),
      ).toBe(false);
    });

    it("1:1: só as próprias, nunca a nota privada", async () => {
      const minha = await post("/v1/reunioes-1a1", rhA)
        .send({ colaboradorId: pessoaA.id, gestorId: null, data: HOJE })
        .expect(201);
      await put(`/v1/reunioes-1a1/${minha.body.id}/nota`, rhA)
        .send({ notaPrivada: "Nota privada sintética do RH" })
        .expect((r) => expect([200, 204]).toContain(r.status));
      const deB = await post("/v1/reunioes-1a1", rhA)
        .send({ colaboradorId: pessoaB.id, gestorId: null, data: HOJE })
        .expect(201);
      const r = await get("/v1/portal/eu/desenvolvimento", portalA).expect(200);
      const ids = r.body.reunioes.map((x: { id: string }) => x.id);
      expect(ids).toContain(minha.body.id);
      expect(ids).not.toContain(deB.body.id);
      expect(JSON.stringify(r.body)).not.toContain("Nota privada sintética");
      expect(JSON.stringify(r.body)).not.toMatch(/notaPrivada/);
    });

    it("pesquisa: abre a própria sem CPF de novo; a de que não participa, 404", async () => {
      const estrutura = [
        {
          id: "s1",
          titulo: "Geral",
          descricao: null,
          perguntas: [
            {
              id: "gosta",
              tipo: "sim_nao",
              texto: "Você recomendaria trabalhar aqui?",
              rotulo: null,
              descricao: null,
              obrigatoria: true,
              config: { respostaBoa: "sim" },
              condicao: null,
            },
          ],
        },
      ];
      const criar = async (participantes: string[]) => {
        const p = await post("/v1/pesquisas", rhA)
          .send({
            nome: "Pulso sintético",
            boasVindas: "Leva poucos minutos.",
            modelo: "pulso",
            identificacao: "identificada",
            secoes: estrutura,
            participantes: { todos: false, colaboradorIds: participantes },
            encerraEm: null,
            minimoPorGrupo: 3,
          })
          .expect(201);
        await post(`/v1/pesquisas/${p.body.id}/publicar`, rhA)
          .send()
          .expect(200);
        return p.body.id as string;
      };
      const minha = await criar([pessoaA.id]);
      const deB = await criar([pessoaB.id]);
      const lista = await get("/v1/portal/eu/pesquisas", portalA).expect(200);
      expect(lista.body.paraResponder.map((p: { id: string }) => p.id)).toEqual(
        [minha],
      );
      await post(`/v1/portal/eu/pesquisas/${deB}/abrir`, portalA)
        .send()
        .expect(404);
      const aberta = await post(
        `/v1/portal/eu/pesquisas/${minha}/abrir`,
        portalA,
      )
        .send()
        .expect(200);
      expect(aberta.body.passe).toEqual(expect.any(String));
      // O passe serve na rota pública de resposta, uma vez.
      await agent()
        .post(`/v1/publico/pesquisas/${aberta.body.token}/respostas`)
        .send({
          passe: aberta.body.passe,
          respostas: [{ perguntaId: "gosta", valor: "sim" }],
        })
        .expect((r) => expect([200, 201, 204]).toContain(r.status));
      const depois = await get("/v1/portal/eu/pesquisas", portalA).expect(200);
      expect(depois.body.paraResponder).toEqual([]);
      expect(depois.body.respondidas.map((p: { id: string }) => p.id)).toEqual([
        minha,
      ]);
    });
  });

  // -----------------------------------------------------------------------
  describe("T234 — calendário do Portal (R-20, D17)", () => {
    // Um janeiro bem à frente: sem choque com as datas das outras provas.
    const ANO = Number(HOJE.slice(0, 4)) + 2;
    const MES = `${ANO}-01`;

    it("feriado local só da unidade da pessoa (ou sem unidade); aniversário sem idade; só as próprias ausências", async () => {
      const vinculo = await prisma.vinculoFuncional.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id, empresaId: empresaA },
        select: {
          alocacoes: {
            where: { vigenteAte: null },
            select: { unidadeOrganizacionalId: true },
          },
        },
      });
      const unidadeDaPessoa = vinculo.alocacoes[0]!.unidadeOrganizacionalId!;
      const outra = await prisma.unidadeOrganizacional.create({
        data: { empresaId: empresaA, codigo: "T234_UB", nome: "Unidade B" },
      });
      const autor = await prisma.accessUser.findFirstOrThrow({
        where: { role: "rh", companyId: empresaA },
        select: { id: true },
      });
      const feriado = (
        dia: string,
        nome: string,
        unidadeIds: string[],
        tipo = "municipal",
      ) =>
        prisma.escalaFeriadoLocal.create({
          data: {
            empresaId: empresaA,
            data: new Date(`${MES}-${dia}T00:00:00Z`),
            nome,
            tipo,
            unidadeIds,
            criadoPorUserId: autor.id,
          },
        });
      await feriado("20", "Local de todos", []);
      await feriado("23", "Ponto de todos", [], "ponto_facultativo");
      await feriado("21", "Local da unidade da pessoa", [unidadeDaPessoa]);
      await feriado("22", "Local da outra unidade", [outra.id]);
      const ausencia = async (colaboradorId: string, dia: string) =>
        (
          await post("/v1/ausencias", rhA)
            .send({
              colaboradorId,
              tipo: "day_off",
              inicio: `${MES}-${dia}`,
              fim: `${MES}-${dia}`,
              aprovada: true,
            })
            .expect(201)
        ).body.id as string;
      const minha = await ausencia(pessoaA.id, "26");
      const alheia = await ausencia(pessoaB.id, "27");

      const r = await get(
        `/v1/portal/eu/calendario?mes=${MES}`,
        portalA,
      ).expect(200);
      const nomes = r.body.feriados.map((f: { nome: string }) => f.nome);
      expect(nomes).toEqual(
        expect.arrayContaining([
          "Local de todos",
          "Local da unidade da pessoa",
        ]),
      );
      expect(nomes).not.toContain("Local da outra unidade");
      for (const f of r.body.feriados) {
        expect(Object.keys(f).sort()).toEqual(["dia", "fecha", "nome"]);
      }
      // O ponto facultativo não fecha (a tela diz "Ponto facultativo").
      const fecha = (nome: string) =>
        r.body.feriados.find((f: { nome: string }) => f.nome === nome)?.fecha;
      expect(fecha("Ponto de todos")).toBe(false);
      expect(fecha("Local de todos")).toBe(true);
      // Aniversário: nome e dia, sem idade nem data de nascimento.
      expect(r.body.aniversarios.length).toBeGreaterThan(0);
      for (const a of r.body.aniversarios) {
        expect(Object.keys(a).sort()).toEqual(["dia", "nome", "voce"]);
      }
      expect(JSON.stringify(r.body)).not.toContain("1990");
      // Só as próprias ausências.
      const ids = r.body.ausencias.map((a: { id: string }) => a.id);
      expect(ids).toContain(minha);
      expect(ids).not.toContain(alheia);
      // Nada da coluna "só RH e DP" (D17).
      for (const chave of [
        "prazos",
        "dp",
        "datas",
        "campanhas",
        "fora",
        "tarefas",
        "tempoDeCasa",
      ]) {
        expect(r.body).not.toHaveProperty(chave);
      }
    });

    it("Próximos: próximo evento, próximas férias e até 4 datas, sem idade", async () => {
      const r = await get(
        `/v1/portal/eu/calendario?mes=${HOJE.slice(0, 7)}`,
        portalA,
      ).expect(200);
      expect(Object.keys(r.body.proximos).sort()).toEqual([
        "datas",
        "evento",
        "ferias",
      ]);
      expect(r.body.proximos.datas.length).toBeLessThanOrEqual(4);
      for (const d of r.body.proximos.datas) {
        expect(d.dia >= HOJE).toBe(true);
        expect(Object.keys(d).sort()).toEqual([
          "dia",
          "fecha",
          "nome",
          "tipo",
          "voce",
        ]);
      }
    });
  });

  describe("meus dados com aprovação do RH", () => {
    it("uma pendente por vez; campo fora da lista é recusado", async () => {
      const r = await post("/v1/portal/eu/dados/alteracoes", portalA)
        .send({ mudancas: { cep: "20040-002" } })
        .expect(409);
      expect(r.body.codigo).toBe("alteracao_pendente");
      const pendente = await prisma.portalAlteracaoDados.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id, situacao: "pendente" },
      });
      // A pessoa cancela a própria; a de outra empresa ou pessoa, 404.
      await post(
        `/v1/portal/eu/dados/alteracoes/${pendente.id}/cancelar`,
        portalA,
      )
        .send()
        .expect(204);
      const recusa = await post("/v1/portal/eu/dados/alteracoes", portalA)
        .send({ mudancas: { cpf: "39053344705", cargo: "Diretoria" } })
        .expect(422);
      expect(recusa.body.codigo).toBe("dados_recusados");
      expect(recusa.body.campos).toEqual([
        { campo: "cpf", motivo: "nao_editavel" },
        { campo: "cargo", motivo: "nao_editavel" },
      ]);
    });

    it("o RH aprova: grava no cadastro, com trilha só de ids", async () => {
      const pedido = await post("/v1/portal/eu/dados/alteracoes", portalA)
        .send({
          mudancas: {
            celular: "(31) 97777-6666",
            cep: "20040-002",
            estado: "rj",
            cidade: "Rio de Janeiro",
            estadoCivil: "Casado(a)",
          },
        })
        .expect(201);
      expect(pedido.body.situacao).toBe("pendente");
      // Outra empresa não vê nem decide.
      const deB = await get("/v1/portal/alteracoes", rhB).expect(200);
      expect(deB.body.itens).toEqual([]);
      await post(`/v1/portal/alteracoes/${pedido.body.id}/aprovar`, rhB)
        .send()
        .expect(404);
      const lista = await get("/v1/portal/alteracoes", rhA).expect(200);
      expect(lista.body.pendentes).toBe(1);
      expect(lista.body.itens[0].mudancas).toContainEqual({
        campo: "estado",
        rotulo: "UF",
        de: null,
        para: "RJ",
      });
      const aprovada = await post(
        `/v1/portal/alteracoes/${pedido.body.id}/aprovar`,
        rhA,
      )
        .send()
        .expect(200);
      expect(aprovada.body.situacao).toBe("aprovada");
      const contato = await prisma.contatoColaborador.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id },
      });
      expect(contato.celular).toBe("+5531977776666");
      const endereco = await prisma.enderecoColaborador.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id },
      });
      expect(endereco).toMatchObject({
        cep: "20040002",
        estado: "RJ",
        cidade: "Rio de Janeiro",
      });
      const perfil = await prisma.perfilPessoalColaborador.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id },
      });
      // O resto do perfil continua como estava.
      expect(perfil).toMatchObject({ estadoCivil: "Casado(a)", cpf: CPF_A });
      expect(perfil.dataNascimento?.toISOString().slice(0, 10)).toBe(
        "1990-01-15",
      );
      // Decidir de novo: 409.
      await post(`/v1/portal/alteracoes/${pedido.body.id}/aprovar`, rhA)
        .send()
        .expect(409);
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: pedido.body.id },
      });
      expect(trilha.map((e) => e.action)).toEqual(
        expect.arrayContaining([
          "portal_dados_alteracao_pedida",
          "portal_dados_alteracao_aprovada",
        ]),
      );
      expect(serializarSemIds(trilha)).not.toContain("97777");
    });

    it("o RH recusa com motivo: nada muda no cadastro", async () => {
      const pedido = await post("/v1/portal/eu/dados/alteracoes", portalA)
        .send({ mudancas: { bairro: "Centro Sintético" } })
        .expect(201);
      const r = await post(
        `/v1/portal/alteracoes/${pedido.body.id}/recusar`,
        dpA,
      )
        .send({ motivo: "Envie o comprovante de endereço." })
        .expect(200);
      expect(r.body).toMatchObject({
        situacao: "recusada",
        motivoRecusa: "Envie o comprovante de endereço.",
      });
      const endereco = await prisma.enderecoColaborador.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id },
      });
      expect(endereco.bairro).toBeNull();
      const meus = await get("/v1/portal/eu/dados", portalA).expect(200);
      expect(meus.body.ultimaDecidida.situacao).toBe("recusada");
      expect(meus.body.pendente).toBeNull();
    });

    it("aprovação numa transação só: falha no meio não deixa nada gravado", async () => {
      const antes = await prisma.contatoColaborador.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id },
      });
      const conta = await prisma.accessUser.findUniqueOrThrow({
        where: { email: pessoaA.email },
      });
      // O celular grava primeiro; o estado civil fere o CHECK do banco
      // (até 60 caracteres) e derruba a aprovação depois disso.
      const alteracao = await prisma.portalAlteracaoDados.create({
        data: {
          empresaId: empresaA,
          colaboradorId: pessoaA.id,
          pedidoPorId: conta.id,
          mudancas: {
            celular: { de: antes.celular, para: "+5531966665555" },
            estadoCivil: { de: null, para: "x".repeat(70) },
          },
        },
      });
      const r = await post(
        `/v1/portal/alteracoes/${alteracao.id}/aprovar`,
        rhA,
      ).send();
      expect(r.status).toBeGreaterThanOrEqual(400);
      const depois = await prisma.contatoColaborador.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id },
      });
      expect(depois.celular).toBe(antes.celular);
      const linha = await prisma.portalAlteracaoDados.findUniqueOrThrow({
        where: { id: alteracao.id },
      });
      expect(linha.situacao).toBe("pendente");
      expect(linha.decididoPorId).toBeNull();
      expect(
        await prisma.auditEvent.count({
          where: {
            resourceId: alteracao.id,
            action: "portal_dados_alteracao_aprovada",
          },
        }),
      ).toBe(0);
      await prisma.portalAlteracaoDados.update({
        where: { id: alteracao.id },
        data: { situacao: "cancelada" },
      });
    });
  });

  // -----------------------------------------------------------------------
  describe("férias e ausências", () => {
    it("tipo fora da lista do Portal: 400", async () => {
      await post("/v1/portal/eu/ferias", portalA)
        .send({
          tipo: "afastamento",
          inicio: somarDias(HOJE, 5),
          fim: somarDias(HOJE, 6),
        })
        .expect(400);
    });

    it("férias começando hoje e com menos de 5 dias: bloqueado no servidor", async () => {
      const hoje = await post("/v1/portal/eu/ferias", portalA)
        .send({ tipo: "ferias", inicio: HOJE, fim: somarDias(HOJE, 14) })
        .expect(422);
      expect(hoje.body.codigo).toBe("pedido_bloqueado");
      expect(hoje.body.bloqueios).toContainEqual({
        regra: "inicio_no_passado",
      });
      const inicio = segundaDepoisDe(40);
      const curta = await post("/v1/portal/eu/ferias", portalA)
        .send({ tipo: "ferias", inicio, fim: somarDias(inicio, 2) })
        .expect(422);
      expect(curta.body.bloqueios).toContainEqual({
        regra: "clt",
        aviso: { regra: "minimo_5", dias: 3 },
      });
    });

    it("política da empresa: antecedência mínima bloqueia; a simulação avisa antes", async () => {
      await post("/v1/politicas-ferias", rhA)
        .send({
          nome: "Política sintética do Portal",
          tiposVinculo: ["clt"],
          abrangencia: "todos",
          alvos: [],
          valeAPartirDe: HOJE,
          regras: {
            antecedenciaMinimaDias: 60,
            antecedenciaMaximaMeses: null,
            alemDoSaldo: "nao_aceitar",
            duracaoMinimaDias: null,
            duracaoMaximaDias: null,
            periodosPorAno: null,
            periodoMaiorDias: null,
            intervaloDias: null,
            inicioNaoAntesDeDescanso: false,
            inicioNaoNoFimDeSemana: false,
            voltaNaoNaSexta: false,
            voltaNaoNaVespera: false,
            bloqueios: [],
            foraAoMesmoTempo: null,
          },
          aprovacao: {
            quem: "rh",
            lembreteDias: null,
            foraDaPolitica: "avisar",
          },
        })
        .expect(201);
      const inicio = segundaDepoisDe(40);
      const fim = somarDias(inicio, 14);
      const sim = await get(
        `/v1/portal/eu/ferias/simulacao?tipo=ferias&inicio=${inicio}&fim=${fim}`,
        portalA,
      ).expect(200);
      expect(sim.body.bloqueios).toContainEqual(
        expect.objectContaining({
          regra: "politica",
          violacao: expect.objectContaining({ regra: "antecedencia_minima" }),
        }),
      );
      const r = await post("/v1/portal/eu/ferias", portalA)
        .send({ tipo: "ferias", inicio, fim })
        .expect(422);
      expect(r.body.codigo).toBe("pedido_bloqueado");
      expect(
        await prisma.ausencia.count({
          where: { colaboradorId: pessoaA.id, tipo: "ferias" },
        }),
      ).toBe(0);

      // Respeitando a política: entra aguardando o RH.
      const ok = segundaDepoisDe(70);
      const pedido = await post("/v1/portal/eu/ferias", portalA)
        .send({
          tipo: "ferias",
          inicio: ok,
          fim: somarDias(ok, 14),
          observacao: "Viagem sintética.",
        })
        .expect(201);
      expect(pedido.body.status).toBe("aguardando_rh");
      const linha = await prisma.ausencia.findUniqueOrThrow({
        where: { id: pedido.body.id },
      });
      const conta = await prisma.accessUser.findUniqueOrThrow({
        where: { email: pessoaA.email },
      });
      expect(linha.registradoPorId).toBe(conta.id);
      // Sobreposição com o próprio pedido: recusada.
      await post("/v1/portal/eu/ferias", portalA)
        .send({
          tipo: "day_off",
          inicio: somarDias(ok, 2),
          fim: somarDias(ok, 2),
        })
        .expect(409);
      // Cancela o próprio pedido pendente; de novo, 409.
      await post(`/v1/portal/eu/ferias/${pedido.body.id}/cancelar`, portalA)
        .send()
        .expect(204);
      await post(`/v1/portal/eu/ferias/${pedido.body.id}/cancelar`, portalA)
        .send()
        .expect(409);
    });

    it("férias pedidas no Portal: a decisão do RH vai por e-mail à pessoa", async () => {
      const ok = segundaDepoisDe(100);
      const pedido = await post("/v1/portal/eu/ferias", portalA)
        .send({ tipo: "ferias", inicio: ok, fim: somarDias(ok, 9) })
        .expect(201);
      // Pedido novo avisa o RH/DP.
      expect(
        await prisma.emailEnvio.count({
          where: { origem: "portal_aviso_rh", origemId: pedido.body.id },
        }),
      ).toBe(2);
      await post(`/v1/ausencias/${pedido.body.id}/recusar`, rhA)
        .send({ motivo: "Período de fechamento sintético." })
        .expect(200);
      const aviso = await prisma.emailEnvio.findFirstOrThrow({
        where: { origem: "portal_aviso_decisao", origemId: pedido.body.id },
      });
      expect(aviso.destinatario).toBe(pessoaA.email.toLowerCase());
      expect(aviso.assunto).toBe("Seu pedido no Portal foi recusado");
      expect(aviso.texto ?? "").toContain("férias ou ausência");
    });

    it("com gestor direto, o pedido nasce aguardando o gestor", async () => {
      const vinculo = await prisma.vinculoFuncional.findFirstOrThrow({
        where: { colaboradorId: pessoaA.id, empresaId: empresaA },
      });
      await prisma.contratoVinculo.update({
        where: { vinculoId: vinculo.id },
        data: { gestorDiretoColaboradorId: pessoaB.id },
      });
      try {
        const dia = somarDias(HOJE, 120);
        const r = await post("/v1/portal/eu/ferias", portalA)
          .send({ tipo: "day_off", inicio: dia, fim: dia })
          .expect(201);
        expect(r.body.status).toBe("aguardando_gestor");
        // A pessoa ainda cancela o que aguarda o gestor.
        await post(`/v1/portal/eu/ferias/${r.body.id}/cancelar`, portalA)
          .send()
          .expect(204);
      } finally {
        await prisma.contratoVinculo.update({
          where: { vinculoId: vinculo.id },
          data: { gestorDiretoColaboradorId: null },
        });
      }
    });

    it("sugestão de outras datas: aceitar move as datas e volta ao RH; recusar cancela; outra pessoa 404", async () => {
      const dia = somarDias(HOJE, 150);
      const pedir = async (d: string) =>
        (
          await post("/v1/portal/eu/ferias", portalA)
            .send({ tipo: "day_off", inicio: d, fim: d })
            .expect(201)
        ).body.id as string;
      const sugerir = (id: string, d: string) =>
        post(`/v1/ausencias/${id}/sugerir`, rhA)
          .send({ inicio: d, fim: d, mensagem: "Pode ser outro dia?" })
          .expect(200);
      const responder = (id: string, r: "aceitar" | "recusar") =>
        post(`/v1/portal/eu/ferias/${id}/sugestao/${r}`, portalA).send();

      // Sem sugestão: recusa de negócio, nada muda.
      const primeiro = await pedir(dia);
      const semSugestao = await responder(primeiro, "aceitar").expect(409);
      expect(semSugestao.body.codigo).toBe("sem_sugestao");

      // A pessoa vê a sugestão no Portal e aceita.
      const sugerido = somarDias(dia, 1);
      await sugerir(primeiro, sugerido);
      const ferias = await get("/v1/portal/eu/ferias", portalA).expect(200);
      expect(
        ferias.body.historico.find((a: { id: string }) => a.id === primeiro),
      ).toMatchObject({
        status: "ajuste_sugerido",
        sugestao: { inicio: sugerido, fim: sugerido },
      });
      const aceito = await responder(primeiro, "aceitar").expect(200);
      expect(aceito.body).toMatchObject({
        status: "aguardando_rh",
        inicio: sugerido,
        fim: sugerido,
        sugestao: null,
      });
      expect(
        await prisma.auditEvent.count({
          where: {
            resourceId: primeiro,
            action: "portal_ausencia_sugestao_aceita",
          },
        }),
      ).toBe(1);
      // Já respondida: 409.
      await responder(primeiro, "aceitar").expect(409);

      // Recusar: o pedido é cancelado e a sugestão fica no registro.
      const segundo = await pedir(somarDias(dia, 10));
      await sugerir(segundo, somarDias(dia, 11));
      const recusado = await responder(segundo, "recusar").expect(200);
      expect(recusado.body.status).toBe("cancelada");
      const linha = await prisma.ausencia.findUniqueOrThrow({
        where: { id: segundo },
      });
      expect(linha.sugestaoInicio).not.toBeNull();
      expect(
        await prisma.auditEvent.count({
          where: {
            resourceId: segundo,
            action: "portal_ausencia_sugestao_recusada",
          },
        }),
      ).toBe(1);

      // Pedido de outra pessoa: 404, nada muda.
      const deB = await post("/v1/ausencias", rhA)
        .send({
          colaboradorId: pessoaB.id,
          tipo: "day_off",
          inicio: somarDias(dia, 20),
          fim: somarDias(dia, 20),
          aprovada: false,
        })
        .expect(201);
      await sugerir(deB.body.id, somarDias(dia, 21));
      await responder(deB.body.id, "aceitar").expect(404);
      await responder(deB.body.id, "recusar").expect(404);
      const deBDepois = await prisma.ausencia.findUniqueOrThrow({
        where: { id: deB.body.id },
      });
      expect(deBDepois.status).toBe("ajuste_sugerido");

      // O que o RH lançou para a pessoa (não foi ela quem pediu): 409.
      const doRh = await post("/v1/ausencias", rhA)
        .send({
          colaboradorId: pessoaA.id,
          tipo: "day_off",
          inicio: somarDias(dia, 30),
          fim: somarDias(dia, 30),
          aprovada: false,
        })
        .expect(201);
      await sugerir(doRh.body.id, somarDias(dia, 31));
      await responder(doRh.body.id, "aceitar").expect(409);

      // Limpa para os próximos testes.
      await prisma.ausencia.updateMany({
        where: { id: { in: [primeiro, doRh.body.id, deB.body.id] } },
        data: { status: "cancelada" },
      });
    });

    it("o que o RH lançou a pessoa não cancela", async () => {
      const doRh = await post("/v1/ausencias", rhA)
        .send({
          colaboradorId: pessoaA.id,
          tipo: "day_off",
          inicio: somarDias(HOJE, 100),
          fim: somarDias(HOJE, 100),
          aprovada: false,
        })
        .expect(201);
      const r = await post(
        `/v1/portal/eu/ferias/${doRh.body.id}/cancelar`,
        portalA,
      )
        .send()
        .expect(409);
      expect(r.body.codigo).toBe("pedido_nao_cancelavel");
    });
  });

  // -----------------------------------------------------------------------
  describe("alterar senha", () => {
    it("confere a atual e aplica as regras; a senha antiga deixa de valer", async () => {
      const errada = await post("/v1/portal/eu/senha", portalA)
        .send({ senhaAtual: "Errada2026x", novaSenha: "OutraSenha2027" })
        .expect(422);
      expect(errada.body.codigo).toBe("senha_atual_incorreta");
      const fraca = await post("/v1/portal/eu/senha", portalA)
        .send({ senhaAtual: SENHA_DO_PORTAL, novaSenha: "Sintetica1a" })
        .expect(422);
      expect(fraca.body.codigo).toBe("senha_fraca");
      expect(fraca.body.faltas).toEqual(["too_short"]);
      const igual = await post("/v1/portal/eu/senha", portalA)
        .send({ senhaAtual: SENHA_DO_PORTAL, novaSenha: SENHA_DO_PORTAL })
        .expect(422);
      expect(igual.body.faltas).toEqual(["same_as_current"]);
      await post("/v1/portal/eu/senha", portalA)
        .send({ senhaAtual: SENHA_DO_PORTAL, novaSenha: "OutraSenha2027" })
        .expect(204);
      await agent()
        .post("/v1/auth/login")
        .send({ email: pessoaA.email, password: SENHA_DO_PORTAL })
        .expect(401);
      await login(pessoaA.email, "OutraSenha2027");
      // A sessão de quem trocou continua.
      await get("/v1/portal/eu", portalA).expect(200);
    });

    it("esqueci a senha: a mesma regra para a conta do Portal e a do RH (T243)", async () => {
      await prisma.accessLoginAttempt.deleteMany({});
      const tokenDoReset = async (email: string) => {
        await publico("/v1/auth/password/forgot").send({ email }).expect(202);
        const enviado = await prisma.emailEnvio.findFirstOrThrow({
          where: { destinatario: email, categoria: "senha" },
          orderBy: { criadoEm: "desc" },
        });
        const casado = /#\/redefinir-senha\?token=([A-Za-z0-9_%-]+)/.exec(
          enviado.texto ?? "",
        );
        return decodeURIComponent(casado![1]!);
      };
      // 11 caracteres, letra e número: recusada para as duas contas.
      for (const email of [pessoaA.email, "rh.prta@example.test"]) {
        const curta = await publico("/v1/auth/password/reset")
          .send({
            token: await tokenDoReset(email),
            newPassword: "Nova2028abc",
          })
          .expect(422);
        expect(curta.body.codigo).toBe("senha_fraca");
        expect(curta.body.faltas).toEqual(["too_short"]);
      }
      // 12 sem número: recusada.
      const semNumero = await publico("/v1/auth/password/reset")
        .send({
          token: await tokenDoReset("rh.prta@example.test"),
          newPassword: "Novasenhaabc",
        })
        .expect(422);
      expect(semNumero.body.faltas).toEqual(["missing_number"]);
      await prisma.accessLoginAttempt.deleteMany({});
      // 12 com letra e número: vale para o Portal.
      await publico("/v1/auth/password/reset")
        .send({
          token: await tokenDoReset(pessoaA.email),
          newPassword: "Nova2028abcd",
        })
        .expect(204);
      portalA = await login(pessoaA.email, "Nova2028abcd");
    });
  });

  // -----------------------------------------------------------------------
  // -----------------------------------------------------------------------
  describe("paridade (T224)", () => {
    const pdf = (n: number) =>
      Buffer.from(
        `%PDF-1.4\n% sintetico holerite ${n}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`,
      );
    const holerite = (
      colaboradorId: string,
      competencia: string | null,
      n: number,
    ) => {
      const req = post(`/v1/colaboradores/${colaboradorId}/documentos`, rhA)
        .set("Content-Type", "application/octet-stream")
        .set("x-evolli-documento-categoria", "holerite")
        .set("x-evolli-documento-tipo", "application/pdf")
        .set("x-evolli-documento-extensao", "pdf");
      if (competencia) req.set("x-evolli-documento-competencia", competencia);
      return req.send(pdf(n));
    };

    it("holerite: o RH anexa por competência; o Portal lista e baixa só os próprios", async () => {
      const r1 = await holerite(pessoaA.id, "2026-10", 1).expect(201);
      expect(r1.body.competencia).toBe("2026-10");
      await holerite(pessoaA.id, "2026-11", 2).expect(201);
      // Mesmo mês: conflito (vira versão nova); sem competência: recusado.
      await holerite(pessoaA.id, "2026-10", 3).expect(409);
      const sem = await holerite(pessoaA.id, null, 4).expect(422);
      expect(sem.body.codigo).toBe("documento_competencia_invalida");
      const deB = await holerite(pessoaB.id, "2026-11", 5).expect(201);
      // T235 — R-08/R-10: um aviso por holerite, à conta do Portal, sem valores.
      const avisos = await prisma.emailEnvio.findMany({
        where: { origem: "holerite_disponivel", origemId: r1.body.id },
      });
      expect(avisos.map((a) => a.destinatario)).toEqual([
        pessoaA.email.toLowerCase(),
      ]);
      expect(avisos[0]!.assunto).toBe(
        "Seu holerite de outubro de 2026 está no Portal",
      );
      expect(avisos[0]!.texto).not.toMatch(/R\$/);
      // R-11: sem conta no Portal, nada sai.
      const semConta = await holerite(pessoaSemEmail.id, "2026-11", 8).expect(
        201,
      );
      expect(
        await prisma.emailEnvio.count({
          where: { origem: "holerite_disponivel", origemId: semConta.body.id },
        }),
      ).toBe(0);
      const lista = await get("/v1/portal/eu/holerites", portalA).expect(200);
      expect(
        lista.body.itens.map((h: { competencia: string }) => h.competencia),
      ).toEqual(["2026-11", "2026-10"]);
      await get(
        `/v1/portal/eu/documentos/${r1.body.id}/arquivo`,
        portalA,
      ).expect(200);
      await get(
        `/v1/portal/eu/documentos/${deB.body.id}/arquivo`,
        portalA,
      ).expect(404);
      // O holerite tem tela própria: fora da lista de documentos.
      const docs = await get("/v1/portal/eu/documentos", portalA).expect(200);
      expect(
        docs.body.some(
          (d: { categoria: string }) => d.categoria === "holerite",
        ),
      ).toBe(false);
      // A pessoa não envia holerite.
      const proprio = await post("/v1/portal/eu/documentos", portalA)
        .set("Content-Type", "application/octet-stream")
        .set("x-evolli-documento-categoria", "holerite")
        .set("x-evolli-documento-tipo", "application/pdf")
        .set("x-evolli-documento-extensao", "pdf")
        .send(pdf(6))
        .expect(422);
      expect(proprio.body.codigo).toBe("documento_categoria_invalida");
    });

    it("documento do Portal: tipos novos e nome opcional em qualquer tipo", async () => {
      const r = await post("/v1/portal/eu/documentos", portalA)
        .set("Content-Type", "application/octet-stream")
        .set("x-evolli-documento-categoria", "cnh")
        .set("x-evolli-documento-nome", encodeURIComponent("CNH renovada"))
        .set("x-evolli-documento-tipo", "application/pdf")
        .set("x-evolli-documento-extensao", "pdf")
        .send(pdf(7))
        .expect(201);
      expect(r.body).toMatchObject({ categoria: "cnh", nome: "CNH renovada" });
    });

    it("conta bancária: erros por campo; grava na hora (T226 — D2), sem decisão do RH", async () => {
      const vazio = await post("/v1/portal/eu/pedidos", portalA)
        .send({ tipo: "conta_bancaria", conteudo: {} })
        .expect(422);
      expect(vazio.body.campos).toEqual(
        expect.arrayContaining([
          { campo: "banco", motivo: "obrigatorio" },
          { campo: "agencia", motivo: "obrigatorio" },
          { campo: "conta", motivo: "obrigatorio" },
        ]),
      );
      const pedido = await post("/v1/portal/eu/pedidos", portalA)
        .send({
          tipo: "conta_bancaria",
          conteudo: {
            banco: "Banco Sintético",
            tipo: "corrente",
            agencia: "0001",
            conta: "12345-6",
          },
        })
        .expect(201);
      expect(pedido.body.situacao).toBe("aprovada");
      await post(`/v1/portal/pedidos/${pedido.body.id}/aprovar`, rhB)
        .send()
        .expect(404);
      // Já decidida: não fica na fila do RH e não se aprova de novo.
      const lista = await get("/v1/portal/pedidos", rhA).expect(200);
      expect(lista.body.itens.map((p: { id: string }) => p.id)).not.toContain(
        pedido.body.id,
      );
      await post(`/v1/portal/pedidos/${pedido.body.id}/aprovar`, rhA)
        .send()
        .expect(409);
      const dados = await get("/v1/portal/eu/dados", portalA).expect(200);
      expect(dados.body.contasBancarias).toEqual([
        expect.objectContaining({ banco: "Banco Sintético", principal: true }),
      ]);
      const ficha = await get(`/v1/portal/registros/${pessoaA.id}`, rhA).expect(
        200,
      );
      expect(ficha.body.contas).toHaveLength(1);
      await get(`/v1/portal/registros/${pessoaA.id}`, rhB).expect(404);
    });

    it("formação e dependente: aprovados viram registro; recusa não grava", async () => {
      const formacao = await post("/v1/portal/eu/pedidos", portalA)
        .send({
          tipo: "formacao",
          conteudo: {
            tipo: "graduacao",
            instituicao: "Faculdade Sintética",
            curso: "Administração",
            cargaHoraria: 3000,
            inicio: "2015-02-01",
            conclusao: "2019-12-01",
          },
        })
        .expect(201);
      await post(`/v1/portal/pedidos/${formacao.body.id}/aprovar`, dpA)
        .send()
        .expect(200);
      const dependente = await post("/v1/portal/eu/pedidos", portalA)
        .send({
          tipo: "dependente",
          conteudo: {
            nome: "Filha Sintética",
            parentesco: "filho",
            dataNascimento: "2015-05-10",
          },
        })
        .expect(201);
      const recusado = await post(
        `/v1/portal/pedidos/${dependente.body.id}/recusar`,
        rhA,
      )
        .send({ motivo: "Envie a certidão de nascimento." })
        .expect(200);
      expect(recusado.body).toMatchObject({
        situacao: "recusada",
        motivoRecusa: "Envie a certidão de nascimento.",
      });
      const dados = await get("/v1/portal/eu/dados", portalA).expect(200);
      expect(dados.body.formacoes).toEqual([
        expect.objectContaining({
          curso: "Administração",
          conclusao: "2019-12-01",
        }),
      ]);
      expect(dados.body.dependentes).toEqual([]);
      const outro = await post("/v1/portal/eu/pedidos", portalA)
        .send({
          tipo: "dependente",
          conteudo: {
            nome: "Filho Sintético",
            parentesco: "filho",
            dataNascimento: "2018-03-01",
          },
        })
        .expect(201);
      await post(`/v1/portal/pedidos/${outro.body.id}/aprovar`, rhA)
        .send()
        .expect(200);
      const depois = await get("/v1/portal/eu/dados", portalA).expect(200);
      expect(
        depois.body.dependentes.map((d: { nome: string }) => d.nome),
      ).toEqual(["Filho Sintético"]);
    });

    it("avisos: pedido novo vai à fila do RH/DP da empresa; a decisão, à pessoa; contador por empresa", async () => {
      const antesA = await get("/v1/portal/pendentes", rhA).expect(200);
      const antesB = await get("/v1/portal/pendentes", rhB).expect(200);
      await get("/v1/portal/pendentes", portalA).expect(403);
      const pedido = await post("/v1/portal/eu/pedidos", portalA)
        .send({
          tipo: "dependente",
          conteudo: {
            nome: "Filho Avisado",
            parentesco: "filho",
            dataNascimento: "2019-04-02",
          },
        })
        .expect(201);
      // Na fila (sem enviar de verdade): um por conta rh/dp da empresa A.
      const aoRh = await prisma.emailEnvio.findMany({
        where: { origem: "portal_aviso_rh", origemId: pedido.body.id },
        select: { destinatario: true, categoria: true, empresaId: true },
      });
      expect(aoRh.map((e) => e.destinatario).sort()).toEqual([
        "dp.prta@example.test",
        "rh.prta@example.test",
      ]);
      expect(aoRh.every((e) => e.categoria === "aviso")).toBe(true);
      expect(aoRh.every((e) => e.empresaId === empresaA)).toBe(true);
      // O contador sobe só na empresa A.
      const depoisA = await get("/v1/portal/pendentes", rhA).expect(200);
      expect(depoisA.body.pendentes).toBe(antesA.body.pendentes + 1);
      const depoisB = await get("/v1/portal/pendentes", rhB).expect(200);
      expect(depoisB.body.pendentes).toBe(antesB.body.pendentes);
      // A decisão avisa a pessoa (e-mail do cadastro), sem dado do pedido.
      await post(`/v1/portal/pedidos/${pedido.body.id}/recusar`, rhA)
        .send({ motivo: "Envie a certidão." })
        .expect(200);
      const aPessoa = await prisma.emailEnvio.findFirstOrThrow({
        where: { origem: "portal_aviso_decisao", origemId: pedido.body.id },
      });
      expect(aPessoa.destinatario).toBe(pessoaA.email.toLowerCase());
      expect(aPessoa.assunto).toBe("Seu pedido no Portal foi recusado");
      expect(aPessoa.texto ?? "").not.toContain("Filho Avisado");
      expect(
        (await get("/v1/portal/pendentes", rhA).expect(200)).body.pendentes,
      ).toBe(antesA.body.pendentes);
      // Alteração de dados também avisa o RH.
      const alt = await post("/v1/portal/eu/dados/alteracoes", portalA)
        .send({ mudancas: { celular: "(31) 96666-5555" } })
        .expect(201);
      expect(
        await prisma.emailEnvio.count({
          where: { origem: "portal_aviso_rh", origemId: alt.body.id },
        }),
      ).toBe(2);
      await post(`/v1/portal/alteracoes/${alt.body.id}/aprovar`, rhA)
        .send()
        .expect(200);
      expect(
        await prisma.emailEnvio.count({
          where: { origem: "portal_aviso_decisao", origemId: alt.body.id },
        }),
      ).toBe(1);
    });

    it("troca na escala: pedido do colaborador ao RH (ou ao gestor); cancela o próprio", async () => {
      const dia = somarDias(HOJE, 10);
      const r = await post("/v1/portal/eu/pedidos", portalA)
        .send({
          tipo: "troca_escala",
          conteudo: {
            tipo: "folga",
            dia,
            mensagem: "Consulta médica sintética",
          },
        })
        .expect(201);
      expect(r.body.situacao).toBe("pendente");
      const meus = await get("/v1/portal/eu/pedidos", portalA).expect(200);
      expect(meus.body.map((p: { id: string }) => p.id)).toContain(r.body.id);
      await post(`/v1/portal/eu/pedidos/${r.body.id}/cancelar`, portalA)
        .send()
        .expect(204);
      await post(`/v1/portal/eu/pedidos/${r.body.id}/cancelar`, portalA)
        .send()
        .expect(409);
      await post(
        `/v1/portal/eu/pedidos/00000000-0000-4000-8000-000000000000/cancelar`,
        portalA,
      )
        .send()
        .expect(404);
    });

    it("calendário (próximos), pesquisas (tempo) e CEP pelo Portal", async () => {
      const cal = await get(
        `/v1/portal/eu/calendario?mes=${HOJE.slice(0, 7)}`,
        portalA,
      ).expect(200);
      expect(cal.body.proximos.datas.length).toBeLessThanOrEqual(4);
      for (const p of cal.body.proximos.datas) expect(p.dia >= HOJE).toBe(true);
      const perfil = await get("/v1/portal/eu", portalA).expect(200);
      expect(perfil.body).toHaveProperty("temEscala", false);
      // CEP fora da forma nunca vai ao fornecedor.
      await get("/v1/portal/eu/cep/abc", portalA).expect(400);
    });

    it("Jornada em Meus dados: turno da escala vigente ou jornada da ficha", async () => {
      const dados = await get("/v1/portal/eu/dados", portalA).expect(200);
      // O turno da escala vigente (a mesma fonte de Minha escala);
      // sem escala, a jornada atribuída na ficha (vínculo de horário).
      expect(dados.body.contrato.jornada).toBeNull();
      const autor = await prisma.accessUser.findFirstOrThrow({
        where: { role: "rh", companyId: empresaA },
        select: { id: true },
      });
      const jornada = await prisma.tabelaHorario.create({
        data: {
          empresaId: empresaA,
          nome: "Comercial sintética",
          criadoPorUserId: autor.id,
        },
      });
      const turno = await prisma.tabelaHorario.create({
        data: {
          empresaId: empresaA,
          nome: "Turno sintético da escala",
          criadoPorUserId: autor.id,
        },
      });
      await prisma.vinculoHorario.create({
        data: {
          colaboradorId: pessoaA.id,
          empresaId: empresaA,
          tabelaHorarioId: jornada.id,
          vigenciaInicio: new Date("2026-01-01T00:00:00.000Z"),
          criadoPorUserId: autor.id,
        },
      });
      const comJornada = await get("/v1/portal/eu/dados", portalA).expect(200);
      expect(comJornada.body.contrato.jornada).toBe("Comercial sintética");
      const escala = await prisma.escalaColaborador.create({
        data: {
          colaboradorId: pessoaA.id,
          empresaId: empresaA,
          modelo: "5x2",
          tabelaHorarioId: turno.id,
          vigenciaInicio: new Date("2026-01-01T00:00:00.000Z"),
          criadoPorUserId: autor.id,
        },
      });
      const comEscala = await get("/v1/portal/eu/dados", portalA).expect(200);
      expect(comEscala.body.contrato.jornada).toBe("Turno sintético da escala");
      await prisma.escalaColaborador.update({
        where: { id: escala.id },
        data: { vigenciaFim: new Date("2026-01-02T00:00:00.000Z") },
      });
    });

    it("ativação: 'Não é a pessoa' cancela o link e avisa o RH", async () => {
      const pessoaE = await admitir(empresaA, rhA, { cpf: "15350946056" });
      await post("/v1/portal/convites", rhA)
        .send({ colaboradorIds: [pessoaE.id] })
        .expect(200);
      const token = await tokenDoUltimoConvite(pessoaE.id);
      const antes = await prisma.emailEnvio.count({
        where: { categoria: "aviso" },
      });
      await publico("/v1/portal/ativacao/nao-sou").send({ token }).expect(202);
      await publico("/v1/portal/ativacao/abrir").send({ token }).expect(404);
      expect(
        await prisma.emailEnvio.count({ where: { categoria: "aviso" } }),
      ).toBe(antes + 1);
      const trilha = await prisma.auditEvent.findMany({
        where: { action: "portal_ativacao_contestada" },
      });
      expect(trilha).toHaveLength(1);
      expect(JSON.stringify(trilha)).not.toContain(pessoaE.email);
    });
  });

  it("desativado na empresa: o Portal fecha, mesmo com o vínculo ativo", async () => {
    await post(`/v1/colaboradores/${pessoaA.id}/desativar`, rhA)
      .send()
      .expect((r) => expect([200, 201, 204]).toContain(r.status));
    expect(
      await prisma.vinculoFuncional.count({
        where: { colaboradorId: pessoaA.id, situacao: "ativo" },
      }),
    ).toBe(1);
    const fechado = await get("/v1/portal/eu", portalA).expect(403);
    expect(fechado.body.codigo).toBe("sem_vinculo_ativo");
    await post(`/v1/colaboradores/${pessoaA.id}/reativar`, rhA)
      .send()
      .expect((r) => expect([200, 201, 204]).toContain(r.status));
    await get("/v1/portal/eu", portalA).expect(200);
  });

  it("desligado: o Portal fecha", async () => {
    await prisma.vinculoFuncional.updateMany({
      where: { colaboradorId: pessoaA.id, empresaId: empresaA },
      data: { situacao: "encerrado" },
    });
    const r = await get("/v1/portal/eu", portalA).expect(403);
    expect(r.body.codigo).toBe("sem_vinculo_ativo");
  });

  it("conta colaborador sem cadastro ligado: 403 com sem_cadastro", async () => {
    // O login único manda ao Portal toda conta colaborador; sem ligação
    // vigente, a tela explica (sem "Tentar de novo").
    const semLigacao = await criarDireto(
      "colab.sem.ligacao@example.test",
      "colaborador",
      empresaA,
    );
    const r = await get("/v1/portal/eu", semLigacao).expect(403);
    expect(r.body.codigo).toBe("sem_cadastro");
  });

  it("a pessoa de outra empresa (mesmo CPF) não aparece para o RH de A", async () => {
    expect(empresaB).not.toBe(empresaA);
    const r = await get("/v1/portal/convites", rhA).expect(200);
    expect(
      r.body.pessoas.map((p: { colaboradorId: string }) => p.colaboradorId),
    ).not.toContain(pessoaDeB.id);
    const deB = await get("/v1/portal/convites", rhB).expect(200);
    expect(deB.body.resumo.ativos).toBe(1);
  });

  it("e-mails por planilha (D-20): prévia, só o e-mail muda, duplicado recusado, escopo da empresa", async () => {
    const semEmail = await admitir(empresaA, rhA, { semEmail: true });
    const comEmail = await admitir(empresaA, rhA);
    const lista = await get("/v1/portal/emails", rhA).expect(200);
    const ids = lista.body.map(
      (p: { colaboradorId: string }) => p.colaboradorId,
    );
    expect(ids).toContain(semEmail.id);
    expect(ids).not.toContain(pessoaDeB.id);
    await get("/v1/portal/emails", portalA).expect(403);
    const linhas = [
      {
        linha: 2,
        colaboradorId: semEmail.id,
        email: "Planilha.Nova@Example.test",
      },
      // O e-mail de outra pessoa da empresa: recusado.
      { linha: 3, colaboradorId: comEmail.id, email: pessoaB.email },
      // De outra empresa: como se não existisse.
      { linha: 4, colaboradorId: pessoaDeB.id, email: "fora@example.test" },
    ];
    const previa = await post("/v1/portal/emails/conferir", rhA)
      .send({ linhas })
      .expect(200);
    expect(previa.body).toMatchObject({ novos: 1, alterados: 0 });
    expect(previa.body.erros).toEqual([
      { linha: 3, motivo: "em_uso" },
      { linha: 4, motivo: "pessoa_nao_encontrada" },
    ]);
    expect(previa.body.mudancas).toBeUndefined();
    // A prévia não grava.
    expect(
      await prisma.contatoColaborador.findFirst({
        where: { colaboradorId: semEmail.id, emailPessoal: { not: null } },
      }),
    ).toBeNull();
    const antes = await prisma.contatoColaborador.findFirstOrThrow({
      where: { colaboradorId: semEmail.id, empresaId: empresaA },
    });
    const r = await post("/v1/portal/emails", rhA).send({ linhas }).expect(200);
    expect(r.body.gravados).toBe(1);
    const depois = await prisma.contatoColaborador.findFirstOrThrow({
      where: { colaboradorId: semEmail.id, empresaId: empresaA },
    });
    expect(depois.emailPessoal).toBe("planilha.nova@example.test");
    // Só o e-mail muda.
    expect(depois.celular).toBe(antes.celular);
    expect(depois.telefone).toBe(antes.telefone);
    // O de outra pessoa ficou como estava; o de outra empresa, intocado.
    const doOutro = await prisma.contatoColaborador.findFirstOrThrow({
      where: { colaboradorId: comEmail.id, empresaId: empresaA },
    });
    expect(doOutro.emailPessoal).toBe(comEmail.email.toLowerCase());
    // A trilha tem o evento do contato, sem o valor.
    const trilha = await prisma.auditEvent.findMany({
      where: { action: "pessoas_contato_atualizado", resourceId: semEmail.id },
    });
    expect(trilha.length).toBeGreaterThan(0);
    expect(JSON.stringify(trilha)).not.toContain("planilha.nova");
    // A pessoa passa a poder receber o convite.
    const convites = await get("/v1/portal/convites", rhA).expect(200);
    const situacao = convites.body.pessoas.find(
      (p: { colaboradorId: string }) => p.colaboradorId === semEmail.id,
    ).situacao;
    expect(situacao).toBe("nao_convidado");
  });
});
