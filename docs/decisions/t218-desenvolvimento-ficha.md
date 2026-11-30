# T218 — Desenvolvimento da ficha do colaborador

**Estado:** em andamento. **Base:** `main` em `606b82a` (T217 integrada pela PR #209).

## Objetivo

Implementar a aba Desenvolvimento da ficha do colaborador com todas as funcionalidades, regras de
negócio, estados, mensagens e permissões, conferidas com cenários reais de RH e DP, com dados
sintéticos.

## Fora de escopo

Envio de e-mail (etapa posterior, depois de fechar a ficha do colaborador) e IA.

## Apêndice — contrato e decisões desta entrega

### A. Decisões da proprietária (2026-11-29)

- **D1** Escopo completo: aba da ficha, assistente, página do PDI, modelos, lista do módulo e
  indicadores.
- **D2** Reuniões 1:1 fora da aba (entrega própria do módulo, se vier).
- **D3** RH e DP criam e editam; o gestor direto conduz só o seu time; nota privada só RH e gestor.
- **D4** Desligamento: o PDI vigente vira cancelado e fica só leitura; desligado não recebe PDI novo;
  o histórico continua visível.
- **D5** Excluir só o rascunho; o resto cancela ou arquiva. **D6** PDF adiado.
- **D7** 2 modelos do sistema com textos próprios. **D8** Datas no passado aceitas.
- **D9** Lembretes gravados; o interruptor fica desligado até a etapa do e-mail.
- **D10** Progresso do PDI = média simples dos pontos.

### B. Contrato da API (frente API, `codex/t218-api`)

Todas as rotas em `/v1`, com sessão; escritas exigem o cabeçalho `x-csrf-token`. Respostas com
`Cache-Control: no-store`. Datas: dia civil `AAAA-MM-DD`; instantes: ISO 8601 (UTC). "Hoje" é o dia
de São Paulo, calculado no servidor.

#### B.1 Permissões (D3)

| Recurso RBAC       | Ação              | Quem                                                                      |
| ------------------ | ----------------- | ------------------------------------------------------------------------- |
| `pdi`              | `read`            | `rh`, `dp`, `gestor` (só o alcance), `master_tecnico` (com empresa ativa) |
| `pdi`              | `create`, `alter` | `rh`, `dp`                                                                |
| `conducao_pdi`     | `alter`           | `rh`, `dp`, `gestor` (só o alcance)                                       |
| `nota_privada_pdi` | `read`, `alter`   | `rh`, `gestor`                                                            |
| `anexo_pdi`        | `read` (baixar)   | `rh`, `dp`, `gestor` (só o alcance)                                       |
| `modelo_pdi`       | `read`            | `rh`, `dp`, `master_tecnico`                                              |
| `modelo_pdi`       | `create`, `alter` | `rh`, `dp`                                                                |

Demais papéis: 403. Sem empresa ativa: 403. **Alcance do gestor:** as pessoas do time pelo escopo do
gestor consultivo (ligação conta-pessoa, atribuições de equipe e exceções vigentes, ADR 0015) e os
PDIs em que a pessoa-gestora é a gestora responsável (nunca o PDI da própria gestora). Fora do
alcance ou de outra empresa: **404** indistinguível, com `authorization_denied` na trilha.

Todo detalhe de PDI devolve `permissoes` (`editar`, `conduzir`, `verNotaPrivada`, `baixarAnexos`),
`somenteLeitura` (pessoa sem vínculo ativo, D4) e `acoes` (o que o ator pode fazer agora: estado ∩
permissão ∩ só leitura) — a tela esconde o resto.

#### B.2 Erros

Formato comum: `{ status_code, message, request_id, timestamp }` mais:

- **400** — forma inválida (tipo, enum, campo desconhecido, UUID).
- **403** — sem permissão (RBAC) ou CSRF (`codigo: "csrf_invalido"`).
- **404** — fora da empresa, fora do alcance ou id inexistente (inclusive filho de outro PDI).
- **409** `codigo`:
  - `pdi_estado_nao_permite` — a ação não cabe no estado atual (ou o PDI está arquivado);
  - `pdi_ja_em_andamento` — a pessoa já tem um PDI vigente; leva `pdiId` (o vigente);
  - `pdi_somente_leitura` — a pessoa foi desligada (D4); só arquivar e excluir rascunho.
- **415** — anexo sem `Content-Type: application/octet-stream`.
- **422** `erros: [{ campo, motivo }]` (nunca o valor). Motivos usados: `obrigatorio`, `invalido`,
  `indisponivel` (pessoa, cargo, gestor ou modelo fora da empresa/inativo), `repetida`, `limite`,
  `fim_antes_do_inicio`, `fora_do_periodo`, `futura`, `nao_editavel`, `nao_se_aplica`,
  `sem_pontos`, `sem_entregaveis`, `soma_diferente_de_100`, `incompleto`. Os campos do plano vêm
  como caminho: `plano.categorias[i].pontos[j].entregaveis[k].peso` (índices do corpo enviado).
- **422** `codigo`: `pdi_colaborador_inativo` (criar, ativar ou duplicar para quem não tem vínculo
  ativo), `pdi_anexo_vazio`, `pdi_anexo_grande_demais`, `pdi_anexo_formato_invalido`,
  `pdi_anexo_malformado`, `pdi_anexo_com_macro`, `pdi_anexo_reprovado_antivirus`,
  `pdi_anexo_limite` (20 por ponto).
- **503** `codigo`: `pdi_anexo_verificacao_indisponivel`, `pdi_anexo_armazenamento_indisponivel`.

#### B.3 Listas fechadas

- Estado: `rascunho`, `em_andamento`, `pausado`, `concluido`, `cancelado`; arquivar é a marca
  `arquivado`/`arquivadoEm` sobre o concluído ou cancelado. "Vigente" = em andamento ou pausado
  (um só por pessoa e empresa, garantido também por índice único parcial).
- Foco: `crescer_no_cargo`, `preparar_outro_cargo`, `novo_no_cargo`, `sucessao` (os três últimos
  exigem `cargoAlvoId` para ativar).
- Cadência: `quinzenal` (a cada 14 dias), `mensal`, `bimestral`.
- Categorias padrão (sempre presentes, nesta ordem): `habilidades_tecnicas`,
  `habilidades_interpessoais`, `responsabilidades`, `comportamentais`, `organizacionais`,
  `resultados`, `lideranca`. Própria: nome até 40, até 10 por PDI, sem repetir.
- Entregável: `pendente`, `para_conferir` (nasce do Portal, futuro), `concluido`, `nao_entregue`.
- Resultado do ponto: `atingido`, `parcial`, `nao_atingido`.
- Andamento da conversa: `sem_andamento`, `no_ritmo`, `atencao`, `em_risco`, `travado`.
  Modo: `livre`, `por_ponto`.
- Grupos da linha do tempo: `pdi`, `entregaveis`, `arquivos`, `conversas`, `comentarios`.

Ações por estado (`acoes`): `ativar` (rascunho), `pausar` (em andamento), `retomar` (pausado),
`concluir` (em andamento ou pausado), `cancelar` (rascunho, em andamento ou pausado), `arquivar` (concluído ou cancelado, não
arquivado), `excluir` (rascunho), `editar_dados` e `editar_plano` (rascunho, em andamento,
pausado), `conduzir` — entregáveis — (em andamento ou pausado), `conversar` — registrar, agendar, mudar e
remover conversas — (em andamento, pausado), `comentar` (em andamento, pausado), `anexar`
(rascunho, em andamento, pausado). Arquivado: nenhuma.

#### B.4 Regras de cálculo

- **Pesos** (inteiros 1–100, somam 100 por ponto, 1–20 entregáveis por ponto). Divisão igual com o
  resto nas primeiras (`3 → 34, 33, 33`). Editar um peso à mão: o editado fica com o valor (limitado
  para deixar 1 a cada um dos demais) e `pesoManual: true`; os demais dividem o restante igualmente.
  "Dividir igualmente" volta todos a iguais, sem a marca. A tela calcula; o servidor confere a soma.
- **Progresso do ponto** = soma dos pesos dos entregáveis concluídos. **Categoria e PDI** = média
  simples dos pontos, arredondada (D10).
- **Vencido** = prazo antes de hoje e progresso < 100. Alertas (`alertas`) só em andamento:
  `pontoVencido`/`pontosVencidos`, `semAcompanhamento` (conversa prevista há mais de 7 dias sem
  registro), `prazoVencido` (fim do PDI antes de hoje); `semPontos` em qualquer estado.
- **Fim pela duração**: o mesmo dia N meses depois do início, com o fim de mês ajustado
  (30/11/2026 + 3 meses = 28/02/2027); a duração exibida é o menor N com início + N meses ≥ fim.
  O fim de um PDI de modelo sai da duração dele por essa regra.
- **Prazo relativo** de modelo (`prazoRelativoMes` N): o dia anterior a início + N meses; recalculado
  quando o início muda (na tela, na hora; no servidor, ao gravar); sem início, o ponto fica sem prazo.
- **Conversas pela cadência**: da 1ª conversa até o fim, cada data em dia útil — sábado, domingo,
  feriado nacional e feriado local da empresa sem unidade **recuam** para o útil anterior; se o recuo
  cair antes do início (ou na conversa anterior), avança para o próximo útil. A 1ª conversa sugerida
  é um passo depois do início (14 dias, 1 mês ou 2 meses): 3 meses mensais = 3 conversas, a última
  no fim (encerra o PDI); quinzenal = 6. Geradas ao ativar; refeitas (só as previstas da cadência, depois da
  última realizada) quando início, fim, 1ª conversa ou cadência mudam. Numeração das conversas pela
  data (realizada ou prevista); situação `realizada`, `sem_registro` (prevista que passou) ou
  `prevista`.
- **Lembretes (D9)**: gravados em `pdi_lembrete` com `situacao: "aguardando_email"` — 2 dias antes de
  cada conversa prevista para os destinatários escolhidos e, com RH, 7 dias depois (sem registro).
  A resposta sempre traz `lembretes.ativo: false` e `envioDisponivel: false`.
- **Número do ponto**: sequencial no PDI, na ordem das categorias e depois dos pontos.

#### B.5 Rotas do PDI

**`GET /pdis`** (`pdi/read`) — lista do módulo. Query: `busca` (nome da pessoa ou título),
`estado` (um ou mais, separados por vírgula, incluindo `arquivado`; sem ele, todos menos
arquivados), `alerta` (`ponto_vencido`, `sem_acompanhamento`, `prazo_vencido`, `sem_pontos`; todos
precisam valer), `gestorId`, `colaboradorId`, `departamentoId` (lotação vigente), `categoria` (chave
padrão ou nome da própria, com ponto), `ordenar` (`recentes` padrão, `nome`, `progresso`, `prazo`),
`pagina`, `tamanhoPagina` (até 100). Resposta:
`{ itens: ResumoDoPdi & { departamento: {id,nome}|null, acoes }[], pagina, tamanhoPagina, total,
contagens: { todos, rascunho, em_andamento, pausado, concluido, cancelado, arquivado },
indicadores: { emAndamento, ativos, percentualDoTime, progressoMedio, pontosVencidos,
semAcompanhamento }, podeCriar }`. `acoes` de cada linha segue a regra do detalhe (estado ∩
permissão ∩ só leitura); `podeCriar` = o ator cria e duplica PDI (RH e DP). Os indicadores contam os PDIs em andamento do alcance (`ativos`: pessoas
ativas da empresa; para o gestor, do time).

`ResumoDoPdi`: `id, estado, arquivado, arquivadoEm, titulo, foco, cargoAlvo{id,nome}|null,
colaborador{id,nome}, gestorResponsavel{id,nome}|null, modeloOrigem{id,nome}|null, inicio, fim,
duracaoMeses, mesAtual (só vigente), cadencia, progresso, entregaveis{total, concluidos,
paraConferir, pendentes, naoEntregues}, pontos, categoriasComPontos, conversas{total, realizadas},
proximaConversa{id, data, numero, total, atrasada, diasDeAtraso}|null (só vigente), alertas,
resultado{atingidos, parciais, naoAtingidos, totalPontos, naoEntregues}|null (só concluído),
terminoEm, canceladoPorDesligamento, criadoEm`.

**`GET /pdis/agenda-previa?[inicio&]primeiraConversa&fim&cadencia`** (`pdi/read`) — `{ datas,
total }` (etapa 3 do assistente; feriados da empresa; com `inicio`, nenhuma data recua para antes
dele). 422 `fim_antes_do_inicio`; `inicio` inválido → `inicio`/`invalido`.

**`POST /pdis`** (`pdi/create`) → **201** `PdiDetalhe` (rascunho). Corpo: `colaboradorId`
(obrigatório; pessoa com vínculo ativo), `modeloId?` (do sistema ou da empresa: copia título
sugerido, descrição, foco, cadência e o plano com prazos relativos; com `inicio` e sem `fim`, o fim
sai da duração do modelo), `pdiAnteriorId?` (próximo PDI: o anterior **concluído** da mesma
pessoa; o plano nasce com os pontos parciais e não atingidos, só os entregáveis que faltaram, pesos
iguais e sem prazo; título — "<anterior> · 2ª etapa", incrementando a etapa —, foco, cargo-alvo,
gestor, cadência e lembretes vêm dele quando não enviados; evento `proximo_pdi_criado` no anterior;
outro caso → 422 `pdiAnteriorId`/`indisponivel`), `plano?` (o formato de `PUT /plano`; vence o do
modelo e o do anterior) e os dados opcionais abaixo. Sem `gestorResponsavelId`, vem o gestor direto
do cadastro (se ativo).

Dados (`POST /pdis` e `PATCH /pdis/:pdiId`, todos opcionais; `null` limpa): `titulo` (até 120),
`descricao` (Markdown simples até 5000; só links `http(s)`/`mailto`), `foco`, `cargoAlvoId` (cargo
ativo da empresa), `gestorResponsavelId` (pessoa ativa da empresa, nunca a própria pessoa do PDI),
`inicio`, `fim` (> início, até 24 meses), `cadencia`, `primeiraConversa` (dentro do período),
`lembretes: { gestor, colaborador, rh }`. No `PATCH`, `colaboradorId` só no rascunho
(`nao_editavel` depois). Em andamento ou pausado, nada que a ativação exige pode ficar vazio.

**`GET /pdis/:pdiId`** (`pdi/read`) → `PdiDetalhe` = `ResumoDoPdi` +
`descricao, primeiraConversa, lembretes{gestor, colaborador, rh, ativo:false,
envioDisponivel:false}, pdiAnteriorId, proximoPdiId, criadoPor, ativadoEm,
pausa{motivo, retomadaPrevista, pausadoEm}|null, conclusao{concluidoEm, concluidoPor,
aprendizados}|null, cancelamento{canceladoEm, canceladoPor, motivo, porDesligamento}|null,
arquivadoPor, proximaEntrega{pontoId, numero, titulo, prazo}|null,
categorias[{id, chave, nome, ordem, progresso, pontos[Ponto]}], resumoPorCategoria[{id, chave,
nome, pontos, entregaveisConcluidos, entregaveisTotal, progresso, prazo{data, vencido}|null}]
(só categorias com pontos), conversas[Conversa], anexos[Anexo], somenteLeitura, permissoes, acoes`.

`Ponto`: `id, numero, titulo, descricao, prazo, prazoRelativoMes, situacaoPrazo{estado:
sem_prazo|concluido|vencido|no_prazo, dias}, progresso, resultado, resultadoSugerido,
entregaveisConcluidos, entregaveisTotal, entregaveis[{id, titulo, peso, pesoManual, estado,
entregueEm, concluidoEm, concluidoPor, comentarios (contagem), ajustePedidoEm (o último pedido de
ajuste, só no pendente; senão `null`)}], anexos[Anexo]`.
`Conversa`: `id, numero, situacao, origem (cadencia|agendada|avulsa), data, dataPrevista,
realizadaEm, andamento, modo, texto, itens[{pontoId, andamento, avancos, bloqueios,
proximosPassos}]|null, notaPrivada (só com verNotaPrivada; ausente para os demais), registradaPor,
registradaEm`. `Anexo`: `id, pontoId, tipo (arquivo|link), nome, url (só link), formato,
tamanhoBytes, criadoEm, enviadoPor`. Nomes de contas: nome de exibição, senão o nome da pessoa
ligada, senão o e-mail.

**`PATCH /pdis/:pdiId`** (`pdi/alter`) → `PdiDetalhe`. Rascunho, em andamento ou pausado.
Troca de gestor e de período geram eventos (`gestor_trocado`, `periodo_alterado`).

**`PUT /pdis/:pdiId/plano`** (`pdi/alter`) → `PdiDetalhe`. Corpo:
`{ categorias: [{ chave? | (id?, nome), pontos?: [{ id?, titulo (até 80), descricao?, prazo?,
prazoRelativoMes? (1–24), entregaveis: [{ id?, titulo (até 120), peso, pesoManual? }] }] }] }`.
Grava por diferença: com id atualiza (o entregável mantém estado e comentários; o ponto pode trocar
de categoria), sem id cria, ausente remove (ponto removido leva entregáveis, comentários e anexos).
A categoria padrão é achada pela `chave` (o id dela é ignorado); a própria, pelo id. Ids de outro
PDI: 422 `invalido`. Limites: 40 pontos. Em andamento/pausado: pelo menos 1 ponto
(`plano`/`sem_pontos`) e todo ponto com prazo (`plano.prazo`/`obrigatorio`). Eventos
`ponto_adicionado`, `ponto_removido`, `entregavel_adicionado`, `entregavel_removido` (só vigente).

**Transições** (`pdi/alter`, **200** `PdiDetalhe`):

- `POST /pdis/:pdiId/ativar` — rascunho → em andamento. Pendências em 422 por campo: `titulo`,
  `foco`, `cargoAlvoId`, `inicio`, `fim` (`fim_antes_do_inicio`, `invalido` acima de 24 meses),
  `cadencia`, `primeiraConversa` (`fora_do_periodo`), `plano` (`sem_pontos`, `sem_entregaveis`),
  `plano.prazo`. 422 `pdi_colaborador_inativo`; 409 `pdi_ja_em_andamento` (+`pdiId`). Gera a
  agenda e os lembretes.
- `POST /pdis/:pdiId/pausar` `{ motivo (obrigatório, até 500), retomadaPrevista? (hoje ou depois) }`.
  Pausado: entregáveis e conversas param (409); comentar e anexar continuam.
- `POST /pdis/:pdiId/retomar`.
- `POST /pdis/:pdiId/concluir` `{ resultados: [{ pontoId, resultado }] (todos os pontos;
`resultados`/`incompleto`ou`invalido`), aprendizados? (até 5000) }` → `PdiDetalhe`.
  Entregáveis em aberto viram `nao_entregue`; previstas saem. Concluir **não** cria o próximo PDI
  (campo extra → 400): com "criar o próximo" marcado, a tela abre o assistente
  (`…/pdis/novo?colaborador=:id&anterior=:pdiId`) e o rascunho só nasce ao avançar a etapa 1
  (`POST /pdis` com `pdiAnteriorId`), sem rascunho órfão quando a pessoa desiste.
- `POST /pdis/:pdiId/cancelar` `{ motivo, detalhes? }` — ver C.2; previstas saem.
- `POST /pdis/:pdiId/arquivar` — concluído ou cancelado.
- `DELETE /pdis/:pdiId` → **204** — só rascunho (D5); apaga os arquivos anexados.
- `POST /pdis/:pdiId/duplicar` `{ colaboradorId }` (`pdi/create`) → **201** `PdiDetalhe` do novo
  rascunho: plano copiado (pesos e prazos relativos), sem prazos fixos nem entregas.

**Condução** (`conducao_pdi/alter`):

- `POST /pdis/:pdiId/entregaveis/:entregavelId/concluir` | `/reabrir` | `/pedir-ajuste`
  `{ texto }` → **200** `PdiDetalhe`. Em andamento. Concluir: de pendente ou para conferir.
  Reabrir: de concluído. Pedir ajuste: texto obrigatório (até 2000), vira comentário marcado
  `pedidoAjuste` e o entregável volta a pendente. Transição impossível: 409.
- `GET /pdis/:pdiId/entregaveis/:entregavelId/comentarios` (`pdi/read`) →
  `[{ id, texto, pedidoAjuste, autor, criadoEm }]`.
- `POST /pdis/:pdiId/entregaveis/:entregavelId/comentarios` `{ texto }` → **201** a lista
  atualizada. Em andamento ou pausado. Texto obrigatório, até 2000.
- `POST /pdis/:pdiId/conversas` → **201** `PdiDetalhe`. Corpo: `conversaId?` (a prevista; sem ele,
  avulsa), `realizadaEm` (até hoje; `futura`), `andamento?`, `modo`, `texto` (obrigatório no livre;
  Markdown até 10000), `itens` (obrigatório no por ponto: `[{ pontoId, andamento?, avancos?,
bloqueios?, proximosPassos? }]`, cada texto até 2000, pontos do PDI sem repetir), `notaPrivada?`
  (até 5000; quem não vê a nota recebe 422 `notaPrivada`/`nao_se_aplica`). Registrar a prevista
  apaga os lembretes dela; prevista já realizada: 409.
- `POST /pdis/:pdiId/conversas/agendar` `{ data }` → **201** `PdiDetalhe` (origem `agendada`).
- `PATCH /pdis/:pdiId/conversas/:conversaId` → **200** `PdiDetalhe`. Prevista: só
  `{ dataPrevista }`. Realizada: os campos do registro (parcial); `dataPrevista` → `nao_editavel`.
- `DELETE /pdis/:pdiId/conversas/:conversaId` → **200** `PdiDetalhe`. Só prevista (409 na
  realizada).

**Anexos** (dos pontos; rascunho, em andamento ou pausado):

- `POST /pdis/:pdiId/pontos/:pontoId/anexos` (`conducao_pdi/alter`) → **201** `PdiDetalhe`. Corpo
  `application/octet-stream` (até 10 MB); cabeçalhos `x-evolli-anexo-tipo` (tipo MIME),
  `x-evolli-anexo-extensao` e `x-evolli-anexo-nome` (`encodeURIComponent`). Formatos: PDF, JPG, PNG,
  WebP, DOC, DOCX, XLSX, PPTX — extensão, tipo e conteúdo precisam concordar; Office com macro
  recusado; antivírus antes de gravar. Mesmo armazenamento privado dos documentos.
- `POST /pdis/:pdiId/pontos/:pontoId/links` `{ url (http/https, até 2000), nome? (até 120; sem ele,
o domínio) }` → **201** `PdiDetalhe`.
- `GET /pdis/:pdiId/anexos` (`pdi/read`) → `Anexo & { ponto: { numero, titulo } }[]`, do mais novo.
- `GET /pdis/:pdiId/anexos/:anexoId/arquivo` (`anexo_pdi/read`) → o arquivo
  (`Content-Disposition` com o nome; `private, no-store`; auditado `desenvolvimento.anexo.baixado`).
- `DELETE /pdis/:pdiId/anexos/:anexoId` (`conducao_pdi/alter`) → **200** `PdiDetalhe` (remoção
  lógica; o objeto é apagado).

**Linha do tempo** — `GET /pdis/:pdiId/eventos?grupo=tudo|pdi|entregaveis|arquivos|conversas|
comentarios` (`pdi/read`) → `[{ id, tipo, grupo, de, para, alvoId, alvoTitulo, texto, autor,
criadoEm, dia }]`, do mais novo; `dia` é o dia de São Paulo (agrupar). Tipos: `pdi_criado`,
`pdi_duplicado`, `estado_alterado` (de → para; `texto` = motivo), `arquivado`, `dados_alterados`,
`gestor_trocado` (nomes), `periodo_alterado`, `ponto_adicionado`, `ponto_removido`,
`entregavel_adicionado`, `entregavel_removido`, `entregavel_estado` (de → para), `comentario` e
`ajuste_pedido` (`texto` citado), `anexo_adicionado`, `anexo_removido`, `conversa_registrada`
(`para` = andamento), `conversa_agendada`, `conversa_alterada`, `conversa_removida`,
`proximo_pdi_criado`. A nota privada nunca entra.

#### B.6 Aba da ficha

**`GET /colaboradores/:colaboradorId/pdis`** (`pdi/read`; o gestor, só pessoa do time) →
`{ colaborador: { id, nome, primeiroNome, ativo }, atual: (ResumoDoPdi & { pausaMotivo,
resumoPorCategoria })|null, ultimoTerminoEm, historico: ResumoDoPdi[] (todos, inclusive rascunho e
arquivados, do mais novo), podeCriar }`. Estados da aba: nunca teve (`historico` vazio), já teve
(`atual` nulo e `ultimoTerminoEm`), com atual. Desligado: `ativo: false`, `podeCriar: false`.

#### B.7 Modelos

- `GET /pdi-modelos?origem=todos|sistema|empresa` (`modelo_pdi/read`) → `[{ id, origem, nome,
descricao, foco, publico, duracaoMeses, cadencia, pontos, entregaveis, categorias, usos,
editavel }]` (sistema primeiro).
- `GET /pdi-modelos/:modeloId` → resumo + `tituloSugerido, plano: [{ chave, nome, pontos: [{ titulo,
descricao, prazoMes, entregaveis: [{ titulo, peso }] }] }], usadoEm: [{ pdiId, titulo,
colaborador, estado }]`.
- `POST /pdi-modelos` (`modelo_pdi/create`) → **201**; `PUT /pdi-modelos/:modeloId`
  (`modelo_pdi/alter`). Corpo: `nome` (até 120), `descricao?` (até 2000), `tituloSugerido?`,
  `foco?`, `publico?` (até 200), `duracaoMeses` (1–24), `cadencia`, `plano` (o formato de
  `PUT /plano`, com `prazoRelativoMes` obrigatório em todo ponto e ≤ duração: `fora_do_periodo`).
- `DELETE /pdi-modelos/:modeloId` → **204** (lógico; os PDIs que usaram mantêm a cópia e o nome).
- `POST /pdi-modelos/:modeloId/duplicar` → **201** cópia na empresa ("(cópia)" no nome).
- Os 2 do sistema (`5d1f0a10-7e2b-4c3a-9a10-000000000001` Integração em novo cargo, 3 meses;
  `…000000000002` Preparação para liderança, 6 meses) são só leitura: `PUT`/`DELETE` → 403.

#### B.8 Desligamento (D4) e auditoria

- Ao efetivar a movimentação de desligamento, na mesma transação: o PDI em andamento ou pausado da
  pessoa naquela empresa vira `cancelado` (`motivo: "Desligamento da pessoa"`,
  `porDesligamento: true`), as previstas saem, evento e auditoria gravados. Sem vínculo ativo:
  `somenteLeitura: true`, criar/ativar/duplicar → 422 `pdi_colaborador_inativo`, demais mutações →
  409 `pdi_somente_leitura` (arquivar e excluir rascunho continuam).
- Auditoria (`audit_event`, só ids): `desenvolvimento.pdi.{criado, alterado, ativado, pausado,
retomado, concluido, cancelado, arquivado, excluido, duplicado}`,
  `desenvolvimento.entregavel.alterado`, `desenvolvimento.comentario.registrado`,
  `desenvolvimento.conversa.{registrada, alterada}`, `desenvolvimento.anexo.{enviado, removido,
baixado}`, `desenvolvimento.modelo.{criado, alterado, excluido}`; recursos `pdi`, `modelo_pdi`,
  `anexo_pdi`.

#### B.9 Banco

Migration `20261129100000_desenvolvimento_pdi`: `pdi`, `pdi_categoria`, `pdi_ponto`,
`pdi_entregavel`, `pdi_comentario`, `pdi_anexo`, `pdi_conversa`, `pdi_evento`, `pdi_lembrete`,
`pdi_modelo`; FKs compostas por empresa e por PDI; índice único parcial `pdi_vigente_unico`; CHECKs
das listas fechadas e faixas; `pdi_evento` e `pdi_comentario` sem UPDATE/DELETE para a aplicação.

#### B.10 Rotas da tela (frente W2)

O shell trata tudo o que começa com `#/desenvolvimento` como o destino `desenvolvimento`
(Colaboradores › Desenvolvimento; RH, DP, gestor e master técnico) e entrega a rota ao módulo
(`screens/desenvolvimento/rotasDeDesenvolvimento.ts`):

| Rota                                                                        | Tela                              | Frente |
| --------------------------------------------------------------------------- | --------------------------------- | ------ |
| `#/desenvolvimento`                                                         | lista de PDIs com indicadores     | W2     |
| `#/desenvolvimento/modelos[?origem=empresa][&colaborador=:id]`              | modelos (do sistema / da empresa) | W2     |
| `#/desenvolvimento/modelos/novo`                                            | novo modelo da empresa            | W2     |
| `#/desenvolvimento/modelos/:modeloId[?colaborador=:id]`                     | página do modelo                  | W2     |
| `#/desenvolvimento/modelos/:modeloId/editar`                                | editar modelo da empresa          | W2     |
| `#/desenvolvimento/pdis/novo[?colaborador=:id][&modelo=:id][&anterior=:id]` | assistente Novo PDI               | W1     |
| `#/desenvolvimento/pdis/:pdiId/rascunho`                                    | assistente com o rascunho         | W1     |
| `#/desenvolvimento/pdis/:pdiId`                                             | página do PDI                     | W1     |

Os ramos da frente W1 em `DesenvolvimentoModulo.tsx` montam o assistente e a página do PDI (ver
B.12). Da aba da ficha, "Do zero" leva a `#/desenvolvimento/pdis/novo?colaborador=:id` e "Usar um
modelo" abre a galeria de modelos com a pessoa (`…/modelos?colaborador=:id`); "Usar em um PDI" (na
galeria ou na página do modelo) leva a `…/pdis/novo?colaborador=:id&modelo=:id`. O próximo PDI
(depois de concluir) abre `…/pdis/novo?colaborador=:id&anterior=:pdiId`. O histórico abre
`…/pdis/:pdiId` (ou `…/rascunho`). Uma falha inesperada numa tela do módulo fica nela ("Não foi
possível mostrar esta tela" + "Voltar à lista"); o shell e o menu seguem. A lista completa os campos
que uma API mais antiga não manda (`acoes` vazia, `podeCriar: false`, zeros).

#### B.12 Telas da frente W1 (aba da ficha, assistente e página do PDI)

Código em `apps/web/src/screens/desenvolvimento/pdi/` e
`apps/web/src/screens/pessoas/ficha/desenvolvimento/`; cliente `api/pdiClient.ts` (detalhe,
transições, condução, anexos, linha do tempo), que reaproveita os tipos de `api/listaDePdisClient.ts`
e `api/modelosDePdiClient.ts`; rótulos, categorias e pesos vêm de `regrasDeDesenvolvimento.ts`.

- **Aba da ficha** (`AbaDesenvolvimento`, `GET /colaboradores/:id/pdis`): nunca teve (dois caminhos),
  já teve (quando o último terminou + histórico), PDI atual (estado, alertas, foco → cargo, gestor,
  modelo, período, conversas, anel de progresso, próxima conversa) com o resumo por categoria (ícone
  da categoria) e o histórico clicável (rascunho com a origem — modelo ou "do zero" — e "N pontos").
  Com abas que não cabem, a aba atual da ficha entra na área visível. Sem `podeCriar` ou sem vínculo ativo: sem os caminhos (desligado lê o
  histórico). 403/404: "sem acesso"; outro erro: "Tentar de novo".
- **Assistente** (`AssistenteDoPdi`; props `colaboradorId`, `modeloId`, `rascunhoId`, `anteriorId`,
  `onEscolherModelo` e os retornos `onRascunhoCriado`, `onAbrirPdi`, `onVoltar`, `onCriarOutro`,
  `onVerLista`): sem pessoa, modelo, rascunho nem anterior, abre na pré-etapa "Como começar" (do
  zero ou a galeria de modelos). A etapa 1 cria o rascunho (`POST /pdis`, com `inicio` hoje; do
  zero também com **6 meses**, mensal e a 1ª conversa um mês depois; de modelo, a duração e a
  cadência dele, com o foco do modelo já marcado; do anterior, `pdiAnteriorId` com título, foco,
  cargo e gestor dele — nada é gravado antes de avançar) e o módulo troca a URL para `…/rascunho` sem
  remontar; etapas 2 e 3 gravam ao avançar (`PUT /plano`, `PATCH`); a 3 consulta
  `GET /pdis/agenda-previa` para as três cadências (com `inicio`); mudar o início desloca na hora o
  fim (pela duração), a 1ª conversa e os prazos relativos; a 4 tem "Salvar como modelo"
  (`POST /pdi-modelos`: cada prazo vira "até o Nº mês" dentro da duração; sem prazo, o último mês),
  ativa e mostra a tela de sucesso (próximas datas em ordem cronológica). Etapa com erro: "N campos
  precisam de atenção" no rodapé fixo e o foco no 1º campo inválido. Prazo é
  obrigatório em todo ponto (a ativação exige) e data escolhida à mão desliga o prazo relativo.
  Lembretes: caixas gravadas, interruptor desligado (D9). "Excluir rascunho" só com `excluir`.
- **Página do PDI** (`PaginaDoPdi`; props `pdiId`, `onVoltar`, `onAbrirPdi`, `onAbrirRascunho`,
  `onCriarProximo`, `onAbrirFicha`): cabeçalho, indicadores (o período nunca é cortado), abas Plano ·
  Conversas · Arquivos · Histórico. Itens de "Mais ações" e "Registrar conversa" com uma linha de
  descrição (`aria-describedby`). Pausado: a faixa traz "Retomar PDI", o indicador vira "Retomada
  prevista" e "Registrar conversa" continua (`conversar`). Categoria do plano recolhe e mostra o
  trilho da barra a 0%. Entregável: "Ajuste pedido em dd/mm" no pendente; a caixa de comentário
  mantém o foco depois do Enter e tem o botão de anexo (ao ponto). Registro por ponto: a escolha em
  duas colunas com "N de M escolhidos". Linha do tempo com verbos próprios (ativou, pausou, retomou,
  concluiu, cancelou; concluiu/reabriu o entregável). Cada ação
  aparece só com o item correspondente em `acoes` (duplicar com `permissoes.editar`; nota privada
  com `permissoes.verNotaPrivada`; baixar anexo com `permissoes.baixarAnexos`).
- Fora: o envio de e-mail (a tela de sucesso diz que os avisos chegam numa próxima etapa), o PDF e o
  Portal (o estado "Para conferir" já é exibido e conferido).

#### B.11 Fora desta frente

Portal do colaborador (marcar entregue → `para_conferir`, assuntos para a conversa), envio de e-mail
(lembretes e avisos), PDF (D6), IA, 1:1 (D2).

### C. Correções da 2ª revisão (contrato atualizado)

#### C.1 Agenda das conversas (substitui a regra "Conversas pela cadência" de B.4)

- **Quantidade** = duração em meses (arredondada para cima) ÷ intervalo: quinzenal = 2 por mês
  (intervalo de **15 dias**), mensal = 1 por mês, bimestral = meses ÷ 2 (mínimo 1). 3 meses:
  quinzenal 6, mensal 3, bimestral 1; 6 meses: quinzenal 12.
- **Datas ancoradas no fim**: do fim do PDI para trás, um intervalo por vez (a última encerra o
  PDI); sábado, domingo e feriado (nacional ou local sem unidade) recuam para o útil anterior; se o
  recuo passar do início, avança para o próximo útil. Ex.: 30/11/2026 → 28/02/2027, quinzenal:
  15/12, 30/12, 14/01, 29/01, 12/02, 26/02; mensal: 28/12, 28/01, 26/02; bimestral: 26/02.
- **1ª conversa sugerida** = a primeira da agenda ancorada (sem feriados locais). Escolhida à mão
  (diferente da sugerida), ela abre a agenda e seguem as datas ancoradas depois dela.
- `GET /pdis/agenda-previa?inicio&fim&cadencia[&primeiraConversa]`: sem `primeiraConversa`, a
  agenda sugerida; sem `inicio` nem `primeiraConversa`: 422 `inicio`/`obrigatorio`.
- `PATCH /pdis/:id` sem `primeiraConversa`: se a gravada era a sugerida para o período/cadência
  anteriores, ela acompanha a troca de início, fim ou cadência; a escolhida à mão fica.
- Assistente: trocar duração, fim ou cadência recalcula a 1ª conversa enquanto não foi escolhida à
  mão (rascunho reaberto: só conta como à mão se difere da sugerida); a contagem de cada cadência é
  a da agenda sugerida.

#### C.2 Cancelar

- `motivo` obrigatório, lista fechada: `saiu_da_empresa`, `mudou_de_cargo_ou_area`,
  `deixou_de_fazer_sentido`, `substituido_por_outro_pdi`, `outro` (outro valor ou ausente: 400);
  `detalhes?` até 440. Gravado e devolvido em `cancelamento.motivo` como texto
  ("Mudou de cargo ou de área — detalhes"). O **rascunho** também pode ser cancelado (fica no
  histórico; excluir continua só para o rascunho).
- Janela: título "Cancelar o PDI “<título>”?", texto com quantos entregáveis em aberto ficam não
  entregues, motivo (lista) e detalhes (opcional); o botão só libera depois do motivo.

#### C.3 Pausado (P2-08)

`conduzir` vale também no pausado: concluir, reabrir e pedir ajuste de entregáveis continuam. A
página não mostra "Mês X de Y" no pausado e "Retomar PDI" age sem confirmação.

#### C.4 Lista, filtros e exportação (P2-04, P2-06, P2-07)

- `GET /pdis`: `gestorId` e `departamentoId` aceitam vários (vírgula); novos `cargoId` (cargo da
  lotação vigente; `nenhum` = sem cargo; vale também para `departamentoId`), `foco`, `origem`
  (`modelo`, `do_zero`) e `fimPrevisto` (`passou`, `ate_30`, `de_31_a_90`, `mais_de_90`). Dentro do
  grupo vale qualquer valor; entre grupos, todos. `busca` alcança pessoa, título **e gestor**.
- Resposta ganha `facetas { estados, alertas, gestores[{id,nome,total}], departamentos, cargos,
categorias, focos, origens, fimPrevisto }`: cada grupo conta com os demais filtros e sem o
  próprio (estados: sobre todos). Cada item ganha `cargo {id,nome}|null` (cargo atual).
- `GET /pdis/exportacao` (mesma query, sem páginas, `pdi/read`) →
  `{ pdis: Item[], pontos: [{ pdiId, colaborador, pdi, numero, categoria, titulo, prazo,
progresso, entregaveisConcluidos, entregaveisTotal, resultado }], entregaveis: [{ pdiId,
colaborador, pdi, numeroDoPonto, ponto, titulo, peso, estado, concluidoEm }] }`. Sem nota
  privada nem comentários. A tela gera o Excel (abas PDIs, Pontos, Entregáveis).
- Tela: Exportar ▾ (Excel da lista; "PDF dos selecionados" desabilitado — D6), seleção por linha
  e da página, painel de filtros com contagens (status com a cor, alertas, gestor, categoria,
  departamento, cargo, foco, origem, fim previsto, arquivados Ocultos/Mostrar, "Limpar tudo"),
  linha com o cargo sob o nome, gestor com iniciais e progresso só com barra e %; no rascunho,
  "Cancelar PDI" no lugar de Duplicar.

#### C.5 Indicadores (P2-05)

Rota `#/desenvolvimento/indicadores` ("Indicadores de PDI"): abas Visão geral e Eficácia, Filtrar
(departamento, gestor) e Exportar (Excel com Visão geral, Por gestor e Eficácia; PDF desabilitado).
Calculado na tela a partir de `GET /pdis` (todas as páginas). Com menos de 3 PDIs em andamento:
os 4 números (em andamento, progresso médio, conversas em dia, entregáveis para conferir), os
limites de cada leitura e a lista dos PDIs em andamento. A partir de 3: situação, categorias e
ritmo por gestor (grupos com menos de 3 PDIs ocultos). Eficácia: concluídos, resultado dos pontos
e entregáveis; evolução na avaliação "ainda sem dados" (sem IA).

#### C.6 Assistente e página (P2-01, P2-03, P2-11, P2-12)

- O módulo usa a mesma chave de tela para o Novo PDI e o rascunho que nasce dele (não remonta ao
  trocar a URL); "Criar outro" abre um assistente novo.
- Rotas: `…/pdis/novo?comecar=zero` abre a pré-etapa "Como começar" com "Do zero" marcado (ficha e
  menu "Do zero"); a pré-etapa fica no layout do assistente com o selo "Antes da etapa 1".
  `…/pdis/novo?copia=:id` ("Duplicar para outra pessoa" na página do PDI): aviso "Cópia de …",
  dados do original e a escolha da pessoa (sem a do original); a cópia nasce ao avançar a etapa 1
  (`POST /pdis/:id/duplicar` + `PATCH`).
- Foco pré-marcado "Crescer no cargo atual"; sugestões de título com o cargo atual; rodapé com
  "% · Salvar rascunho" (e "Salvar como modelo" na revisão) à esquerda e Cancelar, Voltar e Próxima
  à direita; trocar de etapa volta ao topo; "Salvar como modelo" com foco, público e resumo.
- `PdiDetalhe.cargoAtual` e `GET /colaboradores/:id/pdis` → `colaborador.cargo`: o cargo da
  lotação vigente (cabeçalhos da revisão e da página do PDI).
- Concluído: não entregue "· vai para o próximo PDI" (quando houve) e "Marcado por X na conclusão,
  em dd/mm"; prazo do ponto neutro no encerrado; histórico da ficha com resultado e "Arquivado
  em", e a origem (modelo ou do zero) em todos. Linha do tempo nunca mostra código cru de estado.
- `GET /pdi-modelos` ganha `chavesDasCategorias` (ícones no cartão; `propria` = da empresa); a aba
  "Da empresa" vem primeiro.

#### C.7 Correções da 3ª revisão (P3-01, P3-02, P3-04 a P3-15)

- **Sem gestor responsável (P3-01):** o PDI não tem conversas. `POST /pdis/:id/ativar` não exige
  cadência nem 1ª conversa quando `gestorResponsavelId` é `null` e não cria `pdi_conversa` nem
  `pdi_lembrete`. Em andamento ou pausado, ganhar um gestor (`PATCH`) gera a agenda — sem 1ª
  conversa gravada, usa a sugerida para o período (cadência gravada ou mensal) — e perder o gestor
  tira as conversas previstas da cadência. Assistente: sem gestor, aviso sob o campo com
  "Escolher um gestor só para este PDI" (abre a busca) e "Seguir sem conversas" (vira a linha
  "Sem gestor: o PDI não terá conversas"); etapa 3 com a linha "sem gestor, o PDI não tem
  conversas", sem agenda prévia e com o lembrete do gestor desligado; revisão com "Sem gestor ·
  o PDI fica sem conversas", Cadência "Sem conversas" e Conversas "—"; tela de sucesso sem a
  1ª conversa e com "Sem conversas".
- **Busca de pessoas e cargos (P3-02):** colaborador, gestor responsável e cargo-alvo
  (assistente, "Editar PDI", "Trocar gestor" e "Duplicar") são escolhidos por busca no servidor
  (`GET /colaboradores?grupo=ativos&busca=` e `GET /cargos?status=ativo&busca=`, 20 por busca),
  com iniciais e "cargo · departamento" da lotação vigente; sem lista fixa de 100. O assistente
  não lista pessoas e cargos ao abrir.
- **Prazo do ponto opcional (P3-04):** ativar e editar o plano em andamento aceitam ponto sem
  prazo (`plano.prazo` deixa de ser pendência); o ponto sem prazo nunca fica vencido e aparece
  "Sem prazo". Conferido em 30/11/2026: a referência ativa um PDI com ponto sem prazo.
- **Desligamento (P3-05, P3-06):** a janela "Desligar <pessoa>?" consulta `GET
/colaboradores/:id/pdis` e, com PDI em andamento ou pausado, avisa que ele será cancelado e fica
  no histórico; o motivo gravado passa a ser o rótulo único "A pessoa saiu da empresa"
  (`porDesligamento: true`). Mudou a situação da pessoa, a aba Desenvolvimento da ficha recarrega.
- **Carregamento (P3-07):** esqueleto da trilha e do cartão no assistente e da faixa, avatar,
  indicadores, abas e cartões na página do PDI.
- **Pausado (P3-08):** prazos e lembretes param; entregas, conversas, comentários e anexos
  continuam (textos da janela, da faixa e do menu); o prazo do ponto fica neutro no pausado.
- **Cancelar (P3-09):** rascunho com texto próprio ("fica guardado no histórico, só para leitura, e
  não pode mais ser ativado"); a dica "libera depois de escolher o motivo" fica sob o campo e o
  rodapé fica parado à direita; a lista de motivos abre no fluxo da janela.
- **Pré-etapa (P3-10):** Cancelar e Continuar à direita; a opção não escolhida com fundo neutro.
- **Cópia (P3-11):** sem "Começando do zero" no assistente da cópia; `ResumoDoPdi` e `PdiDetalhe`
  ganham `copiaDe { id, titulo } | null` (do evento `pdi_duplicado`), e a origem aparece como
  "cópia de “<PDI>”" no histórico da ficha e no quadro "Origem".
- **Lista (P3-12):** pessoa, gestor e título em uma linha com reticências (texto inteiro no
  `title`); colunas redistribuídas; busca "Buscar pessoa, PDI ou gestor"; "Limpar tudo" sempre no
  topo do painel de filtros (desabilitado sem filtro); iniciais só de palavras com letra; a 375 px
  cada PDI vira um cartão. O cargo da linha, do filtro e dos cabeçalhos é o da lotação mais
  recente do vínculo (para quem foi desligado, o último cargo).
- **Concluir (P3-13):** o título do ponto ocupa a linha e o seletor do resultado fica embaixo; o
  título do PDI no cartão-resumo ocupa a linha toda.
- **Cabeçalho do PDI (P3-14):** a partir de 1024 px o selo e o "Mês X de Y" seguem a última
  palavra do título (título longo quebra; não há reticências no título), o texto fica abaixo da
  faixa e a linha pessoa · cargo · gestor e os indicadores ficam em uma linha com reticências.
- **Etapa 2 (P3-15):** a 1ª categoria vem aberta (também quando o rascunho devolve o plano);
  sem nenhum ponto, "Próxima etapa" fica desabilitada com a dica "Inclua pelo menos 1 ponto para
  seguir" antes dos botões (`CadastroEmEtapas.dicaDoRodape`, sem tirar a barra de progresso).
- **Fora desta rodada:** P3-03 (porta de entrada do gestor direto no menu) aguarda decisão da
  proprietária.
