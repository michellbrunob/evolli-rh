import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { Prisma, PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import request from "supertest";
import { GenericContainer, StartedTestContainer, Wait } from "testcontainers";
import { AppModule } from "../src/app.module";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { tabelaDoInss } from "../src/folha/calculo-folha";
import { dataLocalDe } from "../src/ponto/competencia.util";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T258 — Folha de Pagamento (`/v1/folha`): permissões (master com o acesso do RH),
 * abertura idempotente, elegíveis, lançamentos com origem e histórico,
 * versão da folha, conferência, fechamento, reabertura com justificativa,
 * isolamento entre empresas e trilha sem valores. PostgreSQL real e efêmero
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
const SENHA_PADRAO = "FolhaSintetica!Teste#2026";
const HOJE = dataLocalDe(new Date());
const COMPETENCIA = HOJE.slice(0, 7);
const ADMISSAO = `${Number(HOJE.slice(0, 4)) - 2}-01-05`;

function mesAnterior(c: string): string {
  const [a, m] = c.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 2, 1));
  return d.toISOString().slice(0, 7);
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
    throw new Error(
      `Falha ao executar ${fileName} (exit ${result.exitCode}): ${result.output}`,
    );
  }
}

interface Credencial {
  cookie: string;
  csrfToken: string;
}

interface Pessoa {
  folhaPessoaId: string;
  vinculoId: string;
  colaboradorId: string;
  nome: string;
  salarioBase: number | null;
  totais: {
    proventos: number;
    descontos: number;
    informativos: number;
    liquido: number;
  };
  inconsistencias: { codigo: string; nivel: string }[];
}

interface Folha {
  id: string;
  situacao: string;
  versao: number;
  dataFechamento: string | null;
  dataPagamento: string | null;
  responsavel: string | null;
  responsavelNome: string | null;
  reaberturas: number;
  pessoas: Pessoa[];
  fora: { vinculoId: string; motivo: string; podeIncluir: boolean }[];
  totais: { proventos: number; descontos: number; liquido: number };
  conferencia: { bloqueios: number; alertas: number; resultado: string };
  permissoes: { editar: boolean; reabrir: boolean; excluir?: boolean };
}

describe("T258 — Folha de Pagamento (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;

  let master: Credencial;
  let rhA: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;
  let gestorA: Credencial;
  let financeiroA: Credencial;
  let empresaA: string;
  let empresaB: string;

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

  async function criarUsuario(email: string, role: string, companyId: string) {
    await post("/v1/users", master)
      .send({ email, password: SENHA_PADRAO, role, companyId })
      .expect(201);
    return login(email);
  }

  let sequencia = 0;
  async function admitir(
    empresaId: string,
    cred: Credencial,
    salario: string,
    tipo = "clt",
    admissao = ADMISSAO,
  ) {
    sequencia += 1;
    const lotacao = await lotacaoMinima(appUrl, empresaId);
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...camposObrigatoriosAdmissao(),
        ...lotacao,
        nome: `Pessoa Folha ${sequencia}`,
        empresaId,
        tipo,
        dataAdmissao: admissao,
        motivoCodigo: "admissao_inicial",
        contrato: { salarioBruto: salario },
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
      .send()
      .expect(201);
    return { id: r.body.id as string, vinculoId: r.body.vinculo.id as string };
  }

  const detalhe = async (folhaId: string, cred: Credencial = rhA) =>
    (await get(`/v1/folha/${folhaId}`, cred).expect(200)).body as Folha;
  const pessoaDe = (f: Folha, vinculoId: string) =>
    f.pessoas.find((p) => p.vinculoId === vinculoId)!;

  let p1: { id: string; vinculoId: string };
  let p2: { id: string; vinculoId: string };
  let estagiario: { id: string; vinculoId: string };
  let beneficioId: string;
  let folhaId: string;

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
        email: "master.folha@example.test",
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: "master_tecnico",
        status: "active",
      },
    });
    master = await login("master.folha@example.test");
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("FOLA");
    empresaB = await empresa("FOLB");
    rhA = await criarUsuario("rh.fola@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.fola@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.folb@example.test", "rh", empresaB);
    gestorA = await criarUsuario(
      "gestor.fola@example.test",
      "gestor",
      empresaA,
    );
    financeiroA = await criarUsuario(
      "financeiro.fola@example.test",
      "financeiro",
      empresaA,
    );

    p1 = await admitir(empresaA, rhA, "2000.00");
    p2 = await admitir(empresaA, rhA, "3000.00");
    estagiario = await admitir(empresaA, rhA, "1200.00", "estagio");
    await admitir(empresaB, rhB, "5000.00");

    // Um benefício com parte do colaborador (desconto em folha) para p2.
    const b = await post("/v1/beneficios", rhA)
      .send({
        nome: "VR sintético",
        categoria: "alimentacao",
        folha: "desconto",
        tipoValor: "dia_util",
        inicio: `${HOJE.slice(0, 4)}-01-01`,
        regras: {
          valorDia: 30,
          diasModo: "uteis",
          quemPaga: {
            modo: "empresa_parte",
            calculo: "percentual",
            empresa: 80,
          },
        },
      })
      .expect(201);
    beneficioId = b.body.id;
    await post(`/v1/beneficios/${beneficioId}/pessoas`, rhA)
      .send({
        aPartirDe: `${HOJE.slice(0, 4)}-01`,
        pessoas: [{ colaboradorId: p2.id }],
      })
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  describe("banco", () => {
    it("histórico e eventos não se apagam nem mudam pela aplicação", async () => {
      for (const sql of [
        `DELETE FROM app.folha_lancamento_historico`,
        `UPDATE app.folha_lancamento_historico SET justificativa = NULL`,
        `DELETE FROM app.folha_evento`,
        `DELETE FROM app.folha_pagamento`,
        `DELETE FROM app.folha_lancamento`,
      ]) {
        await expect(prisma.$executeRawUnsafe(sql)).rejects.toThrow();
      }
    });
  });

  describe("permissões (F9)", () => {
    it("o master técnico entra pela empresa ativa, como o RH", async () => {
      await post("/v1/auth/contexto/empresa", master)
        .send({ empresaId: empresaA })
        .expect(200);
      await get("/v1/folha/configuracao", master).expect(200);
      await get(
        `/v1/folha/competencias?ano=${HOJE.slice(0, 4)}`,
        master,
      ).expect(200);
    });

    it("o gestor não acessa a folha", async () => {
      for (const cred of [gestorA]) {
        const r = await get(
          `/v1/folha/competencias?ano=${HOJE.slice(0, 4)}`,
          cred,
        );
        expect([403, 404]).toContain(r.status);
        const a = await post("/v1/folha/competencias", cred).send({
          competencia: COMPETENCIA,
        });
        expect([403, 404]).toContain(a.status);
        const c = await get("/v1/folha/configuracao", cred);
        expect([403, 404]).toContain(c.status);
      }
      expect(await prisma.folhaPagamento.count()).toBe(0);
    });

    it("o financeiro só lê: consulta, mas não abre nem configura", async () => {
      await get(
        `/v1/folha/competencias?ano=${HOJE.slice(0, 4)}`,
        financeiroA,
      ).expect(200);
      const cf = await get("/v1/folha/configuracao", financeiroA).expect(200);
      expect(cf.body.permissoes).toEqual({ editar: false });
      const crh = await get("/v1/folha/configuracao", rhA).expect(200);
      expect(crh.body.permissoes).toEqual({ editar: true });
      const a = await post("/v1/folha/competencias", financeiroA).send({
        competencia: COMPETENCIA,
      });
      expect([403, 404]).toContain(a.status);
      const c = await put("/v1/folha/configuracao", financeiroA).send({
        diaFechamento: 25,
      });
      expect([403, 404]).toContain(c.status);
      expect(await prisma.folhaPagamento.count()).toBe(0);
    });

    it("rh e dp leem a configuração com as integrações aguardando decisão", async () => {
      const c = await get("/v1/folha/configuracao", dpA).expect(200);
      expect(c.body).toMatchObject({ configurada: false });
      expect(
        c.body.integracoes.map((i: { situacao: string }) => i.situacao),
      ).toEqual([
        "aguardando_decisao",
        "aguardando_decisao",
        "aguardando_decisao",
      ]);
    });
  });

  describe("configuração e rubricas", () => {
    it("valida e salva datas e responsável", async () => {
      const r = await put("/v1/folha/configuracao", rhA)
        .send({
          diaFechamento: 32,
          diaPagamento: 5,
          responsavel: "escritorio_externo",
        })
        .expect(422);
      expect(r.body.codigo).toBe("dados_invalidos");
      expect(r.body.camposDaFolha).toEqual(
        expect.arrayContaining([
          { campo: "diaFechamento", motivo: "fora_do_limite" },
          { campo: "responsavelNome", motivo: "obrigatorio" },
        ]),
      );
      const ok = await put("/v1/folha/configuracao", rhA)
        .send({
          diaFechamento: 25,
          diaPagamento: 5,
          responsavel: "escritorio_externo",
          responsavelNome: "Escritório Sintético",
        })
        .expect(200);
      expect(ok.body).toMatchObject({
        configurada: true,
        diaFechamento: 25,
        diaPagamento: 5,
      });
    });

    it("cria rubrica própria; código repetido e rubrica do sistema são recusados", async () => {
      const lista = await get("/v1/folha/rubricas", rhA).expect(200);
      const codigos = lista.body.map((r: { codigo: string }) => r.codigo);
      expect(codigos).toEqual(
        expect.arrayContaining(["SALARIO_BASE", "INSS", "IRRF", "FGTS"]),
      );
      await post("/v1/folha/rubricas", rhA)
        .send({
          codigo: "HORA_EXTRA",
          nome: "Horas extras",
          natureza: "provento",
        })
        .expect(201);
      const dup = await post("/v1/folha/rubricas", dpA)
        .send({ codigo: "hora_extra", nome: "Outra", natureza: "provento" })
        .expect(409);
      expect(dup.body.codigo).toBe("codigo_em_uso");
      const sistema = lista.body.find(
        (r: { codigo: string }) => r.codigo === "INSS",
      );
      const s = await patch(`/v1/folha/rubricas/${sistema.id}`, rhA)
        .send({ nome: "Outro" })
        .expect(409);
      expect(s.body.codigo).toBe("rubrica_do_sistema");
    });
  });

  describe("abertura (F1, F2, F3)", () => {
    it("abre com os elegíveis, salário do cadastro e desconto de Benefícios", async () => {
      const r = await post("/v1/folha/competencias", rhA)
        .send({ competencia: COMPETENCIA })
        .expect(201);
      expect(r.body.criada).toBe(true);
      folhaId = r.body.folhaId;
      const f = await detalhe(folhaId);
      expect(f.situacao).toBe("aberta");
      expect(f.pessoas.map((p) => p.vinculoId).sort()).toEqual(
        [p1.vinculoId, p2.vinculoId, estagiario.vinculoId].sort(),
      );
      expect(pessoaDe(f, p1.vinculoId).salarioBase).toBe(200000);
      expect(pessoaDe(f, p2.vinculoId).salarioBase).toBe(300000);
      const b = await get(
        `/v1/beneficios/${beneficioId}?competencia=${COMPETENCIA}`,
        rhA,
      ).expect(200);
      const desconto = b.body.pessoas.find(
        (x: { colaboradorId: string }) => x.colaboradorId === p2.id,
      ).desconto as number;
      expect(desconto).toBeGreaterThan(0);
      const t2 = pessoaDe(f, p2.vinculoId).totais;
      expect(t2).toEqual({
        proventos: 300000,
        descontos: desconto,
        informativos: 0,
        liquido: 300000 - desconto,
      });
      // A empresa B não entra.
      expect(f.pessoas).toHaveLength(3);
    });

    it("abrir de novo devolve a mesma folha; duas aberturas simultâneas, uma folha", async () => {
      const r = await post("/v1/folha/competencias", dpA)
        .send({ competencia: COMPETENCIA })
        .expect(201);
      expect(r.body).toEqual({ folhaId, criada: false });
      const anterior = mesAnterior(COMPETENCIA);
      const [x, y] = await Promise.all([
        post("/v1/folha/competencias", rhA).send({ competencia: anterior }),
        post("/v1/folha/competencias", dpA).send({ competencia: anterior }),
      ]);
      expect(x.status).toBe(201);
      expect(y.status).toBe(201);
      expect(x.body.folhaId).toBe(y.body.folhaId);
      expect([x.body.criada, y.body.criada].filter(Boolean)).toHaveLength(1);
    });

    it("competência inválida é recusada por campo", async () => {
      const r = await post("/v1/folha/competencias", rhA)
        .send({ competencia: "2026-13" })
        .expect(422);
      expect(r.body.camposDaFolha).toEqual([
        { campo: "competencia", motivo: "invalido" },
      ]);
    });

    it("a lista do ano mostra a folha e os meses não abertos", async () => {
      const r = await get(
        `/v1/folha/competencias?ano=${HOJE.slice(0, 4)}`,
        dpA,
      ).expect(200);
      expect(r.body).toHaveLength(12);
      const mes = r.body.find(
        (m: { competencia: string }) => m.competencia === COMPETENCIA,
      );
      expect(mes).toMatchObject({ folhaId, situacao: "aberta", pessoas: 3 });
    });
  });

  describe("isolamento entre empresas", () => {
    it("o RH de outra empresa não vê nem altera a folha", async () => {
      await get(`/v1/folha/${folhaId}`, rhB).expect(404);
      const v = (await detalhe(folhaId)).versao;
      await post(`/v1/folha/${folhaId}/sincronizar`, rhB)
        .send({ versao: v })
        .expect(404);
      const r = await get(
        `/v1/folha/competencias?ano=${HOJE.slice(0, 4)}`,
        rhB,
      ).expect(200);
      expect(
        r.body.every((m: { folhaId: string | null }) => m.folhaId === null),
      ).toBe(true);
    });
  });

  describe("lançamentos (F3, F4, F11)", () => {
    it("valor informado pela contabilidade, uma vez por pessoa", async () => {
      const f = await detalhe(folhaId);
      const rubricas = (await get("/v1/folha/rubricas", rhA).expect(200))
        .body as { id: string; codigo: string }[];
      const inss = rubricas.find((r) => r.codigo === "INSS")!;
      const p = pessoaDe(f, p1.vinculoId);
      await post(
        `/v1/folha/${folhaId}/pessoas/${p.folhaPessoaId}/lancamentos`,
        rhA,
      )
        .send({ rubricaId: inss.id, valor: "150.00", versao: f.versao })
        .expect(201);
      const dup = await post(
        `/v1/folha/${folhaId}/pessoas/${p.folhaPessoaId}/lancamentos`,
        rhA,
      )
        .send({ rubricaId: inss.id, valor: "1.00", versao: f.versao + 1 })
        .expect(409);
      expect(dup.body.codigo).toBe("ja_lancado");
      const salario = rubricas.find((r) => r.codigo === "SALARIO_BASE")!;
      const auto = await post(
        `/v1/folha/${folhaId}/pessoas/${p.folhaPessoaId}/lancamentos`,
        rhA,
      )
        .send({
          rubricaId: salario.id,
          valor: "1.00",
          versao: f.versao + 1,
          justificativa: "Salário que já existe",
        })
        .expect(409);
      expect(auto.body.codigo).toBe("ja_lancado");
      const previa = await get(
        `/v1/folha/${folhaId}/pessoas/${p.folhaPessoaId}`,
        dpA,
      ).expect(200);
      const l = previa.body.lancamentos.find(
        (x: { codigo: string }) => x.codigo === "INSS",
      );
      expect(l).toMatchObject({ origem: "contabilidade", centavos: 15000 });
      expect(previa.body.pessoa.totais).toEqual({
        proventos: 200000,
        descontos: 15000,
        informativos: 0,
        liquido: 185000,
      });
      expect(previa.body.memoria.join(" ")).toContain(
        "Líquido = proventos − descontos",
      );
      expect(previa.body.memoria.join(" ")).toContain("Prévia");
    });

    it("versão antiga é recusada (outra aba mudou a folha)", async () => {
      const f = await detalhe(folhaId);
      const r = await post(`/v1/folha/${folhaId}/sincronizar`, rhA)
        .send({ versao: f.versao - 1 })
        .expect(409);
      expect(r.body.codigo).toBe("folha_mudou");
    });

    it("datas e responsável só desta folha: confere o pagamento, o nome e a versão", async () => {
      const f = await detalhe(folhaId);
      const corpo = {
        dataFechamento: f.dataFechamento,
        dataPagamento: f.dataPagamento,
        responsavel: f.responsavel,
        responsavelNome: f.responsavelNome,
      };
      const url = `/v1/folha/${folhaId}/datas`;
      const ruim = await post(url, rhA)
        .send({
          versao: f.versao,
          dataFechamento: "2026-11-30",
          dataPagamento: "2026-11-20",
          responsavel: "software",
          responsavelNome: "  ",
        })
        .expect(422);
      expect(ruim.body.camposDaFolha).toEqual([
        { campo: "dataPagamento", motivo: "antes_do_fechamento" },
        { campo: "responsavelNome", motivo: "obrigatorio" },
      ]);
      await post(url, rhA)
        .send({ ...corpo, dataFechamento: "2026-02-31", versao: f.versao })
        .expect(422);
      await post(url, financeiroA)
        .send({ ...corpo, versao: f.versao })
        .expect(403);
      const antes = (await get("/v1/folha/configuracao", rhA).expect(200)).body;
      await post(url, dpA)
        .send({
          versao: f.versao,
          dataFechamento: "2026-11-24",
          dataPagamento: "2026-12-04",
          responsavel: "escritorio_externo",
          responsavelNome: "Escritório Sintético",
        })
        .expect(200);
      const depois = await detalhe(folhaId);
      expect(depois).toMatchObject({
        dataFechamento: "2026-11-24",
        dataPagamento: "2026-12-04",
        responsavel: "escritorio_externo",
        responsavelNome: "Escritório Sintético",
        totais: f.totais,
      });
      // A configuração da empresa não muda.
      expect(
        (await get("/v1/folha/configuracao", rhA).expect(200)).body,
      ).toEqual(antes);
      const velha = await post(url, rhA)
        .send({ ...corpo, versao: f.versao })
        .expect(409);
      expect(velha.body.codigo).toBe("folha_mudou");
      await post(url, rhA)
        .send({ ...corpo, versao: depois.versao })
        .expect(200);
    });

    it("ajustar salário do cadastro exige justificativa; o editado fica na sincronização", async () => {
      let f = await detalhe(folhaId);
      const p = pessoaDe(f, p1.vinculoId);
      const previa = await get(
        `/v1/folha/${folhaId}/pessoas/${p.folhaPessoaId}`,
        rhA,
      ).expect(200);
      const salario = previa.body.lancamentos.find(
        (x: { codigo: string }) => x.codigo === "SALARIO_BASE",
      );
      const sem = await patch(
        `/v1/folha/${folhaId}/lancamentos/${salario.id}`,
        rhA,
      )
        .send({ valor: "1000.00", versao: f.versao })
        .expect(422);
      expect(sem.body.camposDaFolha).toEqual([
        { campo: "justificativa", motivo: "obrigatorio" },
      ]);
      f = await detalhe(folhaId);
      await patch(`/v1/folha/${folhaId}/lancamentos/${salario.id}`, rhA)
        .send({
          valor: "1000.00",
          justificativa: "Admitido no meio do mês (sintético)",
          versao: f.versao,
        })
        .expect(204);
      f = await detalhe(folhaId);
      await post(`/v1/folha/${folhaId}/sincronizar`, dpA)
        .send({ versao: f.versao })
        .expect(200);
      const depois = await get(
        `/v1/folha/${folhaId}/pessoas/${p.folhaPessoaId}`,
        rhA,
      ).expect(200);
      const s = depois.body.lancamentos.find(
        (x: { codigo: string }) => x.codigo === "SALARIO_BASE",
      );
      expect(s).toMatchObject({ centavos: 100000, editadoManualmente: true });
      expect(s.historico.map((h: { acao: string }) => h.acao)).toEqual([
        "criado",
        "alterado",
      ]);
      expect(s.historico[1]).toMatchObject({
        valorAnterior: 200000,
        valorNovo: 100000,
      });
      expect(
        depois.body.pessoa.inconsistencias.map(
          (i: { codigo: string }) => i.codigo,
        ),
      ).toContain("editado_manualmente");
    });

    it("tirar e incluir a pessoa só nesta competência", async () => {
      let f = await detalhe(folhaId);
      const est = pessoaDe(f, estagiario.vinculoId);
      await post(
        `/v1/folha/${folhaId}/pessoas/${est.folhaPessoaId}/remover`,
        rhA,
      )
        .send({ versao: f.versao, motivo: "Teste sintético" })
        .expect(204);
      f = await detalhe(folhaId);
      expect(f.pessoas).toHaveLength(2);
      expect(f.fora).toContainEqual(
        expect.objectContaining({
          vinculoId: estagiario.vinculoId,
          motivo: "removida",
          podeIncluir: true,
          salario: expect.any(Number),
        }),
      );
      await post(`/v1/folha/${folhaId}/pessoas`, rhA)
        .send({ vinculoIds: [estagiario.vinculoId], versao: f.versao })
        .expect(201);
      f = await detalhe(folhaId);
      expect(f.pessoas).toHaveLength(3);
      const again = await post(`/v1/folha/${folhaId}/pessoas`, rhA)
        .send({ vinculoIds: [estagiario.vinculoId], versao: f.versao })
        .expect(409);
      expect(again.body.codigo).toBe("ja_na_folha");
    });
  });

  describe("conferência e fechamento (F6, F7)", () => {
    it("em conferência a folha fica só leitura; bloqueio e ciência no fechamento", async () => {
      let f = await detalhe(folhaId);
      const p = pessoaDe(f, p2.vinculoId);
      const rubricas = (await get("/v1/folha/rubricas", rhA).expect(200))
        .body as { id: string; codigo: string }[];
      // Um desconto maior que o salário: líquido negativo bloqueia.
      const desc = await post("/v1/folha/rubricas", rhA)
        .send({ codigo: "ADIANT", nome: "Adiantamento", natureza: "desconto" })
        .expect(201);
      const lanc = await post(
        `/v1/folha/${folhaId}/pessoas/${p.folhaPessoaId}/lancamentos`,
        rhA,
      )
        .send({ rubricaId: desc.body.id, valor: "9999.00", versao: f.versao })
        .expect(201);
      f = await detalhe(folhaId);
      expect(f.conferencia.resultado).toBe("bloqueado");
      await post(`/v1/folha/${folhaId}/enviar-para-conferencia`, dpA)
        .send({ versao: f.versao })
        .expect(200);
      f = await detalhe(folhaId);
      expect(f.situacao).toBe("em_conferencia");
      expect(f.permissoes.editar).toBe(false);
      const travada = await post(
        `/v1/folha/${folhaId}/pessoas/${p.folhaPessoaId}/lancamentos`,
        rhA,
      )
        .send({
          rubricaId: rubricas.find((r) => r.codigo === "IRRF")!.id,
          valor: "0",
          versao: f.versao,
        })
        .expect(409);
      expect(travada.body.codigo).toBe("folha_travada");
      const bloq = await post(`/v1/folha/${folhaId}/fechar`, rhA)
        .send({ versao: f.versao, cienteDosAlertas: true })
        .expect(409);
      expect(bloq.body.codigo).toBe("fechamento_bloqueado");
      await post(`/v1/folha/${folhaId}/devolver-para-ajustes`, rhA)
        .send({ versao: f.versao })
        .expect(200);
      f = await detalhe(folhaId);
      await del(
        `/v1/folha/${folhaId}/lancamentos/${lanc.body.lancamentoId}`,
        rhA,
      )
        .send({ versao: f.versao })
        .expect(204);
      f = await detalhe(folhaId);
      expect(f.conferencia.bloqueios).toBe(0);
      await post(`/v1/folha/${folhaId}/enviar-para-conferencia`, rhA)
        .send({ versao: f.versao })
        .expect(200);
      f = await detalhe(folhaId);
      const ciencia = await post(`/v1/folha/${folhaId}/fechar`, rhA)
        .send({ versao: f.versao })
        .expect(422);
      expect(ciencia.body.codigo).toBe("falta_ciencia");
      await post(`/v1/folha/${folhaId}/fechar`, dpA)
        .send({ versao: f.versao, cienteDosAlertas: true })
        .expect(200);
      f = await detalhe(folhaId);
      expect(f.situacao).toBe("fechada");
      expect(f.permissoes).toMatchObject({ editar: false, reabrir: true });
      const doMaster = await get(`/v1/folha/${folhaId}`, master).expect(200);
      expect(doMaster.body.permissoes).toMatchObject({
        editar: false,
        reabrir: true,
      });
      const s = await post(`/v1/folha/${folhaId}/sincronizar`, rhA)
        .send({ versao: f.versao })
        .expect(409);
      expect(s.body.codigo).toBe("folha_travada");
    });

    it("reabrir: só RH e com justificativa; fica no histórico", async () => {
      let f = await detalhe(folhaId);
      await post(`/v1/folha/${folhaId}/reabrir`, dpA)
        .send({
          versao: f.versao,
          justificativa: "Correção sintética de valor",
        })
        .expect(403);
      const sem = await post(`/v1/folha/${folhaId}/reabrir`, rhA)
        .send({ versao: f.versao, justificativa: "curta" })
        .expect(422);
      expect(sem.body.camposDaFolha).toEqual([
        { campo: "justificativa", motivo: "fora_do_limite" },
      ]);
      await post(`/v1/folha/${folhaId}/reabrir`, rhA)
        .send({
          versao: f.versao,
          justificativa: "Correção sintética de valor",
        })
        .expect(200);
      f = await detalhe(folhaId);
      expect(f).toMatchObject({ situacao: "aberta", reaberturas: 1 });
      const h = await get(`/v1/folha/${folhaId}/historico`, rhA).expect(200);
      expect(h.body.map((e: { tipo: string }) => e.tipo)).toEqual(
        expect.arrayContaining([
          "aberta",
          "enviada_para_conferencia",
          "devolvida_para_ajustes",
          "fechada",
          "reaberta",
        ]),
      );
      expect(h.body[0]).toMatchObject({
        tipo: "reaberta",
        justificativa: "Correção sintética de valor",
      });
    });
  });

  describe("holerites e trilha (F10)", () => {
    it("holerites da competência por pessoa (nenhum enviado ainda)", async () => {
      const r = await get(`/v1/folha/${folhaId}/holerites`, rhA).expect(200);
      expect(r.body.pessoas).toHaveLength(3);
      expect(r.body.holerites).toEqual([]);
    });

    it("a trilha leva só ids e etiquetas; consultas e mutações registradas", async () => {
      const eventos = await prisma.auditEvent.findMany({
        where: {
          action: {
            in: [
              "folha_aberta",
              "folha_consultada",
              "folha_lancamento_alterado",
              "folha_fechada",
              "folha_reaberta",
            ],
          },
        },
      });
      const acoes = new Set(eventos.map((e) => e.action));
      for (const a of [
        "folha_aberta",
        "folha_consultada",
        "folha_lancamento_alterado",
        "folha_fechada",
        "folha_reaberta",
      ]) {
        expect(acoes.has(a as never)).toBe(true);
      }
      const texto = JSON.stringify(eventos);
      for (const proibido of [
        "1000.00",
        "2000",
        "Correção sintética",
        "Pessoa Folha",
        "Escritório Sintético",
      ]) {
        expect(texto).not.toContain(proibido);
      }
      // A lista do ano consultada pelo RH da empresa B fica na empresa B; o
      // que toca a folha da empresa A fica só na empresa A.
      const daFolhaA = eventos.filter((e) => e.resourceId === folhaId);
      expect(daFolhaA.length).toBeGreaterThan(0);
      expect(daFolhaA.every((e) => e.companyId === empresaA)).toBe(true);
      expect(
        eventos.every(
          (e) => e.companyId === empresaA || e.companyId === empresaB,
        ),
      ).toBe(true);
    });
  });

  describe("paridade — lista do ano, primeira folha e base (entrega 1)", () => {
    const ANO_SEGUINTE = Number(HOJE.slice(0, 4)) + 1;
    const MARCO = `${ANO_SEGUINTE}-03`;
    const ABRIL = `${ANO_SEGUINTE}-04`;
    let marcoId: string;

    it("mês do pagamento explícito: seguinte até o dia 15; mesmo mês depois do fechamento", async () => {
      const r1 = await put("/v1/folha/configuracao", rhA)
        .send({
          diaFechamento: 25,
          diaPagamento: 20,
          pagamentoMesSeguinte: true,
        })
        .expect(422);
      expect(r1.body.camposDaFolha).toEqual([
        { campo: "diaPagamento", motivo: "fora_do_limite" },
      ]);
      const r2 = await put("/v1/folha/configuracao", rhA)
        .send({
          diaFechamento: 25,
          diaPagamento: 10,
          pagamentoMesSeguinte: false,
        })
        .expect(422);
      expect(r2.body.camposDaFolha).toEqual([
        { campo: "diaPagamento", motivo: "antes_do_fechamento" },
      ]);
      const ok = await put("/v1/folha/configuracao", rhA)
        .send({
          diaFechamento: 25,
          diaPagamento: 10,
          pagamentoMesSeguinte: true,
          responsavel: "equipe_interna",
        })
        .expect(200);
      expect(ok.body).toMatchObject({
        pagamentoMesSeguinte: true,
        diaPagamento: 10,
      });
      expect(ok.body.anosComFolha).toContain(Number(HOJE.slice(0, 4)));
    });

    it("lista do ano: datas pela configuração e alerta de pagamento depois do 5º dia útil", async () => {
      const r = await get(
        `/v1/folha/competencias?ano=${ANO_SEGUINTE}`,
        rhA,
      ).expect(200);
      const marco = r.body.find(
        (m: { competencia: string }) => m.competencia === MARCO,
      );
      expect(marco).toMatchObject({
        folhaId: null,
        dataFechamento: `${MARCO}-25`,
        dataPagamento: `${ABRIL}-10`,
        pagamentoForaDoPrazo: true,
      });
      // Base: a folha viva mais recente antes do mês (a do mês atual).
      expect(marco.baseFolhaId).toBe(folhaId);
    });

    it("prévia da primeira folha: quem entra e salários somados; o financeiro também lê", async () => {
      const r = await get(
        `/v1/folha/competencias/previa?competencia=${MARCO}`,
        financeiroA,
      ).expect(200);
      expect(r.body).toMatchObject({
        competencia: MARCO,
        pessoas: 3,
        salarios: 620000,
        semSalario: 0,
        folhaId: null,
      });
      expect(r.body.empresa).toEqual(expect.any(String));
      expect(r.body.nomes).toHaveLength(3);
      expect(r.body.nomes).toEqual(
        [...r.body.nomes].sort((a: string, b: string) =>
          a.localeCompare(b, "pt-BR"),
        ),
      );
      for (const x of r.body.fora)
        expect(Object.keys(x).sort()).toEqual(["motivo", "nome"]);
      await get("/v1/folha/competencias/previa?competencia=x", rhA).expect(422);
      // As datas digitadas (ainda não salvas) valem na prévia.
      const d = await get(
        `/v1/folha/competencias/previa?competencia=${MARCO}&diaFechamento=20&diaPagamento=5&pagamentoMesSeguinte=true`,
        rhA,
      ).expect(200);
      expect(d.body).toMatchObject({
        dataFechamento: `${MARCO}-20`,
        dataPagamento: `${ABRIL}-05`,
      });
    });

    it("mês seguinte pela base: copia o digitado, recalcula o cadastro e avança as datas", async () => {
      marcoId = (
        await post("/v1/folha/competencias", rhA)
          .send({ competencia: MARCO })
          .expect(201)
      ).body.folhaId;
      const f = await detalhe(marcoId);
      const rubricas = (await get("/v1/folha/rubricas", rhA).expect(200))
        .body as { id: string; codigo: string }[];
      const inss = rubricas.find((r) => r.codigo === "INSS")!;
      await post(
        `/v1/folha/${marcoId}/pessoas/${pessoaDe(f, p1.vinculoId).folhaPessoaId}/lancamentos`,
        rhA,
      )
        .send({ rubricaId: inss.id, valor: "150.00", versao: f.versao })
        .expect(201);
      // Base inválida (posterior ou de outra empresa) é recusada.
      const ruim = await post("/v1/folha/competencias", rhA)
        .send({ competencia: `${ANO_SEGUINTE}-02`, baseFolhaId: marcoId })
        .expect(422);
      expect(ruim.body.camposDaFolha).toEqual([
        { campo: "baseFolhaId", motivo: "invalido" },
      ]);
      const r = await post("/v1/folha/competencias", rhA)
        .send({ competencia: ABRIL, baseFolhaId: marcoId })
        .expect(201);
      const abril = await detalhe(r.body.folhaId);
      expect(abril.pessoas).toHaveLength(3);
      expect(pessoaDe(abril, p1.vinculoId).totais).toEqual({
        proventos: 200000,
        descontos: 15000,
        informativos: 0,
        liquido: 185000,
      });
      const ano = await get(
        `/v1/folha/competencias?ano=${ANO_SEGUINTE}`,
        rhA,
      ).expect(200);
      expect(
        ano.body.find((m: { competencia: string }) => m.competencia === ABRIL),
      ).toMatchObject({
        dataFechamento: `${ABRIL}-25`,
        dataPagamento: `${ANO_SEGUINTE}-05-10`,
      });
    });

    it("excluir: só quem edita, com a versão atual; a competência volta a não criada", async () => {
      const f = await detalhe(marcoId);
      expect(f.permissoes).toMatchObject({ excluir: true });
      const fin = await post(`/v1/folha/${marcoId}/excluir`, financeiroA).send({
        versao: f.versao,
      });
      expect([403, 404]).toContain(fin.status);
      await post(`/v1/folha/${marcoId}/excluir`, rhB)
        .send({ versao: f.versao })
        .expect(404);
      const velha = await post(`/v1/folha/${marcoId}/excluir`, rhA)
        .send({ versao: f.versao - 1 })
        .expect(409);
      expect(velha.body.codigo).toBe("folha_mudou");
      await post(`/v1/folha/${marcoId}/excluir`, dpA)
        .send({ versao: f.versao })
        .expect(200);
      await get(`/v1/folha/${marcoId}`, rhA).expect(404);
      const ano = await get(
        `/v1/folha/competencias?ano=${ANO_SEGUINTE}`,
        rhA,
      ).expect(200);
      expect(
        ano.body.find((m: { competencia: string }) => m.competencia === MARCO),
      ).toMatchObject({ folhaId: null, situacao: null });
      // Criar de novo gera outra folha.
      const nova = await post("/v1/folha/competencias", rhA)
        .send({ competencia: MARCO })
        .expect(201);
      expect(nova.body.criada).toBe(true);
      expect(nova.body.folhaId).not.toBe(marcoId);
      const trilha = await prisma.auditEvent.findMany({
        where: { action: "folha_excluida", resourceId: marcoId },
      });
      expect(trilha).toHaveLength(1);
      expect(trilha[0]!.companyId).toBe(empresaA);
      expect(JSON.stringify(trilha)).not.toContain("150");
    });

    it("folha fechada não se exclui (API e banco)", async () => {
      const abril = await prisma.folhaPagamento.findFirstOrThrow({
        where: {
          empresaId: empresaA,
          competencia: new Date(`${ABRIL}-01T00:00:00Z`),
          excluidaEm: null,
        },
      });
      // Preparo sintético: a folha de abril dada como fechada.
      await prisma.folhaPagamento.update({
        where: { id: abril.id },
        data: {
          situacao: "fechada",
          fechadaEm: new Date(),
          fechadaPorId: abril.abertaPorId,
          enviadaConferenciaEm: new Date(),
          enviadaConferenciaPorId: abril.abertaPorId,
        },
      });
      const f = await detalhe(abril.id);
      expect(f.permissoes).toMatchObject({ excluir: false });
      const r = await post(`/v1/folha/${abril.id}/excluir`, rhA)
        .send({ versao: f.versao })
        .expect(409);
      expect(r.body.codigo).toBe("folha_travada");
      await expect(
        prisma.folhaPagamento.update({
          where: { id: abril.id },
          data: { excluidaEm: new Date() },
        }),
      ).rejects.toThrow();
    });
  });

  describe("paridade — colunas da folha (entrega 2)", () => {
    const ANO_SEGUINTE = Number(HOJE.slice(0, 4)) + 1;
    const MARCO = `${ANO_SEGUINTE}-03`;
    type Coluna = {
      id: string;
      codigo: string;
      nome: string;
      grupo: string;
      origem: string;
      ativa: boolean;
      formato: string;
      ordem: number;
      incidencia: { inss: boolean; irrf: boolean; fgts: boolean };
      sugestao: { inss: boolean; irrf: boolean; fgts: boolean };
    };
    type Colunas = {
      versao: number;
      colunas: Coluna[];
      permissoes: { editar: boolean };
    };
    const colunas = async (cred: Credencial = rhA) =>
      (await get("/v1/folha/colunas", cred).expect(200)).body as Colunas;
    const doCodigo = (c: Colunas, codigo: string) =>
      c.colunas.find((x) => x.codigo === codigo)!;
    let marcoId: string;
    let premioId: string;
    const liquidoP1 = async () =>
      pessoaDe(await detalhe(marcoId), p1.vinculoId).totais.liquido;

    it("lista: grupos na ordem, padrão escondidas, origem e incidências; o financeiro só lê", async () => {
      const c = await colunas();
      expect(c.permissoes).toEqual({ editar: true });
      const grupos = c.colunas.map((x) => x.grupo);
      expect(grupos.indexOf("empresa")).toBeGreaterThan(
        grupos.lastIndexOf("descontos"),
      );
      expect(grupos.lastIndexOf("ganhos")).toBeLessThan(
        grupos.indexOf("adicionais"),
      );
      expect(doCodigo(c, "SALARIO_BASE")).toMatchObject({
        origem: "cadastro",
        ativa: true,
        incidencia: { inss: true, irrf: true, fgts: true },
      });
      expect(doCodigo(c, "INSS")).toMatchObject({ origem: "lei", ativa: true });
      expect(doCodigo(c, "BONUS")).toMatchObject({
        origem: "padrao",
        ativa: false,
        grupo: "adicionais",
      });
      expect(doCodigo(c, "HORAS_TRABALHADAS")).toMatchObject({
        formato: "quantidade",
        incidencia: { inss: false, irrf: false, fgts: false },
      });
      const fin = await colunas(financeiroA);
      expect(fin.permissoes).toEqual({ editar: false });
      const r = await post("/v1/folha/colunas", financeiroA).send({
        versao: c.versao,
        mudancas: [{ id: doCodigo(c, "BONUS").id, ativa: true }],
      });
      expect([403, 404]).toContain(r.status);
      // Outra empresa não vê nem mexe nas colunas da A.
      const b = await colunas(rhB);
      expect(b.colunas.map((x) => x.id)).not.toContain(doCodigo(c, "BONUS").id);
      await post("/v1/folha/colunas", rhB)
        .send({
          versao: b.versao,
          mudancas: [{ id: doCodigo(c, "BONUS").id, ativa: true }],
        })
        .expect(404);
    });

    it("regras: salário/INSS/IRRF sempre na folha, só do RH se exclui, desconto sem incidência, nome reservado, repetido e conflito", async () => {
      const c = await colunas();
      const tenta = (corpo: object) =>
        post("/v1/folha/colunas", rhA).send({ versao: c.versao, ...corpo });
      const codigo = async (corpo: object, status: number) =>
        (await tenta(corpo).expect(status)).body.codigo;
      expect(
        await codigo(
          { mudancas: [{ id: doCodigo(c, "INSS").id, ativa: false }] },
          422,
        ),
      ).toBe("coluna_sempre_na_folha");
      expect(await codigo({ excluir: [doCodigo(c, "BONUS").id] }, 422)).toBe(
        "coluna_nao_excluivel",
      );
      expect(
        await codigo(
          {
            mudancas: [{ id: doCodigo(c, "PENSAO").id, incideInss: true }],
          },
          422,
        ),
      ).toBe("coluna_sem_incidencia");
      expect(
        await codigo({ novas: [{ nome: "INSS", grupo: "descontos" }] }, 422),
      ).toBe("nome_reservado");
      expect(
        await codigo(
          {
            novas: [
              { nome: "Ajuda sintética", grupo: "ganhos" },
              { nome: "ajuda  sintetica", grupo: "ganhos" },
            ],
          },
          409,
        ),
      ).toBe("coluna_repetida");
      expect(
        await codigo(
          { novas: [{ nome: "Horas extras", grupo: "adicionais" }] },
          409,
        ),
      ).toBe("coluna_repetida");
      // Nada mudou com as recusas.
      expect((await colunas()).versao).toBe(c.versao);
      const old = await post("/v1/folha/colunas", rhA)
        .send({ versao: c.versao + 7, mudancas: [] })
        .expect(409);
      expect(old.body.codigo).toBe("colunas_mudaram");
    });

    it("nova coluna com mesmo valor para todos desta folha; sugestão pelo nome; trilha sem valores", async () => {
      marcoId = (
        await prisma.folhaPagamento.findFirstOrThrow({
          where: {
            empresaId: empresaA,
            competencia: new Date(`${MARCO}-01T00:00:00Z`),
            excluidaEm: null,
          },
        })
      ).id;
      const antes = await liquidoP1();
      const f = await detalhe(marcoId);
      const c = await colunas();
      const r = await post("/v1/folha/colunas", rhA)
        .send({
          versao: c.versao,
          novas: [
            {
              nome: "Prêmio sintético",
              grupo: "adicionais",
              valorParaTodos: 4321,
            },
          ],
          folha: { id: marcoId, versao: f.versao },
        })
        .expect(200);
      expect(r.body.versao).toBe(c.versao + 1);
      expect(r.body.aplicados).toBe(f.pessoas.length);
      const premio = (r.body as Colunas).colunas.find(
        (x) => x.nome === "Prêmio sintético",
      )!;
      premioId = premio.id;
      expect(premio).toMatchObject({
        codigo: "PREMIO_SINTETICO",
        origem: "rh",
        ativa: true,
        incidencia: { inss: false, irrf: true, fgts: false },
      });
      expect(await liquidoP1()).toBe(antes + 4321);
      const trilha = await prisma.auditEvent.findMany({
        where: { action: "folha_colunas_salvas", companyId: empresaA },
      });
      expect(trilha).toHaveLength(1);
      expect(JSON.stringify(trilha)).not.toContain("4321");
      expect(JSON.stringify(trilha)).not.toContain("43.21");
    });

    it("esconder tira dos totais e mostrar devolve; a folha fechada guarda o retrato", async () => {
      const comPremio = await liquidoP1();
      const muda = async (ativa: boolean) => {
        const c = await colunas();
        await post("/v1/folha/colunas", rhA)
          .send({ versao: c.versao, mudancas: [{ id: premioId, ativa }] })
          .expect(200);
      };
      await muda(false);
      expect(await liquidoP1()).toBe(comPremio - 4321);
      await muda(true);
      expect(await liquidoP1()).toBe(comPremio);
      // Preparo sintético: março fechado com o retrato das colunas de então.
      const m = await prisma.folhaPagamento.findUniqueOrThrow({
        where: { id: marcoId },
      });
      await prisma.folhaPagamento.update({
        where: { id: marcoId },
        data: {
          situacao: "fechada",
          fechadaEm: new Date(),
          fechadaPorId: m.abertaPorId,
          enviadaConferenciaEm: new Date(),
          enviadaConferenciaPorId: m.abertaPorId,
          colunasFora: [],
        },
      });
      await muda(false);
      expect(await liquidoP1()).toBe(comPremio);
      // Reabrir volta às colunas de hoje.
      const f = await detalhe(marcoId);
      await post(`/v1/folha/${marcoId}/reabrir`, rhA)
        .send({
          versao: f.versao,
          justificativa: "Correção sintética de colunas",
        })
        .expect(200);
      expect(await liquidoP1()).toBe(comPremio - 4321);
      await muda(true);
    });

    it("excluir guarda os valores; recriar com o mesmo nome traz de volta; excluída não recebe lançamento", async () => {
      const comPremio = await liquidoP1();
      let c = await colunas();
      await post("/v1/folha/colunas", rhA)
        .send({ versao: c.versao, excluir: [premioId] })
        .expect(200);
      c = await colunas();
      expect(c.colunas.map((x) => x.id)).not.toContain(premioId);
      expect(await liquidoP1()).toBe(comPremio - 4321);
      const f = await detalhe(marcoId);
      const l = await post(
        `/v1/folha/${marcoId}/pessoas/${pessoaDe(f, p1.vinculoId).folhaPessoaId}/lancamentos`,
        rhA,
      )
        .send({ rubricaId: premioId, valor: "10.00", versao: f.versao })
        .expect(422);
      expect(l.body.camposDaFolha).toEqual([
        { campo: "rubricaId", motivo: "indisponivel" },
      ]);
      const outro = await post("/v1/folha/colunas", rhA)
        .send({
          versao: c.versao,
          novas: [{ nome: "Prêmio sintético", grupo: "descontos" }],
        })
        .expect(200);
      // O mesmo nome em outro grupo é outra coluna, com outro código.
      const noOutro = outro.body.colunas.find(
        (x: { nome: string }) => x.nome === "Prêmio sintético",
      );
      expect(noOutro).toMatchObject({ grupo: "descontos" });
      expect(noOutro.id).not.toBe(premioId);
      c = await colunas();
      const r = await post("/v1/folha/colunas", rhA)
        .send({
          versao: c.versao,
          excluir: [noOutro.id],
          novas: [{ nome: "premio sintetico", grupo: "adicionais" }],
        })
        .expect(200);
      expect(
        (r.body as Colunas).colunas.find((x) => x.id === premioId),
      ).toBeDefined();
      expect(await liquidoP1()).toBe(comPremio);
      // Banco: coluna do sistema não se exclui.
      const bonus = doCodigo(c, "BONUS");
      await expect(
        prisma.folhaRubrica.update({
          where: { id: bonus.id },
          data: { excluidaEm: new Date() },
        }),
      ).rejects.toThrow();
    });

    it("a coluna nova nasce na posição pedida e pode nascer escondida", async () => {
      const antes = await liquidoP1();
      let c = await colunas();
      const grupo = (l: Colunas) =>
        l.colunas
          .filter((x) => (x as { grupo?: string }).grupo === "adicionais")
          .sort(
            (a, b) =>
              (a as unknown as { ordem: number }).ordem -
              (b as unknown as { ordem: number }).ordem,
          )
          .map((x) => x.id);
      const eram = grupo(c);
      const nova = {
        nome: "Verba escondida",
        grupo: "adicionais",
        ordem: 2,
        ativa: false,
      };
      for (const errada of [{ ordem: 0 }, { ativa: "sim" }])
        await post("/v1/folha/colunas", rhA)
          .send({ versao: c.versao, novas: [{ ...nova, ...errada }] })
          .expect(422);
      const f = await detalhe(marcoId);
      const r = await post("/v1/folha/colunas", rhA)
        .send({
          versao: c.versao,
          // Como a tela manda: as de baixo descem uma posição.
          mudancas: eram.slice(1).map((id, i) => ({ id, ordem: i + 3 })),
          novas: [{ ...nova, valorParaTodos: 777 }],
          folha: { id: marcoId, versao: f.versao },
        })
        .expect(200);
      c = r.body as Colunas;
      const criada = c.colunas.find((x) => x.nome === nova.nome)!;
      expect(criada).toMatchObject({ ativa: false });
      expect(grupo(c)).toEqual([eram[0], criada.id, ...eram.slice(1)]);
      // Escondida não conta nos totais.
      expect(await liquidoP1()).toBe(antes);
      await post("/v1/folha/colunas", rhA)
        .send({ versao: c.versao, excluir: [criada.id] })
        .expect(200);
    });
  });

  describe("paridade — planilha (entrega 3)", () => {
    const ANO_SEGUINTE = Number(HOJE.slice(0, 4)) + 1;
    type Celula = {
      centavos: number;
      quantos: number;
      origem: string | null;
      editavel: boolean;
      bloqueio: string | null;
      por: string | null;
    };
    type Linha = {
      folhaPessoaId: string;
      colaboradorId: string;
      totais: { liquido: number };
      celulas: Record<string, Celula>;
    };
    type Planilha = {
      versao: number;
      permissoes: { editar: boolean };
      colunas: { id: string; codigo: string }[];
      linhas: Linha[];
    };
    let marcoId: string;
    let pl: Planilha;
    const col = (codigo: string) =>
      pl.colunas.find((c) => c.codigo === codigo)!;
    const linhaDe = (p: Planilha, colaboradorId: string) =>
      p.linhas.find((l) => l.colaboradorId === colaboradorId)!;
    const ler = async (cred: Credencial = rhA) =>
      (await get(`/v1/folha/${marcoId}/planilha`, cred).expect(200))
        .body as Planilha;
    const gravar = (corpo: object, cred: Credencial = rhA) =>
      post(`/v1/folha/${marcoId}/celulas`, cred).send(corpo);

    it("planilha: colunas visíveis e células com origem e bloqueio; o financeiro só lê", async () => {
      marcoId = (
        await prisma.folhaPagamento.findFirstOrThrow({
          where: {
            empresaId: empresaA,
            competencia: new Date(`${ANO_SEGUINTE}-03-01T00:00:00Z`),
            excluidaEm: null,
          },
        })
      ).id;
      pl = await ler();
      expect(pl.permissoes).toEqual({ editar: true });
      const codigos = pl.colunas.map((c) => c.codigo);
      expect(codigos).toEqual(
        expect.arrayContaining(["SALARIO_BASE", "HORAS_EXTRAS", "INSS"]),
      );
      expect(codigos).not.toContain("BONUS");
      const l = linhaDe(pl, p1.id);
      expect(l.celulas[col("SALARIO_BASE").id]).toMatchObject({
        editavel: false,
        bloqueio: "automatica",
      });
      expect(l.celulas[col("HORAS_EXTRAS").id]).toMatchObject({
        centavos: 0,
        quantos: 0,
        editavel: true,
      });
      const fin = await ler(financeiroA);
      expect(fin.permissoes).toEqual({ editar: false });
      expect(linhaDe(fin, p1.id).celulas[col("HORAS_EXTRAS").id]).toMatchObject(
        { editavel: false, bloqueio: "somente_leitura" },
      );
      await get(`/v1/folha/${marcoId}/planilha`, rhB).expect(404);
    });

    it("grava uma célula: totais da linha voltam; quem digitou fica; trilha sem valores", async () => {
      const he = col("HORAS_EXTRAS").id;
      const antes = linhaDe(pl, p1.id);
      const r = await gravar({
        celulas: [
          {
            folhaPessoaId: antes.folhaPessoaId,
            rubricaId: he,
            de: 0,
            para: 12345,
          },
        ],
      }).expect(200);
      expect(r.body).toMatchObject({ ok: true, gravadas: 1, conflitos: [] });
      expect(r.body.linhas).toHaveLength(1);
      expect(r.body.linhas[0].totais.liquido).toBe(
        antes.totais.liquido + 12345,
      );
      expect(r.body.linhas[0].celulas[he]).toMatchObject({
        centavos: 12345,
        quantos: 1,
        origem: "manual",
      });
      expect(r.body.linhas[0].celulas[he].por).not.toBeNull();
      const l = await prisma.folhaLancamento.findFirstOrThrow({
        where: {
          folhaPessoaId: antes.folhaPessoaId,
          rubricaId: he,
          removidoEm: null,
        },
      });
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: l.id },
      });
      expect(trilha.map((t) => t.action)).toEqual([
        "folha_lancamento_registrado",
      ]);
      expect(JSON.stringify(trilha)).not.toContain("123.45");
    });

    it("conflito por célula: essa não grava; gravar por cima; zero tira o lançamento", async () => {
      const he = col("HORAS_EXTRAS").id;
      const fp = linhaDe(pl, p1.id).folhaPessoaId;
      const c = await gravar({
        celulas: [{ folhaPessoaId: fp, rubricaId: he, de: 0, para: 500 }],
      }).expect(200);
      expect(c.body).toMatchObject({
        ok: false,
        gravadas: 0,
        conflitos: [
          { folhaPessoaId: fp, rubricaId: he, motivo: "mudou", atual: 12345 },
        ],
      });
      expect(linhaDe(await ler(), p1.id).celulas[he]!.centavos).toBe(12345);
      await gravar({
        celulas: [{ folhaPessoaId: fp, rubricaId: he, de: 0, para: 500 }],
        forcar: true,
      }).expect(200);
      expect(linhaDe(await ler(), p1.id).celulas[he]!.centavos).toBe(500);
      await gravar({
        celulas: [{ folhaPessoaId: fp, rubricaId: he, de: 500, para: 0 }],
      }).expect(200);
      expect(linhaDe(await ler(), p1.id).celulas[he]).toMatchObject({
        centavos: 0,
        quantos: 0,
      });
    });

    it("INSS digitado vira valor da contabilidade; salário e valor inválido são recusados", async () => {
      const inss = col("INSS").id;
      const l2 = linhaDe(pl, p2.id);
      const de = l2.celulas[inss]!.centavos;
      const r = await gravar({
        celulas: [
          { folhaPessoaId: l2.folhaPessoaId, rubricaId: inss, de, para: 9876 },
        ],
      }).expect(200);
      expect(de).toBe(0);
      expect(r.body.linhas[0].celulas[inss].origem).toBe("contabilidade");
      const s = await gravar({
        celulas: [
          {
            folhaPessoaId: l2.folhaPessoaId,
            rubricaId: col("SALARIO_BASE").id,
            de: l2.celulas[col("SALARIO_BASE").id]!.centavos,
            para: 1,
          },
        ],
      }).expect(200);
      expect(s.body).toMatchObject({
        ok: false,
        gravadas: 0,
        conflitos: [{ motivo: "bloqueada" }],
      });
      await gravar({
        celulas: [
          {
            folhaPessoaId: l2.folhaPessoaId,
            rubricaId: inss,
            de: 9876,
            para: -1,
          },
        ],
      }).expect(422);
    });

    it("permissões e folha fechada", async () => {
      const he = col("HORAS_EXTRAS").id;
      const fp = linhaDe(pl, p1.id).folhaPessoaId;
      const fin = await gravar(
        { celulas: [{ folhaPessoaId: fp, rubricaId: he, de: 0, para: 1 }] },
        financeiroA,
      );
      expect([403, 404]).toContain(fin.status);
      await gravar(
        { celulas: [{ folhaPessoaId: fp, rubricaId: he, de: 0, para: 1 }] },
        rhB,
      ).expect(404);
      const abril = await prisma.folhaPagamento.findFirstOrThrow({
        where: {
          empresaId: empresaA,
          competencia: new Date(`${ANO_SEGUINTE}-04-01T00:00:00Z`),
          excluidaEm: null,
        },
      });
      expect(abril.situacao).toBe("fechada");
      const r = await post(`/v1/folha/${abril.id}/celulas`, rhA)
        .send({
          celulas: [{ folhaPessoaId: fp, rubricaId: he, de: 0, para: 1 }],
        })
        .expect(409);
      expect(r.body.codigo).toBe("folha_travada");
    });
  });

  describe("paridade — cálculo de INSS e IRRF (entrega 4)", () => {
    // Folha de 2026: a tabela oficial; a de 2027 é prevista (T262).
    const JUNHO = "2026-06";
    type Item = {
      rubricaId: string;
      calculado: number;
      lancado: number | null;
      origem: string | null;
      estado: string;
      memoria: string[];
    };
    type ComCalculo = Pessoa & {
      calculo: { inss: Item | null; irrf: Item | null; semTabela: string[] };
    };
    let junhoId: string;
    let novato: { id: string; vinculoId: string };
    let alto: { id: string; vinculoId: string };
    const pessoa = (f: Folha, vinculoId: string) =>
      pessoaDe(f, vinculoId) as ComCalculo;
    const calcular = (corpo: object, cred: Credencial = rhA) =>
      post(`/v1/folha/${junhoId}/calcular`, cred).send(corpo);

    it("salário proporcional da admissão e cálculo de conferência por vínculo", async () => {
      novato = await admitir(empresaA, rhA, "3000.00", "clt", "2026-06-16");
      alto = await admitir(empresaA, rhA, "6000.00");
      junhoId = (
        await post("/v1/folha/competencias", rhA)
          .send({ competencia: JUNHO })
          .expect(201)
      ).body.folhaId;
      const f = await detalhe(junhoId);
      expect(pessoa(f, novato.vinculoId).salarioBase).toBe(150000);
      const prev = await get(
        `/v1/folha/${junhoId}/pessoas/${pessoa(f, novato.vinculoId).folhaPessoaId}`,
        rhA,
      ).expect(200);
      expect(JSON.stringify(prev.body)).toContain(
        "proporcional à admissão em 16/06",
      );
      expect(pessoa(f, p1.vinculoId).calculo.inss).toMatchObject({
        calculado: 15569,
        estado: "vazio",
        lancado: null,
      });
      expect(pessoa(f, alto.vinculoId).calculo.irrf).toMatchObject({
        calculado: 38510,
      });
      const est = pessoa(f, estagiario.vinculoId).calculo;
      expect(est.inss).toBeNull();
      expect(est.irrf).toMatchObject({ calculado: 0 });
      expect(pessoa(f, p1.vinculoId).calculo.inss!.memoria.at(-1)).toBe(
        "Cálculo de conferência do Evolli. O valor oficial é o da contabilidade.",
      );
    });

    it("calcular grava onde não há valor; o digitado fica e a divergência vira alerta", async () => {
      let f = await detalhe(junhoId);
      const a = pessoa(f, alto.vinculoId);
      await post(`/v1/folha/${junhoId}/celulas`, rhA)
        .send({
          celulas: [
            {
              folhaPessoaId: a.folhaPessoaId,
              rubricaId: a.calculo.inss!.rubricaId,
              de: 0,
              para: 50000,
            },
          ],
        })
        .expect(200);
      f = await detalhe(junhoId);
      const r = await calcular({ versao: f.versao }).expect(200);
      expect(r.body).toMatchObject({
        mantidos: 1,
        divergentes: 1,
        semTabela: false,
      });
      expect(r.body.calculados).toBeGreaterThan(0);
      f = await detalhe(junhoId);
      const depois = pessoa(f, alto.vinculoId);
      expect(depois.calculo.inss).toMatchObject({
        estado: "divergente",
        lancado: 50000,
        calculado: 64151,
        origem: "contabilidade",
      });
      expect(depois.inconsistencias.map((i) => i.codigo)).toContain(
        "encargo_divergente",
      );
      expect(depois.calculo.irrf!.estado).toBe("calculado");
      expect(depois.calculo.irrf!.memoria.join(" ")).toContain(
        "(o valor lançado)",
      );
      expect(pessoa(f, p1.vinculoId).calculo.inss).toMatchObject({
        estado: "calculado",
        lancado: 15569,
        origem: "calculo",
      });
      expect(pessoa(f, estagiario.vinculoId).calculo.irrf).toMatchObject({
        estado: "calculado",
        lancado: 0,
      });
    });

    it("usar o cálculo troca o digitado a pedido, e o IRRF acompanha", async () => {
      let f = await detalhe(junhoId);
      const a = pessoa(f, alto.vinculoId);
      await calcular({
        versao: f.versao,
        usar: [
          {
            folhaPessoaId: a.folhaPessoaId,
            rubricaId: a.calculo.inss!.rubricaId,
          },
        ],
      }).expect(200);
      f = await detalhe(junhoId);
      const b = pessoa(f, alto.vinculoId);
      expect(b.calculo.inss).toMatchObject({
        estado: "calculado",
        lancado: 64151,
      });
      expect(b.calculo.irrf).toMatchObject({
        estado: "calculado",
        lancado: 38510,
      });
      expect(b.inconsistencias.map((i) => i.codigo)).not.toContain(
        "calculo_desatualizado",
      );
      const h = await prisma.folhaLancamentoHistorico.findFirstOrThrow({
        where: { folhaId: junhoId, valorNovo: new Prisma.Decimal("641.51") },
      });
      expect(h.justificativa).toBe(
        "Trocado pelo cálculo de conferência a pedido.",
      );
    });

    it("planilha mostra o cálculo; digitar por cima do calculado vira informado", async () => {
      const pl = (await get(`/v1/folha/${junhoId}/planilha`, rhA).expect(200))
        .body as {
        linhas: {
          colaboradorId: string;
          folhaPessoaId: string;
          celulas: Record<string, Record<string, unknown>>;
        }[];
      };
      const f = await detalhe(junhoId);
      const inss = pessoa(f, p1.vinculoId).calculo.inss!.rubricaId;
      const l = pl.linhas.find((x) => x.colaboradorId === p1.id)!;
      expect(l.celulas[inss]).toMatchObject({
        centavos: 15569,
        calculado: 15569,
        origem: "calculo",
        divergente: false,
        editavel: true,
      });
      const r = await post(`/v1/folha/${junhoId}/celulas`, rhA)
        .send({
          celulas: [
            {
              folhaPessoaId: l.folhaPessoaId,
              rubricaId: inss,
              de: 15569,
              para: 20000,
            },
          ],
        })
        .expect(200);
      expect(r.body.linhas[0].celulas[inss]).toMatchObject({
        origem: "contabilidade",
        divergente: true,
      });
    });

    it("permissões, versão, folha fechada e ano sem a tabela oficial do INSS", async () => {
      const f = await detalhe(junhoId);
      const fin = await calcular({ versao: f.versao }, financeiroA);
      expect([403, 404]).toContain(fin.status);
      await calcular({ versao: f.versao }, rhB).expect(404);
      const velho = await calcular({ versao: f.versao - 1 }).expect(409);
      expect(velho.body.codigo).toBe("folha_mudou");
      const ANO_SEGUINTE = Number(HOJE.slice(0, 4)) + 1;
      const abril = await prisma.folhaPagamento.findFirstOrThrow({
        where: {
          empresaId: empresaA,
          competencia: new Date(`${ANO_SEGUINTE}-04-01T00:00:00Z`),
          excluidaEm: null,
        },
      });
      const fechada = await post(`/v1/folha/${abril.id}/calcular`, rhA)
        .send({ versao: abril.versao })
        .expect(409);
      expect(fechada.body.codigo).toBe("folha_travada");
      const marco = await prisma.folhaPagamento.findFirstOrThrow({
        where: {
          empresaId: empresaA,
          competencia: new Date(`${ANO_SEGUINTE}-03-01T00:00:00Z`),
          excluidaEm: null,
        },
      });
      const m = await detalhe(marco.id);
      const c = pessoa(m, p1.vinculoId).calculo as ComCalculo["calculo"] & {
        tabelaPrevista: boolean;
      };
      const tabela = tabelaDoInss(`${ANO_SEGUINTE}-03`);
      expect(c.tabelaPrevista).toBe(tabela?.prevista === true);
      if (tabela) {
        // T262 — calcula pela prevista, e a memória diz que é previsão.
        expect(c.semTabela).toEqual([]);
        expect(c.inss!.memoria.join(" ")).toContain(
          `Tabela ${tabela.prevista ? "prevista " : ""}de ${ANO_SEGUINTE}`,
        );
        expect(c.irrf).not.toBeNull();
      } else {
        expect(c.inss).toBeNull();
        // Sem o INSS não há base certa para o IRRF.
        expect(c.semTabela).toEqual(["inss", "irrf"]);
        expect(c.irrf).toBeNull();
      }
    });
  });

  describe("paridade — tela da pessoa (entrega 5)", () => {
    const folhaDe = (competencia: string) =>
      prisma.folhaPagamento.findFirstOrThrow({
        where: {
          empresaId: empresaA,
          competencia: new Date(`${competencia}-01T00:00:00Z`),
          excluidaEm: null,
        },
      });
    const fpDe = async (folha: string, vinculoId: string) =>
      (
        await prisma.folhaPessoa.findFirstOrThrow({
          where: { folhaId: folha, vinculoId, removidaEm: null },
        })
      ).id;
    type Previa = {
      colunas: { id: string; codigo: string; grupo: string }[];
      celulas: Record<string, { centavos: number; calculado?: number | null }>;
      comparacao: { folhaId: string; competencia: string } | null;
      ultimosMeses: { folhaId: string; competencia: string }[];
      lista: { folhaPessoaId: string; alerta: string | null }[];
      salarioCadastro: number | null;
      proporcional: Record<string, number> | null;
      observacao: string | null;
    };

    it("células, proporcional, lista com alerta e últimos meses", async () => {
      const junho = await folhaDe("2026-06");
      const pessoas = await prisma.folhaPessoa.findMany({
        where: { folhaId: junho.id, removidaEm: null },
        include: { vinculo: { select: { dataAdmissao: true } } },
      });
      const novato = pessoas.find(
        (x) =>
          x.vinculo.dataAdmissao?.toISOString().slice(0, 10) === "2026-06-16",
      )!;
      const r = (
        await get(`/v1/folha/${junho.id}/pessoas/${novato.id}`, rhA).expect(200)
      ).body as Previa;
      expect(r.proporcional).toEqual({
        dia: 16,
        dias: 15,
        cheio: 300000,
        sugerido: 150000,
      });
      expect(r.salarioCadastro).toBe(300000);
      const salario = r.colunas.find((c) => c.codigo === "SALARIO_BASE")!;
      expect(r.celulas[salario.id]!.centavos).toBe(150000);
      const inss = r.colunas.find((c) => c.codigo === "INSS")!;
      expect(r.celulas[inss.id]!.calculado).toBe(11250);
      expect(r.lista).toHaveLength(pessoas.length);
      const fp1 = await fpDe(junho.id, p1.vinculoId);
      expect(r.lista.find((x) => x.folhaPessoaId === fp1)!.alerta).toBe(
        "divergente",
      );
      expect(r.ultimosMeses[0]!.folhaId).toBe(junho.id);
      expect(r.observacao).toBeNull();

      const atual = await folhaDe(COMPETENCIA);
      const d = (
        await get(
          `/v1/folha/${atual.id}/pessoas/${await fpDe(atual.id, p1.vinculoId)}`,
          financeiroA,
        ).expect(200)
      ).body as Previa;
      expect(d.ultimosMeses[0]!.folhaId).toBe(atual.id);
      expect(d.ultimosMeses.map((m) => m.folhaId)).toContain(junho.id);
      expect(d.ultimosMeses.length).toBeLessThanOrEqual(5);
      expect(d.comparacao!.folhaId).toBe(d.ultimosMeses[1]!.folhaId);
      expect(d.proporcional).toBeNull();
    });

    it("observação para a contabilidade: grava, limita, trilha sem texto", async () => {
      const junho = await folhaDe("2026-06");
      const fp = await fpDe(junho.id, p2.vinculoId);
      const rota = `/v1/folha/${junho.id}/pessoas/${fp}/observacao`;
      const texto = "Conferir adiantamento sintético de teste.";
      const r = await post(rota, rhA).send({ texto }).expect(200);
      expect(r.body.observacao).toBe(texto);
      const g = await get(`/v1/folha/${junho.id}/pessoas/${fp}`, dpA).expect(
        200,
      );
      expect(g.body.observacao).toBe(texto);
      await post(rota, rhA)
        .send({ texto: "x".repeat(1001) })
        .expect(422);
      expect([403, 404]).toContain(
        (await post(rota, financeiroA).send({ texto: "a" })).status,
      );
      await post(rota, rhB).send({ texto: "a" }).expect(404);
      const trilha = await prisma.auditEvent.findMany({
        where: {
          action: "folha_pessoa_observacao_alterada",
          resourceId: fp,
        },
      });
      expect(trilha).toHaveLength(1);
      expect(JSON.stringify(trilha)).not.toContain("adiantamento");
      await post(rota, dpA).send({ texto: "  " }).expect(200);
      expect(
        (await get(`/v1/folha/${junho.id}/pessoas/${fp}`, rhA)).body.observacao,
      ).toBeNull();
      const ANO_SEGUINTE = Number(HOJE.slice(0, 4)) + 1;
      const abril = await folhaDe(`${ANO_SEGUINTE}-04`);
      const fpAbril = await fpDe(abril.id, p1.vinculoId);
      const fechada = await post(
        `/v1/folha/${abril.id}/pessoas/${fpAbril}/observacao`,
        rhA,
      )
        .send({ texto: "a" })
        .expect(409);
      expect(fechada.body.codigo).toBe("folha_travada");
    });

    it("PDF da prévia: conferência, leitura pelo financeiro, outra empresa não", async () => {
      const junho = await folhaDe("2026-06");
      const fp = await fpDe(junho.id, p1.vinculoId);
      const baixar = (cred: Credencial) =>
        agent()
          .get(`/v1/folha/${junho.id}/pessoas/${fp}/pdf`)
          .set("Cookie", cred.cookie)
          .buffer(true)
          .parse((res, cb) => {
            const partes: Buffer[] = [];
            res.on("data", (c: Buffer) => partes.push(c));
            res.on("end", () => cb(null, Buffer.concat(partes)));
          });
      const r = await baixar(financeiroA).expect(200);
      expect(r.headers["content-type"]).toBe("application/pdf");
      expect(r.headers["cache-control"]).toContain("no-store");
      expect((r.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
      expect(r.headers["content-disposition"]).toContain("previa-2026-06");
      expect((await baixar(rhB)).status).toBe(404);
    });

    it("resumo para a contabilidade: PDF, trilha, financeiro lê; outra empresa e gestor não", async () => {
      const junho = await folhaDe("2026-06");
      const antes = await prisma.auditEvent.count({
        where: { resourceId: junho.id, action: "folha_consultada" },
      });
      const baixar = (cred: Credencial) =>
        agent()
          .get(`/v1/folha/${junho.id}/resumo/pdf`)
          .set("Cookie", cred.cookie)
          .buffer(true)
          .parse((res, cb) => {
            const partes: Buffer[] = [];
            res.on("data", (c: Buffer) => partes.push(c));
            res.on("end", () => cb(null, Buffer.concat(partes)));
          });
      const r = await baixar(financeiroA).expect(200);
      expect(r.headers["content-type"]).toBe("application/pdf");
      expect(r.headers["cache-control"]).toContain("no-store");
      expect(r.headers["content-disposition"]).toContain(
        "resumo-da-folha-2026-06.pdf",
      );
      expect((r.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
      expect(
        await prisma.auditEvent.count({
          where: { resourceId: junho.id, action: "folha_consultada" },
        }),
      ).toBe(antes + 1);
      expect((await baixar(rhB)).status).toBe(404);
      expect([403, 404]).toContain((await baixar(gestorA)).status);
      const pl = await get(`/v1/folha/${junho.id}/planilha`, financeiroA);
      expect(typeof pl.body.empresa).toBe("string");
    });
  });

  describe("paridade — faltas e DSR", () => {
    // Agosto de 2026: sem feriado nacional; 03/08 é segunda-feira.
    type Com = Pessoa & {
      ocorrencias: { ausenciaId: string; desconto: string | null }[];
      calculo: { inss: { lancado: number; estado: string } | null };
    };
    type Lanc = { id: string; centavos: number; memoria: string };
    let agostoId: string;
    let faltoso: { id: string; vinculoId: string };
    let faltaId: string;
    const codigosDe = (p: Com) => p.inconsistencias.map((i) => i.codigo);
    const registrar = (corpo: object) =>
      post("/v1/ausencias", rhA).send({
        colaboradorId: faltoso.id,
        tipo: "falta_sem_justificativa",
        aprovada: true,
        ...corpo,
      });
    const agora = async () => {
      const f = await detalhe(agostoId);
      return { f, p: pessoaDe(f, faltoso.vinculoId) as Com };
    };
    const atualizar = async () =>
      (
        await post(`/v1/folha/${agostoId}/sincronizar`, rhA)
          .send({ versao: (await agora()).f.versao })
          .expect(200)
      ).body as { mudancas: number };
    const lancado = async (codigo: string): Promise<Lanc | null> => {
      const l = await prisma.folhaLancamento.findFirst({
        where: {
          folhaId: agostoId,
          removidoEm: null,
          pessoa: { vinculoId: faltoso.vinculoId },
          rubrica: { codigo },
        },
      });
      return l
        ? {
            id: l.id,
            centavos: Math.round(Number(l.valor) * 100),
            memoria: l.memoria,
          }
        : null;
    };

    it("falta registrada depois da folha: alerta e, ao atualizar, desconto, DSR e INSS refeito", async () => {
      faltoso = await admitir(empresaA, rhA, "3000.00");
      agostoId = (
        await post("/v1/folha/competencias", rhA)
          .send({ competencia: "2026-08" })
          .expect(201)
      ).body.folhaId;
      const inicial = await agora();
      await post(`/v1/folha/${agostoId}/calcular`, rhA)
        .send({ versao: inicial.f.versao })
        .expect(200);
      let { p } = await agora();
      expect(p.calculo.inss!.lancado).toBe(24860);
      expect(codigosDe(p)).not.toContain("faltas_desatualizadas");

      const r = await registrar({
        inicio: "2026-08-05",
        fim: "2026-08-05",
      }).expect(201);
      faltaId = r.body.id;
      expect(r.body.desconto).toEqual({ naFolha: true, dsr: true });
      ({ p } = await agora());
      expect(p.ocorrencias).toEqual([
        expect.objectContaining({ ausenciaId: faltaId, desconto: "pendente" }),
      ]);
      expect(codigosDe(p)).toContain("faltas_desatualizadas");
      expect(codigosDe(p)).not.toContain("ausencia_no_mes");

      expect((await atualizar()).mudancas).toBe(2);
      expect(await lancado("AUSENCIA_FALTAS")).toMatchObject({
        centavos: 10000,
        memoria:
          "Falta sem justificativa em 05/08: R$ 3.000,00 ÷ 30 × 1 dia = R$ 100,00.",
      });
      expect(await lancado("AUSENCIA_DSR")).toMatchObject({ centavos: 10000 });
      ({ p } = await agora());
      expect(p.ocorrencias[0]!.desconto).toBe("na_folha");
      expect(codigosDe(p)).not.toContain("faltas_desatualizadas");
      // Base 3.000 − 200: o INSS calculado acompanhou.
      expect(p.calculo.inss).toMatchObject({
        lancado: 22769,
        estado: "calculado",
      });
      expect(p.totais.descontos).toBeGreaterThanOrEqual(20000 + 22769);
      // O IRRF segue isento, mas a memória mostra a base nova.
      expect((await lancado("IRRF"))!.memoria).toContain("menos faltas e DSR");
      expect((await atualizar()).mudancas).toBe(0);
    });

    it("as colunas aparecem sozinhas, vêm bloqueadas na planilha e o nome é reservado", async () => {
      const pl = (await get(`/v1/folha/${agostoId}/planilha`, rhA).expect(200))
        .body as {
        colunas: { id: string; codigo: string; origem: string }[];
        linhas: {
          colaboradorId: string;
          celulas: Record<string, { centavos: number; bloqueio: string }>;
        }[];
      };
      const c = pl.colunas.find((x) => x.codigo === "AUSENCIA_FALTAS")!;
      expect(c.origem).toBe("ausencias");
      expect(
        pl.linhas.find((l) => l.colaboradorId === faltoso.id)!.celulas[c.id],
      ).toMatchObject({ centavos: 10000, bloqueio: "automatica" });
      const cols = (await get("/v1/folha/colunas", rhA).expect(200)).body;
      const nova = await post("/v1/folha/colunas", rhA)
        .send({
          versao: cols.versao,
          novas: [{ nome: "Faltas", grupo: "descontos" }],
        })
        .expect(422);
      expect(nova.body.codigo).toBe("nome_reservado");
    });

    it("segunda falta na mesma semana não repete o DSR; sem desconto, sai da folha", async () => {
      const outra = await registrar({
        inicio: "2026-08-06",
        fim: "2026-08-07",
      }).expect(201);
      await atualizar();
      expect((await lancado("AUSENCIA_FALTAS"))!.centavos).toBe(30000);
      expect((await lancado("AUSENCIA_DSR"))!.centavos).toBe(10000);
      for (const id of [outra.body.id as string, faltaId])
        await patch(`/v1/ausencias/${id}`, rhA)
          .send({
            tipo: "falta_sem_justificativa",
            inicio: id === faltaId ? "2026-08-05" : "2026-08-06",
            fim: id === faltaId ? "2026-08-05" : "2026-08-07",
            aprovada: true,
            ...(id === faltaId
              ? { descontarDsr: false }
              : { descontarNaFolha: false }),
          })
          .expect(200);
      await atualizar();
      expect((await lancado("AUSENCIA_FALTAS"))!.centavos).toBe(10000);
      expect(await lancado("AUSENCIA_DSR")).toBeNull();
      const { p } = await agora();
      expect(
        p.ocorrencias.find((o) => o.ausenciaId === outra.body.id)!.desconto,
      ).toBe("nao_desconta");
      expect(codigosDe(p)).not.toContain("ausencia_no_mes");
    });

    it("ajuste à mão pede o porquê, fica na atualização e não vai para o mês seguinte", async () => {
      const l = (await lancado("AUSENCIA_FALTAS"))!;
      const mudar = (corpo: object, versao: number) =>
        patch(`/v1/folha/${agostoId}/lancamentos/${l.id}`, rhA).send({
          versao,
          valor: "50.00",
          ...corpo,
        });
      const v = (await agora()).f.versao;
      await mudar({}, v).expect(422);
      await mudar({ justificativa: "Acordo sintético de teste" }, v).expect(
        204,
      );
      await atualizar();
      expect((await lancado("AUSENCIA_FALTAS"))!.centavos).toBe(5000);
      expect(codigosDe((await agora()).p)).not.toContain(
        "faltas_desatualizadas",
      );
      const setembro = (
        await post("/v1/folha/competencias", rhA)
          .send({ competencia: "2026-09", baseFolhaId: agostoId })
          .expect(201)
      ).body.folhaId as string;
      expect(
        await prisma.folhaLancamento.count({
          where: { folhaId: setembro, origem: "ausencia" },
        }),
      ).toBe(0);
    });

    it("estágio não desconta sozinho; outros tipos recusam a resposta; a simulação só diz os dias", async () => {
      await post("/v1/ausencias", rhA)
        .send({
          colaboradorId: estagiario.id,
          tipo: "falta_sem_justificativa",
          inicio: "2026-08-12",
          fim: "2026-08-12",
          aprovada: true,
        })
        .expect(201);
      const f = await detalhe(agostoId);
      const e = pessoaDe(f, estagiario.vinculoId) as Com;
      expect(e.ocorrencias[0]!.desconto).toBeNull();
      expect(codigosDe(e)).toContain("ausencia_no_mes");
      const recusa = await registrar({
        tipo: "falta_justificada",
        inicio: "2026-08-20",
        fim: "2026-08-20",
        descontarNaFolha: false,
      });
      expect(recusa.status).toBe(422);
      const sim = await get(
        `/v1/ausencias/simulacao?colaboradorId=${faltoso.id}&tipo=falta_sem_justificativa&inicio=2026-09-04&fim=2026-09-08`,
        rhA,
      ).expect(200);
      expect(sim.body.descontoDaFalta).toEqual({
        dias: ["2026-09-04", "2026-09-08"],
        descansos: [
          { inicio: "2026-08-31", fim: "2026-09-06", feriados: [] },
          {
            inicio: "2026-09-07",
            fim: "2026-09-13",
            feriados: ["2026-09-07"],
          },
        ],
        folhasFechadas: [],
      });
      expect(JSON.stringify(sim.body)).not.toContain("3000");
    });
  });

  describe("paridade — sugestões da escala", () => {
    type Sug = {
      id: string;
      centavos: number | null;
      coluna: { rubricaId: string } | null;
      memoria?: string;
    };
    let folha: string;
    let vigia: { id: string; vinculoId: string };
    let fp: string;
    const ler = async (cred: Credencial = rhA) =>
      (await get(`/v1/folha/${folha}/pessoas/${fp}/escala`, cred).expect(200))
        .body.escala as {
        diasPublicados: number;
        cobreOMes: boolean;
        sugestoes: Sug[];
      } | null;
    const diaDaEscala = async (dia: string, camada: string, extra: object) => {
      const { id } = await prisma.accessUser.findFirstOrThrow({
        where: { email: "rh.fola@example.test" },
        select: { id: true },
      });
      await prisma.escalaDia.create({
        data: {
          colaboradorId: vigia.id,
          empresaId: empresaA,
          dia: new Date(`${dia}T00:00:00Z`),
          camada,
          tipo: "trabalho",
          periodos: [{ inicio: "22:00", fim: "05:00" }],
          criadoPorUserId: id,
          atualizadoPorUserId: id,
          ...extra,
        },
      });
    };

    it("só a escala publicada sugere; sem publicação não há cartão", async () => {
      vigia = await admitir(empresaA, rhA, "2200.00");
      folha = (
        await post("/v1/folha/competencias", rhA)
          .send({ competencia: "2026-10" })
          .expect(201)
      ).body.folhaId;
      fp = pessoaDe(await detalhe(folha), vigia.vinculoId).folhaPessoaId;
      await diaDaEscala("2026-10-06", "rascunho", {});
      expect(await ler()).toBeNull();
      await diaDaEscala("2026-10-06", "publicado", {});
      // 12/10 é feriado nacional.
      await diaDaEscala("2026-10-12", "publicado", {
        periodos: [{ inicio: "08:00", fim: "17:00" }],
        intervaloMinutos: 60,
        sobreaviso: [{ inicio: "18:00", fim: "21:00" }],
      });
      // Dia com falta aprovada não conta.
      await diaDaEscala("2026-10-07", "publicado", {});
      await post("/v1/ausencias", rhA)
        .send({
          colaboradorId: vigia.id,
          tipo: "falta_justificada",
          inicio: "2026-10-07",
          fim: "2026-10-07",
          aprovada: true,
        })
        .expect(201);
      const e = (await ler())!;
      expect(e).toMatchObject({ diasPublicados: 3, cobreOMes: false });
      const por = Object.fromEntries(
        e.sugestoes.map((s) => [s.id, s.centavos]),
      );
      const hora = por.sobreaviso!;
      // Sobreaviso de 3 h a 1/3 = uma hora; o feriado são 8 h em dobro.
      expect(por).toEqual({
        dias: null,
        feriado: expect.any(Number),
        noturno: expect.any(Number),
        dsr_noturno: expect.any(Number),
        sobreaviso: hora,
      });
      expect(Math.abs(por.feriado! - hora * 16)).toBeLessThanOrEqual(8);
      expect(Math.abs(por.noturno! - hora * 1.6)).toBeLessThanOrEqual(1);
      expect(JSON.stringify(e)).not.toContain("memoria");
      // Nada entra sozinho.
      expect(
        pessoaDe(await detalhe(folha), vigia.vinculoId).totais.proventos,
      ).toBe(220000);
    });

    it("usar grava o valor com a conta; valor diferente ou velho é recusado", async () => {
      // A coluna nasce fora da folha: sem ela visível, nada a usar.
      const achar = async () =>
        (await ler())!.sugestoes.find((s) => s.id === "noturno")!;
      expect((await achar()).coluna).toBeNull();
      const cols = (await get("/v1/folha/colunas", rhA).expect(200)).body as {
        versao: number;
        colunas: { id: string; codigo: string }[];
      };
      const adicional = cols.colunas.find(
        (c) => c.codigo === "ADICIONAL_NOTURNO",
      )!;
      await post("/v1/folha/colunas", rhA)
        .send({
          versao: cols.versao,
          mudancas: [{ id: adicional.id, ativa: true }],
        })
        .expect(200);
      const s = await achar();
      expect(s.coluna!.rubricaId).toBe(adicional.id);
      const usar = (para: number, extra: object = {}, cred = rhA) =>
        post(`/v1/folha/${folha}/celulas`, cred).send({
          celulas: [
            {
              folhaPessoaId: fp,
              rubricaId: adicional.id,
              de: 0,
              para,
              sugestao: "noturno",
              ...extra,
            },
          ],
        });
      const errado = await usar(s.centavos! + 1).expect(409);
      expect(errado.body.codigo).toBe("sugestao_mudou");
      await usar(s.centavos!, { sugestao: "outra" }).expect(422);
      expect((await usar(s.centavos!, {}, financeiroA)).status).toBe(403);
      const ok = await usar(s.centavos!).expect(200);
      expect(ok.body.ok).toBe(true);
      const memoria = async () =>
        (
          await prisma.folhaLancamento.findFirstOrThrow({
            where: {
              folhaPessoaId: fp,
              rubricaId: adicional.id,
              removidoEm: null,
            },
          })
        ).memoria;
      expect(await memoria()).toContain("Sugerido pela escala publicada.");
      // Digitado por cima: a conta antiga não fica.
      await usar(5000, { de: s.centavos!, sugestao: undefined }).expect(200);
      expect(await memoria()).toBe(
        "Digitado na planilha pelo RH/DP nesta competência.",
      );
    });

    it("financeiro lê; gestor e outra empresa, não", async () => {
      expect((await ler(financeiroA))!.sugestoes.length).toBeGreaterThan(0);
      const rota = `/v1/folha/${folha}/pessoas/${fp}/escala`;
      expect([403, 404]).toContain((await get(rota, gestorA)).status);
      await get(rota, rhB).expect(404);
      expect((await agent().get(rota)).status).toBe(401);
    });
  });

  describe("pente fino (paridade)", () => {
    type Item = {
      rubricaId: string;
      calculado: number;
      lancado: number | null;
      origem: string | null;
      estado: string;
    };
    type Com = Pessoa & {
      calculo: { inss: Item | null; irrf: Item | null; semTabela: string[] };
    };
    type Foras = {
      vinculoId: string;
      motivo: string;
      podeIncluir: boolean;
      foraDoPeriodo: boolean;
    }[];
    const AGOSTO = "2026-08";
    const SETEMBRO = "2026-09";
    let empresaC: string;
    let rhC: Credencial;
    let ana: { id: string; vinculoId: string };
    let bia: { id: string; vinculoId: string };
    let agosto: string;
    let setembro: string;
    const ver = (id: string) => detalhe(id, rhC);
    const de = (f: Folha, v: { vinculoId: string }) =>
      pessoaDe(f, v.vinculoId) as Com;
    const celulas = (id: string, lista: object[], extra: object = {}) =>
      post(`/v1/folha/${id}/celulas`, rhC).send({ celulas: lista, ...extra });
    const codigos = (p: Pessoa) => p.inconsistencias.map((i) => i.codigo);

    beforeAll(async () => {
      master = await login("master.folha@example.test");
      empresaC = (
        await post("/v1/empresas", master)
          .send({ codigo: "FOLC", nome: "Empresa FOLC" })
          .expect(201)
      ).body.id;
      rhC = await criarUsuario("rh.folc@example.test", "rh", empresaC);
      ana = await admitir(empresaC, rhC, "6000.00");
      bia = await admitir(empresaC, rhC, "5000.00");
      await put("/v1/folha/configuracao", rhC)
        .send({
          diaFechamento: 25,
          diaPagamento: 5,
          pagamentoMesSeguinte: true,
          responsavel: "equipe_interna",
          responsavelNome: null,
          observacao: "Nota sintética da primeira folha",
        })
        .expect(200);
      agosto = (
        await post("/v1/folha/competencias", rhC)
          .send({ competencia: AGOSTO })
          .expect(201)
      ).body.folhaId;
    });

    it("a observação é de cada folha e muda em Datas e responsável", async () => {
      const f = (await ver(agosto)) as Folha & { observacao: string | null };
      expect(f.observacao).toBe("Nota sintética da primeira folha");
      await post(`/v1/folha/${agosto}/datas`, rhC)
        .send({
          versao: f.versao,
          dataFechamento: f.dataFechamento,
          dataPagamento: f.dataPagamento,
          responsavel: "equipe_interna",
          responsavelNome: null,
          observacao: "Outra nota",
        })
        .expect(200);
      expect(await ver(agosto)).toMatchObject({ observacao: "Outra nota" });
    });

    it("INSS zero digitado fica: o cálculo não o troca; vazio volta a vazio", async () => {
      const a = de(await ver(agosto), ana);
      const inss = {
        folhaPessoaId: a.folhaPessoaId,
        rubricaId: a.calculo.inss!.rubricaId,
      };
      await celulas(agosto, [{ ...inss, de: 0, para: 0 }]).expect(200);
      let f = await ver(agosto);
      await post(`/v1/folha/${agosto}/calcular`, rhC)
        .send({ versao: f.versao })
        .expect(200);
      f = await ver(agosto);
      expect(de(f, ana).calculo.inss).toMatchObject({
        lancado: 0,
        estado: "divergente",
        origem: "contabilidade",
      });
      expect(de(f, bia).calculo.inss).toMatchObject({
        lancado: 50151,
        estado: "calculado",
      });
      await celulas(agosto, [{ ...inss, de: 0, para: 0, vazio: true }]).expect(
        200,
      );
      expect(de(await ver(agosto), ana).calculo.inss).toMatchObject({
        lancado: null,
        estado: "vazio",
      });
    });

    it("usar o cálculo numa célula não preenche a outra que está vazia", async () => {
      let f = await ver(agosto);
      const a = de(f, ana);
      const irrf = {
        folhaPessoaId: a.folhaPessoaId,
        rubricaId: a.calculo.irrf!.rubricaId,
      };
      await celulas(agosto, [
        { ...irrf, de: a.calculo.irrf!.lancado ?? 0, para: 0, vazio: true },
        {
          folhaPessoaId: a.folhaPessoaId,
          rubricaId: a.calculo.inss!.rubricaId,
          de: 0,
          para: 70000,
        },
      ]).expect(200);
      f = await ver(agosto);
      expect(de(f, ana).calculo.irrf!.calculado).toBe(36902);
      const r = await post(`/v1/folha/${agosto}/calcular`, rhC)
        .send({
          versao: f.versao,
          folhaPessoaIds: [a.folhaPessoaId],
          usar: [
            {
              folhaPessoaId: a.folhaPessoaId,
              rubricaId: a.calculo.inss!.rubricaId,
            },
          ],
        })
        .expect(200);
      expect(r.body).toMatchObject({ calculados: 1, mudaram: 1 });
      expect(de(await ver(agosto), ana).calculo).toMatchObject({
        inss: { lancado: 64151, estado: "calculado" },
        irrf: { lancado: null, estado: "vazio", calculado: 38510 },
      });
    });

    it("conflito numa célula não segura as outras do mesmo envio", async () => {
      const f = await ver(agosto);
      const pl = (await get(`/v1/folha/${agosto}/planilha`, rhC).expect(200))
        .body as { colunas: { id: string; codigo: string }[] };
      const he = pl.colunas.find((x) => x.codigo === "HORAS_EXTRAS")!.id;
      const r = await celulas(agosto, [
        {
          folhaPessoaId: de(f, ana).folhaPessoaId,
          rubricaId: he,
          de: 1,
          para: 100,
        },
        {
          folhaPessoaId: de(f, bia).folhaPessoaId,
          rubricaId: he,
          de: 0,
          para: 200,
        },
      ]).expect(200);
      expect(r.body).toMatchObject({
        ok: false,
        gravadas: 1,
        conflitos: [{ motivo: "mudou", atual: 0 }],
      });
      expect(de(await ver(agosto), bia).totais.proventos).toBe(500200);
    });

    it("mês criado pela base já vem com INSS e IRRF; a folha atual e a lista sabem do seguinte", async () => {
      setembro = (
        await post("/v1/folha/competencias", rhC)
          .send({ competencia: SETEMBRO, baseFolhaId: agosto })
          .expect(201)
      ).body.folhaId;
      const f = (await ver(setembro)) as Folha & { observacao: string | null };
      expect(f.observacao).toBeNull();
      expect(f.dataPagamento).toBe("2026-10-05");
      expect(de(f, ana).calculo.inss).toMatchObject({
        lancado: 64151,
        estado: "calculado",
      });
      const meses = (
        await get("/v1/folha/competencias?ano=2026", rhC).expect(200)
      ).body as {
        competencia: string;
        seguinteLivre: boolean;
        versao: number | null;
      }[];
      expect(meses[7]).toMatchObject({ seguinteLivre: false });
      expect(meses[8]).toMatchObject({
        seguinteLivre: true,
        versao: f.versao,
      });
      const atual = (await get("/v1/folha/atual", rhC).expect(200)).body.atual;
      expect(atual.mes.folhaId).toBe(setembro);
      expect(atual.anterior.competencia).toBe(AGOSTO);
      expect([403, 404]).toContain(
        (await get("/v1/folha/atual", gestorA)).status,
      );
    });

    it("configuração mudada depois da base vale no mês novo", async () => {
      await put("/v1/folha/configuracao", rhC)
        .send({
          diaFechamento: 31,
          diaPagamento: 6,
          pagamentoMesSeguinte: true,
          responsavel: "equipe_interna",
          responsavelNome: null,
          observacao: null,
        })
        .expect(200);
      const id = (
        await post("/v1/folha/competencias", rhC)
          .send({ competencia: "2026-10", baseFolhaId: setembro })
          .expect(201)
      ).body.folhaId;
      const f = await ver(id);
      expect(f).toMatchObject({
        dataFechamento: "2026-10-31",
        dataPagamento: "2026-11-06",
      });
      await post(`/v1/folha/${id}/excluir`, rhC)
        .send({ versao: f.versao })
        .expect(200);
    });

    it("pagamento no mesmo mês é depois do fechamento, não no mesmo dia", async () => {
      const r = await put("/v1/folha/configuracao", rhC)
        .send({
          diaFechamento: 25,
          diaPagamento: 25,
          pagamentoMesSeguinte: false,
          responsavel: "equipe_interna",
          responsavelNome: null,
          observacao: null,
        })
        .expect(422);
      expect(r.body.camposDaFolha).toContainEqual({
        campo: "diaPagamento",
        motivo: "antes_do_fechamento",
      });
    });

    it("salário tirado à mão pode ser lançado de novo, com o porquê; reajuste não duplica", async () => {
      let f = await ver(setembro);
      const b = de(f, bia);
      const previa = (
        await get(
          `/v1/folha/${setembro}/pessoas/${b.folhaPessoaId}`,
          rhC,
        ).expect(200)
      ).body as {
        lancamentos: { id: string; codigo: string; rubricaId: string }[];
      };
      const s = previa.lancamentos.find((l) => l.codigo === "SALARIO_BASE")!;
      await del(`/v1/folha/${setembro}/lancamentos/${s.id}`, rhC)
        .send({ versao: f.versao, justificativa: "Teste sintético de remoção" })
        .expect(204);
      f = await ver(setembro);
      expect(codigos(de(f, bia))).toContain("sem_salario_base");
      expect(codigos(de(f, bia))).not.toContain("cadastro_mudou");
      const rota = `/v1/folha/${setembro}/pessoas/${b.folhaPessoaId}/lancamentos`;
      await post(rota, rhC)
        .send({ rubricaId: s.rubricaId, valor: "5000.00", versao: f.versao })
        .expect(422);
      await post(rota, rhC)
        .send({
          rubricaId: s.rubricaId,
          valor: "5000.00",
          versao: f.versao,
          justificativa: "Volta do salário no teste",
        })
        .expect(201);
      for (const [vinculo, bruto] of [
        [bia, "5500.00"],
        [ana, "6600.00"],
      ] as const) {
        const antiga = await prisma.alteracaoSalarial.findFirstOrThrow({
          where: { vinculoId: vinculo.vinculoId },
        });
        const { id, criadoEm, ...resto } = antiga;
        void [id, criadoEm];
        await prisma.alteracaoSalarial.create({
          data: {
            ...(resto as Prisma.AlteracaoSalarialUncheckedCreateInput),
            origem: "alteracao",
            vigenciaInicio: new Date("2026-09-01T00:00:00Z"),
            salarioBruto: new Prisma.Decimal(bruto),
          },
        });
      }
      f = await ver(setembro);
      expect(codigos(de(f, ana))).toContain("cadastro_mudou");
      expect(codigos(de(f, bia))).not.toContain("cadastro_mudou");
      await post(`/v1/folha/${setembro}/sincronizar`, rhC)
        .send({ versao: f.versao })
        .expect((x) => expect([200, 201]).toContain(x.status));
      f = await ver(setembro);
      expect(de(f, ana).salarioBase).toBe(660000);
      expect(codigos(de(f, ana))).not.toContain("cadastro_mudou");
      expect(de(f, bia).salarioBase).toBe(500000);
    });

    it("tira várias de uma vez; quem volta entra limpo e calculado", async () => {
      let f = await ver(setembro);
      const ids = [ana, bia].map((x) => de(f, x).folhaPessoaId);
      await post(`/v1/folha/${setembro}/pessoas/remover`, rhC)
        .send({ versao: f.versao, folhaPessoaIds: [...ids, p1.vinculoId] })
        .expect(404);
      expect((await ver(setembro)).pessoas).toHaveLength(2);
      const r = await post(`/v1/folha/${setembro}/pessoas/remover`, rhC)
        .send({ versao: f.versao, folhaPessoaIds: ids })
        .expect(200);
      expect(r.body).toEqual({ removidas: 2 });
      f = await ver(setembro);
      expect(f.pessoas).toHaveLength(0);
      await post(`/v1/folha/${setembro}/pessoas`, rhC)
        .send({
          versao: f.versao,
          vinculoIds: [ana.vinculoId, bia.vinculoId],
        })
        .expect(201);
      f = await ver(setembro);
      // O salário à mão não volta: vale o cadastro.
      expect(de(f, bia).salarioBase).toBe(550000);
      expect(de(f, bia).calculo.inss!.estado).toBe("calculado");
    });

    it("fora do período: aparece com o motivo e só entra de propósito", async () => {
      const dez = await admitir(empresaC, rhC, "3000.00", "clt", "2026-11-03");
      let f = await ver(setembro);
      expect(
        (f.fora as Foras).find((x) => x.vinculoId === dez.vinculoId),
      ).toMatchObject({
        motivo: "admissao_depois",
        foraDoPeriodo: true,
        podeIncluir: true,
      });
      const pede = (extra: object) =>
        post(`/v1/folha/${setembro}/pessoas`, rhC).send({
          versao: f.versao,
          vinculoIds: [dez.vinculoId],
          ...extra,
        });
      const nao = await pede({}).expect(422);
      expect(nao.body.codigo).toBe("fora_da_competencia");
      await pede({ foraDoPeriodo: true }).expect(201);
      f = await ver(setembro);
      expect(codigos(de(f, dez))).toContain("fora_do_periodo");
    });

    it("mudar colunas pede nova conferência de quem está conferindo", async () => {
      const f = await ver(setembro);
      const c = (await get("/v1/folha/colunas", rhC).expect(200)).body as {
        versao: number;
      };
      await post("/v1/folha/colunas", rhC)
        .send({
          versao: c.versao,
          novas: [{ nome: "Nova sintética", grupo: "adicionais" }],
        })
        .expect(200);
      expect((await ver(setembro)).versao).toBe(f.versao + 1);
    });

    it("busca por CPF devolve só quem é, com o CPF inteiro", async () => {
      const perfil = await prisma.perfilPessoalColaborador.findFirst({
        where: { colaboradorId: ana.id, cpf: { not: null } },
        select: { cpf: true },
      });
      const rota = `/v1/folha/${setembro}/pessoas/por-cpf`;
      await post(rota, rhC).send({ cpf: "123" }).expect(422);
      const r = await post(rota, rhC)
        .send({ cpf: perfil?.cpf ?? "00000000000" })
        .expect(200);
      expect(r.body.folhaPessoaIds).toHaveLength(perfil ? 1 : 0);
      expect(JSON.stringify(r.body)).not.toContain(perfil?.cpf ?? "sem-cpf");
      await post(rota, rhA).send({ cpf: "00000000000" }).expect(404);
    });
  });
});
