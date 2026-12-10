# T244 — Modelos de e-mail: boas-vindas da conta e convite do Portal

**Data:** 10/12/2026 · **Estado:** integrada em `main` pela PR #234 (squash `f6f1d58c`, 10/12/2026), sobre a T243
(`19b9a885`, PR #233). Convergida no primeiro commit da T242.

## Objetivo

Adaptar dois e-mails do Evolli aos modelos de referência recebidos em 10/12/2026, seguindo a
referência em estrutura, hierarquia, fluxo e regras, com textos, marca, cores e logo do Evolli. Os
originais não entram no repositório; só dados sintéticos em testes e prévias.

| Modelo recebido                 | E-mail do Evolli                                        | Onde                                                         |
| ------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------ |
| A — boas-vindas da conta criada | Convite de conta do painel (RH, DP, gestor…), T226 — D6 | `apps/api/src/email/notificador-de-senha.ts` → `montarEmail` |
| B — convite do Portal           | Convite do Portal do Colaborador, T224                  | `apps/api/src/portal/email-do-convite.ts`                    |

Fora do escopo nesta fase: o bloco de tutoriais em vídeo (não há tutorial ainda).

## Diferenças — modelo A (boas-vindas da conta do painel)

Hoje o convite de conta usa o modelo único (`montarEmail`): faixa azul fina, empresa, título,
três parágrafos, botão, selos, endereço para copiar, assinatura e rodapé.

| ID   | Diferença                                                                                                                                                                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-01 | Modelo próprio (como o do Portal), fora do `montarEmail`: cartão de 600 px com cantos arredondados sobre fundo claro, sombra leve.                                                                                                                                        |
| R-02 | Topo (hero) em fundo tingido da marca: logo do Evolli centralizado; pílula branca "Sua conta está pronta" com ponto verde.                                                                                                                                                |
| R-03 | Título grande em duas linhas, centralizado: saudação + nome (o nome na cor da marca); subtítulo curto sobre o Evolli e por onde começar.                                                                                                                                  |
| R-04 | Botão principal grande na cor da marca, com a seta num círculo mais claro; abaixo, selos "Vale 7 dias" e "Uso único" (o link do Evolli cria a senha).                                                                                                                     |
| R-05 | Ilustração do sistema no fim do topo: na referência é imagem; no Evolli, uma prévia em HTML (sem imagem) da tela inicial.                                                                                                                                                 |
| R-06 | Bloco "Segurança": rótulo em caixa alta, título, parágrafo sobre proteção de dados e LGPD, link "Ver política de privacidade →" (`#/privacidade`).                                                                                                                        |
| R-07 | Selos circulares no bloco de segurança: só os verdadeiros para o Evolli (LGPD; senha só da pessoa; acesso por perfil). Nada de certificação que o Evolli não tem.                                                                                                         |
| R-08 | Faixa de números da referência (empresas, colaboradores, mensalidade): **não entra** (dados de marketing que o Evolli não tem); no lugar, nada.                                                                                                                           |
| R-09 | Bloco "O que você encontra no Evolli": pílula, título, linha de apoio e grade 2×3 de módulos reais do Evolli (ícone em texto, nome, uma linha).                                                                                                                           |
| R-10 | Fechamento: "Ficou com dúvida?" apontando para o Suporte do sistema (`#/suporte`), já que o e-mail sai de endereço que não recebe resposta; assinatura "Equipe Evolli".                                                                                                   |
| R-11 | Rodapé fora do cartão: logo menor; frase do que é o Evolli; linha de links (Acessar o Evolli · Suporte · Central de ajuda); divisória; pílula LGPD; motivo do recebimento ("porque uma conta foi criada para você na {empresa}"); © ano Evolli · Política de privacidade. |
| R-12 | Assunto com o primeiro nome: "Boas-vindas ao Evolli, {nome}" (sem nome: "Sua conta no Evolli está pronta"). Pré-cabeçalho com a ação e a validade.                                                                                                                        |
| R-13 | Versão em texto puro na mesma ordem dos blocos, com os endereços completos.                                                                                                                                                                                               |
| R-14 | Celular: abaixo de 620 px, colunas viram linhas, título menor, botão em largura total (media query + estilos inline de reserva).                                                                                                                                          |
| R-15 | Modo escuro razoável: `color-scheme` claro e cores com contraste que resistem à inversão automática dos clientes.                                                                                                                                                         |

## Diferenças — modelo B (convite do Portal)

O convite do Portal (T224) já segue a ordem da referência. Faltam ajustes de hierarquia e acabamento.

| ID   | Diferença                                                                                                                                                         |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-16 | Topo: fundo da marca em degradê com anéis; o celular ilustrado com cabeçalho na cor da marca (hora, "Olá, {nome}", empresa) e atalhos em cartões claros.          |
| R-17 | Pílula "Portal do Colaborador" acima do título; título em duas linhas ("Seu acesso ao / Portal do Colaborador"), não em uma.                                      |
| R-18 | Selos "Vale por 7 dias" e "Uso único" dentro do topo, logo abaixo do botão, em branco translúcido com ícone.                                                      |
| R-19 | "Como funciona" com título próprio ("Pronto em três passos rápidos") e passos numerados em cartões ligados por traço (textos do Evolli).                          |
| R-20 | "O botão não abriu?" em caixa própria com rótulo em caixa alta e o endereço destacado.                                                                            |
| R-21 | Bloco de segurança com ícone de escudo (em texto) e título "Não reconhece este convite?".                                                                         |
| R-22 | Assinatura: monograma da empresa, "RH da {empresa}" e "Enviado pelo Evolli"; rodapé no mesmo padrão novo do R-11, com "Enviado pelo Evolli em nome da {empresa}". |
| R-23 | Assunto mantido no padrão do Evolli ("{nome}, a {empresa} liberou seu acesso ao Portal do Colaborador"); pré-cabeçalho com passos e validade.                     |
| R-24 | Mesmos cuidados de R-13 a R-15 (texto puro, celular, modo escuro).                                                                                                |

## Regras que não mudam

- Links com o marcador do endereço do sistema; o endereço entra só no envio (cada ambiente usa o seu).
- Sem rastreador de abertura nem de clique.
- Token sempre no fragmento (`#/...`), validade e uso único como hoje.
- Cor da marca: `#0066CC` (a mesma do logo e da interface).

## Decisões (proprietária, 10/12/2026)

- **D1 — Logo como imagem.** O logo do Evolli entra como PNG servido pelo próprio sistema, no mesmo
  endereço dos links (cada ambiente usa o seu). As ilustrações (prévia da tela, celular, ícones)
  continuam em HTML e texto, sem imagem. Sem o logo carregado, o texto alternativo "Evolli" aparece.
- **D2 — Nome opcional na conta do painel.** "Nova conta" ganha o campo Nome (opcional, até 80
  caracteres), gravado como nome de exibição da conta. Com nome, o assunto e o título saúdam pelo
  primeiro nome; sem nome, saem sem saudação nominal.
- **D3 — Boas-vindas também na conta criada com senha.** Mesmo modelo, com o botão "Acessar o
  Evolli" para a tela de entrada e sem selos de validade nem endereço de senha.
- **D4 — Rodapé só com links do sistema.** Acessar o Evolli · Suporte · Central de ajuda · Política
  de privacidade. Sem WhatsApp, redes, horário ou cidade por enquanto.
