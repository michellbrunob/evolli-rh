# T242 — Perfis e parametrização das permissões de acesso

**Data:** 09/12/2026 · **Estado:** aberta na branch `claude/t242-perfis-permissoes`, a partir do
squash da T241 em `main` (`7835f3e5`, PR #232). Sem PR. A proprietária decidiu em 09/12/2026 (seção
"Decisões da proprietária"). **Escopo da T242: a fatia 1**, antes da produção. A fatia 2 fica para a
tarefa seguinte, já com as decisões tomadas aqui.

## Objetivo

Verificar se os papéis e as permissões do Evolli estão adequados às rotinas de RH e DP e às boas
práticas de sistemas (menor privilégio, segregação de funções, necessidade de conhecer da LGPD), e
parametrizar o que faltar. A T240 só reorganizou a tela; esta tarefa trata das regras.

## Verificação do estado atual

### O que já está adequado

- Toda rota nega por padrão e declara recurso e ação; o papel é conferido no servidor, nunca só na
  tela.
- Escopo por empresa em todo dado de negócio; o gestor vê só a equipe atribuída; o colaborador entra
  só no Portal, com os próprios dados.
- Ninguém altera o próprio papel; os papéis internos e de controle não podem ser atribuídos pelas
  rotas comuns; o master técnico nasce só por comando de servidor.
- Senha longa com lista de senhas comuns; sessão de 8 horas com 30 minutos de inatividade; limite de
  tentativas por e-mail e endereço; convite com validade de 7 dias.
- Trilha de criação de conta, troca de papel, desativação, acesso negado, leitura de dados pessoais
  e download de documento.

### O que não está adequado

| #   | Achado                                                                                                                                              | Risco |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| A1  | A verificação em duas etapas está desligada para todos, inclusive para quem vê salário e documento e para o master técnico.                         | Alto  |
| A2  | O DP desativa qualquer conta da empresa, inclusive a do RH. O RH cria outro RH sem segunda pessoa. Nada impede tirar o último RH ativo da empresa.  | Alto  |
| A3  | Conta desativada não volta: não há reativação.                                                                                                      | Médio |
| A4  | O master técnico lê e escreve dados de negócio de todas as empresas, e a trilha dele só é lida por ele mesmo.                                       | Alto  |
| A5  | No cliente não existe o perfil de responsável pela conta: o topo é o RH, e o que passa disso depende da operação do Evolli.                         | Alto  |
| A6  | Não há perfil só de consulta. `financeiro`, `auditor` e `dpo` existem, mas não podem ser atribuídos e quase nada leem. Quem só consulta vira RH/DP. | Alto  |
| A7  | RH e DP são quase o mesmo papel: os dois leem e escrevem salário, documentos, ponto, PDI, pesquisas e comentários.                                  | Médio |
| A8  | RH e DP leem as respostas individuais das pesquisas.                                                                                                | Médio |
| A9  | Leitura de salário pelo RH/DP e exportações (PDI, 1:1) não vão para a trilha. Ninguém do cliente consegue ler a trilha, e ela não tem tela.         | Médio |
| A10 | Quem usa o painel não troca a própria senha (só pelo "Esqueci minha senha") nem encerra as outras sessões.                                          | Médio |
| A11 | Não foi possível confirmar que a troca de papel encerra as sessões abertas da conta.                                                                | Médio |
| A12 | Sobras: unidade e equipe gravadas na conta sem efeito; situação "bloqueada" que nada atribui; itens de menu que o servidor nega; comentários velhos | Baixo |

### Comparação com a referência

A referência usa três níveis (quem administra a conta, quem edita, quem só consulta), uma tabela
"o que cada papel pode fazer", vagas limitadas, convites pendentes com reenvio e cancelamento, último
acesso por pessoa, troca de senha na própria conta e código de confirmação opcional no login.

O Evolli é mais forte na base (escopo por empresa e por equipe, negação por padrão, trilha) e mantém
a diretriz aprovada em 18/11/2026: **não copiar os três níveis**, e sim perfis prontos por função
sobre o RBAC. Faltam, em relação à referência: o perfil de quem administra a conta (A5), o perfil só
de consulta (A6), a tabela de perfis na tela, a gestão de convites pendentes, o último acesso e a
troca de senha no painel (A10).

## Decisões

### Fatia 1 — Proteções de conta e credencial (aprovada; escopo da T242)

| Item  | Antes                                               | Depois                                                                                                                                                                                                                           |
| ----- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-221 | DP desativa qualquer conta da empresa.              | Regra fechada: o RH desativa qualquer conta da própria empresa; o DP desativa só contas de colaborador e de gestor; ninguém desativa a própria conta. O master técnico segue como está.                                          |
| R-222 | Nada protege o último responsável.                  | A empresa nunca fica sem uma conta de RH ativa: desativar ou rebaixar a última é recusado, com trava por empresa contra pedidos simultâneos.                                                                                     |
| R-223 | Conta desativada não volta.                         | "Reativar conta" no menu da linha desativada, por quem pode criá-la (RH e master técnico), com trilha. A conta volta com o mesmo papel e empresa; a senha antiga não vale: convite por e-mail ou senha inicial.                  |
| R-224 | Não confirmado se a troca de papel encerra sessões. | Trocar o papel encerra na hora as sessões abertas da conta, com teste que prova.                                                                                                                                                 |
| R-225 | Senha do painel só pelo "Esqueci minha senha".      | Configurações › Meu perfil: "Alterar senha" (atual + nova, com limite de tentativas; as outras sessões terminam) e "Sair de todos os dispositivos" (inclusive este).                                                             |
| R-226 | Duas etapas desligada para todos.                   | **Adiada** (decisão de 09/12/2026): fica para uma etapa seguinte e não entra na T242. Segue a exceção T132 (lançamento sem duas etapas obrigatória).                                                                             |
| R-227 | Leitura de salário e exportações fora da trilha.    | Leitura de salário (histórico, contrato e Portal) e toda exportação (PDF do PDI e da 1:1 no servidor; planilhas, CSV, PDF e impressões no navegador, registradas antes de o arquivo sair) entram na trilha, para qualquer papel. |

A senha inicial da reativação (R-223) e a troca de senha (R-225) seguem a regra única da T243
([t243-regra-unica-senha.md](t243-regra-unica-senha.md)): 12+ caracteres, com letra e número, nunca
uma senha comum; na troca, diferente da atual. A tela diz exatamente o que faltou.

### Fatia 2 — Perfis por função (tarefa seguinte)

| Item  | Antes                                                    | Depois                                                                                                                                                                              |
| ----- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-228 | Sem responsável pela conta no cliente.                   | Perfil **Responsável pela conta**: administra contas e empresas e lê a trilha da própria empresa. Criar empresa passa para ele.                                                     |
| R-229 | Sem perfil de consulta.                                  | **Financeiro** (remuneração, benefícios, centro de custo, relatórios) e **Auditoria/DPO** (leitura e trilha): só leitura.                                                           |
| R-230 | RH e DP quase iguais.                                    | Três perfis: **RH**, **DP** e **RH e DP**. RH e DP escrevem cada um na própria rotina e só leem a do outro (tabela abaixo); **RH e DP** soma os dois, para quem acumula as funções. |
| R-231 | RH e DP leem respostas individuais de pesquisa.          | Só o perfil que conduz a pesquisa lê respostas individuais, e nunca das anônimas.                                                                                                   |
| R-232 | Master técnico escreve dados de negócio de toda empresa. | **Retirada.** O master técnico permanece como está: conta de administração, com as regras atuais, fora das listas de contas do cliente.                                             |
| R-233 | Tela sem tabela de perfis, convites e último acesso.     | Permissões de acesso ganha "O que cada perfil pode fazer", último acesso e convite pendente com reenviar e cancelar.                                                                |
| R-234 | Trilha sem tela.                                         | Segurança › Registros de auditoria, para Responsável pela conta e Auditoria/DPO, só da própria empresa.                                                                             |
| R-235 | Sobras do achado A12.                                    | Remover o que não tem efeito e alinhar menu e comentários ao que o servidor faz.                                                                                                    |

**R-230 — divisão proposta entre RH e DP**

| Rotina                                                            | RH      | DP      |
| ----------------------------------------------------------------- | ------- | ------- |
| Admissão, desligamento, contrato, salário, dados bancários        | Lê      | Escreve |
| Ponto, jornada, escala, férias e ausências                        | Lê      | Escreve |
| Documentos do colaborador e holerites, benefícios e dependentes   | Lê      | Escreve |
| Recrutamento, desenvolvimento (PDI, 1:1), pesquisas e comentários | Escreve | Não vê  |
| Solicitações, mural e calendário                                  | Escreve | Escreve |
| Estrutura (unidades, departamentos, cargos) e contas de acesso    | Escreve | Lê      |

## Decisões da proprietária (09/12/2026)

1. **A fatia 1 entra antes da produção:** sim.
2. **Quem acumula RH e DP:** um perfil só, "RH e DP" (R-230). A conta continua com um papel.
3. **Duas etapas:** obrigatória já na entrada em produção, sem prazo de adaptação (R-226).
   **Revista no mesmo dia, durante a execução:** as duas etapas ficam para as próximas etapas e não
   serão usadas agora. A R-226 sai da T242; vale a exceção T132 da Spec.
4. **Divisão entre RH e DP:** vale em parte. A empresa tem RH e DP, e a gerente de RH também
   exerce o DP: ela usa o perfil "RH e DP". A tabela da R-230 é conferida linha a linha com a
   proprietária na abertura da fatia 2.
5. **Master técnico:** permanece como está, conta de administração com as regras atuais, e não
   aparece nas listas de contas e de usuários do cliente (R-232 retirada).

### Conferência das decisões contra o código

- **Duas etapas (R-226):** o cadastro do fator, os códigos de recuperação e a segunda etapa do
  login já existem; estão desligados por um interruptor do ambiente, e nada obriga perfil algum.
  Ligar exige, no ambiente de produção, o interruptor e a chave de cifragem do fator, que é
  configuração da operação e não entra no repositório. O cadastro mostra a chave para digitar; não
  há código para escanear.
- **Troca de papel (R-224):** a troca não encerra as sessões da conta; a desativação encerra.
- **Master técnico (decisão 5):** o cliente já não vê contas master na lista. Quem é master vê as
  outras contas master na lista geral quando não há empresa escolhida, e em Administração do Sistema
  › Contas internas. A T242 confere, com teste, que nenhuma lista do cliente mostra conta master.
- **Perfil "RH e DP" (decisão 2):** é um papel novo, com migração; fica na fatia 2, porque a fatia
  1 não tira nenhuma permissão de quem hoje é RH.

## Fora do escopo

- Permissão configurável por pessoa ou por tela: os perfis continuam fixos, que é o que mantém a
  regra auditável.
- Limite de vagas por conta, que é decisão comercial.
- Entrada por provedor externo.

## Impacto

Mudança de regra: cada item aprovado atualiza a Spec, o Plano e, quando tocar o papel global, a
Constituição, antes da implementação. Testes primeiro, com prova por mutação, por item.
