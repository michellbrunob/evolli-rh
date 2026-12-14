# T256 — Nodemailer 6 → 10 (alerta de envio a domínio errado)

**Data:** 14/12/2026 · **Estado:** em andamento na branch `claude/t256-nodemailer-10`, a partir do
squash da T252 em `main` (`237074aa`, PR #241). Sem PR; push, PR e merge só com autorização da
proprietária.

## Pedido

A T254 confirmou que o `nodemailer` 6.9.16 da API tem 22 avisos de segurança, e que nenhum tem
correção na linha 6: o conjunto completo pede 10.1.4 ou mais. A proprietária autorizou a troca de
versão principal em 14/12/2026 ("Autorizo o Nodemailer 10").

## Evidência (reproduzida antes da troca)

O endereço `"vitima@externo.test x"@permitido.test`:

1. é aceito pelo `@IsEmail()` (conta de acesso, contato do colaborador, Portal);
2. passa na lista permitida da homologação, que lê o domínio pelo último `@`
   (`email/regras-email.ts`);
3. com o `nodemailer` 6.9.16, vai para `vitima@externo.test`. Já `"a@externo.test"@permitido.test`
   vira `a@externo.test@permitido.test`.

Com o 10.6.6, os dois saem para o endereço pedido, com o domínio `@permitido.test`. Endereços
comuns (`ana@permitido.test`, `Ana <ana@permitido.test>`) saem como antes.

## Mudanças incompatíveis de 7, 8, 9 e 10 (CHANGELOG do pacote) e o efeito aqui

| Mudança                                                                         | Efeito na API                                                                                                                                 |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 7.0: SES antigo removido                                                        | Nenhum: a API usa só SMTP (`createTransport` + `sendMail`, em `email/transporte-email.ts`).                                                   |
| 8.0: código de erro `NoAuth` passa a `ENOAUTH`                                  | Só o código gravado numa falha de autenticação (`codigoDoErro`): era `ERRO_DESCONHECIDO`, passa a `ENOAUTH`. Nenhuma regra depende do código. |
| 9.0: certificado TLS validado ao buscar conteúdo remoto (anexo por URL, OAuth2) | Nenhum: a API não usa anexo por URL nem OAuth2.                                                                                               |
| 10.0: Node.js 20 ou mais; pacote em TypeScript, com os próprios tipos           | A API roda no Node 24. Sai o `@types/nodemailer` (os tipos vêm do pacote). O código compila sem mudança.                                      |

A licença do pacote é MIT-0.

## Decisão

- `apps/api/package.json`: `nodemailer` fixo em `10.6.6` (era `6.9.16`, também fixo) e sem
  `@types/nodemailer`. No `pnpm-lock.yaml`, só esses dois pacotes mudam.
- Nenhuma linha do transporte, da fila, da lista permitida ou da validação de cadastro muda.
- Teste novo `email/transporte-email.spec.ts`: o domínio que a lista permitida confere é o domínio
  do envelope que o `nodemailer` monta (transporte JSON do próprio pacote, sem rede). Rodando a
  mesma conta com o 6.9.16, o primeiro caso sai para `@externo.test`, então o teste pega a volta da
  versão antiga.

`pnpm audit --prod`: os 22 avisos do `nodemailer` somem. Os que sobram são os que a T254 corrige
na mesma versão principal e os quatro que pedem versão principal nova (`@nestjs/core`, `file-type`
e `zod`), sem alcance no código (ver o documento da T254).

## Riscos

- O envio real por SMTP não é exercido pelos testes automatizados, que usam um transporte falso.
  Falta um envio real na homologação, só com autorização da proprietária, depois da integração.
- A T254 também mexe no `pnpm-lock.yaml`. A segunda a ser integrada pede `pnpm install` de novo
  para juntar os dois lockfiles (sem conflito de versão entre elas).

## Testes

- Testes unitários do e-mail (incluindo o novo) e bateria unitária da API.
- Typecheck, lint e build da API.
- Bateria e2e completa da API (o app sobe com o `nodemailer` novo em todas as suítes).
