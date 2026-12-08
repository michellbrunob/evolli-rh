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
  somarMeses,
} from "../src/pessoas/ausencias/calculo-ausencias";
import { TalentosService } from "../src/recrutamento/talentos.service";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T229 — Recrutamento (fatia 1): permissões, ciclo da vaga, projeção
 * pública sem o perfil ideal, candidatura em dois passos com antiabuso e
 * campo-armadilha, uma candidatura por pessoa por vaga, funil (mover,
 * reprovar, desfazer, aprovar), contratação ligada à Nova admissão, e-mails
 * sem duplicar, banco de talentos e exclusão a pedido (LGPD).
 * PostgreSQL real e efêmero (Testcontainers). **Dados sintéticos**
 * (`example.test`, CPFs de exemplo).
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
const ADMISSAO = somarMeses(hojeEmSaoPaulo(), -1);

/** CPFs sintéticos com dígitos verificadores válidos. */
function cpfSintetico(n: number): string {
  const base = String(100_000_000 + n * 7919).slice(-9);
  const dv = (digitos: string) => {
    const soma = [...digitos].reduce(
      (s, d, i) => s + Number(d) * (digitos.length + 1 - i),
      0,
    );
    const r = (soma * 10) % 11;
    return String(r === 10 ? 0 : r);
  };
  const d1 = dv(base);
  return base + d1 + dv(base + d1);
}

interface Credencial {
  cookie: string;
  csrfToken: string;
}

const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
  "latin1",
);
const PDF_COM_VIRUS = Buffer.concat([
  Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n", "latin1"),
  Buffer.from(ASSINATURA_DE_TESTE_ANTIVIRUS, "latin1"),
  Buffer.from("\ntrailer\n<<>>\n%%EOF\n", "latin1"),
]);

const VAGA = {
  titulo: "Analista de Recrutamento Pleno",
  area: "rh",
  nivel: "analista_pleno",
  modeloTrabalho: "hibrido",
  cidade: "Cidade Exemplo",
  uf: "SP",
  regime: "clt",
  descricao: "Texto público da vaga.",
  responsabilidades: ["Conduzir processos seletivos"],
  requisitosObrigatorios: ["Experiência com entrevistas"],
  salarioMinimo: 4000,
  salarioMaximo: 5000,
  beneficios: [{ nome: "Vale-refeição" }],
  perfilDesejado: "PERFIL-SECRETO-SO-RH",
  competencias: [
    { nome: "COMPETENCIA-SECRETA", indicador: "INDICADOR-SECRETO" },
  ],
};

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
  if (result.exitCode !== 0)
    throw new Error(`Falha ao executar ${fileName}: ${result.output}`);
}

describe("T229 — Recrutamento (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let migratorUrl: string;
  let armazenamento: ArmazenamentoEmMemoria;
  let verificador: VerificadorFalso;
  let master: Credencial;
  let rhA: Credencial;
  let dpA: Credencial;
  let gestorA: Credencial;
  let rhB: Credencial;
  let empresaA: string;

  const agent = () => request(app.getHttpServer());

  async function login(email: string) {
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

  const R = "/v1/recrutamento";
  const P = "/v1/publico/recrutamento";

  async function criarVagaPublicada(
    c: Credencial = rhA,
    extra: Record<string, unknown> = {},
  ) {
    const r = await post(`${R}/vagas`, c)
      .send({ ...VAGA, ...extra, publicar: true })
      .expect(201);
    return r.body as {
      id: string;
      codigo: string;
      slug: string;
      carreiras: { codigo: string };
    };
  }

  let pessoa = 0;
  function dadosDePessoa(extra: Record<string, unknown> = {}) {
    pessoa += 1;
    return {
      nome: `Pessoa${pessoa}`,
      sobrenome: "Sintética",
      email: `candidato.${pessoa}@example.test`,
      telefone: "11912345678",
      cpf: cpfSintetico(pessoa),
      cep: "01001000",
      cidade: "Cidade Exemplo",
      uf: "SP",
      experiencia: "ate_2_anos",
      consentimento: true,
      ...extra,
    };
  }

  const enviarCurriculo = (
    envioId: string,
    token: string,
    bytes: Buffer = PDF,
  ) =>
    agent()
      .post(`${P}/envios/${envioId}/curriculo`)
      .set("Content-Type", "application/octet-stream")
      .set("x-evolli-envio", token)
      .set("x-evolli-arquivo-tipo", "application/pdf")
      .set("x-evolli-arquivo-extensao", "pdf")
      .set("x-evolli-arquivo-nome", encodeURIComponent("meu curriculo.pdf"))
      .send(bytes);

  async function candidatar(codigoVaga: string, dados = dadosDePessoa()) {
    const r1 = await agent()
      .post(`${P}/vagas/${codigoVaga}/candidaturas`)
      .send(dados)
      .expect(200);
    await enviarCurriculo(r1.body.envioId, r1.body.token).expect(200);
    const c = await prisma.candidatura.findFirstOrThrow({
      where: { cpf: dados.cpf, vaga: { codigo: codigoVaga } },
    });
    return { id: c.id, talentoId: c.talentoId, dados };
  }

  async function admitir(empresaId: string, cred: Credencial, cpf: string) {
    const base = camposObrigatoriosAdmissao();
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...base,
        ...(await lotacaoMinima(appUrl, empresaId)),
        perfilPessoal: { dataNascimento: "1990-01-15", cpf },
        nome: `Pessoa Contratada ${cpf.slice(0, 3)}`,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
      })
      .expect(201);
    return r.body.id as string;
  }

  const emailsDe = (origemId: string) =>
    prisma.emailEnvio.count({
      where: { origemId, origem: { startsWith: "recrutamento_" } },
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
    delete process.env.SMTP_HOST;
    delete process.env.EMAIL_REMETENTE;
    delete process.env.EMAIL_URL_DO_SISTEMA;
    prisma = new PrismaClient({ datasources: { db: { url: appUrl } } });

    armazenamento = new ArmazenamentoEmMemoria();
    verificador = new VerificadorFalso();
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

    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    const criarDireto = async (
      email: string,
      role: string,
      companyId: string | null,
    ) => {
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
    };
    master = await criarDireto(
      "master.recrut@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("RECA");
    const empresaB = await empresa("RECB");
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
    rhA = await criarUsuario("rh.reca@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.reca@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.recb@example.test", "rh", empresaB);
    gestorA = await criarDireto("gestor.reca@example.test", "gestor", empresaA);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  beforeEach(async () => {
    // Cada caso começa com a janela do antiabuso limpa (todos os envios
    // dos testes saem do mesmo endereço de rede).
    await prisma.recrutamentoEnvioPendente.deleteMany({});
    verificador.falhar = false;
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

  describe("permissões (D-05)", () => {
    it("RH lê e cria; DP e gestor, 403; outra empresa, 404", async () => {
      await get(`${R}/vagas`, rhA).expect(200);
      await get(`${R}/vagas`, dpA).expect(403);
      await get(`${R}/vagas`, gestorA).expect(403);
      await post(`${R}/vagas`, dpA).send({ titulo: "X" }).expect(403);
      await get(`${R}/talentos`, dpA).expect(403);
      const v = await criarVagaPublicada();
      await get(`${R}/vagas/${v.id}`, rhB).expect(404);
      await post(`${R}/vagas/${v.id}/encerrar`, rhB).send({}).expect(404);
      await get(`${R}/vagas/${v.id}/candidaturas`, rhB).expect(404);
    });

    it("sem sessão, 401; escrita sem CSRF, 403", async () => {
      await agent().get(`${R}/vagas`).expect(401);
      await agent()
        .post(`${R}/vagas`)
        .set("Cookie", rhA.cookie)
        .send({ titulo: "X" })
        .expect(403);
    });
  });

  describe("ciclo da vaga (D-07, R-11)", () => {
    it("rascunho exige título; publicar exige etapas 1 a 3", async () => {
      const semTitulo = await post(`${R}/vagas`, rhA)
        .send({ titulo: "  " })
        .expect(422);
      expect(semTitulo.body.codigo).toBe("titulo_obrigatorio");
      const r = await post(`${R}/vagas`, rhA)
        .send({ titulo: "Rascunho" })
        .expect(201);
      expect(r.body.situacao).toBe("rascunho");
      const inc = await post(`${R}/vagas/${r.body.id}/publicar`, rhA)
        .send()
        .expect(422);
      expect(inc.body.codigo).toBe("vaga_incompleta");
      expect(
        inc.body.camposRecusados.map((c: { campo: string }) => c.campo),
      ).toContain("descricao");
      await post(`${R}/vagas/${r.body.id}/encerrar`, rhA).send({}).expect(409);
      await post(`${R}/vagas/${r.body.id}/reabrir`, rhA).send().expect(409);
      // Rascunho não tem endereço público.
      const v = await prisma.vaga.findUniqueOrThrow({
        where: { id: r.body.id },
      });
      expect(v.codigo).toBeNull();
    });

    it("publicar → encerrar → reabrir; transições repetidas, 409", async () => {
      const r = await post(`${R}/vagas`, rhA).send(VAGA).expect(201);
      const pub = await post(`${R}/vagas/${r.body.id}/publicar`, rhA)
        .send()
        .expect(200);
      expect(pub.body.codigo).toMatch(/^[a-z0-9]{6}$/);
      expect(pub.body.carreiras.codigo).toMatch(/^\d{3}$/);
      await post(`${R}/vagas/${r.body.id}/publicar`, rhA).send().expect(409);
      await post(`${R}/vagas/${r.body.id}/reabrir`, rhA).send().expect(409);
      await post(`${R}/vagas/${r.body.id}/encerrar`, rhA).send({}).expect(200);
      await post(`${R}/vagas/${r.body.id}/encerrar`, rhA).send({}).expect(409);
      await agent()
        .get(`${P}/vagas/${pub.body.codigo}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.encerrada).toBe(true);
          // T232 — a data do encerramento e as outras vagas abertas.
          expect(res.body.encerradaEm).toEqual(expect.any(String));
          expect(Array.isArray(res.body.outras)).toBe(true);
        });
      const re = await post(`${R}/vagas/${r.body.id}/reabrir`, rhA)
        .send()
        .expect(200);
      expect(re.body.situacao).toBe("publicada");
      const v = await prisma.vaga.findUniqueOrThrow({
        where: { id: r.body.id },
      });
      expect(v.encerradaEm).toBeNull();
      expect(v.codigo).toBe(pub.body.codigo);
    });

    it("editar vaga publicada não muda a situação nem aceita perder obrigatório", async () => {
      const v = await criarVagaPublicada();
      await post(`${R}/vagas/${v.id}/editar`, rhA)
        .send({ ...VAGA, descricao: "" })
        .expect(422);
      const ok = await post(`${R}/vagas/${v.id}/editar`, rhA)
        .send({ ...VAGA, titulo: "Novo título" })
        .expect(200);
      expect(ok.body.situacao).toBe("publicada");
    });

    it("endereço repetido ganha -2; duplicar cria rascunho sem endereço", async () => {
      const a = await criarVagaPublicada(rhA, { titulo: "Vaga Gêmea" });
      const b = await criarVagaPublicada(rhA, { titulo: "Vaga Gêmea" });
      expect(a.slug).toBe("vaga-gemea");
      expect(b.slug).toBe("vaga-gemea-2");
      const d = await post(`${R}/vagas/${a.id}/duplicar`, rhA)
        .send({ titulo: "Cópia", levarSalario: false, levarPerfil: false })
        .expect(201);
      const copia = await prisma.vaga.findUniqueOrThrow({
        where: { id: d.body.id },
      });
      expect(copia.situacao).toBe("rascunho");
      expect(copia.codigo).toBeNull();
      expect(copia.salarioMinimo).toBeNull();
      expect(copia.perfilDesejado).toBeNull();
      expect(copia.descricao).toBe(VAGA.descricao);
    });

    it("excluir vaga com candidatos pede confirmação; a pessoa fica no banco", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const sem = await post(`${R}/vagas/${v.id}/excluir`, rhA)
        .send({})
        .expect(422);
      expect(sem.body.codigo).toBe("confirmacao_necessaria");
      await post(`${R}/vagas/${v.id}/excluir`, rhA)
        .send({ confirmarCandidatos: true })
        .expect(200);
      expect(await prisma.candidatura.count({ where: { id: c.id } })).toBe(0);
      expect(await prisma.talento.count({ where: { id: c.talentoId } })).toBe(
        1,
      );
      expect(
        await prisma.curriculoCandidato.count({
          where: { talentoId: c.talentoId },
        }),
      ).toBe(1);
    });

    it("meta: 1 a 365 dias ou nenhuma", async () => {
      const v = await criarVagaPublicada();
      await post(`${R}/vagas/${v.id}/meta`, rhA)
        .send({ metaDias: 0 })
        .expect(422);
      await post(`${R}/vagas/${v.id}/meta`, rhA)
        .send({ metaDias: 366 })
        .expect(422);
      await post(`${R}/vagas/${v.id}/meta`, rhA)
        .send({ metaDias: 30 })
        .expect(200);
      await post(`${R}/vagas/${v.id}/meta`, rhA)
        .send({ metaDias: null })
        .expect(200);
    });
  });

  describe("público sem login (R-19, R-22)", () => {
    it("vaga e carreiras nunca levam o perfil ideal nem dados internos", async () => {
      const v = await criarVagaPublicada();
      const r = await agent().get(`${P}/vagas/${v.codigo}`).expect(200);
      const texto = JSON.stringify(r.body);
      for (const segredo of [
        "PERFIL-SECRETO",
        "COMPETENCIA-SECRETA",
        "INDICADOR-SECRETO",
        empresaA,
        v.id,
      ]) {
        expect(texto).not.toContain(segredo);
      }
      expect(r.body.vaga.titulo).toBe(VAGA.titulo);
      expect(r.body.vaga.beneficios).toEqual(["Vale-refeição"]);
      const c = await agent()
        .get(`${P}/carreiras/${v.carreiras.codigo}`)
        .expect(200);
      const textoC = JSON.stringify(c.body);
      expect(textoC).not.toContain("PERFIL-SECRETO");
      expect(textoC).not.toContain(empresaA);
      expect(
        c.body.vagas.some((x: { codigo: string }) => x.codigo === v.codigo),
      ).toBe(true);
    });

    it("faixa salarial escondida não sai; rascunho e código inválido, 404", async () => {
      const v = await criarVagaPublicada(rhA, { mostrarSalario: false });
      const r = await agent().get(`${P}/vagas/${v.codigo}`).expect(200);
      expect(r.body.vaga.salario).toBeNull();
      expect(JSON.stringify(r.body.vaga)).not.toContain("4000");
      // T231 — R-101/R-102: o cartão da página de carreiras também esconde a
      // faixa (as outras vagas mostram a delas); o topo leva o total aberto.
      const c = await agent()
        .get(`${P}/carreiras/${v.carreiras.codigo}`)
        .expect(200);
      const resumo = c.body.vagas.find(
        (x: { codigo: string }) => x.codigo === v.codigo,
      );
      expect(resumo.salario).toBeNull();
      expect(
        c.body.vagas.find(
          (x: { codigo: string; salario: unknown }) =>
            x.codigo !== v.codigo && x.salario !== null,
        )?.salario,
      ).toEqual({ minimo: 4000, maximo: 5000 });
      expect(r.body.totalAbertas).toBe(c.body.vagas.length);
      await agent().get(`${P}/vagas/XYZ`).expect(404);
      await agent().get(`${P}/vagas/zzzzzz`).expect(404);
    });
  });

  describe("candidatura pública (R-20, D-11, D-12)", () => {
    it("dois passos: só existe depois do currículo; confirmação vai uma vez", async () => {
      const v = await criarVagaPublicada();
      const dados = dadosDePessoa();
      const r1 = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dados)
        .expect(200);
      expect(
        await prisma.candidatura.count({ where: { cpf: dados.cpf } }),
      ).toBe(0);
      await enviarCurriculo(r1.body.envioId, "passe-errado").expect(404);
      await enviarCurriculo(r1.body.envioId, r1.body.token).expect(200);
      const c = await prisma.candidatura.findFirstOrThrow({
        where: { cpf: dados.cpf },
      });
      expect(c.etapa).toBe("inscritos");
      expect(c.origem).toBe("formulario");
      // Confirmação ao candidato + aviso a quem criou a vaga (T235).
      expect(await emailsDe(c.id)).toBe(2);
      const aviso = await prisma.emailEnvio.findMany({
        where: { origemId: c.id, origem: "recrutamento_nova_candidatura" },
      });
      expect(aviso.map((a) => a.destinatario)).toEqual([
        "rh.reca@example.test",
      ]);
      expect(aviso[0]!.assunto).toBe(`Novo candidato para ${VAGA.titulo}`);
      expect(aviso[0]!.texto).toContain(dados.nome);
      for (const dado of [dados.email, dados.telefone, dados.cpf])
        expect(aviso[0]!.texto).not.toContain(dado);
      // Passe de uso único.
      await enviarCurriculo(r1.body.envioId, r1.body.token).expect(404);
      const envio = await prisma.recrutamentoEnvioPendente.findUniqueOrThrow({
        where: { id: r1.body.envioId },
      });
      expect(envio.dados).toBeNull();
      const t = await prisma.talento.findUniqueOrThrow({
        where: { id: c.talentoId },
      });
      expect(t.origem).toBe("candidatura");
    });

    it("T235: criador da vaga desativado, o aviso vai ao RH e ao DP da empresa", async () => {
      const email = "rh2.reca@example.test";
      await post("/v1/users", master)
        .send({
          email,
          password: SENHA_PADRAO,
          role: "rh",
          companyId: empresaA,
        })
        .expect(201);
      const v = await criarVagaPublicada(await login(email));
      await prisma.accessUser.update({
        where: { email },
        data: { status: "disabled" },
      });
      const c = await candidatar(v.codigo);
      const aviso = await prisma.emailEnvio.findMany({
        where: { origemId: c.id, origem: "recrutamento_nova_candidatura" },
        orderBy: { destinatario: "asc" },
      });
      expect(aviso.map((a) => a.destinatario)).toEqual([
        "dp.reca@example.test",
        "rh.reca@example.test",
      ]);
    });

    it("T235: pessoa levada do banco de talentos pelo RH não gera o aviso", async () => {
      const c = await candidatar((await criarVagaPublicada()).codigo);
      const v = await criarVagaPublicada();
      await post(`${R}/vagas/${v.id}/candidaturas`, rhA)
        .send({ talentoIds: [c.talentoId] })
        .expect((r) => expect(r.status).toBeLessThan(300));
      const nova = await prisma.candidatura.findFirstOrThrow({
        where: { vagaId: v.id, talentoId: c.talentoId },
      });
      expect(
        await prisma.emailEnvio.count({
          where: {
            origem: "recrutamento_nova_candidatura",
            origemId: nova.id,
          },
        }),
      ).toBe(0);
    });

    it("validação no servidor e consentimento obrigatório", async () => {
      const v = await criarVagaPublicada();
      const r = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dadosDePessoa({ consentimento: false, cpf: "12345678900" }))
        .expect(422);
      expect(
        r.body.camposRecusados.map((c: { campo: string }) => c.campo),
      ).toEqual(expect.arrayContaining(["cpf", "consentimento"]));
    });

    it("uma candidatura por pessoa por vaga: mesmo CPF ou mesmo e-mail", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const porCpf = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send({ ...dadosDePessoa(), cpf: c.dados.cpf })
        .expect(409);
      expect(porCpf.body.codigo).toBe("candidatura_duplicada");
      await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send({ ...dadosDePessoa(), email: c.dados.email.toUpperCase() })
        .expect(409);
      // Em outra vaga, a mesma pessoa entra — e continua uma linha no banco.
      const v2 = await criarVagaPublicada();
      const c2 = await candidatar(v2.codigo, {
        ...c.dados,
        nome: "Outro Nome",
      });
      expect(c2.talentoId).toBe(c.talentoId);
      const t = await prisma.talento.findUniqueOrThrow({
        where: { id: c.talentoId },
      });
      expect(t.nome).toBe(c.dados.nome);
    });

    it("dois passos abertos para a mesma vaga: o segundo currículo é recusado", async () => {
      const v = await criarVagaPublicada();
      const dados = dadosDePessoa();
      const a = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dados)
        .expect(200);
      const b = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dados)
        .expect(200);
      await enviarCurriculo(a.body.envioId, a.body.token).expect(200);
      await enviarCurriculo(b.body.envioId, b.body.token).expect(409);
      expect(
        await prisma.candidatura.count({ where: { cpf: dados.cpf } }),
      ).toBe(1);
    });

    it("campo-armadilha: sucesso falso e nada gravado", async () => {
      const v = await criarVagaPublicada();
      const dados = dadosDePessoa({ site: "http://robo.example.test" });
      const antes = await prisma.talento.count();
      const r1 = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dados)
        .expect(200);
      expect(r1.body.token).toEqual(expect.any(String));
      const r2 = await enviarCurriculo(r1.body.envioId, r1.body.token).expect(
        200,
      );
      expect(r2.body.ok).toBe(true);
      expect(await prisma.talento.count()).toBe(antes);
      expect(
        await prisma.candidatura.count({ where: { cpf: dados.cpf } }),
      ).toBe(0);
      const envio = await prisma.recrutamentoEnvioPendente.findUniqueOrThrow({
        where: { id: r1.body.envioId },
      });
      expect(envio.dados).toBeNull();
    });

    it("limite por e-mail: 5 por hora", async () => {
      const v = await criarVagaPublicada();
      const dados = dadosDePessoa();
      for (let i = 0; i < 5; i += 1) {
        await agent()
          .post(`${P}/vagas/${v.codigo}/candidaturas`)
          .send(dados)
          .expect(200);
      }
      const r = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dados)
        .expect(429);
      expect(r.body.codigo).toBe("muitos_envios");
      // Outra pessoa do mesmo endereço de rede ainda passa.
      await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dadosDePessoa())
        .expect(200);
    });

    it("limite por endereço de rede: 30 por hora (a armadilha também conta)", async () => {
      const v = await criarVagaPublicada();
      for (let i = 0; i < 30; i += 1) {
        await agent()
          .post(`${P}/vagas/${v.codigo}/candidaturas`)
          .send(dadosDePessoa(i % 2 === 0 ? { site: "x" } : {}))
          .expect(200);
      }
      await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dadosDePessoa())
        .expect(429);
    });

    it("antivírus reprova: nada gravado e o envio pode ser refeito", async () => {
      const v = await criarVagaPublicada();
      const dados = dadosDePessoa();
      const r1 = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dados)
        .expect(200);
      const objetos = armazenamento.objetos.size;
      const rec = await enviarCurriculo(
        r1.body.envioId,
        r1.body.token,
        PDF_COM_VIRUS,
      ).expect(422);
      expect(rec.body.codigo).toBe("curriculo_reprovado_antivirus");
      expect(armazenamento.objetos.size).toBe(objetos);
      expect(
        await prisma.candidatura.count({ where: { cpf: dados.cpf } }),
      ).toBe(0);
      await enviarCurriculo(r1.body.envioId, r1.body.token).expect(200);
    });

    it("antivírus fora do ar: entra em verificação e não baixa", async () => {
      const v = await criarVagaPublicada();
      verificador.falhar = true;
      const c = await candidatar(v.codigo);
      const cur = await prisma.curriculoCandidato.findFirstOrThrow({
        where: { talentoId: c.talentoId },
      });
      expect(cur.situacao).toBe("em_verificacao");
      const r = await get(`${R}/curriculos/${cur.id}/arquivo`, rhA).expect(409);
      expect(r.body.codigo).toBe("curriculo_em_verificacao");
      verificador.falhar = false;
      await post(`${R}/curriculos/${cur.id}/verificacao`, rhA)
        .send()
        .expect(200);
      const baixado = await get(
        `${R}/curriculos/${cur.id}/arquivo`,
        rhA,
      ).expect(200);
      expect(baixado.headers["content-disposition"]).toContain("attachment");
      expect(baixado.headers["x-content-type-options"]).toBe("nosniff");
      await get(`${R}/curriculos/${cur.id}/arquivo`, dpA).expect(403);
      await get(`${R}/curriculos/${cur.id}/arquivo`, rhB).expect(404);
    });

    it("passe vencido: 410; vaga encerrada no meio: 409", async () => {
      const v = await criarVagaPublicada();
      const r1 = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dadosDePessoa())
        .expect(200);
      await prisma.recrutamentoEnvioPendente.update({
        where: { id: r1.body.envioId },
        data: { expiraEm: new Date(Date.now() - 1000) },
      });
      await enviarCurriculo(r1.body.envioId, r1.body.token).expect(410);
      const r2 = await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dadosDePessoa())
        .expect(200);
      await post(`${R}/vagas/${v.id}/encerrar`, rhA).send({}).expect(200);
      await enviarCurriculo(r2.body.envioId, r2.body.token).expect(409);
      await agent()
        .post(`${P}/vagas/${v.codigo}/candidaturas`)
        .send(dadosDePessoa())
        .expect(409);
    });
  });

  describe("funil (R-13, R-14, D-16, D-17)", () => {
    it("mover, reprovar com aviso único, desfazer e reprovar de novo sem novo e-mail", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      await post(`${R}/candidaturas/mover`, rhA)
        .send({ ids: [c.id], etapa: "triagem" })
        .expect(200);
      await post(`${R}/candidaturas/mover`, rhA)
        .send({ ids: [c.id], etapa: "reprovados" })
        .expect(422);
      await post(`${R}/candidaturas/mover`, dpA)
        .send({ ids: [c.id], etapa: "entrevista" })
        .expect(403);
      await post(`${R}/candidaturas/mover`, rhB)
        .send({ ids: [c.id], etapa: "entrevista" })
        .expect(404);

      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({ ids: [c.id], motivo: { codigo: "inventado" } })
        .expect(422);
      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({ ids: [c.id] })
        .expect(422);
      const rep = await post(`${R}/candidaturas/reprovar`, rhA)
        .send({
          ids: [c.id],
          motivo: { codigo: "falta_experiencia_minima" },
          comentario: "Nota interna",
          avisar: true,
        })
        .expect(200);
      expect(rep.body).toEqual({ reprovadas: 1, avisos: 1 });
      const emails = await prisma.emailEnvio.findMany({
        where: { origemId: c.id, origem: "recrutamento_reprovacao" },
      });
      expect(emails).toHaveLength(1);
      expect(`${emails[0]!.texto}${emails[0]!.assunto}`).not.toMatch(
        /experi[eê]ncia m[ií]nima|Nota interna/i,
      );

      const desf = await post(
        `${R}/candidaturas/${c.id}/desfazer-reprovacao`,
        rhA,
      )
        .send()
        .expect(200);
      expect(desf.body.etapa).toBe("triagem");
      await post(`${R}/candidaturas/${c.id}/desfazer-reprovacao`, rhA)
        .send()
        .expect(409);
      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({
          ids: [c.id],
          motivo: { codigo: "falta_experiencia_minima" },
          avisar: true,
        })
        .expect(200);
      expect(
        await prisma.emailEnvio.count({
          where: { origemId: c.id, origem: "recrutamento_reprovacao" },
        }),
      ).toBe(1);
      const repetida = await post(`${R}/candidaturas/reprovar`, rhA)
        .send({
          ids: [c.id],
          motivo: { codigo: "vaga_cancelada" },
          avisar: true,
        })
        .expect(200);
      expect(repetida.body).toEqual({ reprovadas: 0, avisos: 0 });
      const gravada = await prisma.candidatura.findUniqueOrThrow({
        where: { id: c.id },
      });
      expect(gravada.motivoReprovacao).toBe("falta_experiencia_minima");

      const ficha = await get(`${R}/candidaturas/${c.id}`, rhA).expect(200);
      expect(ficha.body.historico.map((e: { tipo: string }) => e.tipo)).toEqual(
        [
          "reprovacao",
          "reprovacao_desfeita",
          "reprovacao",
          "mudanca_etapa",
          "inscricao",
        ],
      );
      expect(ficha.body.emails.map((e: { tipo: string }) => e.tipo)).toEqual([
        "confirmacao",
        "reprovacao",
      ]);
    });

    it("motivo próprio criado na hora é reaproveitado e arquivável", async () => {
      const v = await criarVagaPublicada();
      const a = await candidatar(v.codigo);
      const b = await candidatar(v.codigo);
      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({ ids: [a.id], motivo: { novo: "Fora do perfil local" } })
        .expect(200);
      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({ ids: [b.id], motivo: { novo: "fora do perfil local" } })
        .expect(200);
      const m = await get(`${R}/motivos`, rhA).expect(200);
      const proprios = m.body.proprios.filter(
        (x: { nome: string }) => x.nome === "Fora do perfil local",
      );
      expect(proprios).toHaveLength(1);
      // T232 — o motivo usado nas duas reprovações vem em "recentes".
      expect(m.body.recentes).toContainEqual({
        proprioId: proprios[0].id,
        nome: "Fora do perfil local",
        vezes: 2,
      });
      await post(`${R}/motivos/${proprios[0].id}/arquivar`, rhA)
        .send()
        .expect(200);
      const c = await candidatar(v.codigo);
      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({ ids: [c.id], motivo: { proprioId: proprios[0].id } })
        .expect(422);
    });

    it("aprovar reprova os demais avisando (motivo fixo) e pode encerrar a vaga", async () => {
      const v = await criarVagaPublicada();
      const escolhida = await candidatar(v.codigo);
      const outra = await candidatar(v.codigo);
      const jaReprovada = await candidatar(v.codigo);
      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({ ids: [jaReprovada.id], motivo: { codigo: "vaga_cancelada" } })
        .expect(200);
      const r = await post(`${R}/candidaturas/${escolhida.id}/aprovar`, rhA)
        .send({ demais: "reprovar_avisando", encerrarVaga: true })
        .expect(200);
      expect(r.body).toMatchObject({
        etapa: "aprovados",
        reprovadas: 1,
        avisos: 1,
        vagaEncerrada: true,
      });
      const o = await prisma.candidatura.findUniqueOrThrow({
        where: { id: outra.id },
      });
      expect(o.etapa).toBe("reprovados");
      expect(o.motivoReprovacao).toBe("outro_candidato_selecionado");
      const jr = await prisma.candidatura.findUniqueOrThrow({
        where: { id: jaReprovada.id },
      });
      expect(jr.motivoReprovacao).toBe("vaga_cancelada");
      expect(
        await prisma.emailEnvio.count({
          where: {
            origemId: jaReprovada.id,
            origem: "recrutamento_reprovacao",
          },
        }),
      ).toBe(0);
      expect(
        (await prisma.vaga.findUniqueOrThrow({ where: { id: v.id } })).situacao,
      ).toBe("encerrada");
    });

    it("encerrar e avisar: só quem está em andamento, uma vez", async () => {
      const v = await criarVagaPublicada();
      const a = await candidatar(v.codigo);
      const b = await candidatar(v.codigo);
      await post(`${R}/candidaturas/mover`, rhA)
        .send({ ids: [b.id], etapa: "aprovados" })
        .expect(200);
      const previa = await get(`${R}/vagas/${v.id}/encerramento`, rhA).expect(
        200,
      );
      expect(previa.body.avisados).toBe(1);
      const r = await post(`${R}/vagas/${v.id}/encerrar`, rhA)
        .send({ avisar: true })
        .expect(200);
      expect(r.body.avisados).toBe(1);
      expect(
        await prisma.emailEnvio.count({
          where: { origemId: a.id, origem: "recrutamento_encerramento" },
        }),
      ).toBe(1);
      expect(
        await prisma.emailEnvio.count({
          where: { origemId: b.id, origem: "recrutamento_encerramento" },
        }),
      ).toBe(0);
      await post(`${R}/vagas/${v.id}/reabrir`, rhA).send().expect(200);
      await post(`${R}/vagas/${v.id}/encerrar`, rhA)
        .send({ avisar: true })
        .expect(200);
      expect(
        await prisma.emailEnvio.count({
          where: { origemId: a.id, origem: "recrutamento_encerramento" },
        }),
      ).toBe(1);
    });
  });

  describe("contratação pela Nova admissão (D-18)", () => {
    it("liga a candidatura ao colaborador da mesma empresa com o mesmo CPF", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const outroCpf = await admitir(empresaA, rhA, cpfSintetico(9001));
      await post(`${R}/candidaturas/${c.id}/contratacao`, rhA)
        .send({ colaboradorId: outroCpf })
        .expect(409);
      await post(`${R}/candidaturas/${c.id}/aprovar`, rhA)
        .send({ demais: "deixar" })
        .expect(200);
      const errado = await post(`${R}/candidaturas/${c.id}/contratacao`, rhA)
        .send({ colaboradorId: outroCpf })
        .expect(422);
      expect(errado.body.codigo).toBe("contratacao_invalida");
      const colaboradorId = await admitir(empresaA, rhA, c.dados.cpf);
      await post(`${R}/candidaturas/${c.id}/contratacao`, dpA)
        .send({ colaboradorId })
        .expect(403);
      const ok = await post(`${R}/candidaturas/${c.id}/contratacao`, rhA)
        .send({ colaboradorId })
        .expect(200);
      expect(ok.body.colaboradorId).toBe(colaboradorId);
      await post(`${R}/candidaturas/${c.id}/contratacao`, rhA)
        .send({ colaboradorId })
        .expect(409);
      expect(
        (await prisma.talento.findUniqueOrThrow({ where: { id: c.talentoId } }))
          .colaboradorId,
      ).toBe(colaboradorId);
      expect(
        (await prisma.vaga.findUniqueOrThrow({ where: { id: v.id } }))
          .primeiraContratacaoEm,
      ).not.toBeNull();
      // T232 — "Quem foi contratado" na lista; o tempo até contratar só
      // conta a vaga depois de encerrada (publicação → encerramento).
      const doItem = (l: { body: { vagas: { id: string }[] } }) =>
        l.body.vagas.find((x) => x.id === v.id) as unknown as {
          contratado: { nome: string; em: string } | null;
          etapaPendente: number | null;
        };
      const lista = await get(`${R}/vagas`, rhA).expect(200);
      expect(doItem(lista).contratado?.nome).toBe(
        `${c.dados.nome} ${c.dados.sobrenome}`,
      );
      expect(doItem(lista).etapaPendente).toBeNull();
      await post(`${R}/vagas/${v.id}/encerrar`, rhA)
        .send({ avisar: false })
        .expect(200);
      const depois = await get(`${R}/vagas`, rhA).expect(200);
      expect(depois.body.resumo.diasAteContratar).toBe(0);
      const rascunho = await post(`${R}/vagas`, rhA)
        .send({ titulo: "Rascunho Sintético T232" })
        .expect(201);
      const comRascunho = await get(`${R}/vagas`, rhA).expect(200);
      expect(
        (
          comRascunho.body.vagas.find(
            (x: { id: string }) => x.id === rascunho.body.id,
          ) as { etapaPendente: number }
        ).etapaPendente,
      ).toBe(1);
    });
  });

  describe("banco de talentos (R-23..R-25)", () => {
    it("cadastro aberto: uma linha por pessoa; busca por CPF e por nome", async () => {
      const v = await criarVagaPublicada();
      const banco = `${P}/carreiras/${v.carreiras.codigo}/banco-de-talentos`;
      const dados = dadosDePessoa({
        cargoDesejado: "Técnico de manutenção",
        sobre: "Sobre mim.",
      });
      const r1 = await agent().post(banco).send(dados).expect(200);
      await enviarCurriculo(r1.body.envioId, r1.body.token).expect(200);
      const r2 = await agent()
        .post(banco)
        .send({ ...dados, sobre: "Outro texto" })
        .expect(200);
      await enviarCurriculo(r2.body.envioId, r2.body.token).expect(200);
      const ts = await prisma.talento.findMany({ where: { cpf: dados.cpf } });
      expect(ts).toHaveLength(1);
      expect(ts[0]!.origem).toBe("cadastro_aberto");
      expect(ts[0]!.sobre).toBe("Sobre mim.");
      expect(
        await prisma.curriculoCandidato.count({
          where: { talentoId: ts[0]!.id },
        }),
      ).toBe(2);
      const porCpf = await get(
        `${R}/talentos?busca=${dados.cpf.slice(2, 8)}`,
        rhA,
      ).expect(200);
      expect(porCpf.body.itens.map((i: { id: string }) => i.id)).toEqual([
        ts[0]!.id,
      ]);
      expect(JSON.stringify(porCpf.body)).not.toContain(dados.cpf);
      const porCargo = await get(
        `${R}/talentos?busca=tecnico&segmento=cadastro_aberto`,
        rhA,
      ).expect(200);
      expect(porCargo.body.itens.map((i: { id: string }) => i.id)).toContain(
        ts[0]!.id,
      );
      await get(`${R}/talentos/${ts[0]!.id}`, rhB).expect(404);
    });

    it("adicionar a uma vaga aberta; vaga encerrada, não", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const v2 = await criarVagaPublicada();
      const r = await post(`${R}/talentos/${c.talentoId}/vagas`, rhA)
        .send({ vagaId: v2.id })
        .expect(201);
      expect(r.body.adicionados).toBe(1);
      const r2 = await post(`${R}/talentos/${c.talentoId}/vagas`, rhA)
        .send({ vagaId: v2.id })
        .expect(201);
      expect(r2.body.adicionados).toBe(0);
      await post(`${R}/vagas/${v2.id}/encerrar`, rhA).send({}).expect(200);
      const v3 = await criarVagaPublicada();
      await post(`${R}/vagas/${v3.id}/encerrar`, rhA).send({}).expect(200);
      await post(`${R}/talentos/${c.talentoId}/vagas`, rhA)
        .send({ vagaId: v3.id })
        .expect(409);
    });
  });

  describe("exclusão a pedido (D-15, LGPD)", () => {
    it("confirmada pelo nome, some na hora; depois de 90 dias sai de vez", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      await post(`${R}/candidaturas/${c.id}/anotacoes`, rhA)
        .send({ texto: "Anotação interna" })
        .expect(201);
      const errado = await post(`${R}/talentos/${c.talentoId}/excluir`, rhA)
        .send({ confirmacao: "Outro" })
        .expect(422);
      expect(errado.body.codigo).toBe("nome_nao_confere");
      await post(`${R}/talentos/${c.talentoId}/excluir`, dpA)
        .send({ confirmacao: c.dados.nome })
        .expect(403);
      await post(`${R}/talentos/${c.talentoId}/excluir`, rhA)
        .send({ confirmacao: c.dados.nome.toUpperCase() })
        .expect(200);

      const funil = await get(`${R}/vagas/${v.id}/candidaturas`, rhA).expect(
        200,
      );
      expect(
        funil.body.candidaturas.map((x: { id: string }) => x.id),
      ).not.toContain(c.id);
      await get(`${R}/candidaturas/${c.id}`, rhA).expect(404);
      await get(`${R}/talentos/${c.talentoId}`, rhA).expect(404);
      const lista = await get(
        `${R}/talentos?busca=${encodeURIComponent(c.dados.email)}`,
        rhA,
      ).expect(200);
      expect(lista.body.total).toBe(0);
      const det = await get(`${R}/vagas/${v.id}`, rhA).expect(200);
      expect(det.body.candidatos.total).toBe(0);
      // A pessoa pode se candidatar de novo (outra linha).
      await candidatar(v.codigo, c.dados);

      const chaves = (
        await prisma.curriculoCandidato.findMany({
          where: { talentoId: c.talentoId },
        })
      ).map((x) => x.chave);
      expect(chaves.every((k) => armazenamento.objetos.has(k))).toBe(true);
      const talentos = app.get(TalentosService);
      expect((await talentos.limpar(new Date())).purgados).toBe(0);
      await prisma.talento.update({
        where: { id: c.talentoId },
        data: { excluidoEm: new Date(Date.now() - 91 * 86_400_000) },
      });
      expect((await talentos.limpar(new Date())).purgados).toBe(1);
      expect(await prisma.talento.count({ where: { id: c.talentoId } })).toBe(
        0,
      );
      expect(await prisma.candidatura.count({ where: { id: c.id } })).toBe(0);
      expect(
        await prisma.talentoAnotacao.count({
          where: { talentoId: c.talentoId },
        }),
      ).toBe(0);
      expect(
        await prisma.curriculoCandidato.count({
          where: { talentoId: c.talentoId },
        }),
      ).toBe(0);
      expect(await emailsDe(c.id)).toBe(0);
      expect(chaves.some((k) => armazenamento.objetos.has(k))).toBe(false);
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: c.talentoId },
        select: { action: true },
      });
      expect(trilha.map((t) => t.action)).toEqual(
        expect.arrayContaining([
          "recrutamento_talento_excluido",
          "recrutamento_talento_purgado",
        ]),
      );
    });
  });

  describe("auditoria (D-25)", () => {
    it("ações do RH na trilha, só com ids", async () => {
      const v = await criarVagaPublicada();
      const eventos = await prisma.auditEvent.findMany({
        where: { resourceId: v.id },
      });
      expect(eventos.map((e) => e.action)).toEqual(
        expect.arrayContaining([
          "recrutamento_vaga_criada",
          "recrutamento_vaga_publicada",
        ]),
      );
      expect(JSON.stringify(eventos)).not.toContain(VAGA.titulo);
    });
  });

  describe("T237 — sem antivírus configurado", () => {
    it("T237 — sem antivírus configurado: o currículo entra aprovado e baixa", async () => {
      const v = await criarVagaPublicada();
      verificador.naoConfigurado = true;
      try {
        const c = await candidatar(v.codigo);
        const cur = await prisma.curriculoCandidato.findFirstOrThrow({
          where: { talentoId: c.talentoId },
        });
        expect(cur.situacao).toBe("aprovado");
        await get(`${R}/curriculos/${cur.id}/arquivo`, rhA).expect(200);
      } finally {
        verificador.naoConfigurado = false;
      }
    });
  });
});
