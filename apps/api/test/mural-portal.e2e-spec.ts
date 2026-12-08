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
import { FilaDeEmail } from "../src/email/fila-de-email.service";
import { MuralService } from "../src/portal/mural/mural.service";
import { ArmazenamentoEmMemoria } from "../src/pessoas/foto-colaborador/armazenamento-de-objetos";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../src/pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  ASSINATURA_DE_TESTE_ANTIVIRUS,
  VERIFICADOR_DE_ARQUIVOS,
  VerificadorFalso,
} from "../src/pessoas/documentos-colaborador/verificador-de-arquivos";

/** T237 — trocável por teste (antivírus não configurado). */
const verificadorDoMural = new VerificadorFalso();
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { aplicarLimiteDoCorpo } from "../src/common/corpo-json";
import {
  hojeEmSaoPaulo,
  somarDias,
  somarMeses,
} from "../src/pessoas/ausencias/calculo-ausencias";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T225 — Mural do Portal: quem publica (D1), tipos e limites (D2), anexo
 * único com antivírus (D3), curtidas e comentários com moderação (D4), e-mail
 * pela chave "Avisar o time por e-mail" (D5), confirmação de leitura e o
 * escopo pela empresa da sessão.
 * PostgreSQL real e efêmero (Testcontainers). **Dados sintéticos**
 * (`example.test`).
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
const ADMISSAO = somarMeses(HOJE, -14);
const MB = 1024 * 1024;

interface Credencial {
  cookie: string;
  csrfToken: string;
}

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);
const PDF = Buffer.concat([
  Buffer.from("%PDF-1.7\n", "latin1"),
  Buffer.alloc(64),
]);

function doTamanho(cabeca: Buffer, bytes: number): Buffer {
  const b = Buffer.alloc(bytes);
  cabeca.copy(b, 0, 0, Math.min(cabeca.length, bytes));
  return b;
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

describe("T225 — Mural do Portal (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  let migratorUrl: string;
  let armazenamento: ArmazenamentoEmMemoria;
  let master: Credencial;
  let masterId: string;
  let rhA: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;
  let gestorA: Credencial;
  let empresaA: string;
  let empresaB: string;
  let portalA1: Credencial;
  let portalA2: Credencial;
  let portalB: Credencial;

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
  const comCsrf = (t: request.Test, c: Credencial) =>
    t.set("Cookie", c.cookie).set("x-csrf-token", c.csrfToken);
  const post = (rota: string, c: Credencial) => comCsrf(agent().post(rota), c);
  const get = (rota: string, c: Credencial) =>
    agent().get(rota).set("Cookie", c.cookie);
  const enviar = (
    rota: string,
    c: Credencial,
    bytes: Buffer,
    tipo: string,
    extensao: string,
  ) =>
    post(rota, c)
      .set("Content-Type", "application/octet-stream")
      .set("x-evolli-arquivo-tipo", tipo)
      .set("x-evolli-arquivo-extensao", extensao)
      .set("x-evolli-arquivo-nome", encodeURIComponent(`arquivo.${extensao}`))
      .send(bytes);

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
    return { id: u.id, cred: await login(email) };
  }

  let sequencia = 0;
  async function admitir(empresaId: string, cred: Credencial) {
    sequencia += 1;
    const base = camposObrigatoriosAdmissao();
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...base,
        ...(await lotacaoMinima(appUrl, empresaId)),
        perfilPessoal: { dataNascimento: "1990-01-15" },
        nome: `Pessoa Mural ${String.fromCharCode(65 + (sequencia % 26))}${sequencia}`,
        empresaId,
        tipo: "clt",
        dataAdmissao: ADMISSAO,
        motivoCodigo: "admissao_inicial",
      })
      .expect(201);
    await post(`/v1/movimentacoes/${r.body.movimentacao.id}/efetivar`, cred)
      .send()
      .expect(201);
    return r.body.id as string;
  }

  /** Conta do Portal ligada à pessoa (como a ativação deixa). */
  async function contaDoPortal(empresaId: string, cred: Credencial, n: string) {
    const colaboradorId = await admitir(empresaId, cred);
    const email = `portal.${n}@example.test`;
    const conta = await criarDireto(email, "colaborador", empresaId);
    await prisma.accessUserColaborador.create({
      data: {
        userId: conta.id,
        colaboradorId,
        empresaId,
        vigenciaInicio: new Date(`${HOJE}T00:00:00.000Z`),
        criadoPorUserId: masterId,
      },
    });
    return login(email);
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

    armazenamento = new ArmazenamentoEmMemoria();
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ARMAZENAMENTO_DE_DOCUMENTOS)
      .useValue(armazenamento)
      .overrideProvider(VERIFICADOR_DE_ARQUIVOS)
      .useValue(verificadorDoMural)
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

    const m = await criarDireto(
      "master.mural@example.test",
      "master_tecnico",
      null,
    );
    master = m.cred;
    masterId = m.id;
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("MURA");
    empresaB = await empresa("MURB");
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
    rhA = await criarUsuario("rh.mura@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.mura@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.murb@example.test", "rh", empresaB);
    gestorA = (
      await criarDireto("gestor.mura@example.test", "gestor", empresaA)
    ).cred;
    portalA1 = await contaDoPortal(empresaA, rhA, "a1");
    portalA2 = await contaDoPortal(empresaA, rhA, "a2");
    portalB = await contaDoPortal(empresaB, rhB, "b1");
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  const PUB = "/v1/portal/mural/publicacoes";
  const EU = "/v1/portal/eu/mural";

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

  describe("quem publica (D1)", () => {
    it("RH, DP e master publicam; colaborador e gestor, 403", async () => {
      const corpo = { tipo: "comunicado", texto: "Bom dia, time!" };
      await post(PUB, portalA1).send(corpo).expect(403);
      await post(PUB, gestorA).send(corpo).expect(403);
      await post(`${EU}/publicacoes`, portalA1).send(corpo).expect(404);
      const r = await post(PUB, dpA).send(corpo).expect(201);
      expect(r.body.publicacao).toMatchObject({
        tipo: "comunicado",
        texto: "Bom dia, time!",
        leitura: null,
      });
      expect(r.body.publicacao).not.toHaveProperty("importante");
      // O colaborador não usa as rotas do RH (nem para ler).
      await get(PUB, portalA1).expect(403);
    });

    it("comunicado sem texto nem anexo: 422", async () => {
      const r = await post(PUB, rhA)
        .send({ tipo: "comunicado", titulo: "Só título" })
        .expect(422);
      expect(r.body.codigo).toBe("mural_sem_conteudo");
    });
  });

  describe("enquete: 2 a 7 opções (D2)", () => {
    it("1 opção ou 8 opções são recusadas; 7 passam", async () => {
      const base = { tipo: "enquete", pergunta: "Qual o melhor dia?" };
      const uma = await post(PUB, rhA)
        .send({ ...base, opcoes: ["Sexta"] })
        .expect(422);
      expect(uma.body.codigo).toBe("mural_enquete_poucas_opcoes");
      const oito = await post(PUB, rhA)
        .send({ ...base, opcoes: ["1", "2", "3", "4", "5", "6", "7", "8"] })
        .expect(422);
      expect(oito.body.codigo).toBe("mural_enquete_opcoes_demais");
      const sete = await post(PUB, rhA)
        .send({ ...base, opcoes: ["1", "2", "3", "4", "5", "6", "7"] })
        .expect(201);
      expect(sete.body.publicacao.enquete.opcoes).toHaveLength(7);
    });

    it("voto do colaborador: troca, resultado e enquete encerrada", async () => {
      const r = await post(PUB, rhA)
        .send({
          tipo: "enquete",
          pergunta: "Café ou chá?",
          opcoes: ["Café", "Chá"],
        })
        .expect(201);
      const id = r.body.publicacao.id as string;
      const [cafe, cha] = r.body.publicacao.enquete.opcoes as {
        id: string;
      }[];
      // Antes de votar, o colaborador não vê o resultado.
      const antes = await get(
        `${EU}/publicacoes?tipo=enquete`,
        portalA1,
      ).expect(200);
      const item = antes.body.itens.find((i: { id: string }) => i.id === id);
      expect(item.enquete.opcoes[0].votos).toBeNull();
      expect(item.enquete.podeVotar).toBe(true);
      // Uma resposta só.
      await post(`${EU}/publicacoes/${id}/voto`, portalA1)
        .send({ opcaoIds: [cafe!.id, cha!.id] })
        .expect(422);
      await post(`${EU}/publicacoes/${id}/voto`, portalA1)
        .send({ opcaoIds: [cafe!.id] })
        .expect(200);
      const trocado = await post(`${EU}/publicacoes/${id}/voto`, portalA1)
        .send({ opcaoIds: [cha!.id] })
        .expect(200);
      expect(trocado.body.enquete.meusVotos).toEqual([cha!.id]);
      expect(trocado.body.enquete.votantes).toBe(1);
      expect(
        trocado.body.enquete.opcoes.map((o: { votos: number }) => o.votos),
      ).toEqual([0, 1]);
      // Encerrada pelo RH: não aceita voto; reabrir volta a aceitar.
      await post(`${PUB}/${id}/enquete`, rhA)
        .send({ encerrada: true })
        .expect(200);
      const fechada = await post(`${EU}/publicacoes/${id}/voto`, portalA2)
        .send({ opcaoIds: [cafe!.id] })
        .expect(422);
      expect(fechada.body.codigo).toBe("mural_enquete_encerrada");
      await post(`${PUB}/${id}/enquete`, rhA)
        .send({ encerrada: false })
        .expect(200);
      await post(`${EU}/publicacoes/${id}/voto`, portalA2)
        .send({ opcaoIds: [cafe!.id] })
        .expect(200);
      // Opção de outra enquete: 422.
      await post(`${EU}/publicacoes/${id}/voto`, portalA2)
        .send({ opcaoIds: [id] })
        .expect(422);
    });
  });

  describe("anexo único (D3)", () => {
    it("foto até 10 MB passa; acima, 422; PDF de 15 MB passa", async () => {
      const ok = await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        PNG,
        "image/png",
        "png",
      ).expect(201);
      expect(ok.body).toMatchObject({ tipo: "imagem", formato: "png" });
      const grande = await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        doTamanho(PNG, 10 * MB + 1),
        "image/png",
        "png",
      ).expect(422);
      expect(grande.body.codigo).toBe("mural_anexo_grande_demais");
      await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        doTamanho(PDF, 15 * MB),
        "application/pdf",
        "pdf",
      ).expect(201);
    });

    it("T237 — sem antivírus configurado: o anexo passa sem verificação", async () => {
      verificadorDoMural.naoConfigurado = true;
      try {
        await enviar(
          "/v1/portal/mural/anexos",
          rhA,
          PDF,
          "application/pdf",
          "pdf",
        ).expect(201);
      } finally {
        verificadorDoMural.naoConfigurado = false;
      }
    });

    it("antivírus reprova a assinatura de teste: 422 e nada gravado", async () => {
      const antes = armazenamento.objetos.size;
      const r = await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        Buffer.concat([
          Buffer.from("%PDF-1.4\n"),
          Buffer.from(ASSINATURA_DE_TESTE_ANTIVIRUS),
        ]),
        "application/pdf",
        "pdf",
      ).expect(422);
      expect(r.body.codigo).toBe("mural_anexo_reprovado_antivirus");
      expect(armazenamento.objetos.size).toBe(antes);
    });

    it("publica com o anexo; outra empresa não usa nem baixa", async () => {
      const anexo = await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        PNG,
        "image/png",
        "png",
      ).expect(201);
      // Anexo de outra empresa: indisponível.
      const outra = await post(PUB, rhB)
        .send({ tipo: "comunicado", anexoId: anexo.body.id })
        .expect(422);
      expect(outra.body.codigo).toBe("mural_anexo_indisponivel");
      const pub = await post(PUB, rhA)
        .send({ tipo: "comunicado", titulo: "Foto", anexoId: anexo.body.id })
        .expect(201);
      expect(pub.body.publicacao.anexo.id).toBe(anexo.body.id);
      // O mesmo anexo não serve a duas publicações.
      await post(PUB, rhA)
        .send({ tipo: "comunicado", anexoId: anexo.body.id })
        .expect(422);
      const arquivo = await get(
        `${EU}/anexos/${anexo.body.id}/arquivo`,
        portalA1,
      ).expect(200);
      expect(arquivo.headers["content-type"]).toContain("image/png");
      expect(arquivo.headers["content-security-policy"]).toContain("sandbox");
      await get(`${EU}/anexos/${anexo.body.id}/arquivo`, portalB).expect(404);
      await get(`/v1/portal/mural/anexos/${anexo.body.id}/arquivo`, rhB).expect(
        404,
      );
      // Evento não leva anexo.
      const ev = await post(PUB, rhA)
        .send({
          tipo: "evento",
          nome: "Festa",
          data: somarDias(HOJE, 10),
          inicio: "18:00",
          anexoId: anexo.body.id,
        })
        .expect(422);
      expect(ev.body.codigo).toBe("mural_anexo_so_comunicado");
    });
  });

  describe("aviso por e-mail pela chave (D5, M-09)", () => {
    const emailsDe = (origemId: string) =>
      prisma.emailEnvio.count({ where: { origem: "portal_mural", origemId } });

    it("chave ligada: um e-mail com a prévia por conta ativa no Portal", async () => {
      const alcance = await get("/v1/portal/mural/alcance", rhA).expect(200);
      expect(alcance.body).toMatchObject({ comConta: 2, foraDaCota: 0 });
      expect(alcance.body.vagas).toBeGreaterThanOrEqual(2);
      const r = await post(PUB, rhA)
        .send({
          tipo: "comunicado",
          titulo: "Mudança de horário",
          texto: "A partir de **segunda**, entrada às 8h.",
          avisar: true,
        })
        .expect(201);
      expect(r.body.avisados).toBe(2);
      expect(await emailsDe(r.body.publicacao.id)).toBe(2);
      const email = await prisma.emailEnvio.findFirstOrThrow({
        where: { origemId: r.body.publicacao.id },
      });
      expect(email.categoria).toBe("aviso");
      expect(email.texto).toContain("entrada às 8h");
      expect(email.texto).not.toContain("**");
      expect(email.texto).toContain("#/portal/inicio");
      // Só contas da empresa A.
      const destinos = (
        await prisma.emailEnvio.findMany({
          where: { origemId: r.body.publicacao.id },
          select: { destinatario: true },
        })
      ).map((e) => e.destinatario);
      expect(destinos.sort()).toEqual([
        "portal.a1@example.test",
        "portal.a2@example.test",
      ]);
      // A trilha registra que avisou e quantos (na publicação).
      const pub = await prisma.muralPublicacao.findUniqueOrThrow({
        where: { id: r.body.publicacao.id },
      });
      expect(pub.avisoEmailQuantos).toBe(2);
      expect(pub.avisoEmailEm).not.toBeNull();
      expect(
        (
          await prisma.auditEvent.findMany({
            where: { resource: "portal_mural", resourceId: pub.id },
          })
        ).map((e) => e.action),
      ).toContain("portal_mural_aviso_enviado");
    });

    it("evento e enquete também avisam; chave desligada não manda nada", async () => {
      const evento = await post(PUB, rhA)
        .send({
          tipo: "evento",
          nome: "Treinamento",
          data: somarDias(HOJE, 5),
          inicio: "09:00",
          avisar: true,
        })
        .expect(201);
      expect(evento.body.avisados).toBe(2);
      const email = await prisma.emailEnvio.findFirstOrThrow({
        where: { origemId: evento.body.publicacao.id },
      });
      expect(email.texto).toContain("Treinamento");
      const enquete = await post(PUB, rhA)
        .send({
          tipo: "enquete",
          pergunta: "Pizza?",
          opcoes: ["Sim", "Não"],
          avisar: true,
        })
        .expect(201);
      expect(enquete.body.avisados).toBe(2);
      const desligada = await post(PUB, rhA)
        .send({ tipo: "comunicado", texto: "Lembrete", avisar: false })
        .expect(201);
      const semChave = await post(PUB, rhA)
        .send({ tipo: "comunicado", texto: "Lembrete" })
        .expect(201);
      for (const id of [
        desligada.body.publicacao.id,
        semChave.body.publicacao.id,
      ]) {
        expect(await emailsDe(id)).toBe(0);
        const linha = await prisma.muralPublicacao.findUniqueOrThrow({
          where: { id },
        });
        expect(linha.avisoEmailEm).toBeNull();
      }
      // A marca "importante" saiu da API.
      await post(PUB, rhA)
        .send({ tipo: "comunicado", texto: "x", importante: true })
        .expect(400);
    });
  });

  describe("confirmação de leitura (M-08, M-16)", () => {
    let id: string;

    beforeAll(async () => {
      id = (
        await post(PUB, rhA)
          .send({
            tipo: "comunicado",
            texto: "Leia o novo regulamento.",
            pedirLeitura: true,
            prazoLeitura: somarDias(HOJE, 7),
          })
          .expect(201)
      ).body.publicacao.id;
    });

    it("o colaborador confirma uma vez; repetir e corrida não duplicam", async () => {
      const antes = await get(`${EU}/publicacoes`, portalA1).expect(200);
      const item = antes.body.itens.find((i: { id: string }) => i.id === id);
      expect(item.leitura).toMatchObject({
        pedida: true,
        prazo: somarDias(HOJE, 7),
        confirmadaEm: null,
      });
      const respostas = await Promise.all(
        [0, 1, 2].map(() =>
          post(`${EU}/publicacoes/${id}/leitura`, portalA1).send(),
        ),
      );
      for (const r of respostas) expect(r.status).toBe(200);
      expect(respostas[0]!.body.leitura.confirmadaEm).not.toBeNull();
      await post(`${EU}/publicacoes/${id}/leitura`, portalA1).expect(200);
      expect(
        await prisma.muralLeitura.count({ where: { publicacaoId: id } }),
      ).toBe(1);
      const trilha = await prisma.auditEvent.findMany({
        where: { action: "portal_mural_leitura_confirmada", resourceId: id },
      });
      expect(trilha).toHaveLength(1);
    });

    it("outra empresa: 404; publicação sem pedido de leitura: 422; RH não confirma", async () => {
      await post(`${EU}/publicacoes/${id}/leitura`, portalB).expect(404);
      const sem = await post(PUB, rhA)
        .send({ tipo: "comunicado", texto: "Sem leitura" })
        .expect(201);
      expect(sem.body.publicacao.leitura).toBeNull();
      const r = await post(
        `${EU}/publicacoes/${sem.body.publicacao.id}/leitura`,
        portalA1,
      ).expect(422);
      expect(r.body.codigo).toBe("mural_leitura_nao_pedida");
      await post(`${EU}/publicacoes/${id}/leitura`, rhA).expect(403);
    });

    it("RH: N de M confirmaram e quem falta, com data", async () => {
      const lista = await get(PUB, rhA).expect(200);
      const item = lista.body.itens.find((i: { id: string }) => i.id === id);
      expect(item.leitura).toMatchObject({ confirmados: 1, publico: 2 });
      const quem = await get(`${PUB}/${id}/interacoes`, rhA).expect(200);
      expect(
        quem.body.pessoas.filter(
          (p: { leituraEm: string | null }) => p.leituraEm,
        ),
      ).toHaveLength(1);
      expect(quem.body.naoConfirmaram).toHaveLength(1);
      expect(quem.body.naoConfirmaram[0].nome).toContain("Pessoa Mural");
      // O colaborador não vê os números do público.
      const doColaborador = await get(`${EU}/publicacoes`, portalA2).expect(
        200,
      );
      const visto = doColaborador.body.itens.find(
        (i: { id: string }) => i.id === id,
      );
      expect(visto.leitura).toMatchObject({ pedida: true, confirmadaEm: null });
      expect(visto.leitura.publico).toBeNull();
    });
  });

  describe("escopo pela empresa da sessão (R-20)", () => {
    let idA: string;

    beforeAll(async () => {
      idA = (
        await post(PUB, rhA)
          .send({ tipo: "comunicado", texto: "Só da empresa A" })
          .expect(201)
      ).body.publicacao.id;
    });

    it("cada um vê só a própria empresa", async () => {
      const deA = await get(`${EU}/publicacoes`, portalA1).expect(200);
      expect(deA.body.itens.some((i: { id: string }) => i.id === idA)).toBe(
        true,
      );
      expect(deA.body.empresa.nome).toBe("Empresa MURA");
      const deB = await get(`${EU}/publicacoes`, portalB).expect(200);
      expect(deB.body.itens).toEqual([]);
      const rhDeB = await get(PUB, rhB).expect(200);
      expect(rhDeB.body.itens).toEqual([]);
    });

    it("outra empresa: 404 em ler, curtir, comentar, fixar e excluir", async () => {
      await get(`${EU}/publicacoes/${idA}/comentarios`, portalB).expect(404);
      await post(`${EU}/publicacoes/${idA}/curtida`, portalB).expect(404);
      await post(`${EU}/publicacoes/${idA}/comentarios`, portalB)
        .send({ texto: "Oi" })
        .expect(404);
      await post(`${PUB}/${idA}/fixar`, rhB).send({ fixada: true }).expect(404);
      await post(`${PUB}/${idA}/excluir`, rhB).expect(404);
      await post(`${PUB}/${idA}/editar`, rhB).send({ texto: "x" }).expect(404);
    });

    it("paginação de 6, fixadas no topo", async () => {
      await post(`${PUB}/${idA}/fixar`, rhA).send({ fixada: true }).expect(200);
      const p1 = await get(`${EU}/publicacoes`, portalA1).expect(200);
      expect(p1.body.itens).toHaveLength(6);
      expect(p1.body.itens[0].id).toBe(idA);
      expect(p1.body.itens[0].fixada).toBe(true);
      expect(p1.body.temMais).toBe(true);
      const p2 = await get(`${EU}/publicacoes?pagina=2`, portalA1).expect(200);
      expect(p2.body.itens.length).toBeGreaterThan(0);
      await post(`${PUB}/${idA}/fixar`, rhA)
        .send({ fixada: false })
        .expect(200);
    });
  });

  describe("curtidas e comentários (D4)", () => {
    let id: string;
    let doA1: string;

    beforeAll(async () => {
      id = (
        await post(PUB, rhA)
          .send({ tipo: "comunicado", texto: "Comentem!" })
          .expect(201)
      ).body.publicacao.id;
    });

    it("curtir e descurtir", async () => {
      const c1 = await post(`${EU}/publicacoes/${id}/curtida`, portalA1).expect(
        200,
      );
      expect(c1.body).toMatchObject({ total: 1, euCurti: true });
      expect(c1.body.recentes).toHaveLength(1);
      await post(`${PUB}/${id}/curtida`, rhA).expect(200);
      const c2 = await post(`${EU}/publicacoes/${id}/curtida`, portalA1).expect(
        200,
      );
      expect(c2.body).toMatchObject({ total: 1, euCurti: false });
    });

    it("comentário até 1.000 caracteres", async () => {
      const longo = await post(`${EU}/publicacoes/${id}/comentarios`, portalA1)
        .send({ texto: "x".repeat(1001) })
        .expect(422);
      expect(longo.body.codigo).toBe("mural_comentario_longo");
      const r = await post(`${EU}/publicacoes/${id}/comentarios`, portalA1)
        .send({ texto: "Ótima notícia!" })
        .expect(201);
      doA1 = r.body.id;
      // V-13/V-14 — a lista traz a prévia do comentário e quem curtiu.
      const lista = await get(`${EU}/publicacoes`, portalA2).expect(200);
      const item = lista.body.itens.find((i: { id: string }) => i.id === id);
      expect(item.comentarioEmDestaque).toMatchObject({
        texto: "Ótima notícia!",
        autor: { papel: "Colaborador" },
      });
      expect(item.curtidas.recentes).toEqual([{ nome: "Equipe de RH" }]);
      expect(r.body).toMatchObject({
        meu: true,
        podeEditar: true,
        autor: { papel: "Colaborador" },
      });
    });

    it("editar só o próprio: outro colaborador e o RH, 403", async () => {
      await post(`${EU}/comentarios/${doA1}/editar`, portalA2)
        .send({ texto: "Mudei" })
        .expect(403);
      await post(`/v1/portal/mural/comentarios/${doA1}/editar`, rhA)
        .send({ texto: "Mudei" })
        .expect(403);
      const ok = await post(`${EU}/comentarios/${doA1}/editar`, portalA1)
        .send({ texto: "Ótima notícia, obrigado!" })
        .expect(200);
      expect(ok.body).toMatchObject({ editado: true });
      // Outra empresa nem enxerga.
      await post(`${EU}/comentarios/${doA1}/editar`, portalB)
        .send({ texto: "x" })
        .expect(404);
    });

    it("excluir: o colaborador só o próprio; o RH modera (na trilha)", async () => {
      await post(`${EU}/comentarios/${doA1}/excluir`, portalA2).expect(403);
      const lista = await get(
        `${EU}/publicacoes/${id}/comentarios`,
        portalA2,
      ).expect(200);
      expect(lista.body[0]).toMatchObject({
        podeEditar: false,
        podeExcluir: false,
      });
      const rhVe = await get(`${PUB}/${id}/comentarios`, rhA).expect(200);
      expect(rhVe.body[0]).toMatchObject({
        podeEditar: false,
        podeExcluir: true,
      });
      await post(`/v1/portal/mural/comentarios/${doA1}/excluir`, rhA).expect(
        204,
      );
      const trilha = await prisma.auditEvent.findMany({
        where: { resource: "portal_mural", resourceId: doA1 },
      });
      expect(trilha.map((e) => e.action)).toEqual([
        "portal_mural_comentario_moderado",
      ]);
      expect(JSON.stringify(trilha)).not.toContain("Ótima");
      // O próprio autor exclui o seu, sem moderação na trilha.
      const meu = await post(`${EU}/publicacoes/${id}/comentarios`, portalA2)
        .send({ texto: "Meu comentário" })
        .expect(201);
      await post(`${EU}/comentarios/${meu.body.id}/excluir`, portalA2).expect(
        204,
      );
      expect(
        await prisma.auditEvent.count({ where: { resourceId: meu.body.id } }),
      ).toBe(0);
    });
  });

  describe("evento, presença, calendário e novidades", () => {
    let id: string;

    it("evento entra nos próximos e no calendário do Portal", async () => {
      const dia = somarDias(HOJE, 3);
      const r = await post(PUB, rhA)
        .send({
          tipo: "evento",
          nome: "Café com o RH",
          data: dia,
          inicio: "10:00",
          termino: "11:00",
          formato: "local",
          local: "Sala 2",
        })
        .expect(201);
      id = r.body.publicacao.id;
      const prox = await get(`${EU}/eventos`, portalA1).expect(200);
      expect(prox.body.some((e: { id: string }) => e.id === id)).toBe(true);
      const cal = await get(
        `/v1/portal/eu/calendario?mes=${dia.slice(0, 7)}`,
        portalA1,
      ).expect(200);
      expect(cal.body.eventos).toContainEqual(
        expect.objectContaining({ id, dia, titulo: "Café com o RH" }),
      );
      // Outra empresa não vê.
      const deB = await get(`${EU}/eventos`, portalB).expect(200);
      expect(deB.body).toEqual([]);
    });

    it("presença: responder, desmarcar; o RH não responde", async () => {
      const vou = await post(`${EU}/publicacoes/${id}/presenca`, portalA1)
        .send({ resposta: "vou" })
        .expect(200);
      expect(vou.body.evento).toMatchObject({
        minhaResposta: "vou",
        respostas: { vou: 1, talvez: 0, nao_vou: 0 },
      });
      const nada = await post(`${EU}/publicacoes/${id}/presenca`, portalA1)
        .send({ resposta: null })
        .expect(200);
      expect(nada.body.evento.minhaResposta).toBeNull();
      await post(`${EU}/publicacoes/${id}/presenca`, portalA1)
        .send({ resposta: "talvez" })
        .expect(200);
      const quem = await get(`${PUB}/${id}/interacoes`, rhA).expect(200);
      expect(quem.body.pessoas).toContainEqual(
        expect.objectContaining({ presenca: "talvez" }),
      );
    });

    it("novidades: contam até a visita; visualização uma por conta", async () => {
      await post(`${EU}/visita`, portalA2).expect(204);
      expect(
        (await get(`${EU}/novidades`, portalA2).expect(200)).body.novas,
      ).toBe(0);
      const nova = await post(PUB, rhA)
        .send({ tipo: "comunicado", texto: "Novidade" })
        .expect(201);
      expect(
        (await get(`${EU}/novidades`, portalA2).expect(200)).body.novas,
      ).toBe(1);
      // O mesmo número vai no perfil (menu do Portal).
      expect(
        (await get("/v1/portal/eu", portalA2).expect(200)).body.pendencias
          .muralNovas,
      ).toBe(1);
      await post(`${EU}/visualizacoes`, portalA2)
        .send({ ids: [nova.body.publicacao.id, nova.body.publicacao.id] })
        .expect(204);
      await post(`${EU}/visualizacoes`, portalA2)
        .send({ ids: [nova.body.publicacao.id] })
        .expect(204);
      await post(`${EU}/visualizacoes`, portalA2)
        .send({ ids: [nova.body.publicacao.id] })
        .expect(204);
      const lista = await get(PUB, rhA).expect(200);
      expect(
        lista.body.itens.find(
          (i: { id: string }) => i.id === nova.body.publicacao.id,
        ).visualizacoes,
      ).toBe(1);
    });
  });

  describe("excluir e imagem fixada", () => {
    it("excluir tira do mural, com o arquivo; fica na trilha", async () => {
      const anexo = await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        PNG,
        "image/png",
        "png",
      ).expect(201);
      const pub = await post(PUB, rhA)
        .send({ tipo: "comunicado", anexoId: anexo.body.id })
        .expect(201);
      const id = pub.body.publicacao.id as string;
      await post(`${EU}/publicacoes/${id}/curtida`, portalA1).expect(200);
      await post(`${PUB}/${id}/excluir`, portalA1).expect(403);
      await post(`${PUB}/${id}/excluir`, rhA).expect(204);
      const lista = await get(`${EU}/publicacoes`, portalA1).expect(200);
      expect(lista.body.itens.some((i: { id: string }) => i.id === id)).toBe(
        false,
      );
      await get(`${EU}/anexos/${anexo.body.id}/arquivo`, portalA1).expect(404);
      expect(
        [...armazenamento.objetos.keys()].some((k) =>
          k.endsWith(anexo.body.id),
        ),
      ).toBe(false);
      expect(
        await prisma.muralCurtida.count({ where: { publicacaoId: id } }),
      ).toBe(0);
      expect(
        (
          await prisma.auditEvent.findMany({
            where: { resource: "portal_mural", resourceId: id },
          })
        )
          .map((e) => e.action)
          .sort(),
      ).toEqual(["portal_mural_excluida", "portal_mural_publicada"]);
    });

    it("imagem fixada: só RH envia; link http(s); o colaborador vê", async () => {
      await enviar(
        "/v1/portal/mural/imagem-fixada",
        portalA1,
        PNG,
        "image/png",
        "png",
      ).expect(403);
      expect(
        (await get(`${EU}/imagem-fixada`, portalA1).expect(200)).body,
      ).toEqual({ imagem: null });
      await enviar(
        "/v1/portal/mural/imagem-fixada",
        rhA,
        PNG,
        "image/png",
        "png",
      ).expect(200);
      const ruim = await post("/v1/portal/mural/imagem-fixada/link", rhA)
        .send({ link: "javascript:alert(1)" })
        .expect(422);
      expect(ruim.body.codigo).toBe("mural_link_invalido");
      const ok = await post("/v1/portal/mural/imagem-fixada/link", rhA)
        .send({ link: "empresa.example.test/vagas" })
        .expect(200);
      expect(ok.body.imagem.link).toBe("https://empresa.example.test/vagas");
      const vista = await get(`${EU}/imagem-fixada`, portalA1).expect(200);
      expect(vista.body.imagem.link).toBe("https://empresa.example.test/vagas");
      await get(`${EU}/imagem-fixada/arquivo`, portalA1).expect(200);
      await get(`${EU}/imagem-fixada/arquivo`, portalB).expect(404);
      await post("/v1/portal/mural/imagem-fixada/remover", rhA).expect(204);
      await get(`${EU}/imagem-fixada/arquivo`, portalA1).expect(404);
    });
  });

  describe("revisão: corrida, órfãos, e-mail e faixa", () => {
    it("dois votos ao mesmo tempo: no máximo um voto da pessoa, sem 500", async () => {
      const r = await post(PUB, rhA)
        .send({
          tipo: "enquete",
          pergunta: "Corrida?",
          opcoes: ["Sim", "Não"],
        })
        .expect(201);
      const id = r.body.publicacao.id as string;
      const [a, b] = r.body.publicacao.enquete.opcoes as { id: string }[];
      for (let i = 0; i < 5; i += 1) {
        const respostas = await Promise.all([
          post(`${EU}/publicacoes/${id}/voto`, portalA1).send({
            opcaoIds: [a!.id],
          }),
          post(`${EU}/publicacoes/${id}/voto`, portalA1).send({
            opcaoIds: [b!.id],
          }),
          post(`${EU}/publicacoes/${id}/voto`, portalA1).send({
            opcaoIds: [a!.id],
          }),
        ]);
        for (const resp of respostas) {
          expect([200, 409]).toContain(resp.status);
        }
        expect(
          await prisma.muralVoto.count({ where: { publicacaoId: id } }),
        ).toBe(1);
      }
    });

    it("anexo órfão com mais de 24 h é removido pela limpeza; o recente fica", async () => {
      const velho = await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        PNG,
        "image/png",
        "png",
      ).expect(201);
      const novo = await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        PNG,
        "image/png",
        "png",
      ).expect(201);
      await prisma.muralAnexo.update({
        where: { id: velho.body.id },
        data: { criadoEm: new Date(Date.now() - 25 * 3600 * 1000) },
      });
      const removidos = await app.get(MuralService).limparAnexosOrfaos();
      expect(removidos).toBeGreaterThanOrEqual(1);
      const linhaVelha = await prisma.muralAnexo.findUniqueOrThrow({
        where: { id: velho.body.id },
      });
      expect(linhaVelha.removidoEm).not.toBeNull();
      expect(armazenamento.objetos.has(linhaVelha.chave)).toBe(false);
      const linhaNova = await prisma.muralAnexo.findUniqueOrThrow({
        where: { id: novo.body.id },
      });
      expect(linhaNova.removidoEm).toBeNull();
      expect(armazenamento.objetos.has(linhaNova.chave)).toBe(true);
      // O órfão removido não serve mais para publicar.
      await post(PUB, rhA)
        .send({ tipo: "comunicado", anexoId: velho.body.id })
        .expect(422);
    });

    it("e-mail: falha da fila não derruba a publicação; sem duplicar; só pendentes contam", async () => {
      const fila = app.get(FilaDeEmail);
      const espiao = jest
        .spyOn(fila, "enfileirar")
        .mockRejectedValueOnce(new Error("fila fora do ar"));
      const r = await post(PUB, rhA)
        .send({ tipo: "comunicado", texto: "Falha na fila", avisar: true })
        .expect(201);
      expect(r.body.avisados).toBeLessThanOrEqual(1);
      espiao.mockRestore();

      const ok = await post(PUB, rhA)
        .send({ tipo: "comunicado", texto: "Sem repetir", avisar: true })
        .expect(201);
      const id = ok.body.publicacao.id as string;
      expect(ok.body.avisados).toBe(2);
      // Repetir o aviso não enfileira de novo para quem já recebeu.
      const mural = app.get(MuralService);
      expect(await mural.avisarPorEmail(id, empresaA)).toBe(0);
      expect(
        await prisma.emailEnvio.count({
          where: { origem: "portal_mural", origemId: id },
        }),
      ).toBe(2);

      // Bloqueado (lista permitida) não conta como avisado.
      const bloqueio = jest
        .spyOn(fila, "enfileirar")
        .mockResolvedValue({ id: "x", situacao: "bloqueado_teste" });
      const b = await post(PUB, rhA)
        .send({ tipo: "comunicado", texto: "Bloqueado", avisar: true })
        .expect(201);
      expect(b.body.avisados).toBe(0);
      bloqueio.mockRestore();
    });

    it("faixa do arquivo: 206 com só os bytes pedidos, sem ler o arquivo inteiro", async () => {
      const anexo = await enviar(
        "/v1/portal/mural/anexos",
        rhA,
        PNG,
        "image/png",
        "png",
      ).expect(201);
      await post(PUB, rhA)
        .send({ tipo: "comunicado", anexoId: anexo.body.id })
        .expect(201);
      const inteiro = jest.spyOn(armazenamento, "ler");
      const r = await get(`${EU}/anexos/${anexo.body.id}/arquivo`, portalA1)
        .set("Range", "bytes=0-7")
        .buffer(true)
        .parse((res, cb) => {
          const partes: Buffer[] = [];
          res.on("data", (c: Buffer) => partes.push(c));
          res.on("end", () => cb(null, Buffer.concat(partes)));
        })
        .expect(206);
      expect(r.headers["content-range"]).toBe(`bytes 0-7/${PNG.length}`);
      expect((r.body as Buffer).equals(PNG.subarray(0, 8))).toBe(true);
      expect(inteiro).not.toHaveBeenCalled();
      inteiro.mockRestore();
      await get(`${EU}/anexos/${anexo.body.id}/arquivo`, portalA1)
        .set("Range", `bytes=${PNG.length}-`)
        .expect(416);
    });

    it("eventos ao mesmo tempo não passam do limite de 50 futuros", async () => {
      const futuros = () =>
        prisma.muralPublicacao.count({
          where: {
            empresaId: empresaA,
            tipo: "evento",
            excluidaEm: null,
            eventoInicio: { gt: new Date() },
          },
        });
      const corpo = {
        tipo: "evento",
        nome: "Evento em série",
        data: somarDias(HOJE, 20),
        inicio: "10:00",
      };
      while ((await futuros()) < 48) {
        await post(PUB, rhA).send(corpo).expect(201);
      }
      const respostas = await Promise.all(
        [0, 1, 2, 3].map(() => post(PUB, rhA).send(corpo)),
      );
      expect(respostas.filter((r) => r.status === 201)).toHaveLength(2);
      expect(respostas.filter((r) => r.status === 422)).toHaveLength(2);
      expect(await futuros()).toBe(50);
    });
  });
});
