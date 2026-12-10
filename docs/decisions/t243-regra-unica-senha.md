# T243 — Regra única de senha para todas as contas

**Data:** 09/12/2026 · **Estado:** em andamento na branch `claude/t243-regra-unica-senha`, a partir
do squash da T241 em `main` (`7835f3e5`, PR #232). Sem PR. A T242 (perfis e permissões) segue em
outra branch.

## Objetivo

Uma só política de senha para todas as contas do Evolli RH, no painel e no Portal do colaborador,
com a mesma mensagem em todas as telas que criam, trocam ou redefinem senha.

## Motivo

Até aqui havia duas regras: o painel exigia pelo menos 15 caracteres, sem exigir letra nem número
(ADR 0003 §4); o Portal exigia pelo menos 8, com letra e número (T224). No aceite de um convite de
conta do painel, uma senha que atendia à regra do Portal foi recusada com uma mensagem que misturava
as duas regras.

## Decisão da proprietária (09/12/2026)

- **D1 Regra:** pelo menos 12 caracteres, com pelo menos uma letra e um número, nunca uma senha
  comum.
- **D2 Uma regra só:** a mesma regra e o mesmo limite máximo (256 caracteres, limite técnico contra
  abuso) para todas as contas — painel, convite de conta, redefinição, Portal (primeiro acesso e
  troca de senha) e o administrador técnico inicial.
- **D3 Contas existentes:** as senhas atuais continuam valendo, sem troca forçada; a regra nova vale
  na próxima criação, troca ou redefinição.

## Regras

- **S1** A API tem uma só política de senha, usada por todo ponto que grava senha. O comprimento
  conta caracteres (code points); qualquer letra Unicode vale como letra.
- **S2** Quando a senha é recusada, a resposta 422 traz o código `senha_fraca` e a lista do que
  faltou (`faltas`): `too_short`, `too_long`, `missing_letter`, `missing_number`,
  `common_password` e, na troca do Portal, `same_as_current`. Nunca o valor enviado.
- **S3** Todas as telas mostram a mesma ajuda: "Use pelo menos 12 caracteres, com letra e número.
  Evite senhas comuns." A tela confere o tamanho e a letra e o número antes de enviar e, quando o
  servidor recusa, diz exatamente o que faltou.
- **S4** Os dados sintéticos do seed e dos testes atendem à regra nova; nenhuma senha de banco
  de prévia é redefinida.

## Correção junto

Na prévia de desenvolvimento (React em modo estrito), a tela do link de senha lia o token duas
vezes e, na segunda, o endereço já estava limpo: o convite abria como "link não está completo". A
tela agora guarda o token e só depois limpa o endereço. Em produção o problema não aparecia.

## Documentação

A ADR 0003 §4 registra a revisão: de "mínimo 15, sem composição" (painel) e "mínimo 8, com letra e
número" (Portal) para a regra única desta decisão.
