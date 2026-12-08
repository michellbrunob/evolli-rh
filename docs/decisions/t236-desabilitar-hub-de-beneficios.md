# T236 — Hub de Benefícios fora do menu

- **Data:** 08/12/2026
- **Decisão da proprietária:** o Hub de Benefícios não será usado no Evolli no momento.

## O que muda

| Item                       | Antes                                                                                          | Depois                          |
| -------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------- |
| Menu lateral › Remuneração | Folha de Pagamento, Benefícios e "Hub de Benefícios" (selo "Novo", aviso "Em desenvolvimento") | Folha de Pagamento e Benefícios |

## O que não muda

- O módulo **Benefícios** (Remuneração › Benefícios) e as telas de benefícios do Portal.
- O ícone do Hub continua na biblioteca de ícones, sem uso, para uma volta futura.

## Como voltar

Reincluir a entrada `hub-de-beneficios` em `apps/web/src/app/menuLateral.ts` (seção Remuneração).
