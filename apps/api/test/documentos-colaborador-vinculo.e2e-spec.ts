import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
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
import { ArmazenamentoEmMemoria } from "../src/pessoas/foto-colaborador/armazenamento-de-objetos";
import { ARMAZENAMENTO_DE_DOCUMENTOS } from "../src/pessoas/documentos-colaborador/armazenamento-de-documentos";
import {
  ASSINATURA_DE_TESTE_ANTIVIRUS,
  VERIFICADOR_DE_ARQUIVOS,
  VerificadorFalso,
  type VerificadorDeArquivos,
} from "../src/pessoas/documentos-colaborador/verificador-de-arquivos";
import {
  camposObrigatoriosAdmissao,
  lotacaoMinima,
} from "./admissao-obrigatoria";

/**
 * T217 — documentos do colaborador por VÍNCULO, tipos próprios da empresa,
 * envio de vários arquivos e REVISÃO, com PostgreSQL real e efêmero
 * (Testcontainers), migrations do zero. Armazenamento em memória e antivírus
 * falso. O envio pelo portal ainda não existe: a versão "aguardando
 * revisão" é preparada direto no banco, como ele fará.
 *
 * **Todos os dados e arquivos são sintéticos.**
 */

jest.setTimeout(900_000);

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
const SENHA_PADRAO = "Documentos!Pessoas#2026";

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

let sequencia = 0;
/** PDF sintético mínimo e único (o conteúdo muda a cada chamada). */
function pdf(extra = ""): Buffer {
  sequencia += 1;
  return Buffer.from(
    `%PDF-1.4\n% sintetico ${sequencia} ${extra}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`,
    "latin1",
  );
}
function png(): Buffer {
  sequencia += 1;
  const corpo = Buffer.alloc(16, sequencia % 255);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    corpo,
    Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]),
  ]);
}

describe("T217 — documentos por vínculo, tipos próprios e revisão (e2e)", () => {
  let container: StartedTestContainer;
  let app: INestApplication;
  let prisma: PrismaClient;
  let appUrl: string;
  const armazenamento = new ArmazenamentoEmMemoria();
  const verificador = new VerificadorFalso();
  /**
   * T213 — o verificador em uso, trocável por teste: o falso (padrão), o
   * "sem ClamAV configurado" e um ClamAV real apontado para um servidor que
   * não responde ou para uma porta fechada.
   */
  let verificadorAtual: VerificadorDeArquivos = verificador;
  const verificadorDaApp: VerificadorDeArquivos = {
    verificar: (bytes) => verificadorAtual.verificar(bytes),
  };

  let master: Credencial;
  let rhA: Credencial;
  let dpA: Credencial;
  let rhB: Credencial;
  const negados = new Map<string, Credencial>();
  let empresaA: string;
  let empresaB: string;
  let colaboradorA: string;
  let colaboradorA2: string;
  let colaboradorB: string;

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

  const rota = (colaboradorId: string) =>
    `/v1/colaboradores/${colaboradorId}/documentos`;

  function enviar(
    cred: Credencial,
    colaboradorId: string,
    corpo: Buffer,
    opcoes: {
      categoria?: string;
      nome?: string;
      tipo?: string;
      extensao?: string;
      chave?: string;
      contentType?: string;
    } = {},
  ) {
    const req = post(rota(colaboradorId), cred)
      .set("Content-Type", opcoes.contentType ?? "application/octet-stream")
      .set("x-evolli-documento-categoria", opcoes.categoria ?? "rg")
      .set("x-evolli-documento-tipo", opcoes.tipo ?? "application/pdf")
      .set("x-evolli-documento-extensao", opcoes.extensao ?? "pdf");
    if (opcoes.nome !== undefined) {
      req.set("x-evolli-documento-nome", encodeURIComponent(opcoes.nome));
    }
    if (opcoes.chave) req.set("Idempotency-Key", opcoes.chave);
    return req.send(corpo);
  }

  function trocar(
    cred: Credencial,
    colaboradorId: string,
    documentoId: string,
    corpo: Buffer,
    chave?: string,
  ) {
    const req = post(`${rota(colaboradorId)}/${documentoId}/versoes`, cred)
      .set("Content-Type", "application/octet-stream")
      .set("x-evolli-documento-tipo", "application/pdf")
      .set("x-evolli-documento-extensao", "pdf");
    if (chave) req.set("Idempotency-Key", chave);
    return req.send(corpo);
  }

  const listar = (cred: Credencial, colaboradorId: string) =>
    agent().get(rota(colaboradorId)).set("Cookie", cred.cookie);
  // T217 (R1-06) — leitura, remoção e download genéricos.
  const get = (rotaAlvo: string, cred: Credencial) =>
    agent().get(rotaAlvo).set("Cookie", cred.cookie);
  const del = (rotaAlvo: string, cred: Credencial) =>
    agent()
      .delete(rotaAlvo)
      .set("Cookie", cred.cookie)
      .set("x-csrf-token", cred.csrfToken);
  const baixar = (
    cred: Credencial,
    colaboradorId: string,
    documentoId: string,
  ) => get(`${rota(colaboradorId)}/${documentoId}/arquivo`, cred);

  async function criarUsuario(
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
      },
    });
    return login(email);
  }

  async function admitir(
    cred: Credencial,
    nome: string,
    empresaId: string,
    departamentoId: string,
  ): Promise<string> {
    const r = await post("/v1/colaboradores", cred)
      .send({
        ...camposObrigatoriosAdmissao(),
        ...(await lotacaoMinima(appUrl, empresaId)),
        nome,
        empresaId,
        tipo: "clt",
        dataAdmissao: "2026-01-05",
        motivoCodigo: "admissao_inicial",
        departamentoId,
      })
      .expect(201);
    return r.body.id as string;
  }

  const eventos = (acao: string, documentoId: string) =>
    prisma.auditEvent.count({
      where: {
        // O Prisma usa o nome do enum (pontos viram sublinhados).
        action: acao.replace(/\./g, "_") as never,
        resource: "documento_colaborador",
        resourceId: documentoId,
      },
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
      .overrideProvider(ARMAZENAMENTO_DE_DOCUMENTOS)
      .useValue(armazenamento)
      .overrideProvider(VERIFICADOR_DE_ARQUIVOS)
      .useValue(verificadorDaApp)
      .compile();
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

    master = await criarUsuario(
      "master.docv@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("DOCA");
    empresaB = await empresa("DOCB");
    const departamento = async (empresaId: string, codigo: string) =>
      (
        await post("/v1/departamentos", master)
          .send({ empresaId, codigo, nome: `Depto ${codigo}` })
          .expect(201)
      ).body.id as string;
    const depA = await departamento(empresaA, "DDA");
    const depB = await departamento(empresaB, "DDB");

    rhA = await criarUsuario("rh.docva@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.docva@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.docvb@example.test", "rh", empresaB);
    for (const papel of [
      "gestor",
      "colaborador",
      "financeiro",
      "auditor",
      "dpo",
      "admin_tecnico",
    ]) {
      negados.set(
        papel,
        await criarUsuario(`${papel}.docva@example.test`, papel, empresaA),
      );
    }
    colaboradorA = await admitir(rhA, "Pessoa Documento Alfa", empresaA, depA);
    colaboradorA2 = await admitir(rhA, "Pessoa Documento Gama", empresaA, depA);
    colaboradorB = await admitir(rhB, "Pessoa Documento Beta", empresaB, depB);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await container?.stop();
  });

  beforeEach(() => {
    armazenamento.falhar = () => false;
    verificador.falhar = false;
    verificadorAtual = verificador;
  });

  // -------------------------------------------------------------------------
  // T217 — lista por vínculo, tipos próprios, envio de vários e revisão.

  const rotaTipos = "/v1/documentos-colaborador/tipos";
  const esperadosDe = (cred: Credencial, colaboradorId: string) =>
    agent()
      .get(`${rota(colaboradorId)}/esperados`)
      .set("Cookie", cred.cookie);
  const esperadosDoVinculo = (cred: Credencial, tipo?: string) =>
    agent()
      .get(
        `/v1/documentos-colaborador/esperados${tipo === undefined ? "" : `?tipoVinculo=${tipo}`}`,
      )
      .set("Cookie", cred.cookie);
  const patch = (rotaAlvo: string, cred: Credencial) =>
    agent()
      .patch(rotaAlvo)
      .set("Cookie", cred.cookie)
      .set("x-csrf-token", cred.csrfToken);
  const revisar = (
    cred: Credencial,
    colaboradorId: string,
    documentoId: string,
    corpo: Record<string, unknown>,
  ) => post(`${rota(colaboradorId)}/${documentoId}/revisao`, cred).send(corpo);

  const eventosDoTipo = (acao: string, tipoId: string) =>
    prisma.auditEvent.count({
      where: {
        action: acao.replace(/\./g, "_") as never,
        resource: "tipo_documento_personalizado",
        resourceId: tipoId,
      },
    });

  const chavesDe = (itens: { chave: string }[]) => itens.map((i) => i.chave);

  async function criarTipo(
    cred: Credencial,
    corpo: Record<string, unknown> = {},
  ): Promise<string> {
    sequencia += 1;
    const r = await post(rotaTipos, cred)
      .send({
        nome: `Certificado sintético ${sequencia}`,
        orientacao: "Válido por 2 anos.",
        grupo: "empresa",
        vinculos: ["clt"],
        obrigatorio: true,
        ...corpo,
      })
      .expect(201);
    return r.body.id as string;
  }

  /** Simula o que virá do portal: a versão atual aguardando revisão. */
  async function comoSeViesseDoPortal(documentoId: string): Promise<void> {
    await prisma.versaoDocumentoColaborador.updateMany({
      where: { documentoId },
      data: {
        origem: "portal",
        revisao: "aguardando_revisao",
        revisadoEm: null,
        revisadoPorId: null,
        motivoRevisao: null,
      },
    });
  }

  describe("lista de documentos esperados por vínculo", () => {
    it("CLT: grupos lei/empresa/se tiver, Carteira de Trabalho obrigatória", async () => {
      const r = await esperadosDe(rhA, colaboradorA).expect(200);
      expect(r.body.tipoVinculo).toBe("clt");
      const carteira = r.body.itens.find(
        (i: { chave: string }) => i.chave === "carteira_trabalho",
      );
      expect(carteira).toMatchObject({
        categoria: "carteira_trabalho",
        tipoPersonalizadoId: null,
        grupo: "lei",
        exigencia: "obrigatorio",
      });
      const grupos = new Set(
        r.body.itens.map((i: { grupo: string }) => i.grupo),
      );
      expect([...grupos]).toEqual(["lei", "empresa", "se_tiver"]);
      // R1-05 — exame admissional: na lista da lei, opcional, só o RH anexa.
      expect(
        r.body.itens.find(
          (i: { chave: string }) => i.chave === "exame_admissional",
        ),
      ).toMatchObject({ grupo: "lei", exigencia: "opcional", soRh: true });
    });

    it.each(["pj", "estagio", "freelancer"] as const)(
      "%s: não cobra a Carteira de Trabalho",
      async (tipo) => {
        await prisma.vinculoFuncional.updateMany({
          where: { colaboradorId: colaboradorA2 },
          data: { tipo },
        });
        const r = await esperadosDe(dpA, colaboradorA2).expect(200);
        expect(r.body.tipoVinculo).toBe(tipo);
        expect(chavesDe(r.body.itens)).not.toContain("carteira_trabalho");
      },
    );

    it("pelo tipo de vínculo (etapa 4): estágio pede termo de compromisso; tipo inválido é 422", async () => {
      const r = await esperadosDoVinculo(rhA, "estagio").expect(200);
      expect(r.body.tipoVinculo).toBe("estagio");
      expect(chavesDe(r.body.itens)).toContain("termo_compromisso_estagio");
      expect(chavesDe(r.body.itens)).not.toContain("carteira_trabalho");
      const semTipo = await esperadosDoVinculo(rhA).expect(200);
      expect(semTipo.body.tipoVinculo).toBeNull();
      expect(chavesDe(semTipo.body.itens)).toContain("carteira_trabalho");
      const invalido = await esperadosDoVinculo(rhA, "cooperado").expect(422);
      expect(invalido.body.erros).toEqual([
        { campo: "tipo", motivo: "invalido" },
      ]);
    });

    it("isolamento: outra empresa não vê a lista (404); papéis negados (403)", async () => {
      await esperadosDe(rhB, colaboradorA).expect(404);
      await esperadosDe(rhA, colaboradorB).expect(404);
      expect(
        (await esperadosDe(rhB, colaboradorB).expect(200)).body.tipoVinculo,
      ).toBe("clt");
      await esperadosDe(negados.get("gestor")!, colaboradorA).expect(403);
      await esperadosDoVinculo(negados.get("financeiro")!, "clt").expect(403);
    });
  });

  describe("tipos próprios da empresa", () => {
    it("RH cria: 201, entra na lista do vínculo escolhido, no grupo e com a exigência; trilha sem nome", async () => {
      const id = await criarTipo(rhA, {
        nome: "Certificado de NR-35 sintético",
        grupo: "empresa",
        vinculos: ["clt"],
        obrigatorio: true,
      });
      const lista = await esperadosDe(rhA, colaboradorA).expect(200);
      const item = lista.body.itens.find(
        (i: { tipoPersonalizadoId: string | null }) =>
          i.tipoPersonalizadoId === id,
      );
      expect(item).toMatchObject({
        chave: `personalizado:${id}`,
        categoria: "personalizado",
        rotulo: "Certificado de NR-35 sintético",
        grupo: "empresa",
        exigencia: "obrigatorio",
        dica: "Válido por 2 anos.",
      });
      expect(
        await eventosDoTipo("pessoas.tipo_documento_personalizado.criado", id),
      ).toBe(1);
      const evento = await prisma.auditEvent.findFirstOrThrow({
        where: {
          resource: "tipo_documento_personalizado",
          resourceId: id,
        },
      });
      expect(JSON.stringify(evento)).not.toContain("NR-35");
    });

    it("não entra em vínculo que não foi escolhido", async () => {
      const id = await criarTipo(rhA, { vinculos: ["pj"] });
      await prisma.vinculoFuncional.updateMany({
        where: { colaboradorId: colaboradorA2 },
        data: { tipo: "clt" },
      });
      const clt = await esperadosDe(rhA, colaboradorA2).expect(200);
      expect(chavesDe(clt.body.itens)).not.toContain(`personalizado:${id}`);
      const pj = await esperadosDoVinculo(rhA, "pj").expect(200);
      expect(chavesDe(pj.body.itens)).toContain(`personalizado:${id}`);
    });

    it("DP edita (só os campos enviados) e arquiva; arquivado sai das listas e reativa", async () => {
      const id = await criarTipo(dpA, { obrigatorio: true });
      const editado = await patch(`${rotaTipos}/${id}`, dpA)
        .send({ obrigatorio: false, grupo: "se_tiver" })
        .expect(200);
      expect(editado.body).toMatchObject({
        obrigatorio: false,
        grupo: "se_tiver",
        orientacao: "Válido por 2 anos.",
        arquivado: false,
      });
      const lista = await esperadosDoVinculo(dpA, "clt").expect(200);
      expect(
        lista.body.itens.find(
          (i: { tipoPersonalizadoId: string | null }) =>
            i.tipoPersonalizadoId === id,
        ).exigencia,
      ).toBe("se_aplicar");

      const arquivado = await post(`${rotaTipos}/${id}/arquivar`, dpA).expect(
        200,
      );
      expect(arquivado.body.arquivado).toBe(true);
      const semEle = await esperadosDoVinculo(dpA, "clt").expect(200);
      expect(chavesDe(semEle.body.itens)).not.toContain(`personalizado:${id}`);
      const ativos = await agent()
        .get(rotaTipos)
        .set("Cookie", dpA.cookie)
        .expect(200);
      expect(ativos.body.map((t: { id: string }) => t.id)).not.toContain(id);
      const todos = await agent()
        .get(`${rotaTipos}?incluirArquivados=true`)
        .set("Cookie", dpA.cookie)
        .expect(200);
      expect(todos.body.map((t: { id: string }) => t.id)).toContain(id);

      await post(`${rotaTipos}/${id}/reativar`, dpA).expect(200);
      const deVolta = await esperadosDoVinculo(dpA, "clt").expect(200);
      expect(chavesDe(deVolta.body.itens)).toContain(`personalizado:${id}`);
      for (const acao of ["alterado", "arquivado", "reativado"]) {
        expect(
          await eventosDoTipo(
            `pessoas.tipo_documento_personalizado.${acao}`,
            id,
          ),
        ).toBe(1);
      }
    });

    it("nome repetido entre os ativos: 409 nome/em_uso (sem diferenciar maiúsculas); arquivado libera o nome", async () => {
      const id = await criarTipo(rhA, { nome: "Laudo Sintético Único" });
      const repetido = await post(rotaTipos, rhA)
        .send({
          nome: "  laudo   sintético único ",
          grupo: "empresa",
          vinculos: ["clt"],
        })
        .expect(409);
      expect(repetido.body.erros).toEqual([
        { campo: "nome", motivo: "em_uso" },
      ]);
      await post(`${rotaTipos}/${id}/arquivar`, rhA).expect(200);
      await post(rotaTipos, rhA)
        .send({
          nome: "Laudo Sintético Único",
          grupo: "empresa",
          vinculos: ["clt"],
        })
        .expect(201);
      // Reativar o antigo agora colidiria com o novo.
      await post(`${rotaTipos}/${id}/reativar`, rhA).expect(409);
    });

    it.each([
      [{ nome: "" }, "nome", "obrigatorio"],
      [{ nome: "x".repeat(121) }, "nome", "invalido"],
      [{ orientacao: "x".repeat(201) }, "orientacao", "invalido"],
      [{ grupo: "qualquer" }, "grupo", "invalido"],
      [{ vinculos: [] }, "vinculos", "obrigatorio"],
      [{ vinculos: ["cooperado"] }, "vinculos", "invalido"],
      [{ obrigatorio: "sim" }, "obrigatorio", "invalido"],
    ])("corpo %p: 422 %s/%s", async (sobre, campo, motivoEsperado) => {
      const r = await post(rotaTipos, rhA)
        .send({
          nome: "Tipo sintético de validação",
          grupo: "empresa",
          vinculos: ["clt"],
          ...sobre,
        })
        .expect(422);
      expect(r.body.erros).toEqual([{ campo, motivo: motivoEsperado }]);
    });

    it("master_tecnico com empresa ativa (acesso total, T221) lê e escreve nela; outra empresa e papéis negados", async () => {
      const id = await criarTipo(rhA);
      await post("/v1/auth/contexto/empresa", master)
        .send({ empresaId: empresaA })
        .expect(200);
      const lista = await agent()
        .get(rotaTipos)
        .set("Cookie", master.cookie)
        .expect(200);
      expect(lista.body.map((t: { id: string }) => t.id)).toContain(id);
      // T221 — acesso total: o master cria e arquiva tipos na empresa ativa.
      const doMaster = await post(rotaTipos, master)
        .send({ nome: "Tipo do master", grupo: "empresa", vinculos: ["clt"] })
        .expect(201);
      const daA = await agent()
        .get(rotaTipos)
        .set("Cookie", rhA.cookie)
        .expect(200);
      expect(daA.body.map((t: { id: string }) => t.id)).toContain(
        doMaster.body.id,
      );
      await post(`${rotaTipos}/${doMaster.body.id}/arquivar`, master).expect(
        200,
      );
      // Outra empresa: o tipo não existe para ela.
      await patch(`${rotaTipos}/${id}`, rhB)
        .send({ nome: "Outro" })
        .expect(404);
      await post(`${rotaTipos}/${id}/arquivar`, rhB).expect(404);
      const daB = await agent()
        .get(rotaTipos)
        .set("Cookie", rhB.cookie)
        .expect(200);
      expect(daB.body.map((t: { id: string }) => t.id)).not.toContain(id);
      expect(daB.body.map((t: { id: string }) => t.id)).not.toContain(
        doMaster.body.id,
      );
      for (const papel of ["gestor", "colaborador", "financeiro"]) {
        await agent()
          .get(rotaTipos)
          .set("Cookie", negados.get(papel)!.cookie)
          .expect(403);
      }
    });
  });

  describe("envio para tipo próprio (um ou vários arquivos)", () => {
    it("envia com o tipo próprio: o nome do tipo volta na lista, até para o master", async () => {
      const id = await criarTipo(rhA, {
        nome: "Carteira de vacinação sintética",
      });
      const r = await enviar(rhA, colaboradorA, pdf(), {
        categoria: "personalizado",
      })
        .set("x-evolli-documento-tipo-personalizado", id)
        .expect(201);
      expect(r.body).toMatchObject({
        categoria: "personalizado",
        tipoPersonalizadoId: id,
        nome: "Carteira de vacinação sintética",
        origem: "rh",
        revisao: { situacao: "aprovado", motivo: null },
      });
      await post("/v1/auth/contexto/empresa", master)
        .send({ empresaId: empresaA })
        .expect(200);
      const lista = await listar(master, colaboradorA).expect(200);
      expect(
        lista.body.find((d: { id: string }) => d.id === r.body.id).nome,
      ).toBe("Carteira de vacinação sintética");
    });

    it("tipo ausente, de outra empresa, arquivado ou fora de 'personalizado': 422", async () => {
      const arquivado = await criarTipo(rhA);
      await post(`${rotaTipos}/${arquivado}/arquivar`, rhA).expect(200);
      const daB = await criarTipo(rhB);
      const ativo = await criarTipo(rhA);
      for (const id of [
        undefined,
        "nao-e-uuid",
        randomUUID(),
        arquivado,
        daB,
      ]) {
        const req = enviar(rhA, colaboradorA, pdf(), {
          categoria: "personalizado",
        });
        if (id) req.set("x-evolli-documento-tipo-personalizado", id);
        const r = await req.expect(422);
        expect(r.body.codigo).toBe("documento_tipo_personalizado_indisponivel");
      }
      const fora = await enviar(rhA, colaboradorA, pdf(), { categoria: "cpf" })
        .set("x-evolli-documento-tipo-personalizado", ativo)
        .expect(422);
      expect(fora.body.codigo).toBe(
        "documento_tipo_personalizado_indisponivel",
      );
    });

    it("vários arquivos de uma vez: cada um passa pelas mesmas regras (formato e antivírus) e é registrado à parte", async () => {
      const antes = await prisma.documentoColaborador.count({
        where: { colaboradorId: colaboradorA2, removidoEm: null },
      });
      const lote = [
        { categoria: "rg", corpo: pdf() },
        { categoria: "cpf", corpo: png(), tipo: "image/png", extensao: "png" },
        { categoria: "comprovante_endereco", corpo: Buffer.from("texto") },
      ];
      const respostas = [];
      for (const item of lote) {
        respostas.push(
          await enviar(rhA, colaboradorA2, item.corpo, {
            categoria: item.categoria,
            tipo: item.tipo ?? "application/pdf",
            extensao: item.extensao ?? "pdf",
            chave: randomUUID(),
          }),
        );
      }
      expect(respostas.map((r) => r.status)).toEqual([201, 201, 422]);
      expect(respostas[2]!.body.codigo).toBe("documento_formato_invalido");
      expect(
        await prisma.documentoColaborador.count({
          where: { colaboradorId: colaboradorA2, removidoEm: null },
        }),
      ).toBe(antes + 2);
      // O antivírus responde por arquivo: um reprovado não derruba os outros.
      const reprovado = await enviar(
        rhA,
        colaboradorA2,
        pdf(ASSINATURA_DE_TESTE_ANTIVIRUS),
        {
          categoria: "titulo_eleitor",
        },
      ).expect(201);
      expect(reprovado.body.estado).toBe("reprovado");
    });
  });

  describe("revisão do documento", () => {
    // Uma categoria por chamada: o limite é de 5 por categoria.
    const categorias = [
      "foto_3x4",
      "titulo_eleitor",
      "comprovante_escolaridade",
      "reservista",
      "vacinacao_filhos",
      "declaracao_vale_transporte",
      "certidao_nascimento_filhos",
      "exame_admissional",
      "inscricao_municipal",
    ];
    let proxima = 0;
    async function aguardando(): Promise<string> {
      const categoria = categorias[proxima++ % categorias.length]!;
      const r = await enviar(rhA, colaboradorA, pdf(), { categoria }).expect(
        201,
      );
      await comoSeViesseDoPortal(r.body.id);
      return r.body.id as string;
    }

    it("o que vem do portal aparece aguardando revisão, com a origem", async () => {
      const id = await aguardando();
      const lista = await listar(rhA, colaboradorA).expect(200);
      expect(lista.body.find((d: { id: string }) => d.id === id)).toMatchObject(
        {
          origem: "portal",
          revisao: {
            situacao: "aguardando_revisao",
            motivo: null,
            revisadoEm: null,
          },
        },
      );
    });

    it("aprovar: aprovado, com data e trilha", async () => {
      const id = await aguardando();
      const r = await revisar(rhA, colaboradorA, id, {
        decisao: "aprovar",
      }).expect(200);
      expect(r.body.revisao).toMatchObject({
        situacao: "aprovado",
        motivo: null,
        revisadoEm: expect.any(String),
      });
      const versao = await prisma.versaoDocumentoColaborador.findFirstOrThrow({
        where: { documentoId: id },
      });
      expect(versao.revisadoPorId).not.toBeNull();
      expect(
        await eventos("pessoas.documento_colaborador.revisao_aprovada", id),
      ).toBe(1);
    });

    it("reprovar com motivo: reprovado, motivo guardado (fora da trilha)", async () => {
      const id = await aguardando();
      const r = await revisar(dpA, colaboradorA, id, {
        decisao: "reprovar",
        motivo: "Imagem ilegível sintética.",
      }).expect(200);
      expect(r.body.revisao).toMatchObject({
        situacao: "reprovado",
        motivo: "Imagem ilegível sintética.",
      });
      expect(
        await eventos("pessoas.documento_colaborador.revisao_reprovada", id),
      ).toBe(1);
      const evento = await prisma.auditEvent.findFirstOrThrow({
        where: {
          action: "pessoas_documento_colaborador_revisao_reprovada" as never,
          resourceId: id,
        },
      });
      expect(JSON.stringify(evento)).not.toContain("ilegível");
      // T221 — acesso total: o master vê o mesmo que o RH (situação e motivo).
      await post("/v1/auth/contexto/empresa", master)
        .send({ empresaId: empresaA })
        .expect(200);
      const lista = await listar(master, colaboradorA).expect(200);
      expect(
        lista.body.find((d: { id: string }) => d.id === id).revisao,
      ).toMatchObject({
        situacao: "reprovado",
        motivo: "Imagem ilegível sintética.",
      });
    });

    it("pedir correção com motivo: correção pedida", async () => {
      const id = await aguardando();
      const r = await revisar(rhA, colaboradorA, id, {
        decisao: "pedir_correcao",
        motivo: "Falta o verso.",
      }).expect(200);
      expect(r.body.revisao.situacao).toBe("correcao_pedida");
      expect(
        await eventos("pessoas.documento_colaborador.correcao_pedida", id),
      ).toBe(1);
    });

    it("sem motivo, decisão inválida ou já revisado: 422 com o código", async () => {
      const id = await aguardando();
      for (const [corpo, codigo] of [
        [{ decisao: "reprovar" }, "documento_revisao_motivo_obrigatorio"],
        [
          { decisao: "pedir_correcao", motivo: "   " },
          "documento_revisao_motivo_obrigatorio",
        ],
        [
          { decisao: "reprovar", motivo: "x".repeat(501) },
          "documento_revisao_motivo_invalido",
        ],
        [{ decisao: "apagar" }, "documento_revisao_decisao_invalida"],
      ] as const) {
        const r = await revisar(rhA, colaboradorA, id, corpo).expect(422);
        expect(r.body.codigo).toBe(codigo);
      }
      await revisar(rhA, colaboradorA, id, { decisao: "aprovar" }).expect(200);
      const de_novo = await revisar(rhA, colaboradorA, id, {
        decisao: "reprovar",
        motivo: "Tarde demais.",
      }).expect(422);
      expect(de_novo.body.codigo).toBe("documento_revisao_indisponivel");
      // O enviado pelo RH já nasce aprovado: não há o que revisar.
      const doRh = await enviar(rhA, colaboradorA, pdf(), {
        categoria: "historico_escolar",
      }).expect(201);
      const r = await revisar(rhA, colaboradorA, doRh.body.id, {
        decisao: "aprovar",
      }).expect(422);
      expect(r.body.codigo).toBe("documento_revisao_indisponivel");
    });

    it("aprovar exige o antivírus aprovado", async () => {
      const r = await enviar(
        rhA,
        colaboradorA,
        pdf(ASSINATURA_DE_TESTE_ANTIVIRUS),
        {
          categoria: "certidao_casamento",
        },
      ).expect(201);
      await comoSeViesseDoPortal(r.body.id);
      const recusa = await revisar(rhA, colaboradorA, r.body.id, {
        decisao: "aprovar",
      }).expect(422);
      expect(recusa.body.codigo).toBe("documento_revisao_sem_verificacao");
      await revisar(rhA, colaboradorA, r.body.id, {
        decisao: "reprovar",
        motivo: "Arquivo bloqueado.",
      }).expect(200);
    });

    it("trocar o arquivo (RH) cria versão nova já aprovada", async () => {
      const id = await aguardando();
      const r = await trocar(rhA, colaboradorA, id, pdf()).expect(201);
      expect(r.body.origem).toBe("rh");
      expect(r.body.revisao.situacao).toBe("aprovado");
    });

    it("outra empresa e papéis negados não revisam; o master revisa (T221)", async () => {
      const id = await aguardando();
      await revisar(rhB, colaboradorA, id, { decisao: "aprovar" }).expect(404);
      await revisar(negados.get("gestor")!, colaboradorA, id, {
        decisao: "aprovar",
      }).expect(403);
      const versao = await prisma.versaoDocumentoColaborador.findFirstOrThrow({
        where: { documentoId: id },
      });
      expect(versao.revisao).toBe("aguardando_revisao");
      await post("/v1/auth/contexto/empresa", master)
        .send({ empresaId: empresaA })
        .expect(200);
      await revisar(master, colaboradorA, id, { decisao: "aprovar" }).expect(
        200,
      );
      const revisada = await prisma.versaoDocumentoColaborador.findFirstOrThrow(
        {
          where: { documentoId: id },
        },
      );
      expect(revisada.revisao).toBe("aprovado");
    });

    it("o banco recusa reprovar sem motivo e 'personalizado' sem tipo", async () => {
      const id = await aguardando();
      await expect(
        prisma.versaoDocumentoColaborador.updateMany({
          where: { documentoId: id },
          data: { revisao: "reprovado", motivoRevisao: null },
        }),
      ).rejects.toThrow();
      await expect(
        prisma.documentoColaborador.updateMany({
          where: { id },
          data: { categoria: "personalizado" },
        }),
      ).rejects.toThrow();
    });
  });

  describe("T217 (R1-06) — opções do tipo próprio", () => {
    const enviarAoTipo = (
      colaboradorId: string,
      tipoId: string,
      corpo: Buffer,
      opcoes: { tipo?: string; extensao?: string; lado?: string } = {},
    ) => {
      const req = enviar(rhA, colaboradorId, corpo, {
        categoria: "personalizado",
        ...(opcoes.tipo ? { tipo: opcoes.tipo } : {}),
        ...(opcoes.extensao ? { extensao: opcoes.extensao } : {}),
      }).set("x-evolli-documento-tipo-personalizado", tipoId);
      if (opcoes.lado) req.set("x-evolli-documento-lado", opcoes.lado);
      return req;
    };
    const responderTexto = (
      cred: Credencial,
      colaboradorId: string,
      corpo: Record<string, unknown>,
    ) => post(`${rota(colaboradorId)}/texto`, cred).send(corpo);

    it("cria com resposta, formatos e frente e verso; sem informar, arquivo PDF/JPG/PNG", async () => {
      const padrao = await criarTipo(rhA);
      const lista = await get(rotaTipos, rhA).expect(200);
      expect(
        lista.body.find((t: { id: string }) => t.id === padrao),
      ).toMatchObject({
        resposta: "arquivo",
        formatos: ["pdf", "jpg", "png"],
        frenteVerso: false,
        modelo: null,
      });
      const id = await criarTipo(rhA, {
        formatos: ["png"],
        frenteVerso: true,
      });
      const esperado = (
        await esperadosDe(rhA, colaboradorA).expect(200)
      ).body.itens.find(
        (i: { tipoPersonalizadoId: string | null }) =>
          i.tipoPersonalizadoId === id,
      );
      expect(esperado).toMatchObject({
        resposta: "arquivo",
        formatos: ["png"],
        frenteVerso: true,
        temModelo: false,
      });
      const ruim = await post(rotaTipos, rhA)
        .send({
          nome: "Sem formato",
          grupo: "empresa",
          vinculos: ["clt"],
          formatos: [],
        })
        .expect(422);
      expect(ruim.body.erros).toEqual([
        { campo: "formatos", motivo: "obrigatorio" },
      ]);
    });

    it("arquivo fora dos formatos do tipo: 422 documento_formato_nao_aceito_no_tipo", async () => {
      const id = await criarTipo(rhA, { formatos: ["png"] });
      const r = await enviarAoTipo(colaboradorA, id, pdf()).expect(422);
      expect(r.body.codigo).toBe("documento_formato_nao_aceito_no_tipo");
      await enviarAoTipo(colaboradorA, id, png(), {
        tipo: "image/png",
        extensao: "png",
      }).expect(201);
    });

    it("frente e verso: um documento por lado; sem lado é 422; o mesmo lado de novo é 409", async () => {
      const id = await criarTipo(rhA, { frenteVerso: true });
      const sem = await enviarAoTipo(colaboradorA, id, pdf()).expect(422);
      expect(sem.body.codigo).toBe("documento_lado_obrigatorio");
      const frente = await enviarAoTipo(colaboradorA, id, pdf(), {
        lado: "frente",
      }).expect(201);
      expect(frente.body.lado).toBe("frente");
      const verso = await enviarAoTipo(colaboradorA, id, pdf(), {
        lado: "verso",
      }).expect(201);
      expect(verso.body.lado).toBe("verso");
      const deNovo = await enviarAoTipo(colaboradorA, id, pdf(), {
        lado: "frente",
      }).expect(409);
      expect(deNovo.body.documentoId).toBe(frente.body.id);
      // Fora do tipo com frente e verso, o lado não é aceito.
      const outro = await criarTipo(rhA);
      const r = await enviarAoTipo(colaboradorA, outro, pdf(), {
        lado: "frente",
      }).expect(422);
      expect(r.body.codigo).toBe("documento_lado_invalido");
    });

    it("texto: guarda o valor (sem arquivo), a segunda resposta é versão nova; arquivo é recusado", async () => {
      const id = await criarTipo(rhA, {
        nome: "Número do cartão do SUS sintético",
        resposta: "texto",
      });
      const arquivo = await enviarAoTipo(colaboradorA, id, pdf()).expect(422);
      expect(arquivo.body.codigo).toBe("documento_tipo_pede_texto");
      const vazio = await responderTexto(rhA, colaboradorA, {
        tipoPersonalizadoId: id,
        valor: "   ",
      }).expect(422);
      expect(vazio.body.codigo).toBe("documento_valor_obrigatorio");
      const primeiro = await responderTexto(rhA, colaboradorA, {
        tipoPersonalizadoId: id,
        valor: " 898 0000 0000 0001 ",
      }).expect(201);
      expect(primeiro.body).toMatchObject({
        resposta: "texto",
        valor: "898 0000 0000 0001",
        formato: null,
        tamanhoBytes: null,
        versao: 1,
        estado: "aprovado",
      });
      const segundo = await responderTexto(rhA, colaboradorA, {
        tipoPersonalizadoId: id,
        valor: "898 0000 0000 0002",
      }).expect(200);
      expect(segundo.body.id).toBe(primeiro.body.id);
      expect(segundo.body.versao).toBe(2);
      // Sem arquivo para baixar; o valor não vai à trilha. T221 — o master
      // (acesso total) vê o mesmo que o RH.
      await baixar(rhA, colaboradorA, primeiro.body.id).expect(422);
      const eventos = await prisma.auditEvent.findMany({
        where: { resourceId: primeiro.body.id },
      });
      expect(JSON.stringify(eventos)).not.toContain("898 0000");
      await post("/v1/auth/contexto/empresa", master)
        .send({ empresaId: empresaA })
        .expect(200);
      const doMaster = await listar(master, colaboradorA).expect(200);
      expect(
        doMaster.body.find((d: { id: string }) => d.id === primeiro.body.id)
          .valor,
      ).toBe("898 0000 0000 0002");
      // Tipo de arquivo não recebe texto.
      const deArquivo = await criarTipo(rhA);
      const r = await responderTexto(rhA, colaboradorA, {
        tipoPersonalizadoId: deArquivo,
        valor: "123",
      }).expect(422);
      expect(r.body.codigo).toBe("documento_tipo_pede_arquivo");
      // T221 — o master (acesso total) também responde: nova versão.
      const doMasterTexto = await responderTexto(master, colaboradorA, {
        tipoPersonalizadoId: id,
        valor: "898 0000 0000 0003",
      }).expect(200);
      expect(doMasterTexto.body.versao).toBe(3);
    });

    it("arquivo-modelo: PDF aprovado é guardado e baixado; imagem e reprovado são recusados; remover tira", async () => {
      const id = await criarTipo(rhA);
      const rotaModelo = `${rotaTipos}/${id}/modelo`;
      const enviarModelo = (
        corpo: Buffer,
        tipo = "application/pdf",
        ext = "pdf",
      ) =>
        post(rotaModelo, rhA)
          .set("Content-Type", "application/octet-stream")
          .set("x-evolli-documento-tipo", tipo)
          .set("x-evolli-documento-extensao", ext)
          .set(
            "x-evolli-documento-arquivo",
            encodeURIComponent("Formulário.pdf"),
          )
          .send(corpo);
      const imagem = await enviarModelo(png(), "image/png", "png").expect(422);
      expect(imagem.body.codigo).toBe("documento_modelo_formato_invalido");
      const reprovado = await enviarModelo(
        pdf(ASSINATURA_DE_TESTE_ANTIVIRUS),
      ).expect(422);
      expect(reprovado.body.codigo).toBe(
        "documento_modelo_reprovado_antivirus",
      );
      // T237 — sem antivírus configurado: o modelo passa sem verificação.
      verificador.naoConfigurado = true;
      await enviarModelo(pdf("sem antivirus")).expect(200);
      verificador.naoConfigurado = false;
      const corpo = pdf("modelo");
      const ok = await enviarModelo(corpo).expect(200);
      expect(ok.body.modelo).toMatchObject({
        nomeArquivo: "Formulário.pdf",
        formato: "pdf",
        tamanhoBytes: corpo.length,
      });
      const gravado = await prisma.tipoDocumentoPersonalizado.findUniqueOrThrow(
        {
          where: { id },
        },
      );
      expect(gravado.modeloChave).toMatch(
        /^v1\/empresas\/[0-9a-f-]{36}\/tipos-documento\/[0-9a-f-]{36}\/modelo\/[0-9a-f-]{36}$/,
      );
      const baixado = await get(rotaModelo, dpA)
        .buffer(true)
        .parse((res, cb) => {
          const partes: Buffer[] = [];
          res.on("data", (c: Buffer) => partes.push(c));
          res.on("end", () => cb(null, Buffer.concat(partes)));
        })
        .expect(200);
      expect(baixado.body).toEqual(corpo);
      expect(baixado.headers["cache-control"]).toBe("private, no-store");
      // R2-08 — baixa com o nome original (o neutro fica de reserva).
      expect(baixado.headers["content-disposition"]).toBe(
        "attachment; filename=\"modelo.pdf\"; filename*=UTF-8''Formul%C3%A1rio.pdf",
      );
      const item = (
        await esperadosDe(rhA, colaboradorA).expect(200)
      ).body.itens.find(
        (i: { tipoPersonalizadoId: string | null }) =>
          i.tipoPersonalizadoId === id,
      );
      expect(item.temModelo).toBe(true);
      // Outra empresa não vê; o master não envia.
      await get(rotaModelo, rhB).expect(404);
      const removido = await del(rotaModelo, rhA).expect(200);
      expect(removido.body.modelo).toBeNull();
      expect(armazenamento.objetos.has(gravado.modeloChave!)).toBe(false);
      await get(rotaModelo, rhA).expect(422);
    });

    it("virar texto tira o modelo e os lados", async () => {
      const id = await criarTipo(rhA, { frenteVerso: true });
      await post(`${rotaTipos}/${id}/modelo`, rhA)
        .set("Content-Type", "application/octet-stream")
        .set("x-evolli-documento-tipo", "application/pdf")
        .set("x-evolli-documento-extensao", "pdf")
        .send(pdf())
        .expect(200);
      const r = await patch(`${rotaTipos}/${id}`, rhA)
        .send({ resposta: "texto" })
        .expect(200);
      expect(r.body).toMatchObject({
        resposta: "texto",
        frenteVerso: false,
        modelo: null,
      });
    });
  });
});
