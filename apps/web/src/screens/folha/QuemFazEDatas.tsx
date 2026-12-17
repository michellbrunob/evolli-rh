/**
 * T258 — campos de quem faz a folha e das datas do mês, usados na
 * configuração, na primeira folha (paridade P-08) e em "Datas e
 * responsável". O pagamento é no mês seguinte (dia 1 a 15) ou no mesmo mês
 * (depois do fechamento, até o fim do mês); a lei pede o salário até o 5º dia útil
 * do mês seguinte (CLT, art. 459, § 1º), e o que passar disso vira alerta,
 * nunca bloqueio.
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
    responsavel: c.responsavel,
    responsavelNome: c.responsavelNome ?? "",
    fechamento: fechamento === null ? "" : String(fechamento),
    pagamento: pagamento === null ? "" : String(pagamento),
    mesSeguinte,
    observacao: c.observacao ?? "",
  };
}

const dia = (t: string): number | null => (t ? Number(t) : null);

/** Os dias como números (para a prévia e para salvar). */
export function diasDe(v: ValoresDeQuemFaz) {
  return {
    diaFechamento: dia(v.fechamento),
    diaPagamento: dia(v.pagamento),
    pagamentoMesSeguinte: v.mesSeguinte,
  };
}

const deFora = (r: ResponsavelDaFolha | null) =>
  r === "escritorio_externo" || r === "software";

/** Os mesmos limites do servidor, por campo. */
export function validarQuemFaz(
  v: ValoresDeQuemFaz,
): Readonly<Record<string, string>> {
  const erros: Record<string, string> = {};
  const { diaFechamento: f, diaPagamento: p } = diasDe(v);
  if (p !== null && v.mesSeguinte && p > 15)
    erros.diaPagamento = "fora_do_limite";
  else if (p !== null && !v.mesSeguinte && f !== null && p <= f)
    erros.diaPagamento = "antes_do_fechamento";
  if (deFora(v.responsavel) && !v.responsavelNome.trim())
    erros.responsavelNome = "obrigatorio";
  return erros;
}

export function paraSalvar(v: ValoresDeQuemFaz): ConfiguracaoParaSalvar {
  return {
    ...diasDe(v),
    responsavel: v.responsavel,
    responsavelNome: deFora(v.responsavel)
      ? v.responsavelNome.trim() || null
      : null,
    observacao: v.observacao.trim() || null,
  };
}

const TEXTO_DO_ERRO: Readonly<Record<string, Record<string, string>>> = {
  responsavel: { obrigatorio: "Escolha quem faz a folha." },
  diaPagamento: {
    fora_do_limite: "No mês seguinte, o pagamento vai do dia 1 ao dia 15.",
    antes_do_fechamento: "No mesmo mês, o pagamento vem depois do fechamento.",
  },
  dataPagamento: {
    antes_do_fechamento: "O pagamento vem depois do fechamento.",
  },
};

export type ErrosDosCampos = Readonly<Record<string, string>>;

export function erroDoCampo(
  erros: ErrosDosCampos,
  campo: string,
): { error?: string } {
  const m = erros[campo];
  if (!m) return {};
  return {
    error: TEXTO_DO_ERRO[campo]?.[m] ?? mensagemDoCampo(m) ?? "Valor inválido.",
  };
}

interface Campos {
  readonly valores: ValoresDeQuemFaz;
  readonly onMudar: (v: ValoresDeQuemFaz) => void;
  readonly erros: ErrosDosCampos;
  readonly disabled?: boolean;
}

const DIAS = Array.from({ length: 31 }, (_, i) => String(i + 1));

/** "Fecha no dia" e "Paga no dia" (do mês seguinte ou do mesmo mês). */
export function CamposDasDatas({
  valores,
  onMudar,
  erros,
  disabled = false,
  ajudaDoPagamento,
}: Campos & { readonly ajudaDoPagamento?: string }) {
  const id = useId();
  return (
    <div className="folha__grade-2">
      <FormField
        id={`${id}-fechamento`}
        label="Fecha no dia"
        help="Último dia para lançar valores"
        {...erroDoCampo(erros, "diaFechamento")}
      >
        {(control) => (
          <select
            {...control}
            disabled={disabled}
            value={valores.fechamento}
            onChange={(e) =>
              onMudar({ ...valores, fechamento: e.target.value })
            }
          >
            {valores.fechamento ? null : <option value="">Escolha</option>}
            {DIAS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
      </FormField>
      <FormField
        id={`${id}-pagamento`}
        label="Paga no dia"
        help={
          ajudaDoPagamento ?? "A lei pede até o 5º dia útil do mês seguinte"
        }
        {...erroDoCampo(erros, "diaPagamento")}
      >
        {(control) => (
          <select
            {...control}
            disabled={disabled}
            value={
              valores.pagamento
                ? `${valores.pagamento}-${valores.mesSeguinte ? "s" : "m"}`
                : ""
            }
            onChange={(e) => {
              const [d = "", mes] = e.target.value.split("-");
              onMudar({ ...valores, pagamento: d, mesSeguinte: mes === "s" });
            }}
          >
            {valores.pagamento ? null : <option value="">Escolha</option>}
            <optgroup label="Mês seguinte">
              {DIAS.slice(0, 15).map((d) => (
                <option key={d} value={`${d}-s`}>
                  {`${d} do mês seguinte`}
                </option>
              ))}
            </optgroup>
            <optgroup label="Mesmo mês">
              {DIAS.map((d) => (
                <option key={d} value={`${d}-m`}>
                  {`${d} do mesmo mês`}
                </option>
              ))}
            </optgroup>
          </select>
        )}
      </FormField>
    </div>
  );
}

/** Quem faz a folha, em três cartões, e o nome quando é de fora. */
export function CamposDeQuemFaz({
  valores,
  onMudar,
  erros,
  disabled = false,
}: {
  readonly valores: Pick<ValoresDeQuemFaz, "responsavel" | "responsavelNome">;
  readonly onMudar: (
    v: Pick<ValoresDeQuemFaz, "responsavel" | "responsavelNome">,
  ) => void;
  readonly erros: ErrosDosCampos;
  readonly disabled?: boolean;
}) {
  const id = useId();
  const { error } = erroDoCampo(erros, "responsavel");
  return (
    <>
      <fieldset
        className={`folha__opcoes folha__opcoes--cartoes${error ? " folha__opcoes--erro" : ""}`}
        disabled={disabled}
        aria-describedby={error ? `${id}-erro` : undefined}
      >
        <legend className="folha__so-leitor">Quem faz a folha</legend>
        {RESPONSAVEIS.map((r) => (
          <label key={r} className="folha__opcao">
            <input
              type="radio"
              name={`${id}-responsavel`}
              aria-invalid={error ? true : undefined}
              checked={valores.responsavel === r}
              onChange={() =>
                onMudar({
                  responsavel: r,
                  responsavelNome: valores.responsavelNome,
                })
              }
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
      {error ? (
        <p id={`${id}-erro`} className="folha__erro-curto" role="alert">
          {error}
        </p>
      ) : null}
      {deFora(valores.responsavel) ? (
        <FormField
          id={`${id}-responsavel-nome`}
          label={
            valores.responsavel === "software"
              ? "Nome do sistema"
              : "Nome do escritório"
          }
          required
          {...erroDoCampo(erros, "responsavelNome")}
        >
          {(control) => (
            <input
              {...control}
              disabled={disabled}
              maxLength={LIMITES_DA_FOLHA.responsavelNome}
              value={valores.responsavelNome}
              onChange={(e) =>
                onMudar({
                  responsavel: valores.responsavel,
                  responsavelNome: e.target.value,
                })
              }
            />
          )}
        </FormField>
      ) : null}
    </>
  );
}

/** Observações para quem faz a folha (saem no resumo da contabilidade). */
export function CampoDasObservacoes({
  valores,
  onMudar,
  erros,
  disabled = false,
}: {
  readonly valores: Pick<ValoresDeQuemFaz, "observacao">;
  readonly onMudar: (observacao: string) => void;
  readonly erros: ErrosDosCampos;
  readonly disabled?: boolean;
}) {
  const id = useId();
  return (
    <FormField
      id={`${id}-observacao`}
      label="Observações"
      {...erroDoCampo(erros, "observacao")}
    >
      {(control) => (
        <textarea
          {...control}
          disabled={disabled}
          rows={3}
          placeholder="Ex.: em dezembro, o fechamento é antes por causa do feriado"
          maxLength={LIMITES_DA_FOLHA.observacao}
          value={valores.observacao}
          onChange={(e) => onMudar(e.target.value)}
        />
      )}
    </FormField>
  );
}
