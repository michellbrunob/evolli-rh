# T245 — Convites pendentes em Contas de acesso

**Data:** 10/12/2026 · **Estado:** em andamento na branch `claude/t245-reenviar-convite`, a partir do
squash da T242 em `main` (`31676f9c`, PR #235). Sem PR.

## Objetivo

Hoje o convite de uma conta do painel não tem volta: se o e-mail se perde, vence ou chega com o link
errado, não há como mandar outro, e a tela não mostra quem nunca entrou. A referência trata convites
pendentes com reenvio e cancelamento e mostra o último acesso de cada pessoa; isso já estava previsto
na R-233 (fatia 2 da T242). A proprietária decidiu em 10/12/2026 trazer essa parte agora, depois do
merge da T242.

## Decisões

| Item | Antes                                                              | Depois                                                                                                                                                                                                                                                     |
| ---- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-01 | A lista mostra "Ativa" para quem nunca entrou.                     | **Convite pendente**: conta ativa que nunca entrou no sistema (nenhuma sessão), criada por convite ou com senha. A situação aparece na lista no lugar de "Ativa". (Links anulados ficam marcados como usados, por isso o critério é a sessão, não o link.) |
| R-02 | A lista não mostra o último acesso.                                | Coluna **Último acesso**: data e hora da sessão mais recente da conta; "Nunca acessou" quando não há nenhuma.                                                                                                                                              |
| R-03 | Não há como reenviar o convite.                                    | **Reenviar convite** no menu da conta pendente, com confirmação que mostra o e-mail. Gera um link novo de 7 dias, de uso único; os links abertos da conta deixam de valer. O e-mail é o de boas-vindas da T244. A senha atual não muda.                    |
| R-04 | Para desistir de um convite, só desativando; o link segue valendo. | **Cancelar convite** no menu da conta pendente, com confirmação: desativa a conta e anula os links abertos. A conta pode voltar depois por "Reativar conta" (T242). Desativar qualquer conta também passa a anular os links de senha abertos.              |
| R-05 | —                                                                  | Quem reenvia é quem pode criar a conta com aquele papel (a mesma regra da reativação); quem cancela é quem pode desativar. Nunca a própria conta. Conta que já entrou ou está desativada não recebe reenvio (a tela não oferece, o servidor recusa).       |
| R-06 | —                                                                  | O reenvio fica na trilha de auditoria (ação própria, sem e-mail, token ou senha); o cancelamento é registrado como a desativação.                                                                                                                          |

## Regras que não mudam

- O convite continua valendo 7 dias e sendo de uso único; "Esqueci minha senha" continua disponível.
- A lista permitida e o limite diário de e-mails continuam valendo para o reenvio.
- O endereço dos links continua vindo de Configurações do sistema › E-mail (master).

## Fora de escopo

A tabela "O que cada perfil pode fazer" e os perfis por função (fatia 2 da T242), vagas limitadas e o
convite do Portal do colaborador, que já tem reenvio próprio.
