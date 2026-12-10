/**
 * T242 — Permissões de acesso: proteções de conta e credencial (e2e,
 * PostgreSQL real e efêmero via Testcontainers; dados sintéticos).
 *
 * - R-221: o DP só desativa contas de colaborador e de gestor;
 * - R-222: a empresa nunca fica sem a última conta de RH ativa, nem em duas
 *   ações simultâneas;
 * - R-223: reativar conta desativada, por senha inicial ou por convite;
 * - R-224: trocar o papel encerra as sessões abertas da conta;
 * - R-225: a própria pessoa troca a senha e sai de todos os dispositivos.
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import request from "supertest";
import { GenericContainer, StartedTestContainer, Wait } from "testcontainers";
import { AppModule } from "../src/app.module";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";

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

const SENHA_PADRAO = "Protecoes!Conta2026#Teste";
const SENHA_NOVA = "Protecoes!Conta2026#Trocada";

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

async function buildApp(): Promise<INestApplication> {
  const moduleRef: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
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
  return app;
}

interface Credencial {
  email: string;
  cookie: string;
  csrfToken: string;
}

describe("T242 — proteções de conta e credencial (e2e)", () => {
  let container: StartedTestContainer;
  let appUrl: string;
  let migratorUrl: string;
  let app: INestApplication;
  let prisma: PrismaClient;

  let master: Credencial;
  let empresaA: string;
  let empresaB: string;
  let rhA: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;

  const agent = () => request(app.getHttpServer());

  async function login(email: string, senha: string): Promise<Credencial> {
    const response = await agent()
      .post("/v1/auth/login")
      .send({ email, password: senha })
      .expect(200);
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const cookie = cookies
      .find((c) => c.startsWith("evolli_session="))!
      .split(";")[0]!;
    return { email, cookie, csrfToken: response.body.csrfToken };
  }

  const comCsrf = (
    metodo: "post" | "patch" | "delete",
    rota: string,
    cred: Credencial,
  ) => {
    const servidor = agent();
    return servidor[metodo](rota)
      .set("Cookie", cred.cookie)
      .set("x-csrf-token", cred.csrfToken);
  };
  const post = (rota: string, cred: Credencial) => comCsrf("post", rota, cred);
  const patch = (rota: string, cred: Credencial) =>
    comCsrf("patch", rota, cred);
  const del = (rota: string, cred: Credencial) => comCsrf("delete", rota, cred);
  const get = (rota: string, cred: Credencial) =>
    agent().get(rota).set("Cookie", cred.cookie);

  const conta = (email: string) =>
    prisma.accessUser.findUniqueOrThrow({ where: { email } });

  let serie = 0;
  /** Cria a conta pelo master e devolve a credencial já logada. */
  async function criar(
    papel: string,
    empresaId: string,
    rotulo = papel,
  ): Promise<Credencial & { id: string }> {
    serie += 1;
    const email = `${rotulo}.${serie}.t242@example.test`;
    const criada = await post("/v1/users", master)
      .send({
        email,
        password: SENHA_PADRAO,
        role: papel,
        companyId: empresaId,
      })
      .expect(201);
    return { ...(await login(email, SENHA_PADRAO)), id: criada.body.id };
  }

  const eventos = (action: string, resourceId: string) =>
    prisma.auditEvent.count({
      where: { action: action as never, resourceId },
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
    app = await buildApp();
    prisma = new PrismaClient({ datasources: { db: { url: appUrl } } });

    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    const passwordHash = await new PasswordHashService().hash(SENHA_PADRAO);
    await prisma.accessUser.create({
      data: {
        email: "master.t242@example.test",
        passwordHash,
        role: "master_tecnico",
        status: "active",
      },
    });
    master = await login("master.t242@example.test", SENHA_PADRAO);

    empresaA = (
      await post("/v1/empresas", master)
        .send({ codigo: "PROTA", nome: "Empresa Proteção A" })
        .expect(201)
    ).body.id;
    empresaB = (
      await post("/v1/empresas", master)
        .send({ codigo: "PROTB", nome: "Empresa Proteção B" })
        .expect(201)
    ).body.id;

    rhA = await criar("rh", empresaA, "rh-a");
    dpA = await criar("dp", empresaA, "dp-a");
    rhB = await criar("rh", empresaB, "rh-b");
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
    await container?.stop();
  });

  // -------------------------------------------------------------------------
  describe("R-221 — quem desativa quem", () => {
    it("o DP desativa conta de colaborador e de gestor da empresa", async () => {
      for (const papel of ["colaborador", "gestor"]) {
        const alvo = await criar(papel, empresaA);
        await post(`/v1/users/${alvo.id}/disable`, dpA).expect(204);
        expect((await conta(alvo.email)).status).toBe("disabled");
      }
    });

    it("o DP NÃO desativa conta de RH, de outro DP nem de financeiro", async () => {
      for (const papel of ["rh", "dp", "financeiro"]) {
        const alvo = await criar(papel, empresaA);
        await post(`/v1/users/${alvo.id}/disable`, dpA).expect(403);
        expect((await conta(alvo.email)).status).toBe("active");
        // A sessão do alvo continua valendo.
        await get("/v1/users/me", alvo).expect(200);
      }
    });

    it("o DP NÃO encerra sessão de conta de RH", async () => {
      const sessao = await prisma.accessSession.findFirstOrThrow({
        where: { user: { email: rhA.email }, revokedAt: null },
      });
      await del(`/v1/auth/sessions/${sessao.id}`, dpA).expect(403);
      await get("/v1/users/me", rhA).expect(200);
    });

    it("o RH continua desativando o DP; alvo de outra empresa é 404", async () => {
      const alvo = await criar("dp", empresaA);
      await post(`/v1/users/${alvo.id}/disable`, rhA).expect(204);
      const deB = await criar("colaborador", empresaB);
      await post(`/v1/users/${deB.id}/disable`, dpA).expect(404);
    });
  });

  // -------------------------------------------------------------------------
  describe("R-222 — a última conta de RH ativa da empresa", () => {
    it("recusa desativar a última conta de RH ativa (nada muda)", async () => {
      // Na empresa B só existe um RH ativo.
      const unico = await conta(rhB.email);
      const resposta = await post(
        `/v1/users/${unico.id}/disable`,
        master,
      ).expect(422);
      expect(resposta.body.codigo).toBe("conta_ultimo_responsavel");
      expect((await conta(rhB.email)).status).toBe("active");
      await get("/v1/users/me", rhB).expect(200);
      expect(await eventos("user_disabled", unico.id)).toBe(0);
    });

    it("recusa rebaixar a última conta de RH ativa (o papel não muda)", async () => {
      const unico = await conta(rhB.email);
      const resposta = await patch(`/v1/users/${unico.id}/role`, master)
        .send({ role: "dp" })
        .expect(422);
      expect(resposta.body.codigo).toBe("conta_ultimo_responsavel");
      expect((await conta(rhB.email)).role).toBe("rh");
    });

    it("manter o papel rh na última conta não é rebaixar", async () => {
      const unico = await conta(rhB.email);
      await patch(`/v1/users/${unico.id}/role`, master)
        .send({ role: "rh" })
        .expect(200);
    });

    it("com dois RH ativos, um pode sair; conta desativada não conta", async () => {
      const segundo = await criar("rh", empresaB);
      await post(`/v1/users/${segundo.id}/disable`, master).expect(204);
      // Voltou a ser o único ativo: o desativado não conta.
      const unico = await conta(rhB.email);
      await post(`/v1/users/${unico.id}/disable`, master).expect(422);
    });

    it("duas saídas simultâneas nunca deixam a empresa sem RH", async () => {
      for (let rodada = 0; rodada < 4; rodada += 1) {
        const empresa = (
          await post("/v1/empresas", master)
            .send({
              codigo: `PROTC${rodada}`,
              nome: `Empresa Proteção C${rodada}`,
            })
            .expect(201)
        ).body.id;
        const um = await criar("rh", empresa);
        const dois = await criar("rh", empresa);
        // Uma desativação e um rebaixamento ao mesmo tempo, nas duas únicas
        // contas de RH: só uma pode passar.
        const respostas = await Promise.all([
          post(`/v1/users/${um.id}/disable`, master),
          patch(`/v1/users/${dois.id}/role`, master).send({ role: "dp" }),
        ]);
        const ativos = await prisma.accessUser.count({
          where: { companyId: empresa, role: "rh", status: "active" },
        });
        expect(ativos).toBe(1);
        expect(respostas.map((r) => r.status)).toContain(422);
      }
    });
  });

  // -------------------------------------------------------------------------
  describe("R-224 — trocar o papel encerra as sessões da conta", () => {
    it("a sessão aberta do alvo deixa de valer e a trilha registra", async () => {
      const alvo = await criar("gestor", empresaA);
      await get("/v1/users/me", alvo).expect(200);
      await patch(`/v1/users/${alvo.id}/role`, rhA)
        .send({ role: "dp" })
        .expect(200);
      await get("/v1/users/me", alvo).expect(401);
      expect(await eventos("session_revoked", alvo.id)).toBe(1);
      const sessao = await prisma.accessSession.findFirstOrThrow({
        where: { userId: alvo.id },
      });
      expect(sessao.revokedReason).toBe("role_changed");
    });

    it("manter o mesmo papel não encerra sessão", async () => {
      const alvo = await criar("gestor", empresaA);
      await patch(`/v1/users/${alvo.id}/role`, rhA)
        .send({ role: "gestor" })
        .expect(200);
      await get("/v1/users/me", alvo).expect(200);
      expect(await eventos("session_revoked", alvo.id)).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  describe("R-223 — reativar conta desativada", () => {
    async function desativada(papel: string, empresaId = empresaA) {
      const alvo = await criar(papel, empresaId);
      await post(`/v1/users/${alvo.id}/disable`, master).expect(204);
      return alvo;
    }

    it("o RH reativa com senha inicial: a conta entra com a senha nova", async () => {
      const alvo = await desativada("colaborador");
      const resposta = await post(`/v1/users/${alvo.id}/reactivate`, rhA)
        .send({ password: SENHA_NOVA })
        .expect(200);
      expect(resposta.body.status).toBe("active");
      expect(resposta.body.convite).toBeUndefined();
      expect(resposta.body.passwordHash).toBeUndefined();
      await agent()
        .post("/v1/auth/login")
        .send({ email: alvo.email, password: SENHA_PADRAO })
        .expect(401);
      await login(alvo.email, SENHA_NOVA);
      // A sessão antiga continua encerrada.
      await get("/v1/users/me", alvo).expect(401);
      expect(await eventos("conta_reativada", alvo.id)).toBe(1);
    });

    it("sem senha, reativa por convite: link de uso único e a senha antiga não vale", async () => {
      const alvo = await desativada("gestor");
      const resposta = await post(`/v1/users/${alvo.id}/reactivate`, rhA)
        .send({})
        .expect(200);
      expect(resposta.body.convite).toBe(true);
      expect((await conta(alvo.email)).status).toBe("active");
      await agent()
        .post("/v1/auth/login")
        .send({ email: alvo.email, password: SENHA_PADRAO })
        .expect(401);
      const tokens = await prisma.accessPasswordResetToken.count({
        where: { userId: alvo.id, usedAt: null },
      });
      expect(tokens).toBe(1);
      expect(await eventos("conta_convite_enviado", alvo.id)).toBe(1);
    });

    it("recusa reativar conta que não está desativada", async () => {
      const ativa = await criar("colaborador", empresaA);
      const resposta = await post(`/v1/users/${ativa.id}/reactivate`, rhA)
        .send({ password: SENHA_NOVA })
        .expect(422);
      expect(resposta.body.codigo).toBe("conta_nao_esta_desativada");
      await get("/v1/users/me", ativa).expect(200);
    });

    it("recusa senha fora da regra única (T243), sem reativar", async () => {
      const alvo = await desativada("colaborador");
      const curta = await post(`/v1/users/${alvo.id}/reactivate`, rhA)
        .send({ password: "curta" })
        .expect(422);
      expect(curta.body.codigo).toBe("senha_fraca");
      expect(curta.body.faltas).toEqual(
        expect.arrayContaining(["too_short", "missing_number"]),
      );
      // A regra antiga do Portal (8+) aceitaria; a única exige 12+.
      const portalAntiga = await post(`/v1/users/${alvo.id}/reactivate`, rhA)
        .send({ password: "Cadeado2026" })
        .expect(422);
      expect(portalAntiga.body.faltas).toEqual(["too_short"]);
      expect((await conta(alvo.email)).status).toBe("disabled");
    });

    it("o DP não reativa; RH de outra empresa recebe 404; ninguém reativa a si mesmo", async () => {
      const alvo = await desativada("colaborador");
      await post(`/v1/users/${alvo.id}/reactivate`, dpA)
        .send({ password: SENHA_NOVA })
        .expect(403);
      await post(`/v1/users/${alvo.id}/reactivate`, rhB)
        .send({ password: SENHA_NOVA })
        .expect(404);
      const eu = await conta(rhA.email);
      await post(`/v1/users/${eu.id}/reactivate`, rhA)
        .send({ password: SENHA_NOVA })
        .expect(403);
      expect((await conta(alvo.email)).status).toBe("disabled");
    });

    it("conta master técnico nunca é reativada por rota", async () => {
      const { PasswordHashService } =
        await import("../src/auth/password/password-hash.service");
      const outro = await prisma.accessUser.create({
        data: {
          email: "master.parado.t242@example.test",
          passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
          role: "master_tecnico",
          status: "disabled",
        },
      });
      await post(`/v1/users/${outro.id}/reactivate`, master)
        .send({ password: SENHA_NOVA })
        .expect(403);
      await post(`/v1/users/${outro.id}/reactivate`, rhA)
        .send({ password: SENHA_NOVA })
        .expect(404);
    });
  });

  // -------------------------------------------------------------------------
  describe("R-225 — a própria pessoa troca a senha e sai de todos os dispositivos", () => {
    it("senha atual errada ou senha nova fraca: nada muda", async () => {
      const eu = await criar("dp", empresaA);
      const errada = await post("/v1/users/me/password", eu)
        .send({ senhaAtual: "Nao!E2026#EstaSenhaAqui", novaSenha: SENHA_NOVA })
        .expect(422);
      expect(errada.body.codigo).toBe("conta_senha_atual_incorreta");
      const fraca = await post("/v1/users/me/password", eu)
        .send({ senhaAtual: SENHA_PADRAO, novaSenha: "curta" })
        .expect(422);
      expect(fraca.body.codigo).toBe("senha_fraca");
      expect(fraca.body.faltas).toEqual(
        expect.arrayContaining(["too_short", "missing_number"]),
      );
      const igual = await post("/v1/users/me/password", eu)
        .send({ senhaAtual: SENHA_PADRAO, novaSenha: SENHA_PADRAO })
        .expect(422);
      expect(igual.body.codigo).toBe("senha_fraca");
      expect(igual.body.faltas).toEqual(["same_as_current"]);
      await login(eu.email, SENHA_PADRAO);
      expect(await eventos("conta_senha_alterada", eu.id)).toBe(0);
    });

    it("troca a senha, mantém esta sessão e encerra as outras", async () => {
      const eu = await criar("rh", empresaA);
      const outraAba = await login(eu.email, SENHA_PADRAO);
      await post("/v1/users/me/password", eu)
        .send({ senhaAtual: SENHA_PADRAO, novaSenha: SENHA_NOVA })
        .expect(204);
      await get("/v1/users/me", eu).expect(200);
      await get("/v1/users/me", outraAba).expect(401);
      await agent()
        .post("/v1/auth/login")
        .send({ email: eu.email, password: SENHA_PADRAO })
        .expect(401);
      await login(eu.email, SENHA_NOVA);
      expect(await eventos("conta_senha_alterada", eu.id)).toBe(1);
    });

    it("exige o token CSRF e não aceita campo a mais", async () => {
      const eu = await criar("gestor", empresaA);
      await agent()
        .post("/v1/users/me/password")
        .set("Cookie", eu.cookie)
        .send({ senhaAtual: SENHA_PADRAO, novaSenha: SENHA_NOVA })
        .expect(403);
      await post("/v1/users/me/password", eu)
        .send({ senhaAtual: SENHA_PADRAO, novaSenha: SENHA_NOVA, role: "rh" })
        .expect(400);
      await login(eu.email, SENHA_PADRAO);
    });

    it("muitas tentativas com a senha atual errada são bloqueadas", async () => {
      const eu = await criar("gestor", empresaA);
      for (let i = 0; i < 5; i += 1) {
        await post("/v1/users/me/password", eu)
          .send({
            senhaAtual: "Nao!E2026#EstaSenhaAqui",
            novaSenha: SENHA_NOVA,
          })
          .expect(422);
      }
      await post("/v1/users/me/password", eu)
        .send({ senhaAtual: SENHA_PADRAO, novaSenha: SENHA_NOVA })
        .expect(429);
      await login(eu.email, SENHA_PADRAO);
    });

    it("sair de todos os dispositivos encerra todas as sessões da conta, e só dela", async () => {
      const eu = await criar("financeiro", empresaA);
      const outraAba = await login(eu.email, SENHA_PADRAO);
      const vizinho = await criar("gestor", empresaA);
      await del("/v1/auth/sessions", eu).expect(204);
      await get("/v1/users/me", eu).expect(401);
      await get("/v1/users/me", outraAba).expect(401);
      await get("/v1/users/me", vizinho).expect(200);
      expect(await eventos("session_revoked", eu.id)).toBe(1);
      const abertas = await prisma.accessSession.count({
        where: { userId: eu.id, revokedAt: null },
      });
      expect(abertas).toBe(0);
    });

    it("sair de todos exige o token CSRF", async () => {
      const eu = await criar("gestor", empresaA);
      await agent()
        .delete("/v1/auth/sessions")
        .set("Cookie", eu.cookie)
        .expect(403);
      await get("/v1/users/me", eu).expect(200);
    });
  });

  describe("master técnico fora das listas do cliente (decisão 5)", () => {
    it("RH e DP nunca recebem conta master na lista de contas, nem por filtro, nem por id", async () => {
      const masterId = (await conta("master.t242@example.test")).id;
      for (const cred of [rhA, dpA]) {
        for (const filtro of [
          "",
          "?role=master_tecnico",
          "?status=active",
          "?status=disabled",
          `?companyId=${empresaA}`,
          `?companyId=${empresaA}&role=master_tecnico`,
        ]) {
          const r = await get(`/v1/users${filtro}`, cred);
          const itens = (r.body.items ?? []) as { id: string; role: string }[];
          expect(itens.some((u) => u.role === "master_tecnico")).toBe(false);
          expect(itens.some((u) => u.id === masterId)).toBe(false);
        }
        await get(`/v1/users/${masterId}`, cred).expect(404);
      }
    });
  });

  describe("R-227 — exportações na trilha", () => {
    it("qualquer papel registra a exportação: tipo, empresa ativa e papel, sem conteúdo", async () => {
      const gestor = await criar("gestor", empresaA);
      const financeiro = await criar("financeiro", empresaA);
      const recurso = "8d3c8a52-7c1f-4c55-9a3e-2b1f8f2d0a11";
      for (const [cred, papel] of [
        [rhA, "rh"],
        [dpA, "dp"],
        [gestor, "gestor"],
        [financeiro, "financeiro"],
      ] as const) {
        await post("/v1/exportacoes", cred)
          .send({ tipo: "lista_de_pdis", recursoId: recurso })
          .expect(204);
        const e = await prisma.auditEvent.findFirstOrThrow({
          where: {
            action: "exportacao_registrada" as never,
            actorUserId: (await conta(cred.email)).id,
          },
        });
        expect(e).toMatchObject({
          actorRole: papel,
          companyId: empresaA,
          resource: "exportacao_lista_de_pdis",
          resourceId: recurso,
          result: "success",
        });
      }
      await post("/v1/exportacoes", rhA).send({ tipo: "escala" }).expect(204);
      expect(
        await prisma.auditEvent.count({
          where: {
            action: "exportacao_registrada" as never,
            resource: "exportacao_escala",
            resourceId: null,
          },
        }),
      ).toBe(1);
    });

    it("tipo fora da lista, campo a mais ou id inválido: 400 e nada na trilha", async () => {
      const antes = await prisma.auditEvent.count({
        where: { action: "exportacao_registrada" as never },
      });
      for (const corpo of [
        {},
        { tipo: "qualquer_coisa" },
        { tipo: "escala", extra: 1 },
        { tipo: "escala", recursoId: "nao-e-id" },
      ]) {
        await post("/v1/exportacoes", rhA).send(corpo).expect(400);
      }
      expect(
        await prisma.auditEvent.count({
          where: { action: "exportacao_registrada" as never },
        }),
      ).toBe(antes);
    });

    it("exige sessão e o token CSRF", async () => {
      await agent()
        .post("/v1/exportacoes")
        .send({ tipo: "escala" })
        .expect(401);
      await agent()
        .post("/v1/exportacoes")
        .set("Cookie", rhA.cookie)
        .send({ tipo: "escala" })
        .expect(403);
    });
  });
  // -------------------------------------------------------------------------
  describe("T245 — convites pendentes (reenviar, cancelar, último acesso)", () => {
    /** Conta criada por convite (sem senha): nunca entrou. */
    async function convidada(papel = "colaborador", empresaId = empresaA) {
      serie += 1;
      const email = `convidada.${serie}.t245@example.test`;
      const criada = await post("/v1/users", master)
        .send({ email, role: papel, companyId: empresaId })
        .expect(201);
      return { id: criada.body.id as string, email };
    }
    const daLista = async (cred: Credencial, id: string) => {
      const r = await get("/v1/users?limit=100", cred).expect(200);
      return (r.body.items as Array<Record<string, unknown>>).find(
        (u) => u.id === id,
      );
    };
    const convitesNaFila = (email: string) =>
      prisma.emailEnvio.count({
        where: { destinatario: email, categoria: "convite" },
      });

    it("R-01/R-02: a lista diz quem tem convite pendente e o último acesso", async () => {
      const nova = await convidada();
      const linha = await daLista(rhA, nova.id);
      expect(linha?.convitePendente).toBe(true);
      expect(linha?.ultimoAcessoEm).toBeNull();

      const entrou = await criar("colaborador", empresaA);
      const outra = await daLista(rhA, entrou.id);
      expect(outra?.convitePendente).toBe(false);
      expect(typeof outra?.ultimoAcessoEm).toBe("string");
      expect(Number.isNaN(Date.parse(outra!.ultimoAcessoEm as string))).toBe(
        false,
      );
    });

    it("R-01: conta criada com senha que nunca entrou também está pendente", async () => {
      serie += 1;
      const email = `comsenha.${serie}.t245@example.test`;
      const criada = await post("/v1/users", master)
        .send({
          email,
          password: SENHA_PADRAO,
          role: "gestor",
          companyId: empresaA,
        })
        .expect(201);
      expect((await daLista(rhA, criada.body.id))?.convitePendente).toBe(true);
      // Reenviar não troca a senha atual (R-03).
      await post(`/v1/users/${criada.body.id}/invite/resend`, rhA)
        .send({})
        .expect(200);
      await login(email, SENHA_PADRAO);
      expect((await daLista(rhA, criada.body.id))?.convitePendente).toBe(false);
    });

    it("R-03: o RH reenvia — link novo de 7 dias, o anterior deixa de valer, e-mail na fila", async () => {
      const nova = await convidada("gestor");
      expect(await convitesNaFila(nova.email)).toBe(1);
      const antes = Date.now();
      const resposta = await post(`/v1/users/${nova.id}/invite/resend`, rhA)
        .send({})
        .expect(200);
      expect(resposta.body.convite).toBe(true);
      expect(resposta.body.passwordHash).toBeUndefined();

      const tokens = await prisma.accessPasswordResetToken.findMany({
        where: { userId: nova.id },
        orderBy: { createdAt: "asc" },
      });
      expect(tokens).toHaveLength(2);
      expect(tokens[0]!.usedAt).not.toBeNull();
      expect(tokens[1]!.usedAt).toBeNull();
      const validade = tokens[1]!.expiresAt.getTime() - antes;
      expect(validade).toBeGreaterThan(7 * 24 * 3600_000 - 60_000);
      expect(validade).toBeLessThanOrEqual(7 * 24 * 3600_000 + 60_000);

      expect(await convitesNaFila(nova.email)).toBe(2);
      expect(await eventos("conta_convite_reenviado", nova.id)).toBe(1);
      // A trilha não guarda e-mail, token nem senha.
      const evento = await prisma.auditEvent.findFirstOrThrow({
        where: {
          action: "conta_convite_reenviado" as never,
          resourceId: nova.id,
        },
      });
      expect(JSON.stringify(evento)).not.toContain(nova.email);
    });

    it("R-05: não reenvia para conta que já entrou nem para desativada", async () => {
      const entrou = await criar("colaborador", empresaA);
      const ja = await post(`/v1/users/${entrou.id}/invite/resend`, rhA)
        .send({})
        .expect(422);
      expect(ja.body.codigo).toBe("conta_ja_acessou");

      const parada = await convidada();
      await post(`/v1/users/${parada.id}/disable`, master).expect(204);
      const off = await post(`/v1/users/${parada.id}/invite/resend`, rhA)
        .send({})
        .expect(422);
      expect(off.body.codigo).toBe("conta_nao_esta_ativa");
      expect(await convitesNaFila(parada.email)).toBe(1);
    });

    it("R-05: o DP não reenvia; RH de outra empresa recebe 404; ninguém reenvia a si mesmo", async () => {
      const nova = await convidada();
      await post(`/v1/users/${nova.id}/invite/resend`, dpA)
        .send({})
        .expect(403);
      await post(`/v1/users/${nova.id}/invite/resend`, rhB)
        .send({})
        .expect(404);
      const eu = await conta(rhA.email);
      await post(`/v1/users/${eu.id}/invite/resend`, rhA).send({}).expect(403);
      expect(await convitesNaFila(nova.email)).toBe(1);
    });

    it("R-04: cancelar (desativar) anula os links abertos e tira a pendência", async () => {
      const nova = await convidada();
      await post(`/v1/users/${nova.id}/disable`, rhA).expect(204);
      const abertos = await prisma.accessPasswordResetToken.count({
        where: { userId: nova.id, usedAt: null },
      });
      expect(abertos).toBe(0);
      const linha = await daLista(rhA, nova.id);
      expect(linha?.status).toBe("disabled");
      expect(linha?.convitePendente).toBe(false);
    });
  });
});
