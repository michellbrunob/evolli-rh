/**
 * T227 — o histórico de versões do Evolli, mostrado em Configurações ›
 * Novidades. É conteúdo versionado no repositório e publicado junto do
 * deploy: não há editor administrativo.
 *
 * ## Como acrescentar uma versão
 *
 * 1. Subir a versão no `package.json` do web (SemVer: correção → 1.0.1;
 *    funcionalidade compatível → 1.1.0; mudança incompatível → 2.0.0).
 * 2. Acrescentar a entrada NO TOPO desta lista, com a mesma versão.
 *
 * Um teste confere que a primeira entrada é a versão do bundle e que a lista
 * está em ordem, da mais nova para a mais antiga.
 */
export interface Novidade {
  /** SemVer, sem o `v` (ex.: `1.0.0`). */
  readonly versao: string;
  /** Data da publicação, `AAAA-MM-DD`. */
  readonly data: string;
  /** Uma ou duas frases: o que esta versão traz. */
  readonly resumo: string;
  /** O que muda na prática, para quem usa. */
  readonly impactos: readonly string[];
}

export const NOVIDADES: readonly Novidade[] = [
  {
    versao: "1.0.0",
    data: "2026-11-10",
    resumo:
      "Primeira versão do Evolli em operação: a rotina de RH e DP num só lugar, com o Portal para os colaboradores.",
    impactos: [
      "Colaboradores: cadastro e admissão em etapas, ficha completa, importação por planilha, histórico funcional e salários.",
      "Escala de trabalho: turnos, regras, quadro da semana e do mês, ausências e feriados.",
      "Férias: políticas da empresa, pedidos, decisão do gestor e registro pelo RH.",
      "Benefícios: cadastro dos benefícios, pessoas vinculadas e valores.",
      "Documentos: tipos da empresa, envio, conferência e arquivos de cada colaborador.",
      "Pesquisas: modelos prontos, envio, respostas e resultados.",
      "Desenvolvimento: PDI com metas e entregáveis, reuniões 1:1 e relatório do ano.",
      "Portal do colaborador: dados pessoais, férias, escala, documentos, benefícios e pesquisas.",
      "Mural: comunicados, eventos e enquetes da empresa no Portal.",
      "E-mails do sistema: convites, redefinição de senha, aprovações e lembretes.",
    ],
  },
];
