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
  ASSINATURA_DE_TESTE_ANTIVIRUS,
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
import { ID_MODELO_INTEGRACAO } from "../src/desenvolvimento/modelos-do-sistema";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T218 — Desenvolvimento (PDI): rotas da aba da ficha, da página do PDI, da
 * lista do módulo e dos modelos. PostgreSQL real e efêmero (Testcontainers),
 * migrations do zero; armazenamento em memória e antivírus falso.
 *
 * **Todos os dados e arquivos são sintéticos** (domínio `example.test`).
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
const SENHA_PADRAO = "Pdi!Sintetico#2026";

const HOJE = hojeEmSaoPaulo();
const ADMISSAO = somarMeses(HOJE, -6);
const FIM = somarDias(somarMeses(HOJE, 3), -1);

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const PDF_COM_VIRUS = Buffer.from(
  `%PDF-1.4\n${ASSINATURA_DE_TESTE_ANTIVIRUS}\n%%EOF\n`,
);

interface Credencial {
  cookie: string;
  csrfToken: string;
}

interface Pessoa {
  id: string;
  vinculoId: string;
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

/** O plano usado na maior parte da suíte (2 pontos, pesos 100). */
function planoBasico(
  prazo1 = somarDias(HOJE, 30),
  prazo2 = somarDias(HOJE, 60),
) {
  return {
    categorias: [
      {
        chave: "resultados",
        pontos: [
          {
            titulo: "Bater a meta do trimestre",
            descricao: "Ver o [painel](https://exemplo.test/painel).",
            prazo: prazo1,
            entregaveis: [
              { titulo: "Plano de contas", peso: 50 },
              { titulo: "Meta entregue", peso: 50 },
            ],
          },
        ],
      },
      {
        nome: "Idiomas",
        pontos: [
          {
            titulo: "Inglês para reuniões",
            prazo: prazo2,
            entregaveis: [
              { titulo: "Curso básico", peso: 34 },
              { titulo: "Apresentação em inglês", peso: 33 },
              { titulo: "Reunião conduzida", peso: 33 },
            ],
          },
        ],
      },
    ],
  };
}

const DADOS = {
  titulo: "Crescer como analista",
  foco: "crescer_no_cargo",
  inicio: HOJE,
  fim: FIM,
  cadencia: "mensal",
  primeiraConversa: HOJE,
};

describe("T218 — PDI (e2e)", () => {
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
  let empresaA: string;
  let empresaB: string;
  let equipeA: string;
  let pessoaDoTime: Pessoa;
  let pessoaGestora: Pessoa;
  /** Gestora sem conta de acesso: o gestor responsável padrão (P3-01). */
  let gestoraNeutra: Pessoa;
  const outrosPapeis: [string, Credencial][] = [];
  const armazenamento = new ArmazenamentoEmMemoria();
  const verificador = new VerificadorFalso();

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
    cred: Credencial,
    empresaId: string,
    extra: Record<string, unknown> = {},
  ): Promise<Pessoa> {
    sequencia += 1;
    const nome = `Pessoa PDI ${String.fromCharCode(65 + (sequencia % 26))}${sequencia}`;
    const r = await post("/v1/colaboradores", cred)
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
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
      .send()
      .expect(201);
    return { id: r.body.id, vinculoId: r.body.vinculo.id, nome };
  }

  async function desligar(p: Pessoa) {
    const mov = await post("/v1/movimentacoes", rhA)
      .send({
        vinculoId: p.vinculoId,
        tipo: "desligamento",
        motivoCodigo: "encerramento_de_vinculo",
        vigenciaInicio: HOJE,
      })
      .expect(201);
    await post(`/v1/movimentacoes/${mov.body.id}/efetivar`, rhA)
      .send()
      .expect(201);
  }

  async function criarPdi(
    colaboradorId: string,
    extra: Record<string, unknown> = {},
    cred = rhA,
  ) {
    const r = await post("/v1/pdis", cred)
      .send({ colaboradorId, ...extra })
      .expect(201);
    return r.body;
  }

  async function pdiAtivo(p: Pessoa, plano = planoBasico()) {
    const criado = await criarPdi(p.id, {
      ...DADOS,
      gestorResponsavelId: gestoraNeutra.id,
      plano,
    });
    const r = await post(`/v1/pdis/${criado.id}/ativar`, rhA)
      .send()
      .expect(200);
    return r.body;
  }

  const pontos = (pdi: { categorias: { pontos: { id: string }[] }[] }) =>
    pdi.categorias.flatMap((c) => c.pontos) as {
      id: string;
      titulo: string;
      numero: number;
      progresso: number;
      resultadoSugerido: string;
      entregaveis: {
        id: string;
        titulo: string;
        estado: string;
        peso: number;
      }[];
      anexos: { id: string; tipo: string; nome: string }[];
    }[];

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
    prisma = new PrismaClient({ datasources: { db: { url: appUrl } } });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ARMAZENAMENTO_DE_DOCUMENTOS)
      .useValue(armazenamento)
      .overrideProvider(VERIFICADOR_DE_ARQUIVOS)
      .useValue(verificador)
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
      "master.pdi@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("PDIA");
    empresaB = await empresa("PDIB");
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
    rhA = await criarUsuario("rh.pdia@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.pdia@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.pdib@example.test", "rh", empresaB);
    for (const papel of [
      "financeiro",
      "colaborador",
      "auditor",
      "dpo",
      "admin_tecnico",
    ]) {
      outrosPapeis.push([
        papel,
        await criarDireto(`${papel}.pdia@example.test`, papel, empresaA),
      ]);
    }
    masterA = await criarDireto(
      "master.pdi.a@example.test",
      "master_tecnico",
      null,
    );
    await post("/v1/auth/contexto/empresa", masterA)
      .send({ empresaId: empresaA })
      .expect(200);

    // Gestor consultivo: pessoa-gestora ligada à conta e atribuída à equipe.
    const lot = await lotacaoMinima(appUrl, empresaA);
    equipeA = (
      await post("/v1/equipes", master)
        .send({
          codigo: "EQP_PDI",
          nome: "Equipe Sintética PDI",
          departamentoId: lot.departamentoId,
        })
        .expect(201)
    ).body.id;
    pessoaGestora = await admitir(rhA, empresaA);
    pessoaDoTime = await admitir(rhA, empresaA, { equipeId: equipeA });
    gestoraNeutra = await admitir(rhA, empresaA);
    gestorA = await criarDireto("gestor.pdia@example.test", "gestor", empresaA);
    const contaGestor = await prisma.accessUser.findUniqueOrThrow({
      where: { email: "gestor.pdia@example.test" },
    });
    await post("/v1/gestor/administracao/ligacoes", rhA)
      .send({
        userId: contaGestor.id,
        colaboradorId: pessoaGestora.id,
        vigenciaInicio: ADMISSAO,
      })
      .expect(201);
    await post("/v1/gestor/administracao/atribuicoes", rhA)
      .send({
        equipeId: equipeA,
        gestorColaboradorId: pessoaGestora.id,
        papel: "principal",
        vigenciaInicio: ADMISSAO,
      })
      .expect(201);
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

    it("privilégios: evento e comentário imutáveis para a aplicação", async () => {
      const linhas = await prisma.$queryRaw<
        { tabela: string; privilegio: string; pode: boolean }[]
      >`
        SELECT t.tabela, p.privilegio,
               has_table_privilege('evolli_app', 'app.' || t.tabela, p.privilegio) AS pode
          FROM (VALUES ('pdi_evento'), ('pdi_comentario'), ('pdi')) AS t(tabela)
          CROSS JOIN (VALUES ('INSERT'), ('UPDATE'), ('DELETE')) AS p(privilegio)`;
      const mapa = Object.fromEntries(
        linhas.map((l) => [`${l.tabela}:${l.privilegio}`, l.pode]),
      );
      expect(mapa).toEqual({
        "pdi_evento:INSERT": true,
        "pdi_evento:UPDATE": false,
        "pdi_evento:DELETE": false,
        "pdi_comentario:INSERT": true,
        "pdi_comentario:UPDATE": false,
        "pdi_comentario:DELETE": false,
        "pdi:INSERT": true,
        "pdi:UPDATE": true,
        "pdi:DELETE": true,
      });
    });

    it("índice parcial: um só PDI vigente por pessoa e empresa", async () => {
      const p = await admitir(rhA, empresaA);
      const a = await pdiAtivo(p);
      const b = await criarPdi(p.id, { ...DADOS, plano: planoBasico() });
      await expect(
        prisma.pdi.update({
          where: { id: b.id },
          data: { estado: "em_andamento" },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
      // Pausado também conta como vigente.
      await post(`/v1/pdis/${a.id}/pausar`, rhA)
        .send({ motivo: "Licença" })
        .expect(200);
      await expect(
        prisma.pdi.update({ where: { id: b.id }, data: { estado: "pausado" } }),
      ).rejects.toMatchObject({ code: "P2002" });
    });
  });

  // -----------------------------------------------------------------------
  describe("permissões e isolamento", () => {
    it("papéis sem acesso: 403 em leitura e escrita", async () => {
      for (const [, cred] of outrosPapeis) {
        await get("/v1/pdis", cred).expect(403);
        await post("/v1/pdis", cred)
          .send({ colaboradorId: pessoaDoTime.id })
          .expect(403);
        await get("/v1/pdi-modelos", cred).expect(403);
      }
      // Master sem empresa ativa: nada.
      await get("/v1/pdis", master).expect(403);
    });

    it("outra empresa: 404 indistinguível e trilha de negação", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await criarPdi(p.id, DADOS);
      await get(`/v1/pdis/${pdi.id}`, rhB).expect(404);
      await patch(`/v1/pdis/${pdi.id}`, rhB).send({ titulo: "x" }).expect(404);
      await get(`/v1/colaboradores/${p.id}/pdis`, rhB).expect(404);
      const negadas = (await trilha(pdi.id)).filter(
        (e) => e.action === "authorization_denied",
      );
      expect(negadas.length).toBeGreaterThanOrEqual(2);
      // Criar para pessoa de outra empresa: campo indisponível.
      const r = await post("/v1/pdis", rhB)
        .send({ colaboradorId: p.id })
        .expect(422);
      expect(r.body.erros).toEqual([
        { campo: "colaboradorId", motivo: "indisponivel" },
      ]);
      // A lista de B não mostra o PDI de A.
      const lista = await get("/v1/pdis?estado=rascunho", rhB).expect(200);
      expect(lista.body.itens.map((i: { id: string }) => i.id)).not.toContain(
        pdi.id,
      );
    });

    it("master com empresa ativa (acesso total, T221): lê com nota privada, conduz e cria", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({
          realizadaEm: HOJE,
          modo: "livre",
          texto: "Combinados.",
          notaPrivada: "Nota sintética",
        })
        .expect(201);
      const lido = await get(`/v1/pdis/${pdi.id}`, masterA).expect(200);
      expect(lido.body.permissoes).toEqual({
        editar: true,
        conduzir: true,
        verNotaPrivada: true,
        baixarAnexos: true,
      });
      expect(JSON.stringify(lido.body)).toContain("Nota sintética");
      expect(lido.body.acoes).toEqual(
        expect.arrayContaining(["conduzir", "editar_plano", "anexar"]),
      );
      // T221 — acesso total: cria e conduz na empresa ativa.
      const novo = await post("/v1/pdis", masterA)
        .send({ colaboradorId: p.id })
        .expect(201);
      expect(novo.body).toMatchObject({
        estado: "rascunho",
        colaborador: { id: p.id },
      });
      const e = pontos(lido.body)[0]!.entregaveis[0]!;
      await post(`/v1/pdis/${pdi.id}/entregaveis/${e.id}/concluir`, masterA)
        .send()
        .expect(200);
      // Nada atravessa para outra empresa: o RH da empresa B não vê os PDIs.
      await get(`/v1/pdis/${pdi.id}`, rhB).expect(404);
      await get(`/v1/pdis/${novo.body.id}`, rhB).expect(404);
    });

    it("DP edita e conduz, mas não vê nem grava nota privada", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await criarPdi(p.id, { ...DADOS, plano: planoBasico() }, dpA);
      await post(`/v1/pdis/${pdi.id}/ativar`, dpA).send().expect(200);
      const r = await post(`/v1/pdis/${pdi.id}/conversas`, dpA)
        .send({
          realizadaEm: HOJE,
          modo: "livre",
          texto: "Ok",
          notaPrivada: "Não pode",
        })
        .expect(422);
      expect(r.body.erros).toEqual([
        { campo: "notaPrivada", motivo: "nao_se_aplica" },
      ]);
      await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({
          realizadaEm: HOJE,
          modo: "livre",
          texto: "Ok",
          notaPrivada: "Só RH e gestor",
        })
        .expect(201);
      const lido = await get(`/v1/pdis/${pdi.id}`, dpA).expect(200);
      expect(JSON.stringify(lido.body)).not.toContain("Só RH e gestor");
      expect(
        lido.body.conversas.find(
          (c: { realizadaEm: string | null }) => c.realizadaEm,
        ),
      ).not.toHaveProperty("notaPrivada");
      const rh = await get(`/v1/pdis/${pdi.id}`, rhA).expect(200);
      expect(JSON.stringify(rh.body)).toContain("Só RH e gestor");
    });

    it("T222 — PDF: individual e dos selecionados, sem a nota privada; escopo", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({
          realizadaEm: HOJE,
          modo: "livre",
          texto: "Texto do PDF",
          notaPrivada: "NOTA-PDF-SECRETA",
        })
        .expect(201);
      const baixar = (rota: string, c: Credencial) =>
        get(rota, c)
          .buffer(true)
          .parse((resposta, fim) => {
            const partes: Buffer[] = [];
            resposta.on("data", (c: Buffer) => partes.push(c));
            resposta.on("end", () => fim(null, Buffer.concat(partes)));
          });
      const r = await baixar(`/v1/pdis/${pdi.id}/pdf`, rhA).expect(200);
      expect(r.headers["content-type"]).toContain("application/pdf");
      const t = (r.body as Buffer).toString("latin1");
      expect(t.startsWith("%PDF-1.4")).toBe(true);
      expect(t).toContain("Texto do PDF");
      expect(t).not.toContain("NOTA-PDF-SECRETA");
      // Selecionados: um por página; o master também (acesso total).
      const outro = await pdiAtivo(await admitir(rhA, empresaA));
      const s = await baixar(
        `/v1/pdis/pdf?ids=${pdi.id},${outro.id}`,
        masterA,
      ).expect(200);
      const ts = (s.body as Buffer).toString("latin1");
      expect(ts).toContain("/Count 2");
      expect(ts).not.toContain("NOTA-PDF-SECRETA");
      // Escopo: outra empresa e gestor fora do time, 404; outros papéis, 403.
      await get(`/v1/pdis/${pdi.id}/pdf`, rhB).expect(404);
      await get(`/v1/pdis/${pdi.id}/pdf`, gestorA).expect(404);
      await get(`/v1/pdis/pdf?ids=${pdi.id}`, gestorA).expect(404);
      for (const [, c] of outrosPapeis)
        await get(`/v1/pdis/${pdi.id}/pdf`, c).expect(403);
      // O gestor exporta o PDI que acompanha (gestor responsável).
      const meu = await criarPdi((await admitir(rhA, empresaA)).id, {
        ...DADOS,
        gestorResponsavelId: pessoaGestora.id,
      });
      await baixar(`/v1/pdis/${meu.id}/pdf`, gestorA).expect(200);
      // Não deixa rastro para os testes do gestor a seguir.
      await del(`/v1/pdis/${meu.id}`, rhA).expect(204);
    });

    it("T242 (R-227) — PDF do PDI e dos selecionados vão para a trilha; recusa não grava", async () => {
      const pdi = await pdiAtivo(await admitir(rhA, empresaA));
      const outro = await pdiAtivo(await admitir(rhA, empresaA));
      const baixar = (rota: string, c: Credencial) =>
        get(rota, c)
          .buffer(true)
          .parse((resposta, fim) => {
            const partes: Buffer[] = [];
            resposta.on("data", (c: Buffer) => partes.push(c));
            resposta.on("end", () => fim(null, Buffer.concat(partes)));
          });
      const exportacoes = (resource: string, id: string) =>
        prisma.auditEvent.findMany({
          where: {
            action: "exportacao_registrada" as never,
            resource,
            resourceId: id,
          },
        });
      await get(`/v1/pdis/${pdi.id}/pdf`, rhB).expect(404);
      expect(await exportacoes("exportacao_pdi_pdf", pdi.id)).toHaveLength(0);
      await baixar(`/v1/pdis/${pdi.id}/pdf`, rhA).expect(200);
      const [um] = await exportacoes("exportacao_pdi_pdf", pdi.id);
      expect(um).toMatchObject({ actorRole: "rh", companyId: empresaA });
      await baixar(`/v1/pdis/pdf?ids=${pdi.id},${outro.id}`, rhA).expect(200);
      for (const id of [pdi.id, outro.id]) {
        const lote = await exportacoes("exportacao_pdis_pdf", id);
        expect(lote).toHaveLength(1);
        expect(lote[0]).toMatchObject({ actorRole: "rh", companyId: empresaA });
      }
    });

    it("gestor: só o time; conduz e vê nota privada; não edita", async () => {
      const fora = await admitir(rhA, empresaA);
      const pdiFora = await pdiAtivo(fora);
      const pdiTime = await pdiAtivo(pessoaDoTime);
      await get(`/v1/pdis/${pdiFora.id}`, gestorA).expect(404);
      await get(`/v1/colaboradores/${fora.id}/pdis`, gestorA).expect(404);
      const lido = await get(`/v1/pdis/${pdiTime.id}`, gestorA).expect(200);
      expect(lido.body.permissoes).toEqual({
        editar: false,
        conduzir: true,
        verNotaPrivada: true,
        baixarAnexos: true,
      });
      const lista = await get("/v1/pdis", gestorA).expect(200);
      expect(lista.body.itens.map((i: { id: string }) => i.id)).toEqual([
        pdiTime.id,
      ]);
      expect(lista.body.indicadores.ativos).toBe(1);
      // A linha diz o que o gestor pode: conduz, não edita nem cria.
      expect(lista.body.podeCriar).toBe(false);
      expect(lista.body.itens[0].acoes).toEqual([
        "conduzir",
        "conversar",
        "comentar",
        "anexar",
      ]);
      await patch(`/v1/pdis/${pdiTime.id}`, gestorA)
        .send({ titulo: "x" })
        .expect(403);
      await post(`/v1/pdis/${pdiTime.id}/pausar`, gestorA)
        .send({ motivo: "x" })
        .expect(403);
      const e = pontos(lido.body)[0]!.entregaveis[0]!;
      const feito = await post(
        `/v1/pdis/${pdiTime.id}/entregaveis/${e.id}/concluir`,
        gestorA,
      )
        .send()
        .expect(200);
      expect(pontos(feito.body)[0]!.entregaveis[0]!.estado).toBe("concluido");
      await post(`/v1/pdis/${pdiTime.id}/conversas`, gestorA)
        .send({
          realizadaEm: HOJE,
          modo: "livre",
          texto: "Conversa do gestor",
          notaPrivada: "Nota do gestor",
        })
        .expect(201);
      await post(`/v1/pdis/${pdiFora.id}/entregaveis/${e.id}/concluir`, gestorA)
        .send()
        .expect(404);
      const aba = await get(
        `/v1/colaboradores/${pessoaDoTime.id}/pdis`,
        gestorA,
      ).expect(200);
      expect(aba.body.atual.id).toBe(pdiTime.id);
      expect(aba.body.podeCriar).toBe(false);
      // Concluir o próprio PDI do time pelo gestor: não (é edição).
      await post(`/v1/pdis/${pdiTime.id}/concluir`, gestorA)
        .send({ resultados: [] })
        .expect(403);
      await post(`/v1/pdis/${pdiTime.id}/cancelar`, rhA)
        .send({ motivo: "outro", detalhes: "Fim do teste" })
        .expect(200);
    });
    it("gestor responsável de fora do time também alcança o PDI; não o próprio", async () => {
      const fora = await admitir(rhA, empresaA);
      const pdi = await criarPdi(fora.id, {
        gestorResponsavelId: pessoaGestora.id,
      });
      const lido = await get(`/v1/pdis/${pdi.id}`, gestorA).expect(200);
      expect(lido.body.gestorResponsavel.id).toBe(pessoaGestora.id);
      const lista = await get("/v1/pdis?estado=rascunho", gestorA).expect(200);
      expect(lista.body.itens.map((i: { id: string }) => i.id)).toContain(
        pdi.id,
      );
      // A pessoa não é gestora responsável do próprio PDI.
      const si = await post("/v1/pdis", rhA)
        .send({
          colaboradorId: pessoaGestora.id,
          gestorResponsavelId: pessoaGestora.id,
        })
        .expect(422);
      expect(si.body.erros).toEqual([
        { campo: "gestorResponsavelId", motivo: "invalido" },
      ]);
      // O PDI da própria gestora (fora do time dela): fora do alcance.
      const proprio = await criarPdi(pessoaGestora.id);
      await get(`/v1/pdis/${proprio.id}`, gestorA).expect(404);
      const trocar = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ gestorResponsavelId: fora.id })
        .expect(422);
      expect(trocar.body.erros).toEqual([
        { campo: "gestorResponsavelId", motivo: "invalido" },
      ]);
      await del(`/v1/pdis/${proprio.id}`, rhA).expect(204);
      await del(`/v1/pdis/${pdi.id}`, rhA).expect(204);
    });
  });

  // -----------------------------------------------------------------------
  describe("criar e editar", () => {
    it("do zero: rascunho com as 7 categorias padrão e o gestor direto vazio", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await criarPdi(p.id);
      expect(pdi.estado).toBe("rascunho");
      expect(pdi.categorias.map((c: { chave: string }) => c.chave)).toEqual([
        "habilidades_tecnicas",
        "habilidades_interpessoais",
        "responsabilidades",
        "comportamentais",
        "organizacionais",
        "resultados",
        "lideranca",
      ]);
      expect(pdi.acoes).toEqual(
        expect.arrayContaining([
          "ativar",
          "excluir",
          "editar_dados",
          "editar_plano",
          "anexar",
        ]),
      );
      const ev = await get(`/v1/pdis/${pdi.id}/eventos`, rhA).expect(200);
      expect(ev.body.map((e: { tipo: string }) => e.tipo)).toEqual([
        "pdi_criado",
      ]);
      expect((await trilha(pdi.id)).map((e) => e.action)).toEqual([
        "desenvolvimento_pdi_criado",
      ]);
    });

    it("de modelo do sistema: copia plano, título e cadência; prazos pelo início", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await criarPdi(p.id, {
        modeloId: ID_MODELO_INTEGRACAO,
        inicio: "2026-12-01",
      });
      expect(pdi.titulo).toBe("Meus primeiros 90 dias no cargo");
      expect(pdi.foco).toBe("novo_no_cargo");
      expect(pdi.cadencia).toBe("mensal");
      // O fim é o mesmo dia 3 meses depois (P1-02).
      expect(pdi.fim).toBe("2027-03-01");
      expect(pdi.modeloOrigem).toEqual({
        id: ID_MODELO_INTEGRACAO,
        nome: "Primeiros 90 dias no cargo",
      });
      expect(pontos(pdi).map((x) => x.titulo)).toHaveLength(5);
      const prazos = pdi.categorias.flatMap(
        (c: { pontos: { prazo: string }[] }) => c.pontos.map((x) => x.prazo),
      );
      // A categoria técnica vem primeiro (ordem das padrão).
      expect(prazos).toEqual([
        "2027-02-28",
        "2026-12-31",
        "2026-12-31",
        "2027-01-31",
        "2027-02-28",
      ]);
      // Mudar o início recalcula os prazos relativos.
      const mudou = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ inicio: "2027-01-01" })
        .expect(200);
      const novos = mudou.body.categorias.flatMap(
        (c: { pontos: { prazo: string }[] }) => c.pontos.map((x) => x.prazo),
      );
      expect(novos).toEqual([
        "2027-03-31",
        "2027-01-31",
        "2027-01-31",
        "2027-02-28",
        "2027-03-31",
      ]);
      // Modelo inexistente: campo indisponível.
      const r = await post("/v1/pdis", rhA)
        .send({
          colaboradorId: p.id,
          modeloId: "5d1f0a10-7e2b-4c3a-9a10-0000000000ff",
        })
        .expect(422);
      expect(r.body.erros).toEqual([
        { campo: "modeloId", motivo: "indisponivel" },
      ]);
    });

    it("a 1ª conversa sugerida acompanha a troca de cadência; a escolhida à mão fica (P2-02)", async () => {
      const p = await admitir(rhA, empresaA);
      const inicio = "2027-03-01";
      const fim = "2027-05-31";
      const pdi = await criarPdi(p.id, {
        inicio,
        fim,
        cadencia: "mensal",
        primeiraConversa: "2027-03-31",
      });
      const q = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ cadencia: "quinzenal" })
        .expect(200);
      // 31/05 − 5 × 15 dias = 17/03 (quarta).
      expect(q.body.primeiraConversa).toBe("2027-03-17");
      const b = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ cadencia: "bimestral" })
        .expect(200);
      expect(b.body.primeiraConversa).toBe("2027-05-31");
      await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ primeiraConversa: "2027-04-05" })
        .expect(200);
      const m = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ cadencia: "mensal" })
        .expect(200);
      expect(m.body.primeiraConversa).toBe("2027-04-05");
    });

    it("dados: validações por campo, sem refletir o valor", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await criarPdi(p.id);
      const r = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({
          titulo: "t".repeat(121),
          descricao: "[x](javascript:alert(1))",
          cargoAlvoId: "11111111-1111-4111-8111-111111111111",
          gestorResponsavelId: "22222222-2222-4222-8222-222222222222",
          inicio: "2027-02-30",
        })
        .expect(422);
      expect(r.body.erros).toEqual([
        { campo: "titulo", motivo: "invalido" },
        { campo: "descricao", motivo: "invalido" },
        { campo: "inicio", motivo: "invalido" },
        { campo: "cargoAlvoId", motivo: "indisponivel" },
        { campo: "gestorResponsavelId", motivo: "indisponivel" },
      ]);
      expect(JSON.stringify(r.body)).not.toContain("javascript");
      const datas = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ inicio: HOJE, fim: HOJE })
        .expect(422);
      expect(datas.body.erros).toEqual([
        { campo: "fim", motivo: "fim_antes_do_inicio" },
      ]);
      const conversa = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ inicio: HOJE, fim: FIM, primeiraConversa: somarDias(FIM, 1) })
        .expect(422);
      expect(conversa.body.erros).toEqual([
        { campo: "primeiraConversa", motivo: "fora_do_periodo" },
      ]);
      // Forma errada: 400.
      await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ foco: "outro" })
        .expect(400);
      await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ desconhecido: 1 })
        .expect(400);
    });

    it("gestor responsável vem do gestor direto do cadastro e pode ser trocado", async () => {
      const gestora = await admitir(rhA, empresaA);
      const p = await admitir(rhA, empresaA);
      await prisma.contratoVinculo.upsert({
        where: { vinculoId: p.vinculoId },
        create: {
          vinculoId: p.vinculoId,
          empresaId: empresaA,
          gestorDiretoColaboradorId: gestora.id,
        },
        update: { gestorDiretoColaboradorId: gestora.id },
      });
      const pdi = await criarPdi(p.id);
      expect(pdi.gestorResponsavel).toEqual({
        id: gestora.id,
        nome: gestora.nome,
      });
      const outra = await admitir(rhA, empresaA);
      const r = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ gestorResponsavelId: outra.id })
        .expect(200);
      expect(r.body.gestorResponsavel.id).toBe(outra.id);
      const limpo = await patch(`/v1/pdis/${pdi.id}`, rhA)
        .send({ gestorResponsavelId: null })
        .expect(200);
      expect(limpo.body.gestorResponsavel).toBeNull();
    });

    it("plano: pesos 100, ≥1 entregável, ids do próprio PDI; edição preserva estado", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await criarPdi(p.id);
      const ruim = await put(`/v1/pdis/${pdi.id}/plano`, rhA)
        .send({
          categorias: [
            {
              chave: "resultados",
              pontos: [
                {
                  titulo: "A",
                  entregaveis: [
                    { titulo: "x", peso: 60 },
                    { titulo: "y", peso: 30 },
                  ],
                },
                { titulo: "B", entregaveis: [] },
              ],
            },
          ],
        })
        .expect(422);
      expect(ruim.body.erros).toEqual([
        {
          campo: "plano.categorias[0].pontos[0].entregaveis",
          motivo: "soma_diferente_de_100",
        },
        {
          campo: "plano.categorias[0].pontos[1].entregaveis",
          motivo: "sem_entregaveis",
        },
      ]);
      const ok = await put(`/v1/pdis/${pdi.id}/plano`, rhA)
        .send(planoBasico())
        .expect(200);
      expect(pontos(ok.body).map((x) => [x.numero, x.titulo])).toEqual([
        [1, "Bater a meta do trimestre"],
        [2, "Inglês para reuniões"],
      ]);
      // Id de outro PDI: recusado.
      const outro = await criarPdi(p.id, { plano: planoBasico() });
      const alheio = pontos(outro)[0]!;
      const r = await put(`/v1/pdis/${pdi.id}/plano`, rhA)
        .send({
          categorias: [
            {
              chave: "resultados",
              pontos: [
                {
                  id: alheio.id,
                  titulo: "x",
                  entregaveis: [{ titulo: "a", peso: 100 }],
                },
              ],
            },
          ],
        })
        .expect(422);
      expect(r.body.erros).toEqual([
        { campo: "plano.categorias[0].pontos[0].id", motivo: "invalido" },
      ]);
      // Ativa, conclui um entregável e reedita o plano: o estado fica.
      await patch(`/v1/pdis/${pdi.id}`, rhA).send(DADOS).expect(200);
      const ativo = await post(`/v1/pdis/${pdi.id}/ativar`, rhA)
        .send()
        .expect(200);
      const [p1, p2] = pontos(ativo.body);
      await post(
        `/v1/pdis/${pdi.id}/entregaveis/${p1!.entregaveis[0]!.id}/concluir`,
        rhA,
      )
        .send()
        .expect(200);
      const reeditado = await put(`/v1/pdis/${pdi.id}/plano`, rhA)
        .send({
          categorias: [
            {
              chave: "resultados",
              pontos: [
                {
                  id: p1!.id,
                  titulo: "Meta renomeada",
                  prazo: somarDias(HOJE, 30),
                  entregaveis: [
                    {
                      id: p1!.entregaveis[0]!.id,
                      titulo: "Plano de contas",
                      peso: 70,
                      pesoManual: true,
                    },
                    {
                      id: p1!.entregaveis[1]!.id,
                      titulo: "Meta entregue",
                      peso: 30,
                    },
                  ],
                },
              ],
            },
          ],
        })
        .expect(200);
      const [r1] = pontos(reeditado.body);
      expect(r1!.titulo).toBe("Meta renomeada");
      expect(r1!.entregaveis[0]).toMatchObject({
        estado: "concluido",
        peso: 70,
        pesoManual: true,
      });
      expect(r1!.progresso).toBe(70);
      expect(pontos(reeditado.body)).toHaveLength(1);
      const tipos = (
        await get(`/v1/pdis/${pdi.id}/eventos`, rhA).expect(200)
      ).body.map((e: { tipo: string }) => e.tipo);
      expect(tipos).toContain("ponto_removido");
      expect(tipos.filter((t: string) => t === "ponto_removido")).toHaveLength(
        1,
      );
      expect(p2).toBeDefined();
      // Em andamento, plano vazio ou ponto sem prazo: recusado.
      const vazio = await put(`/v1/pdis/${pdi.id}/plano`, rhA)
        .send({ categorias: [] })
        .expect(422);
      expect(vazio.body.erros).toEqual([
        { campo: "plano", motivo: "sem_pontos" },
      ]);
      // P3-04: ponto sem prazo é aceito (prazo opcional).
      const semPrazo = await put(`/v1/pdis/${pdi.id}/plano`, rhA)
        .send({
          categorias: [
            {
              chave: "resultados",
              pontos: [
                { titulo: "x", entregaveis: [{ titulo: "a", peso: 100 }] },
              ],
            },
          ],
        })
        .expect(200);
      expect(pontos(semPrazo.body).map((x) => x.titulo)).toEqual(["x"]);
    });
  });

  // -----------------------------------------------------------------------
  describe("ativar e estados", () => {
    it("pendências para ativar por campo", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await criarPdi(p.id, {
        foco: "novo_no_cargo",
        gestorResponsavelId: gestoraNeutra.id,
      });
      const r = await post(`/v1/pdis/${pdi.id}/ativar`, rhA).send().expect(422);
      expect(r.body.erros).toEqual([
        { campo: "titulo", motivo: "obrigatorio" },
        { campo: "cargoAlvoId", motivo: "obrigatorio" },
        { campo: "inicio", motivo: "obrigatorio" },
        { campo: "fim", motivo: "obrigatorio" },
        { campo: "cadencia", motivo: "obrigatorio" },
        { campo: "primeiraConversa", motivo: "obrigatorio" },
        { campo: "plano", motivo: "sem_pontos" },
      ]);
      expect(
        (await get(`/v1/pdis/${pdi.id}`, rhA).expect(200)).body.estado,
      ).toBe("rascunho");
    });

    it("ativa: conversas pela cadência em dia útil e lembretes gravados (D9)", async () => {
      const p = await admitir(rhA, empresaA);
      const criado = await criarPdi(p.id, {
        ...DADOS,
        gestorResponsavelId: gestoraNeutra.id,
        plano: planoBasico(),
        lembretes: { gestor: true, colaborador: false, rh: true },
      });
      const r = await post(`/v1/pdis/${criado.id}/ativar`, rhA)
        .send()
        .expect(200);
      expect(r.body.estado).toBe("em_andamento");
      expect(r.body.conversas.length).toBeGreaterThanOrEqual(2);
      expect(
        r.body.conversas.every(
          (c: { situacao: string }) => c.situacao !== "realizada",
        ),
      ).toBe(true);
      for (const c of r.body.conversas as { data: string }[]) {
        const dia = new Date(`${c.data}T00:00:00Z`).getUTCDay();
        expect(dia).not.toBe(0);
        expect(dia).not.toBe(6);
      }
      expect(r.body.lembretes).toEqual({
        gestor: true,
        colaborador: false,
        rh: true,
        ativo: false,
        envioDisponivel: false,
      });
      const lembretes = await prisma.pdiLembrete.findMany({
        where: { pdiId: criado.id },
      });
      expect(lembretes).toHaveLength(r.body.conversas.length * 2);
      expect(lembretes.every((l) => l.situacao === "aguardando_email")).toBe(
        true,
      );
      expect(new Set(lembretes.map((l) => l.tipo))).toEqual(
        new Set(["antes_da_conversa", "sem_registro"]),
      );
      expect((await trilha(criado.id)).map((e) => e.action)).toContain(
        "desenvolvimento_pdi_ativado",
      );
      // Trocar a cadência refaz a agenda e os lembretes.
      const q = await patch(`/v1/pdis/${criado.id}`, rhA)
        .send({ cadencia: "quinzenal" })
        .expect(200);
      expect(q.body.conversas.length).toBeGreaterThan(r.body.conversas.length);
      expect(
        await prisma.pdiLembrete.count({ where: { pdiId: criado.id } }),
      ).toBe(q.body.conversas.length * 2);
      // Em andamento, campo exigido não pode sumir.
      const sumiu = await patch(`/v1/pdis/${criado.id}`, rhA)
        .send({ titulo: null })
        .expect(422);
      expect(sumiu.body.erros).toEqual([
        { campo: "titulo", motivo: "obrigatorio" },
      ]);
    });

    it("P3-01: sem gestor ativa sem conversas; ganhar gestor gera a agenda e perder tira", async () => {
      const p = await admitir(rhA, empresaA);
      const criado = await criarPdi(p.id, {
        titulo: "Sem quem conduza",
        foco: "crescer_no_cargo",
        inicio: HOJE,
        fim: FIM,
        cadencia: "mensal",
        lembretes: { gestor: true, colaborador: true, rh: true },
        plano: planoBasico(),
      });
      expect(criado.gestorResponsavel).toBeNull();
      expect(criado.primeiraConversa).toBeNull();
      const r = await post(`/v1/pdis/${criado.id}/ativar`, rhA)
        .send()
        .expect(200);
      expect(r.body.estado).toBe("em_andamento");
      expect(r.body.conversas).toEqual([]);
      expect(
        await prisma.pdiLembrete.count({ where: { pdiId: criado.id } }),
      ).toBe(0);
      const comGestor = await patch(`/v1/pdis/${criado.id}`, rhA)
        .send({ gestorResponsavelId: gestoraNeutra.id })
        .expect(200);
      expect(comGestor.body.primeiraConversa).not.toBeNull();
      expect(comGestor.body.conversas.length).toBeGreaterThanOrEqual(2);
      const semGestor = await patch(`/v1/pdis/${criado.id}`, rhA)
        .send({ gestorResponsavelId: null })
        .expect(200);
      expect(semGestor.body.conversas).toEqual([]);
    });

    it("P3-04: ativa com ponto sem prazo, que nunca fica vencido", async () => {
      const p = await admitir(rhA, empresaA);
      const plano = planoBasico();
      delete (plano.categorias[0]!.pontos[0] as { prazo?: string }).prazo;
      const criado = await criarPdi(p.id, {
        ...DADOS,
        gestorResponsavelId: gestoraNeutra.id,
        plano,
      });
      const r = await post(`/v1/pdis/${criado.id}/ativar`, rhA)
        .send()
        .expect(200);
      const [semPrazo] = pontos(r.body);
      expect(
        (semPrazo as unknown as { prazo: string | null }).prazo,
      ).toBeNull();
      const aba = (await get(`/v1/colaboradores/${p.id}/pdis`, rhA).expect(200))
        .body;
      expect(aba.atual.alertas.pontoVencido).toBe(false);
    });

    it("um em andamento por pessoa: 409 com o id do vigente", async () => {
      const p = await admitir(rhA, empresaA);
      const a = await pdiAtivo(p);
      const b = await criarPdi(p.id, { ...DADOS, plano: planoBasico() });
      const r = await post(`/v1/pdis/${b.id}/ativar`, rhA).send().expect(409);
      expect(r.body).toMatchObject({
        codigo: "pdi_ja_em_andamento",
        pdiId: a.id,
      });
      await post(`/v1/pdis/${a.id}/ativar`, rhA).send().expect(409);
      const estado = await post(`/v1/pdis/${a.id}/ativar`, rhA)
        .send()
        .expect(409);
      expect(estado.body.codigo).toBe("pdi_estado_nao_permite");
    });

    it("pausar (motivo obrigatório), retomar, cancelar e arquivar", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const semMotivo = await post(`/v1/pdis/${pdi.id}/pausar`, rhA)
        .send({ motivo: "  " })
        .expect(422);
      expect(semMotivo.body.erros).toEqual([
        { campo: "motivo", motivo: "obrigatorio" },
      ]);
      const passada = await post(`/v1/pdis/${pdi.id}/pausar`, rhA)
        .send({ motivo: "Férias", retomadaPrevista: somarDias(HOJE, -1) })
        .expect(422);
      expect(passada.body.erros).toEqual([
        { campo: "retomadaPrevista", motivo: "invalido" },
      ]);
      const pausado = await post(`/v1/pdis/${pdi.id}/pausar`, rhA)
        .send({ motivo: "Licença", retomadaPrevista: somarDias(HOJE, 10) })
        .expect(200);
      expect(pausado.body.pausa).toMatchObject({
        motivo: "Licença",
        retomadaPrevista: somarDias(HOJE, 10),
      });
      // Pausado: entregáveis e conversas continuam (P1-08, P2-08).
      expect(pausado.body.acoes).toContain("conversar");
      expect(pausado.body.acoes).toContain("conduzir");
      const e = pontos(pausado.body)[0]!.entregaveis[0]!;
      const concluido = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e.id}/concluir`,
        rhA,
      )
        .send()
        .expect(200);
      expect(concluido.body.estado).toBe("pausado");
      await post(`/v1/pdis/${pdi.id}/entregaveis/${e.id}/reabrir`, rhA)
        .send()
        .expect(200);
      const conversou = await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({ realizadaEm: HOJE, modo: "livre", texto: "x" })
        .expect(201);
      expect(conversou.body.estado).toBe("pausado");
      expect(
        conversou.body.conversas.some(
          (c: { situacao: string }) => c.situacao === "realizada",
        ),
      ).toBe(true);
      await post(`/v1/pdis/${pdi.id}/arquivar`, rhA).send().expect(409);
      const retomado = await post(`/v1/pdis/${pdi.id}/retomar`, rhA)
        .send()
        .expect(200);
      expect(retomado.body.estado).toBe("em_andamento");
      expect(retomado.body.pausa).toBeNull();
      // P2-09: o motivo vem da lista fechada; texto livre ou ausente é 400.
      await post(`/v1/pdis/${pdi.id}/cancelar`, rhA)
        .send({ motivo: "Mudou de área" })
        .expect(400);
      await post(`/v1/pdis/${pdi.id}/cancelar`, rhA).send({}).expect(400);
      const cancelado = await post(`/v1/pdis/${pdi.id}/cancelar`, rhA)
        .send({ motivo: "mudou_de_cargo_ou_area", detalhes: "Foi para vendas" })
        .expect(200);
      expect(cancelado.body.cancelamento).toMatchObject({
        motivo: "Mudou de cargo ou de área — Foi para vendas",
        porDesligamento: false,
      });
      expect(
        cancelado.body.conversas.every(
          (c: { situacao: string }) => c.situacao === "realizada",
        ),
      ).toBe(true);
      await patch(`/v1/pdis/${pdi.id}`, rhA).send({ titulo: "x" }).expect(409);
      const arquivado = await post(`/v1/pdis/${pdi.id}/arquivar`, rhA)
        .send()
        .expect(200);
      expect(arquivado.body.arquivado).toBe(true);
      // Revisão T222 (menus, item 1): o arquivado só pode ser desarquivado.
      expect(arquivado.body.acoes).toEqual(["desarquivar"]);
      await post(`/v1/pdis/${pdi.id}/arquivar`, rhA).send().expect(409);
      // Desarquivar: o gestor e outros papéis não; o RH volta ao estado anterior.
      await post(`/v1/pdis/${pdi.id}/desarquivar`, gestorA).send().expect(403);
      await post(`/v1/pdis/${pdi.id}/desarquivar`, rhB).send().expect(404);
      const volta = await post(`/v1/pdis/${pdi.id}/desarquivar`, rhA)
        .send()
        .expect(200);
      expect(volta.body).toMatchObject({
        arquivado: false,
        estado: "cancelado",
      });
      expect(volta.body.acoes).toEqual(["arquivar"]);
      await post(`/v1/pdis/${pdi.id}/desarquivar`, rhA).send().expect(409);
      expect((await trilha(pdi.id)).map((e) => e.action)).toContain(
        "desenvolvimento_pdi_desarquivado",
      );
      await post(`/v1/pdis/${pdi.id}/arquivar`, rhA).send().expect(200);
      const tipos = (
        await get(`/v1/pdis/${pdi.id}/eventos?grupo=pdi`, rhA).expect(200)
      ).body.map(
        (x: { tipo: string; de: string | null; para: string | null }) =>
          `${x.tipo}:${x.de ?? ""}>${x.para ?? ""}`,
      );
      expect(tipos).toEqual([
        "arquivado:cancelado>",
        "desarquivado:>cancelado",
        "arquivado:cancelado>",
        "estado_alterado:em_andamento>cancelado",
        "estado_alterado:pausado>em_andamento",
        "estado_alterado:em_andamento>pausado",
        "estado_alterado:rascunho>em_andamento",
        "pdi_criado:>rascunho",
      ]);
    });

    it("excluir: só o rascunho (D5), com os anexos", async () => {
      const p = await admitir(rhA, empresaA);
      const rascunho = await criarPdi(p.id, { plano: planoBasico() });
      const ponto = pontos(rascunho)[0]!;
      const comAnexo = await post(
        `/v1/pdis/${rascunho.id}/pontos/${ponto.id}/anexos`,
        rhA,
      )
        .set("Content-Type", "application/octet-stream")
        .set("x-evolli-anexo-tipo", "application/pdf")
        .set("x-evolli-anexo-extensao", "pdf")
        .send(PDF)
        .expect(201);
      expect(comAnexo.body.anexos).toHaveLength(1);
      const chave = (
        await prisma.pdiAnexo.findFirstOrThrow({
          where: { pdiId: rascunho.id },
        })
      ).chave!;
      expect(await armazenamento.ler(chave)).not.toBeNull();
      await del(`/v1/pdis/${rascunho.id}`, rhA).expect(204);
      await get(`/v1/pdis/${rascunho.id}`, rhA).expect(404);
      expect(await armazenamento.ler(chave)).toBeNull();
      expect(
        await prisma.pdiEvento.count({ where: { pdiId: rascunho.id } }),
      ).toBe(0);
      const ativo = await pdiAtivo(p);
      const r = await del(`/v1/pdis/${ativo.id}`, rhA).expect(409);
      expect(r.body.codigo).toBe("pdi_estado_nao_permite");
    });
  });

  // -----------------------------------------------------------------------
  describe("condução", () => {
    it("entregáveis: concluir, reabrir, pedir ajuste (texto obrigatório) e progresso", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const [p1, p2] = pontos(pdi);
      const e1 = p1!.entregaveis[0]!;
      const feito = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e1.id}/concluir`,
        rhA,
      )
        .send()
        .expect(200);
      expect(pontos(feito.body)[0]!.progresso).toBe(50);
      expect(feito.body.progresso).toBe(25);
      expect(feito.body.entregaveis).toMatchObject({
        total: 5,
        concluidos: 1,
        pendentes: 4,
      });
      await post(`/v1/pdis/${pdi.id}/entregaveis/${e1.id}/concluir`, rhA)
        .send()
        .expect(409);
      const semTexto = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e1.id}/pedir-ajuste`,
        rhA,
      )
        .send({ texto: "" })
        .expect(422);
      expect(semTexto.body.erros).toEqual([
        { campo: "texto", motivo: "obrigatorio" },
      ]);
      const ajuste = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e1.id}/pedir-ajuste`,
        rhA,
      )
        .send({ texto: "Faltou a planilha." })
        .expect(200);
      expect(pontos(ajuste.body)[0]!.entregaveis[0]).toMatchObject({
        estado: "pendente",
        comentarios: 1,
        ajustePedidoEm: expect.any(String),
      });
      const coms = await get(
        `/v1/pdis/${pdi.id}/entregaveis/${e1.id}/comentarios`,
        rhA,
      ).expect(200);
      expect(coms.body).toEqual([
        expect.objectContaining({
          texto: "Faltou a planilha.",
          pedidoAjuste: true,
        }),
      ]);
      await post(`/v1/pdis/${pdi.id}/entregaveis/${e1.id}/concluir`, rhA)
        .send()
        .expect(200);
      const reaberto = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e1.id}/reabrir`,
        rhA,
      )
        .send()
        .expect(200);
      expect(pontos(reaberto.body)[0]!.entregaveis[0]!.estado).toBe("pendente");
      await post(`/v1/pdis/${pdi.id}/entregaveis/${e1.id}/reabrir`, rhA)
        .send()
        .expect(409);
      // Entregável de outro PDI: 404.
      await post(
        `/v1/pdis/${pdi.id}/entregaveis/${p2!.entregaveis[0]!.id}/concluir`,
        rhA,
      )
        .send()
        .expect(200);
      const outro = await criarPdi(p.id, { plano: planoBasico() });
      await post(
        `/v1/pdis/${pdi.id}/entregaveis/${pontos(outro)[0]!.entregaveis[0]!.id}/concluir`,
        rhA,
      )
        .send()
        .expect(404);
      const ev = await get(
        `/v1/pdis/${pdi.id}/eventos?grupo=entregaveis`,
        rhA,
      ).expect(200);
      expect(ev.body[ev.body.length - 1]).toMatchObject({
        tipo: "entregavel_estado",
        de: "pendente",
        para: "concluido",
      });
      const comentarios = await get(
        `/v1/pdis/${pdi.id}/eventos?grupo=comentarios`,
        rhA,
      ).expect(200);
      expect(comentarios.body).toEqual([
        expect.objectContaining({
          tipo: "ajuste_pedido",
          texto: "Faltou a planilha.",
        }),
      ]);
    });

    it("comentários: Enter envia; texto obrigatório e até 2000", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const e = pontos(pdi)[0]!.entregaveis[0]!;
      const r = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e.id}/comentarios`,
        rhA,
      )
        .send({ texto: "Bom começo." })
        .expect(201);
      expect(r.body).toEqual([
        expect.objectContaining({ texto: "Bom começo.", pedidoAjuste: false }),
      ]);
      const longo = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e.id}/comentarios`,
        rhA,
      )
        .send({ texto: "a".repeat(2001) })
        .expect(422);
      expect(longo.body.erros).toEqual([
        { campo: "texto", motivo: "invalido" },
      ]);
      await post(`/v1/pdis/${pdi.id}/entregaveis/${e.id}/comentarios`, rhA)
        .send({ texto: 5 })
        .expect(422);
      expect((await trilha(pdi.id)).map((x) => x.action)).toContain(
        "desenvolvimento_comentario_registrado",
      );
    });

    it("conversas: registrar a prevista (livre e por ponto), agendar, alterar data e remover", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const prevista = pdi.conversas[0];
      const [p1] = pontos(pdi);
      const futura = await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({
          conversaId: prevista.id,
          realizadaEm: somarDias(HOJE, 1),
          modo: "livre",
          texto: "x",
        })
        .expect(422);
      expect(futura.body.erros).toEqual([
        { campo: "realizadaEm", motivo: "futura" },
      ]);
      const semTexto = await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({ realizadaEm: HOJE, modo: "livre" })
        .expect(422);
      expect(semTexto.body.erros).toEqual([
        { campo: "texto", motivo: "obrigatorio" },
      ]);
      const reg = await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({
          conversaId: prevista.id,
          realizadaEm: HOJE,
          andamento: "no_ritmo",
          modo: "livre",
          texto: "**Bom** ritmo.",
        })
        .expect(201);
      const registrada = reg.body.conversas.find(
        (c: { id: string }) => c.id === prevista.id,
      );
      expect(registrada).toMatchObject({
        situacao: "realizada",
        andamento: "no_ritmo",
        modo: "livre",
        texto: "**Bom** ritmo.",
        numero: 1,
      });
      expect(
        await prisma.pdiLembrete.count({ where: { conversaId: prevista.id } }),
      ).toBe(0);
      await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({
          conversaId: prevista.id,
          realizadaEm: HOJE,
          modo: "livre",
          texto: "de novo",
        })
        .expect(409);
      const porPontoSem = await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({ realizadaEm: HOJE, modo: "por_ponto" })
        .expect(422);
      expect(porPontoSem.body.erros).toEqual([
        { campo: "itens", motivo: "obrigatorio" },
      ]);
      const avulsa = await post(`/v1/pdis/${pdi.id}/conversas`, rhA)
        .send({
          realizadaEm: HOJE,
          modo: "por_ponto",
          itens: [
            {
              pontoId: p1!.id,
              andamento: "atencao",
              avancos: "Curso feito",
              bloqueios: null,
              proximosPassos: "Projeto",
            },
          ],
        })
        .expect(201);
      const nova = avulsa.body.conversas.find(
        (c: { origem: string }) => c.origem === "avulsa",
      );
      expect(nova.itens).toEqual([
        {
          pontoId: p1!.id,
          andamento: "atencao",
          avancos: "Curso feito",
          bloqueios: null,
          proximosPassos: "Projeto",
        },
      ]);
      // Agendar fora da cadência, mudar a data e remover.
      const data = somarDias(HOJE, 5);
      const ag = await post(`/v1/pdis/${pdi.id}/conversas/agendar`, rhA)
        .send({ data })
        .expect(201);
      const agendada = ag.body.conversas.find(
        (c: { origem: string }) => c.origem === "agendada",
      );
      expect(agendada).toMatchObject({
        situacao: "prevista",
        dataPrevista: data,
      });
      const mudou = await patch(
        `/v1/pdis/${pdi.id}/conversas/${agendada.id}`,
        rhA,
      )
        .send({ dataPrevista: somarDias(HOJE, 6) })
        .expect(200);
      expect(
        mudou.body.conversas.find((c: { id: string }) => c.id === agendada.id)
          .dataPrevista,
      ).toBe(somarDias(HOJE, 6));
      await patch(`/v1/pdis/${pdi.id}/conversas/${agendada.id}`, rhA)
        .send({ texto: "não" })
        .expect(422);
      // Editar o registro da realizada (a data prevista não).
      const editada = await patch(
        `/v1/pdis/${pdi.id}/conversas/${prevista.id}`,
        rhA,
      )
        .send({ texto: "Texto revisto", notaPrivada: "Privado" })
        .expect(200);
      expect(
        editada.body.conversas.find(
          (c: { id: string }) => c.id === prevista.id,
        ),
      ).toMatchObject({ texto: "Texto revisto", notaPrivada: "Privado" });
      await patch(`/v1/pdis/${pdi.id}/conversas/${prevista.id}`, rhA)
        .send({ dataPrevista: HOJE })
        .expect(422);
      const removida = await del(
        `/v1/pdis/${pdi.id}/conversas/${agendada.id}`,
        rhA,
      ).expect(200);
      expect(
        removida.body.conversas.map((c: { id: string }) => c.id),
      ).not.toContain(agendada.id);
      await del(`/v1/pdis/${pdi.id}/conversas/${prevista.id}`, rhA).expect(409);
      const ev = await get(
        `/v1/pdis/${pdi.id}/eventos?grupo=conversas`,
        rhA,
      ).expect(200);
      expect(ev.body.map((x: { tipo: string }) => x.tipo)).toEqual([
        "conversa_removida",
        "conversa_alterada",
        "conversa_alterada",
        "conversa_agendada",
        "conversa_registrada",
        "conversa_registrada",
      ]);
      expect(JSON.stringify(ev.body)).not.toContain("Privado");
    });

    it("agenda prévia: ancorada no fim, com feriado local da empresa (P2-02)", async () => {
      const rota = "/v1/pdis/agenda-previa?inicio=2027-03-01&fim=2027-05-31";
      const r = await get(`${rota}&cadencia=mensal`, rhA).expect(200);
      // Do fim (segunda 31/05) para trás, um mês por vez: 3 conversas.
      expect(r.body).toEqual({
        datas: ["2027-03-31", "2027-04-30", "2027-05-31"],
        total: 3,
      });
      const quinzenal = await get(`${rota}&cadencia=quinzenal`, rhA).expect(
        200,
      );
      expect(quinzenal.body.total).toBe(6);
      const bimestral = await get(`${rota}&cadencia=bimestral`, rhA).expect(
        200,
      );
      expect(bimestral.body.datas).toEqual(["2027-05-31"]);
      // A 1ª escolhida à mão abre a agenda.
      const amao = await get(
        `${rota}&cadencia=mensal&primeiraConversa=2027-03-15`,
        rhA,
      ).expect(200);
      expect(amao.body.datas).toEqual([
        "2027-03-15",
        "2027-03-31",
        "2027-04-30",
        "2027-05-31",
      ]);
      await prisma.escalaFeriadoLocal.create({
        data: {
          empresaId: empresaA,
          data: new Date("2027-03-31T00:00:00Z"),
          nome: "Feriado local sintético",
          tipo: "municipal",
          unidadeIds: [],
          criadoPorUserId: (
            await prisma.accessUser.findUniqueOrThrow({
              where: { email: "rh.pdia@example.test" },
            })
          ).id,
        },
      });
      const com = await get(`${rota}&cadencia=mensal`, rhA).expect(200);
      expect(com.body.datas).toEqual([
        "2027-03-30",
        "2027-04-30",
        "2027-05-31",
      ]);
      const errado = await get(
        "/v1/pdis/agenda-previa?inicio=2027-03-01&fim=2027-02-01&cadencia=mensal",
        rhA,
      ).expect(422);
      expect(errado.body.erros).toEqual([
        { campo: "fim", motivo: "fim_antes_do_inicio" },
      ]);
      const semInicio = await get(
        "/v1/pdis/agenda-previa?fim=2027-02-01&cadencia=mensal",
        rhA,
      ).expect(422);
      expect(semInicio.body.erros).toEqual([
        { campo: "inicio", motivo: "obrigatorio" },
      ]);
    });

    it("anexos: arquivo (conferido e antivírus), link, download auditado (inclusive do master, T221) e remover", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const ponto = pontos(pdi)[0]!;
      const rota = `/v1/pdis/${pdi.id}/pontos/${ponto.id}/anexos`;
      const enviar = (
        bytes: Buffer,
        tipo: string,
        ext: string,
        nome?: string,
      ) => {
        const t = post(rota, rhA)
          .set("Content-Type", "application/octet-stream")
          .set("x-evolli-anexo-tipo", tipo)
          .set("x-evolli-anexo-extensao", ext);
        return (
          nome ? t.set("x-evolli-anexo-nome", encodeURIComponent(nome)) : t
        ).send(bytes);
      };
      const formato = await enviar(PDF, "image/png", "png").expect(422);
      expect(formato.body.codigo).toBe("pdi_anexo_formato_invalido");
      const virus = await enviar(
        PDF_COM_VIRUS,
        "application/pdf",
        "pdf",
      ).expect(422);
      expect(virus.body.codigo).toBe("pdi_anexo_reprovado_antivirus");
      verificador.falhar = true;
      const fora = await enviar(PDF, "application/pdf", "pdf").expect(503);
      expect(fora.body.codigo).toBe("pdi_anexo_verificacao_indisponivel");
      verificador.falhar = false;
      await post(rota, rhA)
        .set("Content-Type", "application/json")
        .send({})
        .expect(415);
      const ok = await enviar(
        PDF,
        "application/pdf",
        "pdf",
        "Certificado do curso.pdf",
      ).expect(201);
      const anexo = pontos(ok.body)[0]!.anexos[0]!;
      expect(anexo).toMatchObject({
        tipo: "arquivo",
        nome: "Certificado do curso.pdf",
      });
      const baixado = await get(
        `/v1/pdis/${pdi.id}/anexos/${anexo.id}/arquivo`,
        gestorA,
      ).expect(404);
      expect(baixado.body.status_code).toBe(404);
      const arquivo = await get(
        `/v1/pdis/${pdi.id}/anexos/${anexo.id}/arquivo`,
        rhA,
      )
        .buffer(true)
        .expect(200);
      expect(arquivo.headers["content-type"]).toBe("application/pdf");
      expect(arquivo.headers["content-disposition"]).toContain(
        "Certificado do curso.pdf".replace(/ /g, "%20"),
      );
      expect(Buffer.from(arquivo.body).equals(PDF)).toBe(true);
      // T221 — acesso total: o master com empresa ativa também baixa, e o
      // download dele é auditado como o do RH.
      const doMaster = await get(
        `/v1/pdis/${pdi.id}/anexos/${anexo.id}/arquivo`,
        masterA,
      )
        .buffer(true)
        .expect(200);
      expect(Buffer.from(doMaster.body).equals(PDF)).toBe(true);
      expect(
        (await trilha(anexo.id)).map((e) => [e.action, e.actorRole]),
      ).toEqual([
        ["desenvolvimento_anexo_baixado", "rh"],
        ["desenvolvimento_anexo_baixado", "master_tecnico"],
      ]);
      const linkRuim = await post(
        `/v1/pdis/${pdi.id}/pontos/${ponto.id}/links`,
        rhA,
      )
        .send({ url: "javascript:alert(1)" })
        .expect(422);
      expect(linkRuim.body.erros).toEqual([
        { campo: "url", motivo: "invalido" },
      ]);
      const link = await post(
        `/v1/pdis/${pdi.id}/pontos/${ponto.id}/links`,
        rhA,
      )
        .send({ url: "https://cursos.exemplo.test/aula" })
        .expect(201);
      const anexoLink = pontos(link.body)[0]!.anexos[1]!;
      expect(anexoLink).toMatchObject({
        tipo: "link",
        nome: "cursos.exemplo.test",
      });
      const lista = await get(`/v1/pdis/${pdi.id}/anexos`, rhA).expect(200);
      expect(lista.body.map((a: { id: string }) => a.id)).toEqual([
        anexoLink.id,
        anexo.id,
      ]);
      expect(lista.body[0].ponto).toEqual({ numero: 1, titulo: ponto.titulo });
      const chave = (
        await prisma.pdiAnexo.findUniqueOrThrow({ where: { id: anexo.id } })
      ).chave!;
      const removido = await del(
        `/v1/pdis/${pdi.id}/anexos/${anexo.id}`,
        rhA,
      ).expect(200);
      expect(removido.body.anexos.map((a: { id: string }) => a.id)).toEqual([
        anexoLink.id,
      ]);
      expect(await armazenamento.ler(chave)).toBeNull();
      await del(`/v1/pdis/${pdi.id}/anexos/${anexo.id}`, rhA).expect(404);
      const ev = await get(
        `/v1/pdis/${pdi.id}/eventos?grupo=arquivos`,
        rhA,
      ).expect(200);
      expect(ev.body.map((x: { tipo: string }) => x.tipo)).toEqual([
        "anexo_removido",
        "anexo_adicionado",
        "anexo_adicionado",
      ]);
      // T237 — sem antivírus configurado: o anexo passa sem verificação.
      verificador.naoConfigurado = true;
      await enviar(PDF, "application/pdf", "pdf", "Sem antivírus.pdf").expect(
        201,
      );
      verificador.naoConfigurado = false;
    });

    it("anexos: até 20 por ponto", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const ponto = pontos(pdi)[1]!;
      for (let i = 0; i < 20; i += 1) {
        await post(`/v1/pdis/${pdi.id}/pontos/${ponto.id}/links`, rhA)
          .send({ url: `https://exemplo.test/${i}` })
          .expect(201);
      }
      const r = await post(`/v1/pdis/${pdi.id}/pontos/${ponto.id}/links`, rhA)
        .send({ url: "https://exemplo.test/x" })
        .expect(422);
      expect(r.body.codigo).toBe("pdi_anexo_limite");
    });
  });

  // -----------------------------------------------------------------------
  describe("concluir e próximo PDI", () => {
    it("resultado por ponto (faltam), aprendizados e o próximo com os não atingidos", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const [p1, p2] = pontos(pdi);
      for (const e of p1!.entregaveis) {
        await post(`/v1/pdis/${pdi.id}/entregaveis/${e.id}/concluir`, rhA)
          .send()
          .expect(200);
      }
      await post(
        `/v1/pdis/${pdi.id}/entregaveis/${p2!.entregaveis[0]!.id}/concluir`,
        rhA,
      )
        .send()
        .expect(200);
      const atual = (await get(`/v1/pdis/${pdi.id}`, rhA).expect(200)).body;
      expect(pontos(atual).map((x) => x.resultadoSugerido)).toEqual([
        "atingido",
        "parcial",
      ]);
      const faltam = await post(`/v1/pdis/${pdi.id}/concluir`, rhA)
        .send({ resultados: [{ pontoId: p1!.id, resultado: "atingido" }] })
        .expect(422);
      expect(faltam.body.erros).toEqual([
        { campo: "resultados", motivo: "incompleto" },
      ]);
      const alheio = await post(`/v1/pdis/${pdi.id}/concluir`, rhA)
        .send({
          resultados: [
            {
              pontoId: "11111111-1111-4111-8111-111111111111",
              resultado: "atingido",
            },
          ],
        })
        .expect(422);
      expect(alheio.body.erros).toEqual([
        { campo: "resultados", motivo: "invalido" },
      ]);
      const r = await post(`/v1/pdis/${pdi.id}/concluir`, rhA)
        .send({
          resultados: [
            { pontoId: p1!.id, resultado: "atingido" },
            { pontoId: p2!.id, resultado: "parcial" },
          ],
          aprendizados: "Aprendi a priorizar.",
        })
        .expect(200);
      expect(r.body.estado).toBe("concluido");
      expect(r.body.resultado).toEqual({
        atingidos: 1,
        parciais: 1,
        naoAtingidos: 0,
        totalPontos: 2,
        naoEntregues: 2,
      });
      expect(r.body.conclusao.aprendizados).toBe("Aprendi a priorizar.");
      expect(r.body.acoes).toEqual(["arquivar"]);
      // Concluir não grava rascunho nenhum: o próximo só nasce no assistente.
      expect(r.body.proximoPdiId).toBeNull();
      const antes = await get(`/v1/colaboradores/${p.id}/pdis`, rhA).expect(
        200,
      );
      expect(antes.body.historico).toHaveLength(1);
      // O critério extra (criar já na conclusão) é recusado na forma.
      const p3 = await admitir(rhA, empresaA);
      const outro = await pdiAtivo(p3);
      await post(`/v1/pdis/${outro.id}/concluir`, rhA)
        .send({
          resultados: pontos(outro).map((x) => ({
            pontoId: x.id,
            resultado: "atingido",
          })),
          criarProximo: true,
        })
        .expect(400);
      // Ao avançar a etapa 1, o rascunho nasce com os não atingidos.
      const proximo = await criarPdi(p.id, {
        pdiAnteriorId: pdi.id,
        titulo: `${pdi.titulo} · 2ª etapa`,
      });
      expect(proximo).toMatchObject({
        estado: "rascunho",
        pdiAnteriorId: pdi.id,
        titulo: `${pdi.titulo} · 2ª etapa`,
        foco: pdi.foco,
      });
      expect(pontos(proximo).map((x) => x.titulo)).toEqual([
        "Inglês para reuniões",
      ]);
      expect(
        pontos(proximo)[0]!.entregaveis.map((e) => [e.titulo, e.peso]),
      ).toEqual([
        ["Apresentação em inglês", 50],
        ["Reunião conduzida", 50],
      ]);
      expect(
        proximo.categorias.find((c: { nome: string }) => c.nome === "Idiomas"),
      ).toBeDefined();
      const depois = (await get(`/v1/pdis/${pdi.id}`, rhA).expect(200)).body;
      expect(depois.proximoPdiId).toBe(proximo.id);
      const eventos = (await get(`/v1/pdis/${pdi.id}/eventos`, rhA).expect(200))
        .body as { tipo: string; alvoId: string | null }[];
      expect(eventos.find((e) => e.tipo === "proximo_pdi_criado")?.alvoId).toBe(
        proximo.id,
      );
      // Anterior de outra pessoa, ou ainda não concluído: indisponível.
      const deOutra = await post("/v1/pdis", rhA)
        .send({ colaboradorId: p3.id, pdiAnteriorId: pdi.id })
        .expect(422);
      expect(deOutra.body.erros).toEqual([
        { campo: "pdiAnteriorId", motivo: "indisponivel" },
      ]);
      const p4 = await admitir(rhA, empresaA);
      const vigente = await pdiAtivo(p4);
      const cedo = await post("/v1/pdis", rhA)
        .send({ colaboradorId: p4.id, pdiAnteriorId: vigente.id })
        .expect(422);
      expect(cedo.body.erros).toEqual([
        { campo: "pdiAnteriorId", motivo: "indisponivel" },
      ]);
      // Concluído é só leitura.
      await put(`/v1/pdis/${pdi.id}/plano`, rhA)
        .send(planoBasico())
        .expect(409);
      await post(`/v1/pdis/${pdi.id}/concluir`, rhA)
        .send({ resultados: [] })
        .expect(409);
    });

    it("duplicar para outra pessoa: plano sem prazos nem entregas", async () => {
      const p = await admitir(rhA, empresaA);
      const outra = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      await post(
        `/v1/pdis/${pdi.id}/entregaveis/${pontos(pdi)[0]!.entregaveis[0]!.id}/concluir`,
        rhA,
      )
        .send()
        .expect(200);
      const r = await post(`/v1/pdis/${pdi.id}/duplicar`, rhA)
        .send({ colaboradorId: outra.id })
        .expect(201);
      // P3-11: a cópia diz de onde veio (detalhe e histórico da ficha).
      expect(r.body.copiaDe).toEqual({ id: pdi.id, titulo: pdi.titulo });
      const daFicha = (
        await get(`/v1/colaboradores/${outra.id}/pdis`, rhA).expect(200)
      ).body.historico;
      expect(daFicha[0].copiaDe).toEqual({ id: pdi.id, titulo: pdi.titulo });
      expect(r.body).toMatchObject({
        estado: "rascunho",
        colaborador: { id: outra.id },
        inicio: null,
      });
      expect(
        pontos(r.body).every((x) =>
          x.entregaveis.every((e) => e.estado === "pendente"),
        ),
      ).toBe(true);
      expect(
        r.body.categorias.flatMap((c: { pontos: { prazo: string | null }[] }) =>
          c.pontos.map((x) => x.prazo),
        ),
      ).toEqual([null, null]);
      expect((await trilha(pdi.id)).map((e) => e.action)).toContain(
        "desenvolvimento_pdi_duplicado",
      );
      await post(`/v1/pdis/${pdi.id}/duplicar`, gestorA)
        .send({ colaboradorId: outra.id })
        .expect(403);
    });
  });

  // -----------------------------------------------------------------------
  describe("desligamento (D4)", () => {
    it("cancela o vigente, fica só leitura e não recebe PDI novo", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const rascunho = await criarPdi(p.id, { ...DADOS, plano: planoBasico() });
      await desligar(p);
      const lido = (await get(`/v1/pdis/${pdi.id}`, rhA).expect(200)).body;
      expect(lido.estado).toBe("cancelado");
      expect(lido.cancelamento).toMatchObject({
        porDesligamento: true,
        motivo: "A pessoa saiu da empresa",
      });
      expect(lido.somenteLeitura).toBe(true);
      expect(lido.acoes).toEqual(["arquivar"]);
      // P3-12: desligado mostra o cargo da última lotação (não "Sem cargo").
      expect(lido.cargoAtual).not.toBeNull();
      const naLista = (
        await get(`/v1/pdis?busca=${encodeURIComponent(p.nome)}`, rhA).expect(
          200,
        )
      ).body.itens.find((i: { id: string }) => i.id === pdi.id);
      expect(naLista.cargo).toEqual(lido.cargoAtual);
      expect((await trilha(pdi.id)).map((e) => e.action)).toContain(
        "desenvolvimento_pdi_cancelado",
      );
      const novo = await post("/v1/pdis", rhA)
        .send({ colaboradorId: p.id })
        .expect(422);
      expect(novo.body.codigo).toBe("pdi_colaborador_inativo");
      const ativar = await post(`/v1/pdis/${rascunho.id}/ativar`, rhA)
        .send()
        .expect(422);
      expect(ativar.body.codigo).toBe("pdi_colaborador_inativo");
      const editar = await patch(`/v1/pdis/${rascunho.id}`, rhA)
        .send({ titulo: "x" })
        .expect(409);
      expect(editar.body.codigo).toBe("pdi_somente_leitura");
      // O histórico continua visível na aba; arquivar e excluir o rascunho, sim.
      const aba = (await get(`/v1/colaboradores/${p.id}/pdis`, rhA).expect(200))
        .body;
      expect(aba.colaborador.ativo).toBe(false);
      expect(aba.podeCriar).toBe(false);
      expect(aba.atual).toBeNull();
      expect(aba.historico.map((h: { id: string }) => h.id).sort()).toEqual(
        [pdi.id, rascunho.id].sort(),
      );
      await post(`/v1/pdis/${pdi.id}/arquivar`, rhA).send().expect(200);
      await del(`/v1/pdis/${rascunho.id}`, rhA).expect(204);
    });
  });

  // -----------------------------------------------------------------------
  describe("aba da ficha e lista do módulo", () => {
    it("aba: nunca teve, atual com resumo por categoria e o último término", async () => {
      const p = await admitir(rhA, empresaA);
      const vazia = (
        await get(`/v1/colaboradores/${p.id}/pdis`, rhA).expect(200)
      ).body;
      expect(vazia).toMatchObject({
        atual: null,
        historico: [],
        ultimoTerminoEm: null,
        podeCriar: true,
      });
      expect(vazia.colaborador.primeiroNome).toBe("Pessoa");
      const antigo = await pdiAtivo(p);
      await post(`/v1/pdis/${antigo.id}/cancelar`, rhA)
        .send({ motivo: "outro" })
        .expect(200);
      const atual = await pdiAtivo(p, planoBasico(somarDias(HOJE, -3)));
      const aba = (await get(`/v1/colaboradores/${p.id}/pdis`, rhA).expect(200))
        .body;
      expect(aba.atual).toMatchObject({
        id: atual.id,
        estado: "em_andamento",
        progresso: 0,
      });
      expect(aba.atual.alertas).toMatchObject({
        pontoVencido: true,
        pontosVencidos: 1,
      });
      expect(
        aba.atual.resumoPorCategoria.map((c: { nome: string }) => c.nome),
      ).toEqual(["Resultados", "Idiomas"]);
      expect(aba.atual.resumoPorCategoria[0].prazo).toEqual({
        data: somarDias(HOJE, -3),
        vencido: true,
      });
      expect(aba.atual.proximaConversa).toMatchObject({
        numero: 1,
        data: expect.any(String),
      });
      expect(aba.historico.map((h: { id: string }) => h.id)).toEqual([
        atual.id,
        antigo.id,
      ]);
      expect(aba.ultimoTerminoEm).toEqual(expect.any(String));
      await get(
        `/v1/colaboradores/11111111-1111-4111-8111-111111111111/pdis`,
        rhA,
      ).expect(404);
    });

    it("lista: filtros, contagens, indicadores e ordenação", async () => {
      // Empresa B (isolada do resto da suíte): 3 pessoas e 3 PDIs.
      const rhB2 = rhB;
      const a = await admitir(rhB2, empresaB);
      const pessoa1 = await admitir(rhB2, empresaB);
      const pessoa2 = await admitir(rhB2, empresaB);
      const criar = async (pessoa: Pessoa, extra: Record<string, unknown>) =>
        (
          await post("/v1/pdis", rhB2)
            .send({ colaboradorId: pessoa.id, ...extra })
            .expect(201)
        ).body;
      const ativo1 = await criar(pessoa1, {
        ...DADOS,
        titulo: "Plano Alfa",
        plano: planoBasico(somarDias(HOJE, -2)),
      });
      await post(`/v1/pdis/${ativo1.id}/ativar`, rhB2).send().expect(200);
      const ativo2 = await criar(pessoa2, {
        ...DADOS,
        titulo: "Plano Beta",
        plano: planoBasico(),
      });
      await post(`/v1/pdis/${ativo2.id}/ativar`, rhB2).send().expect(200);
      await post(
        `/v1/pdis/${ativo2.id}/entregaveis/${pontos(ativo2)[0]!.entregaveis[0]!.id}/concluir`,
        rhB2,
      )
        .send()
        .expect(200);
      const rascunho = await criar(a, { titulo: "Rascunho Gama" });
      const lista = (await get("/v1/pdis", rhB2).expect(200)).body;
      expect(lista.total).toBe(3);
      // As ações de cada linha: estado ∩ permissão (o RH edita e conduz).
      expect(lista.podeCriar).toBe(true);
      const acoesDe = (id: string) =>
        (lista.itens as { id: string; acoes: string[] }[]).find(
          (i) => i.id === id,
        )!.acoes;
      expect(acoesDe(rascunho.id)).toEqual([
        "ativar",
        "cancelar",
        "excluir",
        "editar_dados",
        "editar_plano",
        "anexar",
      ]);
      expect(acoesDe(ativo1.id)).toEqual([
        "pausar",
        "concluir",
        "cancelar",
        "editar_dados",
        "editar_plano",
        "conduzir",
        "conversar",
        "comentar",
        "anexar",
      ]);
      expect(lista.contagens).toEqual({
        todos: 3,
        rascunho: 1,
        em_andamento: 2,
        pausado: 0,
        concluido: 0,
        cancelado: 0,
        arquivado: 0,
      });
      expect(lista.indicadores).toEqual({
        emAndamento: 2,
        ativos: 3,
        percentualDoTime: 67,
        progressoMedio: 13,
        pontosVencidos: 1,
        semAcompanhamento: 0,
      });
      const ids = async (qs: string) =>
        (
          (await get(`/v1/pdis?${qs}`, rhB2).expect(200)).body.itens as {
            id: string;
          }[]
        ).map((i) => i.id);
      expect(await ids("estado=rascunho")).toEqual([rascunho.id]);
      expect(await ids("alerta=ponto_vencido")).toEqual([ativo1.id]);
      // Revisão T222 (item 3): "sem pontos" vale só em andamento.
      expect(await ids("alerta=sem_pontos")).toEqual([]);
      expect(await ids("busca=beta")).toEqual([ativo2.id]);
      expect(await ids(`colaboradorId=${pessoa1.id}`)).toEqual([ativo1.id]);
      expect(await ids("categoria=Idiomas&estado=em_andamento")).toEqual(
        expect.arrayContaining([ativo1.id, ativo2.id]),
      );
      expect(await ids("ordenar=progresso&estado=em_andamento")).toEqual([
        ativo2.id,
        ativo1.id,
      ]);
      expect(await ids("ordenar=recentes")).toEqual([
        rascunho.id,
        ativo2.id,
        ativo1.id,
      ]);
      expect(
        await ids("estado=em_andamento,rascunho&tamanhoPagina=1&pagina=2"),
      ).toHaveLength(1);
      await get("/v1/pdis?estado=outro", rhB2).expect(400);
      await get("/v1/pdis?alerta=x", rhB2).expect(400);
      await get("/v1/pdis?cargoId=x", rhB2).expect(400);
      await get("/v1/pdis?fimPrevisto=amanha", rhB2).expect(400);

      // P2-07: a linha traz o cargo atual; a busca alcança o gestor.
      for (const i of lista.itens as { cargo?: unknown }[])
        expect(i).toHaveProperty("cargo");
      const comGestor = (
        lista.itens as {
          id: string;
          gestorResponsavel: { nome: string } | null;
        }[]
      ).find((i) => i.gestorResponsavel);
      if (comGestor) {
        const termo = comGestor.gestorResponsavel!.nome.slice(0, 6);
        expect(await ids(`busca=${encodeURIComponent(termo)}`)).toContain(
          comGestor.id,
        );
      }
      // P2-06: as contagens do painel de filtros.
      expect(lista.facetas.estados).toEqual({
        rascunho: 1,
        em_andamento: 2,
        pausado: 0,
        concluido: 0,
        cancelado: 0,
        arquivado: 0,
      });
      expect(lista.facetas.origens.modelo + lista.facetas.origens.do_zero).toBe(
        3,
      );
      expect(lista.facetas.alertas).toMatchObject({
        ponto_vencido: 1,
        // Revisão T222 (item 3): o rascunho sem pontos não conta.
        sem_pontos: 0,
      });
      expect(
        (lista.facetas.departamentos as { total: number }[]).reduce(
          (s, d) => s + d.total,
          0,
        ),
      ).toBe(3);
      expect(await ids("origem=do_zero")).toHaveLength(
        lista.facetas.origens.do_zero,
      );
      expect(await ids("foco=sucessao")).toHaveLength(
        lista.facetas.focos.sucessao,
      );

      // P2-04: a exportação respeita os filtros e leva pontos e entregáveis.
      const exp = (
        await get("/v1/pdis/exportacao?estado=em_andamento", rhB2).expect(200)
      ).body;
      expect(exp.pdis.map((p: { id: string }) => p.id).sort()).toEqual(
        [ativo1.id, ativo2.id].sort(),
      );
      expect(exp.pontos.length).toBeGreaterThan(0);
      expect(exp.entregaveis.length).toBeGreaterThan(0);
      expect(
        exp.pontos.every(
          (p: { pdiId: string }) =>
            p.pdiId === ativo1.id || p.pdiId === ativo2.id,
        ),
      ).toBe(true);
      expect(JSON.stringify(exp)).not.toContain("notaPrivada");
      const soRascunho = (
        await get("/v1/pdis/exportacao?estado=rascunho", rhB2).expect(200)
      ).body;
      expect(soRascunho.pdis).toHaveLength(1);
      expect(soRascunho.pontos).toEqual([]);

      // P2-07: o rascunho também pode ser cancelado (fica no histórico).
      const rc = await post(`/v1/pdis/${rascunho.id}/cancelar`, rhB2)
        .send({ motivo: "deixou_de_fazer_sentido" })
        .expect(200);
      expect(rc.body.estado).toBe("cancelado");
      expect(rc.body.cancelamento.motivo).toBe(
        "O plano deixou de fazer sentido",
      );
    });
  });

  // -----------------------------------------------------------------------
  describe("modelos", () => {
    it("galeria: os 2 do sistema (só leitura) e os da empresa", async () => {
      const lista = (await get("/v1/pdi-modelos", rhA).expect(200)).body;
      expect(
        lista
          .filter((m: { origem: string }) => m.origem === "sistema")
          .map((m: { nome: string }) => m.nome),
      ).toEqual(["Primeiros 90 dias no cargo", "Rumo à liderança"]);
      expect(lista[0]).toMatchObject({
        editavel: false,
        pontos: 5,
        entregaveis: 11,
        duracaoMeses: 3,
      });
      await put(`/v1/pdi-modelos/${ID_MODELO_INTEGRACAO}`, rhA)
        .send({
          nome: "x",
          duracaoMeses: 1,
          cadencia: "mensal",
          plano: { categorias: [] },
        })
        .expect(403);
      await del(`/v1/pdi-modelos/${ID_MODELO_INTEGRACAO}`, rhA).expect(403);
      const lido = (
        await get(`/v1/pdi-modelos/${ID_MODELO_INTEGRACAO}`, masterA).expect(
          200,
        )
      ).body;
      expect(lido.plano[0].pontos[0].prazoMes).toBe(1);
    });

    it("empresa: criar, conferir, alterar, duplicar, usar e excluir (master com acesso total, T221)", async () => {
      const corpo = {
        nome: "Plano comercial",
        descricao: "Para o time comercial.",
        foco: "crescer_no_cargo",
        duracaoMeses: 2,
        cadencia: "quinzenal",
        plano: {
          categorias: [
            {
              chave: "resultados",
              pontos: [
                {
                  titulo: "Carteira",
                  prazoRelativoMes: 2,
                  entregaveis: [{ titulo: "Mapa", peso: 100 }],
                },
              ],
            },
          ],
        },
      };
      const ruim = await post("/v1/pdi-modelos", rhA)
        .send({ ...corpo, duracaoMeses: 1 })
        .expect(422);
      expect(ruim.body.erros).toEqual([
        {
          campo: "plano.categorias[5].pontos[0].prazoRelativoMes",
          motivo: "fora_do_periodo",
        },
      ]);
      const criado = (
        await post("/v1/pdi-modelos", rhA).send(corpo).expect(201)
      ).body;
      expect(criado).toMatchObject({
        origem: "empresa",
        editavel: true,
        pontos: 1,
        usos: 0,
      });
      await get(`/v1/pdi-modelos/${criado.id}`, rhB).expect(404);
      const alterado = (
        await put(`/v1/pdi-modelos/${criado.id}`, dpA)
          .send({ ...corpo, nome: "Plano comercial 2" })
          .expect(200)
      ).body;
      expect(alterado.nome).toBe("Plano comercial 2");
      const p = await admitir(rhA, empresaA);
      const pdi = await criarPdi(p.id, {
        modeloId: criado.id,
        inicio: "2027-01-10",
      });
      expect(pdi.fim).toBe("2027-03-10");
      expect(pontos(pdi)[0]).toMatchObject({ titulo: "Carteira" });
      const usado = (await get(`/v1/pdi-modelos/${criado.id}`, rhA).expect(200))
        .body;
      expect(usado.usos).toBe(1);
      expect(usado.usadoEm).toEqual([
        expect.objectContaining({ pdiId: pdi.id, colaborador: p.nome }),
      ]);
      const copia = (
        await post(`/v1/pdi-modelos/${ID_MODELO_INTEGRACAO}/duplicar`, rhA)
          .send()
          .expect(201)
      ).body;
      expect(copia).toMatchObject({
        origem: "empresa",
        nome: "Primeiros 90 dias no cargo (cópia)",
      });
      await del(`/v1/pdi-modelos/${criado.id}`, rhA).expect(204);
      await get(`/v1/pdi-modelos/${criado.id}`, rhA).expect(404);
      // O PDI que usou o modelo continua com a cópia e o nome.
      expect(
        (await get(`/v1/pdis/${pdi.id}`, rhA).expect(200)).body.modeloOrigem
          .nome,
      ).toBe("Plano comercial 2");
      // T221 — acesso total: o master cria modelo na empresa ativa (A), que a
      // empresa B não vê; o modelo é removido para não vazar adiante.
      const doMaster = (
        await post("/v1/pdi-modelos", masterA).send(corpo).expect(201)
      ).body;
      expect(doMaster).toMatchObject({ origem: "empresa", editavel: true });
      await get(`/v1/pdi-modelos/${doMaster.id}`, rhA).expect(200);
      await get(`/v1/pdi-modelos/${doMaster.id}`, rhB).expect(404);
      await del(`/v1/pdi-modelos/${doMaster.id}`, masterA).expect(204);
      const acoes = (await trilha(criado.id)).map((e) => e.action);
      expect(acoes.filter((x) => x !== "authorization_denied")).toEqual([
        "desenvolvimento_modelo_criado",
        "desenvolvimento_modelo_alterado",
        "desenvolvimento_modelo_excluido",
      ]);
      // A leitura pela outra empresa e a leitura depois de excluir: negadas.
      expect(acoes.filter((x) => x === "authorization_denied")).toHaveLength(2);
    });
  });

  // -----------------------------------------------------------------------
  describe("provas adicionais", () => {
    const linkNoRascunho = (pdiId: string, pontoId: string) =>
      post(`/v1/pdis/${pdiId}/pontos/${pontoId}/links`, rhA).send({
        url: "https://exemplo.test/a",
      });

    it("gestor não comenta nem anexa em PDI fora do alcance", async () => {
      const fora = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(fora);
      const [p1] = pontos(pdi);
      await post(
        `/v1/pdis/${pdi.id}/entregaveis/${p1!.entregaveis[0]!.id}/comentarios`,
        gestorA,
      )
        .send({ texto: "x" })
        .expect(404);
      await post(`/v1/pdis/${pdi.id}/pontos/${p1!.id}/links`, gestorA)
        .send({ url: "https://exemplo.test/x" })
        .expect(404);
      const lista = await get(
        `/v1/pdis?colaboradorId=${fora.id}`,
        gestorA,
      ).expect(200);
      expect(lista.body.total).toBe(0);
    });

    it("gestor responsável conduz o PDI de fora do time", async () => {
      const fora = await admitir(rhA, empresaA);
      const criado = await criarPdi(fora.id, {
        ...DADOS,
        plano: planoBasico(),
        gestorResponsavelId: pessoaGestora.id,
      });
      await post(`/v1/pdis/${criado.id}/ativar`, rhA).send().expect(200);
      const e = pontos(criado)[0]!.entregaveis[0]!;
      const r = await post(
        `/v1/pdis/${criado.id}/entregaveis/${e.id}/concluir`,
        gestorA,
      )
        .send()
        .expect(200);
      expect(pontos(r.body)[0]!.entregaveis[0]!.estado).toBe("concluido");
      await post(`/v1/pdis/${criado.id}/cancelar`, rhA)
        .send({ motivo: "outro" })
        .expect(200);
    });

    it("vigente pausado também bloqueia ativar outro (409 com o id)", async () => {
      const p = await admitir(rhA, empresaA);
      const a = await pdiAtivo(p);
      await post(`/v1/pdis/${a.id}/pausar`, rhA)
        .send({ motivo: "Licença" })
        .expect(200);
      const b = await criarPdi(p.id, { ...DADOS, plano: planoBasico() });
      const r = await post(`/v1/pdis/${b.id}/ativar`, rhA).send().expect(409);
      expect(r.body).toMatchObject({
        codigo: "pdi_ja_em_andamento",
        pdiId: a.id,
      });
    });

    it("duplicado para quem já tem vigente: ativar dá 409 com o id", async () => {
      const p = await admitir(rhA, empresaA);
      const outra = await admitir(rhA, empresaA);
      const vigente = await pdiAtivo(outra);
      const origem = await pdiAtivo(p);
      const copia = (
        await post(`/v1/pdis/${origem.id}/duplicar`, rhA)
          .send({ colaboradorId: outra.id })
          .expect(201)
      ).body;
      await patch(`/v1/pdis/${copia.id}`, rhA)
        .send({ ...DADOS })
        .expect(200);
      await put(`/v1/pdis/${copia.id}/plano`, rhA)
        .send(planoBasico())
        .expect(200);
      const r = await post(`/v1/pdis/${copia.id}/ativar`, rhA)
        .send()
        .expect(409);
      expect(r.body.pdiId).toBe(vigente.id);
    });

    it("desligamento com PDI pausado também cancela", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      await post(`/v1/pdis/${pdi.id}/pausar`, rhA)
        .send({ motivo: "Licença" })
        .expect(200);
      await desligar(p);
      const lido = (await get(`/v1/pdis/${pdi.id}`, rhA).expect(200)).body;
      expect(lido.estado).toBe("cancelado");
      expect(lido.pausa).toBeNull();
      expect(lido.cancelamento.porDesligamento).toBe(true);
    });

    it("desligamento: a lista mostra o cancelado por desligamento", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      await desligar(p);
      const lista = await get(
        `/v1/pdis?colaboradorId=${p.id}&estado=cancelado`,
        rhA,
      ).expect(200);
      expect(lista.body.itens).toEqual([
        expect.objectContaining({ id: pdi.id, canceladoPorDesligamento: true }),
      ]);
      // Desligado: só arquivar continua na linha.
      expect(lista.body.itens[0].acoes).toEqual(["arquivar"]);
    });

    it("desligado: o plano do rascunho é só leitura", async () => {
      const p = await admitir(rhA, empresaA);
      const rascunho = await criarPdi(p.id, { plano: planoBasico() });
      await desligar(p);
      const r = await put(`/v1/pdis/${rascunho.id}/plano`, rhA)
        .send(planoBasico())
        .expect(409);
      expect(r.body.codigo).toBe("pdi_somente_leitura");
      // Na lista, a linha do rascunho do desligado só oferece excluir.
      const lista = await get(`/v1/pdis?colaboradorId=${p.id}`, rhA).expect(
        200,
      );
      expect(lista.body.itens[0].acoes).toEqual(["excluir"]);
    });

    it("desligado: anexar no rascunho é só leitura", async () => {
      const p = await admitir(rhA, empresaA);
      const rascunho = await criarPdi(p.id, { plano: planoBasico() });
      await desligar(p);
      const r = await linkNoRascunho(
        rascunho.id,
        pontos(rascunho)[0]!.id,
      ).expect(409);
      expect(r.body.codigo).toBe("pdi_somente_leitura");
    });

    it("antivírus também no rascunho", async () => {
      const p = await admitir(rhA, empresaA);
      const rascunho = await criarPdi(p.id, { plano: planoBasico() });
      const r = await post(
        `/v1/pdis/${rascunho.id}/pontos/${pontos(rascunho)[0]!.id}/anexos`,
        rhA,
      )
        .set("Content-Type", "application/octet-stream")
        .set("x-evolli-anexo-tipo", "application/pdf")
        .set("x-evolli-anexo-extensao", "pdf")
        .send(PDF_COM_VIRUS)
        .expect(422);
      expect(r.body.codigo).toBe("pdi_anexo_reprovado_antivirus");
      expect(
        await prisma.pdiAnexo.count({ where: { pdiId: rascunho.id } }),
      ).toBe(0);
    });

    it("antivírus em planilha (XLSX)", async () => {
      const p = await admitir(rhA, empresaA);
      const rascunho = await criarPdi(p.id, { plano: planoBasico() });
      const xlsx = Buffer.concat([
        Buffer.from([0x50, 0x4b, 0x03, 0x04]),
        Buffer.from(
          `[Content_Types].xml xl/workbook.xml ${ASSINATURA_DE_TESTE_ANTIVIRUS}`,
          "latin1",
        ),
        Buffer.from([0x50, 0x4b, 0x05, 0x06]),
        Buffer.alloc(18, 0),
      ]);
      const r = await post(
        `/v1/pdis/${rascunho.id}/pontos/${pontos(rascunho)[0]!.id}/anexos`,
        rhA,
      )
        .set("Content-Type", "application/octet-stream")
        .set(
          "x-evolli-anexo-tipo",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        .set("x-evolli-anexo-extensao", "xlsx")
        .send(xlsx)
        .expect(422);
      expect(r.body.codigo).toBe("pdi_anexo_reprovado_antivirus");
    });

    it("concluir sem nenhum resultado: incompleto", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const r = await post(`/v1/pdis/${pdi.id}/concluir`, rhA)
        .send({ resultados: [] })
        .expect(422);
      expect(r.body.erros).toEqual([
        { campo: "resultados", motivo: "incompleto" },
      ]);
      expect(
        (await get(`/v1/pdis/${pdi.id}`, rhA).expect(200)).body.estado,
      ).toBe("em_andamento");
    });

    it("concluir com o resultado de um só ponto: incompleto", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const [, p2] = pontos(pdi);
      const r = await post(`/v1/pdis/${pdi.id}/concluir`, rhA)
        .send({ resultados: [{ pontoId: p2!.id, resultado: "parcial" }] })
        .expect(422);
      expect(r.body.erros).toEqual([
        { campo: "resultados", motivo: "incompleto" },
      ]);
    });

    it("próximo PDI: tudo atingido não leva nenhum ponto", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const r = await post(`/v1/pdis/${pdi.id}/concluir`, rhA)
        .send({
          resultados: pontos(pdi).map((x) => ({
            pontoId: x.id,
            resultado: "atingido",
          })),
        })
        .expect(200);
      expect(r.body.estado).toBe("concluido");
      const proximo = await criarPdi(p.id, { pdiAnteriorId: pdi.id });
      expect(pontos(proximo)).toEqual([]);
      expect(proximo.titulo).toBe(`${pdi.titulo} · 2ª etapa`);
    });

    it("arquivado sai da lista padrão e aparece em estado=arquivado", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      await post(`/v1/pdis/${pdi.id}/cancelar`, rhA)
        .send({ motivo: "outro" })
        .expect(200);
      await post(`/v1/pdis/${pdi.id}/arquivar`, rhA).send().expect(200);
      const padrao = await get(`/v1/pdis?colaboradorId=${p.id}`, rhA).expect(
        200,
      );
      expect(padrao.body.total).toBe(0);
      const arquivados = await get(
        `/v1/pdis?colaboradorId=${p.id}&estado=arquivado`,
        rhA,
      ).expect(200);
      expect(arquivados.body.itens.map((i: { id: string }) => i.id)).toEqual([
        pdi.id,
      ]);
    });

    it("cancelado (sem arquivar) continua na lista padrão; arquivado não", async () => {
      const p = await admitir(rhA, empresaA);
      const a = await pdiAtivo(p);
      await post(`/v1/pdis/${a.id}/cancelar`, rhA)
        .send({ motivo: "outro" })
        .expect(200);
      const b = await pdiAtivo(p);
      await post(`/v1/pdis/${b.id}/cancelar`, rhA)
        .send({ motivo: "outro" })
        .expect(200);
      await post(`/v1/pdis/${b.id}/arquivar`, rhA).send().expect(200);
      const lista = await get(`/v1/pdis?colaboradorId=${p.id}`, rhA).expect(
        200,
      );
      expect(lista.body.itens.map((i: { id: string }) => i.id)).toEqual([a.id]);
    });

    it("DP não vê a nota privada que o gestor gravou", async () => {
      const pdi = await pdiAtivo(pessoaDoTime);
      await post(`/v1/pdis/${pdi.id}/conversas`, gestorA)
        .send({
          realizadaEm: HOJE,
          modo: "livre",
          texto: "Conversa",
          notaPrivada: "Nota reservada",
        })
        .expect(201);
      const dp = await get(`/v1/pdis/${pdi.id}`, dpA).expect(200);
      expect(JSON.stringify(dp.body)).not.toContain("Nota reservada");
      await post(`/v1/pdis/${pdi.id}/cancelar`, rhA)
        .send({ motivo: "outro" })
        .expect(200);
    });

    it("pausado: reabrir e pedir ajuste continuam (P2-08)", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      const e = pontos(pdi)[0]!.entregaveis[0]!;
      await post(`/v1/pdis/${pdi.id}/entregaveis/${e.id}/concluir`, rhA)
        .send()
        .expect(200);
      await post(`/v1/pdis/${pdi.id}/pausar`, rhA)
        .send({ motivo: "Licença" })
        .expect(200);
      await post(`/v1/pdis/${pdi.id}/entregaveis/${e.id}/reabrir`, rhA)
        .send()
        .expect(200);
      const ajuste = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e.id}/pedir-ajuste`,
        rhA,
      )
        .send({ texto: "Revise o resumo" })
        .expect(200);
      expect(ajuste.body.estado).toBe("pausado");
      // Cancelado: aí sim a condução para.
      await post(`/v1/pdis/${pdi.id}/cancelar`, rhA)
        .send({ motivo: "outro" })
        .expect(200);
      const r = await post(
        `/v1/pdis/${pdi.id}/entregaveis/${e.id}/concluir`,
        rhA,
      )
        .send()
        .expect(409);
      expect(r.body.codigo).toBe("pdi_estado_nao_permite");
    });

    it("lembretes sem RH: só os de antes da conversa", async () => {
      const p = await admitir(rhA, empresaA);
      const criado = await criarPdi(p.id, {
        ...DADOS,
        plano: planoBasico(),
        lembretes: { gestor: true, colaborador: true, rh: false },
      });
      const r = await post(`/v1/pdis/${criado.id}/ativar`, rhA)
        .send()
        .expect(200);
      const lembretes = await prisma.pdiLembrete.findMany({
        where: { pdiId: criado.id },
      });
      expect(lembretes).toHaveLength(r.body.conversas.length);
      expect(lembretes.every((l) => l.tipo === "antes_da_conversa")).toBe(true);
    });
  });

  describe("provas adicionais 2", () => {
    it("busca pelo nome não traz o arquivado sem pedir", async () => {
      const p = await admitir(rhA, empresaA);
      const pdi = await pdiAtivo(p);
      await post(`/v1/pdis/${pdi.id}/cancelar`, rhA)
        .send({ motivo: "outro" })
        .expect(200);
      await post(`/v1/pdis/${pdi.id}/arquivar`, rhA).send().expect(200);
      const r = await get(
        `/v1/pdis?busca=${encodeURIComponent(p.nome)}`,
        rhA,
      ).expect(200);
      expect(r.body.itens).toEqual([]);
    });

    it("gestor responsável lê a linha do tempo do PDI de fora do time", async () => {
      const fora = await admitir(rhA, empresaA);
      const pdi = await criarPdi(fora.id, {
        gestorResponsavelId: pessoaGestora.id,
      });
      const ev = await get(`/v1/pdis/${pdi.id}/eventos`, gestorA).expect(200);
      expect(ev.body.map((e: { tipo: string }) => e.tipo)).toEqual([
        "pdi_criado",
      ]);
      await del(`/v1/pdis/${pdi.id}`, rhA).expect(204);
    });
  });
});
