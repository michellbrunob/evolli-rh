import { Controller, Get, Header } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ReleaseAtualDto } from "./release-atual.dto";
import { releaseAtual } from "./release-atual";

/**
 * T227 — `GET /v1/versao`: a release em execução, para o aviso de versão
 * nova. Público (sem sessão), sem banco e sem segredo: só os três metadados
 * de `releaseAtual`. `no-store` para nenhum cache (navegador ou proxy)
 * esconder uma publicação nova.
 */
@ApiTags("versao")
@Controller("versao")
export class VersaoController {
  constructor(private readonly config: ConfigService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Release em execução (versão, identificador e data)",
    description:
      "Metadados públicos para o aviso de versão nova. Sem dados de sessão.",
  })
  @ApiOkResponse({ type: ReleaseAtualDto })
  atual(): ReleaseAtualDto {
    return releaseAtual({
      APP_VERSION: this.config.get<string>("APP_VERSION"),
      EVOLLI_RELEASE_ID: this.config.get<string>("EVOLLI_RELEASE_ID"),
      EVOLLI_RELEASE_DATE: this.config.get<string>("EVOLLI_RELEASE_DATE"),
    });
  }
}
