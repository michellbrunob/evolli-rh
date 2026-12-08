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
import { ResumoDePrazosService } from "../src/calendario/resumo-de-prazos.service";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import {
  hojeEmSaoPaulo,
  somarDias,
} from "../src/pessoas/ausencias/calculo-ausencias";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T234 — Calendário do RH (`/v1/calendario/...`): escopo de empresa,
 * permissões por papel, privado e equipe, série (só esta data, dividir),
 * "Toda a empresa" pelo Mural (até 20 futuros), Pendências (resolver, adiar,
 * reabrir), limite de fora e preferências. PostgreSQL real e efêmero
 * (Testcontainers), migrations do zero.
 *
 * Os eventos usam datas fixas em 2030 (sempre no futuro); os prazos usam o
 * dia civil de São Paulo de hoje (admissão 40 dias atrás: o fim do primeiro
 * período de experiência cai nos próximos dias).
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
const SENHA_PADRAO = "Calendario!Sintetico#2026";

const HOJE = hojeEmSaoPaulo();
const ADMISSAO_RECENTE = somarDias(HOJE, -40);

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

interface EventoDaResposta {
  chave: string;
  id: string;
  origem: string;
  tipo: string;
  titulo: string;
  data: string;
  dataOcorrencia: string | null;
  visibilidade: string;
  concluida: boolean;
  alteradaSoNesta: boolean;
  ehMeu: boolean;
  recorrencia: { tipo: string; vezes: number | null; ate: string | null };
  participantes: { tipo: string; id: string; nome: string }[];
}

interface ItemDaPendencia {
  chave: string;
  tipo: string;
  colaboradorId: string | null;
  data: string;
  situacao: string;
  adiadoPara: string | null;
  vencida: boolean;
  tarefa: { id: string; concluida: boolean } | null;
}

describe("T234 — Calendário do RH (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;

  let master: Credencial;
  let masterA: Credencial;
  let rhA: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;
  let empresaA: string;
  let empresaB: string;
  const outrosPapeis: [string, Credencial][] = [];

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
  const patch = (rota: string, cred: Credencial) =>
    comCsrf(agent().patch(rota), cred);
  const del = (rota: string, cred: Credencial) =>
    comCsrf(agent().delete(rota), cred);
  const get = (rota: string, cred: Credencial) =>
    agent().get(rota).set("Cookie", cred.cookie);

  async function criarMaster(email: string): Promise<Credencial> {
    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    await prisma.accessUser.create({
      data: {
        email,
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: "master_tecnico",
        status: "active",
      },
    });
    return login(email);
  }

  async function criarUsuario(
    email: string,
    role: string,
    companyId: string,
  ): Promise<Credencial> {
    await post("/v1/users", master)
      .send({ email, password: SENHA_PADRAO, role, companyId })
      .expect(201);
    return login(email);
  }

  async function criarUsuarioDireto(
    email: string,
    role: string,
    companyId: string,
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
      },
    });
    return login(email);
  }

  const idDaConta = async (email: string) =>
    (await prisma.accessUser.findFirstOrThrow({ where: { email } })).id;

  let sequencia = 0;
  async function admitir(
    empresaId: string,
    dataAdmissao: string,
  ): Promise<{ id: string; nome: string }> {
    sequencia += 1;
    const nome = `Pessoa Calendario ${String.fromCharCode(65 + (sequencia % 26))}${sequencia}`;
    const r = await post("/v1/colaboradores", rhA)
      .send({
        ...camposObrigatoriosAdmissao(),
        ...(await lotacaoMinima(appUrl, empresaId)),
        nome,
        empresaId,
        tipo: "clt",
        dataAdmissao,
        motivoCodigo: "admissao_inicial",
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, rhA)
      .send()
      .expect(201);
    return { id: r.body.id as string, nome };
  }

  const periodo = async (
    cred: Credencial,
    de: string,
    ate: string,
  ): Promise<{ eventos: EventoDaResposta[] } & Record<string, unknown>> =>
    (await get(`/v1/calendario/periodo?de=${de}&ate=${ate}`, cred).expect(200))
      .body;

  const eventosDe = async (
    cred: Credencial,
    id: string,
    de = "2030-03-01",
    ate = "2030-03-31",
  ) => (await periodo(cred, de, ate)).eventos.filter((e) => e.id === id);

  async function criarEvento(
    cred: Credencial,
    corpo: Record<string, unknown>,
  ): Promise<string> {
    const r = await post("/v1/calendario/eventos", cred)
      .send({
        tipo: "reuniao",
        titulo: "Alinhamento sintético",
        data: "2030-03-04",
        inicio: "09:00",
        fim: "10:00",
        visibilidade: "equipe",
        ...corpo,
      })
      .expect(201);
    return r.body.id as string;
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
    const migratorUrl = `postgresql://evolli_migrator:${MIGRATOR_PASSWORD}@${host}:${port}/${ADMIN_DB}?schema=app`;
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
    prisma = new PrismaClient({ datasources: { db: { url: appUrl } } });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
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

    master = await criarMaster("master.calendario@example.test");
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("CALA");
    empresaB = await empresa("CALB");
    rhA = await criarUsuario("rh.cala@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.cala@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.calb@example.test", "rh", empresaB);
    for (const papel of ["gestor", "colaborador", "financeiro"]) {
      outrosPapeis.push([
        papel,
        // Direto no banco: a API não deixa criar alguns destes papéis.
        await criarUsuarioDireto(`${papel}.cala@example.test`, papel, empresaA),
      ]);
    }
    masterA = await criarMaster("master.calendario.a@example.test");
    await post("/v1/auth/contexto/empresa", masterA)
      .send({ empresaId: empresaA })
      .expect(200);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  describe("migration", () => {
    it("CHECKs: limite de fora entre os valores da lista e participante de um tipo só", async () => {
      await expect(
        prisma.calendarioConfigEmpresa.create({
          data: { empresaId: empresaA, limiteForaPct: 35 },
        }),
      ).rejects.toThrow();
      const autorId = await idDaConta("rh.cala@example.test");
      const evento = await prisma.calendarioEvento.create({
        data: {
          empresaId: empresaA,
          autorId,
          tipo: "reuniao",
          titulo: "Linha direta",
          data: new Date("2030-01-10"),
          visibilidade: "privado",
        },
      });
      await expect(
        prisma.calendarioParticipante.create({
          data: { eventoId: evento.id },
        }),
      ).rejects.toThrow();
      await expect(
        prisma.calendarioEvento.create({
          data: {
            empresaId: empresaA,
            autorId,
            tipo: "reuniao",
            titulo: "Dois fins",
            data: new Date("2030-01-10"),
            visibilidade: "privado",
            repeticao: "diaria",
            repeteAte: new Date("2030-01-20"),
            repeteVezes: 3,
          },
        }),
      ).rejects.toThrow();
    });
  });

  describe("acesso", () => {
    it.each(["gestor", "colaborador", "financeiro"])(
      "%s: 403 na leitura e na escrita",
      async (papel) => {
        const cred = outrosPapeis.find(([p]) => p === papel)![1];
        await get(
          "/v1/calendario/periodo?de=2030-03-01&ate=2030-03-31",
          cred,
        ).expect(403);
        await get("/v1/calendario/pendencias", cred).expect(403);
        await post("/v1/calendario/eventos", cred).send({}).expect(403);
      },
    );

    it("master técnico: só lê (com a empresa ativa); escrever é 403", async () => {
      await get(
        "/v1/calendario/periodo?de=2030-03-01&ate=2030-03-31",
        master,
      ).expect(403);
      const r = await get(
        "/v1/calendario/periodo?de=2030-03-01&ate=2030-03-31",
        masterA,
      ).expect(200);
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.body.podeEditar).toBe(false);
      await post("/v1/calendario/eventos", masterA)
        .send({
          tipo: "reuniao",
          titulo: "Do master",
          data: "2030-03-04",
          visibilidade: "equipe",
        })
        .expect(403);
      await put("/v1/calendario/limite", masterA).send({ pct: 20 }).expect(403);
      await post("/v1/calendario/pendencias/marcar", masterA)
        .send({ acao: "resolver", itens: [] })
        .expect(403);
    });

    it("RH e DP leem e escrevem; a resposta traz o contrato do período", async () => {
      const r = await get(
        "/v1/calendario/periodo?de=2030-12-01&ate=2030-12-31",
        dpA,
      ).expect(200);
      expect(r.body).toEqual(
        expect.objectContaining({
          de: "2030-12-01",
          ate: "2030-12-31",
          hoje: HOJE,
          podeEditar: true,
          eventos: expect.any(Array),
          fora: expect.any(Array),
          prazos: expect.any(Array),
          aniversarios: expect.any(Array),
          feriados: expect.any(Array),
          dp: expect.any(Array),
          datas: expect.any(Array),
          campanhas: expect.any(Array),
          departamentos: expect.any(Array),
          limiteForaPct: expect.any(Number),
          mural: expect.objectContaining({
            ligado: true,
            eventosFuturos: expect.any(Number),
            proximos: expect.any(Array),
          }),
        }),
      );
      expect(
        (r.body.feriados as { data: string }[]).some(
          (f) => f.data === "2030-12-25",
        ),
      ).toBe(true);
      const id = await criarEvento(dpA, { titulo: "Do DP" });
      expect(id).toEqual(expect.any(String));
    });

    it("sem CSRF, a escrita é recusada", async () => {
      await agent()
        .post("/v1/calendario/eventos")
        .set("Cookie", rhA.cookie)
        .send({})
        .expect(403);
    });

    it("período: mais de 62 dias ou datas inválidas é 422 periodo_invalido", async () => {
      const r = await get(
        "/v1/calendario/periodo?de=2030-01-01&ate=2030-03-05",
        rhA,
      ).expect(422);
      expect(r.body.codigo).toBe("periodo_invalido");
      await get(
        "/v1/calendario/periodo?de=2030-02-30&ate=2030-03-05",
        rhA,
      ).expect(422);
      await get("/v1/calendario/periodo", rhA).expect(422);
    });
  });

  describe("escopo de empresa", () => {
    it("empresaId de outra empresa é 404; o RH da outra não vê os eventos", async () => {
      const id = await criarEvento(rhA, {
        titulo: "Só da empresa A",
        data: "2030-04-02",
      });
      await get(
        `/v1/calendario/periodo?de=2030-04-01&ate=2030-04-30&empresaId=${empresaA}`,
        rhB,
      ).expect(404);
      await get(`/v1/calendario/pessoas?empresaId=${empresaA}`, rhB).expect(
        404,
      );
      const daB = await periodo(rhB, "2030-04-01", "2030-04-30");
      expect(daB.eventos.some((e) => e.id === id)).toBe(false);
      await patch(`/v1/calendario/eventos/${id}`, rhB)
        .send({ titulo: "Invasão" })
        .expect(404);
      await del(`/v1/calendario/eventos/${id}`, rhB).expect(404);
    });

    it("participante de outra empresa é recusado", async () => {
      const deB = await idDaConta("rh.calb@example.test");
      const r = await post("/v1/calendario/eventos", rhA)
        .send({
          tipo: "reuniao",
          titulo: "Com intruso",
          data: "2030-04-03",
          visibilidade: "equipe",
          participantes: { usuarioIds: [deB] },
        })
        .expect(422);
      expect(r.body.codigo).toBe("dados_invalidos");
    });

    it("pessoas: a equipe de RH/DP e os colaboradores ativos da empresa", async () => {
      const colab = await admitir(empresaA, somarDias(HOJE, -400));
      const r = await get("/v1/calendario/pessoas", rhA).expect(200);
      const lista = r.body as { tipo: string; id: string }[];
      expect(lista).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            tipo: "usuario",
            id: await idDaConta("dp.cala@example.test"),
          }),
          expect.objectContaining({ tipo: "colaborador", id: colab.id }),
        ]),
      );
      const deB = await idDaConta("rh.calb@example.test");
      expect(lista.some((p) => p.id === deB)).toBe(false);
      // T234 — o master técnico não entra como participante.
      for (const email of [
        "master.calendario@example.test",
        "master.calendario.a@example.test",
      ]) {
        const id = await idDaConta(email);
        expect(lista.some((p) => p.id === id)).toBe(false);
      }
      const comMaster = await post("/v1/calendario/eventos", rhA)
        .send({
          tipo: "reuniao",
          titulo: "Com o master",
          data: "2030-03-04",
          inicio: "09:00",
          visibilidade: "equipe",
          participantes: {
            usuarioIds: [await idDaConta("master.calendario.a@example.test")],
            colaboradorIds: [],
          },
        })
        .expect(422);
      expect(JSON.stringify(comMaster.body)).toContain("participantes");
    });

    it("T234 — quem saiu continua no evento: só as pessoas novas são conferidas", async () => {
      await criarUsuarioDireto("dp.saiu.cal@example.test", "dp", empresaA);
      const saiu = await idDaConta("dp.saiu.cal@example.test");
      const dp = await idDaConta("dp.cala@example.test");
      const id = await criarEvento(rhA, {
        titulo: "Com quem vai sair",
        data: "2030-03-11",
        participantes: { usuarioIds: [saiu], colaboradorIds: [] },
      });
      await prisma.accessUser.update({
        where: { id: saiu },
        data: { status: "disabled" },
      });
      // Mantém quem saiu e acrescenta alguém da lista: grava.
      await patch(`/v1/calendario/eventos/${id}`, rhA)
        .send({
          titulo: "Ainda com quem saiu",
          participantes: { usuarioIds: [saiu, dp], colaboradorIds: [] },
        })
        .expect(200);
      // Quem saiu não pode ENTRAR de novo num evento sem ele.
      const outro = await criarEvento(rhA, {
        titulo: "Sem quem saiu",
        data: "2030-03-12",
      });
      const recusado = await patch(`/v1/calendario/eventos/${outro}`, rhA)
        .send({ participantes: { usuarioIds: [saiu], colaboradorIds: [] } })
        .expect(422);
      expect(JSON.stringify(recusado.body)).toContain("participantes");
    });
  });

  describe("privado e equipe", () => {
    it("o privado de outro não aparece e responde 404; o da equipe aparece e só o autor muda (403)", async () => {
      const privado = await criarEvento(rhA, {
        titulo: "Particular sintético",
        data: "2030-05-06",
        visibilidade: "privado",
      });
      const daEquipe = await criarEvento(rhA, {
        titulo: "Da equipe sintético",
        data: "2030-05-07",
        participantes: {
          usuarioIds: [await idDaConta("dp.cala@example.test")],
        },
      });

      const doAutor = await periodo(rhA, "2030-05-01", "2030-05-31");
      expect(doAutor.eventos.map((e) => e.id)).toEqual(
        expect.arrayContaining([privado, daEquipe]),
      );

      const doDp = await periodo(dpA, "2030-05-01", "2030-05-31");
      expect(doDp.eventos.some((e) => e.id === privado)).toBe(false);
      const visto = doDp.eventos.find((e) => e.id === daEquipe)!;
      expect(visto.ehMeu).toBe(false);
      expect(visto.participantes).toEqual([
        expect.objectContaining({ tipo: "usuario" }),
      ]);

      const masterVe = await periodo(masterA, "2030-05-01", "2030-05-31");
      expect(masterVe.eventos.some((e) => e.id === privado)).toBe(false);

      await patch(`/v1/calendario/eventos/${privado}`, dpA)
        .send({ titulo: "Outro título" })
        .expect(404);
      await del(`/v1/calendario/eventos/${privado}`, dpA).expect(404);
      const r = await patch(`/v1/calendario/eventos/${daEquipe}`, dpA)
        .send({ titulo: "Outro título" })
        .expect(403);
      expect(r.body.codigo).toBe("so_o_autor");
      await del(`/v1/calendario/eventos/${daEquipe}`, dpA).expect(403);

      await patch(`/v1/calendario/eventos/${daEquipe}`, rhA)
        .send({ titulo: "Título novo" })
        .expect(200);
      await del(`/v1/calendario/eventos/${daEquipe}`, rhA).expect(200);
      const depois = await periodo(rhA, "2030-05-01", "2030-05-31");
      expect(depois.eventos.some((e) => e.id === daEquipe)).toBe(false);
      const linha = await prisma.calendarioEvento.findUniqueOrThrow({
        where: { id: daEquipe },
      });
      expect(linha.arquivadoEm).not.toBeNull();
    });

    it("validação: campos recusados com mensagem própria, sem eco do valor", async () => {
      const longo = "x".repeat(201);
      const r = await post("/v1/calendario/eventos", rhA)
        .send({
          tipo: "tarefa",
          titulo: longo,
          data: "2030-05-08",
          inicio: "09:00",
          visibilidade: "equipe",
        })
        .expect(422);
      expect(r.body.codigo).toBe("dados_invalidos");
      expect(r.body.camposDoCalendario).toEqual(
        expect.arrayContaining([
          {
            campo: "titulo",
            mensagem: "O título pode ter até 200 caracteres.",
          },
          { campo: "inicio", mensagem: "Tarefa não tem horário." },
        ]),
      );
      expect(JSON.stringify(r.body)).not.toContain(longo);
    });

    it("concluir: só tarefa; reunião concluída é 409 nao_e_tarefa", async () => {
      const tarefa = await criarEvento(rhA, {
        tipo: "tarefa",
        titulo: "Conferir documentos",
        data: "2030-05-09",
        inicio: undefined,
        fim: undefined,
        prioridade: "alta",
      });
      await patch(`/v1/calendario/eventos/${tarefa}`, rhA)
        .send({ concluida: true })
        .expect(200);
      const [t] = await eventosDe(rhA, tarefa, "2030-05-01", "2030-05-31");
      expect(t!.concluida).toBe(true);
      const reuniao = await criarEvento(rhA, { data: "2030-05-09" });
      const r = await patch(`/v1/calendario/eventos/${reuniao}`, rhA)
        .send({ concluida: true })
        .expect(409);
      expect(r.body.codigo).toBe("nao_e_tarefa");
    });
  });

  describe("série", () => {
    it("só esta data (cancelar, mover), dividir e as recusas", async () => {
      const serie = await criarEvento(rhA, {
        titulo: "Diária sintética",
        data: "2030-03-04",
        recorrencia: { tipo: "diaria", intervalo: 1, vezes: 5 },
      });
      let ocorrencias = await eventosDe(rhA, serie);
      expect(ocorrencias.map((o) => o.data)).toEqual([
        "2030-03-04",
        "2030-03-05",
        "2030-03-06",
        "2030-03-07",
        "2030-03-08",
      ]);
      expect(ocorrencias[0]!.chave).toBe(`evento:${serie}:2030-03-04`);

      await put(`/v1/calendario/eventos/${serie}/ocorrencias/2030-03-05`, rhA)
        .send({ cancelada: true })
        .expect(200);
      const movida = await put(
        `/v1/calendario/eventos/${serie}/ocorrencias/2030-03-06`,
        rhA,
      )
        .send({ campos: { data: "2030-03-12", titulo: "Movida sintética" } })
        .expect(200);
      expect(movida.body).toEqual({ id: serie, dataOcorrencia: "2030-03-06" });

      ocorrencias = await eventosDe(rhA, serie);
      expect(ocorrencias.map((o) => o.data).sort()).toEqual([
        "2030-03-04",
        "2030-03-07",
        "2030-03-08",
        "2030-03-12",
      ]);
      const aMovida = ocorrencias.find((o) => o.data === "2030-03-12")!;
      expect(aMovida).toEqual(
        expect.objectContaining({
          dataOcorrencia: "2030-03-06",
          titulo: "Movida sintética",
          alteradaSoNesta: true,
        }),
      );

      const fora = await put(
        `/v1/calendario/eventos/${serie}/ocorrencias/2030-03-20`,
        rhA,
      )
        .send({ cancelada: true })
        .expect(422);
      expect(fora.body.codigo).toBe("data_fora_da_serie");
      const inicio = await post(`/v1/calendario/eventos/${serie}/dividir`, rhA)
        .send({ desde: "2030-03-04" })
        .expect(422);
      expect(inicio.body.codigo).toBe("divisao_no_inicio");

      const dividida = await post(
        `/v1/calendario/eventos/${serie}/dividir`,
        rhA,
      )
        .send({ desde: "2030-03-07" })
        .expect(201);
      const nova = dividida.body.id as string;
      expect(nova).not.toBe(serie);

      const antiga = await eventosDe(rhA, serie);
      expect(antiga.map((o) => o.data).sort()).toEqual([
        "2030-03-04",
        "2030-03-12",
      ]);
      expect(antiga[0]!.recorrencia.vezes).toBe(3);
      const seguinte = await eventosDe(rhA, nova);
      expect(seguinte.map((o) => o.data)).toEqual(["2030-03-07", "2030-03-08"]);
      expect(seguinte[0]!.recorrencia.vezes).toBe(2);
      const linha = await prisma.calendarioEvento.findUniqueOrThrow({
        where: { id: nova },
      });
      expect(linha.serieOrigemId).toBe(serie);

      const simples = await criarEvento(rhA, { data: "2030-03-15" });
      const r = await put(
        `/v1/calendario/eventos/${simples}/ocorrencias/2030-03-15`,
        rhA,
      )
        .send({ cancelada: true })
        .expect(409);
      expect(r.body.codigo).toBe("nao_se_repete");
      await post(`/v1/calendario/eventos/${simples}/dividir`, rhA)
        .send({ desde: "2030-03-16" })
        .expect(409);
    });

    it("T234 — excluir os seguintes a partir da 2ª data deixa uma data só; Todos segue editável", async () => {
      // Diária de segunda (2030-04-01) a sexta, com data final.
      const serie = await criarEvento(rhA, {
        titulo: "Semana sintética",
        data: "2030-04-01",
        recorrencia: { tipo: "diaria", intervalo: 1, ate: "2030-04-05" },
      });
      await patch(`/v1/calendario/eventos/${serie}`, rhA)
        .send({
          recorrencia: { tipo: "diaria", intervalo: 1, ate: "2030-04-01" },
        })
        .expect(200);
      const sobra = await eventosDe(rhA, serie, "2030-04-01", "2030-04-30");
      expect(sobra.map((o) => o.data)).toEqual(["2030-04-01"]);
      // "Todos" depois da divisão: a série de uma data aceita a edição.
      await patch(`/v1/calendario/eventos/${serie}`, rhA)
        .send({
          titulo: "Semana ajustada",
          recorrencia: { tipo: "diaria", intervalo: 1, ate: "2030-04-01" },
        })
        .expect(200);
      // Dividir na última data de uma série com data final: a nova vale.
      const outra = await criarEvento(rhA, {
        titulo: "Três dias",
        data: "2030-04-08",
        recorrencia: { tipo: "diaria", intervalo: 1, ate: "2030-04-10" },
      });
      await post(`/v1/calendario/eventos/${outra}/dividir`, rhA)
        .send({ desde: "2030-04-10" })
        .expect(201);
      // Antes do início continua recusado.
      const antes = await patch(`/v1/calendario/eventos/${serie}`, rhA)
        .send({
          recorrencia: { tipo: "diaria", intervalo: 1, ate: "2030-03-31" },
        })
        .expect(422);
      expect(JSON.stringify(antes.body)).toContain("recorrencia.ate");
    });

    it("auditoria: ids e ações, sem título nem anotação", async () => {
      const id = await criarEvento(rhA, {
        titulo: "Título que não vai para a trilha",
        anotacao: "Anotação que não vai para a trilha",
        data: "2030-03-20",
        recorrencia: { tipo: "semanal", intervalo: 1, dias: [3], vezes: 3 },
      });
      await put(`/v1/calendario/eventos/${id}/ocorrencias/2030-03-27`, rhA)
        .send({ cancelada: true })
        .expect(200);
      await del(`/v1/calendario/eventos/${id}`, rhA).expect(200);
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: id, resource: "calendario_evento" },
        orderBy: { occurredAt: "asc" },
      });
      expect(trilha.map((t) => t.action)).toEqual([
        "calendario_evento_criado",
        "calendario_ocorrencia_alterada",
        "calendario_evento_arquivado",
      ]);
      const texto = JSON.stringify(trilha);
      expect(texto).not.toContain("não vai para a trilha");
    });
  });

  describe("T234 — série para Toda a empresa", () => {
    const publicar = (corpo: Record<string, unknown>) =>
      post("/v1/calendario/mural", rhA).send({
        titulo: "Da série para o Mural",
        inicio: "10:00",
        ...corpo,
      });

    it("Só este cancela a data; os seguintes encurtam; Todos arquiva", async () => {
      // Quatro segundas a partir de 2030-07-01.
      const serie = await criarEvento(rhA, {
        titulo: "Série que vai ao Mural",
        data: "2030-07-01",
        recorrencia: { tipo: "semanal", intervalo: 1, dias: [1], vezes: 4 },
      });
      const soEste = await publicar({
        data: "2030-07-08",
        arquivarEventoId: serie,
        arquivarEscopo: "so_este",
        arquivarData: "2030-07-08",
      }).expect(201);
      let datas = (await eventosDe(rhA, serie, "2030-07-01", "2030-07-31")).map(
        (o) => o.data,
      );
      expect(datas).toEqual(["2030-07-01", "2030-07-15", "2030-07-22"]);
      expect(
        await prisma.muralPublicacao.count({
          where: { id: soEste.body.publicacaoId },
        }),
      ).toBe(1);

      await publicar({
        data: "2030-07-15",
        arquivarEventoId: serie,
        arquivarEscopo: "seguintes",
        arquivarData: "2030-07-15",
      }).expect(201);
      datas = (await eventosDe(rhA, serie, "2030-07-01", "2030-07-31")).map(
        (o) => o.data,
      );
      expect(datas).toEqual(["2030-07-01"]);
      const linha = await prisma.calendarioEvento.findUniqueOrThrow({
        where: { id: serie },
      });
      expect(linha.arquivadoEm).toBeNull();

      await publicar({
        data: "2030-07-01",
        arquivarEventoId: serie,
        arquivarEscopo: "todos",
      }).expect(201);
      expect(
        (
          await prisma.calendarioEvento.findUniqueOrThrow({
            where: { id: serie },
          })
        ).arquivadoEm,
      ).not.toBeNull();
    });

    it("data fora da série ou escopo inválido: 422 e nada é publicado", async () => {
      const serie = await criarEvento(rhA, {
        titulo: "Série intacta",
        data: "2030-08-05",
        recorrencia: { tipo: "semanal", intervalo: 1, dias: [1], vezes: 2 },
      });
      const antes = await prisma.muralPublicacao.count({
        where: { empresaId: empresaA },
      });
      await publicar({
        data: "2030-08-06",
        arquivarEventoId: serie,
        arquivarEscopo: "so_este",
        arquivarData: "2030-08-06",
      }).expect(422);
      await publicar({
        data: "2030-08-05",
        arquivarEventoId: serie,
        arquivarEscopo: "metade",
      }).expect(422);
      expect(
        await prisma.muralPublicacao.count({ where: { empresaId: empresaA } }),
      ).toBe(antes);
      const datas = (
        await eventosDe(rhA, serie, "2030-08-01", "2030-08-31")
      ).map((o) => o.data);
      expect(datas).toEqual(["2030-08-05", "2030-08-12"]);
    });
  });

  describe("Toda a empresa (Mural)", () => {
    it("publica, arquiva o evento de origem, edita, exclui e para em 20 futuros", async () => {
      const origem = await criarEvento(rhA, {
        titulo: "Vira evento do Mural",
        data: "2030-06-03",
      });
      const recusado = await post("/v1/calendario/mural", rhA)
        .send({ titulo: "Sem horário", data: "2030-06-03" })
        .expect(422);
      expect(recusado.body.camposDoCalendario).toEqual([
        {
          campo: "inicio",
          mensagem: "Evento para toda a empresa precisa de horário.",
        },
      ]);

      const primeira = await post("/v1/calendario/mural", rhA)
        .send({
          titulo: "Confraternização sintética",
          data: "2030-06-03",
          inicio: "18:00",
          fim: "20:00",
          local: "https://example.test/sala",
          arquivarEventoId: origem,
        })
        .expect(201);
      const publicacaoId = primeira.body.publicacaoId as string;
      const linha = await prisma.calendarioEvento.findUniqueOrThrow({
        where: { id: origem },
      });
      expect(linha.arquivadoEm).not.toBeNull();
      const pub = await prisma.muralPublicacao.findUniqueOrThrow({
        where: { id: publicacaoId },
      });
      expect(pub.eventoFormato).toBe("online");

      await patch(`/v1/calendario/mural/${publicacaoId}`, rhA)
        .send({ titulo: "Confraternização ajustada" })
        .expect(200);
      expect(
        (
          await prisma.muralPublicacao.findUniqueOrThrow({
            where: { id: publicacaoId },
          })
        ).titulo,
      ).toBe("Confraternização ajustada");

      const doMes = await periodo(rhA, "2030-06-01", "2030-06-30");
      expect(
        (doMes.mural as { eventosFuturos: number }).eventosFuturos,
      ).toBeGreaterThanOrEqual(1);

      // Completa 20 eventos futuros; o 21º é recusado.
      const atuais = await prisma.muralPublicacao.count({
        where: {
          empresaId: empresaA,
          tipo: "evento",
          excluidaEm: null,
          eventoInicio: { gt: new Date() },
        },
      });
      for (let i = atuais; i < 20; i += 1) {
        await post("/v1/calendario/mural", dpA)
          .send({
            titulo: `Evento ${i + 1}`,
            data: "2030-06-10",
            inicio: "10:00",
          })
          .expect(201);
      }
      const r = await post("/v1/calendario/mural", rhA)
        .send({ titulo: "Evento 21", data: "2030-06-11", inicio: "10:00" })
        .expect(409);
      expect(r.body.codigo).toBe("mural_limite");
      const cheio = await periodo(rhA, "2030-06-01", "2030-06-30");
      expect((cheio.mural as { eventosFuturos: number }).eventosFuturos).toBe(
        20,
      );

      await del(`/v1/calendario/mural/${publicacaoId}`, rhA).expect(200);
      await post("/v1/calendario/mural", rhA)
        .send({ titulo: "Evento 21", data: "2030-06-11", inicio: "10:00" })
        .expect(201);

      await patch(`/v1/calendario/mural/${publicacaoId}`, rhA)
        .send({ titulo: "Já excluído" })
        .expect(404);
    });
  });

  describe("pendências", () => {
    it("resolver, adiar e reabrir um prazo; tarefas próprias no fim", async () => {
      const colab = await admitir(empresaA, ADMISSAO_RECENTE);
      const lista = async (cred: Credencial) =>
        (await get("/v1/calendario/pendencias?dias=7", cred).expect(200)).body
          .itens as ItemDaPendencia[];

      const prazo = (await lista(rhA)).find(
        (i) => i.tipo === "experiencia_fim" && i.colaboradorId === colab.id,
      )!;
      expect(prazo).toEqual(
        expect.objectContaining({
          situacao: "aberta",
          vencida: false,
          tarefa: null,
        }),
      );
      const item = {
        tipo: prazo.tipo,
        colaboradorId: prazo.colaboradorId,
        data: prazo.data,
      };

      const resolvido = await post("/v1/calendario/pendencias/marcar", dpA)
        .send({ acao: "resolver", itens: [item] })
        .expect(200);
      expect(resolvido.body).toEqual({ atualizados: 1 });
      const aposResolver = (await lista(rhA)).find(
        (i) => i.chave === prazo.chave,
      )!;
      expect(aposResolver.situacao).toBe("resolvida");

      const adiar = somarDias(HOJE, 5);
      await post("/v1/calendario/pendencias/marcar", rhA)
        .send({ acao: "adiar", adiadoPara: adiar, itens: [item] })
        .expect(200);
      const aposAdiar = (await lista(rhA)).find(
        (i) => i.chave === prazo.chave,
      )!;
      expect(aposAdiar).toEqual(
        expect.objectContaining({ situacao: "adiada", adiadoPara: adiar }),
      );

      const r = await post("/v1/calendario/pendencias/marcar", rhA)
        .send({ acao: "adiar", adiadoPara: HOJE, itens: [item] })
        .expect(422);
      expect(r.body.codigo).toBe("dados_invalidos");

      await post("/v1/calendario/pendencias/marcar", rhA)
        .send({ acao: "reabrir", itens: [item] })
        .expect(200);
      const aposReabrir = (await lista(rhA)).find(
        (i) => i.chave === prazo.chave,
      )!;
      expect(aposReabrir).toEqual(
        expect.objectContaining({ situacao: "aberta", adiadoPara: null }),
      );

      // Prazo de pessoa de outra empresa: 404.
      const deB = await admitirNaB();
      await post("/v1/calendario/pendencias/marcar", rhA)
        .send({
          acao: "resolver",
          itens: [{ ...item, colaboradorId: deB }],
        })
        .expect(404);

      // Tarefas: só as próprias, com o item `tarefa`.
      const minha = await criarEvento(rhA, {
        tipo: "tarefa",
        titulo: "Tarefa própria",
        data: somarDias(HOJE, 3),
        inicio: undefined,
        fim: undefined,
      });
      const doDp = await criarEvento(dpA, {
        tipo: "tarefa",
        titulo: "Tarefa do DP",
        data: somarDias(HOJE, 3),
        inicio: undefined,
        fim: undefined,
      });
      const itens = await lista(rhA);
      const daTarefa = itens.find((i) => i.tarefa?.id === minha)!;
      expect(daTarefa).toEqual(
        expect.objectContaining({ tipo: "tarefa", situacao: "aberta" }),
      );
      expect(itens.some((i) => i.tarefa?.id === doDp)).toBe(false);
      expect(itens[itens.length - 1]!.tipo).toBe("tarefa");

      await get("/v1/calendario/pendencias?dias=15", rhA).expect(400);
    });
  });

  describe("T234 — 13º", () => {
    it("só nas Obrigações do DP, não repetido nos Prazos", async () => {
      const r = await periodo(rhA, "2030-12-01", "2030-12-31");
      const prazos = r.prazos as { tipo: string }[];
      const dp = r.dp as { id: string }[];
      expect(prazos.some((p) => p.tipo === "decimo_terceiro")).toBe(false);
      expect(dp.some((o) => o.id.startsWith("decimo_terceiro_2:"))).toBe(true);
      const pend = await get("/v1/calendario/pendencias?dias=90", rhA).expect(
        200,
      );
      expect(
        (pend.body.itens as { tipo: string }[]).some(
          (i) => i.tipo === "decimo_terceiro",
        ),
      ).toBe(false);
    });
  });

  describe("limite e preferências", () => {
    it("limite de fora: 10 a 50 de 10 em 10, para a empresa (padrão 30)", async () => {
      const r = await put("/v1/calendario/limite", dpA)
        .send({ pct: 40 })
        .expect(200);
      expect(r.body).toEqual({ pct: 40 });
      const p = await periodo(rhA, "2030-03-01", "2030-03-31");
      expect(p.limiteForaPct).toBe(40);
      const recusado = await put("/v1/calendario/limite", rhA)
        .send({ pct: 35 })
        .expect(422);
      expect(recusado.body.codigo).toBe("dados_invalidos");
      const daB = await periodo(rhB, "2030-03-01", "2030-03-31");
      expect(daB.limiteForaPct).toBe(30);
    });

    it("preferências: null antes, depois as gravadas (de cada conta)", async () => {
      const antes = await get("/v1/calendario/preferencias", rhA).expect(200);
      expect(antes.text).toBe("null");
      const prefs = {
        visao: "semana",
        camadas: ["agenda", "prazo"],
        fimDeSemana: "esconder",
        inicioSemana: 1,
      };
      const gravadas = await put("/v1/calendario/preferencias", rhA)
        .send(prefs)
        .expect(200);
      expect(gravadas.body).toEqual(prefs);
      const depois = await get("/v1/calendario/preferencias", rhA).expect(200);
      expect(depois.body).toEqual(prefs);
      const doDp = await get("/v1/calendario/preferencias", dpA).expect(200);
      expect(doDp.text).toBe("null");
      await put("/v1/calendario/preferencias", masterA).send(prefs).expect(200);
      const r = await put("/v1/calendario/preferencias", rhA)
        .send({ ...prefs, visao: "ano" })
        .expect(422);
      expect(r.body.camposDoCalendario).toEqual([
        { campo: "visao", mensagem: "Escolha uma visão da lista." },
      ]);
    });
  });

  /** Uma pessoa ativa da empresa B (admitida pelo RH de B). */
  async function admitirNaB(): Promise<string> {
    const r = await post("/v1/colaboradores", rhB)
      .send({
        ...camposObrigatoriosAdmissao(),
        ...(await lotacaoMinima(appUrl, empresaB)),
        nome: "Pessoa Calendario Outra",
        empresaId: empresaB,
        tipo: "clt",
        dataAdmissao: ADMISSAO_RECENTE,
        motivoCodigo: "admissao_inicial",
      })
      .expect(201);
    return r.body.id as string;
  }

  describe("T235 — resumo diário de prazos por e-mail (R-18..R-24)", () => {
    it("experiência em 7 dias: um resumo do dia ao RH; quem desligou em Meu perfil não recebe", async () => {
      // 90º dia da experiência = admissão + 89 = hoje + 7.
      const p = await admitir(empresaA, somarDias(HOJE, -82));
      const desligou = await patch("/v1/users/me/avisos-por-email", dpA)
        .send({ resumoDiario: false })
        .expect(200);
      expect(desligou.body.receberResumoDiario).toBe(false);
      const invalido = await patch("/v1/users/me/avisos-por-email", dpA).send({
        resumoDiario: "sim",
      });
      expect(invalido.status).toBeGreaterThanOrEqual(400);

      const servico = app.get(ResumoDePrazosService);
      const doDia = () =>
        prisma.emailEnvio.findMany({
          where: { origem: "resumo_prazos", origemId: `${empresaA}:${HOJE}` },
        });
      // 6h de Brasília: ainda não.
      expect(await servico.processar(new Date(`${HOJE}T09:00:00Z`))).toBe(0);
      expect(await doDia()).toHaveLength(0);
      await servico.processar(new Date(`${HOJE}T15:00:00Z`));
      await servico.processar(new Date(`${HOJE}T16:00:00Z`));
      const emails = await doDia();
      const destinos = emails.map((e) => e.destinatario);
      expect(destinos).toContain("rh.cala@example.test");
      expect(destinos).not.toContain("dp.cala@example.test");
      expect(destinos).not.toContain("rh.calb@example.test");
      expect(new Set(destinos).size).toBe(destinos.length);
      const doRh = emails.find(
        (e) => e.destinatario === "rh.cala@example.test",
      )!;
      expect(doRh.texto).toContain(p.nome);
      expect(doRh.texto).toContain("em 7 dias");
    });
  });
});
