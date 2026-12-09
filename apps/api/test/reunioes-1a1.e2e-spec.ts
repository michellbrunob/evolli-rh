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
  hojeEmSaoPaulo,
  somarDias,
  somarMeses,
} from "../src/pessoas/ausencias/calculo-ausencias";
import { ReunioesLembreteService } from "../src/desenvolvimento/reunioes/reunioes-lembrete.service";
import {
  camposObrigatoriosAdmissao,
  contratoDaAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T222 — Reuniões 1:1: lista, registro, página, entregáveis, histórico e o
 * lembrete aos gestores. PostgreSQL real e efêmero (Testcontainers),
 * migrations do zero. **Todos os dados são sintéticos** (`example.test`).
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

const HOJE = hojeEmSaoPaulo();
const ADMISSAO = somarMeses(HOJE, -6);

interface Credencial {
  cookie: string;
  csrfToken: string;
}

interface Pessoa {
  id: string;
  nome: string;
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

describe("T222 — Reuniões 1:1 (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let migratorUrl: string;
  let master: Credencial;
  let masterA: Credencial;
  let rhA: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;
  let gestorA: Credencial;
  let gestorOutro: Credencial;
  let empresaA: string;
  let empresaB: string;
  let pessoaGestora: Pessoa;
  let pessoaDoTime: Pessoa;
  let pessoaForaDoTime: Pessoa;
  let pessoaSemGestor: Pessoa;
  let outraGestora: Pessoa;
  const outrosPapeis: [string, Credencial][] = [];

  const agent = () => request(app.getHttpServer());

  async function login(email: string): Promise<Credencial> {
    const r = await agent()
      .post("/v1/auth/login")
      .send({ email, password: SENHA_PADRAO })
      .expect(200);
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
  const patch = (rota: string, c: Credencial) =>
    comCsrf(agent().patch(rota), c);
  const del = (rota: string, c: Credencial) => comCsrf(agent().delete(rota), c);
  const get = (rota: string, c: Credencial) =>
    agent().get(rota).set("Cookie", c.cookie);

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
    extra: Record<string, unknown> = {},
    cred?: Credencial,
  ): Promise<Pessoa> {
    sequencia += 1;
    const nome = `Pessoa Uma ${String.fromCharCode(65 + (sequencia % 26))}${sequencia}`;
    const c = cred ?? rhA;
    const r = await post("/v1/colaboradores", c)
      .send({
        ...camposObrigatoriosAdmissao(),
        ...(await lotacaoMinima(appUrl, empresaId)),
        nome,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
        ...extra,
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, c)
      .send()
      .expect(201);
    return { id: r.body.id, nome };
  }

  async function ligarGestor(
    email: string,
    gestora: Pessoa,
    equipeId: string,
  ): Promise<Credencial> {
    const cred = await criarDireto(email, "gestor", empresaA);
    const conta = await prisma.accessUser.findUniqueOrThrow({
      where: { email },
    });
    await post("/v1/gestor/administracao/ligacoes", rhA)
      .send({
        userId: conta.id,
        colaboradorId: gestora.id,
        vigenciaInicio: ADMISSAO,
      })
      .expect(201);
    await post("/v1/gestor/administracao/atribuicoes", rhA)
      .send({
        equipeId,
        gestorColaboradorId: gestora.id,
        papel: "principal",
        vigenciaInicio: ADMISSAO,
      })
      .expect(201);
    return cred;
  }

  async function registrar(
    colaboradorId: string,
    extra: Record<string, unknown> = {},
    cred = rhA,
  ) {
    const r = await post("/v1/reunioes-1a1", cred)
      .send({ colaboradorId, gestorId: null, data: HOJE, ...extra })
      .expect(201);
    return r.body as { id: string; aviso: string | null };
  }

  const trilha = (resourceId: string) =>
    prisma.auditEvent.findMany({
      where: { resourceId },
      orderBy: { occurredAt: "asc" },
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
    // Sem SMTP no começo: as opções de e-mail ficam indisponíveis.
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
      "master.uma@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("UMAA");
    empresaB = await empresa("UMAB");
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
    rhA = await criarUsuario("rh.umaa@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.umaa@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.umab@example.test", "rh", empresaB);
    for (const papel of [
      "financeiro",
      "colaborador",
      "auditor",
      "dpo",
      "admin_tecnico",
    ]) {
      outrosPapeis.push([
        papel,
        await criarDireto(`${papel}.umaa@example.test`, papel, empresaA),
      ]);
    }
    masterA = await criarDireto(
      "master.uma.a@example.test",
      "master_tecnico",
      null,
    );
    await post("/v1/auth/contexto/empresa", masterA)
      .send({ empresaId: empresaA })
      .expect(200);

    const lot = await lotacaoMinima(appUrl, empresaA);
    const equipe = async (codigo: string) =>
      (
        await post("/v1/equipes", master)
          .send({
            codigo,
            nome: `Equipe ${codigo}`,
            departamentoId: lot.departamentoId,
          })
          .expect(201)
      ).body.id as string;
    const equipeA = await equipe("EQP_UMA_A");
    const equipeB = await equipe("EQP_UMA_B");
    pessoaGestora = await admitir(empresaA);
    outraGestora = await admitir(empresaA);
    // O gestor do cadastro é a pessoa-gestora (o lembrete agrupa por ele).
    pessoaDoTime = await admitir(empresaA, {
      equipeId: equipeA,
      contrato: contratoDaAdmissao({ gestorDiretoId: pessoaGestora.id }),
    });
    pessoaForaDoTime = await admitir(empresaA, { equipeId: equipeB });
    pessoaSemGestor = await admitir(empresaA);
    gestorA = await ligarGestor(
      "gestor.umaa@example.test",
      pessoaGestora,
      equipeA,
    );
    gestorOutro = await ligarGestor(
      "gestor2.umaa@example.test",
      outraGestora,
      equipeB,
    );
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  // -----------------------------------------------------------------------
  describe("banco", () => {
    it("o schema bate com as migrations (sem diferença)", () => {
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

    it("privilégios: comentário de entregável imutável", async () => {
      const linhas = await prisma.$queryRaw<
        { privilegio: string; pode: boolean }[]
      >`
        SELECT p.privilegio,
               has_table_privilege('evolli_app', 'app.reuniao_1a1_comentario', p.privilegio) AS pode
          FROM (VALUES ('INSERT'), ('UPDATE'), ('DELETE')) AS p(privilegio)`;
      expect(
        Object.fromEntries(linhas.map((l) => [l.privilegio, l.pode])),
      ).toEqual({ INSERT: true, UPDATE: false, DELETE: false });
    });
  });

  // -----------------------------------------------------------------------
  describe("RBAC (R-32)", () => {
    it("demais papéis recebem 403 na lista, no registro e no histórico", async () => {
      for (const [, c] of outrosPapeis) {
        await get("/v1/reunioes-1a1", c).expect(403);
        await post("/v1/reunioes-1a1", c)
          .send({ colaboradorId: pessoaDoTime.id, data: HOJE })
          .expect(403);
        await get(
          `/v1/colaboradores/${pessoaDoTime.id}/reunioes-1a1`,
          c,
        ).expect(403);
        await get("/v1/reunioes-1a1/lembretes/gestores", c).expect(403);
      }
    });

    it("RH, DP e master veem todos os ativos; o gestor só o time", async () => {
      const ids = (b: { itens: { colaborador: { id: string } }[] }) =>
        b.itens.map((i) => i.colaborador.id);
      const rh = (await get("/v1/reunioes-1a1", rhA).expect(200)).body;
      expect(rh.total).toBe(5);
      expect((await get("/v1/reunioes-1a1", dpA).expect(200)).body.total).toBe(
        5,
      );
      expect(
        (await get("/v1/reunioes-1a1", masterA).expect(200)).body.total,
      ).toBe(5);
      const g = (await get("/v1/reunioes-1a1", gestorA).expect(200)).body;
      expect(ids(g)).toEqual([pessoaDoTime.id]);
      expect(g.podeLembrar).toBe(false);
      // Empresa B não vê ninguém da A.
      expect((await get("/v1/reunioes-1a1", rhB).expect(200)).body.total).toBe(
        0,
      );
    });

    it("estado vazio: contagens da empresa e e-mail indisponível", async () => {
      const b = (await get("/v1/reunioes-1a1", rhA).expect(200)).body;
      expect(b.totais).toEqual({ ativos: 5, gestoresComTime: 1, reunioes: 0 });
      expect(b.emailDisponivel).toBe(false);
      expect(b.indicadores).toEqual({
        cobertura: 0,
        feitasNoMes: 0,
        semUm: 5,
        entregaveisAbertos: 0,
      });
    });
  });

  // -----------------------------------------------------------------------
  describe("registro (R-09..R-18)", () => {
    it("data vazia, inválida ou futura é recusada (R-11)", async () => {
      const r1 = await post("/v1/reunioes-1a1", rhA)
        .send({ colaboradorId: pessoaDoTime.id, gestorId: null })
        .expect(422);
      expect(r1.body.erros).toEqual([{ campo: "data", motivo: "obrigatorio" }]);
      const r2 = await post("/v1/reunioes-1a1", rhA)
        .send({
          colaboradorId: pessoaDoTime.id,
          gestorId: null,
          data: somarDias(HOJE, 1),
        })
        .expect(422);
      expect(r2.body.erros).toEqual([{ campo: "data", motivo: "futura" }]);
      expect(await prisma.reuniao1a1.count()).toBe(0);
    });

    it("preparo: gestor sugerido pelo cadastro; sem gestor, nulo (R-10)", async () => {
      const a = (
        await get(
          `/v1/reunioes-1a1/preparo?colaboradorId=${pessoaDoTime.id}`,
          rhA,
        ).expect(200)
      ).body;
      expect(a.gestorSugerido).toEqual({
        id: pessoaGestora.id,
        nome: pessoaGestora.nome,
      });
      const b = (
        await get(
          `/v1/reunioes-1a1/preparo?colaboradorId=${pessoaSemGestor.id}`,
          rhA,
        ).expect(200)
      ).body;
      expect(b.gestorSugerido).toBeNull();
      expect(b.emailDisponivel).toBe(false);
    });

    let primeira: string;
    it("registra com texto rico limpo, nota e entregáveis (sem título é ignorado)", async () => {
      const r = await registrar(pessoaDoTime.id, {
        gestorId: pessoaGestora.id,
        data: somarDias(HOJE, -40),
        horario: "09:30",
        comentarios:
          "<p><b>Metas</b></p><ul><li>um</li></ul><script>x()</script>",
        notaPrivada: "<p>Observação reservada sintética</p>",
        entregaveis: [
          { titulo: "Revisar o relatório", responsavel: "colaborador" },
          { titulo: "   ", responsavel: "gestor" },
          {
            titulo: "Agendar o curso",
            responsavel: "gestor",
            prazo: somarDias(HOJE, -50),
            levarProxima: false,
          },
        ],
        avisarColaborador: true,
      });
      primeira = r.id;
      // Sem SMTP, nada vai para a fila.
      expect(r.aviso).toBe("sem_configuracao");
      // T244 — D3: as boas-vindas das contas criadas no preparo não contam.
      expect(
        await prisma.emailEnvio.count({
          where: {
            NOT: [
              { assunto: { startsWith: "Boas-vindas ao Evolli" } },
              { assunto: { startsWith: "Sua conta no Evolli" } },
            ],
          },
        }),
      ).toBe(0);
      const linha = await prisma.reuniao1a1.findUniqueOrThrow({
        where: { id: r.id },
        include: { entregaveis: { orderBy: { ordem: "asc" } } },
      });
      expect(linha.comentarios).toBe(
        "<p><strong>Metas</strong></p><ul><li>um</li></ul>",
      );
      expect(linha.entregaveis.map((e) => e.titulo)).toEqual([
        "Revisar o relatório",
        "Agendar o curso",
      ]);
      const t = await trilha(r.id);
      expect(t.map((e) => e.action)).toEqual([
        "desenvolvimento_reuniao_registrada",
      ]);
      // Trilha só com ids: nada do conteúdo.
      expect(JSON.stringify(t)).not.toContain("reservada");
    });

    it("mais de uma 1:1 na mesma data é permitida (R-12)", async () => {
      await registrar(pessoaSemGestor.id);
      await registrar(pessoaSemGestor.id);
      expect(
        await prisma.reuniao1a1.count({
          where: { colaboradorId: pessoaSemGestor.id },
        }),
      ).toBe(2);
    });

    it("na 1:1 seguinte aparecem os abertos para marcar como feitos (R-17)", async () => {
      const p = (
        await get(
          `/v1/reunioes-1a1/preparo?colaboradorId=${pessoaDoTime.id}`,
          rhA,
        ).expect(200)
      ).body;
      // Só os com "levar para a próxima".
      expect(
        p.entregaveisAbertos.map((e: { titulo: string }) => e.titulo),
      ).toEqual(["Revisar o relatório"]);
      const r = await registrar(pessoaDoTime.id, {
        gestorId: pessoaGestora.id,
        concluirEntregaveis: [p.entregaveisAbertos[0].id],
      });
      const d = (await get(`/v1/reunioes-1a1/${primeira}`, rhA).expect(200))
        .body;
      expect(d.entregaveis[0].concluidoEm).not.toBeNull();
      expect(d.proximaId).toBe(r.id);
      // Fora da pessoa: recusado.
      const outra = await prisma.reuniao1a1Entregavel.findFirstOrThrow({
        where: { reuniaoId: primeira, titulo: "Agendar o curso" },
      });
      await post("/v1/reunioes-1a1", rhA)
        .send({
          colaboradorId: pessoaSemGestor.id,
          data: HOJE,
          concluirEntregaveis: [outra.id],
        })
        .expect(422);
    });

    it("situação e indicadores depois dos registros", async () => {
      const b = (await get("/v1/reunioes-1a1", rhA).expect(200)).body;
      const porId = new Map(
        b.itens.map((i: { colaborador: { id: string } }) => [
          i.colaborador.id,
          i,
        ]),
      );
      expect(porId.get(pessoaDoTime.id)).toMatchObject({
        situacao: "em_dia",
        total: 2,
        diasDesde: 0,
        entregaveisAbertos: 1,
      });
      expect(porId.get(pessoaForaDoTime.id)).toMatchObject({
        situacao: "sem",
        total: 0,
      });
      // 2 de 5 em dia.
      expect(b.indicadores.cobertura).toBe(40);
      expect(b.facetas.situacao).toEqual({ em_dia: 2, atencao: 0, sem: 3 });
      // Ordem padrão: quem nunca teve 1:1 primeiro.
      expect(b.itens[0].ultima).toBeNull();
      const f = (
        await get(
          `/v1/reunioes-1a1?situacao=em_dia&gestorId=${pessoaGestora.id}`,
          rhA,
        ).expect(200)
      ).body;
      expect(f.total).toBe(1);
      const exp = (
        await get("/v1/reunioes-1a1/exportacao?situacao=sem", rhA).expect(200)
      ).body;
      expect(exp.linhas).toHaveLength(3);
      expect(JSON.stringify(exp)).not.toContain("reservada");
    });
  });

  // -----------------------------------------------------------------------
  describe("escopo do gestor e nota privada (R-14, R-32)", () => {
    it("o gestor registra só para o time e só como ele mesmo", async () => {
      await post("/v1/reunioes-1a1", gestorA)
        .send({
          colaboradorId: pessoaForaDoTime.id,
          gestorId: pessoaGestora.id,
          data: HOJE,
        })
        .expect(404);
      const r = await post("/v1/reunioes-1a1", gestorA)
        .send({
          colaboradorId: pessoaDoTime.id,
          gestorId: outraGestora.id,
          data: HOJE,
        })
        .expect(422);
      expect(r.body.erros).toEqual([{ campo: "gestorId", motivo: "invalido" }]);
    });

    it("1:1 fora do time é 404 para o gestor", async () => {
      const r = await registrar(pessoaForaDoTime.id);
      await get(`/v1/reunioes-1a1/${r.id}`, gestorA).expect(404);
      await get(
        `/v1/colaboradores/${pessoaForaDoTime.id}/reunioes-1a1`,
        gestorA,
      ).expect(404);
    });

    it("nota: gestor da 1:1, RH e master leem; DP e outro gestor não", async () => {
      const r = await registrar(pessoaDoTime.id, {
        gestorId: pessoaGestora.id,
        notaPrivada: "<p>Nota sintética do gestor</p>",
      });
      const nota = async (c: Credencial) =>
        (await get(`/v1/reunioes-1a1/${r.id}`, c).expect(200)).body;
      for (const c of [rhA, gestorA, masterA]) {
        const d = await nota(c);
        expect(d.podeVerNota).toBe(true);
        expect(d.notaPrivada).toBe("<p>Nota sintética do gestor</p>");
      }
      const dp = await nota(dpA);
      expect(dp.podeVerNota).toBe(false);
      expect(dp).not.toHaveProperty("notaPrivada");
      expect(JSON.stringify(dp)).not.toContain("sintética do gestor");
      await put(`/v1/reunioes-1a1/${r.id}/nota`, dpA)
        .send({ notaPrivada: "x" })
        .expect(403);
      // Outro gestor: nem alcança a 1:1 (fora do time dele).
      await get(`/v1/reunioes-1a1/${r.id}`, gestorOutro).expect(404);
      // DP registrando com nota: recusado.
      const rec = await post("/v1/reunioes-1a1", dpA)
        .send({
          colaboradorId: pessoaDoTime.id,
          data: HOJE,
          notaPrivada: "<p>x</p>",
        })
        .expect(422);
      expect(rec.body.erros).toEqual([
        { campo: "notaPrivada", motivo: "nao_se_aplica" },
      ]);
      // O gestor salva a nota sozinha (R-20).
      const s = await put(`/v1/reunioes-1a1/${r.id}/nota`, gestorA)
        .send({ notaPrivada: "<p>Nova nota</p>" })
        .expect(200);
      expect(typeof s.body.notaAtualizadaEm).toBe("string");
    });

    it("T222 — PDF da 1:1: sem a nota privada; escopo", async () => {
      const r = await registrar(pessoaDoTime.id, {
        gestorId: pessoaGestora.id,
        comentarios: "<p>Texto da conversa em PDF</p>",
        notaPrivada: "<p>NOTA-1A1-SECRETA</p>",
      });
      const baixar = (c: Credencial) =>
        get(`/v1/reunioes-1a1/${r.id}/pdf`, c)
          .buffer(true)
          .parse((resposta, fim) => {
            const partes: Buffer[] = [];
            resposta.on("data", (c: Buffer) => partes.push(c));
            resposta.on("end", () => fim(null, Buffer.concat(partes)));
          });
      for (const c of [rhA, gestorA, masterA]) {
        const p = await baixar(c).expect(200);
        expect(p.headers["content-type"]).toContain("application/pdf");
        const t = (p.body as Buffer).toString("latin1");
        expect(t).toContain("Texto da conversa em PDF");
        expect(t).not.toContain("NOTA-1A1-SECRETA");
      }
      await get(`/v1/reunioes-1a1/${r.id}/pdf`, gestorOutro).expect(404);
      await get(`/v1/reunioes-1a1/${r.id}/pdf`, rhB).expect(404);
      for (const [, c] of outrosPapeis)
        await get(`/v1/reunioes-1a1/${r.id}/pdf`, c).expect(403);
    });

    it("T242 (R-227) — PDF da 1:1 vai para a trilha; recusa não grava", async () => {
      const r = await registrar(pessoaDoTime.id, {
        gestorId: pessoaGestora.id,
        comentarios: "<p>Conversa da trilha</p>",
      });
      const exportacoes = () =>
        prisma.auditEvent.findMany({
          where: {
            action: "exportacao_registrada" as never,
            resource: "exportacao_reuniao_1a1_pdf",
            resourceId: r.id,
          },
          orderBy: { occurredAt: "asc" },
        });
      await get(`/v1/reunioes-1a1/${r.id}/pdf`, rhB).expect(404);
      expect(await exportacoes()).toHaveLength(0);
      for (const c of [rhA, gestorA]) {
        await get(`/v1/reunioes-1a1/${r.id}/pdf`, c)
          .buffer(true)
          .parse((resposta, fim) => {
            const partes: Buffer[] = [];
            resposta.on("data", (c: Buffer) => partes.push(c));
            resposta.on("end", () => fim(null, Buffer.concat(partes)));
          });
      }
      const eventos = await exportacoes();
      expect(eventos.map((e) => e.actorRole)).toEqual(["rh", "gestor"]);
      expect(eventos[0]).toMatchObject({ companyId: empresaA });
    });

    it("1:1 conduzida pelo RH: o gestor não lê a nota", async () => {
      const r = await registrar(pessoaDoTime.id, {
        notaPrivada: "<p>Nota do RH</p>",
      });
      const d = (await get(`/v1/reunioes-1a1/${r.id}`, gestorA).expect(200))
        .body;
      expect(d.podeVerNota).toBe(false);
      expect(d).not.toHaveProperty("notaPrivada");
    });
  });

  // -----------------------------------------------------------------------
  describe("página, entregáveis e exclusão (R-19..R-25)", () => {
    let id: string;
    let entregavel: string;
    beforeAll(async () => {
      id = (
        await registrar(pessoaSemGestor.id, {
          data: somarDias(HOJE, -3),
          entregaveis: [
            {
              titulo: "Ler o guia sintético",
              responsavel: "colaborador",
              prazo: somarDias(HOJE, -1),
            },
          ],
        })
      ).id;
      entregavel = (
        await prisma.reuniao1a1Entregavel.findFirstOrThrow({
          where: { reuniaoId: id },
        })
      ).id;
    });

    it("prazo vencido destacado; editar data no passado; futura recusada", async () => {
      const d = (await get(`/v1/reunioes-1a1/${id}`, rhA).expect(200)).body;
      expect(d.entregaveis[0].vencido).toBe(true);
      expect(d.registradaPor.nome).toBeTruthy();
      await patch(`/v1/reunioes-1a1/${id}`, rhA)
        .send({ data: somarDias(HOJE, 1) })
        .expect(422);
      const a = await patch(`/v1/reunioes-1a1/${id}`, rhA)
        .send({ data: somarDias(HOJE, -2), horario: "14:00" })
        .expect(200);
      expect(a.body.horario).toBe("14:00");
    });

    it("concluir, reabrir, editar (título obrigatório) e comentar", async () => {
      const base = `/v1/reunioes-1a1/${id}/entregaveis/${entregavel}`;
      const c = await post(`${base}/concluir`, rhA).send().expect(200);
      expect(c.body.entregaveis[0].concluidoEm).not.toBeNull();
      const r = await post(`${base}/reabrir`, rhA).send().expect(200);
      expect(r.body.entregaveis[0].concluidoEm).toBeNull();
      await patch(base, rhA).send({ titulo: "  " }).expect(422);
      await patch(base, rhA)
        .send({ titulo: "Ler o guia revisado" })
        .expect(200);
      const m = await post(`${base}/comentarios`, rhA)
        .send({ texto: "Comentário sintético" })
        .expect(201);
      expect(m.body.entregaveis[0].comentarios).toHaveLength(1);
      expect(m.body.aviso).toBe("sem_configuracao");
    });

    it("não existe rota para entregável novo depois de salva (R-23)", async () => {
      await post(`/v1/reunioes-1a1/${id}/entregaveis`, rhA)
        .send({ titulo: "x", responsavel: "gestor" })
        .expect(404);
    });

    it("histórico da pessoa (R-26) e exclusão em cascata (R-25)", async () => {
      const h = (
        await get(
          `/v1/colaboradores/${pessoaSemGestor.id}/reunioes-1a1`,
          rhA,
        ).expect(200)
      ).body;
      expect(h.total).toBe(3);
      expect(h.reunioes[0].data >= h.reunioes[1].data).toBe(true);
      expect(h.pdi).toBeNull();
      await del(`/v1/reunioes-1a1/${id}`, rhA).expect(204);
      expect(
        await prisma.reuniao1a1Entregavel.count({ where: { reuniaoId: id } }),
      ).toBe(0);
      expect(
        await prisma.reuniao1a1Comentario.count({ where: { reuniaoId: id } }),
      ).toBe(0);
      expect((await trilha(id)).map((e) => e.action)).toContain(
        "desenvolvimento_reuniao_excluida",
      );
    });
  });

  // -----------------------------------------------------------------------
  describe("lembrete aos gestores (R-28..R-31, D5)", () => {
    it("gestores com a situação; sem SMTP, criar é 409", async () => {
      const g = (
        await get("/v1/reunioes-1a1/lembretes/gestores", rhA).expect(200)
      ).body;
      expect(g.itens).toHaveLength(1);
      expect(g.itens[0]).toMatchObject({
        id: pessoaGestora.id,
        time: 1,
        situacao: "em_dia",
        temEmail: true,
      });
      expect(g.emailDisponivel).toBe(false);
      await post("/v1/reunioes-1a1/lembretes", rhA)
        .send({
          gestorIds: [pessoaGestora.id],
          quando: "agora",
          prazoSemanas: 2,
        })
        .expect(409);
      await post("/v1/reunioes-1a1/lembretes", gestorA)
        .send({
          gestorIds: [pessoaGestora.id],
          quando: "agora",
          prazoSemanas: 2,
        })
        .expect(403);
      const p = (
        await get(
          "/v1/reunioes-1a1/lembretes/previa?prazoSemanas=3",
          rhA,
        ).expect(200)
      ).body;
      expect(p.html).toContain("Empresa UMAA");
      expect(p.html).not.toContain("{{EVOLLI_URL}}");
    });

    it("com SMTP: agora vai para a fila; agendado sai pelo agendador e reenvia", async () => {
      process.env.SMTP_HOST = "smtp.example.test";
      process.env.EMAIL_REMETENTE = "nao-responda@example.test";
      process.env.EMAIL_URL_DO_SISTEMA = "https://evolli.example.test";
      try {
        await post("/v1/reunioes-1a1/lembretes", rhA)
          .send({
            gestorIds: [outraGestora.id],
            quando: "agora",
            prazoSemanas: 1,
          })
          .expect(422);
        await post("/v1/reunioes-1a1/lembretes", rhA)
          .send({
            gestorIds: [pessoaGestora.id],
            quando: "agendar",
            enviarEm: new Date(Date.now() - 1000).toISOString(),
            prazoSemanas: 1,
          })
          .expect(422);
        const antes = await prisma.emailEnvio.count();
        const a = await post("/v1/reunioes-1a1/lembretes", rhA)
          .send({
            gestorIds: [pessoaGestora.id],
            quando: "agora",
            prazoSemanas: 2,
          })
          .expect(201);
        expect(a.body.enfileirados + a.body.bloqueados).toBe(1);
        const e = await prisma.emailEnvio.findFirstOrThrow({
          orderBy: { criadoEm: "desc" },
        });
        expect(e.categoria).toBe("lembrete");
        expect(e.prioridade).toBe(2);
        expect(await prisma.emailEnvio.count()).toBe(antes + 1);

        const ag = await post("/v1/reunioes-1a1/lembretes", rhA)
          .send({
            gestorIds: [pessoaGestora.id],
            quando: "agendar",
            enviarEm: new Date(Date.now() + 3600_000).toISOString(),
            prazoSemanas: 1,
            reenviar: true,
          })
          .expect(201);
        expect(ag.body.situacao).toBe("agendado");
        const lembretes = app.get(ReunioesLembreteService);
        const agora = Date.now();
        expect(await lembretes.processar(new Date(agora))).toEqual({
          enviados: 0,
          reenviados: 0,
        });
        expect(
          await lembretes.processar(new Date(agora + 2 * 3600_000)),
        ).toEqual({ enviados: 1, reenviados: 0 });
        // No fim do prazo, o time está em dia: o reenvio não manda nada.
        const antesDoReenvio = await prisma.emailEnvio.count();
        expect(
          (await lembretes.processar(new Date(agora + 8 * 24 * 3600_000)))
            .reenviados,
        ).toBeGreaterThanOrEqual(1);
        const l = await prisma.lembrete1a1.findUniqueOrThrow({
          where: { id: ag.body.id },
        });
        expect(l.situacao).toBe("concluido");
        expect(l.reenviadoEm).not.toBeNull();
        expect(await prisma.emailEnvio.count()).toBe(antesDoReenvio);

        // Com SMTP, o aviso ao colaborador vai para a fila (D2).
        const r = await registrar(pessoaDoTime.id, {
          gestorId: pessoaGestora.id,
          avisarColaborador: true,
        });
        expect(["enfileirado", "bloqueado"]).toContain(r.aviso);
        const aviso = await prisma.emailEnvio.findFirstOrThrow({
          orderBy: { criadoEm: "desc" },
        });
        expect(aviso.categoria).toBe("aviso");
        expect(aviso.html ?? "").not.toContain("Nota");

        // Revisão T222 (item 11): lembrete de uma pessoa só, ao gestor dela.
        const um = await post("/v1/reunioes-1a1/lembretes", rhA)
          .send({
            gestorIds: [pessoaGestora.id],
            colaboradorIds: [pessoaDoTime.id],
            quando: "agora",
            prazoSemanas: 1,
            reenviar: false,
          })
          .expect(201);
        expect(um.body.enfileirados + um.body.bloqueados).toBe(1);
        const ultimo = await prisma.emailEnvio.findFirstOrThrow({
          orderBy: { criadoEm: "desc" },
        });
        expect(ultimo.assunto).toContain(pessoaDoTime.nome);
        // Pessoa fora do time do gestor: recusado.
        await post("/v1/reunioes-1a1/lembretes", rhA)
          .send({
            gestorIds: [pessoaGestora.id],
            colaboradorIds: [pessoaForaDoTime.id],
            quando: "agora",
            prazoSemanas: 1,
          })
          .expect(422);
        // Item 14: "com 1:1 em 30 dias", lembretes no mês e último lembrete.
        const g = (
          await get("/v1/reunioes-1a1/lembretes/gestores", rhA).expect(200)
        ).body;
        expect(g.indicadores.lembretesNoMes).toBeGreaterThanOrEqual(3);
        expect(g.indicadores.cobertura).toBe(100);
        expect(g.itens[0].ultimoLembrete).not.toBeNull();
        expect(g.itens[0].ultima).not.toBeNull();
      } finally {
        delete process.env.SMTP_HOST;
        delete process.env.EMAIL_REMETENTE;
        delete process.env.EMAIL_URL_DO_SISTEMA;
      }
    });
  });
});
