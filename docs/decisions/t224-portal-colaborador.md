# T224 — Portal do colaborador

**Data:** 01/12/2026 · **Estado:** em andamento (branch `codex/t224-portal`).

## Objetivo

Dar ao colaborador acesso individual às próprias informações e ao autoatendimento, ligado aos módulos do RH.

## Decisões

- **D1** — Login em tela única para RH e colaborador; cada perfil vai ao seu destino.
- **D2** — Convite por e-mail (fila da T221): individual pela ficha (com "aproveitar e convidar mais N") e em lote;
  link de uso único válido por 7 dias, reenviável; prévia do e-mail.
- **D3** — Ativação em 2 etapas: confirmar identidade pelo CPF; criar acesso (e-mail pessoal, telefone, senha com
  medidor de força e regras, confirmação e aceite de termos e privacidade). "Primeiro acesso" pelo e-mail com
  resposta neutra.
- **D4** — Acesso individual: o colaborador vê só os próprios dados, sempre na empresa do vínculo.
- **D5** — Escopo da 1ª versão: início (pendências e aniversariantes), calendário, minha escala e ponto, meus
  dados (edição com aprovação do RH), documentos, holerite, benefícios, férias e ausências (pedido com validação
  das regras na tela e no servidor), pesquisas, meu desenvolvimento (PDI e 1:1, sem IA) e solicitações.
- **D6** — Mural de comunicados fica para a fatia 2.
- **D7** — Sem IA no Portal.
- **D8** — "Alterar senha" no menu da conta; guarda global de edição em "Editar meus dados".
- **D9** — Celular: barra inferior com atalhos e folha "Mais".

## Requisitos

Mapeamento funcional completo (141 itens, agrupados por tela) mantido fora do Git durante a implementação; os
requisitos implementados e as limitações são registrados nesta seção ao final da entrega.
