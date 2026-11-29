# T217 — Documentos da ficha do colaborador (revisão completa)

**Estado:** em andamento. **Base:** `main` em `41a586c` (T216 integrada pela PR #208).

## Objetivo

Revisar a aba Documentos da ficha do colaborador entregue na T213 e completá-la: todas as
funcionalidades, regras de negócio, estados, mensagens e permissões, conferidos com cenários reais de
RH e DP, com arquivos sintéticos.

## Regras que continuam valendo (T213)

- Arquivo no armazenamento privado, com quarentena e verificação antivírus antes de gravar.
- Só arquivos sintéticos em testes e na prévia.
- Segredos de armazenamento e antivírus só nas variáveis de ambiente.

## Fora de escopo

Envio de e-mail (etapa posterior, depois de fechar a ficha do colaborador), assinatura eletrônica,
OCR e leitura automática.

## Apêndice — contrato e decisões desta entrega

(acrescentado durante a entrega)

### Frente A — tabela da ficha e regras de arquivo

**Decisões aplicadas (proprietária, 2026-11-28):** (1) a aba Documentos da ficha mostra só a
tabela do que foi enviado; o checklist de envio fica na edição e na etapa 4 do cadastro; (2) o nome
original do arquivo é guardado e mostrado, e os formatos aceitos passam a ser PDF, DOC, DOCX, JPG,
PNG e WebP (sem HEIC), até 10 MB, com conferência do conteúdo e antivírus como antes; (3)
colaborador desligado continua com documentos editáveis. Decisões do coordenador: o histórico de
versões continua guardado e não aparece na tela; removidos ficam invisíveis; "Enviado por" aparece
para quem lê a aba, inclusive o `master_tecnico`.

**Banco** — migration aditiva `20261128064100_documentos_nome_original_formatos`:

- `versao_documento_colaborador.nome_original VARCHAR(255)` (nulo nas versões anteriores);
- `FormatoDocumentoColaborador` ganha `doc`, `docx` e `webp`.

**API** (`/v1/colaboradores/:colaboradorId/documentos`):

- Envio e troca aceitam o cabeçalho opcional `x-evolli-documento-arquivo` (nome original
  codificado com `encodeURIComponent`). O servidor guarda só o último trecho do caminho, sem
  caracteres de controle ou invisíveis, com espaços simples e até 255 caracteres (cortado antes da
  extensão). Ausente, vazio ou malformado vira `null`; nunca recusa o envio. A auditoria continua
  sem nome, categoria, tamanho, hash ou chave.
- Conferência do arquivo (extensão, tipo declarado e conteúdo precisam concordar):
  - DOC: contêiner OLE com o fluxo `WordDocument`, setores inteiros de 512 bytes (mínimo 3);
  - DOCX: pacote ZIP com `[Content_Types].xml` e `word/document.xml` e o registro de fim do
    diretório; outro ZIP (planilha, por exemplo) é recusado;
  - WebP: `RIFF` + `WEBP`, com o tamanho declarado cobrindo exatamente o arquivo;
  - DOC ou DOCX com macro (`_VBA_PROJECT`, `Macros`, `VBA` no OLE; `vbaProject.bin` no ZIP):
    recusa `documento_com_macro` (422).
- A lista (e as respostas de envio, troca e nova verificação) passa a trazer:
  - `nomeArquivo: string | null` — nome original da versão atual; `null` para o
    `master_tecnico` (como o nome livre de "outros");
  - `enviadoPor: { nome: string | null, papel: AccessRole } | null` — autor da versão atual (nome
    de exibição da conta; sem ele, só o papel), visível a todos que leem a lista.
- O download pela API continua com o nome neutro (`categoria-AAAA-MM-DD.ext`); a tela é que salva
  com o nome original quando ele existe. DOC: `application/msword`; DOCX:
  `application/vnd.openxmlformats-officedocument.wordprocessingml.document`; WebP: `image/webp`.

**Tela — ficha › Documentos** (`TabelaDeDocumentosDaFicha`):

- Cabeçalho: título, resumo "N arquivo(s) · último envio em dd/mm/aaaa" (sem arquivos: "Nada
  enviado ainda") e "Enviar documento", que abre a edição na seção Documentos (só RH e DP).
- Contador na aba (pílula com a quantidade; some em 0). Lido com a ficha e atualizado pela aba a
  cada carga; aberta já na aba, uma leitura só.
- Colunas: Documento (ícone, tipo e nome original — sem ele, formato e tamanho), Enviado por
  ("Nome (Papel)"), Data de envio ("dd/mm/aaaa às HH:MM", fuso de Brasília) e ações.
- Ordem: do envio mais recente para o mais antigo (versão atual); empate mantém a ordem da API.
- Ações (RH e DP, só no aprovado): Ver (PDF e imagens; DOC e DOCX só baixam), Baixar e "⋯" com
  Remover (em vermelho, com ícone) — e "Verificar de novo" enquanto o antivírus não respondeu.
  Em verificação e reprovado aparecem como selo na linha, sem Ver nem Baixar.
- Remover pede confirmação citando tipo e arquivo e dizendo que ele continua guardado; ao
  confirmar, aviso flutuante, lista, resumo e contador atualizados, foco na linha vizinha (ou no
  título). Falhas de ver, baixar, verificar e remover viram aviso flutuante de erro.
- Estados: esqueleto de três linhas na carga ("Carregando…" no resumo), falha com "Tentar de novo"
  e vazio ilustrado dentro da tabela, com o cabeçalho das colunas e "Enviar documento".
- Telas estreitas (até 40rem): cada linha vira um cartão, sem rolagem horizontal; toque com alvo
  de 44 px.

**Tela — edição e etapa 4** (mínimo, porque a lista por vínculo é da frente B): Baixar fora do
"⋯", nome original e "Enviado em dd/mm/aaaa" na linha, limite e formatos no subtítulo, mensagem
de tamanho com o tamanho do arquivo e o limite, recusa de macro traduzida e textos próprios no lugar
dos que repetiam a referência ("Documentos principais", "N de 5 anexados.", "Nome do documento",
exemplo sem dado de saúde, confirmação de remoção dizendo que o arquivo continua guardado).

**Diferenças conscientes:** DOC e DOCX não têm "Ver" (o navegador não abre; só baixar); o arquivo
nunca sai por link do armazenamento, sempre pela rota autenticada; a confirmação usa a janela padrão
do Evolli (ícone ao lado do título e botões à direita).

**Provas:** unitários da API (conferência dos formatos, macro, nome original e projeção da lista);
e2e `documentos-colaborador` atualizado (nome original saneado, quem enviou, DOCX e WebP aceitos,
DOCX com macro recusado, `master_tecnico` sem nome do arquivo) — não executado nesta frente;
testes de tela da tabela, da ficha (contador, envio pela edição, desligado editável) e da edição.

### Documentos por vínculo, tipos da empresa, envio de vários e revisão

Decisão da proprietária de 2026-11-28 (item 4): entram agora a lista de documentos por vínculo,
o catálogo de tipos próprios da empresa, o envio de vários arquivos de uma vez e a revisão
(aprovar, reprovar com motivo, pedir correção). Sem portal ainda: o que o RH envia entra
aprovado; a revisão fica pronta para o que vier do portal.

**Migrations (aditivas, diff do schema vazio):**

- `20261128140000_documentos_vinculo_categorias`: valores novos de
  `CategoriaDocumentoColaborador` (tipos das listas por vínculo e `personalizado`) e sete ações
  de auditoria. Separada porque valor novo de enum não pode ser usado na mesma transação.
- `20261128140100_documentos_vinculo_revisao`: enums `GrupoDocumentoColaborador`,
  `SituacaoRevisaoDocumento`, `OrigemEnvioDocumento`; tabela `tipo_documento_personalizado`;
  `documento_colaborador.tipo_personalizado_id` (FK composta com a empresa); em
  `versao_documento_colaborador`: `origem` (padrão `rh`), `revisao` (padrão `aprovado`),
  `revisado_em`, `revisado_por_id`, `motivo_revisao` (até 500). CHECKs: nome do tipo não vazio,
  ao menos um vínculo, arquivamento coerente, `personalizado` ⇔ tipo informado, motivo
  obrigatório só ao reprovar ou pedir correção, aguardando revisão sem revisor.

**Lista por vínculo (código, `documentos-esperados.ts`):** grupos `lei`, `empresa` e
`se_tiver`; exigência `obrigatorio`, `opcional` ou `se_aplicar`; dica e norma opcionais.

| Vínculo                                               | Lista                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLT, Temporário, Outro controlado, Part-time, Trainee | Lei: RG/CNH, CPF, Carteira de Trabalho e exame admissional (obrigatórios), reservista (se aplicar). Empresa: comprovante de endereço (obrigatório), escolaridade, título de eleitor e foto 3x4 (opcionais). Se tiver: certidão de nascimento e vacinação dos filhos, vale-transporte e casamento (se aplicar). |
| Aprendiz                                              | A da CLT, com o comprovante de matrícula (se aplicar).                                                                                                                                                                                                                                                         |
| PJ                                                    | Empresa: contrato de prestação de serviços, cartão CNPJ, contrato social ou MEI, documento do responsável e comprovante de endereço da empresa (obrigatórios); certidões negativas e inscrição municipal (opcionais). Sem Carteira de Trabalho.                                                                |
| Estágio                                               | Lei: termo de compromisso, comprovante de matrícula, RG/CNH e CPF (obrigatórios). Empresa: comprovante de endereço, histórico escolar e exame médico (opcionais). Sem Carteira de Trabalho.                                                                                                                    |
| Freelancer                                            | Lei: RG/CNH e CPF. Empresa: contrato de prestação de serviços e comprovante de endereço (obrigatórios). Sem Carteira de Trabalho.                                                                                                                                                                              |

Os tipos próprios ativos entram no fim do grupo escolhido, nos vínculos marcados; no grupo
"se tiver" valem como "se aplicar". O vínculo do colaborador é o principal na empresa ativa
(mesma regra da listagem); sem vínculo, vale a lista da CLT.

**Pendência:** obrigatório sem arquivo aceito (antivírus não reprovado e revisão aprovada).
Arquivo em verificação conta; reprovado, correção pedida e aguardando revisão continuam
pendentes. Alimenta a contagem do checklist e o ponto de "Documentos" no menu da edição.

**Rotas novas:**

- `GET /v1/colaboradores/:id/documentos/esperados` → `{ tipoVinculo, itens[] }` (permissão
  `documento_colaborador`/`read`). Item: `chave` (`categoria` ou `personalizado:<id>`),
  `categoria`, `tipoPersonalizadoId`, `rotulo`, `grupo`, `exigencia`, `dica`, `norma`.
- `GET /v1/documentos-colaborador/esperados?tipoVinculo=…` → a mesma forma, para a etapa 4 do
  Novo colaborador; tipo desconhecido é 422 `tipo`/`invalido`.
- `GET /v1/documentos-colaborador/tipos[?incluirArquivados=true]`, `POST …/tipos`,
  `PATCH …/tipos/:id` (só os campos enviados), `POST …/tipos/:id/arquivar`,
  `POST …/tipos/:id/reativar`. Recurso novo de RBAC `tipo_documento_personalizado`: RH e DP
  leem, criam e alteram na empresa ativa; o `master_tecnico` só lê, com empresa ativa; os demais
  papéis são negados. Corpo: `nome` (até 120), `orientacao` (até 200, opcional), `grupo`,
  `vinculos` (ao menos um), `obrigatorio`. Erros por campo (422) e nome repetido entre os ativos,
  sem diferenciar maiúsculas e espaços, é 409 `nome`/`em_uso`. Tipo de outra empresa é 404.
  Nada se apaga: arquivar tira o tipo das listas e os arquivos já enviados continuam.
- Envio: em `categoria=personalizado`, o cabeçalho `x-evolli-documento-tipo-personalizado`
  leva o id de um tipo ATIVO da empresa; ausente, inválido, de outra empresa, arquivado ou em
  outra categoria é 422 `documento_tipo_personalizado_indisponivel`. O limite de 5 vale por
  tipo próprio.
- `POST /v1/colaboradores/:id/documentos/:documentoId/revisao` com
  `{ decisao: "aprovar" | "reprovar" | "pedir_correcao", motivo? }` (`documento_colaborador`/
  `alter`): só a versão `aguardando_revisao` aceita decisão; aprovar exige o antivírus aprovado;
  reprovar e pedir correção exigem motivo (até 500, sem caractere de controle). Códigos 422:
  `documento_revisao_indisponivel`, `documento_revisao_sem_verificacao`,
  `documento_revisao_decisao_invalida`, `documento_revisao_motivo_obrigatorio`,
  `documento_revisao_motivo_invalido`. A mudança é condicional (a segunda decisão é recusada).

**DTO do documento (acréscimos):** `tipoPersonalizadoId`, `origem` (`rh`/`portal`) e
`revisao { situacao, motivo, revisadoEm }`. Em `personalizado`, `nome` é o nome do tipo (do
catálogo, visível a todos que veem a lista); o motivo da revisão, como o nome de "outros", não
vai ao `master_tecnico`. Envio e troca pelo RH nascem `origem=rh` e `revisao=aprovado`, com o
RH como revisor.

**Auditoria (sem nome, orientação, motivo ou conteúdo):**
`pessoas.documento_colaborador.revisao_aprovada`, `.revisao_reprovada`, `.correcao_pedida`
(id do documento) e `pessoas.tipo_documento_personalizado.criado`, `.alterado`, `.arquivado`,
`.reativado` (id do tipo).

**Tela:**

- Edição › Documentos: "Documentos do vínculo" com a contagem de obrigatórios; o vínculo; os
  grupos em cartão, cada linha com nome, selo da norma, dica, estado (Pendente, Sem arquivo,
  estado do antivírus ou da revisão), ações e a exigência; "Adicionar tipo em …" no fim de cada
  grupo; "Tipos da empresa" (painel com criar, editar, arquivar e reativar) e "Enviar vários".
  O que o vínculo não pede (ou tipo arquivado) aparece em "Outros documentos".
- Enviar vários: painel com área de escolher ou soltar arquivos; para cada um, nome, tamanho ou
  problema, "Tirar" e o tipo sugerido pelo nome do arquivo (editável); rodapé com arquivos, sem
  tipo e com problema; "Enviar N" só sem pendência. Cada arquivo sobe à parte, com chave própria,
  pelas mesmas regras de formato, tamanho e antivírus; a falha de um não impede os outros e pode
  ir de novo com a mesma chave.
- Revisão: selo "Aguardando revisão", "Reprovado na revisão" ou "Correção pedida" e o motivo
  na linha; no menu, Aprovar (só com antivírus aprovado), Reprovar e Pedir correção, as duas
  com janela de motivo obrigatório.
- Etapa 4 do Novo colaborador: a lista do vínculo escolhido na etapa 2, nos mesmos grupos; sem
  a lista do servidor, valem os cinco principais. O tipo próprio sobe com o id do tipo.

**Fora desta frente:** a tabela da aba da ficha, o nome original do arquivo, os formatos novos
e os textos e diálogos de remoção (frente A); o portal (envio pela pessoa) e o e-mail.

### 1ª revisão lado a lado (R1-01 a R1-14)

**Migration (aditiva, diff do schema vazio):** `20261128150000_documentos_tipo_resposta_modelo`
— enums `RespostaTipoDocumento` (`arquivo`, `texto`) e `LadoDocumento` (`frente`, `verso`);
em `tipo_documento_personalizado`: `resposta` (padrão `arquivo`), `formatos` (padrão PDF, JPG
e PNG; ao menos um), `frente_verso` e as colunas do arquivo-modelo (`modelo_chave` única,
formato só PDF/DOC/DOCX, tamanho, hash, nome original, quando e quem; tudo ou nada); em
`documento_colaborador`: `lado` (só em `personalizado`); em `versao_documento_colaborador`:
`valor_texto` (até 200) e `chave`, `formato`, `tamanho_bytes` e `hash_sha256` anuláveis — a
versão é um arquivo OU um valor em texto (CHECK), e o texto nasce aprovado.

- **R1-01 — um arquivo por tipo.** Todo tipo da lista (e cada tipo próprio, por lado) aceita
  um documento ativo; só "outros" aceita vários (até 5). O 2º envio do mesmo tipo é 409
  `documento_tipo_ja_enviado` com `documentoId` do existente, conferido antes do antivírus e
  de novo na transação, com trava por colaborador (`pg_advisory_xact_lock`); nada é gravado.
  O caminho é a versão nova (`POST …/:id/versoes`). Documentos duplicados de antes continuam
  na lista (sem migração de dados). "Enviar vários" mostra "substitui o arquivo atual" e manda
  como versão nova; se o tipo ganhar arquivo no meio do caminho, o 409 vira versão nova com a
  mesma chave; dois arquivos do lote para o mesmo tipo são problema.
- **R1-02 —** recusas do envio com texto neutro; "pela ficha do colaborador" só na etapa 4
  (`falhaDoEnvio(erro, "etapa")`).
- **R1-03 —** o `Button`/`IconButton` base herda o tamanho da fonte do texto
  (`text-[length:inherit]`), não os 13,33 px do navegador; vale para o sistema todo.
- **R1-04 —** recusas de ver, baixar, revisar, verificar e remover viram texto próprio
  (`falhaDaAcao`): revisão já feita ("Este documento já foi revisado. A lista foi
  atualizada."), antivírus pendente, arquivo não liberado, 404 e 409 recarregam a lista.
- **R1-05 — decisão (paridade):** exame admissional na lista da lei como **opcional**, com
  `soRh: true` ("só o RH anexa quando receber"): não gera pendência nem vai ao portal.
- **R1-06 — decisão (paridade):** o tipo da empresa ganha "como a pessoa responde" (arquivo ou
  texto/número — o texto é um valor curto guardado na versão, sem arquivo, `POST
/v1/colaboradores/:id/documentos/texto` `{ tipoPersonalizadoId, valor }`: 201 no primeiro,
  200 com versão nova depois; o valor não vai à trilha nem ao `master_tecnico`), formatos
  aceitos por tipo (fora deles: 422 `documento_formato_nao_aceito_no_tipo`), "pedir frente e
  verso" (dois documentos do mesmo tipo, um por lado, cabeçalho `x-evolli-documento-lado`;
  sem lado: 422 `documento_lado_obrigatorio`; lado fora desse tipo: 422
  `documento_lado_invalido`), arquivo-modelo para baixar (`POST`/`GET`/`DELETE
/v1/documentos-colaborador/tipos/:tipoId/modelo`; PDF, DOC ou DOCX, até 10 MB, mesmo
  armazenamento privado e mesmo antivírus antes de gravar; reprovado é 422
  `documento_modelo_reprovado_antivirus` e não é gravado; virar "texto" tira o modelo e os
  lados), sugestões ao digitar o nome (catálogo próprio de nomes comuns, sem repetir tipo ativo)
  e prévia do item. A lista esperada traz `resposta`, `formatos`, `frenteVerso` e
  `temModelo`. Na edição: "Preencher"/"Alterar resposta" (janela com foco no campo), uma linha
  por lado, o campo de arquivo só com os formatos do tipo e "Baixar modelo"; na etapa 4, uma
  linha por lado e o tipo de texto respondido depois, na edição. "Guardar na lista da empresa"
  é o próprio catálogo (vale para as próximas admissões). Pendência do tipo com frente e verso:
  basta um lado (a referência não distingue).
- **R1-07 — decisão:** "Enviado por" = nome de exibição; sem ele, o nome do colaborador ligado
  à conta (ligação vigente); sem os dois, o e-mail da conta; sempre com o papel
  (`nomeDeQuemEnviou`). Não havia função central no "emitido por" das Pesquisas (é da tela).
- **R1-08 —** a edição usa o aviso flutuante (sucesso e erro, região viva) no lugar do texto
  no topo da seção.
- **R1-09 —** menu da linha na edição: ações de revisão, separador, "Trocar arquivo" com ícone
  e "Remover" em perigo com lixeira.
- **R1-10 —** uma só janela de remover (`JanelaDeRemover`) para ficha e edição, texto próprio,
  sem "da ficha".
- **R1-11 —** rodapé do "Enviar vários" com os botões sempre à direita; recusa definitiva vira
  problema do arquivo (fora do "Enviar N", limpa ao trocar o tipo); "Outro documento" com nome;
  a janela de reprovar/pedir correção diz qual documento e põe o foco no Motivo.
- **R1-12 —** na ficha, "Aguardando revisão" tem "Revisar" no "⋯": leva à edição e o foco vai
  ao "⋯" da linha do documento (pedido de foco em memória, uma vez, mesmo colaborador).
- **R1-13 —** hover do botão de ícone um tom acima da linha (véu da cor do texto); a 375 px a
  coluna Documento reserva o espaço das três ações; a 1366 px na edição o nome do arquivo tem
  espaço e "Enviado em" não quebra (o selo desce quando não cabe).
- **R1-14 —** nomes acessíveis iguais na ficha, na edição e na etapa 4 ("Ver RG", "Baixar RG").
- **D-09 (mantido):** DOC e DOCX só baixam (sem "Ver"), decisão anterior da frente A.

**Provas:** unitários da API (regra de um por tipo, resposta/lado/formatos/modelo, regras do
tipo, projeção com texto e lado, nome de quem enviou, exame só RH, filtro do 409); e2e
`documentos-colaborador` (409 com id, tipo livre após remover, simultâneos, "Enviado por") e
`documentos-colaborador-vinculo` (opções do tipo, texto, lados, formatos, modelo); testes de
tela da edição, ficha, etapa 4, "Enviar vários", tipos da empresa e sugestões.

### 2ª revisão lado a lado (R2-01 a R2-16)

- **R2-01 —** o pedido de foco que a ficha deixa para a edição ("Revisar") só é consumido com a
  lista de documentos na tela; no StrictMode o efeito de montagem roda duas vezes e não gasta o
  pedido antes da hora. Continua valendo uma vez, só para o mesmo colaborador.
- **R2-02 —** no tipo com frente e verso, o lado acompanha o nome em todo lugar
  (`nomeDoDocumento`/`rotuloComLado`): linha da ficha, nomes acessíveis (Ver, Baixar, Mais
  ações), janela de remover, janela de revisão e avisos.
- **R2-03 —** basta um lado: com um lado valendo (não reprovado pelo antivírus nem na revisão,
  sem correção pedida), o outro fica "Sem arquivo", neutro, e a exigência dele aparece como
  "Opcional" — na edição e na etapa 4.
- **R2-04 —** com arquivo enviado, "Baixar modelo" vai para o "⋯" (o Baixar da linha é o do
  arquivo); sem arquivo, segue como botão na linha.
- **R2-05 —** PJ: contrato de prestação de serviços, cartão CNPJ, contrato social ou MEI e
  documento do responsável vêm no 1º grupo da lista (`grupo: "lei"` na API), que no PJ se chama
  "Necessários para o contrato", com texto próprio; o resto fica em "Pedidos pela empresa". O
  título vale na edição, na etapa 4 e no "Enviar vários".
- **R2-06 —** o resumo da aba conta documentos (a resposta em texto também): "1 documento ·
  último envio em …", "3 documentos · …"; o estado vazio e o aviso de remoção falam em
  documento. A resposta em texto tem ícone próprio na ficha e na edição.
- **R2-07 —** listas de formatos por uma só função (`listaDeFormatos`): vírgulas, "ou" antes do
  último e a grafia "WebP" ("PDF ou PNG", "PDF, JPG ou PNG").
- **R2-08 —** o arquivo-modelo baixa com o nome original guardado: a API manda o nome neutro de
  reserva e o original em `filename*` (UTF-8, RFC 5987, todo codificado —
  `disposicaoDoDownload`); o cliente lê o `filename*` e, malformado ou ausente, fica o neutro.
- **R2-09 —** a etapa 4 oferece "Baixar modelo" igual à edição (na linha sem arquivo; no "⋯"
  com arquivo escolhido); a falha aparece na própria linha.
- **R2-10 —** menu do sistema (`DropdownMenuItem`): o ícone ganha um espaço de largura fixa
  (`icone`, `data-icone-do-item`) e, num menu em que algum item tem ícone, o item sem ícone
  reserva a mesma largura (regra em `ui/estilos.css`); os rótulos ficam alinhados.
- **R2-11 —** "Tipos da empresa": ativos antes dos arquivados; cada tipo diz como é respondido
  ("Texto ou número", ou "Arquivo: <formatos>", com "frente e verso" e "com arquivo para
  baixar" quando valem).
- **R2-12 —** a prévia do item no formulário do tipo mostra "Baixar modelo" quando há arquivo
  para baixar (resposta em arquivo).
- **R2-13 —** a janela "Preencher" mostra a orientação do tipo (ligada ao campo por
  `aria-describedby`).
- **R2-14 —** a 375 px, na ficha, o tipo divide a 1ª linha com as ações e o nome do arquivo usa
  a largura toda embaixo.
- **R2-15 —** `Dialog` ganha `destrutiva`: sem foco pedido pela tela, o foco inicial vai à ação
  segura do rodapé (`data-acao-segura`, Cancelar), como as confirmações destrutivas que já
  existiam no sistema. Aplicado só às destrutivas: remover documento, excluir ausência (lista e
  ficha) e desativar política de férias; as demais janelas seguem com o foco no título.
- **R2-16 —** edição a 1366 px: coluna do rótulo mais larga (`1.35fr` × `1.5fr`); a dica da
  Carteira de Trabalho fica em até duas linhas.
- **Extra —** os botões só de ícone (ficha e edição) herdam a fonte (`font: inherit`).

Sem migration. **Provas:** unitários da API (grupos do PJ, `disposicaoDoDownload`); e2e
`documentos-colaborador-vinculo` (cabeçalho do download do modelo); testes de tela da edição,
ficha, etapa 4, "Enviar vários", tipos da empresa, cliente HTTP, `Dialog` e `DropdownMenu`;
cada mudança com ao menos três mutantes mortos.

### 3ª revisão lado a lado (R3-01 a R3-06)

- **R3-01 —** edição e etapa 4 com uma **grade comum** de colunas fixas, igual em todas as linhas
  e em todas as listas da página (grupos do vínculo, "Outros documentos" e a linha "Nome do
  documento"): rótulo `minmax(12rem, 1fr)`, arquivo ou estado `minmax(0, 1.4fr)`, ações
  `10.25rem` (o "Enviar arquivo", o maior conjunto; três botões de ícone cabem) e exigência
  `6rem` (variáveis `--documentos-*` em `.documentos`). Cada célula tem lugar explícito (nada
  muda de coluna) e a dica ocupa rótulo + arquivo numa célula própria
  (`documentos__detalhe-da-linha`), sem quebrar em quatro linhas. Quando alguma linha tem um botão
  de ícone ao lado do "Enviar arquivo" (`documentos__acao-extra`: "Baixar modelo" e, na etapa
  4, "Remover da lista", agora só ícone com nome acessível e dica), a coluna das ações cresce na
  página inteira (`:has`), e as listas continuam alinhadas. "Outros documentos" virou cartão como
  os grupos (mesma margem interna, mesmas colunas). O selo fica **sempre embaixo** do nome e do
  tamanho, no começo da coluna — onde fica o selo das linhas sem arquivo —, em arquivo e em
  resposta em texto. Fecha também o parcial de R2-16. Medido na prévia a 1366 px: etapa 4 com
  rótulo, arquivo/selo, ações e exigência no mesmo x em todas as linhas (inclusive a do arquivo
  e a do campo "Nome do documento"); edição idem nos grupos e em "Outros documentos".
- **R3-02 —** o navegador lê os **primeiros bytes** do arquivo ao escolher
  (`conferirConteudoDoArquivo`: PDF `%PDF-`, PNG, JPEG `FF D8 FF`, WebP `RIFF…WEBP`, DOCX `PK`,
  DOC OLE) e recusa na hora o conteúdo que não é o formato do nome, com o **mesmo texto** da
  recusa do servidor (`CONTEUDO_NAO_CONFERE`, usado também por `documento_formato_invalido`). Vale
  em todas as entradas: etapa 4 (a linha fica Pendente, nada é guardado; só a última escolha da
  linha vale), edição (envio novo, troca e "Outros"; nada vai ao servidor) e "Enviar vários" (o
  arquivo entra na lista já com problema). Sem conseguir ler, deixa seguir: o servidor continua a
  guarda final (estrutura inteira, macro, antivírus).
- **R3-03 —** a prévia do item no "Novo tipo" mede a própria largura (container query): estreita,
  o texto fica com a largura toda e os botões descem para baixo dele.
- **R3-04 —** a 375 px (pela largura da lista, não da janela), o rótulo usa duas trilhas e não
  divide a largura com o botão; o nome do arquivo fica com a largura toda, o selo embaixo e as
  ações na linha seguinte, à direita; sem arquivo, o selo e o botão dividem a mesma linha.
- **R3-05 —** janela "Preencher": o rótulo "Resposta" primeiro e a orientação logo abaixo, como
  descrição do campo (`aria-describedby` mantido).
- **R3-06 —** o contador da aba Documentos da ficha diz "1 documento" / "N documentos".
- **Observações —** a etapa 4 diz uma vez só que os arquivos sobem ao concluir (no cabeçalho da
  etapa); a janela "Confirmar cadastro" ganhou a linha "Documentos" ("Nenhum documento
  escolhido", "1 documento, enviado logo depois do cadastro", "N documentos, enviados logo
  depois do cadastro").

**Pendência registrada (fora do escopo desta revisão):** na etapa 2 do Novo colaborador, o
select "Nível" estica quando o campo do cargo mostra erro.

Sem migration e sem mudança na API. **Provas:** testes de tela da etapa 4, edição, "Enviar
vários", ficha e Novo colaborador; unitários da leitura do conteúdo; contratos de CSS da grade;
arquivos sintéticos com assinatura (`src/test/arquivosSinteticos.ts`); cada mudança com ao menos
três mutantes mortos.

### 4ª revisão lado a lado (R4-01 a R4-07)

- **R4-01 —** a grade comum ficou com o rótulo de `15rem` a `18.5rem` (os nomes mais longos da
  lista, como "Certidão de casamento ou união estável", e "Carteira de Trabalho" com o selo da
  norma cabem numa linha a 1366 px), o estado com mínimo de `7.5rem` e o resto, e as ações
  **sempre** com a largura do botão principal (`--documentos-botao`, `10.25rem`: o "Enviar
  arquivo" ou três botões de ícone). A coluna das ações não muda mais de largura por página
  (saiu a regra `:has`): o "Baixar modelo" da linha sem arquivo fica **ao lado do nome**, no
  lugar do selo da norma (tipo próprio não tem norma), e com arquivo continua no "⋯"; o "Remover
  da lista" de um Outro sem arquivo, na etapa 4, fica na coluna da exigência (Outros não têm
  exigência). Abaixo de `44rem` de lista a forma estreita assume (os mínimos já não cabem). O
  nome longo do arquivo corta com reticências dentro da coluna do estado (a trilha do texto não
  cresce e não invade as ações). Medido a 1366 px: edição (lista de 775 px) com rótulo 296 px,
  estado 147 px, ações 164 px e exigência 96 px, todos os rótulos numa linha; etapa 4 (lista de
  751 px) com rótulo 296 px e estado 123 px, idem (no Estágio, o selo da lei desce para baixo
  do "Termo de compromisso de estágio", que continua numa linha).
- **R4-02 —** em "Outros documentos", o campo "Nome do documento" e o "Adicionar" ficam num
  bloco que ocupa as colunas do estado e das ações (`documentos__novo-campo`): o campo tem a
  largura do estado e o "Adicionar" fica na coluna das ações, com a mesma largura e a mesma
  borda direita dos "Enviar arquivo" (classe `documentos__acao-principal`, também no "Enviar
  arquivo" e no "Preencher"). O exemplo do campo ficou curto ("Ex.: Crachá") e não corta.
- **R4-03 —** na etapa 4, o "Ver" do arquivo escolhido só aparece para PDF e imagem (JPG, JPEG,
  PNG e WebP); para DOC e DOCX fica só o "⋯", e o foco depois da escolha vai a ele.
- **R4-04 —** a prévia do "Novo tipo" mostra a linha como ela é: "Enviar arquivo" (ou
  "Preencher") com o visual do botão secundário e o ícone, e o "Baixar modelo" como botão de
  ícone ao lado do nome. A prévia continua fora do leitor de tela (só ilustra).
- **R4-05 —** a sugestão pelo nome do arquivo (no "Enviar vários") aceita, para os tipos da
  empresa, a 1ª palavra significativa do nome do tipo ou a maioria das palavras, sem acento e em
  qualquer ordem; ganha quem tem mais letras encontradas (a pista do sistema mais longa continua
  ganhando). No tipo com frente e verso, o lado sai da palavra "verso" no nome; sem ela, frente.
- **R4-06 —** o aviso depois de remover é um só, na ficha e na edição: "<documento> saiu da lista
  de documentos." (`avisoDeRemocao`), sem falar em "ficha".
- **R4-07 —** a 375 px, na ficha, a folga à direita do tipo segue o número de ações da linha
  (`--acoes-da-linha`, 1 a 3) e a largura real do botão de ícone (`--tabela-documentos-acao`:
  36 px com mouse, 44 px no toque): a linha com só o "⋯" não quebra o nome.
- **Menores —** a confirmação de remover (ficha e edição) tem papel `alertdialog` (prop `papel`
  do `Dialog`, padrão `dialog`); no "Enviar vários", o aviso "N arquivos recebidos" só aparece
  depois de a lista da edição atualizar.

Sem migration e sem mudança na API. **Provas:** testes de tela da etapa 4, edição, ficha, "Novo
tipo" e "Enviar vários"; unitários da sugestão e do lado; contratos de CSS da grade e da ficha;
teste do papel do `Dialog`; cada mudança com ao menos três mutantes mortos.

### 5ª revisão lado a lado (R5-01 a R5-06)

- **R5-01 —** a grade comum foi medida para o contêiner real da edição a 1366 px (lista de
  775 px, linha de 773 px, 739 px sem a margem interna de 2 × 17 px). Colunas: rótulo **fixo** de
  `18.25rem` (292 px: cabem numa linha o nome mais longo da lista, "Certidão de casamento ou
  união estável", com 289 px, e o mais longo com o selo da norma, "Certificado de reservista" +
  "Lei 4.375/1964", com 175 + 8 + 108 = 291 px; fixo, ele não rouba a fração); ações com a
  largura de Ver, Baixar e ⋯ (`9.25rem` = 3 × 44 + 2 × 8 = 148 px); exigência de `6rem` (96 px);
  vão de 8 px; o estado fica com o resto: 739 − 292 − 148 − 96 − 3 × 8 = **179 px** (≥ 11rem),
  onde cabem o ícone (18 px), o vão (8 px, antes 12) e "Enviado em 28/11/2026" (149 px) inteiros;
  o nome do arquivo ganha 153 px (antes ~117). Na linha sem arquivo, o "Enviar arquivo" (ou
  "Preencher", 164 px, mais largo que as ações) ocupa também a coluna do estado, sempre com a
  borda direita das ações (onde ali só há um selo curto). O nome e a data cortam com reticências
  dentro da coluna, e a data inteira fica no título. A trilha do estado tem mínimo de `7.5rem` e
  não de 11rem: a etapa 4 da Nova admissão a 1366 px tem 726 px de lista (690 px de linha) e,
  com 11rem, cairia na forma estreita; com `7.5rem` ela continua em colunas, com 130 px de estado
  (lá só há nome e tamanho, sem data). A forma estreita assume abaixo de `44.75rem` de lista
  (292 + 120 + 148 + 96 + 3 × 8 + 2 × 17 + 2 = 716 px). Medido na página real a 1366 px, com o CSS
  novo aplicado: edição com colunas 292/179/148/96 px, todos os rótulos numa linha (21 px),
  "Enviado em 28/11/2026" inteiro (153 de 153 px), o estado termina a 8 px das ações, os "Enviar
  arquivo" com a mesma borda direita dos botões de ícone, sem rolagem horizontal; etapa 4 com
  292/130/148/96 px (o selo "Sem arquivo", 115 px, fica a 7 px do "Enviar arquivo").
- **R5-02 —** o dia do envio na edição ("Enviado em …" e o dia ao lado do formato)
  sai do formatador central no fuso de negócio (`diaDoEnvio`, America/Sao_Paulo), e não do dia
  UTC (`slice(0, 10)`): o envio às 21:43 de Brasília (00:43Z) mostra o próprio dia. Não sobrou
  outro instante cortado assim no módulo de documentos.
- **R5-03 —** depois de remover, na ficha e na edição, o foco não cai mais no corpo da página. A
  causa: a confirmação fecha animando e, enquanto sai da tela, o foco ainda está nela; o foco
  adiado (`useFocoDepois`) achava que havia um diálogo aberto e desistia. Agora o menu ou a
  janela que está saindo (`data-state="closed"`) não conta como aberta. Na ficha, o foco vai ao
  "⋯" da linha seguinte (ou da anterior; sem nenhuma, ao título "Documentos"); na edição, ao
  "Enviar arquivo" do item que voltou a pendente, ao próximo arquivo do item ou ao campo de
  Outros, e por último ao título da lista (agora focável).
- **R5-04 —** o "Baixar modelo" ao lado do nome tem a altura do texto (24 × 20 px, ícone de
  16 px) e mantém a área de toque de 44 px num pseudo-elemento; a linha não cresce (75 px, igual
  às outras, medido). O modelo tem ícone próprio (`IconeModeloDoDocumento`), diferente do Baixar,
  no botão, no item "Baixar modelo" do "⋯" (edição e etapa 4) e na prévia do "Novo tipo".
- **R5-05 —** em "Outros documentos", o campo "Nome do documento" tem a altura do "Adicionar"
  (`--altura-botao`, 40 px, medido) e 163 px de largura a 1366 px.
- **R5-06 —** a prévia do "Novo tipo" com frente e verso mostra duas linhas, "<nome> — frente" e
  "<nome> — verso", cada uma com o seu "Enviar arquivo", como na lista.
- **Observações corrigidas —** arquivar um tipo da empresa pede confirmação na janela padrão
  ("Arquivar tipo de documento?", papel `alertdialog`, foco em Cancelar; reativar não pede); na
  Nova admissão, o seletor de referência limpa a região viva quando o foco sai dele, e o aviso da
  etapa 2 ("1 resultado. A opção de criar…") não sobra na etapa 4.
- **Observação registrada (sem mudança) —** o divisor apontado na janela lateral do sistema
  (componente comum a todas as telas) fica como está; vai para uma revisão do componente, fora
  desta entrega.

Sem migration e sem mudança na API. **Provas:** contratos de CSS com a conta das colunas para
773 px (edição) e 724 px (etapa 4); testes de tela da edição (dia no fuso, foco, título focável),
do "Novo tipo" (prévia e confirmação de arquivar), do foco adiado com janela saindo da tela, do
botão do modelo e da região viva do seletor; cada mudança com ao menos três mutantes mortos.

### 6ª revisão lado a lado (R6-01 e R6-02)

- **R6-01 —** na edição e na etapa 4 a 1366 px, o nome do arquivo na linha quebra em até duas
  linhas (em qualquer ponto, para nomes sem espaço) antes das reticências; o nome inteiro
  continua no título. A grade não mudou (rótulo 292, ações 148, exigência 96 px). Medido com o
  CSS novo: o nome ocupa 153 px na edição e 104 px na etapa 4, com 41 px de altura quando longo
  (antes uma linha de 21 px, com ~20 e ~12 caracteres visíveis); as linhas de nome curto
  continuam com a mesma altura de antes (103 px na edição e 79 px na etapa 4 na medição de
  bancada). A data continua numa linha só, com reticências. O nome em "Enviar vários" e no
  modelo do "Novo tipo" segue numa linha (a regra vale só para o arquivo da linha).
- **R6-02 —** na forma estreita (375 px), a linha com arquivo e selo (edição) põe o selo à
  esquerda e Ver, Baixar e ⋯ à direita na mesma linha, como o selo "Pendente" e o "Enviar
  arquivo": a célula do estado e o arquivo se desfazem na grade da linha, que ganha a trilha do
  ícone (`auto minmax(0, 1fr) auto auto`). Medido a 311 e 343 px de lista: selo e ações com o
  mesmo centro vertical, sem rolagem horizontal, e a linha 28 px mais baixa (167 px, antes 195).
  O arquivo sem selo (etapa 4) continua com as ações embaixo.
- **Texto —** a janela de arquivar um tipo da empresa em texto diz "As respostas já enviadas
  continuam na ficha…" (e o aviso depois de arquivar também); o tipo de arquivo mantém "Os
  arquivos já enviados…".
- **Pendência registrada (fora do escopo desta revisão) —** na etapa 2 da Nova admissão, o campo
  Departamento corta o texto de exemplo ao lado dos botões ▾ e +; fica junto com a pendência do
  select "Nível" (3ª revisão), para uma revisão da etapa 2.

Sem migration e sem mudança na API. **Provas:** contratos de CSS do nome em duas linhas e da
forma estreita com selo; testes de tela da edição (título com o nome inteiro, selo como 3º filho
do arquivo) e da etapa 4; testes da janela e do aviso de arquivar por tipo de resposta; cada
mudança com ao menos três mutantes mortos.

### Correção fora do módulo: dia da revogação de exceção do gestor

Durante a verificação final, o e2e do gestor falhou das 21h às 24h de Brasília, também no código de `main`. A data de
revogação de uma exceção individual era convertida para o dia em UTC (`toISOString().slice(0, 10)`) e comparada com o
dia civil de Brasília: nessa janela, a exceção revogada continuava valendo por até 3 horas. Passa a usar o mesmo
`dataLocalDe` de `hoje()` (`gestor-consulta.service.ts`). O e2e do gestor, que falhava nessa janela, prova a correção.
