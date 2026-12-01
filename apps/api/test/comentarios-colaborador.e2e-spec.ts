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
 * T219 — Comentários da ficha do colaborador: listar, criar, editar (só o
 * autor), excluir (lógico; o autor ou o RH), limpeza do HTML, permissões,
 * isolamento por empresa e auditoria. PostgreSQL real e efêmero
 * (Testcontainers), migrations do zero.
 *
 * **Todos os dados são sintéticos** (domínio `example.test`).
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
const SENHA_PADRAO = "Comentario!Sintetico#2026";

const HOJE = hojeEmSaoPaulo();
const ADMISSAO = somarMeses(HOJE, -6);

interface Credencial {
  cookie: string;
  csrfToken: string;
}

interface Pessoa {
  id: string;
}

interface ComentarioResposta {
  id: string;
  conteudo: string;
  autor: { nome: string; iniciais: string; fotoVersao: string | null };
  criadoEm: string;
  editadoEm: string | null;
  doAutor: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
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

describe("T219 — Comentários da ficha (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let migratorUrl: string;
  let master: Credencial;
  let masterA: Credencial;
  let rhA: Credencial;
  let rh2A: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;
  let gestorA: Credencial;
  let empresaA: string;
  let empresaB: string;
  let pessoa: Pessoa;
  let outraPessoa: Pessoa;
  let pessoaB: Pessoa;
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
  async function admitir(cred: Credencial, empresaId: string): Promise<Pessoa> {
    sequencia += 1;
    const letra = String.fromCharCode(65 + (sequencia % 26));
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...camposObrigatoriosAdmissao(),
        ...(await lotacaoMinima(appUrl, empresaId)),
        nome: `Pessoa Comentario ${letra}${sequencia}`,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
      .send()
      .expect(201);
    return { id: r.body.id };
  }

  const rota = (p: Pessoa, resto = "") =>
    `/v1/colaboradores/${p.id}/comentarios${resto}`;

  async function comentar(
    cred: Credencial,
    conteudo: string,
    p: Pessoa = pessoa,
  ): Promise<ComentarioResposta> {
    const r = await post(rota(p), cred).send({ conteudo }).expect(201);
    return r.body as ComentarioResposta;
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

    master = await criarDireto(
      "master.comentario@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("COMA");
    empresaB = await empresa("COMB");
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
    rhA = await criarUsuario("rh.coma@example.test", "rh", empresaA);
    rh2A = await criarUsuario("rh2.coma@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.coma@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.comb@example.test", "rh", empresaB);
    gestorA = await criarDireto("gestor.coma@example.test", "gestor", empresaA);
    for (const papel of [
      "financeiro",
      "colaborador",
      "auditor",
      "dpo",
      "admin_tecnico",
    ]) {
      outrosPapeis.push([
        papel,
        await criarDireto(`${papel}.coma@example.test`, papel, empresaA),
      ]);
    }
    masterA = await criarDireto(
      "master.comentario.a@example.test",
      "master_tecnico",
      null,
    );
    await post("/v1/auth/contexto/empresa", masterA)
      .send({ empresaId: empresaA })
      .expect(200);
    await prisma.accessUser.update({
      where: { email: "rh.coma@example.test" },
      data: { nomeExibicao: "Ana Sintética" },
    });
    pessoa = await admitir(rhA, empresaA);
    outraPessoa = await admitir(rhA, empresaA);
    pessoaB = await admitir(rhB, empresaB);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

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

    it("privilégios: sem DELETE no comentário; versões imutáveis", async () => {
      const linhas = await prisma.$queryRaw<
        { tabela: string; privilegio: string; pode: boolean }[]
      >`
        SELECT t.tabela, p.privilegio,
               has_table_privilege('evolli_app', 'app.' || t.tabela, p.privilegio) AS pode
          FROM (VALUES ('colaborador_comentario'), ('colaborador_comentario_versao')) AS t(tabela)
          CROSS JOIN (VALUES ('INSERT'), ('UPDATE'), ('DELETE')) AS p(privilegio)`;
      const mapa = Object.fromEntries(
        linhas.map((l) => [`${l.tabela}:${l.privilegio}`, l.pode]),
      );
      expect(mapa).toEqual({
        "colaborador_comentario:INSERT": true,
        "colaborador_comentario:UPDATE": true,
        "colaborador_comentario:DELETE": false,
        "colaborador_comentario_versao:INSERT": true,
        "colaborador_comentario_versao:UPDATE": false,
        "colaborador_comentario_versao:DELETE": false,
      });
    });
  });

  describe("fluxo", () => {
    it("lista vazia, com o autor atual para o compositor", async () => {
      const r = await get(rota(outraPessoa), rhA).expect(200);
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.body).toEqual({
        itens: [],
        total: 0,
        pagina: 1,
        porPagina: 30,
        autorAtual: {
          nome: "Ana Sintética",
          iniciais: "AS",
          fotoVersao: null,
        },
      });
    });

    it("cria com HTML limpo, lista do mais recente ao mais antigo e audita", async () => {
      const primeiro = await comentar(
        rhA,
        "<p>Combinado <b>home office</b> às sextas <script>alert(1)</script></p>",
      );
      expect(primeiro.conteudo).toBe(
        "<p>Combinado <strong>home office</strong> às sextas </p>",
      );
      expect(primeiro).toMatchObject({
        autor: { nome: "Ana Sintética", iniciais: "AS" },
        editadoEm: null,
        doAutor: true,
        podeEditar: true,
        podeExcluir: true,
      });
      const segundo = await comentar(
        dpA,
        '<a href="https://exemplo.test/x" onclick="y()">ver</a>',
      );
      expect(segundo.conteudo).toBe(
        '<a href="https://exemplo.test/x" target="_blank" rel="noopener noreferrer">ver</a>',
      );
      const lista = await get(rota(pessoa), rhA).expect(200);
      expect(lista.body.total).toBe(2);
      expect(lista.body.itens.map((i: ComentarioResposta) => i.id)).toEqual([
        segundo.id,
        primeiro.id,
      ]);
      // Visto pelo RH: o do DP não é dele — não edita, mas exclui.
      expect(lista.body.itens[0]).toMatchObject({
        doAutor: false,
        podeEditar: false,
        podeExcluir: true,
      });
      // Visto pelo DP: o do RH não é dele — não edita nem exclui.
      const doDp = await get(rota(pessoa), dpA).expect(200);
      expect(doDp.body.itens[1]).toMatchObject({
        podeEditar: false,
        podeExcluir: false,
      });
      const eventos = await prisma.auditEvent.findMany({
        where: { resourceId: primeiro.id },
      });
      expect(eventos.map((e) => [e.action, e.resource, e.companyId])).toEqual([
        ["pessoas_comentario_criado", "comentario_colaborador", empresaA],
      ]);
      // A trilha nunca leva o conteúdo.
      expect(JSON.stringify(eventos)).not.toContain("home office");
      // Não aparece em outra ficha.
      const outra = await get(rota(outraPessoa), rhA).expect(200);
      expect(outra.body.total).toBe(0);
    });

    it("vazio, só espaços, tipo errado e acima do limite: 422 por campo", async () => {
      const casos: [unknown, string][] = [
        ["", "obrigatorio"],
        ["<p>&nbsp;</p><p><br></p>", "obrigatorio"],
        [42, "invalido"],
        ["a".repeat(5001), "limite"],
      ];
      for (const [conteudo, motivo] of casos) {
        const r = await post(rota(pessoa), rhA).send({ conteudo }).expect(422);
        expect(r.body.erros).toEqual([{ campo: "conteudo", motivo }]);
      }
      await post(rota(pessoa), rhA).send({}).expect(422);
      await post(rota(pessoa), rhA)
        .send({ conteudo: "oi", empresaId: empresaB })
        .expect(400);
    });

    it("só o autor edita: marca editado, guarda a versão anterior e audita", async () => {
      const c = await comentar(rhA, "Primeira versão");
      await patch(rota(pessoa, `/${c.id}`), rh2A)
        .send({ conteudo: "Outra pessoa" })
        .expect(403);
      await patch(rota(pessoa, `/${c.id}`), dpA)
        .send({ conteudo: "Outra pessoa" })
        .expect(403);
      const vazio = await patch(rota(pessoa, `/${c.id}`), rhA)
        .send({ conteudo: "<p> </p>" })
        .expect(422);
      expect(vazio.body.erros).toEqual([
        { campo: "conteudo", motivo: "obrigatorio" },
      ]);
      const r = await patch(rota(pessoa, `/${c.id}`), rhA)
        .send({ conteudo: "Segunda <i>versão</i>" })
        .expect(200);
      expect(r.body.conteudo).toBe("Segunda <em>versão</em>");
      expect(r.body.editadoEm).not.toBeNull();
      expect(r.body.criadoEm).toBe(c.criadoEm);
      const versoes = await prisma.colaboradorComentarioVersao.findMany({
        where: { comentarioId: c.id },
      });
      expect(versoes.map((v) => v.conteudo)).toEqual(["Primeira versão"]);
      const eventos = await prisma.auditEvent.findMany({
        where: { resourceId: c.id },
        orderBy: { occurredAt: "asc" },
      });
      expect(eventos.map((e) => e.action)).toEqual([
        "pessoas_comentario_criado",
        "pessoas_comentario_alterado",
      ]);
      // Sem mudança: nada a gravar.
      const igual = await patch(rota(pessoa, `/${c.id}`), rhA)
        .send({ conteudo: "Segunda <em>versão</em>" })
        .expect(200);
      expect(igual.body.editadoEm).toBe(r.body.editadoEm);
    });

    it("excluir é lógico: o autor ou o RH; o DP não exclui o de outra pessoa", async () => {
      const doRh = await comentar(rhA, "Do RH");
      const doDp = await comentar(dpA, "Do DP");
      await del(rota(pessoa, `/${doRh.id}`), dpA).expect(403);
      await del(rota(pessoa, `/${doDp.id}`), rh2A).expect(204);
      await del(rota(pessoa, `/${doRh.id}`), rhA).expect(204);
      await del(rota(pessoa, `/${doRh.id}`), rhA).expect(404);
      await patch(rota(pessoa, `/${doRh.id}`), rhA)
        .send({ conteudo: "volta" })
        .expect(404);
      const lista = await get(rota(pessoa), rhA).expect(200);
      const ids = lista.body.itens.map((i: ComentarioResposta) => i.id);
      expect(ids).not.toContain(doRh.id);
      expect(ids).not.toContain(doDp.id);
      const linha = await prisma.colaboradorComentario.findUniqueOrThrow({
        where: { id: doDp.id },
      });
      expect(linha.removidoEm).not.toBeNull();
      const eventos = await prisma.auditEvent.findMany({
        where: { resourceId: doDp.id, action: "pessoas_comentario_removido" },
      });
      expect(eventos).toHaveLength(1);
    });

    it("comentário de outro colaborador pela rota errada: 404", async () => {
      const c = await comentar(rhA, "Da outra pessoa", outraPessoa);
      await patch(rota(pessoa, `/${c.id}`), rhA)
        .send({ conteudo: "x" })
        .expect(404);
      await del(rota(pessoa, `/${c.id}`), rhA).expect(404);
    });

    it("paginação: 30 por página", async () => {
      const p = await admitir(rhA, empresaA);
      for (let i = 0; i < 31; i += 1) await comentar(dpA, `n${i}`, p);
      const pag1 = await get(rota(p), dpA).expect(200);
      expect(pag1.body.itens).toHaveLength(30);
      expect(pag1.body.total).toBe(31);
      expect(pag1.body.itens[0].conteudo).toBe("n30");
      const pag2 = await get(rota(p, "?pagina=2"), dpA).expect(200);
      expect(
        pag2.body.itens.map((i: ComentarioResposta) => i.conteudo),
      ).toEqual(["n0"]);
      await get(rota(p, "?pagina=0"), dpA).expect(400);
    });
  });

  describe("acesso", () => {
    it("outra empresa: 404, nunca 403", async () => {
      await get(rota(pessoaB), rhA).expect(404);
      await post(rota(pessoaB), rhA).send({ conteudo: "x" }).expect(404);
      await get(rota(pessoa), rhB).expect(404);
    });

    it("master técnico (acesso total, T221): lê e comenta na empresa ativa", async () => {
      await get(rota(pessoa), masterA).expect(200);
      const r = await post(rota(pessoa), masterA)
        .send({ conteudo: "Comentário do master" })
        .expect(201);
      const linha = await prisma.colaboradorComentario.findUniqueOrThrow({
        where: { id: r.body.id },
      });
      expect(linha.empresaId).toBe(empresaA);
    });

    it("gestor, outros papéis e sem sessão: negados", async () => {
      const negados: [string, Credencial][] = [
        ["gestor", gestorA],
        ...outrosPapeis,
      ];
      for (const [, cred] of negados) {
        await get(rota(pessoa), cred).expect(403);
        await post(rota(pessoa), cred).send({ conteudo: "x" }).expect(403);
      }
      await agent().get(rota(pessoa)).expect(401);
    });

    it("escrita sem CSRF é recusada", async () => {
      await agent()
        .post(rota(pessoa))
        .set("Cookie", rhA.cookie)
        .send({ conteudo: "x" })
        .expect(403);
    });
  });
});
