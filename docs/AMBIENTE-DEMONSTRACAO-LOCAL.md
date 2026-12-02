# Ambiente local de demonstração

> **Desenvolvimento. Demonstração local. Dados exclusivamente sintéticos.**
> Proibido para informação real de pessoa, empresa ou contrato. **Não equivale
> a homologação nem a produção**, e nada aqui autoriza afirmar prontidão para
> uso real.

Serve para abrir uma cópia estável da `main` e navegar visualmente pelo que já
está integrado, enquanto o desenvolvimento continua em branches isoladas.

O que já dá para navegar, tela a tela, está em
[GUIA-VISUAL-FUNCIONALIDADES.md](./GUIA-VISUAL-FUNCIONALIDADES.md).

**Nada é publicado na rede.** Banco, API e web escutam só em `127.0.0.1`. A
restrição da API é verificada pelo próprio servidor (`EVOLLI_DEMO_MODE`), não
pela documentação: com o modo de demonstração ligado, qualquer host diferente
de `127.0.0.1` impede a API de subir, e o modo é recusado com
`NODE_ENV=production`.

## Pré-requisitos

- **Docker Desktop** em execução (o PostgreSQL vem do `docker-compose.yml` da raiz).
- Node 24 LTS e pnpm 10, como no resto do repositório (versão em `.nvmrc`).
- As portas da API e da web livres. Elas são **fixas por execução**, de
  propósito: subir calado em outra porta esconderia qual ambiente está aberto.
  A web é sempre **5173**; a API é **3000** por padrão e configurável por
  `PORT` (ver "Escolher a porta da API").

## Preparação (uma vez) — Windows / PowerShell

Todos os comandos rodam na raiz do repositório. O caminho pode ter espaço
(`C:\MB\Sistema RH\Evolli RH`) — nenhum passo depende de aspas manuais.

```powershell
Copy-Item .env.example .env
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\api\.env.migrate.example apps\api\.env.migrate
```

Agora escolha **duas senhas locais quaisquer** — uma para `evolli_migrator`,
outra para `evolli_app` — e edite os três arquivos. Eles não são versionados.

| Arquivo                 | Linha a ajustar                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `.env`                  | `POSTGRES_PASSWORD=` senha do usuário administrador do container                                           |
| `apps\api\.env`         | `DATABASE_URL=postgresql://evolli_app:SENHA_APP@127.0.0.1:5432/evolli_rh_dev?schema=app`                   |
| `apps\api\.env.migrate` | `MIGRATE_DATABASE_URL=postgresql://evolli_migrator:SENHA_MIGRATOR@127.0.0.1:5432/evolli_rh_dev?schema=app` |

**Não é preciso exportar nada no shell.** O comando descobre as senhas dos dois
papéis a partir dessas URLs, o que também impede que o papel do banco e o
arquivo da API fiquem com senhas diferentes. Se a senha tiver caractere
especial (`&`, `^`, `%`, espaço), escreva-a **percent-encoded** na URL — por
exemplo `a&b` vira `a%26b`. Se preferir, defina `EVOLLI_MIGRATOR_PASSWORD` e
`EVOLLI_APP_PASSWORD` no ambiente do processo e elas têm precedência:

```powershell
$env:EVOLLI_MIGRATOR_PASSWORD = "uma-senha-local-qualquer"
$env:EVOLLI_APP_PASSWORD      = "outra-senha-local-qualquer"
```

Nenhuma senha vai para a linha de comando em nenhum passo: as credenciais dos
papéis chegam ao `psql` por **entrada padrão**, e o orquestrador recusa, em
tempo de execução, qualquer argumento que não seja literal.

Os dois papéis também não se cruzam: o processo de migration recebe só a
conexão do `evolli_migrator` (a do `evolli_app` é substituída por um destino
inalcançável, como na CI), e o processo da API nunca recebe a credencial de
DDL — `validateEnv` recusa subir se ela aparecer.

<details>
<summary>Alternativa: bash / zsh (Linux, macOS, Git Bash)</summary>

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/api/.env.migrate.example apps/api/.env.migrate
# opcional, só se não quiser a senha dentro das URLs:
export EVOLLI_MIGRATOR_PASSWORD="uma-senha-local-qualquer"
export EVOLLI_APP_PASSWORD="outra-senha-local-qualquer"
```

</details>

### Instalar as dependências

Com **Node 24** (o do `.nvmrc`) e **pnpm 10** (o major do `packageManager`):

```powershell
pnpm install --frozen-lockfile
```

**Não é preciso rodar `prisma generate` à mão.** No Windows, o Prisma 5.22
gravava o client do banco na raiz de `node_modules` durante a instalação, e o
typecheck da API quebrava até um `generate` manual. Desde a T171, o
`postinstall` da API gera o client no lugar certo em qualquer sistema e, se não
conseguir, a instalação **falha com a causa** em vez de seguir quebrada. Detalhes
em [`docs/decisions/t171-ambiente-local-node24.md`](./decisions/t171-ambiente-local-node24.md).

## Subir o ambiente

```powershell
pnpm demo:up
```

Um comando, oito passos nomeados:

| Passo | O que faz                                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------------------------- |
| 1/8   | Pré-requisitos: Node e pnpm nas versões do repositório, Docker, arquivos de conexão, hosts locais, portas livres |
| 2/8   | PostgreSQL local (`docker compose up -d`) e espera ficar pronto                                                  |
| 3/8   | Papéis, schema e extensões (`infra/postgres/`)                                                                   |
| 4/8   | Migrations (`prisma migrate deploy`), só com a credencial de migration                                           |
| 5/8   | API em `127.0.0.1:<PORT>` e espera `/v1/health/ready`                                                            |
| 6/8   | Conta de bootstrap e seed sintético                                                                              |
| 7/8   | Web em `127.0.0.1:5173`, com porta estrita, e verificação HTTP                                                   |
| 8/8   | Verificação final: banco, API e web respondendo — só então "pronto"                                              |

**Nenhuma falha é escondida.** Qualquer passo que quebre encerra o comando com
código diferente de zero dizendo **qual passo**, **qual causa** e **qual é o
próximo procedimento seguro** — e encerra API e web antes de sair, para não
deixar processo órfão. Senhas e strings de conexão nunca são impressas.

Ao final, e só depois das três verificações, o comando imprime os endereços
que ele **realmente verificou** — a web em `127.0.0.1:5173` e a API em
`127.0.0.1:<PORT>`.

### Escolher a porta da API

A porta 3000 é apenas o padrão. Se ela pertencer a outro serviço da máquina, o
passo 1/8 **para antes de subir qualquer coisa**, dizendo qual porta está
ocupada — ele não escorrega para outra porta calado. Escolha então uma livre:

```powershell
Get-NetTCPConnection -LocalPort 3000,3001,3002,5173 -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess
$env:PORT = "3002"
pnpm demo:up
```

`PORT` vale para a execução inteira: a API escuta nela, a verificação de saúde
bate nela e o proxy da web é apontado para ela — não há nada a ajustar à mão.

> **Nesta máquina a demonstração usa `PORT=3002`.** As portas 3000 e 3001
> pertencem a **outros serviços do proprietário** (a Intranet Reserva Fiscal e
> mais um serviço Node), que ficam de pé e **não devem ser encerrados** para
> dar lugar à demonstração. A 5173 está livre e continua sendo a da web.

## Encerrar

A janela em que você rodou `pnpm demo:up` **fica ocupada** enquanto o ambiente
está no ar: é ela que segura a API e a web, e é nela que aparecem os logs dos
dois servidores.

- **`Ctrl+C` nessa janela** encerra API e web, inclusive os processos filhos
  (no Windows a árvore inteira é encerrada, não só o `cmd.exe` intermediário).
- **O banco continua de pé** de propósito, para a próxima subida ser rápida.
  Para pará-lo também:

  ```powershell
  docker compose stop
  ```

- Se por algum motivo sobrar algo escutando, confira e encerre:

  ```powershell
  Get-NetTCPConnection -LocalPort 3002,5173 -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess
  ```

Subir de novo depois disso é só rodar `pnpm demo:up`. Se uma das portas ainda
estiver ocupada, o passo 1/8 avisa e não sobe nada — de propósito.

## Perfis sintéticos

Senha única para todos: **`Demonstracao-Local-Evolli-2026`**

O domínio `evolli.local` é reservado e não roteável — nenhum destes e-mails
existe. A senha é deliberadamente autodescritiva: quem a vir num log sabe que é
de demonstração.

| E-mail                          | Papel            | Empresa    | Para que serve                                                                                                                                                                                                                                                                                                   | Limite esperado                                                                                                                                                   |
| ------------------------------- | ---------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `master.demo@evolli.local`      | `master_tecnico` | — (global) | Criar empresas e contas; enxergar as duas empresas                                                                                                                                                                                                                                                               | Nas Solicitações de Pessoas, lê e **não muta**                                                                                                                    |
| `rh.alfa@evolli.local`          | `rh`             | Demo Alfa  | Papel operador da maior parte das telas funcionais                                                                                                                                                                                                                                                               | Só enxerga a Alfa                                                                                                                                                 |
| `rh.beta@evolli.local`          | `rh`             | Demo Beta  | Contraprova de isolamento: mesmas telas, outro escopo                                                                                                                                                                                                                                                            | Recursos da Alfa respondem 404, nunca 403                                                                                                                         |
| `dp.alfa@evolli.local`          | `dp`             | Demo Alfa  | Diferença de capacidade entre DP e RH                                                                                                                                                                                                                                                                            | Sem capacidade nas Solicitações de Pessoas                                                                                                                        |
| `gestor.alfa@evolli.local`      | `gestor`         | Demo Alfa  | Papel consultivo (`PD-SOL-01`, ADR 0015). Desde a T151 **tem escopo real**: enxerga, por API, `DEMO-A-0201` — o único colaborador alocado na equipe `TURNOA`, que o seed lhe atribui. Não enxerga `DEMO-A-0202`, que está na mesma empresa em `TURNOB`, nem `DEMO-A-0002`, que está alocado sem equipe           | Somente leitura, e só dentro da equipe atribuída. Sem interface web (T151 é backend); sem resumo de jornada e sem andamento de solicitações (adiados para a T152) |
| `colaborador.alfa@evolli.local` | `colaborador`    | Demo Alfa  | Portal do colaborador (T224): ligada à pessoa sintética `DEMO-A-0202`, com reajuste salarial, 2 documentos, 1 holerite, escala publicada (14 dias), 2 pedidos de férias (1 pendente, 1 aprovado) e 1 benefício; documentos e holerite só com armazenamento e antivírus configurados (senão o seed avisa e segue) | Vê só os próprios dados no Portal; as telas do painel continuam negadas                                                                                           |

Há ainda `admin.demo@evolli.local` (`admin_tecnico`), criada pelo bootstrap. Ela
existe por exigência do provisionamento e **não** cria empresas.

### Por que estas credenciais não vazam para produção

Quatro travas, todas verificadas em código:

1. O seed exige `EVOLLI_DEMO_SEED="confirmo-ambiente-local"` no ambiente do
   processo. Nenhum pipeline dispara isso sem alguém escrever a frase.
2. A API alvo precisa estar em `127.0.0.1`, `localhost` ou `::1` — conferido no
   CLI **e** dentro do módulo do seed.
3. O `DATABASE_URL` precisa apontar para host local.
4. `EVOLLI_DEMO_MODE=true` é **recusado** com `NODE_ENV=production`, e com ele
   ligado a API só aceita escutar em `127.0.0.1`.

Qualquer uma que falhe encerra o processo com erro. Nenhum segredo real é
versionado, e o CLI do seed é excluído do artefato de build da API
(`tsconfig.build.json`), então não viaja para `dist/`.

## Dados sintéticos criados

Duas empresas (**Demo Alfa** e **Demo Beta**), cada registro com a marca `Demo`
no nome. Na Alfa: unidade, dois departamentos, área, equipe, cargo, centro de
custo, duas equipes e uma tabela de horário. Quatro colaboradores: um com
**um** vínculo e outro com **dois** — que é exatamente a diferença que as telas
tratam (um resolve sozinho; dois exigem escolha explícita) — mais `DEMO-A-0201`
e `DEMO-A-0202`, criados para o cenário do gestor. Na Beta, o mínimo para
provar isolamento.

**As admissões sintéticas vêm efetivadas (T147).** Admitir, por contrato, não
ativa ninguém: o colaborador nasce `inativo`, o vínculo nasce `previsto` e a
**alocação organizacional** — cargo e lotação vigentes — só existe depois de
efetivar a movimentação de admissão. Enquanto o seed não efetivava, a
demonstração abria com todo mundo inativo e com "Sem alocação registrada" em
Dados contratuais: parecia defeito, e não era.

O seed efetiva **um** vínculo por colaborador — o índice de vínculo ativo único
recusaria o segundo. `DEMO-A-0003` fica deliberadamente em `previsto`: é ele
que dá à demonstração um exemplo de vínculo ainda não efetivado ao lado de um
já ativo do mesmo colaborador. `DEMO-A-0001` recebe cargo, para que "Cargo
vigente" apareça preenchido em pelo menos um caso.

`DEMO-A-0201` e `DEMO-A-0202` são os **únicos** registros sintéticos que nascem
com `equipeId`, e existem só para o cenário do gestor. Separados dos demais de
propósito: o seed é idempotente pelo efeito, então acrescentar equipe ao corpo
da admissão de `DEMO-A-0002` não mudaria nada nos bancos onde ele já foi criado
— e são justamente esses que precisam convergir.

O cenário fica explícito em três níveis: `DEMO-A-0201` **dentro** da equipe
`TURNOA`; `DEMO-A-0202` em **outra equipe** (`TURNOB`), mesma empresa;
`DEMO-B-0001` em **outra empresa**. O registro em `TURNOB` é a contraprova que
importa — alguém _sem equipe nenhuma_ também ficaria invisível ao gestor, mas
isso não provaria que a consulta filtra por equipe, e sim que não havia o que
mostrar. O seed **confere** essa composição ao final e falha se ela não se
confirmar, em vez de entregar um gestor com equipe vazia.

**Não são criados:** conteúdo de documento, anexo, biometria, diagnóstico, CID,
dado clínico, MFA, nem qualquer acesso a serviço externo ou R2.

O seed é **idempotente**: cada passo procura antes de criar e reusa o que achar,
varrendo **todas** as páginas da listagem — inclusive depois que o banco local
passar de 100 registros de algum tipo, por causa dos cadastros que você mesmo
fizer navegando. Rodar de novo converge para o mesmo conjunto, sem duplicar, e
sem tocar em nada que não seja do conjunto sintético. Ele **nunca apaga** —
`solicitacao_pessoa` e `audit_event` têm `DELETE` revogado no banco, e um seed
que apagasse para recriar não conseguiria rodar duas vezes.

Rodar o seed isoladamente, com a API já de pé:

```powershell
$env:EVOLLI_DEMO_SEED = "confirmo-ambiente-local"
pnpm --filter @evolli/api run seed:demo
```

## Separação entre demonstração e desenvolvimento

- A demonstração **sempre** usa uma cópia estável da `main`.
- O desenvolvimento acontece em branch ou worktree isolada, nunca no diretório
  que está sendo demonstrado.
- Mudança em branch **não aparece** na demonstração antes do merge.
- Depois de cada merge, a demonstração é atualizada pelo procedimento abaixo —
  nunca por edição manual do banco.
- Recriar dados é **operação explícita** (ver o final desta seção), jamais
  automática.

### Atualizar depois de um merge

Encerre o ambiente (`Ctrl+C`) e, na mesma janela:

```powershell
git checkout main
git pull --ff-only
pnpm install
pnpm demo:up
```

`pnpm install` é barato quando nada mudou; rodá-lo sempre evita o erro de
esquecer que o lockfile mudou. O passo 4/8 reaplica migrations pendentes e o
6/8 reexecuta o seed; como ambos são idempotentes, rodar de novo é seguro.

O SHA demonstrado é impresso pelo próprio `pnpm demo:up` no passo final. Para
conferir separadamente:

```powershell
git rev-parse --short HEAD
Invoke-RestMethod http://127.0.0.1:3002/v1/health/ready   # ajuste para a sua PORT
```

### Recriar os dados do zero

Destrutivo e **manual por decisão**, nunca automático:

```powershell
docker compose down -v   # apaga o volume do Postgres LOCAL de demonstração
pnpm demo:up
```

Confira antes que o `docker compose` em uso é o da raiz deste repositório. Não
existe nenhum comando neste projeto que apague banco sem ser explicitamente
chamado por uma pessoa, e nenhum aponta para host que não seja local.

## Limitações conhecidas

- **Nem tudo que aparece no menu é funcional.** A maior parte das telas ainda é
  demonstrativa, sem persistência. O
  [guia visual](./GUIA-VISUAL-FUNCIONALIDADES.md) diz, tela a tela, o que é o quê.
- **Sem MFA.** O seed não habilita segundo fator para nenhuma conta.
- **Sem ESS.** Não há autoatendimento do colaborador. O vínculo `DP-23` entre conta
  e pessoa passou a existir na T151, mas é pré-condição do Portal do Colaborador,
  não autorização: o autoatendimento continua sem decisão própria.
- **MSS parcial, e só por API.** A T151 entregou a fundação do gestor consultivo
  (ADR 0015): o gestor enxerga a equipe atribuída em `GET /v1/gestor/equipe`.
  **Não há tela** — a interface é tarefa posterior. Um gestor sem atribuição vê
  lista vazia, que é o comportamento correto, não um defeito.
  A rota **não aceita parâmetro**: o escopo é sempre o vigente na data do
  servidor, e `?dataReferencia=...` responde 400. Consultar como a equipe era
  em outra data não é capacidade decidida — e, enquanto data vinha do cliente,
  era também uma forma de recuperar acesso já encerrado.
- **Sem anexo, upload ou R2.** Continuam bloqueados pelos portões de conteúdo.
- **Sem dado real, em nenhuma hipótese.**
- **Node e pnpm são conferidos no passo 1/8.** O comando para se o Node em uso
  não for o major do `.nvmrc` ou se o pnpm não for o major do `packageManager`
  — ou não estiver no `PATH` do processo. É de propósito: `engines` só avisa, e
  um runtime errado aparecia lá na frente, disfarçado de outro erro.
- **Aviso `[DEP0190]` do Node 24 no Windows.** Para chamar `pnpm` e `docker` no
  Windows, o orquestrador usa `shell: true`, e o Node 24 avisa que argumentos
  com shell não são escapados. É só aviso: os argumentos já são exigidos
  literais em tempo de execução (o orquestrador recusa qualquer metacaractere),
  e o comportamento não muda.
- **A seção Contatos tem um vão vertical.** No detalhe do colaborador, o aviso
  "Nenhum contato registrado" reaproveita uma classe que, dentro do formulário
  em coluna, ocupa 256 px de altura. É defeito visual da T169, registrado como
  pendência; não afeta leitura nem gravação.
- **Uma tela estoura a largura da página.** `Pessoas › Histórico funcional`
  (T115) gera rolagem horizontal do documento inteiro, em desktop e em 375 px.
  É defeito preexistente, anterior a esta tarefa, registrado como pendência
  própria no [guia visual](./GUIA-VISUAL-FUNCIONALIDADES.md#pend%C3%AAncia-visual-aberta).
  As demais telas verificadas não estouram.
