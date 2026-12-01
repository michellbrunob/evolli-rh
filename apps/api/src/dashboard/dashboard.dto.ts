import { Type } from "class-transformer";
import { IsInt, Max, Min } from "class-validator";

/** T223 — o ano do relatório (o mesmo intervalo do filtro do Dashboard). */
export class AnoDoRelatorioDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  ano!: number;
}
