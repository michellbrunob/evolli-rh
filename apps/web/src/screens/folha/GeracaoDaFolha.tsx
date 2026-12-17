/**
 * T258 — a primeira folha sendo gerada e o êxito (paridade P-08): salva a
 * configuração, cria a competência com salário e benefícios do cadastro e
 * calcula o INSS e o IRRF de conferência, um passo de cada vez à vista. No
 * fim, quantas pessoas entraram, quem ficou de fora e o caminho para a
 * planilha. Se só o cálculo falhar, a folha existe: o aviso diz para
 * calcular na planilha.
 */
import { useEffect, useRef, useState } from "react";
import type {
  ClienteDaFolha,
  ConfiguracaoParaSalvar,
} from "../../api/folhaClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button } from "../../components";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { plural } from "../../format/plural";
import { IconeAviso, IconeVisto } from "../../ui/icones";
import { foraDoMes, textoDeQuemFicaFora } from "./comunsDaFolha";
import { nomeDoMes } from "./regrasDoAno";
import { FOLHA_TITULO_ID } from "./textosDaFolha";

const PASSOS = ["Configurar", "Gerar", "Conferir"] as const;

/** Cada item fica à vista um instante, mesmo quando o servidor é rápido. */
const PAUSA = 350;
const pausa = () => new Promise((r) => window.setTimeout(r, PAUSA));

type Etapa = "configuracao" | "pessoas" | "calculo" | "pronta";
const ORDEM: readonly Etapa[] = ["configuracao", "pessoas", "calculo"];

interface Resultado {
  readonly folhaId: string;
  readonly pessoas: number;
  readonly fora: ReturnType<typeof foraDoMes>;
  readonly calculou: boolean;
  readonly semTabela: boolean;
  readonly tabelaPrevista: boolean;
}

export function GeracaoDaFolha({
  cliente,
  competencia,
  empresa,
  pessoas,
  configuracao,
  onFalhou,
  onJaExistia,
  onAbrir,
  onVerFora,
}: {
  readonly cliente: ClienteDaFolha;
  readonly competencia: string;
  readonly empresa: string;
  readonly pessoas: number;
  readonly configuracao: ConfiguracaoParaSalvar;
  /** Antes de existir folha: volta ao formulário com o erro. */
  readonly onFalhou: (e: unknown) => void;
  readonly onJaExistia: (folhaId: string) => void;
  readonly onAbrir: (folhaId: string) => void;
  readonly onVerFora: (folhaId: string) => void;
}) {
  const [etapa, setEtapa] = useState<Etapa>("configuracao");
  const [pronto, setPronto] = useState<Resultado | null>(null);
  const comecou = useRef(false);

  useEdicaoEmAndamento("Geração da folha", {
    pendente: false,
    salvando: pronto === null,
  });

  useEffect(() => {
    // Uma vez só: cria a folha (o efeito duplo do modo estrito não repete).
    if (comecou.current) return;
    comecou.current = true;
    const gerar = async () => {
      let folhaId: string;
      try {
        await Promise.all([cliente.salvarConfiguracao(configuracao), pausa()]);
        setEtapa("pessoas");
        const [r] = await Promise.all([cliente.abrir(competencia), pausa()]);
        if (!r.criada) {
          onJaExistia(r.folhaId);
          return;
        }
        folhaId = r.folhaId;
      } catch (e) {
        onFalhou(e);
        return;
      }
      setEtapa("calculo");
      let quantas = pessoas;
      let fora: Resultado["fora"] = [];
      let calculou = false;
      let semTabela = false;
      let tabelaPrevista = false;
      try {
        const folha = await cliente.folha(folhaId);
        quantas = folha.pessoas.length;
        fora = foraDoMes(folha.fora);
        const [c] = await Promise.all([
          cliente.calcular(folhaId, { versao: folha.versao }),
          pausa(),
        ]);
        calculou = true;
        semTabela = c.semTabela;
        tabelaPrevista = c.tabelaPrevista === true;
      } catch {
        // A folha já existe: só o cálculo ficou para depois.
      }
      setPronto({
        folhaId,
        pessoas: quantas,
        fora,
        calculou,
        semTabela,
        tabelaPrevista,
      });
      setEtapa("pronta");
    };
    void gerar();
    // Só ao montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.getElementById(FOLHA_TITULO_ID)?.focus({ preventScroll: true });
  }, [pronto]);

  const mes = formatarCompetenciaPorExtenso(competencia);
  const passo = pronto ? 2 : 1;
  const feito = (e: Etapa) =>
    pronto !== null || ORDEM.indexOf(e) < ORDEM.indexOf(etapa);

  return (
    <div className="folha folha--geracao">
      <header className="folha__geracao-topo">
        <div className="folha__titulos">
          <p className="folha__geracao-nome">Primeira folha</p>
          <p className="folha__subtitulo">
            {[
              nomeDoMes(competencia),
              plural(
                pronto?.pessoas ?? pessoas,
                "colaborador",
                "colaboradores",
              ),
              empresa,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <ol className="folha__passos" aria-label="Etapas da primeira folha">
          {PASSOS.map((nome, i) => (
            <li
              key={nome}
              className={
                i < passo
                  ? "folha__passo folha__passo--feito"
                  : i === passo
                    ? "folha__passo folha__passo--atual"
                    : "folha__passo"
              }
              aria-current={i === passo ? "step" : undefined}
            >
              <span className="folha__passo-marca" aria-hidden="true">
                {i < passo ? <IconeVisto tamanho={14} /> : i + 1}
              </span>
              {nome}
            </li>
          ))}
        </ol>
      </header>

      {pronto ? (
        <section className="folha__geracao-cartao">
          <span
            className="folha__geracao-icone folha__geracao-icone--pronto"
            aria-hidden="true"
          >
            <IconeVisto tamanho={32} />
          </span>
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            {`Folha de ${mes} criada`}
          </h1>
          <p className="folha__subtitulo">
            {pronto.calculou && !pronto.semTabela
              ? "Salário, benefícios, INSS e IRRF de cada pessoa já estão na planilha. Agora é só conferir."
              : "Salário e benefícios de cada pessoa já estão na planilha. Agora é só conferir."}
          </p>
          <dl className="folha__geracao-numeros">
            <div>
              <dd>{pronto.pessoas}</dd>
              <dt>na folha</dt>
            </div>
            <div
              className={
                pronto.fora.length > 0 ? "folha__geracao-fora" : undefined
              }
            >
              <dd>{pronto.fora.length}</dd>
              <dt>
                {pronto.fora.length === 1 ? "ficou de fora" : "ficaram de fora"}
              </dt>
            </div>
          </dl>
          {pronto.fora.length > 0 ? (
            <p className="folha__nota folha__nota--alerta">
              <IconeAviso tamanho={16} />
              <span>{`${textoDeQuemFicaFora(pronto.fora)}.`}</span>
            </p>
          ) : null}
          {!pronto.calculou || pronto.semTabela ? (
            <p className="folha__nota folha__nota--alerta">
              <IconeAviso tamanho={16} />
              <span>
                {pronto.calculou
                  ? `A tabela do INSS de ${competencia.slice(0, 4)} ainda não está no Evolli: o INSS e o IRRF ficam sem cálculo. Lance os valores da contabilidade na planilha.`
                  : "O INSS e o IRRF não foram calculados agora. Use Calcular INSS/IRRF na planilha."}
              </span>
            </p>
          ) : pronto.tabelaPrevista ? (
            <p className="folha__nota folha__nota--alerta">
              <IconeAviso tamanho={16} />
              <span>{`O INSS e o IRRF são uma previsão: a tabela oficial do INSS de ${competencia.slice(0, 4)} ainda não saiu.`}</span>
            </p>
          ) : null}
          <div className="folha__geracao-acoes">
            {pronto.fora.length > 0 ? (
              <Button
                variant="secondary"
                onClick={() => onVerFora(pronto.folhaId)}
              >
                Ver quem ficou de fora
              </Button>
            ) : null}
            <Button onClick={() => onAbrir(pronto.folhaId)}>
              Abrir planilha
            </Button>
          </div>
        </section>
      ) : (
        <section className="folha__geracao-cartao" aria-busy="true">
          <span className="folha__geracao-icone" aria-hidden="true">
            <span className="folha__giro folha__giro--g" />
          </span>
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            {`Gerando a folha de ${mes}`}
          </h1>
          <p className="folha__subtitulo">
            Leva menos de um minuto. Não feche a página.
          </p>
          <ul className="folha__geracao-lista" aria-label="Andamento">
            {(
              [
                [
                  "configuracao",
                  "Configuração salva",
                  "Salvando a configuração",
                ],
                [
                  "pessoas",
                  "Salário e benefícios de cada pessoa",
                  "Puxando salário e benefícios de cada pessoa",
                ],
                ["calculo", "INSS e IRRF calculados", "Calculando INSS e IRRF"],
              ] as const
            ).map(([e, depois, antes]) => (
              <li
                key={e}
                className={
                  feito(e)
                    ? "folha__geracao-item--feito"
                    : e === etapa
                      ? "folha__geracao-item--atual"
                      : undefined
                }
              >
                <span className="folha__passo-marca" aria-hidden="true">
                  {feito(e) ? (
                    <IconeVisto tamanho={14} />
                  ) : e === etapa ? (
                    <span className="folha__giro" />
                  ) : null}
                </span>
                {feito(e) ? depois : antes}
              </li>
            ))}
          </ul>
          <p className="folha__so-leitor" role="status">
            {etapa === "configuracao"
              ? "Salvando a configuração"
              : etapa === "pessoas"
                ? "Puxando salário e benefícios de cada pessoa"
                : "Calculando INSS e IRRF"}
          </p>
        </section>
      )}
    </div>
  );
}
