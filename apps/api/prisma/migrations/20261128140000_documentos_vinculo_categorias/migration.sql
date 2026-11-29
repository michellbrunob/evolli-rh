-- ---------------------------------------------------------------------------
-- T217 — documentos por vínculo, tipos próprios da empresa e revisão.
-- Migration ADITIVA, parte 1 de 2 (2026-11-28): só os valores novos dos
-- enums existentes. Fica separada porque um valor acrescentado com
-- ALTER TYPE ... ADD VALUE não pode ser usado na mesma transação.
-- ---------------------------------------------------------------------------

-- AlterEnum
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'exame_admissional';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'reservista';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'comprovante_escolaridade';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'titulo_eleitor';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'foto_3x4';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'certidao_nascimento_filhos';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'vacinacao_filhos';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'declaracao_vale_transporte';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'certidao_casamento';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'contrato_prestacao_servicos';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'cartao_cnpj';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'contrato_social';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'documento_responsavel';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'comprovante_endereco_empresa';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'certidoes_negativas';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'inscricao_municipal';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'termo_compromisso_estagio';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'comprovante_matricula';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'historico_escolar';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'exame_medico';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'personalizado';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.documento_colaborador.revisao_aprovada';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.documento_colaborador.revisao_reprovada';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.documento_colaborador.correcao_pedida';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.tipo_documento_personalizado.criado';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.tipo_documento_personalizado.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.tipo_documento_personalizado.arquivado';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.tipo_documento_personalizado.reativado';
