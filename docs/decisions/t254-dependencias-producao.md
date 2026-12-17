# T254 — Dependências de produção: correções dentro da mesma versão principal

**Data:** 11/12/2026 · **Estado:** em andamento na branch `claude/t254-dependencias-producao`, a
partir do squash da T252 em `main` (`237074aa`, PR #241). Sem PR; push, PR e merge só com
autorização da proprietária.

## Pedido

Primeira etapa da melhoria técnica, sem interromper a homologação. Analisar e corrigir as
dependências de produção mais relevantes, incluindo o Nodemailer. Para cada alerta, confirmar o
aviso, o uso efetivo e a versão corrigida. Nenhum alerta é tratado como explorável, ou como fora
de alcance, sem evidência. Nenhuma versão principal é atualizada sem consulta. Regras de negócio,
permissões e banco ficam como estão.

## Levantamento

`pnpm audit --prod` em `main` (`30ed16a4`): **49 alertas** (1 crítico, 18 altos, 27 moderados,
3 baixos), todos na API (`apps/api`). A web não tem alerta de produção.

| Pacote (instalado)     | Chega por                                  | Alertas     | Correção mínima | Mesma versão principal? |
| ---------------------- | ------------------------------------------ | ----------- | --------------- | ----------------------- |
| `nodemailer` 6.9.16    | dependência direta da API                  | 22          | 10.1.4          | **Não** (6 → 10)        |
| `multer` 2.0.2         | `@nestjs/platform-express` 10.4.22 (fixo)  | 9           | 2.5.0           | Sim                     |
| `js-yaml` 4.1.0        | `@nestjs/swagger` 8.1.1 (fixo)             | 5           | 4.3.2           | Sim                     |
| `qs` 6.14.2            | `express` 4.22.1 e `body-parser` 1.20.4    | 4           | 6.16.1          | Sim                     |
| `body-parser` 1.20.4   | `@nestjs/platform-express` e `express`     | 2           | 1.20.9          | Sim                     |
| `lodash` 4.17.21       | `@nestjs/config` 3.3.0 e `@nestjs/swagger` | 2           | 4.18.0          | Sim                     |
| `proxy-addr` 2.0.7     | `express` 4.22.1                           | 1 (crítico) | 2.0.8           | Sim                     |
| `file-type` 20.4.1     | `@nestjs/common` 10.4.22 (fixo)            | 2           | 21.3.2          | **Não** (20 → 21)       |
| `@nestjs/core` 10.4.22 | dependência direta da API                  | 1           | 11.1.18         | **Não** (10 → 11)       |
| `zod` 3.25.76          | dependência direta da API                  | 1           | 4.6.6           | **Não** (3 → 4)         |

O `nodemailer` não tem correção na linha 6: a última versão 6 é a 6.10.1, e todos os 22 avisos
pedem 7.0.7 ou mais (o conjunto completo, 10.1.4).

## Uso efetivo (evidência no código)

- **`body-parser` e `qs` — em uso em toda requisição.** O corpo JSON é lido pelo `body-parser`
  (`apps/api/src/common/corpo-json.ts`, limite de 1 MB). A query string de toda rota é lida pelo
  parser `qs` do Express. Os alertas de DoS que dependem só do parse ficam ao alcance de quem
  manda requisições. Exploração não foi testada.
- **`proxy-addr` — carregado, mas sem `trust proxy`.** O Express chama o `proxy-addr` para montar
  `req.ip`, que vai para a trilha de auditoria (`auth/request-metadata.util.ts`). O alerta só vale
  quando há sub-rede confiável configurada: a API não chama `app.set("trust proxy", …)` (nenhum
  resultado no código). Sem essa configuração, `req.ip` é o endereço do socket. A configuração
  do proxy reverso da hospedagem fica fora do repositório e não foi conferida.
- **`multer` — instalado, sem uso.** Não há `FileInterceptor`, `FilesInterceptor`,
  `UploadedFile` nem `MulterModule` no código. Os arquivos chegam como `application/octet-stream`
  lidos por `lerCorpoLimitado` (por exemplo `desenvolvimento/pdi.controller.ts:552`). O comentário
  de `common/corpo-json.ts` que fala em "multipart" está desatualizado e não foi mexido.
- **`js-yaml` e `lodash` — sem entrada de usuário conhecida.** Chegam pelo Swagger e pelo
  `@nestjs/config`. O código da API não chama `_.template` nem lê YAML vindo de requisição.
- **`nodemailer` — em uso, e o alerta de domínio foi reproduzido.** O transporte SMTP fica em
  `apps/api/src/email/transporte-email.ts` e recebe o destinatário como texto (`to: m.para`). Os
  endereços vêm de cadastros validados por `@IsEmail()` (conta de acesso, contato do colaborador,
  Portal). Fora da produção, a lista permitida confere o domínio pelo último `@`
  (`email/regras-email.ts:119`). Com o `nodemailer` instalado (6.9.16), o endereço
  `"vitima@externo.test x"@permitido.test`:
  1. passa no `@IsEmail()` do `class-validator`;
  2. passa na lista permitida (o domínio lido é `@permitido.test`);
  3. é entregue pelo `nodemailer` a `vitima@externo.test` (`addressparser` devolve esse endereço).

  Não há `CHECK` de formato de e-mail nas migrations. Ou seja: na homologação, um endereço
  montado assim cadastrado por um usuário com acesso de escrita sai da lista permitida; na
  produção, o e-mail vai para um domínio que o endereço digitado não indica. É o aviso
  GHSA-mm7p-fcc7-pg87. Os demais 21 avisos do `nodemailer` (injeção CRLF, DoS no parser de
  endereços, TLS no OAuth2 que a API não usa) não foram reproduzidos um a um.

- **`@nestjs/core` — fora de alcance pelo código.** O aviso (GHSA-36xv-jgw5-4q75) é da saída de
  Server-Sent Events, e a API não tem rota `@Sse`.
- **`zod` — fora de alcance de requisição.** É usado só em `config/env.validation.ts`, que lê as
  variáveis de ambiente do operador, não dados de requisição.
- **`file-type` — sem uso.** Só o `FileTypeValidator`/`ParseFilePipe` do Nest o chamaria, e
  nenhum dos dois aparece no código.

## Decisão (o que esta tarefa faz)

Só as correções dentro da mesma versão principal, por `pnpm.overrides` no `package.json` da raiz,
com seletor que alcança apenas as versões vulneráveis:

| Override                 | De            | Para   |
| ------------------------ | ------------- | ------ |
| `express@4.22.1`         | 4.22.1        | 4.22.3 |
| `body-parser@<1.20.9`    | 1.20.4        | 1.20.9 |
| `qs@>=6.7.0 <6.16.3`     | 6.14.2/6.15.3 | 6.16.3 |
| `proxy-addr@<2.0.8`      | 2.0.7         | 2.0.8  |
| `multer@>=2.0.0 <2.5.0`  | 2.0.2         | 2.5.0  |
| `js-yaml@>=4.0.0 <4.3.3` | 4.1.0/4.3.0   | 4.3.3  |
| `lodash@<4.18.1`         | 4.17.21       | 4.18.1 |

O `pnpm-lock.yaml` muda só nesses pacotes (e sai o que só o `multer` antigo usava:
`concat-stream`, `mkdirp`, `typedarray`, `xtend`). Nenhum `package.json` de app muda, e nenhuma
linha de código.

Resultado: `pnpm audit --prod` cai de 49 para **26** alertas (0 crítico, 6 altos, 19 moderados,
1 baixo), todos em pacotes que só se corrigem com versão principal nova.

## Para decisão da proprietária (não feito)

1. **`nodemailer` 6.9.16 → 10.x (recomendado antes da produção).** Alcançável e reproduzido
   (acima). A API usa só `createTransport` e `sendMail` num arquivo; os testes usam um transporte
   falso, então a troca pede, além da bateria, um envio real na homologação com a sua autorização.
   Alternativa sem trocar versão: a lista permitida e a validação de cadastro recusarem endereço
   com aspas ou com mais de um `@`, o que é mudança de regra e também pede a sua decisão.
2. **`@nestjs/*` 10 → 11** (resolveria `@nestjs/core` e `file-type`): sem alcance hoje; troca
   grande, melhor depois da produção.
3. **`zod` 3 → 4**: sem alcance hoje (só configuração do operador).

## Testes

- `pnpm audit --prod` antes (49) e depois (26), e a lista de pacotes do lockfile antes e depois.
- Typecheck, lint, build e testes unitários da API.
- Bateria e2e da API (PostgreSQL real em contêiner descartável), porque a pilha HTTP muda
  (Express, body-parser, qs).
- Homologação, prévia e bancos existentes: não tocados.
