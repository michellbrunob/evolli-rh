# T259 — Ambiente da API conferido na subida

**Data:** 14/12/2026 · **Estado:** em andamento na branch `claude/t259-ambiente-validado`, a
partir do squash da T252 em `main` (`237074aa`, PR #241). Sem PR; push, PR e merge só com
autorização da proprietária.

## Contexto

Terceira etapa da melhoria técnica (E3 da análise de 11/12/2026). O `env.validation.ts` confere
na subida só as variáveis do núcleo (`NODE_ENV`, `PORT`, `DATABASE_URL`, MFA, modo de
demonstração). As demais são lidas no momento do uso:

| Grupo              | Variáveis                                                                                                                                             | O que acontece hoje com valor fora da forma                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Agendadores        | `EMAIL_AGENDADOR_INTERVALO_MS`, `LEMBRETE_1A1_INTERVALO_MS`, `MURAL_LIMPEZA_INTERVALO_MS`, `RESUMO_PRAZOS_INTERVALO_MS`, `PDI_LEMBRETES_INTERVALO_MS` | Cai no padrão em silêncio.                                                          |
| Fila de e-mail     | `EMAIL_PROCESSAR_AO_ENFILEIRAR`, `EMAIL_LIMITE_24H`                                                                                                   | Cai no padrão em silêncio.                                                          |
| SMTP pelo ambiente | `SMTP_PORT`, `SMTP_USUARIO`/`SMTP_SENHA`, `EMAIL_URL_DO_SISTEMA`                                                                                      | Porta cai no padrão; usuário sem senha só falha no envio.                           |
| R2 pelo ambiente   | `R2_ACCOUNT_ID`/`R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`                                                                | Grupo incompleto só falha no primeiro upload.                                       |
| Antivírus          | `CLAMAV_HOST`, `CLAMAV_PORT`                                                                                                                          | Metade do par: arquivos ficam "em verificação" (porta inválida já recusa a subida). |
| Chaves de cifra    | `EVOLLI_CHAVE_SEGREDOS`, `MFA_TOTP_ENCRYPTION_KEY`                                                                                                    | Chave inválida só aparece ao salvar ou ler o segredo.                               |

As variáveis de modo (`EVOLLI_FOTO_ARMAZENAMENTO`, `EVOLLI_DOCUMENTOS_ARMAZENAMENTO`,
`EVOLLI_DOCUMENTOS_VERIFICADOR`) já recusam a subida quando o valor é desconhecido, e ficam como
estão. As de linha de comando (`ADMIN_BOOTSTRAP_*`, `EVOLLI_DEMO_*`) não são lidas pela API.

A `DATABASE_URL` com `localhost` e sem `connect_timeout` já deixou a API presa na homologação: o
nome pode resolver para outro endereço e a conexão espera sem prazo.

## Decisão

- `config/avisos-do-ambiente.ts`, função pura `avisosDoAmbiente(ambiente)`: devolve a lista de
  avisos, cada um com **só o nome** da variável e o que está fora da forma. Nunca o valor, nem
  parte dele.
- `main.ts` registra cada aviso no log (`warn`) logo depois de ligar o logger, antes de escutar a
  porta.
- **Nada passa a recusar a subida.** Cada função continua lendo a variável como hoje, com os
  mesmos padrões. Transformar algum aviso em recusa é troca de comportamento e fica para decisão
  da proprietária.
- A forma conferida é a mesma que o código de uso aceita (por exemplo, intervalo `^\d+$`,
  inteiro positivo, chave Base64 de 32 bytes, R2 com conta ou endpoint mais chave, segredo e
  bucket), para o aviso nunca discordar do comportamento real.

## Provas

- Spec da função: ambiente vazio e ambiente completo e correto sem aviso; cada variável fora da
  forma gera um aviso com o nome; nenhum aviso contém o valor.
- Spec de equivalência: para intervalos, inteiros e chaves, o aviso aparece exatamente quando a
  função de uso cai no padrão ou recusa a chave.
- Testes, lint e build da API sem regressão.
- Subida real da API compilada num PostgreSQL temporário: com `localhost` e sem
  `connect_timeout`, os dois avisos e a subida normal; com `127.0.0.1` e `connect_timeout`,
  nenhum aviso. Prontidão 200 nos dois casos, nenhum erro no log e nenhum valor impresso.

## Fora de escopo

Mudar padrão, regra, permissão, banco, homologação ou prévia; recusar a subida por essas
variáveis; ler ou imprimir arquivos `.env`.
