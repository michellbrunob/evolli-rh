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
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T230 — organograma da empresa ativa (`/v1/organograma`). PostgreSQL real e
 * efêmero (Testcontainers), migrations do zero.
 *
 * Prova: só quem tem vínculo ativo e não está desativado entra (em admissão,
 * desligado e desativado ficam fora), com cargo e departamento da lotação
 * vigente e em ordem alfabética; gestor fora do organograma vira `null` e é
 * contado; o gestor direto é o do contrato (mesmo campo da ficha) e recusa a
 * própria pessoa, gestor desligado, de outra empresa e ciclo, também na ficha;
 * posição, selo e "Reorganizar automaticamente"; RH e DP editam, os demais
 * papéis são negados; outra empresa é 404; CSRF; `no-store`; trilha sem
 * valores.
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
const SENHA_PADRAO = "Organograma!Arvore#Sintetica#2026";
const ADMISSAO = "2026-01-05";
const INEXISTENTE = "99999999-9999-4999-8999-999999999999";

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

interface PessoaLida {
  id: string;
  nome: string;
  cargo: string | null;
  departamento: string | null;
  gestorId: string | null;
  posicao: { x: number; y: number } | null;
  ocultarSeloGestor: boolean;
}

interface OrganogramaLido {
  empresaId: string | null;
  pessoas: PessoaLida[];
  gestorForaDoOrganograma: number;
}

describe("T230 — organograma (e2e)", () => {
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

  function post(rota: string, cred: Credencial) {
    return agent()
      .post(rota)
      .set("Cookie", cred.cookie)
      .set("x-csrf-token", cred.csrfToken);
  }

  function put(rota: string, cred: Credencial) {
    return agent()
      .put(rota)
      .set("Cookie", cred.cookie)
      .set("x-csrf-token", cred.csrfToken);
  }

  function get(rota: string, cred: Credencial) {
    return agent().get(rota).set("Cookie", cred.cookie);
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

  /** Admite e, salvo `ativa: false`, efetiva a admissão (vínculo ativo). */
  async function admitir(
    cred: Credencial,
    empresaId: string,
    nome: string,
    opcoes: { ativa?: boolean; contrato?: Record<string, unknown> } = {},
  ): Promise<{ id: string; vinculoId: string }> {
    const obrigatorios = camposObrigatoriosAdmissao();
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...obrigatorios,
        ...(await lotacaoMinima(appUrl, empresaId)),
        nome,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
        contrato: { ...obrigatorios.contrato, ...(opcoes.contrato ?? {}) },
      })
      .expect(201);
    if (opcoes.ativa ?? true) {
      await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
        .send()
        .expect(201);
    }
    return { id: r.body.id as string, vinculoId: r.body.vinculo.id as string };
  }

  async function desligar(cred: Credencial, vinculoId: string) {
    const m = await post("/v1/movimentacoes", cred)
      .send({
        vinculoId,
        tipo: "desligamento",
        motivoCodigo: "encerramento_de_vinculo",
        vigenciaInicio: "2026-05-04",
      })
      .expect(201);
    await post(`/v1/movimentacoes/${m.body.id}/efetivar`, cred)
      .send()
      .expect(201);
  }

  async function ler(cred: Credencial): Promise<OrganogramaLido> {
    const r = await get("/v1/organograma", cred).expect(200);
    return r.body as OrganogramaLido;
  }

  const pessoa = (lido: OrganogramaLido, id: string) =>
    lido.pessoas.find((p) => p.id === id);

  const rotaGestor = (id: string) => `/v1/organograma/${id}/gestor`;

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
        email: "master.organograma@example.test",
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: "master_tecnico",
        status: "active",
      },
    });
    master = await login("master.organograma@example.test");
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("ORGA");
    empresaB = await empresa("ORGB");
    rhA = await criarUsuario("rh.orga@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.orga@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.orgb@example.test", "rh", empresaB);
    for (const papel of ["gestor", "financeiro", "colaborador"]) {
      outrosPapeis.push([
        papel,
        await criarUsuario(`${papel}.orga@example.test`, papel, empresaA),
      ]);
    }
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  it("GET: só quem tem vínculo ativo e não está desativado, com lotação e gestor, sem cache", async () => {
    const topo = await admitir(rhA, empresaA, "Org Alice Topo");
    const gestora = await admitir(rhA, empresaA, "Org Bruna Gestora", {
      contrato: { gestorDiretoId: topo.id },
    });
    const membro = await admitir(rhA, empresaA, "Org Caio Membro", {
      contrato: { gestorDiretoId: gestora.id },
    });
    const prevista = await admitir(rhA, empresaA, "Org Dora Prevista", {
      ativa: false,
    });
    const saiu = await admitir(rhA, empresaA, "Org Edu Desligado");
    const orfao = await admitir(rhA, empresaA, "Org Fabi Orfa", {
      contrato: { gestorDiretoId: saiu.id },
    });
    await desligar(rhA, saiu.vinculoId);
    const desativada = await admitir(rhA, empresaA, "Org Gil Desativado");
    await post(`/v1/colaboradores/${desativada.id}/desativar`, rhA)
      .send()
      .expect(200);

    const r = await get("/v1/organograma", rhA).expect(200);
    expect(r.headers["cache-control"]).toBe("no-store");
    const lido = r.body as OrganogramaLido;
    expect(lido.empresaId).toBe(empresaA);
    const nomes = lido.pessoas.map((p) => p.nome);
    expect(nomes).toEqual(
      [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR")),
    );
    expect(pessoa(lido, prevista.id)).toBeUndefined();
    expect(pessoa(lido, saiu.id)).toBeUndefined();
    expect(pessoa(lido, desativada.id)).toBeUndefined();
    expect(pessoa(lido, topo.id)).toMatchObject({
      nome: "Org Alice Topo",
      cargo: "Cargo T179 Sintetico",
      departamento: "Departamento T179 Sintetico",
      gestorId: null,
      posicao: null,
      ocultarSeloGestor: false,
    });
    expect(pessoa(lido, gestora.id)?.gestorId).toBe(topo.id);
    expect(pessoa(lido, membro.id)?.gestorId).toBe(gestora.id);
    // O gestor gravado saiu: a pessoa fica sem gestor e é contada.
    expect(pessoa(lido, orfao.id)?.gestorId).toBeNull();
    expect(lido.gestorForaDoOrganograma).toBeGreaterThanOrEqual(1);

    // Nada da empresa A chega à B.
    const daB = await ler(rhB);
    expect(pessoa(daB, topo.id)).toBeUndefined();
  });

  it("PUT gestor: grava no contrato do vínculo principal, tira com null e audita sem valores", async () => {
    const chefe = await admitir(rhA, empresaA, "Org Helena Chefe");
    const time = await admitir(rhA, empresaA, "Org Igor Time");
    const r = await put(rotaGestor(time.id), rhA)
      .send({ gestorId: chefe.id })
      .expect(200);
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.body).toEqual({ colaboradorId: time.id, gestorId: chefe.id });
    const linha = await prisma.contratoVinculo.findUniqueOrThrow({
      where: { vinculoId: time.vinculoId },
    });
    expect(linha.gestorDiretoColaboradorId).toBe(chefe.id);
    expect(pessoa(await ler(rhA), time.id)?.gestorId).toBe(chefe.id);
    // A ficha lê o mesmo campo.
    const ficha = await get(`/v1/colaboradores/${time.id}/contrato`, rhA);
    expect(ficha.body.contrato.gestorDiretoId).toBe(chefe.id);

    await put(rotaGestor(time.id), dpA).send({ gestorId: null }).expect(200);
    expect(pessoa(await ler(rhA), time.id)?.gestorId).toBeNull();

    const trilha = await prisma.auditEvent.findMany({
      where: {
        action: "pessoas_colaborador_atualizado",
        resource: "contrato_vinculo",
        resourceId: time.vinculoId,
      },
    });
    expect(trilha.length).toBeGreaterThanOrEqual(2);
    const texto = JSON.stringify(trilha);
    expect(texto).not.toContain("Org Igor Time");
    expect(texto).not.toContain("Org Helena Chefe");
  });

  it("PUT gestor: recusa a própria pessoa, desligado, outra empresa, inexistente e ciclo (422 no campo, sem ecoar)", async () => {
    const ana = await admitir(rhA, empresaA, "Org Jana Ciclo A");
    const beto = await admitir(rhA, empresaA, "Org Kiko Ciclo B", {
      contrato: { gestorDiretoId: ana.id },
    });
    const cris = await admitir(rhA, empresaA, "Org Lia Ciclo C", {
      contrato: { gestorDiretoId: beto.id },
    });
    const saiu = await admitir(rhA, empresaA, "Org Mauro Saiu");
    await desligar(rhA, saiu.vinculoId);
    const deFora = await admitir(rhB, empresaB, "Org Nina Fora");

    const recusa = async (
      alvo: string,
      gestorId: string,
      motivo: "indisponivel" | "ciclo",
    ) => {
      const r = await put(rotaGestor(alvo), rhA).send({ gestorId }).expect(422);
      expect(r.body.erros).toEqual([{ campo: "gestorId", motivo }]);
      expect(JSON.stringify(r.body)).not.toContain(gestorId);
    };
    await recusa(ana.id, ana.id, "indisponivel");
    await recusa(ana.id, saiu.id, "indisponivel");
    await recusa(ana.id, deFora.id, "indisponivel");
    await recusa(ana.id, INEXISTENTE, "indisponivel");
    // Direto (B é de A) e indireto (C é de B, que é de A).
    await recusa(ana.id, beto.id, "ciclo");
    await recusa(ana.id, cris.id, "ciclo");
    // Nada mudou.
    expect(pessoa(await ler(rhA), ana.id)?.gestorId).toBeNull();

    // A mesma regra na ficha (Dados profissionais).
    const ficha = await put(`/v1/colaboradores/${ana.id}/contrato`, rhA)
      .send({ gestorDiretoId: cris.id })
      .expect(422);
    expect(ficha.body.erros).toEqual([
      { campo: "gestorDiretoId", motivo: "ciclo" },
    ]);
  });

  it("ficha: o gestor já gravado que saiu continua aceito ao salvar o resto do contrato", async () => {
    const antigo = await admitir(rhA, empresaA, "Org Otto Antigo");
    const fica = await admitir(rhA, empresaA, "Org Paula Fica", {
      contrato: { gestorDiretoId: antigo.id },
    });
    await desligar(rhA, antigo.vinculoId);
    await put(`/v1/colaboradores/${fica.id}/contrato`, rhA)
      .send({ gestorDiretoId: antigo.id, nivel: "pleno" })
      .expect(200);
  });

  it("admissão: gestor desligado é recusado", async () => {
    const saiu = await admitir(rhA, empresaA, "Org Quiteria Saiu");
    await desligar(rhA, saiu.vinculoId);
    const obrigatorios = camposObrigatoriosAdmissao();
    const r = await post("/v1/colaboradores", rhA)
      .send({
        ...obrigatorios,
        ...(await lotacaoMinima(appUrl, empresaA)),
        nome: "Org Rafa Nova",
        empresaId: empresaA,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
        contrato: { ...obrigatorios.contrato, gestorDiretoId: saiu.id },
      })
      .expect(422);
    expect(r.body.erros).toEqual([
      { campo: "contrato.gestorDiretoId", motivo: "indisponivel" },
    ]);
  });

  it("PUT gestor: pessoa em admissão é 409; de outra empresa ou inexistente, 404; corpo inválido, 400", async () => {
    const prevista = await admitir(rhA, empresaA, "Org Saulo Previsto", {
      ativa: false,
    });
    const chefe = await admitir(rhA, empresaA, "Org Rita Chefe");
    await put(rotaGestor(prevista.id), rhA)
      .send({ gestorId: chefe.id })
      .expect(409);
    await put(rotaGestor(chefe.id), rhB).send({ gestorId: null }).expect(404);
    await put(rotaGestor(INEXISTENTE), rhA)
      .send({ gestorId: null })
      .expect(404);
    await put(rotaGestor(chefe.id), rhA).send({}).expect(400);
    await put(rotaGestor(chefe.id), rhA)
      .send({ gestorId: "nao-e-uuid" })
      .expect(400);
  });

  it("posição, selo de gestor e Reorganizar automaticamente", async () => {
    const a = await admitir(rhA, empresaA, "Org Sara Posicao");
    const b = await admitir(rhA, empresaA, "Org Teo Posicao");
    await put(`/v1/organograma/${a.id}/posicao`, rhA)
      .send({ x: 120.5, y: -40 })
      .expect(200);
    await put(`/v1/organograma/${b.id}/posicao`, dpA)
      .send({ x: 10, y: 20 })
      .expect(200);
    await put(`/v1/organograma/${a.id}/selo-gestor`, rhA)
      .send({ ocultar: true })
      .expect(200);
    let lido = await ler(rhA);
    expect(pessoa(lido, a.id)).toMatchObject({
      posicao: { x: 120.5, y: -40 },
      ocultarSeloGestor: true,
    });
    expect(pessoa(lido, b.id)?.posicao).toEqual({ x: 10, y: 20 });

    await put(`/v1/organograma/${a.id}/posicao`, rhA)
      .send({ x: "10", y: 1 })
      .expect(400);
    await put(`/v1/organograma/${a.id}/posicao`, rhA)
      .send({ x: 1e9, y: 1 })
      .expect(400);

    const r = await post("/v1/organograma/reorganizar", rhA).send().expect(200);
    expect(r.body.posicoes).toBeGreaterThanOrEqual(2);
    lido = await ler(rhA);
    expect(pessoa(lido, a.id)).toMatchObject({
      posicao: null,
      ocultarSeloGestor: true,
    });
    expect(pessoa(lido, b.id)?.posicao).toBeNull();
    expect(
      await prisma.auditEvent.count({
        where: {
          action: "pessoas_colaborador_atualizado",
          resource: "organograma_colaborador",
          resourceId: empresaA,
        },
      }),
    ).toBe(1);

    // Pessoa fora do organograma (em admissão): 409.
    const prevista = await admitir(rhA, empresaA, "Org Ugo Previsto", {
      ativa: false,
    });
    await put(`/v1/organograma/${prevista.id}/posicao`, rhA)
      .send({ x: 1, y: 1 })
      .expect(409);
  });

  it("gestor, financeiro e colaborador: 403 em tudo", async () => {
    const { id } = await admitir(rhA, empresaA, "Org Vera Negada");
    for (const [, cred] of outrosPapeis) {
      await get("/v1/organograma", cred).expect(403);
      await put(rotaGestor(id), cred).send({ gestorId: null }).expect(403);
      await put(`/v1/organograma/${id}/posicao`, cred)
        .send({ x: 1, y: 1 })
        .expect(403);
      await post("/v1/organograma/reorganizar", cred).send().expect(403);
      await post("/v1/organograma/gestor-por-cpf", cred)
        .send({ cpf: "52998224725" })
        .expect(403);
    }
  });

  it("gestor por CPF (importação): só o id, na empresa ativa, sem desligado nem CPF inválido", async () => {
    const admitirComCpf = async (nome: string, cpf: string) => {
      const obrigatorios = camposObrigatoriosAdmissao();
      const r = await post("/v1/colaboradores", rhA)
        .send({
          ...obrigatorios,
          ...(await lotacaoMinima(appUrl, empresaA)),
          perfilPessoal: { ...obrigatorios.perfilPessoal, cpf },
          nome,
          empresaId: empresaA,
          tipo: "clt",
          dataAdmissao: ADMISSAO,
          motivoCodigo: "admissao_inicial",
        })
        .expect(201);
      return {
        id: r.body.id as string,
        vinculoId: r.body.vinculo.id as string,
        movimentacaoId: r.body.movimentacao.id as string,
      };
    };
    // Em admissão (previsto) já pode ser gestor.
    const quem = await admitirComCpf("Org Lia Cpf", "52998224725");
    const r = await post("/v1/organograma/gestor-por-cpf", rhA)
      .send({ cpf: "529.982.247-25" })
      .expect(200);
    expect(r.body).toEqual({ colaboradorId: quem.id });
    expect(r.headers["cache-control"]).toContain("no-store");
    // Outra empresa: não acha (e não diz por quê).
    await post("/v1/organograma/gestor-por-cpf", rhB)
      .send({ cpf: "52998224725" })
      .expect(200, { colaboradorId: null });
    // Desligado: não acha.
    const saiu = await admitirComCpf("Org Rui Cpf", "11144477735");
    await post(`/v1/movimentacoes/${saiu.movimentacaoId}/efetivar`, rhA)
      .send()
      .expect(201);
    await desligar(rhA, saiu.vinculoId);
    await post("/v1/organograma/gestor-por-cpf", rhA)
      .send({ cpf: "11144477735" })
      .expect(200, { colaboradorId: null });
    // CPF inválido: 400.
    await post("/v1/organograma/gestor-por-cpf", rhA)
      .send({ cpf: "12345678900" })
      .expect(400);
  });

  it("sem CSRF: 403 e nada gravado", async () => {
    const chefe = await admitir(rhA, empresaA, "Org Xavier Chefe");
    const alvo = await admitir(rhA, empresaA, "Org Yara Alvo");
    await agent()
      .put(rotaGestor(alvo.id))
      .set("Cookie", rhA.cookie)
      .send({ gestorId: chefe.id })
      .expect(403);
    expect(pessoa(await ler(rhA), alvo.id)?.gestorId).toBeNull();
  });

  it("master técnico: sem empresa ativa, leitura vazia; com empresa ativa, lê e edita nela", async () => {
    expect(await ler(master)).toEqual({
      empresaId: null,
      pessoas: [],
      gestorForaDoOrganograma: 0,
    });
    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    await prisma.accessUser.create({
      data: {
        email: "master.organograma.a@example.test",
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: "master_tecnico",
        status: "active",
      },
    });
    const masterA = await login("master.organograma.a@example.test");
    await post("/v1/auth/contexto/empresa", masterA)
      .send({ empresaId: empresaA })
      .expect(200);
    const alvo = await admitir(rhA, empresaA, "Org Zeca Master");
    const lido = await ler(masterA);
    expect(lido.empresaId).toBe(empresaA);
    expect(pessoa(lido, alvo.id)).toBeDefined();
    await put(`/v1/organograma/${alvo.id}/posicao`, masterA)
      .send({ x: 5, y: 5 })
      .expect(200);
  });
});
