import { randomUUID } from "node:crypto";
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
  somarMeses,
} from "../src/pessoas/ausencias/calculo-ausencias";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T258 (entrega 7) — holerites da folha: envio do PDF separado por pessoa,
 * página sem dono, conferência contra a folha, publicação no Portal (o mesmo
 * documento da ficha), troca, retirada, lembrete, abertura e confirmação pela
 * pessoa; papéis, empresas e trilha sem dado pessoal. PostgreSQL real e
 * efêmero (Testcontainers). **Dados e PDFs sintéticos** (`example.test`).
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

describe("T258 — Holerites da folha (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let migratorUrl: string;
  let master: Credencial;
  let rhA: Credencial;
  let gestorA: Credencial;
  let financeiroA: Credencial;
  let rhB: Credencial;
  let empresaA: string;
  let empresaB: string;
  let pessoaA: { id: string; email: string };
  let pessoaB: { id: string; email: string };
  let pessoaSemEmail: { id: string };
  let pessoaDeB: { id: string; email: string };
  let portalA: Credencial;
  let portalB: Credencial;
  let folhaId: string;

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
        nome: `Pessoa Holerite ${String.fromCharCode(65 + (sequencia % 26))}${sequencia}`,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
        contrato: { salarioBruto: "2000.00" },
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
      "master.holerite@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("HOLA");
    empresaB = await empresa("HOLB");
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
    rhA = await criarUsuario("rh.hola@example.test", "rh", empresaA);
    rhB = await criarUsuario("rh.holb@example.test", "rh", empresaB);
    gestorA = await criarDireto("gestor.hola@example.test", "gestor", empresaA);
    financeiroA = await criarDireto(
      "financeiro.hola@example.test",
      "financeiro",
      empresaA,
    );
    pessoaA = await admitir(empresaA, rhA, { cpf: CPF_A });
    pessoaB = await admitir(empresaA, rhA, { cpf: CPF_B });
    pessoaSemEmail = await admitir(empresaA, rhA, { semEmail: true });
    pessoaDeB = await admitir(empresaB, rhB, { cpf: CPF_A });
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  // ---------------------------------------------------------------- apoio

  const COMPETENCIA = HOJE.slice(0, 7);
  const pdf = (n: number) =>
    Buffer.from(
      `%PDF-1.4\n% holerite sintetico ${n}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`,
    );
  const leitura = (extra: Record<string, unknown> = {}) => ({
    via: "cpf",
    motivoSemDono: null,
    avisos: [],
    competencia: COMPETENCIA,
    tipoLido: "mensal",
    proventos: 200000,
    descontos: 0,
    liquido: 200000,
    cpfMascarado: "***.982.247-**",
    sugestoes: [],
    ...extra,
  });
  const base = () => `/v1/folha/${folhaId}/holerites`;

  async function iniciar(tipo = "mensal", cred = rhA) {
    const r = await post(`${base()}/envios`, cred)
      .send({
        tipo,
        origem: "contabilidade",
        arquivos: [
          {
            nome: "folha-sintetica.pdf",
            paginas: 3,
            tamanho: 1234,
            impressao: "ab".repeat(12),
          },
        ],
      })
      .expect(201);
    return r.body.envioId as string;
  }

  const enviarItem = (
    envioId: string,
    id: string,
    bytes: Buffer,
    dados: Record<string, unknown>,
    cred = rhA,
  ) =>
    post(`${base()}/envios/${envioId}/itens/${id}`, cred)
      .set("Content-Type", "application/octet-stream")
      .set("x-evolli-holerite", encodeURIComponent(JSON.stringify(dados)))
      .send(bytes);

  async function enviar(
    colaboradorId: string | null,
    n: number,
    extra: Record<string, unknown> = {},
    tipo = "mensal",
  ) {
    const id = randomUUID();
    await enviarItem(await iniciar(tipo), id, pdf(n), {
      colaboradorId,
      paginas: [n],
      arquivo: "folha-sintetica.pdf",
      leitura: leitura(extra),
    }).expect(200);
    return id;
  }

  interface Lista {
    competencia: string;
    permissoes: { operar: boolean };
    pessoas: {
      colaboradorId: string;
      liquido: number | null;
      portal: string;
      recebe: boolean;
    }[];
    holerites: {
      id: string;
      colaboradorId: string | null;
      situacao: string;
      versao: number | null;
      diferenca: boolean;
      conferidoComDiferenca: boolean;
      vistoEm: string | null;
      confirmadoEm: string | null;
      motivo: string | null;
    }[];
    pelaFicha: { colaboradorId: string; tipo: string }[];
    envios: unknown[];
  }
  const lista = async (cred = rhA) =>
    (await get(base(), cred).expect(200)).body as Lista;
  const um = async (id: string) =>
    (await lista()).holerites.find((h) => h.id === id)!;
  const situacao = (ids: string[], acao: string, extra = {}) =>
    post(`${base()}/situacao`, rhA).send({ ids, acao, ...extra });
  const publicar = (ids: string[], extra = {}) =>
    post(`${base()}/publicar`, rhA).send({
      ids,
      avisar: true,
      convidar: false,
      pedirConfirmacao: true,
      ...extra,
    });
  const doPortal = async (cred: Credencial) =>
    (await get("/v1/portal/eu/holerites", cred).expect(200)).body.itens as {
      id: string;
      competencia: string;
      tipo: string;
      disponivel: boolean;
      pedeConfirmacao: boolean;
      confirmadoEm: string | null;
    }[];

  async function ativar(p: { id: string }, cpf: string) {
    await post("/v1/portal/convites", rhA)
      .send({ colaboradorIds: [p.id] })
      .expect(200);
    const r = await publico("/v1/portal/ativacao/concluir")
      .send({
        token: await tokenDoUltimoConvite(p.id),
        cpf,
        senha: SENHA_DO_PORTAL,
        aceiteTermos: true,
      })
      .expect(200);
    return credencialDe(r);
  }

  let holA: string;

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

  it("preparo: folha do mês aberta e duas pessoas com conta no Portal", async () => {
    const r = await post("/v1/folha/competencias", rhA)
      .send({ competencia: COMPETENCIA })
      .expect(201);
    folhaId = r.body.id ?? r.body.folhaId;
    portalA = await ativar(pessoaA, CPF_A);
    portalB = await ativar(pessoaB, CPF_B);
    const l = await lista();
    expect(l).toMatchObject({
      competencia: COMPETENCIA,
      permissoes: { operar: true },
      holerites: [],
      pelaFicha: [],
      envios: [],
    });
    expect(l.pessoas).toHaveLength(3);
    const a = l.pessoas.find((p) => p.colaboradorId === pessoaA.id)!;
    expect(a).toMatchObject({ liquido: 200000, portal: "no_portal" });
    expect(
      l.pessoas.find((p) => p.colaboradorId === pessoaSemEmail.id)!.portal,
    ).toBe("sem_email");
  });

  it("papéis e empresas: gestor fora, financeiro só a situação, outra empresa 404", async () => {
    await get(base(), gestorA).expect(403);
    const f = await lista(financeiroA);
    expect(f.permissoes.operar).toBe(false);
    await get(`${base()}/cadastro`, financeiroA).expect(403);
    await post(`${base()}/envios`, financeiroA).send({}).expect(403);
    await post(`${base()}/publicar`, financeiroA).send({}).expect(403);
    await get(base(), rhB).expect(404);
    await get(`${base()}/cadastro`, rhB).expect(404);
    await post(`${base()}/envios`, rhB)
      .send({
        tipo: "mensal",
        origem: "individual",
        arquivos: [
          {
            nome: "a.pdf",
            paginas: 1,
            tamanho: 10,
            impressao: "ab".repeat(12),
          },
        ],
      })
      .expect(404);
    await get(base(), portalA).expect(403);
  });

  it("cadastro para a leitura: CPF e matrícula só de quem é da empresa", async () => {
    const r = await get(`${base()}/cadastro`, rhA).expect(200);
    expect(r.body.pessoas).toHaveLength(3);
    const a = r.body.pessoas.find(
      (p: { colaboradorId: string }) => p.colaboradorId === pessoaA.id,
    );
    expect(a).toMatchObject({ cpf: CPF_A, naFolha: true });
    expect(
      r.body.pessoas.some(
        (p: { colaboradorId: string }) => p.colaboradorId === pessoaDeB.id,
      ),
    ).toBe(false);
  });

  it("envio: recusa o que não é PDF, leitura fora da forma e pessoa de outra empresa; repetir não duplica", async () => {
    const envio = await iniciar();
    // Enquanto nada foi guardado, o envio não conta para ninguém.
    expect((await lista()).envios).toHaveLength(0);
    const id = randomUUID();
    const dados = {
      colaboradorId: pessoaA.id,
      paginas: [1],
      arquivo: "folha-sintetica.pdf",
      leitura: leitura(),
    };
    const naoPdf = await enviarItem(
      envio,
      id,
      Buffer.from("texto comum sintetico"),
      dados,
    ).expect(422);
    expect(naoPdf.body.codigo).toBe("holerite_nao_e_pdf");
    // CPF inteiro na leitura: recusado (só o mascarado é aceito).
    await enviarItem(envio, id, pdf(1), {
      ...dados,
      leitura: leitura({ cpfMascarado: "529.982.247-25" }),
    }).expect(422);
    await enviarItem(envio, id, pdf(1), {
      ...dados,
      colaboradorId: pessoaDeB.id,
    }).expect(404);
    await enviarItem(envio, id, pdf(1), dados).expect(200);
    await enviarItem(envio, id, pdf(1), dados).expect(200);
    // Mesmo id com outro conteúdo: não troca calado.
    await enviarItem(envio, id, pdf(99), dados).expect(404);
    const l = await lista();
    expect(l.holerites).toHaveLength(1);
    expect(l.holerites[0]).toMatchObject({
      id,
      colaboradorId: pessoaA.id,
      situacao: "em_conferencia",
      versao: 1,
      diferenca: false,
    });
    holA = id;
    // Antes de publicar, a pessoa não vê nada.
    expect(await doPortal(portalA)).toEqual([]);
  });

  it("página sem dono: não se confere; ligar dá o dono; quem já tem pede troca", async () => {
    const solta = await enviar(null, 2, {
      via: null,
      motivoSemDono: "sem_cpf",
      cpfMascarado: null,
    });
    expect(await um(solta)).toMatchObject({
      colaboradorId: null,
      versao: null,
    });
    const r = await situacao([solta], "conferir").expect(200);
    expect(r.body.alterados).toBe(0);
    const jaTem = await post(`${base()}/${solta}/ligar`, rhA)
      .send({ colaboradorId: pessoaA.id })
      .expect(409);
    expect(jaTem.body.codigo).toBe("holerite_ja_tem");
    await post(`${base()}/${solta}/ligar`, rhA)
      .send({ colaboradorId: pessoaDeB.id })
      .expect(404);
    await post(`${base()}/${solta}/ligar`, rhA)
      .send({ colaboradorId: pessoaB.id })
      .expect(200);
    expect(await um(solta)).toMatchObject({
      colaboradorId: pessoaB.id,
      versao: 1,
      situacao: "em_conferencia",
    });
    // Descartada: fica só no histórico da pessoa e nada vai ao Portal.
    await situacao([solta], "descartar").expect(200);
    expect(await um(solta)).toMatchObject({ situacao: "descartado" });
  });

  it("página com várias pessoas nunca é ligada a uma só", async () => {
    for (const motivoSemDono of ["listagem", "varias_pessoas_na_pagina"]) {
      const pagina = await enviar(null, 4, {
        via: null,
        motivoSemDono,
        cpfMascarado: null,
      });
      const r = await post(`${base()}/${pagina}/ligar`, rhA)
        .send({ colaboradorId: pessoaB.id, substituirAtual: true })
        .expect(422);
      expect(r.body.codigo).toBe("holerite_de_varias_pessoas");
      expect(await um(pagina)).toMatchObject({ colaboradorId: null });
      await situacao([pagina], "descartar").expect(200);
    }
  });

  it("conferência: líquido diferente da folha pede confirmação explícita", async () => {
    const id = await enviar(pessoaB.id, 3, { liquido: 190000 });
    expect((await um(id)).diferenca).toBe(true);
    const so = await situacao([holA, id], "conferir").expect(200);
    expect(so.body).toEqual({ alterados: 1, comDiferenca: [id] });
    expect((await um(holA)).situacao).toBe("conferido");
    const com = await situacao([id], "conferir", {
      comDiferenca: true,
    }).expect(200);
    expect(com.body).toEqual({ alterados: 1, comDiferenca: [] });
    expect(await um(id)).toMatchObject({
      situacao: "conferido",
      conferidoComDiferenca: true,
    });
    await situacao([id], "desconferir").expect(200);
    expect((await um(id)).situacao).toBe("em_conferencia");
    // Em conferência não é publicado.
    const p = await publicar([id]).expect(200);
    expect(p.body.publicados).toEqual([]);
    expect(await doPortal(portalB)).toEqual([]);
    await situacao([id], "descartar").expect(200);
  });

  it("publicar: vai ao Portal da pessoa certa, com um aviso sem valores", async () => {
    const r = await publicar([holA]).expect(200);
    expect(r.body).toMatchObject({
      publicados: [holA],
      falhas: [],
      avisados: 1,
      convidados: 0,
      semAviso: 0,
    });
    const [item, ...resto] = await doPortal(portalA);
    expect(resto).toEqual([]);
    expect(item).toMatchObject({
      competencia: COMPETENCIA,
      tipo: "mensal",
      disponivel: true,
      pedeConfirmacao: true,
      confirmadoEm: null,
    });
    expect(await doPortal(portalB)).toEqual([]);
    await get(`/v1/portal/eu/documentos/${item!.id}/arquivo`, portalB).expect(
      404,
    );
    const emails = await prisma.emailEnvio.findMany({
      where: { origem: "holerite_publicado", origemId: holA },
    });
    expect(emails).toHaveLength(1);
    expect(emails[0]!.destinatario).toBe(pessoaA.email);
    expect(`${emails[0]!.texto}${emails[0]!.html}`).not.toMatch(
      /2\.000|200000|R\$/,
    );
    // Publicar de novo não faz nada.
    const dnv = await publicar([holA]).expect(200);
    expect(dnv.body.publicados).toEqual([]);
  });

  it("ficha: o que a Folha publicou não é trocado nem removido por lá", async () => {
    const docs = await get(
      `/v1/colaboradores/${pessoaA.id}/documentos`,
      rhA,
    ).expect(200);
    const doc = (docs.body as { id: string; categoria: string }[]).find(
      (d) => d.categoria === "holerite",
    )!;
    const r = await comCsrf(
      agent().delete(`/v1/colaboradores/${pessoaA.id}/documentos/${doc.id}`),
      rhA,
    ).expect(422);
    expect(r.body.codigo).toBe("documento_holerite_da_folha");
    expect(await doPortal(portalA)).toHaveLength(1);
  });

  it("lembrete só a quem não abriu, no máximo um por dia; abrir e confirmar ficam registrados uma vez", async () => {
    const l1 = await post(`${base()}/lembrar`, rhA)
      .send({ tipo: "mensal" })
      .expect(200);
    expect(l1.body).toEqual({ lembrados: 1, semAcesso: 0 });
    const l2 = await post(`${base()}/lembrar`, rhA)
      .send({ tipo: "mensal" })
      .expect(200);
    expect(l2.body.lembrados).toBe(0);

    const [item] = await doPortal(portalA);
    const arquivo = await get(
      `/v1/portal/eu/documentos/${item!.id}/arquivo`,
      portalA,
    ).expect(200);
    expect(arquivo.headers["content-type"]).toContain("application/pdf");
    const visto = (await um(holA)).vistoEm;
    expect(visto).not.toBeNull();
    await get(`/v1/portal/eu/documentos/${item!.id}/arquivo`, portalA).expect(
      200,
    );
    expect((await um(holA)).vistoEm).toBe(visto);

    const rota = `/v1/portal/eu/holerites/${item!.id}/confirmar`;
    await post(rota, portalB).send().expect(404);
    await post(rota, rhA).send().expect(403);
    const aConfirmar = async () =>
      (await get("/v1/portal/eu", portalA).expect(200)).body.pendencias
        .holeritesAConfirmar;
    expect(await aConfirmar()).toBe(1);
    const c1 = await post(rota, portalA).send().expect(200);
    expect(await aConfirmar()).toBe(0);
    const c2 = await post(rota, portalA).send().expect(200);
    expect(c2.body.confirmadoEm).toBe(c1.body.confirmadoEm);
    expect((await um(holA)).confirmadoEm).toBe(c1.body.confirmadoEm);
    expect(
      await prisma.holeriteAcao.count({ where: { holeriteId: holA } }),
    ).toBe(2);
  });

  it("troca: a versão nova substitui a do Portal e avisa com o motivo", async () => {
    const novo = await enviar(pessoaA.id, 4);
    expect((await um(novo)).versao).toBe(2);
    // A anterior continua no Portal até a nova ser publicada.
    expect((await um(holA)).situacao).toBe("no_portal");
    await situacao([novo], "conferir").expect(200);
    await publicar([novo], { motivo: "Correção sintética" }).expect(200);
    expect(await um(holA)).toMatchObject({
      situacao: "substituido",
      motivo: "Correção sintética",
    });
    const itens = await doPortal(portalA);
    expect(itens).toHaveLength(1);
    expect(itens[0]!.confirmadoEm).toBeNull();
    const email = await prisma.emailEnvio.findFirstOrThrow({
      where: { origem: "holerite_publicado", origemId: novo },
    });
    expect(email.assunto).toContain("foi atualizado");
    expect(email.texto).toContain("Correção sintética");

    // Retirar exige motivo e tira do Portal; o histórico fica com o RH.
    await post(`${base()}/retirar`, rhA)
      .send({ ids: [novo] })
      .expect(422);
    const r = await post(`${base()}/retirar`, rhA)
      .send({ ids: [novo], motivo: "Enviado por engano" })
      .expect(200);
    expect(r.body.retirados).toBe(1);
    expect(await doPortal(portalA)).toEqual([]);
    expect((await um(novo)).situacao).toBe("retirado");
    await get(`${base()}/${novo}/arquivo`, rhA).expect(200);
    await get(`${base()}/${novo}/arquivo`, financeiroA).expect(403);
  });

  it("tipos diferentes ficam lado a lado; dois pedidos juntos publicam uma vez", async () => {
    const mensal = await enviar(pessoaA.id, 5);
    const ferias = await enviar(pessoaA.id, 6, {}, "ferias");
    await situacao([mensal, ferias], "conferir").expect(200);
    const [x, y] = await Promise.all([
      publicar([mensal, ferias], { avisar: false }),
      publicar([mensal, ferias], { avisar: false }),
    ]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect([...x.body.falhas, ...y.body.falhas]).toEqual([]);
    const ids = [...x.body.publicados, ...y.body.publicados].sort();
    expect(ids).toEqual([mensal, ferias].sort());
    const itens = await doPortal(portalA);
    expect(itens.map((i) => i.tipo).sort()).toEqual(["ferias", "mensal"]);
    expect(
      await prisma.versaoDocumentoColaborador.count({
        where: { documento: { colaboradorId: pessoaA.id, removidoEm: null } },
      }),
    ).toBe(2);
  });

  it("convite junto da publicação: só a quem ainda não acessa e tem e-mail", async () => {
    const id = await enviar(pessoaSemEmail.id, 7);
    await situacao([id], "conferir").expect(200);
    const r = await publicar([id], { convidar: true }).expect(200);
    expect(r.body).toMatchObject({
      publicados: [id],
      avisados: 0,
      convidados: 0,
      semAviso: 1,
    });
  });

  it("trilha: só ids, sem nome, CPF, valor ou motivo", async () => {
    const eventos = await prisma.auditEvent.findMany({
      where: { resource: "folha_holerite" },
    });
    const acoes = new Set(eventos.map((e) => e.action as string));
    for (const a of [
      "folha_holerite_enviado",
      "folha_holerite_consultado",
      "folha_holerite_conferido",
      "folha_holerite_desconferido",
      "folha_holerite_ligado",
      "folha_holerite_descartado",
      "folha_holerite_publicado",
      "folha_holerite_retirado",
      "folha_holerite_lembrado",
      "portal_holerite_confirmado",
    ])
      expect(acoes.has(a)).toBe(true);
    expect(eventos.every((e) => e.companyId === empresaA)).toBe(true);
    const texto = JSON.stringify(eventos);
    for (const proibido of [
      "Pessoa Holerite",
      CPF_A,
      pessoaA.email,
      "Correção sintética",
      "Enviado por engano",
      "folha-sintetica",
    ])
      expect(texto).not.toContain(proibido);
  });
});
