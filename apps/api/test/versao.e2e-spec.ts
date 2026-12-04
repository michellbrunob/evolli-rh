import type { INestApplication } from "@nestjs/common";
import { VersioningType } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

/**
 * T227 — `GET /v1/versao`: público, sem cache e só com os três metadados da
 * release. Não usa banco (como o health): o `PrismaService` tenta conectar e
 * engole a falha por desenho; o timeout cobre essa tentativa.
 */
jest.setTimeout(120_000);

describe("GET /v1/versao (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    // Antes de carregar o módulo: o ConfigModule lê o ambiente ao montar.
    process.env.APP_VERSION = "1.0.0";
    process.env.EVOLLI_RELEASE_ID = "v1.0.0+abc1234";
    process.env.EVOLLI_RELEASE_DATE = "2026-12-09";
    process.env.SMTP_PASSWORD = "segredo-sintetico";
    const { AppModule } = await import("../src/app.module");
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.EVOLLI_RELEASE_ID;
    delete process.env.EVOLLI_RELEASE_DATE;
    delete process.env.SMTP_PASSWORD;
  });

  it("responde sem sessão, só com versão, identificador e data", async () => {
    const resposta = await request(app.getHttpServer())
      .get("/v1/versao")
      .expect(200);

    expect(resposta.body).toEqual({
      versao: "1.0.0",
      releaseId: "v1.0.0+abc1234",
      publicadaEm: "2026-12-09",
    });
  });

  it("não deixa cache guardar a resposta", async () => {
    const resposta = await request(app.getHttpServer())
      .get("/v1/versao")
      .expect(200);
    expect(resposta.headers["cache-control"]).toBe("no-store");
  });

  it("não expõe segredo nem dado de conexão", async () => {
    const resposta = await request(app.getHttpServer())
      .get("/v1/versao")
      .expect(200);
    const texto = JSON.stringify(resposta.body).toLowerCase();
    for (const proibido of [
      "segredo",
      "postgresql",
      "password",
      "senha",
      "token",
      "database",
    ]) {
      expect(texto).not.toContain(proibido);
    }
    expect(resposta.headers["set-cookie"]).toBeUndefined();
  });
});
