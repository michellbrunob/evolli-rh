import { AccessRole, AuditAction, AuditResult } from "@prisma/client";
import type { ExportacaoAuditResource } from "../exportacoes/tipos-de-exportacao";

/** Runtime array dos valores do enum `AuditAction`, para validação (`@IsIn`). */
export const AUDIT_ACTIONS = [
  "login_succeeded",
  "login_failed",
  "logout",
  "session_revoked",
  "session_expired",
  "password_reset_requested",
  "password_reset_completed",
  "user_created",
  "user_role_changed",
  "user_disabled",
  "authorization_denied",
  "rate_limit_blocked",
  "audit_log_read",

  // T163 — contexto empresarial ativo. A troca e um ato sensivel: muda o
  // escopo de TODA leitura e mutacao seguinte da sessao, entao deixa trilha.
  // Mesma convencao de valor persistido em portugues separado por ponto.
  "acesso_contexto_empresa_trocado",
  "acesso_empresa_autorizada_concedida",
  "acesso_empresa_autorizada_revogada",

  // T208 — a propria pessoa salvou o proprio perfil; sem o conteudo do nome.
  "conta_perfil_atualizado",
  // T208 — foto de perfil da propria conta (ADR 0018), sem dado da imagem.
  "conta_foto_enviada",
  "conta_foto_removida",

  // Etapa 1 — Fatia 1: Núcleo Organizacional. O valor **persistido** segue a
  // convenção aprovada em português separada por ponto
  // (`organizacao.empresa.criada`); o identificador abaixo é o nome Prisma do
  // mesmo valor, com `_` porque a linguagem não aceita `.` em identificador
  // (ver `@map` no enum `AuditAction` em schema.prisma, ADR 0006 Emenda 1).
  "organizacao_empresa_criada",
  "organizacao_empresa_atualizada",
  "organizacao_empresa_inativada",
  "organizacao_empresa_reativada",
  "organizacao_unidade_organizacional_criada",
  "organizacao_unidade_organizacional_atualizada",
  "organizacao_unidade_organizacional_inativada",
  "organizacao_unidade_organizacional_reativada",
  "organizacao_departamento_criado",
  "organizacao_departamento_atualizado",
  "organizacao_departamento_inativado",
  "organizacao_departamento_reativado",
  "organizacao_area_criada",
  "organizacao_area_atualizada",
  "organizacao_area_inativada",
  "organizacao_area_reativada",
  "organizacao_equipe_criada",
  "organizacao_equipe_atualizada",
  "organizacao_equipe_inativada",
  "organizacao_equipe_reativada",
  "organizacao_cargo_criado",
  "organizacao_cargo_atualizado",
  "organizacao_cargo_inativado",
  "organizacao_cargo_reativado",
  "organizacao_centro_custo_criado",
  "organizacao_centro_custo_atualizado",
  "organizacao_centro_custo_inativado",
  "organizacao_centro_custo_reativado",
  "organizacao_estrutura_consultada",

  // Etapa 1 — Fatia 2: Colaboradores e vida funcional (ADR 0007). Mesma
  // convenção da Fatia 1: valor persistido em português separado por ponto
  // (`pessoas.colaborador.criado`), identificador Prisma com `_`.
  //
  // Verbos deliberadamente ausentes, por a capacidade não existir nesta V1:
  // `aprovada`/`rejeitada` (sem workflow, Baseline V1 item 7),
  // `dado_restrito.*` (fora da fatia, item 5) e `colaborador.consultado`
  // (nenhum papel tem escopo amplo neste domínio, então leitura fora do
  // escopo próprio é sempre 404 — nunca leitura a auditar).
  "pessoas_colaborador_criado",
  "pessoas_colaborador_atualizado",
  // T209 — rascunho da Nova admissao (sem conteudo no evento).
  "pessoas_rascunho_admissao_salvo",
  "pessoas_rascunho_admissao_descartado",
  // T209 — foto do colaborador (ADR 0020), sem conteudo nem metadados.
  "pessoas_foto_colaborador_enviada",
  "pessoas_foto_colaborador_substituida",
  "pessoas_foto_colaborador_removida",
  // T215 — desativacao e reativacao do colaborador na empresa (lixeira do
  // Editar colaborador), sem conteudo.
  "pessoas_colaborador_desativado",
  "pessoas_colaborador_reativado",
  // T215 — Férias e ausências: registro e decisões, sem conteúdo.
  "pessoas_ausencia_registrada",
  "pessoas_ausencia_aprovada",
  "pessoas_ausencia_recusada",
  "pessoas_ausencia_cancelada",
  "pessoas_ausencia_alterada",
  "pessoas_ausencia_excluida",
  "pessoas_ausencia_ajuste_sugerido",
  // T215 — Políticas de férias: o `resourceId` é o id da POLÍTICA.
  "pessoas_politica_ferias_criada",
  "pessoas_politica_ferias_alterada",
  "pessoas_politica_ferias_desativada",
  "pessoas_politica_ferias_reativada",
  // T215 — Benefícios: o `resourceId` é o id do BENEFÍCIO; dependentes, o
  // do DEPENDENTE. Nunca nome, valores, pessoas ou datas.
  "pessoas_beneficio_criado",
  "pessoas_beneficio_alterado",
  "pessoas_beneficio_pausado",
  "pessoas_beneficio_encerrado",
  "pessoas_beneficio_reativado",
  "pessoas_beneficio_excluido",
  "pessoas_beneficio_pessoas_alteradas",
  "pessoas_beneficio_valores_alterados",
  "pessoas_dependente_criado",
  "pessoas_dependente_alterado",
  "pessoas_dependente_removido",
  // T215 — "Ajustar período": reinício da contagem e sua remoção, sem datas.
  "pessoas_periodo_reiniciado",
  "pessoas_periodo_reinicio_removido",
  // T216 — Pesquisas: o `resourceId` é o id da PESQUISA (ou do
  // COLABORADOR, na aba da ficha). Nunca nome, perguntas, participantes
  // ou conteúdo de resposta.
  "pesquisas_pesquisa_criada",
  "pesquisas_pesquisa_alterada",
  "pesquisas_pesquisa_publicada",
  "pesquisas_pesquisa_status_alterado",
  "pesquisas_pesquisa_excluida",
  "pesquisas_pesquisa_duplicada",
  "pesquisas_respostas_consultadas",
  "pesquisas_resposta_recebida",
  // T218 — Desenvolvimento (PDI): o `resourceId` é o id do PDI (ou do
  // MODELO). Nunca título, plano, comentário, conversa ou nota privada.
  "desenvolvimento_pdi_criado",
  "desenvolvimento_pdi_alterado",
  "desenvolvimento_pdi_ativado",
  "desenvolvimento_pdi_pausado",
  "desenvolvimento_pdi_retomado",
  "desenvolvimento_pdi_concluido",
  "desenvolvimento_pdi_cancelado",
  "desenvolvimento_pdi_arquivado",
  // Revisão T222: o arquivado volta ao estado anterior. Só o id do PDI.
  "desenvolvimento_pdi_desarquivado",
  "desenvolvimento_pdi_excluido",
  "desenvolvimento_pdi_duplicado",
  // T221 — lembrete manual do PDI por e-mail. Só o id do PDI.
  "desenvolvimento_pdi_lembrete_enviado",
  "desenvolvimento_entregavel_alterado",
  "desenvolvimento_comentario_registrado",
  "desenvolvimento_conversa_registrada",
  "desenvolvimento_conversa_alterada",
  "desenvolvimento_anexo_enviado",
  "desenvolvimento_anexo_removido",
  "desenvolvimento_anexo_baixado",
  "desenvolvimento_modelo_criado",
  "desenvolvimento_modelo_alterado",
  "desenvolvimento_modelo_excluido",
  // T222 — Reuniões 1:1: o `resourceId` é o id da 1:1 (ou do LEMBRETE).
  // Nunca comentários, nota privada, entregáveis ou pessoas.
  "desenvolvimento_reuniao_registrada",
  "desenvolvimento_reuniao_alterada",
  "desenvolvimento_reuniao_nota_alterada",
  "desenvolvimento_reuniao_excluida",
  "desenvolvimento_reuniao_entregavel_alterado",
  "desenvolvimento_reuniao_lembrete_criado",
  // T223 — Relatório do ano em PDF exportado pelo Dashboard: o `resourceId`
  // é o id da EMPRESA. Nunca número, nome ou dado do relatório.
  "dashboard_relatorio_anual_exportado",
  // T224 — Portal do colaborador: o `resourceId` é o id do CONVITE, da
  // ALTERAÇÃO de dados, da AUSÊNCIA ou da CONTA. Nunca e-mail, CPF, token,
  // senha ou o conteúdo alterado.
  "portal_convite_enviado",
  "portal_convite_revogado",
  "portal_acesso_ativado",
  "portal_ativacao_recusada",
  "portal_primeiro_acesso_pedido",
  "portal_dados_alteracao_pedida",
  "portal_dados_alteracao_aprovada",
  "portal_dados_alteracao_recusada",
  "portal_dados_alteracao_cancelada",
  "portal_ausencia_pedida",
  "portal_ausencia_cancelada",
  "portal_ausencia_sugestao_aceita",
  "portal_ausencia_sugestao_recusada",
  "portal_senha_alterada",
  "portal_pedido_criado",
  "portal_pedido_aprovado",
  "portal_pedido_recusado",
  "portal_pedido_cancelado",
  "portal_ativacao_contestada",
  // T225 — Mural do Portal: o `resourceId` é o id da PUBLICAÇÃO, do
  // COMENTÁRIO (moderação) ou da EMPRESA (imagem fixada). Nunca o texto.
  "portal_mural_publicada",
  "portal_mural_editada",
  "portal_mural_fixada",
  "portal_mural_desafixada",
  "portal_mural_enquete_encerrada",
  "portal_mural_enquete_reaberta",
  "portal_mural_excluida",
  "portal_mural_comentario_moderado",
  "portal_mural_imagem_alterada",
  "portal_mural_imagem_removida",
  "portal_mural_aviso_enviado",
  "portal_mural_leitura_confirmada",
  // T226 — convite de conta do painel (só o id da conta).
  "conta_convite_enviado",
  // T226 — etapa 2 (aprovações).
  "portal_conta_bancaria_gravada",
  "pessoas_ferias_comunicado_enviado",
  "pessoas_ferias_comunicado_nao_enviado",
  // T219 — Comentários da ficha: o `resourceId` é o id do COMENTÁRIO.
  // Nunca o conteúdo.
  "pessoas_comentario_criado",
  "pessoas_comentario_alterado",
  "pessoas_comentario_removido",
  // T221 — Administração do Sistema › E-mail. Só o id da configuração (ou do
  // envio de teste); nunca senha, servidor, usuário ou endereço.
  "sistema_email_configuracao_alterada",
  "sistema_email_teste_enviado",
  // T215 — ficha: leitura (dados de saúde) e anexo, sem conteúdo.
  "pessoas_ausencia_consultada",
  "pessoas_ausencia_anexo_enviado",
  "pessoas_ausencia_anexo_baixado",
  "pessoas_ausencia_anexo_removido",

  // T215 — Salários (linha do tempo salarial): sem valor, cargo ou contrato.
  "pessoas_salario_registrado",
  "pessoas_salario_atualizado",
  "pessoas_salario_removido",
  // T215 — escala do colaborador: só o id da escala e a empresa.
  "pessoas_escala_definida",
  "pessoas_escala_encerrada",
  // T215 — quadro da escala: o dia gravado ou limpo no rascunho.
  "pessoas_escala_dia_gravado",
  "pessoas_escala_dia_limpo",
  "pessoas_escala_publicada",
  "pessoas_escala_regras_salvas",
  "pessoas_escala_feriado_criado",
  "pessoas_escala_feriado_removido",
  "pessoas_escala_feriado_alterado",
  "pessoas_escala_feriado_arquivado",
  // T213 — documentos do colaborador (ADR 0021).
  "pessoas_documento_colaborador_enviado",
  "pessoas_documento_colaborador_substituido",
  "pessoas_documento_colaborador_removido",
  "pessoas_documento_colaborador_aprovado",
  "pessoas_documento_colaborador_reprovado",
  "pessoas_documento_colaborador_nao_verificado",
  "pessoas_documento_colaborador_baixado",
  // T217 — revisão do documento e tipos próprios da empresa.
  "pessoas_documento_colaborador_revisao_aprovada",
  "pessoas_documento_colaborador_revisao_reprovada",
  "pessoas_documento_colaborador_correcao_pedida",
  "pessoas_tipo_documento_personalizado_criado",
  "pessoas_tipo_documento_personalizado_alterado",
  "pessoas_tipo_documento_personalizado_arquivado",
  "pessoas_tipo_documento_personalizado_reativado",
  "pessoas_vinculo_criado",
  "pessoas_vinculo_ativado",
  "pessoas_vinculo_encerrado",
  "pessoas_movimentacao_registrada",
  "pessoas_movimentacao_programada",
  "pessoas_movimentacao_efetivada",
  "pessoas_movimentacao_cancelada",
  "pessoas_movimentacao_retificada",
  "pessoas_alocacao_criada",
  "pessoas_alocacao_encerrada",

  // Etapa 3 — Jornada e Ponto Rastreável (ADR 0008). Mesma convenção.
  //
  // Verbos deliberadamente ausentes: `ponto.evento.alterado`/`.excluido` (o
  // evento é imutável — não há caminho de alteração a auditar) e
  // `ponto.periodo.fechado`/`.aprovado` (fechamento e aprovação estão fora
  // desta V1).
  //
  // `ponto_consultado` existe aqui, ao contrário de `pessoas.*`: ver dado de
  // jornada/presença é ação sensível por si (spec Etapa 3 §5.5), mesmo
  // critério de `audit_log_read` (ADR 0004, decisão 6).
  "ponto_evento_registrado",
  "ponto_ajuste_registrado",
  "ponto_consultado",

  // Etapa 2 — Documentos (metadados, sem conteúdo; ADR 0011, T008). Valor
  // persistido em português por ponto (`documentos.documento_metadado.criado`),
  // identificador Prisma com `_`. A trilha registra a ação e o id técnico do
  // recurso — nunca o rótulo/tipo documental (ADR 0011, decisão 10; DP-2E-12).
  "documentos_tipo_documento_criado",
  "documentos_tipo_documento_atualizado",
  "documentos_documento_metadado_criado",
  "documentos_documento_metadado_consultado",
  "documentos_documento_metadado_substituido",
  "documentos_solicitacao_documento_criada",

  // T030 — Perfil global `master_tecnico`. Registra toda consulta em escopo
  // GLOBAL do Master (fail-safe, como `organizacao_estrutura_consultada`), com
  // ação + tipo de recurso + id técnico — nunca dado pessoal.
  "master_consulta_global",
  // T221 — leitura de dado sensível (documentos, salários e contrato, dados
  // pessoais, contatos, ausências) pelo `master_tecnico`, que tem acesso
  // total. Só o tipo do recurso e o id do colaborador (ou do recurso).
  "master_leitura_sensivel",
  // T221 — conta `master_tecnico` criada ou promovida pelo comando de
  // servidor `provisionar:master` (ADR 0012). Só o id da conta.
  "master_conta_provisionada",
  // T221 — toda escrita do `master_tecnico` (acesso total): o tipo do
  // recurso, a empresa em que aconteceu e o id do registro. Nunca valores.
  "master_escrita",
  // T221 — Administração do Sistema › Armazenamento: salvar e testar a
  // conexão. Só o id da configuração; nunca endpoint, bucket ou chaves.
  "sistema_armazenamento_configuracao_alterada",
  "sistema_armazenamento_conexao_testada",
  // T221 — Administração do Sistema › Antivírus: salvar (inclusive ligar e
  // desligar) e testar. Só o id da configuração.
  "sistema_antivirus_configuracao_alterada",
  "sistema_antivirus_conexao_testada",

  // T038 — Cadastros: Horarios. Mesma convenção. A trilha registra ação + tipo
  // de recurso + id técnico — nunca o nome/descrição da tabela, o dia/hora
  // configurados, nem qualquer dado pessoal do colaborador vinculado.
  //
  // `horarios_consultado` existe (como `ponto_consultado`) porque saber qual
  // horário um colaborador cumpre é dado sensível de presença/jornada — leitura
  // auditada em regime fail-safe.
  "horarios_tabela_criada",
  "horarios_tabela_desativada",
  "horarios_tabela_reativada",
  // T182 — edição do nome e do código de uma jornada; só o id na trilha.
  "horarios_tabela_editada",
  "horarios_vinculo_criado",
  "horarios_vinculo_encerrado",
  "horarios_consultado",

  // T120 — Listagem paginada de contas de acesso (`GET /v1/users`). Regime
  // fail-safe (mesmo critério de `ponto_consultado`): a leitura já autorizada
  // nunca é bloqueada por falha de auditoria. Nunca registra e-mail, senha,
  // hash, token ou filtro sensível.
  "users_listed",

  // T125 — MFA TOTP. Nunca registra segredo, URI otpauth, QR, código digitado,
  // código de recuperação, token de challenge, hash nem material que permita
  // reconstruí-los (ADR 0004 §5) — só ator, papel, empresa e id técnico.
  "mfa_enrollment_started",
  "mfa_confirmed",
  "mfa_challenge_succeeded",
  "mfa_challenge_failed",
  "mfa_recovery_code_used",
  "mfa_reset_by_admin",

  // T139 — Central de Solicitações de Pessoas. Convenção pontilhada de Pessoas
  // (`pessoas.*`), uma ação por transição, como em `pessoas.movimentacao.*`:
  // uma única ação genérica esconderia, na trilha, qual decisão o RH tomou.
  //
  // O evento carrega ator, papel, empresa e o id TÉCNICO da solicitação —
  // nunca o tipo da solicitação (`atestado` revelaria dado de saúde por
  // inferência), nunca o vínculo/colaborador, nunca o motivo codificado e
  // nunca conteúdo, que aliás não existe nesta fundação.
  //
  // `pessoas_solicitacao_consultada` existe (como `ponto_consultado` e
  // `horarios_consultado`) porque saber que alguém consultou as solicitações de
  // uma pessoa é por si um dado de interesse — leitura auditada em regime
  // fail-safe.
  "pessoas_solicitacao_criada",
  "pessoas_solicitacao_enviada",
  "pessoas_solicitacao_cancelada",
  "pessoas_solicitacao_revisao_iniciada",
  "pessoas_solicitacao_informacao_solicitada",
  "pessoas_solicitacao_revisao_retomada",
  "pessoas_solicitacao_encaminhada",
  "pessoas_solicitacao_recusada",
  "pessoas_solicitacao_reaberta",
  "pessoas_solicitacao_consultada",

  // T151 — Gestor consultivo (ADR 0015). As quatro primeiras registram a
  // CONFIGURACAO do escopo pelo RH; `gestor_equipe_consultada` registra a
  // leitura feita dentro dele, em regime fail-safe, como `ponto_consultado`.
  // Nenhuma carrega nome, matricula ou a justificativa em texto.
  "gestor_conta_vinculada",
  "gestor_conta_desvinculada",
  "gestor_atribuicao_criada",
  "gestor_atribuicao_encerrada",
  "gestor_excecao_criada",
  "gestor_excecao_encerrada",
  "gestor_equipe_consultada",

  // T169 — Contatos do colaborador (ficha aprovada em 2026-10-16). TODA
  // consulta e auditada, com valor devolvido ou nao, alem de criacao e edicao;
  // tentativa recusada leva `result` diferente de `success`. Nenhum evento
  // carrega e-mail, celular ou telefone: resultado e NOMES de campos vivem em
  // `contato_colaborador_evento`, correlacionados por `request_id`.
  "pessoas_contato_criado",
  "pessoas_contato_atualizado",
  "pessoas_contato_consultado",

  // T177 — Dados pessoais e endereco do colaborador (Modulo 1 do cadastro).
  // Toda consulta, criacao e edicao deixa evento. Nenhum carrega valor
  // pessoal: categoria, resultado e NOMES dos campos vivem em
  // `dados_pessoais_colaborador_evento`, correlacionados por `request_id`.
  "pessoas_dados_pessoais_criados",
  "pessoas_dados_pessoais_atualizados",
  "pessoas_dados_pessoais_consultados",
  // T229 — Recrutamento: só ids (vaga, candidatura, talento, anotação,
  // currículo ou motivo) — nunca nome, e-mail, CPF, motivo escolhido ou texto.
  "recrutamento_vaga_criada",
  "recrutamento_vaga_editada",
  "recrutamento_vaga_publicada",
  "recrutamento_vaga_encerrada",
  "recrutamento_vaga_reaberta",
  "recrutamento_vaga_duplicada",
  "recrutamento_vaga_excluida",
  "recrutamento_candidatura_recebida",
  "recrutamento_candidatura_adicionada",
  "recrutamento_candidatura_movida",
  "recrutamento_candidatura_reprovada",
  "recrutamento_candidatura_reprovacao_desfeita",
  "recrutamento_candidatura_contratada",
  "recrutamento_candidatura_dados_corrigidos",
  "recrutamento_anotacao_criada",
  "recrutamento_anotacao_removida",
  "recrutamento_curriculo_baixado",
  "recrutamento_curriculo_trocado",
  "recrutamento_curriculo_verificado",
  "recrutamento_motivo_criado",
  "recrutamento_motivo_arquivado",
  "recrutamento_talento_cadastrado",
  "recrutamento_talento_adicionado_a_vaga",
  "recrutamento_talento_excluido",
  "recrutamento_talento_purgado",
  // T231 — Recrutamento (fatia 2): página de carreiras, importação, cadastro
  // pelo RH, exportações e pesquisa ao candidato. Só ids e a empresa.
  "recrutamento_carreiras_atualizada",
  "recrutamento_carreiras_imagem_trocada",
  "recrutamento_talento_importado",
  "recrutamento_talento_criado_pelo_rh",
  "recrutamento_candidatos_exportados",
  "recrutamento_talentos_exportados",
  "recrutamento_pesquisa_enviada",
  "recrutamento_pesquisa_respondida",
  // R-107 — o RH corrige os dados da pessoa no perfil do banco.
  "recrutamento_talento_dados_corrigidos",
  // T232 — ficha do candidato: roteiro próprio, documentos, edição de
  // anotação e o e-mail de retorno enviado depois. Só ids e a empresa.
  "recrutamento_roteiro_alterado",
  "recrutamento_documento_enviado",
  "recrutamento_documento_baixado",
  "recrutamento_anotacao_editada",
  "recrutamento_reprovacao_avisada",
  // T234 — Calendário do RH: só ids (evento ou empresa) — nunca título,
  // anotação, local, pessoas ou datas.
  "calendario_evento_criado",
  "calendario_evento_alterado",
  "calendario_evento_arquivado",
  "calendario_ocorrencia_alterada",
  "calendario_serie_dividida",
  "calendario_pendencia_marcada",
  "calendario_limite_alterado",
  // T238 — Suporte.
  "suporte_chamado_aberto",
  "suporte_mensagem_enviada",
  "suporte_situacao_alterada",
  "suporte_chamado_encerrado_automaticamente",
  "suporte_chamado_avaliado",
  "suporte_anexo_baixado",
  "suporte_configuracao_alterada",
  // T241 — Roadmap.
  "roadmap_sugestao_enviada",
  "roadmap_item_alterado",
  "roadmap_item_recusado",
  "roadmap_item_excluido",

  // T242 — conta reativada (R-223) e senha trocada no painel (R-225).
  "conta_reativada",
  "conta_senha_alterada",
  // T242 (R-227) — leitura de salário por qualquer papel (`resource`
  // "colaborador", id da pessoa) e toda exportação (`exportacao_<tipo>`).
  "pessoas_salario_consultado",
  "exportacao_registrada",
  // T245 — convite de conta pendente reenviado (R-03).
  "conta_convite_reenviado",
  // T258 — Folha de Pagamento (só ids e etiquetas; sem valores).
  "folha_configuracao_alterada",
  "folha_rubrica_registrada",
  "folha_rubrica_alterada",
  "folha_aberta",
  "folha_consultada",
  "folha_sincronizada",
  "folha_pessoas_incluidas",
  "folha_pessoa_removida",
  "folha_pessoa_observacao_alterada",
  "folha_lancamento_registrado",
  "folha_lancamento_alterado",
  "folha_lancamento_removido",
  "folha_enviada_para_conferencia",
  "folha_devolvida_para_ajustes",
  "folha_fechada",
  "folha_reaberta",
  "folha_excluida",
  "folha_colunas_salvas",
  // T258 (entrega 7) — holerites: só ids; nunca valor, nome ou CPF.
  "folha_holerite_enviado",
  "folha_holerite_consultado",
  "folha_holerite_conferido",
  "folha_holerite_desconferido",
  "folha_holerite_ligado",
  "folha_holerite_descartado",
  "folha_holerite_publicado",
  "folha_holerite_retirado",
  "folha_holerite_lembrado",
  "portal_holerite_confirmado",
] as const satisfies readonly AuditAction[];

/**
 * Tipo do recurso auditado — união de tipos no código, não enum de banco
 * (mesmo padrão de `AuthorizationResource`, ver
 * `auth/authorization/permission.types.ts`): extensível por módulo futuro
 * sem exigir migration. `action`/`result` são fechados por enum de banco
 * (ADR 0004 §5) porque representam a semântica de segurança do evento;
 * `resource` é só a etiqueta do tipo de dado afetado.
 */
export type AuditResource =
  // T151 — Gestor consultivo (ADR 0015). Entram sem migration, por `resource`
  // ser uniao no codigo. Identificam a CONFIGURACAO de escopo e a consulta
  // feita dentro dele — nunca a pessoa consultada.
  | "access_user_colaborador"
  | "atribuicao_gestor_equipe"
  | "excecao_acesso_gestor"
  | "gestor_equipe"
  | "access_user"
  | "access_session"
  | "access_password_reset_token"
  | "access_login_attempt"
  | "audit_event"
  // Etapa 1 — Fatia 1: entram sem migration, exatamente por `resource` ser
  // união no código. `estrutura_organizacional` identifica a leitura de
  // escopo amplo (spec §9, RI-2), não uma tabela.
  | "empresa"
  | "unidade_organizacional"
  | "departamento"
  | "area"
  | "equipe"
  | "cargo"
  | "centro_custo"
  | "estrutura_organizacional"
  // Etapa 1 — Fatia 2: entram sem migration, pelo mesmo motivo. Não há
  // `dado_restrito_colaborador`: essa categoria ficou fora da fatia
  // (Baseline V1, item 5), e etiquetar um recurso inexistente na trilha
  // sugeriria uma capacidade que o sistema não tem.
  | "colaborador"
  | "vinculo_funcional"
  | "movimentacao_funcional"
  | "alocacao_organizacional"
  // Etapa 3 — Jornada e Ponto. Não há `periodo_apuracao`: competência é campo
  // do evento, não entidade (Baseline Jornada V1, decisão 6).
  | "evento_ponto"
  | "ajuste_ponto"
  // Etapa 2 — Documentos: rótulos TÉCNICOS do tipo de recurso, nunca o
  // tipo/rótulo documental (ADR 0011, decisão 10; DP-2E-12).
  | "tipo_documento"
  | "documento_metadado"
  | "solicitacao_documento"
  // T038 — Cadastros: Horarios. Rótulos técnicos; nunca o nome/descrição da
  // tabela nem o dia/hora configurados.
  | "tabela_horario"
  | "vinculo_horario"
  // T125 — MFA TOTP: rótulo técnico do recurso. Nunca segredo/URI/código.
  | "access_mfa"
  // T139 — Central de Solicitações de Pessoas: rótulo técnico do recurso.
  // Nunca o tipo da solicitação, o motivo codificado ou o vínculo. Não há
  // rótulo para o evento de histórico: ele é parte da própria solicitação.
  | "solicitacao_pessoa"
  // T169 — Contatos do colaborador: rotulo tecnico do recurso. Nos eventos de
  // tratamento e nas negacoes produzidas pelo servico de contatos, o
  // `resourceId` e o id do COLABORADOR, inclusive sem contato gravado. As
  // negacoes genericas do `AuthorizationGuard` seguem o padrao transversal
  // existente e podem registrar `resourceId: null`. Nunca o valor de e-mail,
  // celular ou telefone.
  | "contato_colaborador"
  // T177 — Dados pessoais e endereco do colaborador: rotulo tecnico. O
  // `resourceId` e o id do COLABORADOR. Nunca um valor pessoal.
  | "dados_pessoais_colaborador"
  // T209 — rascunho da Nova admissao: o `resourceId` e o id do RASCUNHO.
  // Nunca nome, data ou qualquer valor do formulario.
  | "rascunho_admissao"
  // T209 — foto do colaborador: o `resourceId` e o id do COLABORADOR.
  | "foto_colaborador"
  // T213 — documento do colaborador com arquivo: o `resourceId` e o id do
  // DOCUMENTO. Nunca nome, categoria, tamanho, hash ou chave do objeto.
  | "documento_colaborador"
  // T217 — tipo de documento próprio da empresa: o `resourceId` é o id do
  // TIPO. Nunca o nome ou a orientação.
  | "tipo_documento_personalizado"
  // T215 — contrato do vinculo (edicao do colaborador): o `resourceId` e o
  // id do VINCULO. Nunca salario, nivel, registro ou qualquer valor.
  | "contrato_vinculo"
  // T230 — o organograma da empresa: posição do cartão e selo de gestor (o
  // `resourceId` é o id do COLABORADOR) e "Reorganizar automaticamente" (o id
  // da EMPRESA). Leituras e negações usam `organograma`. Nunca nome, cargo ou
  // posição.
  | "organograma_colaborador"
  | "organograma"
  // T215 — Férias e ausências: o `resourceId` é o id da AUSÊNCIA (no
  // registro e nas decisões) ou do COLABORADOR (consultas negadas). Nunca
  // tipo, datas, motivo ou observação.
  | "ausencia"
  // T215 — Salários: o `resourceId` é o id da ALTERAÇÃO salarial. Nunca
  // valor, cargo ou modelo de contrato.
  | "alteracao_salarial"
  // T215 — o arquivo anexado à ausência (negações do guard). O `resourceId` é
  // o id da ausência.
  | "anexo_ausencia"
  // T215 — escala do colaborador: o `resourceId` é o id da ESCALA (ou do
  // COLABORADOR nas negações). Nunca modelo, turno ou datas.
  | "escala_colaborador"
  // T215 — reinício do período aquisitivo: o `resourceId` é o id do
  // REINÍCIO (ou do COLABORADOR nas negações). Nunca data, motivo ou dias.
  | "reinicio_periodo"
  // T215 — política de férias: o `resourceId` é o id da POLÍTICA. Nunca
  // nome, regras ou pessoas.
  | "politica_ferias"
  // T215 — benefício e dependente: o `resourceId` é o id do registro.
  | "beneficio"
  | "dependente_colaborador"
  // T216 — a pesquisa (o `resourceId` é o id dela) e as respostas
  // individuais (id da pesquisa, ou do COLABORADOR na aba da ficha).
  | "pesquisa"
  | "resposta_pesquisa"
  // T218 — o PDI (o `resourceId` é o id dele, ou do COLABORADOR na aba da
  // ficha), o modelo de PDI e o arquivo anexado a um ponto (id do anexo).
  | "pdi"
  | "modelo_pdi"
  | "anexo_pdi"
  // T222 — Reuniões 1:1 e o lembrete aos gestores.
  | "reuniao_1a1"
  | "lembrete_1a1"
  // T223 — o relatório do ano do Dashboard (o `resourceId` é a empresa).
  | "relatorio_anual"
  // T219 — comentário da ficha do colaborador: o `resourceId` é o id do
  // COMENTÁRIO (ou do COLABORADOR nas negações). Nunca o conteúdo.
  | "comentario_colaborador"
  // T221 — Administração do Sistema: a área (negações do guard) e a
  // configuração do e-mail (`resourceId` "sistema") ou o envio de teste (id
  // do envio). Nunca senha, servidor, usuário ou endereço.
  | "administracao_sistema"
  | "configuracao_email"
  | "configuracao_armazenamento"
  | "configuracao_antivirus"
  | "email_envio"
  // T224 — Portal do colaborador: o convite e a alteração de dados pedida
  // (o `resourceId` é o id do registro; nas negações, o do colaborador).
  | "portal_convite"
  | "portal_alteracao_dados"
  // T224 (paridade) — pedido do Portal (dependente, conta, formação, troca).
  | "portal_pedido"
  // T225 — Mural do Portal (publicação, comentário moderado, imagem fixada).
  | "portal_mural"
  // T229 — Recrutamento: o recurso do RBAC (negações do guard) e cada
  // entidade (o `resourceId` é o id dela). Nunca dado pessoal.
  | "recrutamento"
  | "curriculo_candidato"
  | "recrutamento_vaga"
  | "recrutamento_candidatura"
  | "recrutamento_talento"
  | "recrutamento_anotacao"
  | "recrutamento_curriculo"
  | "recrutamento_motivo"
  // T231 — a página de carreiras e o envio de pesquisa ao candidato.
  | "recrutamento_carreiras"
  | "recrutamento_pesquisa"
  // T232 — pergunta do roteiro e documento extra da candidatura.
  | "recrutamento_roteiro"
  | "recrutamento_documento"
  // T234 — Calendário do RH: o recurso do RBAC (negações do guard, e o
  // limite e as pendências, com o id da EMPRESA) e o evento (o `resourceId`
  // é o id do EVENTO). Nunca título, anotação, local, pessoas ou datas.
  | "calendario"
  | "calendario_evento"
  // T238 — Suporte.
  | "suporte_chamado"
  | "suporte_anexo"
  | "configuracao_suporte"
  // T241 — Roadmap.
  | "roadmap_item"
  // T258 — Folha de Pagamento: o recurso do RBAC e os registros (o
  // `resourceId` é sempre um id). Nunca valor, nome ou justificativa.
  | "folha_pagamento"
  | "folha_pessoa"
  | "folha_lancamento"
  | "folha_rubrica"
  | "folha_configuracao"
  | "folha_holerite"
  // T242 (R-227) — o tipo da exportação (lista fechada).
  | ExportacaoAuditResource;

export type RecordAuditEventInput =
  | {
      actorType: "user";
      actorUserId: string;
      actorRole: AccessRole;
      companyId?: string | null;
      unitId?: string | null;
      teamId?: string | null;
      action: AuditAction;
      resource: AuditResource;
      resourceId?: string | null;
      ip: string | null;
      userAgent: string | null;
      result: AuditResult;
      requestId: string;
      correlationId?: string | null;
    }
  | {
      actorType: "system";
      /** Identificador técnico fixo da origem, ex.: "auth-service:login". */
      actorSystemId: string;
      companyId?: string | null;
      unitId?: string | null;
      teamId?: string | null;
      action: AuditAction;
      resource: AuditResource;
      resourceId?: string | null;
      ip: string | null;
      userAgent: string | null;
      result: AuditResult;
      requestId: string;
      correlationId?: string | null;
    };
