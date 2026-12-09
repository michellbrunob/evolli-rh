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
import { serializarSemIds } from "./serializar-sem-ids";

/**
 * T241 — Roadmap (`/v1/roadmap/...`): quadro único para todas as empresas,
 * sugestões que entram pendentes e só aparecem depois de aprovadas,
 * curtidas por conta, curadoria só do master técnico (revisar, recusar,
 * excluir) e a trilha (só ids). PostgreSQL real e efêmero
 * (Testcontainers), migrations do zero.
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
const SENHA_PADRAO = "Roadmap!Sintetico#2026";

const SUGESTAO = "Exportar o relatório de férias sintético em planilha.";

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
}

interface ItemDoQuadro {
  numero: number;
  titulo: string;
  descricao: string | null;
  situacao: string;
  destaque: boolean;
  curtidas: number;
  curtidoPorMim: boolean;
  criadoEm: string;
  textoOriginal?: string;
  sugeridoPor?: {
    nome: string;
    email: string;
    empresa: string | null;
  } | null;
}

describe("T241 — Roadmap (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let master: Credencial;
  let rhA: Credencial;
  let gestorA: Credencial;
  let rhB: Credencial;
  let colaboradorA: Credencial;

  const agent = () => request(app.getHttpServer());

  async function login(email: string): Promise<Credencial> {
    const response = await agent()
      .post("/v1/auth/login")
      .send({ email, password: SENHA_PADRAO })
      .expect(200);
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const cookie = cookies
      .find((c) => c.startsWith("evolli_session="))!
      .split(";")[0]!;
    return { cookie, csrfToken: response.body.csrfToken };
  }

  const comCsrf = (r: request.Test, cred: Credencial) =>
    r.set("Cookie", cred.cookie).set("x-csrf-token", cred.csrfToken);
  const post = (rota: string, cred: Credencial) =>
    comCsrf(agent().post(rota), cred);
  const put = (rota: string, cred: Credencial) =>
    comCsrf(agent().put(rota), cred);
  const del = (rota: string, cred: Credencial) =>
    comCsrf(agent().delete(rota), cred);
  const get = (rota: string, cred: Credencial) =>
    agent().get(rota).set("Cookie", cred.cookie);

  async function criarConta(
    email: string,
    role: string,
    companyId: string | null,
  ): Promise<Credencial> {
    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    await prisma.accessUser.create({
      data: {
        email,
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: role as never,
        companyId,
        status: "active",
        ...(role === "rh" ? { nomeExibicao: "Ana Sintética" } : {}),
      },
    });
    return login(email);
  }

  const quadro = async (cred: Credencial) =>
    (await get("/v1/roadmap", cred).expect(200)).body as {
      curadoria: boolean;
      itens: ItemDoQuadro[];
    };

  async function sugerir(cred: Credencial, texto = SUGESTAO) {
    const r = await post("/v1/roadmap/sugestoes", cred)
      .send({ texto })
      .expect(201);
    return r.body.numero as number;
  }

  const revisar = (numero: number, corpo: Record<string, unknown> = {}) =>
    put(`/v1/roadmap/itens/${numero}`, master).send({
      titulo: "Férias em planilha",
      descricao: "Exportar o relatório de férias.",
      situacao: "ideias",
      destaque: false,
      ...corpo,
    });

  const curtir = (numero: number, cred: Credencial) =>
    post(`/v1/roadmap/itens/${numero}/curtida`, cred);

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

    master = await criarConta(
      "master.roadmap@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    const empresaA = await empresa("RMPA");
    const empresaB = await empresa("RMPB");
    rhA = await criarConta("rh.rmpa@example.test", "rh", empresaA);
    gestorA = await criarConta("gestor.rmpa@example.test", "gestor", empresaA);
    colaboradorA = await criarConta(
      "colaborador.rmpa@example.test",
      "colaborador",
      empresaA,
    );
    rhB = await criarConta("rh.rmpb@example.test", "rh", empresaB);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  it("quadro vazio; o colaborador não tem Roadmap", async () => {
    expect(await quadro(rhA)).toEqual({ curadoria: false, itens: [] });
    expect(await quadro(master)).toEqual({ curadoria: true, itens: [] });
    await get("/v1/roadmap", colaboradorA).expect(403);
    await post("/v1/roadmap/sugestoes", colaboradorA)
      .send({ texto: SUGESTAO })
      .expect(403);
  });

  it("sugestão entra pendente: some do quadro e aparece na curadoria", async () => {
    const numero = await sugerir(rhA);
    expect((await quadro(rhA)).itens).toEqual([]);
    expect((await quadro(rhB)).itens).toEqual([]);
    const pendente = (await quadro(master)).itens.find(
      (i) => i.numero === numero,
    )!;
    expect(pendente).toMatchObject({
      titulo: SUGESTAO,
      // Cabe no título: a descrição nasce vazia.
      descricao: null,
      textoOriginal: SUGESTAO,
      situacao: "pendente",
      destaque: false,
      curtidas: 0,
      sugeridoPor: {
        nome: "Ana Sintética",
        email: "rh.rmpa@example.test",
        empresa: "Empresa RMPA",
      },
    });
    // Pendente não se curte (não está no quadro).
    await curtir(numero, rhA).expect(404);
  });

  it("campos recusados e quem não pode curar", async () => {
    const vazio = await post("/v1/roadmap/sugestoes", rhA)
      .send({ texto: "  " })
      .expect(422);
    expect(vazio.body.codigo).toBe("campos_recusados");
    expect(vazio.body.camposDoRoadmap).toEqual({ texto: "obrigatorio" });
    const daCuradoria = await post("/v1/roadmap/sugestoes", master)
      .send({ texto: SUGESTAO })
      .expect(422);
    expect(daCuradoria.body.codigo).toBe("curadoria_nao_sugere");

    const numero = await sugerir(gestorA, "Atalho para aprovar férias.");
    for (const cred of [rhA, gestorA, rhB]) {
      await put(`/v1/roadmap/itens/${numero}`, cred)
        .send({ titulo: "x", situacao: "ideias", destaque: false })
        .expect(403);
      await post(`/v1/roadmap/itens/${numero}/recusa`, cred).expect(403);
      await del(`/v1/roadmap/itens/${numero}`, cred).expect(403);
    }
    const ruim = await revisar(numero, {
      titulo: "",
      situacao: "no_forno",
    }).expect(422);
    expect(ruim.body.camposDoRoadmap).toEqual({
      titulo: "obrigatorio",
      situacao: "invalida",
    });
    await revisar(999_999).expect(404);
  });

  it("aprovada aparece para todas as empresas; curtida por conta", async () => {
    const numero = await sugerir(rhB, "Calendário com feriados municipais.");
    const revisado = (
      await revisar(numero, {
        titulo: "Feriados municipais",
        descricao: "Feriados da cidade no calendário.",
        situacao: "planejado",
        destaque: true,
      }).expect(200)
    ).body as ItemDoQuadro;
    expect(revisado).toMatchObject({
      titulo: "Feriados municipais",
      situacao: "planejado",
      destaque: true,
      textoOriginal: "Calendário com feriados municipais.",
    });

    for (const cred of [rhA, rhB, gestorA]) {
      const item = (await quadro(cred)).itens.find((i) => i.numero === numero)!;
      expect(item).toMatchObject({
        titulo: "Feriados municipais",
        descricao: "Feriados da cidade no calendário.",
        situacao: "planejado",
        destaque: true,
        curtidas: 0,
        curtidoPorMim: false,
      });
      // Quem usa o painel não vê quem sugeriu nem o texto original.
      expect(item).not.toHaveProperty("sugeridoPor");
      expect(item).not.toHaveProperty("textoOriginal");
    }

    expect((await curtir(numero, rhA).expect(200)).body).toEqual({
      curtido: true,
      curtidas: 1,
    });
    expect((await curtir(numero, rhB).expect(200)).body).toEqual({
      curtido: true,
      curtidas: 2,
    });
    expect((await curtir(numero, rhA).expect(200)).body).toEqual({
      curtido: false,
      curtidas: 1,
    });
    const doA = (await quadro(rhA)).itens.find((i) => i.numero === numero)!;
    const doB = (await quadro(rhB)).itens.find((i) => i.numero === numero)!;
    expect([doA.curtidas, doA.curtidoPorMim]).toEqual([1, false]);
    expect([doB.curtidas, doB.curtidoPorMim]).toEqual([1, true]);
  });

  it("mais novo primeiro; recusar tira do quadro; excluir apaga com as curtidas", async () => {
    const antigo = await sugerir(rhA, "Primeira ideia sintética.");
    const novo = await sugerir(rhA, "Segunda ideia sintética.");
    await revisar(antigo, { titulo: "Primeira" }).expect(200);
    await revisar(novo, { titulo: "Segunda" }).expect(200);
    const ordem = (await quadro(rhA)).itens.map((i) => i.numero);
    expect(ordem.indexOf(novo)).toBeLessThan(ordem.indexOf(antigo));

    await curtir(antigo, rhB).expect(200);
    await post(`/v1/roadmap/itens/${novo}/recusa`, master).expect(200);
    expect((await quadro(rhA)).itens.map((i) => i.numero)).not.toContain(novo);
    // Recusado também some da curadoria (fica só na trilha).
    expect((await quadro(master)).itens.map((i) => i.numero)).not.toContain(
      novo,
    );
    await curtir(novo, rhA).expect(404);

    // Recusado pela Situação vale o botão Recusar: sem destaque, mesma ação.
    const pelaSituacao = await sugerir(rhB, "Terceira ideia sintética.");
    await revisar(pelaSituacao, {
      titulo: "Terceira",
      situacao: "recusado",
      destaque: true,
    }).expect(200);
    const gravado = await prisma.itemRoadmap.findUniqueOrThrow({
      where: { numero: pelaSituacao },
    });
    expect([gravado.situacao, gravado.destaque]).toEqual(["recusado", false]);

    await del(`/v1/roadmap/itens/${antigo}`, master).expect(204);
    expect((await quadro(rhA)).itens.map((i) => i.numero)).not.toContain(
      antigo,
    );
    await del(`/v1/roadmap/itens/${antigo}`, master).expect(404);
    expect(await prisma.curtidaRoadmap.count()).toBe(1);
  });

  it("trilha só com ids; curtidas não entram", async () => {
    const acoes = await prisma.auditEvent.groupBy({
      by: ["action"],
      where: { resource: "roadmap_item" },
      _count: true,
    });
    const porAcao = Object.fromEntries(acoes.map((a) => [a.action, a._count]));
    expect(porAcao).toEqual({
      roadmap_sugestao_enviada: 6,
      roadmap_item_alterado: 3,
      roadmap_item_recusado: 2,
      roadmap_item_excluido: 1,
    });
    const trilha = await prisma.auditEvent.findMany({
      where: { resource: "roadmap_item" },
    });
    const texto = serializarSemIds(trilha);
    expect(texto).not.toContain("sintética");
    expect(texto).not.toContain("Feriados");
  });
});
