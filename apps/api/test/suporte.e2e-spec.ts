import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test, TestingModule } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import request from "supertest";
import { GenericContainer, StartedTestContainer, Wait } from "testcontainers";
import { AppModule } from "../src/app.module";
import { AllExceptionsFilter } from "../src/common/filters/http-exception.filter";
import { requestIdMiddleware } from "../src/common/request-id";
import { aplicarLimiteDoCorpo } from "../src/common/corpo-json";
import { ArmazenamentoEmMemoria } from "../src/pessoas/foto-colaborador/armazenamento-de-objetos";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../src/pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  VERIFICADOR_DE_ARQUIVOS,
  VerificadorFalso,
} from "../src/pessoas/documentos-colaborador/verificador-de-arquivos";
import { SuporteService } from "../src/suporte/suporte.service";
import { serializarSemIds } from "./serializar-sem-ids";

/**
 * T238 — Suporte (`/v1/suporte/...`): abertura com anexo, quem vê o quê
 * (só os próprios; o master vê todos), conversa e situações, avaliação pelo
 * painel e pelo link do e-mail, encerramento automático em 2 dias, contato
 * do Suporte (só o master grava) e a trilha (só ids). PostgreSQL real e
 * efêmero (Testcontainers), migrations do zero.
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
const SENHA_PADRAO = "Suporte!Sintetico#2026";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const RELATO = "Não encontro onde trocar o cargo de uma pessoa sintética.";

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

interface ChamadoDaLista {
  numero: number;
  assunto: string;
  situacao: string;
  respostaNova: boolean;
  avaliacaoPedida: boolean;
  avaliacaoNota: number | null;
  solicitante?: string;
  empresa?: string | null;
}

describe("T238 — Suporte (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let master: Credencial;
  let rhA: Credencial;
  let gestorA: Credencial;
  let rhB: Credencial;
  let colaboradorA: Credencial;
  let empresaA: string;
  const armazenamento = new ArmazenamentoEmMemoria();
  const verificador = new VerificadorFalso();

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
  const get = (rota: string, cred: Credencial) =>
    agent().get(rota).set("Cookie", cred.cookie);

  async function criarConta(
    email: string,
    role: string,
    companyId: string | null,
  ): Promise<Credencial> {
    const { PasswordHashService } =
      await import("../src/auth/password/password-hash.service");
    await prisma.accessUser.create({
      data: {
        email,
        passwordHash: await new PasswordHashService().hash(SENHA_PADRAO),
        role: role as never,
        companyId,
        status: "active",
        ...(role === "rh" ? { nomeExibicao: "Ana Sintética" } : {}),
      },
    });
    return login(email);
  }

  const lista = async (cred: Credencial) =>
    (await get("/v1/suporte/chamados", cred).expect(200)).body as {
      equipe: boolean;
      telefoneSugerido: string | null;
      email: string;
      chamados: ChamadoDaLista[];
    };

  const enviarAnexo = (cred: Credencial) =>
    post("/v1/suporte/anexos", cred)
      .set("Content-Type", "application/octet-stream")
      .set("x-evolli-anexo-tipo", "application/pdf")
      .set("x-evolli-anexo-extensao", "pdf")
      .set("x-evolli-anexo-nome", encodeURIComponent("tela do erro.pdf"))
      .send(PDF);

  async function abrir(
    cred: Credencial,
    corpo: Record<string, unknown> = {},
  ): Promise<number> {
    const r = await post("/v1/suporte/chamados", cred)
      .send({ tipo: "duvida", area: "colaboradores", relato: RELATO, ...corpo })
      .expect(201);
    return r.body.numero as number;
  }

  const emails = (assunto: RegExp) =>
    prisma.emailEnvio
      .findMany({ where: { origem: "suporte_chamado" } })
      .then((l) => l.filter((e) => assunto.test(e.assunto)));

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
    const appUrl = `postgresql://evolli_app:${APP_PASSWORD}@${host}:${port}/${ADMIN_DB}?schema=app`;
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

    master = await criarConta(
      "master.suporte@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("SUPA");
    const empresaB = await empresa("SUPB");
    rhA = await criarConta("rh.supa@example.test", "rh", empresaA);
    gestorA = await criarConta("gestor.supa@example.test", "gestor", empresaA);
    colaboradorA = await criarConta(
      "colaborador.supa@example.test",
      "colaborador",
      empresaA,
    );
    rhB = await criarConta("rh.supb@example.test", "rh", empresaB);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  it("contato: só o master grava; todos leem; vazio some", async () => {
    expect((await get("/v1/suporte/contato", rhA).expect(200)).body).toEqual({
      whatsapp: null,
      whatsappLink: null,
      tutoriaisUrl: null,
    });
    await put("/v1/sistema/suporte", rhA)
      .send({ whatsapp: "11999990000" })
      .expect(403);
    const recusa = await put("/v1/sistema/suporte", master)
      .send({ whatsapp: "12", tutoriaisUrl: "ftp://x" })
      .expect(422);
    expect(recusa.body.codigo).toBe("campos_recusados");
    expect(recusa.body.camposDoSuporte).toEqual({
      whatsapp: "whatsapp_invalido",
      tutoriaisUrl: "link_invalido",
    });
    await put("/v1/sistema/suporte", master)
      .send({
        whatsapp: "(11) 99999-0000",
        tutoriaisUrl: "https://videos.example.test/canal",
      })
      .expect(200);
    expect(
      (await get("/v1/suporte/contato", gestorA).expect(200)).body,
    ).toEqual({
      whatsapp: "11999990000",
      whatsappLink: "https://wa.me/5511999990000",
      tutoriaisUrl: "https://videos.example.test/canal",
    });
    await get("/v1/suporte/contato", colaboradorA).expect(403);
  });

  it("abertura: validação, papéis, anexo, e-mails e trilha", async () => {
    const vazio = await post("/v1/suporte/chamados", rhA).send({}).expect(422);
    expect(vazio.body.camposDoSuporte).toEqual({
      tipo: "tipo_obrigatorio",
      area: "area_obrigatoria",
      relato: "relato_curto",
    });
    await post("/v1/suporte/chamados", colaboradorA)
      .send({ tipo: "duvida", area: "outro", relato: RELATO })
      .expect(403);
    const doMaster = await post("/v1/suporte/chamados", master)
      .send({ tipo: "duvida", area: "outro", relato: RELATO })
      .expect(422);
    expect(doMaster.body.codigo).toBe("equipe_nao_abre_chamado");

    const anexo = (await enviarAnexo(rhA).expect(201)).body;
    expect(anexo).toMatchObject({ nome: "tela do erro.pdf", formato: "pdf" });
    // Anexo de outra conta não entra.
    const alheio = (await enviarAnexo(rhB).expect(201)).body;
    const roubo = await post("/v1/suporte/chamados", rhA)
      .send({
        tipo: "duvida",
        area: "colaboradores",
        relato: RELATO,
        anexoIds: [alheio.id],
      })
      .expect(422);
    expect(roubo.body.camposDoSuporte).toEqual({ anexos: "anexos_invalidos" });

    const numero = await abrir(rhA, {
      anexoIds: [anexo.id],
      telefone: "(11) 98765-4321",
    });
    const segundo = await abrir(rhA, { tipo: "sugestao", area: "dashboard" });
    expect(segundo).toBe(numero + 1);
    // R-180 — o telefone do último chamado com telefone vem sugerido.
    expect(await lista(rhA)).toMatchObject({
      telefoneSugerido: "11987654321",
      email: "rh.supa@example.test",
    });
    expect((await lista(rhB)).telefoneSugerido).toBeNull();

    const detalhe = (
      await get(`/v1/suporte/chamados/${numero}`, rhA).expect(200)
    ).body;
    expect(detalhe).toMatchObject({
      numero,
      assunto: "Dúvida em Colaboradores",
      tipoNome: "Dúvida",
      areaNome: "Colaboradores",
      situacao: "recebido",
      telefone: "11987654321",
      email: "rh.supa@example.test",
      equipe: false,
    });
    expect(detalhe.mensagens).toHaveLength(1);
    expect(detalhe.mensagens[0]).toMatchObject({
      autor: "usuario",
      autorNome: "Você",
      texto: RELATO,
    });
    expect(detalhe.mensagens[0].anexos).toEqual([
      expect.objectContaining({ id: anexo.id, nome: "tela do erro.pdf" }),
    ]);

    const arquivo = await get(
      `/v1/suporte/anexos/${anexo.id}/arquivo`,
      rhA,
    ).expect(200);
    expect(arquivo.headers["content-type"]).toBe("application/pdf");
    await get(`/v1/suporte/anexos/${anexo.id}/arquivo`, rhB).expect(404);
    await get(`/v1/suporte/anexos/${anexo.id}/arquivo`, master).expect(200);

    const confirmacoes = await emails(new RegExp(`^Chamado #${numero} aberto`));
    expect(confirmacoes.map((e) => e.destinatario)).toEqual([
      "rh.supa@example.test",
    ]);
    expect(confirmacoes[0]!.texto).toContain(`#/suporte/${numero}`);
    expect(confirmacoes[0]!.texto).not.toContain(RELATO);
    const paraEquipe = await emails(new RegExp(`^Novo chamado #${numero}:`));
    expect(paraEquipe.map((e) => e.destinatario)).toEqual([
      "master.suporte@example.test",
    ]);
    expect(paraEquipe[0]!.texto).toContain("(Empresa SUPA)");

    const trilha = await prisma.auditEvent.findMany({
      where: { action: "suporte_chamado_aberto" },
    });
    expect(trilha).toHaveLength(2);
    expect(serializarSemIds(trilha)).not.toContain("sintética");
  });

  it("quem vê o quê: só os próprios; o master vê todos", async () => {
    const numero = await abrir(gestorA);
    const doRh = await lista(rhA);
    expect(doRh.equipe).toBe(false);
    expect(doRh.chamados.map((c) => c.numero)).not.toContain(numero);
    await get(`/v1/suporte/chamados/${numero}`, rhA).expect(404);
    await get(`/v1/suporte/chamados/${numero}`, rhB).expect(404);
    await post(`/v1/suporte/chamados/${numero}/mensagens`, rhA)
      .send({ texto: "intrometido" })
      .expect(404);
    const caixa = await lista(master);
    expect(caixa.equipe).toBe(true);
    const doGestor = caixa.chamados.find((c) => c.numero === numero)!;
    expect(doGestor).toMatchObject({
      solicitante: "gestor.supa",
      empresa: "Empresa SUPA",
      respostaNova: true,
    });
  });

  it("conversa: situações, resposta nova, resolver, avaliar e reabrir", async () => {
    const numero = await abrir(rhA);
    // A equipe responde: padrão "aguardando sua resposta".
    const resp = await post(`/v1/suporte/chamados/${numero}/mensagens`, master)
      .send({ texto: "Fica em Colaboradores, aba Vida funcional." })
      .expect(200);
    expect(resp.body.situacao).toBe("aguardando_usuario");
    expect(resp.body.mensagens.at(-1)).toMatchObject({
      autor: "equipe",
      autorNome: "Equipe de suporte",
    });
    expect(
      (await emails(new RegExp(`^Resposta no chamado #${numero}:`))).map(
        (e) => e.destinatario,
      ),
    ).toEqual(["rh.supa@example.test"]);

    const novo = (await lista(rhA)).chamados.find((c) => c.numero === numero)!;
    expect(novo.respostaNova).toBe(true);
    await get(`/v1/suporte/chamados/${numero}`, rhA).expect(200);
    const lido = (await lista(rhA)).chamados.find((c) => c.numero === numero)!;
    expect(lido.respostaNova).toBe(false);

    // O usuário responde: volta para a equipe.
    const doUsuario = await post(
      `/v1/suporte/chamados/${numero}/mensagens`,
      rhA,
    )
      .send({ texto: "Achei, obrigado." })
      .expect(200);
    expect(doUsuario.body.situacao).toBe("com_a_equipe");
    expect(
      await emails(new RegExp(`^Nova resposta no chamado #${numero}$`)),
    ).toHaveLength(1);

    // Avaliar antes de resolver: recusado.
    const cedo = await put(`/v1/suporte/chamados/${numero}/avaliacao`, rhA)
      .send({ nota: 5 })
      .expect(422);
    expect(cedo.body.codigo).toBe("sem_pedido");

    await put(`/v1/suporte/chamados/${numero}/situacao`, rhA)
      .send({ situacao: "resolvido" })
      .expect(403);
    const igual = await put(`/v1/suporte/chamados/${numero}/situacao`, master)
      .send({ situacao: "com_a_equipe" })
      .expect(422);
    expect(igual.body.codigo).toBe("situacao_igual");
    const resolvido = await put(
      `/v1/suporte/chamados/${numero}/situacao`,
      master,
    )
      .send({ situacao: "resolvido" })
      .expect(200);
    expect(resolvido.body).toMatchObject({
      situacao: "resolvido",
      avaliacaoPedida: true,
    });
    expect(resolvido.body.resolvidoEm).not.toBeNull();

    const avaliado = await put(`/v1/suporte/chamados/${numero}/avaliacao`, rhA)
      .send({ nota: 4, comentario: "Rápido." })
      .expect(200);
    expect(avaliado.body).toMatchObject({
      avaliacaoNota: 4,
      avaliacaoComentario: "Rápido.",
    });
    await put(`/v1/suporte/chamados/${numero}/avaliacao`, master)
      .send({ nota: 1 })
      .expect(403);

    // Pelo link do e-mail (sem sessão): lê, troca a nota e comenta.
    const [resolvidoEmail] = await emails(
      new RegExp(`^Chamado #${numero} resolvido`),
    );
    const token = /#\/suporte\/avaliar\/([A-Za-z0-9_-]+)/.exec(
      resolvidoEmail!.texto ?? "",
    )![1]!;
    const lendo = await agent()
      .post(`/v1/publico/suporte/avaliacao/${token}`)
      .send({})
      .expect(200);
    expect(lendo.body).toEqual({
      numero,
      primeiroNome: "Ana",
      nota: 4,
      comentario: "Rápido.",
    });
    const trocada = await agent()
      .post(`/v1/publico/suporte/avaliacao/${token}`)
      .send({ nota: 5 })
      .expect(200);
    expect(trocada.body.nota).toBe(5);
    const falso = await agent()
      .post(`/v1/publico/suporte/avaliacao/${"x".repeat(32)}`)
      .send({ nota: 5 })
      .expect(422);
    expect(falso.body.codigo).toBe("link_invalido");
    // Link vencido (30 dias).
    await prisma.chamadoSuporte.update({
      where: { numero },
      data: { avaliacaoPedidaEm: new Date(Date.now() - 31 * 86_400_000) },
    });
    const vencido = await agent()
      .post(`/v1/publico/suporte/avaliacao/${token}`)
      .send({ nota: 1 })
      .expect(422);
    expect(vencido.body.codigo).toBe("expirado");

    // Responder um resolvido reabre.
    const reaberto = await post(`/v1/suporte/chamados/${numero}/mensagens`, rhA)
      .send({ texto: "Voltou a acontecer." })
      .expect(200);
    expect(reaberto.body.situacao).toBe("com_a_equipe");
    expect(reaberto.body.resolvidoEm).toBeNull();
    const semPedido = await agent()
      .post(`/v1/publico/suporte/avaliacao/${token}`)
      .send({ nota: 2 })
      .expect(422);
    expect(semPedido.body.codigo).toBe("sem_pedido");
  });

  it("encerramento automático em 2 dias sem retorno; encerrado não aceita resposta", async () => {
    const numero = await abrir(rhA);
    await post(`/v1/suporte/chamados/${numero}/mensagens`, master)
      .send({ texto: "Pode mandar um print?" })
      .expect(200);
    const servico = app.get(SuporteService);
    expect(await servico.encerrarSemRetorno()).toBe(0);
    await prisma.chamadoSuporte.update({
      where: { numero },
      data: { aguardandoDesde: new Date(Date.now() - 2 * 86_400_000 - 1000) },
    });
    expect(await servico.encerrarSemRetorno()).toBe(1);
    const c = (await get(`/v1/suporte/chamados/${numero}`, rhA).expect(200))
      .body;
    expect(c.situacao).toBe("encerrado");
    expect(c.encerradoEm).not.toBeNull();
    const recusa = await post(`/v1/suporte/chamados/${numero}/mensagens`, rhA)
      .send({ texto: "Ainda estou aqui." })
      .expect(422);
    expect(recusa.body.codigo).toBe("chamado_encerrado");
    expect(
      (await emails(new RegExp(`^Chamado #${numero} encerrado$`)))[0]!.texto,
    ).toContain("2 dias sem o seu retorno");
    expect(
      await prisma.auditEvent.count({
        where: {
          action: "suporte_chamado_encerrado_automaticamente",
          actorType: "system",
        },
      }),
    ).toBe(1);
  });
});
