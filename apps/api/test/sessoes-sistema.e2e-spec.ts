import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test, TestingModule } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import request from "supertest";
import { GenericContainer, StartedTestContainer, Wait } from "testcontainers";
import { AppModule } from "../src/app.module";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { aplicarLimiteDoCorpo } from "../src/common/corpo-json";

/**
 * T253 — Segurança › Sessões no sistema (`/v1/sistema/sessoes`): quem tem
 * sessão válida agora, só para o master técnico; leitura auditada no máximo
 * uma vez a cada 5 min por conta; encerramento da sessão de outra pessoa
 * auditado na mesma transação. PostgreSQL real e efêmero (Testcontainers),
 * migrations do zero.
 *
 * **Todos os dados são sintéticos.** Domínio reservado `example.test`.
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
const SENHA_PADRAO = "Sessoes!Sintetico#2026";
const NAVEGADOR = "NavegadorSintetico/1.0 (Teste)";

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
    throw new Error(
      `Falha ao executar ${fileName} (exit ${result.exitCode}): ${result.output}`,
    );
  }
}

interface Credencial {
  cookie: string;
  csrfToken: string;
  sessaoId: string;
}

interface SessaoNoSistema {
  id: string;
  conta: { id: string; nome: string; email: string; perfil: string };
  empresa: { id: string; nome: string } | null;
  iniciadaEm: string;
  ultimaAtividadeEm: string;
  expiraEm: string;
  inativaHaSegundos: number;
  online: boolean;
  ip: string | null;
  navegador: string | null;
  atual: boolean;
}

interface PaginaDeSessoes {
  items: SessaoNoSistema[];
  total: number;
  online: number;
  page: number;
  pageSize: number;
}

describe("T253 — Sessões no sistema (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let master: Credencial;
  let masterId: string;
  let rh: Credencial;
  let dp: Credencial;
  let empresaId: string;

  const agent = () => request(app.getHttpServer());

  async function login(email: string): Promise<Credencial> {
    const response = await agent()
      .post("/v1/auth/login")
      .set("User-Agent", NAVEGADOR)
      .send({ email, password: SENHA_PADRAO })
      .expect(200);
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const cookie = cookies
      .find((c) => c.startsWith("evolli_session="))!
      .split(";")[0]!;
    const sessao = await prisma.accessSession.findFirstOrThrow({
      where: { user: { email }, revokedAt: null },
      orderBy: { createdAt: "desc" },
    });
    return { cookie, csrfToken: response.body.csrfToken, sessaoId: sessao.id };
  }

  const get = (rota: string, cred: Credencial) =>
    agent().get(rota).set("Cookie", cred.cookie);
  const del = (rota: string, cred: Credencial) =>
    agent()
      .delete(rota)
      .set("Cookie", cred.cookie)
      .set("x-csrf-token", cred.csrfToken);

  async function criarConta(
    email: string,
    role: string,
    companyId: string | null,
    nomeExibicao: string | null = null,
  ): Promise<string> {
    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    const conta = await prisma.accessUser.create({
      data: {
        email,
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: role as never,
        companyId,
        status: "active",
        nomeExibicao,
      },
    });
    return conta.id;
  }

  const listar = async (query: Record<string, string> = {}) =>
    (await get("/v1/sistema/sessoes", master).query(query).expect(200))
      .body as PaginaDeSessoes;

  const daConta = (pagina: PaginaDeSessoes, email: string) =>
    pagina.items.filter((s) => s.conta.email === email);

  const leiturasAuditadas = () =>
    prisma.auditEvent.count({
      where: { action: "acesso_sessoes_consultadas", actorUserId: masterId },
    });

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
    const migratorUrl = `postgresql://evolli_migrator:${MIGRATOR_PASSWORD}@${host}:${port}/${ADMIN_DB}?schema=app`;
    const appUrl = `postgresql://evolli_app:${APP_PASSWORD}@${host}:${port}/${ADMIN_DB}?schema=app`;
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
    prisma = new PrismaClient({ datasources: { db: { url: appUrl } } });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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

    const empresa = await prisma.empresa.create({
      data: { codigo: "SESS", nome: "Empresa Sintética Sessões" },
    });
    empresaId = empresa.id;
    masterId = await criarConta(
      "master.sessoes@example.test",
      "master_tecnico",
      null,
    );
    await criarConta(
      "rh.sessoes@example.test",
      "rh",
      empresaId,
      "Ana Sintética",
    );
    await criarConta("dp.sessoes@example.test", "dp", empresaId);
    await criarConta("parada.sessoes@example.test", "gestor", empresaId);
    await criarConta("expirada.sessoes@example.test", "gestor", empresaId);
    await criarConta("encerrada.sessoes@example.test", "gestor", empresaId);
    await criarConta("inativa.sessoes@example.test", "gestor", empresaId);
    await criarConta("ausente.sessoes@example.test", "financeiro", empresaId);

    master = await login("master.sessoes@example.test");
    rh = await login("rh.sessoes@example.test");
    dp = await login("dp.sessoes@example.test");

    // Sessões que já não valem (mesmas regras do SessionGuard).
    const parada = await login("parada.sessoes@example.test");
    await prisma.accessSession.update({
      where: { id: parada.sessaoId },
      data: { lastSeenAt: new Date(Date.now() - 31 * 60_000) },
    });
    const expirada = await login("expirada.sessoes@example.test");
    await prisma.accessSession.update({
      where: { id: expirada.sessaoId },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    const encerrada = await login("encerrada.sessoes@example.test");
    await prisma.accessSession.update({
      where: { id: encerrada.sessaoId },
      data: { revokedAt: new Date(), revokedReason: "logout" },
    });
    await login("inativa.sessoes@example.test");
    await prisma.accessUser.update({
      where: { email: "inativa.sessoes@example.test" },
      data: { status: "disabled" },
    });

    // Válida, mas parada há 12 min: ausente.
    const ausente = await login("ausente.sessoes@example.test");
    await prisma.accessSession.update({
      where: { id: ausente.sessaoId },
      data: { lastSeenAt: new Date(Date.now() - 12 * 60_000) },
    });
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  describe("acesso (S1: só o master técnico)", () => {
    it("sem sessão: 401", async () => {
      await agent().get("/v1/sistema/sessoes").expect(401);
    });

    it("RH e DP não leem: 403, e a recusa fica na trilha como access_session", async () => {
      await get("/v1/sistema/sessoes", rh).expect(403);
      await get("/v1/sistema/sessoes", dp).expect(403);
      const negacao = await prisma.auditEvent.findFirst({
        where: { action: "authorization_denied", actorRole: "rh" },
        orderBy: { occurredAt: "desc" },
      });
      expect(negacao?.resource).toBe("access_session");
    });

    it("RH não encerra a sessão de ninguém: 403 e a sessão continua", async () => {
      await del(`/v1/sistema/sessoes/${dp.sessaoId}`, rh).expect(403);
      await get("/v1/users/me", dp).expect(200);
    });

    it("nenhuma leitura recusada gerou evento de consulta", async () => {
      expect(
        await prisma.auditEvent.count({
          where: { action: "acesso_sessoes_consultadas" },
        }),
      ).toBe(0);
    });
  });

  describe("lista (S2)", () => {
    it("a primeira leitura grava um evento; as seguintes, dentro de 5 min, não", async () => {
      expect(await leiturasAuditadas()).toBe(0);
      await listar();
      expect(await leiturasAuditadas()).toBe(1);
      await listar();
      await listar({ page: "1", pageSize: "1" });
      expect(await leiturasAuditadas()).toBe(1);

      const evento = await prisma.auditEvent.findFirstOrThrow({
        where: { action: "acesso_sessoes_consultadas" },
      });
      expect(evento).toMatchObject({
        actorRole: "master_tecnico",
        resource: "access_session",
        resourceId: null,
        result: "success",
      });
    });

    it("mostra conta, perfil, empresa, horários, IP e navegador, online", async () => {
      const pagina = await listar();
      const [sessao] = daConta(pagina, "rh.sessoes@example.test");
      expect(sessao).toMatchObject({
        id: rh.sessaoId,
        conta: {
          nome: "Ana Sintética",
          email: "rh.sessoes@example.test",
          perfil: "rh",
        },
        empresa: { id: empresaId, nome: "Empresa Sintética Sessões" },
        online: true,
        navegador: NAVEGADOR,
        atual: false,
      });
      expect(typeof sessao!.ip).toBe("string");
      expect(sessao!.inativaHaSegundos).toBeLessThan(300);
      expect(new Date(sessao!.iniciadaEm).getTime()).toBeLessThanOrEqual(
        new Date(sessao!.ultimaAtividadeEm).getTime(),
      );
      expect(new Date(sessao!.expiraEm).getTime()).toBeGreaterThan(Date.now());
    });

    it("sem nome de exibição, o nome é o e-mail", async () => {
      const [sessao] = daConta(await listar(), "dp.sessoes@example.test");
      expect(sessao?.conta.nome).toBe("dp.sessoes@example.test");
    });

    it("parada há 12 min: válida, mas ausente", async () => {
      const [sessao] = daConta(await listar(), "ausente.sessoes@example.test");
      expect(sessao?.online).toBe(false);
      expect(sessao!.inativaHaSegundos).toBeGreaterThanOrEqual(720);
    });

    it("a sessão do próprio master vem marcada como atual e sem empresa", async () => {
      const [sessao] = daConta(await listar(), "master.sessoes@example.test");
      expect(sessao).toMatchObject({
        id: master.sessaoId,
        atual: true,
        online: true,
        empresa: null,
        conta: { perfil: "master_tecnico" },
      });
    });

    it("sessões que já não valem ficam de fora", async () => {
      const pagina = await listar();
      for (const email of [
        "parada.sessoes@example.test",
        "expirada.sessoes@example.test",
        "encerrada.sessoes@example.test",
        "inativa.sessoes@example.test",
      ]) {
        expect(daConta(pagina, email)).toEqual([]);
      }
      expect(pagina.total).toBe(4);
      expect(pagina.online).toBe(3);
    });

    it("ordena pela última atividade, mais recente primeiro", async () => {
      const { items } = await listar();
      const horarios = items.map((s) =>
        new Date(s.ultimaAtividadeEm).getTime(),
      );
      expect(horarios).toEqual([...horarios].sort((a, b) => b - a));
      expect(items[0]?.atual).toBe(true);
    });

    it("pagina (25 por padrão, até 100)", async () => {
      const padrao = await listar();
      expect(padrao).toMatchObject({ page: 1, pageSize: 25, total: 4 });
      const pagina2 = await listar({ page: "2", pageSize: "3" });
      expect(pagina2).toMatchObject({ page: 2, pageSize: 3, total: 4 });
      expect(pagina2.items).toHaveLength(1);
      await get("/v1/sistema/sessoes", master)
        .query({ pageSize: "101" })
        .expect(400);
    });

    it("nunca devolve token, hash ou CSRF", async () => {
      const corpo = JSON.stringify(await listar());
      expect(corpo).not.toMatch(/tokenHash|csrfTokenHash|evolli_session/i);
      const hashes = await prisma.accessSession.findMany({
        select: { tokenHash: true, csrfTokenHash: true },
      });
      for (const { tokenHash, csrfTokenHash } of hashes) {
        expect(corpo).not.toContain(tokenHash);
        expect(corpo).not.toContain(csrfTokenHash);
      }
      expect(corpo).not.toContain(rh.cookie.split("=")[1]);
    });
  });

  describe("encerrar (S4)", () => {
    it("exige CSRF", async () => {
      await agent()
        .delete(`/v1/sistema/sessoes/${dp.sessaoId}`)
        .set("Cookie", master.cookie)
        .expect(403);
      await get("/v1/users/me", dp).expect(200);
    });

    it("id que não é UUID: 400; sessão inexistente: 404", async () => {
      await del("/v1/sistema/sessoes/nao-e-uuid", master).expect(400);
      await del(
        "/v1/sistema/sessoes/00000000-0000-4000-8000-000000000000",
        master,
      ).expect(404);
    });

    it("a própria sessão em uso não se encerra por aqui: 409", async () => {
      await del(`/v1/sistema/sessoes/${master.sessaoId}`, master).expect(409);
      await get("/v1/users/me", master).expect(200);
    });

    it("encerra a sessão de outra pessoa, que cai na próxima ação, e grava na trilha", async () => {
      await del(`/v1/sistema/sessoes/${rh.sessaoId}`, master).expect(204);

      await get("/v1/users/me", rh).expect(401);
      const sessao = await prisma.accessSession.findUniqueOrThrow({
        where: { id: rh.sessaoId },
      });
      expect(sessao.revokedAt).not.toBeNull();
      expect(sessao.revokedReason).toBe("revoked_by_admin");

      const evento = await prisma.auditEvent.findFirstOrThrow({
        where: { action: "session_revoked", resourceId: rh.sessaoId },
      });
      expect(evento).toMatchObject({
        actorUserId: masterId,
        actorRole: "master_tecnico",
        resource: "access_session",
        companyId: empresaId,
        result: "success",
      });

      expect(daConta(await listar(), "rh.sessoes@example.test")).toEqual([]);
    });

    it("sessão já encerrada ou que já não vale: 404", async () => {
      await del(`/v1/sistema/sessoes/${rh.sessaoId}`, master).expect(404);
      const parada = await prisma.accessSession.findFirstOrThrow({
        where: { user: { email: "parada.sessoes@example.test" } },
      });
      await del(`/v1/sistema/sessoes/${parada.id}`, master).expect(404);
    });

    it("as outras sessões seguem valendo", async () => {
      await get("/v1/users/me", dp).expect(200);
    });
  });
});
