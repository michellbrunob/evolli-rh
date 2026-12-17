/** T258 (entrega 7) — holerites sintéticos para os testes. */
import type {
  Holerite,
  HoleritesDaFolha,
  LeituraDoHolerite,
  PessoaDosHolerites,
} from "../../../api/holeritesClient";

export const ANA = "11111111-1111-4111-8111-111111111111";
export const BIA = "22222222-2222-4222-8222-222222222222";
export const CAIO = "33333333-3333-4333-8333-333333333333";
export const DUDA = "44444444-4444-4444-8444-444444444444";

export const leituraSintetica = (
  extra: Partial<LeituraDoHolerite> = {},
): LeituraDoHolerite => ({
  via: "cpf",
  motivoSemDono: null,
  avisos: [],
  competencia: "2026-12",
  tipoLido: "mensal",
  proventos: 300000,
  descontos: 50000,
  liquido: 250000,
  cpfMascarado: null,
  sugestoes: [],
  ...extra,
});

export const holeriteSintetico = (
  id: string,
  extra: Partial<Holerite> = {},
): Holerite => ({
  id,
  colaboradorId: ANA,
  tipo: "mensal",
  origem: "contabilidade",
  situacao: "em_conferencia",
  versao: 1,
  arquivoOrigem: "folha-sintetica.pdf",
  paginas: [1],
  leitura: leituraSintetica(),
  diferenca: false,
  conferidoComDiferenca: false,
  conferidoEm: null,
  publicadoEm: null,
  pedirConfirmacao: false,
  vistoEm: null,
  confirmadoEm: null,
  encerradoEm: null,
  motivo: null,
  enviadoEm: "2026-12-15T12:00:00.000Z",
  ...extra,
});

export const pessoaSintetica = (
  colaboradorId: string,
  nome: string,
  extra: Partial<PessoaDosHolerites> = {},
): PessoaDosHolerites => ({
  colaboradorId,
  nome,
  matricula: null,
  folhaPessoaId: `fp-${colaboradorId}`,
  tipoVinculo: "clt",
  recebe: true,
  proventos: 300000,
  descontos: 50000,
  liquido: 250000,
  portal: "no_portal",
  ...extra,
});

export const folhaComHolerites = (
  holerites: readonly Holerite[],
  extra: Partial<HoleritesDaFolha> = {},
): HoleritesDaFolha => ({
  competencia: "2026-12",
  permissoes: { operar: true },
  pessoas: [
    pessoaSintetica(ANA, "Ana Sintética", { matricula: "15" }),
    pessoaSintetica(BIA, "Bia Sintética", { portal: "nao_convidado" }),
    pessoaSintetica(CAIO, "Caio Sintético"),
    pessoaSintetica(DUDA, "Duda Sintética", {
      tipoVinculo: "pj",
      recebe: false,
    }),
  ],
  holerites,
  pelaFicha: [],
  envios: [
    {
      id: "e1",
      em: "2026-12-15T12:00:00.000Z",
      tipo: "mensal",
      origem: "contabilidade",
      paginas: 3,
      arquivos: [{ nome: "folha-sintetica.pdf", impressao: "a".repeat(24) }],
    },
  ],
  ...extra,
});
