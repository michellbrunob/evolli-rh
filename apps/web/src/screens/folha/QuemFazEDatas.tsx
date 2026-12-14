/**
 * T258 — campos de quem faz a folha e das datas do mês, usados na
 * configuração e na primeira folha (paridade P-08). O pagamento é no mês
 * seguinte (dia 1 a 15) ou no mesmo mês (do fechamento até o fim do mês); a
 * lei pede o salário até o 5º dia útil do mês seguinte (CLT, art. 459, § 1º),
 * e o que passar disso vira alerta, nunca bloqueio.
 */
import { useId } from "react";
import type {
  ConfiguracaoDaFolha,
  ConfiguracaoParaSalvar,
  ResponsavelDaFolha,
} from "../../api/folhaClient";
import { FormField } from "../../components";
import {
  LIMITES_DA_FOLHA,
  RESPONSAVEL_DA_FOLHA,
  mensagemDoCampo,
} from "./textosDaFolha";

export const RESPONSAVEIS: readonly ResponsavelDaFolha[] = [
  "equipe_interna",
  "escritorio_externo",
  "software",
];

export interface ValoresDeQuemFaz {
  readonly responsavel: ResponsavelDaFolha | null;
  readonly responsavelNome: string;
  readonly fechamento: string;
  readonly pagamento: string;
  readonly mesSeguinte: boolean;
  readonly observacao: string;
}

/** Os valores do formulário a partir da configuração (padrão: 25 e 5 do seguinte). */
export function valoresDeQuemFaz(c: ConfiguracaoDaFolha): ValoresDeQuemFaz {
  const fechamento = c.configurada ? c.diaFechamento : 25;
  const pagamento = c.configurada ? c.diaPagamento : 5;
  const mesSeguinte =
    c.pagamentoMesSeguinte ??
    (fechamento === null || pagamento === null
      ? true
      : pagamento <= fechamento);
  return {
    responsavel: c.responsavel ?? (c.configurada ? null : "equipe_interna"),
    responsavelNome: c.responsavelNome ?? "",
    fechamento: fechamento === null ? "" : String(fechamento),
    pagamento: pagamento === null ? "" : String(pagamento),
    mesSeguinte,
    observacao: c.observacao ?? "",
  };
}

const dia = (t: string): number | null => {
  if (!t.trim()) return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : NaN;
};

/** Os dias como números (para a prévia e para salvar). */
export function diasDe(v: ValoresDeQuemFaz) {
  return {
    diaFechamento: dia(v.fechamento),
    diaPagamento: dia(v.pagamento),
    pagamentoMesSeguinte: v.mesSeguinte,
  };
}

/** Os mesmos limites do servidor, por campo. */
export function validarQuemFaz(
  v: ValoresDeQuemFaz,
): Readonly<Record<string, string>> {
  const erros: Record<string, string> = {};
  const { diaFechamento: f, diaPagamento: p } = diasDe(v);
  if (f !== null && !(f >= 1 && f <= 31))
    erros.diaFechamento = "fora_do_limite";
  if (p !== null) {
    if (v.mesSeguinte && !(p >= 1 && p <= 15))
      erros.diaPagamento = "fora_do_limite";
    else if (!v.mesSeguinte && !(p >= 1 && p <= 31))
      erros.diaPagamento = "fora_do_limite";
    else if (!v.mesSeguinte && f !== null && p < f)
      erros.diaPagamento = "antes_do_fechamento";
  }
  if (
    (v.responsavel === "escritorio_externo" || v.responsavel === "software") &&
    !v.responsavelNome.trim()
  ) {
    erros.responsavelNome = "obrigatorio";
  }
  return erros;
}

export function paraSalvar(v: ValoresDeQuemFaz): ConfiguracaoParaSalvar {
  return {
    ...diasDe(v),
    responsavel: v.responsavel,
    responsavelNome: v.responsavelNome.trim() || null,
    observacao: v.observacao.trim() || null,
  };
}

const TEXTO_DO_ERRO: Readonly<Record<string, Record<string, string>>> = {
  diaFechamento: { fora_do_limite: "Use um dia de 1 a 31." },
  diaPagamento: {
    fora_do_limite:
      "No mês seguinte, use um dia de 1 a 15; no mesmo mês, de 1 a 31.",
    antes_do_fechamento:
      "No mesmo mês, o pagamento vem no fechamento ou depois.",
  },
};

export function QuemFazEDatas({
  valores,
  onMudar,
  erros,
  disabled = false,
}: {
  readonly valores: ValoresDeQuemFaz;
  readonly onMudar: (v: ValoresDeQuemFaz) => void;
  readonly erros: Readonly<Record<string, string>>;
  readonly disabled?: boolean;
}) {
  const id = useId();
  const mudar = (parcial: Partial<ValoresDeQuemFaz>) =>
    onMudar({ ...valores, ...parcial });
  const erroDe = (campo: string) => {
    const m = erros[campo];
    if (!m) return {};
    return {
      error:
        TEXTO_DO_ERRO[campo]?.[m] ?? mensagemDoCampo(m) ?? "Valor inválido.",
    };
  };
  const soDigitos = (t: string) => t.replace(/\D/g, "").slice(0, 2);
  return (
    <>
      <fieldset className="folha__opcoes" disabled={disabled}>
        <legend>Quem faz a folha</legend>
        {RESPONSAVEIS.map((r) => (
          <label key={r} className="folha__opcao">
            <input
              type="radio"
              name={`${id}-responsavel`}
              checked={valores.responsavel === r}
              onChange={() => mudar({ responsavel: r })}
            />
            <span>
              <strong>{RESPONSAVEL_DA_FOLHA[r].rotulo}</strong>
              <span className="folha__suave">
                {RESPONSAVEL_DA_FOLHA[r].texto}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {valores.responsavel === "escritorio_externo" ||
      valores.responsavel === "software" ? (
        <FormField
          id={`${id}-responsavel-nome`}
          label={
            valores.responsavel === "software"
              ? "Nome do sistema"
              : "Nome do escritório"
          }
          required
          {...erroDe("responsavelNome")}
        >
          {(control) => (
            <input
              {...control}
              disabled={disabled}
              maxLength={LIMITES_DA_FOLHA.responsavelNome}
              value={valores.responsavelNome}
              onChange={(e) => mudar({ responsavelNome: e.target.value })}
            />
          )}
        </FormField>
      ) : null}
      <div className="folha__grade-2">
        <FormField
          id={`${id}-fechamento`}
          label="Fecha no dia"
          help="Dia do mês em que a folha fecha (1 a 31; em mês mais curto, o último dia)."
          {...erroDe("diaFechamento")}
        >
          {(control) => (
            <input
              {...control}
              disabled={disabled}
              inputMode="numeric"
              value={valores.fechamento}
              onChange={(e) => mudar({ fechamento: soDigitos(e.target.value) })}
            />
          )}
        </FormField>
        <FormField
          id={`${id}-pagamento`}
          label="Paga no dia"
          help={
            valores.mesSeguinte
              ? "Do mês seguinte (1 a 15). A lei pede até o 5º dia útil."
              : "Do mesmo mês, no fechamento ou depois."
          }
          {...erroDe("diaPagamento")}
        >
          {(control) => (
            <input
              {...control}
              disabled={disabled}
              inputMode="numeric"
              value={valores.pagamento}
              onChange={(e) => mudar({ pagamento: soDigitos(e.target.value) })}
            />
          )}
        </FormField>
      </div>
      <fieldset
        className="folha__opcoes folha__opcoes--linha"
        disabled={disabled}
      >
        <legend>Mês do pagamento</legend>
        <label className="folha__opcao">
          <input
            type="radio"
            name={`${id}-mes`}
            checked={valores.mesSeguinte}
            onChange={() => mudar({ mesSeguinte: true })}
          />
          <strong>Mês seguinte</strong>
        </label>
        <label className="folha__opcao">
          <input
            type="radio"
            name={`${id}-mes`}
            checked={!valores.mesSeguinte}
            onChange={() => mudar({ mesSeguinte: false })}
          />
          <strong>Mesmo mês</strong>
        </label>
      </fieldset>
      <FormField
        id={`${id}-observacao`}
        label="Observação"
        help="Opcional: combinados com quem faz a folha."
        {...erroDe("observacao")}
      >
        {(control) => (
          <textarea
            {...control}
            disabled={disabled}
            rows={3}
            maxLength={LIMITES_DA_FOLHA.observacao}
            value={valores.observacao}
            onChange={(e) => mudar({ observacao: e.target.value })}
          />
        )}
      </FormField>
    </>
  );
}
