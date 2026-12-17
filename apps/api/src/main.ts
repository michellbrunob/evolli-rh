import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe, VersioningType } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ConfigService } from "@nestjs/config";
import { Logger } from "nestjs-pino";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/filters/http-exception.filter";
import { requestIdMiddleware } from "./common/request-id";
import { setupOpenApi } from "./openapi/openapi";
import { resolverHostDeEscuta } from "./config/env.validation";
import { aplicarLimiteDoCorpo } from "./common/corpo-json";
import { avisosDoAmbiente } from "./config/avisos-do-ambiente";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  // T216 — corpo JSON até 1 MB (a pesquisa no tamanho máximo do assistente).
  aplicarLimiteDoCorpo(app);

  // Precisa ser o primeiro middleware: define req.requestId antes do
  // middleware de log do pino-http e de qualquer outro handler, garantindo
  // uma única fonte para o request_id (header, log e corpo de erro).
  app.use(requestIdMiddleware);

  const logger = app.get(Logger);
  app.useLogger(logger);
  // T259 — variáveis lidas só no uso, conferidas na subida: aviso no log com
  // o nome da variável (nunca o valor). Não recusa a subida nem muda padrões.
  for (const aviso of avisosDoAmbiente(process.env)) {
    logger.warn(aviso, "Ambiente");
  }
  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });

  const configService = app.get(ConfigService);
  const port = configService.get<number>("PORT", 3000);
  const version = configService.get<string>("APP_VERSION", "0.0.0");

  setupOpenApi(app, version);

  // T141 — no modo de demonstração local a escuta é restrita a 127.0.0.1
  // (`resolverHostDeEscuta`, validado em `validateEnv`). Fora dele, nada muda:
  // `host` é `undefined` e o `app.listen(port)` histórico é preservado.
  const hostConfigurado = configService.get<string>("HOST");
  const host = resolverHostDeEscuta({
    EVOLLI_DEMO_MODE: configService.get<boolean>("EVOLLI_DEMO_MODE", false),
    ...(hostConfigurado !== undefined ? { HOST: hostConfigurado } : {}),
  });

  if (host === undefined) {
    await app.listen(port);
  } else {
    await app.listen(port, host);
  }
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("Falha ao iniciar a aplicação", error);
  process.exit(1);
});
