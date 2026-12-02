/**
 * T224 (P-02) — campo de data do Portal: texto com máscara dd/mm/aaaa, ícone
 * de calendário à esquerda e a altura e o raio dos controles do Evolli.
 * Nunca o `input type="date"` nativo (aparência diferente em cada navegador).
 *
 * O valor é o texto digitado (dd/mm/aaaa); quem usa converte com
 * `dataDigitadaParaIso`. `min` e `max` (ISO) só avisam ao sair do campo.
 */
import { useState } from "react";
import { FormField } from "../../components";
import { formatarDiaCivil } from "../../format/data";
import {
  dataDigitadaParaIso,
  mascararDataDigitada,
} from "../../format/dataDigitada";
import { IconeCalendario } from "../../ui/icones";
import "./CampoDeData.css";

export interface CampoDeDataProps {
  readonly id: string;
  readonly rotulo: string;
  /** dd/mm/aaaa (como a pessoa digita). */
  readonly valor: string;
  readonly onMudar: (v: string) => void;
  readonly erro?: string;
  readonly obrigatorio?: boolean;
  readonly ajuda?: string;
  /** ISO (AAAA-MM-DD). */
  readonly min?: string;
  /** ISO (AAAA-MM-DD). */
  readonly max?: string;
  readonly disabled?: boolean;
}

/** O aviso de quem saiu do campo com data inválida ou fora do intervalo. */
export function avisoDaData(
  valor: string,
  min?: string,
  max?: string,
): string | null {
  if (valor.length === 0) return null;
  const iso = dataDigitadaParaIso(valor);
  if (!iso) return "Informe uma data válida (dd/mm/aaaa).";
  if (min && iso < min)
    return `Escolha uma data a partir de ${formatarDiaCivil(min)}.`;
  if (max && iso > max) return `Escolha uma data até ${formatarDiaCivil(max)}.`;
  return null;
}

export function CampoDeData({
  id,
  rotulo,
  valor,
  onMudar,
  erro,
  obrigatorio = false,
  ajuda,
  min,
  max,
  disabled = false,
}: CampoDeDataProps) {
  const [aviso, setAviso] = useState<string | null>(null);
  const mensagem = erro ?? aviso ?? undefined;
  return (
    <FormField
      id={id}
      label={rotulo}
      required={obrigatorio}
      disabled={disabled}
      {...(ajuda ? { help: ajuda } : {})}
      {...(mensagem ? { error: mensagem } : {})}
    >
      {(c) => (
        <span className="portal-campo-data">
          <span className="portal-campo-data__icone" aria-hidden="true">
            <IconeCalendario tamanho={18} />
          </span>
          <input
            {...c}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="dd/mm/aaaa"
            maxLength={10}
            className="portal-campo-data__entrada"
            value={valor}
            disabled={disabled}
            onChange={(e) => {
              setAviso(null);
              onMudar(mascararDataDigitada(e.target.value));
            }}
            onBlur={() => setAviso(avisoDaData(valor, min, max))}
          />
        </span>
      )}
    </FormField>
  );
}
