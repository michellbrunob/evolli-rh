import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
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
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { aplicarLimiteDoCorpo } from "../src/common/corpo-json";
import {
  hojeEmSaoPaulo,
  somarMeses,
} from "../src/pessoas/ausencias/calculo-ausencias";
import {
  TRANSPORTE_DE_EMAIL,
  TransporteFalso,
} from "../src/email/transporte-email";
import { FilaDeEmail } from "../src/email/fila-de-email.service";
import { ConfiguracaoEmailService } from "../src/email/configuracao-email.service";
import { CifraDeSegredos } from "../src/email/cifra-de-segredos";
import { montarEmail } from "../src/email/modelo-email";
import {
  provisionarMaster,
  RecusaDoProvisionamento,
} from "../src/bootstrap/provisionar-master.core";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T221 — E-mail do sistema e Administração do Sistema: a guarda só do
 * `master_tecnico` (403 para os demais), a configuração do e-mail (senha só
 * de escrita, cifrada), a fila (sem configuração, lista permitida, limite
 * de 24 h, prioridade e novas tentativas), a recuperação de senha pela
 * fila, as contas master ocultas, o acesso total do master com a trilha das
 * leituras sensíveis e o comando `provisionar:master`.
 *
 * Transporte FALSO: nenhum e-mail sai. Dados sintéticos (`example.test`).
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
const SENHA_PADRAO = "Sistema!Sintetico#2026";
const SENHA_SMTP = "senha-smtp-sintetica-que-nunca-sai";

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

describe("T221 — E-mail e Administração do Sistema (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let fila: FilaDeEmail;
  const transporte = new TransporteFalso();
  let master: Credencial;
  let masterId: string;
  let rhA: Credencial;
  let empresaA: string;
  const outros: [string, Credencial][] = [];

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
  const get = (rota: string, c: Credencial) =>
    agent().get(rota).set("Cookie", c.cookie);

  async function criarDireto(
    email: string,
    role: string,
    companyId: string | null,
  ) {
    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    const u = await prisma.accessUser.create({
      data: {
        email,
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: role as never,
        companyId,
        status: "active",
      },
    });
    return { cred: await login(email), id: u.id };
  }

  const configuracaoValida = {
    host: "smtp.example.test",
    porta: 587,
    seguranca: "starttls",
    usuario: "envio@example.test",
    senha: SENHA_SMTP,
    remetenteNome: "Evolli",
    remetenteEndereco: "envio@example.test",
    urlDoSistema: "https://rh.example.test",
    destinosPermitidos: ["@example.test", "ana@example.com"],
    limite24h: 100,
  };

  beforeAll(async () => {
    process.env.EVOLLI_CHAVE_SEGREDOS = randomBytes(32).toString("base64");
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
    })
      .overrideProvider(TRANSPORTE_DE_EMAIL)
      .useValue(transporte)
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
    fila = app.get(FilaDeEmail);

    const m = await criarDireto(
      "ana.master@example.test",
      "master_tecnico",
      null,
    );
    master = m.cred;
    masterId = m.id;
    empresaA = (
      await post("/v1/empresas", master)
        .send({ codigo: "SISA", nome: "Empresa Sintética A" })
        .expect(201)
    ).body.id as string;
    await post("/v1/users", master)
      .send({
        email: "rh.sisa@example.test",
        password: SENHA_PADRAO,
        role: "rh",
        companyId: empresaA,
      })
      .expect(201);
    rhA = await login("rh.sisa@example.test");
    outros.push(["rh", rhA]);
    for (const papel of [
      "admin_tecnico",
      "dp",
      "gestor",
      "financeiro",
      "colaborador",
      "auditor",
      "dpo",
    ]) {
      const companyId = papel === "admin_tecnico" ? null : empresaA;
      outros.push([
        papel,
        (await criarDireto(`${papel}.sisa@example.test`, papel, companyId))
          .cred,
      ]);
    }
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  beforeEach(async () => {
    transporte.enviadas.length = 0;
    transporte.falharCom = null;
    await prisma.emailEnvio.deleteMany({});
  });

  const ROTAS: [string, string, Record<string, unknown>?][] = [
    ["get", "/v1/sistema/integracoes"],
    ["get", "/v1/sistema/email"],
    ["put", "/v1/sistema/email", { host: "smtp.example.test" }],
    ["post", "/v1/sistema/email/teste", {}],
    ["get", "/v1/sistema/email/teste/00000000-0000-4000-8000-000000000000"],
    ["get", "/v1/sistema/contas-internas"],
    ["get", "/v1/sistema/armazenamento"],
    ["get", "/v1/sistema/operacao"],
  ];

  describe("guarda: só o master_tecnico", () => {
    it("todos os demais papéis recebem 403 em todas as rotas, e nada muda", async () => {
      for (const [papel, cred] of outros) {
        for (const [metodo, rota, corpo] of ROTAS) {
          const t =
            metodo === "get"
              ? get(rota, cred)
              : (metodo === "put" ? put : post)(rota, cred).send(corpo ?? {});
          const r = await t;
          expect([papel, rota, r.status]).toEqual([papel, rota, 403]);
        }
      }
      expect(await prisma.configuracaoEmail.count()).toBe(0);
      expect(await prisma.emailEnvio.count()).toBe(0);
      const negacoes = await prisma.auditEvent.count({
        where: {
          action: "authorization_denied",
          resource: "administracao_sistema",
        },
      });
      expect(negacoes).toBeGreaterThanOrEqual(outros.length * ROTAS.length);
    });

    it("sem sessão: 401", async () => {
      await agent().get("/v1/sistema/email").expect(401);
    });

    it("o master acessa as seções de leitura", async () => {
      const integ = await get("/v1/sistema/integracoes", master).expect(200);
      expect(integ.body.integracoes[0]).toMatchObject({
        id: "secullum",
        estado: "em_desenvolvimento",
      });
      const arm = await get("/v1/sistema/armazenamento", master).expect(200);
      expect(arm.body.variaveis.map((v: { nome: string }) => v.nome)).toContain(
        "R2_BUCKET",
      );
      for (const v of arm.body.variaveis)
        expect(Object.keys(v).sort()).toEqual(["nome", "presente"]);
      const op = await get("/v1/sistema/operacao", master).expect(200);
      expect(op.body.servicos).toMatchObject({ api: "ok", banco: "ok" });
      expect(JSON.stringify(op.body)).not.toContain(APP_PASSWORD);
      const contas = await get("/v1/sistema/contas-internas", master).expect(
        200,
      );
      expect(contas.body.contas).toEqual([
        expect.objectContaining({
          id: masterId,
          email: "ana.master@example.test",
        }),
      ]);
    });
  });

  describe("E-mail: configuração", () => {
    it("sem configuração: não configurado, com o que falta; nada sai e o envio fica pendente", async () => {
      const r = await get("/v1/sistema/email", master).expect(200);
      expect(r.body).toMatchObject({
        configurado: false,
        origem: "nenhuma",
        modoTeste: true,
        limite24h: 100,
      });
      expect(r.body.faltas).toContain("SMTP_HOST");
      const e = await fila.enfileirar({
        categoria: "convite",
        destinatario: "bia@example.test",
        assunto: "x",
        conteudo: montarEmail({ empresa: "E", titulo: "t", paragrafos: ["p"] }),
      });
      expect(e?.situacao).toBe("pendente");
      const p = await fila.processar();
      expect(p.motivo).toBe("sem_configuracao");
      expect(transporte.enviadas).toHaveLength(0);
      expect((await prisma.emailEnvio.findFirstOrThrow()).situacao).toBe(
        "pendente",
      );
    });

    it("sem EVOLLI_CHAVE_SEGREDOS a senha é recusada (e nada é gravado)", async () => {
      const cfg = app.get(ConfiguracaoEmailService);
      const original = cfg.cifra;
      (cfg as unknown as { cifra: CifraDeSegredos }).cifra =
        new CifraDeSegredos({});
      try {
        const r = await put("/v1/sistema/email", master)
          .send(configuracaoValida)
          .expect(422);
        expect(JSON.stringify(r.body)).not.toContain(SENHA_SMTP);
        expect(await prisma.configuracaoEmail.count()).toBe(0);
      } finally {
        (cfg as unknown as { cifra: CifraDeSegredos }).cifra = original;
      }
    });

    it("campos inválidos: 422 por campo, sem refletir valor", async () => {
      const r = await put("/v1/sistema/email", master)
        .send({
          ...configuracaoValida,
          porta: 70000,
          remetenteEndereco: "sem-arroba",
          urlDoSistema: "javascript:x",
          destinosPermitidos: ["nada"],
        })
        .expect(422);
      const campos = (r.body.erros as { campo: string }[])
        .map((e) => e.campo)
        .sort();
      expect(campos).toEqual([
        "destinosPermitidos",
        "porta",
        "remetenteEndereco",
        "urlDoSistema",
      ]);
    });

    it("salva: a senha é cifrada no banco, nunca volta na API e a trilha não tem valor", async () => {
      const r = await put("/v1/sistema/email", master)
        .send(configuracaoValida)
        .expect(200);
      expect(r.body).toMatchObject({ configurado: true, origem: "tela" });
      expect(r.body.tela.senhaDefinida).toBe(true);
      expect(r.body.tela.senhaDefinidaEm).toEqual(expect.any(String));
      expect(JSON.stringify(r.body)).not.toContain(SENHA_SMTP);
      const g = await get("/v1/sistema/email", master).expect(200);
      expect(JSON.stringify(g.body)).not.toContain(SENHA_SMTP);
      const linha = await prisma.configuracaoEmail.findUniqueOrThrow({
        where: { id: "sistema" },
      });
      expect(linha.senhaCifrada).not.toContain(SENHA_SMTP);
      expect(linha.senhaCifrada?.startsWith("v1.")).toBe(true);
      const eventos = await prisma.auditEvent.findMany({
        where: { action: "sistema_email_configuracao_alterada" },
      });
      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({
        resource: "configuracao_email",
        resourceId: "sistema",
        actorUserId: masterId,
      });
      expect(JSON.stringify(eventos)).not.toMatch(
        /smtp\.example|senha-smtp|envio@/,
      );
      // Salvar de novo sem senha mantém a gravada.
      await put("/v1/sistema/email", master)
        .send({ ...configuracaoValida, senha: "" })
        .expect(200);
      const depois = await prisma.configuracaoEmail.findUniqueOrThrow({
        where: { id: "sistema" },
      });
      expect(depois.senhaCifrada).toBe(linha.senhaCifrada);
    });

    it("envio de teste: enfileira, sai pelo transporte (com a senha decifrada só lá) e fica na trilha", async () => {
      const r = await post("/v1/sistema/email/teste", master)
        .send({ destinatario: "bia@example.test" })
        .expect(202);
      expect(r.body.situacao).toBe("pendente");
      await fila.processar();
      const a = await get(
        `/v1/sistema/email/teste/${r.body.id}`,
        master,
      ).expect(200);
      expect(a.body).toMatchObject({ situacao: "enviado", tentativas: 1 });
      expect(transporte.enviadas).toHaveLength(1);
      expect(transporte.enviadas[0]!.html).toContain(
        'href="https://rh.example.test/#/"',
      );
      const linha = await prisma.emailEnvio.findUniqueOrThrow({
        where: { id: r.body.id },
      });
      expect(linha.html).toBeNull();
      expect(linha.texto).toBeNull();
      expect(
        await prisma.auditEvent.count({
          where: {
            action: "sistema_email_teste_enviado",
            resourceId: r.body.id,
          },
        }),
      ).toBe(1);
    });
  });

  describe("E-mail: a fila (D3, D4, R-01, R-02)", () => {
    const pedir = (
      categoria: "senha" | "convite" | "lembrete" | "aviso",
      destinatario = "bia@example.test",
    ) =>
      fila.enfileirar({
        categoria,
        destinatario,
        assunto: categoria,
        conteudo: montarEmail({
          empresa: "E",
          titulo: categoria,
          paragrafos: ["p"],
        }),
      });

    beforeAll(async () => {
      await prisma.configuracaoEmail.update({
        where: { id: "sistema" },
        data: {
          limite24h: 100,
          destinosPermitidos: ["@example.test", "ana@example.com"],
        },
      });
    });

    it("D3: fora da lista permitida = bloqueado pelo modo de teste, sem conteúdo guardado", async () => {
      const fora = await pedir("convite", "joao@example.org");
      expect(fora?.situacao).toBe("bloqueado_teste");
      const linha = await prisma.emailEnvio.findUniqueOrThrow({
        where: { id: fora!.id },
      });
      expect(linha.html).toBeNull();
      const dentro = await pedir("convite", "ana@example.com");
      await fila.processar();
      expect(transporte.enviadas.map((e) => e.para)).toEqual([
        "ana@example.com",
      ]);
      expect(
        (
          await prisma.emailEnvio.findUniqueOrThrow({
            where: { id: dentro!.id },
          })
        ).situacao,
      ).toBe("enviado");
    });

    it("R-02: no máximo o limite em 24 h contínuas; o excedente espera", async () => {
      await prisma.configuracaoEmail.update({
        where: { id: "sistema" },
        data: { limite24h: 2 },
      });
      try {
        // Um envio de 23 h atrás ainda ocupa a janela.
        const base = new Date();
        await prisma.emailEnvio.create({
          data: {
            categoria: "convite",
            prioridade: 1,
            destinatario: "x@example.test",
            assunto: "antigo",
            situacao: "enviado",
            enviadoEm: new Date(base.getTime() - 23 * 60 * 60 * 1000),
          },
        });
        await prisma.emailEnvio.create({
          data: {
            categoria: "convite",
            prioridade: 1,
            destinatario: "y@example.test",
            assunto: "fora da janela",
            situacao: "enviado",
            enviadoEm: new Date(base.getTime() - 25 * 60 * 60 * 1000),
          },
        });
        await pedir("convite");
        await pedir("convite");
        await pedir("convite");
        const agora = new Date(Date.now() + 1000);
        const r = await fila.processar(agora);
        expect(r).toMatchObject({ enviados: 1, motivo: "limite" });
        expect(
          await prisma.emailEnvio.count({ where: { situacao: "pendente" } }),
        ).toBe(2);
        expect(await fila.usadosNaJanela(agora)).toBe(2);
      } finally {
        await prisma.configuracaoEmail.update({
          where: { id: "sistema" },
          data: { limite24h: 100 },
        });
      }
    });

    it("D4: prioridade senha → convite → lembrete/aviso, mesmo chegando depois", async () => {
      await prisma.configuracaoEmail.update({
        where: { id: "sistema" },
        data: { limite24h: 1 },
      });
      try {
        await pedir("aviso");
        await pedir("lembrete");
        await pedir("convite");
        await pedir("senha");
        await fila.processar();
        expect(transporte.enviadas.map((e) => e.assunto)).toEqual(["senha"]);
        await prisma.emailEnvio.updateMany({
          where: { situacao: "enviado" },
          data: { enviadoEm: new Date(Date.now() - 25 * 3600 * 1000) },
        });
        await fila.processar();
        expect(transporte.enviadas.map((e) => e.assunto)).toEqual([
          "senha",
          "convite",
        ]);
      } finally {
        await prisma.configuracaoEmail.update({
          where: { id: "sistema" },
          data: { limite24h: 100 },
        });
      }
    });

    it("R-01: falha volta à fila com espera crescente e só o código do erro", async () => {
      transporte.falharCom = "EAUTH";
      const e = await pedir("convite");
      const agora = new Date();
      await fila.processar(agora);
      let linha = await prisma.emailEnvio.findUniqueOrThrow({
        where: { id: e!.id },
      });
      expect(linha).toMatchObject({
        situacao: "pendente",
        tentativas: 1,
        ultimoErro: "EAUTH",
      });
      const primeira = linha.proximaTentativaEm.getTime() - agora.getTime();
      expect(primeira).toBeGreaterThan(0);
      // Antes da hora, não tenta de novo.
      await fila.processar(agora);
      linha = await prisma.emailEnvio.findUniqueOrThrow({
        where: { id: e!.id },
      });
      expect(linha.tentativas).toBe(1);
      const depois = new Date(linha.proximaTentativaEm.getTime() + 1000);
      await fila.processar(depois);
      linha = await prisma.emailEnvio.findUniqueOrThrow({
        where: { id: e!.id },
      });
      expect(linha.tentativas).toBe(2);
      expect(
        linha.proximaTentativaEm.getTime() - depois.getTime(),
      ).toBeGreaterThan(primeira);
      // Até o máximo; então "falhou" e o conteúdo some.
      for (let i = 0; i < 5; i += 1) {
        linha = await prisma.emailEnvio.findUniqueOrThrow({
          where: { id: e!.id },
        });
        if (linha.situacao !== "pendente") break;
        await fila.processar(
          new Date(linha.proximaTentativaEm.getTime() + 1000),
        );
      }
      linha = await prisma.emailEnvio.findUniqueOrThrow({
        where: { id: e!.id },
      });
      expect(linha).toMatchObject({
        situacao: "falhou",
        tentativas: 5,
        html: null,
        texto: null,
      });
    });
  });

  describe("R-05: recuperação de senha pela fila", () => {
    it("conta existente: e-mail de senha na fila (prioridade 0, com validade); resposta neutra", async () => {
      const a = await agent()
        .post("/v1/auth/password/forgot")
        .send({ email: "rh.sisa@example.test" })
        .expect(202);
      const b = await agent()
        .post("/v1/auth/password/forgot")
        .send({ email: "ninguem@example.test" })
        .expect(202);
      expect(a.body).toEqual(b.body);
      const envios = await prisma.emailEnvio.findMany({
        where: { categoria: "senha" },
      });
      expect(envios).toHaveLength(1);
      expect(envios[0]).toMatchObject({
        destinatario: "rh.sisa@example.test",
        prioridade: 0,
      });
      expect(envios[0]!.expiraEm).not.toBeNull();
      expect(envios[0]!.html).toContain("#/redefinir-senha?token=");
      await fila.processar();
      expect(transporte.enviadas[0]!.texto).toContain(
        "https://rh.example.test/#/redefinir-senha?token=",
      );
    });

    it("link vencido não sai mais", async () => {
      await agent()
        .post("/v1/auth/password/forgot")
        .send({ email: "dp.sisa@example.test" })
        .expect(202);
      await fila.processar(new Date(Date.now() + 21 * 60 * 1000));
      expect(transporte.enviadas).toHaveLength(0);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { categoria: "senha" },
      });
      expect(e).toMatchObject({ situacao: "expirado", html: null });
    });
  });

  describe("R-07: onboarding — enviar teste para mim", () => {
    it("vai para o e-mail de quem pede, com o texto da etapa", async () => {
      await post("/v1/pesquisas/onboarding/teste-de-email", rhA)
        .send({
          assunto: "Como foi o começo?",
          titulo: "Queremos ouvir você",
          mensagem: "Linha 1.\n\nLinha 2.",
        })
        .expect(202);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { categoria: "teste" },
      });
      expect(e.destinatario).toBe("rh.sisa@example.test");
      expect(e.assunto).toBe("[Teste] Como foi o começo?");
      expect(e.html).toContain("Queremos ouvir você");
    });

    it("o master técnico (sem ser RH/DP da empresa) não envia o teste", async () => {
      await post("/v1/pesquisas/onboarding/teste-de-email", master)
        .send({})
        .expect(403);
    });
  });

  describe("contas master ocultas", () => {
    it("rh não vê a conta master na listagem; rh e admin_tecnico recebem 404 por id", async () => {
      const lista = await get("/v1/users?limit=100", rhA).expect(200);
      expect(JSON.stringify(lista.body)).not.toContain(
        "ana.master@example.test",
      );
      const admin = outros.find(([p]) => p === "admin_tecnico")![1];
      for (const cred of [rhA, admin]) {
        await patch(`/v1/users/${masterId}/role`, cred)
          .send({ role: "rh" })
          .expect(404);
        await post(`/v1/users/${masterId}/disable`, cred).send({}).expect(404);
      }
      // A listagem do admin_tecnico continua negada como antes.
      await get("/v1/users", admin).expect(403);
    });

    it("o master vê as contas master", async () => {
      const lista = await get("/v1/users?limit=100", master).expect(200);
      expect(JSON.stringify(lista.body)).toContain("ana.master@example.test");
    });

    it("T030: ninguém vira master pelas rotas comuns, nem pelo próprio master", async () => {
      const r = await post("/v1/users", master).send({
        email: "novo.master@example.test",
        password: SENHA_PADRAO,
        role: "master_tecnico",
      });
      expect([400, 403]).toContain(r.status);
      expect(
        await prisma.accessUser.count({
          where: { email: "novo.master@example.test" },
        }),
      ).toBe(0);
    });
  });

  describe("acesso total do master, com trilha das leituras sensíveis", () => {
    it("lê ficha, salários e documentos de uma empresa; cada leitura sensível vai para a trilha", async () => {
      const ADMISSAO = somarMeses(hojeEmSaoPaulo(), -6);
      const r = await post("/v1/colaboradores", rhA)
        .send({
          ...camposObrigatoriosAdmissao(),
          ...(await lotacaoMinima(appUrl, empresaA)),
          nome: "Pessoa Sistema A",
          empresaId: empresaA,
          tipo: "clt",
          dataAdmissao: ADMISSAO,
          motivoCodigo: "admissao_inicial",
        })
        .expect(201);
      await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, rhA)
        .send()
        .expect(201);
      const pessoa = r.body.id as string;
      const masterA = (
        await criarDireto("bruno.master@example.test", "master_tecnico", null)
      ).cred;
      await post("/v1/auth/contexto/empresa", masterA)
        .send({ empresaId: empresaA })
        .expect(200);
      await get(`/v1/colaboradores/${pessoa}/dados-pessoais`, masterA).expect(
        200,
      );
      await get(`/v1/colaboradores/${pessoa}/salarios`, masterA).expect(200);
      await get(`/v1/colaboradores/${pessoa}/documentos`, masterA).expect(200);
      const trilha = await prisma.auditEvent.findMany({
        where: { action: "master_leitura_sensivel", resourceId: pessoa },
        orderBy: { occurredAt: "asc" },
      });
      expect(trilha.map((t) => t.resource)).toEqual([
        "dados_pessoais_colaborador",
        "contrato_vinculo",
        "documento_colaborador",
      ]);
      // Os demais papéis seguem como estavam: o gestor não lê salários.
      const gestor = outros.find(([p]) => p === "gestor")![1];
      await get(`/v1/colaboradores/${pessoa}/salarios`, gestor).expect(403);
    });
  });

  describe("provisionar:master (banco de teste)", () => {
    const hash = async (s: string) => `hash-sintetico:${s.length}`;

    it("recusa e-mail genérico e produção sem --confirmar", async () => {
      await expect(
        provisionarMaster(
          prisma,
          { email: "admin@example.test", nome: null, confirmar: false },
          { ambiente: {}, hash },
        ),
      ).rejects.toBeInstanceOf(RecusaDoProvisionamento);
      await expect(
        provisionarMaster(
          prisma,
          { email: "carla.souza@example.test", nome: null, confirmar: false },
          { ambiente: { NODE_ENV: "production" }, hash },
        ),
      ).rejects.toThrow("--confirmar");
      expect(
        await prisma.accessUser.count({
          where: { email: "carla.souza@example.test" },
        }),
      ).toBe(0);
    });

    it("cria com senha aleatória (só no retorno) e registra na trilha só o id", async () => {
      const r = await provisionarMaster(
        prisma,
        { email: "carla.souza@example.test", nome: "Carla", confirmar: true },
        { ambiente: { NODE_ENV: "production" }, hash },
      );
      expect(r.acao).toBe("criada");
      expect(r.senha!.length).toBeGreaterThanOrEqual(32);
      const u = await prisma.accessUser.findUniqueOrThrow({
        where: { id: r.userId },
      });
      expect(u).toMatchObject({
        role: "master_tecnico",
        companyId: null,
        nomeExibicao: "Carla",
      });
      const e = await prisma.auditEvent.findFirstOrThrow({
        where: { action: "master_conta_provisionada", resourceId: r.userId },
      });
      expect(JSON.stringify(e)).not.toContain(r.senha!);
      expect(JSON.stringify(e)).not.toContain("carla.souza");
    });

    it("promove conta existente (senha mantida, sessões encerradas)", async () => {
      const antes = await prisma.accessUser.findUniqueOrThrow({
        where: { email: "financeiro.sisa@example.test" },
      });
      const r = await provisionarMaster(
        prisma,
        { email: "financeiro.sisa@example.test", nome: null, confirmar: false },
        { ambiente: {}, hash },
      );
      expect(r).toMatchObject({
        acao: "promovida",
        senha: null,
        userId: antes.id,
      });
      const depois = await prisma.accessUser.findUniqueOrThrow({
        where: { id: antes.id },
      });
      expect(depois).toMatchObject({
        role: "master_tecnico",
        companyId: null,
        passwordHash: antes.passwordHash,
      });
      expect(
        await prisma.accessSession.count({
          where: { userId: antes.id, revokedAt: null },
        }),
      ).toBe(0);
      const de_novo = await provisionarMaster(
        prisma,
        { email: "financeiro.sisa@example.test", nome: null, confirmar: false },
        { ambiente: {}, hash },
      );
      expect(de_novo.acao).toBe("ja_era_master");
    });
  });
});
