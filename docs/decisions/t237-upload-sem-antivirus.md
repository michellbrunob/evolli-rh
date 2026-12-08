# T237 — Envios e downloads sem antivírus em uso

- **Data:** 08/12/2026
- **Origem:** no Portal do colaborador, "Anexar documento" recusava o arquivo com "A verificação de
  arquivos está fora do ar. Tente de novo mais tarde."
- **Decisão (proprietária e diretoria, 08/12/2026):** enquanto o antivírus real (ClamAV) não for
  implementado — projeto futuro —, nenhum envio é travado por falta de antivírus, e os arquivos
  abrem e baixam normalmente. Os arquivos ficam no bucket R2, que já tem a própria segurança.
  Substitui a D11 da T235 (o arquivo não fica mais "em verificação" esperando).

## Regra

| Situação do antivírus                                  | Antes                                      | Depois                                                 |
| ------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------ |
| Não configurado (sem `CLAMAV_HOST/PORT`)               | Recusa com 503 (currículo: em verificação) | Passa sem verificação; abre e baixa normalmente        |
| Desligado pelo master (Administração do Sistema, T221) | Documento em verificação, sem abrir        | Passa sem verificação; abre e baixa normalmente        |
| Configurado e fora do ar / sem resposta                | Recusa com 503 (currículo: em verificação) | Igual (trava da T213, para quando o antivírus existir) |
| Configurado e operante                                 | Aprovado ou reprovado                      | Igual                                                  |

"Sem verificação" fica registrado na trilha de auditoria dos documentos do colaborador
(`pessoas.documento_colaborador.nao_verificado`). Documento que já estava "em verificação" é
liberado na próxima tentativa de verificação.

## Onde vale

Documentos do colaborador (Portal e RH, envio e troca), anexos de ausência (atestados), anexos do
PDI, evidências das pesquisas, anexos do Mural, modelos dos tipos de documento personalizados e
currículos do Recrutamento.
