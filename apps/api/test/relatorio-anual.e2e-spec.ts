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
 * T223 — Relatório do ano em PDF (Dashboard): prévia e arquivo, RBAC,
 * escopo pela empresa ativa, auditoria só com ids e resposta sem cache.
 * PostgreSQL real e efêmero (Testcontainers), migrations do zero. **Todos
 * os dados são sintéticos** (`example.test`).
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
const ANO = Number(HOJE.slice(0, 4));
const ANTES = somarMeses(HOJE, -14);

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

/**
 * O texto do PDF: os glifos (hex) de cada Tj, lidos pelos mapas ToUnicode
 * da fonte embutida (a mesma numeração nos dois pesos).
 */
function textoDoPdf(pdf: Buffer): string {
  const bruto = pdf.toString("latin1");
  const mapa = new Map<string, string>();
  for (const m of bruto.matchAll(/<([0-9A-F]{4})> <([0-9A-F]{4,8})>/g)) {
    const u = m[2]!.match(/.{4}/g)!.map((h) => parseInt(h, 16));
    mapa.set(m[1]!, String.fromCharCode(...u));
  }
  return [...bruto.matchAll(/<([0-9A-F]+)> Tj/g)]
    .map((m) =>
      m[1]!
        .match(/.{4}/g)!
        .map((g) => mapa.get(g) ?? "?")
        .join(""),
    )
    .join(" | ");
}

describe("T223 — Relatório do ano em PDF (e2e)", () => {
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
  let empresaA: string;
  let empresaB: string;
  const nomes: string[] = [];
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
  const post = (rota: string, c: Credencial) =>
    agent().post(rota).set("Cookie", c.cookie).set("x-csrf-token", c.csrfToken);
  const get = (rota: string, c: Credencial) =>
    agent().get(rota).set("Cookie", c.cookie);
  const baixar = (ano: number, c: Credencial) =>
    get(`/v1/dashboard/relatorio-anual.pdf?ano=${ano}`, c)
      .buffer(true)
      .parse((resposta, fim) => {
        const partes: Buffer[] = [];
        resposta.on("data", (x: Buffer) => partes.push(x));
        resposta.on("end", () => fim(null, Buffer.concat(partes)));
      });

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
    dataAdmissao: string,
    c: Credencial,
  ) {
    sequencia += 1;
    const nome = `Pessoa Relatorio ${String.fromCharCode(65 + (sequencia % 26))}${sequencia}`;
    const r = await post("/v1/colaboradores", c)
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
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, c)
      .send()
      .expect(201);
    nomes.push(nome);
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
      "master.rel@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("RELA");
    empresaB = await empresa("RELB");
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
    rhA = await criarUsuario("rh.rela@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.rela@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.relb@example.test", "rh", empresaB);
    for (const papel of [
      "gestor",
      "financeiro",
      "colaborador",
      "auditor",
      "dpo",
      "admin_tecnico",
    ]) {
      outrosPapeis.push([
        papel,
        await criarDireto(`${papel}.rela@example.test`, papel, empresaA),
      ]);
    }
    masterA = await criarDireto(
      "master.rel.a@example.test",
      "master_tecnico",
      null,
    );
    await post("/v1/auth/contexto/empresa", masterA)
      .send({ empresaId: empresaA })
      .expect(200);

    for (let k = 0; k < 3; k += 1) await admitir(empresaA, ANTES, rhA);
    await admitir(empresaA, `${ANO}-01-01`, rhA);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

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

  it("RBAC: os demais papéis recebem 403 na prévia e no PDF", async () => {
    for (const [, c] of outrosPapeis) {
      await get(`/v1/dashboard/relatorio-anual/previa?ano=${ANO}`, c).expect(
        403,
      );
      await get(`/v1/dashboard/relatorio-anual.pdf?ano=${ANO}`, c).expect(403);
    }
    // Master sem empresa ativa: nada a relatar.
    await get(`/v1/dashboard/relatorio-anual/previa?ano=${ANO}`, master).expect(
      403,
    );
  });

  it("prévia: período, empresa ativa, capítulos com selo e páginas reais", async () => {
    for (const c of [rhA, dpA, masterA]) {
      const r = await get(
        `/v1/dashboard/relatorio-anual/previa?ano=${ANO}`,
        c,
      ).expect(200);
      expect(r.headers["cache-control"]).toContain("no-store");
      expect(r.body.periodo).toEqual({
        inicio: `${ANO}-01-01`,
        fim: HOJE,
        ateHoje: true,
      });
      expect(r.body.empresa.nome).toBe("Empresa RELA");
      expect(r.body.capitulos.map((x: { titulo: string }) => x.titulo)).toEqual(
        [
          "Visão geral",
          "Pessoas",
          "Movimentação",
          "Remuneração",
          "Clima e saúde",
        ],
      );
      expect(r.body.capitulos[4].selo).toMatchObject({
        tipo: "pesquisas",
        aFazer: 3,
        texto: "3 pesquisas a fazer",
      });
      expect(r.body.paginas).toBe(20);
      expect(r.body.nomeDoArquivo).toBe(
        `relatorio-do-time-empresa-rela-${ANO}-ate-${HOJE.slice(8, 10)}-${HOJE.slice(5, 7)}.pdf`,
      );
    }
    // Ano encerrado: até 31 de dezembro.
    const passado = await get(
      `/v1/dashboard/relatorio-anual/previa?ano=${ANO - 1}`,
      rhA,
    ).expect(200);
    expect(passado.body.periodo).toEqual({
      inicio: `${ANO - 1}-01-01`,
      fim: `${ANO - 1}-12-31`,
      ateHoje: false,
    });
  });

  it("ano futuro é 422; ano fora do intervalo é 400", async () => {
    const r = await get(
      `/v1/dashboard/relatorio-anual/previa?ano=${ANO + 1}`,
      rhA,
    ).expect(422);
    expect(JSON.stringify(r.body)).toContain("ano");
    await get("/v1/dashboard/relatorio-anual/previa?ano=1999", rhA).expect(400);
    await get("/v1/dashboard/relatorio-anual/previa?ano=abc", rhA).expect(400);
  });

  it("PDF: sem cache, com o nome e as páginas da prévia; sem nome de pessoa", async () => {
    const previa = (
      await get(`/v1/dashboard/relatorio-anual/previa?ano=${ANO}`, rhA).expect(
        200,
      )
    ).body;
    const p = await baixar(ANO, rhA).expect(200);
    expect(p.headers["content-type"]).toContain("application/pdf");
    expect(p.headers["cache-control"]).toBe("private, no-store");
    expect(p.headers["content-disposition"]).toContain(previa.nomeDoArquivo);
    expect(p.headers["x-evolli-paginas"]).toBe(String(previa.paginas));
    const bytes = (p.body as Buffer).toString("latin1");
    const t = textoDoPdf(p.body as Buffer);
    expect(bytes.startsWith("%PDF-1.4")).toBe(true);
    expect(bytes).toContain(`/Count ${previa.paginas}`);
    expect(t).toContain("Empresa RELA");
    expect(t).not.toContain("Empresa RELB");
    for (const nome of nomes) expect(t).not.toContain(nome);
    // 4 pessoas ativas: 3 de antes e 1 admitida neste ano.
    expect(t).toContain("4 pessoas ativas");
  });

  it("escopo: a empresa B só vê a si mesma (nenhum dado da A)", async () => {
    const p = await baixar(ANO, rhB).expect(200);
    const t = textoDoPdf(p.body as Buffer);
    expect(t).toContain("Empresa RELB");
    expect(t).not.toContain("Empresa RELA");
    expect(t).not.toContain("4 pessoas ativas");
  });

  it("T247 (AJ-22) — indicadores do ano em JSON: RBAC, escopo, sem nomes e sem cache", async () => {
    for (const [, c] of outrosPapeis) {
      await get(`/v1/dashboard/indicadores?ano=${ANO}`, c).expect(403);
    }
    await get(`/v1/dashboard/indicadores?ano=${ANO}`, master).expect(403);
    await get(`/v1/dashboard/indicadores?ano=${ANO + 1}`, rhA).expect(422);
    await get("/v1/dashboard/indicadores?ano=1999", rhA).expect(400);
    const antes = await prisma.auditEvent.count({
      where: { action: "dashboard_relatorio_anual_exportado" },
    });
    for (const c of [rhA, dpA, masterA]) {
      const r = await get(`/v1/dashboard/indicadores?ano=${ANO}`, c).expect(
        200,
      );
      expect(r.headers["cache-control"]).toContain("no-store");
      expect(r.body.ano).toBe(ANO);
      expect(r.body.periodo).toMatchObject({
        inicio: `${ANO}-01-01`,
        fim: HOJE,
      });
      const i = r.body.indicadores;
      expect(i.quadro).toMatchObject({
        ativosNoInicio: 3,
        ativosNoFim: 4,
        entradas: 1,
        saidas: 0,
      });
      expect(i.quadro.porMes).toHaveLength(Number(HOJE.slice(5, 7)));
      expect(i.movimentacao.turnoverAnual).toEqual({ valor: 0, motivo: null });
      expect(i.distribuicoes.centroDeCusto.total).toBe(4);
      expect(i.distribuicoes.area.total).toBe(4);
      expect(i.ausencias.absenteismoPorMes).toHaveLength(
        Number(HOJE.slice(5, 7)),
      );
      // O mapa diário (por pessoa e dia) não sai da API.
      expect(i.ausencias.mapa).toBeUndefined();
      // Salário por nível com sigilo; recrutamento, clima e eNPS por grupo.
      expect(Array.isArray(i.remuneracao.porNivel)).toBe(true);
      expect(r.body.complementos.recrutamento.funil).toEqual({
        vagas: 0,
        inscritos: 0,
        triagem: 0,
        entrevista: 0,
        aprovados: 0,
      });
      expect(r.body.complementos.recrutamento.tempoAteContratar).toEqual({
        valor: null,
        motivo: "sem vagas fechadas",
      });
      expect(r.body.complementos.climaPorTema).toBeNull();
      expect(r.body.complementos.enpsPorDepartamento).toBeNull();
      const texto = JSON.stringify(r.body);
      for (const nome of nomes) expect(texto).not.toContain(nome);
    }
    // Ler os indicadores não exporta nada: nenhum evento na trilha.
    expect(
      await prisma.auditEvent.count({
        where: { action: "dashboard_relatorio_anual_exportado" },
      }),
    ).toBe(antes);
    const b = await get(`/v1/dashboard/indicadores?ano=${ANO}`, rhB).expect(
      200,
    );
    expect(b.body.indicadores.quadro.ativosNoFim).not.toBe(4);
  });

  it("T264 — quem falta: RBAC, escopo, só quem tem dado em branco e sem cache", async () => {
    const rota = `/v1/dashboard/quem-falta?ano=${ANO}`;
    for (const [, c] of outrosPapeis) await get(rota, c).expect(403);
    await get(rota, master).expect(403);
    await get(`/v1/dashboard/quem-falta?ano=${ANO + 1}`, rhA).expect(422);
    await get("/v1/dashboard/quem-falta?ano=1999", rhA).expect(400);

    const ativos = await prisma.vinculoFuncional.findMany({
      where: { empresaId: empresaA, situacao: "ativo" },
      select: {
        colaboradorId: true,
        colaborador: { select: { nome: true } },
        alocacoes: {
          orderBy: { vigenteDe: "desc" },
          take: 1,
          select: {
            cargo: { select: { nome: true } },
            departamento: { select: { nome: true } },
          },
        },
      },
    });
    expect(ativos).toHaveLength(4);
    const [completa, semSexo] = ativos;
    const autor = await prisma.accessUser.findFirstOrThrow({
      where: { companyId: empresaA, role: "rh" },
      select: { id: true },
    });
    const gravar = async (
      colaboradorId: string,
      dados: { dataNascimento: Date | null; genero: "feminino" | null },
    ) =>
      prisma.perfilPessoalColaborador.upsert({
        where: {
          colaboradorId_empresaId: { colaboradorId, empresaId: empresaA },
        },
        create: {
          colaboradorId,
          empresaId: empresaA,
          criadoPorUserId: autor.id,
          atualizadoPorUserId: autor.id,
          ...dados,
        },
        update: dados,
      });
    await prisma.perfilPessoalColaborador.updateMany({
      where: { empresaId: empresaA },
      data: { dataNascimento: null, genero: null, sexo: null },
    });
    const dataNascimento = new Date("1990-05-10T00:00:00.000Z");
    await gravar(completa!.colaboradorId, {
      dataNascimento,
      genero: "feminino",
    });
    await gravar(semSexo!.colaboradorId, { dataNascimento, genero: null });

    for (const c of [rhA, dpA, masterA]) {
      const r = await get(rota, c).expect(200);
      expect(r.headers["cache-control"]).toContain("no-store");
      const pessoas = r.body.pessoas as {
        colaboradorId: string;
        nome: string;
        faltam: string[];
      }[];
      // Cada pessoa só com o que falta, em ordem de nome.
      expect(pessoas).toHaveLength(4);
      expect(
        pessoas.find((p) => p.colaboradorId === completa!.colaboradorId)!
          .faltam,
      ).toEqual(["escolaridade"]);
      expect(pessoas.map((p) => p.nome)).toEqual(
        [...pessoas.map((p) => p.nome)].sort((a, b) =>
          a.localeCompare(b, "pt-BR"),
        ),
      );
      const de = (id: string) => pessoas.find((p) => p.colaboradorId === id)!;
      expect(de(semSexo!.colaboradorId)).toEqual({
        colaboradorId: semSexo!.colaboradorId,
        nome: semSexo!.colaborador.nome,
        cargo: semSexo!.alocacoes[0]?.cargo?.nome ?? null,
        departamento: semSexo!.alocacoes[0]?.departamento?.nome ?? null,
        faltam: ["sexo", "escolaridade"],
      });
      expect(de(ativos[2]!.colaboradorId).faltam).toEqual([
        "nascimento",
        "sexo",
        "escolaridade",
      ]);
      // Só quem é e o que falta: nenhum dado pessoal preenchido.
      expect(JSON.stringify(r.body)).not.toContain("1990");
    }
    const b = await get(rota, rhB).expect(200);
    expect(b.body.pessoas).toEqual([]);

    // O mesmo gênero da ficha vale nos indicadores: só uma pessoa informou.
    const i = await get(`/v1/dashboard/indicadores?ano=${ANO}`, rhA).expect(
      200,
    );
    expect(i.body.indicadores.retrato.sexo.semDado.pessoas).toBe(3);
    expect(i.body.indicadores.retrato.escolaridade.semDado.pessoas).toBe(4);

    // A escolaridade vem das formações da ficha, não do texto antigo.
    await prisma.formacaoColaborador.createMany({
      data: ativos.slice(0, 3).map((a) => ({
        empresaId: empresaA,
        colaboradorId: a.colaboradorId,
        tipo: "graduacao",
        instituicao: "Instituição Sintética",
        curso: "Curso Sintético",
        conclusao: new Date("2020-12-10T00:00:00.000Z"),
        criadoPorId: autor.id,
      })),
    });
    const depois = await get(
      `/v1/dashboard/indicadores?ano=${ANO}`,
      rhA,
    ).expect(200);
    expect(depois.body.indicadores.retrato.escolaridade.itens).toEqual([
      expect.objectContaining({ rotulo: "Superior completo", pessoas: 3 }),
    ]);
    // Quem tem tudo sai da lista.
    const lista = (await get(rota, rhA).expect(200)).body.pessoas as {
      colaboradorId: string;
    }[];
    expect(lista.map((p) => p.colaboradorId)).not.toContain(
      completa!.colaboradorId,
    );
  });

  it("auditoria: a exportação fica na trilha só com ids", async () => {
    const antes = await prisma.auditEvent.count({
      where: { action: "dashboard_relatorio_anual_exportado" },
    });
    await baixar(ANO, dpA).expect(200);
    const eventos = await prisma.auditEvent.findMany({
      where: { action: "dashboard_relatorio_anual_exportado" },
      orderBy: { occurredAt: "desc" },
    });
    expect(eventos.length).toBe(antes + 1);
    expect(eventos[0]).toMatchObject({
      resource: "relatorio_anual",
      resourceId: empresaA,
      companyId: empresaA,
      actorRole: "dp",
      result: "success",
    });
    // A prévia não exporta nada: sem evento.
    await get(`/v1/dashboard/relatorio-anual/previa?ano=${ANO}`, dpA).expect(
      200,
    );
    expect(
      await prisma.auditEvent.count({
        where: { action: "dashboard_relatorio_anual_exportado" },
      }),
    ).toBe(antes + 1);
  });
});
