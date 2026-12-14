# T255 — E2E: contagem global da fila que já falhou na CI e teto de processos

**Data:** 11/12/2026 · **Estado:** em andamento na branch `claude/t255-e2e-contagens-globais`, a
partir do squash da T252 em `main` (`237074aa`, PR #241). Sem PR; push, PR e merge só com
autorização da proprietária.

## Pedido

Segunda etapa da melhoria técnica. Corrigir **somente** os testes e2e com contagem global que já
causaram falha comprovada, preservando as mesmas regras e asserções, e limitar o paralelismo do
e2e se necessário.

## Levantamento

Há 113 `.count()` sem filtro em `apps/api/test`. Foram lidas as 81 últimas execuções da CI com
falha e, para cada falha de e2e, o teste e a linha que quebraram.

- **Única falha comprovada por contagem global:** run 48543840913 (PR da T244, 10/12/2026),
  `test/reunioes-1a1.e2e-spec.ts`, "registra com texto rico limpo, nota e entregáveis":
  `expect(await prisma.emailEnvio.count()).toBe(0)` recebeu 3. A T244 passou a enfileirar as
  boas-vindas das contas criadas no preparo da suíte (enfileiradas de forma síncrona por
  `users.service.ts`), e a conta da fila inteira deixou de ser zero. O conserto da época (commit
  `1fa0dd52`) excluiu os dois assuntos das boas-vindas. Isso volta a quebrar no próximo e-mail
  automático que o preparo passar a gerar, e deixa de ver uma boas-vindas que o próprio registro
  viesse a gerar.
- **As outras falhas de e2e do período** tiveram outra causa: erro de código da própria branch
  (por exemplo `cred.cookie` indefinido na T244, campo a mais na T224, totais de Benefícios na
  T221), schema/migration, concorrência do gestor (T161) ou relógio da fila (resolvido na T251).
  Nenhuma veio de contagem global, então ficam fora.
- **Paralelismo:** `test/jest-e2e.config.js` não tinha `maxWorkers`. O Jest usa núcleos − 1
  processos, e cada suíte sobe o próprio PostgreSQL em contêiner. Numa máquina de 12 núcleos são
  11 contêineres ao mesmo tempo, o que já derrubou o Docker local (registro das sessões
  anteriores). O runner da CI tem 4 vCPU, então lá o padrão já é 3.

## Decisão

1. **Reuniões 1:1:** a asserção continua sendo "sem SMTP, o registro não põe nada na fila". Em
   vez de contar a fila inteira menos uma lista de assuntos, o teste conta a fila logo antes do
   registro e confere que, depois dele, o número é o mesmo. A regra verificada não muda.
2. **`maxWorkers: 4`** no `jest-e2e.config.js`. Na CI não muda nada (o padrão lá já é 3); na
   máquina local, sobem no máximo 4 contêineres por vez.

Nenhum código de produção, regra de negócio, permissão ou banco muda.

## Fora de escopo

As demais contagens globais (por exemplo `administracao-sistema.e2e-spec.ts:362`) não falharam
até hoje. Ficam como estão, conforme o pedido; o documento de análise lista onde estão.

## Testes

- Suíte `reunioes-1a1.e2e-spec.ts` verde.
- Prova de que a asserção continua valendo (mudanças só no teste, desfeitas depois):
  - a fila já tem 3 linhas do preparo antes do registro (`filaAntes > 0` confirmado), que é
    exatamente o que derrubava a forma antiga (`toBe(0)`), e a forma nova passa;
  - com uma linha a mais gravada na fila logo depois do registro, a forma nova falha
    (esperado 3, recebido 4).
- Bateria e2e completa com o novo teto.
