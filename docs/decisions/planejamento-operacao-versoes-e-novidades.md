# Planejamento — versões, atualização disponível e novidades

**Status:** intenção aprovada para a preparação de produção; em implementação
pela T227 ([decisão](t227-versao-novidades.md)), que prevalece onde divergir.

## Objetivo

Permitir que as pessoas saibam qual versão do Evolli estão usando, recebam um
aviso confiável quando uma nova versão entrar em produção e entendam, no próprio
sistema, o que mudou. A funcionalidade não deve interromper uma admissão,
edição, importação ou envio de arquivo em andamento.

## Decisões de produto

1. A primeira versão operacional será **v1.0.0**.
2. O número da versão será exibido de forma discreta no rodapé da navegação e
   na tela de acesso/indisponibilidade.
3. O menu da conta terá **Sobre o Evolli**, com versão, data de publicação e
   identificador técnico da release para suporte.
4. Existirá uma tela **Configurações > Novidades**, com o histórico de versões,
   data, resumo, impactos práticos e links para as telas afetadas.
5. Quando uma versão nova estiver disponível, o Evolli exibirá um aviso interno
   com as ações **Atualizar agora**, **Depois** e **Ver novidades**.
6. A atualização não será feita como notificação push do navegador nesta fase;
   será um aviso autenticado dentro do sistema.
7. A numeração seguirá SemVer:
   - `v1.0.0`: primeira operação real;
   - `v1.0.1`: correção compatível;
   - `v1.1.0`: funcionalidade compatível nova;
   - `v2.0.0`: mudança incompatível de processo, contrato ou permissão.

## Fluxo esperado

```text
deploy concluído e saudável
  -> a infraestrutura registra o RELEASE_ID atual
  -> o backend informa a nova versão às sessões conectadas
  -> o navegador compara a versão aberta com a nova
  -> exibe o aviso e as novidades
  -> a pessoa decide quando recarregar
```

## Arquitetura prevista

- Cada deploy terá um `RELEASE_ID` imutável, derivado do artefato publicado
  (por exemplo, versão e SHA curto do commit), nunca de uma variável editável
  pelo navegador.
- A API exporá apenas metadados públicos da release atual: versão, data e notas
  de mudança. Segredos de deploy não serão expostos ao front-end.
- O servidor avisará sessões autenticadas via **SSE** inicialmente. WebSocket
  só será considerado se outro recurso exigir comunicação bidirecional em tempo
  real.
- O pipeline ou a VPS acionará um endpoint interno autenticado somente depois
  de o deploy estar saudável. Esse endpoint atualizará a release vigente e
  distribuirá o evento.
- Se a conexão SSE cair, o front-end tentará reconectar. Ao trocar de rota ou
  recuperar a conexão, também conferirá a versão atual como contingência.
- A primeira versão das notas será conteúdo versionado no repositório e
  publicado junto do deploy. Um editor administrativo de novidades fica fora
  deste escopo.

## Proteção contra perda de trabalho

- O botão **Atualizar agora** recarrega somente após respeitar a guarda de
  saída já existente.
- Se houver formulário alterado, rascunho pendente, importação ou upload em
  andamento, o sistema não recarrega sozinho e explica que a atualização está
  disponível.
- Em tela sem alteração pendente, a atualização é uma recarga normal.
- O aviso continuará acessível até a pessoa atualizar ou encerrar a sessão.

## Cache e publicação segura

- O documento HTML de entrada não terá cache prolongado.
- Bundles e ativos com hash poderão ter cache imutável de longa duração.
- A adoção de service worker/PWA é futura e não pode criar uma segunda política
  de atualização concorrente nesta entrega.
- O deploy deverá ser reversível; uma reversão publica outro `RELEASE_ID` e
  gera aviso equivalente.

## Segurança, privacidade e acessibilidade

- O endpoint interno de publicação será restrito à infraestrutura, autenticado
  por segredo rotacionável e não será chamado pelo navegador.
- Registrar somente metadados operacionais do evento: release, horário,
  resultado e origem técnica. Não registrar dados de sessão ou dados pessoais.
- O banner terá foco visível, leitura por leitor de tela, navegação por teclado
  e não dependerá apenas de cor.
- Respeitar `prefers-reduced-motion`; nenhuma animação é necessária para que o
  aviso seja compreensível.
- A tela de Novidades funcionará em desktop e em 375 px, sem rolagem horizontal.

## Critérios de aceite futuros

1. A versão correta aparece no rodapé e em Sobre o Evolli.
2. Uma nova release saudável gera um único aviso por sessão conectada.
3. A mesma release não volta a gerar aviso.
4. Atualizar em tela limpa recarrega na versão nova.
5. Edição, importação e upload pendentes preservam a guarda de saída.
6. Queda e reconexão do canal em tempo real não travam o sistema.
7. O cache não mistura `index.html` novo com bundles antigos.
8. As notas da versão exibem conteúdo correspondente à release publicada.
9. Testes cobrem API, reconexão, acessibilidade, guarda de saída, 375 px e
   deploy/reversão no ambiente de homologação.

## Ordem de execução

Esta melhoria deve entrar na trilha de preparação para VPS/produção, depois de
fechar as funções essenciais em curso de Colaboradores e Ponto e antes do uso
real diário por RH e DP. Não substitui os gates de segurança, backup,
observabilidade, revisão de permissões, ClamAV para documentos nem homologação
operacional.
