# T219 — Comentários da ficha do colaborador

**Estado:** em andamento. **Base:** `main` em `a5420d0` (T218 integrada pela PR #210).

## Objetivo

Implementar a aba Comentários da ficha do colaborador: notas internas do RH e do DP sobre a pessoa
(combinados, retornos, observações), com texto rico mínimo, edição pelo autor, exclusão lógica,
auditoria e estados de vazio, carregamento e falha. Na mesma entrega, a barra de abas da ficha passa
a caber em telas de notebook (1366 a 1536 px), sem esconder a última aba.

## Fora de escopo

Anexos, menções, respostas encadeadas, reações, notificação por e-mail, exibição no Portal do
colaborador e para o gestor.

## Decisões da proprietária (2026-11-30)

- **D1 — Autor:** o comentário mostra o nome real de quem escreveu, com as iniciais (ou a foto da
  própria conta, para quem está vendo os próprios comentários), a data e a hora de Brasília.
- **D2 — Edição e exclusão:** só o autor edita, e o comentário editado ganha a marca "editado". O
  autor exclui os próprios; o RH exclui qualquer comentário da empresa ativa.
- **D3 — Formatação:** negrito, itálico, sublinhado e link (http, https ou mailto). O link é
  informado em uma janela própria, nunca no aviso nativo do navegador. O HTML é limpo no servidor
  por lista branca. Editar deixando o texto vazio mostra o erro no campo.
- **D4 — Visibilidade:** só RH e DP, na empresa ativa. Gestor, Portal, master técnico e e-mail
  ficam fora.

## Decisões técnicas desta entrega

- **T1 — Editor sem dependência:** o compositor usa `contentEditable` com os comandos de formatação
  do navegador; colar entra como texto simples. O que vai ao servidor é limpo lá; o que volta é
  convertido em elementos React por lista branca (nunca HTML cru na página).
- **T2 — Limites:** até 5.000 caracteres de texto visível e até 20.000 caracteres de HTML limpo.
  Texto só com espaços ou parágrafos vazios conta como vazio. O compositor mostra o contador perto
  do limite.
- **T3 — Exclusão lógica:** a linha recebe `removido_em` e `removido_por_id` e some da lista; nada é
  apagado do banco.
- **T4 — Versões:** cada edição guarda o conteúdo anterior em `colaborador_comentario_versao`.
- **T5 — Auditoria:** criação, edição e exclusão gravam evento na mesma transação, só com o id do
  comentário — nunca o conteúdo.
- **T6 — Desligado:** a ficha de pessoa desligada continua aceitando comentários do RH e do DP.
- **T7 — Esc** cancela a edição na linha; Ctrl+Enter (ou Cmd+Enter) publica ou salva.
- **T8 — Barra de abas:** a barra se compacta pelo espaço que tem (container query na faixa, que
  muda com o menu lateral aberto ou recolhido), não pela largura da tela: até 80rem, espaço menor
  entre as abas; até 74rem, também fonte de 13 px e ícone mais perto do rótulo; até 65,5rem, sem os
  ícones (decorativos). Com isso as 9 abas cabem sem rolagem de 1280 a 1536 px, com o menu aberto
  ou recolhido, mesmo com o contador de Documentos. Abaixo disso, a barra rola na horizontal, mostra
  setas (alvo de toque de 44 px no celular) e um esmaecido na borda com mais abas, e a aba atual é
  rolada para a área visível.

## Apêndice — contrato da API

Base `/v1/colaboradores/:colaboradorId/comentarios`. Sessão obrigatória; escritas com CSRF;
respostas `no-store`. Recurso RBAC `comentario_colaborador`: `read`, `create` e `alter` só para
`rh` e `dp`, com empresa ativa. Colaborador fora da empresa ativa responde 404.

### Tipos

```ts
interface AutorDoComentario {
  nome: string; // nome de exibição da conta, do colaborador ligado ou o e-mail
  iniciais: string;
  fotoVersao: string | null; // só quando o autor é quem está vendo
}

interface Comentario {
  id: string;
  conteudo: string; // HTML limpo: p, br, strong, em, u, a[href]
  autor: AutorDoComentario;
  criadoEm: string; // ISO 8601
  editadoEm: string | null;
  doAutor: boolean;
  podeEditar: boolean; // só o autor
  podeExcluir: boolean; // o autor ou o RH
}
```

### Rotas

| Método | Rota                                           | Corpo                  | Resposta                                                        |
| ------ | ---------------------------------------------- | ---------------------- | --------------------------------------------------------------- |
| GET    | `/colaboradores/:id/comentarios?pagina=1`      | —                      | `{ itens: Comentario[], total, pagina, porPagina, autorAtual }` |
| POST   | `/colaboradores/:id/comentarios`               | `{ conteudo: string }` | `201 Comentario`                                                |
| PATCH  | `/colaboradores/:id/comentarios/:comentarioId` | `{ conteudo: string }` | `200 Comentario`                                                |
| DELETE | `/colaboradores/:id/comentarios/:comentarioId` | —                      | `204`                                                           |

- A lista vem do mais recente para o mais antigo, 30 por página.
- `autorAtual` é `AutorDoComentario` de quem está vendo (o avatar do compositor).
- Conteúdo vazio: `422` com `erros: [{ campo: "conteudo", motivo: "obrigatorio" }]`; acima do
  limite: `motivo: "limite"`; tipo errado: `motivo: "invalido"`.
- Editar comentário de outra pessoa, ou excluir o de outra pessoa sendo DP: `403` (a tela nem
  oferece a ação).
- Comentário inexistente, removido ou de outro colaborador: `404`.

### Auditoria

Recurso `comentario_colaborador`, `resourceId` = id do comentário:
`pessoas.comentario.criado`, `pessoas.comentario.alterado` e `pessoas.comentario.removido`.
