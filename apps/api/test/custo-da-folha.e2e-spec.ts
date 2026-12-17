import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import request from "supertest";
import { GenericContainer, StartedTestContainer, Wait } from "testcontainers";
import { AppModule } from "../src/app.module";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { dataLocalDe } from "../src/ponto/competencia.util";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T266 — o custo de pessoas do Dashboard pela folha fechada: fechar, reabrir,
 * a parte da empresa nos benefícios, empresa ativa e permissões. PostgreSQL
 * real e efêmero (Testcontainers), migrations do zero. **Todos os dados são
 * sintéticos** (`example.test`).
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
const SENHA_PADRAO = "CustoSintetico!Teste#2026";
const HOJE = dataLocalDe(new Date());
const COMPETENCIA = HOJE.slice(0, 7);
const ANO = Number(HOJE.slice(0, 4));
const MES = Number(HOJE.slice(5, 7)) - 1;
const ADMISSAO = `${ANO - 2}-01-05`;
const ROTA = `/v1/dashboard/indicadores?ano=${ANO}`;

interface Credencial {
  cookie: string;
  csrfToken: string;
}

interface Custo {
  meses: {
    mes: number;
    pessoas: number;
    total: { valor: number | null; motivo: string | null };
    porPessoa: { valor: number | null };
    partes: { id: string; valor: number }[];
    horasExtras: { valor: number | null };
    semFgts: boolean;
    semBeneficiosDaEmpresa: boolean;
  }[];
  porDepartamento: {
    itens: { rotulo: string; pessoas: number; valor: number }[];
    agrupados: { pessoas: number; valor: number } | null;
  } | null;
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

describe("T266 — custo da folha no Dashboard (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let master: Credencial;
  let rhA: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;
  let empresaA: string;
  let empresaB: string;
  let folhaId: string;
  let vrId: string;
  const outros: [string, Credencial][] = [];
  const pessoas: { id: string; vinculoId: string }[] = [];

  const agent = () => request(app.getHttpServer());
  const post = (rota: string, cred: Credencial) =>
    agent()
      .post(rota)
      .set("Cookie", cred.cookie)
      .set("x-csrf-token", cred.csrfToken);
  const get = (rota: string, cred: Credencial) =>
    agent().get(rota).set("Cookie", cred.cookie);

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

  async function usuario(email: string, role: string, companyId: string) {
    await post("/v1/users", master)
      .send({ email, password: SENHA_PADRAO, role, companyId })
      .expect(201);
    return login(email);
  }

  async function admitir(
    empresaId: string,
    cred: Credencial,
    n: number,
    salario: string,
    tipo = "clt",
  ) {
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...camposObrigatoriosAdmissao(),
        ...(await lotacaoMinima(appUrl, empresaId)),
        nome: `Pessoa Custo ${n}`,
        empresaId,
        tipo,
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
        contrato: { salarioBruto: salario },
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
      .send()
      .expect(201);
    return { id: r.body.id as string, vinculoId: r.body.vinculo.id as string };
  }

  async function beneficio(nome: string, folha: string, regras: object) {
    const b = await post("/v1/beneficios", rhA)
      .send({
        nome,
        categoria: "alimentacao",
        folha,
        tipoValor: "fixo",
        inicio: `${ANO}-01-01`,
        regras,
      })
      .expect(201);
    await post(`/v1/beneficios/${b.body.id}/pessoas`, rhA)
      .send({
        aPartirDe: `${ANO}-01`,
        pessoas: pessoas.map((p) => ({ colaboradorId: p.id })),
      })
      .expect(201);
    return b.body.id as string;
  }

  async function abrir(empresaId: string, cred: Credencial) {
    const r = await post("/v1/folha/competencias", cred).send({
      competencia: COMPETENCIA,
    });
    expect([200, 201]).toContain(r.status);
    const f = await prisma.folhaPagamento.findFirstOrThrow({
      where: { empresaId },
    });
    return f.id;
  }

  const custo = async (cred: Credencial = rhA) =>
    (await get(ROTA, cred).expect(200)).body.custo as Custo;
  const versao = async () =>
    (await get(`/v1/folha/${folhaId}`, rhA).expect(200)).body.versao as number;
  const conduzir = async (acao: string, corpo: object = {}) =>
    post(`/v1/folha/${folhaId}/${acao}`, rhA)
      .send({ versao: await versao(), ...corpo })
      .expect(200);
  const fechar = async () => {
    await conduzir("enviar-para-conferencia");
    await conduzir("fechar", { cienteDosAlertas: true });
  };
  const reabrir = () =>
    conduzir("reabrir", { justificativa: "Correção sintética do custo" });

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

    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    await prisma.accessUser.create({
      data: {
        email: "master.custo@example.test",
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: "master_tecnico",
        status: "active",
      },
    });
    master = await login("master.custo@example.test");
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("CUSA");
    empresaB = await empresa("CUSB");
    rhA = await usuario("rh.cusa@example.test", "rh", empresaA);
    dpA = await usuario("dp.cusa@example.test", "dp", empresaA);
    rhB = await usuario("rh.cusb@example.test", "rh", empresaB);
    for (const papel of ["gestor", "financeiro"])
      outros.push([
        papel,
        await usuario(`${papel}.cusa@example.test`, papel, empresaA),
      ]);
    for (const [n, salario] of ["2000.00", "3000.00", "4000.00"].entries())
      pessoas.push(await admitir(empresaA, rhA, n, salario));
    await admitir(empresaB, rhB, 9, "9999.00");

    // Empresa paga 80%, o resto sai do holerite; e um pago em folha.
    vrId = await beneficio("VR sintético", "desconto", {
      valorMensal: 500,
      quemPaga: { modo: "empresa_parte", calculo: "percentual", empresa: 80 },
    });
    await beneficio("Plano sintético", "fora_da_folha", {
      valorMensal: 100,
      quemPaga: { modo: "empresa_tudo", calculo: "percentual", empresa: 100 },
    });
    await beneficio("Auxílio sintético", "adicional", { valorMensal: 50 });

    folhaId = await abrir(empresaA, rhA);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  it("folha aberta ou em conferência não vira custo", async () => {
    expect(await custo()).toEqual({ meses: [], porDepartamento: null });
    await conduzir("enviar-para-conferencia");
    expect((await custo()).meses).toEqual([]);
    await conduzir("devolver-para-ajustes");
  });

  it("fechada: salários, benefícios da empresa uma vez só e o aviso do FGTS", async () => {
    await fechar();
    const c = await custo();
    expect(c.meses).toHaveLength(1);
    const m = c.meses[0]!;
    expect(m).toMatchObject({
      mes: MES,
      pessoas: 3,
      semFgts: true,
      semBeneficiosDaEmpresa: false,
    });
    // 9.000 de salários + 3 × (400 do VR + 100 do plano + 50 do auxílio).
    expect(m.total.valor).toBe(10_650);
    expect(m.porPessoa.valor).toBe(3550);
    expect(m.partes.map((p) => [p.id, p.valor])).toEqual([
      ["salarios", 9000],
      ["beneficios", 1650],
    ]);
    expect(m.horasExtras.valor).toBe(0);
    const d = c.porDepartamento!;
    expect(
      [...d.itens, ...(d.agrupados ? [d.agrupados] : [])].reduce(
        (s, x) => s + x.valor,
        0,
      ),
    ).toBe(10_650);
  });

  it("nenhum id ou nome de pessoa na resposta, e sem cache", async () => {
    const r = await get(ROTA, rhA).expect(200);
    expect(r.headers["cache-control"]).toBe("no-store");
    const texto = JSON.stringify(r.body.custo);
    for (const p of pessoas) {
      expect(texto).not.toContain(p.id);
      expect(texto).not.toContain(p.vinculoId);
    }
    expect(texto).not.toContain("Pessoa Custo");
  });

  it("mudar o benefício depois não muda o mês fechado; reabrir tira, fechar grava o de então", async () => {
    await prisma.beneficio.update({
      where: { id: vrId },
      data: {
        regras: {
          ...((await prisma.beneficio.findUniqueOrThrow({
            where: { id: vrId },
          }))!.regras as object),
          valorMensal: 1000,
        },
      },
    });
    expect((await custo()).meses[0]!.total.valor).toBe(10_650);
    await reabrir();
    expect(await custo()).toEqual({ meses: [], porDepartamento: null });
    expect(
      await prisma.folhaPessoa.count({
        where: { folhaId, beneficiosEmpresa: { not: null } },
      }),
    ).toBe(0);
    await fechar();
    expect((await custo()).meses[0]!.total.valor).toBe(11_850);
  });

  it("o FGTS lançado entra nos encargos; o INSS descontado, não", async () => {
    await reabrir();
    const rubricas = await prisma.folhaRubrica.findMany({
      where: { empresaId: empresaA, codigo: { in: ["FGTS", "INSS"] } },
    });
    const noBanco = await prisma.folhaPessoa.findMany({ where: { folhaId } });
    await prisma.folhaLancamento.createMany({
      data: noBanco.flatMap((p) =>
        rubricas.map((r) => ({
          folhaId,
          empresaId: empresaA,
          folhaPessoaId: p.id,
          rubricaId: r.id,
          valor: r.codigo === "FGTS" ? "240.00" : "111.00",
          origem: "contabilidade" as const,
          memoria: "Valor sintético.",
          criadoPorId: p.incluidaPorId,
        })),
      ),
    });
    await fechar();
    const m = (await custo()).meses[0]!;
    expect(m.semFgts).toBe(false);
    expect(m.total.valor).toBe(12_570);
    expect(m.partes.find((p) => p.id === "encargos")!.valor).toBe(720);
  });

  it("folha fechada antes da coluna: conta o resto e avisa", async () => {
    const antes = await prisma.folhaPessoa.findMany({ where: { folhaId } });
    await prisma.folhaPessoa.updateMany({
      where: { folhaId },
      data: { beneficiosEmpresa: null },
    });
    const m = (await custo()).meses[0]!;
    expect(m.semBeneficiosDaEmpresa).toBe(true);
    expect(m.total.valor).toBe(9870);
    for (const p of antes)
      await prisma.folhaPessoa.update({
        where: { id: p.id },
        data: { beneficiosEmpresa: p.beneficiosEmpresa },
      });
  });

  it("o banco recusa valor negativo", async () => {
    await expect(
      prisma.folhaPessoa.updateMany({
        where: { folhaId },
        data: { beneficiosEmpresa: "-1.00" },
      }),
    ).rejects.toThrow();
  });

  it("só a empresa ativa; 1 pessoa na folha não mostra número", async () => {
    expect((await custo(rhB)).meses).toEqual([]);
    const idB = await abrir(empresaB, rhB);
    const f = await prisma.folhaPagamento.findUniqueOrThrow({
      where: { id: idB },
    });
    await prisma.folhaPagamento.update({
      where: { id: idB },
      data: {
        situacao: "fechada",
        fechadaEm: new Date(),
        fechadaPorId: f.abertaPorId,
        colunasFora: [],
      },
    });
    const m = (await custo(rhB)).meses[0]!;
    expect(m.pessoas).toBe(1);
    expect(m.total).toEqual({
      valor: null,
      motivo: "menos de 3 pessoas na folha do mês",
    });
    expect((await custo()).meses[0]!.total.valor).toBe(12_570);
  });

  it("DP lê; gestor e financeiro não; ano sem folha vem vazio", async () => {
    expect((await custo(dpA)).meses).toHaveLength(1);
    for (const [, cred] of outros) await get(ROTA, cred).expect(403);
    const r = await get(`/v1/dashboard/indicadores?ano=${ANO - 1}`, rhA).expect(
      200,
    );
    expect(r.body.custo).toEqual({ meses: [], porDepartamento: null });
  });
});
