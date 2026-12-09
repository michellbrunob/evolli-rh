# T240 — Segurança › Permissões de acesso nos padrões do sistema

**Data:** 09/12/2026 · **Estado:** em andamento na branch `claude/t240-permissoes-acesso`, a partir
do squash da T239 em `main` (`60bc1996`, PR #230). Sem PR.

## Objetivo

Reorganizar a apresentação da tela Segurança › Permissões de acesso (contas, papéis, convite,
desativação e redefinição de MFA) com os padrões visuais que o sistema já usa, sem mudar regra de
permissão, RBAC nem API.

## Levantamento (prévia, 09/12/2026, `main` em `60bc1996`)

- Os formulários (nova conta, alterar papel) e as confirmações (desativar, redefinir MFA) abriam
  como cartões no fim da página, abaixo da lista: quem clicava numa linha não via o que abriu.
- A coluna Ações empilhava até três botões por linha e cortava a tabela: rolagem lateral já em
  1440 px, com "Sua conta" e os botões pela metade.
- Aviso fixo de MFA em caixa amarela, com termos técnicos ("gates", "break-glass", "rollout").
- Descrição do cabeçalho com "backend"; filtros em `<select>` nativo com rótulo em cima.
- Paginação sempre visível, mesmo com uma página só; nenhuma contagem de contas.
- Sucesso só na criação, em texto solto; alterar papel, desativar e redefinir MFA não davam aviso.
- Estados de erro com selo "Erro" e moldura vermelha; estado vazio com "—" no lugar do ícone.

## Decisões (antes → depois)

Mudança só de apresentação e organização: os passos de cada ação continuam os mesmos (abrir,
preencher ou confirmar, enviar), e as mesmas chamadas da API saem com os mesmos dados.

- **R-199 — Cabeçalho.** Descrição técnica → "Quem entra no Evolli e com qual papel. Convide
  pessoas, troque o papel ou desative contas." Botão "Nova conta" com o ícone de adicionar, como
  as demais ações principais.
- **R-200 — Filtros.** `<select>` com rótulo em cima → barra única: pílulas de situação (Todas,
  Ativas, Desativadas, Bloqueadas, com `aria-pressed`, como no Suporte) e listas de escolha
  (`ui/ListaDeEscolha`) para Papel e, só para o master com mais de uma empresa, Empresa.
- **R-201 — Lista.** Tabela no cartão com borda, sem legenda visível e sem rolagem lateral:
  Conta (e-mail; "Sua conta" em pílula na própria linha), Papel, Empresa (master), Situação
  (pílula), Criada em e o menu "⋯" da linha (`DropdownMenu`, nome "Ações: <e-mail>"), com os
  itens que o papel permite: Alterar papel, Redefinir MFA (quando o servidor libera) e Desativar
  conta (só conta ativa). A própria linha não tem menu.
- **R-202 — Rodapé da lista.** Contagem com concordância ("1 conta", "6 contas"; "nesta página"
  quando há mais páginas) e Página anterior/Próxima página só quando existe outra página.
- **R-203 — Nova conta em painel lateral.** Cartão no fim da página → `Sheet` (painel lateral)
  "Nova conta de acesso", com o formulário de sempre (e-mail, forma de entrada, senha só quando
  escolhida, papel e empresa do master) e o rodapé fixo Cancelar / Criar conta. Fechar com dados
  digitados pede confirmação na própria janela; durante o envio, nada fecha.
- **R-204 — Alterar papel em janela.** Cartão → `Dialog` "Alterar papel" com o e-mail como
  subtítulo, a lista de papéis comuns e Cancelar / Salvar papel.
- **R-205 — Confirmações destrutivas.** Cartões → `Dialog` de confirmação destrutiva
  (`alertdialog`, foco inicial em Cancelar): "Desativar conta?" (botão "Desativar conta") e
  "Redefinir MFA?" (botão "Redefinir MFA"), com a consequência dita antes.
- **R-206 — Avisos.** Texto solto → `AvisoFlutuante` depois de cada ação concluída: "Convite
  enviado" (ou "Conta criada"), "Papel alterado", "Conta desativada", "MFA redefinido".
- **R-207 — MFA.** Caixa amarela com jargão → nota discreta, em linguagem simples, sob a lista:
  a verificação em duas etapas é opcional por enquanto e a redefinição aparece no menu da conta
  quando estiver ligada.
- **R-208 — Estados.** Erro → bloco com borda (como no Suporte), mensagem e "Tentar novamente";
  vazio e sem permissão → `EmptyState` com ícone, sem moldura dupla; vazio com filtro diz para
  mudar os filtros.

## Fora de escopo

Regras de permissão, RBAC, endpoints e contrato da API (nenhum papel ganha ou perde ação).
