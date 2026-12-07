# T233 — Estrutura organizacional no padrão dos módulos

**Data:** 07/12/2026 · **Estado:** em andamento, a partir do squash da T231 (`ae8e54c`, PR #222).

## Objetivo

A Estrutura organizacional (Pessoas › Colaboradores › Estrutura organizacional) mantém os cadastros
que a ficha, a Nova admissão, a importação, os filtros de Colaboradores, a Escala, as Pesquisas, o
PDI e o Dashboard usam. A tela tinha nascido antes dos padrões de página do Evolli: três abas de
topo, subabas, faixas de aviso, `<select>` nativo de largura total, formulário aberto embaixo da
tabela e só os 20 primeiros registros. A proprietária aprovou em 07/12/2026 refazer as telas,
janelas, formulários e opções no padrão dos demais módulos, **sem Equipes**.

Na referência os cadastros nascem dentro da ficha ("buscar ou criar") e não há tela para corrigir
nome, inativar ou evitar duplicados. O Evolli já cria pela ficha desde a T197; esta tela fica como o
lugar de manutenção, enxuta.

## Decisões

- **D1 — Uma página só.** `cadastros` (modo funcional) mostra a Estrutura organizacional direto, sem
  as abas de topo; as abas sublinhadas da página seguem a ordem do bloco "Cargo e estrutura" da
  ficha: **Cargos · Departamentos · Áreas · Centros de custo · Unidades**. O modo demonstrativo do
  contêiner não muda.
- **D2 — Sem Equipes na tela.** Os dados, a API e o uso na lotação continuam; só a aba sai.
- **D3 — Código gerado pelo servidor.** A janela de criar pede só o nome (e o departamento, na área);
  o servidor gera o código e recusa nome repetido na empresa, como na criação pela ficha (T197). A
  área passa a aceitar a criação sem código, com o prefixo `ARE` e a unicidade por departamento. O
  código continua imutável e aparece em cinza sob o nome.
- **D4 — Contagem de colaboradores.** Nova leitura `GET /estrutura-organizacional/colaboradores`:
  por item, quantos vínculos **ativos** têm a lotação **vigente** nele (a mesma regra que bloqueia a
  inativação). Exige leitura de colaboradores; sem ela a coluna não aparece. Só números, sem nomes.
- **D5 — Inativar com colaboradores.** Com contagem maior que zero, a janela diz quantos
  colaboradores estão lotados e não deixa confirmar (o servidor já recusava sem dizer o motivo).
- **D6 — Área continua dentro do departamento.** Na referência a área é solta; no Evolli a lotação
  garante pelo banco que a área pertence ao departamento escolhido. Mudar isso é arquitetura própria
  e fica fora (regra 8 do `tasks.md`).
- **D7 — Sem lista pronta de departamentos.** A empresa cadastra os seus; uma lista sugerida depende
  de decisão da proprietária.

## Lista R-xx

| R    | Situação | O que muda                                                                                                |
| ---- | -------- | --------------------------------------------------------------------------------------------------------- |
| R-01 | aberto   | Página única com abas sublinhadas (`evolli-aba`, indicador `--aba-indicador`) na ordem de D1.             |
| R-02 | aberto   | Sem a aba Equipes (D2).                                                                                   |
| R-03 | aberto   | Sem as faixas "Somente RH" e "Auditado"; descrição curta no cabeçalho.                                    |
| R-04 | aberto   | Barra com busca por nome ou código e filtro de situação em pílula (`ListaDeEscolha`).                     |
| R-05 | aberto   | Tabela num cartão: Nome (código em cinza), Departamento (nas áreas), Colaboradores, Situação, ⋯.          |
| R-06 | aberto   | Ações no menu ⋯ da linha: Editar, Inativar ou Reativar.                                                   |
| R-07 | aberto   | Criar e editar em janela estável (`ui/Dialog`), com o conteúdo mantido enquanto fecha.                    |
| R-08 | aberto   | Código gerado pelo servidor, também na área (D3); recusa de nome repetido com mensagem clara.             |
| R-09 | aberto   | Departamento da área mostrado pelo nome, não pelo código.                                                 |
| R-10 | aberto   | Contagem com plural e gênero ("1 área", "3 cargos"); situação concordando (Ativo/Ativa).                  |
| R-11 | aberto   | Coluna Colaboradores (D4) e aviso que impede inativar com colaboradores lotados (D5).                     |
| R-12 | aberto   | Paginação de 20 em 20 com o total do servidor (antes, só os 20 primeiros).                                |
| R-13 | aberto   | Inativar e reativar em janela estável, com o botão perigoso fora do foco inicial.                         |
| R-14 | aberto   | Campos e botões pelos componentes do sistema (borda `1px solid var(--borda-controle)`, `--radius-botao`). |
| R-15 | aberto   | Busca na listagem de áreas (API).                                                                         |
| R-16 | aberto   | As três telas antigas viram um componente só, configurado por tipo.                                       |
