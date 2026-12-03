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
import {
  TRANSPORTE_DE_EMAIL,
  TransporteFalso,
} from "../src/email/transporte-email";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { aplicarLimiteDoCorpo } from "../src/common/corpo-json";
import {
  hojeEmSaoPaulo,
  somarMeses,
} from "../src/pessoas/ausencias/calculo-ausencias";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T226 — E-mails do sistema (paridade com a referência), pela fila da T221:
 * senha em 30 min de uso único, convite de conta do painel, convite do
 * Portal, conta bancária do Portal, comunicado de férias com escolha, aviso
 * ao gestor, 1:1 agrupada e PDI. PostgreSQL real e efêmero
 * (Testcontainers). **Todos os dados são sintéticos** (`example.test`).
 *
 * O e-mail fica "configurado" pelo ambiente, com a lista permitida só para
 * `@example.test`: o que vai para outro domínio fica `bloqueado_teste`. A
 * fila não processa sozinha nos testes (nada sai por SMTP).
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
const SENHA_NOVA = "uma frase sintetica bem longa 2027";

const HOJE = hojeEmSaoPaulo();
const ADMISSAO = somarMeses(HOJE, -14);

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

describe("T226 — E-mails do sistema (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let migratorUrl: string;
  let master: Credencial;
  let rhA: Credencial;
  let empresaA: string;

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

  /** Admite uma pessoa ativa (CLT, 14 meses de casa) com e-mail pessoal. */
  async function admitir(
    empresaId: string,
    cred: Credencial,
    extra: { email?: string } = {},
  ): Promise<{ id: string; email: string; nome: string }> {
    const base = camposObrigatoriosAdmissao();
    const email = extra.email ?? base.contatos.emailPessoal;
    const nome = `Pessoa Email ${Math.random().toString(36).slice(2, 7)}`;
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...base,
        ...(await lotacaoMinima(appUrl, empresaId)),
        contatos: { ...base.contatos, emailPessoal: email },
        nome,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
      .send()
      .expect(201);
    return { id: r.body.id, email, nome };
  }

  /** O token do link no último e-mail para `destinatario` (categoria). */
  async function tokenDoEmail(
    destinatario: string,
    categoria: string,
  ): Promise<string> {
    const e = await prisma.emailEnvio.findFirstOrThrow({
      where: { destinatario, categoria },
      orderBy: { criadoEm: "desc" },
    });
    const casado = /#\/redefinir-senha\?token=([A-Za-z0-9_%-]+)/.exec(
      e.texto ?? "",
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
    // E-mail configurado pelo ambiente; só @example.test recebe (D3, T221).
    process.env.SMTP_HOST = "smtp.example.test";
    process.env.EMAIL_REMETENTE = "nao-responda@example.test";
    process.env.EMAIL_URL_DO_SISTEMA = "https://evolli.example.test";
    process.env.EMAIL_DESTINOS_PERMITIDOS = "@example.test";
    prisma = new PrismaClient({ datasources: { db: { url: appUrl } } });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ARMAZENAMENTO_DE_DOCUMENTOS)
      .useValue(new ArmazenamentoEmMemoria())
      .overrideProvider(VERIFICADOR_DE_ARQUIVOS)
      .useValue(new VerificadorFalso())
      .overrideProvider(TRANSPORTE_DE_EMAIL)
      .useValue(new TransporteFalso())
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
      "master.emails@example.test",
      "master_tecnico",
      null,
    );
    empresaA = (
      await post("/v1/empresas", master)
        .send({ codigo: "EMLA", nome: "Empresa EMLA" })
        .expect(201)
    ).body.id as string;
    await post("/v1/users", master)
      .send({
        email: "rh.emla@example.test",
        password: SENHA_PADRAO,
        role: "rh",
        companyId: empresaA,
      })
      .expect(201);
    rhA = await login("rh.emla@example.test");
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
    for (const v of [
      "SMTP_HOST",
      "EMAIL_REMETENTE",
      "EMAIL_URL_DO_SISTEMA",
      "EMAIL_DESTINOS_PERMITIDOS",
    ]) {
      delete process.env[v];
    }
  });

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
  describe("1. Acesso", () => {
    const conta = "senha.emla@example.test";

    beforeAll(async () => {
      await criarDireto(conta, "rh", empresaA);
    });
    beforeEach(async () => {
      await prisma.accessLoginAttempt.deleteMany({});
    });

    it("R-02: o link de senha vence em 30 min e o e-mail diz isso", async () => {
      const antes = Date.now();
      await publico("/v1/auth/password/forgot")
        .send({ email: conta })
        .expect(202);
      const user = await prisma.accessUser.findUniqueOrThrow({
        where: { email: conta },
      });
      const t = await prisma.accessPasswordResetToken.findFirstOrThrow({
        where: { userId: user.id, usedAt: null },
      });
      const minutos = (t.expiresAt.getTime() - antes) / 60_000;
      expect(minutos).toBeGreaterThan(29.9);
      expect(minutos).toBeLessThan(30.1);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: conta, categoria: "senha" },
        orderBy: { criadoEm: "desc" },
      });
      expect(e.texto).toContain("30 minutos");
      const vence = (e.expiraEm!.getTime() - antes) / 60_000;
      expect(Math.round(vence)).toBe(30);
    });

    it("R-02: só o link mais novo vale; o anterior é recusado", async () => {
      await publico("/v1/auth/password/forgot")
        .send({ email: conta })
        .expect(202);
      const velho = await tokenDoEmail(conta, "senha");
      await publico("/v1/auth/password/forgot")
        .send({ email: conta })
        .expect(202);
      const novo = await tokenDoEmail(conta, "senha");
      expect(novo).not.toBe(velho);
      await publico("/v1/auth/password/reset")
        .send({ token: velho, newPassword: SENHA_NOVA })
        .expect(400);
      await publico("/v1/auth/password/reset")
        .send({ token: novo, newPassword: SENHA_NOVA })
        .expect(204);
      await login(conta, SENHA_NOVA);
    });

    it("R-02: uso único, mesmo com dois usos ao mesmo tempo", async () => {
      await publico("/v1/auth/password/forgot")
        .send({ email: conta })
        .expect(202);
      const token = await tokenDoEmail(conta, "senha");
      const [a, b] = await Promise.all([
        publico("/v1/auth/password/reset").send({
          token,
          newPassword: "outra frase sintetica bem longa A",
        }),
        publico("/v1/auth/password/reset").send({
          token,
          newPassword: "outra frase sintetica bem longa B",
        }),
      ]);
      expect([a.status, b.status].sort()).toEqual([204, 400]);
      await publico("/v1/auth/password/reset")
        .send({ token, newPassword: SENHA_NOVA })
        .expect(400);
    });

    it("R-03: conta nova sem senha recebe o convite (7 dias) e cria a própria senha", async () => {
      const email = "convidado.emla@example.test";
      const r = await post("/v1/users", rhA)
        .send({ email, role: "gestor", companyId: empresaA })
        .expect(201);
      expect(r.body.convite).toBe(true);
      expect(JSON.stringify(r.body)).not.toMatch(/token|password/i);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: email },
      });
      expect(e.categoria).toBe("convite");
      expect(e.assunto).toBe(
        "Sua conta no Evolli para a Empresa EMLA está pronta",
      );
      expect(e.texto).toContain("&convite=1");
      expect(e.texto).toContain("perfil Gestor");
      const t = await prisma.accessPasswordResetToken.findFirstOrThrow({
        where: { userId: r.body.id },
      });
      const dias = (t.expiresAt.getTime() - t.createdAt.getTime()) / 86_400_000;
      expect(Math.round(dias)).toBe(7);
      // Sem a senha criada, ninguém entra.
      await agent()
        .post("/v1/auth/login")
        .send({ email, password: SENHA_PADRAO })
        .expect(401);
      const token = await tokenDoEmail(email, "convite");
      await publico("/v1/auth/password/reset")
        .send({ token, newPassword: SENHA_NOVA })
        .expect(204);
      await login(email, SENHA_NOVA);
      // Uso único.
      await publico("/v1/auth/password/reset")
        .send({ token, newPassword: "mais uma frase sintetica longa" })
        .expect(400);
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: r.body.id },
      });
      expect(trilha.map((x) => x.action)).toEqual(
        expect.arrayContaining(["user_created", "conta_convite_enviado"]),
      );
      expect(JSON.stringify(trilha)).not.toContain(token);
    });

    it("R-03: compatível — com senha, a conta nasce pronta e sem convite", async () => {
      const email = "comsenha.emla@example.test";
      const r = await post("/v1/users", rhA)
        .send({
          email,
          password: SENHA_PADRAO,
          role: "dp",
          companyId: empresaA,
        })
        .expect(201);
      expect(r.body.convite).toBeUndefined();
      expect(
        await prisma.emailEnvio.count({ where: { destinatario: email } }),
      ).toBe(0);
      await login(email);
    });

    it("R-03: convite fora da lista permitida fica bloqueado, sem conteúdo", async () => {
      const email = "convidado@fora.test";
      await post("/v1/users", rhA)
        .send({ email, role: "dp", companyId: empresaA })
        .expect(201);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: email },
      });
      expect(e.situacao).toBe("bloqueado_teste");
      expect(e.html).toBeNull();
      expect(e.texto).toBeNull();
    });

    it("R-01: o convite do Portal sai com o assunto novo e o rodapé do Evolli", async () => {
      const pessoa = await admitir(empresaA, rhA);
      await post("/v1/portal/convites", rhA)
        .send({ colaboradorIds: [pessoa.id] })
        .expect(200);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: pessoa.email, categoria: "convite" },
      });
      expect(e.assunto).toBe(
        `${pessoa.nome.split(" ")[0]}, a Empresa EMLA liberou seu acesso ao Portal do Colaborador`,
      );
      expect(e.html).toContain('data-evolli="rodape"');
      expect(e.html).toContain("Enviado pelo Evolli em nome da Empresa EMLA.");
    });
  });
});
