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
    versao: "1.2.0",
    data: "2026-12-17",
    resumo:
      "Chega a Folha de Pagamento: preparar a folha do mês, conferir, fechar e entregar os holerites, tudo no Evolli. O valor oficial continua sendo o da contabilidade.",
    impactos: [
      "Folha do mês: salário, benefícios, férias e ausências vêm do cadastro, com a origem de cada valor.",
      "Planilha: edição direto na célula, com salvamento automático, desfazer, filtros, colunas da empresa e exportação para Excel.",
      "INSS e IRRF: calculados para conferência, com a conta explicada. O valor digitado nunca é trocado; o Evolli só avisa quando ele está longe do cálculo.",
      "INSS de 2027: até a tabela oficial sair, em janeiro, o cálculo usa uma tabela prevista e avisa que é previsão.",
      "Faltas: ao registrar a ausência, escolha se ela desconta na folha, com o descanso da semana.",
      "Conferência e fechamento: pendências e alertas antes de fechar, e reabertura só com justificativa.",
      "Holerites: envie o PDF da contabilidade, confira a separação por pessoa e publique no Portal.",
      "Acesso: RH e DP trabalham na folha, o financeiro só consulta e os demais perfis não a veem.",
      "Aviso de versão nova: quando o Evolli é atualizado, um aviso aparece na tela, e cada pessoa atualiza no seu tempo.",
    ],
  },
  {
    versao: "1.1.0",
    data: "2026-12-15",
    resumo:
      "Os ajustes pedidos pelo RH na homologação e os módulos que chegaram depois da 1.0.0: Recrutamento, Organograma, Calendário, Estrutura organizacional, Suporte, Roadmap e Permissões de acesso.",
    impactos: [
      "Recrutamento: vagas com etapas e funil, candidatos e banco de talentos.",
      "Organograma e Estrutura organizacional: a empresa em árvore, com departamentos, áreas, centros de custo, unidades e equipes.",
      "Calendário: os eventos da empresa e das pessoas num só lugar.",
      "Suporte e Roadmap: um canal para pedir ajuda à equipe do Evolli e o que vem por aí.",
      "Permissões de acesso: perfis prontos por função, com o que cada pessoa pode ver e fazer.",
      "E-mails e acesso: modelos de e-mail editáveis, convites pendentes com reenvio e uma regra única de senha, com no mínimo 8 caracteres.",
      "Colaboradores: aba Em admissão, importação por planilha que aceita o nome do departamento e do cargo (e cria os que faltam), estruturas só pelo nome e seletores com edição e inativação na própria lista.",
      "Cadastro e admissão: campos e etapas redesenhados, calendário que abre no clique, confirmação do CEP ao lado do campo, Escala de trabalho com busca e rascunho que volta a salvar.",
      "Remuneração: auxílios não tributáveis (alimentação, mobilidade, educação e home office) e o salário final na ficha.",
      "Documentos da admissão: quitação eleitoral e certidão de nascimento, casamento ou união estável passam a ser pedidas.",
      "Dashboard: mais informações em cada aba (pessoas, movimentação, remuneração, clima e saúde), proporções revistas e cards com o degradê do tema.",
      "Aparência: novo tema Reserva Fiscal, em laranja e azul-marinho.",
      "Mensagens: o aviso de êxito aparece flutuando, do mesmo jeito em todo o sistema.",
      "Movimento: animação própria na tela de entrada, animações de espera ao abrir e carregar as telas e o card Primeiros passos do Portal animado.",
    ],
  },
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
