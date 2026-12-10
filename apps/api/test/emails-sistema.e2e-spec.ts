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
import {
  TRANSPORTE_DE_EMAIL,
  TransporteFalso,
} from "../src/email/transporte-email";
import { PdiAvisosService } from "../src/desenvolvimento/pdi-avisos.service";
import { FilaDeEmail } from "../src/email/fila-de-email.service";
import { montarEmail } from "../src/email/modelo-email";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { aplicarLimiteDoCorpo } from "../src/common/corpo-json";
import {
  dataDoDia,
  ehFeriadoNacional,
  hojeEmSaoPaulo,
  somarDias,
  somarMeses,
} from "../src/pessoas/ausencias/calculo-ausencias";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T226 — E-mails do sistema (paridade com a referência), pela fila da T221:
 * senha em 30 min de uso único, convite de conta do painel, convite do
 * Portal, conta bancária do Portal, comunicado de férias com escolha, aviso
 * ao gestor, 1:1 agrupada e PDI. PostgreSQL real e efêmero
 * (Testcontainers). **Todos os dados são sintéticos** (`example.test`).
 *
 * O e-mail fica "configurado" pelo ambiente, com a lista permitida só para
 * `@example.test`: o que vai para outro domínio fica `bloqueado_teste`. A
 * fila não processa sozinha nos testes (nada sai por SMTP).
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
const SENHA_NOVA = "uma frase sintetica bem longa 2027";
const SENHA_DO_PORTAL = "Portal2026sintetica";
/** CPF sintético válido (dígitos verificadores corretos). */
const CPF_A = "52998224725";

const HOJE = hojeEmSaoPaulo();
const ADMISSAO = somarMeses(HOJE, -14);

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

describe("T226 — E-mails do sistema (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let migratorUrl: string;
  let master: Credencial;
  let rhA: Credencial;
  let empresaA: string;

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
  const patch = (rota: string, c: Credencial) =>
    comCsrf(agent().patch(rota), c);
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

  /** Admite uma pessoa ativa (CLT, 14 meses de casa) com e-mail pessoal. */
  async function admitir(
    empresaId: string,
    cred: Credencial,
    extra: { email?: string; cpf?: string } = {},
  ): Promise<{ id: string; email: string; nome: string }> {
    const base = camposObrigatoriosAdmissao();
    const email = extra.email ?? base.contatos.emailPessoal;
    const nome = `Pessoa Email ${Math.random().toString(36).slice(2, 7)}`;
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...base,
        ...(await lotacaoMinima(appUrl, empresaId)),
        contatos: { ...base.contatos, emailPessoal: email },
        ...(extra.cpf
          ? { perfilPessoal: { dataNascimento: "1990-01-15", cpf: extra.cpf } }
          : {}),
        nome,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
      .send()
      .expect(201);
    return { id: r.body.id, email, nome };
  }

  /** O token do link no último e-mail para `destinatario` (categoria). */
  async function tokenDoEmail(
    destinatario: string,
    categoria: string,
  ): Promise<string> {
    const e = await prisma.emailEnvio.findFirstOrThrow({
      where: { destinatario, categoria },
      orderBy: { criadoEm: "desc" },
    });
    const casado = /#\/redefinir-senha\?token=([A-Za-z0-9_%-]+)/.exec(
      e.texto ?? "",
    );
    return decodeURIComponent(casado![1]!);
  }

  /** Convida a pessoa e ativa a conta do Portal (CPF + senha). */
  async function contaDoPortal(pessoa: {
    id: string;
    email: string;
    cpf: string;
  }): Promise<Credencial> {
    await post("/v1/portal/convites", rhA)
      .send({ colaboradorIds: [pessoa.id] })
      .expect(200);
    const e = await prisma.emailEnvio.findFirstOrThrow({
      where: { destinatario: pessoa.email, categoria: "convite" },
      orderBy: { criadoEm: "desc" },
    });
    const token = decodeURIComponent(
      /#\/portal\/ativar\?token=([A-Za-z0-9_%-]+)/.exec(e.texto ?? "")![1]!,
    );
    const r = await publico("/v1/portal/ativacao/concluir")
      .send({
        token,
        cpf: pessoa.cpf,
        senha: SENHA_DO_PORTAL,
        aceiteTermos: true,
      })
      .expect(200);
    return credencialDe(r);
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
    // E-mail configurado pelo ambiente; só @example.test recebe (D3, T221).
    process.env.SMTP_HOST = "smtp.example.test";
    process.env.EMAIL_REMETENTE = "nao-responda@example.test";
    process.env.EMAIL_URL_DO_SISTEMA = "https://evolli.example.test";
    process.env.EMAIL_DESTINOS_PERMITIDOS = "@example.test";
    prisma = new PrismaClient({ datasources: { db: { url: appUrl } } });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ARMAZENAMENTO_DE_DOCUMENTOS)
      .useValue(new ArmazenamentoEmMemoria())
      .overrideProvider(VERIFICADOR_DE_ARQUIVOS)
      .useValue(new VerificadorFalso())
      .overrideProvider(TRANSPORTE_DE_EMAIL)
      .useValue(new TransporteFalso())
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
      "master.emails@example.test",
      "master_tecnico",
      null,
    );
    empresaA = (
      await post("/v1/empresas", master)
        .send({ codigo: "EMLA", nome: "Empresa EMLA" })
        .expect(201)
    ).body.id as string;
    await post("/v1/users", master)
      .send({
        email: "rh.emla@example.test",
        password: SENHA_PADRAO,
        role: "rh",
        companyId: empresaA,
      })
      .expect(201);
    rhA = await login("rh.emla@example.test");
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
    for (const v of [
      "SMTP_HOST",
      "EMAIL_REMETENTE",
      "EMAIL_URL_DO_SISTEMA",
      "EMAIL_DESTINOS_PERMITIDOS",
    ]) {
      delete process.env[v];
    }
  });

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

  // -----------------------------------------------------------------------
  describe("1. Acesso", () => {
    const conta = "senha.emla@example.test";

    beforeAll(async () => {
      await criarDireto(conta, "rh", empresaA);
    });
    beforeEach(async () => {
      await prisma.accessLoginAttempt.deleteMany({});
    });

    it("R-02: o link de senha vence em 30 min e o e-mail diz isso", async () => {
      const antes = Date.now();
      await publico("/v1/auth/password/forgot")
        .send({ email: conta })
        .expect(202);
      const user = await prisma.accessUser.findUniqueOrThrow({
        where: { email: conta },
      });
      const t = await prisma.accessPasswordResetToken.findFirstOrThrow({
        where: { userId: user.id, usedAt: null },
      });
      const minutos = (t.expiresAt.getTime() - antes) / 60_000;
      expect(minutos).toBeGreaterThan(29.9);
      expect(minutos).toBeLessThan(30.1);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: conta, categoria: "senha" },
        orderBy: { criadoEm: "desc" },
      });
      expect(e.texto).toContain("30 minutos");
      const vence = (e.expiraEm!.getTime() - antes) / 60_000;
      expect(Math.round(vence)).toBe(30);
    });

    it("R-02: só o link mais novo vale; o anterior é recusado", async () => {
      await publico("/v1/auth/password/forgot")
        .send({ email: conta })
        .expect(202);
      const velho = await tokenDoEmail(conta, "senha");
      await publico("/v1/auth/password/forgot")
        .send({ email: conta })
        .expect(202);
      const novo = await tokenDoEmail(conta, "senha");
      expect(novo).not.toBe(velho);
      await publico("/v1/auth/password/reset")
        .send({ token: velho, newPassword: SENHA_NOVA })
        .expect(400);
      await publico("/v1/auth/password/reset")
        .send({ token: novo, newPassword: SENHA_NOVA })
        .expect(204);
      await login(conta, SENHA_NOVA);
    });

    it("R-02: uso único, mesmo com dois usos ao mesmo tempo", async () => {
      await publico("/v1/auth/password/forgot")
        .send({ email: conta })
        .expect(202);
      const token = await tokenDoEmail(conta, "senha");
      const [a, b] = await Promise.all([
        publico("/v1/auth/password/reset").send({
          token,
          newPassword: "outra frase sintetica 2028 A",
        }),
        publico("/v1/auth/password/reset").send({
          token,
          newPassword: "outra frase sintetica 2028 B",
        }),
      ]);
      expect([a.status, b.status].sort()).toEqual([204, 400]);
      await publico("/v1/auth/password/reset")
        .send({ token, newPassword: SENHA_NOVA })
        .expect(400);
    });

    it("R-03: conta nova sem senha recebe o convite (7 dias) e cria a própria senha", async () => {
      const email = "convidado.emla@example.test";
      const r = await post("/v1/users", rhA)
        .send({ email, role: "gestor", companyId: empresaA })
        .expect(201);
      expect(r.body.convite).toBe(true);
      expect(JSON.stringify(r.body)).not.toMatch(/token|password/i);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: email },
      });
      expect(e.categoria).toBe("convite");
      expect(e.assunto).toBe(
        "Sua conta no Evolli para a Empresa EMLA está pronta",
      );
      expect(e.texto).toContain("&convite=1");
      expect(e.texto).toContain("perfil Gestor");
      const t = await prisma.accessPasswordResetToken.findFirstOrThrow({
        where: { userId: r.body.id },
      });
      const dias = (t.expiresAt.getTime() - t.createdAt.getTime()) / 86_400_000;
      expect(Math.round(dias)).toBe(7);
      // Sem a senha criada, ninguém entra.
      await agent()
        .post("/v1/auth/login")
        .send({ email, password: SENHA_PADRAO })
        .expect(401);
      const token = await tokenDoEmail(email, "convite");
      await publico("/v1/auth/password/reset")
        .send({ token, newPassword: SENHA_NOVA })
        .expect(204);
      await login(email, SENHA_NOVA);
      // Uso único.
      await publico("/v1/auth/password/reset")
        .send({ token, newPassword: "mais uma frase sintetica 2029" })
        .expect(400);
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: r.body.id },
      });
      expect(trilha.map((x) => x.action)).toEqual(
        expect.arrayContaining(["user_created", "conta_convite_enviado"]),
      );
      expect(JSON.stringify(trilha)).not.toContain(token);
    });

    it("T243: o convite de Gestor segue a regra única e diz o que faltou", async () => {
      const email = "gestor.regra.emla@example.test";
      const r = await post("/v1/users", rhA)
        .send({ email, role: "gestor", companyId: empresaA })
        .expect(201);
      expect(r.body.convite).toBe(true);
      const token = await tokenDoEmail(email, "convite");
      const recusas: [string, string[]][] = [
        ["Gestora2026", ["too_short"]],
        ["Gestorasenha", ["missing_number"]],
        ["password1234", ["common_password"]],
      ];
      for (const [senha, faltas] of recusas) {
        const recusa = await publico("/v1/auth/password/reset")
          .send({ token, newPassword: senha })
          .expect(422);
        expect(recusa.body.codigo).toBe("senha_fraca");
        expect(recusa.body.faltas).toEqual(faltas);
        expect(JSON.stringify(recusa.body)).not.toContain(senha);
      }
      // 12 com letra e número: aceita; o link recusado antes continua valendo.
      await publico("/v1/auth/password/reset")
        .send({ token, newPassword: "Gestora2026a" })
        .expect(204);
      await login(email, "Gestora2026a");
    });

    it("T243: senha definida na criação da conta segue a regra única", async () => {
      const email = "senhacurta.emla@example.test";
      const recusas: [string, string[]][] = [
        ["Gestora2026", ["too_short"]],
        ["Gestorasenha", ["missing_number"]],
      ];
      for (const [password, faltas] of recusas) {
        const r = await post("/v1/users", rhA)
          .send({ email, password, role: "dp", companyId: empresaA })
          .expect(422);
        expect(r.body.codigo).toBe("senha_fraca");
        expect(r.body.faltas).toEqual(faltas);
        expect(JSON.stringify(r.body)).not.toContain(password);
      }
      expect(await prisma.accessUser.count({ where: { email } })).toBe(0);
      await post("/v1/users", rhA)
        .send({
          email,
          password: "Gestora2026a",
          role: "dp",
          companyId: empresaA,
        })
        .expect(201);
      await login(email, "Gestora2026a");
    });

    it("T244 — D2: o nome opcional da conta vira o nome de exibição e a saudação das boas-vindas", async () => {
      const email = "nomeado.emla@example.test";
      const r = await post("/v1/users", rhA)
        .send({
          email,
          nome: "  Gil   Sintético ",
          role: "rh",
          companyId: empresaA,
        })
        .expect(201);
      const conta = await prisma.accessUser.findUniqueOrThrow({
        where: { id: r.body.id },
      });
      expect(conta.nomeExibicao).toBe("Gil Sintético");
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: email },
      });
      expect(e.assunto).toBe("Boas-vindas ao Evolli, Gil");
      expect(e.html).toContain("Boas-vindas ao Evolli,<br>");
      // Nome inválido (sem letra) é recusado e nenhuma conta nasce.
      await post("/v1/users", rhA)
        .send({
          email: "semletra.emla@example.test",
          nome: "123",
          role: "rh",
          companyId: empresaA,
        })
        .expect(400);
      expect(
        await prisma.accessUser.count({
          where: { email: "semletra.emla@example.test" },
        }),
      ).toBe(0);
    });

    it("R-03: compatível — com senha, a conta nasce pronta e sem convite", async () => {
      const email = "comsenha.emla@example.test";
      const r = await post("/v1/users", rhA)
        .send({
          email,
          password: SENHA_PADRAO,
          role: "dp",
          companyId: empresaA,
        })
        .expect(201);
      expect(r.body.convite).toBeUndefined();
      // T244 — D3: as boas-vindas saem como aviso, sem link de senha.
      const enviados = await prisma.emailEnvio.findMany({
        where: { destinatario: email },
      });
      expect(enviados).toHaveLength(1);
      expect(enviados[0]!.categoria).toBe("aviso");
      expect(enviados[0]!.assunto).toBe(
        "Sua conta no Evolli para a Empresa EMLA está pronta",
      );
      expect(enviados[0]!.texto).toContain("Acessar o Evolli:");
      expect(enviados[0]!.texto).not.toContain("redefinir-senha");
      expect(
        await prisma.accessPasswordResetToken.count({
          where: { userId: r.body.id },
        }),
      ).toBe(0);
      await login(email);
    });

    it("R-03: convite fora da lista permitida fica bloqueado, sem conteúdo", async () => {
      const email = "convidado@fora.test";
      await post("/v1/users", rhA)
        .send({ email, role: "dp", companyId: empresaA })
        .expect(201);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: email },
      });
      expect(e.situacao).toBe("bloqueado_teste");
      expect(e.html).toBeNull();
      expect(e.texto).toBeNull();
    });

    it("R-01: o convite do Portal sai com o assunto novo e o rodapé do Evolli", async () => {
      const pessoa = await admitir(empresaA, rhA);
      await post("/v1/portal/convites", rhA)
        .send({ colaboradorIds: [pessoa.id] })
        .expect(200);
      const e = await prisma.emailEnvio.findFirstOrThrow({
        where: { destinatario: pessoa.email, categoria: "convite" },
      });
      expect(e.assunto).toBe(
        `${pessoa.nome.split(" ")[0]}, a Empresa EMLA liberou seu acesso ao Portal do Colaborador`,
      );
      expect(e.html).toContain('data-evolli="rodape"');
      expect(e.html).toContain("Enviado pelo Evolli em nome da Empresa EMLA.");
    });
  });

  // -----------------------------------------------------------------------
  describe("2. Aprovações", () => {
    let pessoa: { id: string; email: string; nome: string; cpf: string };
    let portal: Credencial;
    let gestor: { id: string; email: string; nome: string };

    /** Uma segunda-feira daqui a `dias` (ou depois), sem feriado na semana. */
    function segunda(dias: number): string {
      let d = somarDias(HOJE, dias);
      for (;;) {
        if (
          dataDoDia(d).getUTCDay() === 1 &&
          [0, 1, 2, 3, 4].every((k) => !ehFeriadoNacional(somarDias(d, k)))
        ) {
          return d;
        }
        d = somarDias(d, 1);
      }
    }

    beforeAll(async () => {
      pessoa = {
        ...(await admitir(empresaA, rhA, { cpf: CPF_A })),
        cpf: CPF_A,
      };
      portal = await contaDoPortal(pessoa);
      gestor = await admitir(empresaA, rhA);
    });

    it("R-04: conta bancária do Portal grava na hora e avisa a pessoa e o RH, sem os dados da conta", async () => {
      const r = await post("/v1/portal/eu/pedidos", portal)
        .send({
          tipo: "conta_bancaria",
          conteudo: {
            banco: "Banco Sintético",
            tipo: "corrente",
            agencia: "0001",
            conta: "12345-6",
          },
        })
        .expect(201);
      expect(r.body.situacao).toBe("aprovada");
      const dados = await get("/v1/portal/eu/dados", portal).expect(200);
      expect(dados.body.contasBancarias).toEqual([
        expect.objectContaining({ banco: "Banco Sintético", principal: true }),
      ]);
      const emails = await prisma.emailEnvio.findMany({
        where: { origem: "portal_conta_bancaria", origemId: r.body.id },
      });
      const para = emails.map((e) => e.destinatario);
      expect(para).toContain(pessoa.email.toLowerCase());
      expect(para).toContain("rh.emla@example.test");
      // Nada do aviso de "pedido novo" (não há o que decidir).
      expect(
        await prisma.emailEnvio.count({
          where: { origem: "portal_aviso_rh", origemId: r.body.id },
        }),
      ).toBe(0);
      for (const e of emails) {
        expect(`${e.assunto} ${e.html ?? ""} ${e.texto ?? ""}`).not.toMatch(
          /Banco Sintético|0001|12345/,
        );
      }
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: r.body.id },
      });
      expect(trilha.map((t) => t.action)).toEqual(
        expect.arrayContaining([
          "portal_pedido_criado",
          "portal_conta_bancaria_gravada",
        ]),
      );
    });

    it("R-05: registrar férias — 'Enviar' manda o comunicado; 'Não enviar' não manda; a escolha fica na trilha", async () => {
      const registrar = async (
        inicio: string,
        comunicarPorEmail: boolean | undefined,
      ) =>
        (
          await post("/v1/ausencias", rhA)
            .send({
              colaboradorId: pessoa.id,
              tipo: "ferias",
              inicio,
              fim: somarDias(inicio, 4),
              aprovada: true,
              ...(comunicarPorEmail !== undefined ? { comunicarPorEmail } : {}),
            })
            .expect(201)
        ).body.id as string;
      const comEmail = await registrar(segunda(40), true);
      const semEmail = await registrar(segunda(60), false);
      const antigo = await registrar(segunda(80), undefined);
      const comunicado = await prisma.emailEnvio.findMany({
        where: { origem: "ferias_comunicado" },
      });
      expect(comunicado.map((e) => e.origemId)).toEqual([comEmail]);
      expect(comunicado[0]!.destinatario).toBe(pessoa.email.toLowerCase());
      expect(comunicado[0]!.assunto).toBe("Suas férias foram registradas");
      expect(comunicado[0]!.texto).toContain("(5 dias)");
      const acoes = async (id: string) =>
        (await prisma.auditEvent.findMany({ where: { resourceId: id } })).map(
          (t) => t.action,
        );
      expect(await acoes(comEmail)).toContain(
        "pessoas_ferias_comunicado_enviado",
      );
      expect(await acoes(semEmail)).toContain(
        "pessoas_ferias_comunicado_nao_enviado",
      );
      const doAntigo = await acoes(antigo);
      expect(doAntigo).not.toContain("pessoas_ferias_comunicado_enviado");
      expect(doAntigo).not.toContain("pessoas_ferias_comunicado_nao_enviado");
    });

    it("R-06: decidir férias respeita a escolha, qualquer que seja a origem", async () => {
      const pendente = async (inicio: string) =>
        (
          await post("/v1/ausencias", rhA)
            .send({
              colaboradorId: pessoa.id,
              tipo: "ferias",
              inicio,
              fim: somarDias(inicio, 4),
              aprovada: false,
            })
            .expect(201)
        ).body.id as string;
      const a = await pendente(segunda(100));
      const b = await pendente(segunda(120));
      await post(`/v1/ausencias/${a}/aprovar`, rhA)
        .send({ comunicarPorEmail: false })
        .expect(200);
      await post(`/v1/ausencias/${b}/recusar`, rhA)
        .send({ motivo: "Equipe desfalcada", comunicarPorEmail: true })
        .expect(200);
      expect(await prisma.emailEnvio.count({ where: { origemId: a } })).toBe(0);
      const recusa = await prisma.emailEnvio.findFirstOrThrow({
        where: { origemId: b },
      });
      expect(recusa.assunto).toContain("recusado");
      expect(recusa.texto).not.toContain("Equipe desfalcada");
    });

    it("R-07: pedido do Portal que aguarda o gestor avisa o gestor (uma vez)", async () => {
      const vinculo = await prisma.vinculoFuncional.findFirstOrThrow({
        where: { colaboradorId: pessoa.id, empresaId: empresaA },
      });
      await prisma.contratoVinculo.update({
        where: { vinculoId: vinculo.id },
        data: { gestorDiretoColaboradorId: gestor.id },
      });
      try {
        const inicio = segunda(140);
        const r = await post("/v1/portal/eu/ferias", portal)
          .send({ tipo: "day_off", inicio, fim: inicio })
          .expect(201);
        expect(r.body.status).toBe("aguardando_gestor");
        const aviso = await prisma.emailEnvio.findMany({
          where: { origem: "ferias_aviso_gestor", origemId: r.body.id },
        });
        expect(aviso.map((e) => e.destinatario)).toEqual([
          gestor.email.toLowerCase(),
        ]);
        // Day off: "ausência" (férias: "Pedido de férias…", no unitário).
        expect(aviso[0]!.assunto).toBe(
          "Pedido de ausência aguardando a sua decisão",
        );
        expect(aviso[0]!.texto).toContain(pessoa.nome);
        // O RH também recebe o de sempre.
        expect(
          await prisma.emailEnvio.count({
            where: { origem: "portal_aviso_rh", origemId: r.body.id },
          }),
        ).toBeGreaterThan(0);
      } finally {
        await prisma.contratoVinculo.update({
          where: { vinculoId: vinculo.id },
          data: { gestorDiretoColaboradorId: null },
        });
      }
    });

    it("revisão: gestor desligado não recebe o aviso do pedido", async () => {
      const desligado = await admitir(empresaA, rhA);
      await prisma.vinculoFuncional.updateMany({
        where: { colaboradorId: desligado.id, empresaId: empresaA },
        data: { situacao: "encerrado", dataDesligamento: dataDoDia(HOJE) },
      });
      const vinculo = await prisma.vinculoFuncional.findFirstOrThrow({
        where: { colaboradorId: pessoa.id, empresaId: empresaA },
      });
      await prisma.contratoVinculo.update({
        where: { vinculoId: vinculo.id },
        data: { gestorDiretoColaboradorId: desligado.id },
      });
      try {
        const inicio = segunda(155);
        const r = await post("/v1/portal/eu/ferias", portal)
          .send({ tipo: "day_off", inicio, fim: inicio })
          .expect(201);
        expect(
          await prisma.emailEnvio.count({
            where: { destinatario: desligado.email.toLowerCase() },
          }),
        ).toBe(0);
        expect(
          await prisma.emailEnvio.count({
            where: { origem: "ferias_aviso_gestor", origemId: r.body.id },
          }),
        ).toBe(0);
      } finally {
        await prisma.contratoVinculo.update({
          where: { vinculoId: vinculo.id },
          data: { gestorDiretoColaboradorId: null },
        });
      }
    });

    it("R-07: sem gestor, o pedido vai só ao RH", async () => {
      const inicio = segunda(170);
      const r = await post("/v1/portal/eu/ferias", portal)
        .send({ tipo: "day_off", inicio, fim: inicio })
        .expect(201);
      expect(r.body.status).toBe("aguardando_rh");
      expect(
        await prisma.emailEnvio.count({
          where: { origem: "ferias_aviso_gestor", origemId: r.body.id },
        }),
      ).toBe(0);
    });
  });

  // -----------------------------------------------------------------------
  describe("3. Engajamento", () => {
    let pessoa: { id: string; email: string; nome: string };
    let gestor: { id: string; email: string; nome: string };

    beforeAll(async () => {
      pessoa = await admitir(empresaA, rhA);
      gestor = await admitir(empresaA, rhA);
    });

    it("R-09: comentários e entregáveis da 1:1 vão ao gestor num e-mail só, a cada 30 min", async () => {
      const r = await post("/v1/reunioes-1a1", rhA)
        .send({
          colaboradorId: pessoa.id,
          gestorId: gestor.id,
          data: HOJE,
          entregaveis: [
            { titulo: "Ler o guia sintético", responsavel: "colaborador" },
          ],
        })
        .expect(201);
      const d = (await get(`/v1/reunioes-1a1/${r.body.id}`, rhA).expect(200))
        .body;
      const base = `/v1/reunioes-1a1/${r.body.id}/entregaveis/${d.entregaveis[0].id}`;
      const antes = Date.now();
      await post(`${base}/comentarios`, rhA)
        .send({ texto: "Comentário sintético 1", avisar: false })
        .expect(201);
      await post(`${base}/comentarios`, rhA)
        .send({ texto: "Comentário sintético 2", avisar: false })
        .expect(201);
      await post(`${base}/concluir`, rhA).send().expect(200);
      const ao = await prisma.emailEnvio.findMany({
        where: { origem: "reuniao_1a1_gestor", origemId: gestor.id },
      });
      expect(ao).toHaveLength(1);
      expect(ao[0]!.destinatario).toBe(gestor.email.toLowerCase());
      expect(ao[0]!.texto).toContain(
        "2 comentários novos em entregáveis e 1 entregável concluído",
      );
      expect(ao[0]!.texto).not.toContain("Comentário sintético");
      const minutos = (ao[0]!.proximaTentativaEm.getTime() - antes) / 60_000;
      expect(minutos).toBeGreaterThan(29.5);
      expect(minutos).toBeLessThan(30.5);
      // A janela fechou (o e-mail saiu da espera): o próximo abre outra.
      await prisma.emailEnvio.update({
        where: { id: ao[0]!.id },
        data: { proximaTentativaEm: new Date(Date.now() - 1000) },
      });
      await post(`${base}/comentarios`, rhA)
        .send({ texto: "Comentário sintético 3", avisar: false })
        .expect(201);
      const depois = await prisma.emailEnvio.findMany({
        where: { origem: "reuniao_1a1_gestor", origemId: gestor.id },
        orderBy: { criadoEm: "asc" },
      });
      expect(depois).toHaveLength(2);
      expect(depois[1]!.texto).toContain("1 comentário novo em entregável");
    });

    it("revisão: corrida forçada — dois eventos concorrentes, com atraso entre achar e criar, abrem uma janela só", async () => {
      const fila = app.get(FilaDeEmail);
      const base = {
        categoria: "aviso" as const,
        destinatario: "corrida@example.test",
        empresaId: empresaA,
        origem: "teste_corrida",
        origemId: "gestor-corrida",
      };
      const vistos: string[] = [];
      // O atraso fica entre a busca da janela aberta e a criação: sem a
      // trava, os dois eventos não acham janela e criam dois e-mails.
      const montarCom = (evento: string) => async () => {
        vistos.push(evento);
        await new Promise((r) => setTimeout(r, 400));
        return {
          assunto: "Corrida",
          conteudo: montarEmail({
            empresa: "Empresa EMLA",
            titulo: "Corrida",
            paragrafos: [`eventos: ${vistos.join(",")}`],
          }),
        };
      };
      const [a, b] = await Promise.all([
        fila.enfileirarAgrupado(base, montarCom("A")),
        fila.enfileirarAgrupado(base, montarCom("B")),
      ]);
      const linhas = await prisma.emailEnvio.findMany({
        where: { origem: "teste_corrida" },
      });
      expect(linhas).toHaveLength(1);
      expect([a?.agrupado, b?.agrupado].sort()).toEqual([false, true]);
      // O e-mail final foi refeito pelo segundo evento: leva os dois.
      expect(linhas[0]!.texto).toMatch(/eventos: (A,B|B,A)/);
    });

    it("revisão: dois eventos ao mesmo tempo geram um e-mail só, com os dois", async () => {
      const g = await admitir(empresaA, rhA);
      const r = await post("/v1/reunioes-1a1", rhA)
        .send({
          colaboradorId: pessoa.id,
          gestorId: g.id,
          data: HOJE,
          entregaveis: [{ titulo: "Entrega sintética", responsavel: "gestor" }],
        })
        .expect(201);
      const d = (await get(`/v1/reunioes-1a1/${r.body.id}`, rhA).expect(200))
        .body;
      const base = `/v1/reunioes-1a1/${r.body.id}/entregaveis/${d.entregaveis[0].id}`;
      await Promise.all([
        post(`${base}/comentarios`, rhA)
          .send({ texto: "Simultâneo A", avisar: false })
          .expect(201),
        post(`${base}/comentarios`, rhA)
          .send({ texto: "Simultâneo B", avisar: false })
          .expect(201),
      ]);
      const ao = await prisma.emailEnvio.findMany({
        where: { origem: "reuniao_1a1_gestor", origemId: g.id },
      });
      expect(ao).toHaveLength(1);
      expect(ao[0]!.texto).toContain("2 comentários novos em entregáveis");
    });

    it("revisão: gestor desligado não recebe o aviso da 1:1", async () => {
      const g = await admitir(empresaA, rhA);
      const r = await post("/v1/reunioes-1a1", rhA)
        .send({
          colaboradorId: pessoa.id,
          gestorId: g.id,
          data: HOJE,
          entregaveis: [{ titulo: "Entrega sintética", responsavel: "gestor" }],
        })
        .expect(201);
      await prisma.vinculoFuncional.updateMany({
        where: { colaboradorId: g.id, empresaId: empresaA },
        data: { situacao: "encerrado", dataDesligamento: dataDoDia(HOJE) },
      });
      const d = (await get(`/v1/reunioes-1a1/${r.body.id}`, rhA).expect(200))
        .body;
      await post(
        `/v1/reunioes-1a1/${r.body.id}/entregaveis/${d.entregaveis[0].id}/comentarios`,
        rhA,
      )
        .send({ texto: "Depois do desligamento", avisar: false })
        .expect(201);
      expect(
        await prisma.emailEnvio.count({
          where: { origem: "reuniao_1a1_gestor", origemId: g.id },
        }),
      ).toBe(0);
    });

    describe("PDI", () => {
      let pdiId: string;
      let conversaId: string;
      const DATA = somarDias(HOJE, 2);

      beforeAll(async () => {
        const rh = await prisma.accessUser.findUniqueOrThrow({
          where: { email: "rh.emla@example.test" },
        });
        const pdi = await prisma.pdi.create({
          data: {
            empresaId: empresaA,
            colaboradorId: pessoa.id,
            gestorResponsavelId: gestor.id,
            titulo: "Plano sintético",
            estado: "em_andamento",
            ativadoEm: new Date(),
            criadoPorId: rh.id,
            lembreteRh: true,
          },
        });
        pdiId = pdi.id;
        const conversa = await prisma.pdiConversa.create({
          data: {
            pdiId,
            empresaId: empresaA,
            origem: "agendada",
            dataPrevista: dataDoDia(DATA),
          },
        });
        conversaId = conversa.id;
        await prisma.pdiLembrete.create({
          data: {
            pdiId,
            empresaId: empresaA,
            conversaId,
            tipo: "antes_da_conversa",
            data: dataDoDia(HOJE),
            destinatarios: ["gestor", "colaborador", "rh"],
          },
        });
      });

      it("R-10: o lembrete de 2 dias antes sai para colaborador, gestor e RH, uma vez só", async () => {
        const avisos = app.get(PdiAvisosService);
        await avisos.processarLembretes();
        const chave = `${conversaId}:antes_da_conversa:${DATA}`;
        const emails = await prisma.emailEnvio.findMany({
          where: { origem: "pdi_lembrete_auto", origemId: chave },
        });
        const para = emails.map((e) => e.destinatario);
        expect(para).toEqual(
          expect.arrayContaining([
            pessoa.email.toLowerCase(),
            gestor.email.toLowerCase(),
            "rh.emla@example.test",
          ]),
        );
        expect(emails[0]!.categoria).toBe("lembrete");
        expect(emails[0]!.assunto).toBe(
          "Lembrete: conversa do PDI Plano sintético",
        );
        // A agenda refeita grava o lembrete de novo: a fila não duplica.
        await prisma.pdiLembrete.updateMany({
          where: { pdiId },
          data: { situacao: "aguardando_email" },
        });
        await avisos.processarLembretes();
        expect(
          await prisma.emailEnvio.count({
            where: { origem: "pdi_lembrete_auto", origemId: chave },
          }),
        ).toBe(emails.length);
      });

      it("R-11: remarcar a conversa avisa colaborador e gestor", async () => {
        const nova = somarDias(HOJE, 9);
        await patch(`/v1/pdis/${pdiId}/conversas/${conversaId}`, rhA)
          .send({ dataPrevista: nova })
          .expect(200);
        const emails = await prisma.emailEnvio.findMany({
          where: { origem: "pdi_remarcado", origemId: `${conversaId}:${nova}` },
        });
        expect(emails.map((e) => e.destinatario).sort()).toEqual(
          [pessoa.email.toLowerCase(), gestor.email.toLowerCase()].sort(),
        );
        expect(emails[0]!.assunto).toBe(
          "Conversa do PDI remarcada: Plano sintético",
        );
      });
    });
  });
});
