import { Module } from "@nestjs/common";
import { VersaoController } from "./versao.controller";

/** T227 — a release em execução (`GET /v1/versao`). */
@Module({
  controllers: [VersaoController],
})
export class VersaoModule {}
