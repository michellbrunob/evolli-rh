# T246 — Senha com mínimo de 8 caracteres

**Data:** 10/12/2026 · **Estado:** em andamento na branch `claude/t246-senha-minimo-8`, a partir do
squash da T245 em `main` (`67953661`, PR #236). Sem PR.

## Objetivo

Revisar a regra única de senha da [T243](t243-regra-unica-senha.md): o mínimo passa de 12 para 8
caracteres.

## Decisão da proprietária (10/12/2026)

- **D1.** "A senha será de no mínimo 8 caracteres." Vale para todas as contas — painel, convite,
  redefinição, reativação, troca em Meu Perfil, Portal do colaborador e administrador técnico
  inicial — com a mesma regra e a mesma mensagem.
- **D2.** O resto da regra única continua: ao menos uma letra e um número, nunca uma senha comum,
  máximo de 256 caracteres; a recusa diz exatamente o que faltou.
- **D3.** As senhas atuais continuam valendo; nada força troca.

## Regras

- **S1.** Senha válida: 8 a 256 caracteres (contados por caractere visível, não por byte), com ao
  menos uma letra e um número, fora da lista de senhas comuns.
- **S2.** A ajuda das telas passa a ser "Use pelo menos 8 caracteres, com letra e número. Evite
  senhas comuns."
- **S3.** A lista de senhas comuns ganha as senhas de 8 a 11 caracteres com letra e número que a
  regra sozinha deixaria passar (por exemplo, `senha123` e `abc12345`).

## Documentação

ADR 0003 §4 revisada nesta tarefa.
