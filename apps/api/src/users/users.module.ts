import { Module } from "@nestjs/common";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { ARMAZENAMENTO_DE_FOTOS } from "../pessoas/foto-colaborador/armazenamento-de-objetos";
import { escolherArmazenamentoDeFotos } from "../pessoas/foto-colaborador/escolher-armazenamento";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [UsersController],
  providers: [
    UsersService,
    // T239 (ADR 0022) — a foto de perfil da conta fica no R2 privado.
    {
      provide: ARMAZENAMENTO_DE_FOTOS,
      useFactory: () => escolherArmazenamentoDeFotos(),
    },
  ],
})
export class UsersModule {}
