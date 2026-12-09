# T239 — Arquivos do sistema no R2

**Data:** 09/12/2026 · **Estado:** em andamento na branch `claude/t239-r2-arquivos`, a partir do
squash da T238 em `main` (`67d44395`, PR #229). Sem PR.

## Objetivo

Diretriz da proprietária (09/12/2026): **todo arquivo do sistema fica no R2** privado. A validação
feita no mesmo dia achou um defeito e uma exceção, tratados aqui.

## Validação (09/12/2026, `main` em `67d44395`)

Já gravam no R2, pelo mesmo seletor (`escolherArmazenamentoDe{Documentos,Fotos}`: R2 por padrão,
memória recusada em produção): documentos e modelos de tipos do colaborador, foto do colaborador,
anexos de ausência e do PDI, evidências das pesquisas, imagens e vídeos do Mural, currículos,
imagem de carreiras e ficha do candidato, anexos do Suporte.

## Decisões

- **R-196 — Variáveis do ambiente chegam ao processo.** O `validateEnv` devolvia só as chaves do
  esquema, e o `ConfigModule` copia para `process.env` só o que a validação devolve. Toda variável
  lida direto de `process.env` e vinda só do arquivo `.env` (credenciais do R2, `EVOLLI_CHAVE_SEGREDOS`,
  SMTP, antivírus, intervalos dos agendadores, modos de armazenamento) nunca chegava ao processo:
  com o R2 configurado só no arquivo, todo envio respondia 503. Agora a validação confere as chaves
  do esquema e **repassa as demais sem mudança**. As travas continuam: `MIGRATE_DATABASE_URL`
  recusada, MFA e modo de demonstração em produção. Nos testes (`NODE_ENV=test`) o arquivo `.env` não é lido: vale só o ambiente
  do processo, como na CI.
- **R-197 — Foto de perfil da conta no R2.** Substitui a ADR 0018 pela
  [ADR 0022](../adr/0022-foto-de-perfil-da-conta-no-r2.md). A imagem regravada pelo servidor
  (JPEG 256×256, sem metadados) vai para o R2 numa chave fixa por conta; o banco guarda só a chave
  e a versão. Enviar e remover mexem no R2 dentro da transação que confere a versão do perfil:
  falha do R2 responde 503 e nada muda. Desativar a conta apaga a foto do banco e, em seguida, o
  objeto; se o R2 falhar nesse momento, a desativação vale e o objeto fica para a próxima remoção
  ou envio na mesma chave.
- **R-198 — Migração das fotos existentes.** Fotos antigas, ainda em bytes no banco, vão para o R2
  na primeira leitura e também numa varredura ao subir a API (em lotes, sem travar a subida). Depois
  de copiada, o banco apaga os bytes. Falha do R2 deixa a foto como está, para a próxima tentativa.

## Fora de escopo

Novos tipos de arquivo e mudanças nos módulos que já gravam no R2.
