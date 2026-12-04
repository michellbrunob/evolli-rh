import { ApiProperty } from "@nestjs/swagger";

export class ReleaseAtualDto {
  @ApiProperty({ example: "1.0.0", nullable: true, type: String })
  versao!: string | null;

  @ApiProperty({
    example: "v1.0.0+abc1234",
    nullable: true,
    type: String,
    description: "Versão + SHA curto. Sem configuração, null.",
  })
  releaseId!: string | null;

  @ApiProperty({
    example: "2026-12-09",
    nullable: true,
    type: String,
    description: "Data da publicação (AAAA-MM-DD).",
  })
  publicadaEm!: string | null;
}
