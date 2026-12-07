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
import sharp from "sharp";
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
 * T231 — Recrutamento (fatia 2): indicadores e planilha da vaga, página de
 * carreiras editável (endereço único, imagens regravadas, vagas ocultas),
 * importação e cadastro pelo RH (sem CPF obrigatório), planilha do banco e
 * pesquisa enviada ao candidato (CPF, tentativas, uma resposta). PostgreSQL
 * real e efêmero (Testcontainers). **Dados sintéticos** (`example.test`,
 * CPFs de exemplo).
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

describe("T231 — Recrutamento, fatia 2 (e2e)", () => {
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
      "master.recrut2@example.test",
      "master_tecnico",
      null,
    );
    const empresa = async (codigo: string) =>
      (
        await post("/v1/empresas", master)
          .send({ codigo, nome: `Empresa ${codigo}` })
          .expect(201)
      ).body.id as string;
    empresaA = await empresa("RFA");
    const empresaB = await empresa("RFB");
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
    rhA = await criarUsuario("rh.rfa@example.test", "rh", empresaA);
    dpA = await criarUsuario("dp.rfa@example.test", "dp", empresaA);
    rhB = await criarUsuario("rh.rfb@example.test", "rh", empresaB);
    gestorA = await criarDireto("gestor.rfa@example.test", "gestor", empresaA);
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

  // ------------------------------------------------------- utilidades

  const PNG = (largura: number, altura: number) =>
    sharp({
      create: {
        width: largura,
        height: altura,
        channels: 4,
        background: "#336699",
      },
    })
      .png()
      .toBuffer();

  const importar = (
    c: Credencial,
    dados: Record<string, unknown>,
    vagaId: string | null = null,
    bytes: Buffer = PDF,
  ) =>
    post(`${R}/banco/importacao${vagaId ? `?vagaId=${vagaId}` : ""}`, c)
      .set("Content-Type", "application/octet-stream")
      .set(
        "x-evolli-importacao-dados",
        encodeURIComponent(JSON.stringify(dados)),
      )
      .set("x-evolli-arquivo-tipo", "application/pdf")
      .set("x-evolli-arquivo-extensao", "pdf")
      .set("x-evolli-arquivo-nome", encodeURIComponent("curriculo.pdf"))
      .send(bytes);

  let importada = 0;
  function pessoaDoRh(extra: Record<string, unknown> = {}) {
    importada += 1;
    return {
      nome: `Importada${importada}`,
      email: `importada.${importada}@example.test`,
      consentimento: true,
      ...extra,
    };
  }

  let pesquisas = 0;
  async function pesquisaNoBanco(
    empresaId: string,
    extra: Record<string, unknown> = {},
  ) {
    pesquisas += 1;
    const autor = await prisma.accessUser.findFirstOrThrow({
      where: { email: "rh.rfa@example.test" },
    });
    return prisma.pesquisa.create({
      data: {
        empresaId,
        nome: `Pesquisa sintética ${pesquisas}`,
        modelo: "personalizada",
        identificacao: "identificada",
        status: "ativa",
        token: `tokenSinteticoDaPesquisa${pesquisas}`,
        publicadaEm: new Date(),
        criadaPorId: autor.id,
        secoes: [
          {
            id: "s1",
            titulo: null,
            descricao: null,
            perguntas: [
              {
                id: "p1",
                tipo: "sim_nao",
                texto: "Você tem disponibilidade imediata?",
                descricao: null,
                obrigatoria: true,
                config: {},
                condicao: null,
              },
            ],
          },
        ],
        ...extra,
      },
    });
  }

  async function tokenDoConvite(envioId: string): Promise<string> {
    const e = await prisma.emailEnvio.findFirstOrThrow({
      where: { origem: "recrutamento_pesquisa", origemId: envioId },
    });
    const achado = /#\/pesquisa-candidato\/([A-Za-z0-9_-]+)/.exec(
      e.texto ?? "",
    );
    return achado![1]!;
  }

  async function enviarPesquisa(vagaId: string, candidaturaId: string) {
    const p = await pesquisaNoBanco(empresaA);
    await post(`${R}/vagas/${vagaId}/pesquisas`, rhA)
      .send({ candidaturaIds: [candidaturaId], pesquisaId: p.id })
      .expect(200);
    const envio = await prisma.candidaturaPesquisa.findFirstOrThrow({
      where: { candidaturaId, pesquisaId: p.id },
    });
    return { p, envio, token: await tokenDoConvite(envio.id) };
  }

  // ------------------------------------------------------------ casos

  describe("permissões (D-43)", () => {
    it("DP e gestor, 403; sem CSRF, 403; outra empresa, 404", async () => {
      const v = await criarVagaPublicada();
      for (const rota of [
        `${R}/vagas/${v.id}/indicadores`,
        `${R}/vagas/${v.id}/exportacao`,
        `${R}/carreiras`,
        `${R}/banco/exportacao`,
        `${R}/pesquisas-disponiveis`,
      ]) {
        await get(rota, dpA).expect(403);
        await get(rota, gestorA).expect(403);
      }
      await agent()
        .post(`${R}/banco/pessoas`)
        .set("Cookie", rhA.cookie)
        .send(pessoaDoRh())
        .expect(403);
      await get(`${R}/vagas/${v.id}/indicadores`, rhB).expect(404);
      await get(`${R}/vagas/${v.id}/exportacao`, rhB).expect(404);
    });
  });

  describe("indicadores e planilha da vaga (R-18, D-26..D-28)", () => {
    it("funil, taxa e reprovações; rascunho, 409", async () => {
      const v = await criarVagaPublicada();
      const a = await candidatar(v.codigo);
      const b = await candidatar(v.codigo);
      await candidatar(v.codigo);
      await post(`${R}/candidaturas/mover`, rhA)
        .send({ ids: [a.id], etapa: "triagem" })
        .expect(200);
      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({
          ids: [b.id],
          motivo: { codigo: "vaga_cancelada" },
          avisar: true,
        })
        .expect(200);
      const r = await get(
        `${R}/vagas/${v.id}/indicadores?periodo=30`,
        rhA,
      ).expect(200);
      expect(r.body.total).toBe(3);
      expect(r.body.poucos).toBe(false);
      // T232 — taxa sobre os candidatos; "Triar agora" com quem está em
      // Inscritos; a série diária do período.
      expect(r.body.aprovados).toBe(0);
      expect(r.body.taxaAprovacao).toBe(0);
      expect(r.body.paraTriar.total).toBe(1);
      expect(Array.isArray(r.body.porDia)).toBe(true);
      const funil = await get(`${R}/vagas/${v.id}/candidaturas`, rhA).expect(
        200,
      );
      expect(funil.body.candidaturas[0]).toHaveProperty("cargoDesejado");
      expect(r.body.reprovacoes.total).toBe(1);
      // Em % das reprovações (a única foi avisada).
      expect(r.body.reprovacoes.retornoPorEmail).toBe(100);
      const inscritos = r.body.funil.find(
        (f: { etapa: string }) => f.etapa === "inscritos",
      );
      expect(inscritos.chegaram).toBe(3);
      expect(JSON.stringify(r.body)).not.toContain(a.dados.cpf);

      const rascunho = await post(`${R}/vagas`, rhA)
        .send({ titulo: "Rascunho sintético" })
        .expect(201);
      await get(`${R}/vagas/${rascunho.body.id}/indicadores`, rhA).expect(409);
    });

    it("planilha: sem CPF, CEP, bairro; trilha só com o id da vaga", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const r = await get(`${R}/vagas/${v.id}/exportacao`, rhA).expect(200);
      expect(r.body.candidatos).toHaveLength(1);
      const linha = r.body.candidatos[0];
      expect(linha).toMatchObject({
        email: c.dados.email,
        etapa: "inscritos",
        contratado: false,
      });
      for (const proibido of ["cpf", "cep", "bairro", "mensagem", "id"]) {
        expect(linha).not.toHaveProperty(proibido);
      }
      const trilha = await prisma.auditEvent.findMany({
        where: {
          action: "recrutamento_candidatos_exportados",
          resourceId: v.id,
        },
      });
      expect(trilha).toHaveLength(1);
      expect(JSON.stringify(trilha)).not.toContain(c.dados.email);
    });
  });

  describe("página de carreiras (R-21, D-29..D-35)", () => {
    it("endereço único entre empresas; o antigo continua levando à página", async () => {
      const v = await criarVagaPublicada();
      const atual = await get(`${R}/carreiras`, rhA).expect(200);
      expect(atual.body.pagina).not.toBeNull();
      const codigo = atual.body.pagina.codigo as string;
      const antigo = atual.body.pagina.slug as string;
      const base = {
        slug: "empresa-rfa-vagas",
        nomeNaPagina: "Empresa RFA",
        frase: "Venha trabalhar com a gente",
        apresentacao: "Texto de apresentação.",
        informacoes: ["Plano de saúde", "Horário flexível"],
        corMarca: "#1D4ED8",
        site: "https://example.test",
        // T232 — a quinta rede (sem https://, ganha o prefixo) e o e-mail.
        facebook: "facebook.com/empresa-rfa",
        contato: "vagas@example.test",
        ordemVagas: "cidade",
        bancoAberto: true,
        textoConvite: "Deixe seu currículo.",
        vagasOcultas: [v.id],
      };
      const salvo = await post(`${R}/carreiras/salvar`, rhA)
        .send(base)
        .expect(200);
      expect(salvo.body).toMatchObject({ alterou: true, slug: base.slug });
      const igual = await post(`${R}/carreiras/salvar`, rhA)
        .send(base)
        .expect(200);
      expect(igual.body.alterou).toBe(false);
      // T232 — "Editada em … por …": o nome de quem salvou, sem e-mail.
      const editada = await get(`${R}/carreiras`, rhA).expect(200);
      expect(editada.body.nomeEmpresa).toEqual(expect.any(String));
      expect(editada.body.pagina.atualizadoPorNome).toEqual(expect.any(String));
      expect(editada.body.pagina.atualizadoPorNome).not.toContain("@");

      const pelo = await agent().get(`${P}/enderecos/${antigo}`).expect(200);
      expect(pelo.body.codigo).toBe(codigo);
      await agent().get(`${P}/enderecos/${base.slug}`).expect(200);

      // Outra empresa não pega o endereço atual nem o antigo.
      await criarVagaPublicada(rhB);
      const livre = await get(
        `${R}/carreiras/endereco?slug=${antigo}`,
        rhB,
      ).expect(200);
      expect(livre.body).toMatchObject({ disponivel: false, motivo: "em_uso" });
      const paginaB = await get(`${R}/carreiras`, rhB).expect(200);
      const recusa = await post(`${R}/carreiras/salvar`, rhB)
        .send({ ...paginaB.body.pagina, slug: base.slug, vagasOcultas: [] })
        .expect(409);
      expect(recusa.body.codigo).toBe("endereco_em_uso");

      // A vaga oculta sai da lista pública; a página da vaga segue no ar.
      const pub = await agent().get(`${P}/carreiras/${codigo}`).expect(200);
      expect(
        pub.body.vagas.map((x: { codigo: string }) => x.codigo),
      ).not.toContain(v.codigo);
      expect(pub.body.pagina).toMatchObject({
        apresentacao: base.apresentacao,
        informacoes: base.informacoes,
        textoConvite: base.textoConvite,
        facebook: "https://facebook.com/empresa-rfa",
        contato: base.contato,
      });
      await agent().get(`${P}/vagas/${v.codigo}`).expect(200);
    });

    it("textos e links conferidos no servidor", async () => {
      await criarVagaPublicada();
      const atual = await get(`${R}/carreiras`, rhA).expect(200);
      const r = await post(`${R}/carreiras/salvar`, rhA)
        .send({
          ...atual.body.pagina,
          vagasOcultas: [],
          site: "javascript:alert(1)",
          corMarca: "azul",
          slug: "ab",
        })
        .expect(422);
      const campos = r.body.camposRecusados.map(
        (e: { campo: string }) => e.campo,
      );
      expect(campos).toEqual(
        expect.arrayContaining(["site", "corMarca", "slug"]),
      );
    });

    it("logo regravada em PNG e servida pelo código; SVG e imagem pequena, recusa", async () => {
      await criarVagaPublicada();
      const atual = await get(`${R}/carreiras`, rhA).expect(200);
      const codigo = atual.body.pagina.codigo as string;
      const enviar = (tipo: string, bytes: Buffer) =>
        post(`${R}/carreiras/imagem?tipo=${tipo}`, rhA)
          .set("Content-Type", "application/octet-stream")
          .send(bytes);
      await enviar("logo", await PNG(64, 64)).expect(200);
      const img = await agent()
        .get(`${P}/carreiras/${codigo}/imagem/logo`)
        .expect(200);
      expect(img.headers["content-type"]).toBe("image/png");
      expect(img.headers["x-content-type-options"]).toBe("nosniff");
      const svg = await enviar(
        "logo",
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      ).expect(422);
      expect(svg.body.codigo).toBe("imagem_invalida");
      const pequena = await enviar("capa", await PNG(100, 40)).expect(422);
      expect(pequena.body.codigo).toBe("imagem_pequena");
      await post(`${R}/carreiras/imagem/remover?tipo=logo`, rhA).expect(200);
      await agent().get(`${P}/carreiras/${codigo}/imagem/logo`).expect(404);
    });
  });

  describe("importação e cadastro pelo RH (R-26, D-36..D-39)", () => {
    it("conferência do lote: pronto, já no banco e com problema", async () => {
      const ja = pessoaDoRh();
      await post(`${R}/banco/pessoas`, rhA).send(ja).expect(201);
      const r = await post(`${R}/banco/importacao/conferir`, rhA)
        .send({
          itens: [
            pessoaDoRh(),
            { nome: "Xavier", email: ja.email },
            { nome: "" },
          ],
        })
        .expect(200);
      expect(r.body.itens.map((i: { situacao: string }) => i.situacao)).toEqual(
        ["pronto", "ja_no_banco", "com_problema"],
      );
    });

    it("para o banco: sem CPF; repetir não duplica; consentimento obrigatório", async () => {
      const d = pessoaDoRh();
      await importar(rhA, { ...d, consentimento: false }).expect(422);
      const r = await importar(rhA, d).expect(201);
      expect(r.body).toMatchObject({ jaNoBanco: false, candidaturaId: null });
      const t = await prisma.talento.findUniqueOrThrow({
        where: { id: r.body.talentoId },
      });
      expect(t).toMatchObject({
        origem: "importado",
        cpf: null,
        telefone: null,
      });
      const deNovo = await importar(rhA, {
        ...d,
        email: d.email.toUpperCase(),
        cpf: cpfSintetico(7001),
      }).expect(201);
      expect(deNovo.body).toMatchObject({
        jaNoBanco: true,
        talentoId: r.body.talentoId,
      });
      // Só completou o que faltava.
      expect(
        (await prisma.talento.findUniqueOrThrow({ where: { id: t.id } })).cpf,
      ).toBe(cpfSintetico(7001));
      expect(
        await prisma.curriculoCandidato.count({ where: { talentoId: t.id } }),
      ).toBe(2);
      const lista = await get(`${R}/talentos?segmento=pelo_rh`, rhA).expect(
        200,
      );
      expect(lista.body.itens.map((i: { id: string }) => i.id)).toContain(t.id);
      expect(lista.body.resumo.peloRh).toBeGreaterThan(0);
      // T232 — R-24: o atalho "Importados", as contagens e as opções.
      const importados = await get(
        `${R}/talentos?segmento=importados`,
        rhA,
      ).expect(200);
      expect(importados.body.itens.map((i: { id: string }) => i.id)).toContain(
        t.id,
      );
      expect(importados.body.segmentos.importados).toBeGreaterThan(0);
      expect(importados.body.resumo.importados).toBeGreaterThan(0);
      expect(importados.body.facetas.origem.importado).toBeGreaterThan(0);
      expect(importados.body.itens[0]).toHaveProperty("atualizadoEm");
    });

    it("T232 — cadastrar pessoa com currículo entra como cadastrado pelo RH", async () => {
      const r = await importar(rhA, { ...pessoaDoRh(), manual: true }).expect(
        201,
      );
      const t = await prisma.talento.findUniqueOrThrow({
        where: { id: r.body.talentoId },
      });
      expect(t.origem).toBe("cadastrado_rh");
      const lista = await get(
        `${R}/talentos?origem=cadastrado_rh,importado&situacao=sem_vaga`,
        rhA,
      ).expect(200);
      expect(lista.body.itens.map((i: { id: string }) => i.id)).toContain(t.id);
    });

    it("antivírus reprova: nada gravado", async () => {
      const d = pessoaDoRh();
      await importar(rhA, d, null, PDF_COM_VIRUS).expect(422);
      expect(await prisma.talento.count({ where: { email: d.email } })).toBe(0);
    });

    it("para a vaga: entra em Inscritos com origem importação; vaga encerrada, 409", async () => {
      const v = await criarVagaPublicada();
      const r = await importar(rhA, pessoaDoRh(), v.id).expect(201);
      const c = await prisma.candidatura.findUniqueOrThrow({
        where: { id: r.body.candidaturaId },
      });
      expect(c).toMatchObject({
        etapa: "inscritos",
        origem: "importacao",
        cpf: null,
      });
      expect(await prisma.emailEnvio.count({ where: { origemId: c.id } })).toBe(
        0,
      );
      await post(`${R}/vagas/${v.id}/encerrar`, rhA).send({}).expect(200);
      const fechada = await importar(rhA, pessoaDoRh(), v.id).expect(409);
      expect(fechada.body.codigo).toBe("vaga_nao_aberta");
    });

    it("sem CPF, a contratação pede o CPF antes (cpf_ausente)", async () => {
      const v = await criarVagaPublicada();
      const r = await importar(rhA, pessoaDoRh(), v.id).expect(201);
      await post(`${R}/candidaturas/${r.body.candidaturaId}/aprovar`, rhA)
        .send({ demais: "deixar" })
        .expect(200);
      const colaboradorId = await admitir(empresaA, rhA, cpfSintetico(8001));
      const recusa = await post(
        `${R}/candidaturas/${r.body.candidaturaId}/contratacao`,
        rhA,
      )
        .send({ colaboradorId })
        .expect(409);
      expect(recusa.body.codigo).toBe("cpf_ausente");
    });

    it("planilha do banco: sem CPF e sem id; trilha só com a empresa", async () => {
      const cpf = cpfSintetico(7101);
      const d = pessoaDoRh({ cpf });
      await post(`${R}/banco/pessoas`, rhA).send(d).expect(201);
      const r = await get(`${R}/banco/exportacao`, rhA).expect(200);
      const linha = r.body.talentos.find(
        (t: { email: string }) => t.email === d.email,
      );
      expect(linha).toBeDefined();
      expect(linha).not.toHaveProperty("cpf");
      expect(linha).not.toHaveProperty("id");
      expect(JSON.stringify(r.body)).not.toContain(cpf);
      // T232 — R-24: a planilha segue a busca e os filtros da tela.
      const filtrada = await get(
        `${R}/banco/exportacao?busca=${encodeURIComponent(d.email)}&origem=cadastrado_rh`,
        rhA,
      ).expect(200);
      expect(filtrada.body.talentos).toHaveLength(1);
      expect(filtrada.body.talentos[0].candidaturas).toEqual([]);
      const nenhuma = await get(
        `${R}/banco/exportacao?busca=${encodeURIComponent(d.email)}&origem=importado`,
        rhA,
      ).expect(200);
      expect(nenhuma.body.talentos).toHaveLength(0);
      const trilha = await prisma.auditEvent.findMany({
        where: { action: "recrutamento_talentos_exportados" },
      });
      expect(trilha.length).toBeGreaterThan(0);
      expect(JSON.stringify(trilha)).not.toContain(d.email);
    });
  });

  describe("pesquisa ao candidato (R-17, D-41, D-42)", () => {
    it("envio único por pessoa; sem CPF fica de fora; confidencial não aparece", async () => {
      const v = await criarVagaPublicada();
      const p = await pesquisaNoBanco(empresaA);
      const conf = await pesquisaNoBanco(empresaA, {
        identificacao: "confidencial",
      });
      const disp = await get(`${R}/pesquisas-disponiveis`, rhA).expect(200);
      const ids = disp.body.map((x: { id: string }) => x.id);
      expect(ids).toContain(p.id);
      expect(ids).not.toContain(conf.id);
      await post(`${R}/vagas/${v.id}/pesquisas`, rhA)
        .send({ candidaturaIds: [], pesquisaId: p.id })
        .expect(422);

      const c = await candidatar(v.codigo);
      const semCpf = await importar(rhA, pessoaDoRh(), v.id).expect(201);
      const r = await post(`${R}/vagas/${v.id}/pesquisas`, rhA)
        .send({
          candidaturaIds: [c.id, semCpf.body.candidaturaId],
          pesquisaId: p.id,
        })
        .expect(200);
      expect(r.body).toMatchObject({ enviadas: 1, semCpf: 1, jaTinham: 0 });
      const deNovo = await post(`${R}/vagas/${v.id}/pesquisas`, rhA)
        .send({ candidaturaIds: [c.id], pesquisaId: p.id })
        .expect(200);
      expect(deNovo.body).toMatchObject({ enviadas: 0, jaTinham: 1 });
      expect(
        await prisma.emailEnvio.count({
          where: {
            origem: "recrutamento_pesquisa",
            destinatario: c.dados.email,
          },
        }),
      ).toBe(1);
      const recusa = await post(`${R}/vagas/${v.id}/pesquisas`, rhA)
        .send({ candidaturaIds: [c.id], pesquisaId: conf.id })
        .expect(409);
      expect(recusa.body.codigo).toBe("pesquisa_indisponivel");
    });

    it("link: CPF errado conta tentativas (5 → 429); uma resposta só; ficha mostra", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const { p, envio, token } = await enviarPesquisa(v.id, c.id);
      expect(envio.tokenHash).not.toBe(token);

      const aberta = await agent().get(`${P}/pesquisas/${token}`).expect(200);
      expect(aberta.body).toMatchObject({
        nome: p.nome,
        identificacao: "identificada",
      });
      expect(JSON.stringify(aberta.body)).not.toContain(c.dados.email);
      const nenhuma = await agent()
        .get(`${P}/pesquisas/codigoQueNaoExisteEmLugarNenhum`)
        .expect(200);
      expect(nenhuma.body.indisponivel).toBe("inexistente");

      const errado = cpfSintetico(9901);
      for (let i = 0; i < 5; i += 1) {
        await agent()
          .post(`${P}/pesquisas/${token}/identificar`)
          .send({ cpf: errado })
          .expect(401);
      }
      await agent()
        .post(`${P}/pesquisas/${token}/identificar`)
        .send({ cpf: c.dados.cpf })
        .expect(429);
      await prisma.candidaturaPesquisa.update({
        where: { id: envio.id },
        data: { tentativaEm: new Date(Date.now() - 16 * 60 * 1000) },
      });
      const ok = await agent()
        .post(`${P}/pesquisas/${token}/identificar`)
        .send({ cpf: c.dados.cpf })
        .expect(200);
      expect(ok.body.primeiroNome).toBe(c.dados.nome);
      const passe = ok.body.passe as string;

      await agent()
        .post(`${P}/pesquisas/${token}/respostas`)
        .send({
          passe: "outro",
          respostas: [{ perguntaId: "p1", valor: "sim" }],
        })
        .expect(401);
      await agent()
        .post(`${P}/pesquisas/${token}/respostas`)
        .send({ passe, respostas: [] })
        .expect(422);
      await agent()
        .post(`${P}/pesquisas/${token}/respostas`)
        .send({ passe, respostas: [{ perguntaId: "p1", valor: "sim" }] })
        .expect(200);
      await agent()
        .post(`${P}/pesquisas/${token}/respostas`)
        .send({ passe, respostas: [{ perguntaId: "p1", valor: "nao" }] })
        .expect(401);
      await agent()
        .post(`${P}/pesquisas/${token}/identificar`)
        .send({ cpf: c.dados.cpf })
        .expect(409);

      const ficha = await get(
        `${R}/candidaturas/${c.id}/pesquisas`,
        rhA,
      ).expect(200);
      expect(ficha.body).toHaveLength(1);
      expect(ficha.body[0]).toMatchObject({ pesquisaId: p.id });
      expect(ficha.body[0].respondidaEm).not.toBeNull();
      expect(ficha.body[0].valores).toEqual([
        { perguntaId: "p1", valor: "sim" },
      ]);
      // Fora dos resultados dos colaboradores.
      expect(
        await prisma.pesquisaResposta.count({ where: { pesquisaId: p.id } }),
      ).toBe(0);
      const eventos = await prisma.candidaturaEvento.findMany({
        where: { candidaturaId: c.id },
        select: { tipo: true },
      });
      expect(eventos.map((e) => e.tipo)).toEqual(
        expect.arrayContaining(["pesquisa_enviada", "pesquisa_respondida"]),
      );
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: envio.id },
      });
      expect(trilha.map((t) => t.action)).toEqual(
        expect.arrayContaining([
          "recrutamento_pesquisa_enviada",
          "recrutamento_pesquisa_respondida",
        ]),
      );
      expect(JSON.stringify(trilha)).not.toContain(c.dados.cpf);
    });

    it("pesquisa pausada depois do envio: o link avisa e não aceita", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const { p, token } = await enviarPesquisa(v.id, c.id);
      await prisma.pesquisa.update({
        where: { id: p.id },
        data: { status: "pausada" },
      });
      const aberta = await agent().get(`${P}/pesquisas/${token}`).expect(200);
      expect(aberta.body.indisponivel).toBe("pausada");
      await agent()
        .post(`${P}/pesquisas/${token}/identificar`)
        .send({ cpf: c.dados.cpf })
        .expect(410);
    });

    it("limpeza de 90 dias leva também os convites de pesquisa", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const { envio } = await enviarPesquisa(v.id, c.id);
      await prisma.talento.update({
        where: { id: c.talentoId },
        data: { excluidoEm: new Date(Date.now() - 91 * 86_400_000) },
      });
      await app.get(TalentosService).limpar(new Date());
      expect(
        await prisma.emailEnvio.count({ where: { origemId: envio.id } }),
      ).toBe(0);
      expect(
        await prisma.candidaturaPesquisa.count({ where: { id: envio.id } }),
      ).toBe(0);
    });
  });

  // T232 — ficha do candidato: roteiro próprio, documentos, edição de
  // anotação e o e-mail de retorno enviado depois da reprovação.
  describe("ficha do candidato (T232)", () => {
    const anexar = (
      c: Credencial,
      candidaturaId: string,
      tipo: string,
      rotulo = "",
      bytes: Buffer = PDF,
    ) =>
      post(
        `${R}/candidaturas/${candidaturaId}/documentos?tipo=${tipo}&rotulo=${encodeURIComponent(rotulo)}`,
        c,
      )
        .set("Content-Type", "application/octet-stream")
        .set("x-evolli-arquivo-tipo", "application/pdf")
        .set("x-evolli-arquivo-extensao", "pdf")
        .set("x-evolli-arquivo-nome", encodeURIComponent("carta.pdf"))
        .send(bytes);

    it("roteiro: cria, edita, anota, apaga e traz de volta; outra empresa não vê", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const criada = await post(`${R}/candidaturas/${c.id}/roteiro`, rhA)
        .send({
          bloco: "pontos",
          pergunta: "Como você organiza a semana?",
          verifica: "Organização",
          bomSinal: ["Usa agenda"],
          alerta: [],
        })
        .expect(201);
      const id = criada.body.id as string;
      await post(`${R}/candidaturas/${c.id}/roteiro`, rhA)
        .send({ bloco: "nenhum", pergunta: "Oi" })
        .expect(422);
      await post(`${R}/roteiro/${id}`, rhA)
        .send({ bloco: "fit", pergunta: "Como você organiza o mês?" })
        .expect(200);
      await post(`${R}/roteiro/${id}/anotacao`, rhA)
        .send({ texto: "Respondeu com exemplos." })
        .expect(200);
      const lista = await get(`${R}/candidaturas/${c.id}/roteiro`, rhA).expect(
        200,
      );
      expect(lista.body).toEqual([
        expect.objectContaining({
          id,
          bloco: "fit",
          pergunta: "Como você organiza o mês?",
          anotacao: "Respondeu com exemplos.",
        }),
      ]);
      await post(`${R}/roteiro/${id}/arquivar`, rhA).expect(200);
      expect(
        (await get(`${R}/candidaturas/${c.id}/roteiro`, rhA).expect(200)).body,
      ).toEqual([]);
      await post(`${R}/roteiro/${id}/restaurar`, rhA).expect(200);
      expect(
        (await get(`${R}/candidaturas/${c.id}/roteiro`, rhA).expect(200)).body,
      ).toHaveLength(1);
      await get(`${R}/candidaturas/${c.id}/roteiro`, rhB).expect(404);
      await post(`${R}/roteiro/${id}/arquivar`, rhB).expect(404);
      await post(`${R}/candidaturas/${c.id}/roteiro`, gestorA)
        .send({ bloco: "pontos", pergunta: "Pergunta do gestor?" })
        .expect(403);
      const trilha = await prisma.auditEvent.findMany({
        where: { resourceId: id },
      });
      expect(JSON.stringify(trilha)).not.toContain("organiza");
    });

    it("documentos: anexa da lista e 'outro', baixa com trilha; vírus é recusado", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const doc = await anexar(rhA, c.id, "identidade").expect(201);
      expect(doc.body).toEqual(
        expect.objectContaining({
          situacao: "aprovado",
          rotulo: "Documento de identidade",
        }),
      );
      await anexar(rhA, c.id, "outro", "Carta de recomendação").expect(201);
      await anexar(rhA, c.id, "outro", "A").expect(422);
      await anexar(rhA, c.id, "curriculo").expect(422);
      await anexar(rhA, c.id, "cpf", "", PDF_COM_VIRUS).expect(422);
      const lista = await get(
        `${R}/candidaturas/${c.id}/documentos`,
        rhA,
      ).expect(200);
      expect(lista.body.map((d: { rotulo: string }) => d.rotulo)).toEqual([
        "Carta de recomendação",
        "Documento de identidade",
      ]);
      const arquivo = await get(
        `${R}/documentos/${doc.body.id}/arquivo`,
        rhA,
      ).expect(200);
      expect(arquivo.headers["content-disposition"]).toMatch(/^attachment/);
      await get(`${R}/documentos/${doc.body.id}/arquivo`, rhB).expect(404);
      expect(
        await prisma.auditEvent.count({
          where: {
            resourceId: doc.body.id,
            action: "recrutamento_documento_baixado",
          },
        }),
      ).toBe(1);
    });

    it("limpeza de 90 dias apaga os documentos do armazenamento", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const doc = await anexar(rhA, c.id, "foto_3x4").expect(201);
      const { chave } = await prisma.candidaturaDocumento.findUniqueOrThrow({
        where: { id: doc.body.id },
      });
      await prisma.talento.update({
        where: { id: c.talentoId },
        data: { excluidoEm: new Date(Date.now() - 91 * 86_400_000) },
      });
      await app.get(TalentosService).limpar(new Date());
      expect(await armazenamento.ler(chave)).toBeNull();
      expect(
        await prisma.candidaturaDocumento.count({ where: { id: doc.body.id } }),
      ).toBe(0);
    });

    it("anotação: só quem escreveu edita; fica 'editada'", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      const a = await post(`${R}/candidaturas/${c.id}/anotacoes`, rhA)
        .send({ texto: "Primeira versão" })
        .expect(201);
      await post(`${R}/anotacoes/${a.body.id}/editar`, master)
        .send({ texto: "Outra pessoa" })
        .expect((r) => expect([403, 404]).toContain(r.status));
      await post(`${R}/anotacoes/${a.body.id}/editar`, rhA)
        .send({ texto: "  " })
        .expect(422);
      await post(`${R}/anotacoes/${a.body.id}/editar`, rhA)
        .send({ texto: "Segunda versão" })
        .expect(200);
      const f = await get(`${R}/candidaturas/${c.id}`, rhA).expect(200);
      expect(f.body.anotacoes[0]).toEqual(
        expect.objectContaining({ texto: "Segunda versão" }),
      );
      expect(f.body.anotacoes[0].editadoEm).toEqual(expect.any(String));
    });

    it("e-mail de retorno depois: só reprovado e uma vez só", async () => {
      const v = await criarVagaPublicada();
      const c = await candidatar(v.codigo);
      await post(`${R}/candidaturas/${c.id}/avisar-reprovacao`, rhA).expect(
        409,
      );
      await post(`${R}/candidaturas/reprovar`, rhA)
        .send({ ids: [c.id], motivo: { codigo: "vaga_cancelada" } })
        .expect(200);
      const r1 = await post(
        `${R}/candidaturas/${c.id}/avisar-reprovacao`,
        rhA,
      ).expect(200);
      expect(r1.body).toEqual({ avisado: true });
      const r2 = await post(
        `${R}/candidaturas/${c.id}/avisar-reprovacao`,
        rhA,
      ).expect(200);
      expect(r2.body).toEqual({ avisado: false });
      expect(
        await prisma.emailEnvio.count({ where: { origemId: c.id } }),
      ).toBeGreaterThanOrEqual(1);
    });
  });
});
