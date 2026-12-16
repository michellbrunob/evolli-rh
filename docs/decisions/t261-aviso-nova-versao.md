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

- **D6 — Nenhum deploy sem aviso.** Sem git na máquina do build, o identificador usa a hora do build
  (antes era `+local`, igual em todo deploy, e o aviso não sairia).
- **D7 — Quem adia continua trabalhando.** As telas baixadas só quando abrem (Portal, relatórios e
  prévia de Pesquisas, páginas públicas) usam `telaSobDemanda`. Se o arquivo da versão antiga não
  está mais no servidor, a tela explica e oferece "Atualizar agora", e o resto do sistema continua
  de pé. Antes, o sistema inteiro virava uma página em branco. Um teste impede o `lazy` direto.

## Regra de publicação (decisão da proprietária, 16/12/2026)

Em produção, **todo deploy emite o aviso de atualização, e cada pessoa atualiza no seu tempo**. O
sistema nunca recarrega sozinho nem obriga a atualizar.

O aviso sai quando o servidor passa a servir a versão nova, e não no envio ao git. Para a regra valer,
todo deploy na VPS ou hospedagem precisa:

1. **Gerar a web de novo**, mesmo que só a API tenha mudado: `pnpm --filter @evolli/web build`. É o
   build que grava o `versao.json`. Republicar o mesmo commit não gera aviso, porque nada mudou.
2. **Publicar o `versao.json` junto** com o `index.html`, os dois com `Cache-Control: no-cache` (ou
   `no-store`), inclusive em CDN ou proxy.
3. **Subir a API antes da web**, para o aviso só aparecer com tudo no ar.
4. **Manter os arquivos antigos de `/assets/`** por alguns dias (copiar os novos por cima, sem
   apagar). Assim quem adia ainda abre todas as telas.
5. **Não quebrar a tela antiga com a API nova**: mudança incompatível na API convive com a forma
   anterior por pelo menos um deploy.
6. **Conferir no fim:** abrir `/versao.json` no endereço público e ver o identificador novo.

Os passos 1, 2 e 6 entram no script de deploy quando a hospedagem for definida.

Quem está com uma página aberta de antes da T261 precisa recarregar uma vez: o código antigo ainda
pergunta ao endpoint.
