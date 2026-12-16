# T261 — Aviso de versão nova sem configuração

## Objetivo

O aviso "Nova versão do Evolli disponível" existe desde a T227, mas só funciona se quem publica
configurar a identificação da versão no servidor, igual à do build. Na homologação ninguém
configurou, e o aviso nunca apareceu. A proprietária pediu o aviso funcionando (16/12/2026).

## Decisões

- **D1 — O build grava a própria versão.** Todo build da web publica `versao.json`, ao lado do
  `index.html`, com `versao`, `releaseId` e `publicadaEm`, os mesmos valores do código publicado.
  A tela aberta compara o identificador dela com o desse arquivo.
- **D2 — Uma fonte só.** O aviso deixa de perguntar a `GET /v1/versao`. O arquivo sai do mesmo build
  que o código, então os dois nunca discordam, e publicar só a web não exige reiniciar a API. O
  endpoint continua existindo, sem mudança.
- **D3 — Falha segura, como na T227.** Arquivo ausente, resposta que não é JSON ou fora da forma:
  nenhum aviso e nenhum erro na tela.
- **D4 — A data é a da versão.** Em "Sobre o Evolli", a data passa a ser a da entrada da versão em
  Novidades, e não a do dia do build. `EVOLLI_RELEASE_DATE` continua valendo quando informada.
- **D5 — Atualização dentro da mesma versão.** Na homologação há publicações sem troca de número. O
  aviso diz "Saiu uma atualização da v1.1.0", em vez de anunciar de novo uma versão que a pessoa já
  usa.

Continuam iguais: quando conferir, "Atualizar agora", "Depois", "Ver novidades", a guarda de edição
pendente e a regra de nunca recarregar sozinho.

## Publicação

Substitui os passos 1 a 3 da T227 no que toca ao aviso:

1. `pnpm --filter @evolli/web build`. Sem variável, o identificador é `v<versão>+<SHA curto>`.
2. `versao.json` sai com `Cache-Control: no-cache` (ou `no-store`), como o `index.html`.
3. Nenhuma variável da release é necessária na API para o aviso.

Quem está com uma página aberta de antes da T261 precisa recarregar uma vez: o código antigo ainda
pergunta ao endpoint.
