import { Transform, Type } from "class-transformer";
import {
  Allow,
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import {
  ALERTAS_DA_LISTA,
  ESTADOS_DA_LISTA,
  FAIXAS_DO_FIM,
  MOTIVOS_DE_CANCELAMENTO,
  ORDENACOES_DA_LISTA,
  ORIGENS_DA_LISTA,
  type AlertaDaLista,
  type EstadoDaLista,
  type FaixaDoFim,
  type MotivoDeCancelamento,
  type OrdenacaoDaLista,
  type OrigemDaLista,
} from "./pdi.tipos";
import {
  TAMANHO_PAGINA_MAXIMO,
  TAMANHO_PAGINA_PADRAO,
} from "../pessoas/pessoas.types";
import {
  ANDAMENTOS_CONVERSA,
  CADENCIAS_PDI,
  FOCOS_PDI,
  GRUPOS_DE_EVENTO,
  MODOS_CONVERSA,
  RESULTADOS_PONTO,
  type AndamentoConversa,
  type CadenciaPdi,
  type FocoPdi,
  type GrupoDeEvento,
  type ModoConversa,
  type ResultadoPonto,
} from "./pdi.tipos";

/**
 * T218 — entradas do PDI. A FORMA (tipos) é conferida aqui (400); as REGRAS
 * (limites, datas, plano, estado) no serviço, por campo (422), sem refletir
 * o valor enviado.
 */
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const nulo = ({ value }: { value: unknown }) => (value === "" ? null : value);

export class LembretesDto {
  @IsBoolean()
  gestor!: boolean;

  @IsBoolean()
  colaborador!: boolean;

  @IsBoolean()
  rh!: boolean;
}

/** Dados do PDI (criar e alterar). Todos opcionais; `null` limpa. */
export class DadosPdiDto {
  @IsOptional()
  @Transform(nulo)
  @IsUUID()
  gestorResponsavelId?: string | null;

  @IsOptional()
  @Transform(nulo)
  @IsString()
  @MaxLength(400)
  titulo?: string | null;

  @IsOptional()
  @Transform(nulo)
  @IsString()
  @MaxLength(20000)
  descricao?: string | null;

  @IsOptional()
  @Transform(nulo)
  @IsIn(FOCOS_PDI)
  foco?: FocoPdi | null;

  @IsOptional()
  @Transform(nulo)
  @IsUUID()
  cargoAlvoId?: string | null;

  @IsOptional()
  @Transform(nulo)
  @Matches(DIA)
  inicio?: string | null;

  @IsOptional()
  @Transform(nulo)
  @Matches(DIA)
  fim?: string | null;

  @IsOptional()
  @Transform(nulo)
  @IsIn(CADENCIAS_PDI)
  cadencia?: CadenciaPdi | null;

  @IsOptional()
  @Transform(nulo)
  @Matches(DIA)
  primeiraConversa?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => LembretesDto)
  lembretes?: LembretesDto;
}

export class AlterarPdiDto extends DadosPdiDto {
  /** Só no rascunho (o assistente pode trocar a pessoa na etapa 1). */
  @IsOptional()
  @IsUUID()
  colaboradorId?: string;
}

export class CriarPdiDto extends DadosPdiDto {
  @IsUUID()
  colaboradorId!: string;

  /** Modelo do sistema ou da empresa: o conteúdo é copiado. */
  @IsOptional()
  @IsUUID()
  modeloId?: string;

  /**
   * Próximo PDI: o anterior (concluído, da mesma pessoa). O plano nasce com
   * os pontos parciais e não atingidos; título, foco, cargo, gestor,
   * cadência e lembretes vêm dele quando não enviados.
   */
  @IsOptional()
  @IsUUID()
  pdiAnteriorId?: string;

  /** Plano inicial (o mesmo formato de `PUT /plano`); ignora o do modelo. */
  @IsOptional()
  @IsObject()
  plano?: Record<string, unknown>;
}

export class PlanoDto {
  /** Categorias → pontos → entregáveis: conferido no serviço. */
  @IsArray()
  categorias!: unknown[];
}

export class PausarDto {
  @Allow()
  motivo!: unknown;

  @IsOptional()
  @Transform(nulo)
  @Matches(DIA)
  retomadaPrevista?: string | null;
}

export class CancelarDto {
  @IsIn(MOTIVOS_DE_CANCELAMENTO)
  motivo!: MotivoDeCancelamento;

  /** Opcional: em poucas palavras, o que aconteceu. */
  @IsOptional()
  @Allow()
  detalhes?: unknown;
}

export class ResultadoDoPontoDto {
  @IsUUID()
  pontoId!: string;

  @IsIn(RESULTADOS_PONTO)
  resultado!: ResultadoPonto;
}

export class ConcluirDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ResultadoDoPontoDto)
  resultados!: ResultadoDoPontoDto[];

  @IsOptional()
  @Allow()
  aprendizados?: unknown;
}

export class DuplicarPdiDto {
  @IsUUID()
  colaboradorId!: string;
}

export class TextoDto {
  @Allow()
  texto!: unknown;
}

export class PedirAjusteDto extends TextoDto {}

export class ItemDaConversaDto {
  @IsUUID()
  pontoId!: string;

  @IsOptional()
  @Transform(nulo)
  @IsIn(ANDAMENTOS_CONVERSA)
  andamento?: AndamentoConversa | null;

  @IsOptional()
  @Allow()
  avancos?: unknown;

  @IsOptional()
  @Allow()
  bloqueios?: unknown;

  @IsOptional()
  @Allow()
  proximosPassos?: unknown;
}

export class RegistroDeConversaDto {
  @Matches(DIA)
  realizadaEm!: string;

  @IsOptional()
  @Transform(nulo)
  @IsIn(ANDAMENTOS_CONVERSA)
  andamento?: AndamentoConversa | null;

  @IsIn(MODOS_CONVERSA)
  modo!: ModoConversa;

  @IsOptional()
  @Allow()
  texto?: unknown;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemDaConversaDto)
  itens?: ItemDaConversaDto[];

  /** Só RH e gestor (fora do Portal e do PDF). */
  @IsOptional()
  @Allow()
  notaPrivada?: unknown;
}

export class RegistrarConversaDto extends RegistroDeConversaDto {
  /** A conversa prevista que está sendo registrada (sem ela: avulsa). */
  @IsOptional()
  @IsUUID()
  conversaId?: string;
}

export class AgendarConversaDto {
  @Matches(DIA)
  data!: string;
}

/** Alterar a data da prevista, ou editar o registro da realizada. */
export class AlterarConversaDto {
  @IsOptional()
  @Matches(DIA)
  dataPrevista?: string;

  @IsOptional()
  @Matches(DIA)
  realizadaEm?: string;

  @IsOptional()
  @Transform(nulo)
  @IsIn(ANDAMENTOS_CONVERSA)
  andamento?: AndamentoConversa | null;

  @IsOptional()
  @IsIn(MODOS_CONVERSA)
  modo?: ModoConversa;

  @IsOptional()
  @Allow()
  texto?: unknown;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemDaConversaDto)
  itens?: ItemDaConversaDto[];

  @IsOptional()
  @Allow()
  notaPrivada?: unknown;
}

export class LinkDto {
  @Allow()
  url!: unknown;

  @IsOptional()
  @Allow()
  nome?: unknown;
}

export {
  ALERTAS_DA_LISTA,
  ESTADOS_DA_LISTA,
  FAIXAS_DO_FIM,
  MOTIVOS_DE_CANCELAMENTO,
  ORDENACOES_DA_LISTA,
  ORIGENS_DA_LISTA,
};
export type {
  AlertaDaLista,
  EstadoDaLista,
  FaixaDoFim,
  MotivoDeCancelamento,
  OrdenacaoDaLista,
  OrigemDaLista,
};

const ID_OU_NENHUM =
  /^(nenhum|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const lista = ({ value }: { value: unknown }) =>
  typeof value === "string"
    ? value
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean)
    : value;

/** T222 — PDF dos selecionados: até 50 ids, separados por vírgula. */
export class PdfDosPdisQueryDto {
  @Transform(lista)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsUUID("all", { each: true })
  ids!: string[];
}

export class ListarPdisQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  busca?: string;

  /** Um ou mais, separados por vírgula. Sem ele: todos menos arquivados. */
  @IsOptional()
  @Transform(lista)
  @IsArray()
  @IsIn(ESTADOS_DA_LISTA, { each: true })
  estado?: EstadoDaLista[];

  @IsOptional()
  @Transform(lista)
  @IsArray()
  @IsIn(ALERTAS_DA_LISTA, { each: true })
  alerta?: AlertaDaLista[];

  /** Um ou mais, separados por vírgula (vale qualquer um deles). */
  @IsOptional()
  @Transform(lista)
  @IsArray()
  @Matches(ID_OU_NENHUM, { each: true })
  gestorId?: string[];

  @IsOptional()
  @IsUUID()
  colaboradorId?: string;

  /** Um ou mais ids (ou "nenhum"), separados por vírgula. */
  @IsOptional()
  @Transform(lista)
  @IsArray()
  @Matches(ID_OU_NENHUM, { each: true })
  departamentoId?: string[];

  /** Revisão T222: unidade da lotação vigente (ids ou "nenhum"). */
  @IsOptional()
  @Transform(lista)
  @IsArray()
  @Matches(ID_OU_NENHUM, { each: true })
  unidadeId?: string[];

  /** Cargo atual da pessoa: um ou mais ids (ou "nenhum"). */
  @IsOptional()
  @Transform(lista)
  @IsArray()
  @Matches(ID_OU_NENHUM, { each: true })
  cargoId?: string[];

  @IsOptional()
  @Transform(lista)
  @IsArray()
  @IsIn(FOCOS_PDI, { each: true })
  foco?: FocoPdi[];

  @IsOptional()
  @Transform(lista)
  @IsArray()
  @IsIn(ORIGENS_DA_LISTA, { each: true })
  origem?: OrigemDaLista[];

  @IsOptional()
  @Transform(lista)
  @IsArray()
  @IsIn(FAIXAS_DO_FIM, { each: true })
  fimPrevisto?: FaixaDoFim[];

  /** Chave da categoria padrão ou nome da categoria própria. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  categoria?: string;

  @IsOptional()
  @IsIn(ORDENACOES_DA_LISTA)
  ordenar?: OrdenacaoDaLista;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TAMANHO_PAGINA_MAXIMO)
  tamanhoPagina: number = TAMANHO_PAGINA_PADRAO;
}

export class AgendaPreviaQueryDto {
  @IsOptional()
  @Matches(DIA)
  inicio?: string;

  /** Sem ela, a agenda sugerida pela cadência (ancorada no fim). */
  @IsOptional()
  @Matches(DIA)
  primeiraConversa?: string;

  @Matches(DIA)
  fim!: string;

  @IsIn(CADENCIAS_PDI)
  cadencia!: CadenciaPdi;
}

export class EventosQueryDto {
  @IsOptional()
  @IsIn(["tudo", ...GRUPOS_DE_EVENTO])
  grupo?: "tudo" | GrupoDeEvento;
}

export class ModeloPdiDto {
  @Allow()
  nome!: unknown;

  @IsOptional()
  @Allow()
  descricao?: unknown;

  @IsOptional()
  @Allow()
  tituloSugerido?: unknown;

  @IsOptional()
  @Allow()
  foco?: unknown;

  @IsOptional()
  @Allow()
  publico?: unknown;

  @Allow()
  duracaoMeses!: unknown;

  @Allow()
  cadencia!: unknown;

  @IsObject()
  plano!: Record<string, unknown>;
}

export class ListarModelosQueryDto {
  @IsOptional()
  @IsIn(["todos", "sistema", "empresa"])
  origem?: "todos" | "sistema" | "empresa";
}
