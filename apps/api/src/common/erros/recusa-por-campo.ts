import {
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import type { CaminhoDoPlano } from "../../desenvolvimento/regras-pdi";
import type { CodigoDoMural } from "../../portal/mural/regras-mural";

/**
 * T179 — erro por campo no contrato HTTP, **sem refletir o valor** enviado
 * (ADR 0016, `DP-ADM-15`, resolvido para a admissão e a edição de contatos).
 *
 * A resposta continua com a mensagem pública fixa do status; o que se soma é
 * a lista `erros`, com o caminho do campo no corpo da requisição e o motivo.
 * Nunca o valor, nunca dado de outra pessoa: a checagem que gera o erro é só
 * na empresa ativa, então "em uso" não confirma ninguém fora do escopo.
 */

/**
 * Motivos públicos de recusa por campo.
 *
 * T183 — jornada do colaborador: `indisponivel` (jornada inativa ou fora da
 * empresa ativa — os dois respondem igual, para não revelar outra empresa),
 * `igual_a_vigente` (trocar para a jornada que já vale), `fora_de_ordem`
 * (data que não vem depois da que precisa vir), `ja_encerrada` (encerrar uma
 * vigência que já terminou) e `sobreposta` (a vigência cruza outra do mesmo
 * colaborador).
 */
export type MotivoDoCampo =
  | "em_uso"
  // T209 — valor com formato certo e conteúdo recusado (CNPJ com verificador
  // errado).
  | "invalido"
  | "indisponivel"
  | "igual_a_vigente"
  | "fora_de_ordem"
  | "ja_encerrada"
  | "sobreposta"
  // T230 — gestor direto que já é subordinado (direto ou indireto) da pessoa.
  | "ciclo"
  // T215 — Férias e ausências.
  | "obrigatorio"
  | "nao_se_aplica"
  | "fim_antes_do_inicio"
  | "sobreposicao"
  | "saldo_insuficiente"
  | "venda_acima_do_limite"
  // T215 — Salários: data de vigência depois de hoje.
  | "futura"
  // T215 — Escala: vigência antes da admissão do colaborador.
  | "antes_da_admissao"
  // T215 — Quadro da escala: dia fora do vínculo da pessoa na empresa.
  | "fora_do_vinculo"
  // T215 — Ajustar período (reinício da contagem de férias).
  | "ja_existe"
  // T215 — Sugerir outras datas: o mesmo período pedido.
  | "igual_ao_pedido"
  | "sem_saldo_calculado"
  | "abaixo_das_ferias"
  | "ferias_sem_periodo"
  // T215 — Visões salvas: o teto de visões por pessoa.
  | "limite"
  // T215 — Benefícios: tabela da ANS fora das regras (RN 63/2003).
  | "fora_das_regras_ans"
  // T215 — Benefícios: a pessoa já recebe o benefício.
  | "ja_recebe"
  // T215 — Aprovar um "ajuste sugerido": a sugestão ainda espera a resposta
  // de quem pediu (pelo Portal, quando ele existir).
  | "aguardando_resposta"
  // T216 — Pesquisas: a identificação não muda depois de publicar; perguntas
  // e participantes que já têm resposta não saem.
  | "nao_editavel"
  | "com_respostas"
  // T216 — publicar sem nenhum participante identificável pelo link (sem
  // CPF e nascimento): só com confirmação explícita.
  | "ninguem_identificavel"
  // T216 — modelo de metodologia fixa (Pulso e Clima, Clima, TAD): os itens
  // do modelo precisam estar todos, com o tipo e a escala do modelo.
  | "estrutura_do_modelo"
  // T216 — Avaliação 90°/180° e Onboarding automático: time sem pessoas,
  // gestor que não entra pelo link (sem CPF e nascimento), pessoa em dois
  // times, prazo que não cabe e convite fora da rodada.
  | "sem_pessoas"
  | "gestor_nao_identificavel"
  | "repetida"
  | "fora_do_prazo"
  // T218 — PDI: pesos do ponto que não somam 100, ponto sem entregável,
  // PDI sem ponto, data fora do período e resultado faltando ao concluir.
  | "soma_diferente_de_100"
  | "sem_entregaveis"
  | "sem_pontos"
  | "fora_do_periodo"
  | "incompleto";

/**
 * Caminhos públicos de campo. Lista fechada: só estes saem na resposta, e o
 * tipo impede que um nome montado a partir de entrada do usuário vaze.
 */
export type CampoPublico =
  // T221 — Administração do Sistema › E-mail (configuração e teste).
  | CampoDaConfiguracaoDeEmail
  | "matricula"
  | "contatos.emailPessoal"
  | "emailPessoal"
  // T209 — CPF já usado na empresa.
  | "perfilPessoal.cpf"
  // T209 — CNPJ da Nova empresa (inválido ou já cadastrado).
  | "cnpj"
  // T209 — gestor direto sem vínculo na empresa.
  | "contrato.gestorDiretoId"
  // T215 — o primeiro salário é obrigatório na admissão.
  | "contrato.salarioBruto"
  // T215 — o mesmo campo na edição do contrato (corpo sem o bloco).
  | "gestorDiretoId"
  // T182 — código de jornada repetido na empresa.
  | "codigo"
  // T183 — jornada do colaborador e a sua vigência.
  | "tabelaHorarioId"
  | "vigenciaInicio"
  | "vigenciaFim"
  // T215 — registro de ausência.
  | "colaboradorId"
  | "motivoAfastamento"
  | "inicio"
  | "fim"
  | "diasVendidos"
  | "periodoAquisitivoInicio"
  // T215 — Ajustar período: os dias que o período encurtado deu.
  | "diasPeriodoAnterior"
  // T215 — férias coletivas de quem tem menos de 12 meses de casa.
  | "feriasColetivas"
  // T215 — Políticas de férias: quem entra e o motivo de registrar fora.
  | "alvos"
  | "motivoForaDaPolitica"
  | "descontarNaFolha"
  | "descontarDsr"
  // T215 — Políticas de férias: regras incoerentes entre si.
  | "regras.bloqueios"
  | "regras.duracaoMaximaDias"
  // T215 — Responder solicitação: a sugestão de outras datas pendente.
  | "sugestao"
  // T215 — Salários: o salário do contrato com linha do tempo.
  | "salarioBruto"
  // T215 — férias para quem não tem férias (PJ e Freelancer).
  | "tipo"
  // T215 — Escala: o padrão de escala do colaborador.
  | "modelo"
  | "turnoNoiteId"
  | "folgaSemanal"
  | "diasTrabalho"
  | "inicioCiclo"
  // T215 — Turnos: a unidade do turno.
  | "unidadeOrganizacionalId"
  // T215 — Quadro da escala: o dia gravado.
  | "dia"
  | "periodos"
  | "sobreaviso"
  | "intervaloMinutos"
  | "observacao"
  // T215 — Regras da escala.
  | "convencao"
  | "avisos"
  // T215 — Visões salvas do quadro.
  | "nome"
  | "filtros"
  // T215 — Benefícios e dependentes.
  | "categoria"
  | "folha"
  | "tipoValor"
  | "competencia"
  | "aPartirDe"
  | "pessoas"
  | "regras.valorMensal"
  | "regras.valorDia"
  | "regras.planos"
  | "regras.faixas"
  | "regras.quemPaga"
  | "regras.colaboradorPaga"
  | "regras.vt"
  | "regras.antecipacao"
  | "dependenteIds"
  | "parentesco"
  | "dataNascimento"
  | "cpf"
  | "telefone"
  | "email"
  // T216 — Pesquisas (assistente, publicação e resposta pelo link).
  | "boasVindas"
  | "identificacao"
  | "secoes"
  | "participantes"
  | "encerraEm"
  | "minimoPorGrupo"
  | "respostas"
  // T217 — tipo de documento próprio da empresa.
  | "orientacao"
  | "grupo"
  | "vinculos"
  | "obrigatorio"
  // T217 (R1-06) — como a pessoa responde ao tipo próprio.
  | "resposta"
  | "formatos"
  | "frenteVerso"
  | "status"
  // T216 — ampliação: separação por grupo (anônima) e o recorte das análises.
  | "separarPor"
  | "grupos"
  | "campo"
  | CampoDePergunta
  // T216 — Avaliação 90°/180° (times, comentários, prazos, lembretes) e o
  // envio automático do Onboarding.
  | "times"
  | "comentarios"
  | "liberarNoPortal"
  | "visibilidade"
  | "prazoAutoavaliacao"
  | "lembretes"
  | "envio"
  | "rodadas"
  | "horario"
  | "prazoDias"
  | "lembreteDias"
  | "agendadoPara"
  | "publico"
  | "rodada"
  // T216 — acompanhamento da NR-1 (etapas, plano de ação e profissional).
  | "etapas"
  | "plano"
  | "profissionalSst"
  // T218 — PDI (dados, plano, transições, conversas, anexos e modelos).
  | "titulo"
  | "descricao"
  | "foco"
  | "cargoAlvoId"
  | "gestorResponsavelId"
  | "cadencia"
  | "primeiraConversa"
  | "plano.prazo"
  | "motivo"
  | "detalhes"
  | "retomadaPrevista"
  | "aprendizados"
  | "resultados"
  | "texto"
  | "url"
  | "dataPrevista"
  | "realizadaEm"
  | "andamento"
  | "modo"
  | "itens"
  | "notaPrivada"
  | "modeloId"
  | "duracaoMeses"
  | "tituloSugerido"
  | "pdiAnteriorId"
  // T219 — o conteúdo do comentário da ficha.
  | "conteudo"
  | "data"
  // T222 — Reuniões 1:1 e o lembrete aos gestores.
  | "gestorId"
  | "gestorIds"
  | "enviarEm"
  | "entregaveis"
  | "concluirEntregaveis"
  | "prazo"
  // T223 — Relatório do ano: ano depois do corrente.
  | "ano"
  | CaminhoDoPlano;

/**
 * T216 — o id de uma pergunta da pesquisa como campo do erro (o contrato
 * responde "por perguntaId"). Só sai por `campoDaPergunta`, que recebe um id
 * já conferido no formato (`[A-Za-z0-9_-]{1,40}`), nunca texto livre.
 */
export type CampoDePergunta = string & { readonly __campoDePergunta: true };

export function campoDaPergunta(id: string): CampoDePergunta {
  return id as CampoDePergunta;
}

export interface ErroDeCampo {
  campo: CampoPublico;
  motivo: MotivoDoCampo;
}

/** 409 com a lista dos campos que conflitam com dado já gravado na empresa. */
export class ConflitoDeCamposException extends ConflictException {
  constructor(readonly erros: readonly ErroDeCampo[]) {
    super();
  }
}

/**
 * T183 — 422 com a lista dos campos recusados por regra de negócio (não por
 * conflito com dado gravado, que é o 409 acima). Mesmo formato: campo e
 * motivo, nunca o valor.
 */
export class CamposRecusadosException extends UnprocessableEntityException {
  constructor(readonly erros: readonly ErroDeCampo[]) {
    super();
  }
}

/** T221 — os campos da configuração do e-mail (e o destino do teste). */
export type CampoDaConfiguracaoDeEmail =
  | "host"
  | "porta"
  | "seguranca"
  | "usuario"
  | "senha"
  | "remetenteNome"
  | "remetenteEndereco"
  | "urlDoSistema"
  | "destinosPermitidos"
  | "limite24h"
  | "destinatario"
  // T221 — Administração do Sistema › Armazenamento.
  | "endpoint"
  | "regiao"
  | "bucket"
  | "chaveDeAcesso"
  | "segredo"
  // T221 — Administração do Sistema › Antivírus.
  | "habilitado"
  | "tempoLimiteMs";

/** Códigos públicos de recusa sem campo próprio. */
export type CodigoDeRecusa =
  | "idempotencia_conteudo_divergente"
  | "csrf_invalido"
  // T242 — proteções de conta e credencial.
  | "conta_ultimo_responsavel"
  | "conta_nao_esta_desativada"
  // T245 — reenviar convite: só conta ativa que nunca entrou (R-05).
  | "conta_ja_acessou"
  | "conta_nao_esta_ativa"
  | "conta_senha_atual_incorreta"
  // T208 — foto de perfil recusada pelo conteúdo (ADR 0018).
  | "foto_formato_invalido"
  | "foto_pequena"
  | "foto_grande_demais"
  | "foto_invalida"
  // T209 — foto do colaborador (ADR 0020): tipo declarado, extensão e
  // conteúdo que não concordam, e tamanho de versão pedido fora da lista.
  | "foto_tipo_divergente"
  | "foto_tamanho_invalido"
  // T213 — documentos do colaborador (ADR 0021).
  | "documento_arquivo_vazio"
  | "documento_arquivo_grande_demais"
  | "documento_formato_invalido"
  | "documento_arquivo_malformado"
  // T217 — DOC ou DOCX com macro.
  | "documento_com_macro"
  | "documento_categoria_invalida"
  | "documento_nome_obrigatorio"
  | "documento_nome_invalido"
  | "documento_nome_nao_permitido"
  // T224 — holerite: competência (AAAA-MM) obrigatória e só o RH envia.
  | "documento_competencia_invalida"
  | "documento_limite_categoria"
  | "documento_limite_colaborador"
  | "documento_nao_disponivel"
  // T258 — publicado pela Folha: troca e retirada só por lá.
  | "documento_holerite_da_folha"
  // T217 — tipo próprio da empresa no envio e revisão do documento.
  | "documento_tipo_personalizado_indisponivel"
  | "documento_revisao_indisponivel"
  | "documento_revisao_sem_verificacao"
  | "documento_revisao_decisao_invalida"
  | "documento_revisao_motivo_obrigatorio"
  | "documento_revisao_motivo_invalido"
  // T217 (R1-06) — opções do tipo próprio: resposta, formatos, lado e modelo.
  | "documento_tipo_pede_texto"
  | "documento_tipo_pede_arquivo"
  | "documento_formato_nao_aceito_no_tipo"
  | "documento_lado_obrigatorio"
  | "documento_lado_invalido"
  | "documento_valor_obrigatorio"
  | "documento_valor_invalido"
  | "documento_modelo_formato_invalido"
  | "documento_modelo_reprovado_antivirus"
  | "documento_modelo_indisponivel"
  // T215 — anexo da ausência (atestado ou documento).
  | "anexo_arquivo_vazio"
  | "anexo_arquivo_grande_demais"
  | "anexo_formato_invalido"
  | "anexo_arquivo_malformado"
  | "anexo_com_macro"
  | "anexo_reprovado_antivirus"
  // T216 — arquivos de evidência da conformidade com a NR-1.
  | "evidencia_arquivo_vazio"
  | "evidencia_arquivo_grande_demais"
  | "evidencia_formato_invalido"
  | "evidencia_arquivo_malformado"
  | "evidencia_com_macro"
  | "evidencia_reprovada_antivirus"
  // T218 — PDI: pessoa sem vínculo ativo (desligada, em admissão ou
  // desativada) e o arquivo anexado a um ponto.
  | "pdi_colaborador_inativo"
  | "pdi_anexo_vazio"
  | "pdi_anexo_grande_demais"
  | "pdi_anexo_formato_invalido"
  | "pdi_anexo_malformado"
  | "pdi_anexo_com_macro"
  | "pdi_anexo_reprovado_antivirus"
  | "pdi_anexo_limite"
  // T215 — Publicar a escala sem mudança no rascunho do período.
  | "escala_nada_para_publicar"
  // T221 — senha do SMTP sem `EVOLLI_CHAVE_SEGREDOS` válida (não se grava
  // segredo sem cifra); e-mail pedido a quem não tem e-mail no cadastro.
  | "chave_de_segredos_ausente"
  // T221 — desligar o antivírus pede confirmação explícita.
  | "confirmacao_necessaria"
  | "sem_email_no_cadastro"
  // T225 — Mural do Portal (publicação, anexo, voto, comentário, link).
  | CodigoDoMural;

/**
 * 422 com um código estável. Hoje só um caso: a mesma chave de idempotência
 * reenviada com conteúdo diferente do que ela já registrou.
 */
export class RecusaDeNegocioException extends UnprocessableEntityException {
  constructor(readonly codigo: CodigoDeRecusa) {
    super();
  }
}

/**
 * T213 — serviço de que a operação depende está fora do ar (503). A resposta
 * leva só um código de uma lista fechada, para a tela dizer o que fazer;
 * nunca host, porta, nome do serviço ou mensagem interna.
 */
export type CodigoDeIndisponibilidade =
  | "documento_verificacao_indisponivel"
  // T215 — anexo da ausência.
  | "anexo_verificacao_indisponivel"
  | "anexo_armazenamento_indisponivel"
  // T216 — arquivos de evidência da conformidade com a NR-1.
  | "evidencia_verificacao_indisponivel"
  | "evidencia_armazenamento_indisponivel"
  // T218 — anexo do ponto do PDI.
  | "pdi_anexo_verificacao_indisponivel"
  | "pdi_anexo_armazenamento_indisponivel"
  // T225 — anexo do mural e imagem fixada.
  | "mural_anexo_verificacao_indisponivel"
  | "mural_anexo_armazenamento_indisponivel";

export class IndisponibilidadeException extends ServiceUnavailableException {
  constructor(readonly codigo: CodigoDeIndisponibilidade) {
    super();
  }
}

/**
 * T197 — motivos do 409 da criação de referência com código automático (nome
 * já usado por referência ativa ou inativa da empresa, ou sem código livre).
 */
export type CodigoDeConflitoDeReferencia =
  "nome_em_uso" | "nome_inativo" | "codigo_indisponivel";

/**
 * T197 — a referência ativa da própria empresa que já tem o nome pedido. Só
 * sai no 409 `nome_em_uso`, para o RH escolhê-la em vez de criar outra; a
 * consulta é sempre na empresa da sessão.
 */
export interface ReferenciaExistente {
  id: string;
  codigo: string;
  nome: string;
}

/** T197 — 409 da criação com código automático, com código estável. */
export class ConflitoDeReferenciaException extends ConflictException {
  constructor(
    readonly codigo: CodigoDeConflitoDeReferencia,
    readonly referencia?: ReferenciaExistente,
  ) {
    super();
  }
}

/**
 * T217 (R1-01) — 409 do envio de um 2º arquivo para um tipo que aceita só um
 * documento ativo: o código e o id do documento que já existe (do mesmo
 * colaborador, na mesma empresa), para a tela mandar como nova versão.
 */
export class ConflitoDeDocumentoException extends ConflictException {
  readonly codigo = "documento_tipo_ja_enviado" as const;
  constructor(readonly documentoId: string) {
    super();
  }
}

/**
 * T218 — 409 do PDI por estado: a ação não cabe no estado atual
 * (`pdi_estado_nao_permite`), a pessoa já tem um PDI vigente
 * (`pdi_ja_em_andamento`, com o id dele) ou o PDI é só leitura porque a
 * pessoa foi desligada (`pdi_somente_leitura`, D4).
 */
export type CodigoDeConflitoDoPdi =
  "pdi_estado_nao_permite" | "pdi_ja_em_andamento" | "pdi_somente_leitura";

export class ConflitoDoPdiException extends ConflictException {
  constructor(
    readonly codigo: CodigoDeConflitoDoPdi,
    readonly pdiId?: string,
  ) {
    super();
  }
}

/**
 * T179 — 403 do `CsrfGuard`, com código estável (`csrf_invalido`) para a tela
 * distinguir sessão ou token de página vencido de falta de permissão (403 sem
 * código). Mesmo status e mesma negação de antes: nada é liberado.
 */
export class RecusaCsrfException extends ForbiddenException {
  readonly codigo = "csrf_invalido" as const;
}
