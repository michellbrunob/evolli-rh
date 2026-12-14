/**
 * T258 — primeira folha numa tela só (paridade P-08): a competência, quem
 * faz e as datas, com um resumo ao lado que se atualiza enquanto se digita
 * (quem entra, salários do cadastro, datas e o alerta do prazo legal). "Criar
 * a folha" salva a configuração e cria a competência; os meses seguintes
 * partem dela, na lista do ano.
 */
import { useEffect, useId, useState } from "react";
import type { ClienteDaFolha, PreviaDaAbertura } from "../../api/folhaClient";
import { Button, FormField } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { IconeAviso, IconeFolha } from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { Voltar } from "./comunsDaFolha";
import {
  QuemFazEDatas,
  type ValoresDeQuemFaz,
  diasDe,
  paraSalvar,
  validarQuemFaz,
  valoresDeQuemFaz,
} from "./QuemFazEDatas";
import {
  FOLHA_TITULO_ID,
  RESPONSAVEL_DA_FOLHA,
  mensagemDoErro,
} from "./textosDaFolha";

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export function PrimeiraFolhaTela({
  cliente,
  hoje,
  onVoltar,
  onCriada,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  /** A competência de hoje (AAAA-MM). */
  readonly hoje: string;
  readonly onVoltar: () => void;
  readonly onCriada: (folhaId: string) => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const id = useId();
  const anoDeHoje = Number(hoje.slice(0, 4));
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)));
  const [ano, setAno] = useState(anoDeHoje);
  const [valores, setValores] = useState<ValoresDeQuemFaz | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [previa, setPrevia] = useState<PreviaDaAbertura | null>(null);
  const [campos, setCampos] = useState<Readonly<Record<string, string>>>({});
  const [criando, setCriando] = useState(false);

  const competencia = `${ano}-${String(mes).padStart(2, "0")}`;

  useEffect(() => {
    let vivo = true;
    cliente
      .configuracao()
      .then((c) => {
        if (vivo) setValores(valoresDeQuemFaz(c));
      })
      .catch((e: unknown) => {
        if (vivo)
          setFalhou(mensagemDoErro(e, "Não foi possível carregar a folha."));
      });
    return () => {
      vivo = false;
    };
  }, [cliente]);

  // O resumo acompanha o que se digita (dias válidos), com uma pequena espera.
  const dias = valores ? diasDe(valores) : null;
  const chave = dias
    ? `${competencia}|${dias.diaFechamento}|${dias.diaPagamento}|${dias.pagamentoMesSeguinte}`
    : null;
  useEffect(() => {
    if (!dias || chave === null) return undefined;
    const valido = (n: number | null) => n === null || !Number.isNaN(n);
    if (!valido(dias.diaFechamento) || !valido(dias.diaPagamento))
      return undefined;
    let vivo = true;
    const t = window.setTimeout(() => {
      cliente
        .previaDaAbertura(competencia, dias)
        .then((p) => {
          if (vivo) setPrevia(p);
        })
        .catch(() => {
          if (vivo) setPrevia(null);
        });
    }, 250);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
    // `chave` resume competência e dias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente, chave]);

  async function criar() {
    if (!valores || criando) return;
    const erros = validarQuemFaz(valores);
    setCampos(erros);
    if (Object.keys(erros).length > 0) return;
    setCriando(true);
    try {
      await cliente.salvarConfiguracao(paraSalvar(valores));
      const r = await cliente.abrir(competencia);
      onAviso(`Folha de ${formatarCompetenciaPorExtenso(competencia)} criada`);
      onCriada(r.folhaId);
    } catch (e) {
      setCampos((e as { campos?: Record<string, string> }).campos ?? {});
      onAviso(mensagemDoErro(e, "Não foi possível criar a folha."), "erro");
      setCriando(false);
    }
  }

  return (
    <div className="folha">
      <Voltar rotulo="Folha de Pagamento" onClick={onVoltar} />
      <header className="folha__cabecalho">
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Primeira folha
          </h1>
          <p className="folha__subtitulo">
            Escolha o mês, diga quem faz a folha e confira o resumo antes de
            criar. Os meses seguintes partem desta folha.
          </p>
        </div>
      </header>

      {falhou ? (
        <div className="folha__erro" role="alert">
          <span>{falhou}</span>
        </div>
      ) : !valores ? (
        <Esqueleto rotulo="Carregando…" linhas={6} />
      ) : (
        <div className="folha__primeira">
          <form
            className="folha__formulario"
            onSubmit={(e) => {
              e.preventDefault();
              void criar();
            }}
          >
            <div className="folha__grade-2">
              <FormField id={`${id}-mes`} label="Mês">
                {(control) => (
                  <select
                    {...control}
                    value={mes}
                    onChange={(e) => setMes(Number(e.target.value))}
                  >
                    {MESES.map((nome, i) => (
                      <option key={nome} value={i + 1}>
                        {nome}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>
              <FormField id={`${id}-ano`} label="Ano">
                {(control) => (
                  <select
                    {...control}
                    value={ano}
                    onChange={(e) => setAno(Number(e.target.value))}
                  >
                    {[anoDeHoje - 1, anoDeHoje, anoDeHoje + 1].map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>
            </div>
            <QuemFazEDatas
              valores={valores}
              onMudar={setValores}
              erros={campos}
            />
            <div className="folha__acoes">
              <Button
                type="submit"
                aria-busy={criando || undefined}
                disabled={criando}
              >
                <IconeFolha tamanho={16} />
                Criar a folha
              </Button>
            </div>
          </form>

          <aside className="folha__resumo" aria-label="Resumo da folha">
            <h2>Resumo</h2>
            <dl>
              <div>
                <dt>Competência</dt>
                <dd>{formatarCompetenciaPorExtenso(competencia)}</dd>
              </div>
              <div>
                <dt>Fecha em</dt>
                <dd>{formatarDiaCivil(previa?.dataFechamento ?? null)}</dd>
              </div>
              <div>
                <dt>Paga em</dt>
                <dd>{formatarDiaCivil(previa?.dataPagamento ?? null)}</dd>
              </div>
              <div>
                <dt>Quem faz</dt>
                <dd>
                  {valores.responsavel
                    ? RESPONSAVEL_DA_FOLHA[valores.responsavel].rotulo
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Quem entra</dt>
                <dd aria-live="polite">
                  {previa ? plural(previa.pessoas, "pessoa", "pessoas") : "—"}
                </dd>
              </div>
              <div>
                <dt>Salários do cadastro</dt>
                <dd>{previa ? formatarCentavos(previa.salarios) : "—"}</dd>
              </div>
            </dl>
            {previa?.semSalario ? (
              <p className="folha__alerta-curto">
                <IconeAviso tamanho={14} />
                {`${plural(previa.semSalario, "pessoa", "pessoas")} sem salário no cadastro`}
              </p>
            ) : null}
            {previa?.pagamentoForaDoPrazo ? (
              <p className="folha__alerta-curto">
                <IconeAviso tamanho={14} />
                Pagamento depois do 5º dia útil do mês seguinte (CLT, art. 459)
              </p>
            ) : null}
            <p className="folha__suave">
              Começa com o salário do cadastro e os valores de Benefícios. É uma
              prévia para conferência, não a folha oficial.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
