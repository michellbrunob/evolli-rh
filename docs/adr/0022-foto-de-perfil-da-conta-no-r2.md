# ADR 0022 — Foto de perfil da conta no Cloudflare R2 privado

- Status: **Aceito** em 2026-12-09, por ordem da proprietária na T239 (todo arquivo do sistema
  no R2). Substitui a [ADR 0018](0018-foto-de-perfil-da-conta-no-postgresql.md).
- Escopo: foto de perfil da **conta de acesso**, vista só pela titular em Configurações › Meu
  perfil.
- Relacionado: [ADR 0013](0013-armazenamento-privado-cloudflare-r2.md),
  [ADR 0020](0020-foto-do-colaborador-no-r2-privado.md) e a
  [decisão da T239](../decisions/t239-arquivos-no-r2.md).

## Decisão

1. **Onde fica:** a imagem regravada pelo servidor (JPEG 256×256, sem metadados — regras da
   ADR 0018, que continuam) vai para o R2 privado, na chave fixa `v1/contas/<id da conta>/foto-perfil.jpg`,
   sem nome, e-mail ou empresa. O banco (`access_user_foto`) guarda só a chave e a versão
   (`gravada_em`).
2. **Enviar e remover:** dentro da transação que confere a versão do perfil, a linha é gravada ou
   apagada primeiro (trava a foto da conta) e o R2 em seguida. Falha do R2 responde 503
   (`foto_armazenamento_indisponivel`) e a transação desfaz tudo.
3. **Desativar a conta:** apaga a linha na transação da desativação e o objeto logo depois. Falha
   do R2 não impede a desativação; o objeto fica na chave da conta até a próxima remoção ou envio.
4. **Fotos antigas:** os bytes que estavam no banco vão para o R2 na primeira leitura e numa
   varredura em segundo plano ao subir a API, com a linha travada (um envio simultâneo nunca é
   sobrescrito). Depois de copiados, o banco apaga os bytes. Falha do R2 mantém a foto no banco
   para a próxima tentativa.
5. **Banco:** `conteudo` vira opcional (só nas fotos antigas, com a CHECK de JPEG e tamanho) e
   toda linha tem a chave ou os bytes (CHECK).
6. **Prévia local:** `EVOLLI_FOTO_ARMAZENAMENTO=memoria` vale também para esta foto; em produção é
   recusado, como na ADR 0020.

## Consequências

- Nenhuma imagem de pessoa fica no PostgreSQL depois da migração.
- A leitura da foto depende do R2: com ele fora, responde 503.
